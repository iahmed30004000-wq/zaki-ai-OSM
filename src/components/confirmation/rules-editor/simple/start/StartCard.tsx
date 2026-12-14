'use client';

import React from 'react';
import { RiLoader4Line, RiMagicLine, RiSparklingLine } from '@remixicon/react';
import { Button } from '@/components/ui/Button';
import { LoadFailed } from '@/components/ui/LoadFailed';
import { useCan } from '@/hooks/useCan';
import { DIRTY_FIRST_AR, type EngineEditor } from '../state';
import { useDefaults, useSuggestions } from './useStart';
import type { SuggestedList, SuggestionView } from './types';
import { BASIS_AR, DEFAULT_BADGE_AR, DROPPED_AR, INSTALLED_AR, INSTALLING_AR, INSTALL_ASK_AR, INSTALL_CANCEL_AR, INSTALL_CONFIRM_AR, INSTALL_PRESS_AR, IN_DRAFT_AR, IS_DEFAULT_AR, NO_SUGGESTION_AR, PUT_IN_DRAFT_AR, START_TITLE_AR, SUGGESTING_AR, SUGGEST_IDLE_AR, SUGGEST_PRESS_AR, SUGGEST_TITLE_AR, WHY_AR } from './words';

/**
 * «ابدأ بسرعة» (P6b-1) — the two doors the engine built ahead of its screen: the default rules (the owner's table of the duplicates and the list policy, as data) and «اقترح عليّ» (the model reads the
 * store's AGGREGATED numbers and proposes). Drawn for a store whose engine loaded, in both modes (the simple page and the pro workspace). Nothing here saves a rule: the defaults go in through the guard
 * as ONE new version after a confirm and leave the engine's switch where it was; a suggestion goes into the editor's DRAFT (undoable), where the owner chooses who it is for and presses «احفظ».
 */
export function useStart(editor: EngineEditor) {
  const mayAsk = useCan('ai.assist');
  const reload = React.useCallback(() => void editor.reload(), [editor]);
  const defaults = useDefaults(reload, editor.dirty);
  const { canEdit, snapshot } = editor;
  const d = defaults.value.state === 'ready' ? defaults.value.data : null;
  const done = defaults.install.state === 'done';
  // The region is drawn only when it has something to say: a store that can take the defaults (the editor only), one that IS the defaults (anybody who reads), or the model's button (the editor with `ai.assist`).
  const shows = !!snapshot && !snapshot.unreadable && ((canEdit && mayAsk) || (!!d && (d.isDefault || (d.canInstall && canEdit))) || done);
  return { defaults, canEdit, mayAsk, shows };
}
export type StartState = ReturnType<typeof useStart>;

export function StartCard({ editor, start }: { editor: EngineEditor; start: StartState }) {
  return (
    <section className="zre-start" data-view="start" aria-label={START_TITLE_AR}>
      <Defaults canEdit={start.canEdit} defaults={start.defaults} dirty={editor.dirty} />
      {start.canEdit && start.mayAsk && <Suggest editor={editor} />}
    </section>
  );
}

function Defaults({ canEdit, defaults, dirty }: { canEdit: boolean; defaults: ReturnType<typeof useDefaults>; dirty: boolean }) {
  const { value, install, ask, cancel, confirm } = defaults;
  if (value.state !== 'ready') return null;
  const { data } = value;
  const done = install.state === 'done';
  if (!data.isDefault && !data.canInstall && !done) return null;
  return (
    <div className="zre-start-block" data-start-block="defaults">
      <h3 className="zre-start-title">
        <RiSparklingLine aria-hidden className="zre-start-icon" />
        القواعد الجاهزة
        {data.isDefault && <span className="zre-start-badge" data-default-badge>{DEFAULT_BADGE_AR}</span>}
      </h3>
      {data.isDefault && <p className="zre-start-note" data-is-default>{IS_DEFAULT_AR}</p>}
      {done && <p className="zre-start-ok" role="status" data-installed>{INSTALLED_AR(install.rules)}</p>}
      {!done && data.canInstall && canEdit && <InstallControls dirty={dirty} count={data.defaults.rules.length} names={data.defaults.rules.map((r) => r.nameAr)} install={install} ask={ask} cancel={cancel} confirm={confirm} />}
    </div>
  );
}

