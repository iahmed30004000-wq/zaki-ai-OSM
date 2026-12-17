'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { Card } from '@/components/ui/Card';
import { Switch } from '@/components/ui/Switch';
import { apiJson } from '@/lib/api-client';
import {
  fillTemplate,
  SITUATIONS,
  templatesChangedBetween,
  type FillContext,
  type MessageTemplate,
  type Situation,
} from '@/lib/message-templates';
import { RiAddCircleLine, RiArrowDownSLine, RiCheckLine, RiDeleteBinLine, RiLoader4Line, RiMessage3Line } from '@remixicon/react';
import { useToast } from '@/components/ui/Toast';
import { useCan } from '@/hooks/useCan';

/**
 * THE SENTENCES SENT TO CUSTOMERS, FILED BY THE MOMENT THEY BELONG TO.
 *
 * They were one flat pile in the order somebody happened to add them, so an
 * agent hunting the right words mid-call read all of them. They are grouped
 * by the MOMENT now — she knows which moment she is in, and never knows
 * which of two channels a sentence was filed under.
 *
 * Two smaller things, both learned from messages that reached customers:
 *
 * The placeholders are BUTTONS. Typed from memory, `{اسم_الزبون}` becomes
 * `{اسم الزبون}` and goes out with a brace in it that the customer can do
 * nothing about. Clicked, it cannot be misspelled.
 *
 * And the preview runs on a REAL order of this store, not an invented one.
 * A made-up order checks the spelling of the placeholders and nothing else:
 * a template reads perfectly against "محمد / SY-2026-0150" and comes out
 * with a hole in it on the orders this shop actually takes, because nobody
 * here fills in a governorate, or the courier is set after the message goes.
 *
 * F-46 (A-119): the list is saved whole, so it carries the VERSION it was read
 * at. A save built on a list somebody else saved since is refused (409
 * `STALE_VERSION`): nothing is written, the draft stays on screen, and «جيب آخر
 * نسخة وخلّي مسودتي» takes the new version — and says which templates the other
 * save touched — without touching what she typed. Her next save is then hers,
 * knowingly.
 */

interface Loaded {
  templates: MessageTemplate[];
  vars: { key: string; label: string }[];
  languages: { code: string; label: string }[];
  /** The newest real order of this store. Null on a shop with no orders yet. */
  sample: FillContext | null;
  /** The version the list was read at; a save names it. Null = the stored list has none yet (its first save names none). */
  version?: string | null;
}

/** The refusal of a save built on an old list, and — after the reload — what the other save changed. */
interface Stale {
  message: string;
  /** Null until «جيب آخر نسخة» was pressed; then the names of the templates the other save added, changed or removed. */
  changed: string[] | null;
}

const INPUT =
  'h-10 px-2 rounded-lg border border-[var(--sys-border)] bg-[var(--sys-card)] text-note text-[var(--sys-foreground)] focus:outline-none focus:border-[var(--sys-primary)]';

/** Nothing to fill from — said plainly rather than previewed against a lie. */
const NO_SAMPLE = 'لا طلبات في هذا المتجر بعد، فلا معاينة بطلب حقيقي.';

