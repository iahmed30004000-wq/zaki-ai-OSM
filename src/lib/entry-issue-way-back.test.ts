import { describe, expect, it, vi } from 'vitest';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * DEFINITION OF DONE — «الإشكالات» IS GONE, AND NO ORDER IS LEFT OUT OF THE PULL WITH NO WAY BACK (9/12, part 3)
 *
 *  1. The screen, its page, its two doors (`/api/confirmation/issues`, `…/[id]`), the «إدخال إشكال» button and dialog, the menu entry and the three
 *     permission keys (see · correct · raise) are not in the product. Old rows and the timeline stay: nothing is dropped or deleted.
 *  2. «رقم غلط» on a moderator's / the replies system's order still marks it «رقم غلط — بانتظار التصحيح» (an OPEN row — `claimableWhere` skips it).
 *  3. THE WAY BACK: the order edit that changes the phone closes the mark in the same transaction (`closeMarksAfterCorrection`). An older mark of
 *     another reason closes on a change of name, address or governorate. An edit that changes nothing relevant closes nothing.
 *  4. Blockers: no money, no order creation, no migration, no table dropped, no row deleted.
 * ═══════════════════════════════════════════════════════════════════════
 */
import { closeMarksAfterCorrection } from './entry-issue';

function fakeTx(open: { id: string; reason: string }[], held = { fullName: 'سعاد', address: 'عمّان', city: 'عمّان', phone: '0790000000' }) {
  const issues = open.map((i) => ({ ...i, status: 'OPEN' as string }));
  const tx: any = {
    orderIssue: {
      findMany: vi.fn(async () => issues.filter((i) => i.status === 'OPEN')),
      updateMany: vi.fn(async ({ where, data }: any) => {
        for (const i of issues) if (where.id.in.includes(i.id) && i.status === where.status) Object.assign(i, data);
        return { count: 1 };
      }),
    },
    customer: { findUnique: vi.fn(async () => held) },
    orderNote: { create: vi.fn() },
    orderActivity: { create: vi.fn() },
    order: { update: vi.fn() },
  };
  return { tx, issues };
}
const edit = (next: Parameters<typeof closeMarksAfterCorrection>[1]['next'] = {}) => ({
  companyId: 'c1', orderId: 'o1', userId: 'u1', customerId: 'cu1', next,
});

describe('the way back: a correction closes the mark', () => {
  it('a changed phone closes an OPEN «رقم غلط» mark, writes who closed it, one note and one activity — and never touches the order', async () => {
    const { tx, issues } = fakeTx([{ id: 'i1', reason: 'WRONG_PHONE' }]);
    expect(await closeMarksAfterCorrection(tx, edit({ phone: '0791234567' }))).toEqual(['i1']);
    expect(issues[0]).toMatchObject({ status: 'CORRECTED', resolvedById: 'u1' });
    expect(issues[0]).toHaveProperty('resolvedAt');
    expect(tx.orderNote.create).toHaveBeenCalledTimes(1);
    expect(tx.orderActivity.create.mock.calls[0][0].data.action).toBe('ORDER_ISSUE_CORRECTED');
    expect(tx.order.update).not.toHaveBeenCalled();
  });

  it('the same phone sent again, or a new address, does not close a «رقم غلط» mark (a new address does not fix a wrong number)', async () => {
    const { tx, issues } = fakeTx([{ id: 'i1', reason: 'WRONG_PHONE' }]);
    expect(await closeMarksAfterCorrection(tx, edit({ phone: '0790000000', address: 'الدوار السابع' }))).toEqual([]);
    expect(issues[0].status).toBe('OPEN');
    expect(tx.orderNote.create).not.toHaveBeenCalled();
  });

  it('an older mark of another reason closes on a changed address / name / city', async () => {
    const { tx, issues } = fakeTx([{ id: 'i2', reason: 'WRONG_ADDRESS' }]);
    expect(await closeMarksAfterCorrection(tx, edit({ address: 'الدوار السابع' }))).toEqual(['i2']);
    expect(issues[0].status).toBe('CORRECTED');
  });

  it('nothing open: ONE read and nothing else — a plain edit costs the door a single query', async () => {
    const none = fakeTx([]);
    expect(await closeMarksAfterCorrection(none.tx, edit({ phone: '0791234567' }))).toEqual([]);
    expect(none.tx.orderIssue.findMany).toHaveBeenCalledTimes(1);
    expect(none.tx.customer.findUnique).not.toHaveBeenCalled();
    expect(none.tx.orderIssue.updateMany).not.toHaveBeenCalled();
  });
});

describe('the order door really calls it, in the customer write\'s own transaction', () => {
  const src = readFileSync(join(process.cwd(), 'src/app/api/orders/[id]/route.ts'), 'utf8');
  it('asks BEFORE the customer row is written, inside the transaction', () => {
    const at = src.indexOf('closeMarksAfterCorrection(tx,');
    expect(at).toBeGreaterThan(0);
    const write = src.indexOf('tx.customer.update({ where: { id: existing.customerId }, data: custData })', at);
    expect(write).toBeGreaterThan(at);
    expect(src).toMatch(/next: \{ phone: custData\.phone, fullName: custData\.fullName, address: custData\.address, city: custData\.city \}/);
  });
});

describe('«الإشكالات» is not in the product', () => {
  const root = process.cwd();
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((f) => {
      const p = join(dir, f);
      return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f) ? [p] : [];
    });
  const code = walk(join(root, 'src')).map((p) => ({ p, s: readFileSync(p, 'utf8') }));

  it('no page, screen or door is left', () => {
    for (const gone of [
      'src/app/(system)/(shell)/confirmation/issues',
      'src/components/screens/ConfirmationIssuesScreen.tsx',
      'src/app/api/confirmation/issues',
    ]) expect(existsSync(join(root, gone)), gone).toBe(false);
  });

  it('nothing points at the screen or asks its keys', () => {
    const hits = code.filter(({ s }) => /\/confirmation\/issues|ConfirmationIssuesScreen|'confirmation\.issues'|confirmation\.issues_correct|(?<!the-)'confirmation\.raise_issue'/.test(s.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '')));
    // The split-keys file keeps the HISTORY of a deployed migration (it mirrors its SQL); the catalog and every door have let go.
    expect(hits.map((h) => h.p.replace(root + '/', '')).filter((p) => !p.endsWith('confirmation-split-keys.ts'))).toEqual([]);
  });

  it('the card has no «إدخال إشكال» button and the desk no issue dialog', () => {
    const card = readFileSync(join(root, 'src/components/screens/confirmation/OrderCard.tsx'), 'utf8');
    expect(card).not.toMatch(/onDialog\('issue'/);
    expect(card).not.toContain('canRaiseIssue');
    expect(readFileSync(join(root, 'src/components/screens/confirmation/ActionDialogs.tsx'), 'utf8')).not.toContain('IssueDialog');
  });

  it('the old rows stay readable: the timeline still reads them, and the table is still in the schema', () => {
    expect(readFileSync(join(root, 'src/lib/order-timeline.ts'), 'utf8')).toContain('tx.orderIssue.findMany');
    expect(readFileSync(join(root, 'prisma/schema.prisma'), 'utf8')).toContain('model OrderIssue');
  });
});
