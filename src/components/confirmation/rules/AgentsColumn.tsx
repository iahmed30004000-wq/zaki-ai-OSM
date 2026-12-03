'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { RiArrowDownSLine, RiArrowUpSLine } from '@remixicon/react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { IconButton } from '@/components/ui/IconButton';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input, Select } from '@/components/ui/Input';
import { EmptyState } from '@/components/ui/EmptyState';
import type { CenterSettings } from '@/lib/confirmation-center/settings-model';
import type { TurnSeat } from '@/lib/confirmation-center/turn-seats';
import { numbersSentences } from '../DeskPersonCheck';
import type { DeskCard } from './types';
import { clockOf } from './words';
import { addSeat, moveSeat, patchSeat, removeSeat, seatedDesk, sitIn, type Turn } from './seats-edit';

export const SEATS_HINT = 'القاعدة للدور مو للاسم: بدّل مين قاعدة فيه وقواعده بتضل. ترتيب الأدوار هو ترتيب الدورة.';
export const NOBODY_ON_DESK = 'ما في حدا بيسحب بهالمتجر';
export const WHERE_DESK_IS_SET = 'أعطي موظفة صلاحية السحب من «الصلاحيات».';
export const EMPTY_SEAT = 'فاضي — قواعده بتستنى اللي بتقعد فيه';
export const NO_SEAT = 'بلا دور — بتيجي بعدهن، وقواعدها عامة';
const BASE_WORDS = 'من القاعدة الأساسية';
export const GENERAL = 'عامة';
export const OWN = 'خاصة إلها';
export const CUSTOMISE = 'خصّصها';
export const BACK_TO_GENERAL = 'رجّعها للعامة';

/** One rule of a card: its name, what it holds now, whether it is the general one or hers, and the way between the two. */
function RuleLine({ label, value, own, onToggle, canEdit, children, id }: { label: string; value: string; own: boolean; onToggle?: () => void; canEdit: boolean; children?: React.ReactNode; id: string }) {
  return (
    <li className="space-y-1 py-2" data-agent-rule={id} data-own={own ? 'yes' : 'no'}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1 break-words text-sm text-[var(--sys-foreground)]">{`${label}: ${value}`}</span>
        <span className={`shrink-0 text-note font-bold ${own ? 'text-[var(--sys-primary)]' : 'text-[var(--sys-muted-foreground)]'}`}>{own ? OWN : GENERAL}</span>
        {canEdit && onToggle && (
          <Button variant="secondary" size="sm" onClick={onToggle}>
            {own ? BACK_TO_GENERAL : CUSTOMISE}
          </Button>
        )}
      </div>
      {children}
    </li>
  );
}

