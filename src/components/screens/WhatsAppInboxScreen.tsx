'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useApp } from '@/context/AppContext';
import { screenApi as crmApi, qs } from '@/lib/screen-api';
import { routeLabel } from '@/lib/route-registry';
import { RiArrowLeftLine, RiChatNewLine, RiCloseLine, RiMore2Line, RiChat3Line, RiCustomerService2Line, RiErrorWarningLine, RiLockLine, RiPhoneLine, RiRefreshLine, RiSearchLine, RiSettings3Line, RiShieldFlashLine, RiShoppingBagLine, RiSparkling2Line, RiTimeLine, RiUserLine } from '@remixicon/react';
import { PageShell } from '@/components/ui/PageShell';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { Card } from '@/components/ui/Card';
import { Segmented } from '@/components/ui/Segmented';
import { Money } from '@/components/ui/Money';
import { useLiveRefresh } from '@/hooks/useLiveRefresh';
import { userCan } from '@/lib/can';
import { FAST_POLL_MS, listSignature, paceFor } from '@/lib/inbox-pace';
import { WINDOW_CLOSED_MESSAGE } from '@/lib/whatsapp/service-window';
import { initials, latestStamp, listTime, mergeMessages, rowNewsKey, sameStamp, THREAD_PAGE, threadHolds, type WaBotAgent, type WaConversation as Conversation, type WaMessage as WMsg } from '@/components/whatsapp/chat-model';
import { Composer } from '@/components/whatsapp/Composer';
import { ThreadView } from '@/components/whatsapp/ThreadView';
import { KindIcon } from '@/components/whatsapp/KindIcon';
import { useFitToWindow } from '@/components/whatsapp/useFitToWindow';
import { WaStyle } from '@/components/whatsapp/WaStyle';
import { NewChatPanel } from '@/components/whatsapp/NewChatPanel';
import { useBackCloses } from '@/components/whatsapp/useBackCloses';
import { FollowBar, followWords, type Following } from '@/components/whatsapp/FollowBar';
import { InternalNotes } from '@/components/whatsapp/InternalNotes';
import { Modal } from '@/components/ui/Modal';

/** The bot's settings and practice chat are fetched the first time «البوت» is pressed — the inbox's first load does not carry them. */
const WhatsAppBotCard = React.lazy(() => import('@/components/settings/WhatsAppBotCard'));

/** A sent file, through the same door rules as JSON: the refusal's Arabic words come back as the error. */
async function postForm(path: string, form: FormData): Promise<any> {
  const res = await fetch(path, { method: 'POST', credentials: 'same-origin', body: form });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.errorAr || data?.error || 'تعذر إرسال الملف');
  return data;
}

function Avatar({ name, phone, size = 'md' }: { name: string | null; phone: string; size?: 'sm' | 'md' | 'lg' }) {
  return (
    <div aria-hidden="true" className={`wa-av${size === 'md' ? '' : ` ${size}`}`}>
      {initials(name, phone)}
    </div>
  );
}

const NO_BOT: WaBotAgent = { active: false, name: 'سارة', avatarText: 'س' };

/** A thread's number as a person reads it: WhatsApp keys it as bare international digits, the screen shows the +. */
const plus = (p: string | null | undefined) => (p ? `+${String(p).replace(/^\+/, '')}` : '');

