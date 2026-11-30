import { describe, expect, it, vi } from 'vitest';
import { CONFIRMATION_RULE_DEFAULT } from './confirmation-rule-settings';
import { overlapRefusal, ruleFor, validateConfirmationRuleRow, type ConfirmationRuleRow } from './confirmation-rules';
import { fallbackCut, routingRulesInForce, routingWhereFor, unstaffedWhere } from './routing-rules';
import { employeeNumbersOf, namedByRules, readConfirmationRules } from './employee-numbers';
import { NOT_IN_ROLE_AR, ON_EXCLUDED_SHIFT_AR, candidateFromBody, previewOwnRule, scopeWords, whatWords, type PreviewPerson } from './confirmation-own-rules';
import { DESK_KEYS, deskReadiness } from './desk-readiness';
import { onShiftAt, slotCovers, type RoleBook } from './store-roles';

/**
 * RULES ARE FOR A JOB AT A STORE, NOT FOR A PERSON BY NAME (the owner, 29/11).
 *
 * The store clock is Asia/Damascus (UTC+3). 29/11/2026 is a SUNDAY: 14:00 there is 11:00Z.
 * Every expectation is written here by hand from the rows, never computed by the code under test.
 */

const TZ = 'Asia/Damascus';
const C = 'c1';
const S = 's1';
const sunday = (hhmm: string) => new Date(`2026-11-29T${hhmm}:00+03:00`);
const monday = (hhmm: string) => new Date(`2026-11-30T${hhmm}:00+03:00`);

/** «تأكيد» is held by u-a, u-b and u-r. u-r works the returns shift on Sunday 14:00–19:00. */
function book(over: Partial<{ confirm: string[]; returns: string[] }> = {}): RoleBook {
  return {
    names: new Map([['r-confirm', 'تأكيد'], ['r-returns', 'مرتجعات']]),
    members: new Map([['r-confirm', over.confirm ?? ['u-a', 'u-b', 'u-r']], ['r-returns', over.returns ?? ['u-r']]]),
    slots: [{ roleId: 'r-returns', userId: 'u-r', weekday: 0, from: '14:00', to: '19:00' }],
  };
}

let n = 0;
function row(over: Partial<ConfirmationRuleRow> = {}): ConfirmationRuleRow {
  return {
    id: `rule-${++n}`, companyId: C, storeId: S, name: 'قاعدة', kind: 'ROUTING', userIds: null, productId: null, channelKind: null, phase: null,
    hoursFrom: null, hoursTo: null, effectiveFrom: new Date('2026-11-01T00:00:00Z'), effectiveTo: null, isActive: true,
    payload: {}, createdAt: new Date('2026-11-01T00:00:00Z'), ...over,
  };
}

const cut = fallbackCut(sunday('15:00'), null);
const STAFF = new Set(['u-a', 'u-b', 'u-r', 'u-out']);
/** What the pull may take of a rule's orders: 'all' (no filter) · 'none' · 'after-the-wait'. */
function mayTake(rows: ConfirmationRuleRow[], userId: string, at: Date, staff: ReadonlySet<string> = STAFF): 'all' | 'none' | 'after-the-wait' {
  const inForce = routingRulesInForce(rows, { companyId: C, storeId: S, now: at, timezone: TZ });
  const where = routingWhereFor(inForce, { userId, staff, cutOf: cut });
  if (where === null) return 'all';
  const text = JSON.stringify(where);
  if (text.includes('createdAt')) return 'after-the-wait';
  expect(text).toBe(JSON.stringify({ id: { in: [] } }));
  return 'none';
}

