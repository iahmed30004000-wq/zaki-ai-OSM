import { beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Geo context guard — the service layer rejects any request without a valid
 * country + store selection. Prisma, auth and next/headers are mocked; the
 * signing, validation and entry rules run for real.
 */

const { db, requireCompanyTenant, can, jar, hdr } = vi.hoisted(() => ({
  db: {
    country: { findFirst: vi.fn(), findMany: vi.fn() },
    store: { findMany: vi.fn(), findFirst: vi.fn() },
    userStoreAccess: { findMany: vi.fn() },
  },
  requireCompanyTenant: vi.fn(),
  can: vi.fn(),
  jar: { value: undefined as string | undefined },
  hdr: { store: undefined as string | undefined },
}));

vi.mock('@/lib/db', () => ({ db }));
vi.mock('./db', () => ({ db }));
vi.mock('./auth', () => ({ requireCompanyTenant: (...a: unknown[]) => requireCompanyTenant(...a) }));
vi.mock('./authorization', () => ({ can: (...a: unknown[]) => can(...a) }));
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => (jar.value ? { value: jar.value } : undefined) }),
  headers: async () => ({ get: (k: string) => (k.toLowerCase() === 'x-zaki-store' ? (hdr.store ?? null) : null) }),
}));

import {
  ContextError,
  listAccessibleCountries,
  listAccessibleStores,
  reachesStore,
  readSelection,
  requireContext,
  resolveEntry,
  signSelection,
  validateSelection,
} from './geo-context';
import { apiError } from './api-error';

const agent = { id: 'u-agent', role: 'CONFIRMATION_AGENT', status: 'ACTIVE' } as any;
const COMPANY = 'company-1';
const JO = '11111111-1111-4111-8111-111111111111';
const SY = '22222222-2222-4222-8222-222222222222';
const STORE_JO = '33333333-3333-4333-8333-333333333333';
const STORE_SY = '44444444-4444-4444-8444-444444444444';

const joCountry = {
  id: JO, code: 'JO', name: 'الأردن', currencyCode: 'JOD', minorUnit: 3,
  timezone: 'Asia/Amman', orderPrefix: 'ORD', allowNegativeStock: false,
};

beforeEach(() => {
  vi.clearAllMocks();
  jar.value = undefined;
  hdr.store = undefined;
  requireCompanyTenant.mockResolvedValue({ user: agent, companyId: COMPANY });
  can.mockReturnValue(false);
  db.userStoreAccess.findMany.mockResolvedValue([]); // no narrowing: every store of the country
});

describe('requireContext', () => {
  it('rejects a request with no selection (400 CONTEXT_REQUIRED)', async () => {
    const err = await requireContext().catch((e) => e);
    expect(err).toBeInstanceOf(ContextError);
    expect(err.code).toBe('CONTEXT_REQUIRED');
    // `errorAr` travels beside `error` now — see api-error.ts. Matched
    // rather than deep-equalled so the sentence can be reworded without
    // this test being about wording.
    expect(apiError(err)).toMatchObject({ body: { error: err.message, code: 'CONTEXT_REQUIRED' }, status: 400 });
    expect(apiError(err).body.errorAr, 'بلا جملةٍ يقرأها الإنسان').toBeTruthy();
  });

  it('rejects a country without a store (STORE_REQUIRED)', async () => {
    jar.value = await signSelection(agent.id, { countryId: JO, storeId: null });
    const err = await requireContext().catch((e) => e);
    expect(err.code).toBe('STORE_REQUIRED');
  });

  it('rejects a selection signed for another user', async () => {
    jar.value = await signSelection('someone-else', { countryId: JO, storeId: STORE_JO });
    const err = await requireContext().catch((e) => e);
    expect(err.code).toBe('CONTEXT_REQUIRED');
  });

  it('rejects a tampered selection token', async () => {
    const token = await signSelection(agent.id, { countryId: JO, storeId: STORE_JO });
    jar.value = token.slice(0, -2) + (token.endsWith('AA') ? 'BB' : 'AA');
    const err = await requireContext().catch((e) => e);
    expect(err.code).toBe('CONTEXT_REQUIRED');
  });

  it('rejects a country the user is no longer assigned to (403)', async () => {
    jar.value = await signSelection(agent.id, { countryId: SY, storeId: STORE_SY });
    db.country.findFirst.mockResolvedValue(null); // access filter in the query excludes it
    const err = await requireContext().catch((e) => e);
    expect(apiError(err).status).toBe(403);
  });

  it('rejects a store that is not in the selected country (403)', async () => {
    jar.value = await signSelection(agent.id, { countryId: JO, storeId: STORE_SY });
    db.country.findFirst.mockResolvedValue({ id: JO });
    db.store.findMany.mockResolvedValue([{ id: STORE_JO }]);
    const err = await requireContext().catch((e) => e);
    expect(apiError(err).status).toBe(403);
  });

  it('returns tenant, country and store for a valid selection', async () => {
    jar.value = await signSelection(agent.id, { countryId: JO, storeId: STORE_JO });
    db.country.findFirst.mockResolvedValueOnce({ id: JO }).mockResolvedValueOnce(joCountry);
    db.store.findMany.mockResolvedValue([{ id: STORE_JO }]);
    db.store.findFirst.mockResolvedValue({ orderPrefix: 'JO1' });
    const ctx = await requireContext();
    expect(ctx).toMatchObject({ companyId: COMPANY, countryId: JO, storeId: STORE_JO, country: { minorUnit: 3 } });
    // «كل متجر بيعدّ طلباته»: the selected store's own prefix, read in this company only.
    expect(ctx.storeOrderPrefix).toBe('JO1');
    expect(db.store.findFirst).toHaveBeenCalledWith({ where: { id: STORE_JO, companyId: COMPANY }, select: { orderPrefix: true } });
  });
});

