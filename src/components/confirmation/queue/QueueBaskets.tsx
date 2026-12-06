"use client";

import React, { useCallback, useId, useState } from "react";
import { RiArrowDownSLine } from "@remixicon/react";
import { Card } from "@/components/ui/Card";
import { Rows } from "@/components/ui/Rows";
import { Pager } from "@/components/ui/Pager";
import { EmptyState } from "@/components/ui/EmptyState";
import { LoadFailed } from "@/components/ui/LoadFailed";
import { ListToolbar } from "@/components/ui/ListToolbar";
import { OrderRef } from "@/components/orders/OrderRef";
import { usePagedList, type PagedRead } from "@/hooks/usePagedList";
import {
  CONFIRMATION_STATUS_AR,
  type ConfirmationStatus,
} from "@/lib/confirmation-workflow";
import type { QueueResponse } from "@/components/confirmation/PullPanel";

/**
 * «الطلبات الجديدة» — THE POOL IN BASKETS, EACH CLOSED UNTIL IT IS OPENED (P6, the queue screen; Ahmed: «القائمة اللانهائية بدها تنشال»).
 *
 * The screen drew every order of the pool under its numbers and the scroll never ended. Now the numbers are the baskets: one section per card, closed,
 * with its count in the header. A section draws nothing and asks the server for nothing until it is opened; opened, it reads ONE page at a time
 * (`/api/confirmation/queue/orders`, the page size the owner's setting `queuePageSize` — not this file's), with a search box, a status filter and
 * the page bar. At most one page of rows is ever in the screen per basket. Pressing a card of the numbers opens its basket and no other.
 */

export interface BasketCard {
  key: string;
  label: string;
  hint: string;
  value: number;
}

/** The baskets the queue answer has numbers for, in the order the cards say them. Pure. «عليها إشكال» is not here — its list is the issues screen. */
export function basketCards(
  data: Pick<
    QueueResponse,
    | "waitingPlan"
    | "waitingNew"
    | "waitingReturned"
    | "waitingDue"
    | "waitingOnADate"
  >,
): BasketCard[] {
  const cards: BasketCard[] = [];
  if (data.waitingPlan) {
    for (const p of data.waitingPlan.parts)
      if (p.key)
        cards.push({
          key: p.key,
          label: p.label,
          hint: p.hint,
          value: p.value,
        });
  } else {
    if (data.waitingNew !== undefined)
      cards.push({
        key: "fresh",
        label: "جديد",
        hint: "ما حدا اتصل فيه",
        value: data.waitingNew,
      });
    if (data.waitingReturned !== undefined)
      cards.push({
        key: "returned",
        label: "راجع",
        hint: "اتّصلوا فيه ورجع للطابور",
        value: data.waitingReturned,
      });
    if (data.waitingDue)
      cards.push({
        key: "due",
        label: "مؤجَّل حان موعده",
        hint: "موعده وصل",
        value: data.waitingDue,
      });
  }
  if (data.waitingOnADate)
    cards.push({
      key: "postponed",
      label: "مؤجَّلة",
      hint: "لسا ما حان موعدها",
      value: data.waitingOnADate,
    });
  return cards;
}

interface PoolRow {
  id: string;
  orderNumber: string;
  confirmationStatus: string;
  postponeCount: number;
  customer: { fullName: string; city: string };
  reservedFor?: { id: string; name: string } | null;
}

const OPEN_STATUSES = [
  "NEW",
  "IN_PROGRESS",
  "NO_ANSWER",
  "FOLLOW_UP_REQUIRED",
  "POSTPONED",
] as const;

/** The door's answer into the hook's shape — module-level, so the hook's loader stays one function. */
function readPage(body: unknown): PagedRead<PoolRow, undefined> {
  const b = (body ?? {}) as {
    rows?: PoolRow[];
    pagination?: PagedRead<PoolRow, undefined>["pagination"];
  };
  return {
    rows: Array.isArray(b.rows) ? b.rows : [],
    pagination: b.pagination ?? { total: 0, page: 1, limit: 25, totalPages: 1 },
    extra: undefined,
  };
}

