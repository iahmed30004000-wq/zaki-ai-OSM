import { describe, expect, it } from 'vitest';
import { repoFile, stripComments } from '../guard-source';
import { servedPhonesWhere } from './here';
import { servedHere } from './here-client';

/**
 * «افصل الواتساب بين كل البلدان… بدي الواتساب الحالي يكون متاح بمتجر الأردن بس، وما يكون يشتغل بسوريا» (the owner, 09/12).
 *
 * #683 stopped every send from the company's number to a country it does not serve. This is what a person SEES: in a Syrian
 * store the inbox is empty and says why, a thread is not found, and «واتساب OMS» is not offered; in a Jordanian store the
 * inbox lists only the served countries' numbers.
 */
describe('the inbox’s filter', () => {
  it('is no filter at all while every country is served — today’s list', () => {
    expect(servedPhonesWhere(null)).toBeNull();
  });

  it('is the served calling codes as number prefixes', () => {
    expect(servedPhonesWhere(['962'])).toEqual({ OR: [{ customerPhone: { startsWith: '962' } }] });
  });

  it('and an empty list matches nothing, not everything', () => {
    expect(servedPhonesWhere([])).toEqual({ id: { in: [] } });
  });
});

describe('«واتساب OMS» on a contact strip', () => {
  const jordanOnly = { here: true, only: ['962'] };

  it('is offered as before until the answer is known, or when it failed — the server decides', () => {
    expect(servedHere(undefined, '0791234567', '962')).toBe(true);
    expect(servedHere(null, '0991234567', '963')).toBe(true);
  });

  it('is not offered at all standing in a store the number does not serve', () => {
    expect(servedHere({ here: false, only: ['962'] }, '+962791234567', '962')).toBe(false);
  });

  it('in Jordan: a Jordanian customer yes, a Syrian one no', () => {
    expect(servedHere(jordanOnly, '0791234567', '962')).toBe(true);
    expect(servedHere(jordanOnly, '+962791234567', null)).toBe(true);
    expect(servedHere(jordanOnly, '00962791234567', null)).toBe(true);
    expect(servedHere(jordanOnly, '0991234567', '963'), 'زبون سوري').toBe(false);
    expect(servedHere(jordanOnly, '+963991234567', '962'), 'رقم سوري دولي على متجر أردني').toBe(false);
  });

  it('a local number with no country is not guessed into a served one', () => {
    expect(servedHere(jordanOnly, '0791234567', null)).toBe(false);
  });

  it('every country served: everyone, as today', () => {
    expect(servedHere({ here: true, only: null }, '0991234567', '963')).toBe(true);
  });
});

describe('the doors that show a conversation ask it', () => {
  const src = (p: string) => stripComments(repoFile(p));

  it('the list: empty and «notHere» in a store not served, else filtered to the served numbers', () => {
    const s = src('src/app/api/whatsapp/conversations/route.ts');
    expect(s).toContain('const wh = await whatsappHere(user.id, companyId);');
    expect(s).toMatch(/if \(!wh\.here\) \{\s*return NextResponse\.json\(\{ conversations: \[\], nextCursor: null,[^}]*notHere: true/);
    expect(s).toContain('servedPhonesWhere(wh.only)');
    expect(s.indexOf('whatsappHere('), 'المحادثات بتنقرى قبل الفحص').toBeLessThan(s.indexOf('whatsAppConversation.findMany'));
  });

  it('one thread: not found in a store not served, nor for a number of a country not served', () => {
    const s = src('src/app/api/whatsapp/conversations/[id]/route.ts');
    expect(s).toContain('if (!wh.here || !servesNumber({ only: wh.only }, conv.customerPhone))');
    expect(s.indexOf('servesNumber('), 'الرسائل بتنقرى قبل الفحص').toBeLessThan(s.indexOf('whatsAppMessage.findMany'));
  });

  it('the inbox says why instead of drawing an empty list', () => {
    const s = src('src/components/screens/WhatsAppInboxScreen.tsx');
    expect(s).toContain('setNotHere(d.notHere ?');
    expect(s).toContain('الواتساب مش لهالمتجر');
  });

  it('the contact strip leaves «واتساب OMS» out where it is not served', () => {
    const s = src('src/components/orders/ContactButtons.tsx');
    expect(s).toContain('const omsWhatsapp = omsAllowed && servedHere(waHere, phone, countryCode);');
  });

  it('and a store switch in place asks again', () => {
    expect(src('src/components/shell/EntryPicker.tsx')).toContain('forgetWhatsappHereView();');
  });
});
