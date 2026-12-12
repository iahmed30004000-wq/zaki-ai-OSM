import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetShadowGate, GATE_TTL_MS, setShadowGateTtl } from './counter-mode';
import { primeShadowOrders, shadowOrderOf, shadowOrdersOf, withinShadow, guardedRead } from './shadow';

/**
 * THE GATE AND THE MEMORY OF THE SHADOW'S QUESTION (S26c-4) — without a database: a fake transaction counts what is asked.
 *
 * Before: every order write asked «which country is this order in, and what does its switch say?» (3 statements) even when no country had ever been switched. Now: a process asks «does ANY
 * country shadow?» once per `GATE_TTL_MS`, and with none, no order write asks anything; with some, an order is asked about once per transaction.
 */
const SHADOW = '{"mode":"SHADOW"}';
const row = (id: string, mode: string | null = SHADOW, isTest = false) => ({ order_id: id, company_id: 'c', order_number: `N-${id}`, store_id: 's', is_test: isTest, country_id: 'k', allow_negative: false, mode_raw: mode });

function fakeTx(settings: (string | null)[] | Error, orders: (ids: string[]) => ReturnType<typeof row>[]) {
  const calls = { settings: 0, orders: 0, savepoints: 0 };
  const tx = {
    systemSetting: {
      findMany: async () => {
        calls.settings++;
        if (settings instanceof Error) throw settings;
        return settings.map((value) => ({ value }));
      },
    },
    $executeRawUnsafe: async (q: string) => {
      if (/SAVEPOINT/.test(q) && !/RELEASE|ROLLBACK/.test(q)) calls.savepoints++;
      return 0;
    },
    $queryRaw: async (_s: TemplateStringsArray, ...values: unknown[]) => {
      calls.orders++;
      return orders(values.flat() as string[]);
    },
  };
  return { tx: tx as never, calls };
}

describe('the gate', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-12T10:00:00Z')); setShadowGateTtl(GATE_TTL_MS); });
  afterEach(() => { vi.useRealTimers(); setShadowGateTtl(0); });

  it('with no country in SHADOW no order is asked about, and the settings are read once per TTL', async () => {
    const { tx, calls } = fakeTx([null, '{"mode":"OFF"}', 'garbage'], () => [row('o1')]);
    expect(await shadowOrderOf(tx, 'o1')).toBeNull();
    expect(await shadowOrderOf(tx, 'o2')).toBeNull();
    expect((await shadowOrdersOf(tx, ['o3', 'o4'])).size).toBe(0);
    expect(calls.orders).toBe(0);
    expect(calls.settings).toBe(1);
    vi.setSystemTime(new Date(Date.now() + GATE_TTL_MS + 1));
    await shadowOrderOf(tx, 'o5');
    expect(calls.settings).toBe(2); // a new answer after the TTL
  });

  it('the first country in SHADOW opens the gate: the order is asked about, and what is learned is kept for the transaction', async () => {
    const { tx, calls } = fakeTx([SHADOW], (ids) => ids.map((i) => row(i)));
    expect((await shadowOrderOf(tx, 'o1'))?.orderNumber).toBe('N-o1');
    expect((await shadowOrderOf(tx, 'o1'))?.orderNumber).toBe('N-o1');
    expect(calls.orders).toBe(1);
    // a bulk door asks for all of them once; every later question is answered from memory
    await primeShadowOrders(tx, ['o1', 'o2', 'o3']);
    expect(calls.orders).toBe(2);
    expect((await shadowOrderOf(tx, 'o3'))?.orderNumber).toBe('N-o3');
    expect(calls.orders).toBe(2);
  });

  it('a country that is not in SHADOW (or a bench store) is remembered as «not» too — and asked about once', async () => {
    const { tx, calls } = fakeTx([SHADOW], (ids) => ids.map((i) => (i === 'off' ? row(i, null) : i === 'bench' ? row(i, SHADOW, true) : row(i))));
    expect(await shadowOrderOf(tx, 'off')).toBeNull();
    expect(await shadowOrderOf(tx, 'bench')).toBeNull();
    expect(await shadowOrderOf(tx, 'off')).toBeNull();
    expect(calls.orders).toBe(2);
  });

  it('an order that was not found is NOT remembered (it may be written a moment later)', async () => {
    let there = false;
    const { tx, calls } = fakeTx([SHADOW], (ids) => (there ? ids.map((i) => row(i)) : []));
    expect(await shadowOrderOf(tx, 'late')).toBeNull();
    there = true;
    expect((await shadowOrderOf(tx, 'late'))?.orderNumber).toBe('N-late');
    expect(calls.orders).toBe(2);
  });

  it('forgetting the gate (the settings screen turned a switch) makes the process ask again at once', async () => {
    const settings: (string | null)[] = [null];
    const { tx, calls } = fakeTx(settings, (ids) => ids.map((i) => row(i)));
    expect(await shadowOrderOf(tx, 'a')).toBeNull();
    settings[0] = SHADOW;
    expect(await shadowOrderOf(tx, 'b')).toBeNull(); // still the old answer inside the TTL
    forgetShadowGate();
    expect((await shadowOrderOf(tx, 'c'))?.orderNumber).toBe('N-c');
    expect(calls.settings).toBe(2);
  });

  it('settings that cannot be read are «maybe»: the order is asked about, and nothing is remembered', async () => {
    const { tx, calls } = fakeTx(new Error('boom'), (ids) => ids.map((i) => row(i)));
    expect((await shadowOrderOf(tx, 'a'))?.orderNumber).toBe('N-a');
    expect((await shadowOrderOf(tx, 'b'))?.orderNumber).toBe('N-b');
    expect(calls.settings).toBe(2);
  });

  it('with the gate off (tests, TTL 0) every order is asked about, as before', async () => {
    setShadowGateTtl(0);
    const { tx, calls } = fakeTx([null], () => []);
    await shadowOrderOf(tx, 'a');
    await shadowOrderOf(tx, 'b');
    expect(calls.settings).toBe(0);
    expect(calls.orders).toBe(2);
  });
});

describe('a read inside the shadow`s own savepoint needs none of its own', () => {
  it('guardedRead opens a savepoint outside the shadow and none inside', async () => {
    const { tx, calls } = fakeTx([], () => []);
    expect(await guardedRead(tx, async () => 1)).toBe(1);
    expect(calls.savepoints).toBe(1);
    expect(await withinShadow(tx, () => guardedRead(tx, async () => 2))).toBe(2);
    expect(calls.savepoints).toBe(1);
    // and after the shadow's work the protection is back
    await guardedRead(tx, async () => 3);
    expect(calls.savepoints).toBe(2);
  });

  it('a failed read inside the shadow is thrown to its savepoint (which rolls back and says SHADOW_ERROR), not swallowed', async () => {
    const { tx } = fakeTx([], () => []);
    await expect(withinShadow(tx, () => guardedRead(tx, async () => { throw new Error('x'); }))).rejects.toThrow('x');
  });
});
