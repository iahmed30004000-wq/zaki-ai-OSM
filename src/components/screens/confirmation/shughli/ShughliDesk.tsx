'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { RiAddCircleLine, RiSparkling2Line } from '@remixicon/react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { OrderStateBadge } from '@/components/orders/OrderStateBadge';
import { CallHelperCard } from '@/components/confirmation/CallHelperCard';
import { CustomerOnTheLine } from '@/components/confirmation/CustomerOnTheLine';
import type { useQueue } from '@/components/confirmation/PullPanel';
import { arDateTime } from '@/lib/format';
import { WINBACK_PART } from '@/lib/winback-part';
import { WinbackContext } from '@/components/confirmation/winback/WinbackContext';
import { TypeBadge } from '../TypeBadge';
import { onAndroid } from '@/lib/call-helper/android';
import { RATE_FORMULA_AR, type MyDay } from '@/lib/shughli/my-day-words';
import type { CardDesk, CardOrder } from '../OrderCard';
import { ActiveOrderCard, type ActivePresses } from './ActiveOrderCard';
import type { FieldEditors } from '../fields/RequiredBlock';
import { FoldCard } from './FoldCard';
import { MyHeader } from './MyHeader';
import { MyStanding } from './MyStanding';
import { PullBar, PullCaps, callIsOwed } from './PullBar';
import { WinbackSlot } from './WinbackSlot';
import { myDayVersion, useMyDay } from './useMyDay';

/**
 * «شغلي» — THE CONFIRMATION AGENT'S SCREEN, PHONE FIRST (the confirmation centre's stage 3). A desk is the same screen with more room.
 *
 * IT IS A LAYOUT, NOT A SECOND DESK. `ConfirmationMineScreen` keeps every read, every sender and every dialog — the call sheet, the outbox, the proof, the
 * twin question, the change request — and hands this what to draw and what to call. So a gate cannot differ between the two screens by being written twice,
 * and a colleague's desk (read only) is still drawn by the screen itself.
 *
 * One order is open at a time; the others she holds are one line each. The agent sees her own orders, lists and figures, and nothing of anybody else's.
 */

export type DeskOrder = CardOrder & { version: number; dueAt?: string | null; customer: { phone: string } };

export interface DeskData<O> extends CardDesk {
  work: O[];
  noAnswer: O[];
  closedToday: O[];
  waitingLater: number;
  callProofOn?: boolean;
  confirmed: { total: number };
  due?: { count: number; first: { id: string; orderNumber: string } | null; sentence?: string | null; button?: string | null };
}

/** Which order is open: the one she (or a press) chose, else the first call she owes, else the first she is waiting on. */
export function activeOrderOf<O extends { id: string }>(desk: { work: O[]; noAnswer: O[]; closedToday: O[] }, chosen: string | null): { order: O; closed: boolean } | null {
  const open = [...desk.work, ...desk.noAnswer];
  const hit = chosen ? open.find((o) => o.id === chosen) : undefined;
  if (hit) return { order: hit, closed: false };
  const shut = chosen ? desk.closedToday.find((o) => o.id === chosen) : undefined;
  if (shut) return { order: shut, closed: true };
  const first = desk.work[0] ?? desk.noAnswer[0];
  return first ? { order: first, closed: false } : null;
}

