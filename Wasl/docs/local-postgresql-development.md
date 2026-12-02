# Persistent local PostgreSQL 17 and MinIO development

This environment is separate from PostgreSQL 18 on port 5432, the legacy lab on
5433, and the disposable CI database. It uses the Compose project
`wasl-postgres17-dev`, PostgreSQL loopback port 55437, MinIO loopback ports
59000/59001, and the named volumes `wasl_postgres17_dev_data` and
`wasl_minio_dev_data`. Normal shutdown preserves both volumes.

## One-time private configuration

From the `Wasl` workspace root:

Generate a private file with independent random values:

```powershell
corepack pnpm db:dev:configure
```

Run this again when upgrading an existing PostgreSQL-only setup. It appends
missing settings and preserves the existing file contents. The local file is
ignored by Git.

Alternatively, copy `.env.postgres.example` to `.env.postgres.local` and fill it
manually.

Fill every empty value in `.env.postgres.local`. The MinIO root username and
application access key each use 24 lowercase hexadecimal characters. Database
passwords, the fictional administrator password, the MinIO root password and the
MinIO application secret each use 48 lowercase hexadecimal characters.
The proof and JWT keys must be 64 lowercase hexadecimal characters. Generate
each value independently; never reuse the proof or JWT keys. One PowerShell
example for a 32-byte key is:

```powershell
[Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)).ToLowerInvariant()
```

## Start and bootstrap

```powershell
corepack pnpm db:dev:up
corepack pnpm storage:dev:up
corepack pnpm db:dev:bootstrap
```

The first command starts only the persistent PostgreSQL 17 container. On a new
volume its entrypoint creates the five restricted login roles and the non-login
verifier. The storage command builds the pinned MinIO development image, starts
the private object store, creates the bucket if needed, removes anonymous access,
and installs the restricted application policy and user. The bootstrap command
refuses any unmarked target, validates and generates
the Prisma client, applies all migrations, verifies migration status, installs
the protected proof key without replacing a different existing key, and runs the
idempotent development seed.

The fictional login is `platform-admin@wasl.local`; its password is the private
`WASL_DEV_ADMIN_PASSWORD` value. The seed refuses an existing account that does
not exactly match the expected active platform membership and password.

Run the API in Prisma mode in a separate terminal:

```powershell
corepack pnpm db:dev:api
```

The command derives all five restricted runtime URLs and the S3-compatible
application settings in memory. It does not put the PostgreSQL migration owner
or MinIO root credential into the API process. API readiness is available at
`http://127.0.0.1:4000/api/v1/health/ready`.

MinIO's S3 API is bound to `127.0.0.1:59000`; its administrative console is
bound to `127.0.0.1:59001`. The bucket `wasl-local-private` is private. The API
credential can only locate/list that bucket and get, put, or delete its objects.
It cannot administer MinIO or access another bucket.

## Stop, restart, and inspect

Stop the API with `Ctrl+C`. Stop PostgreSQL and MinIO while preserving both
volumes:

```powershell
corepack pnpm dev:services:down
```

Start the same database and bucket with `corepack pnpm db:dev:up` and
`corepack pnpm storage:dev:up`. Re-running
`db:dev:bootstrap` is safe when secrets and the seeded account are unchanged.
Run bootstrap before starting the API. On Windows, stop the API before
re-running bootstrap because the live Node process locks Prisma's engine DLL.
Follow database logs with:

```powershell
corepack pnpm db:dev:logs
```

Follow MinIO and initialization logs, or rerun the idempotent bucket setup:

```powershell
corepack pnpm storage:dev:logs
corepack pnpm storage:dev:init
```

If an application credential may have been exposed, rotate it without printing
either key and remove the former MinIO user:

```powershell
corepack pnpm storage:dev:rotate
```

Restart the API after rotation to load the new application credentials.

`dev:services:down` and the backwards-compatible `db:dev:down` intentionally do
not pass `--volumes`. Removing either named volume is a destructive reset and is
not provided as a package script.

## Security and operating notes

- The host binding is loopback-only. Do not change it to `0.0.0.0`.
- Keep the migration owner out of the API runtime.
- Changing database-role passwords requires a reviewed rotation; changing the
  env file alone does not alter roles in an existing volume.
- A different proof key is rejected for an existing database rather than silently
  replacing it.
- New file bytes are stored in the dedicated MinIO volume. Immutable metadata
  and expected SHA-256 hashes are persisted in PostgreSQL. Authenticated API
  downloads recheck authorization and byte integrity.
- Files uploaded under the earlier filesystem configuration stay on disk.
  Their database records still point to the filesystem driver and require that
  driver for downloads. This setup leaves those files and records in place.
- Apply existing migrations with `db:dev:bootstrap`; do not use `db push`, reset,
  or `migrate dev` against this persistent environment.
- If login and readiness succeed but school-scoped requests return `401`,
  compare the Windows and Docker clocks. PostgreSQL checks the expiry of signed
  authorization proofs against its own clock. Restart Docker Desktop if its clock
  has drifted. If the drift persists on the WSL 2 backend, synchronize the WSL
  clock with Windows before retrying the request.

## Pinned MinIO build

The former upstream registry images are no longer distributed. The Compose build
therefore packages official upstream release binaries in a digest-pinned Alpine
base rather than using an untrusted mirror. The Dockerfile pins MinIO
`RELEASE.2025-09-07T16-13-09Z` and mc `RELEASE.2025-08-13T08-35-41Z` and verifies
their architecture-specific published SHA-256 values before installing them.
These community releases are appropriate for isolated local development; review
the current supported MinIO distribution before any production deployment.
