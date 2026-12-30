import { useCallback, useEffect, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Check,
  Copy,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import type { MaterialRecord, StudentRecord } from '../types';
import { createStudent, updateStudent } from '../lib/store';
import { copyToClipboard, formatPersianDate } from '../lib/formatters';
import {
  clearSyncInbox,
  fetchSyncInbox,
  fetchSyncStatus,
  getAutoSyncEnabled,
  pushSnapshotToDaftarKelas,
  setAutoSyncEnabled,
  type InboundStudentItem,
  type SyncStatusResponse,
} from '../lib/syncClient';

interface SyncViewProps {
  students: StudentRecord[];
  materials: MaterialRecord[];
  onRefreshData: () => Promise<void>;
}

export function SyncView({ students, materials, onRefreshData }: SyncViewProps) {
  const [status, setStatus] = useState<SyncStatusResponse | null>(null);
  const [inboxStudents, setInboxStudents] = useState<InboundStudentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [checkingPeer, setCheckingPeer] = useState(false);
  const [sending, setSending] = useState(false);
  const [importing, setImporting] = useState(false);
  const [autoSync, setAutoSync] = useState<boolean>(() => getAutoSyncEnabled());
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [copiedWebhook, setCopiedWebhook] = useState(false);

  const webhookUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/api/sync/push` : '/api/sync/push';

  const loadAll = useCallback(async (checkPeer = false) => {
    if (checkPeer) setCheckingPeer(true);
    else setLoading(true);
    try {
      const [st, inbox] = await Promise.all([fetchSyncStatus(checkPeer), fetchSyncInbox()]);
      setStatus(st);
      setInboxStudents(inbox.students || []);
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'خطا در خواندن وضعیت اتصال.',
      });
    } finally {
      setLoading(false);
      setCheckingPeer(false);
    }
  }, []);

  useEffect(() => {
    loadAll(false);
  }, [loadAll]);

  const handleToggleAutoSync = () => {
    const next = !autoSync;
    setAutoSync(next);
    setAutoSyncEnabled(next);
    setFeedback({
      kind: 'success',
      text: next
        ? 'همگام‌سازی خودکار فعال شد؛ از این پس پس از هر ذخیره، تغییرات به دفتر کلاس ارسال می‌شود.'
        : 'همگام‌سازی خودکار غیرفعال شد.',
    });
  };

  const handleSendNow = async () => {
    setSending(true);
    setFeedback(null);
    try {
      const res = await pushSnapshotToDaftarKelas(students, materials);
      if (!res.ok) {
        setFeedback({ kind: 'error', text: res.error || 'ارسال انجام نشد.' });
      } else {
        const c = res.counts;
        setFeedback({
          kind: 'success',
          text: c
            ? `با موفقیت به دفتر کلاس ارسال شد (${c.students} شاگرد · ${c.grades} نمره · ${c.sessions} طرح درس · ${c.handouts} جزوه/دیالوگ).`
            : 'با موفقیت به دفتر کلاس ارسال شد.',
        });
      }
      await loadAll(false);
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'خطا در ارسال به دفتر کلاس.',
      });
    } finally {
      setSending(false);
    }
  };

  const handleImportInbox = async () => {
    if (inboxStudents.length === 0) return;
    setImporting(true);
    setFeedback(null);
    try {
      let created = 0;
      let updated = 0;
      for (const incoming of inboxStudents) {
        const existingMatch = students.find(
          (s) => s.name.trim().toLowerCase() === incoming.name.trim().toLowerCase()
        );
        if (existingMatch) {
          await updateStudent(existingMatch.id, {
            name: incoming.name,
            cefrLevel: incoming.level,
            goal: existingMatch.goal || incoming.goal || '',
            notes: existingMatch.notes || '',
          });
          updated += 1;
        } else {
          await createStudent({
            name: incoming.name,
            cefrLevel: incoming.level,
            goal: incoming.goal || 'واردشده از دفتر کلاس',
            notes: `شناسه دفتر کلاس: ${incoming.id}`,
          });
          created += 1;
        }
      }
      await clearSyncInbox();
      await onRefreshData();
      await loadAll(false);
      setFeedback({
        kind: 'success',
        text: `همگام‌سازی ورودی انجام شد (${created} شاگرد جدید · ${updated} به‌روزرسانی).`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'خطا در ثبت شاگردان ورودی.',
      });
    } finally {
      setImporting(false);
    }
  };

  const handleCopyWebhook = async () => {
    const ok = await copyToClipboard(webhookUrl);
    if (ok) {
      setCopiedWebhook(true);
      setTimeout(() => setCopiedWebhook(false), 1800);
    }
  };

  const fmtIso = (iso: string | null) => {
    if (!iso) return 'هنوز انجام نشده';
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '—' : formatPersianDate(d);
  };

  const countGrades = materials.filter((m) => m.kind === 'grading').length;
  const countLessons = materials.filter((m) => m.kind === 'lesson_plan').length;
  const countHandouts = materials.filter(
    (m) => m.kind === 'worksheet' || m.kind === 'dialogue_deck'
  ).length;

  return (
    <div className="space-y-6">
      {/* Header Summary */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">همگام‌سازی با اپ «دفتر کلاس»</h2>
          <p className="text-sm text-slate-600 mt-1 leading-relaxed">
            اتصال دوطرفه و امضادار (HMAC-SHA256، سازگار با قالب <span className="font-mono text-xs">v15</span>) بین میزکار اسپانیایی و اپ مدیریت آموزشگاه شما.
          </p>
        </div>
        <button
          type="button"
          onClick={() => loadAll(true)}
          disabled={checkingPeer || loading}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 transition-colors w-fit whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${checkingPeer ? 'animate-spin' : ''}`} />
          <span>{checkingPeer ? 'در حال بررسی...' : 'بررسی اتصال'}</span>
        </button>
      </div>

      {feedback && (
        <div
          className={`text-sm rounded-lg px-4 py-3 border ${
            feedback.kind === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Connection Status & Secret Readiness */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-slate-900">وضعیت تنظیمات اتصال</h3>
            <p className="text-xs text-slate-500">
              مقادیر محرمانه فقط در بخش <span className="font-mono">Settings &gt; Secrets</span> سرور نگهداری می‌شوند.
            </p>
          </div>
          {status?.configured ? (
            <span className="text-xs font-medium text-emerald-700">آماده همگام‌سازی · {status.baseUrlHost}</span>
          ) : (
            <span className="text-xs font-medium text-amber-800">نیازمند تنظیم متغیرها در Secrets</span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t border-slate-100 text-sm">
          <div>
            <p className="text-xs text-slate-500 mb-1">آدرس دفتر کلاس (DK_BASE_URL)</p>
            <p className="font-medium text-slate-900 font-mono text-xs truncate" dir="ltr">
              {status?.baseUrlConfigured ? status.baseUrlHost : 'تعریف نشده'}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 mb-1">کلید امضای مشترک (DK_SYNC_SECRET)</p>
            <p className="font-medium text-slate-900 text-xs">
              {status?.secretConfigured ? 'تنظیم شده (حداقل ۸ نویسه)' : 'تعریف نشده'}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 mb-1">آخرین ارسال موفق</p>
            <p className="font-medium text-slate-900 text-xs tabular-nums">
              {fmtIso(status?.lastOutboundAt || null)}
              {status?.lastOutboundStatus ? ` · HTTP ${status.lastOutboundStatus}` : ''}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 mb-1">آخرین دریافت از دفتر کلاس</p>
            <p className="font-medium text-slate-900 text-xs tabular-nums">
              {fmtIso(status?.lastInboundAt || null)}
            </p>
          </div>
        </div>

        {status?.peerStatus && (
          <p className="text-xs text-slate-600 pt-2 border-t border-slate-100">
            نتیجه تست مسیر <span className="font-mono">/api/ping</span> دفتر کلاس:{' '}
            {status.peerStatus.reachable
              ? `در دسترس (HTTP ${status.peerStatus.httpStatus})`
              : status.peerStatus.error || 'پاسخی دریافت نشد'}
          </p>
        )}

        {!status?.configured && !loading && (
          <div className="bg-slate-50 rounded-lg p-4 text-xs text-slate-700 leading-[1.9] space-y-1">
            <p className="font-semibold text-slate-900">برای فعال‌سازی اتصال، این دو مورد را در پنل Settings &gt; Secrets اضافه کنید:</p>
            <p>
              <span className="font-mono text-slate-900">DK_BASE_URL</span> — آدرس زنده اپ دفتر کلاس (مثلاً{' '}
              <span className="font-mono" dir="ltr">https://your-daftar-kelas-url</span>)
            </p>
            <p>
              <span className="font-mono text-slate-900">DK_SYNC_SECRET</span> — دقیقاً همان کلید امضایی که در متغیر{' '}
              <span className="font-mono">DK_SYNC_SECRET</span> اپ دفتر کلاس قرار داده‌اید
            </p>
            {status?.baseUrlIssue === 'blocked-host' && (
              <p className="text-red-700 pt-1">
                آدرس محلی (localhost یا IP خصوصی) مجاز نیست؛ از آدرس عمومی HTTPS دفتر کلاس استفاده کنید.
              </p>
            )}
          </div>
        )}
      </section>

      {/* Two-way Sync Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        {/* Outbound Push */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-6">
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-slate-900">
              <ArrowUpFromLine className="w-4 h-4 text-[#1D4ED8]" />
              <h3 className="text-base font-semibold">ارسال به دفتر کلاس (فاز ۱ و ۲)</h3>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              اطلاعات فعلی شما به‌صورت یک اسنپ‌شات امضادار به مسیر <span className="font-mono text-xs">/api/sync/push</span> دفتر کلاس ارسال و ادغام (upsert) می‌شود.
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-100 text-xs tabular-nums">
              <div>
                <span className="text-slate-500 block">شاگردان</span>
                <span className="text-base font-semibold font-mono text-slate-900">{students.length}</span>
              </div>
              <div>
                <span className="text-slate-500 block">نمرات / تکلیف</span>
                <span className="text-base font-semibold font-mono text-slate-900">{countGrades}</span>
              </div>
              <div>
                <span className="text-slate-500 block">طرح درس</span>
                <span className="text-base font-semibold font-mono text-slate-900">{countLessons}</span>
              </div>
              <div>
                <span className="text-slate-500 block">تمرین / دیالوگ</span>
                <span className="text-base font-semibold font-mono text-slate-900">{countHandouts}</span>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <label className="flex items-center justify-between gap-4 py-3 border-t border-slate-100 cursor-pointer select-none">
              <div>
                <p className="text-sm font-medium text-slate-900">همگام‌سازی خودکار هنگام ذخیره</p>
                <p className="text-xs text-slate-500 mt-0.5">
                  بعد از ذخیره هر طرح درس، تمرین، دیالوگ یا نمره، خودکار ارسال شود.
                </p>
              </div>
              <input
                type="checkbox"
                checked={autoSync}
                onChange={handleToggleAutoSync}
                className="w-4 h-4 accent-[#1D4ED8] rounded shrink-0"
              />
            </label>

            <button
              type="button"
              onClick={handleSendNow}
              disabled={sending || !status?.configured}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-5 text-sm font-semibold text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] disabled:opacity-50 transition-colors cursor-pointer"
            >
              {sending ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>در حال ارسال امضادار...</span>
                </>
              ) : (
                <span>همگام‌سازیِ الان</span>
              )}
            </button>
          </div>
        </section>

        {/* Inbound Inbox */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-6">
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-slate-900">
              <ArrowDownToLine className="w-4 h-4 text-[#1D4ED8]" />
              <h3 className="text-base font-semibold">دریافت شاگردان از دفتر کلاس</h3>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              وقتی دفتر کلاس یک درخواست امضادار به آدرس همتای این برنامه بفرستد، لیست شاگردان ورودی اینجا آماده افزودن به کتابخانه شما می‌شود.
            </p>

            <div className="space-y-2 pt-2 border-t border-slate-100">
              <span className="text-xs text-slate-500 block">آدرس همتای این برنامه (Webhook URL)</span>
              <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                <span className="font-mono text-xs text-slate-800 truncate flex-1" dir="ltr">
                  {webhookUrl}
                </span>
                <button
                  type="button"
                  onClick={handleCopyWebhook}
                  className="text-slate-500 hover:text-[#1D4ED8] shrink-0 cursor-pointer"
                  title="کپی آدرس"
                >
                  {copiedWebhook ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                </button>
              </div>
              <p className="text-xs text-slate-500">
                هدرهای موردنیاز: <span className="font-mono">x-sync-timestamp</span> ·{' '}
                <span className="font-mono">x-sync-nonce</span> ·{' '}
                <span className="font-mono">x-sync-signature</span>
              </p>
            </div>

            {inboxStudents.length > 0 ? (
              <div className="bg-slate-50 rounded-lg p-3.5 max-h-40 overflow-y-auto divide-y divide-slate-200/70">
                {inboxStudents.map((s) => (
                  <div key={s.id} className="py-1.5 flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-900">{s.name}</span>
                    <span className="font-mono text-slate-500">{s.level}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500 pt-2">
                در حال حاضر شاگرد جدیدی در صف دریافت قرار ندارد.
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={handleImportInbox}
            disabled={importing || inboxStudents.length === 0}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-5 text-sm font-medium bg-white border border-slate-300 text-slate-800 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer"
          >
            {importing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>در حال افزودن به کتابخانه...</span>
              </>
            ) : (
              <span>
                {inboxStudents.length > 0
                  ? `افزودن / به‌روزرسانی ${inboxStudents.length} شاگرد`
                  : 'صندوق ورودی خالی است'}
              </span>
            )}
          </button>
        </section>
      </div>
    </div>
  );
}
