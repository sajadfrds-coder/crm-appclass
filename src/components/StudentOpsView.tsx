import { useMemo, useState } from 'react';
import {
  CalendarPlus,
  Check,
  Copy,
  Download,
  Minus,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AttendanceStatus,
  ClassSessionRecord,
  CurrencyType,
  PaymentMethod,
  PaymentRecord,
  PaymentStatus,
  StudentRecord,
  StudentStatus,
} from '../types';
import {
  addDaysIsoDate,
  ATTENDANCE_LABELS,
  buildRenewalReminderMessage,
  CLASS_FORMAT_LABELS,
  copyToClipboard,
  exportPaymentsToCsv,
  exportSessionsToCsv,
  formatMoney,
  PAYMENT_STATUS_LABELS,
  STUDENT_STATUS_LABELS,
  todayIsoDate,
} from '../lib/formatters';
import {
  adjustStudentBalance,
  createPayment,
  createSession,
  removePayment,
  removeSession,
  updatePaymentStatus,
  updateSession,
  updateSessionAttendance,
  updateStudentQuickFields,
} from '../lib/store';
import { logActivity } from '../lib/docsClient';

interface StudentOpsViewProps {
  students: StudentRecord[];
  sessions: ClassSessionRecord[];
  payments: PaymentRecord[];
  onRefresh: () => Promise<void>;
  onOpenStudent: (student: StudentRecord) => void;
}

const ATTENDANCE_OPTIONS: AttendanceStatus[] = ['present', 'scheduled', 'absent', 'excused'];
const STUDENT_STATUS_OPTIONS: StudentStatus[] = ['active', 'trial', 'paused', 'graduated'];

