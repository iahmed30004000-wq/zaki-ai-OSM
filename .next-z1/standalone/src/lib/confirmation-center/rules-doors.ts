import { requirePermission } from '../authorization';

/**
 * THE KEYS OF A CONFIRMATION-RULES DOOR (30/11). Reading asks `confirmation.rules_view`. Writing asks it AS WELL AS
 * `confirmation.rules_edit`: «edit the rules» without «see the rules» is itself a contradiction (the prompt's 2.6), so it is
 * refused at the door whatever the stored grants say. The permissions screen refuses to save such a pair too (`requires`).
 */
export async function requireRulesView() {
  return requirePermission('confirmation.rules_view');
}

export async function requireRulesEdit() {
  await requirePermission('confirmation.rules_view');
  return requirePermission('confirmation.rules_edit');
}

export async function requireModeSwitch() {
  await requirePermission('confirmation.rules_view');
  return requirePermission('confirmation.mode_switch');
}
