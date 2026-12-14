import { describe, expect, it } from 'vitest';
import { SCORE_DIGEST_DEFAULTS, cleanUsername, normalizeConfig, parseCompanySettings } from './config';

describe('the daily score settings', () => {
  it('is OFF with the owner’s hour and zone when nothing was saved or the document is broken', () => {
    expect(parseCompanySettings(null)).toEqual(SCORE_DIGEST_DEFAULTS);
    expect(parseCompanySettings('{not json')).toEqual(SCORE_DIGEST_DEFAULTS);
    expect(SCORE_DIGEST_DEFAULTS).toMatchObject({ enabled: false, hour: 22, timezone: 'Asia/Amman' });
  });
  it('reads its own key and leaves the rest of the company’s settings alone', () => {
    const cfg = parseCompanySettings(JSON.stringify({ other: 1, scoreDigest: { enabled: true, recipientUsername: '@Test_Recipient', hour: 21, chatId: '77' } }));
    expect(cfg).toMatchObject({ enabled: true, recipientUsername: 'test_recipient', hour: 21, chatId: '77' });
  });
  it('repairs what cannot be right: hour out of range, an unknown zone, a bad username, a chat id that is not digits', () => {
    const cfg = normalizeConfig({ enabled: 'yes', recipientUsername: 'a b', hour: 25, timezone: 'Mars/Base', chatId: 'abc', lastSentDay: 'yesterday' });
    expect(cfg).toEqual(SCORE_DIGEST_DEFAULTS);
  });
  it('cleans a typed username', () => {
    expect(cleanUsername('  @Test_Recipient ')).toBe('test_recipient');
  });
});
