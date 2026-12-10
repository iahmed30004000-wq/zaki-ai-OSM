/**
 * THE DATABASE THE APP DIALS IS THE DATABASE THE TOOLS DIAL (audit F-03 · A-109).
 *
 * `DATABASE_URL` is Prisma's: `postgresql://dummy:dummy@host:5432/db?schema=public&connection_limit=10`. The PostgreSQL command-line
 * tools (libpq) read a connection URI only when it arrives as the `dbname` ARGUMENT; the same text in the environment variable
 * `PGDATABASE` is taken as a plain database NAME, so host, port and user fall back to the local socket — and the Prisma-only query
 * parameters would be refused by libpq even as an argument.
 *
 * So the URL is taken apart here, once: the pieces libpq understands go to its own variables (`PGHOST` · `PGPORT` · `PGUSER` ·
 * `PGPASSWORD` · `PGDATABASE` · `PGSSLMODE`), the password percent-decoded, and the pieces only Prisma reads (`schema` ·
 * `connection_limit` · `pool_timeout` …) are dropped — `schema` comes back on its own so a dump can be narrowed to it.
 *
 * Nothing is put on a command line: an argument list is readable by every process of the machine, and this one carries the password.
 */

export interface LibpqConnection {
  /** The variables to hand a libpq tool (`pg_dump` · `pg_restore` · `psql`). Only keys the URL names are present. */
  env: Record<string, string>;
  /** Prisma's `?schema=`, when the URL names one. */
  schema: string | null;
}

/** `decodeURIComponent` that keeps the text when it is not valid percent-encoding (a raw `%` in a password). */
function decode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

export function libpqConnection(url: string): LibpqConnection {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('DATABASE_URL ليس رابط اتصال صالحاً');
  }
  if (parsed.protocol !== 'postgresql:' && parsed.protocol !== 'postgres:') {
    throw new Error('DATABASE_URL ليس رابط PostgreSQL');
  }

  const env: Record<string, string> = {};
  // A bracketed IPv6 host comes without its brackets, as libpq wants it.
  const host = parsed.hostname.replace(/^\[|\]$/g, '') || parsed.searchParams.get('host') || '';
  if (host) env.PGHOST = decode(host);
  if (parsed.port) env.PGPORT = parsed.port;
  if (parsed.username) env.PGUSER = decode(parsed.username);
  if (parsed.password) env.PGPASSWORD = decode(parsed.password);
  const database = decode(parsed.pathname.replace(/^\//, ''));
  if (database) env.PGDATABASE = database;
  const sslmode = parsed.searchParams.get('sslmode');
  if (sslmode) env.PGSSLMODE = sslmode;

  const schema = parsed.searchParams.get('schema');
  return { env, schema: schema ? schema : null };
}

/**
 * The variables that decide WHERE libpq connects. One the URL does not name is cleared (set to `undefined`, which `run()` removes),
 * so a value inherited from the process — `PGHOSTADDR` above all, which overrides the address `PGHOST` names — cannot redirect a
 * dump or a drill to another server. TLS settings (`PGSSLMODE` · the certificate files) are left as the operator set them.
 */
const REDIRECTING_KEYS = ['PGHOST', 'PGHOSTADDR', 'PGPORT', 'PGUSER', 'PGPASSWORD', 'PGDATABASE', 'PGSERVICE'];

export function libpqEnvFor(url: string): { env: Record<string, string | undefined>; schema: string | null } {
  const { env, schema } = libpqConnection(url);
  const cleared: Record<string, undefined> = {};
  for (const k of REDIRECTING_KEYS) if (!(k in env)) cleared[k] = undefined;
  return { env: { ...cleared, ...env }, schema };
}
