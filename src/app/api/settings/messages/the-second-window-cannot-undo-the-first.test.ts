import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * F-46 (A-119) — «النصوص والقوالب» CARRIES A VERSION.
 *
 * The list is saved whole. A and B open the card; A adds a template and saves; B, whose list was read before A's
 * save, edits another one and saves: B's list used to replace A's, and nobody was told. Now GET hands out the
 * version, PUT names it, and a save built on a version that is no longer stored is refused with 409 — nothing
 * written. A list stored before the version existed takes ONE save that names none.
 *
 * The database is one company row held in memory, behind the real `updateCompanySettings` (row lock = a queue).
 */

const { db, row, requireContext, requirePermission, logAudit } = vi.hoisted(() => {
  const row = { settings: null as string | null, writes: 0 };
  return {
    row,
    requireContext: vi.fn(),
    requirePermission: vi.fn(),
    logAudit: vi.fn(),
    db: {
      company: { findUnique: vi.fn(async () => ({ settings: row.settings })) },
      order: { findFirst: vi.fn(async () => null) },
      $transaction: vi.fn(async (fn: (tx: unknown) => unknown) =>
        fn({
          $queryRaw: async () => [{ settings: row.settings }],
          company: {
            update: async ({ data }: { data: { settings: string } }) => {
              row.settings = data.settings;
              row.writes += 1;
            },
          },
        })
      ),
    },
  };
});

vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/geo-context', () => ({ requireContext: (...a: unknown[]) => requireContext(...a) }));
vi.mock('@/lib/authorization', () => ({ requirePermission: (...a: unknown[]) => requirePermission(...a) }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => logAudit(...a) }));

import { GET, PUT } from './route';

type T = { id: string; name: string; channel: 'BOTH'; body: string; situation: 'confirmation' };
const tpl = (id: string, name: string, body = `نص القالب ${name}`): T => ({ id, name, channel: 'BOTH', body, situation: 'confirmation' });

const read = async () => (await GET(new Request('http://localhost/api/settings/messages'))).json() as Promise<{ templates: T[]; version?: string | null }>;
const save = (body: Record<string, unknown>) =>
  PUT(new Request('http://localhost/api/settings/messages', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));
const stored = () => (JSON.parse(row.settings ?? '{}') as { messageTemplates?: unknown }).messageTemplates;

beforeEach(() => {
  vi.clearAllMocks();
  requireContext.mockResolvedValue({ user: { id: 'u1' }, companyId: 'c1', storeId: 's1' });
  requirePermission.mockResolvedValue(undefined);
  row.writes = 0;
  // Saved before F-46: the bare list, no version.
  row.settings = JSON.stringify({ ai: { provider: 'local' }, messageTemplates: [tpl('t1', 'ترحيب')] });
});

describe('two windows on «النصوص والقوالب»', () => {
  it('GET hands out the version the list was read at (null while the list was stored before versions)', async () => {
    const first = await read();
    expect(first.templates.map((t) => t.id)).toEqual(['t1']);
    expect(first).toHaveProperty('version', null);
  });

  it('the second save, built on the old version, is refused with 409 and writes nothing — the first one stays', async () => {
    // Both windows open the card.
    const a = await read();
    const b = await read();
    // A has saved once already (the first save of the deploy), then opens again and adds a template.
    const afterFirst = await (await save({ templates: [...a.templates, tpl('t2', 'تأكيد')], version: a.version })).json();
    expect(typeof afterFirst.version).toBe('string');
    const a2 = await read();
    expect(a2.version).toBe(afterFirst.version);
    const aSaved = await save({ templates: [...a2.templates, tpl('t3', 'تذكير')], version: a2.version });
    expect(aSaved.status).toBe(200);
    const writesBefore = row.writes;
    const settingsBefore = row.settings;

    // B, whose list is two saves old, edits t1 and saves with the version it read.
    const bRes = await save({ templates: [tpl('t1', 'ترحيب', 'نص جديد من النافذة التانية')], version: b.version });
    expect(bRes.status).toBe(409);
    const body = await bRes.json();
    expect(body.code).toBe('STALE_VERSION');
    expect(body.errorAr).toMatch(/حدا تاني حفظ القوالب/);
    expect(body.version).toBe((await aSaved.json()).version);
    // Nothing written: A's three templates are still there, untouched.
    expect(row.writes).toBe(writesBefore);
    expect(row.settings).toBe(settingsBefore);
    expect((await read()).templates.map((t) => t.id)).toEqual(['t1', 't2', 't3']);
    expect(logAudit).toHaveBeenCalledTimes(2);
  });

  it('a stale save against a versioned list is refused even when it names a made-up version', async () => {
    const a = await read();
    await save({ templates: a.templates, version: a.version });
    const res = await save({ templates: a.templates, version: '2020-01-01T00:00:00.000Z' });
    expect(res.status).toBe(409);
  });

  it('the same window saves twice in a row: each save carries the version the last one returned', async () => {
    const a = await read();
    const one = await (await save({ templates: [...a.templates, tpl('t2', 'تأكيد')], version: a.version })).json();
    const two = await save({ templates: [...one.templates, tpl('t3', 'تذكير')], version: one.version });
    expect(two.status).toBe(200);
    const twoBody = await two.json();
    expect(twoBody.version > one.version).toBe(true);
    expect((await read()).templates.map((t) => t.id)).toEqual(['t1', 't2', 't3']);
  });
});

describe('the first save after the deploy', () => {
  it('names no version and is accepted ONCE: a second save with no version is refused', async () => {
    // An old page (opened before the deploy) sends no version at all.
    const first = await save({ templates: [tpl('t1', 'ترحيب'), tpl('t2', 'تأكيد')] });
    expect(first.status).toBe(200);
    const doc = stored() as { v: number; current: T[]; savedAt: string; previous: { rule: T[] }[] };
    expect(doc.v).toBe(1);
    expect(doc.current.map((t) => t.id)).toEqual(['t1', 't2']);
    // What was in force before is kept as the oldest version — never lost by the first save.
    expect(doc.previous[0].rule.map((t) => t.id)).toEqual(['t1']);

    const second = await save({ templates: [tpl('t1', 'ترحيب')] });
    expect(second.status).toBe(409);
    expect((await read()).templates.map((t) => t.id)).toEqual(['t1', 't2']);
  });

  it('a company that never saved a list takes the first save too (the defaults were in force)', async () => {
    row.settings = null;
    const res = await save({ templates: [tpl('t9', 'خاص')], version: null });
    expect(res.status).toBe(200);
    expect((await read()).templates.map((t) => t.id)).toEqual(['t9']);
  });

  it('the other keys of the settings document are kept', async () => {
    await save({ templates: [tpl('t1', 'ترحيب')] });
    expect(JSON.parse(row.settings ?? '{}').ai).toEqual({ provider: 'local' });
  });
});
