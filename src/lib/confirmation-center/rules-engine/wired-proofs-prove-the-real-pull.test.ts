import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ACTIONS, BUCKETS, EVENTS, FIELDS, OPERATORS, SORT_PIECES, WIRED_PROOFS } from './registry';

/**
 * «The editor takes an action» (A0c): an entry is WIRED only with a proof file that drives the REAL pull door. Here: every proof named in `WIRED_PROOFS` exists, imports
 * the real `POST /api/confirmation/pull` route (not a stand-in), shows that switching off returns today's pull, and every `*.proof.test.ts` of the engine is named.
 */

const ROOT = join(__dirname, '../../../..');
const ALL = [...FIELDS.map((e) => ['field', e] as const), ...BUCKETS.map((e) => ['bucket', e] as const), ...OPERATORS.map((e) => ['operator', e] as const), ...SORT_PIECES.map((e) => ['piece', e] as const), ...ACTIONS.map((e) => ['action', e] as const), ...EVENTS.map((e) => ['event', e] as const)];

describe('WIRED_PROOFS', () => {
  it('names a real entry on every line', () => {
    const known = new Set(ALL.map(([kind, e]) => `${kind}:${e.key}`));
    for (const key of Object.keys(WIRED_PROOFS)) expect(known.has(key), key).toBe(true);
  });

  it('every WIRED entry carries its proof, and nothing is WIRED without one', () => {
    for (const [kind, e] of ALL) {
      const named = WIRED_PROOFS[`${kind}:${e.key}`];
      expect(e.status, `${kind}:${e.key}`).toBe(named ? 'WIRED' : 'PLANNED');
      expect(e.proof).toBe(named);
    }
  });

  it('every proof file exists, imports the real pull route, and proves the way back (rule off or engine off)', () => {
    for (const file of new Set(Object.values(WIRED_PROOFS))) {
      expect(existsSync(join(ROOT, file)), file).toBe(true);
      const text = readFileSync(join(ROOT, file), 'utf8');
      // The rules of the other triggers (intake, periodic) are read by `evaluateTrigger`, not by the pull: their proof reads that function and its carrier (the doors that call them prove the real route in their own phase).
      if (file.includes('/the-triggers-')) {
        expect(text, `${file}: the trigger reader`).toMatch(/evaluateTrigger/);
        expect(text, `${file}: the carrier`).toMatch(/carryAlerts/);
        continue;
      }
      expect(text, `${file}: the real route`).toMatch(/import\('@\/app\/api\/confirmation\/pull\/route'\)/);
      expect(text, `${file}: the way back`).toMatch(/switchEngine\(false\)|switchRule\(/);
      expect(text, `${file}: never a stand-in for the route`).not.toMatch(/vi\.mock\('@\/app\/api\/confirmation\/pull/);
    }
  });

  it('no proof file of the engine is left unnamed', () => {
    const files = readdirSync(__dirname).filter((f) => f.endsWith('.proof.test.ts')).map((f) => `src/lib/confirmation-center/rules-engine/${f}`);
    expect(files.sort()).toEqual([...new Set(Object.values(WIRED_PROOFS))].sort());
  });

  it('the shared, win-back and returns buckets, the eight pieces, pull / quota / cycle / twins / feed / list-policy / duplicate / duplicate-window / switch-rule / switch-plan / postpone / notify / alert and the four operators of each kind are wired; the rest is not', () => {
    const wired = (kind: string) => ALL.filter(([k, e]) => k === kind && e.status === 'WIRED').map(([, e]) => e.key).sort();
    expect(wired('bucket')).toEqual(['DEFERRED_DUE', 'NEW', 'NO_ANSWER_DUE', 'RETURNS', 'WINBACK_NEW', 'WINBACK_OLD']);
    expect(wired('piece')).toHaveLength(8);
    expect(wired('action')).toEqual(['ALERT', 'CYCLE', 'DUPLICATE', 'DUPLICATE_WINDOW', 'FEED', 'LIST_POLICY', 'NOTIFY', 'POSTPONE', 'PULL', 'QUOTA', 'SWITCH_PLAN', 'SWITCH_RULE', 'TWINS']);
    expect(wired('operator')).toHaveLength(11);
  });
});
