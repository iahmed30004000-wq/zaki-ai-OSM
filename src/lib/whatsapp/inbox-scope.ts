import type { SessionUser } from '@/types/auth';
import { getPermissionScope } from '../authorization';
import { geoReach, seesAllCountries } from '../geo-context';

/**
 * WHICH CONVERSATIONS THIS PERSON MAY TOUCH (perm-plan PR-13, WA-3, D1-i).
 *
 * `whatsapp.view` can be saved at «المسندة إليه» (ASSIGNED), and the screens that grant it show the choice — but the inbox
 * doors never read the scope, so a person limited to her own conversations listed, opened, answered and closed every
 * conversation of the company. The stored choice is obeyed now: ASSIGNED sees the conversations assigned to her and the
 * ones nobody has taken yet (the pool she can take from), and nothing else.
 *
 * `null` = no restriction. That is the answer for «كل الشركة», for the owner (who holds everything centrally), and also for
 * a person with NO view scope at all: the doors that do not ask the view key (sending, closing) must not start refusing
 * somebody the engine never narrowed — the doors that DO ask it have already refused a person without it.
 *
 * ONLY «المسندة إليه» narrows. The migration that introduced the inbox (20260911150000) copied `whatsapp.view` from the orders and
 * customers rows WITH their scope, so some roles carry an OWN row the catalog never offered and no screen can tick; reading it
 * as narrowing would take conversations away from people on the day of the deploy. The owner decided D1-i for ASSIGNED, and
 * that is all this obeys.
 *
 * Returned as a Prisma fragment to put inside `AND: [ … ]`, so it never collides with the search's own `OR`.
 */
export function inboxScopeWhere(user: SessionUser): Record<string, unknown> | null {
  const scope = getPermissionScope(user, 'whatsapp.view');
  if (scope?.scope !== 'ASSIGNED') return null;
  return { OR: [{ assignedUserId: user.id }, { assignedUserId: null }] };
}

/**
 * ═══════════════════════════════════════════════════════════════════════
 * HER COUNTRIES' CONVERSATIONS ONLY (one number per country — the owner, 02/12: «سوريا والأردن منفصلين»).
 *
 * A conversation belongs to the country of the number it lives on (`whatsapp_connections.countryId`). A person who does not
 * see every country (`seesAllCountries`: SUPER_ADMIN or «إدارة الدول والمتاجر») sees the conversations of the numbers bound
 * to the countries she reaches — the app's own reach rule (`geoReach`: her country grants, narrowed to the countries of her
 * named stores when she has any) — and the conversations of the company default (a number bound to no country, which
 * serves everybody exactly as it did before the owner bound anything). A Jordan-only agent does not see Syria's number's
 * conversations, in the list, in the thread, in a send, or in a file.
 *
 * `null` = no restriction (she sees every country). No query is made for her.
 * Like the scope above, a fragment for `AND: [ … ]` on a conversation.
 * ═══════════════════════════════════════════════════════════════════════
 */
export async function inboxCountryWhere(user: SessionUser, companyId: string): Promise<Record<string, unknown> | null> {
  if (seesAllCountries(user)) return null;
  const reach = await geoReach(user, companyId);
  if (!reach) return null;
  return { OR: [{ connection: { countryId: null } }, { connection: { countryId: { in: reach.countryIds } } }] };
}

/** Both narrowings, ready for `AND: [ … ]` on a conversation (empty = none). */
export async function inboxWhere(user: SessionUser, companyId: string): Promise<Record<string, unknown>[]> {
  const out: Record<string, unknown>[] = [];
  const mine = inboxScopeWhere(user);
  if (mine) out.push(mine);
  const countries = await inboxCountryWhere(user, companyId);
  if (countries) out.push(countries);
  return out;
}
