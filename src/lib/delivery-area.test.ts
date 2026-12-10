import { describe, expect, it } from 'vitest';
import { checkArea, areaSuggestions, type AreaScope, NO_AREA_BY_THAT_NAME_AR, PICK_GOVERNORATE_FIRST_AR } from './delivery-area';
import { areaListRef, areaListText, listedIn, parseAreaLines } from './area-list';
import { courierAreasIn } from './couriers/places';

/**
 * DEFINITION OF DONE — «المنطقة» (card v2, Part 5):
 *   · SY accepts only Basha's names under the order's governorate (folded equality on the governorate, never «contains»), and each carries its list reference;
 *   · JO has no courier list: free text is saved with no reference; a store list, when it has one, is the only thing accepted; the suggestions are the store's earlier areas, most used first;
 *   · no governorate = «اختاري المحافظة أول»; a list that does not hold the text = «ما في منطقة بهالاسم عند شركة الشحن»;
 *   · after 2 characters, at most 8 rows.
 */
const SY = (governorate: string | null): AreaScope => ({ countryCode: 'SY', governorate, storeList: [], used: [] });
const JO = (over: Partial<AreaScope> = {}): AreaScope => ({ countryCode: 'JO', governorate: 'عمّان', storeList: [], used: [], ...over });

describe('Syria — Basha’s list', () => {
  const places = courierAreasIn('BASHA', 'الحسكة');
  it('the places of a governorate come from the list, by exact folded equality of the governorate', () => {
    expect(places.length).toBeGreaterThan(0);
    // the sheet writes «ادلب», the order «إدلب»: the same place after folding
    expect(courierAreasIn('BASHA', 'ادلب').length).toBe(courierAreasIn('BASHA', 'إدلب').length);
    // never «contains» on the governorate itself
    expect(courierAreasIn('BASHA', 'حس')).toEqual([]);
    expect(courierAreasIn('BASHA', '')).toEqual([]);
  });
  it('accepts a listed name and carries its reference; refuses anything else', () => {
    const one = places[0];
    expect(checkArea(SY('الحسكة'), one.name)).toEqual({ ok: true, name: one.name, ref: one.ref });
    const refused = checkArea(SY('الحسكة'), 'اسم مختلق ما بيوجد عند شركة الشحن');
    expect(refused).toMatchObject({ ok: false, code: 'AREA_NOT_IN_LIST', errorAr: NO_AREA_BY_THAT_NAME_AR });
  });
  it('a place of ANOTHER governorate is not accepted under this one', () => {
    const other = courierAreasIn('BASHA', 'دير الزور').find((p) => !places.some((q) => q.name === p.name));
    expect(other).toBeTruthy();
    expect(checkArea(SY('الحسكة'), other!.name).ok).toBe(false);
  });
  it('no governorate: «اختاري المحافظة أول», for the suggestions and for a save', () => {
    expect(areaSuggestions(SY(null), 'حس')).toEqual({ rows: [], notice: 'PICK_GOVERNORATE' });
    expect(checkArea(SY(null), 'أي شي')).toMatchObject({ ok: false, code: 'AREA_NEEDS_GOVERNORATE', errorAr: PICK_GOVERNORATE_FIRST_AR });
  });
  it('suggestions start after two characters, are at most eight, and say so when nothing matches the list', () => {
    expect(areaSuggestions(SY('الحسكة'), 'ح').rows).toEqual([]);
    const some = areaSuggestions(SY('الحسكة'), 'مدينة');
    expect(some.rows.length).toBeGreaterThan(0);
    expect(some.rows.length).toBeLessThanOrEqual(8);
    expect(areaSuggestions(SY('الحسكة'), 'zzzzzz')).toEqual({ rows: [], notice: 'NO_MATCH' });
  });
});

describe('Jordan — no courier list yet', () => {
  it('free text is accepted and saved with no reference', () => {
    expect(checkArea(JO(), '  تلاع   العلي ')).toEqual({ ok: true, name: 'تلاع العلي', ref: null });
  });
  it('the suggestions are the store’s earlier areas of this governorate, in the order given (most used first)', () => {
    const rows = areaSuggestions(JO({ used: ['تلاع العلي', 'الجبيهة', 'تلة الرجيب'] }), 'تل').rows;
    expect(rows.map((r) => r.name)).toEqual(['تلاع العلي', 'تلة الرجيب']);
    expect(rows.every((r) => r.ref === null)).toBe(true);
    // free text with no history just shows nothing — it is not an error
    expect(areaSuggestions(JO(), 'تلاع')).toEqual({ rows: [], notice: null });
  });
  describe('with the store’s own list', () => {
    const parsed = parseAreaLines('عمّان | تلاع العلي\nعمّان | الجبيهة\nإربد | الحصن\n\n');
    const storeList = parsed.ok ? parsed.entries : [];
    it('parses «المحافظة | المنطقة» per line, skipping blanks', () => {
      expect(storeList).toHaveLength(3);
      expect(areaListText(storeList)).toBe('عمّان | تلاع العلي\nعمّان | الجبيهة\nإربد | الحصن');
      expect(parseAreaLines('سطر بلا فاصل')).toMatchObject({ ok: false, line: 1 });
    });
    it('only listed areas of the order’s governorate are accepted, with their reference', () => {
      const ok = checkArea(JO({ storeList }), 'الجبيهة');
      expect(ok).toEqual({ ok: true, name: 'الجبيهة', ref: areaListRef(listedIn(storeList, 'عمّان')[1]) });
      expect(checkArea(JO({ storeList }), 'الحصن')).toMatchObject({ ok: false, code: 'AREA_NOT_IN_LIST' });
      expect(checkArea(JO({ storeList }), 'منطقة حرة')).toMatchObject({ ok: false, errorAr: NO_AREA_BY_THAT_NAME_AR });
    });
    it('the suggestions come from the list, not from history', () => {
      const rows = areaSuggestions(JO({ storeList, used: ['تلة الرجيب'] }), 'تل').rows;
      expect(rows.map((r) => r.name)).toEqual(['تلاع العلي']);
    });
  });
});

describe('another country', () => {
  it('free text, no reference', () => {
    expect(checkArea({ countryCode: 'AE', governorate: 'دبي', storeList: [], used: [] }, 'الخليج التجاري')).toEqual({ ok: true, name: 'الخليج التجاري', ref: null });
  });
});
