import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { stripComments } from './guard-source';

/**
 * «سجل الأحداث» NEVER PRINTS A CODE (the owner, on order SY1-2026-0263: the history read `SHIP_HOLD_SET` and
 * `SHIP_HOLD_RELEASED`).
 *
 * The order's history (`order-timeline.ts`) is drawn by three screens — the order window, «شغلي» on the phone, and the
 * order's journey in the distribution list — and every line of it names WHAT HAPPENED from a stored code: an activity's
 * `action`, a claim line's `action`, a status line's `statusType`, a note's `kind`. A code nobody wrote a word for used to
 * reach the screen as it is.
 *
 * This guard does not curate. It walks every writer of those four columns in the source, resolves each value it writes to
 * the code itself (a literal, or the constant it names), and puts every code through the REAL timeline: each must come
 * back as Arabic words of its own — not the code, not the generic «حدث بالنظام». A writer whose value the walk cannot
 * resolve must be declared below with the codes it can carry, or this fails.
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

import { orderTimeline, UNKNOWN_EVENT_AR } from './order-timeline';

const SRC = join(process.cwd(), 'src');
const rel = (p: string) => relative(process.cwd(), p).split(sep).join('/');

function filesUnder(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...filesUnder(p));
    else if (/\.tsx?$/.test(p) && !p.includes('.test.')) out.push(p);
  }
  return out;
}

const FILES = filesUnder(SRC).map((p) => ({ rel: rel(p), src: stripComments(readFileSync(p, 'utf8')) }));

/** Every `const NAME = 'CODE'` and every `const NAME = { KEY: 'CODE', … }` in the source: the names a writer may use. */
function constants(): { plain: Map<string, Set<string>>; objects: Map<string, Map<string, string>> } {
  const plain = new Map<string, Set<string>>();
  const objects = new Map<string, Map<string, string>>();
  for (const { src } of FILES) {
    for (const m of src.matchAll(/\bconst\s+([A-Z][A-Z0-9_]*)\s*(?::\s*[\w<>, ]+)?=\s*['"]([^'"\n]+)['"]/g)) {
      const set = plain.get(m[1]) ?? new Set<string>();
      set.add(m[2]);
      plain.set(m[1], set);
    }
    for (const m of src.matchAll(/\bconst\s+([A-Z][A-Z0-9_]*)\s*(?::\s*[^=\n]+)?=\s*\{([^{}]*)\}/g)) {
      const entries = new Map<string, string>();
      for (const e of m[2].matchAll(/([A-Z][A-Z0-9_]*)\s*:\s*['"]([^'"\n]+)['"]/g)) entries.set(e[1], e[2]);
      if (entries.size) objects.set(m[1], new Map([...(objects.get(m[1]) ?? []), ...entries]));
    }
  }
  return { plain, objects };
}

const CONST = constants();

/** One reference — `'CODE'`, `NAME`, `NAME.KEY` or a whole object `NAME` — as the codes it stands for. */
function resolveRef(ref: string): string[] {
  const literal = /^['"]([^'"]+)['"]$/.exec(ref);
  if (literal) return [literal[1]];
  const member = /^([A-Z][A-Z0-9_]*)\.([A-Z][A-Z0-9_]*)$/.exec(ref);
  if (member) {
    const v = CONST.objects.get(member[1])?.get(member[2]);
    return v ? [v] : [];
  }
  if (CONST.plain.has(ref)) return [...CONST.plain.get(ref)!];
  if (CONST.objects.has(ref)) return [...CONST.objects.get(ref)!.values()];
  return [];
}

/**
 * The writers whose value is not a literal or a constant: each with the codes it can carry, read from its callers. A key
 * that no longer matches a writer fails too, so the list cannot rot.
 */
const DECLARED: Record<string, string[]> = {
  // `const code = NOT_MENTIONED_ACTIVITY[action]` — one of the three answers.
  'src/app/api/finance/statements/[id]/matches/[matchId]/order-action/route.ts|code': ['NOT_MENTIONED_ACTIVITY'],
  // `rewriteOffer`'s rule: the landing page's own swap, the chat's and the WhatsApp bot's offer change.
  'src/lib/v1/landing-door.ts|rule.action': ['OFFER_SWAP_ACTION', 'CHAT_ACTION.OFFER', 'BOT_ACTION.OFFER'],
  // The amend door: the replies system's edit, or the WhatsApp bot's own edit.
  'src/lib/v1/order-amend.ts|as.action ?? AMEND_ACTION': ['AMEND_ACTION', 'BOT_ACTION.EDITED'],
  // The three stories of a swapped parcel.
  'src/lib/parcel-swap.ts|<shorthand>': ['SWAP_ACTION', "'SWAP_BOX_GIVEN'"],
  // `chatLine` — every decision of the landing confirmation chat.
  'src/lib/v1/landing-chat.ts|<shorthand>': ['CHAT_ACTION'],
};

