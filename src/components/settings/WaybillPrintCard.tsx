'use client';

import React, { useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import { RiLoader4Line, RiPencilLine, RiPrinterLine } from '@remixicon/react';
import { apiFetch, apiJson, saidBy } from '@/lib/api-client';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Checkbox } from '@/components/ui/Checkbox';
import { Segmented } from '@/components/ui/Segmented';
import { useLabelSize } from '@/components/labels/LabelSize';
import { isTinyPaper } from '@/lib/labels';
import { fitWaybillPreview } from '@/lib/waybill-fit';
import { StoreBrandField } from './StoreBrandField';

/** The editor and the library under it are fetched only when «صمّم بإيدك» is pressed. */
const WaybillEditor = dynamic(() => import('./waybill-editor/WaybillEditor').then((m) => m.WaybillEditor), {
  ssr: false,
  loading: () => <RiLoader4Line className="h-4 w-4 animate-spin" aria-label="جارٍ فتح المحرّر" />,
});

/**
 * «البوليصة المطبوعة» — WHAT THIS STORE'S WAYBILL SHOWS (25/11, F15).
 *
 * The owner: «أضيف شعار للفاتورة … وأتحكم بعناصر الفاتورة شو اللي رح ينعرض». The waybill IS the document an order
 * prints here; this card tells its one renderer which logo to draw and which parts to leave off, per store. Beside it,
 * the preview is that renderer's own page for a made-up order, on the paper this device prints on — what is seen is
 * what prints. The parts the courier works from are drawn ticked and locked, with the reason (the door refuses them too).
 * Until «حفظ» nothing changes; with nothing saved the waybill is today's, byte for byte.
 *
 * «التصميم» (27/11) picks the current waybill or one of the ready designs; the offer ticket's tick box appears with them,
 * since only they draw it. Each product's drawing and unit word are chosen on the product's own page.
 *
 * «صمّم بإيدك» opens the editor of the store's own layouts. Once one is saved the picker lists «تصميمي»; where the paper
 * of this device does not print it, the preview is «التصميم الأساسي» and the server's own sentence says why.
 */

type LogoChoice = 'store' | 'own' | 'none';
type DesignChoice = 'classic' | 'a' | 'b' | 'custom';
interface Element { key: string; ar: string; locked: boolean }
/** What is sent and what is saved. No `design` is the current waybill. */
interface Choice { hide: string[]; logo: LogoChoice; design?: DesignChoice }
interface Loaded {
  settings: Choice;
  ownLogo: string | null;
  storeLogo: string | null;
  elements: Element[];
  /** The parts only the new designs draw. */
  designElements?: Element[];
  designs?: { value: DesignChoice; ar: string }[];
  lockedReason: string;
}

const choiceOf = (hide: string[], logo: LogoChoice, design: DesignChoice): Choice => ({
  hide,
  logo,
  ...(design === 'classic' ? {} : { design }),
});

const LOGO_OPTIONS = [
  { value: 'store', label: 'شعار المتجر' },
  { value: 'own', label: 'شعار خاص' },
  { value: 'none', label: 'بلا شعار' },
];