export function AgentsColumn({
  desk,
  seats,
  settings,
  canEdit,
  onSeats,
  onSpecialRules,
  order,
}: {
  desk: DeskCard[];
  seats: TurnSeat[];
  settings: CenterSettings;
  canEdit: boolean;
  onSeats: (seats: TurnSeat[]) => void;
  /** Opens «قواعد خاصة», where a number of hers (the hand limit) is written as a rule. */
  onSpecialRules: () => void;
  /** The editor's drag list of the cycle (RE3p2). When given it is drawn under the hint and the arrows «قدّم/أخّر» are not drawn; absent = the old card, as it was. */
  order?: React.ReactNode;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const turns: Turn[] = seatedDesk(desk, seats);
  const takers = [{ value: '', label: 'فاضي' }, ...desk.map((a) => ({ value: a.id, label: a.name }))];

  if (desk.length === 0 && seats.length === 0) return <EmptyState title={NOBODY_ON_DESK} why={WHERE_DESK_IS_SET} action={{ label: 'افتح «الصلاحيات»', href: '/admin/permissions' }} />;

  return (
    <div className="space-y-2" data-agents-column>
      <p className="text-note text-[var(--sys-muted-foreground)]">{SEATS_HINT}</p>
      {order}
      <ul className="space-y-2">
        {turns.map(({ key, seat, agent, position }) => {
          const open = openId === key;
          const title = agent ? agent.name : EMPTY_SEAT;
          return (
            <li key={key} className="min-w-0" data-agent-card={key}>
<Card plain>
              <div className="flex items-center gap-2 p-3">
                <Button variant="quiet" aria-expanded={open} className="!h-auto min-h-11 min-w-0 flex-1 flex-col items-start text-start" onClick={() => setOpenId(open ? null : key)}>
                  <span className="break-words text-sm font-semibold text-[var(--sys-heading)]">{title}</span>
                  <span className="text-note text-[var(--sys-muted-foreground)]">
                    {[seat ? `الدور ${seat.turn}` : NO_SEAT, agent ? (agent.checkedIn ? 'بالدوام هلق' : 'مش مسجّلة دوام اليوم') : null, agent && agent.roles.length ? agent.roles.join('، ') : null].filter(Boolean).join(' · ')}
                  </span>
                </Button>
                {canEdit && seat && order === undefined && (
                  <span className="flex shrink-0 items-center gap-1">
                    <IconButton variant="secondary" label={`قدّم الدور ${seat.turn}`} disabled={position === 0} onClick={() => onSeats(moveSeat(seats, seat.turn, -1))}>
                      <RiArrowUpSLine className="h-4 w-4" />
                    </IconButton>
                    <IconButton variant="secondary" label={`أخّر الدور ${seat.turn}`} disabled={position === seats.length - 1} onClick={() => onSeats(moveSeat(seats, seat.turn, 1))}>
                      <RiArrowDownSLine className="h-4 w-4" />
                    </IconButton>
                  </span>
                )}
              </div>
              {open && (
                <div className="space-y-2 border-t border-[var(--sys-border)] p-3" data-agent-rules>
                  {seat && canEdit && <Select label="مين قاعدة بهالدور" value={seat.userId ?? ''} options={takers} onChange={(e) => onSeats(sitIn(seats, seat.turn, e.target.value || null))} />}
                  {agent && (
                    <ul className="divide-y divide-[var(--sys-border)]">
                      <RuleLine id="on-duty" label="بالدوام" value={agent.checkedIn ? 'سجّلت بداية دوامها' : 'ما سجّلت بداية دوامها اليوم'} own={false} canEdit={false}>
                        {agent.shiftsToday.map((s) => (
                          <p key={`${s.roleName}|${s.from}|${s.to}`} className="text-note text-[var(--sys-muted-foreground)]">{`مناوبة اليوم: ${s.roleName} ${s.from}–${s.to}`}</p>
                        ))}
                      </RuleLine>
                      <RuleLine id="work-hours" label="ساعات دوامها" value={`${clockOf(agent.workFrom)}–${clockOf(agent.workTo)}`} own={false} canEdit={false}>
                        <Link href={`/admin/users/${agent.id}`} className="inline-flex min-h-11 items-center text-sm text-[var(--sys-primary)] hover:underline">
                          غيّرها من صفحتها
                        </Link>
                      </RuleLine>
                    </ul>
                  )}
                  {seat ? (
                    <ul className="divide-y divide-[var(--sys-border)]">
                      <RuleLine id="turn" label="دورها بالدورة" value={`الدور ${seat.turn}`} own canEdit={false} />
                      <RuleLine
                        id="no-answer-hour"
                        label="ساعة «لا رد»"
                        value={seat.noAnswerHour ?? (settings.forced.noAnswer ? 'حسب دورها بالساعات الإجبارية' : 'الساعات الإجبارية مطفية')}
                        own={seat.noAnswerHour !== null}
                        canEdit={canEdit}
                        onToggle={() => onSeats(patchSeat(seats, seat.turn, { noAnswerHour: seat.noAnswerHour === null ? settings.forced.noAnswer?.start ?? '18:00' : null }))}
                      >
                        {canEdit && seat.noAnswerHour !== null && <Input label="من الساعة" type="time" value={seat.noAnswerHour} onChange={(e) => onSeats(patchSeat(seats, seat.turn, { noAnswerHour: e.target.value || null }))} />}
                      </RuleLine>
                      <RuleLine
                        id="takes-winback"
                        label="بتاخد استرجاع"
                        value={seat.takesWinback ? 'نعم' : 'لا'}
                        own={!seat.takesWinback}
                        canEdit={false}
                      >
                        <Checkbox label="بتاخد استرجاع" checked={seat.takesWinback} disabled={!canEdit} onChange={(takesWinback) => onSeats(patchSeat(seats, seat.turn, { takesWinback }))} />
                      </RuleLine>
                      <RuleLine
                        id="winback-hour"
                        label="ساعة الاسترجاع"
                        value={!seat.takesWinback ? 'ما بتاخد استرجاع' : seat.winbackHour ?? (settings.forced.winback ? 'حسب دورها بالساعات الإجبارية' : 'الساعات الإجبارية مطفية')}
                        own={seat.winbackHour !== null}
                        canEdit={canEdit && seat.takesWinback}
                        onToggle={() => onSeats(patchSeat(seats, seat.turn, { winbackHour: seat.winbackHour === null ? settings.forced.winback?.start ?? '17:00' : null }))}
                      >
                        {canEdit && seat.winbackHour !== null && <Input label="من الساعة" type="time" value={seat.winbackHour} onChange={(e) => onSeats(patchSeat(seats, seat.turn, { winbackHour: e.target.value || null }))} />}
                      </RuleLine>
                    </ul>
                  ) : (
                    <p className="text-note text-[var(--sys-muted-foreground)]">{NO_SEAT}</p>
                  )}
                  {agent && (
                    <div className="space-y-1" data-agent-numbers>
                      <ul className="divide-y divide-[var(--sys-border)]">
                        <RuleLine
                          id="hand-limit"
                          label="حد اليد"
                          value={agent.numbers ? `${agent.numbers.hand.value} — ${agent.numbers.hand.from}` : 'ما قدرنا نقرأه هلق'}
                          own={!!agent.numbers && agent.numbers.hand.from !== BASE_WORDS}
                          canEdit={canEdit && !!agent.numbers}
                          onToggle={onSpecialRules}
                        />
                      </ul>
                      {agent.numbers && (
                        <ul className="space-y-0.5 text-note text-[var(--sys-muted-foreground)]">
                          {numbersSentences(agent.numbers).slice(1).map((line) => (
                            <li key={line}>{line}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                  {canEdit && !seat && agent && (
                    <Button variant="secondary" size="sm" onClick={() => onSeats(addSeat(seats, agent.id))}>
                      عطيها دور
                    </Button>
                  )}
                  {canEdit && seat && (
                    <Button variant="secondary" size="sm" onClick={() => onSeats(removeSeat(seats, seat.turn))}>
                      شيل هالدور (قواعده بتضل بالسجل)
                    </Button>
                  )}
                </div>
              )}
</Card>
            </li>
          );
        })}
      </ul>
      {canEdit && (
        <Button variant="secondary" size="sm" onClick={() => onSeats(addSeat(seats, null))}>
          زيد دور فاضي
        </Button>
      )}
    </div>
  );
}
