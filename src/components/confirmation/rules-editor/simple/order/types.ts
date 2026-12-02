import type { CenterView, Draft } from '@/components/confirmation/rules/types';

/**
 * THE SHAPES THE ORDERINGS EDIT, TAKEN FROM THE CENTRE'S OWN ANSWER (`rules/types.ts`) AND NOT FROM THE RULES MODEL: a component outside `components/confirmation/rules/` may not import the
 * model, the store settings or the conflict check (`settings-model.test.ts`, «who acts on these settings» holds that door). The shapes arrive with the draft; they are named here once.
 */
export type CenterSettings = Draft['settings'];
export type CenterConflict = CenterView['conflicts'][number];
export type PullBucket = NonNullable<CenterSettings['pullOrder']>[number];
export type NoAnswerPlan = NonNullable<CenterSettings['noAnswerPlan']>;
