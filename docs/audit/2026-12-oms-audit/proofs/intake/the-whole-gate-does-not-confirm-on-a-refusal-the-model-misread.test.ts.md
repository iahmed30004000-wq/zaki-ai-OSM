# the-whole-gate-does-not-confirm-on-a-refusal-the-model-misread.test.ts

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-087** — the bot's «clear yes» reads a refusal, a cancel request, a «later» and a question as yes

```ts
import { describe, expect, it, vi } from 'vitest';
import { converse } from '@/lib/whatsapp/bot/engine';
import type { BotDoor, BotOrderView } from '@/lib/whatsapp/bot/door';

/**
 * THE MODEL PROPOSES, THE CODE DECIDES — so when the model misreads a refusal, a «later» or a question as a yes and
 * proposes `confirm_order`, the code must be what stops it. The harness is the repository's own
 * (`src/lib/whatsapp/bot/the-bot-confirms-only-on-a-clear-yes.test.ts`): a scripted OpenAI-compatible `fetch`, a fake
 * door that counts. Nothing leaves; nothing is written. Fake customer, fake order.
 *
 * The amount WAS said (the gate's first half is satisfied) and the model quotes words the customer really wrote (the
 * second half is satisfied) — exactly the case the third half, `explicitYes`, exists for.
 */

const ORDER: BotOrderView = {
  orderNumber: 'A-1001',
  createdAt: '2026-11-26T08:00:00.000Z',
  status: 'NEW',
  shippingStatus: 'NOT_READY',
  editable: true,
  offerChangeAllowed: true,
  product: { id: 'p1', name: 'كريم' },
  offer: { id: 'o1', name: 'قطعة' },
  items: [{ name: 'كريم', quantity: 1, freeQuantity: 0 }],
  currency: 'JOD',
  total: 20,
  cod: 23,
  deliveryFee: 3,
  deliveryIncluded: false,
  feeKnown: true,
  feeExact: true,
  customer: { name: 'زبون تجريبي', city: 'عمان', address: 'شارع 1', notes: '' },
  offers: [{ id: 'o1', name: 'قطعة', quantity: 1, freeQuantity: 0, price: 20 }],
  cities: ['عمان'],
};

function fakeDoor() {
  const calls = { confirm: 0 };
  const door: BotDoor = {
    orders: async () => [ORDER],
    order: async (n) => (n === ORDER.orderNumber ? ORDER : null),
    product: async () => null,
    amend: async () => ({ ok: true, order: ORDER }),
    changeOffer: async () => ({ ok: true, order: ORDER }),
    confirm: async () => {
      calls.confirm++;
      return { ok: true, order: { ...ORDER, status: 'CONFIRMED' } };
    },
  };
  return { door, calls };
}

/** The model proposes a confirmation quoting `words`, then says something. */
function modelProposes(words: string) {
  let i = 0;
  return vi.fn(async () => {
    i++;
    const message =
      i === 1
        ? { content: '', tool_calls: [{ id: 'c1', type: 'function', function: { name: 'confirm_order', arguments: JSON.stringify({ order_number: 'A-1001', customer_words: words }) } }] }
        : { content: 'تمام', tool_calls: [] };
    return new Response(JSON.stringify({ choices: [{ message, finish_reason: i === 1 ? 'tool_calls' : 'stop' }] }), { status: 200 });
  }) as unknown as typeof fetch;
}

const conn = { baseUrl: 'https://glm.example-host.io/v1', apiKey: 'fake-model-key-for-tests', model: 'glm-test' };

async function confirmsOn(customerWrote: string, modelQuotes: string): Promise<number> {
  const { door, calls } = fakeDoor();
  await converse(
    conn,
    'rules',
    [],
    { door, customerText: customerWrote, lastCustomerText: customerWrote, amountSaid: async () => true, onChanged: async () => {} },
    { fetchImpl: modelProposes(modelQuotes) }
  );
  return calls.confirm;
}

describe('the amount was said and the model proposes a confirmation — the door is asked only on a clear yes', () => {
  it('CONTROL: «إي أكدولي الطلب» confirms once', async () => {
    expect(await confirmsOn('إي أكدولي الطلب', 'إي أكدولي الطلب')).toBe(1);
  });

  it('CONTROL: «مش موافق» does not confirm (the word the list knows)', async () => {
    expect(await confirmsOn('مش موافق', 'موافق')).toBe(0);
  });

  it.each([
    ['ماني موافق', 'موافق'],
    ['السعر مانو مزبوط', 'مزبوط'],
    ['خلص الغو الطلب تمام؟', 'تمام'],
    ['تمام بحكيكم بكرا', 'تمام'],
    ['السعر مع التوصيل صح؟', 'صح'],
  ])('«%s» does not confirm, even when the model quotes «%s» from it', async (customerWrote, modelQuotes) => {
    expect(await confirmsOn(customerWrote, modelQuotes)).toBe(0);
  });
});
```