function InstallControls({ dirty, count, names, install, ask, cancel, confirm }: { dirty: boolean; count: number; names: string[]; install: ReturnType<typeof useDefaults>['install']; ask: () => void; cancel: () => void; confirm: () => void }) {
  // Unsaved work in the draft: the ready rules wait until she saves it or takes it back (the same sentence as «رجّع هالنسخة»); once the draft is clean the press is back.
  if (install.state === 'dirty' && dirty) return <p className="zre-start-note" role="alert" data-install-dirty>{DIRTY_FIRST_AR}</p>;
  if (install.state === 'installing') return <RiLoader4Line className="h-4 w-4 animate-spin" aria-label={INSTALLING_AR} role="status" />;
  if (install.state === 'failed') return <LoadFailed message={install.failure.messageAr} onRetry={ask} />;
  if (install.state === 'refused') return <p className="zre-start-note" data-refused>{install.messageAr}</p>;
  if (install.state === 'asking')
    return (
      <>
        <p className="zre-start-note" data-install-ask>{INSTALL_ASK_AR(count)}</p>
        {dirty && <p className="zre-start-warn" data-install-dirty-warning>{DIRTY_FIRST_AR}</p>}
        <ul className="zre-start-list" data-default-names>
          {names.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
        <div className="zre-start-actions">
          <Button size="sm" onClick={confirm} disabled={dirty} data-install-confirm>{INSTALL_CONFIRM_AR}</Button>
          <Button size="sm" variant="secondary" onClick={cancel}>{INSTALL_CANCEL_AR}</Button>
        </div>
      </>
    );
  return (
    <Button size="sm" onClick={ask} data-install-press>
      {INSTALL_PRESS_AR}
    </Button>
  );
}

function Suggest({ editor }: { editor: EngineEditor }) {
  const { value, run } = useSuggestions();
  return (
    <div className="zre-start-block" data-start-block="suggest">
      <h3 className="zre-start-title">
        <RiMagicLine aria-hidden className="zre-start-icon" />
        {SUGGEST_TITLE_AR}
      </h3>
      {value.state === 'idle' && (
        <>
          <p className="zre-start-note">{SUGGEST_IDLE_AR}</p>
          <Button size="sm" onClick={run} data-suggest-press>{SUGGEST_PRESS_AR}</Button>
        </>
      )}
      {value.state === 'loading' && (
        <p className="zre-start-note" role="status" data-suggesting>
          <RiLoader4Line aria-hidden className="inline h-4 w-4 animate-spin" /> {SUGGESTING_AR}
        </p>
      )}
      {value.state === 'failed' && <LoadFailed message={value.failure.messageAr} onRetry={run} />}
      {value.state === 'ready' && value.data.aiFailure && (
        <>
          <p className="zre-start-note" data-ai-failure>{value.data.aiFailure.messageAr}</p>
          <Button size="sm" variant="secondary" onClick={run}>جرّب كمان مرة</Button>
        </>
      )}
      {value.state === 'ready' && !value.data.aiFailure && <Suggestions editor={editor} data={value.data} run={run} />}
    </div>
  );
}

function Suggestions({ editor, data, run }: { editor: EngineEditor; data: SuggestedList; run: () => void }) {
  return (
    <>
      {data.basis && <p className="zre-start-note" data-basis>{BASIS_AR(data.basis)}</p>}
      {data.suggestions.length === 0 && <p className="zre-start-note" data-none>{NO_SUGGESTION_AR}</p>}
      <ul className="zre-start-suggestions">
        {data.suggestions.map((s) => (
          <Suggested key={s.rule.id} editor={editor} s={s} />
        ))}
      </ul>
      {data.dropped + data.refused > 0 && <p className="zre-start-note" data-dropped>{DROPPED_AR(data.dropped + data.refused)}</p>}
      {data.appliesToAr && <p className="zre-start-note">{data.appliesToAr}</p>}
      <Button size="sm" variant="secondary" onClick={run}>اقترح كمان مرة</Button>
    </>
  );
}

function Suggested({ editor, s }: { editor: EngineEditor; s: SuggestionView }) {
  const [state, setState] = React.useState<{ kind: 'idle' } | { kind: 'in' } | { kind: 'no'; sentence: string }>({ kind: 'idle' });
  const put = () => {
    const out = editor.apply({ kind: 'SAVE_RULE', rule: s.rule });
    setState(out.ok ? { kind: 'in' } : { kind: 'no', sentence: out.sentence });
  };
  return (
    <li className="zre-start-suggestion" data-suggestion={s.rule.id}>
      <strong className="zre-start-name">{s.rule.nameAr}</strong>
      <p className="zre-start-note"><span>{WHY_AR}</span> {s.reasonAr}</p>
      {s.warnings.map((w) => (
        <p key={w.code + w.messageAr} className="zre-start-warn" data-warning={w.code}>{w.messageAr}</p>
      ))}
      {s.dryRun ? (
        <>
          {s.dryRun.sentencesAr.map((t) => (
            <p key={t} className="zre-start-note" data-dry>{t}</p>
          ))}
          {s.dryRun.smallSampleAr && <p className="zre-start-note" data-small>{s.dryRun.smallSampleAr}</p>}
        </>
      ) : (
        s.dryRunAr && <p className="zre-start-note" data-dry-none>{s.dryRunAr}</p>
      )}
      {state.kind === 'in' ? <p className="zre-start-ok" role="status" data-in-draft>{IN_DRAFT_AR}</p> : <Button size="sm" onClick={put} data-put-in-draft>{PUT_IN_DRAFT_AR}</Button>}
      {state.kind === 'no' && <p className="zre-start-warn" role="alert" data-put-failed>{state.sentence}</p>}
    </li>
  );
}
