import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { stripComments } from '../guard-source';
import { customerKeysIn } from './pii-guard';
import { ERP_EVENT_TYPES, ERP_EVENT_TYPES_S31, isErpEventType } from './outbox';
import { monthOfInstant, monthOfPeriodStart, payoutEventKey, payoutFactData, planErpPayout, readErpPayoutWallet, roleLabelOf, syncStateOf } from './payout-money';

/**
 * THE `payout.requested` FACT (S31) — its shape is the PUBLISHED contract's (`contracts/oms-erp.v1`), it carries a ROLE and never a person, and the only two writers of a payout row both
 * tell the ERP. Pure pieces here; the doors over an in-memory database are in `the-staff-payouts-announce-to-the-erp-by-the-money-mode.test.ts`.
 */
const SCHEMA = JSON.parse(readFileSync(join(process.cwd(), 'contracts/oms-erp.v1/schemas/event.payout.requested.json'), 'utf8')) as { required: string[]; properties: Record<string, unknown> };
const EXAMPLE = JSON.parse(readFileSync(join(process.cwd(), 'contracts/oms-erp.v1/examples/event.payout.requested.json'), 'utf8')) as { type: string; data: Record<string, unknown> };

const fact = { payoutId: 'pay-1', kind: 'COMMISSION' as const, storeId: 'st-1', walletId: 'ew-1', amount: 30, currency: 'jod', minorUnit: 3, period: '2026-12', role: 'مؤكد طلبات' };

describe('the shape is the contract’s', () => {
  it('the data has exactly the contract’s keys — no more, no fewer', () => {
    const data = payoutFactData(fact);
    expect(Object.keys(data).sort()).toEqual([...SCHEMA.required].sort());
    expect(Object.keys(data).sort()).toEqual(Object.keys(EXAMPLE.data).sort());
    expect(EXAMPLE.type).toBe('payout.requested');
  });

  it('amount is a decimal TEXT with the currency’s own digits, the currency is upper-case, the kind is one of the contract’s', () => {
    const data = payoutFactData(fact);
    expect(data.amount).toBe('30.000');
    expect(data.currency).toBe('JOD');
    expect(payoutFactData({ ...fact, amount: 12.5, minorUnit: 2 }).amount).toBe('12.50');
    expect(payoutFactData({ ...fact, amount: 7, minorUnit: 0 }).amount).toBe('7');
    expect((SCHEMA.properties.kind as { enum: string[] }).enum).toEqual(['COMMISSION', 'PAYSLIP']);
    expect(payoutFactData({ ...fact, kind: 'PAYSLIP' }).kind).toBe('PAYSLIP');
  });

  it('no key names a customer or a person, and the pii guard passes', () => {
    expect(customerKeysIn(payoutFactData(fact))).toEqual([]);
    for (const k of Object.keys(payoutFactData(fact))) expect(k).not.toMatch(/name|phone|address|email|user|person|employee/i);
  });

  it('the key is per company and per payout: two companies never share one, one payout never has two', () => {
    expect(payoutEventKey('c1', 'pay-1')).toBe('c1:payout.requested:pay-1');
    expect(payoutEventKey('c1', 'pay-1')).not.toBe(payoutEventKey('c2', 'pay-1'));
    expect(payoutEventKey('c1', 'pay-1')).not.toBe(payoutEventKey('c1', 'pay-2'));
  });

  it('is registered with the outbox as an event of its own step', () => {
    expect([...ERP_EVENT_TYPES_S31]).toEqual(['payout.requested']);
    expect(isErpEventType('payout.requested')).toBe(true);
    expect(ERP_EVENT_TYPES).toContain('payout.requested');
  });
});

describe('the periods', () => {
  it('a commission payout’s period is the STORE’S month of the instant, not the server’s', () => {
    expect(monthOfInstant(new Date('2026-12-31T22:30:00Z'), 'Asia/Amman')).toBe('2027-01'); // 01:30 on 1 January there
    expect(monthOfInstant(new Date('2026-12-31T22:30:00Z'), 'UTC')).toBe('2026-12');
  });
  it('a payslip’s period is its salary month', () => {
    expect(monthOfPeriodStart(new Date(Date.UTC(2026, 10, 1)))).toBe('2026-11');
  });
});

