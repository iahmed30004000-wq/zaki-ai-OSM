import { afterEach, describe, expect, it } from 'vitest';
import { CONFIRM_LINK_DAYS, ConfirmLinkUnavailable, confirmLinkPath, confirmLinkToken, readConfirmLinkToken } from './confirm-link-token';
import { reviewToken } from './review-link';

/**
 * «رابط التأكيد» — THE SIGNED LINK (2/12).
 *
 * Signed with the installation's own key, tied to ONE order and ONE expiry, unguessable, and carrying nothing about the
 * customer. A changed id, a changed expiry or a changed signature is refused with the same answer; an old link is told
 * apart only once its signature held. In production without the key, nothing is signed.
 */

const ORDER = '0f8c1b2a-1111-4222-8333-444455556666';
const OTHER = '0f8c1b2a-1111-4222-8333-444455557777';
const NOW = new Date('2026-12-02T10:00:00.000Z');
const DAY = 86_400_000;

afterEach(() => {
  delete process.env.APP_ENCRYPTION_KEY;
  (process.env as Record<string, string>).NODE_ENV = 'test';
});

describe('the token', () => {
  it('reads back the order it was made for, with an expiry seven days on', () => {
    const { token, expiresAt } = confirmLinkToken(ORDER, NOW);
    expect(expiresAt.getTime()).toBe(NOW.getTime() + CONFIRM_LINK_DAYS * DAY);
    const read = readConfirmLinkToken(token, NOW);
    expect(read).toEqual({ ok: true, orderId: ORDER, expiresAt: new Date(Math.floor(expiresAt.getTime() / 1000) * 1000) });
    expect(confirmLinkPath(token)).toBe(`/c/${token}`);
  });

  it('carries no customer data: only the order id, the expiry and the signature', () => {
    const { token } = confirmLinkToken(ORDER, NOW);
    const [id, exp, sig] = token.split('.');
    expect(id).toBe(ORDER);
    expect(exp).toMatch(/^[0-9a-z]+$/);
    expect(sig).toMatch(/^[0-9a-f]{32}$/);
    expect(token.split('.')).toHaveLength(3);
  });

  it('still opens on its last day, and is EXPIRED the moment after', () => {
    const { token } = confirmLinkToken(ORDER, NOW);
    expect(readConfirmLinkToken(token, new Date(NOW.getTime() + 7 * DAY - 1000)).ok).toBe(true);
    expect(readConfirmLinkToken(token, new Date(NOW.getTime() + 7 * DAY + 1000))).toEqual({ ok: false, reason: 'EXPIRED' });
  });

  it('NEGATIVE: another order id with the same signature is refused', () => {
    const { token } = confirmLinkToken(ORDER, NOW);
    expect(readConfirmLinkToken(token.replace(ORDER, OTHER), NOW)).toEqual({ ok: false, reason: 'BAD' });
  });

  it('NEGATIVE: a stretched expiry is refused — not «expired», BAD', () => {
    const { token } = confirmLinkToken(ORDER, NOW);
    const [id, , sig] = token.split('.');
    const later = Math.floor((NOW.getTime() + 365 * DAY) / 1000).toString(36);
    expect(readConfirmLinkToken(`${id}.${later}.${sig}`, NOW)).toEqual({ ok: false, reason: 'BAD' });
  });

  it('NEGATIVE: one changed character of the signature is refused', () => {
    const { token } = confirmLinkToken(ORDER, NOW);
    const flipped = token.slice(0, -1) + (token.endsWith('0') ? '1' : '0');
    expect(readConfirmLinkToken(flipped, NOW)).toEqual({ ok: false, reason: 'BAD' });
  });

  it('NEGATIVE: a token signed with another key is refused', () => {
    process.env.APP_ENCRYPTION_KEY = 'k'.repeat(40);
    const { token } = confirmLinkToken(ORDER, NOW);
    process.env.APP_ENCRYPTION_KEY = 'z'.repeat(40);
    expect(readConfirmLinkToken(token, NOW)).toEqual({ ok: false, reason: 'BAD' });
  });

  it('NEGATIVE: the rating link of the same order is not a confirmation link', () => {
    expect(readConfirmLinkToken(reviewToken(ORDER), NOW)).toEqual({ ok: false, reason: 'BAD' });
  });

  it('NEGATIVE: garbage, an empty string and a non-string are refused', () => {
    for (const t of ['', 'abc', `${ORDER}..`, `${ORDER}.zz.${'g'.repeat(32)}`, null, 42]) {
      expect(readConfirmLinkToken(t, NOW)).toEqual({ ok: false, reason: 'BAD' });
    }
  });

  it('NEGATIVE: in production with no key nothing is signed, and nothing is accepted', () => {
    const { token } = confirmLinkToken(ORDER, NOW);
    (process.env as Record<string, string>).NODE_ENV = 'production';
    expect(() => confirmLinkToken(ORDER, NOW)).toThrow(ConfirmLinkUnavailable);
    expect(readConfirmLinkToken(token, NOW)).toEqual({ ok: false, reason: 'BAD' });
  });
});
