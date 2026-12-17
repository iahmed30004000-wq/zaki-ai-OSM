import { beforeEach, describe, expect, it, vi } from 'vitest';
import { dashboardFiles, shopperFiles, stripComments } from './guard-source';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * DEFINITION OF DONE — EVERY LINE OF «سجل الأحداث» IN THE ORDER WINDOW READS IN ARABIC (the owner, 17/12: «صلّح السجل»).
 *
 * The order window's history (`orderTimeline`, `GET /api/orders/:id/timeline`) turns each `OrderActivity.action` into words with
 * `ACTIVITY_AR`, and fell back to the CODE ITSELF for one it did not know — so the staff read `SHIP_HOLD_SET`,
 * `SHIP_HOLD_RELEASED`, `CLAIMED`, `WINBACK_LISTED`… in a product whose every visible word is Arabic. The same for a note
 * of kind `follow_up`, `return` or `settlement`.
 *
 *  1. Every code a writer in `src` can put on an order's activity log (`orderActivity.create / createMany / upsert`) reads as
 *     Arabic words on the timeline — not as itself, and with no code-shaped word in it. Read from the SOURCE, so a writer
 *     added later is checked without anybody remembering to.
 *  2. A writer whose code is not a literal or a named constant (a parameter, a rule's field) is DECLARED below with the codes
 *     it can carry; a new undeclared one fails here.
 *  3. Every note kind a note can be written with (`NOTE_KINDS`) reads as words.
 *  4. A code nobody wrote words for (an old row, a writer from tomorrow) reads «حدث على الطلب», never the raw English.
 *
 * Blockers: an English code on the page; a sweep over nothing. Nothing is written; no contract field changes.
 * ═══════════════════════════════════════════════════════════════════════
 */

const { db } = vi.hoisted(() => ({
  db: {
    orderStatusLog: { findMany: vi.fn() },
    orderClaimHistory: { findMany: vi.fn() },
    orderContactAttempt: { findMany: vi.fn() },
    callLog: { findMany: vi.fn() },
    callHelperReading: { findMany: vi.fn() },
    deliveryAttempt: { findMany: vi.fn() },
    orderNote: { findMany: vi.fn() },
    orderActivity: { findMany: vi.fn() },
    orderChangeRequest: { findMany: vi.fn() },
    orderIssue: { findMany: vi.fn() },
    user: { findMany: vi.fn() },
  },
}));
vi.mock('./db', () => ({ db }));

import { orderTimeline } from './order-timeline';
import { NOTE_KINDS } from './order-notes';

beforeEach(() => {
  vi.clearAllMocks();
  for (const table of [
    db.orderStatusLog, db.orderClaimHistory, db.orderContactAttempt, db.deliveryAttempt,
    db.orderNote, db.orderActivity, db.orderChangeRequest, db.orderIssue, db.callLog, db.callHelperReading,
  ]) {
    table.findMany.mockResolvedValue([]);
  }
  db.user.findMany.mockResolvedValue([{ id: 'u1', name: 'سارة' }]);
});

const ARABIC = /[؀-ۿ]/;
const CODE_SHAPED = /[A-Z][A-Z0-9_]{3,}/;

// ── reading the writers out of the source ─────────────────────────────────────────────────────────────────────────

const FILES = [...dashboardFiles('both'), ...shopperFiles('both')].map((f) => ({ rel: f.rel, src: stripComments(f.src) }));

/** `const NAME = 'VALUE'` and `const NAME = { KEY: 'VALUE', … }` anywhere in src — every value a name can stand for. */
const STRINGS = new Map<string, Set<string>>();
const OBJECTS = new Map<string, Map<string, string>>();
for (const { src } of FILES) {
  for (const m of src.matchAll(/\bconst\s+([A-Z][A-Z0-9_]*)\s*(?::[^=\n]+)?=\s*'([^']+)'/g)) {
    STRINGS.set(m[1], (STRINGS.get(m[1]) ?? new Set()).add(m[2]));
  }
  for (const m of src.matchAll(/\bconst\s+([A-Z][A-Z0-9_]*)\s*(?::[^=\n]+)?=\s*\{([^}]*)\}/g)) {
    const pairs = [...m[2].matchAll(/([A-Z][A-Z0-9_]*)\s*:\s*'([^']+)'/g)];
    if (pairs.length) OBJECTS.set(m[1], new Map(pairs.map((p) => [p[1], p[2]])));
  }
}

