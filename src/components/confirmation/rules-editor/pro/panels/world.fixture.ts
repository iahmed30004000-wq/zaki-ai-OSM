import type { EngineConflict } from '@/lib/confirmation-center/rules-engine/conflicts';
import type { EngineDocument, Rule } from '@/lib/confirmation-center/rules-engine/model';
import type { DayTable } from '../../simple/views/day-table';
import type { People } from './model';

/**
 * TEST SUPPORT (nothing in production reads it): a small seeded world for the panels — one plan with three rules (one locked), two employees on the first rule, today's table for one seat.
 * Ids, engine nouns and invented names only («موظفة تجريبية N»): no customer field and no real staff name exists here.
 */
export const rule = (id: string, nameAr: string, over: Partial<Rule> = {}): Rule => ({
  id,
  nameAr,
  enabled: true,
  locked: false,
  blend: 'REPLACE',
  when: { kind: 'SCHEDULE', schedule: { kind: 'RECURRING', weekdays: [1, 2, 3, 4], window: { from: '09:00', to: '17:00' } } },
  filters: null,
  then: [{ action: 'PULL', buckets: ['NEW'] }],
  limits: {},
  end: null,
  oneOff: false,
  ...over,
});

export const seededDoc = (): EngineDocument => ({
  version: 1,
  enabled: true,
  rules: [
    rule('ra', 'قاعدة الجديد'),
    rule('rb', 'قاعدة المرتجع', { blend: 'ADD', then: [{ action: 'PULL', buckets: ['RETURNS'] }] }),
    rule('rc', 'قاعدة مقفولة', { locked: true, then: [{ action: 'PULL', buckets: ['DEFERRED_DUE'] }] }),
  ],
  plans: [{ id: 'p1', nameAr: 'خطة الصباح', enabled: true, ruleIds: ['ra', 'rb', 'rc'] }],
  assignments: [{ id: 'as-ra', ruleId: 'ra', userIds: ['u1', 'u2'], roleIds: [] }],
});

export const PEOPLE_NAMES: People = {
  canReadNames: true,
  users: new Map([
    ['u1', { nameAr: 'موظفة تجريبية 1', seat: 1 }],
    ['u2', { nameAr: 'موظفة تجريبية 2', seat: 2 }],
  ]),
  roles: new Map(),
};
export const PEOPLE_HIDDEN: People = { ...PEOPLE_NAMES, canReadNames: false };

export const DAY: DayTable = {
  day: '2026-12-04',
  rows: [
    { from: 540, to: 780 },
    { from: 780, to: 1020 },
  ],
  seats: [
    {
      id: 'u1',
      turn: 1,
      nameAr: 'موظفة تجريبية 1',
      cells: [
        { working: true, buckets: ['NEW'], pullFrom: 'NEW', quotaLeft: { NEW: 12 }, caps: {}, wonBy: [], whyAr: [] },
        { working: true, buckets: ['NEW', 'RETURNS'], pullFrom: 'NEW', quotaLeft: { NEW: 7, RETURNS: null }, caps: {}, wonBy: [], whyAr: [] },
      ],
    },
  ],
  gaps: [],
};

export const conflictOn = (ruleId: string, messageAr: string): EngineConflict =>
  ({ code: 'COVERAGE_GAP', severity: 'ERROR', section: 'coverage', scope: 'DESK', scopeAr: 'المكتب', messageAr, ruleIds: [ruleId], agentIds: [], key: `COVERAGE_GAP:${ruleId}` }) as unknown as EngineConflict;