export function MessageTemplatesCard() {
  const toast = useToast();
  // The templates are edited with «تعديل قوالب الرسائل», and the preview on a real order is read with it too
  // (`?sample=1` is refused without it — which used to draw a red box for everybody else).
  const canManage = useCan('settings.messages');
  const [data, setData] = useState<Loaded | null>(null);
  const [templates, setTemplates] = useState<MessageTemplate[]>([]);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [openGroup, setOpenGroup] = useState<Situation | null>(null);
  /** The version the draft is built on, and the list as it was read at that version. */
  const [version, setVersion] = useState<string | null>(null);
  const [base, setBase] = useState<MessageTemplate[]>([]);
  const [stale, setStale] = useState<Stale | null>(null);
  const [reloading, setReloading] = useState(false);
  /** The body box last touched — where a clicked placeholder goes. */
  const boxes = useRef<Record<string, HTMLTextAreaElement | null>>({});

  const load = useCallback(async () => {
    if (!canManage) return;
    try {
      const d = await apiJson<Loaded>('/api/settings/messages?sample=1');
      setData(d);
      setTemplates(d.templates ?? []);
      setBase(d.templates ?? []);
      setVersion(d.version ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر التحميل');
    }
  }, [canManage]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!canManage) {
    return <p className="text-note text-[var(--sys-muted)]">قوالب الرسائل تتعدّل لمن عنده «تعديل قوالب الرسائل».</p>;
  }
  if (error && !data) {
    return <p className="rounded-lg border border-[var(--sys-destructive-border)] bg-[var(--sys-destructive-soft)] p-2.5 text-note text-[var(--sys-destructive)]">{error}</p>;
  }
  if (!data) return null;

  const patch = (id: string, fields: Partial<MessageTemplate>) =>
    setTemplates((ts) => ts.map((t) => (t.id === id ? { ...t, ...fields } : t)));

  /**
   * Put a placeholder where the cursor is.
   *
   * Appending it to the end would be worse than typing it: the sentence is
   * being written in the middle, and a name that lands after the full stop
   * has to be cut and pasted back anyway.
   */
  const insertVar = (id: string, key: string) => {
    const box = boxes.current[id];
    const token = `{${key}}`;
    const body = templates.find((t) => t.id === id)?.body ?? '';
    if (!box) return patch(id, { body: body + token });
    const at = box.selectionStart ?? body.length;
    const to = box.selectionEnd ?? at;
    patch(id, { body: body.slice(0, at) + token + body.slice(to) });
    requestAnimationFrame(() => {
      box.focus();
      box.setSelectionRange(at + token.length, at + token.length);
    });
  };

  const save = async () => {
    setBusy(true);
    setSaved(false);
    try {
      const d = await apiJson<{ templates: MessageTemplate[]; version?: string | null }>('/api/settings/messages', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ templates, version }),
      });
      setTemplates(d.templates);
      setBase(d.templates);
      setVersion(d.version ?? null);
      setStale(null);
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (e) {
      const refused = e as { status?: number; data?: { code?: string }; message?: string };
      // Somebody else saved the list since it was read: nothing was written, and the draft stays as it is.
      if (refused.status === 409 && refused.data?.code === 'STALE_VERSION') {
        setStale({ message: refused.message || 'حدا تاني حفظ القوالب من وقت ما فتحتها.', changed: null });
      } else {
        toast.failed(e instanceof Error ? e.message : 'تعذر الحفظ');
      }
    } finally {
      setBusy(false);
    }
  };

  /**
   * The latest version from the server, WITHOUT touching the draft: only the version and the base move. The plain read — the
   * preview keeps the order it was already drawn with, so a reload hands out no customer it did not need.
   */
  const reloadKeepingDraft = async () => {
    setReloading(true);
    try {
      const d = await apiJson<Omit<Loaded, 'sample'>>('/api/settings/messages');
      const fresh = d.templates ?? [];
      setStale({ message: '', changed: templatesChangedBetween(base, fresh) });
      setData((was) => ({ ...d, sample: was?.sample ?? null }));
      setBase(fresh);
      setVersion(d.version ?? null);
    } catch (e) {
      toast.failed(e instanceof Error ? e.message : 'تعذر التحميل');
    } finally {
      setReloading(false);
    }
  };

  const add = (situation: Situation) =>
    setTemplates([
      ...templates,
      {
        id: `t-${situation}-${templates.length + 1}-${templates.length}`,
        name: '',
        channel: 'BOTH',
        body: '',
        situation,
        lang: data.languages[0]?.code ?? 'ar',
        active: true,
      },
    ]);

  return (
    <div className="space-y-2" dir="rtl">
      <p className="text-note leading-relaxed text-[var(--sys-muted-foreground)]">
        تُرسَل من رقم شركتك عبر تطبيقك — بلا بوابة ولا اشتراك ولا كلفة لكل رسالة. مجمّعة حسب الموقف
        الذي تُقال فيه، لا حسب القناة.
      </p>

      {SITUATIONS.map((s) => {
        const mine = templates.filter((t) => t.situation === s.key);
        const isOpen = openGroup === s.key;
        const live = mine.filter((t) => t.active).length;
        return (
          <Card plain key={s.key}>
            <button
              type="button"
              onClick={() => setOpenGroup(isOpen ? null : s.key)}
              className="flex w-full items-center gap-2 px-3 py-2 text-start"
            >
              <span className="flex-1 text-note font-semibold text-[var(--sys-foreground)]">{s.ar}</span>
              <span className="text-note tabular-nums text-[var(--sys-muted)]">
                {mine.length === 0 ? 'لا قوالب' : `${live} من ${mine.length} مفعّلة`}
              </span>
              <RiArrowDownSLine className={`h-4 w-4 text-[var(--sys-muted)] transition ${isOpen ? 'rotate-180' : ''}`} />
            </button>

            {isOpen && (
              <div className="space-y-2 border-t border-[var(--sys-surface-strong)] p-2.5">
                {mine.map((t) => (
                  <div
                    key={t.id}
                    className={`space-y-2 rounded-lg border p-2.5 ${
                      t.active ? 'border-[var(--sys-border)]' : 'border-dashed border-[var(--sys-border)] bg-[var(--sys-surface)]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        value={t.name}
                        onChange={(e) => patch(t.id, { name: e.target.value })}
                        placeholder="اسم القالب"
                        className={`${INPUT} min-w-[8rem] flex-1 font-semibold`}
                      />
                      <select
                        value={t.situation}
                        onChange={(e) => patch(t.id, { situation: e.target.value as Situation })}
                        className={`${INPUT} w-28`}
                        aria-label="الموقف"
                      >
                        {SITUATIONS.map((x) => (
                          <option key={x.key} value={x.key}>{x.ar}</option>
                        ))}
                      </select>
                      <select
                        value={t.channel}
                        onChange={(e) => patch(t.id, { channel: e.target.value as MessageTemplate['channel'] })}
                        className={`${INPUT} w-24`}
                        aria-label="القناة"
                      >
                        <option value="BOTH">الاثنتان</option>
                        <option value="SMS">SMS</option>
                        <option value="WHATSAPP">واتساب</option>
                      </select>
                      <select
                        value={t.lang}
                        onChange={(e) => patch(t.id, { lang: e.target.value })}
                        className={`${INPUT} w-24`}
                        aria-label="اللغة"
                      >
                        {data.languages.map((l) => (
                          <option key={l.code} value={l.code}>{l.label}</option>
                        ))}
                      </select>
                      {/* 18/11 (R15g): on/off is the kit's switch — an id per template, since every row has one. */}
                      <Switch
                        id={`template-active-${t.id}`}
                        checked={t.active}
                        onChange={(on) => patch(t.id, { active: on })}
                        label="مفعّل"
                      />
                      <IconButton
                        type="button"
                        label="احذف القالب"
                        onClick={() => setTemplates(templates.filter((x) => x.id !== t.id))}
                      >
                        <RiDeleteBinLine className="h-4 w-4" />
                      </IconButton>
                    </div>

                    <textarea
                      ref={(el) => {
                        boxes.current[t.id] = el;
                      }}
                      value={t.body}
                      onChange={(e) => patch(t.id, { body: e.target.value })}
                      rows={2}
                      maxLength={1000}
                      className="w-full rounded-lg border border-[var(--sys-border-input)] bg-[var(--sys-card)] px-2 py-2 text-note text-[var(--sys-foreground)] outline-none focus:border-[var(--sys-primary)]"
                    />

                    {/* Clicked, never typed: a hand-written placeholder with a
                        space in it reaches the customer as a brace. */}
                    <div className="flex flex-wrap gap-1">
                      {data.vars.map((v) => (
                        <Button
                          key={v.key}
                          type="button"
                          variant="secondary"
                          size="sm"
                          title={v.label}
                          onClick={() => insertVar(t.id, v.key)}
                        >
                          {v.label}
                        </Button>
                      ))}
                    </div>

                    <p className="rounded-lg bg-[var(--sys-surface)] px-2 py-1.5 text-note leading-relaxed text-[var(--sys-muted-foreground)]">
                      {data.sample ? fillTemplate(t.body, data.sample) || '—' : NO_SAMPLE}
                    </p>
                  </div>
                ))}

                <Button type="button" variant="secondary" size="sm" onClick={() => add(s.key)}>
                  <RiAddCircleLine className="h-4 w-4" />
                  قالب في «{s.ar}»
                </Button>
              </div>
            )}
          </Card>
        );
      })}

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <Button type="button" size="sm" onClick={() => { void save(); }} disabled={busy || reloading}>
          {busy ? <RiLoader4Line className="h-4 w-4 animate-spin" /> : <RiMessage3Line className="h-4 w-4" />}
          احفظ القوالب
        </Button>
        {saved && (
          <span className="inline-flex items-center gap-1 text-note text-[var(--sys-success)]">
            <RiCheckLine className="h-4 w-4" /> تم الحفظ
          </span>
        )}
        {data.sample && (
          <span className="text-note text-[var(--sys-muted)]">
            المعاينة بالطلب{' '}
            <span dir="ltr" className="tabular-nums">{data.sample.orderNumber}</span>
          </span>
        )}
      </div>

      {stale && (
        <div role="alert" className="space-y-2 rounded-lg border border-[var(--sys-warning)] bg-[var(--sys-warning-soft)] p-2.5 text-note text-[var(--sys-foreground)]">
          {stale.changed === null ? (
            <>
              <p>{stale.message}</p>
              <Button type="button" variant="secondary" size="sm" onClick={() => { void reloadKeepingDraft(); }} disabled={reloading}>
                جيب آخر نسخة وخلّي مسودتي
              </Button>
            </>
          ) : (
            <p>
              جبنا آخر نسخة ومسودتك ما تغيّرت.{' '}
              {stale.changed.length > 0
                ? `اللي تغيّر عند غيرك: ${stale.changed.join('، ')}. حفظك الجاي بيحط مسودتك مكان نسختهم، فراجعهم قبل.`
                : 'ما في قالب تغيّر عند غيرك، فاحفظ متى ما جهزت.'}
            </p>
          )}
        </div>
      )}

      {error && (
        <p className="rounded-lg border border-[var(--sys-destructive-border)] bg-[var(--sys-destructive-soft)] p-2.5 text-note text-[var(--sys-destructive)]">{error}</p>
      )}
    </div>
  );
}
