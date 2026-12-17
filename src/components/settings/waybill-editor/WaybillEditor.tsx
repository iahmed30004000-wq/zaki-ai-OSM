'use client';

import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import QRCode from 'qrcode';
import { RiEyeLine, RiLoader4Line, RiLockLine, RiSaveLine } from '@remixicon/react';
import { apiFetch, apiJson, saidBy } from '@/lib/api-client';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Checkbox } from '@/components/ui/Checkbox';
import { useConfirm } from '@/components/ui/Confirm';
import { Select, Textarea } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Segmented } from '@/components/ui/Segmented';
import type { DesignShow, SheetStore } from '@/lib/label-sheet';
import { CUSTOM_CSS, blockHtml, drawLayout, innerOf, layoutProblems, pickLayout, problemsAr } from '@/lib/waybill-custom';
import { OUTLINE_MM, designCss } from '@/lib/waybill-designs';
import { CUSTOM_SAMPLES } from '@/lib/waybill-design-samples';
import { fitWaybillPreview } from '@/lib/waybill-fit';
import {
  ALIGNS, BLOCK_INFO, FREE_TEXT_MAX, ORIENTATIONS, ORIENTATION_AR, orientationOf, overlappingPairs, parseLayout,
  type Align, type BlockType, type Orientation, type WaybillLayout,
} from '@/lib/waybill-layout';
import { TEMPLATES, designPaper, templateLayout, type TemplateName } from '@/lib/waybill-templates';
import { mountCanvas, type Canvas } from './canvas';
import { addable, added, layoutOf, moved, nudged, patched, pxFromUnits, removed, withIds, type EditorBlock, type Px } from './editor-state';

/**
 * «صمّم بإيدك» — the store's own waybill, drawn by dragging (the owner, 27/11).
 *
 * The boxes are dragged and resized on the canvas (`canvas.ts`, GrapesJS); everything else — what may be added, removed
 * or hidden, the type size, the alignment, the free words — is here. Inside every box is the renderer's own markup for a
 * made-up order, so the canvas shows what prints; «معاينة» shows the print page itself. No customer is ever read.
 *
 * Nothing is saved until «حفظ التصميم», which saves ONE orientation and selects nothing: the store picks «تصميمي» on the
 * card and saves that there. The save door checks the layout again — this screen's checks are for the person, not the rule.
 */

export interface WaybillEditorProps {
  storeId: string;
  /** The card's switches and logo choice, as they are on screen. */
  hide: string[];
  logo: 'store' | 'own' | 'none';
  /** The paper this device prints on. */
  device: { width: number; height: number };
  onClose: () => void;
  /** A layout was saved: the card offers «تصميمي». */
  onSaved: () => void;
}

interface Loaded {
  layouts: Record<Orientation, WaybillLayout | null>;
  store: { name: string; supportPhone: string | null };
  logos: { store: string | null; own: string | null };
}

interface Draft {
  paper: { width: number; height: number };
  blocks: EditorBlock[];
  /** The saved layout of this orientation as text, or null when none was saved. */
  saved: string | null;
}

const TEMPLATE_AR: Record<TemplateName, string> = { basic: 'الأساسي', a: 'أ', b: 'ب' };
const ALIGN_AR: Record<Align, string> = { right: 'يمين', center: 'وسط', left: 'يسار' };
const SAMPLE_AR = ['منتج واحد', 'منتجين', 'عشر منتجات'];
const SWITCHED: Partial<Record<BlockType, string>> = {
  storeName: 'storeName', courierName: 'courierName', ref: 'ref', items: 'items', note: 'note', qr: 'qr',
  supportPhone: 'supportPhone', offer: 'offer',
};
/** CSS pixels in a millimetre. */
const PX_MM = 96 / 25.4;
/** The editor needs room for the paper and the controls side by side. */
const DESK = '(min-width: 1024px)';

const onDesk = () => window.matchMedia?.(DESK).matches ?? true;

const watchWindow = (changed: () => void) => {
  window.addEventListener('resize', changed);
  return () => window.removeEventListener('resize', changed);
};

const HEADING = 'text-note font-semibold text-[var(--sys-heading)]';
const MUTED = 'text-note leading-relaxed text-[var(--sys-muted-foreground)]';
const WRONG = 'text-note leading-relaxed text-[var(--sys-destructive)]';

