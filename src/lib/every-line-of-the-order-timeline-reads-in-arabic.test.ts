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
 *  4. A code nobody wrote words for (an old row, a writer from tomorrow) reads «حدث على الطلب», never the raw English — and
 *     the guard in 1 never accepts that fallback as a code's words: each code must have an entry of its own in `ACTIVITY_AR`.
 *  5. The same for the ownership lines: every action a writer puts on `orderClaimHistory` has its words in `CLAIM_ACTION_AR`.
 *  6. «صلّح الطلب» on a statement's line says WHICH outcome was forced (`kind` REFUSE / PARTIAL), the table's words when it is missing.
 *  7. A detail key that belongs to some actions only (`METADATA_ONLY_ON`): every literal a writer of those actions stores under it
 *     has words in `VALUE_AR` or is Arabic already, and a CODED key's literals all have words — read from the source, so a writer
 *     that stores a new code under it fails here before the code could reach the page (it would show nothing, never itself).
 *
 * WHAT THE SCAN DOES NOT SEE, AND WHY THAT IS SAFE TODAY (read 17/12):
 *   · `scripts/migration/run.mjs` writes `orderActivity.createMany({ data: batch })` from the old system's logs: only
 *     `ORDER_CREATED` and `STATUS_CHANGED`, both covered (the first has words, the second is never a line). It is outside `src`
 *     and builds its rows in a loop, so the scan cannot read its codes from the call.
 *   · `prisma/seed.ts` writes one `STATUS_CHANGED` (never a line).
 *   · no `$executeRaw` / `$queryRaw` in `src` inserts into `order_activities` or `order_claim_history` (only reads).
 *   A code written by any of these paths that has no words still reads «حدث على الطلب», never English.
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

import { ACTIVITY_AR, CLAIM_ACTION_AR, CODED_METADATA_KEYS, METADATA_ONLY_ON, UNKNOWN_EVENT_AR, VALUE_AR, orderTimeline } from './order-timeline';
import { COURIER_SAID } from './couriers/courier-said';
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

/**
 * The text from the bracket at `open` to the one that closes it — strings skipped. With `flat`, whatever sits inside a NESTED
 * bracket of the same kind is blanked, so only the top level of an object is read.
 */
function bracketed(src: string, open: number, flat = false): string {
  const [o, c] = src[open] === '{' ? ['{', '}'] : ['(', ')'];
  let depth = 0;
  let out = '';
  for (let i = open; i < src.length; i++) {
    const ch = src[i];
    if (ch === "'" || ch === '"' || ch === '`') {
      const start = i;
      for (i++; i < src.length && src[i] !== ch; i++) if (src[i] === '\\') i++;
      const piece = src.slice(start, i + 1);
      out += flat && depth > 1 ? ' '.repeat(piece.length) : piece;
      continue;
    }
    if (ch === o) depth++;
    out += flat && depth > 1 ? ' ' : ch;
    if (ch === c && --depth === 0) return out;
  }
  return out;
}
const callText = (src: string, open: number) => bracketed(src, open);

/**
 * `const NAME = 'VALUE'` and `const NAME = { KEY: 'VALUE', … }` anywhere in src — every value a name can stand for. A name
 * declared in two files keeps the values of both (merged, never overwritten); an object is read at its top level only.
 */
const STRINGS = new Map<string, Set<string>>();
const OBJECTS = new Map<string, Map<string, Set<string>>>();
for (const { src } of FILES) {
  for (const m of src.matchAll(/\bconst\s+([A-Z][A-Z0-9_]*)\s*(?::[^=\n]+)?=\s*'([^']+)'/g)) {
    STRINGS.set(m[1], (STRINGS.get(m[1]) ?? new Set()).add(m[2]));
  }
  for (const m of src.matchAll(/\bconst\s+([A-Z][A-Z0-9_]*)\s*(?::[^=\n]+)?=\s*\{/g)) {
    const body = bracketed(src, m.index! + m[0].length - 1, true);
    const pairs = OBJECTS.get(m[1]) ?? new Map<string, Set<string>>();
    for (const p of body.matchAll(/([A-Z][A-Z0-9_]*)\s*:\s*'([^']+)'/g)) pairs.set(p[1], (pairs.get(p[1]) ?? new Set()).add(p[2]));
    OBJECTS.set(m[1], pairs);
  }
}
/** Every object a writer or a declaration reads by name — each must give at least one code. */
const OBJECTS_READ = new Set<string>();

