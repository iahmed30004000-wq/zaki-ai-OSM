import { can } from '../authorization';
import { deskNumbers } from '../confirmation-own-rules';
import { CONFIRMATION_RULE_DEFAULT, readConfirmationRule } from '../confirmation-rule-settings';
import { db } from '../db';
import { resolveAudience } from '../notification-audience';
import { findPermissionConflicts, type CenterAgent, type CenterConflict } from './conflicts';
import type { DeskCountry } from './desk-context';
import { planFromRule, readDeskDay, readModeSince, todayTable } from './rules-view';
import type { CenterSettings } from './settings-model';
import type { TurnSeat } from './turn-seats';

/**
 * WHAT THE RULES CENTRE READS BESIDE THE SETTINGS THEMSELVES (stage 5): the girls' cards (on duty today, job roles, today's
 * shifts, their desk numbers), the «today» table, today's schedule as a plan, the names behind the versions, grants that
 * contradict each other, and since when the mode in force. Read only.
 *
 * NAMES ARE ANSWERED ONLY WITH «عرض الموظفين» — the desk arrives already masked, and the desk numbers (their rules' names may
 * name people) and the authors are left out without it.
 *
 * Each reading beside the settings stands alone: one that fails leaves its own place empty and the page still opens. Nothing
 * a save is judged by is read here.
 */
export async function readCenterScreen(ask: {
  companyId: string;
  storeId: string;
  country: DeskCountry;
  /** The desk in turn order, as the viewer may read it. */
  agents: CenterAgent[];
  seats: TurnSeat[];
  inForce: CenterSettings;
  authorIds: readonly (string | null)[];
  seesNames: boolean;
  nowMs: number;
}) {
  const now = new Date(ask.nowMs);
  const ids = ask.agents.map((a) => a.id);
  const quietly = async <T>(read: () => Promise<T>, otherwise: T): Promise<T> => {
    try {
      return await read();
    } catch (error) {
      // The class of the failure only: nothing of a person reaches the log.
      console.warn('[settings/confirmation-center] a reading beside the rules failed:', error instanceof Error ? error.name : 'unknown');
      return otherwise;
    }
  };
  const authors = [...new Set(ask.authorIds.filter((id): id is string => !!id))];

  const [day, numbers, rule, names, grantNotices, modeSince] = await Promise.all([
    quietly(() => readDeskDay({ companyId: ask.companyId, storeId: ask.storeId, userIds: ids, country: ask.country, now }), { checkedIn: new Set<string>(), shifts: new Map(), roles: new Map() }),
    ask.seesNames && ids.length ? quietly(() => deskNumbers(db, ask.companyId, ask.storeId, ask.country, ids, ask.nowMs), null) : null,
    quietly(() => readConfirmationRule(db, ask.companyId, ask.nowMs), CONFIRMATION_RULE_DEFAULT),
    ask.seesNames && authors.length
      ? quietly(async () => Object.fromEntries((await db.user.findMany({ where: { companyId: ask.companyId, id: { in: authors } }, select: { id: true, name: true } })).map((u) => [u.id, u.name])), {} as Record<string, string>)
      : ({} as Record<string, string>),
    quietly(() => readGrantNotices(ask.companyId, ask.storeId, ask.seesNames), [] as CenterConflict[]),
    quietly(() => readModeSince(ask.companyId, ask.storeId, ask.inForce.mode, now), null),
  ]);

  return {
    seats: ask.seats,
    desk: ask.agents.map((a) => ({
      id: a.id,
      name: a.name,
      workFrom: a.workFrom,
      workTo: a.workTo,
      checkedIn: day.checkedIn.has(a.id),
      roles: day.roles.get(a.id) ?? [],
      shiftsToday: day.shifts.get(a.id) ?? [],
      numbers: numbers?.get(a.id) ?? null,
    })),
    todayTable: todayTable(ask.inForce, ask.agents, day.checkedIn),
    todayPlan: planFromRule(rule),
    names,
    grantNotices,
    modeSince,
  };
}

/** People who hold «تعديل» or «تبديل» without «عرض» — whom the doors refuse. Said without their names to a viewer who may not read names. */
export async function readGrantNotices(companyId: string, storeId: string, seesNames: boolean): Promise<CenterConflict[]> {
  const people = await resolveAudience({ companyId, storeId, audience: { anyPermission: ['confirmation.rules_edit', 'confirmation.mode_switch'] } });
  return findPermissionConflicts(
    people.map((p, i) => ({
      id: p.id,
      name: seesNames ? p.name : `موظف رقم ${i + 1}`,
      view: can(p, 'confirmation.rules_view'),
      edit: can(p, 'confirmation.rules_edit'),
      modeSwitch: can(p, 'confirmation.mode_switch'),
    }))
  );
}
