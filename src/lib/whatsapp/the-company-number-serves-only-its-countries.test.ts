import { describe, expect, it } from 'vitest';
import { repoFile, stripComments } from '../guard-source';
import {
  COMPANY_COUNTRIES_ALL,
  COUNTRY_NOT_SERVED_CODE,
  companyCountries,
  forgetCompanyCountries,
  parseCompanyCountries,
  servesDialCode,
  servesNumber,
  validateCompanyCountries,
} from './company-countries';

/**
 * «افصل واتساب الحالي عن متجر سوريا وخليه متاح للأردن بس» (the owner, 08/12).
 *
 * The company's WhatsApp number is one number; until now every door that sends from it reached any country. The owner
 * names the countries it serves, and every door refuses the rest.
 */
describe('the setting', () => {
  it('is every country until the owner picks — nothing changes for a company that never saved it', () => {
    expect(parseCompanyCountries(undefined)).toEqual(COMPANY_COUNTRIES_ALL);
    expect(parseCompanyCountries({})).toEqual(COMPANY_COUNTRIES_ALL);
    expect(servesDialCode(COMPANY_COUNTRIES_ALL, '963')).toBe(true);
    expect(servesNumber(COMPANY_COUNTRIES_ALL, '963933000000')).toBe(true);
  });

  it('Jordan only: a Jordanian number is served, a Syrian one is not', () => {
    const jo = parseCompanyCountries({ only: ['962'] });
    expect(servesDialCode(jo, '962')).toBe(true);
    expect(servesDialCode(jo, '963'), 'سوريا انفتحت').toBe(false);
    expect(servesNumber(jo, '962791234567')).toBe(true);
    expect(servesNumber(jo, '963933123456'), 'رقم سوري انبعتله').toBe(false);
  });

  it('and a number whose country cannot be told is outside a list, never inside it', () => {
    const jo = parseCompanyCountries({ only: ['962'] });
    expect(servesDialCode(jo, null)).toBe(false);
    expect(servesDialCode(jo, undefined)).toBe(false);
    expect(servesNumber(jo, '')).toBe(false);
    expect(servesNumber(jo, null)).toBe(false);
    // An empty list is «no country», not «every country».
    expect(servesNumber(parseCompanyCountries({ only: [] }), '962791234567')).toBe(false);
  });

  it('a read that fails changes nothing: today’s behaviour, as «بعد لا يرد» does', async () => {
    forgetCompanyCountries();
    const broken = { company: { findUnique: async () => ({ settings: '{not json' }) } } as never;
    expect(await companyCountries(broken, 'c-broken')).toEqual(COMPANY_COUNTRIES_ALL);
    const saved = { company: { findUnique: async () => ({ settings: JSON.stringify({ whatsappCompanyCountries: { only: ['962'] } }) }) } } as never;
    expect(await companyCountries(saved, 'c-jo')).toEqual({ only: ['962'] });
  });

  it('drops what is not a calling code when it reads', () => {
    expect(parseCompanyCountries({ only: ['962', 'x', 7, '0963', '962'] })).toEqual({ only: ['962'] });
  });

  it('a save is checked whole and refused in Arabic', () => {
    expect(validateCompanyCountries({ only: ['962'] })).toEqual({ ok: true, value: { only: ['962'] } });
    expect(validateCompanyCountries({ only: null })).toEqual({ ok: true, value: COMPANY_COUNTRIES_ALL });
    for (const bad of [null, {}, { only: '962' }, { only: ['abc'] }, { only: ['962'], extra: 1 }]) {
      const v = validateCompanyCountries(bad);
      expect(v.ok, JSON.stringify(bad)).toBe(false);
      if (!v.ok) expect(v.errorAr).toMatch(/[؀-ۿ]/);
    }
  });
});

describe('every door that sends from the company number asks it', () => {
  const src = (p: string) => stripComments(repoFile(p));

  it('the inbox (text, photo, reaction, template) and the bot’s reply, in send.ts', () => {
    const s = src('src/lib/whatsapp/send.ts');
    expect((s.match(/servesNumber\(await companyCountries\(db, companyId\), conv\.customerPhone\)/g) ?? []).length).toBe(2);
  });

  it('the bot does not even call the model for a customer outside them', () => {
    const s = src('src/lib/whatsapp/bot/engine.ts');
    const turn = s.slice(s.indexOf('export async function runBotTurn'));
    expect(turn.indexOf('servesNumber(')).toBeGreaterThan(-1);
    expect(turn.indexOf('servesNumber('), 'الفحص بعد قفل الدور').toBeLessThan(turn.indexOf('botBusyUntil: new Date'));
  });

  it('the call sheet’s template and «قايمة الاسترجاع» — before the winback exception', () => {
    const s = src('src/app/api/confirmation/whatsapp-template/route.ts');
    expect(s).toContain('servesDialCode(await companyCountries(db, companyId), dialCode)');
    expect(s.indexOf('servesDialCode('), 'الاسترجاع بيتخطّى الفحص').toBeLessThan(s.indexOf('!winback && routeFor('));
  });

  it('the call sheet does not draw the button for it', () => {
    expect(src('src/lib/whatsapp/after-no-answer.ts')).toContain('servesDialCode(await companyCountries(client, companyId), dialCode)');
  });

  it('«واتساب OMS» on an order or a number, and «محادثة جديدة»', () => {
    for (const p of ['src/app/api/whatsapp/conversations/for-order/route.ts', 'src/app/api/whatsapp/conversations/start/route.ts']) {
      const s = src(p);
      expect(s, p).toContain('servesNumber(await companyCountries(db, companyId), to)');
      expect(s.indexOf('servesNumber('), `${p}: المحادثة بتنفتح قبل الفحص`).toBeLessThan(s.indexOf('whatsAppConversation.upsert'));
      expect(s).toContain('COUNTRY_NOT_SERVED_CODE');
    }
  });

  it('and the shop’s API button falls back to the store’s own number', () => {
    expect(src('src/lib/storefront.ts')).toMatch(/=== 'API' &&\s*servesDialCode\(await companyCountries\(db, store\.companyId\)/);
  });

  it('one refusal code for all of them', () => {
    expect(COUNTRY_NOT_SERVED_CODE).toBe('COUNTRY_NOT_SERVED');
  });
});
