import { db } from './db';

/**
 * THE COMPANY OF AN ACCOUNT THAT HAS NONE — the platform's super admin (F-47, A-127 · C-4).
 *
 * Two rules, one file, so no door writes a third:
 *
 *   · `firstCompanyId()` — where the platform admin STANDS when he has no company (`tenantOf`, `previewableTarget`):
 *     the oldest company, read in a fixed order (`createdAt`, then `id`), so «the first» is the same row on every
 *     read and not whatever the database plan returns first. With one company it is that company, as it always was.
 *
 *   · `singleCompanyId()` — where something is WRITTEN for him (an employee he creates, an audit row of his): only
 *     when exactly one company exists. With two, nobody can tell whose record it is, so it throws `NoSingleCompany`
 *     with a code the caller can match, never a guess.
 */

/** The fixed order of «the first company». */
export const FIRST_COMPANY_ORDER = [{ createdAt: 'asc' as const }, { id: 'asc' as const }];

export async function firstCompanyId(): Promise<string | null> {
  const first = await db.company.findFirst({ select: { id: true }, orderBy: FIRST_COMPANY_ORDER });
  return first?.id ?? null;
}

export type NoSingleCompanyCode = 'NO_COMPANY' | 'COMPANY_AMBIGUOUS';

/** Exactly one company was needed, and there is none or more than one. `code` says which. */
export class NoSingleCompany extends Error {
  readonly code: NoSingleCompanyCode;
  constructor(code: NoSingleCompanyCode) {
    // The words are the ones `resolveSingleCompanyId` always threw — logs and tests that read them keep working.
    super(code === 'NO_COMPANY' ? 'No company configured in platform' : 'Multiple companies exist but no explicit company context was provided');
    this.name = 'NoSingleCompany';
    this.code = code;
  }
}

export function isNoSingleCompany(error: unknown): error is NoSingleCompany {
  return error instanceof NoSingleCompany;
}

export async function singleCompanyId(): Promise<string> {
  const companies = await db.company.findMany({ select: { id: true }, take: 2 });
  if (companies.length === 0) throw new NoSingleCompany('NO_COMPANY');
  if (companies.length > 1) throw new NoSingleCompany('COMPANY_AMBIGUOUS');
  return companies[0].id;
}
