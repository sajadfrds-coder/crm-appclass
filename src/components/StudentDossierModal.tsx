import { useEffect, useState } from 'react';
import { BookOpen, CalendarCheck, Check, Copy, FileText, Minus, Plus, Printer, X } from 'lucide-react';
import type {
  ClassSessionRecord,
  MaterialRecord,
  PaymentRecord,
  StudentRecord,
  StudentStatus,
  ToolPrefill,
} from '../types';
import {
  ATTENDANCE_LABELS,
  buildRenewalReminderMessage,
  CLASS_FORMAT_LABELS,
  copyToClipboard,
  formatMoney,
  formatPersianDate,
  PAYMENT_STATUS_LABELS,
  STUDENT_STATUS_LABELS,
} from '../lib/formatters';
import { adjustStudentBalance, updateStudentQuickFields } from '../lib/store';

interface StudentDossierModalProps {
  student: StudentRecord;
  materials: MaterialRecord[];
  sessions?: ClassSessionRecord[];
  payments?: PaymentRecord[];
  onClose: () => void;
  onOpenMaterial: (item: MaterialRecord) => void;
  onLaunchLesson: (prefill: ToolPrefill) => void;
  onLaunchWorksheet: (prefill: ToolPrefill) => void;
  onNavigateOps?: () => void;
  onStudentUpdated?: () => Promise<void>;
}