describe('a routing rule for a job role', () => {
  const forConfirm = (b: RoleBook) => [row({ jobRoleIds: ['r-confirm'], roleBook: b })];

  it('its orders are the holders’ — and nobody else’s while one of them can pull', () => {
    expect(['u-a', 'u-b', 'u-r', 'u-out'].map((u) => mayTake(forConfirm(book()), u, sunday('10:00')))).toEqual(['all', 'all', 'all', 'none']);
  });

  it('take a holder off the role: the rule still stands, and her orders go to the remaining holders', () => {
    const rows = forConfirm(book({ confirm: ['u-b', 'u-r'] }));
    expect(validateConfirmationRuleRow(rows[0]).ok).toBe(true);
    expect(['u-a', 'u-b', 'u-r'].map((u) => mayTake(rows, u, sunday('10:00')))).toEqual(['none', 'all', 'all']);
  });

  it('a role nobody holds answers «nobody», never «everyone»: the orders wait the fallback, then anyone who can pull', () => {
    const rows = forConfirm(book({ confirm: [] }));
    expect(validateConfirmationRuleRow(rows[0]).ok).toBe(true);
    expect(['u-a', 'u-out'].map((u) => mayTake(rows, u, sunday('10:00')))).toEqual(['after-the-wait', 'after-the-wait']);
    const inForce = routingRulesInForce(rows, { companyId: C, storeId: S, now: sunday('10:00'), timezone: TZ });
    expect(unstaffedWhere(inForce, STAFF)).not.toBeNull();
  });

  it('the stored names are not read once the rule is for a role', () => {
    const rows = [row({ jobRoleIds: ['r-returns'], roleBook: book(), payload: { toUserIds: ['u-a', 'u-b'] } })];
    expect(['u-a', 'u-b', 'u-r'].map((u) => mayTake(rows, u, monday('10:00')))).toEqual(['none', 'none', 'all']);
  });

  it('the roles that could not be read are held by nobody — not by the legacy names', () => {
    const rows = [row({ jobRoleIds: ['r-confirm'], payload: { toUserIds: ['u-a'] } })];
    expect(mayTake(rows, 'u-a', sunday('10:00'))).toBe('after-the-wait');
  });
});

describe('the Sunday returns shift leaves its holder out from 14:00 to 19:00 only', () => {
  const rows = () => [row({ jobRoleIds: ['r-confirm'], excludeShiftRoleIds: ['r-returns'], roleBook: book() })];

  it.each([
    ['Sunday 13:59', sunday('13:59'), 'all'],
    ['Sunday 14:00', sunday('14:00'), 'none'],
    ['Sunday 18:59', sunday('18:59'), 'none'],
    ['Sunday 19:00', sunday('19:00'), 'all'],
    ['Monday 15:00', monday('15:00'), 'all'],
  ] as const)('%s', (_label, at, expected) => {
    expect(mayTake(rows(), 'u-r', at)).toBe(expected);
  });

  it('and nobody else is touched by it', () => {
    expect(['u-a', 'u-b'].map((u) => mayTake(rows(), u, sunday('15:00')))).toEqual(['all', 'all']);
  });

  it('an exclusion alone is «everyone but whoever is on that shift»', () => {
    const only = [row({ excludeShiftRoleIds: ['r-returns'], roleBook: book() })];
    expect(validateConfirmationRuleRow(only[0]).ok).toBe(true);
    expect(['u-a', 'u-out', 'u-r'].map((u) => mayTake(only, u, sunday('15:00')))).toEqual(['all', 'all', 'none']);
    expect(mayTake(only, 'u-r', sunday('20:00'))).toBe('all');
  });

  it('when she is the only one who can pull, the orders are never stranded: they wait, then reach her', () => {
    const only = [row({ excludeShiftRoleIds: ['r-returns'], roleBook: book() })];
    expect(mayTake(only, 'u-r', sunday('15:00'), new Set(['u-r']))).toBe('after-the-wait');
  });

  it('a clock that cannot be read leaves nobody out', () => {
    expect([...onShiftAt(book(), ['r-returns'], sunday('15:00'), 'Not/AZone')]).toEqual([]);
    expect([...onShiftAt(book(), ['r-returns'], sunday('15:00'), null)]).toEqual([]);
  });

  it('a shift through midnight belongs to the day it starts', () => {
    const night = { weekday: 0, from: '22:00', to: '02:00' };
    expect([[0, 22 * 60], [0, 23 * 60 + 59], [1, 0], [1, 119], [1, 120], [0, 60]].map(([d, m]) => slotCovers(night, d, m))).toEqual([true, true, true, true, false, false]);
    // Saturday’s night shift runs into Sunday.
    expect(slotCovers({ weekday: 6, from: '22:00', to: '02:00' }, 0, 60)).toBe(true);
  });
});

