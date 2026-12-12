import { beforeEach, describe, expect, it, vi } from 'vitest';

const read = vi.fn();
vi.mock('./system-settings', () => ({ readSystemSetting: (...a: unknown[]) => read(...a) }));

import { clampChunk, receiveAllChunk, RECEIVE_ALL_CHUNK_MAX, RECEIVE_ALL_CHUNK_MIN } from './returns-receive-all-chunk';
import { RECEIVE_ALL_CHUNK } from './returns-receive-all';

describe('how many parcels one «receive all» request walks is the owner’s setting', () => {
  beforeEach(() => read.mockReset());

  it('no setting (or an unreadable one) is the old number', async () => {
    read.mockResolvedValue(undefined);
    expect(await receiveAllChunk()).toBe(RECEIVE_ALL_CHUNK);
    read.mockRejectedValue(new Error('db'));
    expect(await receiveAllChunk()).toBe(RECEIVE_ALL_CHUNK);
    read.mockResolvedValue({ size: 'many' });
    expect(await receiveAllChunk()).toBe(RECEIVE_ALL_CHUNK);
  });

  it('the setting is used, kept between the floor and the ceiling', async () => {
    read.mockResolvedValue({ size: 20 });
    expect(await receiveAllChunk()).toBe(20);
    expect(clampChunk(1)).toBe(RECEIVE_ALL_CHUNK_MIN);
    expect(clampChunk(100000)).toBe(RECEIVE_ALL_CHUNK_MAX);
    expect(clampChunk(12.5)).toBe(RECEIVE_ALL_CHUNK);
  });
});
