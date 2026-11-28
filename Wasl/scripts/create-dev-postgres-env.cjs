const { randomBytes } = require('node:crypto');
const { appendFileSync, existsSync, readFileSync, writeFileSync } = require('node:fs');
const { resolve } = require('node:path');

const root = resolve(__dirname, '..');
const template = resolve(root, '.env.postgres.example');
const target = resolve(root, '.env.postgres.local');
const secretKeys = new Set([
  'WASL_DEV_MIGRATOR_PASSWORD', 'WASL_DEV_AUTH_PASSWORD', 'WASL_DEV_PLATFORM_PASSWORD',
  'WASL_DEV_TENANT_PASSWORD', 'WASL_DEV_ACADEMIC_ADMIN_PASSWORD',
  'WASL_DEV_ASSESSMENT_STAFF_PASSWORD', 'WASL_DEV_ADMIN_PASSWORD',
  'MINIO_ROOT_PASSWORD', 'MINIO_APP_SECRET_KEY',
]);
const accessKeys = new Set(['MINIO_ROOT_USER', 'MINIO_APP_ACCESS_KEY']);
const keyKeys = new Set(['WASL_SUBJECT_PROOF_KEY', 'JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET']);
function value(key, fallback = '') {
  if (secretKeys.has(key)) return randomBytes(24).toString('hex');
  if (accessKeys.has(key)) return randomBytes(12).toString('hex');
  if (keyKeys.has(key)) return randomBytes(32).toString('hex');
  return fallback;
}
const source = readFileSync(template, 'utf8');
if (!existsSync(target)) {
  const configured = source.replace(/^([A-Z][A-Z0-9_]*)=(.*)$/gm, (_, key, fallback) => `${key}=${value(key, fallback)}`);
  writeFileSync(target, configured, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
  console.log('Created private .env.postgres.local with independent random development secrets.');
} else {
  const current = readFileSync(target, 'utf8');
  const present = new Set([...current.matchAll(/^[ \t]*([A-Z][A-Z0-9_]*)=/gm)].map(match => match[1]));
  const additions = [...source.matchAll(/^([A-Z][A-Z0-9_]*)=(.*)$/gm)]
    .filter(([, key]) => !present.has(key))
    .map(([, key, fallback]) => `${key}=${value(key, fallback)}`);
  if (additions.length) {
    appendFileSync(target, `\n\n# Additional private development settings.\n${additions.join('\n')}\n`, 'utf8');
    console.log('Added missing private development settings without changing existing values.');
  } else console.log('.env.postgres.local is already configured; no values were changed.');
}
