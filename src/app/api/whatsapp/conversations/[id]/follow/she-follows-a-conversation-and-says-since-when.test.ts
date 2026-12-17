import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * «أنا بتابعها» / «اتركها» (the owner, 17/12) — AND THE SUPERVISOR'S «مُسندة إلى» KEEPS THE SAME FOLLOWER AND TIME.
 *
 *  · «أنا بتابعها» on a free conversation makes her its follower, now; on her own changes nothing (the time stays).
 *  · somebody else follows it → 409 «بتتابعها <اسمها>», unless she holds `whatsapp.assign` (then she takes it over).
 *  · two presses at the same moment: the write is conditional on the follower read, the slower one is the same 409.
 *  · «اتركها» leaves only her own follow; somebody else's is 409, and nothing is written.
 *  · the send key is needed, and only on a conversation she can open (404 otherwise).
 *  · the assign door sets `assignedAt` when the person changes, keeps it when the same one is chosen, clears it with her, and tells
 *    the new person (never the supervisor about her own choice).
 * ═══════════════════════════════════════════════════════════════════════
 */

const h = vi.hoisted(() => ({
  db: {
    whatsAppConversation: { findFirst: vi.fn(), updateMany: vi.fn(), update: vi.fn() },
    user: { findFirst: vi.fn() },
  },
  who: { current: null as unknown },
  held: new Set<string>(),
  audit: vi.fn(async (..._a: unknown[]) => undefined),
  told: vi.fn(async (..._a: unknown[]) => 1),
  previous: vi.fn(async (..._a: unknown[]) => 1),
  here: { here: true, only: null as string[] | null },
}));

vi.mock('@/lib/db', () => ({ db: h.db }));
vi.mock('@/lib/audit', () => ({ logAudit: (...a: unknown[]) => h.audit(...a) }));
vi.mock('@/lib/whatsapp/here', () => ({ whatsappHere: async () => h.here }));
vi.mock('@/lib/whatsapp/following', () => ({
  tellAssignee: (...a: unknown[]) => h.told(...a),
  tellPreviousFollower: (...a: unknown[]) => h.previous(...a),
}));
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
import { POST as follow } from './route';
import { POST as assign } from '../assign/route';

type G = Record<string, { scope: 'ALL_COMPANY' | 'ASSIGNED' }>;
const person = (id: string, grants: G): SessionUser =>
  attachGrants({ id, name: 'سارة', role: 'MODERATOR', status: 'ACTIVE', companyId: 'c1', permissions: Object.keys(grants) } as unknown as SessionUser, {
    fullAccess: false,
    grants,
  });
const AGENT: G = { 'whatsapp.view': { scope: 'ALL_COMPANY' }, 'whatsapp.send': { scope: 'ALL_COMPANY' } };
const SUPERVISOR: G = { ...AGENT, 'whatsapp.assign': { scope: 'ALL_COMPANY' } };
const params = (id = 'cv1') => ({ params: Promise.resolve({ id }) });
const press = (body: unknown) => new Request('http://x/follow', { method: 'POST', body: JSON.stringify(body) });
const EARLIER = new Date('2026-12-17T08:00:00Z');
const conv = (over: Record<string, unknown> = {}) => ({
  id: 'cv1', customerPhone: '962790000000', assignedUserId: null, assignedAt: null, assignedTo: null, ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  h.who.current = person('me', AGENT);
  h.held = new Set(['whatsapp.view', 'whatsapp.send']);
  h.here = { here: true, only: null };
  h.db.whatsAppConversation.findFirst.mockResolvedValue(conv());
  h.db.whatsAppConversation.updateMany.mockResolvedValue({ count: 1 });
});

