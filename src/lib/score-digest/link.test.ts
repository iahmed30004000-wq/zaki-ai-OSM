import { describe, expect, it } from 'vitest';
import { chatFor } from './link';

const chatIdFor = (u: Parameters<typeof chatFor>[0], n: string) => chatFor(u, n)?.chatId ?? null;
import type { BotUpdate } from './bot';

const msg = (id: number, username: string | undefined, chat: number, type = 'private'): BotUpdate => ({
  update_id: id,
  message: { text: '/start', chat: { id: chat, type }, from: { username } },
});

describe('learning the recipient’s chat', () => {
  it('takes the private chat of the person whose username matches, ignoring case and the @', () => {
    expect(chatIdFor([msg(1, 'Test_Recipient', 555)], '@test_recipient')).toBe('555');
  });
  it('accepts nobody else: another username, a group, or no username at all', () => {
    expect(chatIdFor([msg(1, 'someone_else', 9)], 'test_recipient')).toBeNull();
    expect(chatIdFor([msg(2, 'test_recipient', -100, 'group')], 'test_recipient')).toBeNull();
    expect(chatIdFor([msg(3, undefined, 8)], 'test_recipient')).toBeNull();
    expect(chatIdFor([msg(4, 'test_recipient', 5)], '')).toBeNull();
  });
  it('needs a «/start»: any other words from him are not the link', () => {
    const hello: BotUpdate = { update_id: 9, message: { text: 'مرحبا', chat: { id: 5, type: 'private' }, from: { username: 'test_recipient' } } };
    expect(chatIdFor([hello], 'test_recipient')).toBeNull();
  });
  it('«/startfoo» is not «/start»; «/start payload» and «/start@bot» are', () => {
    const mk = (text: string): BotUpdate => ({ update_id: 1, message: { text, chat: { id: 5, type: 'private' }, from: { username: 'test_recipient' } } });
    expect(chatIdFor([mk('/startfoo')], 'test_recipient')).toBeNull();
    expect(chatIdFor([mk('/start abc')], 'test_recipient')).toBe('5');
    expect(chatIdFor([mk('/start@zaki_score_bot')], 'test_recipient')).toBe('5');
  });
  it('takes the latest chat when he wrote twice', () => {
    expect(chatIdFor([msg(1, 'test_recipient', 5), msg(2, 'test_recipient', 6)], 'test_recipient')).toBe('6');
  });
});