describe('access is applied inside the query', () => {
  it('a non-manager only lists countries with an access row', async () => {
    db.country.findMany.mockResolvedValue([]);
    await listAccessibleCountries(agent, COMPANY);
    expect(db.country.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { companyId: COMPANY, isActive: true, access: { some: { userId: agent.id } } },
      })
    );
  });

  it('a geo.manage holder lists every country of the company', async () => {
    can.mockImplementation((_u: unknown, p: string) => p === 'geo.manage');
    db.country.findMany.mockResolvedValue([]);
    await listAccessibleCountries(agent, COMPANY);
    expect(db.country.findMany.mock.calls[0][0].where).toEqual({ companyId: COMPANY, isActive: true });
  });

  /**
   * A door that opens onto an empty room is worse than no door: the reach
   * rule now gives somebody nothing in a country where no store was named
   * for them, so the picker must not offer that country at all.
   */
  it('and somebody named stores is offered only those stores’ countries', async () => {
    db.userStoreAccess.findMany.mockResolvedValue([{ storeId: STORE_SY, store: { countryId: SY } }]);
    db.country.findMany.mockResolvedValue([]);
    await listAccessibleCountries(agent, COMPANY);
    expect(db.country.findMany.mock.calls[0][0].where, 'يُعرَض عليه بلدٌ لا متجرَ له فيه').toEqual({
      companyId: COMPANY,
      isActive: true,
      access: { some: { userId: agent.id } },
      id: { in: [SY] },
    });
  });
});

describe('selection rules', () => {
  it('switching country without a store clears the store', async () => {
    db.country.findFirst.mockResolvedValue({ id: SY });
    db.store.findMany.mockResolvedValue([{ id: STORE_SY }]);
    await expect(validateSelection(agent, COMPANY, SY, null)).resolves.toEqual({ countryId: SY, storeId: null });
  });

  it('a signed selection round-trips only for its own user', async () => {
    const token = await signSelection(agent.id, { countryId: JO, storeId: STORE_JO });
    await expect(readSelection(agent.id, token)).resolves.toEqual({ countryId: JO, storeId: STORE_JO });
    await expect(readSelection('other', token)).resolves.toBeNull();
  });
});

describe('resolveEntry skip rules', () => {
  const country = (id: string, name: string) => ({ id, code: 'XX', name, currencyCode: 'USD', _count: { stores: 1 } });

  it('one country with one store skips both pickers', async () => {
    db.country.findMany.mockResolvedValue([country(JO, 'الأردن')]);
    db.country.findFirst.mockResolvedValue({ id: JO });
    db.store.findMany.mockResolvedValue([{ id: STORE_JO, name: 'Main' }]);
    const entry = await resolveEntry(agent, COMPANY, null);
    expect(entry.skipCountryPicker).toBe(true);
    expect(entry.selection).toEqual({ countryId: JO, storeId: STORE_JO });
    expect(entry.next).toBe('READY');
  });

  it('two countries and no selection asks for the country', async () => {
    db.country.findMany.mockResolvedValue([country(JO, 'الأردن'), country(SY, 'سوريا')]);
    const entry = await resolveEntry(agent, COMPANY, null);
    expect(entry.skipCountryPicker).toBe(false);
    expect(entry.selection).toBeNull();
    expect(entry.next).toBe('PICK_COUNTRY');
  });

  it('a country with zero stores leads to creating the first store, not a dead end', async () => {
    db.country.findMany.mockResolvedValue([country(JO, 'الأردن')]);
    db.country.findFirst.mockResolvedValue({ id: JO });
    db.store.findMany.mockResolvedValue([]);
    const entry = await resolveEntry(agent, COMPANY, null);
    expect(entry.next).toBe('CREATE_FIRST_STORE');
  });

  it('a stale store in the cookie is dropped, the country is kept', async () => {
    db.country.findMany.mockResolvedValue([country(JO, 'الأردن'), country(SY, 'سوريا')]);
    db.country.findFirst.mockResolvedValue({ id: JO });
    db.store.findMany.mockResolvedValue([{ id: STORE_JO }, { id: 'another-store' }]);
    const entry = await resolveEntry(agent, COMPANY, { countryId: JO, storeId: STORE_SY });
    expect(entry.selection).toEqual({ countryId: JO, storeId: null });
    expect(entry.next).toBe('PICK_STORE');
  });
});