export function ShughliDesk<O extends DeskOrder>({
  data,
  queue,
  canPull,
  canTakeOnTheLine,
  canLogContact,
  canAskAssistant,
  canCreate,
  canEodReport,
  mayWriteNote,
  mayReadInsights,
  phone,
  busyId,
  flashId,
  activeId,
  onActivate,
  matches,
  proofLock,
  contactFirstText,
  holderId,
  offsetMs,
  pressedAt,
  domId,
  regionGate,
  editorFor,
  fieldEditorsFor,
  presses,
  deskHead,
  messages,
  doneList,
  postponed,
  postponedOpen,
  onPostponedOpen,
  onPulled,
  onShowOrder,
  onWorkFirst,
  onTaken,
  onReload,
  onCreate,
}: {
  data: DeskData<O>;
  queue: ReturnType<typeof useQueue>;
  canPull: boolean;
  canTakeOnTheLine: boolean;
  canLogContact: boolean;
  canAskAssistant: boolean;
  canCreate: boolean;
  /** «تقرير نهاية اليوم»: its door asks `team.monitor`, on the performance screen. */
  canEodReport: boolean;
  mayWriteNote: boolean;
  mayReadInsights: boolean;
  phone: boolean;
  busyId: string | null;
  flashId: string | null;
  activeId: string | null;
  onActivate: (orderId: string) => void;
  matches: (order: O, term: string) => boolean;
  proofLock: (order: O) => { text: string | null; wait: boolean };
  contactFirstText: string;
  holderId: string | null;
  /** Server clock minus phone clock. */
  offsetMs: number;
  /** When she last pressed «اتصال» on an order from this screen (phone clock). */
  pressedAt: Record<string, number>;
  domId: (orderId: string) => string;
  /** The governorate's select, drawn by the screen (or nothing). */
  regionGate: (order: O) => React.ReactNode;
  /** «تعديل الطلب»'s inline fields of one card — the screen draws them (it owns the PATCH). */
  editorFor?: (order: O) => React.ReactNode;
  /** Part 5: the inline editors of the fields the store asks for (a card of a store with no list draws none). */
  fieldEditorsFor?: (order: O) => FieldEditors | undefined;
  presses: ActivePresses<O>;
  /** The desk's own head: the watcher's picker, «تحديث» and «الشغل أول». */
  deskHead: React.ReactNode;
  /** The screen's error and notice lines. */
  messages: React.ReactNode;
  doneList: React.ReactNode;
  postponed: React.ReactNode;
  postponedOpen: boolean;
  onPostponedOpen: (open: boolean) => void;
  onPulled: () => void | Promise<void>;
  onShowOrder: (orderId: string) => void;
  onWorkFirst: (orderId: string) => void | Promise<void>;
  onTaken: (orderId: string) => void | Promise<void>;
  onReload: () => void | Promise<void>;
  onCreate: () => void;
}) {
  const myDay = useMyDay(myDayVersion(data));
  const [find, setFind] = useState('');
  const active = activeOrderOf(data, activeId);
  const order = active?.order ?? null;
  const held = data.work.length + data.noAnswer.length;
  const searching = find.trim() !== '';
  const others = data.work.filter((o) => o.id !== order?.id);
  const found = searching ? [...data.work, ...data.noAnswer, ...data.closedToday].filter((o) => matches(o, find)) : [];
  const android = typeof window !== 'undefined' && onAndroid();

  // A win-back's lost order, offer and presses — the same block on the ordinary card and on the offers card.
  const winbackBlock = (o: O) => (o.winback && !active?.closed ? <WinbackContext key={o.id} order={o} onChanged={onReload} /> : undefined);
  const ordinaryCard = (o: O) => (
    <ActiveOrderCard
      key={o.id}
      order={o}
      winbackBlock={winbackBlock(o)}
      closed={active!.closed}
      domId={domId(o.id)}
      flash={flashId === o.id}
      data={data}
      busy={busyId === o.id}
      phone={phone}
      canLogContact={canLogContact}
      canAskAssistant={canAskAssistant}
      mayWriteNote={mayWriteNote}
      mayReadInsights={mayReadInsights}
      proofOn={!!data.callProofOn}
      lock={proofLock(o)}
      contactFirstText={contactFirstText}
      holderId={holderId}
      regionGate={regionGate(o)}
      editor={editorFor?.(o)}
      fieldEditors={fieldEditorsFor?.(o)}
      why={myDay?.why?.[o.id]}
      pressedAt={pressedAt[o.id] ?? null}
      offsetMs={offsetMs}
      paired={android && !!o.callHelperLink}
      presses={presses}
    />
  );

  const row = (o: O, when?: string | null) => (
    <li key={o.id}>
      <Button variant="quiet"
        type="button"
        onClick={() => {
          setFind('');
          onActivate(o.id);
        }}
        className="flex min-h-11 w-full items-center gap-2 rounded-lg border border-[var(--sys-border)] bg-[var(--sys-card)] px-2 py-1 text-start"
      >
        <OrderStateBadge state={o.state} testStore={o.testStore} />
        <TypeBadge badge={o.typeBadge} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm text-[var(--sys-heading)]">
            <bdi dir="ltr" className="font-semibold">{o.orderNumber}</bdi> · <span dir="auto">{o.customer.fullName}</span>
          </span>
          <span className="block truncate text-note text-[var(--sys-muted-foreground)]">
            {o.items[0]?.productName}
            {when ? ` · ${when}` : ''}
          </span>
        </span>
        <span className="shrink-0 text-note font-semibold text-[var(--sys-primary)]">{o.id === order?.id ? 'مفتوح' : 'افتحيه'}</span>
      </Button>
    </li>
  );
  const whenOf = (o: O) => o.dueWords ?? (o.dueAt ? `الجاي ${arDateTime(o.dueAt)}` : null);

  const waiting = queue.data;
  const parts = waiting?.waitingPlan?.parts ?? (waiting && waiting.waitingNew !== undefined && waiting.waitingReturned !== undefined
    ? [
        { label: 'جديد', value: waiting.waitingNew },
        { label: 'راجع', value: waiting.waitingReturned },
        ...(waiting.waitingDue ? [{ label: 'مؤجَّل حان موعده', value: waiting.waitingDue }] : []),
        ...(waiting.waitingWinback ? [{ label: WINBACK_PART.label, value: waiting.waitingWinback }] : []),
      ]
    : []);

  return (
    <div data-shughli style={{ paddingBottom: "10rem" }} className="mx-auto flex w-full min-w-0 max-w-xl flex-col gap-3">
      {deskHead}
      <MyHeader myDay={myDay} caps={callIsOwed(data.due) && canPull && queue.data ? <PullCaps data={queue.data} myDay={myDay} /> : null} />
      <MyStanding version={myDayVersion(data)} />
      {messages}
      <PullBar
        queue={queue}
        canPull={canPull}
        myDay={myDay}
        handCount={held}
        onPulled={onPulled}
        onShowOrder={onShowOrder}
        workFirst={data.due}
        onWorkFirst={onWorkFirst}
        onTheLine={canTakeOnTheLine ? <CustomerOnTheLine onTaken={onTaken} /> : null}
      />

      {held + data.closedToday.length > 1 && (
        <input
          type="search"
          value={find}
          onChange={(e) => setFind(e.target.value)}
          aria-label="دوّري بطلباتك"
          placeholder="دوّري بطلباتك: رقم الطلب، الاسم، الهاتف"
          className="h-11 w-full rounded-lg border border-[var(--sys-border-input)] bg-[var(--sys-card)] px-3 text-sm"
        />
      )}
      {searching && (
        <section aria-label="نتيجة البحث">
          {found.length === 0 ? (
            <p className="text-note text-[var(--sys-muted-foreground)]">ما في طلب بإيدك يطابق «{find.trim()}».</p>
          ) : (
            <ul className="space-y-2">{found.map((o) => row(o, whenOf(o)))}</ul>
          )}
        </section>
      )}

      {order ? (
        // A win-back order's card goes through the win-back slot, which is handed the ordinary card as its fallback. The row itself says which are priced on offers; an
        // order it says nothing about is asked of «يومي», as before.
        (order.winback ? order.winback.offersCard : myDay?.winbackOrderIds?.includes(order.id)) && !active!.closed ? (
          <WinbackSlot key={order.id} orderId={order.id} onDone={onReload} context={winbackBlock(order)} fallback={ordinaryCard(order)} />
        ) : (
          ordinaryCard(order)
        )
      ) : (
        <Card plain>
          <EmptyState
            title="ما في طلب بإيدك هلّق"
            why={canPull ? 'اسحبي التالي من الزر. اللي بتسحبيه بيضل إلك لحد ما تأكّديه أو ترفضيه أو يرجع للطابور لحاله.' : 'بيطلعلك هون الطلب اللي بيتحوّل لإيدك.'}
          />
        </Card>
      )}

      {others.length > 0 && (
        <section aria-label="كمان بإيدي">
          <h2 className="mb-1 text-note font-semibold text-[var(--sys-muted-foreground)]">
            كمان بإيدي <span className="tabular-nums">({others.length})</span>
          </h2>
          <ul className="space-y-2">{others.map((o) => row(o, whenOf(o)))}</ul>
        </section>
      )}

      <FoldCard title="قوايمي" count={data.noAnswer.length + (myDay?.winbackListCount ?? 0)} tone={data.noAnswer.length > 0 ? 'warning' : undefined}>
        <h3 className="text-sm font-semibold text-[var(--sys-heading)]">لا رد — بينتظروا وقتهم ({data.noAnswer.length})</h3>
        {data.noAnswer.length === 0 ? (
          <p className="text-note text-[var(--sys-muted-foreground)]">ما في طلب ما ردّ عليه حدا.</p>
        ) : (
          <ul className="space-y-2">{data.noAnswer.map((o) => row(o, whenOf(o)))}</ul>
        )}
        {data.closedToday.length > 0 && (
          <>
            <h3 className="text-sm font-semibold text-[var(--sys-heading)]">أُغلقت اليوم تلقائيّاً ({data.closedToday.length}) — للقراءة</h3>
            <ul className="space-y-2">{data.closedToday.map((o) => row(o, o.closedWords))}</ul>
          </>
        )}
        {data.waitingLater > 0 && <p className="text-note text-[var(--sys-muted-foreground)]">و{data.waitingLater} مؤجّلة ليوم لاحق — تعود إلى هنا في موعدها</p>}
        <Link href="/confirmation/winback-list" className="flex min-h-11 items-center justify-between rounded-lg border border-[var(--sys-border)] px-3 text-sm">
          <span>قايمة الاسترجاع</span>
          <span className="tabular-nums" dir="ltr">{myDay?.winbackListCount ?? '—'}</span>
        </Link>
      </FoldCard>

      <FoldCard title="المؤجلة" open={postponedOpen} onToggle={onPostponedOpen}>
        {postponed}
      </FoldCard>

      <FoldCard title="أكّدتها اليوم" count={data.confirmed.total}>
        {doneList}
      </FoldCard>

      <FoldCard title="أرقامي اليوم" count={`التأكيد ${myDay?.today.rate === null || !myDay ? '—' : `${myDay.today.rate}%`}`}>
        {myDay ? (
          <>
            <dl className="grid grid-cols-3 gap-2 text-center">
              {(
                [
                  ['سحبت', myDay.today.pulled],
                  ['أكّدت', myDay.today.confirmed],
                  ['لا رد', myDay.today.noAnswer],
                  ['أجّلت', myDay.today.postponed],
                  ['ألغيت', myDay.today.cancelled],
                  ['من سحبات اليوم أكّدت', myDay.today.confirmedOfPulled],
                ] as const
              ).map(([label, value]) => (
                <div key={label} className="rounded-lg border border-[var(--sys-border)] p-2">
                  <dt className="text-note text-[var(--sys-muted-foreground)]">{label}</dt>
                  <dd className="text-lg font-bold tabular-nums text-[var(--sys-heading)]">{value}</dd>
                </div>
              ))}
            </dl>
            <p className="text-note text-[var(--sys-muted)]">{RATE_FORMULA_AR}</p>
          </>
        ) : (
          <p className="text-note text-[var(--sys-muted-foreground)]">ما وصلت الأرقام بعد.</p>
        )}
      </FoldCard>

      {canPull && waiting && (
        <FoldCard title="الطابور" count={waiting.waiting}>
          {parts.length > 0 && (
            <p className="flex flex-wrap gap-x-3 text-note text-[var(--sys-muted-foreground)]">
              {parts.map((p) => (
                <span key={p.label}>
                  <b className="tabular-nums text-[var(--sys-heading)]">{p.value}</b> {p.label}
                </span>
              ))}
            </p>
          )}
          {!!waiting.waitingOnADate && <p className="text-note text-[var(--sys-muted)]">و{waiting.waitingOnADate} مؤجَّلة حتى موعدها — تُسحب في يومها وحدها</p>}
          {!!waiting.reservedForColleagues && (
            <p className="text-note text-[var(--sys-muted)]">و{waiting.reservedForColleagues} تابعة لزميلاتك — زبائنهنّ السابقين، ما بتسحبيها</p>
          )}
          <p className="text-note text-[var(--sys-muted)]">{waiting.waitingPlan?.rule ?? waiting.waitingRule}</p>
        </FoldCard>
      )}

      {/* «مساعد الاتصال» — on a phone, her own desk: pairing and unpairing are here. */}
      {phone && holderId && <CallHelperCard onChange={() => void onReload()} />}

      <nav aria-label="أدوات" className="flex gap-2 overflow-x-auto pb-1">
        {canCreate && (
          <Button type="button" variant="secondary" size="sm" className="shrink-0" onClick={onCreate}>
            <RiAddCircleLine className="h-4 w-4" />
            إنشاء طلب
          </Button>
        )}
        {canAskAssistant && order && !active!.closed && (
          <Button type="button" variant="secondary" size="sm" className="shrink-0" onClick={() => presses.onDialog('assist', order)}>
            <RiSparkling2Line className="h-4 w-4" />
            المساعد الذكي
          </Button>
        )}
        {canEodReport && (
          <Link href="/growth/performance?tab=eod" className="inline-flex min-h-11 shrink-0 items-center rounded-lg border border-[var(--sys-border)] px-3 text-sm">
            تقرير نهاية اليوم
          </Link>
        )}
      </nav>
    </div>
  );
}
