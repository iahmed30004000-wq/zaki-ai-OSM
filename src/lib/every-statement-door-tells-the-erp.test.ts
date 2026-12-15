import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * S30 — EVERY DOOR THAT CHANGES WHAT A COURIER STATEMENT SAYS, OR AN ORDER'S DELIVERED PIECES AFTER IT MAY HAVE BEEN MATCHED, ASKS THE ERP WRITER.
 *
 * Listed by name and checked against the source: a new door that rewrites a match row or the pieces of a delivered order is a decision, not a diff. Each call sits AFTER the door's
 * own audit row (so after its transaction committed: a fact never rides in a long transaction and never fails an answer) and is the only place the ERP writer is called from a route.
 * The doors that do not move a statement's money are named with the reason (`order-action` writes one timeline line; `receipts` take no ERP wallet yet; the approval's money is S30's second half).
 */
const SRC = join(process.cwd(), 'src');
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
const read = (p: string) => strip(readFileSync(join(SRC, p), 'utf8'));
const S = 'app/api/finance/statements/[id]/';

const STATEMENT_DOORS = [
  'match/route.ts', 'decisions/route.ts', 'matches/[matchId]/resolve/route.ts', 'matches/[matchId]/link/route.ts', 'matches/[matchId]/swap/route.ts',
  'park-unlinked/route.ts', 'close/route.ts', 'settle-clean/route.ts', 'route.ts',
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
    const { readdirSync, statSync } = require('node:fs') as typeof import('node:fs');
    const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
    const callers = walk(join(SRC, 'app', 'api'))
      .filter((p) => /route\.ts$/.test(p) && /announce(StatementMoney|OrderChange)\(/.test(strip(readFileSync(p, 'utf8'))))
      .map((p) => p.slice(SRC.length + 1).split('\\').join('/'))
      .sort();
    expect(callers).toEqual([...STATEMENT_DOORS.map((d) => S + d), ...ORDER_DOORS].sort());
  });

  it('the approval and the receipts door ask the mode before they write, and the approval asks it AFTER «ALREADY_APPROVED»', () => {
    const approval = read(S + 'route.ts');
    expect(approval.indexOf("code: 'ALREADY_APPROVED'")).toBeLessThan(approval.indexOf("(await moneyModeOf(db, country.id)) === 'ON'"));
    expect(approval.indexOf("(await moneyModeOf(db, country.id)) === 'ON'")).toBeLessThan(approval.indexOf('db.$transaction'));
    const receipts = read(S + 'receipts/route.ts');
    expect(receipts.indexOf("(await moneyModeOf(db, country.id)) === 'ON'")).toBeLessThan(receipts.indexOf('db.wallet.findFirst'));
  });

  it('the approval never writes to the outbox itself (statement.approved is not built: its receipts have no ERP wallet column yet)', () => {
    expect(read(S + 'route.ts')).not.toMatch(/recordErpEvent|statement\.approved\b(?!At)/);
  });
});
