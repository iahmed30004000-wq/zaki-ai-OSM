import { NextResponse } from 'next/server';
import { apiErrorResponse } from '@/lib/api-error';
import { readDeskAgents } from '@/lib/confirmation-center/desk-context';
import { engineAt } from '@/lib/confirmation-center/rules-engine/storage';
import { catalogItem } from '@/lib/permission-catalog';
import type { LibraryAccess, LibraryAnswer } from '@/components/confirmation/rules-editor/data/types';
import { openEditorDoor } from '../door';

/**
 * GET /api/confirmation/rules-editor/library — THE RULES LIBRARY OF THE EDITOR (RE3b), for the open store: the named rules, the plans and the assignments of the engine document
 * IN FORCE, plus which editor switches are on and whether a change is waiting for its moment.
 *
 * WHO ASKS: `confirmation.rules_view` and nothing more (`../door.ts` — rate limited, a store, a readable document, an editor switch ON). A supervisor without `users.view` or
 * `rules_edit` is answered, and `access` says plainly that she reads and does not change, and which people's doors will not answer her — so the screen is honest, not «تعطّل».
 *
 * NO PERSON'S NAME: an assignment names people as the document does, by opaque id, and the door adds their SEAT NUMBER on the desk (`readDeskAgents`'s order, the same «الموظفة رقم N»
 * the engine door says); a person who is no longer at the desk has `seat: null`. A rule holds no person at all. No order, no customer, no price is read; nothing is written.
 */
const READ_ONLY_AR = 'بتشوف القواعد وما بتقدر تعدّلها — التعديل بدو صلاحية تعديل القواعد.';

const accessOf = (canEdit: boolean, canReadPeople: boolean): LibraryAccess => ({
  canEdit,
  readOnly: !canEdit,
  readOnlyReasonAr: canEdit ? null : READ_ONLY_AR,
  canReadPeople,
  peopleNoteAr: canReadPeople ? null : `أسماء الموظفات مخفية عنك، فبتشوفهم بأرقام المقاعد. اللي بيفتح الأسماء صلاحية «${catalogItem('users.view')?.ar ?? 'users.view'}».`,
});

export async function GET() {
  try {
    const gate = await openEditorDoor('library');
    if (gate.refusal) return gate.refusal;
    const { ctx, stored, canEdit, canReadPeople } = gate.open;

    const now = Date.now();
    const { inForce, pending } = engineAt(stored, now);
    // The desk is read only for the ORDER of its people: id → seat number. A name is never taken out of it.
    // A desk that cannot be read leaves the seats `null` (honest «مش معروف») — the library itself still answers.
    const desk = inForce.assignments.some((a) => a.userIds.length > 0) ? await readDeskAgents(ctx.companyId, ctx.storeId, ctx.country).catch(() => []) : [];
    const seatOf = new Map(desk.map((p, i) => [p.id, i + 1]));

    const answer: LibraryAnswer = {
      storeId: ctx.storeId,
      engine: { enabled: inForce.enabled, pending: pending ? { effectiveAt: pending.effectiveAt } : null },
      editor: { simple: inForce.editor?.simple === true, pro: inForce.editor?.pro === true },
      access: accessOf(canEdit, canReadPeople),
      rules: inForce.rules,
      plans: inForce.plans,
      assignments: inForce.assignments.map((a) => ({ id: a.id, ruleId: a.ruleId, roleIds: a.roleIds, people: a.userIds.map((id) => ({ id, seat: seatOf.get(id) ?? null })) })),
    };
    return NextResponse.json(answer);
  } catch (error) {
    return apiErrorResponse(error);
  }
}