export function StudentOpsView({
  students,
  sessions,
  payments,
  onRefresh,
  onOpenStudent,
}: StudentOpsViewProps) {
  const [subTab, setSubTab] = useState<'sessions' | 'payments' | 'status'>('sessions');
  const [studentFilter, setStudentFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | StudentStatus | 'low_credit' | 'due_followup'>('all');
  const [statusSearch, setStatusSearch] = useState('');
  const [attendanceFilter, setAttendanceFilter] = useState<'all' | AttendanceStatus>('all');
  const [payStatusFilter, setPayStatusFilter] = useState<'all' | PaymentStatus>('all');

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Session form state (create or edit)
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [sesStudentId, setSesStudentId] = useState('');
  const [sesDate, setSesDate] = useState(todayIsoDate());
  const [sesDuration, setSesDuration] = useState(60);
  const [sesAttendance, setSesAttendance] = useState<AttendanceStatus>('present');
  const [sesTopic, setSesTopic] = useState('');
  const [sesHomework, setSesHomework] = useState('');
  const [sesNotes, setSesNotes] = useState('');
  const [deductCredit, setDeductCredit] = useState(true);
  const [savingSes, setSavingSes] = useState(false);

  // Payment form state
  const [payStudentId, setPayStudentId] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [payCurrency, setPayCurrency] = useState<CurrencyType>('تومان');
  const [paySessionsAdded, setPaySessionsAdded] = useState('8');
  const [payDate, setPayDate] = useState(todayIsoDate());
  const [payMethod, setPayMethod] = useState<PaymentMethod>('کارت‌به‌کارت');
  const [payStatus, setPayStatus] = useState<PaymentStatus>('paid');
  const [payNote, setPayNote] = useState('');
  const [creditBalance, setCreditBalance] = useState(true);
  const [savingPay, setSavingPay] = useState(false);

  const today = todayIsoDate();

  const resetSessionForm = () => {
    setEditingSessionId(null);
    setSesDate(today);
    setSesDuration(60);
    setSesAttendance('present');
    setSesTopic('');
    setSesHomework('');
    setSesNotes('');
    setDeductCredit(true);
  };

  const startEditSession = (ses: ClassSessionRecord) => {
    setEditingSessionId(ses.id);
    setSesStudentId(ses.studentId);
    setSesDate(ses.sessionDate);
    setSesDuration(ses.durationMinutes);
    setSesAttendance(ses.attendance);
    setSesTopic(ses.topic);
    setSesHomework(ses.homeworkAssigned || '');
    setSesNotes(ses.notes || '');
    setError(null);
  };

  const handleSaveSession = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSes(true);
    setError(null);
    setNotice(null);
    try {
      if (editingSessionId) {
        const existing = sessions.find((s) => s.id === editingSessionId);
        await updateSession(editingSessionId, {
          sessionDate: sesDate || today,
          durationMinutes: sesDuration,
          attendance: sesAttendance,
          topic: sesTopic.trim() || 'جلسه آموزشی اسپانیایی',
          homeworkAssigned: sesHomework.trim(),
          notes: sesNotes.trim(),
        });
        if (existing && existing.attendance !== sesAttendance) {
          const stu = students.find((s) => s.id === existing.studentId);
          if (stu && typeof stu.sessionsBalance === 'number') {
            if (existing.attendance !== 'present' && sesAttendance === 'present') {
              await adjustStudentBalance(stu.id, stu.sessionsBalance - 1);
            } else if (existing.attendance === 'present' && sesAttendance !== 'present') {
              await adjustStudentBalance(stu.id, stu.sessionsBalance + 1);
            }
          }
        }
        setNotice('تغییرات جلسه ذخیره شد.');
        resetSessionForm();
      } else {
        const stu = students.find((s) => s.id === sesStudentId);
        if (!stu) {
          setError('لطفاً زبان‌آموز را انتخاب کنید.');
          setSavingSes(false);
          return;
        }
        await createSession({
          studentId: stu.id,
          studentName: stu.name,
          sessionDate: sesDate || today,
          durationMinutes: sesDuration,
          attendance: sesAttendance,
          topic: sesTopic.trim() || 'جلسه آموزشی اسپانیایی',
          homeworkAssigned: sesHomework.trim(),
          notes: sesNotes.trim(),
        });
        if (deductCredit && sesAttendance === 'present') {
          const currentBal = typeof stu.sessionsBalance === 'number' ? stu.sessionsBalance : 0;
          await adjustStudentBalance(stu.id, currentBal - 1);
        }
        void logActivity({
          entityType: 'session',
          entityId: stu.id,
          entityName: stu.name,
          action: 'ثبت جلسه کلاس',
          details: `${sesDate || today} · ${ATTENDANCE_LABELS[sesAttendance]}`,
        });
        setNotice(`جلسه «${stu.name}» ثبت شد.`);
        setSesTopic('');
        setSesHomework('');
        setSesNotes('');
      }
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در ذخیره جلسه.');
    } finally {
      setSavingSes(false);
    }
  };

  const handleAttendanceChange = async (ses: ClassSessionRecord, nextState: AttendanceStatus) => {
    if (ses.attendance === nextState) return;
    setBusyId(ses.id);
    setError(null);
    setNotice(null);
    try {
      await updateSessionAttendance(ses.id, nextState);
      const stu = students.find((s) => s.id === ses.studentId);
      if (stu) {
        const currentBal = typeof stu.sessionsBalance === 'number' ? stu.sessionsBalance : 0;
        if (ses.attendance !== 'present' && nextState === 'present') {
          await adjustStudentBalance(stu.id, currentBal - 1);
          setNotice(`حضور «${stu.name}» ثبت و ۱ جلسه از اعتبار کسر شد.`);
        } else if (ses.attendance === 'present' && nextState !== 'present') {
          await adjustStudentBalance(stu.id, currentBal + 1);
          setNotice(`وضعیت به «${ATTENDANCE_LABELS[nextState]}» تغییر کرد و ۱ جلسه به اعتبار بازگردانده شد.`);
        }
      }
      void logActivity({
        entityType: 'session',
        entityId: ses.id,
        entityName: ses.studentName,
        action: 'ثبت حضور و غیاب',
        details: `${ATTENDANCE_LABELS[ses.attendance]} ← ${ATTENDANCE_LABELS[nextState]}`,
      });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در به‌روزرسانی حضور و غیاب.');
    } finally {
      setBusyId(null);
    }
  };

  const handleScheduleNextWeek = async (ses: ClassSessionRecord) => {
    setBusyId(ses.id);
    setError(null);
    setNotice(null);
    try {
      const nextDate = addDaysIsoDate(ses.sessionDate, 7);
      await createSession({
        studentId: ses.studentId,
        studentName: ses.studentName,
        sessionDate: nextDate,
        durationMinutes: ses.durationMinutes,
        attendance: 'scheduled',
        topic: `ادامه: ${ses.topic}`,
        homeworkAssigned: '',
        notes: '',
      });
      setNotice(`جلسه بعدی «${ses.studentName}» برای تاریخ ${nextDate} زمان‌بندی شد.`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در زمان‌بندی جلسه بعدی.');
    } finally {
      setBusyId(null);
    }
  };

  const handlePayStudentChange = (nextStudentId: string) => {
    setPayStudentId(nextStudentId);
    const stu = students.find((s) => s.id === nextStudentId);
    const count = Math.max(0, Math.round(Number(paySessionsAdded) || 0));
    if (stu && typeof stu.tuitionPerSession === 'number' && stu.tuitionPerSession > 0 && count > 0) {
      setPayAmount(String(stu.tuitionPerSession * count));
      setPayCurrency('تومان');
    }
  };

  const handlePaySessionsChange = (val: string) => {
    setPaySessionsAdded(val);
    const stu = students.find((s) => s.id === payStudentId);
    const count = Math.max(0, Math.round(Number(val) || 0));
    if (stu && typeof stu.tuitionPerSession === 'number' && stu.tuitionPerSession > 0 && count > 0) {
      setPayAmount(String(stu.tuitionPerSession * count));
    }
  };

  const handleAddPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    const stu = students.find((s) => s.id === payStudentId);
    if (!stu) {
      setError('لطفاً زبان‌آموز را انتخاب کنید.');
      return;
    }
    const amt = Number(payAmount.replace(/,/g, ''));
    const added = Math.max(0, Math.round(Number(paySessionsAdded) || 0));
    if (!Number.isFinite(amt) || amt < 0) {
      setError('مبلغ پرداختی معتبر نیست.');
      return;
    }
    setSavingPay(true);
    setError(null);
    setNotice(null);
    try {
      await createPayment({
        studentId: stu.id,
        studentName: stu.name,
        amount: amt,
        currency: payCurrency,
        sessionsAdded: added,
        paymentDate: payDate || today,
        method: payMethod,
        status: payStatus,
        note: payNote.trim(),
      });
      if (creditBalance && payStatus === 'paid' && added > 0) {
        const currentBal = typeof stu.sessionsBalance === 'number' ? stu.sessionsBalance : 0;
        await adjustStudentBalance(stu.id, currentBal + added);
      }
      void logActivity({
        entityType: 'payment',
        entityId: stu.id,
        entityName: stu.name,
        action: 'ثبت پرداخت شهریه',
        details: `${formatMoney(amt, payCurrency)} · ${added} جلسه`,
      });
      setPayAmount('');
      setPayNote('');
      setNotice(`پرداخت «${stu.name}» با موفقیت ثبت شد.`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در ثبت پرداخت.');
    } finally {
      setSavingPay(false);
    }
  };

  const handlePaymentStatusChange = async (p: PaymentRecord, nextStatus: PaymentStatus) => {
    if (p.status === nextStatus) return;
    setBusyId(p.id);
    setError(null);
    setNotice(null);
    try {
      await updatePaymentStatus(p.id, nextStatus);
      const stu = students.find((s) => s.id === p.studentId);
      if (stu && p.sessionsAdded > 0) {
        const currentBal = typeof stu.sessionsBalance === 'number' ? stu.sessionsBalance : 0;
        if (p.status !== 'paid' && nextStatus === 'paid') {
          await adjustStudentBalance(stu.id, currentBal + p.sessionsAdded);
          setNotice(`پرداخت تأیید شد و ${p.sessionsAdded} جلسه به اعتبار «${stu.name}» اضافه شد.`);
        } else if (p.status === 'paid' && nextStatus === 'refunded') {
          await adjustStudentBalance(stu.id, currentBal - p.sessionsAdded);
          setNotice(`پرداخت مسترد شد و ${p.sessionsAdded} جلسه از اعتبار «${stu.name}» کسر شد.`);
        }
      }
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در تغییر وضعیت پرداخت.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCopyReceipt = async (p: PaymentRecord) => {
    const text = [
      `رسید پرداخت شهریه — ${p.studentName}`,
      `مبلغ: ${formatMoney(p.amount, p.currency)}`,
      `تعداد جلسه شارژشده: ${p.sessionsAdded} جلسه`,
      `تاریخ: ${p.paymentDate} · روش: ${p.method}`,
      `وضعیت: ${PAYMENT_STATUS_LABELS[p.status]}`,
      p.note ? `توضیحات: ${p.note}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopiedId(p.id);
      setTimeout(() => setCopiedId(null), 1800);
    }
  };

  const handleCopyRenewal = async (stu: StudentRecord) => {
    const ok = await copyToClipboard(buildRenewalReminderMessage(stu));
    if (ok) {
      setCopiedId(`renew-${stu.id}`);
      setNotice(`پیام یادآوری تمدید شهریه «${stu.name}» کپی شد.`);
      setTimeout(() => setCopiedId(null), 1800);
    }
  };

  const filteredSessions = useMemo(() => {
    return sessions.filter((s) => {
      const matchStu = studentFilter === 'all' || s.studentId === studentFilter;
      const matchAtt = attendanceFilter === 'all' || s.attendance === attendanceFilter;
      return matchStu && matchAtt;
    });
  }, [sessions, studentFilter, attendanceFilter]);

  const filteredPayments = useMemo(() => {
    return payments.filter((p) => {
      const matchStu = studentFilter === 'all' || p.studentId === studentFilter;
      const matchStatus = payStatusFilter === 'all' || p.status === payStatusFilter;
      return matchStu && matchStatus;
    });
  }, [payments, studentFilter, payStatusFilter]);

  const filteredStudents = useMemo(() => {
    const q = statusSearch.trim().toLowerCase();
    return students.filter((s) => {
      const st = s.status || 'active';
      const bal = typeof s.sessionsBalance === 'number' ? s.sessionsBalance : 0;
      const matchQuery =
        !q ||
        s.name.toLowerCase().includes(q) ||
        (s.phone || '').toLowerCase().includes(q) ||
        (s.schedule || '').toLowerCase().includes(q);
      if (!matchQuery) return false;
      if (statusFilter === 'all') return true;
      if (statusFilter === 'low_credit') return st === 'active' && bal <= 1;
      if (statusFilter === 'due_followup') return Boolean(s.nextFollowUp && s.nextFollowUp <= today);
      return st === statusFilter;
    });
  }, [students, statusFilter, statusSearch, today]);

  const paidByCurrency = payments
    .filter((p) => p.status === 'paid')
    .reduce<Record<string, number>>((acc, p) => {
      acc[p.currency] = (acc[p.currency] || 0) + p.amount;
      return acc;
    }, {});
  const pendingCount = payments.filter((p) => p.status === 'pending').length;
  const scheduledCount = sessions.filter((s) => s.attendance === 'scheduled').length;
  const lowCreditStudents = students.filter(
    (s) => (s.status || 'active') === 'active' && typeof s.sessionsBalance === 'number' && s.sessionsBalance <= 1
  );

  return (
    <div className="space-y-6">
      {/* KPI Bar */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">مجموع دریافتی‌های تسویه‌شده</p>
          <div className="mt-1 space-y-0.5">
            {Object.keys(paidByCurrency).length === 0 ? (
              <p className="text-xl font-bold text-slate-900">—</p>
            ) : (
              Object.entries(paidByCurrency).map(([cur, total]) => (
                <p key={cur} className="text-base sm:text-lg font-bold tabular-nums text-slate-900 truncate">
                  {formatMoney(total, cur)}
                </p>
              ))
            )}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">جلسات زمان‌بندی‌شده</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#1D4ED8] mt-1">
            {scheduledCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">پرداخت‌های در انتظار تسویه</p>
          <p className={`text-2xl font-bold font-mono tabular-nums mt-1 ${pendingCount > 0 ? 'text-amber-700' : 'text-slate-900'}`}>
            {pendingCount}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setSubTab('status');
            setStatusFilter('low_credit');
          }}
          className="text-right bg-white border border-slate-200 rounded-xl p-5 hover:border-amber-300 transition-colors cursor-pointer"
        >
          <p className="text-xs text-slate-500">شاگردان نیازمند تمدید (≤ ۱)</p>
          <p
            className={`text-2xl font-bold font-mono tabular-nums mt-1 ${
              lowCreditStudents.length > 0 ? 'text-amber-700' : 'text-slate-900'
            }`}
          >
            {lowCreditStudents.length}
          </p>
        </button>
      </div>

      {/* Sub-Tabs & Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
          <button
            type="button"
            onClick={() => setSubTab('sessions')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
              subTab === 'sessions' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            حضور و غیاب ({sessions.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('payments')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
              subTab === 'payments' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            شهریه و پرداخت‌ها ({payments.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('status')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
              subTab === 'status' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            وضعیت و اعتبار شاگردان ({students.length})
          </button>
        </div>

        {subTab !== 'status' && (
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="فیلتر زبان‌آموز"
              value={studentFilter}
              onChange={(e) => setStudentFilter(e.target.value)}
              className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-[#1D4ED8]"
            >
              <option value="all">همه زبان‌آموزان</option>
              {students.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>

            {subTab === 'sessions' && (
              <>
                <select
                  aria-label="فیلتر وضعیت حضور"
                  value={attendanceFilter}
                  onChange={(e) => setAttendanceFilter(e.target.value as 'all' | AttendanceStatus)}
                  className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none"
                >
                  <option value="all">همه وضعیت‌ها</option>
                  {ATTENDANCE_OPTIONS.map((st) => (
                    <option key={st} value={st}>
                      {ATTENDANCE_LABELS[st]}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={sessions.length === 0}
                  onClick={() =>
                    exportSessionsToCsv(
                      sessions.map((s) => ({
                        ...s,
                        attendance: ATTENDANCE_LABELS[s.attendance],
                      }))
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>خروجی اکسل</span>
                </button>
              </>
            )}

            {subTab === 'payments' && (
              <>
                <select
                  aria-label="فیلتر وضعیت پرداخت"
                  value={payStatusFilter}
                  onChange={(e) => setPayStatusFilter(e.target.value as 'all' | PaymentStatus)}
                  className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none"
                >
                  <option value="all">همه وضعیت‌ها</option>
                  <option value="paid">پرداخت‌شده</option>
                  <option value="pending">در انتظار پرداخت</option>
                  <option value="refunded">مستردشده</option>
                </select>
                <button
                  type="button"
                  disabled={payments.length === 0}
                  onClick={() =>
                    exportPaymentsToCsv(
                      payments.map((p) => ({
                        ...p,
                        status: PAYMENT_STATUS_LABELS[p.status],
                      }))
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>خروجی اکسل</span>
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {notice && (
        <div className="flex items-center justify-between gap-2 text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-2.5">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-emerald-700 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
      {error && (
        <div className="flex items-center justify-between gap-2 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-2.5">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="text-red-700 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* TAB 1: Attendance & Sessions */}
      {subTab === 'sessions' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSaveSession}
            className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                {editingSessionId ? 'ویرایش جلسه' : 'ثبت جلسه جدید'}
              </h3>
              {editingSessionId && (
                <button
                  type="button"
                  onClick={resetSessionForm}
                  className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  انصراف
                </button>
              )}
            </div>

            {students.length === 0 ? (
              <p className="text-xs text-slate-500">
                ابتدا حداقل یک زبان‌آموز در بخش «کتابخانه و شاگردان» یا CRM ثبت کنید.
              </p>
            ) : (
              <>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700">زبان‌آموز *</label>
                  <select
                    required
                    disabled={Boolean(editingSessionId)}
                    value={sesStudentId}
                    onChange={(e) => setSesStudentId(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg disabled:bg-slate-100 focus:outline-none focus:border-[#1D4ED8]"
                  >
                    <option value="">انتخاب کنید...</option>
                    {students.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} (اعتبار: {s.sessionsBalance ?? 0})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-slate-700">تاریخ جلسه</label>
                    <input
                      type="date"
                      dir="ltr"
                      value={sesDate}
                      onChange={(e) => setSesDate(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-slate-700">مدت (دقیقه)</label>
                    <input
                      type="number"
                      min={15}
                      max={240}
                      dir="ltr"
                      value={sesDuration}
                      onChange={(e) => setSesDuration(Number(e.target.value))}
                      className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700">وضعیت حضور</label>
                  <select
                    value={sesAttendance}
                    onChange={(e) => setSesAttendance(e.target.value as AttendanceStatus)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="present">حاضر</option>
                    <option value="scheduled">زمان‌بندی‌شده (آینده)</option>
                    <option value="absent">غایب</option>
                    <option value="excused">غیبت موجه</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700">موضوع تدریس‌شده</label>
                  <input
                    type="text"
                    value={sesTopic}
                    onChange={(e) => setSesTopic(e.target.value)}
                    placeholder="مثلاً: گذشته ساده Indefinido و مکالمه سفر"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700">تکلیف محول‌شده (اختیاری)</label>
                  <input
                    type="text"
                    value={sesHomework}
                    onChange={(e) => setSesHomework(e.target.value)}
                    placeholder="مثلاً: تمرین ۵ صفحه ۲۴"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700">یادداشت جلسه (اختیاری)</label>
                  <textarea
                    rows={2}
                    value={sesNotes}
                    onChange={(e) => setSesNotes(e.target.value)}
                    placeholder="نکته مهم برای جلسه بعدی..."
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg resize-none"
                  />
                </div>

                {!editingSessionId && (
                  <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={deductCredit}
                      onChange={(e) => setDeductCredit(e.target.checked)}
                      className="accent-[#1D4ED8]"
                    />
                    <span>در صورت «حاضر» بودن، ۱ جلسه از اعتبار کم شود</span>
                  </label>
                )}

                <button
                  type="submit"
                  disabled={savingSes}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 text-sm font-semibold text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] disabled:opacity-60 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{savingSes ? 'در حال ذخیره...' : editingSessionId ? 'ذخیره تغییرات' : 'ثبت جلسه'}</span>
                </button>
              </>
            )}
          </form>

          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
            {filteredSessions.length === 0 ? (
              <p className="text-sm text-slate-500 text-center py-12">جلسه‌ای با این فیلتر یافت نشد.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredSessions.map((ses) => (
                  <div
                    key={ses.id}
                    className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
                        <span className="font-semibold text-slate-900">{ses.studentName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono" dir="ltr">{ses.sessionDate}</span>
                        <span aria-hidden="true">·</span>
                        <span>{ses.durationMinutes} دقیقه</span>
                      </div>
                      <p className="text-sm text-slate-800">{ses.topic}</p>
                      {ses.homeworkAssigned && (
                        <p className="text-xs text-slate-500">تکلیف: {ses.homeworkAssigned}</p>
                      )}
                      {ses.notes && (
                        <p className="text-[11px] text-slate-400 line-clamp-1">{ses.notes}</p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <select
                        aria-label="وضعیت حضور جلسه"
                        disabled={busyId === ses.id}
                        value={ses.attendance}
                        onChange={(e) => handleAttendanceChange(ses, e.target.value as AttendanceStatus)}
                        className={`px-2 py-1 text-xs font-medium rounded-md border focus:outline-none cursor-pointer ${
                          ses.attendance === 'present'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            : ses.attendance === 'absent'
                              ? 'bg-red-50 border-red-200 text-red-800'
                              : ses.attendance === 'scheduled'
                                ? 'bg-blue-50 border-blue-200 text-[#1D4ED8]'
                                : 'bg-amber-50 border-amber-200 text-amber-800'
                        }`}
                      >
                        {ATTENDANCE_OPTIONS.map((st) => (
                          <option key={st} value={st}>
                            {ATTENDANCE_LABELS[st]}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        disabled={busyId === ses.id}
                        onClick={() => handleScheduleNextWeek(ses)}
                        className="p-1.5 text-slate-400 hover:text-[#1D4ED8] rounded-md cursor-pointer"
                        title="زمان‌بندی هفته آینده (+۷ روز)"
                      >
                        <CalendarPlus className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => startEditSession(ses)}
                        className="p-1.5 text-slate-400 hover:text-slate-800 rounded-md cursor-pointer"
                        title="ویرایش جلسه"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>

                      {confirmDeleteId === ses.id ? (
                        <div className="flex items-center gap-1 text-[11px]">
                          <button
                            type="button"
                            disabled={busyId === ses.id}
                            onClick={async () => {
                              setBusyId(ses.id);
                              await removeSession(ses.id);
                              setConfirmDeleteId(null);
                              await onRefresh();
                              setBusyId(null);
                            }}
                            className="text-red-700 font-semibold hover:underline cursor-pointer"
                          >
                            حذف؟
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="text-slate-500 cursor-pointer"
                          >
                            ×
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(ses.id)}
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded-md cursor-pointer"
                          title="حذف جلسه"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: Tuition & Payments */}
      {subTab === 'payments' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleAddPayment}
            className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <h3 className="text-base font-semibold text-slate-900">ثبت دریافت شهریه</h3>
            {students.length === 0 ? (
              <p className="text-xs text-slate-500">ابتدا زبان‌آموز ثبت کنید تا پرداخت به نام او ثبت شود.</p>
            ) : (
              <>
                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700">زبان‌آموز *</label>
                  <select
                    required
                    value={payStudentId}
                    onChange={(e) => handlePayStudentChange(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                  >
                    <option value="">انتخاب کنید...</option>
                    {students.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                        {typeof s.tuitionPerSession === 'number' && s.tuitionPerSession > 0
                          ? ` (${formatMoney(s.tuitionPerSession)}/جلسه)`
                          : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div className="col-span-2 space-y-1">
                    <label className="text-xs font-medium text-slate-700">مبلغ *</label>
                    <input
                      type="number"
                      min={0}
                      required
                      dir="ltr"
                      value={payAmount}
                      onChange={(e) => setPayAmount(e.target.value)}
                      placeholder="3000000"
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-slate-700">ارز</label>
                    <select
                      value={payCurrency}
                      onChange={(e) => setPayCurrency(e.target.value as CurrencyType)}
                      className="w-full px-2 py-2 text-sm bg-white border border-slate-300 rounded-lg"
                    >
                      <option value="تومان">تومان</option>
                      <option value="EUR">EUR</option>
                      <option value="USD">USD</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-slate-700">تعداد جلسه بسته</label>
                    <input
                      type="number"
                      min={0}
                      max={200}
                      dir="ltr"
                      value={paySessionsAdded}
                      onChange={(e) => handlePaySessionsChange(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-slate-700">تاریخ</label>
                    <input
                      type="date"
                      dir="ltr"
                      value={payDate}
                      onChange={(e) => setPayDate(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-slate-700">روش پرداخت</label>
                    <select
                      value={payMethod}
                      onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                      className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                    >
                      <option value="کارت‌به‌کارت">کارت‌به‌کارت</option>
                      <option value="نقدی">نقدی</option>
                      <option value="آنلاین">آنلاین</option>
                      <option value="ارزی">ارزی</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-slate-700">وضعیت</label>
                    <select
                      value={payStatus}
                      onChange={(e) => setPayStatus(e.target.value as PaymentStatus)}
                      className="w-full px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                    >
                      <option value="paid">پرداخت‌شده</option>
                      <option value="pending">در انتظار پرداخت</option>
                      <option value="refunded">مستردشده</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-slate-700">شماره پیگیری / یادداشت</label>
                  <input
                    type="text"
                    value={payNote}
                    onChange={(e) => setPayNote(e.target.value)}
                    placeholder="مثلاً: شهریه ترم پاییز"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={creditBalance}
                    onChange={(e) => setCreditBalance(e.target.checked)}
                    className="accent-[#1D4ED8]"
                  />
                  <span>شارژ خودکار اعتبار جلسه زبان‌آموز پس از تسویه</span>
                </label>

                <button
                  type="submit"
                  disabled={savingPay}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 text-sm font-semibold text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] disabled:opacity-60 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{savingPay ? 'در حال ثبت...' : 'ثبت پرداخت'}</span>
                </button>
              </>
            )}
          </form>

          <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
            {filteredPayments.length === 0 ? (
              <p className="text-sm text-slate-500 text-center py-12">پرداختی با این فیلتر یافت نشد.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredPayments.map((p) => (
                  <div
                    key={p.id}
                    className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
                        <span className="font-semibold text-slate-900">{p.studentName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono" dir="ltr">{p.paymentDate}</span>
                        <span aria-hidden="true">·</span>
                        <span>{p.method}</span>
                      </div>
                      <p className="text-sm font-semibold text-slate-900 tabular-nums">
                        {formatMoney(p.amount, p.currency)}
                        {p.sessionsAdded > 0 && (
                          <span className="text-xs font-normal text-slate-500 mr-2">
                            (+{p.sessionsAdded} جلسه)
                          </span>
                        )}
                      </p>
                      {p.note && <p className="text-xs text-slate-500">{p.note}</p>}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <select
                        aria-label="تغییر وضعیت پرداخت"
                        disabled={busyId === p.id}
                        value={p.status}
                        onChange={(e) => handlePaymentStatusChange(p, e.target.value as PaymentStatus)}
                        className={`px-2 py-1 text-xs font-medium rounded-md border focus:outline-none cursor-pointer ${
                          p.status === 'paid'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                            : p.status === 'pending'
                              ? 'bg-amber-50 border-amber-200 text-amber-800'
                              : 'bg-slate-50 border-slate-200 text-slate-600'
                        }`}
                      >
                        <option value="paid">پرداخت‌شده</option>
                        <option value="pending">در انتظار پرداخت</option>
                        <option value="refunded">مستردشده</option>
                      </select>

                      <button
                        type="button"
                        onClick={() => handleCopyReceipt(p)}
                        className="p-1.5 text-slate-400 hover:text-[#1D4ED8] rounded-md cursor-pointer"
                        title="کپی رسید"
                      >
                        {copiedId === p.id ? (
                          <Check className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <Copy className="w-4 h-4" />
                        )}
                      </button>

                      {confirmDeleteId === p.id ? (
                        <div className="flex items-center gap-1 text-[11px]">
                          <button
                            type="button"
                            disabled={busyId === p.id}
                            onClick={async () => {
                              setBusyId(p.id);
                              await removePayment(p.id);
                              setConfirmDeleteId(null);
                              await onRefresh();
                              setBusyId(null);
                            }}
                            className="text-red-700 font-semibold hover:underline cursor-pointer"
                          >
                            حذف؟
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="text-slate-500 cursor-pointer"
                          >
                            ×
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(p.id)}
                          className="p-1.5 text-slate-400 hover:text-red-600 rounded-md cursor-pointer"
                          title="حذف"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: Interactive Operational Roster Status & Credit */}
      {subTab === 'status' && (
        <div className="space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['all', `همه (${students.length})`],
                  ['active', 'فعال'],
                  ['trial', 'آزمایشی'],
                  ['paused', 'متوقف'],
                  ['low_credit', `اعتبار کم (${lowCreditStudents.length})`],
                  ['due_followup', 'پیگیری امروز/معوق'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setStatusFilter(key)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    statusFilter === key
                      ? 'bg-[#1D4ED8] text-white'
                      : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="relative w-full lg:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={statusSearch}
                onChange={(e) => setStatusSearch(e.target.value)}
                placeholder="جستجوی نام، تماس یا برنامه..."
                className="w-full pr-9 pl-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {filteredStudents.length === 0 ? (
              <p className="text-sm text-slate-500 text-center py-12">زبان‌آموزی با این فیلتر پیدا نشد.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs text-slate-500 bg-slate-50/70">
                      <th className="py-3 px-5 text-right font-medium">زبان‌آموز</th>
                      <th className="py-3 px-4 text-right font-medium">وضعیت</th>
                      <th className="py-3 px-4 text-right font-medium">نوع کلاس و برنامه</th>
                      <th className="py-3 px-4 text-right font-medium">اعتبار جلسه</th>
                      <th className="py-3 px-4 text-right font-medium">پیگیری بعدی</th>
                      <th className="py-3 px-5 text-left font-medium">اقدام سریع</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredStudents.map((stu) => {
                      const bal = typeof stu.sessionsBalance === 'number' ? stu.sessionsBalance : 0;
                      const lowBal = (stu.status || 'active') === 'active' && bal <= 1;
                      const followOverdue = stu.nextFollowUp && stu.nextFollowUp <= today;
                      return (
                        <tr key={stu.id} className="hover:bg-slate-50/70">
                          <td className="py-3.5 px-5 font-medium text-slate-900">
                            <button
                              type="button"
                              onClick={() => onOpenStudent(stu)}
                              className="text-right hover:text-[#1D4ED8] cursor-pointer"
                            >
                              {stu.name}
                            </button>
                            <div className="text-[11px] font-normal text-slate-500 mt-0.5 tabular-nums">
                              <span className="font-mono">{stu.cefrLevel}</span>
                              {stu.phone && (
                                <>
                                  <span aria-hidden="true" className="mx-1.5">·</span>
                                  <span className="font-mono" dir="ltr">
                                    {stu.phone}
                                  </span>
                                </>
                              )}
                            </div>
                          </td>
                          <td className="py-3.5 px-4">
                            <select
                              aria-label={`وضعیت ${stu.name}`}
                              disabled={busyId === stu.id}
                              value={stu.status || 'active'}
                              onChange={async (e) => {
                                setBusyId(stu.id);
                                await updateStudentQuickFields(stu.id, {
                                  status: e.target.value as StudentStatus,
                                });
                                await onRefresh();
                                setBusyId(null);
                              }}
                              className="px-2 py-1 text-xs bg-slate-50 border border-slate-200 rounded-md"
                            >
                              {STUDENT_STATUS_OPTIONS.map((st) => (
                                <option key={st} value={st}>
                                  {STUDENT_STATUS_LABELS[st]}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-3.5 px-4 text-xs text-slate-600">
                            {CLASS_FORMAT_LABELS[stu.classType || 'private']}
                            {stu.schedule ? ` · ${stu.schedule}` : ''}
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={busyId === stu.id}
                                onClick={async () => {
                                  setBusyId(stu.id);
                                  await adjustStudentBalance(stu.id, bal - 1);
                                  await onRefresh();
                                  setBusyId(null);
                                }}
                                className="w-6 h-6 inline-flex items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
                                title="کسر ۱ جلسه"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span
                                className={`min-w-[52px] text-center font-mono text-xs tabular-nums ${
                                  lowBal ? 'text-amber-700 font-semibold' : 'text-slate-800'
                                }`}
                              >
                                {bal} جلسه
                              </span>
                              <button
                                type="button"
                                disabled={busyId === stu.id}
                                onClick={async () => {
                                  setBusyId(stu.id);
                                  await adjustStudentBalance(stu.id, bal + 1);
                                  await onRefresh();
                                  setBusyId(null);
                                }}
                                className="w-6 h-6 inline-flex items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
                                title="افزودن ۱ جلسه"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                          </td>
                          <td className="py-3.5 px-4">
                            <input
                              type="date"
                              dir="ltr"
                              disabled={busyId === stu.id}
                              value={stu.nextFollowUp || ''}
                              onChange={async (e) => {
                                setBusyId(stu.id);
                                await updateStudentQuickFields(stu.id, {
                                  nextFollowUp: e.target.value,
                                });
                                await onRefresh();
                                setBusyId(null);
                              }}
                              className={`px-2 py-1 text-xs font-mono border rounded-md ${
                                followOverdue
                                  ? 'bg-amber-50 border-amber-200 text-amber-800'
                                  : 'bg-white border-slate-200 text-slate-600'
                              }`}
                            />
                          </td>
                          <td className="py-3.5 px-5">
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => handleCopyRenewal(stu)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100 cursor-pointer whitespace-nowrap"
                                title="کپی پیام یادآوری تمدید شهریه"
                              >
                                {copiedId === `renew-${stu.id}` ? (
                                  <Check className="w-3 h-3 text-emerald-600" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                                <span>یادآوری شهریه</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => onOpenStudent(stu)}
                                className="text-xs font-medium text-[#1D4ED8] hover:underline whitespace-nowrap cursor-pointer"
                              >
                                پرونده
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
