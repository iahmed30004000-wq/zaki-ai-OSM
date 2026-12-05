import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ACTION_KEYS } from './registry';
import { validateRule } from './model';

/**
 * P0 — the guard (the rules editor) deals ONE way. «نقل بين السلال» (MOVE) mixed the lanes and the manual list (LIST) is manual mode's job, so
 * neither exists as an action any more: the registry does not name them, the document refuses them, and the pull reads no move chain.
 */
const rule = (then: unknown[]) => ({
  id: 'r1', nameAr: 'قاعدة', enabled: true, locked: false, blend: 'REPLACE',
  when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [] } }, filters: null, then, limits: {}, end: null, oneOff: false,
});

describe('P0: no MOVE and no LIST in the guard', () => {
  it('the registry does not name them', () => {
    expect(ACTION_KEYS).not.toContain('MOVE');
    expect(ACTION_KEYS).not.toContain('LIST');
  });
  it('a rule that carries one is refused', () => {
    expect(validateRule(rule([{ action: 'MOVE', from: 'NO_ANSWER_DUE', to: 'NEW' }])).ok).toBe(false);
    expect(validateRule(rule([{ action: 'LIST', bucket: 'WINBACK_OLD', listNameAr: 'قائمة' }])).ok).toBe(false);
    expect(validateRule(rule([{ action: 'PULL', buckets: ['NEW'] }])).ok).toBe(true);
  });
  it('the pull and the checker read no move chain', () => {
    for (const f of ['pull.ts', 'guard.ts', 'conflicts.ts', 'model.ts', 'views.ts', 'effects.ts']) {
      expect(readFileSync(join(__dirname, f), 'utf8'), f).not.toMatch(/move-chains|moveChains|openMoves/);
    }
  });
});