describe('an employee-numbers rule for a job role', () => {
  const rows = () => [row({ kind: 'EMPLOYEE_NUMBERS', userIds: [], jobRoleIds: ['r-confirm'], excludeShiftRoleIds: ['r-returns'], roleBook: book(), payload: { hand: 7 } })];
  const handOf = (userId: string, at: Date) =>
    employeeNumbersOf({ person: { id: userId, storeId: S }, now: at }, { companyId: C, base: CONFIRMATION_RULE_DEFAULT, timezone: TZ, rules: rows() }).hand.value;

  it('binds the holders, not the others, and lets go of whoever is on the excluded shift while it runs', () => {
    expect([handOf('u-a', sunday('15:00')), handOf('u-out', sunday('15:00'))]).toEqual([7, CONFIRMATION_RULE_DEFAULT.hand]);
    expect([handOf('u-r', sunday('15:00')), handOf('u-r', sunday('19:00'))]).toEqual([CONFIRMATION_RULE_DEFAULT.hand, 7]);
  });

  it('the idle release asks each of the role’s people by her own minutes', () => {
    expect(namedByRules(rows(), C)).toEqual(['u-a', 'u-b', 'u-r']);
  });

  it('two rules for roles with no person in common do not collide; with one in common they do', () => {
    const other = (roles: string[], b: RoleBook) => row({ kind: 'EMPLOYEE_NUMBERS', userIds: [], jobRoleIds: roles, roleBook: b, payload: { hand: 2 } });
    const mine = (b: RoleBook) => {
      const checked = validateConfirmationRuleRow(other(['r-confirm'], b));
      if (!checked.ok) throw new Error(checked.errorAr);
      return checked.rule;
    };
    const apart = book({ confirm: ['u-a'], returns: ['u-r'] });
    expect(overlapRefusal(mine(apart), [other(['r-returns'], apart)])).toBeNull();
    const shared = book({ confirm: ['u-a', 'u-r'], returns: ['u-r'] });
    expect(overlapRefusal(mine(shared), [other(['r-returns'], shared)])?.code).toBe('RULE_OVERLAP');
  });
});

describe('what a rule for roles may say', () => {
  it('NEGATIVE: only the two kinds about people name roles, and a role rule is for one store', () => {
    const code = (r: ConfirmationRuleRow) => {
      const c = validateConfirmationRuleRow(r);
      return c.ok ? 'OK' : c.code;
    };
    expect(code(row({ kind: 'PRIORITY', payload: { first: true }, jobRoleIds: ['r-confirm'] }))).toBe('RULE_SCOPE');
    expect(code(row({ storeId: null, jobRoleIds: ['r-confirm'] }))).toBe('RULE_SCOPE');
    expect(code(row({ jobRoleIds: ['r-confirm', 'r-confirm'] }))).toBe('RULE_PEOPLE');
    // With no role at all, a routing rule still needs its people.
    expect(code(row({ payload: {} }))).toBe('RULE_PAYLOAD');
  });

  it('a save body with roles and no names is read; an employee rule stores an empty list of names', () => {
    const ctx = { companyId: C, userId: 'u-boss', nowMs: sunday('10:00').getTime(), nextWorkStart: monday('09:00') };
    const routing = candidateFromBody({ kind: 'ROUTING', name: 'x', storeId: S, start: 'NOW', payload: { fallbackMinutes: 45 }, jobRoleIds: ['r-confirm'] }, ctx);
    expect(routing.ok && [routing.row.userIds, routing.row.jobRoleIds, routing.row.payload]).toEqual([null, ['r-confirm'], { fallbackMinutes: 45 }]);
    const numbers = candidateFromBody({ kind: 'EMPLOYEE_NUMBERS', name: 'y', storeId: S, start: 'NOW', payload: { hand: 2 }, jobRoleIds: ['r-confirm'] }, ctx);
    expect(numbers.ok && [numbers.row.userIds, numbers.rule.userIds]).toEqual([[], null]);
  });

  /*
   * THE ROLLBACK PROMISE. An older release selects neither column. What it then reads: a rule MOVED to a role keeps its
   * names and binds exactly whom it bound; a rule written for roles only is refused (left out) — never read as «everyone».
   */
  it('to a release that does not know roles, a moved rule is the same rule and a role-only rule is left out', () => {
    const asOldReads = (r: ConfirmationRuleRow) => validateConfirmationRuleRow({ ...r, jobRoleIds: undefined, excludeShiftRoleIds: undefined, roleBook: undefined });
    const moved = asOldReads(row({ jobRoleIds: ['r-returns'], payload: { toUserIds: ['u-a', 'u-b'], fallbackMinutes: 120 } }));
    expect(moved.ok && moved.rule.payload).toEqual({ toUserIds: ['u-a', 'u-b'], fallbackMinutes: 120 });
    expect(asOldReads(row({ jobRoleIds: ['r-returns'], payload: { fallbackMinutes: 120 } })).ok).toBe(false);
    expect(asOldReads(row({ jobRoleIds: ['r-returns'], payload: {} })).ok).toBe(false);
    expect(asOldReads(row({ kind: 'EMPLOYEE_NUMBERS', userIds: [], jobRoleIds: ['r-returns'], payload: { hand: 2 } })).ok).toBe(false);
  });
});

