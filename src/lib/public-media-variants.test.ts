import { describe, expect, it } from 'vitest';
import { etagMatches, etagOf, variantKeyOf } from './public-media-variants';

describe('the stored renders of a public image', () => {
  it('lives beside the original, one per width', () => {
    expect(variantKeyOf('companies/c/products/p/f.webp', 480)).toBe('companies/c/products/p/f.webp.w480.webp');
  });
  it('has a validator that changes when the file is replaced or the width differs', () => {
    expect(etagOf(10, 1000)).not.toBe(etagOf(10, 2000));
    expect(etagOf(10, 1000)).not.toBe(etagOf(11, 1000));
    expect(etagOf(10, 1000, 'w320')).not.toBe(etagOf(10, 1000, 'w480'));
  });
  it('reads If-None-Match as browsers send it', () => {
    const t = etagOf(10, 1000);
    expect(etagMatches(null, t)).toBe(false);
    expect(etagMatches(t, t)).toBe(true);
    expect(etagMatches(`W/${t}`, t)).toBe(true);
    expect(etagMatches(`"x", ${t}`, t)).toBe(true);
    expect(etagMatches('*', t)).toBe(true);
    expect(etagMatches('"other"', t)).toBe(false);
  });
});