/** One value expression → the codes it stands for, or null when it is not a literal or a named constant. */
function resolve(value: string): string[] | null {
  const v = value.trim().replace(/\s+as\s+const$/, '');
  const literal = /^'([^']*)'$/.exec(v);
  if (literal) return [literal[1]];
  const all = /^([A-Z][A-Z0-9_]*)\.\*$/.exec(v);
  if (all) {
    OBJECTS_READ.add(all[1]);
    const codes = [...(OBJECTS.get(all[1])?.values() ?? [])].flatMap((set) => [...set]);
    return codes.length ? codes : null;
  }
  const member = /^([A-Z][A-Z0-9_]*)\.([A-Z][A-Z0-9_]*)$/.exec(v);
  if (member) {
    OBJECTS_READ.add(member[1]);
    const codes = OBJECTS.get(member[1])?.get(member[2]);
    return codes?.size ? [...codes] : null;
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

interface Write { rel: string; expr: string; codes: string[] | null; call: string }
const usedDeclarations = new Set<string>();

/** Every write of `model` in src (`create / createMany / upsert`), with the codes its `action` can carry. */
function writersOf(model: string, declared: Record<string, string[]>): Write[] {
  const writes: Write[] = [];
  for (const { rel, src } of FILES) {
    for (const m of src.matchAll(new RegExp(`\\.${model}\\s*\\.\\s*(?:create|createMany|upsert)\\s*\\(`, 'g'))) {
      const call = callText(src, m.index! + m[0].length - 1);
      const exprs = [...call.matchAll(/\baction\s*:\s*([^,\n}]+)/g)].map((a) => a[1]);
      if (!exprs.length && /[{,]\s*action\s*[,}\n]/.test(call)) exprs.push('action');
      if (!exprs.length) writes.push({ rel, expr: '', codes: null, call });
      for (const expr of exprs) {
        for (const value of valuesOf(expr)) {
          const direct = resolve(value);
          const key = `${rel}|${value.trim()}`;
          const named = declared[key]?.map(resolve);
          if (named) usedDeclarations.add(key);
          const codes = direct ?? (named && named.every(Boolean) ? named.flatMap((d) => d!) : null);
          writes.push({ rel, expr: value.trim(), codes, call });
        }
      }
    }
  }
  return writes;
}
const codesOf = (writes: Write[]) => [...new Set(writes.flatMap((w) => w.codes ?? []))].sort();

const WRITES = writersOf('orderActivity', DECLARED);
const CODES = codesOf(WRITES);
const CLAIM_WRITES = writersOf('orderClaimHistory', {});
const CLAIM_CODES = codesOf(CLAIM_WRITES);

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

  it('every object a writer or a declaration reads by name gives at least one code (an empty read would excuse everything)', () => {
    expect(OBJECTS_READ.size).toBeGreaterThan(0);
    expect([...OBJECTS_READ].filter((name) => !(OBJECTS.get(name)?.size))).toEqual([]);
  });

  it('a nested object is read at its top level, and a name declared twice keeps both (the scan itself, on a sample)', () => {
    const sample = "const SAMPLE = { A: 'X', INNER: { B: 'NOT_TOP' }, C: 'Y' };";
    const body = bracketed(sample, sample.indexOf('{'), true);
    expect([...body.matchAll(/([A-Z][A-Z0-9_]*)\s*:\s*'([^']+)'/g)].map((p) => p[2])).toEqual(['X', 'Y']);
    expect(STRINGS.get('SHIP_HOLD_RELEASED')).toEqual(new Set(['SHIP_HOLD_RELEASED']));
  });
});

