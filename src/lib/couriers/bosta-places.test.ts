import { describe, expect, it } from 'vitest';
import { foldArabic } from '../address';
import { BOSTA_REF_PREFIX, bostaAreasIn, bostaDistrictOf, bostaKnowsGovernorate } from './bosta-places';
import { checkArea, areaSuggestions, type AreaScope } from '../delivery-area';

/**
 * BOSTA'S LIST, AS THE CONFIRMATION BOX AND THE PRESS READ IT.
 *
 * The 27 governorates are the ones made for Egypt on the regions screen (26/12/2026). Every one of them must map to a city
 * of theirs, or an Egyptian order there could never be sent with Bosta.
 */

const EGYPT = [
  'القاهرة', 'الجيزة', 'الإسكندرية', 'القليوبية', 'الشرقية', 'الدقهلية', 'الغربية', 'المنوفية', 'البحيرة', 'كفر الشيخ', 'دمياط',
  'بورسعيد', 'الإسماعيلية', 'السويس', 'الفيوم', 'بني سويف', 'المنيا', 'أسيوط', 'سوهاج', 'قنا', 'الأقصر', 'أسوان', 'البحر الأحمر',
  'الوادي الجديد', 'مطروح', 'شمال سيناء', 'جنوب سيناء',
];

const EG = (governorate: string | null): AreaScope => ({ countryCode: 'EG', governorate, storeList: [], used: [] });

describe('every Egyptian governorate is one of their cities', () => {
  it.each(EGYPT)('%s', (g) => {
    expect(bostaKnowsGovernorate(g)).toBe(true);
  });

  it('every governorate but North Sinai offers districts (they deliver nowhere there)', () => {
    for (const g of EGYPT) {
      if (g === 'شمال سيناء') expect(bostaAreasIn(g)).toEqual([]);
      else expect(bostaAreasIn(g).length).toBeGreaterThan(0);
    }
  });

  it('spelling variants are one place; «contains» is not', () => {
    expect(bostaAreasIn('بور سعيد')).toEqual(bostaAreasIn('بورسعيد'));
    expect(bostaAreasIn('الاسكندريه')).toEqual(bostaAreasIn('الإسكندرية'));
    expect(bostaAreasIn('القاهرة الجديدة')).toEqual([]);
  });
});

describe('the areas of one governorate', () => {
  it('no two areas read alike, so a pick can never be the other district', () => {
    for (const g of EGYPT) {
      const names = bostaAreasIn(g).map((a) => foldArabic(a.name));
      expect(new Set(names).size).toBe(names.length);
    }
  });

  it('every area carries a district the press can send', () => {
    for (const g of EGYPT) {
      for (const a of bostaAreasIn(g)) {
        expect(a.ref.startsWith(BOSTA_REF_PREFIX)).toBe(true);
        const d = bostaDistrictOf(a.ref);
        expect(d).not.toBeNull();
        expect(d!.cityName).toBeTruthy();
      }
    }
  });

  it('the North Coast districts are offered under Matrouh, and keep their own city', () => {
    const coast = bostaAreasIn('مطروح').map((a) => bostaDistrictOf(a.ref)!.cityName);
    expect(coast).toContain('Matrouh');
    expect(coast).toContain('North Coast');
  });
});

describe('the order door reads it', () => {
  it('an Egyptian order accepts only their districts, and keeps the district id', () => {
    const ok = checkArea(EG('القاهرة'), 'وسط البلد');
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(bostaDistrictOf(ok.ref)?.cityName).toBe('Cairo');
    expect(checkArea(EG('القاهرة'), 'حي ما بيعرفوه')).toMatchObject({ ok: false, code: 'AREA_NOT_IN_LIST' });
  });

  it('the box suggests their districts as she types', () => {
    const s = areaSuggestions(EG('القاهرة'), 'وسط');
    expect(s.rows.some((r) => r.name === 'وسط البلد')).toBe(true);
  });

  it('a ref that is not theirs names no district', () => {
    expect(bostaDistrictOf(null)).toBeNull();
    expect(bostaDistrictOf('c:445153')).toBeNull();
    expect(bostaDistrictOf('bosta:not-a-real-id')).toBeNull();
  });
});
