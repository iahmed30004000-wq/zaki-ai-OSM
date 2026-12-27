import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * ITEM ج-2 — «سطر انجاوب عليه بيتسوّى طلبه فوراً … وممنوع حركة محفظة تانية: المصاري بتنزل مرة وحدة عند الاعتماد».
 *
 * Read from the source: the helper the answering doors call moves no money (it never reaches the wallet writer), and each door calls it
 * only for «اعتُمد رقم الشركة», after its own audit row (so after its answer committed: settling can never fail an answer). What it does
 * to the world — the order settled, the wallet unchanged, the same end either way — is held by the oracle
 * (`the-same-statement-ends-the-same-either-way.test.ts`, its «item ج-2» block and its 4000 seeded statements).
 */
const SRC = join(process.cwd(), 'src');
const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
const read = (p: string) => strip(readFileSync(join(SRC, p), 'utf8')).replace(/\r\n/g, '\n');
const S = 'app/api/finance/statements/[id]/';

describe('an answered line settles its order now — and moves no money', () => {
  it('the helper never reaches the wallet: it settles through the early step of the close, which writes no movement', () => {
    const helper = read('lib/settle-answered.ts');
    expect(helper).not.toMatch(/wallets|recordMovement|walletMovement\.create/);
    expect(helper).toMatch(/settleCleanLines\(tx, \{/);
    // Only the lines just answered, and only while the money is in and the matching open (the press's own gate).
    expect(helper).toMatch(/only: new Set\(p\.matchIds\)/);
    expect(helper.match(/settleCleanRefusal\(/g)).toHaveLength(2);
    expect(helper).toMatch(/perLineSettlementOn\(db, companyId\)/);
  });

  it('it can never fail the answer: everything is inside one try, and its catch logs a name, never a value', () => {
    const helper = read('lib/settle-answered.ts');
    expect(helper).toMatch(/try \{[\s\S]*\} catch \(e\) \{\n\s+console\.error\('\[answered-settles-now\][^']*', e instanceof Error \? e\.name : 'Error'\);\n\s+return null;/);
  });

  for (const [door, guard] of [
    ['matches/[matchId]/resolve/route.ts', "resolution === 'ACCEPTED_COURIER'"],
    ['decisions/route.ts', "resolution === 'ACCEPTED_COURIER'"],
    ['acknowledge/route.ts', null],
    // The tracking card's «سجّل القطع واعتمد رقم الشركة» (the answer written right after the pieces).
    ['../../../ops/tracking/deliver/route.ts', null],
  ] as const) {
    it(`${door}: called once, after the audit row, and only for a person who holds «اعتماد الكشف»`, () => {
      const code = read(S + door);
      const call = code.slice(code.indexOf('settleAnsweredNow('), code.indexOf('settleAnsweredNow(') + 400);
      expect(call).toMatch(/mayApprove: (\(\) => can\(user, 'settlement\.approve'\)|true)/);
      expect(code.match(/settleAnsweredNow\(/g)).toHaveLength(1);
      const at = code.indexOf('settleAnsweredNow(');
      expect(at).toBeGreaterThan(code.lastIndexOf('logAudit({', at));
      expect(at).toBeGreaterThan(code.lastIndexOf('$transaction', at));
      if (guard) expect(code.slice(code.lastIndexOf('const settledNow', at), at)).toContain(guard);
    });
  }

  it('the approval and the press measure an answered line as the close does, and tell its employee after the commit', () => {
    const approval = read(S + 'route.ts');
    expect(approval).toMatch(/shortfalls: \[\.\.\.\(closed\?\.shortfalls \?\? \[\]\), \.\.\.\(early\?\.shortfalls \?\? \[\]\)\]/);
    const press = read(S + 'settle-clean/route.ts');
    expect(press).toMatch(/rowFiguresOnly: isManualHash\(now\.fileHash\)/);
    expect(press.indexOf('tellShortfalls(')).toBeGreaterThan(press.indexOf('logAudit({'));
  });
});
