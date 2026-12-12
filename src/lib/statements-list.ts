import type { Prisma } from '@prisma/client';
import { endOfLocalDay, startOfLocalDay } from '@/lib/local-day';

/**
 * WHAT THE LIST OF COURIER STATEMENTS IS ASKED — READ ONCE, FOR THE COLLECTION SCREEN AND THE MATCHING SCREEN.
 *
 * `GET /api/finance/statements` used to answer the newest hundred and nothing else: no page, no search, no date. A store that
 * has imported more than a hundred statements could not reach the older ones from either screen, and a person who knew the
 * number («SH-2026-0412») had no way to type it. This adds the questions, and only the questions: every one is OPTIONAL and a
 * request that sends none gets exactly the list it always got (the newest hundred, same order, same rows).
 *
 *   ?q=         the statement's reference OR its file name contains it (any case). A statement number is the thing a clerk has in hand.
 *   ?id=        exactly this statement — a link from one screen to another opens it even when it is older than the newest hundred.
 *   ?status=    IMPORTED | RECEIPTED | MATCHED | APPROVED — anything else is not a choice and is ignored.
 *   ?from= ?to= the day it was IMPORTED (`createdAt`, a real instant every row has), yyyy-MM-dd, both ends inclusive.
 *   ?page= ?limit=  25 a page on a screen that asks, the old hundred when nobody does.
 *
 * The company and the store stay at the TOP of the question and what was chosen is ANDed onto it: no choice can widen what
 * the person may see. Nothing here reads or changes a figure — it only narrows which statements are listed.
 */

export const STATEMENT_STATUSES = ['IMPORTED', 'RECEIPTED', 'MATCHED', 'APPROVED'] as const;

/** The most a screen can ask for in one page. */
export const STATEMENTS_MAX_LIMIT = 100;
/** What a request that asks for no page gets — the old `take: 100`. */
export const STATEMENTS_LEGACY_LIMIT = 100;
/** A search word longer than this is not a statement number. */
const MAX_WORD = 80;

export interface StatementsChoice {
  id: string;
  q: string;
  status: string;
  from: string;
  to: string;
}

export function statementsChoice(params: URLSearchParams): StatementsChoice {
  const word = (params.get('q') ?? '').trim().slice(0, MAX_WORD);
  const status = (params.get('status') ?? '').trim().toUpperCase();
  return {
    id: (params.get('id') ?? '').trim().slice(0, 64),
    q: word,
    status: (STATEMENT_STATUSES as readonly string[]).includes(status) ? status : '',
    from: params.get('from') ?? '',
    to: params.get('to') ?? '',
  };
}

export function statementsWhere(
  scope: { companyId: string; storeId: string },
  choice: StatementsChoice
): Prisma.CourierStatementWhereInput {
  const and: Prisma.CourierStatementWhereInput[] = [];
  if (choice.id) and.push({ id: choice.id });
  if (choice.q) {
    and.push({
      OR: [
        { reference: { contains: choice.q, mode: 'insensitive' } },
        { fileName: { contains: choice.q, mode: 'insensitive' } },
      ],
    });
  }
  if (choice.status) and.push({ status: choice.status });
  const from = choice.from ? startOfLocalDay(choice.from) : null;
  const to = choice.to ? endOfLocalDay(choice.to) : null;
  if (from || to) and.push({ createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } });
  return { companyId: scope.companyId, storeId: scope.storeId, ...(and.length ? { AND: and } : {}) };
}
