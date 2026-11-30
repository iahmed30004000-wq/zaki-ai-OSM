'use client';

import { useCallback, useEffect, useState } from 'react';
import { apiJson } from '@/lib/api-client';

/** What `/api/confirmation/distribution/mode` answers — the mode of the store, in the server's words where it has them. */
export type DistributionMode = 'MANUAL' | 'RULES' | 'AI';
export type ManualSubMode = 'SUPERVISOR_ASSIGNS' | 'AGENTS_PICK';

export interface ModeState {
  storeId: string;
  mode: DistributionMode;
  manualSubMode: ManualSubMode;
  /** ISO, or null when the store has been on it since before the log (never a made-up time). */
  since: string | null;
  pendingRules: boolean;
  canSwitch: boolean;
  unreadable: boolean;
  /** The validator's own sentence while it refuses AI; null when it does not. */
  aiRefusedAr: string | null;
}

export const MODE_URL = '/api/confirmation/distribution/mode';
/** Fired after a switch, so every `ModeIndicator` on the page re-reads. */
export const MODE_CHANGED_EVENT = 'zaki:distribution-mode-changed';

export const MODE_NAME: Record<DistributionMode, string> = { MANUAL: 'يدوي', RULES: 'بالقواعد', AI: 'ذكي' };
export const SUB_NAME: Record<ManualSubMode, string> = { SUPERVISOR_ASSIGNS: 'المشرف بيوزّع', AGENTS_PICK: 'البنات بيختاروا' };
export const MECHANISM: Record<DistributionMode, string> = {
  MANUAL: 'الطلبات بتتوزّع بإيد الناس، والحد الأقصى لما بإيد كل وحدة ضلّه شغّال.',
  RULES: 'البنت بتكبس «اسحبي الطلب التالي» والسيرفر بيقرر حسب ترتيب السحب والساعات الإجبارية وخطة «لا رد».',
  AI: 'الذكاء بيختار الموظفة والوقت وخصم الاسترجاع جوّا نفس القواعد، وبيكتب سبب لكل قرار.',
};

export function modeLine(s: Pick<ModeState, 'mode' | 'manualSubMode'>): string {
  return s.mode === 'MANUAL' ? `${MODE_NAME.MANUAL} — ${SUB_NAME[s.manualSubMode]}` : MODE_NAME[s.mode];
}

export function sinceWords(since: string | null): string {
  if (!since) return 'من قبل ما نسجّل';
  return `من ${new Intl.DateTimeFormat('en-GB', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(since))}`;
}

export function useDistributionMode() {
  const [state, setState] = useState<ModeState | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await apiJson<{ mode: ModeState }>(MODE_URL);
      setState(r.mode);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'ما قدرت أقرا وضع التوزيع');
    }
  }, []);

  useEffect(() => {
    void load();
    const again = () => void load();
    window.addEventListener(MODE_CHANGED_EVENT, again);
    return () => window.removeEventListener(MODE_CHANGED_EVENT, again);
  }, [load]);

  return { state, error, reload: load, setState };
}
