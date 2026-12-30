import { useMemo, useState } from 'react';
import {
  Check,
  ClipboardCheck,
  Copy,
  Download,
  FolderOpen,
  Pencil,
  Phone,
  Plus,
  Search,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import type { CefrLevel, LeadRecord, LeadStage, StudentRecord } from '../types';
import {
  addDaysIsoDate,
  buildLeadFollowUpMessage,
  copyToClipboard,
  exportLeadsToCsv,
  formatMoney,
  LEAD_SOURCES,
  LEAD_STAGE_LABELS,
  todayIsoDate,
} from '../lib/formatters';
import { createLead, createStudent, removeLead, updateLead } from '../lib/store';
import { logActivity } from '../lib/docsClient';

const LEVELS: CefrLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1'];
const STAGES: LeadStage[] = ['new', 'contacted', 'placement', 'trial', 'enrolled', 'lost'];

interface CrmPipelineViewProps {
  leads: LeadRecord[];
  students: StudentRecord[];
  onRefresh: () => Promise<void>;
  onStartPlacement: (candidateName: string) => void;
  onOpenStudent: (student: StudentRecord) => void;
}

export function CrmPipelineView({
  leads,
  students,
  onRefresh,
  onStartPlacement,
  onOpenStudent,
}: CrmPipelineViewProps) {
  const [viewMode, setViewMode] = useState<'kanban' | 'table'>('kanban');
  const [stageFilter, setStageFilter] = useState<'all' | LeadStage>('all');
  const [onlyDue, setOnlyDue] = useState(false);
  const [sourceFilter, setSourceFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showSourceStats, setShowSourceStats] = useState(false);

  const [draggedLeadId, setDraggedLeadId] = useState<string | null>(null);
  const [dragOverStage, setDragOverStage] = useState<LeadStage | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [editingLead, setEditingLead] = useState<LeadRecord | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [targetLevel, setTargetLevel] = useState<CefrLevel>('A1');
  const [stage, setStage] = useState<LeadStage>('new');
  const [source, setSource] = useState(LEAD_SOURCES[0]);
  const [interest, setInterest] = useState('');
  const [nextFollowUp, setNextFollowUp] = useState('');
  const [expectedValue, setExpectedValue] = useState('');
  const [notes, setNotes] = useState('');

  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedPhoneId, setCopiedPhoneId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const today = todayIsoDate();

  const findLinkedStudent = (lead: LeadRecord): StudentRecord | undefined => {
    const cleanPhone = lead.phone.trim();
    const cleanName = lead.name.trim().toLowerCase();
    return students.find(
      (s) =>
        (cleanPhone && s.phone && s.phone.trim() === cleanPhone) ||
        s.name.trim().toLowerCase() === cleanName
    );
  };

  const openNew = (defaultStage: LeadStage = 'new') => {
    setEditingLead(null);
    setName('');
    setPhone('');
    setEmail('');
    setTargetLevel('A1');
    setStage(defaultStage);
    setSource(LEAD_SOURCES[0]);
    setInterest('');
    setNextFollowUp(addDaysIsoDate(today, 1));
    setExpectedValue('');
    setNotes('');
    setError(null);
    setShowForm(true);
  };

  const openEdit = (lead: LeadRecord) => {
    setEditingLead(lead);
    setName(lead.name);
    setPhone(lead.phone);
    setEmail(lead.email || '');
    setTargetLevel(lead.targetLevel);
    setStage(lead.stage);
    setSource(lead.source || LEAD_SOURCES[0]);
    setInterest(lead.interest);
    setNextFollowUp(lead.nextFollowUp || '');
    setExpectedValue(lead.expectedValue ? String(lead.expectedValue) : '');
    setNotes(lead.notes);
    setError(null);
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('نام متقاضی الزامی است.');
      return;
    }
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const parsedVal = expectedValue.trim() ? Number(expectedValue.replace(/,/g, '')) : undefined;
      const payload = {
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim(),
        targetLevel,
        stage,
        source,
        interest: interest.trim(),
        nextFollowUp: nextFollowUp.trim(),
        expectedValue: parsedVal && Number.isFinite(parsedVal) && parsedVal >= 0 ? parsedVal : undefined,
        notes: notes.trim(),
      };
      if (editingLead) {
        await updateLead(editingLead.id, payload);
        void logActivity({
          entityType: 'lead',
          entityId: editingLead.id,
          entityName: payload.name,
          action: 'ویرایش سرنخ',
          details: `${LEAD_STAGE_LABELS[payload.stage]} · ${payload.source}`,
        });
        setNotice(`اطلاعات «${payload.name}» به‌روزرسانی شد.`);
      } else {
        await createLead(payload);
        void logActivity({
          entityType: 'lead',
          entityId: `new-${Date.now()}`,
          entityName: payload.name,
          action: 'ثبت سرنخ جدید',
          details: `${payload.targetLevel} · ${payload.source}`,
        });
        setNotice(`«${payload.name}» در پایپ‌لاین CRM ثبت شد.`);
      }
      setShowForm(false);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در ذخیره سرنخ.');
    } finally {
      setSaving(false);
    }
  };

  const handleStageChange = async (lead: LeadRecord, nextStage: LeadStage) => {
    if (lead.stage === nextStage) return;
    setBusyId(lead.id);
    setError(null);
    try {
      await updateLead(lead.id, { stage: nextStage });
      void logActivity({
        entityType: 'lead',
        entityId: lead.id,
        entityName: lead.name,
        action: 'تغییر مرحله CRM',
        details: `${LEAD_STAGE_LABELS[lead.stage]} ← ${LEAD_STAGE_LABELS[nextStage]}`,
      });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در تغییر مرحله.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDropOnStage = async (targetStage: LeadStage) => {
    setDragOverStage(null);
    if (!draggedLeadId) return;
    const lead = leads.find((l) => l.id === draggedLeadId);
    setDraggedLeadId(null);
    if (!lead || lead.stage === targetStage) return;
    await handleStageChange(lead, targetStage);
  };

  const handleSnoozeFollowUp = async (lead: LeadRecord, days: number) => {
    setBusyId(lead.id);
    setError(null);
    try {
      const nextDate = addDaysIsoDate(today, days);
      await updateLead(lead.id, { nextFollowUp: nextDate });
      setNotice(`پیگیری بعدی «${lead.name}» به ${nextDate} منتقل شد.`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در تغییر تاریخ پیگیری.');
    } finally {
      setBusyId(null);
    }
  };

  const handleConvertToStudent = async (lead: LeadRecord) => {
    const existing = findLinkedStudent(lead);
    if (existing) {
      await updateLead(lead.id, { stage: 'enrolled' });
      setNotice(`«${existing.name}» قبلاً در لیست زبان‌آموزان ثبت شده است؛ مرحله به «ثبت‌نام‌شده» تغییر کرد.`);
      await onRefresh();
      return;
    }

    setBusyId(lead.id);
    setError(null);
    setNotice(null);
    try {
      await createStudent({
        name: lead.name,
        cefrLevel: lead.targetLevel,
        goal: lead.interest || 'دوره آموزش اسپانیایی',
        notes: lead.notes || `تبدیل‌شده از CRM (${lead.source})`,
        phone: lead.phone,
        email: lead.email || '',
        status: 'active',
        classType: 'private',
        source: lead.source,
        sessionsBalance: 0,
      });
      await updateLead(lead.id, { stage: 'enrolled' });
      void logActivity({
        entityType: 'student',
        entityId: lead.id,
        entityName: lead.name,
        action: 'تبدیل سرنخ به زبان‌آموز',
        details: `سطح ${lead.targetLevel} · ${lead.source}`,
      });
      setNotice(`«${lead.name}» با موفقیت به لیست زبان‌آموزان اضافه شد.`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در تبدیل به زبان‌آموز.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    setError(null);
    try {
      await removeLead(id);
      setConfirmDeleteId(null);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در حذف سرنخ.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCopyFollowUp = async (lead: LeadRecord) => {
    const msg = buildLeadFollowUpMessage(lead);
    const ok = await copyToClipboard(msg);
    if (ok) {
      setCopiedId(lead.id);
      setTimeout(() => setCopiedId(null), 1800);
    }
  };

  const handleCopyPhone = async (lead: LeadRecord) => {
    if (!lead.phone) return;
    const ok = await copyToClipboard(lead.phone);
    if (ok) {
      setCopiedPhoneId(lead.id);
      setTimeout(() => setCopiedPhoneId(null), 1500);
    }
  };

  const filteredLeads = useMemo(() => {
    return leads.filter((lead) => {
      const matchesStage = stageFilter === 'all' || lead.stage === stageFilter;
      const matchesSource = sourceFilter === 'all' || lead.source === sourceFilter;
      const isDue =
        lead.stage !== 'enrolled' &&
        lead.stage !== 'lost' &&
        Boolean(lead.nextFollowUp && lead.nextFollowUp <= today);
      const matchesDue = !onlyDue || isDue;
      const q = searchQuery.trim().toLowerCase();
      const matchesQuery =
        !q ||
        lead.name.toLowerCase().includes(q) ||
        lead.phone.toLowerCase().includes(q) ||
        lead.interest.toLowerCase().includes(q) ||
        lead.source.toLowerCase().includes(q) ||
        lead.notes.toLowerCase().includes(q);
      return matchesStage && matchesSource && matchesDue && matchesQuery;
    });
  }, [leads, stageFilter, sourceFilter, onlyDue, searchQuery, today]);

  const openPipelineLeads = leads.filter((l) => l.stage !== 'enrolled' && l.stage !== 'lost');
  const dueFollowUps = openPipelineLeads.filter((l) => l.nextFollowUp && l.nextFollowUp <= today);
  const enrolledCount = leads.filter((l) => l.stage === 'enrolled').length;
  const conversionRate = leads.length > 0 ? Math.round((enrolledCount / leads.length) * 100) : 0;
  const pipelineValue = openPipelineLeads.reduce((sum, l) => sum + (l.expectedValue || 0), 0);

  const sourceStats = useMemo(() => {
    const map = new Map<string, { source: string; total: number; enrolled: number; value: number }>();
    for (const l of leads) {
      const key = l.source || 'سایر';
      const entry = map.get(key) || { source: key, total: 0, enrolled: 0, value: 0 };
      entry.total += 1;
      if (l.stage === 'enrolled') entry.enrolled += 1;
      if (l.stage !== 'lost' && l.expectedValue) entry.value += l.expectedValue;
      map.set(key, entry);
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [leads]);

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">سرنخ‌های فعال در پایپ‌لاین</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {openPipelineLeads.length}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOnlyDue((v) => !v)}
          className={`text-right border rounded-xl p-5 transition-colors cursor-pointer ${
            onlyDue
              ? 'bg-amber-50 border-amber-300'
              : 'bg-white border-slate-200 hover:border-amber-300'
          }`}
        >
          <p className={`text-xs ${onlyDue || dueFollowUps.length > 0 ? 'text-amber-800' : 'text-slate-500'}`}>
            پیگیری امروز یا معوق
          </p>
          <p
            className={`text-2xl font-bold font-mono tabular-nums mt-1 ${
              dueFollowUps.length > 0 ? 'text-amber-900' : 'text-slate-900'
            }`}
          >
            {dueFollowUps.length}
          </p>
        </button>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">ثبت‌نام‌شده (نرخ تبدیل)</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
            {enrolledCount}
            <span className="text-xs font-normal text-slate-500 mr-1.5">({conversionRate}٪)</span>
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">ارزش برآوردی پایپ‌لاین باز</p>
          <p className="text-lg sm:text-xl font-bold tabular-nums text-slate-900 mt-1.5">
            {pipelineValue > 0 ? formatMoney(pipelineValue, 'تومان') : '—'}
          </p>
        </div>
      </div>

      {/* Collapsible Source Breakdown */}
      {sourceStats.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <button
            type="button"
            onClick={() => setShowSourceStats((v) => !v)}
            className="w-full px-5 py-3.5 flex items-center justify-between text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
          >
            <span>تحلیل کانال‌های جذب ({sourceStats.length} منبع)</span>
            <span className="text-slate-400 font-normal">
              {showSourceStats ? 'بستن' : 'مشاهده جزئیات'}
            </span>
          </button>
          {showSourceStats && (
            <div className="px-5 pb-4 pt-1 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {sourceStats.map((row) => {
                const rate = row.total > 0 ? Math.round((row.enrolled / row.total) * 100) : 0;
                const active = sourceFilter === row.source;
                return (
                  <button
                    key={row.source}
                    type="button"
                    onClick={() => setSourceFilter(active ? 'all' : row.source)}
                    className={`text-right p-3 rounded-lg transition-colors cursor-pointer ${
                      active ? 'bg-blue-50' : 'bg-slate-50 hover:bg-slate-100/80'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-900">{row.source}</span>
                      <span className="font-mono tabular-nums text-slate-500">
                        {row.enrolled}/{row.total} تبدیل ({rate}٪)
                      </span>
                    </div>
                    <div className="h-1.5 bg-slate-200/80 rounded-full overflow-hidden mt-2">
                      <div
                        className="h-full bg-[#1D4ED8] rounded-full"
                        style={{ width: `${Math.max(row.total > 0 ? 6 : 0, rate)}%` }}
                      />
                    </div>
                    {row.value > 0 && (
                      <p className="text-[11px] text-slate-500 mt-1.5 tabular-nums">
                        ارزش ثبت‌شده: {formatMoney(row.value, 'تومان')}
                      </p>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
            <button
              type="button"
              onClick={() => setViewMode('kanban')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                viewMode === 'kanban' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              برد پایپ‌لاین
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                viewMode === 'table' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              نمای جدولی
            </button>
          </div>

          <div className="relative w-full sm:w-56">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="جستجوی نام، تماس یا هدف..."
              className="w-full pr-9 pl-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
            />
          </div>

          <select
            aria-label="فیلتر منبع جذب"
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:border-[#1D4ED8]"
          >
            <option value="all">همه کانال‌ها</option>
            {LEAD_SOURCES.map((src) => (
              <option key={src} value={src}>
                {src}
              </option>
            ))}
          </select>

          {onlyDue && (
            <button
              type="button"
              onClick={() => setOnlyDue(false)}
              className="text-xs text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1.5 rounded-lg hover:bg-amber-100 cursor-pointer"
            >
              فقط پیگیری امروز/معوق ×
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={leads.length === 0}
            onClick={() =>
              exportLeadsToCsv(
                leads.map((l) => ({
                  ...l,
                  stage: LEAD_STAGE_LABELS[l.stage],
                }))
              )
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>خروجی اکسل</span>
          </button>
          <button
            type="button"
            onClick={() => openNew('new')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>ثبت متقاضی جدید</span>
          </button>
        </div>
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

      {/* Create/Edit Lead Form */}
      {showForm && (
        <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-slate-900">
              {editingLead ? 'ویرایش سرنخ CRM' : 'ثبت متقاضی جدید'}
            </h3>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700">نام و نام خانوادگی *</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="مثلاً: مریم کریمی"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700">شماره تماس / آیدی تلگرام</label>
              <input
                type="text"
                dir="ltr"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+98 912... / @username"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700">ایمیل (اختیاری)</label>
              <input
                type="email"
                dir="ltr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700">مرحله پیگیری</label>
              <select
                value={stage}
                onChange={(e) => setStage(e.target.value as LeadStage)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
              >
                {STAGES.map((st) => (
                  <option key={st} value={st}>
                    {LEAD_STAGE_LABELS[st]}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700">سطح تخمینی</label>
              <select
                value={targetLevel}
                onChange={(e) => setTargetLevel(e.target.value as CefrLevel)}
                className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
              >
                {LEVELS.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700">منبع آشنایی</label>
              <select
                value={source}
                onChange={(e) => setSource(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
              >
                {LEAD_SOURCES.map((src) => (
                  <option key={src} value={src}>
                    {src}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700">تاریخ پیگیری بعدی</label>
              <input
                type="date"
                dir="ltr"
                value={nextFollowUp}
                onChange={(e) => setNextFollowUp(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2 space-y-1">
              <label className="text-xs font-medium text-slate-700">هدف / دوره مدنظر</label>
              <input
                type="text"
                value={interest}
                onChange={(e) => setInterest(e.target.value)}
                placeholder="مثلاً: کلاس خصوصی مکالمه برای مهاجرت به مادرید"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-slate-700">ارزش برآوردی (تومان)</label>
              <input
                type="number"
                min={0}
                dir="ltr"
                value={expectedValue}
                onChange={(e) => setExpectedValue(e.target.value)}
                placeholder="مثلاً 3500000"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-slate-700">یادداشت تماس و پیگیری</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="خلاصه مکالمه، زمان مناسب کلاس یا درخواست تخفیف..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8] resize-none"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-xs font-semibold text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] disabled:opacity-60 cursor-pointer"
            >
              {saving ? 'در حال ذخیره...' : editingLead ? 'ذخیره تغییرات' : 'ثبت در پایپ‌لاین'}
            </button>
          </div>
        </form>
      )}

      {/* Kanban Pipeline View with Drag & Drop */}
      {viewMode === 'kanban' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 items-start">
          {STAGES.map((colStage) => {
            const items = filteredLeads.filter((l) => l.stage === colStage);
            const colValue = items.reduce((sum, l) => sum + (l.expectedValue || 0), 0);
            const isOver = dragOverStage === colStage;
            return (
              <section
                key={colStage}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragOverStage !== colStage) setDragOverStage(colStage);
                }}
                onDragLeave={() => {
                  if (dragOverStage === colStage) setDragOverStage(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  handleDropOnStage(colStage);
                }}
                className={`rounded-xl p-3.5 space-y-3 min-h-[170px] transition-colors border ${
                  isOver
                    ? 'bg-blue-50/70 border-[#1D4ED8]/50'
                    : 'bg-slate-100/70 border-transparent'
                }`}
              >
                <div className="flex items-center justify-between px-1">
                  <div>
                    <h3 className="text-xs font-semibold text-slate-800">
                      {LEAD_STAGE_LABELS[colStage]}
                    </h3>
                    {colValue > 0 && (
                      <p className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                        {formatMoney(colValue, 'تومان')}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-mono tabular-nums text-slate-500">
                      {items.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => openNew(colStage)}
                      className="text-slate-400 hover:text-[#1D4ED8] cursor-pointer"
                      title="افزودن به این مرحله"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {items.length === 0 ? (
                  <p className="text-[11px] text-slate-400 text-center py-6">
                    کارت را اینجا رها کنید یا مورد جدید بسازید
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {items.map((lead) => {
                      const overdue =
                        lead.stage !== 'enrolled' &&
                        lead.stage !== 'lost' &&
                        lead.nextFollowUp &&
                        lead.nextFollowUp <= today;
                      const linkedStudent = findLinkedStudent(lead);
                      return (
                        <div
                          key={lead.id}
                          draggable
                          onDragStart={() => setDraggedLeadId(lead.id)}
                          onDragEnd={() => {
                            setDraggedLeadId(null);
                            setDragOverStage(null);
                          }}
                          className={`bg-white border border-slate-200 rounded-xl p-4 space-y-2.5 cursor-grab active:cursor-grabbing ${
                            draggedLeadId === lead.id ? 'opacity-50' : ''
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-slate-900 truncate">
                                {lead.name}
                              </p>
                              <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                                <span className="font-mono">{lead.targetLevel}</span>
                                <span aria-hidden="true" className="mx-1.5">·</span>
                                <span>{lead.source}</span>
                              </p>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => openEdit(lead)}
                                className="p-1 text-slate-400 hover:text-slate-800 cursor-pointer"
                                title="ویرایش"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              {confirmDeleteId === lead.id ? (
                                <div className="flex items-center gap-1 text-[11px]">
                                  <button
                                    type="button"
                                    disabled={busyId === lead.id}
                                    onClick={() => handleDelete(lead.id)}
                                    className="text-red-700 font-semibold hover:underline cursor-pointer"
                                  >
                                    حذف؟
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteId(null)}
                                    className="text-slate-500 hover:text-slate-800 cursor-pointer"
                                  >
                                    ×
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(lead.id)}
                                  className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                                  title="حذف"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>

                          {lead.phone && (
                            <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
                              <span className="font-mono truncate" dir="ltr">
                                {lead.phone}
                              </span>
                              <div className="flex items-center gap-1 shrink-0">
                                {lead.phone.replace(/[^\d+]/g, '').length >= 7 && (
                                  <a
                                    href={`tel:${lead.phone.replace(/[^\d+]/g, '')}`}
                                    className="p-1 text-slate-400 hover:text-[#1D4ED8]"
                                    title="تماس تلفنی"
                                  >
                                    <Phone className="w-3 h-3" />
                                  </a>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleCopyPhone(lead)}
                                  className="p-1 text-slate-400 hover:text-[#1D4ED8] cursor-pointer"
                                  title="کپی شماره"
                                >
                                  {copiedPhoneId === lead.id ? (
                                    <Check className="w-3 h-3 text-emerald-600" />
                                  ) : (
                                    <Copy className="w-3 h-3" />
                                  )}
                                </button>
                              </div>
                            </div>
                          )}

                          {lead.interest && (
                            <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                              {lead.interest}
                            </p>
                          )}

                          {lead.notes && (
                            <p className="text-[11px] text-slate-500 line-clamp-1">
                              {lead.notes}
                            </p>
                          )}

                          {(lead.nextFollowUp || lead.expectedValue) && (
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] tabular-nums">
                              {lead.nextFollowUp && (
                                <div className="flex items-center gap-1.5">
                                  <span className={overdue ? 'text-amber-700 font-medium' : 'text-slate-500'}>
                                    پیگیری: <span className="font-mono" dir="ltr">{lead.nextFollowUp}</span>
                                  </span>
                                  {overdue && (
                                    <button
                                      type="button"
                                      disabled={busyId === lead.id}
                                      onClick={() => handleSnoozeFollowUp(lead, 2)}
                                      className="text-[10px] text-amber-800 hover:underline cursor-pointer"
                                      title="انتقال پیگیری به ۲ روز بعد"
                                    >
                                      (+۲ روز)
                                    </button>
                                  )}
                                </div>
                              )}
                              {lead.expectedValue ? (
                                <span className="text-slate-700 font-medium">
                                  {formatMoney(lead.expectedValue, 'تومان')}
                                </span>
                              ) : null}
                            </div>
                          )}

                          <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                            <select
                              aria-label="تغییر مرحله"
                              disabled={busyId === lead.id}
                              value={lead.stage}
                              onChange={(e) => handleStageChange(lead, e.target.value as LeadStage)}
                              className="px-2 py-1 text-[11px] bg-slate-50 border border-slate-200 rounded-md text-slate-700 focus:outline-none"
                            >
                              {STAGES.map((st) => (
                                <option key={st} value={st}>
                                  {LEAD_STAGE_LABELS[st]}
                                </option>
                              ))}
                            </select>

                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleCopyFollowUp(lead)}
                                className="p-1.5 text-slate-500 hover:text-[#1D4ED8] bg-slate-50 rounded-md cursor-pointer"
                                title="کپی پیام پیگیری متناسب با مرحله"
                              >
                                {copiedId === lead.id ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                              <button
                                type="button"
                                onClick={() => onStartPlacement(lead.name)}
                                className="p-1.5 text-slate-500 hover:text-[#1D4ED8] bg-slate-50 rounded-md cursor-pointer"
                                title="تعیین سطح"
                              >
                                <ClipboardCheck className="w-3.5 h-3.5" />
                              </button>
                              {linkedStudent ? (
                                <button
                                  type="button"
                                  onClick={() => onOpenStudent(linkedStudent)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-md hover:bg-emerald-100 cursor-pointer whitespace-nowrap"
                                >
                                  <FolderOpen className="w-3 h-3" />
                                  <span>پرونده</span>
                                </button>
                              ) : (
                                lead.stage !== 'enrolled' && (
                                  <button
                                    type="button"
                                    disabled={busyId === lead.id}
                                    onClick={() => handleConvertToStudent(lead)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-[#1D4ED8] text-white rounded-md hover:bg-[#1E40AF] cursor-pointer whitespace-nowrap"
                                  >
                                    <UserPlus className="w-3 h-3" />
                                    <span>تبدیل به شاگرد</span>
                                  </button>
                                )
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setStageFilter('all')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                stageFilter === 'all' ? 'bg-slate-100 text-slate-900' : 'text-slate-500'
              }`}
            >
              همه ({leads.length})
            </button>
            {STAGES.map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStageFilter(st)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                  stageFilter === st ? 'bg-slate-100 text-slate-900' : 'text-slate-500'
                }`}
              >
                {LEAD_STAGE_LABELS[st]} ({leads.filter((l) => l.stage === st).length})
              </button>
            ))}
          </div>

          {filteredLeads.length === 0 ? (
            <p className="text-sm text-slate-500 text-center py-10">متقاضی‌ای پیدا نشد.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500 bg-slate-50/70">
                    <th className="py-3 px-4 text-right font-medium">نام</th>
                    <th className="py-3 px-4 text-right font-medium">تماس</th>
                    <th className="py-3 px-3 text-right font-medium">سطح</th>
                    <th className="py-3 px-4 text-right font-medium">مرحله</th>
                    <th className="py-3 px-4 text-right font-medium">منبع</th>
                    <th className="py-3 px-4 text-right font-medium">ارزش برآوردی</th>
                    <th className="py-3 px-4 text-right font-medium">پیگیری</th>
                    <th className="py-3 px-4 text-left font-medium">عملیات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredLeads.map((lead) => {
                    const overdue =
                      lead.stage !== 'enrolled' &&
                      lead.stage !== 'lost' &&
                      lead.nextFollowUp &&
                      lead.nextFollowUp <= today;
                    const linkedStudent = findLinkedStudent(lead);
                    return (
                      <tr key={lead.id} className="hover:bg-slate-50/60">
                        <td className="py-3 px-4 font-medium text-slate-900">
                          <div>{lead.name}</div>
                          {lead.interest && (
                            <div className="text-xs font-normal text-slate-500 truncate max-w-[200px]">
                              {lead.interest}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-slate-600" dir="ltr">
                          {lead.phone || '—'}
                        </td>
                        <td className="py-3 px-3 font-mono text-xs text-slate-700">{lead.targetLevel}</td>
                        <td className="py-3 px-4">
                          <select
                            disabled={busyId === lead.id}
                            value={lead.stage}
                            onChange={(e) => handleStageChange(lead, e.target.value as LeadStage)}
                            className="px-2 py-1 text-xs bg-slate-50 border border-slate-200 rounded-md"
                          >
                            {STAGES.map((st) => (
                              <option key={st} value={st}>
                                {LEAD_STAGE_LABELS[st]}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600">{lead.source}</td>
                        <td className="py-3 px-4 text-xs text-slate-700 tabular-nums whitespace-nowrap">
                          {lead.expectedValue ? formatMoney(lead.expectedValue, 'تومان') : '—'}
                        </td>
                        <td
                          className={`py-3 px-4 font-mono text-xs whitespace-nowrap ${
                            overdue ? 'text-amber-700 font-semibold' : 'text-slate-600'
                          }`}
                          dir="ltr"
                        >
                          {lead.nextFollowUp || '—'}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleCopyFollowUp(lead)}
                              className="p-1 text-slate-400 hover:text-[#1D4ED8] cursor-pointer"
                              title="کپی پیام پیگیری"
                            >
                              {copiedId === lead.id ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => onStartPlacement(lead.name)}
                              className="p-1 text-slate-400 hover:text-[#1D4ED8] cursor-pointer"
                              title="تعیین سطح"
                            >
                              <ClipboardCheck className="w-3.5 h-3.5" />
                            </button>
                            {linkedStudent ? (
                              <button
                                type="button"
                                onClick={() => onOpenStudent(linkedStudent)}
                                className="text-xs font-medium text-emerald-700 hover:underline whitespace-nowrap cursor-pointer px-1"
                              >
                                پرونده
                              </button>
                            ) : (
                              lead.stage !== 'enrolled' && (
                                <button
                                  type="button"
                                  disabled={busyId === lead.id}
                                  onClick={() => handleConvertToStudent(lead)}
                                  className="text-xs font-medium text-[#1D4ED8] hover:underline whitespace-nowrap cursor-pointer px-1"
                                >
                                  تبدیل
                                </button>
                              )
                            )}
                            <button
                              type="button"
                              onClick={() => openEdit(lead)}
                              className="p-1 text-slate-400 hover:text-slate-800 cursor-pointer"
                              title="ویرایش"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            {confirmDeleteId === lead.id ? (
                              <div className="flex items-center gap-1 text-[11px]">
                                <button
                                  type="button"
                                  onClick={() => handleDelete(lead.id)}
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
                                onClick={() => setConfirmDeleteId(lead.id)}
                                className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                                title="حذف"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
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
      )}
    </div>
  );
}
