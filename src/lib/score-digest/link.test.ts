import { describe, expect, it } from 'vitest';
import { chatIdFor } from './link';
import type { BotUpdate } from './bot';

const msg = (id: number, username: string | undefined, chat: number, type = 'private'): BotUpdate => ({
  update_id: id,
  message: { text: '/start', chat: { id: chat, type }, from: { username } },
});

describe('learning the recipient’s chat', () => {
  it('takes the private chat of the person whose username matches, ignoring case and the @', () => {
    expect(chatIdFor([msg(1, 'Abdalla_Shk', 555)], '@abdalla_shk')).toBe('555');
  });
  it('accepts nobody else: another username, a group, or no username at all', () => {
    expect(chatIdFor([msg(1, 'someone_else', 9)], 'abdalla_shk')).toBeNull();
    expect(chatIdFor([msg(2, 'abdalla_shk', -100, 'group')], 'abdalla_shk')).toBeNull();
    expect(chatIdFor([msg(3, undefined, 8)], 'abdalla_shk')).toBeNull();
    expect(chatIdFor([msg(4, 'abdalla_shk', 5)], '')).toBeNull();
  });
  it('needs a «/start»: any other words from him are not the link', () => {
    const hello: BotUpdate = { update_id: 9, message: { text: 'مرحبا', chat: { id: 5, type: 'private' }, from: { username: 'abdalla_shk' } } };
    expect(chatIdFor([hello], 'abdalla_shk')).toBeNull();
  });
  it('takes the latest chat when he wrote twice', () => {
    expect(chatIdFor([msg(1, 'abdalla_shk', 5), msg(2, 'abdalla_shk', 6)], 'abdalla_shk')).toBe('6');
  });
});
