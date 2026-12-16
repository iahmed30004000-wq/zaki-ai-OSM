import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * «رفض عند الاستلام» / «تسليم جزئي» (15/12) — ALWAYS THERE. The card's ordinary partial column hides itself on a closed matching, an
 * answered line and every state it does not know; the forced pair is drawn on every line that names an order, whatever the state. Held by
 * the source, because the column's condition is the whole promise.
 */
const src = readFileSync(join(__dirname, 'MatchingScreen.tsx'), 'utf8');
const column = src.slice(src.indexOf("key: 'force'") - 80, src.indexOf("key: 'fix'"));

describe('the forced pair on the matching screen', () => {
  it('the column is drawn for `forcible` only, and its cell asks nothing but «is there an order»', () => {
    expect(src).toContain("...(forcible && statementId");
    expect(column).toContain('m.order ?');
    for (const hidden of ['m.resolution', 'PARTIAL_FROM_CARD', 'shippingStatus', 'closed', 'locked', 'decisions']) {
      expect(column, `the forced pair must not look at ${hidden}`).not.toContain(hidden);
    }
  });

  it('`forcible` needs the two keys of the door and a statement — and never «the matching is not closed»', () => {
    expect(src).toContain("const mayForce = userCan(currentUser, 'ops.deliver') && mayReview;");
    expect(src).toContain('forcible={mayForce && !!statement}');
    expect(src).not.toMatch(/forcible=\{[^}]*closed/);
  });

  it('the dialog never says the sentences the card\'s ordinary door says', () => {
    const dialog = readFileSync(join(__dirname, 'ForceOutcomeButtons.tsx'), 'utf8');
    for (const s of ['مطابقته مغلقة', 'ما بنقدر نغيّر', 'هاد الطلب مسلّم']) expect(dialog).not.toContain(s);
    const lib = readFileSync(join(__dirname, '..', '..', '..', 'lib', 'matching-force.ts'), 'utf8');
    for (const s of ['STATEMENT_CLOSED', 'OTHER_STATEMENT_CLOSED', 'WRONG_STATE', 'MONEY_RECORDED']) expect(lib, s).not.toContain(s);
  });

  it('every card whose lines name one of OUR orders on THIS statement draws the pair — not only «فرق في المبلغ» (the owner, 15/12 22:16: «موجودين دايماً»)', () => {
    // «مطابق» (the company's figure equals ours, yet the parcel came back) and «مستبعدة — مرتجع أو مؤجل» (written at zero) carry orders the
    // door accepts (`NOT_ON_THIS_STATEMENT` is the only line it asks); «في الكشف وليس عندنا» has no order and «طلبات لم يذكرها أي كشف» is not
    // on the statement — the door refuses both, so the pair is not drawn there.
    const card = (title: string) => {
      const at = src.indexOf(`title="${title}"`);
      expect(at, title).toBeGreaterThan(-1);
      // From the card's own `<Queue` (a prop may sit above the title) to its closing `/>`.
      return src.slice(src.lastIndexOf('<Queue', at), src.indexOf('/>', at));
    };
    for (const title of ['مطابق', 'فرق في المبلغ', 'مستبعدة — مرتجع أو مؤجل']) {
      const c = card(title);
      expect(c, title).toContain('forcible={mayForce && !!statement}');
      expect(c, title).toContain('statementId={selected}');
      expect(c, title).toContain('onResolved={() => void load(selected!)}');
    }
    for (const title of ['في الكشف وليس عندنا', 'طلبات لم يذكرها أي كشف']) expect(card(title), title).not.toContain('forcible');
  });
});
