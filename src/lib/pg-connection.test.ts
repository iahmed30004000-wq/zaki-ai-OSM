import { describe, expect, it } from 'vitest';
import { libpqConnection } from './pg-connection';
import { dumpCommand } from './backup';

/**
 * F-03 · A-109 — THE BACKUP DIALS THE DATABASE THE APP DIALS.
 *
 * `DATABASE_URL` is Prisma's. libpq reads a URI only as the `dbname` ARGUMENT; in `PGDATABASE` it is a database NAME. These tests
 * pin what the tools are given: the pieces of the URL in libpq's own variables — and none of it, the password least, on the
 * command line.
 */
describe('libpqConnection', () => {
  it('takes host, port, user, password and database name out of the URL', () => {
    const { env, schema } = libpqConnection('postgresql://dummy:secret@salesflow-db:5432/zaki_oms');
    expect(env).toEqual({ PGHOST: 'salesflow-db', PGPORT: '5432', PGUSER: 'dummy', PGPASSWORD: 'secret', PGDATABASE: 'zaki_oms' });
    expect(schema).toBeNull();
  });

  it('decodes a percent-encoded password (@ : / % in it)', () => {
    const { env } = libpqConnection('postgresql://dummy:p%40%3Ass%25w%2Frd@db.example:5432/oms');
    expect(env.PGPASSWORD).toBe('p@:ss%w/rd');
    expect(env.PGHOST).toBe('db.example');
  });

  it('keeps a password that is not valid percent-encoding as written', () => {
    const { env } = libpqConnection('postgresql://dummy:100%real@db:5432/oms');
    expect(env.PGPASSWORD).toBe('100%real');
  });

  it('a URL with no port names none (libpq then uses its own default)', () => {
    const { env } = libpqConnection('postgresql://dummy:pw@db/oms');
    expect(env).not.toHaveProperty('PGPORT');
    expect(env.PGHOST).toBe('db');
  });

  it('does not hand Prisma-only query parameters to libpq, and returns the schema on its own', () => {
    const { env, schema } = libpqConnection('postgresql://dummy:pw@db:5432/oms?schema=sales&connection_limit=5&pool_timeout=20');
    expect(Object.values(env).join(' ')).not.toMatch(/connection_limit|pool_timeout|schema/);
    expect(schema).toBe('sales');
  });

  it('sslmode travels', () => {
    expect(libpqConnection('postgresql://dummy:pw@db:5432/oms?sslmode=require').env.PGSSLMODE).toBe('require');
    expect(libpqConnection('postgresql://dummy:pw@db:5432/oms').env).not.toHaveProperty('PGSSLMODE');
  });

  it('an IPv6 host comes without its brackets', () => {
    expect(libpqConnection('postgresql://dummy:pw@[::1]:5432/oms').env.PGHOST).toBe('::1');
  });

  it('accepts the postgres:// spelling and refuses what is not a PostgreSQL URL', () => {
    expect(libpqConnection('postgres://dummy:pw@db/oms').env.PGDATABASE).toBe('oms');
    expect(() => libpqConnection('mysql://dummy:pw@db/oms')).toThrow();
    expect(() => libpqConnection('not a url')).toThrow();
  });
});

describe('the pg_dump command', () => {
  const URL_WITH_SECRET = 'postgresql://dummy:p%40ss@salesflow-db:5432/oms?schema=public&connection_limit=10';

  it('carries the connection in libpq variables, never the URL or the password in argv', () => {
    const { args, env } = dumpCommand(URL_WITH_SECRET, '/b/x.dump');
    expect(env).toMatchObject({ PGHOST: 'salesflow-db', PGPORT: '5432', PGUSER: 'dummy', PGPASSWORD: 'p@ss', PGDATABASE: 'oms' });
    expect(args.join(' ')).not.toMatch(/p@ss|p%40ss|postgresql:|salesflow-db/);
    expect(args).toEqual(['--format=custom', '--no-owner', '--file', '/b/x.dump']);
  });

  it('the default schema adds nothing; another schema is asked for by name', () => {
    expect(dumpCommand(URL_WITH_SECRET, 'f').args).not.toContain('--schema');
    const other = dumpCommand('postgresql://dummy:pw@db:5432/oms?schema=sales', 'f').args;
    expect(other.slice(-2)).toEqual(['--schema', '"sales"']);
    // A pattern would fold case and treat * as a wildcard; the quoted name is exact.
    expect(dumpCommand('postgresql://dummy:pw@db:5432/oms?schema=Tenant', 'f').args.slice(-2)).toEqual(['--schema', '"Tenant"']);
  });

  it('a libpq variable the URL does not name is cleared, so one inherited from the process cannot redirect the dump', () => {
    const { env } = dumpCommand('postgresql://dummy:pw@db/oms', 'f');
    expect(env).toHaveProperty('PGPORT', undefined);
    expect(env).toHaveProperty('PGHOSTADDR', undefined);
    expect(env).toHaveProperty('PGSERVICE', undefined);
    expect(env.PGHOST).toBe('db');
    // TLS settings the operator put in the environment stay theirs.
    expect(env).not.toHaveProperty('PGSSLMODE');
  });
});
