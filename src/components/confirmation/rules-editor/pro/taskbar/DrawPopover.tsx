'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import type { BucketKey } from '@/lib/confirmation-center/rules-engine/registry';
import { WIRED } from '../../simple/model/stack';
import type { Rect } from '../geometry';

export const DRAW_TITLE_AR = 'قاعدة جديدة';
export const DRAW_BUCKETS_AR = 'شو بتسحب؟';
export const DRAW_NAME_AR = 'الاسم (اختياري)';
export const DRAW_ONCE_AR = 'مرة وحدة (هاليوم بس)';
export const DRAW_OK_AR = 'ارسمي القاعدة';
export const DRAW_CANCEL_AR = 'إلغاء';
export const DRAW_NEED_BUCKET_AR = 'اختاري سلة وحدة على الأقل.';

/**
 * THE DRAW POPOVER (RL-B2) — after «رسم» has stretched a block over a seat's time, this small bar (task-bar style) asks ONLY what is still missing: which WIRED bucket(s) she pulls, and — if wanted — a name, and whether it is for that one day only («مرة وحدة»: the block's own date, in the store's calendar, instead of «كل <اليوم>»). «ارسمي» hands
 * them back to the canvas, which makes the rule and its assignment in ONE edit through the engine's door; if the engine says no, its one sentence stays here and nothing is created. Esc cancels.
 */
export function DrawPopover({ at, title, onCommit, onCancel }: { at: Rect; title: string; onCommit: (buckets: BucketKey[], nameAr: string, once: boolean) => string | null; onCancel: () => void }) {
  const [buckets, setBuckets] = useState<BucketKey[]>([]);
  const [name, setName] = useState('');
  const [once, setOnce] = useState(false);
  const [why, setWhy] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => root.current?.querySelector<HTMLElement>('button')?.focus(), []);
  const toggle = (k: BucketKey) => setBuckets((b) => (b.includes(k) ? b.filter((x) => x !== k) : [...b, k]));
  const submit = () => setWhy(buckets.length === 0 ? DRAW_NEED_BUCKET_AR : onCommit(buckets, name, once));
  return (
    <div
      ref={root}
      className="zre-tb zre-draw"
      role="dialog"
      aria-label={`${DRAW_TITLE_AR} — ${title}`}
      style={{ left: at.x, top: at.y }}
      data-draw-popover
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          onCancel();
        } else if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') {
          e.preventDefault();
          submit();
        }
      }}
    >
      <p className="zre-draw-title">{title}</p>
      <div role="group" aria-label={DRAW_BUCKETS_AR} className="zre-draw-chips">
        {WIRED.buckets.map((b) => (
          <Button key={b.key} variant={buckets.includes(b.key as BucketKey) ? 'secondary' : 'quiet'} size="sm" aria-pressed={buckets.includes(b.key as BucketKey)} data-bucket-choice={b.key} onClick={() => toggle(b.key as BucketKey)}>
            {b.labelAr}
          </Button>
        ))}
      </div>
      <Button variant={once ? 'secondary' : 'quiet'} size="sm" aria-pressed={once} data-draw-once onClick={() => setOnce(!once)}>
        {DRAW_ONCE_AR}
      </Button>
      <input className="zre-draw-name" aria-label={DRAW_NAME_AR} placeholder={DRAW_NAME_AR} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
      {why && (
        <p className="zre-draw-why" role="alert" data-draw-why>
          {why}
        </p>
      )}
      <div className="zre-draw-actions">
        <Button size="sm" data-draw-ok onClick={submit}>
          {DRAW_OK_AR}
        </Button>
        <Button size="sm" variant="quiet" data-draw-cancel onClick={onCancel}>
          {DRAW_CANCEL_AR}
        </Button>
      </div>
    </div>
  );
}
