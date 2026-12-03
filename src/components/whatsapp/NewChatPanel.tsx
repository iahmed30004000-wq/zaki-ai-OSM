'use client';

import React, { useMemo, useState } from 'react';
import { RiArrowLeftLine, RiChatNewLine, RiErrorWarningLine } from '@remixicon/react';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { toLatinDigits } from '@/lib/latin-digits';
import { initials, type WaConversation } from './chat-model';

/**
 * «محادثة جديدة» AS WHATSAPP DRAWS IT (the owner, 3/12/2026: «لما افتح محادثة جديدة واحط رقم شخص يرحلني على inbox تاعه مباشرة»).
 *
 * A page of its own — the whole screen on a phone, over the list on a desk — not a dialog: the number is typed at the top, the
 * conversations that already match it are listed under it as she types (a press opens one at once, nothing is asked of the
 * server), and «مراسلة» opens — or finds — the thread of the number and lands in it. Enter does the same.
 *
 * Only what the inbox already holds is searched here: the list it drew. The number itself goes to `/conversations/start`.
 */

export interface NewChatPanelProps {
  conversations: WaConversation[];
  busy: boolean;
  error: string | null;
  onBack: () => void;
  onOpen: (c: WaConversation) => void;
  onStart: (phone: string, name: string) => void;
}

/** Digits only, Arabic-Indic read as Latin — «٠٧٩ ١٢٣» and «079-123» are the same search. */
const digitsOf = (s: string | null | undefined) => toLatinDigits(String(s ?? '')).replace(/\D/g, '');

/** The number as she typed it, read for the green row: with its +, or as a local number of the store's country. */
function shownNumber(raw: string): { text: string; local: boolean } {
  const t = toLatinDigits(raw).trim();
  const d = t.replace(/\D/g, '');
  if (t.startsWith('+')) return { text: `+${d}`, local: false };
  if (d.startsWith('00')) return { text: `+${d.slice(2)}`, local: false };
  return { text: d, local: true };
}

const plus = (p: string) => `+${String(p).replace(/^\+/, '')}`;

export function NewChatPanel({ conversations, busy, error, onBack, onOpen, onStart }: NewChatPanelProps) {
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');

  const typedDigits = digitsOf(phone);
  const typedWords = phone.trim().toLowerCase();
  const ready = typedDigits.length >= 7;

  /** What the inbox already holds for what she typed: by the number's digits (three and up), or by the name. */
  const matches = useMemo(() => {
    if (typedDigits.length < 3 && typedWords.length < 2) return [];
    // A local number «079…» is the same line as «96279…»: compare without the trunk zero.
    const key = typedDigits.replace(/^0+/, '');
    return conversations
      .filter((c) => {
        const d = digitsOf(c.customerPhone);
        if (key.length >= 3 && d.includes(key)) return true;
        return !/\d/.test(typedWords) && (c.customerName ?? '').toLowerCase().includes(typedWords);
      })
      .slice(0, 8);
  }, [conversations, typedDigits, typedWords]);

  const start = () => {
    if (!ready || busy) return;
    onStart(phone.trim(), name.trim());
  };
  const shown = shownNumber(phone);

  return (
    <div className="wa-new">
      <div className="wa-new-head">
        <IconButton size="sm" className="wa-ib" onClick={onBack} label="رجوع إلى المحادثات">
          <RiArrowLeftLine className="icon-mirror w-5 h-5" />
        </IconButton>
        <div className="min-w-0">
          <h2 className="wa-new-title">محادثة جديدة</h2>
          <p className="wa-new-sub">اكتب رقم الزبون — بتفتح محادثته مباشرة</p>
        </div>
      </div>

      <form
        className="wa-new-form"
        onSubmit={(e) => {
          e.preventDefault();
          start();
        }}
      >
        <label className="wa-new-field">
          <span>الرقم</span>
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            dir="ltr"
            inputMode="tel"
            autoComplete="off"
            autoFocus
            maxLength={30}
            placeholder="+962 7X XXX XXXX"
            aria-label="رقم الزبون"
          />
        </label>
        <label className="wa-new-field">
          <span>الاسم (اختياري)</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="off" aria-label="اسم الزبون" />
        </label>

        {error && (
          <p role="alert" className="wa-new-err">
            <RiErrorWarningLine className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </p>
        )}

        <Button type="submit" variant="quiet" className="wa-new-go" disabled={!ready} loading={busy}>
          <span className="wa-av sm go" aria-hidden="true">
            <RiChatNewLine className="w-5 h-5" />
          </span>
          <span className="wa-new-go-text">
            <b>{ready ? `مراسلة ${shown.text}` : 'مراسلة الرقم'}</b>
            <small>{ready ? (shown.local ? 'رقم محلي — بيتراسل برمز بلد المتجر' : 'بتفتح المحادثة وبتوصل عليها') : 'اكتب الرقم كامل، مع رمز البلد أو رقم محلي'}</small>
          </span>
        </Button>
      </form>

      {matches.length > 0 && (
        <div className="wa-new-list">
          <p className="wa-new-cap">محادثات موجودة</p>
          {matches.map((c) => (
            <Button key={c.id} variant="quiet" className="wa-new-row" onClick={() => onOpen(c)}>
              <span className="wa-av sm" aria-hidden="true">
                {initials(c.customerName, c.customerPhone)}
              </span>
              <span className="wa-new-go-text">
                <b dir="auto">{c.customerName || plus(c.customerPhone)}</b>
                <small dir="ltr">{plus(c.customerPhone)}</small>
              </span>
              {c.status === 'CLOSED' && <span className="wa-new-closed">مغلقة</span>}
            </Button>
          ))}
        </div>
      )}

      <p className="wa-new-note">
        إذا الرقم ما كتبلنا خلال آخر 24 ساعة، أول رسالة لازم تكون القالب المعتمد — المحادثة بتعرضه عليك.
      </p>
    </div>
  );
}