describe('every code a writer can put on the order reads as Arabic words on its timeline', () => {
  it('STATUS_CHANGED is never a line of its own — the status log says it', async () => {
    expect(await titleOf('STATUS_CHANGED')).toEqual([]);
  });

  it.each(CODES.filter((c) => c !== 'STATUS_CHANGED'))('«%s» has words of its own — not the fallback, not itself, no code-shaped word', async (code) => {
    // The courier's word is read from the row itself (`courierSaidTitle`); every other code needs its own entry.
    if (code !== COURIER_SAID) expect(Object.hasOwn(ACTIVITY_AR, code), `${code} has no entry in ACTIVITY_AR`).toBe(true);
    const [title] = await titleOf(code);
    expect(title, `${code} reads the fallback`).not.toBe(UNKNOWN_EVENT_AR);
    expect(title).not.toBe(code);
    expect(title).toMatch(ARABIC);
    expect(title).not.toMatch(CODE_SHAPED);
  });

  it('the two the owner saw read as he would say them', async () => {
    expect(await titleOf('SHIP_HOLD_SET')).toEqual(['إيقاف شحن الطلب']);
    expect(await titleOf('SHIP_HOLD_RELEASED')).toEqual(['رفع إيقاف الشحن — رجع الطلب للشحن']);
  });
});

describe('every action a writer can put on the ownership log reads as words of its own', () => {
  it('the scan found the claim writers and their actions (a sweep over nothing proves nothing)', () => {
    expect(CLAIM_WRITES.length).toBeGreaterThan(10);
    expect(CLAIM_CODES).toEqual(expect.arrayContaining(['CLAIMED', 'RELEASED', 'TRANSFERRED']));
    expect(CLAIM_WRITES.filter((w) => !w.codes).map((w) => `${w.rel}: action ${w.expr || '(none found)'}`)).toEqual([]);
  });

  it.each(CLAIM_CODES)('«%s» has words of its own in CLAIM_ACTION_AR — not the fallback', async (code) => {
    expect(Object.hasOwn(CLAIM_ACTION_AR, code), `${code} has no entry in CLAIM_ACTION_AR`).toBe(true);
    db.orderClaimHistory.findMany.mockResolvedValue([
      { id: 'c1', createdAt: new Date('2026-12-17T10:00:00Z'), action: code, userId: 'u1', reason: null, metadata: null },
    ]);
    const [event] = await orderTimeline(db as never, 'o1');
    expect(event.title, `${code} reads the fallback`).not.toBe(UNKNOWN_EVENT_AR);
    expect(event.title).toMatch(ARABIC);
    expect(event.title).not.toMatch(CODE_SHAPED);
  });
});

describe('«صلّح الطلب» says which outcome was forced', () => {
  it('a forced refusal and a forced partial delivery each say their own word', async () => {
    expect(await titleOf('MATCHING_FORCED_OUTCOME', JSON.stringify({ kind: 'REFUSE' }))).toEqual(['نتيجة انفرضت من مطابقة الكشف: رفض']);
    expect(await titleOf('MATCHING_FORCED_OUTCOME', JSON.stringify({ kind: 'PARTIAL' }))).toEqual(['نتيجة انفرضت من مطابقة الكشف: تسليم جزئي']);
  });

  it('NEGATIVE: no kind, an unknown kind, or metadata that is not JSON keeps the words that name both', async () => {
    const both = ['نتيجة انفرضت من مطابقة الكشف (رفض أو تسليم جزئي)'];
    expect(await titleOf('MATCHING_FORCED_OUTCOME')).toEqual(both);
    expect(await titleOf('MATCHING_FORCED_OUTCOME', JSON.stringify({ kind: 'SOMETHING' }))).toEqual(both);
    expect(await titleOf('MATCHING_FORCED_OUTCOME', '{not json')).toEqual(both);
  });
});