describe('«أنا بتابعها»', () => {
  it('on a free conversation: she follows it from now, the write is conditional on nobody following, and it is audited', async () => {
    const before = Date.now();
    const res = await follow(press({ follow: true }), params());
    expect(res.status).toBe(200);
    const d = await res.json();
    expect(d).toMatchObject({ ok: true, assignedUserId: 'me', assignedTo: { id: 'me', name: 'سارة' } });
    expect(new Date(d.assignedAt).getTime()).toBeGreaterThanOrEqual(before);
    const call = h.db.whatsAppConversation.updateMany.mock.calls[0][0];
    expect(call.where).toEqual({ id: 'cv1', companyId: 'c1', assignedUserId: null });
    expect(call.data.assignedUserId).toBe('me');
    expect(call.data.assignedAt).toBeInstanceOf(Date);
    expect(h.audit.mock.calls[0][0]).toMatchObject({ action: 'WHATSAPP_CONVERSATION_FOLLOWED', previousData: { assignedUserId: null }, newData: { assignedUserId: 'me' } });
  });

  it('on her own: nothing is written and the time she started stays', async () => {
    h.db.whatsAppConversation.findFirst.mockResolvedValue(conv({ assignedUserId: 'me', assignedAt: EARLIER, assignedTo: { id: 'me', name: 'سارة' } }));
    const d = await (await follow(press({ follow: true }), params())).json();
    expect(d.assignedAt).toBe(EARLIER.toISOString());
    expect(h.db.whatsAppConversation.updateMany).not.toHaveBeenCalled();
  });

  it('somebody else follows it: 409 with her name, and nothing is written', async () => {
    h.db.whatsAppConversation.findFirst.mockResolvedValue(conv({ assignedUserId: 'reem', assignedAt: EARLIER, assignedTo: { id: 'reem', name: 'ريم' } }));
    const res = await follow(press({ follow: true }), params());
    expect(res.status).toBe(409);
    const d = await res.json();
    expect(d.code).toBe('FOLLOWED_BY_OTHER');
    expect(d.errorAr).toContain('بتتابعها ريم');
    expect(h.db.whatsAppConversation.updateMany).not.toHaveBeenCalled();
  });

  it('…unless she holds whatsapp.assign: then she takes it over, conditional on the follower she saw', async () => {
    h.who.current = person('me', SUPERVISOR);
    h.db.whatsAppConversation.findFirst.mockResolvedValue(conv({ assignedUserId: 'reem', assignedAt: EARLIER, assignedTo: { id: 'reem', name: 'ريم' } }));
    const res = await follow(press({ follow: true }), params());
    expect(res.status).toBe(200);
    expect(h.db.whatsAppConversation.updateMany.mock.calls[0][0].where).toEqual({ id: 'cv1', companyId: 'c1', assignedUserId: 'reem' });
    // …and the one who followed it is told who took it (ids and the taker's name; no customer).
    await vi.waitFor(() =>
      expect(h.previous).toHaveBeenCalledWith({ companyId: 'c1', conversationId: 'cv1', previousId: 'reem', actorId: 'me', actorName: 'سارة' })
    );
  });

  it('following a free conversation tells nobody that it was taken', async () => {
    await follow(press({ follow: true }), params());
    await new Promise((r) => setTimeout(r, 0));
    expect(h.previous).not.toHaveBeenCalled();
  });

  it('two presses at once: the one whose write found the follower changed is the same 409, naming who won', async () => {
    h.db.whatsAppConversation.updateMany.mockResolvedValue({ count: 0 });
    h.db.whatsAppConversation.findFirst
      .mockResolvedValueOnce(conv())
      .mockResolvedValueOnce({ assignedTo: { id: 'reem', name: 'ريم' } });
    const res = await follow(press({ follow: true }), params());
    expect(res.status).toBe(409);
    expect((await res.json()).errorAr).toContain('ريم');
    expect(h.audit).not.toHaveBeenCalled();
  });
});

describe('«اتركها»', () => {
  it('leaves her own follow: follower and time cleared, conditional on it still being hers, audited', async () => {
    h.db.whatsAppConversation.findFirst.mockResolvedValue(conv({ assignedUserId: 'me', assignedAt: EARLIER, assignedTo: { id: 'me', name: 'سارة' } }));
    const d = await (await follow(press({ follow: false }), params())).json();
    expect(d).toMatchObject({ ok: true, assignedUserId: null, assignedAt: null, assignedTo: null });
    expect(h.db.whatsAppConversation.updateMany.mock.calls[0][0]).toEqual({
      where: { id: 'cv1', companyId: 'c1', assignedUserId: 'me' },
      data: { assignedUserId: null, assignedAt: null },
    });
    expect(h.audit.mock.calls[0][0]).toMatchObject({ action: 'WHATSAPP_CONVERSATION_UNFOLLOWED' });
  });

  it('somebody else’s follow cannot be left from here — 409, nothing written (even for a supervisor: that is «مُسندة إلى»)', async () => {
    h.who.current = person('me', SUPERVISOR);
    h.db.whatsAppConversation.findFirst.mockResolvedValue(conv({ assignedUserId: 'reem', assignedAt: EARLIER, assignedTo: { id: 'reem', name: 'ريم' } }));
    const res = await follow(press({ follow: false }), params());
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('NOT_YOUR_FOLLOW');
    expect(h.db.whatsAppConversation.updateMany).not.toHaveBeenCalled();
  });
});

