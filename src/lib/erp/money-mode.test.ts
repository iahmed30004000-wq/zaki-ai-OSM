import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * THE MONEY MODE (S29) — `erp.money.mode:<countryId>`: OFF unless the owner says SHADOW or ON, and anything that cannot be read is OFF (the safe direction, like the counter's).
 */
const h = vi.hoisted(() => ({ settings: new Map<string, string>(), link: new Set<string>(), writes: [] as string[] }));

vi.mock('../db', () => ({
  db: {
    systemSetting: {
      findUnique: async ({ where }: { where: { key: string } }) => (h.settings.has(where.key) ? { value: h.settings.get(where.key) } : null),
    },
  },
}));
vi.mock('../system-settings', () => ({
  updateSystemSetting: async (key: string, change: (c: unknown) => unknown) => {
    h.writes.push(key);
    const current = h.settings.has(key) ? JSON.parse(h.settings.get(key)!) : undefined;
    const next = change(current);
    if (next === undefined) h.settings.delete(key);
    else h.settings.set(key, JSON.stringify(next));
  },
}));
vi.mock('./switch', () => ({ erpLinkSwitch: async (_c: unknown, companyId: string) => h.link.has(companyId) }));

import { MONEY_MODES, moneyModeKey, moneyModeOf, parseMoneyMode, setMoneyMode } from './money-mode';

beforeEach(() => {
  h.settings.clear();
  h.link.clear();
  h.writes.length = 0;
});

const client = (value: string | null | 'throw') =>
  ({
    systemSetting: {
      findUnique: async () => {
        if (value === 'throw') throw new Error('database down');
        return value === null ? null : { value };
      },
    },
  }) as never;

describe('the default and the garbage are OFF (fail closed)', () => {
  it('the modes are the three words, in the counter’s order', () => {
    expect([...MONEY_MODES]).toEqual(['OFF', 'SHADOW', 'ON']);
    expect(moneyModeKey('k1')).toBe('erp.money.mode:k1');
  });

  it('no row, an empty country, an unreadable database: OFF', async () => {
    expect(await moneyModeOf(client(null), 'k1')).toBe('OFF');
    expect(await moneyModeOf(client('{"mode":"ON"}'), '')).toBe('OFF');
    expect(await moneyModeOf(client('{"mode":"ON"}'), undefined)).toBe('OFF');
    expect(await moneyModeOf(client('throw'), 'k1')).toBe('OFF');
  });

  it('a row that is not a clear SHADOW or ON is OFF', () => {
    for (const raw of [null, undefined, '', 'nope', '[]', '"ON"', '{}', '{"mode":1}', '{"mode":"on"}', '{"mode":"Shadow"}', '{"mode":"FAST"}', '{"mode":null}', '{"mode":["ON"]}', 'true']) {
      expect(parseMoneyMode(raw as string | null), String(raw)).toBe('OFF');
    }
    expect(parseMoneyMode('{"mode":"SHADOW"}')).toBe('SHADOW');
    expect(parseMoneyMode('{"mode":"ON"}')).toBe('ON');
  });

  it('is a switch of its own: the counter’s row does not turn the money on', async () => {
    h.settings.set('erp.counter.mode:k1', '{"mode":"ON"}');
    expect(await moneyModeOf((await import('../db')).db as never, 'k1')).toBe('OFF');
  });
});

describe('setting it', () => {
  it('answers what it was, writes the row, and the same again changes nothing', async () => {
    h.link.add('c1');
    expect(await setMoneyMode('c1', 'k1', 'SHADOW', 'u1')).toBe('OFF');
    expect(h.settings.get('erp.money.mode:k1')).toBe('{"mode":"SHADOW"}');
    expect(await setMoneyMode('c1', 'k1', 'SHADOW', 'u1')).toBe('SHADOW');
    expect(await setMoneyMode('c1', 'k1', 'ON', 'u1')).toBe('SHADOW');
    expect(await setMoneyMode('c1', 'k1', 'OFF', 'u1')).toBe('ON');
  });

  it('refuses a made-up mode', async () => {
    await expect(setMoneyMode('c1', 'k1', 'FAST' as never, 'u1')).rejects.toThrow('not a money mode');
    expect(h.writes).toEqual([]);
  });

  it('NEGATIVE: ON is refused, whoever calls, while the company’s link is off — and nothing is written', async () => {
    await expect(setMoneyMode('c1', 'k1', 'ON', 'u1')).rejects.toThrow('LINK_OFF');
    expect(h.writes).toEqual([]);
    expect(h.settings.has('erp.money.mode:k1')).toBe(false);
  });

  it('OFF and SHADOW do not need the link (the owner may stage SHADOW first, and must always be able to turn it OFF)', async () => {
    expect(await setMoneyMode('c1', 'k1', 'SHADOW', 'u1')).toBe('OFF');
    expect(await setMoneyMode('c1', 'k1', 'OFF', 'u1')).toBe('SHADOW');
  });
});
