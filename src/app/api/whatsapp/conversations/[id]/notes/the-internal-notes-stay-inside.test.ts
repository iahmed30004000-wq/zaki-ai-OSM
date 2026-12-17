import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «ملاحظات داخلية» ON A WHATSAPP CONVERSATION STAY INSIDE (the owner, 17/12).
 *
 *  1. They are read and written only on a conversation the person can open: her company, the scope of her `whatsapp.view`
 *     («المسندة إليه» = hers and the unassigned ones) and «الواتساب للأردن بس» — anything else is «غير موجودة», as reading it is.
 *  2. Reading is the inbox's key; WRITING is `whatsapp.send` (whoever may answer the customer may write one).
 *  3. Append-only: no PATCH, no DELETE; a note keeps its author; the audit row never carries the words; at most 30 a minute
 *     per person; read 50 at a time, the page before through a cursor on (createdAt, id).
 *  4. They never leave the building: the notes door is the only code that reads the table, and nothing the order bot or a model is
 *     sent reads it.
 * ═══════════════════════════════════════════════════════════════════════
 */

const h = vi.hoisted(() => ({
  db: {
    whatsAppConversation: { findFirst: vi.fn() },
    whatsAppConversationNote: { findMany: vi.fn(), create: vi.fn() },
  },
  who: { current: null as unknown },
  held: new Set<string>(),
  here: { here: true, only: null as string[] | null },
  audit: vi.fn(async (..._a: unknown[]) => undefined),
  rl: vi.fn((_key: string) => ({ allowed: true, remaining: 1, retryAfterSec: 0 })),
}));

vi.mock('@/lib/db', () => ({ db: h.db }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => h.audit(...a) }));
vi.mock('@/lib/whatsapp/here', () => ({ whatsappHere: async () => h.here }));
vi.mock('@/lib/rate-limit', () => ({ rateLimit: (key: string) => h.rl(key) }));
vi.mock('@/lib/auth', () => ({
  requirePermission: async (k: string) => {
    if (!h.held.has(k)) throw new Error(`Forbidden: missing required permission ${k}`);
    return h.who.current;
  },
  requireCompanyTenant: async () => ({ user: h.who.current, companyId: 'c1' }),
  tenantOf: async (user: unknown) => ({ user, companyId: 'c1' }),
}));

import { attachGrants } from '@/lib/authorization';
import type { SessionUser } from '@/types/auth';
import * as door from './route';

type G = Record<string, { scope: 'ALL_COMPANY' | 'ASSIGNED' }>;
const person = (id: string, grants: G): SessionUser =>
  attachGrants({ id, name: 'سارة', role: 'MODERATOR', status: 'ACTIVE', companyId: 'c1', permissions: Object.keys(grants) } as unknown as SessionUser, {
    fullAccess: false,
    grants,
  });
const ALL: G = { 'whatsapp.view': { scope: 'ALL_COMPANY' }, 'whatsapp.send': { scope: 'ALL_COMPANY' } };
const params = (id = 'cv1') => ({ params: Promise.resolve({ id }) });
const post = (body: unknown) => new Request('http://x/notes', { method: 'POST', body: JSON.stringify(body) });
const CONV = { id: 'cv1', customerPhone: '962790000000', assignedUserId: null, assignedAt: null, assignedTo: null };

beforeEach(() => {
  vi.clearAllMocks();
  h.who.current = person('me', ALL);
  h.held = new Set(['whatsapp.view', 'whatsapp.send']);
  h.here = { here: true, only: null };
  h.rl.mockImplementation(() => ({ allowed: true, remaining: 1, retryAfterSec: 0 }));
  h.db.whatsAppConversation.findFirst.mockResolvedValue(CONV);
  h.db.whatsAppConversationNote.findMany.mockResolvedValue([
    { id: 'n2', body: 'الثانية', authorId: 'u2', createdAt: new Date('2026-12-17T10:00:00Z'), author: { name: 'ريم' } },
    { id: 'n1', body: 'الأولى', authorId: null, createdAt: new Date('2026-12-17T09:00:00Z'), author: null },
  ]);
  h.db.whatsAppConversationNote.create.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
    id: 'n9', createdAt: new Date('2026-12-17T11:00:00Z'), ...data,
  }));
});

