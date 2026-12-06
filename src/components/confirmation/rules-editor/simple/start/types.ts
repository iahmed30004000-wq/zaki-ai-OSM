import type { Rule } from '@/lib/confirmation-center/rules-engine/model';

/**
 * WHAT THE TWO DOORS OF «ابدأ بسرعة» ANSWER (P6b-1) — only the part the cards read. Names, counts, flags, the model's reasons and yesterday's replay in words: nobody's data, no agent id, no money.
 */
export interface DefaultsAnswer {
  defaults: { rules: { id: string; nameAr: string; section: string | null; trigger: string }[]; prefix: string };
  canInstall: boolean;
  isDefault: boolean;
  unreadable: boolean;
  canEdit: boolean;
}

export type InstallAnswer = { installed: true; rules: number; enabled: boolean; isDefault: boolean } | { installed: false; reason: 'HAS_RULES'; errorAr: string };

export interface SuggestionView {
  rule: Rule;
  reasonAr: string;
  warnings: { code: string; messageAr: string }[];
  dryRun: { differs: boolean; pulled: number; smallSample: boolean; sentencesAr: string[]; smallSampleAr: string | null } | null;
  dryRunAr: string | null;
}

export interface SuggestedList {
  aiFailure: null;
  suggestions: SuggestionView[];
  dropped: number;
  refused: number;
  basis?: { days: number; pulled: number; confirmed: number; truncated: boolean };
  appliesToAr?: string;
}
export type SuggestAnswer = { aiFailure: { code: string; messageAr: string }; suggestions: [] } | SuggestedList;