describe('the role, never the person', () => {
  const user = (over: Record<string, unknown>) => ({
    user: {
      findFirst: async ({ where, select }: { where: { id: string; companyId: string }; select: Record<string, unknown> }) => {
        expect(Object.keys(select).sort()).toEqual(['role', 'roleRef']); // the name is not even asked for
        return where.companyId === 'c1' && where.id === 'u1' ? { role: 'ACCOUNTANT', roleRef: null, ...over } : null;
      },
    },
  });
  it('the built-in role reads as its Arabic label', async () => {
    expect(await roleLabelOf(user({}) as never, 'c1', 'u1')).toBe('المحاسب');
  });
  it('a custom role reads as the owner’s own name for it', async () => {
    expect(await roleLabelOf(user({ roleRef: { name: ' مؤكدين الأردن ' } }) as never, 'c1', 'u1')).toBe('مؤكدين الأردن');
  });
  it('a code the table does not know reads as the code, never empty', async () => {
    expect(await roleLabelOf(user({ role: 'SOMETHING_NEW' }) as never, 'c1', 'u1')).toBe('SOMETHING_NEW');
  });
  it('a person of another company has no role here', async () => {
    expect(await roleLabelOf(user({}) as never, 'c2', 'u1')).toBeNull();
  });
});

describe('the plan — which road a payout takes', () => {
  const country = { currencyCode: 'JOD', minorUnit: 3, timezone: 'Asia/Amman' };
  const client = (over: { wallet?: object | null; link?: object | null; linkOn?: boolean } = {}) =>
    ({
      erpWallet: { findFirst: async () => (over.wallet === undefined ? { id: 'ew1', name: 'بنك', currency: 'JOD' } : over.wallet) },
      erpWalletStore: { findFirst: async () => (over.link === undefined ? { storeId: 's1' } : over.link) },
      systemSetting: { findUnique: async () => ({ value: over.linkOn === false ? '{"on":false}' : '{"on":true}' }) },
    }) as never;
  const ask = (mode: 'SHADOW' | 'ON', body: unknown, c = client()) => planErpPayout(c, { mode, companyId: 'c1', storeId: 's1', country, body });

  it('reads the ERP wallet id and nothing else from the body', () => {
    expect(readErpPayoutWallet({})).toEqual({ kind: 'absent' });
    expect(readErpPayoutWallet({ erpWalletId: '' })).toEqual({ kind: 'absent' });
    expect(readErpPayoutWallet({ erpWalletId: ' ew1 ' })).toEqual({ kind: 'wallet', walletId: 'ew1' });
    expect(readErpPayoutWallet({ erpWalletId: 5 })).toMatchObject({ kind: 'refused' });
    expect(readErpPayoutWallet({ erpWalletId: 'x'.repeat(101) })).toMatchObject({ kind: 'refused' });
    expect(readErpPayoutWallet(null)).toEqual({ kind: 'absent' });
  });

  it('ON with a good wallet: announced; the plan carries the country’s currency and minor unit', async () => {
    const r = await ask('ON', { erpWalletId: 'ew1' });
    expect(r).toMatchObject({ ok: true, plan: { mode: 'ON', walletId: 'ew1', storeId: 's1', currency: 'JOD', minorUnit: 3, timeZone: 'Asia/Amman', announce: true } });
    if (r.ok) expect(syncStateOf(r.plan)).toBe('SENT');
  });

  it('SHADOW with no wallet: no wallet in the plan, nothing announced, the row says NOT_SENT', async () => {
    const r = await ask('SHADOW', {});
    expect(r).toMatchObject({ ok: true, plan: { mode: 'SHADOW', walletId: null, announce: false } });
    if (r.ok) expect(syncStateOf(r.plan)).toBe('NOT_SENT');
  });

  it('SHADOW with the link off: the wallet is kept on the plan but nothing is announced', async () => {
    const r = await ask('SHADOW', { erpWalletId: 'ew1' }, client({ linkOn: false }));
    expect(r).toMatchObject({ ok: true, plan: { walletId: 'ew1', announce: false } });
    if (r.ok) expect(syncStateOf(r.plan)).toBe('NOT_SENT');
  });

  it('refusals: ON without a wallet, an unknown or inactive wallet, an unlinked one, another currency, the link off in ON', async () => {
    expect(await ask('ON', {})).toMatchObject({ ok: false, refusal: { status: 400, code: 'ERP_FIELDS_REQUIRED' } });
    expect(await ask('ON', { erpWalletId: 'e' }, client({ wallet: null }))).toMatchObject({ ok: false, refusal: { status: 404, code: 'ERP_WALLET_NOT_FOUND' } });
    expect(await ask('ON', { erpWalletId: 'e' }, client({ link: null }))).toMatchObject({ ok: false, refusal: { status: 403, code: 'WALLET_NOT_LINKED_TO_STORE' } });
    const usd = await ask('ON', { erpWalletId: 'e' }, client({ wallet: { id: 'e', name: 'x', currency: 'USD' } }));
    expect(usd).toMatchObject({ ok: false, refusal: { status: 409, code: 'WALLET_CURRENCY_MISMATCH' } });
    if (!usd.ok) expect(usd.refusal.error).toContain('عملة المتجر');
    expect(await ask('ON', { erpWalletId: 'e' }, client({ linkOn: false }))).toMatchObject({ ok: false, refusal: { status: 409, code: 'ERP_LINK_OFF' } });
    expect(await ask('ON', { erpWalletId: 7 })).toMatchObject({ ok: false, refusal: { status: 400, code: 'BAD_ERP_FIELDS' } });
  });
});