/** One value expression → the codes it stands for, or null when it is not a literal or a named constant. */
function resolve(value: string): string[] | null {
  const v = value.trim().replace(/\s+as\s+const$/, '');
  const literal = /^'([^']*)'$/.exec(v);
  if (literal) return [literal[1]];
  const all = /^([A-Z][A-Z0-9_]*)\.\*$/.exec(v);
  if (all) return OBJECTS.has(all[1]) ? [...OBJECTS.get(all[1])!.values()] : null;
  const member = /^([A-Z][A-Z0-9_]*)\.([A-Z][A-Z0-9_]*)$/.exec(v);
  if (member) {
    const code = OBJECTS.get(member[1])?.get(member[2]);
    return code ? [code] : null;
  }
  if (/^[A-Z][A-Z0-9_]*$/.test(v)) return STRINGS.has(v) ? [...STRINGS.get(v)!] : null;
  return null;
}

/** The values an `action` expression can take: both sides of `??`, both branches of `? :`. */
function valuesOf(expr: string): string[] {
  return expr.split('??').flatMap((part) => {
    const q = part.indexOf('?');
    return q < 0 ? [part] : part.slice(q + 1).split(':');
  });
}

/** The text of the call that starts at `open` (the index of its `(`), up to its matching `)` — quotes skipped. */
function callText(src: string, open: number): string {
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    const c = src[i];
    if (c === "'" || c === '"' || c === '`') {
      for (i++; i < src.length && src[i] !== c; i++) if (src[i] === '\\') i++;
      continue;
    }
    if (c === '(') depth++;
    else if (c === ')' && --depth === 0) return src.slice(open, i + 1);
  }
  return src.slice(open);
}

/**
 * THE WRITERS WHOSE CODE ARRIVES AS A VALUE, declared with every code they can carry (resolved like any other).
 * `file|expression`: the expression is what the writer passes as `action`.
 */
const DECLARED: Record<string, string[]> = {
  // The three stories of a parcel swap, written in one loop: `[orderId, action, …] of stories`.
  '/src/lib/parcel-swap.ts|action': ['SWAP_ACTION', "'SWAP_BOX_GIVEN'"],
  // `chatLine(tx, companyId, orderId, action)`: every call passes a `CHAT_ACTION`.
  '/src/lib/v1/landing-chat.ts|action': ['CHAT_ACTION.*'],
  // `rewriteOffer(…, rule)`: the landing page's swap, the chat's offer and the WhatsApp bot's offer.
  '/src/lib/v1/landing-door.ts|rule.action': ['OFFER_SWAP_ACTION', 'CHAT_ACTION.*', 'BOT_ACTION.*'],
  // `amendOrder(…, as)`: only the WhatsApp bot names its own action.
  '/src/lib/v1/order-amend.ts|as.action': ['BOT_ACTION.*'],
  // «طلبات لم يذكرها أي كشف»: the person's answer, stored under its `NOT_MENTIONED_ACTIVITY` code.
  '/src/app/api/finance/statements/[id]/matches/[matchId]/order-action/route.ts|code': ['NOT_MENTIONED_ACTIVITY.*'],
};

interface Write { rel: string; expr: string; codes: string[] | null }
const WRITES: Write[] = [];
const usedDeclarations = new Set<string>();
for (const { rel, src } of FILES) {
  for (const m of src.matchAll(/\.orderActivity\s*\.\s*(?:create|createMany|upsert)\s*\(/g)) {
    const call = callText(src, m.index! + m[0].length - 1);
    const exprs = [...call.matchAll(/\baction\s*:\s*([^,\n}]+)/g)].map((a) => a[1]);
    if (!exprs.length && /[{,]\s*action\s*[,}\n]/.test(call)) exprs.push('action');
    if (!exprs.length) WRITES.push({ rel, expr: '', codes: null });
    for (const expr of exprs) {
      for (const value of valuesOf(expr)) {
        const direct = resolve(value);
        const key = `${rel}|${value.trim()}`;
        const declared = DECLARED[key]?.map(resolve);
        if (declared) usedDeclarations.add(key);
        const codes = direct ?? (declared && declared.every(Boolean) ? declared.flatMap((d) => d!) : null);
        WRITES.push({ rel, expr: value.trim(), codes });
      }
    }
  }
}
const CODES = [...new Set(WRITES.flatMap((w) => w.codes ?? []))].sort();

