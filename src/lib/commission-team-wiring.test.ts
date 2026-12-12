import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * ج٤ — WHAT KEEPS THE SUPERVISOR'S PERCENT SEPARATE FROM EVERY PERSON'S OWN RULE. Source pins: the three paths that read rules for a person's own pay never
 * read a team rule, and the hourly job writes the supervisors' shares AFTER the members' own entries of the same run.
 */
const read = (p: string) => readFileSync(p, 'utf8');

describe('a team rule is never read as a person\'s own rule', () => {
  it('both period accruals exclude its type', () => {
    const src = read('src/lib/commission-period.ts');
    expect(src.match(/type: \{ not: TEAM_PERCENT \}/g)?.length).toBe(2);
  });

  it('the rule door of a person\'s own pay cannot write it: its types are the three', () => {
    const src = read('src/lib/commission-rules.ts');
    const types = src.slice(src.indexOf('export const COMMISSION_TYPES'), src.indexOf('] as const', src.indexOf('export const COMMISSION_TYPES')));
    expect(types).toContain("'PERCENT'");
    expect(types).toContain("'FIXED'");
    expect(types).toContain("'PER_ORDER'");
    expect(src).not.toContain('TEAM_PERCENT');
  });
});

describe('the job', () => {
  it('shares AFTER the span and cycle accruals of the same store, in the same run', () => {
    const src = read('src/lib/jobs/definitions/accrue-period-commission.ts');
    expect(src.indexOf('accrueForCycles(tx')).toBeGreaterThan(0);
    expect(src.indexOf('accrueForTeams(tx')).toBeGreaterThan(src.indexOf('accrueForCycles(tx'));
  });
});

describe('the share is written and read only by its own file', () => {
  it('no other source file writes a ledger entry with a sourceEntryId', () => {
    for (const p of ['src/lib/commission.ts', 'src/lib/commission-period.ts', 'src/lib/commission-payout.ts']) {
      expect(read(p), p).not.toContain('sourceEntryId');
    }
  });
});

describe('the browser gets only the pure part', () => {
  it('no client file imports the server accrual (it imports the database)', () => {
    for (const p of ['src/components/screens/CommissionSettingsScreen.tsx', 'src/components/screens/commission/TeamShareCard.tsx']) {
      expect(read(p), p).not.toContain("'@/lib/commission-team'");
    }
  });
});