interface Written { file: string; expr: string; codes: string[] }

/** Every value written to `<model>.<field>` by a `create`/`createMany`/`upsert` in the source. */
function writtenTo(model: string, field: string): Written[] {
  const out: Written[] = [];
  for (const { rel: file, src } of FILES) {
    const call = new RegExp(`\\b${model}\\.(create|createMany|upsert)\\s*\\(`, 'g');
    for (const m of src.matchAll(call)) {
      let i = m.index! + m[0].length;
      let depth = 1;
      while (i < src.length && depth) {
        if (src[i] === '(') depth++;
        else if (src[i] === ')') depth--;
        i++;
      }
      const body = src.slice(m.index!, i);
      const values = [...body.matchAll(new RegExp(`\\b${field}\\s*(?::\\s*([^,\\n}]+)|(?=\\s*[,\\n}]))`, 'g'))].map((x) =>
        (x[1] ?? '<shorthand>').trim()
      );
      if (!values.length) out.push({ file, expr: '<none>', codes: [] });
      for (const expr of values) {
        const declared = DECLARED[`${file}|${expr}`];
        if (declared) {
          out.push({ file, expr, codes: declared.flatMap(resolveRef) });
          continue;
        }
        // A literal, a constant, or a ternary / `??` of them (a ternary's condition is not a value). Anything else (a lower-case
        // name) the walk cannot read.
        const value = /^[^?'"]*\?(?!\?)(.*)$/s.exec(expr)?.[1] ?? expr;
        const refs = [...value.matchAll(/'[^']+'|"[^"]+"|\b[A-Z][A-Z0-9_]*(?:\.[A-Z][A-Z0-9_]*)?\b/g)].map((r) => r[0]);
        const rest = value.replace(/'[^']+'|"[^"]+"|\b[A-Z][A-Z0-9_]*(?:\.[A-Z][A-Z0-9_]*)?\b|[?:\s()]/g, '');
        const codes = refs.flatMap(resolveRef);
        out.push({ file, expr, codes: rest || codes.length < refs.length || !refs.length ? [] : codes });
      }
    }
  }
  return out;
}

const at = (iso: string) => new Date(iso);

beforeEach(() => {
  vi.clearAllMocks();
  for (const table of Object.values(db)) table.findMany.mockResolvedValue([]);
});

/** A title is words when it is not the code, not the generic fallback, and holds no Latin code. */
const isWords = (title: string, code: string) =>
  title !== code && title !== UNKNOWN_EVENT_AR && /[\u0600-\u06FF]/.test(title) && !/\b[A-Z][A-Z0-9]*_[A-Z0-9_]+\b/.test(title);

describe('every code that can reach the order history has Arabic words', () => {
  const activities = writtenTo('orderActivity', 'action');

  it('the walk reads every writer of an activity (or declares it)', () => {
    const unread = activities.filter((w) => !w.codes.length).map((w) => `${w.file}: action = ${w.expr}`);
    expect(unread, 'a writer of order_activities whose action this guard cannot read — add it to DECLARED').toEqual([]);
    // Not vacuous: the walk sees the writers it must see.
    expect(activities.length).toBeGreaterThan(80);
    const all = new Set(activities.flatMap((w) => w.codes));
    for (const code of ['SHIP_HOLD_SET', 'SHIP_HOLD_RELEASED', 'ORDER_CREATED', 'LANDING_CHAT_CONFIRMED', 'STATEMENT_AWAIT_LATER', 'WHATSAPP_BOT_EDITED']) {
      expect(all.has(code), code).toBe(true);
    }
    const stale = Object.keys(DECLARED).filter((k) => !activities.some((w) => `${w.file}|${w.expr}` === k));
    expect(stale, 'a DECLARED writer that no longer exists').toEqual([]);
  });

  it('every activity code reads as words on the timeline', async () => {
    const codes = [...new Set(activities.flatMap((w) => w.codes))].sort();
    db.orderActivity.findMany.mockResolvedValue(
      codes.map((action, i) => ({ id: `a${i}`, createdAt: at('2026-12-01T10:00:00Z'), action, userId: null, metadata: null }))
    );
    const events = await orderTimeline(db as never, 'o1');
    const byId = new Map(events.map((e) => [e.id, e.title]));
    // STATUS_CHANGED is never drawn (the status line says it).
    const raw = codes
      .map((code, i) => ({ code, title: byId.get(`ac_a${i}`) }))
      .filter(({ code, title }) => code !== 'STATUS_CHANGED' && !(title && isWords(title, code)))
      .map(({ code, title }) => `${code} → ${title}`);
    expect(raw, 'an activity code the order history would print as it is').toEqual([]);
  });

  it('every claim line, status line and note kind reads as words', async () => {
    const claims = writtenTo('orderClaimHistory', 'action');
    const types = writtenTo('orderStatusLog', 'statusType');
    // The two notes doors take the kind from the shared list; every other writer writes a literal.
    const kinds = writtenTo('orderNote', 'kind').filter((w) => w.expr !== 'parsed.data.kind');
    const { NOTE_KINDS } = await import('./order-notes');
    const claimCodes = [...new Set(claims.flatMap((w) => w.codes))];
    // The migration's helper writes its `statusType` through a parameter: CONFIRMATION and SHIPPING, both below.
    const typeCodes = [...new Set([...types.flatMap((w) => w.codes), 'CONFIRMATION', 'SHIPPING', 'SETTLEMENT', 'LEGACY'])];
    const kindCodes = [...new Set([...kinds.flatMap((w) => w.codes), ...NOTE_KINDS])];
    expect(claimCodes).toEqual(expect.arrayContaining(['CLAIMED', 'RELEASED', 'TRANSFERRED', 'OVERRIDDEN']));

    db.orderClaimHistory.findMany.mockResolvedValue(
      claimCodes.map((action, i) => ({ id: `c${i}`, createdAt: at('2026-12-01T10:00:00Z'), action, userId: 'u1', reason: null, metadata: null }))
    );
    db.orderStatusLog.findMany.mockResolvedValue(
      typeCodes.map((statusType, i) => ({
        id: `s${i}`, createdAt: at('2026-12-01T10:00:00Z'), statusType, previousValue: 'NEW', newValue: 'CONFIRMED', changedById: 'u1', note: null,
      }))
    );
    db.orderNote.findMany.mockResolvedValue(
      kindCodes.map((kind, i) => ({ id: `n${i}`, createdAt: at('2026-12-01T10:00:00Z'), kind, body: 'نص', authorId: 'u1' }))
    );
    db.user.findMany.mockResolvedValue([{ id: 'u1', name: 'سارة' }]);
    const events = await orderTimeline(db as never, 'o1');
    const title = new Map(events.map((e) => [e.id, e.title]));
    const raw = [
      ...claimCodes.map((c, i) => ({ c, t: title.get(`cl_c${i}`) })),
      ...typeCodes.map((c, i) => ({ c, t: title.get(`st_s${i}`) })),
      ...kindCodes.map((c, i) => ({ c, t: title.get(`nt_n${i}`) })),
    ]
      .filter(({ c, t }) => !(t && isWords(t, c) && !t.includes(c)))
      .map(({ c, t }) => `${c} → ${t}`);
    expect(raw, 'a claim, status or note code the order history would print as it is').toEqual([]);
  });
});

describe('the hold of a shipment, as the owner saw it on SY1-2026-0263', () => {
  it('reads «إيقاف شحن طلب» and «رفع إيقاف شحن طلب», never the code', async () => {
    db.orderActivity.findMany.mockResolvedValue([
      { id: 'h1', createdAt: at('2026-12-01T10:00:00Z'), action: 'SHIP_HOLD_SET', userId: null, metadata: JSON.stringify({ until: '2026-12-03', stock: 'KEPT' }) },
      { id: 'h2', createdAt: at('2026-12-02T10:00:00Z'), action: 'SHIP_HOLD_RELEASED', userId: null, metadata: JSON.stringify({ stock: 'RESERVED_AGAIN' }) },
    ]);
    const events = await orderTimeline(db as never, 'o1');
    expect(events.map((e) => e.title)).toEqual(['إيقاف شحن طلب', 'رفع إيقاف شحن طلب']);
    for (const e of events) expect(`${e.title} ${e.detail ?? ''}`).not.toMatch(/SHIP_HOLD|KEPT|RESERVED_AGAIN/);
  });

  it('a code nobody wrote a word for reads «حدث بالنظام», never itself', async () => {
    db.orderActivity.findMany.mockResolvedValue([
      { id: 'u1', createdAt: at('2026-12-01T10:00:00Z'), action: 'SOMETHING_NOBODY_NAMED', userId: null, metadata: null },
    ]);
    db.orderClaimHistory.findMany.mockResolvedValue([
      { id: 'u2', createdAt: at('2026-12-01T11:00:00Z'), action: 'SOMETHING_ELSE', userId: 'u1', reason: null, metadata: null },
    ]);
    const events = await orderTimeline(db as never, 'o1');
    expect(events.map((e) => e.title)).toEqual(['حدث بالنظام', 'حدث بالنظام']);
    for (const e of events) expect(JSON.stringify(e)).not.toMatch(/SOMETHING/);
  });
});
