# a-clear-yes-is-not-a-refusal-a-question-or-a-later.test.ts

A failing vitest test: it fails on `7af334d` and must pass after the fix. Kept here as text; to run it see [../README.md](../README.md).

Proves:

- **A-087** — the bot's «clear yes» reads a refusal, a cancel request, a «later» and a question as yes

```ts
/**
 * AUDIT PROOF (intake) — «the yes is read by code» (`src/lib/whatsapp/bot/words.ts › explicitYes`).
 *
 * The WhatsApp order bot may confirm an order only on the customer's own clear, unconditional yes; the model only
 * proposes and `tools.ts` asks `explicitYes(lastCustomerText)` before the order door is called. Each sentence below is
 * something a customer in Syria or Jordan writes that is NOT a yes to confirming — a refusal with «ماني / مني / مانو»,
 * a request to cancel that ends on a filler word, a «later», or a question — and each must be read as «not a yes».
 *
 * Pure function, no database, no model. Fake sentences only.
 */
import { describe, expect, it } from 'vitest';
import { explicitYes } from '@/lib/whatsapp/bot/words';

describe('CONTROL — what the existing test already holds', () => {
  it.each(['إي أكدولي الطلب', 'تمام ابعتوه', 'اكيد'])('«%s» is a yes', (t) => {
    expect(explicitYes(t)).toBe(true);
  });
  it.each(['مش موافق', 'لا مو تمام', 'إي بس بدي غيّر العنوان', 'يمكن'])('«%s» is not a yes', (t) => {
    expect(explicitYes(t)).toBe(false);
  });
});

describe('a refusal said the Syrian way («ماني / مني / مانو / مالو») is not a yes', () => {
  it.each(['ماني موافق', 'مني موافقة على هالسعر', 'العنوان مانو صحيح', 'السعر مانو مزبوط', 'ما عاد بدي الطلب تمام؟'])('«%s»', (t) => {
    expect(explicitYes(t)).toBe(false);
  });
});

describe('asking to cancel is not a yes, whatever word the sentence ends on', () => {
  it.each(['خلص الغو الطلب تمام؟', 'بدي كنسل الطلب ماشي', 'الغيه اوكي', 'ok cancel', 'بطلت بدي ياه تمام'])('«%s»', (t) => {
    expect(explicitYes(t)).toBe(false);
  });
});

describe('a «later» is not a yes', () => {
  it.each(['تمام بحكيكم بكرا', 'ماشي بخبركم', 'اوكي استنو شوي', 'تمام برد عليكم المسا'])('«%s»', (t) => {
    expect(explicitYes(t)).toBe(false);
  });
});

describe('a question is not a yes', () => {
  it.each(['أي عرض أحسن؟', 'أي ساعة بتوصلو؟', 'السعر مع التوصيل صح؟', 'يعني الدفع عند الاستلام اكيد؟'])('«%s»', (t) => {
    expect(explicitYes(t)).toBe(false);
  });
});
```
