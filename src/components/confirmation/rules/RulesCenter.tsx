'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { LoadFailed } from '@/components/ui/LoadFailed';
import { Card } from '@/components/ui/Card';
import { CallProofCard } from '@/components/settings/CallProofCard';
import { CallBeforeDecisionCard } from '@/components/settings/CallBeforeDecisionCard';
import { IntakeFilterCard } from '@/components/settings/IntakeFilterCard';
import { QueuePriorityCard } from '@/components/settings/QueuePriorityCard';
import { WinbackV2Card } from '@/components/settings/WinbackV2Card';
import { LeadsV2Card } from '@/components/settings/LeadsV2Card';
import { RulesEditorSwitchCard } from '@/components/settings/RulesEditorSwitchCard';
import { QueueModesCard } from '@/components/settings/QueueModesCard';
import { ConfirmationRuleEditor } from '@/components/settings/ConfirmationRuleEditor';
import { GameNumbersCard } from '@/components/settings/GameNumbersCard';
import { WrongNumberSourcesCard } from '@/components/settings/WrongNumberSourcesCard';
import { WinbackBucketControls } from '@/components/confirmation/winback/WinbackBucketControls';
import { WinbackRulesSection } from '@/components/confirmation/winback/WinbackRulesSection';
import { DeskPeopleTable } from '@/components/confirmation/DeskPeopleTable';
import { OwnRulesCard } from '@/components/confirmation/OwnRulesCard';
import { apiJson } from '@/lib/api-client';
import { arDateTime } from '@/lib/format';
import type { CenterConflict, ConflictSection } from '@/lib/confirmation-center/conflicts';
import type { CenterSettings } from '@/lib/confirmation-center/settings-model';
import { AgentsColumn } from './AgentsColumn';
import { DeferredEditor, IssuesEditor } from './DeferredAndIssues';
import { ForcedEditor } from './ForcedEditor';
import type { CardGates, OrderControls } from './order-controls';
import { PlanEditor } from './PlanEditor';
import { PullOrderEditor } from './PullOrderEditor';
import { SaveBar } from './SaveBar';
import { Section } from './Section';
import { StoreVersions } from './StoreVersions';
import { useCenter } from './useCenter';
import { MODE_AR, SUB_MODE_AR, deferredSummary, forcedSummary, issuesSummary, planSummary, pullOrderSummary, winbackSummary } from './words';

export const READ_ONLY = 'للقراءة بس — التعديل بدّو صلاحية «تعديل قواعد مركز التأكيد وإرجاع نسخها».';
export const WAITING_CHANGE = 'في تعديل معلّق — اللي بالنموذج هو المعلّق، واللي ساري هلق هو اللي قبله.';
export const NEW_FLOW_ONLY = 'هالإعدادات لكل متجر لحالو. اللي «متل اليوم» ما بيغيّر إشي.';
export const UNREADABLE = 'إعدادات هالمتجر المحفوظة مش مفهومة لهالنسخة من النظام، فما بنكتب فوقها. راجع المبرمج.';

/** Where «ورجيني» goes for each section the server names. */
export const SECTION_OF: Record<ConflictSection, string> = { mode: 'versions', team: 'agents', plan: 'plan', forced: 'forced', winback: 'winback', permissions: 'grants' };

const EDITORS_DOOR = '/api/settings/confirmation-rule/editors';

/**
 * «مركز القواعد» (stage 5) — two columns: the girls with their own rules, and the general rules as folded cards each saying in
 * one line what it holds. EVERY CARD OF THE PAGE BEFORE IT IS STILL HERE, unchanged, inside a folded card (the PR lists where
 * each one went). The new cards write the store's centre settings through one bar at the bottom; the old ones keep their own
 * doors and their own save buttons.
 */
