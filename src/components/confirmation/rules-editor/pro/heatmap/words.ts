import { BUCKETS, type BucketKey } from '@/lib/confirmation-center/rules-engine/registry';
import type { HeatCell, HeatGap, Heatmap } from './model';

/**
 * THE HEATMAP'S WORDS AND RUNS (RE4e; pure). Nothing here decides anything about the engine: it says in Jordanian Arabic what the model's cells hold, and merges neighbouring cells
 * that look the same into one run so a day of 288 cells a seat is a handful of table cells.
 */
export const SLICES = [5, 15, 30, 60] as const;

/** The buckets that really work (the legend lists these and nothing else): from the registry's own status. */
export const wiredBuckets = (): { key: BucketKey; labelAr: string }[] => BUCKETS.filter((b) => b.status === 'WIRED').map((b) => ({ key: b.key, labelAr: b.labelAr }));
export const bucketLabel = (key: BucketKey): string => BUCKETS.find((b) => b.key === key)?.labelAr ?? key;

/** Minutes of the day as the number a person says: 240 → «4», 270 → «4:30». */
export const hourWord = (minute: number): string => {
  const h = Math.floor(minute / 60);
  const m = minute % 60;
  return m === 0 ? String(h) : `${h}:${String(m).padStart(2, '0')}`;
};
export const gapSentence = (g: HeatGap): string => `من ${hourWord(g.from)} لـ${hourWord(g.to)} ما حدا بيسحب الجديد`;

export const NO_GAP_AR = 'التغطية كاملة — بكل وقت في حدا بيسحب الجديد.';
export const REFUSED_AR = (ids: readonly string[]): string => `القاعدة ${ids.join('، ')} انرفضت: تقييدها كان بيترك الموظفة بلا أي طابور، فالمحرك تجاهلها.`;
export const TIED_AR = (ids: readonly string[]): string => `القواعد ${ids.join('، ')} متساوية بكل شي — المحرك حسمها برقم القاعدة فقط.`;

/** The engine's sentence for a conflict cell (the parent may pass its own wording; this is the default, built from the model's ids). */
export function conflictSentence(c: HeatCell): string | null {
  const parts = [c.refused.length > 0 ? REFUSED_AR(c.refused) : '', c.tied.length > 0 ? TIED_AR(c.tied) : ''].filter(Boolean);
  return parts.length > 0 ? parts.join(' ') : null;
}

export interface HeatRun {
  lane: number;
  col: number;
  span: number;
  from: number;
  to: number;
  kind: 'OFF' | 'GAP' | 'PULL';
  bucket: BucketKey | null;
  quotaLeft: number | null;
  conflict: boolean;
  cell: HeatCell;
}

const same = (a: HeatRun, c: HeatCell, kind: HeatRun['kind']): boolean =>
  a.kind === kind && a.bucket === c.pullFrom && a.quotaLeft === c.quotaLeft && a.cell.refused.join() === c.refused.join() && a.cell.tied.join() === c.tied.join();

/** The grid as rows of runs (lane-major), memoise on the model's output. A working cell in a column nobody can pull «الجديد» is a GAP. */
export function runsOf(hm: Heatmap): HeatRun[][] {
  const lanes = hm.cells.length / Math.max(1, hm.cols);
  const rows: HeatRun[][] = [];
  for (let lane = 0; lane < lanes; lane++) {
    const row: HeatRun[] = [];
    for (let col = 0; col < hm.cols; col++) {
      const c = hm.cells[lane * hm.cols + col];
      const kind: HeatRun['kind'] = !c.working ? 'OFF' : hm.columns[col].gap ? 'GAP' : 'PULL';
      const last = row[row.length - 1];
      if (last && same(last, c, kind)) {
        last.span += 1;
        last.to = c.to;
      } else row.push({ lane, col, span: 1, from: c.from, to: c.to, kind, bucket: c.pullFrom, quotaLeft: c.quotaLeft, conflict: c.refused.length > 0 || c.tied.length > 0, cell: c });
    }
    rows.push(row);
  }
  return rows;
}

const clock = (m: number): string => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
export const rangeWord = (from: number, to: number): string => `${clock(from)}–${to >= 1440 ? '24:00' : clock(to)}`;
export const quotaWord = (left: number | null): string => (left === null ? 'بلا حد' : `باقي ${left}`);

export function runTitle(run: HeatRun, seat: string): string {
  const head = `${seat} · ${rangeWord(run.from, run.to)}`;
  const body = run.kind === 'OFF' ? 'مش بالدوام' : `${run.kind === 'GAP' ? 'ثغرة: ما حدا بيسحب الجديد · ' : ''}${run.bucket ? `${bucketLabel(run.bucket)} · ${quotaWord(run.quotaLeft)}` : 'ما إلها طابور'}`;
  const sentence = conflictSentence(run.cell);
  return [head, body, sentence].filter(Boolean).join(' — ');
}
