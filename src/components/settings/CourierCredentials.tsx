'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { apiJson } from '@/lib/api-client';
import { arDateTime } from '@/lib/format';
import { RiCheckLine, RiCloseCircleLine, RiDeleteBinLine, RiKey2Line, RiLoader4Line, RiPlug2Line, RiShieldCheckLine, RiShieldFlashLine } from '@remixicon/react';
import { useToast } from '@/components/ui/Toast';
import { useConfirm } from '@/components/ui/Confirm';
import { useCan } from '@/hooks/useCan';

/**
 * Where a courier account is entered — and the only place it is.
 *
 * The password goes in and never comes back: the form opens empty even when
 * an account is saved, and the screen is told only that one exists, when it
 * was saved, by whom, and the tail of the login. Showing a stored password
 * back means anyone who reaches this screen has read it.
 */

interface Status {
  providerId: string;
  name: string;
  adapterCode: string;
  apiEnabled: boolean;
  encryptionAvailable: boolean;
  hasCredentials: boolean;
  readable: boolean | null;
  savedAt: string | null;
  savedBy: string | null;
  emailHint: string | null;
  accountCompanyId: number | null;
  senderName: string | null;
  originCityId: number | null;
  /** Bosta: the pickup point the account collects from, when one was named. */
  businessLocationId?: string | null;
}

const BLANK = {
  email: '',
  password: '',
  companyId: '',
  originCityId: '',
  senderName: '',
  senderPhone: '',
  senderBusiness: '',
  originAddress: '',
  baseUrl: '',
  // Bosta's account is a key (and optionally its pickup point), not a login.
  apiKey: '',
  businessLocationId: '',
};