describe('every writer of a payout row tells the ERP — and nothing else writes one', () => {
  const SRC = join(process.cwd(), 'src');
  const filesUnder = (dir: string): string[] =>
    readdirSync(dir).flatMap((n) => {
      const p = join(dir, n);
      if (statSync(p).isDirectory()) return filesUnder(p);
      return /\.tsx?$/.test(p) && !/\.test\.tsx?$/.test(p) ? [p] : [];
    });
  const rel = (p: string) => relative(process.cwd(), p).split(sep).join('/');
  const writers = (re: RegExp) => filesUnder(SRC).filter((f) => re.test(stripComments(readFileSync(f, 'utf8')))).map(rel);

  it('only `payCommission` creates a commission payout row, and it stages `payout.requested` and skips the local movement under ON', () => {
    expect(writers(/commissionPayout\s*\.\s*create\s*\(/)).toEqual(['src/lib/commission-payout.ts']);
    const code = stripComments(readFileSync(join(process.cwd(), 'src/lib/commission-payout.ts'), 'utf8'));
    expect(code).toMatch(/stagePayoutRequested\(/);
    expect(code).toMatch(/if \(wallet\) \{[\s\S]*recordSpend\(/);
    expect(code).toMatch(/erp\?\.mode === 'ON'/);
  });

  it('only `paySalary` creates a payslip, and it stages `payout.requested` and skips the local movement under ON', () => {
    expect(writers(/\bpayslip\s*\.\s*create\s*\(/)).toEqual(['src/lib/payroll.ts']);
    const code = stripComments(readFileSync(join(process.cwd(), 'src/lib/payroll.ts'), 'utf8'));
    expect(code).toMatch(/stagePayoutRequested\(/);
    expect(code).toMatch(/if \(wallet\) \{[\s\S]*recordSpend\(/);
    expect(code).toMatch(/erp\?\.mode === 'ON'/);
  });

  it('the fact’s file reads no name, phone or address: it selects a role and nothing about a person', () => {
    const code = stripComments(readFileSync(join(process.cwd(), 'src/lib/erp/payout-money.ts'), 'utf8'));
    // the ONE `name: true` is the custom ROLE's own name (the owner's label of a role), selected through the role relation — never the user's
    expect(code.match(/\bname:\s*true/g)).toHaveLength(1);
    expect(code).toMatch(/roleRef:\s*\{\s*select:\s*\{\s*name:\s*true/);
    expect(code).not.toMatch(/phone|address|email/i);
    expect(code).toMatch(/select:\s*\{\s*role:\s*true,\s*roleRef:/);
  });

  it('the two doors work the mode out before the transaction and hand the writer a plan — none of them writes a wallet movement itself', () => {
    for (const f of ['src/app/api/finance/commission/payout/route.ts', 'src/app/api/payroll/payslip/route.ts']) {
      const code = stripComments(readFileSync(join(process.cwd(), f), 'utf8'));
      expect(code, f).toMatch(/moneyModeOf\(/);
      expect(code, f).toMatch(/planErpPayout\(/);
      expect(code, f).not.toMatch(/walletMovement|recordSpend|recordMovement/);
    }
  });
});
