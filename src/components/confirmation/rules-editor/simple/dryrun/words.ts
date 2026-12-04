import { bucketAr } from '@/lib/confirmation-center/rules-engine/dryrun/words';
import { DRY_BUCKETS, type DryBucket } from '@/lib/confirmation-center/rules-engine/dryrun/world';

export { DRY_BUCKETS, bucketAr };
export type { DryBucket };

export type Move = 'up' | 'down' | 'same';
export const moveOf = (a: number, b: number): Move => (b > a ? 'up' : b < a ? 'down' : 'same');
export const ARROW: Record<Move, string> = { up: '↑', down: '↓', same: '' };
const pad = (n: number) => String(n).padStart(2, '0');
export const hourLabel = (hour: number): string => `${pad(hour)}:00–${pad((hour + 1) % 24)}:00`;
/** «14 د» or «—» for a day with nothing to measure. */
export const minutesWord = (m: number | null): string => (m === null ? '—' : `${m} د`);

export const COMPARED_AR = { DRAFT: 'التعديل اللي ما انحفظ', PENDING: 'التعديل المعلّق' } as const;
export const IDLE_AR = 'بنعيد طلبات أمس وسحبات الموظفات الحقيقية مرتين: بالقواعد الحالية وبالقواعد بعد تعديلك، ونوريك الفرق. ما بيتغيّر ولا بينحفظ أي شي.';
export const NO_DIFFERENCE_AR = 'ما في فرق بين القواعد الحالية والمعدّلة على طلبات أمس.';