export function RulesCenter({ onRulesChanged, rulesRound, orderControls, cardGates }: { onRulesChanged: () => void; rulesRound: number; orderControls?: OrderControls; cardGates?: CardGates }) {
  const center = useCenter();
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [editors, setEditors] = useState<{ id: string; name: string }[] | null>(null);
  const [jump, setJump] = useState<{ id: string; at: number } | null>(null);
  const { view, draft, canEdit } = center;

  useEffect(() => {
    apiJson<{ editors: { id: string; name: string }[] | null }>(EDITORS_DOOR)
      .then((a) => setEditors(a.editors ?? null))
      .catch(() => setEditors(null));
  }, []);

  useEffect(() => {
    if (jump) document.getElementById(`rules-${jump.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [jump]);

  const section = (id: string) => ({ id, open: !!open[id], onToggle: (v: boolean) => setOpen((o) => ({ ...o, [id]: v })) });
  const show = (id: string) => {
    setOpen((o) => ({ ...o, [id]: true }));
    setJump({ id, at: Date.now() });
  };
  const countOf = (id: string) => center.conflicts.filter((c) => SECTION_OF[c.section] === id).length;
  const set = (patch: Partial<CenterSettings>) => draft && center.setDraft({ ...draft, settings: { ...draft.settings, ...patch } });

  const ready = !!view && !!draft;
  const editable = ready && canEdit && !view.unreadable;

  return (
    <div className="space-y-4" data-rules-center>
      {ready && (
        <Card plain padding="sm"><p className="text-sm font-medium text-[var(--sys-foreground)]" data-mode-now>
          {`شغّال هلّق: ${MODE_AR[view.settings.mode]}${view.settings.mode === 'MANUAL' ? ` — ${SUB_MODE_AR[view.settings.manualSubMode]}` : ''}${view.modeSince ? ` · من ${arDateTime(view.modeSince)}` : ''}`}
        </p></Card>
      )}
      {center.failed && <LoadFailed message={center.failed} onRetry={() => void center.load()} />}
      {ready && !canEdit && (
        <p className="text-sm text-[var(--sys-warning)]" data-center-read-only>
          {READ_ONLY}
        </p>
      )}
      {ready && view.unreadable && <p className="text-sm text-[var(--sys-destructive)]">{UNREADABLE}</p>}
      {ready && view.pending && <p className="text-sm text-[var(--sys-warning)]" data-center-pending>{`${WAITING_CHANGE} بيسري ${arDateTime(view.pending.effectiveAt)}`}</p>}
      {center.notice && (
        <p className="text-sm text-[var(--sys-warning)]" role="status">
          {center.notice}
        </p>
      )}

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
        <section className="min-w-0 space-y-2" aria-label="البنات وقواعدهن">
          <h2 className="text-sm font-semibold text-[var(--sys-heading)]">البنات وقواعدهن</h2>
          {ready && (
            <Section {...section('agents')} title="الأدوار وقواعد كل دور" conflicts={countOf('agents')} summary={view.desk.map((a) => a.name).join('، ')}>
              <AgentsColumn
                desk={view.desk}
                seats={draft.seats}
                settings={draft.settings}
                canEdit={editable}
                onSeats={(seats) => center.setDraft({ ...draft, seats })}
                onSpecialRules={() => show('special')}
                order={orderControls?.roles({ desk: view.desk, seats: draft.seats, canEdit: editable, conflicts: center.conflicts, onSeats: (seats) => center.setDraft({ ...draft, seats }) })}
              />
            </Section>
          )}
          <Section {...section('special')} title="قواعد خاصة، وأدوار المتجر والمناوبات" summary="القوالب الجاهزة، وقاعدتك، و«شوف مين بتمسك»">
            <OwnRulesCard onChanged={onRulesChanged} jobRolesGate={cardGates?.roles} />
          </Section>
          <Section {...section('people')} title="مين مربوطة بالقواعد، و«افحص موظفة»" summary="لكل موظفة: مربوطة ولا لأ، وأرقامها، وعدّادات اليوم">
            {cardGates?.people ?? <DeskPeopleTable key={rulesRound} />}
          </Section>
        </section>

        <section className="min-w-0 space-y-2" aria-label="القواعد العامة">
          <h2 className="text-sm font-semibold text-[var(--sys-heading)]">القواعد العامة</h2>
          {ready && (
            <>
              <p className="text-note text-[var(--sys-muted-foreground)]">{NEW_FLOW_ONLY}</p>
              <Section {...section('pull')} title="ترتيب السحب" summary={pullOrderSummary(draft.settings)}>
                {orderControls ? (
                  orderControls.pull({ settings: draft.settings, canEdit: editable, onChange: (pullOrder) => set({ pullOrder }) })
                ) : (
                  <PullOrderEditor settings={draft.settings} canEdit={editable} onChange={(pullOrder) => set({ pullOrder })} />
                )}
              </Section>
              <Section {...section('plan')} title="خطة «لا رد»" summary={planSummary(draft.settings)} conflicts={countOf('plan')}>
                {orderControls ? (
                  orderControls.plan({ settings: draft.settings, view, conflicts: center.conflicts.filter((c) => c.section === 'plan'), canEdit: editable, onChange: (noAnswerPlan) => set({ noAnswerPlan }) })
                ) : (
                  <PlanEditor settings={draft.settings} view={view} conflicts={center.conflicts.filter((c) => c.section === 'plan')} canEdit={editable} onChange={(noAnswerPlan) => set({ noAnswerPlan })} />
                )}
              </Section>
              <Section {...section('forced')} title="الساعات الإجبارية وجدول اليوم" summary={forcedSummary(draft.settings)} conflicts={countOf('forced')}>
                <ForcedEditor settings={draft.settings} view={view} table={center.table!} canEdit={editable} onChange={(forced) => set({ forced })} />
              </Section>
              <Section {...section('deferred')} title="المؤجلة" summary={deferredSummary(draft.settings)}>
                <DeferredEditor settings={draft.settings} canEdit={editable} onChange={(deferred) => set({ deferred })} />
              </Section>
              <Section {...section('winback')} title="الاسترجاع" summary={winbackSummary(draft.settings)} conflicts={countOf('winback')}>
                <WinbackBucketControls onSaved={onRulesChanged} />
                {cardGates?.winback ?? <WinbackRulesSection value={draft.settings.winback} canEdit={editable} onChange={(winback) => set({ winback })} />}
              </Section>
              <Section {...section('issues')} title="الإشكالات" summary={issuesSummary(draft.settings)}>
                <IssuesEditor settings={draft.settings} canEdit={editable} onChange={(issues) => set({ issues })} />
              </Section>
            </>
          )}
          <Section {...section('numbers')} title="الأرقام الأساسية" summary="حد اليد، ومهلة الطلب المتروك، وثواني إثبات الاتصال، والمحاولات — للشركة كلها">
            <p className="text-note text-[var(--sys-muted-foreground)]">ساعات الدوام ما بتتغيّر من هون — من صفحة كل موظفة ومن إعدادات البلد.</p>
            <ConfirmationRuleEditor />
            <CallProofCard />
            <CallBeforeDecisionCard />
            <GameNumbersCard />
          </Section>
          <Section {...section('priority')} title="أولوية الطابور" summary="ترتيب الطابور الحالي: الطازج، وحصة المتأخر، ووضعي الصبح والذروة">
            <QueuePriorityCard />
            <QueueModesCard />
          </Section>
          <Section {...section('tools')} title="أدوات ومفاتيح" summary="فلتر الاستقبال، والاسترجاع اليومي، وليدز الصفحات، و«رقم خاطئ»">
            <IntakeFilterCard />
            <WinbackV2Card />
            <LeadsV2Card />
            <WrongNumberSourcesCard />
            <RulesEditorSwitchCard />
            <Link href="/confirmation/follow-up" className="inline-flex min-h-11 items-center text-sm text-[var(--sys-primary)] hover:underline">
              «المتابعة» — قاعدة استرجاع الملغى الحالية و«وزّع على الموظفات»
            </Link>
          </Section>
          {ready && (
            <Section {...section('versions')} title="نسخ إعدادات المتجر" summary={view.savedAt ? `آخر حفظ ${arDateTime(view.savedAt)}` : 'ما انحفظ إشي لهالمتجر — كل شي متل اليوم'} conflicts={countOf('versions')}>
              <StoreVersions
                view={view}
                editors={editors}
                canEdit={editable}
                busy={center.busy}
                onCancelPending={center.cancelPending}
                onRevert={center.revert}
                onFillToday={() => center.setDraft({ ...draft, settings: { ...structuredClone(view.today), mode: draft.settings.mode, manualSubMode: draft.settings.manualSubMode, numbers: draft.settings.numbers } })}
              />
            </Section>
          )}
          {ready && view.grantNotices.length > 0 && (
            <Section {...section('grants')} title="صلاحيات متناقضة" summary={`${view.grantNotices.length} — بتتصلّح من «الصلاحيات»`}>
              <ul className="space-y-1">
                {view.grantNotices.map((n, i) => (
                  <li key={i} className="text-note text-[var(--sys-warning)]">{`${n.scopeAr}: ${n.messageAr}`}</li>
                ))}
              </ul>
              <Link href="/admin/permissions" className="inline-flex min-h-11 items-center text-sm text-[var(--sys-primary)] hover:underline">
                افتح «الصلاحيات»
              </Link>
            </Section>
          )}
        </section>
      </div>

      {editable && (
        <SaveBar
          dirty={center.dirty}
          conflicts={center.conflicts}
          checking={center.checking}
          checkFailed={center.checkFailed}
          busy={center.busy}
          when={center.when}
          nextWorkStart={view.nextWorkStart}
          error={center.error}
          onWhen={center.setWhen}
          onShow={(c: CenterConflict) => show(SECTION_OF[c.section])}
          onSave={center.save}
          onDiscard={center.discard}
        />
      )}
    </div>
  );
}