describe('the store-entry rule (shared with the notification audience)', () => {
  const facts = {
    seesAll: false,
    countryOpen: true,
    countryAssigned: true,
    storesInCountry: [] as string[],
    hasStoreGrants: false,
  };

  it('no store named anywhere = the country grant governs', () => {
    expect(reachesStore(facts, STORE_JO)).toBe(true);
  });

  it('named stores limit the country to those stores', () => {
    expect(reachesStore({ ...facts, hasStoreGrants: true, storesInCountry: [STORE_JO] }, STORE_JO)).toBe(true);
    expect(reachesStore({ ...facts, hasStoreGrants: true, storesInCountry: ['another-store'] }, STORE_JO)).toBe(false);
  });

  /**
   * THE HOLE THIS RULE HAD, AND THE REPORT THAT FOUND IT.
   *
   * «no rows in THIS country» used to mean «every store in it». So an
   * employee named one store in Syria, and assigned Libya as a country,
   * reached every Libyan store — measured on the dev database: eight
   * employees granted one store each reached two.
   *
   * Somebody who was named stores is confined to them everywhere. A
   * country where none was named for them holds nothing of theirs.
   */
  it('and a country where none was named for them holds nothing', () => {
    const namedElsewhere = { ...facts, hasStoreGrants: true, storesInCountry: [] as string[] };
    expect(reachesStore(namedElsewhere, STORE_JO), 'متجرٌ لم يُمنح صار مفتوحاً').toBe(false);
  });

  it('refuses a country the user is not assigned to', () => {
    expect(reachesStore({ ...facts, countryAssigned: false }, STORE_JO)).toBe(false);
  });

  it('geo.manage skips assignment and narrowing, but not a closed country', () => {
    expect(reachesStore({ ...facts, seesAll: true, countryAssigned: false, storesInCountry: ['x'] }, STORE_JO)).toBe(true);
    expect(reachesStore({ ...facts, seesAll: true, countryOpen: false }, STORE_JO)).toBe(false);
  });

  it('the picker applies the same narrowing', async () => {
    db.country.findFirst.mockResolvedValue({ id: JO });
    db.store.findMany.mockResolvedValue([{ id: STORE_JO }, { id: 'another-store' }]);
    // The rows now carry their store's country: the rule asks whether a
    // named store exists ANYWHERE, not only in the country being listed.
    db.userStoreAccess.findMany.mockResolvedValue([{ storeId: STORE_JO, store: { countryId: JO } }]);
    await expect(listAccessibleStores(agent, COMPANY, JO)).resolves.toEqual([{ id: STORE_JO }]);
  });

  /**
   * THE PICKER MUST ASK THE SAME QUESTION THE RULE ASKS.
   *
   * If it loads only the stores named in the country being listed, then a
   * user named a store SOMEWHERE ELSE looks unnamed here — and «unnamed»
   * means «every store», which is the hole again, reached by a different
   * road. This mock answers the query it is actually given, so a
   * per-country query returns nothing and the difference shows.
   */
  it('and loads every named store, not only this country’s', async () => {
    db.country.findFirst.mockResolvedValue({ id: JO });
    db.store.findMany.mockResolvedValue([{ id: STORE_JO }, { id: 'another-store' }]);
    const namedInSyria = { storeId: STORE_SY, store: { countryId: SY } };
    db.userStoreAccess.findMany.mockImplementation(async ({ where }: { where: { store?: { countryId?: string } } }) =>
      // A query narrowed to this country finds nothing; an honest one finds Syria.
      where?.store?.countryId ? [] : [namedInSyria]
    );
    await expect(
      listAccessibleStores(agent, COMPANY, JO),
      'مُنح متجراً في بلدٍ آخر فانفتحت له متاجر هذا البلد'
    ).resolves.toEqual([]);
  });
});

describe('requireContext and the store the page was drawn for (F-08 · A-123)', () => {
  const chosen = async () => {
    jar.value = await signSelection(agent.id, { countryId: JO, storeId: STORE_JO });
    db.country.findFirst.mockResolvedValueOnce({ id: JO }).mockResolvedValueOnce(joCountry);
    db.store.findMany.mockResolvedValue([{ id: STORE_JO }]);
    db.store.findFirst.mockResolvedValue({ orderPrefix: 'JO1' });
  };

  it('NEGATIVE: a page drawn for another store than the cookie holds is refused with 409 STORE_CHANGED', async () => {
    await chosen();
    hdr.store = STORE_SY;
    const err = await requireContext().catch((e) => e);
    const said = apiError(err);
    expect(said.status).toBe(409);
    expect(said.body).toMatchObject({ code: 'STORE_CHANGED' });
    expect(said.body.errorAr).toMatch(/المتجر/);
  });

  it('a page drawn for the store the cookie holds goes through', async () => {
    await chosen();
    hdr.store = STORE_JO;
    expect(await requireContext()).toMatchObject({ storeId: STORE_JO });
  });

  it('a request that names no store (the app, a job, a bearer caller) is judged as it always was', async () => {
    await chosen();
    expect(await requireContext()).toMatchObject({ storeId: STORE_JO });
  });
});