export function WhatsAppInboxScreen() {
  const { currentUser } = useApp();
  const [loading, setLoading] = useState(true);
  const [conn, setConn] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [statusFilter, setStatusFilter] = useState<'OPEN' | 'CLOSED'>('OPEN');
  /*
   * The chips over the list, as WhatsApp draws them: «مفتوحة» and «مغلقة» ask the server (the status), «غير مقروءة» and «لي»
   * narrow the open list already on screen — nothing more is asked for them.
   */
  const [chip, setChip] = useState<'OPEN' | 'UNREAD' | 'MINE' | 'CLOSED'>('OPEN');
  const [search, setSearch] = useState('');

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selected, setSelected] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<WMsg[]>([]);
  const [msgsLoading, setMsgsLoading] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);

  const [composing, setComposingState] = useState('');
  /*
   * A send in flight belongs to its conversation (F-28 · A-084): an upload to one customer does not spin «إرسال» under the
   * next one she opens. Keyed by conversation id; the open one's flag is `sending`.
   */
  const [sendingIn, setSendingIn] = useState<Record<string, true>>({});
  const [sendError, setSendError] = useState<string | null>(null);
  const [retryText, setRetryText] = useState<string | null>(null);
  const [sendingTemplate, setSendingTemplate] = useState(false);

  const [users, setUsers] = useState<{ id: string; name: string }[]>([]);
  const [assigning, setAssigning] = useState(false);
  const [recentOrders, setRecentOrders] = useState<any[]>([]);
  const [mobileView, setMobileView] = useState<'list' | 'chat'>('list');
  // The order bot: the company's (on, its name) and the press that gives a conversation back or stops it there.
  const [botAgent, setBotAgent] = useState<WaBotAgent>(NO_BOT);
  /** The server's words when the store this person stands in is not one the company's number serves (`here.ts`); else null. */
  const [notHere, setNotHere] = useState<string | null>(null);
  const [botBusy, setBotBusy] = useState(false);
  const [botOpen, setBotOpen] = useState(false);

  const canSend = userCan(currentUser, 'whatsapp.send');
  const canManage = userCan(currentUser, 'whatsapp.manage');
  const canAssign = userCan(currentUser, 'whatsapp.assign');
  const canView = userCan(currentUser, 'whatsapp.view');

  /*
   * Which conversation is open, readable from a callback that outlived the
   * render that created it: the 5-second poll and the guard that runs after
   * `loadMessages` awaits the network both need the CURRENT selection, not
   * the one that was open when their closure was built.
   *
   * The write lives in an effect. Assigned in the render body it was a write
   * a discarded render performed too — React may render this screen for a
   * selection it never commits, and the post-await guard would then throw
   * away the messages of the conversation that IS on screen, or keep the
   * messages of one that is not. After-commit is the only moment at which
   * this ref is allowed to mean "what the agent is looking at", and the
   * reads are all post-paint, so nothing about the timing changes.
   */
  const selectedIdRef = useRef<string | null>(null);
  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);
  // The messages on screen, for the poll's «what changed since» — read from a ref so the poll's callback stays one callback.
  const messagesRef = useRef<WMsg[]>([]);
  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);
  /*
   * TWO BUSY FLAGS, ONE PER READ (F-28 · A-089 · RV368). The list and the open thread were one flag: the tick asked for the
   * list, which raised it, and the thread's read behind it returned at once — the open conversation never refreshed by itself.
   */
  const inFlightRef = useRef(false);
  const threadInFlightRef = useRef(false);
  /*
   * WHICH LIST ROW THE THREAD ON SCREEN ALREADY HOLDS (F-28 · A-089, D-21 «ب» — the safe, cheap option while the owner has
   * not answered). The tick re-reads the open thread only when the list's own answer says THIS conversation moved: its row
   * has unread messages, or its last message (stamp, kind, preview — `rowNewsKey`) is not the one the thread was last brought
   * up to date for, or the list does not carry it at all. A tick where nothing moved for it asks nothing more. Null right
   * after a conversation opens whose first page did not hold its last message: the first tick reads.
   */
  const threadSeenRef = useRef<{ id: string; key: string } | null>(null);

  /*
   * DRAFTS: one per conversation, kept while the inbox is open — an answer half-typed to one customer is still there after
   * looking at another. In memory only, on purpose: a draft is words to a customer (an address, a price), and the browser's
   * storage keeps nothing about a customer (`exposure.test.ts`).
   *
   * Written BY ID (F-28 · A-084): an answer that comes back after she opened another conversation changes the draft of the
   * conversation it was sent from, and the box only while that conversation is still the one open.
   */
  const draftsRef = useRef<Record<string, string>>({});
  const setDraft = useCallback((id: string | null, v: string) => {
    if (id) {
      if (v) draftsRef.current[id] = v;
      else delete draftsRef.current[id];
    }
    if (!id || selectedIdRef.current === id) setComposingState(v);
  }, []);
  /** Whether `id` is still the conversation on screen — asked after every await before the answer touches the thread. */
  const isOpen = (id: string) => selectedIdRef.current === id;
  const sending = Boolean(selectedId && sendingIn[selectedId]);
  const markSending = (id: string, on: boolean) =>
    setSendingIn((prev) => {
      const next = { ...prev };
      if (on) next[id] = true;
      else delete next[id];
      return next;
    });

  /*
   * HOW OFTEN TO ASK (RV182). Five seconds while anything is happening; fifteen after a quiet minute — the list not
   * moving and no message arriving. Anything the person does, a new message, a change in the list, or coming back to
   * the tab puts it back to five. The counter lives in a ref (it changes on every poll and must not re-render the
   * screen); only the pace is state, and setting it to the value it already has renders nothing.
   */
  const quietRef = useRef(0);
  const listSigRef = useRef('');
  const [pace, setPace] = useState(FAST_POLL_MS);
  const speedUp = useCallback(() => {
    quietRef.current = 0;
    setPace(FAST_POLL_MS);
  }, []);

  const loadConnection = useCallback(async () => {
    try {
      const d: any = await crmApi('/api/whatsapp/connection');
      setConn(d);
      setOffline(false);
      return d;
    } catch (e: any) {
      if (/network|fetch/i.test(String(e))) setOffline(true);
      setError(e.message || null);
      return null;
    }
  }, []);

  /** Reads the list; answers it (null when a read was already in flight or it failed) so the tick can ask about the open thread. */
  const loadConversations = useCallback(async (silent = false): Promise<Conversation[] | null> => {
    if (inFlightRef.current) return null;
    inFlightRef.current = true;
    try {
      const d: any = await crmApi('/api/whatsapp/conversations' + qs({ status: statusFilter, q: search }));
      const list: Conversation[] = d.conversations || [];
      if (d.botAgent) setBotAgent(d.botAgent);
      setNotHere(d.notHere ? String(d.notHereAr || 'واتساب الشركة مش متاح بهالدولة.') : null);
      setConversations((prev) => {
        // Preserve order/merge without flashing during silent polling
        if (silent && prev.length && list.length &&
            prev[0].id === list[0].id && prev.length === list.length &&
            prev.every((p, i) => p.unreadCount === list[i].unreadCount)) {
          return prev.map((p, i) => ({ ...p, ...list[i] }));
        }
        return list;
      });
      setOffline(false);
      setError(null);
      // A person's own request is activity; a silent poll is quiet only when the list did not move.
      const sig = listSignature(list);
      quietRef.current = silent && sig === listSigRef.current ? quietRef.current + 1 : 0;
      listSigRef.current = sig;
      setPace(paceFor(quietRef.current));
      return list;
    } catch (e: any) {
      if (/network|fetch/i.test(String(e))) setOffline(true);
      if (!silent) setError(e.message || 'تعذر تحميل المحادثات');
      return null;
    } finally {
      inFlightRef.current = false;
      setLoading(false);
    }
  }, [statusFilter, search]);

  const markRead = (convId: string) => {
    crmApi(`/api/whatsapp/conversations/${convId}/read`, { method: 'POST' }).catch(() => {});
    setConversations((prev) => prev.map((c) => (c.id === convId ? { ...c, unreadCount: 0 } : c)));
  };

  /**
   * The open thread. Silent = the tick's read, asked because the list `row` moved (absent: the list does not carry it): once a
   * complete answer is drawn, the thread holds that row. The first read (`row` = the row pressed) holds it only when the page
   * it drew reaches the head's last message and the row speaks of that same message.
   */
  const loadMessages = useCallback(async (convId: string, silent = false, row: Conversation | null = null) => {
    if (silent && threadInFlightRef.current) return;
    if (silent) threadInFlightRef.current = true;
    try {
      // The poll asks for everything that CHANGED since the newest change on screen: new messages and ticks that moved.
      const since = silent ? latestStamp(messagesRef.current) : '';
      const d: any = await crmApi(`/api/whatsapp/conversations/${convId}` + qs({ since }));
      if (selectedIdRef.current !== convId) return;
      const conv = d.conversation;
      if (conv?.botAgent) setBotAgent(conv.botAgent);
      if (since) {
        // Only the first page knows whether older messages exist; a poll does not overwrite it.
        const rest = { ...conv };
        delete rest.hasOlder;
        setSelected((s) => ({ ...(s || conv), ...rest }));
        const incoming: WMsg[] = d.messages || [];
        const known = new Set(messagesRef.current.map((m) => m.id));
        const fresh = incoming.filter((m) => !known.has(m.id));
        // A new message or a tick that moved is activity: back to the fast pace.
        if ((d.messages || []).length > 0) speedUp();
        setMessages((prev) => mergeMessages(prev, incoming));
        // Read now: a new message from the customer, or the row said unread (it is open in front of her).
        if (fresh.some((m) => m.direction === 'INBOUND') || (row?.unreadCount ?? 0) > 0) markRead(convId);
        // A cut answer (a full page) may not reach the newest change: the next tick asks again from where this one stopped.
        if (row && incoming.length < THREAD_PAGE) threadSeenRef.current = { id: convId, key: rowNewsKey(row) };
      } else {
        setSelected((s) => ({ ...(s || conv), ...conv }));
        setRecentOrders(d.recentOrders || []);
        setMessages(d.messages || []);
        // The newest page always reaches the newest message: a silent one holds its row; the opening one only if the row pressed
        // speaks of the head's own last message.
        const holds = silent || (threadHolds(d.messages || [], conv?.lastMessageAt) && sameStamp(row?.lastMessageAt, conv?.lastMessageAt));
        threadSeenRef.current = holds && row ? { id: convId, key: rowNewsKey(row) } : null;
        if (conv.unreadCount > 0) {
          markRead(convId);
          setSelected((s) => (s ? { ...s, unreadCount: 0 } : s));
        }
      }
    } catch (e: any) {
      if (/network|fetch/i.test(String(e))) setOffline(true);
      if (!silent) setError(e.message || 'تعذر تحميل الرسائل');
    } finally {
      if (silent) threadInFlightRef.current = false;
      setMsgsLoading(false);
    }
  }, [speedUp]);

  const loadOlder = async () => {
    const convId = selectedIdRef.current;
    const first = messagesRef.current[0];
    if (!convId || !first || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const d: any = await crmApi(`/api/whatsapp/conversations/${convId}` + qs({ before: first.createdAt }));
      if (selectedIdRef.current !== convId) return;
      setMessages((prev) => mergeMessages(prev, d.messages || []));
      setSelected((s) => (s ? { ...s, hasOlder: Boolean(d.conversation?.hasOlder) } : s));
    } catch (e: any) {
      setSendError(e.message || 'تعذر تحميل الرسائل الأقدم');
    } finally {
      setLoadingOlder(false);
    }
  };

  // Initial load
  useEffect(() => {
    if (!canView) { setLoading(false); return; }
    (async () => {
      const c = await loadConnection();
      if (c?.status === 'CONNECTED') await loadConversations();
      setLoading(false);
      firstLoadDone.current = true;
      // «واتساب OMS» from an order (27/11) arrives as `?c=<conversation>`: that thread opens at once, with its full head read by
      // `loadMessages` — the conversation may be new and not in the list yet.
      const asked = new URLSearchParams(window.location.search).get('c');
      if (c?.status === 'CONNECTED' && asked) void openById(asked);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /*
   * An inbox is the one screen where stale IS the bug, so it polls at
   * five seconds — and refreshes the moment the person comes back, or
   * the connection does.
   *
   * It refreshes TWO things: the list, and the conversation that is
   * open. A list that updates while the thread under it does not is the
   * same staleness wearing a fresher list.
   */
  useLiveRefresh(
    () => {
      if (!canView) return;
      void (async () => {
        const list = await loadConversations(true);
        const id = selectedIdRef.current;
        if (!list || !id) return;
        // The thread is asked again only when the list says THIS conversation moved (D-21 «ب»): unread messages on its row, or
        // a last message the thread on screen does not hold. One the list does not carry (searched out, or it moved between
        // «مفتوحة» and «مغلقة») has no row to tell: it gets the cheap «since» read on every tick.
        const row = list.find((c) => c.id === id);
        if (!row) {
          void loadMessages(id, true);
          return;
        }
        const seen = threadSeenRef.current;
        if (row.unreadCount === 0 && seen && seen.id === id && seen.key === rowNewsKey(row)) return;
        void loadMessages(id, true, row);
      })();
    },
    // Coming back to the tab puts the pace back to five seconds: the hook says when, the screen says what it means.
    { everyMs: pace, enabled: canView, onReturn: speedUp }
  );

  const selectConversation = (c: Conversation) => {
    speedUp();
    selectedIdRef.current = c.id;
    setSelectedId(c.id);
    setSelected(c);
    setMessages([]);
    messagesRef.current = [];
    threadSeenRef.current = null;
    setMsgsLoading(true);
    // A send refused in this conversation while she was elsewhere is told here, with its «إعادة الإرسال».
    setSendError(failedRef.current[c.id]?.error ?? null);
    setRetryText(failedRef.current[c.id]?.retry ?? null);
    setComposingState(draftsRef.current[c.id] || '');
    setMobileView('chat');
    loadMessages(c.id, false, c);
  };

  /**
   * A conversation reached by its id alone (`?c=` from «واتساب OMS», «محادثة جديدة»): its head is read FIRST, then it opens like a
   * pressed row. Drawn from the bare id it had no number, and the avatar broke the whole screen (27/11).
   */
  const openById = async (id: string) => {
    try {
      const d: any = await crmApi(`/api/whatsapp/conversations/${id}`);
      if (d?.conversation?.id) selectConversation(d.conversation as Conversation);
    } catch (e: any) {
      setError(e?.message || 'تعذّر فتح المحادثة');
    }
  };

  /*
   * EVERY ANSWER BELONGS TO THE CONVERSATION IT WAS ASKED FOR (F-28 · A-084). Each handler takes the id that was open when
   * it was pressed, BEFORE its await; after the await it changes that conversation's list row and draft by that id, and the
   * thread, its head, the box and the error line only if that conversation is still the one open (`isOpen`) — the guard the
   * two readers (`loadMessages`, `loadOlder`) always had.
   */

  /*
   * A REFUSED SEND BELONGS TO ITS CONVERSATION (F-28 · A-084): its error line, and the words «إعادة الإرسال» would send, wait
   * there — drawn while it is open, and again whenever it is opened — until the next send from that conversation. In memory
   * only, like the drafts.
   */
  const failedRef = useRef<Record<string, { error: string; retry: string | null }>>({});
  /** A send from `convId` starts: whatever was refused there before is no longer what she is looking at. */
  const clearFailed = (convId: string) => {
    delete failedRef.current[convId];
    if (isOpen(convId)) { setSendError(null); setRetryText(null); }
  };

  /** What a refusal means for the screen: kept for `convId`, shown while it is open; a closed window is drawn as closed at once. */
  const refused = (convId: string, e: any, fallback: string, retry: string | null = null) => {
    const msg = e?.message || fallback;
    failedRef.current[convId] = { error: msg, retry };
    if (!isOpen(convId)) return msg;
    setSendError(msg);
    setRetryText(retry);
    if (msg === WINDOW_CLOSED_MESSAGE) setSelected((s) => (s && s.id === convId ? { ...s, windowOpen: false } : s));
    return msg;
  };

  const afterSent = (convId: string, m: WMsg, preview: string, type: string) => {
    // A person's message silences the bot here (the server wrote it in the same save): drawn at once, not on the next poll.
    const silenced = (c: Conversation): Conversation =>
      c.bot && !c.bot.paused ? { ...c, bot: { ...c.bot, paused: true, reason: 'STAFF_REPLIED', reasonAr: 'رد موظف', typing: false } } : c;
    // The row of the conversation it was sent to moves up at once, whichever one is open now.
    setConversations((prev) => prev.map((c) => c.id === convId
      ? silenced({ ...c, lastMessagePreview: preview.slice(0, 120), lastMessageType: type, lastMessageAt: new Date().toISOString() }) : c));
    if (!isOpen(convId)) return;
    setMessages((prev) => mergeMessages(prev, [m]));
    setSelected((s) => (s && s.id === convId ? silenced(s) : s));
  };

  /** «رجّع البوت» / «أوقف البوت» in the open conversation. */
  const setBot = async (action: 'pause' | 'resume') => {
    if (!selected || botBusy) return;
    const convId = selected.id;
    setBotBusy(true);
    try {
      const d: any = await crmApi(`/api/whatsapp/conversations/${convId}/bot`, { method: 'POST', body: JSON.stringify({ action }) });
      if (d?.bot) {
        setSelected((s) => (s && s.id === convId ? { ...s, bot: d.bot } : s));
        setConversations((prev) => prev.map((c) => (c.id === convId ? { ...c, bot: d.bot } : c)));
      }
    } catch (e: any) {
      if (isOpen(convId)) setSendError(e.message || 'تعذّر تغيير حالة البوت');
    } finally {
      setBotBusy(false);
    }
  };

  /**
   * Sends `text` to `convId` — the conversation it was typed in, whichever is open when the answer comes back. Sent: the
   * words are no longer that conversation's draft (unless she wrote more meanwhile). Refused: they stay its draft, and the
   * error and «إعادة الإرسال» wait in that conversation (`failedRef`).
   */
  const sendText = async (convId: string, text: string) => {
    markSending(convId, true); clearFailed(convId);
    try {
      const d: any = await crmApi(`/api/whatsapp/conversations/${convId}/messages`, {
        method: 'POST',
        body: JSON.stringify({ text }),
      });
      afterSent(convId, d.message, text, 'TEXT');
      if ((draftsRef.current[convId] ?? '').trim() === text) setDraft(convId, '');
    } catch (e: any) {
      if (!(draftsRef.current[convId] ?? '').trim()) setDraft(convId, text);
      refused(convId, e, 'تعذر إرسال الرسالة', text);
    } finally {
      markSending(convId, false);
    }
  };

  const sendMessage = async () => {
    if (!selectedId || !composing.trim() || sending) return;
    speedUp();
    await sendText(selectedId, composing.trim());
  };

  const sendFile = async (file: File, kind: 'image' | 'file', caption: string): Promise<boolean> => {
    if (!selectedId || sending) return false;
    const convId = selectedId;
    speedUp();
    markSending(convId, true); clearFailed(convId);
    try {
      const form = new FormData();
      form.append('file', file, file.name);
      form.append('kind', kind);
      if (caption) form.append('caption', caption);
      const d: any = await postForm(`/api/whatsapp/conversations/${convId}/media`, form);
      afterSent(convId, d.message, caption || (kind === 'image' ? 'صورة' : file.name), d.message?.messageType || 'DOCUMENT');
      // The caption that left is no longer the draft — unless she wrote more meanwhile (the rule of `sendText`).
      if ((draftsRef.current[convId] ?? '').trim() === caption) setDraft(convId, '');
      return true;
    } catch (e: any) {
      refused(convId, e, 'تعذر إرسال الملف');
      return false;
    } finally {
      markSending(convId, false);
    }
  };

  const react = async (messageId: string, emoji: string) => {
    if (!selectedId) return;
    const convId = selectedId;
    speedUp();
    try {
      const d: any = await crmApi(`/api/whatsapp/conversations/${convId}/reactions`, {
        method: 'POST',
        body: JSON.stringify({ messageId, emoji }),
      });
      if (d?.message && isOpen(convId)) setMessages((prev) => mergeMessages(prev, [d.message]));
    } catch (e: any) {
      // A reaction is not words waiting to leave: its refusal is told while the conversation is open, and not kept.
      if (isOpen(convId)) setSendError(e?.message || 'تعذر إرسال التفاعل');
    }
  };

  const sendTemplate = async () => {
    if (!selectedId || sendingTemplate) return;
    const convId = selectedId;
    setSendingTemplate(true); clearFailed(convId);
    try {
      const d: any = await crmApi(`/api/whatsapp/conversations/${convId}/template`, { method: 'POST' });
      if (d?.message) afterSent(convId, d.message, d.message.text || 'قالب', 'TEMPLATE');
    } catch (e: any) {
      refused(convId, e, 'تعذر إرسال القالب');
    } finally {
      setSendingTemplate(false);
    }
  };

  /** «إعادة الإرسال»: the words that were refused, to the conversation they were written for (RV2585) — no stale box, no timer. */
  const retrySend = async () => {
    const convId = selectedId;
    const text = retryText;
    if (!convId || !text || sending) return;
    speedUp();
    await sendText(convId, text);
  };

  const toggleStatus = async () => {
    if (!selected) return;
    const convId = selected.id;
    const next = selected.status === 'OPEN' ? 'CLOSED' : 'OPEN';
    try {
      await crmApi(`/api/whatsapp/conversations/${convId}`, { method: 'PATCH', body: JSON.stringify({ status: next }) });
      setSelected((s) => (s && s.id === convId ? { ...s, status: next } : s));
      loadConversations(true);
    } catch (e: any) {
      if (isOpen(convId)) setSendError(e.message || 'تعذر تغيير حالة المحادثة');
      throw e; // the button says what the door said: a refusal is a shake, never a tick (AU-F05-1)
    }
  };

  /** «أنا بتابعها» / «اتركها» / «مُسندة إلى»: the open conversation and its list row say the new follower at once. */
  const followed = (convId: string, next: Following) => {
    setSelected((s) => (s && s.id === convId ? { ...s, ...next } : s));
    setConversations((prev) => prev.map((c) => (c.id === convId ? { ...c, ...next } : c)));
  };

  const assign = async (userId: string | null) => {
    if (!selected) return;
    const convId = selected.id;
    setAssigning(true);
    try {
      const d: any = await crmApi(`/api/whatsapp/conversations/${convId}/assign`, {
        method: 'POST', body: JSON.stringify({ userId }),
      });
      // The row and the head say it now; the list's own tick brings the rest (no second read of the list for one press).
      followed(convId, { assignedUserId: d.assignedUserId, assignedAt: d.assignedAt ?? null, assignedTo: d.assignedTo });
    } catch (e: any) {
      if (isOpen(convId)) setSendError(e.message || 'تعذر التعيين');
    } finally {
      setAssigning(false);
    }
  };

  useEffect(() => {
    if (canAssign) {
      crmApi('/api/whatsapp/users').then((d: any) => setUsers(d.users || [])).catch(() => {});
    }
  }, [canAssign]);

  /*
   * «محادثة جديدة» (the owner, 27/11): «اقدر ادخل اي رقم يدوي واتواصل معه كجهة اتصال». The number (and a name, if she gives
   * one) opens — or finds — its thread on the company number; the inbox opens on it. A first message to a number that has not
   * written in 24 hours is the approved template, which the thread then offers.
   */
  const [newOpen, setNewOpen] = useState(false);
  const [newBusy, setNewBusy] = useState(false);
  const [newError, setNewError] = useState<string | null>(null);
  const openNew = () => {
    setNewError(null);
    setNewOpen(true);
  };
  /*
   * The number's thread is opened — or found — and the inbox LANDS in it: the panel closes in the same moment the conversation
   * opens, so on a phone she goes from the number straight to the chat, never back through the list.
   */
  const startChat = async (phone: string, name: string) => {
    if (!phone || newBusy) return;
    setNewBusy(true);
    setNewError(null);
    try {
      const d: any = await crmApi('/api/whatsapp/conversations/start', {
        method: 'POST',
        body: JSON.stringify({ phone, ...(name ? { name } : {}) }),
      });
      const head: any = await crmApi(`/api/whatsapp/conversations/${d.id}`);
      if (!head?.conversation?.id) throw new Error('تعذّر فتح المحادثة');
      if (chip !== 'OPEN') setChip('OPEN');
      if (statusFilter !== 'OPEN') setStatusFilter('OPEN');
      selectConversation(head.conversation as Conversation);
      setNewOpen(false);
      void loadConversations(true);
    } catch (e: any) {
      setNewError(e?.message || 'تعذّر فتح المحادثة');
    } finally {
      setNewBusy(false);
    }
  };
  /** A conversation the panel found in the list: it opens like a pressed row. */
  const openFromNew = (c: Conversation) => {
    selectConversation(c);
    setNewOpen(false);
  };

  /*
   * ONE LAYER OVER THE LIST ON A PHONE: an open conversation, or «محادثة جديدة». The phone's back button closes it (`useBackCloses`)
   * — the panel first, then the conversation — and going from the panel into a conversation keeps the one layer.
   */
  const layerOpen = newOpen || mobileView === 'chat';
  const closeLayer = useCallback(() => {
    setNewOpen(false);
    setMobileView('list');
  }, []);
  useBackCloses(layerOpen, closeLayer);

  /** The chips: «مغلقة» asks for the closed ones, the other three for the open ones; the list is asked again at once. */
  const pickChip = (v: string) => {
    const next = v as typeof chip;
    setChip(next);
    setStatusFilter(next === 'CLOSED' ? 'CLOSED' : 'OPEN');
  };
  const firstLoadDone = useRef(false);
  useEffect(() => {
    if (!firstLoadDone.current) return;
    void loadConversations();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter]);
  // Typing in the search narrows the list on screen at once, and the server is asked a moment after she stops.
  useEffect(() => {
    if (!firstLoadDone.current) return;
    const t = setTimeout(() => void loadConversations(), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const shown = useMemo(() => {
    const words = search.trim().toLowerCase();
    const digits = words.replace(/\D/g, '');
    // Newest message first, as in WhatsApp: a reply sent from this screen moves its chat up at once, not on the next poll.
    // The sort is stable, so chats with the same time keep the server's order.
    const at = (c: Conversation) => (c.lastMessageAt ? Date.parse(c.lastMessageAt) || 0 : 0);
    return conversations.filter((c) => {
      if (chip === 'UNREAD' && !(c.unreadCount > 0)) return false;
      if (chip === 'MINE' && c.assignedUserId !== currentUser?.id) return false;
      if (!words) return true;
      return (c.customerName ?? '').toLowerCase().includes(words) || (digits.length > 0 && c.customerPhone.includes(digits));
    }).sort((a, b) => at(b) - at(a));
  }, [conversations, chip, search, currentUser?.id]);
  const unreadTotal = useMemo(() => conversations.filter((c) => c.unreadCount > 0).length, [conversations]);

  /** On a desk the customer's card sits beside the conversation; the head's name opens and closes it, as WhatsApp Web does. */
  const [infoOpen, setInfoOpen] = useState(false);

  /** On a phone the conversation's own presses (customer, orders, assignment, bot, close) live behind «⋮». */
  const [moreOpen, setMoreOpen] = useState(false);

  const columnRef = useRef<HTMLDivElement>(null);
  useFitToWindow(columnRef);

  const convCountByPhone = useMemo(() => {
    const m: Record<string, number> = {};
    for (const c of conversations) m[c.customerPhone] = (m[c.customerPhone] || 0) + 1;
    return m;
  }, [conversations]);

  // ─── Permission gate ───
  if (!canView) {
    return (
      <>
        <div className="p-8">
          <Card className="max-w-md mx-auto mt-20 text-center p-8">
            <RiShieldFlashLine className="w-6 h-6 mx-auto text-[var(--sys-primary)]" />
            <h2 className="mt-4 font-bold text-[var(--sys-heading)]">ليس لديك صلاحية لعرض واتساب</h2>
            <p className="mt-2 text-note text-[var(--sys-muted-foreground)]">تواصل مع مدير الشركة لمنحك صلاحية whatsapp.view</p>
          </Card>
        </div>
      </>
    );
  }

  /** The customer beside the thread: on a desk the third column, on a phone inside «⋮». */
  const customerPanel = selected ? (
        <div className="p-4 space-y-5">
          <div className="text-center">
            <div className="flex justify-center"><Avatar name={selected.customerName} phone={selected.customerPhone} size="lg" /></div>
            <p className="mt-2 font-bold text-sm text-[var(--sys-heading)]">{selected.customerName || 'عميل غير مرتبط'}</p>
            <p className="text-note text-[var(--sys-muted-foreground)] flex items-center justify-center gap-1 mt-1" dir="ltr">
              <RiPhoneLine className="w-4 h-4" /> {plus(selected.customerPhone)}
            </p>
          </div>
  
          <div>
            <p className="text-note font-bold text-[var(--sys-muted)] mb-2">المحادثات</p>
            <p className="text-note text-[var(--sys-muted-foreground)]">{convCountByPhone[selected.customerPhone] || 1} محادثة (مفتوحة)</p>
            {selected.customerId ? (
              <Link href={`/customers?search=${encodeURIComponent(selected.customerPhone)}`} className="mt-2 inline-flex items-center gap-1 text-note font-semibold text-[var(--sys-primary)] hover:underline">
                <RiUserLine className="w-4 h-4" /> فتح العميل
              </Link>
            ) : (
              <p className="mt-2 text-note text-[var(--sys-muted)]">عميل غير مرتبط</p>
            )}
          </div>
  
          <div>
            <p className="text-note font-bold text-[var(--sys-muted)] mb-2">الطلبات الأخيرة</p>
            {selected.customerId ? (
              recentOrders.length === 0 ? (
                <p className="text-note text-[var(--sys-muted-foreground)]">
                  لا طلبَ لهذا الرقم بعد — المحادثة سابقةٌ لأوّل طلب.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {recentOrders.map((o: any) => (
                    <Link key={o.id} href={`/orders/${o.id}`} className="flex items-center justify-between gap-2 p-2 rounded-lg bg-[var(--sys-surface)] hover:bg-[var(--sys-primary-soft)] text-note">
                      <span className="font-semibold text-[var(--sys-heading)]" dir="ltr">#{o.orderNumber}</span>
                      <span className="text-note text-[var(--sys-muted-foreground)]">{o.status}</span>
                      <span className="font-semibold text-[var(--sys-heading)]" dir="ltr"><Money value={o.totalAmount} currency={o.currency} /></span>
                    </Link>
                  ))}
                </div>
              )
            ) : (
              <p className="text-note text-[var(--sys-muted)] flex items-center gap-1"><RiShoppingBagLine className="w-4 h-4" /> لا يوجد عميل مرتبط</p>
            )}
          </div>
        </div>
  ) : null;

  const windowClosed = selected?.windowOpen === false;
  // A reaction is a free-form send: the send key, an open conversation and an open window.
  const mayReact = canSend && selected?.status === 'OPEN' && !windowClosed;
  // The order bot in the open conversation, drawn only when the company switched it on.
  const sBot = botAgent.active ? selected?.bot : undefined;
  const botSilent = Boolean(sBot && (sBot.paused || sBot.handoff));

  return (
    <>
      <WaStyle />
      {/* The window minus the header AS IT IS (measured by `useFitToWindow` on a desk). On a phone the inbox is the whole screen,
          as the WhatsApp app is (`wa-app`, `wa-style.ts`): its own top bar, search, chips and the round «محادثة جديدة». */}
      <div ref={columnRef} className={`wa wa-app flex flex-col${layerOpen ? ' is-layer' : ''}`} style={{ height: 'calc(100dvh - var(--sys-header-h, 72px))' }}>
        {/* The page's title is the kit's PageShell (R10e) — on a desk only; on a phone the list's own bar says it. */}
        <div className="wa-top">
          <PageShell title={routeLabel('/growth/whatsapp/inbox')} width="full" />
        </div>
        <Modal isOpen={botOpen} onClose={() => setBotOpen(false)} title="بوت الطلبات على واتساب" maxWidth="4xl">
          {botOpen && (
            <React.Suspense fallback={<p className="p-6 text-center text-note text-[var(--sys-muted-foreground)]">جارٍ التحميل...</p>}>
              <WhatsAppBotCard embedded onSaved={(a) => setBotAgent(a)} />
            </React.Suspense>
          )}
        </Modal>

        <Modal isOpen={moreOpen && !!selected} onClose={() => setMoreOpen(false)} title="معلومات الزبون" maxWidth="sm">
          {selected && (
            <div className="space-y-4">
              {customerPanel}
              <div className="px-4">
                <InternalNotes key={selected.id} conversationId={selected.id} canWrite={canSend} />
              </div>
              {canAssign && (
                <label className="block text-note font-medium text-[var(--sys-foreground)] px-4">
                  مُسندة إلى
                  <select
                    value={selected.assignedUserId || ''}
                    disabled={assigning}
                    onChange={(e) => assign(e.target.value || null)}
                    className="mt-1 block h-11 w-full rounded-lg border border-[var(--sys-border-input)] bg-[var(--sys-card)] px-3 text-sm focus:border-[var(--sys-primary)] focus:outline-none"
                  >
                    <option value="">غير معين</option>
                    {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                  </select>
                </label>
              )}
              <div className="flex flex-col gap-2 px-4 pb-2">
                {sBot && canSend && (
                  <Button variant="secondary" className="w-full" loading={botBusy} onClick={() => { void setBot(botSilent ? 'resume' : 'pause'); }}>
                    {botSilent ? 'رجّع البوت' : 'أوقف البوت'}
                  </Button>
                )}
                <Button variant="secondary" className="w-full" onClick={() => { setMoreOpen(false); toggleStatus().catch(() => undefined); }}>
                  {selected.status === 'OPEN' ? 'إغلاق المحادثة' : 'إعادة فتح'}
                </Button>
              </div>
            </div>
          )}
        </Modal>

        {/* «الواتساب للأردن بس» (09/12): a store the company's number does not serve — no list, and why. */}
        {notHere ? (
          <div className="flex-1 flex items-center justify-center px-6 py-10">
            <Card className="text-center p-8 max-w-md">
              <div className="w-14 h-14 mx-auto rounded-full bg-[var(--sys-surface)] flex items-center justify-center">
                <RiChat3Line className="w-6 h-6 text-[var(--sys-muted-foreground)]" />
              </div>
              <h2 className="mt-4 font-bold text-[var(--sys-heading)]">الواتساب مش لهالمتجر</h2>
              <p className="mt-2 text-note text-[var(--sys-muted-foreground)] leading-relaxed">{notHere}</p>
              <p className="mt-2 text-note text-[var(--sys-muted-foreground)] leading-relaxed">بدّل لمتجر دولة معلّمة لتشوف المحادثات.</p>
            </Card>
          </div>
        ) : !loading && conn && conn.status !== 'CONNECTED' ? (
          <div className="flex-1 flex items-center justify-center px-6 py-10">
            <Card className="text-center p-8 max-w-md">
              <div className="w-14 h-14 mx-auto rounded-full bg-[var(--sys-surface)] flex items-center justify-center">
                <RiChat3Line className="w-6 h-6 text-[var(--sys-muted-foreground)]" />
              </div>
              <h2 className="mt-4 font-bold text-[var(--sys-heading)]">لم يتم ربط WhatsApp بعد</h2>
              <p className="mt-2 text-note text-[var(--sys-muted-foreground)] leading-relaxed">
                {conn.envConfigured
                  ? 'تم إعداد البيانات لكن الاتصال غير مفعّل. جرّب إعادة الاتصال من الإعدادات.'
                  : 'متغيّرات البيئة على الخادم غير مكتملة. صفحةُ الإعداد تسرد المطلوبَ بأسمائه وخطواتِ التفعيل.'}
              </p>
              {canManage && (
                <Link href="/settings/links#whatsapp" className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--sys-primary)] text-[var(--sys-primary-foreground)] text-sm font-semibold hover:opacity-90">
                  <RiSettings3Line className="w-4 h-4" />
                  إعداد WhatsApp
                </Link>
              )}
            </Card>
          </div>
        ) : (
          /* The list, the conversation, and the customer's card — one frame, as WhatsApp Web draws it. */
          <div className={`wa-panes flex-1 min-h-0 grid grid-cols-1 overflow-hidden${infoOpen && selected ? ' with-info' : ''}`}>
            {/* ── Column 1: the list — or «محادثة جديدة» in its place ── */}
            <Card className={`wa-list flex flex-col min-h-0 overflow-hidden ${mobileView === 'chat' ? 'hidden lg:flex' : 'flex'}`}>
              {newOpen ? (
                <NewChatPanel
                  conversations={conversations}
                  busy={newBusy}
                  error={newError}
                  onBack={() => setNewOpen(false)}
                  onOpen={openFromNew}
                  onStart={(phone, name) => { void startChat(phone, name); }}
                />
              ) : (
                <>
                  <div className="wa-side-head">
                    {/* A phone: the inbox is the whole screen, so the way back into the system is here. */}
                    <Link href="/" className="wa-home wa-mob" aria-label="رجوع إلى النظام" title="رجوع إلى النظام">
                      <RiArrowLeftLine className="icon-mirror w-5 h-5" aria-hidden="true" />
                    </Link>
                    <h2 className="wa-app-title">واتساب</h2>
                    {conn?.connection && (
                      <span className={`wa-conn${conn.status === 'CONNECTED' ? ' on' : ''}`}>
                        <i aria-hidden="true" />
                        {conn.status === 'CONNECTED' ? 'متصل' : 'يحتاج إعداد'}
                      </span>
                    )}
                    <span className="flex-1" />
                    {canSend && (
                      <IconButton size="sm" className="wa-ib wa-desk-ib" onClick={openNew} label="محادثة جديدة">
                        <RiChatNewLine className="w-5 h-5" />
                      </IconButton>
                    )}
                    <IconButton
                      size="sm"
                      className={`wa-ib${botAgent.active ? ' wa-bot-on' : ''}`}
                      onClick={() => setBotOpen(true)}
                      label={botAgent.active ? `البوت: ${botAgent.name}` : 'بوت الطلبات'}
                    >
                      <RiSparkling2Line className="w-5 h-5" />
                    </IconButton>
                  </div>
                  <div className="wa-side-tools">
                    <div className="relative">
                      <RiSearchLine className="absolute top-1/2 -translate-y-1/2 start-3 w-4 h-4 text-[var(--sys-muted)] pointer-events-none" />
                      <input
                        type="search"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && loadConversations()}
                        placeholder="بحث برقم أو اسم..."
                        aria-label="بحث في المحادثات"
                        className="wa-search w-full ps-9 pe-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--sys-primary)]/20"
                      />
                    </div>
                    <Segmented
                      size="sm"
                      className="wa-chips"
                      aria-label="حالة المحادثات"
                      options={[
                        { value: 'OPEN', label: 'مفتوحة' },
                        { value: 'UNREAD', label: 'غير مقروءة', ...(unreadTotal > 0 ? { count: unreadTotal } : {}) },
                        { value: 'MINE', label: 'المسندة لي' },
                        { value: 'CLOSED', label: 'مغلقة' },
                      ]}
                      value={chip}
                      onChange={pickChip}
                    />
                  </div>
                  <div className="wa-rows flex-1 overflow-y-auto min-h-0">
                    {loading ? (
                      <div className="p-6 text-center text-note text-[var(--sys-muted-foreground)]">جارٍ التحميل...</div>
                    ) : error && !offline ? (
                      <div className="p-4 m-3 rounded-lg bg-[var(--sys-destructive-soft)] text-[var(--sys-destructive)] text-note flex flex-col gap-2">
                        <span className="flex items-center gap-1.5"><RiErrorWarningLine className="w-4 h-4" />{error}</span>
                        <Button variant="quiet" size="sm" onClick={() => { setError(null); loadConversations(); }} className="self-start">
                          <RiRefreshLine className="w-4 h-4" /> إعادة المحاولة
                        </Button>
                      </div>
                    ) : offline ? (
                      <div className="p-4 m-3 rounded-lg bg-[var(--sys-warning-soft)] text-[var(--sys-warning)] text-note">
                        لا يوجد اتصال بالشبكة — سيتم تحديث الصندوق تلقائيًا عند عودة الاتصال
                      </div>
                    ) : shown.length === 0 ? (
                      <div className="p-8 text-center text-note text-[var(--sys-muted-foreground)]">
                        {search.trim()
                          ? 'ما في محادثة بهالاسم أو الرقم'
                          : chip === 'UNREAD'
                            ? 'كل المحادثات مقروءة'
                            : chip === 'MINE'
                              ? 'ما في محادثات مسندة إلك'
                              : chip === 'CLOSED'
                                ? 'لا توجد محادثات مغلقة'
                                : 'لا توجد محادثات مفتوحة بعد'}
                      </div>
                    ) : (
                      shown.map((c) => {
                        const cBot = botAgent.active ? c.bot : undefined;
                        return (
                        <button key={c.id} onClick={() => selectConversation(c)}
                          aria-current={selectedId === c.id ? 'true' : undefined}
                          className="wa-row">
                          <Avatar name={c.customerName} phone={c.customerPhone} />
                          <div className="wa-row-body">
                            <div className="wa-row-top">
                              <span className="wa-name" dir="auto">{c.customerName || plus(c.customerPhone)}</span>
                              <span className={`wa-time${c.unreadCount > 0 ? ' unread' : ''}`}>{listTime(c.lastMessageAt)}</span>
                            </div>
                            <div className="wa-row-bottom">
                              {cBot?.typing ? (
                                <p className="wa-prev typing"><span>{botAgent.name} يكتب…</span></p>
                              ) : (
                                <p className="wa-prev">
                                  <KindIcon type={c.lastMessageType} />
                                  <span dir="auto">{c.lastMessagePreview || '—'}</span>
                                </p>
                              )}
                              <span className="wa-tags">
                                {cBot?.handoff ? (
                                  <span className="wa-tag hand" title="الزبون بدّه موظف — البوت ساكت هون">
                                    <RiCustomerService2Line className="w-4 h-4" aria-hidden="true" /> موظف
                                  </span>
                                ) : cBot && !cBot.paused ? (
                                  <span className="wa-tag bot" title={`${botAgent.name} شغّال بهالمحادثة`}>
                                    <RiSparkling2Line className="w-4 h-4" aria-hidden="true" /> بوت
                                  </span>
                                ) : null}
                                {c.unreadCount > 0 && (
                                  <span aria-label={`${c.unreadCount} غير مقروءة`} className="wa-unread">{c.unreadCount}</span>
                                )}
                              </span>
                            </div>
                            {c.assignedUserId && <p className="wa-sub">{followWords(c, currentUser?.id)}</p>}
                          </div>
                        </button>
                        );
                      })
                    )}
                  </div>
                  {/* A phone: «محادثة جديدة» is the round green press at the bottom, as WhatsApp's. */}
                  {canSend && (
                    <IconButton variant="primary" className="wa-fab" onClick={openNew} label="محادثة جديدة">
                      <RiChatNewLine className="w-6 h-6" />
                    </IconButton>
                  )}
                </>
              )}
            </Card>

            {/* ── Column 2: conversation ── */}
            {/* On a phone an open conversation takes the whole screen, as WhatsApp does (`wa-full`, `wa-style.ts`). */}
            <Card className={`wa-pane overflow-hidden ${mobileView === 'list' ? 'hidden lg:flex' : 'flex wa-full'}`}>
              {!selected ? (
                <div className="wa-wall wa-hello flex flex-col items-center justify-center gap-3 p-6 text-center">
                  <span className="wa-av lg">
                    <RiChat3Line className="w-6 h-6" />
                  </span>
                  <p className="text-lg font-semibold text-[var(--sys-heading)]">واتساب الشركة</p>
                  <p className="text-note text-[var(--sys-muted-foreground)] max-w-sm leading-relaxed">
                    اختر محادثة من القائمة، أو ابدأ محادثة جديدة برقم الزبون. الصور والرسائل الصوتية والملفات والمواقع تظهر هنا كما أرسلها.
                  </p>
                  {canSend && (
                    <Button variant="secondary" size="sm" onClick={openNew}>
                      <RiChatNewLine className="w-4 h-4" /> محادثة جديدة
                    </Button>
                  )}
                  <p className="wa-hello-foot"><RiLockLine className="w-4 h-4" aria-hidden="true" /> من رقم الشركة على WhatsApp Business</p>
                </div>
              ) : (
                <>
                  <div className="wa-head">
                    <IconButton
                      size="sm"
                      className="lg:hidden shrink-0 wa-ib"
                      onClick={() => setMobileView('list')}
                      label="عد إلى المحادثات"
                    ><RiArrowLeftLine className="icon-mirror w-6 h-6" /></IconButton>
                    <Avatar name={selected.customerName} phone={selected.customerPhone} size="sm" />
                    <div className="flex-1 min-w-0">
                      <p className="wa-head-name" dir="auto">{selected.customerName || plus(selected.customerPhone)}</p>
                      <p className="wa-head-sub">
                        {/* a number with no name is already the title — it is not said twice */}
                        {selected.customerName ? <span dir="ltr">{plus(selected.customerPhone)}</span> : <span>بدون اسم</span>}
                        {sBot && (
                          <>
                            <span aria-hidden="true">·</span>
                            {sBot.typing ? (
                              <span className="on">{botAgent.name} يكتب…</span>
                            ) : botSilent ? (
                              <span className="off">موقوف — {sBot.reasonAr || (sBot.handoff ? 'الزبون بدّه موظف' : 'رد موظف')}</span>
                            ) : (
                              <span className="bot"><RiSparkling2Line className="w-4 h-4" aria-hidden="true" /> {botAgent.name} شغّال</span>
                            )}
                          </>
                        )}
                      </p>
                    </div>
                    {windowClosed && (
                      <span className="wa-desk wa-chip-warn" title={WINDOW_CLOSED_MESSAGE}>
                        <RiTimeLine className="w-4 h-4" /> نافذة الـ24 ساعة مغلقة
                      </span>
                    )}
                    {sBot && canSend && (
                      botSilent ? (
                        <Button variant="secondary" size="sm" onClick={() => { void setBot('resume'); }} loading={botBusy} className="shrink-0 wa-desk">
                          رجّع البوت
                        </Button>
                      ) : (
                        <Button variant="quiet" size="sm" onClick={() => { void setBot('pause'); }} loading={botBusy} className="shrink-0 wa-desk">
                          أوقف البوت
                        </Button>
                      )
                    )}
                    <Button variant="secondary" size="sm" onClick={toggleStatus} className="shrink-0 wa-desk">
                      {selected.status === 'OPEN' ? 'إغلاق المحادثة' : 'إعادة فتح'}
                    </Button>
                    {/* A desk: the customer's card beside the conversation opens and closes here. */}
                    <IconButton size="sm" className="shrink-0 wa-ib wa-desk-ib" onClick={() => setInfoOpen((v) => !v)} label={infoOpen ? 'إخفاء معلومات الزبون' : 'معلومات الزبون'}>
                      <RiUserLine className="w-5 h-5" />
                    </IconButton>
                    {/* A phone: the customer, his orders, the assignment, the bot and «إغلاق» behind one press. */}
                    <IconButton size="sm" className="shrink-0 wa-ib wa-mob" onClick={() => setMoreOpen(true)} label="خيارات المحادثة">
                      <RiMore2Line className="w-5 h-5" />
                    </IconButton>
                  </div>

                  {/* «أنا بتابعها» (17/12): who follows it and since when, on a desk and on a phone. */}
                  <FollowBar
                    key={selected.id}
                    conversationId={selected.id}
                    following={selected}
                    meId={currentUser?.id}
                    canSend={canSend}
                    canAssign={canAssign}
                    onChange={(next) => followed(selected.id, next)}
                  />

                  {canAssign && (
                    <div className="wa-desk wa-assign">
                      <span className="text-note text-[var(--sys-muted-foreground)] shrink-0">مُسندة إلى:</span>
                      <select
                        value={selected.assignedUserId || ''}
                        disabled={assigning}
                        onChange={(e) => assign(e.target.value || null)}
                        aria-label="إسناد المحادثة"
                        className="min-h-11 md:min-h-0 inline-flex items-center text-sm border border-[var(--sys-border-input)] rounded-lg px-2 py-1 bg-[var(--sys-card)] text-[var(--sys-heading)] focus:outline-none focus:ring-2 focus:ring-[var(--sys-primary)]/20"
                      >
                        <option value="">غير معين</option>
                        {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                      </select>
                    </div>
                  )}

                  {/* Messages */}
                  {msgsLoading ? (
                    <div className="wa-wall flex items-center justify-center text-note text-[var(--sys-muted-foreground)]">جارٍ التحميل...</div>
                  ) : messages.length === 0 ? (
                    <div className="wa-wall">
                      <div className="wa-scroll">
                        <p className="wa-sys">
                          <RiLockLine className="w-4 h-4" aria-hidden="true" />
                          <span>
                            لا رسائل بعد — ابدأ المحادثة من تحت. إذا الرقم ما كتبلنا خلال آخر 24 ساعة، أول رسالة بتكون القالب المعتمد.
                            رسائل واتساب ما بتنسحب بأثر رجعي — اللي قبل الربط مش هون.
                          </span>
                        </p>
                      </div>
                    </div>
                  ) : (
                    <ThreadView
                      key={selected.id}
                      messages={messages}
                      hasOlder={Boolean(selected.hasOlder)}
                      loadingOlder={loadingOlder}
                      onLoadOlder={() => { void loadOlder(); }}
                      onReact={mayReact ? (id, e) => { void react(id, e); } : undefined}
                      botName={botAgent.name}
                      botTyping={Boolean(sBot?.typing)}
                    />
                  )}

                  {/* The customer asked for a person, or the bot stopped: say so where the reply is written. */}
                  {sBot?.handoff && (
                    <div className="wa-note" role="status">
                      <RiCustomerService2Line className="w-5 h-5" aria-hidden="true" />
                      <p>{sBot.reason === 'HANDOFF' ? 'الزبون طلب يحكي مع موظف' : `البوت وقف: ${sBot.reasonAr || 'راجع المحادثة'}`} — {botAgent.name} ساكت بهالمحادثة لحتى ترجّعوه.</p>
                      {canSend && (
                        <Button variant="secondary" size="sm" onClick={() => { void setBot('resume'); }} loading={botBusy} className="shrink-0">
                          رجّع البوت
                        </Button>
                      )}
                    </div>
                  )}

                  {/* Composer */}
                  {canSend && selected.status === 'OPEN' && (
                    <div className="wa-foot space-y-2">
                      {sendError && (
                        <div role="alert" className="wa-alert">
                          <span className="flex items-center gap-1.5"><RiErrorWarningLine className="w-4 h-4 shrink-0" />{sendError}</span>
                          {retryText && (
                            <Button variant="quiet" size="sm" onClick={() => { void retrySend(); }} className="shrink-0">
                              <RiRefreshLine className="w-4 h-4" /> إعادة الإرسال
                            </Button>
                          )}
                        </div>
                      )}
                      {windowClosed ? (
                        <div className="wa-closed">
                          <RiTimeLine className="w-5 h-5 shrink-0" aria-hidden="true" />
                          <span className="flex-1 leading-relaxed">{WINDOW_CLOSED_MESSAGE}</span>
                          {selected.templateReady ? (
                            <Button variant="primary" size="sm" onClick={() => { void sendTemplate(); }} loading={sendingTemplate} className="shrink-0 self-start">
                              إرسال القالب المعتمد
                            </Button>
                          ) : (
                            <span className="text-[var(--sys-muted-foreground)]">لا قالب مسمّى بعد — يسمّيه المدير من إعدادات «بعد لا يرد».</span>
                          )}
                        </div>
                      ) : (
                        <Composer
                          // One composer per conversation (F-28): a file picked for one customer is not sitting, ready to
                          // send, under the next one, and the box an upload empties is the box of the conversation it left.
                          key={selected.id}
                          value={composing}
                          onChange={(v) => setDraft(selected.id, v)}
                          onSend={() => { void sendMessage(); }}
                          onSendFile={sendFile}
                          sending={sending}
                          onRefuse={(why) => setSendError(why)}
                        />
                      )}
                    </div>
                  )}
                  {selected.status === 'CLOSED' && (
                    <div className="wa-foot p-3 text-center text-note text-[var(--sys-muted-foreground)]">المحادثة مغلقة — أعد فتحها للإرسال</div>
                  )}
                  {!canSend && (
                    <div className="wa-foot p-3 text-center text-note text-[var(--sys-muted-foreground)]">ليس لديك صلاحية لإرسال الرسائل</div>
                  )}
                </>
              )}
            </Card>

            {/* ── Column 3: the customer's card, beside the conversation on a desk (opened and closed from its head) ── */}
            <Card className={`wa-side overflow-y-auto min-h-0 hidden${infoOpen && selected ? ' lg:block' : ''}`}>
              {selected && (
                <>
                  <div className="wa-side-bar">
                    <IconButton size="sm" className="wa-ib" onClick={() => setInfoOpen(false)} label="إغلاق معلومات الزبون">
                      <RiCloseLine className="w-5 h-5" />
                    </IconButton>
                    <span>معلومات الزبون</span>
                  </div>
                  {customerPanel}
                  {/* «ملاحظات داخلية»: read when the card is open, not on every conversation opened. */}
                  {infoOpen && (
                    <div className="px-4 pb-4">
                      <InternalNotes key={selected.id} conversationId={selected.id} canWrite={canSend} />
                    </div>
                  )}
                </>
              )}
            </Card>
          </div>
        )}
      </div>
    </>
  );
}
