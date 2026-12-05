import type { PeerOf } from './model';

/**
 * ═══════════════════════════════════════════════════════════════════════
 * THE ARABIC OF THE MAT-2 MATERIALS — one place, read by the rule card (`describeRule`), «افحص موظفة» and the dry run, so the three say the same sentence. Pure; ids and
 * numbers only — nobody is named here: the girls are the owner's choice and are counted, not named.
 * ═══════════════════════════════════════════════════════════════════════
 */

/** «كل دقيقة» · «كل 5 دقايق»… the free quota period, in the desk's voice: hours when it divides into hours. */
export function everyWord(minutes: number): string {
  if (minutes % 60 === 0) {
    const h = minutes / 60;
    return h === 1 ? 'كل ساعة' : h === 2 ? 'كل ساعتين' : h <= 10 ? `كل ${h} ساعات` : `كل ${h} ساعة`;
  }
  return minutes === 1 ? 'كل دقيقة' : minutes === 2 ? 'كل دقيقتين' : minutes <= 10 ? `كل ${minutes} دقايق` : `كل ${minutes} دقيقة`;
}

/** «(زميلتين محدّدتين)» · «(دور محدّد)» · «(3 زميلات ودور محدّد)» — whom a colleague condition or event is about. */
export function peersWord(of: PeerOf): string {
  const u = of.userIds.length;
  const r = of.roleIds.length;
  const girls = u === 0 ? '' : u === 1 ? 'زميلة محدّدة' : u === 2 ? 'زميلتين محدّدتين' : `${u} زميلات محدّدات`;
  const roles = r === 0 ? '' : r === 1 ? 'دور محدّد' : r === 2 ? 'دورين محدّدين' : `${r} أدوار محدّدة`;
  return `(${[girls, roles].filter((x) => x !== '').join(' و')})`;
}