describe('the door', () => {
  it('needs the send key', async () => {
    h.held = new Set(['whatsapp.view']);
    expect((await follow(press({ follow: true }), params())).status).toBe(403);
    expect(h.db.whatsAppConversation.updateMany).not.toHaveBeenCalled();
  });

  it('only on a conversation she can open: «المسندة إليه» reads hers and the free ones, anything else is 404', async () => {
    h.who.current = person('me', { ...AGENT, 'whatsapp.view': { scope: 'ASSIGNED' } });
    h.db.whatsAppConversation.findFirst.mockResolvedValue(null);
    expect((await follow(press({ follow: true }), params())).status).toBe(404);
    expect(h.db.whatsAppConversation.findFirst.mock.calls[0][0].where).toMatchObject({
      id: 'cv1', companyId: 'c1', AND: [{ OR: [{ assignedUserId: 'me' }, { assignedUserId: null }] }],
    });
  });

  it('a body that is not { follow: boolean } is 400', async () => {
    expect((await follow(press({ follow: 'yes' }), params())).status).toBe(400);
  });
});

describe('«مُسندة إلى» (the assign door) keeps the follower’s time', () => {
  beforeEach(() => {
    h.who.current = person('boss', SUPERVISOR);
    h.held = new Set(['whatsapp.view', 'whatsapp.send', 'whatsapp.assign']);
    h.db.user.findFirst.mockResolvedValue({ id: 'reem' });
    h.db.whatsAppConversation.update.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({ ...data, assignedTo: null }));
  });
  const give = (userId: string | null) => assign(new Request('http://x/assign', { method: 'POST', body: JSON.stringify({ userId }) }), params());

  it('a new person: the time starts now, and she is told (by the supervisor, who is not)', async () => {
    h.db.whatsAppConversation.findFirst.mockResolvedValue({ id: 'cv1', assignedUserId: null, assignedAt: null });
    await give('reem');
    expect(h.db.whatsAppConversation.update.mock.calls[0][0].data.assignedAt).toBeInstanceOf(Date);
    await vi.waitFor(() => expect(h.told).toHaveBeenCalledWith({ companyId: 'c1', conversationId: 'cv1', assigneeId: 'reem', actorId: 'boss' }));
  });

  it('the same person again: her time stays and nobody is told again', async () => {
    h.db.whatsAppConversation.findFirst.mockResolvedValue({ id: 'cv1', assignedUserId: 'reem', assignedAt: EARLIER });
    await give('reem');
    expect(h.db.whatsAppConversation.update.mock.calls[0][0].data.assignedAt).toEqual(EARLIER);
    expect(h.told).not.toHaveBeenCalled();
  });

  it('the same wall as reading it: «المسندة إليه» reads hers and the free ones, a conversation outside it is 404 and nothing moves', async () => {
    h.who.current = person('boss', { ...SUPERVISOR, 'whatsapp.view': { scope: 'ASSIGNED' } });
    h.db.whatsAppConversation.findFirst.mockResolvedValue(null);
    expect((await give('reem')).status).toBe(404);
    expect(h.db.whatsAppConversation.findFirst.mock.calls[0][0].where).toMatchObject({
      id: 'cv1', companyId: 'c1', AND: [{ OR: [{ assignedUserId: 'boss' }, { assignedUserId: null }] }],
    });
    expect(h.db.whatsAppConversation.update).not.toHaveBeenCalled();
  });

  it('…and the served countries: a number of a country the company’s WhatsApp does not serve cannot be handed to anybody', async () => {
    h.db.whatsAppConversation.findFirst.mockResolvedValue({ id: 'cv1', customerPhone: '963930000000', assignedUserId: null, assignedAt: null });
    h.here = { here: true, only: ['962'] };
    expect((await give('reem')).status).toBe(404);
    expect(h.db.whatsAppConversation.update).not.toHaveBeenCalled();
  });

  it('nobody: the time is cleared with her', async () => {
    h.db.whatsAppConversation.findFirst.mockResolvedValue({ id: 'cv1', assignedUserId: 'reem', assignedAt: EARLIER });
    await give(null);
    expect(h.db.whatsAppConversation.update.mock.calls[0][0].data).toEqual({ assignedUserId: null, assignedAt: null });
    expect(h.told).not.toHaveBeenCalled();
  });
});
