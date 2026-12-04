/** «ما في تعارض» · «تعارض واحد — اكبس لتشوفه» · «3 تعارضات — اكبس لتشوفهم» — the live count of the save bar, in the page's voice. */
export const NO_CONFLICT_AR = 'ما في تعارض';
export const CHECKING_AR = 'عم نفحص التعارضات…';
export const CHECK_FAILED_AR = 'ما قدرنا نفحص التعارضات — ما بتنحفظ لحد ما ينفحص.';

export function conflictCountAr(n: number): string {
  if (n <= 0) return NO_CONFLICT_AR;
  if (n === 1) return 'تعارض واحد — اكبس لتشوفه';
  if (n === 2) return 'تعارضين — اكبس لتشوفهم';
  return `${n} ${n <= 10 ? 'تعارضات' : 'تعارض'} — اكبس لتشوفهم`;
}