export function CourierCredentials({ providerId }: { providerId: string }) {
  // The account, its test and its removal are «الإعدادات الحسّاسة»; the card opens on «عرض الإعدادات».
  const canManage = useCan('settings.manage');
  const toast = useToast();
  const confirm = useConfirm();
  const [status, setStatus] = useState<Status | null>(null);
  const [testing, setTesting] = useState(false);
  const [test, setTest] = useState<{ ok: boolean; message: string } | null>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ ...BLANK });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setStatus(await apiJson<Status>(`/api/delivery-providers/${providerId}/credentials`));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر قراءة حالة الحساب');
    }
  }, [providerId]);

  useEffect(() => { void load(); }, [load]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const onBostaNow = (status?.adapterCode ?? '').trim().toUpperCase() === 'BOSTA';
      const { apiKey, businessLocationId, ...login } = form;
      await apiJson(`/api/delivery-providers/${providerId}/credentials`, {
        method: 'PUT',
        // Each platform is sent only its own fields.
        body: JSON.stringify(onBostaNow ? { apiKey, businessLocationId, baseUrl: form.baseUrl } : login),
      });
      // The password leaves this browser's memory the moment it is saved.
      setForm({ ...BLANK });
      setOpen(false);
      setDone('حُفظ الحساب مشفَّراً');
      await load();
    } catch (e) {
      toast.failed(e instanceof Error ? e.message : 'تعذر الحفظ');
    } finally {
      setSaving(false);
    }
  }

  async function clear() {
    // What is deleted cannot be read back — the password goes in and never comes out (see the note at the top) — so it cannot be
    // restored either: somebody has to type the account again. Asked first.
    const ok = await confirm({
      title: `حذف حساب «${status?.name ?? 'شركة الشحن'}»؟`,
      body: 'تعود الشركة يدويّة: لا بوالص ولا تتبّع تلقائي إلى أن تُدخل الحساب من جديد. الحساب المحذوف لا يُسترجَع.',
      tone: 'danger',
    });
    if (!ok) return;
    setSaving(true);
    try {
      await apiJson(`/api/delivery-providers/${providerId}/credentials`, { method: 'DELETE' });
      setDone('حُذف الحساب — الشركة تعود يدوية');
      await load();
    } catch (e) {
      toast.failed(e instanceof Error ? e.message : 'تعذر الحذف');
    } finally {
      setSaving(false);
    }
  }

  const runTest = async () => {
    setTesting(true);
    setTest(null);
    try {
      const d = await apiJson<{ ok: boolean; message: string }>(
        `/api/delivery-providers/${providerId}/credentials/test`,
        { method: 'POST' }
      );
      setTest(d);
    } catch (e) {
      setTest({ ok: false, message: e instanceof Error ? e.message : 'تعذّر الفحص' });
    } finally {
      setTesting(false);
    }
  };

  if (!status) {
    return (
      <p className="flex items-center gap-2 text-note text-[var(--sys-muted-foreground)]">
        <RiLoader4Line className="h-4 w-4 animate-spin" /> جارٍ القراءة…
      </p>
    );
  }

  // A LogesTechs account must say where parcels are collected from (see the box below).
  const originRequired = (status.adapterCode ?? '').trim().toUpperCase() === 'LOGESTECHS';
  const onBosta = (status.adapterCode ?? '').trim().toUpperCase() === 'BOSTA';

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-note font-bold text-[var(--sys-heading)]">
            <RiKey2Line className="h-4 w-4 text-[var(--sys-primary)]" />
            حساب {status.name} على {status.adapterCode}
          </p>
          {status.hasCredentials ? (
            <p className="mt-0.5 text-note text-[var(--sys-muted-foreground)]">
              محفوظ ومشفَّر
              {status.emailHint && <> · {onBosta ? 'المفتاح' : 'الدخول'} <span dir="ltr">{status.emailHint}</span></>}
              {status.businessLocationId && <> · نقطة الاستلام <span dir="ltr">{status.businessLocationId}</span></>}
              {status.accountCompanyId !== null && <> · رقم الشركة {status.accountCompanyId}</>}
              {status.savedAt && <> · {arDateTime(status.savedAt)}</>}
              {status.savedBy && <> · {status.savedBy}</>}
            </p>
          ) : (
            <p className="mt-0.5 text-note text-[var(--sys-muted-foreground)]">
              لا حساب محفوظ — الشحنات تُنشأ يدوياً حتى تُدخله.
            </p>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {/* "Saved" is not "works". A typo sits there looking fine until the
              first real batch fails with the parcels already packed. */}
          {canManage && status.hasCredentials && (
            <Button type="button" size="sm" variant="secondary" onClick={() => { void runTest(); }} disabled={testing}>
              {testing ? <RiLoader4Line className="h-4 w-4 animate-spin" /> : <RiPlug2Line className="h-4 w-4" />}
              اختبر الاتصال
            </Button>
          )}
          {canManage && (
          <Button type="button" size="sm" variant="secondary" onClick={() => setOpen(true)} disabled={!status.encryptionAvailable}>
            <RiKey2Line className="h-4 w-4" /> {status.hasCredentials ? 'تغيير الحساب' : 'إدخال الحساب'}
          </Button>
          )}
          {canManage && status.hasCredentials && (
            <IconButton
              label="حذف الحساب"
              type="button"
              size="sm"
              onClick={() => { void clear(); }}
              disabled={saving}
            >
              <RiDeleteBinLine className="h-4 w-4 text-[var(--sys-destructive)]" />
            </IconButton>
          )}
        </div>
      </div>

      {test && (
        <p
          className={`flex items-start gap-1.5 rounded-lg px-2.5 py-2 text-note ${
            test.ok
              ? 'bg-[var(--sys-success-soft)] text-[var(--sys-success)] border border-[var(--sys-success-soft)]'
              : 'bg-[var(--sys-destructive-soft)] text-[var(--sys-destructive)] border border-[var(--sys-destructive-border)]'
          }`}
        >
          {test.ok ? (
            <RiCheckLine className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <RiCloseCircleLine className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          {test.message}
        </p>
      )}

      {!status.encryptionAvailable && (
        <p className="flex items-start gap-2 rounded-lg border border-[var(--sys-warning)] bg-[var(--sys-warning-soft)] p-2.5 text-note leading-relaxed text-[var(--sys-warning)]">
          <RiShieldFlashLine className="mt-0.5 h-4 w-4 shrink-0" />
          مفتاح التشفير غير مُهيّأ على الخادم. أضف <code dir="ltr">APP_ENCRYPTION_KEY</code> إلى
          ملف <code dir="ltr">.env</code> ثم أعد التشغيل — كلمة المرور لن تُحفظ بلا تشفير.
        </p>
      )}

      {status.hasCredentials && status.readable === false && (
        <p className="flex items-start gap-2 rounded-lg border border-[var(--sys-destructive-border)] bg-[var(--sys-destructive-soft)] p-2.5 text-note leading-relaxed text-[var(--sys-destructive)]">
          <RiShieldFlashLine className="mt-0.5 h-4 w-4 shrink-0" />
          الحساب محفوظ لكن لا يمكن فكّ تشفيره — غالباً تغيّر مفتاح التشفير. الشحنات
          تُنشأ يدوياً حتى تُدخله من جديد.
        </p>
      )}

      {/* Only what is KNOWN: the account is saved and can be read back. Whether the courier accepts it is what the
          test above answers; this line never asked them, so it never says «سليم» or «تُنشأ آلياً». */}
      {status.hasCredentials && status.readable && !test && (
        <p className="flex items-center gap-2 text-note text-[var(--sys-muted-foreground)]">
          <RiShieldCheckLine className="h-4 w-4" /> الحساب محفوظ ومشفّر — لم يُفحص مع الشركة بعد.
        </p>
      )}

      {done && <p className="flex items-center gap-1.5 text-note text-[var(--sys-success)]"><RiCheckLine className="h-4 w-4" />{done}</p>}
      {error && !open && <p className="text-note text-[var(--sys-destructive)]">{error}</p>}

      <Modal
        isOpen={open}
        onClose={() => { setOpen(false); setForm({ ...BLANK }); setError(null); }}
        title={`حساب ${status.name}`}
        subtitle="يُحفظ مشفَّراً على الخادم، ولا يُعرض مرة أخرى بعد الحفظ"
      >
        <form onSubmit={save} className="space-y-3">
          {onBosta ? (
            <div className="space-y-3">
              {/* The key is a secret like a password: typed here, encrypted on the server, never shown again. */}
              <Input
                label="مفتاح API من لوحة Bosta *"
                type="password"
                dir="ltr"
                autoComplete="new-password"
                value={form.apiKey}
                onChange={(e) => setForm({ ...form, apiKey: e.target.value })}
                required
                minLength={10}
              />
              <Input
                label="رقم نقطة الاستلام (اتركه فارغاً للنقطة الافتراضية)"
                dir="ltr"
                value={form.businessLocationId}
                onChange={(e) => setForm({ ...form, businessLocationId: e.target.value })}
              />
              <p className="rounded-lg bg-[var(--sys-surface)] p-2.5 text-note leading-relaxed text-[var(--sys-muted-foreground)]">
                المفتاح من لوحة Bosta: الإعدادات ← API Integration ← Create API key. اختار «Full Access» حتى يقدر
                النظام يلغي شحنة عندهم؛ «Read/Write» بتنشئ وبتتابع بس ما بتلغي. المفتاح بيتشفّر قبل ما ينكتب، وما بيرجع
                يبيّن — لتغييره بتدخله من جديد.
              </p>
            </div>
          ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="البريد / اسم المستخدم *"
              dir="ltr"
              autoComplete="off"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              required
            />
            <Input
              label="كلمة المرور *"
              type="password"
              dir="ltr"
              autoComplete="new-password"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              required
            />
            <Input
              label="رقم الشركة لديهم (Company ID) *"
              type="number"
              dir="ltr"
              value={form.companyId}
              onChange={(e) => setForm({ ...form, companyId: e.target.value })}
              required
            />
            <Input
              label="رقم مدينة الانطلاق *"
              type="number"
              dir="ltr"
              value={form.originCityId}
              onChange={(e) => setForm({ ...form, originCityId: e.target.value })}
              required
            />
            <Input
              label="اسم المُرسِل *"
              value={form.senderName}
              onChange={(e) => setForm({ ...form, senderName: e.target.value })}
              required
            />
            <Input
              label="هاتف المُرسِل *"
              dir="ltr"
              value={form.senderPhone}
              onChange={(e) => setForm({ ...form, senderPhone: e.target.value })}
              required
            />
            <Input
              label="اسم النشاط"
              value={form.senderBusiness}
              onChange={(e) => setForm({ ...form, senderBusiness: e.target.value })}
            />
            {/* Required on LogesTechs: their server refuses every parcel with no address to collect from (2/11, a
                batch of 131 came back «فشل 131»). The server refuses a blank one too; this says so before the press. */}
            <Input
              label={originRequired ? 'عنوان الانطلاق *' : 'عنوان الانطلاق'}
              value={form.originAddress}
              onChange={(e) => setForm({ ...form, originAddress: e.target.value })}
              required={originRequired}
              pattern={originRequired ? '.*\\S.*' : undefined}
              title={originRequired ? 'عنوان الانطلاق مطلوب — الشركة بترفض كل طرد بدونه' : undefined}
            />
          </div>
          )}

          <Input
            label="رابط الـAPI (اتركه فارغاً للافتراضي)"
            dir="ltr"
            placeholder="https://…"
            value={form.baseUrl}
            onChange={(e) => setForm({ ...form, baseUrl: e.target.value })}
          />

          {!onBosta && (
          <p className="rounded-lg bg-[var(--sys-surface)] p-2.5 text-note leading-relaxed text-[var(--sys-muted-foreground)]">
            الحقول المطلوبة هي ما تطلبه الشركة على كل شحنة — بدون أيٍّ منها تُرفض
            الشحنة عندهم لا عندنا. كلمة المرور تُشفَّر قبل أن تُكتب، ولا يُعيدها أي
            طلب بعد ذلك: لتغييرها تُدخلها من جديد.
          </p>
          )}

          {error && <p className="text-note text-[var(--sys-destructive)]">{error}</p>}

          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="secondary" onClick={() => { setOpen(false); setForm({ ...BLANK }); }}>
              إلغاء
            </Button>
            <Button type="submit" loading={saving}>
              <RiShieldCheckLine className="h-4 w-4" /> احفظ مشفَّراً
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