describe('1 · only on a conversation she can open', () => {
  it('the conversation is looked up in her own company', async () => {
    await door.GET(new Request('http://x'), params());
    expect(h.db.whatsAppConversation.findFirst.mock.calls[0][0].where).toMatchObject({ id: 'cv1', companyId: 'c1' });
  });

  it('another company’s conversation (not found in hers) is 404 for reading and writing, and nothing is written', async () => {
    h.db.whatsAppConversation.findFirst.mockResolvedValue(null);
    expect((await door.GET(new Request('http://x'), params('other'))).status).toBe(404);
    expect((await door.POST(post({ body: 'ملاحظة' }), params('other'))).status).toBe(404);
    expect(h.db.whatsAppConversationNote.findMany).not.toHaveBeenCalled();
    expect(h.db.whatsAppConversationNote.create).not.toHaveBeenCalled();
  });

  it('«المسندة إليه» asks for hers and the unassigned ones only — the same filter as reading the conversation', async () => {
    h.who.current = person('me', { ...ALL, 'whatsapp.view': { scope: 'ASSIGNED' } });
    await door.POST(post({ body: 'ملاحظة' }), params());
    expect(h.db.whatsAppConversation.findFirst.mock.calls[0][0].where.AND).toEqual([{ OR: [{ assignedUserId: 'me' }, { assignedUserId: null }] }]);
  });

  it('a store the company’s number does not serve, or a number of a country it does not serve, is 404', async () => {
    h.here = { here: false, only: ['962'] };
    expect((await door.GET(new Request('http://x'), params())).status).toBe(404);
    h.here = { here: true, only: ['963'] };
    expect((await door.POST(post({ body: 'ملاحظة' }), params())).status).toBe(404);
    expect(h.db.whatsAppConversationNote.create).not.toHaveBeenCalled();
  });
});

describe('2 · reading is the inbox’s key, writing is the send key', () => {
  it('reads the thread oldest first, with each author’s name', async () => {
    const res = await door.GET(new Request('http://x'), params());
    expect(res.status).toBe(200);
    const d = await res.json();
    expect(d.notes.map((n: { id: string }) => n.id)).toEqual(['n1', 'n2']);
    expect(d.notes[1]).toMatchObject({ body: 'الثانية', authorName: 'ريم' });
    expect(h.db.whatsAppConversationNote.findMany.mock.calls[0][0].where).toEqual({ conversationId: 'cv1', companyId: 'c1' });
  });

  it('without whatsapp.send a note cannot be written', async () => {
    h.held = new Set(['whatsapp.view']);
    const res = await door.POST(post({ body: 'ملاحظة' }), params());
    expect(res.status).toBe(403);
    expect(h.db.whatsAppConversationNote.create).not.toHaveBeenCalled();
  });

  it('with it, the note is written trimmed, in her company and conversation, under her name', async () => {
    const res = await door.POST(post({ body: '  الزبون بدّه يتصل بعد العصر  ' }), params());
    expect(res.status).toBe(201);
    expect(h.db.whatsAppConversationNote.create.mock.calls[0][0].data).toEqual({
      companyId: 'c1', conversationId: 'cv1', body: 'الزبون بدّه يتصل بعد العصر', authorId: 'me',
    });
    expect((await res.json()).note).toMatchObject({ authorName: 'سارة', body: 'الزبون بدّه يتصل بعد العصر' });
  });

  it('a note shorter than 2 or longer than 2000 characters, or any other field, is refused in Arabic', async () => {
    for (const body of [{ body: ' x ' }, { body: 'ا'.repeat(2001) }, { body: 'ملاحظة', kind: 'x' }]) {
      const res = await door.POST(post(body), params());
      expect(res.status).toBe(400);
      expect((await res.json()).errorAr).toBeTruthy();
    }
    expect(h.db.whatsAppConversationNote.create).not.toHaveBeenCalled();
  });
});