describe('«شوف مين بتمسك» resolves the role and the shift to people at that moment', () => {
  const person = (id: string, name: string): PreviewPerson => ({
    id, name, readiness: deskReadiness((k) => (DESK_KEYS as readonly string[]).includes(k), { fullAccess: false }),
  });
  const people = [person('u-a', 'ألف'), person('u-r', 'راء'), person('u-out', 'خارج')];
  function previewAt(at: Date) {
    const checked = validateConfirmationRuleRow(row({ jobRoleIds: ['r-confirm'], excludeShiftRoleIds: ['r-returns'], roleBook: book({ confirm: ['u-a', 'u-r'] }) }));
    if (!checked.ok) throw new Error(checked.errorAr);
    return previewOwnRule(checked.rule, {
      people, named: [], others: [], base: CONFIRMATION_RULE_DEFAULT, storeId: S, nowMs: at.getTime(),
      inForce: { hand: true, idleMinutes: true, pullPerHour: true }, timezone: TZ,
    });
  }

  it('during the shift she is out, with the reason; the note names who is in and who is on shift', () => {
    const p = previewAt(sunday('15:00'));
    expect(p.bound.map((x) => x.id)).toEqual(['u-a']);
    expect(p.notBound.find((x) => x.id === 'u-r')?.reason).toContain(ON_EXCLUDED_SHIFT_AR);
    expect(p.notBound.find((x) => x.id === 'u-out')?.reason).toContain(NOT_IN_ROLE_AR);
    expect(p.notes.join(' ')).toContain('أصحاب الدور بهاللحظة: ألف.');
    expect(p.notes.join(' ')).toContain('مستثناة لأنها على المناوبة: راء.');
  });

  it('after it she is in', () => {
    expect(previewAt(sunday('19:30')).bound.map((x) => x.id)).toEqual(['u-a', 'u-r']);
  });

  it('the rule’s words name the roles, not the stored names', () => {
    const checked = validateConfirmationRuleRow(row({ jobRoleIds: ['r-confirm'], excludeShiftRoleIds: ['r-returns'], payload: { toUserIds: ['u-a'] } }));
    if (!checked.ok) throw new Error(checked.errorAr);
    const names = { person: () => 'اسم محفوظ', role: (id: string) => book().names.get(id) ?? null, store: () => 'المتجر', product: () => null };
    const words = [...whatWords(checked.rule, names), ...scopeWords(checked.rule, names)].join(' · ');
    expect(words).toContain('بس لأصحاب دور «تأكيد» ما عدا اللي على مناوبة «مرتجعات» وقتها');
    expect(words).not.toContain('اسم محفوظ');
  });
});

describe('the one read of the rules', () => {
  const stored = (over: Partial<ConfirmationRuleRow>) => row(over);
  function client(rules: ConfirmationRuleRow[], roles: () => Promise<unknown>) {
    const jobRoles = vi.fn(roles);
    return { jobRoles, db: { confirmationRule: { findMany: async () => rules }, confirmationJobRole: { findMany: jobRoles } } as never };
  }

  it('no rule names a role → the roles are not read at all', async () => {
    const c = client([stored({ payload: { toUserIds: ['u-a'] } })], async () => []);
    await readConfirmationRules(c.db, 'company-without-roles', 1_000);
    expect(c.jobRoles).not.toHaveBeenCalled();
  });

  it('a rule names a role → the running roles come with it, holders and weekly schedule', async () => {
    const c = client([stored({ companyId: 'company-with-roles', jobRoleIds: ['r-returns'] })], async () => [
      { id: 'r-returns', name: 'مرتجعات', members: [{ userId: 'u-r' }], shifts: [{ userId: 'u-r', weekday: 0, hoursFrom: '14:00', hoursTo: '19:00' }] },
    ]);
    const [read] = await readConfirmationRules(c.db, 'company-with-roles', 1_000);
    const eff = ruleFor(
      { person: { id: 'u-r', storeId: S }, order: { storeId: S, productIds: [], channelKind: null, phase: null }, now: sunday('10:00') },
      { companyId: 'company-with-roles', base: CONFIRMATION_RULE_DEFAULT, timezone: TZ, rules: [read] }
    );
    expect(eff.onlyFor.value).toEqual(['u-r']);
    expect(c.jobRoles.mock.calls.length).toBe(1);
  });

  it('a failed read of the roles leaves the role rules about nobody — never their legacy names', async () => {
    const c = client([stored({ companyId: 'company-roles-down', jobRoleIds: ['r-returns'], payload: { toUserIds: ['u-a'] } })], async () => {
      throw new Error('down');
    });
    const rows = await readConfirmationRules(c.db, 'company-roles-down', 1_000);
    const inForce = routingRulesInForce(rows, { companyId: 'company-roles-down', storeId: S, now: sunday('10:00'), timezone: TZ });
    expect(inForce.map((r) => r.toUserIds)).toEqual([[]]);
  });
});