export function WaybillPrintCard({ storeId, mayManage }: { storeId: string; mayManage: boolean }) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [hide, setHide] = useState<string[]>([]);
  const [logo, setLogo] = useState<LogoChoice>('store');
  const [design, setDesign] = useState<DesignChoice>('classic');
  const [ownLogo, setOwnLogo] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewNote, setPreviewNote] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  /** Counts the layouts saved while the card is open, so the preview is asked again. */
  const [layoutSaves, setLayoutSaves] = useState(0);
  const { dims } = useLabelSize();
  // By value: `dims` is a new object on every render, and the preview must not ask again for the same paper.
  const { width, height, sheetWidth, sheetHeight } = dims;

  useEffect(() => {
    let alive = true;
    apiJson<Loaded>(`/api/geo/stores/${storeId}/waybill`)
      .then((d) => {
        if (!alive) return;
        setLoaded(d);
        setHide(d.settings.hide);
        setLogo(d.settings.logo);
        setDesign(d.settings.design ?? 'classic');
        setOwnLogo(d.ownLogo);
      })
      .catch((e) => alive && setLoadError(e instanceof Error ? e.message : 'تعذّر التحميل'));
    return () => {
      alive = false;
    };
  }, [storeId]);

  // The live preview: the draft, drawn by the print page's own renderer, a moment after the last change.
  useEffect(() => {
    if (!loaded) return;
    let alive = true;
    const timer = setTimeout(async () => {
      try {
        const res = await apiFetch(`/api/geo/stores/${storeId}/waybill/preview`, {
          method: 'POST',
          quiet: true, // a preview, not a write (A-136)
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...choiceOf(hide, logo, design), width, height, sheetWidth, sheetHeight }),
        });
        if (!alive) return;
        if (!res.ok) {
          setPreviewError(await saidBy(res, 'تعذّرت المعاينة'));
          return;
        }
        setPreviewError(null);
        const note = res.headers.get('X-Waybill-Note');
        setPreviewNote(note ? decodeURIComponent(note) : null);
        setPreview(await res.text());
      } catch (e) {
        if (alive) setPreviewError(e instanceof Error ? e.message : 'تعذّرت المعاينة');
      }
    }, 300);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [loaded, storeId, hide, logo, design, ownLogo, width, height, sheetWidth, sheetHeight, layoutSaves]);

  /** After the editor saved a layout: the choices are asked again, and what is being edited here stays as it is. */
  async function layoutSaved() {
    try {
      const d = await apiJson<Loaded>(`/api/geo/stores/${storeId}/waybill`);
      setLoaded((cur) => (cur ? { ...cur, designs: d.designs } : cur));
      setLayoutSaves((n) => n + 1);
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'تعذّر التحميل' });
    }
  }

  if (loadError) return <Card padding="md"><p className="text-note text-[var(--sys-destructive)]">{loadError}</p></Card>;
  if (!loaded) return <Card padding="md"><RiLoader4Line className="h-4 w-4 animate-spin" aria-label="جارٍ التحميل" /></Card>;

  const savedDesign = loaded.settings.design ?? 'classic';
  const changed = logo !== loaded.settings.logo || design !== savedDesign || hide.join(',') !== loaded.settings.hide.join(',');
  const isDefault = logo === 'store' && design === 'classic' && hide.length === 0;
  const elements = design === 'classic' ? loaded.elements : [...loaded.elements, ...(loaded.designElements ?? [])];
  const toggle = (key: string, shown: boolean) =>
    setHide((cur) => (shown ? cur.filter((k) => k !== key) : [...cur, key]));

  async function save(next: Choice) {
    setSaving(true);
    setMsg(null);
    try {
      const d = await apiJson<{ settings: Choice }>(`/api/geo/stores/${storeId}/waybill`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(next),
      });
      setLoaded((cur) => (cur ? { ...cur, settings: d.settings } : cur));
      setHide(d.settings.hide);
      setLogo(d.settings.logo);
      setDesign(d.settings.design ?? 'classic');
      setMsg({ ok: true, text: 'تم الحفظ — البوالص اللي بتنطبع من هلق بتطلع هيك' });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'تعذّر الحفظ' });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card padding="md" className="space-y-4">
      <div>
        <p className="flex items-center gap-1.5 text-sm font-bold text-[var(--sys-heading)]">
          <RiPrinterLine className="h-4 w-4 text-[var(--sys-primary)]" />
          البوليصة المطبوعة
        </p>
        <p className="mt-0.5 text-note leading-relaxed text-[var(--sys-muted-foreground)]">
          شو بينطبع على بوليصة هالمتجر (الطباعة وحفظ PDF). ملف الإكسل لشركة الشحن ما بيتغيّر.
        </p>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <div className="space-y-3">
          {loaded.designs && (
            <div className="space-y-2 border-b border-[var(--sys-border)] pb-3">
              <p className="text-note font-semibold text-[var(--sys-heading)]">التصميم</p>
              <Segmented
                aria-label="تصميم البوليصة"
                options={loaded.designs.map((d) => ({ value: d.value, label: d.ar }))}
                value={design}
                onChange={(v) => setDesign(v as DesignChoice)}
                disabled={!mayManage}
              />
              {mayManage && (
                <div className="flex flex-wrap items-center gap-2">
                  <Button type="button" variant="secondary" onClick={() => setEditing(true)}>
                    <RiPencilLine className="h-4 w-4" />
                    صمّم بإيدك
                  </Button>
                  <span className="text-note text-[var(--sys-muted-foreground)]">اسحب القطع وحطّها وين ما بدك، وبينضاف خيار «تصميمي».</span>
                </div>
              )}
              {design !== 'classic' && (
                <p className="text-note leading-relaxed text-[var(--sys-muted-foreground)]">
                  عدد القطع كبير وواضح للمغلّف، وإذا ما وسعت الورقة كل المنتجات بتطلع ورقة تانية لنفس الطلب. شكل القطعة
                  وكلمتها (عبوة، قطّارة، زوج…) بينختاروا من صفحة كل منتج.
                </p>
              )}
            </div>
          )}

          <div className="space-y-2">
            <p className="text-note font-semibold text-[var(--sys-heading)]">الشعار</p>
            <Segmented
              aria-label="شعار البوليصة"
              options={LOGO_OPTIONS.map((o) => (o.value === 'own' && !ownLogo ? { ...o, disabled: true } : o))}
              value={logo}
              onChange={(v) => setLogo(v as LogoChoice)}
              disabled={!mayManage}
            />
            {logo === 'store' && !loaded.storeLogo && (
              <p className="text-note text-[var(--sys-muted-foreground)]">المتجر ما إلو شعار لسا — ارفعو من «هوية المتجر» فوق.</p>
            )}
            {mayManage && (
              <StoreBrandField
                storeId={storeId}
                kind="waybillLogo"
                value={ownLogo}
                onChange={(v) => {
                  setOwnLogo(v);
                  // The upload picks it; the removal falls back to the store's logo — as the door stored it.
                  setLogo(v ? 'own' : logo === 'own' ? 'store' : logo);
                  setLoaded((cur) => (cur ? { ...cur, settings: { ...cur.settings, logo: v ? 'own' : cur.settings.logo === 'own' ? 'store' : cur.settings.logo } } : cur));
                }}
              />
            )}
          </div>

          <div className="space-y-2 border-t border-[var(--sys-border)] pt-3">
            <p className="text-note font-semibold text-[var(--sys-heading)]">العناصر</p>
            {elements.map((e) => (
              <Checkbox
                key={e.key}
                id={`waybill-${storeId}-${e.key}`}
                checked={e.locked || !hide.includes(e.key)}
                onChange={(shown) => toggle(e.key, shown)}
                disabled={e.locked || !mayManage}
                label={e.ar}
                hint={e.locked ? loaded.lockedReason : undefined}
              />
            ))}
          </div>

          {mayManage && (
            <div className="flex items-center gap-2">
              <Button type="button" onClick={() => void save(choiceOf(hide, logo, design))} disabled={!changed || saving}>
                {saving && <RiLoader4Line className="h-4 w-4 animate-spin" />}
                حفظ
              </Button>
              <Button type="button" variant="secondary" onClick={() => void save({ hide: [], logo: 'store' })} disabled={saving || (isDefault && !changed && loaded.settings.logo === 'store')}>
                رجّع متل الأول
              </Button>
              {msg && <span className={`text-note ${msg.ok ? 'text-[var(--sys-success)]' : 'text-[var(--sys-destructive)]'}`}>{msg.text}</span>}
            </div>
          )}
        </div>

        <div className="space-y-2">
          <p className="text-note font-semibold text-[var(--sys-heading)]">
            معاينة — {dims.width}×{dims.height} مم (مقاس الطباعة على هالجهاز)
          </p>
          {previewNote && <p role="status" className="text-note leading-relaxed text-[var(--sys-destructive)]">{previewNote}</p>}
          {(design === 'a' || design === 'b') && isTinyPaper(width, height) && (
            <p className="text-note leading-relaxed text-[var(--sys-muted-foreground)]">
              هالمقاس صغير (أقل من 70 مم)، فبينطبع عليه «التصميم الأساسي»؛ التصميم المختار بيطلع من 70×70 مم وطالع.
            </p>
          )}
          {previewError && <p className="text-note text-[var(--sys-destructive)]">{previewError}</p>}
          {preview && (
            // No script runs in the frame (an empty sandbox list but same-origin, so the logo loads with the session):
            // «تصميمي» is measured from here, as the print page measures itself.
            <Card plain className="overflow-hidden">
              <iframe
                title="معاينة البوليصة"
                sandbox="allow-same-origin"
                srcDoc={preview}
                onLoad={(e) => void fitWaybillPreview(e.currentTarget.contentDocument)}
                className="block h-[60vh] w-full"
              />
            </Card>
          )}
        </div>
      </div>

      {editing && (
        <WaybillEditor
          storeId={storeId}
          hide={hide}
          logo={logo}
          device={{ width, height }}
          onClose={() => setEditing(false)}
          onSaved={() => void layoutSaved()}
        />
      )}
    </Card>
  );
}