function BasketBody({ basket }: { basket: string }) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const list = usePagedList<PoolRow>({
    url: "/api/confirmation/queue/orders",
    params: { basket, q: search.trim() || undefined, status },
    read: readPage,
  });
  const reset = useCallback(() => {
    setSearch("");
    setStatus("all");
  }, []);

  // The page the server named is the most this basket ever draws: a hundred rows from a door that forgot its limit are still one page here.
  const pageRows = list.rows.slice(0, Math.max(1, list.pagination.limit));

  return (
    <div className="space-y-3 p-3">
      <ListToolbar
        search={search}
        onSearch={setSearch}
        placeholder="بحث برقم الطلب أو اسم العميل أو هاتفه…"
        filters={[
          {
            key: "status",
            label: "الحالة",
            value: status,
            onChange: setStatus,
            options: [
              { value: "all", label: "كل الحالات" },
              ...OPEN_STATUSES.map((s) => ({
                value: s,
                label: CONFIRMATION_STATUS_AR[s as ConfirmationStatus],
              })),
            ],
          },
        ]}
        activeCount={(search.trim() ? 1 : 0) + (status !== "all" ? 1 : 0)}
        onReset={reset}
      />
      {list.error && list.rows.length === 0 ? (
        <LoadFailed message={list.error} onRetry={() => void list.reload()} />
      ) : (
        <>
          <Rows
            rows={pageRows}
            keyOf={(o) => o.id}
            columns={[
              {
                key: "order",
                label: "الطلب",
                primary: true,
                render: (o) => (
                  <OrderRef
                    id={o.id}
                    number={o.orderNumber}
                    className="font-medium text-[var(--sys-heading)]"
                  />
                ),
              },
              {
                key: "customer",
                label: "العميل",
                primary: true,
                render: (o) => `${o.customer.fullName} · ${o.customer.city}`,
              },
              {
                key: "state",
                label: "الحالة",
                render: (o) =>
                  CONFIRMATION_STATUS_AR[
                    o.confirmationStatus as ConfirmationStatus
                  ] ?? "غير معروفة",
              },
              // A returning customer's order, held for the agent who worked him last (order-reservation.ts). «—» when it is everybody's.
              {
                key: "heldFor",
                label: "تابع لـ",
                render: (o) => o.reservedFor?.name ?? "—",
              },
              {
                key: "postponed",
                label: "التأجيلات",
                align: "end",
                render: (o) => (
                  <span className="tabular-nums">{o.postponeCount}</span>
                ),
              },
            ]}
            empty={
              list.loading ? (
                <p className="py-6 text-center text-sm text-[var(--sys-muted-foreground)]">
                  جارٍ التحميل…
                </p>
              ) : (
                <EmptyState
                  title="لا طلبات هون"
                  why="السلة فاضية، أو ما في طلب بيطابق البحث والحالة."
                />
              )
            }
          />
          {list.pagination.total > 0 && (
            <Pager
              page={list.pagination.page}
              totalPages={list.pagination.totalPages}
              total={list.pagination.total}
              shown={pageRows.length}
              noun="طلب"
              loading={list.loading}
              onPage={list.goTo}
            />
          )}
        </>
      )}
    </div>
  );
}

/** One basket: a header that says what it is and how many, closed until pressed. */
function BasketSection({
  card,
  open,
  onToggle,
}: {
  card: BasketCard;
  open: boolean;
  onToggle: () => void;
}) {
  const bodyId = useId();
  return (
    <div data-basket={card.key}>
      <Card className="overflow-hidden">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={bodyId}
          className="flex min-h-11 w-full items-center gap-3 px-4 py-3 text-start"
        >
          <span className="font-semibold text-[var(--sys-heading)]">
            {card.label}
          </span>
          <span className="rounded-full bg-[var(--sys-primary-soft)] px-2 text-note font-semibold tabular-nums text-[var(--sys-heading)]">
            {card.value}
          </span>
          <span className="hidden text-note text-[var(--sys-muted)] sm:inline">
            {card.hint}
          </span>
          <RiArrowDownSLine
            className={`ms-auto h-5 w-5 text-[var(--sys-muted-foreground)] transition-transform ${open ? "rotate-180" : ""}`}
            aria-hidden
          />
        </button>
        <div id={bodyId} hidden={!open}>
          {open && <BasketBody basket={card.key} />}
        </div>
      </Card>
    </div>
  );
}

/**
 * The sections. `opened` is held by the screen so a card of the numbers can open its basket from above (`onBasket`), and a section can be toggled from its own header.
 */
export function QueueBaskets({
  cards,
  opened,
  onToggle,
}: {
  cards: BasketCard[];
  opened: ReadonlySet<string>;
  onToggle: (key: string) => void;
}) {
  if (cards.length === 0) return null;
  return (
    <section aria-label="سلال الطلبات" className="space-y-3">
      {cards.map((c) => (
        <BasketSection
          key={c.key}
          card={c}
          open={opened.has(c.key)}
          onToggle={() => onToggle(c.key)}
        />
      ))}
    </section>
  );
}
