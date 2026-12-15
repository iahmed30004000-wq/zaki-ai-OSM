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
});
