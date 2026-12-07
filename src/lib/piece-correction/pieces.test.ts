import { describe, expect, it } from 'vitest';
import { assignAll, groupsOfPieces, layCounts, matchReturned, recolourDeltas, recordedPieces, reorderAfterReturn, rowsInOrder, type RecordedPiece, type ReturnedPiece } from './pieces';

const L: Record<string, string> = { blk: 'أسود', navy: 'كحلي', wine: 'خمري', grey: 'رمادي' };
const labelOf = (id: string) => L[id] ?? id;
const rec = (ids: (string | null)[]): RecordedPiece[] => ids.map((v) => ({ variantId: v, label: v ? L[v] : '', free: false, priceDelta: 0 }));
const ret = (ids: string[], state: ReturnedPiece['state'] = 'SOUND'): ReturnedPiece[] => ids.map((variantId) => ({ variantId, state }));

describe('the pure part of «تصحيح الألوان بالقطعة»', () => {
  it('Case A: recorded أسود·أسود·كحلي, really كحلي·كحلي·خمري → three corrections, the pieces matched same-colour first', () => {
    const r = reorderAfterReturn(rec(['blk', 'blk', 'navy']), ret(['navy', 'navy', 'wine']), labelOf);
    // كحلي matches the recorded كحلي first (no correction); the other كحلي and خمري take the two أسود.
    expect(r.changes.map((c) => [c.pieceNo, c.fromVariantId, c.toVariantId])).toEqual([
      [1, 'blk', 'navy'],
      [2, 'blk', 'wine'],
    ]);
    expect(r.pieces.map((p) => p.variantId)).toEqual(['navy', 'navy', 'wine']);
  });

  it('Case B: three pieces with no combination → all three are corrections from nothing', () => {
    const r = reorderAfterReturn(recordedPieces([], { paid: 3, gift: 0 }), ret(['navy', 'navy', 'wine']), labelOf);
    expect(r.changes.map((c) => [c.fromVariantId, c.toVariantId])).toEqual([[null, 'navy'], [null, 'navy'], [null, 'wine']]);
    expect(rowsInOrder(r.pieces).map((x) => [x.variantId, x.quantity])).toEqual([['navy', 2], ['wine', 1]]);
  });

  it('partial return: a returned colour that equals a recorded one corrects nothing; only the rest go positional', () => {
    // recorded أسود·أسود·كحلي — one piece comes back and it really is كحلي.
    const same = reorderAfterReturn(rec(['blk', 'blk', 'navy']), ret(['navy']), labelOf);
    expect(same.changes).toEqual([]);
    expect(same.pieces.map((p) => p.variantId)).toEqual(['navy', 'blk', 'blk']);
    // two come back: كحلي (matches) and خمري (takes the FIRST remaining recorded piece, an أسود).
    const two = reorderAfterReturn(rec(['blk', 'blk', 'navy']), ret(['navy', 'wine']), labelOf);
    expect(two.changes.map((c) => [c.pieceNo, c.fromVariantId, c.toVariantId])).toEqual([[1, 'blk', 'wine']]);
    expect(two.pieces.map((p) => p.variantId)).toEqual(['navy', 'wine', 'blk']);
  });

  it('sound pieces first, then broken, then missing — the order the existing return code reads', () => {
    const r = reorderAfterReturn(rec(['blk', 'blk', 'navy']), [
      { variantId: 'navy', state: 'MISSING' },
      { variantId: 'blk', state: 'SOUND' },
      { variantId: 'blk', state: 'DAMAGED' },
    ], labelOf);
    expect(r.pieces.map((p) => p.variantId)).toEqual(['blk', 'blk', 'navy']);
    expect(r.changes).toEqual([]);
  });

  it('matching is deterministic and never pairs a piece twice', () => {
    const pairs = matchReturned(rec(['blk', 'navy']), ret(['wine', 'wine', 'wine']));
    expect(pairs).toHaveLength(2);
    expect(new Set(pairs.map((p) => p.recordedIndex)).size).toBe(2);
  });

  it('a piece keeps its own paid/gift flag and its own price difference whatever colour it turns out to be', () => {
    const recorded: RecordedPiece[] = [
      { variantId: 'blk', label: 'أسود', free: false, priceDelta: 2 },
      { variantId: 'blk', label: 'أسود', free: true, priceDelta: 0 },
    ];
    const r = reorderAfterReturn(recorded, ret(['navy', 'navy']), labelOf);
    expect(r.pieces.map((p) => [p.variantId, p.free, p.priceDelta])).toEqual([['navy', false, 2], ['navy', true, 0]]);
    const g = groupsOfPieces(r.pieces);
    expect(g.reduce((s, x) => s + x.quantity, 0)).toBe(1);
    expect(g.reduce((s, x) => s + x.freeQuantity, 0)).toBe(1);
  });

  it('a parcel that already left the shelf: the recorded colour gets its piece back, the real one gives it up', () => {
    const { changes } = reorderAfterReturn(rec(['blk', 'blk', 'navy']), ret(['navy', 'navy', 'wine']), labelOf);
    expect([...recolourDeltas(changes)].sort()).toEqual([['blk', 2], ['navy', -1], ['wine', -1]]);
    // nothing recorded: only the real colours give
    const b = reorderAfterReturn(rec([null, null, null]), ret(['navy', 'navy', 'wine']), labelOf);
    expect([...recolourDeltas(b.changes)].sort()).toEqual([['navy', -2], ['wine', -1]]);
  });

  it('assignAll keeps the order and leaves an untouched piece alone', () => {
    const r = assignAll(rec(['blk', 'navy', 'wine']), ['grey', null, 'wine'], labelOf);
    expect(r.pieces.map((p) => p.variantId)).toEqual(['grey', 'navy', 'wine']);
    expect(r.changes).toHaveLength(1);
  });

  it('the desk counts are laid over the lines as the return code lays them', () => {
    expect(layCounts([{ units: 2 }, { units: 3 }], { sound: 3, damaged: 1, missing: 1 })).toEqual([
      { sound: 2, damaged: 0, missing: 0 },
      { sound: 1, damaged: 1, missing: 1 },
    ]);
  });
});
