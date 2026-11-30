// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { renderLabelSheet, type LabelView } from './label-sheet';
import { NOT_MEASURED_AR, fitWaybillPreview } from './waybill-fit';
import { CUSTOM_SAMPLES } from './waybill-design-samples';
import { parseLayout } from './waybill-layout';
import { templateLayout } from './waybill-templates';
import { roomFor } from './waybill-widths';

/**
 * THE MEASURING PAGE, WHERE NOTHING CAN BE MEASURED. jsdom lays nothing out — every rectangle is empty — which is the
 * case that must never print an unmeasured label. The measuring itself is proved in a real browser
 * (`waybill-fit.browser.test.ts`).
 */

const STORE = { name: 'صحة بلس', supportPhone: '0999000000', logoUrl: null };
const SIZE = { width: 100, height: 150 };
const parsed = parseLayout(templateLayout('a', SIZE, STORE));
if (!parsed.ok) throw new Error(parsed.errorAr);
const labels: LabelView[] = CUSTOM_SAMPLES.map((s) => ({ ...s, qrSvg: '<svg viewBox="0 0 29 29"></svg>' }));
const html = renderLabelSheet(labels, SIZE, { store: STORE, mode: 'print', token: 't', stampUrl: '/x', custom: parsed.value });
const page = () => new DOMParser().parseFromString(html, 'text/html');
const onPaper = (doc: Document) => [...doc.querySelectorAll('.page [data-order]')].map((s) => [s.getAttribute('data-order'), s.classList.contains('wb-custom')]);

describe('the page the server builds for «تصميمي»', () => {
  it('prints «أ» for every order as it stands: nothing unmeasured is on a page', () => {
    const doc = page();
    expect(onPaper(doc)).toEqual(labels.map((l) => [l.orderId, false]));
    expect(doc.querySelectorAll('.page .wb-custom')).toHaveLength(0);
    expect(doc.querySelectorAll('template[data-wbx-try]').length).toBeGreaterThan(0);
    expect(doc.querySelector('[data-wbx-note]')!.textContent).toBe(NOT_MEASURED_AR);
  });

  it('where the browser measures nothing, every order stays «أ» and is named', async () => {
    const doc = page();
    // A parsed document has no window; the measuring leaves it as it is.
    await fitWaybillPreview(doc);
    expect(onPaper(doc)).toEqual(labels.map((l) => [l.orderId, false]));
    document.documentElement.innerHTML = doc.documentElement.innerHTML;
    await fitWaybillPreview(document);
    expect(onPaper(document)).toEqual(labels.map((l) => [l.orderId, false]));
    const note = document.querySelector('[data-wbx-note]')!.textContent!;
    for (const l of labels) expect(note).toContain(l.ref);
  });

  it('a page with no «تصميمي» is left alone', async () => {
    const plain = renderLabelSheet(labels, SIZE, { store: STORE, mode: 'print', token: 't', stampUrl: '/x', design: 'a' });
    expect(plain).not.toContain('wbx');
    document.documentElement.innerHTML = '<body><p>x</p></body>';
    await fitWaybillPreview(document);
    await fitWaybillPreview(null);
    expect(document.body.innerHTML).toBe('<p>x</p>');
  });
});

describe('the room a part is first counted in', () => {
  const room = (text: string) => roomFor(100, text, true);

  it('is narrower for wide letters, narrower still for emoji, and never wider than the box', () => {
    expect(room('حسين مصطفى حسين شمس المصطفى')).toBeLessThan(97);
    expect(room('شش سس ضض صص')).toBeLessThan(90);
    expect(room('🙏'.repeat(10))).toBeLessThan(50);
    expect(room('ـــــ')).toBeLessThanOrEqual(100);
    expect(room('0900000000')).toBeGreaterThan(98);
    expect(room('اااا')).toBe(100);
    expect(room('')).toBe(100);
  });
});