const titleOf = async (action: string, metadata: string | null = null) => {
  db.orderActivity.findMany.mockResolvedValue([
    { id: 'a1', createdAt: new Date('2026-12-17T10:00:00Z'), action, userId: 'u1', metadata },
  ]);
  const events = await orderTimeline(db as never, 'o1');
  return events.map((e) => e.title);
};

describe('the scan reads every writer of the order’s activity log (a sweep over nothing proves nothing)', () => {
  it('finds the writers and the codes, the two the owner saw among them', () => {
    expect(WRITES.length).toBeGreaterThan(90);
    expect(CODES.length).toBeGreaterThan(70);
    expect(CODES).toEqual(expect.arrayContaining(['SHIP_HOLD_SET', 'SHIP_HOLD_RELEASED', 'ORDER_CREATED', 'LANDING_CHAT_CONFIRMED', 'WHATSAPP_BOT_EDITED', 'STATEMENT_AWAIT_LATER']));
  });

  it('every writer’s code is a literal, a named constant or a declared value — none is unread', () => {
    expect(WRITES.filter((w) => !w.codes).map((w) => `${w.rel}: action ${w.expr || '(none found)'}`)).toEqual([]);
  });

  it('every declaration still names a writer (a stale one would excuse nothing)', () => {
    expect(Object.keys(DECLARED).filter((k) => !usedDeclarations.has(k))).toEqual([]);
  });
});

describe('every code a writer can put on the order reads as Arabic words on its timeline', () => {
  it('STATUS_CHANGED is never a line of its own — the status log says it', async () => {
    expect(await titleOf('STATUS_CHANGED')).toEqual([]);
  });

  it.each(CODES.filter((c) => c !== 'STATUS_CHANGED'))('«%s» reads as words — not as itself, and with no code-shaped word', async (code) => {
    const [title] = await titleOf(code);
    expect(title).not.toBe(code);
    expect(title).toMatch(ARABIC);
    expect(title).not.toMatch(CODE_SHAPED);
  });

  it('the two the owner saw read as he would say them', async () => {
    expect(await titleOf('SHIP_HOLD_SET')).toEqual(['إيقاف شحن الطلب']);
    expect(await titleOf('SHIP_HOLD_RELEASED')).toEqual(['رفع إيقاف الشحن — رجع الطلب للشحن']);
  });
});

describe('every kind of note reads as words', () => {
  it.each([...NOTE_KINDS])('a «%s» note', async (kind) => {
    db.orderNote.findMany.mockResolvedValue([
      { id: 'n1', createdAt: new Date('2026-12-17T10:00:00Z'), kind, body: 'نص', authorId: 'u1' },
    ]);
    const [event] = await orderTimeline(db as never, 'o1');
    expect(event.title).toMatch(ARABIC);
    expect(event.title).not.toMatch(/[A-Za-z]/);
  });
});

describe('NEGATIVE: a code nobody wrote words for never reaches the page in English', () => {
  it('an unknown activity reads «حدث على الطلب»', async () => {
    expect(await titleOf('SOMETHING_NEW_FROM_TOMORROW')).toEqual(['حدث على الطلب']);
  });

  it('an unknown claim action reads «حدث على الطلب»', async () => {
    db.orderClaimHistory.findMany.mockResolvedValue([
      { id: 'c1', createdAt: new Date('2026-12-17T10:00:00Z'), action: 'SOMETHING_NEW', userId: 'u1', reason: null, metadata: null },
    ]);
    const [event] = await orderTimeline(db as never, 'o1');
    expect(event.title).toBe('حدث على الطلب');
  });

  it('an unknown note kind reads «ملاحظة»', async () => {
    db.orderNote.findMany.mockResolvedValue([
      { id: 'n1', createdAt: new Date('2026-12-17T10:00:00Z'), kind: 'weird_kind', body: 'نص', authorId: 'u1' },
    ]);
    const [event] = await orderTimeline(db as never, 'o1');
    expect(event.title).toBe('ملاحظة');
  });

  it('a known code keeps its own words — the fallback is only for the unknown', async () => {
    expect(await titleOf('ORDER_UPDATED')).toEqual(['تعديل بيانات الطلب']);
  });
});
