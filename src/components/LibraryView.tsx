import { useState } from 'react';
import { Download, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import type {
  CefrLevel,
  ClassFormat,
  MaterialKind,
  MaterialRecord,
  StudentRecord,
  StudentStatus,
} from '../types';
import {
  CLASS_FORMAT_LABELS,
  downloadTextFile,
  exportStudentsToCsv,
  formatPersianDate,
  LEAD_SOURCES,
  MATERIAL_KIND_LABELS,
  STUDENT_STATUS_LABELS,
} from '../lib/formatters';
import { createStudent, removeMaterial, removeStudent, updateStudent } from '../lib/store';

const LEVELS: CefrLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1'];
const STATUS_OPTIONS: StudentStatus[] = ['active', 'trial', 'paused', 'graduated'];
const FORMAT_OPTIONS: ClassFormat[] = ['private', 'group', 'online'];

interface LibraryViewProps {
  materials: MaterialRecord[];
  students: StudentRecord[];
  initialSubTab?: 'materials' | 'students';
  onOpenMaterial: (item: MaterialRecord) => void;
  onOpenStudent?: (student: StudentRecord) => void;
  onRefresh: () => Promise<void>;
}

export function LibraryView({
  materials,
  students,
  initialSubTab = 'materials',
  onOpenMaterial,
  onOpenStudent,
  onRefresh,
}: LibraryViewProps) {
  const [subTab, setSubTab] = useState<'materials' | 'students'>(initialSubTab);
  const [kindFilter, setKindFilter] = useState<'all' | MaterialKind>('all');
  const [levelFilter, setLevelFilter] = useState<'all' | CefrLevel>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [stuSearchQuery, setStuSearchQuery] = useState('');
  const [stuLevelFilter, setStuLevelFilter] = useState<'all' | CefrLevel>('all');
  const [stuStatusFilter, setStuStatusFilter] = useState<'all' | StudentStatus>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Student form state
  const [showStudentForm, setShowStudentForm] = useState(false);
  const [editingStudent, setEditingStudent] = useState<StudentRecord | null>(null);
  const [stuName, setStuName] = useState('');
  const [stuLevel, setStuLevel] = useState<CefrLevel>('A1');
  const [stuGoal, setStuGoal] = useState('');
  const [stuNotes, setStuNotes] = useState('');
  const [stuPhone, setStuPhone] = useState('');
  const [stuEmail, setStuEmail] = useState('');
  const [stuStatus, setStuStatus] = useState<StudentStatus>('active');
  const [stuClassType, setStuClassType] = useState<ClassFormat>('private');
  const [stuSchedule, setStuSchedule] = useState('');
  const [stuTuition, setStuTuition] = useState('');
  const [stuBalance, setStuBalance] = useState('');
  const [stuFollowUp, setStuFollowUp] = useState('');
  const [stuSource, setStuSource] = useState('');
  const [stuSaving, setStuSaving] = useState(false);

  const filteredMaterials = materials.filter((item) => {
    const matchesKind = kindFilter === 'all' || item.kind === kindFilter;
    const matchesLevel = levelFilter === 'all' || item.cefrLevel === levelFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      item.title.toLowerCase().includes(q) ||
      item.topic.toLowerCase().includes(q) ||
      (item.studentName || '').toLowerCase().includes(q);
    return matchesKind && matchesLevel && matchesSearch;
  });

  const filteredStudents = students.filter((stu) => {
    const matchesStatus = stuStatusFilter === 'all' || (stu.status || 'active') === stuStatusFilter;
    const matchesLevel = stuLevelFilter === 'all' || stu.cefrLevel === stuLevelFilter;
    const q = stuSearchQuery.trim().toLowerCase();
    const matchesSearch =
      !q ||
      stu.name.toLowerCase().includes(q) ||
      (stu.phone || '').toLowerCase().includes(q) ||
      (stu.goal || '').toLowerCase().includes(q) ||
      (stu.schedule || '').toLowerCase().includes(q);
    return matchesStatus && matchesLevel && matchesSearch;
  });

  const handleExportLibraryJson = () => {
    downloadTextFile(
      'taller-espanol-library.json',
      JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          students,
          materials,
        },
        null,
        2
      ),
      'application/json'
    );
  };

  const handleExportStudentsCsv = () => {
    const rows = students.map((stu) => {
      const stuGrades = materials.filter(
        (m) => m.kind === 'grading' && m.studentId === stu.id && typeof m.score === 'number'
      );
      const gradedCount = materials.filter((m) => m.kind === 'grading' && m.studentId === stu.id).length;
      const avgScore =
        stuGrades.length > 0
          ? String(Math.round(stuGrades.reduce((sum, g) => sum + (g.score || 0), 0) / stuGrades.length))
          : '—';
      return {
        name: stu.name,
        cefrLevel: stu.cefrLevel,
        status: STUDENT_STATUS_LABELS[stu.status || 'active'],
        phone: stu.phone || '',
        schedule: stu.schedule || '',
        sessionsBalance: stu.sessionsBalance,
        goal: stu.goal || '',
        notes: stu.notes || '',
        gradedCount,
        avgScore,
      };
    });
    exportStudentsToCsv(rows);
  };

  const handleDeleteMaterial = async (id: string) => {
    setDeletingId(id);
    setError(null);
    try {
      await removeMaterial(id);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در حذف مورد.');
    } finally {
      setDeletingId(null);
    }
  };

  const openNewStudent = () => {
    setEditingStudent(null);
    setStuName('');
    setStuLevel('A1');
    setStuGoal('');
    setStuNotes('');
    setStuPhone('');
    setStuEmail('');
    setStuStatus('active');
    setStuClassType('private');
    setStuSchedule('');
    setStuTuition('');
    setStuBalance('');
    setStuFollowUp('');
    setStuSource('');
    setShowStudentForm(true);
  };

  const openEditStudent = (stu: StudentRecord) => {
    setEditingStudent(stu);
    setStuName(stu.name);
    setStuLevel(stu.cefrLevel);
    setStuGoal(stu.goal);
    setStuNotes(stu.notes);
    setStuPhone(stu.phone || '');
    setStuEmail(stu.email || '');
    setStuStatus(stu.status || 'active');
    setStuClassType(stu.classType || 'private');
    setStuSchedule(stu.schedule || '');
    setStuTuition(typeof stu.tuitionPerSession === 'number' ? String(stu.tuitionPerSession) : '');
    setStuBalance(typeof stu.sessionsBalance === 'number' ? String(stu.sessionsBalance) : '');
    setStuFollowUp(stu.nextFollowUp || '');
    setStuSource(stu.source || '');
    setShowStudentForm(true);
  };

  const handleSaveStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stuName.trim()) {
      setError('نام زبان‌آموز الزامی است.');
      return;
    }
    const payload = {
      name: stuName,
      cefrLevel: stuLevel,
      goal: stuGoal,
      notes: stuNotes,
      phone: stuPhone.trim() || undefined,
      email: stuEmail.trim() || undefined,
      status: stuStatus,
      classType: stuClassType,
      schedule: stuSchedule.trim() || undefined,
      tuitionPerSession: stuTuition.trim() !== '' ? Number(stuTuition) : undefined,
      sessionsBalance: stuBalance.trim() !== '' ? Number(stuBalance) : undefined,
      nextFollowUp: stuFollowUp.trim() || undefined,
      source: stuSource.trim() || undefined,
    };
    setStuSaving(true);
    setError(null);
    try {
      if (editingStudent) {
        await updateStudent(editingStudent.id, payload);
      } else {
        await createStudent(payload);
      }
      setShowStudentForm(false);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در ذخیره اطلاعات زبان‌آموز.');
    } finally {
      setStuSaving(false);
    }
  };

  const handleDeleteStudent = async (id: string) => {
    setDeletingId(id);
    setError(null);
    try {
      await removeStudent(id);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در حذف زبان‌آموز.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
          <button
            type="button"
            onClick={() => setSubTab('materials')}
            className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors cursor-pointer ${
              subTab === 'materials' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            کتابخانه محتوا ({materials.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('students')}
            className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors cursor-pointer ${
              subTab === 'students' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            زبان‌آموزان ({students.length})
          </button>
        </div>

        {subTab === 'materials' ? (
          <button
            type="button"
            disabled={materials.length === 0 && students.length === 0}
            onClick={handleExportLibraryJson}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors w-fit whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>خروجی JSON</span>
          </button>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={students.length === 0}
              onClick={handleExportStudentsCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 transition-colors w-fit whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>خروجی اکسل (CSV)</span>
            </button>
            <button
              type="button"
              onClick={openNewStudent}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] transition-colors w-fit whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>افزودن زبان‌آموز</span>
            </button>
          </div>
        )}
      </div>

      {error && (
        <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-2.5">
          {error}
        </p>
      )}

      {subTab === 'materials' ? (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
                {(
                  [
                    ['all', 'همه'],
                    ['lesson_plan', 'طرح درس'],
                    ['worksheet', 'برگه تمرین'],
                    ['dialogue_deck', 'دیالوگ و کارت'],
                    ['grading', 'تصحیح تکلیف'],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setKindFilter(value)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      kindFilter === value ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <select
                aria-label="فیلتر سطح CEFR"
                value={levelFilter}
                onChange={(e) => setLevelFilter(e.target.value as 'all' | CefrLevel)}
                className="px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none focus:bg-white focus:border-[#1D4ED8]"
              >
                <option value="all">همه سطوح</option>
                {LEVELS.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>
            </div>

            <div className="relative w-full lg:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="جستجو در عنوان یا موضوع..."
                className="w-full pr-9 pl-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#1D4ED8]"
              />
            </div>
          </div>

          {filteredMaterials.length === 0 ? (
            <div className="p-12 text-center">
              <p className="text-sm font-medium text-slate-900 mb-1">موردی پیدا نشد</p>
              <p className="text-xs text-slate-500">
                پس از ساخت طرح درس، برگه تمرین، دیالوگ یا تصحیح تکلیف، دکمه «ذخیره» را بزنید تا اینجا نمایش داده شود.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredMaterials.map((item) => (
                <div
                  key={item.id}
                  onClick={() => onOpenMaterial(item)}
                  className="p-5 hover:bg-slate-50/80 transition-colors cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums">
                      <span>{MATERIAL_KIND_LABELS[item.kind]}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{item.cefrLevel}</span>
                      {item.studentName && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{item.studentName}</span>
                        </>
                      )}
                      {typeof item.score === 'number' && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-slate-700">نمره {item.score}/100</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>{formatPersianDate(item.updatedAt)}</span>
                    </div>
                    <h3 className="text-base font-semibold text-slate-900 truncate">{item.title}</h3>
                    <p className="text-sm text-slate-600 line-clamp-1">{item.summary}</p>
                  </div>

                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-xs font-medium text-[#1D4ED8] whitespace-nowrap">مشاهده</span>
                    {confirmDeleteId === item.id ? (
                      <div className="flex items-center gap-1.5 text-xs" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          disabled={deletingId === item.id}
                          onClick={async () => {
                            await handleDeleteMaterial(item.id);
                            setConfirmDeleteId(null);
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
                          لغو
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmDeleteId(item.id);
                        }}
                        className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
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
      ) : (
        <div className="space-y-5">
          {showStudentForm && (
            <form
              onSubmit={handleSaveStudent}
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold text-slate-900">
                  {editingStudent ? 'ویرایش اطلاعات زبان‌آموز' : 'افزودن زبان‌آموز جدید'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowStudentForm(false)}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="stu-name" className="block text-xs font-medium text-slate-700">
                    نام و نام خانوادگی
                  </label>
                  <input
                    id="stu-name"
                    type="text"
                    required
                    value={stuName}
                    onChange={(e) => setStuName(e.target.value)}
                    placeholder="مثلاً: سارا محمدی"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="stu-level" className="block text-xs font-medium text-slate-700">
                    سطح فعلی CEFR
                  </label>
                  <select
                    id="stu-level"
                    value={stuLevel}
                    onChange={(e) => setStuLevel(e.target.value as CefrLevel)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                  >
                    {LEVELS.map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="stu-goal" className="block text-xs font-medium text-slate-700">
                    هدف یادگیری
                  </label>
                  <input
                    id="stu-goal"
                    type="text"
                    value={stuGoal}
                    onChange={(e) => setStuGoal(e.target.value)}
                    placeholder="مثلاً: مهاجرت تحصیلی / آزمون DELE B1"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="stu-phone" className="block text-xs font-medium text-slate-700">
                    شماره تماس / واتساپ
                  </label>
                  <input
                    id="stu-phone"
                    type="text"
                    dir="ltr"
                    value={stuPhone}
                    onChange={(e) => setStuPhone(e.target.value)}
                    placeholder="0912..."
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8] text-left"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="stu-email" className="block text-xs font-medium text-slate-700">
                    ایمیل (اختیاری)
                  </label>
                  <input
                    id="stu-email"
                    type="email"
                    dir="ltr"
                    value={stuEmail}
                    onChange={(e) => setStuEmail(e.target.value)}
                    placeholder="student@example.com"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8] text-left"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="stu-source" className="block text-xs font-medium text-slate-700">
                    منبع آشنایی
                  </label>
                  <select
                    id="stu-source"
                    value={stuSource}
                    onChange={(e) => setStuSource(e.target.value)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                  >
                    <option value="">نامشخص</option>
                    {LEAD_SOURCES.map((src) => (
                      <option key={src} value={src}>
                        {src}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="stu-status" className="block text-xs font-medium text-slate-700">
                    وضعیت
                  </label>
                  <select
                    id="stu-status"
                    value={stuStatus}
                    onChange={(e) => setStuStatus(e.target.value as StudentStatus)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                  >
                    {STATUS_OPTIONS.map((st) => (
                      <option key={st} value={st}>
                        {STUDENT_STATUS_LABELS[st]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="stu-format" className="block text-xs font-medium text-slate-700">
                    نوع کلاس
                  </label>
                  <select
                    id="stu-format"
                    value={stuClassType}
                    onChange={(e) => setStuClassType(e.target.value as ClassFormat)}
                    className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                  >
                    {FORMAT_OPTIONS.map((fmt) => (
                      <option key={fmt} value={fmt}>
                        {CLASS_FORMAT_LABELS[fmt]}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="stu-schedule" className="block text-xs font-medium text-slate-700">
                    برنامه کلاس
                  </label>
                  <input
                    id="stu-schedule"
                    type="text"
                    value={stuSchedule}
                    onChange={(e) => setStuSchedule(e.target.value)}
                    placeholder="یکشنبه و سه‌شنبه ۱۸"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="stu-balance" className="block text-xs font-medium text-slate-700">
                    اعتبار جلسه
                  </label>
                  <input
                    id="stu-balance"
                    type="number"
                    min={0}
                    max={500}
                    value={stuBalance}
                    onChange={(e) => setStuBalance(e.target.value)}
                    placeholder="8"
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="stu-tuition" className="block text-xs font-medium text-slate-700">
                    شهریه هر جلسه (تومان)
                  </label>
                  <input
                    id="stu-tuition"
                    type="number"
                    min={0}
                    value={stuTuition}
                    onChange={(e) => setStuTuition(e.target.value)}
                    placeholder="450000"
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="md:col-span-2 space-y-1.5">
                  <label htmlFor="stu-notes" className="block text-xs font-medium text-slate-700">
                    یادداشت مدرس درباره نقاط قوت و ضعف
                  </label>
                  <textarea
                    id="stu-notes"
                    rows={2}
                    value={stuNotes}
                    onChange={(e) => setStuNotes(e.target.value)}
                    placeholder="مثلاً: در صرف افعال باقاعده قوی است؛ نیاز به تمرین بیشتر روی گذشته استمراری دارد."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8] resize-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="stu-followup" className="block text-xs font-medium text-slate-700">
                    تاریخ پیگیری بعدی
                  </label>
                  <input
                    id="stu-followup"
                    type="date"
                    dir="ltr"
                    value={stuFollowUp}
                    onChange={(e) => setStuFollowUp(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
                  />
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowStudentForm(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  disabled={stuSaving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] disabled:opacity-60 cursor-pointer"
                >
                  {stuSaving ? 'در حال ذخیره...' : editingStudent ? 'ذخیره تغییرات' : 'ثبت زبان‌آموز'}
                </button>
              </div>
            </form>
          )}

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            {students.length > 0 && (
              <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
                    {(
                      [
                        ['all', 'همه'],
                        ['active', 'فعال'],
                        ['trial', 'آزمایشی'],
                        ['paused', 'متوقف'],
                        ['graduated', 'فارغ‌التحصیل'],
                      ] as const
                    ).map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        onClick={() => setStuStatusFilter(value)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                          stuStatusFilter === value ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <select
                    aria-label="فیلتر سطح زبان‌آموز"
                    value={stuLevelFilter}
                    onChange={(e) => setStuLevelFilter(e.target.value as 'all' | CefrLevel)}
                    className="px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none"
                  >
                    <option value="all">همه سطوح</option>
                    {LEVELS.map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {lvl}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="relative w-full lg:w-72">
                  <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={stuSearchQuery}
                    onChange={(e) => setStuSearchQuery(e.target.value)}
                    placeholder="جستجوی نام، تماس، هدف یا برنامه..."
                    className="w-full pr-9 pl-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#1D4ED8]"
                  />
                </div>
              </div>
            )}

            {students.length === 0 ? (
              <div className="p-12 text-center">
                <p className="text-sm font-medium text-slate-900 mb-1">هنوز زبان‌آموزی ثبت نشده است</p>
                <p className="text-xs text-slate-500 mb-4">
                  با ثبت نام زبان‌آموزان، می‌توانید هنگام تصحیح تکلیف، گزارش‌ها را به پروفایل آن‌ها متصل کنید.
                </p>
                <button
                  type="button"
                  onClick={openNewStudent}
                  className="px-4 py-2 text-xs font-medium text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] cursor-pointer"
                >
                  ثبت اولین زبان‌آموز
                </button>
              </div>
            ) : filteredStudents.length === 0 ? (
              <p className="text-sm text-slate-500 text-center py-10">زبان‌آموزی با این فیلتر پیدا نشد.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs text-slate-500 bg-slate-50/70">
                      <th className="py-3 px-5 text-right font-medium">نام زبان‌آموز</th>
                      <th className="py-3 px-4 text-right font-medium">سطح / وضعیت</th>
                      <th className="py-3 px-4 text-right font-medium">اعتبار</th>
                      <th className="py-3 px-4 text-right font-medium">هدف / برنامه</th>
                      <th className="py-3 px-4 text-right font-medium">تکلیف‌ها</th>
                      <th className="py-3 px-4 text-right font-medium">میانگین</th>
                      <th className="py-3 px-5 text-left font-medium">عملیات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredStudents.map((stu) => {
                      const stuGrades = materials.filter(
                        (m) => m.kind === 'grading' && m.studentId === stu.id
                      );
                      const scored = stuGrades.filter((m) => typeof m.score === 'number');
                      const avg =
                        scored.length > 0
                          ? `${Math.round(scored.reduce((s, g) => s + (g.score || 0), 0) / scored.length)}/100`
                          : '—';
                      const stuSt = stu.status || 'active';
                      const lowBal =
                        stuSt === 'active' &&
                        typeof stu.sessionsBalance === 'number' &&
                        stu.sessionsBalance <= 1;
                      return (
                        <tr
                          key={stu.id}
                          onClick={() => onOpenStudent?.(stu)}
                          className={`hover:bg-slate-50/80 ${onOpenStudent ? 'cursor-pointer' : ''}`}
                        >
                          <td className="py-3.5 px-5 font-medium text-slate-900">
                            <div>{stu.name}</div>
                            {(stu.phone || stu.notes) && (
                              <div className="text-xs font-normal text-slate-500 mt-0.5 line-clamp-1">
                                {stu.phone && (
                                  <span className="font-mono" dir="ltr">
                                    {stu.phone}
                                  </span>
                                )}
                                {stu.phone && stu.notes && <span className="mx-1.5">·</span>}
                                {stu.notes}
                              </div>
                            )}
                          </td>
                          <td className="py-3.5 px-4 text-xs text-slate-700 whitespace-nowrap">
                            <span className="font-mono font-medium">{stu.cefrLevel}</span>
                            <span className="mx-1.5 text-slate-300">·</span>
                            <span className="text-slate-600">{STUDENT_STATUS_LABELS[stuSt]}</span>
                          </td>
                          <td
                            className={`py-3.5 px-4 font-mono text-xs tabular-nums whitespace-nowrap ${
                              lowBal ? 'text-amber-700 font-semibold' : 'text-slate-700'
                            }`}
                          >
                            {typeof stu.sessionsBalance === 'number' ? `${stu.sessionsBalance} جلسه` : '—'}
                          </td>
                          <td className="py-3.5 px-4 text-slate-600">
                            <div className="line-clamp-1">{stu.goal || '—'}</div>
                            {stu.schedule && (
                              <div className="text-[11px] text-slate-400 mt-0.5">{stu.schedule}</div>
                            )}
                          </td>
                          <td className="py-3.5 px-4 font-mono text-xs tabular-nums text-slate-700">
                            {stuGrades.length}
                          </td>
                          <td className="py-3.5 px-4 font-mono text-xs tabular-nums text-slate-700">
                            {avg}
                          </td>
                          <td className="py-3.5 px-5">
                            <div className="flex items-center justify-end gap-2">
                              {onOpenStudent && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onOpenStudent(stu);
                                  }}
                                  className="text-xs font-medium text-[#1D4ED8] hover:underline whitespace-nowrap cursor-pointer pl-1"
                                >
                                  پرونده
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openEditStudent(stu);
                                }}
                                className="p-1.5 text-slate-400 hover:text-slate-800 rounded-md cursor-pointer"
                                title="ویرایش"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              {confirmDeleteId === stu.id ? (
                                <div className="flex items-center gap-1.5 text-xs" onClick={(e) => e.stopPropagation()}>
                                  <button
                                    type="button"
                                    disabled={deletingId === stu.id}
                                    onClick={async () => {
                                      await handleDeleteStudent(stu.id);
                                      setConfirmDeleteId(null);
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
                                    لغو
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setConfirmDeleteId(stu.id);
                                  }}
                                  className="p-1.5 text-slate-400 hover:text-red-600 rounded-md cursor-pointer"
                                  title="حذف"
                                >
                                  <Trash2 className="w-4 h-4" />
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
        </div>
      )}
    </div>
  );
}