export function StudentDossierModal({
  student,
  materials,
  sessions = [],
  payments = [],
  onClose,
  onOpenMaterial,
  onLaunchLesson,
  onLaunchWorksheet,
  onNavigateOps,
  onStudentUpdated,
}: StudentDossierModalProps) {
  const [copiedReport, setCopiedReport] = useState(false);
  const [copiedRenewal, setCopiedRenewal] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const studentGrades = materials
    .filter((m) => m.kind === 'grading' && m.studentId === student.id)
    .sort((a, b) => (a.updatedAt?.getTime() || 0) - (b.updatedAt?.getTime() || 0));

  const studentSessions = sessions
    .filter((s) => s.studentId === student.id)
    .sort((a, b) => b.sessionDate.localeCompare(a.sessionDate));

  const studentPayments = payments
    .filter((p) => p.studentId === student.id)
    .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate));

  const presentCount = studentSessions.filter((s) => s.attendance === 'present').length;
  const absentCount = studentSessions.filter((s) => s.attendance === 'absent').length;

  const paidByCurrency = studentPayments
    .filter((p) => p.status === 'paid')
    .reduce<Record<string, number>>((acc, p) => {
      acc[p.currency] = (acc[p.currency] || 0) + p.amount;
      return acc;
    }, {});
  const paidEntries = Object.entries(paidByCurrency);

  const scoredItems = studentGrades.filter((m) => typeof m.score === 'number');
  const avgScore =
    scoredItems.length > 0
      ? Math.round(scoredItems.reduce((sum, item) => sum + (item.score || 0), 0) / scoredItems.length)
      : null;
  const bestScore =
    scoredItems.length > 0 ? Math.max(...scoredItems.map((i) => i.score || 0)) : null;

  const studentStatus = student.status || 'active';
  const lowCredit =
    studentStatus === 'active' &&
    typeof student.sessionsBalance === 'number' &&
    student.sessionsBalance <= 1;

  const handleCopyReportCard = async () => {
    const lines = [
      `کارنامه پیشرفت زبان‌آموز — ${student.name}`,
      `سطح CEFR: ${student.cefrLevel} · وضعیت: ${STUDENT_STATUS_LABELS[studentStatus]}`,
      student.goal ? `هدف: ${student.goal}` : '',
      typeof student.sessionsBalance === 'number' ? `اعتبار باقیمانده: ${student.sessionsBalance} جلسه` : '',
      studentSessions.length > 0 ? `حضور / غیاب: ${presentCount} حاضر، ${absentCount} غایب` : '',
      `تعداد تکلیف تصحیح‌شده: ${studentGrades.length}`,
      avgScore !== null ? `میانگین نمره: ${avgScore}/100` : '',
      bestScore !== null ? `بهترین نمره: ${bestScore}/100` : '',
      student.notes ? `یادداشت مدرس: ${student.notes}` : '',
    ].filter(Boolean);
    const ok = await copyToClipboard(lines.join('\n'));
    if (ok) {
      setCopiedReport(true);
      setTimeout(() => setCopiedReport(false), 1800);
    }
  };

  const handleCopyRenewal = async () => {
    const ok = await copyToClipboard(buildRenewalReminderMessage(student));
    if (ok) {
      setCopiedRenewal(true);
      setTimeout(() => setCopiedRenewal(false), 1800);
    }
  };

  const handleQuickBalance = async (delta: number) => {
    if (!onStudentUpdated || busy) return;
    setBusy(true);
    try {
      const current = typeof student.sessionsBalance === 'number' ? student.sessionsBalance : 0;
      await adjustStudentBalance(student.id, current + delta);
      await onStudentUpdated();
    } finally {
      setBusy(false);
    }
  };

  const handleQuickStatus = async (nextStatus: StudentStatus) => {
    if (!onStudentUpdated || busy || nextStatus === studentStatus) return;
    setBusy(true);
    try {
      await updateStudentQuickFields(student.id, { status: nextStatus });
      await onStudentUpdated();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-3xl max-h-[90vh] bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col print-sheet"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-6 border-b border-slate-200 flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>پرونده زبان‌آموز</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono font-medium text-slate-700">{student.cefrLevel}</span>
              <span aria-hidden="true">·</span>
              <span>{STUDENT_STATUS_LABELS[studentStatus]}</span>
              {student.classType && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{CLASS_FORMAT_LABELS[student.classType]}</span>
                </>
              )}
            </div>
            <h2 className="text-2xl font-bold text-slate-900">{student.name}</h2>
            {student.goal && <p className="text-sm text-slate-600">{student.goal}</p>}
          </div>

          <div className="flex items-center gap-2 no-print">
            <button
              type="button"
              onClick={handleCopyReportCard}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              {copiedReport ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedReport ? 'کپی شد' : 'کپی کارنامه'}</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>چاپ</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-800 rounded-lg cursor-pointer"
              aria-label="بستن"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-6">
          {/* Quick KPI Row */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className={`rounded-xl p-4 ${lowCredit ? 'bg-amber-50/70' : 'bg-slate-50'}`}>
              <p className={`text-xs ${lowCredit ? 'text-amber-800' : 'text-slate-500'}`}>اعتبار جلسه</p>
              <div className="flex items-center justify-between gap-2 mt-1">
                <p className={`text-2xl font-bold font-mono tabular-nums ${lowCredit ? 'text-amber-900' : 'text-slate-900'}`}>
                  {typeof student.sessionsBalance === 'number' ? student.sessionsBalance : 0}
                </p>
                {onStudentUpdated && (
                  <div className="flex items-center gap-1 no-print">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleQuickBalance(-1)}
                      className="w-6 h-6 inline-flex items-center justify-center rounded-md bg-white border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
                      title="کسر ۱ جلسه"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleQuickBalance(1)}
                      className="w-6 h-6 inline-flex items-center justify-center rounded-md bg-white border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
                      title="افزودن ۱ جلسه"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  </div>
                )}
              </div>
            </div>
            <div className="bg-slate-50 rounded-xl p-4">
              <p className="text-xs text-slate-500">حضور / غیاب</p>
              <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1.5">
                {presentCount} / {absentCount}
              </p>
            </div>
            <div className="bg-slate-50 rounded-xl p-4">
              <p className="text-xs text-slate-500">میانگین نمره</p>
              <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1.5">
                {avgScore !== null ? `${avgScore}/100` : '—'}
              </p>
            </div>
            <div className="bg-slate-50 rounded-xl p-4">
              <p className="text-xs text-slate-500">مجموع پرداختی</p>
              {paidEntries.length === 0 ? (
                <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1.5">—</p>
              ) : (
                <div className="space-y-0.5 mt-1">
                  {paidEntries.map(([currency, total]) => (
                    <p key={currency} className="text-sm font-bold tabular-nums text-slate-900 truncate">
                      {formatMoney(total, currency)}
                    </p>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* CRM Contact & Schedule Meta */}
          {(student.phone ||
            student.email ||
            student.schedule ||
            student.source ||
            student.nextFollowUp ||
            typeof student.tuitionPerSession === 'number') && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-600 pt-1">
              {student.phone && (
                <span>
                  تماس:{' '}
                  <a
                    href={`tel:${student.phone.replace(/[^\d+]/g, '')}`}
                    className="font-mono text-[#1D4ED8] hover:underline inline-block"
                    dir="ltr"
                  >
                    {student.phone}
                  </a>
                </span>
              )}
              {student.email && (
                <span>
                  ایمیل:{' '}
                  <span className="font-mono text-slate-800 inline-block" dir="ltr">
                    {student.email}
                  </span>
                </span>
              )}
              {student.schedule && (
                <span>
                  برنامه کلاس: <span className="text-slate-800">{student.schedule}</span>
                </span>
              )}
              {typeof student.tuitionPerSession === 'number' && student.tuitionPerSession > 0 && (
                <span>
                  شهریه جلسه:{' '}
                  <span className="font-medium text-slate-800 tabular-nums">
                    {formatMoney(student.tuitionPerSession)}
                  </span>
                </span>
              )}
              {student.source && (
                <span>
                  منبع آشنایی: <span className="text-slate-800">{student.source}</span>
                </span>
              )}
              {student.nextFollowUp && (
                <span>
                  پیگیری بعدی:{' '}
                  <span className="font-mono text-slate-800 inline-block" dir="ltr">
                    {student.nextFollowUp}
                  </span>
                </span>
              )}
            </div>
          )}

          {/* Teacher Notes */}
          {student.notes && (
            <section className="bg-amber-50/70 border border-amber-200/80 rounded-xl p-4 space-y-1">
              <h3 className="text-xs font-semibold text-amber-900">یادداشت مدرس</h3>
              <p className="text-sm text-amber-900/90 leading-relaxed">{student.notes}</p>
            </section>
          )}

          {/* Quick Personalized Prep Actions */}
          <div className="flex flex-wrap items-center gap-2 no-print">
            <button
              type="button"
              onClick={() => {
                onClose();
                onLaunchLesson({
                  topic: student.goal || `تقویت هدفمند ${student.name} در سطح ${student.cefrLevel}`,
                  cefrLevel: student.cefrLevel,
                  nonce: Date.now(),
                });
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#1D4ED8] text-white rounded-lg hover:bg-[#1E40AF] cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>ساخت طرح درس اختصاصی</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onLaunchWorksheet({
                  topic: student.notes
                    ? `تمرین تقویتی سطح ${student.cefrLevel}: ${student.notes.slice(0, 70)}`
                    : `تمرین جامع سطح ${student.cefrLevel}`,
                  cefrLevel: student.cefrLevel,
                  nonce: Date.now(),
                });
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>ساخت برگه تمرین تقویتی</span>
            </button>
            {onNavigateOps && (
              <button
                type="button"
                onClick={onNavigateOps}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                <CalendarCheck className="w-3.5 h-3.5" />
                <span>مدیریت حضور و شهریه</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleCopyRenewal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              {copiedRenewal ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedRenewal ? 'پیام کپی شد' : 'یادآوری تمدید شهریه'}</span>
            </button>
            {onStudentUpdated && (
              <select
                aria-label="تغییر سریع وضعیت شاگرد"
                disabled={busy}
                value={studentStatus}
                onChange={(e) => handleQuickStatus(e.target.value as StudentStatus)}
                className="px-3 py-2 text-xs font-medium bg-slate-50 border border-slate-200 text-slate-700 rounded-lg cursor-pointer"
              >
                <option value="active">فعال</option>
                <option value="trial">آزمایشی</option>
                <option value="paused">متوقف</option>
                <option value="graduated">فارغ‌التحصیل</option>
              </select>
            )}
          </div>

          {/* Score Progress SVG Chart */}
          {scoredItems.length > 0 && (
            <section className="pt-4 border-t border-slate-100 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">نمودار پیشرفت نمرات</h3>
              <div className="w-full overflow-x-auto">
                <svg
                  viewBox={`0 0 ${Math.max(320, scoredItems.length * 48)} 120`}
                  className="w-full h-28"
                  role="img"
                  aria-label="نمودار پیشرفت نمرات زبان‌آموز"
                >
                  {[25, 50, 75, 100].map((mark) => (
                    <line
                      key={mark}
                      x1={0}
                      x2={Math.max(320, scoredItems.length * 48)}
                      y1={98 - mark * 0.8}
                      y2={98 - mark * 0.8}
                      stroke="#EEF2F6"
                      strokeWidth={1}
                    />
                  ))}
                  {scoredItems.map((item, idx) => {
                    const score = item.score || 0;
                    const barW = 24;
                    const x = 18 + idx * 46;
                    const h = Math.max(4, score * 0.8);
                    const y = 98 - h;
                    return (
                      <g key={item.id}>
                        <rect x={x} y={y} width={barW} height={h} rx={4} fill="#1D4ED8" fillOpacity={0.9} />
                        <text
                          x={x + barW / 2}
                          y={y - 5}
                          textAnchor="middle"
                          fontSize="10"
                          fontFamily="IBM Plex Mono, monospace"
                          fill="#334155"
                        >
                          {score}
                        </text>
                        <text x={x + barW / 2} y={114} textAnchor="middle" fontSize="9" fill="#64748B">
                          #{idx + 1}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            </section>
          )}

          {/* Chronological Graded List */}
          <section className="pt-4 border-t border-slate-100 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">
              سوابق تصحیح تکلیف ({studentGrades.length})
            </h3>
            {studentGrades.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">
                هنوز تکلیف تصحیح‌شده‌ای به نام این زبان‌آموز ذخیره نشده است.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {[...studentGrades].reverse().map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenMaterial(item);
                    }}
                    className="w-full py-3 text-right hover:bg-slate-50 rounded-lg px-2 transition-colors flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">{item.title}</p>
                      <p className="text-xs text-slate-500 truncate mt-0.5">{item.summary}</p>
                    </div>
                    <div className="text-left shrink-0 tabular-nums">
                      {typeof item.score === 'number' && (
                        <span className="font-mono text-sm font-semibold text-[#1D4ED8] block">
                          {item.score}/100
                        </span>
                      )}
                      <span className="text-[11px] text-slate-400">{formatPersianDate(item.updatedAt)}</span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </section>
          {/* Recent Sessions & Payments */}
          {(studentSessions.length > 0 || studentPayments.length > 0) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-slate-100">
              <section className="space-y-3">
                <h3 className="text-sm font-semibold text-slate-900">
                  آخرین جلسات ({studentSessions.length})
                </h3>
                {studentSessions.length === 0 ? (
                  <p className="text-xs text-slate-500">هنوز جلسه‌ای برای این زبان‌آموز ثبت نشده است.</p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {studentSessions.slice(0, 5).map((s) => (
                      <div key={s.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                        <div className="min-w-0">
                          <p className="font-medium text-slate-800 truncate">{s.topic || 'جلسه کلاس'}</p>
                          <p className="text-slate-500 mt-0.5 tabular-nums">
                            {ATTENDANCE_LABELS[s.attendance]}
                            <span aria-hidden="true" className="mx-1.5">·</span>
                            <span>{s.durationMinutes} دقیقه</span>
                          </p>
                        </div>
                        <span className="font-mono text-[11px] text-slate-400 shrink-0" dir="ltr">
                          {s.sessionDate}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="space-y-3">
                <h3 className="text-sm font-semibold text-slate-900">
                  آخرین پرداخت‌ها ({studentPayments.length})
                </h3>
                {studentPayments.length === 0 ? (
                  <p className="text-xs text-slate-500">هنوز پرداختی برای این زبان‌آموز ثبت نشده است.</p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {studentPayments.slice(0, 5).map((p) => (
                      <div key={p.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                        <div className="min-w-0">
                          <p className="font-medium text-slate-800 tabular-nums">
                            {formatMoney(p.amount, p.currency)}
                          </p>
                          <p className="text-slate-500 mt-0.5 tabular-nums">
                            {PAYMENT_STATUS_LABELS[p.status]}
                            {p.sessionsAdded > 0 && (
                              <>
                                <span aria-hidden="true" className="mx-1.5">·</span>
                                <span>+{p.sessionsAdded} جلسه</span>
                              </>
                            )}
                          </p>
                        </div>
                        <span className="font-mono text-[11px] text-slate-400 shrink-0" dir="ltr">
                          {p.paymentDate}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