describe('«تسجيل التسليم» says what the door recorded — full, partial or returned (item و)', () => {
  const doorTitle = async (newStatus: string | null) => {
    db.orderActivity.findMany.mockResolvedValue([
      { id: 'a1', createdAt: new Date('2026-12-17T10:00:00Z'), action: 'PARTIAL_DELIVERY_RECORDED', userId: 'u1', newStatus, metadata: '{}' },
    ]);
    return (await orderTimeline(db as never, 'o1')).map((e) => e.title);
  };
  it('a full delivery is no longer called partial', async () => {
    expect(await doorTitle('DELIVERED')).toEqual(['تسجيل تسليم كامل']);
  });
  it('a partial delivery and a return each say their own word', async () => {
    expect(await doorTitle('PARTIALLY_DELIVERED')).toEqual(['تسجيل تسليم جزئي']);
    expect(await doorTitle('RETURNED')).toEqual(['تسجيل مرتجع']);
  });
  it('NEGATIVE: an old row with no status, or one we do not know, keeps neutral words — never «جزئي»', async () => {
    for (const status of [null, 'SOMETHING']) {
      const [title] = await doorTitle(status);
      expect(title).toBe('تسجيل نتيجة التسليم');
      expect(title).not.toContain('جزئي');
    }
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

describe('the details a line shows: every literal a writer stores under a scoped key reads in Arabic', () => {
  /** For each scoped key: the quoted literals the writers of its actions store under it, file by file. */
  const stored = new Map<string, Map<string, Set<string>>>();
  for (const [key, actions] of Object.entries(METADATA_ONLY_ON)) {
    const byValue = new Map<string, Set<string>>();
    for (const w of WRITES) {
      if (!w.codes?.some((c) => actions.includes(c))) continue;
      for (const m of w.call.matchAll(new RegExp(`[{,\\s]${key}\\s*:\\s*([^,\\n}]+)`, 'g'))) {
        for (const lit of m[1].matchAll(/'([^']*)'/g)) byValue.set(lit[1], (byValue.get(lit[1]) ?? new Set()).add(w.rel));
      }
      // `{ key, … }` shorthand stores a variable: nothing literal to read.
    }
    stored.set(key, byValue);
  }
  const writesKey = (key: string) =>
    WRITES.some((w) => w.codes?.some((c) => METADATA_ONLY_ON[key].includes(c)) && new RegExp(`[{,\\s]${key}\\s*[:,}]`).test(w.call));

  it('every scoped key is still stored by a writer of its actions (a stale scope would excuse nothing)', () => {
    expect(Object.keys(METADATA_ONLY_ON).filter((key) => !writesKey(key))).toEqual([]);
  });

  it('the scan finds the goods’ three codes in the hold doors (a sweep over nothing proves nothing)', () => {
    expect([...(stored.get('stock')?.keys() ?? [])].sort()).toEqual(['KEPT', 'RELEASED', 'RESERVED_AGAIN']);
  });

  it('every coded key is scoped, and every literal under it has words of its own — not itself, not code-shaped', () => {
    for (const key of CODED_METADATA_KEYS) {
      expect(Object.hasOwn(METADATA_ONLY_ON, key), `${key} is coded but not scoped`).toBe(true);
      for (const [value, files] of stored.get(key) ?? []) {
        const words = VALUE_AR[key]?.[value];
        expect(words, `${key}: '${value}' (${[...files].join(', ')}) has no words in VALUE_AR`).toBeTruthy();
        expect(words).toMatch(ARABIC);
        expect(words).not.toMatch(CODE_SHAPED);
      }
    }
  });

  it('every literal under any scoped key reads in Arabic — its words, or Arabic text as written', () => {
    const raw: string[] = [];
    for (const [key, byValue] of stored) {
      for (const [value, files] of byValue) {
        const words = VALUE_AR[key]?.[value] ?? value;
        if (!ARABIC.test(words) || CODE_SHAPED.test(words)) raw.push(`${key}: '${value}' (${[...files].join(', ')})`);
      }
    }
    expect(raw).toEqual([]);
  });
});
