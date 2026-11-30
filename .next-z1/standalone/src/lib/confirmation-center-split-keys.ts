/**
 * THE CONFIRMATION CENTRE'S THREE BOXES, AND WHO PASSED THOSE DOORS BEFORE (30/11, migration 20261130100000_confirmation_center_keys).
 *
 *   confirmation.rules_view    ← settings.view     («قواعد مركز التأكيد» and every read of its doors)
 *   confirmation.rules_edit    ← settings.manage   (every save, stop and «رجّع» of those doors)
 *   confirmation.mode_switch   ← settings.manage   (the distribution mode was saved with the rules' edit key)
 *
 * One deliberate gain, the owner's decision of 30/11: the confirmation supervisor sees the rules (read only), may hand an order
 * over (`confirmation.reassign`) and sees the team's numbers (`team.monitor`). A confirmation agent gains nothing.
 *
 * The migration writes it into the database from this table (a test reads the SQL and this file side by side), and the in-code
 * fallback in permissions-core derives the three boxes from the same old keys for a person with no stored role. The fallback
 * gives the supervisor's role NAME nothing: a supervisor with no stored role has no doors by fallback, as before.
 */
export const CENTER_KEYS_FROM: ReadonlyArray<{ readonly key: string; readonly from: string }> = [
  { key: 'confirmation.rules_view', from: 'settings.view' },
  { key: 'confirmation.rules_edit', from: 'settings.manage' },
  { key: 'confirmation.mode_switch', from: 'settings.manage' },
];

/** The role template that gets the supervisor's three, by the name it is stored under. */
export const CENTER_SUPERVISOR_ROLE = 'CONFIRMATION_SUPERVISOR';

/** What the supervisor's role receives if it lacks it. */
export const CENTER_SUPERVISOR_KEYS: readonly string[] = ['confirmation.rules_view', 'confirmation.reassign', 'team.monitor'];

/** The three boxes themselves. */
export const CENTER_PERMISSION_KEYS: readonly string[] = CENTER_KEYS_FROM.map((r) => r.key);