describe('3 · append-only, and the audit row has no words', () => {
  it('a person writing too many notes in a minute is told to wait, per person, and nothing is written', async () => {
    h.rl.mockImplementation(() => ({ allowed: false, remaining: 0, retryAfterSec: 20 }));
    const res = await door.POST(post({ body: 'ملاحظة' }), params());
    expect(res.status).toBe(429);
    expect((await res.json()).errorAr).toContain('20');
    expect(h.rl).toHaveBeenCalledWith('wa-note:me');
    expect(h.db.whatsAppConversationNote.create).not.toHaveBeenCalled();
  });

  it('the latest 50, and «أقدم» asks for the 50 before the oldest one shown (createdAt, then id)', async () => {
    const at = (i: number) => new Date(Date.UTC(2026, 11, 17, 10, 0, 0) - i * 1000);
    h.db.whatsAppConversationNote.findMany.mockResolvedValue(
      Array.from({ length: 51 }, (_, i) => ({ id: `n${100 - i}`, body: 'x'.repeat(3), authorId: null, createdAt: at(i), author: null }))
    );
    const d = await (await door.GET(new Request('http://x'), params())).json();
    expect(d.notes).toHaveLength(50);
    expect(d.hasOlder).toBe(true);
    expect(d.notes[49].id).toBe('n100');
    const q = h.db.whatsAppConversationNote.findMany.mock.calls[0][0];
    expect(q.take).toBe(51);
    expect(q.orderBy).toEqual([{ createdAt: 'desc' }, { id: 'desc' }]);

    const c = new Date('2026-12-17T09:00:00.000Z');
    await door.GET(new Request(`http://x?beforeAt=${c.toISOString()}&beforeId=n7`), params());
    expect(h.db.whatsAppConversationNote.findMany.mock.calls[1][0].where).toEqual({
      conversationId: 'cv1', companyId: 'c1', AND: [{ OR: [{ createdAt: { lt: c } }, { createdAt: c, id: { lt: 'n7' } }] }],
    });
  });


  it('the door has no PATCH and no DELETE', () => {
    expect(Object.keys(door).sort()).toEqual(['GET', 'POST']);
  });

  it('the audit row says a note was written and its length, never its text', async () => {
    await door.POST(post({ body: 'رقمه التاني 0790000000' }), params());
    const row = h.audit.mock.calls[0][0] as Record<string, unknown>;
    expect(row).toMatchObject({ action: 'WHATSAPP_NOTE_ADDED', entity: 'WhatsAppConversation', entityId: 'cv1', userId: 'me' });
    expect(JSON.stringify(row)).not.toContain('0790000000');
  });
});

describe('4 · they never leave the building', () => {
  const root = join(process.cwd(), 'src');
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const f of readdirSync(dir)) {
      const p = join(dir, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(ts|tsx)$/.test(f) && !/\.test\.tsx?$/.test(f)) files.push(p);
    }
  };
  walk(root);

  it('only the notes door reads or writes the table', () => {
    const readers = files.filter((f) => /whatsAppConversationNote\b|whatsapp_conversation_notes/.test(readFileSync(f, 'utf8')));
    expect(readers.map((f) => f.slice(root.length + 1))).toEqual(['app/api/whatsapp/conversations/[id]/notes/route.ts']);
  });

  it('no query anywhere reaches the notes through a conversation or an author (no relation read, no `notes:` include)', () => {
    const offenders: string[] = [];
    for (const f of files) {
      const src = readFileSync(f, 'utf8');
      if (/\bwhatsappConversationNotes\b|\bwhatsappNotesWritten\b/.test(src)) offenders.push(`${f}: a relation to the notes`);
      for (const m of src.matchAll(/whatsAppConversation\.\w+\(\{[\s\S]{0,2000}?\n\s*\}\);/g)) {
        if (/\bnotes\s*:/.test(m[0])) offenders.push(`${f}: a whatsAppConversation query with notes`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('nothing the order bot, the sender or a model is built from mentions the notes', () => {
    const outward = files.filter((f) => /[\\/]lib[\\/](whatsapp[\\/](bot[\\/]|send\.ts|cloud-api\.ts)|ai[\\/-])/.test(f));
    expect(outward.length).toBeGreaterThan(3);
    for (const f of outward) expect(readFileSync(f, 'utf8'), f).not.toMatch(/\bnotes\s*:\s*(true\b|\{\s*(select|include|where|orderBy|take)\b)|ConversationNote/);
  });
});
