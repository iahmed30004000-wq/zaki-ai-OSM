import type { SessionUser } from '@/types/auth';
import { requireContext, seesAllCountries } from '../geo-context';
import type { ThreadScope } from './landing-threads';

/**
 * The «رسائل اللاندينج» screen's scope: the store chosen at the top of the system, and whether this person sees every
 * store (then a thread no store could be told for is theirs too). See `ThreadScope` in landing-threads.ts.
 *
 * The company is the context's — the same one `tenantOf` gives, read with the store in one go.
 */
export async function landingScope(user: SessionUser): Promise<{ companyId: string; scope: ThreadScope }> {
  const ctx = await requireContext();
  return { companyId: ctx.companyId, scope: { storeId: ctx.storeId, seesAll: seesAllCountries(user) } };
}
