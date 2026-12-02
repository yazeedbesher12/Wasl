const { spawn } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { readFileSync, renameSync, rmSync, writeFileSync } = require('node:fs');
const { resolve } = require('node:path');

const root = resolve(__dirname, '..');
const envFile = resolve(root, process.env.WASL_DEV_ENV_FILE || '.env.postgres.local');
const composeFile = resolve(root, 'compose.postgres-dev.yml');

function environment() {
  let source;
  try { source = readFileSync(envFile, 'utf8'); }
  catch { throw new Error('Run db:dev:configure before starting MinIO.'); }
  const values = {};
  for (const raw of source.split(/\r?\n/)) {
    const match = /^([A-Z][A-Z0-9_]*)=(.*)$/.exec(raw.trim());
    if (!match) continue;
    if (Object.hasOwn(values, match[1])) throw new Error(`Duplicate ${match[1]} in the local environment file.`);
    values[match[1]] = match[2].trim();
  }
  for (const key of ['MINIO_ROOT_USER', 'MINIO_APP_ACCESS_KEY'])
    if (!/^[a-f0-9]{24}$/.test(values[key] ?? '')) throw new Error(`${key} must be 24 lowercase hex characters.`);
  for (const key of ['MINIO_ROOT_PASSWORD', 'MINIO_APP_SECRET_KEY'])
    if (!/^[a-f0-9]{48}$/.test(values[key] ?? '')) throw new Error(`${key} must be 48 lowercase hex characters.`);
  if (values.MINIO_ROOT_USER === values.MINIO_APP_ACCESS_KEY ||
      values.MINIO_ROOT_PASSWORD === values.MINIO_APP_SECRET_KEY)
    throw new Error('MinIO root and application credentials must be independent.');
  if (values.MINIO_BUCKET !== 'wasl-local-private' || values.MINIO_REGION !== 'us-east-1')
    throw new Error('The MinIO bucket or region is not the dedicated local value.');
  const ports = [Number(values.MINIO_API_PORT || 59000), Number(values.MINIO_CONSOLE_PORT || 59001)];
  const reserved = [5432, 5433, 55436, Number(values.WASL_DEV_POSTGRES_PORT || 55437), Number(values.API_PORT || 4000)];
  if (!ports.every(port => Number.isInteger(port) && port > 1024 && port <= 65535) || ports[0] === ports[1] ||
      ports.some(port => reserved.includes(port)))
    throw new Error('MinIO ports must be distinct unused high ports.');
  return { source, values };
}

function docker(args, extraEnvironment = {}) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn('docker', ['compose', '--env-file', envFile, '-f', composeFile, ...args],
      { cwd: root, env: { ...process.env, ...extraEnvironment }, stdio: 'inherit', windowsHide: true });
    child.once('error', reject);
    child.once('exit', code => code === 0 ? resolvePromise() : reject(new Error('Docker Compose command failed.')));
  });
}

async function main() {
  const config = environment();
  const mode = process.argv[2];
  const minioEnvironment = Object.fromEntries(Object.entries(config.values).filter(([key]) => key.startsWith('MINIO_')));
  if (mode === 'up' || mode === 'rotate') await docker(['up', '-d', '--build', '--wait', 'minio'], minioEnvironment);
  else if (mode !== 'init') throw new Error('Expected up, init, or rotate.');
  const initialize = ['run', '--rm', '--no-deps'];
  if (mode === 'rotate') {
    const oldAccessKey = config.values.MINIO_APP_ACCESS_KEY;
    const nextAccessKey = randomBytes(12).toString('hex');
    const nextSecretKey = randomBytes(24).toString('hex');
    const nextEnvironment = { ...minioEnvironment, MINIO_APP_ACCESS_KEY: nextAccessKey,
      MINIO_APP_SECRET_KEY: nextSecretKey };
    const updated = config.source
      .replace(/^([ \t]*MINIO_APP_ACCESS_KEY=)[^\r\n]*/m, (_, prefix) => prefix + nextAccessKey)
      .replace(/^([ \t]*MINIO_APP_SECRET_KEY=)[^\r\n]*/m, (_, prefix) => prefix + nextSecretKey);
    const pendingFile = `${envFile}.${process.pid}.tmp`;
    writeFileSync(pendingFile, updated, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
    try {
      await docker([...initialize, 'minio-init'], nextEnvironment);
      if (readFileSync(envFile, 'utf8') !== config.source) throw new Error('The local environment changed during rotation.');
      renameSync(pendingFile, envFile);
    } finally { rmSync(pendingFile, { force: true }); }
    try {
      await docker([...initialize, '-e', 'MINIO_OLD_APP_ACCESS_KEY', 'minio-init'],
        { ...nextEnvironment, MINIO_OLD_APP_ACCESS_KEY: oldAccessKey });
    } catch {
      throw new Error('The new MinIO credentials are active, but revoking the previous user failed. Remove that user in the MinIO console.');
    }
    console.log('Rotated the private MinIO application credentials and removed the previous user.');
  } else {
    await docker([...initialize, 'minio-init'], minioEnvironment);
  }
  console.log('Private persistent MinIO storage is ready.');
}

main().catch(error => { console.error(error.message || 'MinIO command failed.'); process.exitCode = 1; });
