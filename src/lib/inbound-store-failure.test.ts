import { describe, expect, it } from 'vitest';
import { codeOf, storeVerdict } from './inbound-store-failure';

const e = (code: string) => Object.assign(new Error('x'), { code });

describe('storeVerdict (F-31 · A-088)', () => {
  it('only a unique-key collision is a duplicate', () => {
    expect(storeVerdict(e('P2002'))).toBe('DUPLICATE');
  });
  it('a value the database refuses for good is permanent', () => {
    for (const c of ['P2000', 'P2003', 'P2005', 'P2006', 'P2007', 'P2011', 'P2012', 'P2013']) expect(storeVerdict(e(c))).toBe('PERMANENT');
    expect(storeVerdict(Object.assign(new Error('x'), { name: 'PrismaClientValidationError' }))).toBe('PERMANENT');
  });
  it('a pool timeout, a lost connection, a write conflict, an unknown error and a non-error are all worth a retry', () => {
    for (const c of ['P2024', 'P1001', 'P1002', 'P1008', 'P1017', 'P2034', 'P2028']) expect(storeVerdict(e(c))).toBe('RETRY');
    expect(storeVerdict(new Error('boom'))).toBe('RETRY');
    expect(storeVerdict(undefined)).toBe('RETRY');
    expect(storeVerdict('P2002')).toBe('RETRY');
  });
  it('codeOf names the code, else the error name, never its message', () => {
    expect(codeOf(e('P2000'))).toBe('P2000');
    expect(codeOf(new TypeError('secret customer text'))).toBe('TypeError');
    expect(codeOf(null)).toBe('UNKNOWN');
  });
});

describe('storable (F-31)', () => {
  it('removes NUL and lone surrogates, deeply, and leaves everything else (a whole emoji, Arabic, numbers, null) alone', async () => {
    const { storable } = await import('./inbound-store-failure');
    expect(storable('a\u0000b')).toBe('ab');
    expect(storable('x\ud800y')).toBe('xy');
    expect(storable('ok 😀 مرحبا')).toBe('ok 😀 مرحبا');
    expect(storable({ a: ['x\u0000', 1, null], b: { c: 'd\u0000' } })).toEqual({ a: ['x', 1, null], b: { c: 'd' } });
    expect(storable(null)).toBeNull();
    expect(storable(undefined)).toBeUndefined();
    expect(storable(7)).toBe(7);
  });
});