export function WaybillEditor(props: WaybillEditorProps) {
  // Asked once, when it opens: a window resized in the middle must not throw the draft away.
  const [desk] = useState(onDesk);
  if (!desk) {
    return (
      <Modal isOpen onClose={props.onClose} title="صمّم البوليصة بإيدك" maxWidth="md">
        <p className="text-sm leading-relaxed text-[var(--sys-foreground)]">
          المحرّر بيشتغل على الكمبيوتر: افتحو من شاشة عريضة لتسحب القطع وتكبّرها. باقي إعدادات البوليصة بتشتغل من هون متل العادة.
        </p>
      </Modal>
    );
  }
  return <Desk {...props} />;
}

function Desk({ storeId, hide, logo, device, onClose, onSaved }: WaybillEditorProps) {
  const confirm = useConfirm();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [orient, setOrient] = useState<Orientation>(orientationOf(device));
  const [drafts, setDrafts] = useState<Record<Orientation, Draft> | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [template, setTemplate] = useState<TemplateName>('basic');
  const [sample, setSample] = useState(0);
  /** Which orientation holds moves that were not saved: saving one says nothing about the other. */
  const [touched, setTouched] = useState<Record<Orientation, boolean>>({ tall: false, wide: false });
  const touch = (o: Orientation, dirty: boolean) => setTouched((t) => ({ ...t, [o]: dirty }));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState<{ html: string; note: string | null } | null>(null);
  const [qr, setQr] = useState('');
  const [canvas, setCanvas] = useState<Canvas | null>(null);
  const [canvasError, setCanvasError] = useState<string | null>(null);
  const host = useRef<HTMLDivElement>(null);
  const windowSize = useSyncExternalStore(watchWindow, () => `${window.innerWidth}x${window.innerHeight}`, () => '1280x800');

  const show = useMemo<DesignShow | undefined>(
    () =>
      hide.length
        ? (Object.fromEntries(Object.values(SWITCHED).map((k) => [k, !hide.includes(k!)])) as unknown as DesignShow)
        : undefined,
    [hide]
  );

  /** The store as the save door checks it: every part, and a logo when the store has one. */
  const widest = useMemo<SheetStore | null>(
    () => (loaded ? { ...loaded.store, logoUrl: loaded.logos.store ?? loaded.logos.own } : null),
    [loaded]
  );
  /** The store as it prints with the card's choices: what the canvas draws. */
  const printed = useMemo<SheetStore | null>(
    () => (loaded ? { ...loaded.store, logoUrl: logo === 'none' ? null : loaded.logos[logo] } : null),
    [loaded, logo]
  );

  useEffect(() => {
    let alive = true;
    apiJson<Loaded>(`/api/geo/stores/${storeId}/waybill/layout`)
      .then((d) => {
        if (!alive) return;
        const store: SheetStore = { ...d.store, logoUrl: d.logos.store ?? d.logos.own };
        const draftOf = (o: Orientation): Draft => {
          const saved = d.layouts[o];
          const from = saved ?? templateLayout('basic', designPaper(o, device), store);
          return { paper: from.paper, blocks: withIds(from.blocks), saved: saved ? JSON.stringify(saved) : null };
        };
        setLoaded(d);
        setDrafts({ tall: draftOf('tall'), wide: draftOf('wide') });
      })
      .catch((e) => alive && setLoadError(e instanceof Error ? e.message : 'تعذّر التحميل'));
    return () => {
      alive = false;
    };
    // The device's paper only chooses where an unsaved design starts; asking again would drop the draft.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeId]);

  useEffect(() => {
    let alive = true;
    QRCode.toString('SY-10001', { type: 'svg', errorCorrectionLevel: 'M', margin: 4 }).then((svg) => alive && setQr(svg));
    return () => {
      alive = false;
    };
  }, []);

  const draft = drafts?.[orient] ?? null;
  const [winW, winH] = windowSize.split('x').map(Number);
  // Pixels per millimetre: the paper as large as the dialog has room for.
  const k = draft
    ? Math.max(1.5, Math.min(Math.min(720, winW - 470) / draft.paper.width, Math.max(360, winH * 0.9 - 260) / draft.paper.height))
    : 0;

  const change = (next: (blocks: EditorBlock[]) => EditorBlock[]) => {
    touch(orient, true);
    setMsg(null);
    setDrafts((d) => (d ? { ...d, [orient]: { ...d[orient], blocks: next(d[orient].blocks) } } : d));
  };

  /** What the canvas reports back goes to whatever orientation and scale are on screen now. */
  const live = useRef<{ move: (uid: string, px: Px) => void }>({ move: () => {} });
  useEffect(() => {
    live.current.move = (uid, px) => {
      if (!draft) return;
      const inner = innerOf(draft.paper);
      const edge = OUTLINE_MM + inner.x;
      change((blocks) => moved(blocks, uid, px, { left: edge * k, top: edge * k, width: inner.w * k, height: inner.h * k }));
    };
  });

  const ready = Boolean(draft);
  useEffect(() => {
    if (!ready || !host.current) return;
    let gone = false;
    let made: Canvas | null = null;
    mountCanvas(host.current, { onMove: (uid, px) => live.current.move(uid, px), onSelect: setSelected })
      .then((c) => {
        if (gone) c.destroy();
        else {
          made = c;
          setCanvas(c);
        }
      })
      .catch(() => !gone && setCanvasError('تعذّر فتح المحرّر. حدّث الصفحة وجرّب مرة تانية.'));
    return () => {
      gone = true;
      made?.destroy();
      setCanvas(null);
    };
  }, [ready]);

  // ── what is wrong with the draft, as the save door will see it ──
  const checked = useMemo(() => {
    if (!draft || !widest) return null;
    const parsed = parseLayout(layoutOf(draft.paper, draft.blocks));
    const tight = parsed.ok ? layoutProblems(parsed.value, draft.paper, widest) : [];
    return { parsed, tight };
  }, [draft, widest]);

  /** The made-up order on screen, drawn by the print's own renderer. */
  const drawn = useMemo(
    () => (draft && printed ? drawLayout(layoutOf(draft.paper, draft.blocks), { ...CUSTOM_SAMPLES[sample], qrSvg: qr }, draft.paper, printed, show) : null),
    [draft, printed, show, sample, qr]
  );

  // ── the canvas: every box with the renderer's markup for the made-up order ──
  useEffect(() => {
    if (!canvas || !draft || !drawn || !checked) return;
    const inner = innerOf(draft.paper);
    const edge = OUTLINE_MM + inner.x;
    const area: Px = { left: edge * k, top: edge * k, width: inner.w * k, height: inner.h * k };
    const overlapping = new Set(overlappingPairs(draft.blocks).flat());
    const zoom = k / PX_MM;
    canvas.draw({
      width: draft.paper.width * k,
      height: draft.paper.height * k,
      css:
        `${designCss(draft.paper)}${CUSTOM_CSS}` +
        `*{box-sizing:border-box}.wbe{position:relative;direction:rtl;color:#000;font-family:Tahoma,"Segoe UI",Arial,sans-serif;line-height:1.3}` +
        `.wbe .logo{filter:grayscale(1) contrast(1.15)}.wbe-none{font:3mm Tahoma;color:#666;text-align:center}` +
        `body::before{content:"";position:absolute;pointer-events:none;border:1px dotted #bbb;left:${area.left}px;top:${area.top}px;width:${area.width}px;height:${area.height}px}`,
      selected,
      boxes: draft.blocks.map((b, index) => {
        const px = pxFromUnits(b, area);
        const mine = drawn.blocks.find((x) => x.index === index);
        const box = { x: 0, y: 0, w: Math.round((px.width / k) * 100) / 100, h: Math.round((px.height / k) * 100) / 100 };
        const tight = checked.tight.includes(b.type) || (drawn.tight.includes(b.type) && !mine?.html);
        // An empty box still says which part it is: switched off, hidden, or nothing to say on this order.
        const why = b.hidden ? 'مخفية' : !mine ? 'مطفية' : tight ? 'ما بيوسع' : '';
        const empty = `<p class="wbe-none">${BLOCK_INFO[b.type].ar}${why ? ` — ${why}` : ''}</p>`;
        return {
          uid: b.uid,
          ...px,
          locked: BLOCK_INFO[b.type].required,
          bad: tight || overlapping.has(index),
          html:
            `<div class="wbe wb wb-custom" style="zoom:${zoom};width:${box.w}mm;height:${box.h}mm">` +
            blockHtml(b, box, { ...inner, x: 0, y: 0 }, mine?.html || empty) +
            `</div>`,
        };
      }),
    });
  }, [canvas, draft, drawn, selected, k, checked]);

  async function close() {
    if ((touched.tall || touched.wide) && !(await confirm({ title: 'تسكّر المحرّر بلا حفظ؟', body: 'التغييرات اللي ما انحفظت بتروح.', confirmLabel: 'سكّر', tone: 'danger' }))) return;
    onClose();
  }

  const block = draft?.blocks.find((b) => b.uid === selected) ?? null;
  const spec = block ? BLOCK_INFO[block.type] : null;

  const drop = (uid: string) => {
    const target = draft?.blocks.find((b) => b.uid === uid);
    if (!target) return;
    if (BLOCK_INFO[target.type].required) {
      setMsg({ ok: false, text: `«${BLOCK_INFO[target.type].ar}» ثابتة: شركة الشحن بتشتغل عليها، فما بتنحذف.` });
      return;
    }
    change((blocks) => removed(blocks, uid));
    setSelected(null);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!selected || preview || (e.target as HTMLElement).closest?.('input, textarea, select')) return;
    const step = e.shiftKey ? 20 : 4;
    const arrows: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (arrows[e.key] && !(e.target as HTMLElement).closest?.('[role="radiogroup"]')) {
      e.preventDefault();
      change((blocks) => nudged(blocks, selected, ...arrows[e.key]));
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      drop(selected);
    }
  };

  async function reset() {
    if (!widest) return;
    if (
      touched[orient] &&
      !(await confirm({ title: `ترجع لقالب «${TEMPLATE_AR[template]}»؟`, body: 'القطع بترجع لأماكنها بالقالب، واللي حرّكتو وما حفظتو بيروح.', confirmLabel: 'رجّع' }))
    ) return;
    const from = templateLayout(template, designPaper(orient, device), widest);
    setDrafts((d) => (d ? { ...d, [orient]: { ...d[orient], paper: from.paper, blocks: withIds(from.blocks) } } : d));
    setSelected(null);
    touch(orient, true);
    setMsg(null);
  }

  async function save() {
    if (!draft) return;
    setSaving(true);
    setMsg(null);
    try {
      const d = await apiJson<{ layouts: Loaded['layouts'] }>(`/api/geo/stores/${storeId}/waybill/layout`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ layout: layoutOf(draft.paper, draft.blocks) }),
      });
      const saved = d.layouts[orient];
      setDrafts((all) => (all ? { ...all, [orient]: { ...all[orient], saved: saved ? JSON.stringify(saved) : null } } : all));
      touch(orient, false);
      setMsg({ ok: true, text: `انحفظ التصميم ${ORIENTATION_AR[orient]}. لينطبع: اختار «تصميمي» بالبطاقة واضغط «حفظ».` });
      onSaved();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'تعذّر الحفظ' });
    } finally {
      setSaving(false);
    }
  }

  async function look() {
    if (!draft) return;
    setMsg(null);
    try {
      const res = await apiFetch(`/api/geo/stores/${storeId}/waybill/preview`, {
        method: 'POST',
        quiet: true, // a preview, not a write (A-136)
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hide, logo, design: 'custom', ...draft.paper, layout: layoutOf(draft.paper, draft.blocks) }),
      });
      if (!res.ok) {
        setMsg({ ok: false, text: await saidBy(res, 'تعذّرت المعاينة') });
        return;
      }
      const note = res.headers.get('X-Waybill-Note');
      setPreview({ html: await res.text(), note: note ? decodeURIComponent(note) : null });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'تعذّرت المعاينة' });
    }
  }

  const problem = checked && (!checked.parsed.ok ? checked.parsed.errorAr : checked.tight.length ? problemsAr(checked.tight, draft!.paper) : null);
  const missing = draft
    ? (['items', 'note', 'qr', 'offer', 'storeName', 'courierName', 'ref', 'supportPhone'] as const).filter(
        (t) => !hide.includes(t) && !draft.blocks.some((b) => b.type === t && !b.hidden)
      )
    : [];
  // Whether this device's own paper prints the draft, asked the way the print door asks.
  const here =
    draft && printed && checked?.parsed.ok && orientationOf(device) === orient
      ? pickLayout({ [orient]: checked.parsed.value }, device, printed, show)
      : null;

  return (
    <Modal
      isOpen
      onClose={() => void close()}
      title="صمّم البوليصة بإيدك"
      subtitle="اسحب القطعة لتحرّكها، واسحب من زواياها لتكبّرها. الطلبات اللي بتشوفها هون وهمية."
      maxWidth="6xl"
      footer={
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" onClick={() => void save()} disabled={!draft || Boolean(problem) || saving}>
            {saving ? <RiLoader4Line className="h-4 w-4 animate-spin" /> : <RiSaveLine className="h-4 w-4" />}
            حفظ التصميم
          </Button>
          <Button type="button" variant="secondary" onClick={() => (preview ? setPreview(null) : void look())} disabled={!draft}>
            <RiEyeLine className="h-4 w-4" />
            {preview ? 'رجوع للتصميم' : 'معاينة'}
          </Button>
          <Button type="button" variant="quiet" onClick={() => void close()}>سكّر</Button>
          {msg && <span role="status" className={msg.ok ? 'text-note text-[var(--sys-success)]' : WRONG}>{msg.text}</span>}
        </div>
      }
    >
      {loadError && <p className={WRONG}>{loadError}</p>}
      {!loadError && !draft && <RiLoader4Line className="h-4 w-4 animate-spin" aria-label="جارٍ التحميل" />}
      {draft && drafts && (
        <div className="flex items-start gap-4" onKeyDown={onKeyDown}>
          {/* The controls' column: a width of its own, written here so the stylesheet gains no rule for one screen. */}
          <div className="shrink-0 space-y-4" style={{ width: '18rem' }}>
            <div className="space-y-2">
              <p className={HEADING}>اتجاه الورقة</p>
              <Segmented
                aria-label="اتجاه الورقة"
                options={ORIENTATIONS.map((o) => ({ value: o, label: `${ORIENTATION_AR[o]}${drafts[o].saved ? ' (محفوظ)' : ''}` }))}
                value={orient}
                onChange={(v) => {
                  setOrient(v as Orientation);
                  setSelected(null);
                  setPreview(null);
                  setMsg(null);
                }}
              />
              <p className={MUTED}>
                عم تصمّم على ورقة <b>{draft.paper.width}×{draft.paper.height} مم</b>. المربّع بياخد التصميم الطولي.
              </p>
              {here && ('why' in here ? <p className={WRONG}>على ورق هالجهاز: {here.why.errorAr}</p> : <p className={MUTED}>على ورق هالجهاز ({device.width}×{device.height} مم) بينطبع تصميمك.</p>)}
            </div>

            {block && spec ? (
              <div role="group" aria-label="القطعة المختارة">
              <Card plain padding="sm" className="space-y-3">
                <p className={HEADING}>{spec.ar}</p>
                {spec.required && (
                  <p className={MUTED}>ثابتة: شركة الشحن بتشتغل عليها — بتتحرّك وبتتكبّر، وما بتنحذف ولا بتنخفى ولا بيجي شي فوقها.</p>
                )}
                {SWITCHED[block.type] && hide.includes(SWITCHED[block.type]!) && (
                  <p className={MUTED}>مطفية من «العناصر» بالبطاقة، فما بتنطبع.</p>
                )}
                {spec.size && (
                  <div className="flex items-center gap-2">
                    <span className={MUTED}>حجم الخط</span>
                    <Button type="button" size="sm" variant="secondary" aria-label="صغّر الخط" disabled={(block.size ?? spec.size.start) <= spec.size.min}
                      onClick={() => change((bs) => patched(bs, block.uid, { size: Math.max(spec.size!.min, (block.size ?? spec.size!.start) - 1) }))}>−</Button>
                    <span className="text-sm tabular-nums" data-testid="type-size">{block.size ?? spec.size.start}</span>
                    <Button type="button" size="sm" variant="secondary" aria-label="كبّر الخط" disabled={(block.size ?? spec.size.start) >= spec.size.max}
                      onClick={() => change((bs) => patched(bs, block.uid, { size: Math.min(spec.size!.max, (block.size ?? spec.size!.start) + 1) }))}>+</Button>
                    <span className={MUTED}>أقل شي {spec.size.min}</span>
                  </div>
                )}
                {spec.align && (
                  <Segmented
                    aria-label="المحاذاة"
                    size="sm"
                    options={ALIGNS.map((a) => ({ value: a, label: ALIGN_AR[a] }))}
                    value={block.align ?? 'right'}
                    onChange={(v) => change((bs) => patched(bs, block.uid, { align: v as Align }))}
                  />
                )}
                {block.type === 'text' && (
                  <Textarea
                    aria-label="النص الحر"
                    rows={3}
                    maxLength={FREE_TEXT_MAX}
                    value={block.text ?? ''}
                    onChange={(e) => change((bs) => patched(bs, block.uid, { text: e.target.value }))}
                  />
                )}
                <Checkbox
                  id={`waybill-editor-shown`}
                  label="تنطبع"
                  checked={!block.hidden}
                  disabled={spec.required}
                  onChange={(on) => change((bs) => patched(bs, block.uid, { hidden: !on }))}
                />
                <Button type="button" size="sm" variant="secondary" disabled={spec.required} onClick={() => drop(block.uid)}>شيل القطعة</Button>
                <p className={MUTED}>الأسهم بتحرّكها شوي، ومع زر العالي أكتر.</p>
              </Card>
              </div>
            ) : (
              <p className={MUTED}>اضغط على قطعة لتعدّلها.</p>
            )}

            <div className="space-y-2">
              <p className={HEADING}>قطع البوليصة</p>
              <ul aria-label="قطع البوليصة" className="flex flex-wrap gap-1">
                {draft.blocks.map((b) => (
                  <li key={b.uid}>
                    <Button type="button" size="sm" variant={b.uid === selected ? 'primary' : 'secondary'} aria-pressed={b.uid === selected} onClick={() => setSelected(b.uid)}>
                      {BLOCK_INFO[b.type].required && <RiLockLine className="h-4 w-4" aria-label="ثابتة" />}
                      {BLOCK_INFO[b.type].ar}
                    </Button>
                  </li>
                ))}
              </ul>
              <Select
                aria-label="أضف قطعة"
                value=""
                onChange={(e) => {
                  const got = added(draft.blocks, e.target.value as BlockType);
                  if (!got) {
                    setMsg({ ok: false, text: 'ما في محل فاضي على الورقة: صغّر قطعة أو شيل وحدة.' });
                    return;
                  }
                  change(() => got.blocks);
                  setSelected(got.uid);
                }}
              >
                <option value="">أضف قطعة…</option>
                {addable(draft.blocks).map((t) => (
                  <option key={t} value={t}>{BLOCK_INFO[t].ar}</option>
                ))}
              </Select>
              {missing.length > 0 && (
                <p className={MUTED}>مش بالتصميم، فما رح تنطبع: {missing.map((t) => BLOCK_INFO[t].ar).join('، ')}.</p>
              )}
            </div>

            <div className="space-y-2">
              <p className={HEADING}>ابدأ من قالب</p>
              <Segmented
                aria-label="القالب"
                className="w-full"
                options={TEMPLATES.map((t) => ({ value: t, label: TEMPLATE_AR[t] }))}
                value={template}
                onChange={(v) => setTemplate(v as TemplateName)}
              />
              <Button type="button" size="sm" variant="secondary" className="w-full" onClick={() => void reset()}>رجّع للقالب</Button>
            </div>
          </div>

          <div className="min-w-0 flex-1 space-y-2">
            {problem && <p role="alert" className={WRONG}>{problem}</p>}
            {!problem && !preview && drawn && drawn.tight.length > 0 && (
              <p className={MUTED}>
                هالطلب التجريبي ما بيوسع بـ{drawn.tight.map((t) => `«${BLOCK_INFO[t].ar}»`).join('، ')}: طلب متلو بينطبع بتصميم «أ» كامل.
              </p>
            )}
            {canvasError && <p className={WRONG}>{canvasError}</p>}
            <div className="space-y-2" style={preview ? { display: 'none' } : undefined}>
              <Segmented
                aria-label="الطلب التجريبي"
                size="sm"
                options={SAMPLE_AR.map((label, i) => ({ value: String(i), label }))}
                value={String(sample)}
                onChange={(v) => setSample(Number(v))}
              />
              {/* GrapesJS owns what is inside the inner element; the outer one is the paper's size on screen. Left to
                  right on purpose: the canvas measures from the left edge, and the label inside is right to left. */}
              <div
                dir="ltr"
                className="wbe-shell mx-auto border border-[var(--sys-border)]"
                style={{ width: draft.paper.width * k + 2, height: draft.paper.height * k + 2 }}
              >
                <div ref={host} data-testid="waybill-canvas" style={{ height: '100%' }} />
              </div>
            </div>
            {preview && (
              <>
                {preview.note && <p className={WRONG}>{preview.note}</p>}
                <p className={MUTED}>هاد اللي رح تطبعو الصفحة لطلبات وهمية على {draft.paper.width}×{draft.paper.height} مم.</p>
                <Card plain className="overflow-hidden">
                  {/* No script runs in the frame (an empty sandbox list but same-origin, so the logo loads): the labels
                      are measured from here, as the print page measures itself. */}
                  <iframe
                    title="معاينة تصميمي"
                    sandbox="allow-same-origin"
                    srcDoc={preview.html}
                    onLoad={(e) => void fitWaybillPreview(e.currentTarget.contentDocument)}
                    className="block h-[60vh] w-full"
                  />
                </Card>
              </>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
