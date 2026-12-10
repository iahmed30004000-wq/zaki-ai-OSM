# the-nightly-backup-reaches-the-database-its-url-names.test.ts

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-109** — The nightly backup never reaches the database: `pg_dump` is given the URL in `PGDATABASE`, which libpq reads as a database NAME

```ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

/**
 * admin-01 — THE NIGHTLY BACKUP MUST ASK THE DATABASE ITS OWN URL NAMES.
 *
 * `takeBackup` (src/lib/backup.ts) hands the whole `DATABASE_URL` to `pg_dump`
 * in the environment variable PGDATABASE. libpq expands a connection URI only
 * when it arrives as the `dbname` PARAMETER (`--dbname=` / first argument); a
 * URI in the PGDATABASE VARIABLE is taken as a plain database NAME, and host,
 * port and user fall back to the defaults — the local unix socket.
 *
 * In the deployment (docker-compose.yml) the database is another container
 * (`salesflow-db:5432`), so the dump never reaches it.
 *
 * The proof needs no database: the URL below points at 127.0.0.1 port 1, where
 * nothing listens. A backup that honours its URL fails with «connection to
 * server at "127.0.0.1", port 1 … refused». Today it fails with the unix
 * socket instead, because the host in the URL was never read.
 *
 * Loopback only; no real credentials (dummy / dummy).
 */

const OWN = tmpdir();
let dir = '';
let before: string | undefined;

beforeAll(() => {
  dir = mkdtempSync(join(OWN, 'backup-proof-'));
  before = process.env.DATABASE_URL;
});

afterAll(() => {
  if (before === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = before;
  rmSync(dir, { recursive: true, force: true });
});

async function failureOf(url: string): Promise<string> {
  process.env.DATABASE_URL = url;
  const { takeBackup } = await import('@/lib/backup');
  try {
    await takeBackup({ dir, now: new Date('2026-12-10T00:00:00.000Z') });
    return 'NO FAILURE';
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

describe('the nightly backup dials the host written in DATABASE_URL', () => {
  it('a plain URL: the failure names 127.0.0.1 port 1, not the local socket', async () => {
    const message = await failureOf('postgresql://dummy:dummy@127.0.0.1:1/fakedb');
    expect(message, 'pg_dump لم يقرأ العنوان من DATABASE_URL').toContain('127.0.0.1');
    expect(message, 'pg_dump ذهب إلى المقبس المحلّي بدل الخادم المكتوب في الرابط').not.toContain('.s.PGSQL');
  });

  it('the URL as docker-compose writes it (Prisma’s ?schema=…&connection_limit=…): still the URL’s host', async () => {
    const message = await failureOf(
      'postgresql://dummy:dummy@127.0.0.1:1/fakedb?schema=public&connection_limit=10&pool_timeout=20'
    );
    expect(message, 'pg_dump لم يقرأ العنوان من DATABASE_URL').toContain('127.0.0.1');
    expect(message).not.toContain('.s.PGSQL');
    // And Prisma's own query parameters must not be what stops it.
    expect(message).not.toContain('invalid URI query parameter');
  });
});
```
