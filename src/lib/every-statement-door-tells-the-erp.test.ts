import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * S30 — EVERY DOOR THAT CHANGES WHAT A COURIER STATEMENT SAYS, OR AN ORDER'S DELIVERED PIECES AFTER IT MAY HAVE BEEN MATCHED, ASKS THE ERP WRITER.
 *
 * Listed by name and checked against the source: a new door that rewrites a match row or the pieces of a delivered order is a decision, not a diff. Each call sits AFTER the door's
 * own audit row (so after its transaction committed: a fact never rides in a long transaction and never fails an answer) and is the only place the ERP writer is called from a route.
 * The doors that do not move a statement's money are named with the reason (`order-action` writes one timeline line; `receipts` carry an ERP wallet since S30b and the approval stages `statement.approved` in its own transaction).
 */
const SRC = join(process.cwd(), 'src');
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
const read = (p: string) => strip(readFileSync(join(SRC, p), 'utf8'));
const S = 'app/api/finance/statements/[id]/';

const STATEMENT_DOORS = [
  'match/route.ts', 'decisions/route.ts', 'matches/[matchId]/resolve/route.ts', 'matches/[matchId]/link/route.ts', 'matches/[matchId]/swap/route.ts',
  'park-unlinked/route.ts', 'close/route.ts', 'settle-clean/route.ts', 'route.ts',
  // Item ج: the owner's «أقرّ» answers lines «اعتُمد رقم الشركة» — a decision door like the bulk one.
  'acknowledge/route.ts',
];
const ORDER_DOORS = ['app/api/ops/tracking/deliver/route.ts', 'app/api/ops/tracking/undo-return/route.ts', 'app/api/ops/tracking/undo-legacy-close/route.ts'];

describe('the doors that move a statement or an order after matching tell the ERP writer', () => {
  for (const d of STATEMENT_DOORS) {
    it(`${d} calls announceStatementMoney once, after its audit row`, () => {
      const code = read(S + d);
      expect(code.match(/announceStatementMoney\(/g)).toHaveLength(1);
      expect(code.indexOf('announceStatementMoney(')).toBeGreaterThan(code.lastIndexOf('logAudit({', code.indexOf('announceStatementMoney(')));
      expect(code).toContain("from '@/lib/statement-erp'");
    });
  }
  for (const d of ORDER_DOORS) {
    it(`${d} calls announceOrderChange once, after its audit row`, () => {
      const code = read(d);
      expect(code.match(/announceOrderChange\(/g)).toHaveLength(1);
      expect(code.indexOf('announceOrderChange(')).toBeGreaterThan(code.indexOf('logAudit({'));
    });
  }

  it('the writer is called from no other route', () => {
    const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
    const callers = walk(join(SRC, 'app', 'api'))
      .filter((p) => /route\.ts$/.test(p) && /announce(StatementMoney|OrderChange)\(/.test(strip(readFileSync(p, 'utf8'))))
      .map((p) => p.slice(SRC.length + 1).split('\\').join('/'))
      .sort();
    expect(callers).toEqual([...STATEMENT_DOORS.map((d) => S + d), ...ORDER_DOORS].sort());
  });

  it('the approval and the receipts door read the mode before they write, and the approval reads it AFTER «ALREADY_APPROVED»', () => {
    const approval = read(S + 'route.ts');
    expect(approval.indexOf("code: 'ALREADY_APPROVED'")).toBeLessThan(approval.indexOf('await moneyModeOf(db, country.id)'));
    expect(approval.indexOf('await moneyModeOf(db, country.id)')).toBeLessThan(approval.indexOf('db.$transaction'));
    const receipts = read(S + 'receipts/route.ts');
    expect(receipts.indexOf('await moneyModeOf(db, country.id)')).toBeLessThan(receipts.indexOf('db.wallet.findFirst'));
  });

  it('the approval stages statement.approved only through the one function, inside its own transaction, and writes the local movement only when the country is not ON', () => {
    const approval = read(S + 'route.ts');
    expect(approval).not.toMatch(/recordErpEvent|erpStatementMoneyPending/);
    const stage = approval.indexOf('stageApproval(tx,');
    expect(stage).toBeGreaterThan(approval.indexOf('db.$transaction'));
    expect(stage).toBeLessThan(approval.indexOf('logAudit({\n      companyId, userId: user.id, action: \'STATEMENT_APPROVED\''));
    expect(approval).toContain("mode === 'ON' ? [] : receipts");
  });
});
