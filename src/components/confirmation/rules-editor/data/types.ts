/**
 * THE SHAPES OF THE EDITOR'S TWO READ DOORS (RE3b) — one place, read by the doors (`src/app/api/confirmation/rules-editor/**`, as types only) and by the client below.
 * Nothing here is a customer field: a person is an opaque id and a seat number, never a name.
 */
import type { Assignment, Plan, Rule } from '@/lib/confirmation-center/rules-engine/model';
import type { FieldType, Noun, Operator } from '@/lib/confirmation-center/rules-engine/registry';

/** `GET /api/confirmation/rules-editor/library` */
export interface LibraryAnswer {
  storeId: string;
  engine: { enabled: boolean; pending: { effectiveAt: string } | null };
  /** The editor's switch (`editor.enabled`); the door answers only when it is ON. */
  editor: { enabled: boolean };
  access: LibraryAccess;
  /** The rules of the document IN FORCE, as stored — filters, actions and limits are ids and enums, no person. */
  rules: Rule[];
  plans: Plan[];
  assignments: LibraryAssignment[];
}

export interface LibraryAccess {
  canEdit: boolean;
  /** `!canEdit`: the viewer reads and does not change. Said, so the screen is honest instead of «تعطّل». */
  readOnly: boolean;
  readOnlyReasonAr: string | null;
  /** The viewer holds `users.view`: the people's own doors (who is bound, check a person, job roles) answer her. */
  canReadPeople: boolean;
  peopleNoteAr: string | null;
}

/** An assignment of the store's document, its people as opaque ids with their seat number on the desk (`null` = not at the desk now). */
export interface LibraryAssignment extends Pick<Assignment, 'id' | 'ruleId' | 'roleIds'> {
  people: { id: string; seat: number | null }[];
}

/** `GET /api/confirmation/rules-editor/options` — the wired fields that have a list of values, with that list. */
export interface OptionsAnswer {
  storeId: string;
  /** The store's timezone (IANA): the day «اليوم» is read in. Additive (G23). */
  timezone?: string;
  fields: FieldOptions[];
}

export interface OptionValue {
  value: string;
  labelAr: string;
}

export interface FieldOptions {
  key: string;
  noun: Noun;
  labelAr: string;
  type: FieldType;
  operators: readonly Operator[];
  /** `FIXED` — the registry's own list; `LIVE` — read now from this store. */
  source: 'FIXED' | 'LIVE';
  options: OptionValue[];
  /** A live list that could not be read: `options` is empty and `messageAr` says so. The other fields are unaffected. */
  failed?: true;
  messageAr?: string;
  /** The list was cut at the door's cap. */
  truncated?: true;
}
