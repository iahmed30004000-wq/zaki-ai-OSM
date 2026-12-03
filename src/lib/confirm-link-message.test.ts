import { describe, expect, it } from 'vitest';
import { confirmLinkMessage, confirmLinkWhatsapp, goodsWords, ringOnWhatsapp } from './confirm-link-message';

/**
 * «رابط التأكيد» — THE AGENT'S MESSAGE, FROM HER OWN WHATSAPP (2/12).
 *
 * The owner's words with the order's real values, and a `wa.me` link to the Syrian customer's number in full international
 * form — never the company's number, never a send from here.
 */

const FACTS = {
  storeName: 'متجر زاكي',
  items: [{ name: 'كريم الشعر', quantity: 2, freeQuantity: 1 }],
  totalText: '250,000 SYP',
  region: 'دمشق',
};
const LINK = 'https://oms.example/c/0f8c1b2a-1111-4222-8333-444455556666.abc.0123456789abcdef0123456789abcdef';

describe('the message', () => {
  it('is the owner\'s message with the store, the goods (free pieces too), the total, the region and the link', () => {
    expect(confirmLinkMessage(FACTS, LINK)).toBe(
      'مرحبا 🌷 معك متجر زاكي. وصلنا طلبك: كريم الشعر × 2 (+1 هدية)، المجموع 250,000 SYP، والتوصيل لـدمشق. ' +
        `لتأكيده أو تعديله بكبسة: ${LINK}. ` +
        'وهلّق رح نرنّلك عالواتساب من نفس الرقم. ' +
        'وإذا الطلب مش إلك اكبس «مش أنا» وما رح نزعجك 🙏'
    );
  });

  it('two lines are both named; a line with no free pieces says none', () => {
    expect(goodsWords([{ name: 'أ', quantity: 1, freeQuantity: 0 }, { name: 'ب', quantity: 3, freeQuantity: 0 }])).toBe('أ × 1 وب × 3');
  });

  it('NEGATIVE: an order with no region yet leaves the clause out — never «لـnull»', () => {
    const text = confirmLinkMessage({ ...FACTS, region: null }, LINK);
    expect(text).not.toContain('التوصيل');
    expect(text).not.toContain('null');
    expect(text).toContain('المجموع 250,000 SYP. لتأكيده');
  });
});

describe('the WhatsApp links — hers, on the customer\'s number', () => {
  it('a Syrian local number becomes 963… on wa.me, with the message written', () => {
    const text = confirmLinkMessage(FACTS, LINK);
    const url = confirmLinkWhatsapp('0952554562', '963', text);
    expect(url.startsWith('https://wa.me/963952554562?text=')).toBe(true);
    expect(decodeURIComponent(url.split('?text=')[1])).toBe(text);
  });

  it('«رنّة واتساب» opens the same chat with nothing written (she presses call there)', () => {
    expect(ringOnWhatsapp('0952554562', '963')).toBe('https://wa.me/963952554562');
  });

  it('NEGATIVE: a local number with no country gives no link — never a stranger in Myanmar', () => {
    expect(confirmLinkWhatsapp('0952554562', null, 'x')).toBe('');
    expect(ringOnWhatsapp('0952554562', null)).toBe('');
  });
});
