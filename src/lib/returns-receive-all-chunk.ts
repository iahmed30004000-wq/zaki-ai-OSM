import { readSystemSetting } from './system-settings';
import { RECEIVE_ALL_CHUNK } from './returns-receive-all';

/**
 * HOW MANY PARCELS ONE «RECEIVE ALL» REQUEST WALKS — an editable setting, not a constant (S26c-4).
 *
 * Each parcel is its own transaction; with a country in SHADOW each one also pays its counters (about 28 more statements before the speed-up, see `scripts/erp/shadow-cost.test.ts`), so the
 * owner can lower the chunk if a request gets slow, or raise it when it is fast. Setting `returns.receive_all_chunk` = `{ "size": <n> }`; absent or unreadable = `RECEIVE_ALL_CHUNK` (the old number);
 * kept between `RECEIVE_ALL_CHUNK_MIN` and `RECEIVE_ALL_CHUNK_MAX` so a typo can neither stop the door nor hold one request for minutes (with a country in SHADOW a parcel costs ~22 more statements: 100 parcels is already
 * ~2,000 round trips in one request). The key is installation-wide (`system_settings` has no company); it has no screen yet — when it gets one it must be owner-only and audited (BACKLOG ERP-S26c-10).
 */
export const RECEIVE_ALL_CHUNK_KEY = 'returns.receive_all_chunk';
export const RECEIVE_ALL_CHUNK_MIN = 5;
export const RECEIVE_ALL_CHUNK_MAX = 100;

export function clampChunk(size: unknown): number {
  const n = typeof size === 'number' ? size : Number.NaN;
  if (!Number.isInteger(n)) return RECEIVE_ALL_CHUNK;
  return Math.min(RECEIVE_ALL_CHUNK_MAX, Math.max(RECEIVE_ALL_CHUNK_MIN, n));
}

export async function receiveAllChunk(): Promise<number> {
  try {
    const v = await readSystemSetting<{ size?: unknown }>(RECEIVE_ALL_CHUNK_KEY);
    return clampChunk(v?.size);
  } catch {
    return RECEIVE_ALL_CHUNK;
  }
}
