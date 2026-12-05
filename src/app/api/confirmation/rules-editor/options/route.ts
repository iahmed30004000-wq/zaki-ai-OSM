import { NextResponse } from 'next/server';
import { apiErrorResponse } from '@/lib/api-error';
import { ACTIONS, BUCKETS, EVENTS, FIELDS, OPERATORS, SORT_PIECES, fieldOptions, wiredOnly } from '@/lib/confirmation-center/rules-engine/registry';
import type { FieldOptions, OptionsAnswer } from '@/components/confirmation/rules-editor/data/types';
import { openEditorDoor } from '@/app/api/confirmation/rules-editor/door';
import { OPTIONS_CAP, liveReaders } from './readers';

/**
 * GET /api/confirmation/rules-editor/options — THE LIVE OPTIONS OF THE EDITOR'S FIELDS (RE3b), for the open store: for every field of the registry that is WIRED (`wiredOnly` — a
 * field with no e2e proof is not listed, REQUIREMENTS §10b: a control whose effect is not connected does not appear) and has a list of values, that list — the registry's own fixed
 * list, or the live one read now from this store: channels (sources), products, offers, governorates, job roles.
 *
 * WHO ASKS: `confirmation.rules_view` and nothing more, through the same guards as the library (`../door.ts`). Reads ids and names only, scoped to the company and the store
 * (`./readers.ts`); nothing is written. A live list that cannot be read is said so for THAT field (`failed`, with a sentence in Arabic and no detail of the fault) and the
 * others still come. A field with no list (a number, a time) is not here: its shape is the registry's.
 */
const LIST_FAILED_AR = 'ما قدرنا نجيب هالقائمة هلق. جرّب كمان مرة.';

export async function GET() {
  try {
    const gate = await openEditorDoor('options');
    if (gate.refusal) return gate.refusal;
    const { ctx } = gate.open;

    const readers = liveReaders({ companyId: ctx.companyId, storeId: ctx.storeId, countryId: ctx.countryId });
    const wired = wiredOnly({ fields: FIELDS, buckets: BUCKETS, operators: OPERATORS, sortPieces: SORT_PIECES, actions: ACTIONS, events: EVENTS }).fields.filter((f) => f.values || f.options);

    const fields = await Promise.all(
      wired.map(async (f): Promise<FieldOptions> => {
        const head = { key: f.key, noun: f.noun, labelAr: f.labelAr, type: f.type, operators: f.operators, source: f.values ? ('FIXED' as const) : ('LIVE' as const) };
        try {
          const all = await fieldOptions(f, readers);
          const cut = all.length > OPTIONS_CAP;
          return { ...head, options: (cut ? all.slice(0, OPTIONS_CAP) : all).map((o) => ({ value: o.value, labelAr: o.labelAr })), ...(cut ? { truncated: true as const } : {}) };
        } catch (error) {
          // The class of the fault only; nothing of it reaches the answer.
          console.warn('[confirmation/rules-editor/options] a list could not be read:', f.key, error instanceof Error ? error.name : 'unknown');
          return { ...head, options: [], failed: true, messageAr: LIST_FAILED_AR };
        }
      })
    );
    const answer: OptionsAnswer = { storeId: ctx.storeId, timezone: ctx.country.timezone, fields };
    return NextResponse.json(answer);
  } catch (error) {
    return apiErrorResponse(error);
  }
}
