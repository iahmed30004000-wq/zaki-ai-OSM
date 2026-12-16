import type { EngineConflict } from '@/lib/confirmation-center/rules-engine/conflicts';
import type { EngineDocument, Rule } from '@/lib/confirmation-center/rules-engine/model';
import { oneOffChange, type OneOffEdit } from '@/lib/confirmation-center/rules-engine/oneoff';
import { EMPTY_DOC, genRule, rngOf } from '../model/world.fixture';
import type { EngineAnswer, EngineSnapshot } from './types';

/**
 * TEST SUPPORT (nothing in production reads it): an in-memory engine door. It answers GET / PUT / POST like the real one, with the behaviours the tests need to drive — a conflict list for `check`,
 * a refusal for `PUT`, a person who saved first. Ids and engine nouns only: no customer field, no staff name.
 */
export const ERROR_CONFLICT: EngineConflict = { code: 'COVERAGE_GAP', severity: 'ERROR', section: 'coverage', scope: 'DESK', scopeAr: 'المكتب', messageAr: 'ما حدا بيسحب «المرتجع» وقت القاعدة «أ» — القاعدة «ب» بتقيّد على الجديد بس', ruleIds: ['a', 'b'], agentIds: [], key: 'COVERAGE_GAP:a,b' } as unknown as EngineConflict;
export const WARN_CONFLICT: EngineConflict = { ...ERROR_CONFLICT, code: 'RULE_BINDS_NOBODY', severity: 'WARN', key: 'RULE_BINDS_NOBODY:a' } as unknown as EngineConflict;

export const ruleOf = (id: string): Rule => ({ ...genRule(rngOf(3), id), nameAr: `قاعدة ${id}`, blend: 'REPLACE', enabled: true, locked: false, limits: {}, then: [{ action: 'PULL', buckets: ['NEW'] }] });
export const docWith = (...ids: string[]): EngineDocument => ({ ...EMPTY_DOC, rules: ids.map(ruleOf) });

export interface FakeState {
  document: EngineDocument;
  pending: EngineSnapshot['pending'];
  previous: EngineSnapshot['previous'];
  savedAt: string;
  canEdit: boolean;
  /** What the next `check` says. */
  check: EngineConflict[];
  /** When set, the next PUT is refused with these (409 RULE_CONFLICTS). */
  refuseSave: EngineConflict[] | null;
  /** The next GET fails with this message. */
  failRead: string | null;
  calls: { method: string; body: unknown }[];
}

export const freshFake = (over: Partial<FakeState> = {}): FakeState => ({ document: docWith('r1'), pending: null, previous: [], savedAt: '2026-12-01T08:00:00.000Z', canEdit: true, check: [], refuseSave: null, failRead: null, calls: [], ...over });

const snapshotOf = (f: FakeState): EngineSnapshot => ({ storeId: 's1', enabled: true, document: f.document, conflicts: [], pending: f.pending, previous: f.previous, savedAt: f.savedAt, unreadable: false, nextWorkStart: '2026-12-04T06:00:00.000Z', wired: [] });
const answerOf = (f: FakeState): EngineAnswer => ({ rulesEngine: snapshotOf(f), canEdit: f.canEdit });
const refusal = (message: string, data: unknown, status = 409) => Object.assign(new Error(message), { status, data });

/** The stand-in for `apiJson`: routes by method and body like the door. */
export function fakeDoor(f: FakeState) {
  return async (_url: string, init?: { method?: string; body?: string }): Promise<unknown> => {
    const method = init?.method ?? 'GET';
    const body = init?.body ? (JSON.parse(init.body) as Record<string, unknown>) : null;
    f.calls.push({ method, body });
    if (method === 'GET') {
      if (f.failRead) throw refusal(f.failRead, {}, 500);
      return answerOf(f);
    }
    if (!f.canEdit) throw refusal('ما عندك صلاحية', {}, 403);
    // D-11 (option ب): a write that carries the `savedAt` it read is refused when somebody saved since — nothing written, like the real door.
    if (body && 'savedAt' in body && body.action !== 'check' && body.savedAt !== f.savedAt) throw refusal('حدا حفظ القواعد بعد ما فتحت الصفحة، فما انحفظ إشي.', { code: 'SAVED_SINCE' });
    if (method === 'POST' && body?.action === 'check') return { conflicts: f.check, warnings: [] };
    if (method === 'POST' && body?.action === 'revert') {
      if (typeof body.version === 'number') {
        const target = f.previous[body.version];
        if (!target) throw refusal('ما في نسخة قبل هاي ترجعلها.', {});
        f.previous = [{ version: 0, document: f.document, replacedAt: '2026-12-03T09:00:00.000Z', byUserId: null }, ...f.previous.map((p, i) => ({ ...p, version: i + 1 }))];
        f.document = target.document;
      } else {
        f.pending = null;
      }
      f.savedAt = '2026-12-03T09:00:00.000Z';
      return answerOf(f);
    }
    if (method === 'PUT') {
      if (f.refuseSave) throw refusal('في تعارض بالقواعد، فما انحفظ إشي. صلّح كل تعارض وجرّب.', { code: 'RULE_CONFLICTS', conflicts: f.refuseSave });
      const kind = (body?.change as { kind: string }).kind;
      if (['EXTEND_ONEOFF', 'END_ONEOFF', 'KEEP_ONEOFF', 'REUSE_ONEOFF'].includes(kind)) {
        // The one-off's buttons: the engine's own `oneOffChange` decides, the fake only writes the typed edit (no desk to judge conflicts here).
        const made = oneOffChange(f.document, body?.change as OneOffEdit, new Date('2026-12-04T09:00:00.000Z'));
        if (!made.ok) throw refusal(made.errorAr, { error: made.errorAr }, 400);
        const change = made.value;
        if (change.kind === 'EDIT_RULE') f.document = { ...f.document, rules: f.document.rules.map((r) => (r.id === change.ruleId ? ({ ...r, ...change.patch } as Rule) : r)) };
        if (change.kind === 'SAVE_RULE') f.document = { ...f.document, rules: [...f.document.rules, change.rule] };
        return answerOf(f);
      }
      const document = (body?.change as { document: EngineDocument }).document;
      f.previous = [{ version: 0, document: f.document, replacedAt: '2026-12-03T09:00:00.000Z', byUserId: null }, ...f.previous.map((p, i) => ({ ...p, version: i + 1 }))];
      if (body?.when === 'NOW') {
        f.document = document;
        f.pending = null;
      } else {
        f.pending = { document, effectiveAt: '2026-12-04T06:00:00.000Z', byUserId: null, conflicts: [] };
      }
      f.savedAt = '2026-12-03T09:00:00.000Z';
      return answerOf(f);
    }
    throw refusal('الطلب مش مفهوم', {}, 400);
  };
}
