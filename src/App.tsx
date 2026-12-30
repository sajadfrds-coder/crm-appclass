import { useEffect, useState, useCallback } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  BookOpen,
  BookOpenText,
  CalendarCheck,
  CalendarRange,
  CheckSquare,
  ClipboardCheck,
  Clock,
  FileSearch,
  FileText,
  FolderOpen,
  Languages,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareText,
  RefreshCw,
  Search,
  Users,
  X,
} from 'lucide-react';
import { auth, googleProvider, testConnection } from './lib/firebase';
import { fetchLeads, fetchMaterials, fetchPayments, fetchSessions, fetchStudents } from './lib/store';
import {
  fetchActivityLogs,
  fetchDocuments,
  type ActivityLogItem,
  type DocumentAnalysisSummary,
} from './lib/docsClient';
import { getAutoSyncEnabled, pushSnapshotToDaftarKelas } from './lib/syncClient';
import { formatPersianDate, MATERIAL_KIND_LABELS, todayIsoDate } from './lib/formatters';
import type {
  ClassSessionRecord,
  DialogueDeckData,
  GradingData,
  LeadRecord,
  LessonPlanData,
  MaterialRecord,
  PaymentRecord,
  StudentRecord,
  ToolPrefill,
  WorksheetData,
} from './types';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthLanding } from './components/AuthLanding';
import { LessonPlanTool } from './components/LessonPlanTool';
import { WorksheetTool } from './components/WorksheetTool';
import { GradingTool } from './components/GradingTool';
import { DialogueDeckTool } from './components/DialogueDeckTool';
import { VerbLabTool } from './components/VerbLabTool';
import { SyllabusTool } from './components/SyllabusTool';
import { PlacementTestTool } from './components/PlacementTestTool';
import { ReadingStudioTool } from './components/ReadingStudioTool';
import { StudentDossierModal } from './components/StudentDossierModal';
import { CommandPaletteModal } from './components/CommandPaletteModal';
import { OverviewAnalytics } from './components/OverviewAnalytics';
import { LibraryView } from './components/LibraryView';
import { SyncView } from './components/SyncView';
import { CrmPipelineView } from './components/CrmPipelineView';
import { StudentOpsView } from './components/StudentOpsView';
import { DocAnalyzerTool } from './components/DocAnalyzerTool';

type ViewId =
  | 'overview'
  | 'crm'
  | 'ops'
  | 'docs'
  | 'lesson'
  | 'worksheet'
  | 'grading'
  | 'dialogue'
  | 'reading'
  | 'placement'
  | 'verbs'
  | 'syllabus'
  | 'library'
  | 'sync';

const NAV_ITEMS: { id: ViewId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'پیشخوان', icon: LayoutDashboard },
  { id: 'crm', label: 'CRM و جذب شاگرد', icon: Users },
  { id: 'ops', label: 'مدیریت کلاس و شهریه', icon: CalendarCheck },
  { id: 'docs', label: 'تحلیل فایل و جزوه', icon: FileSearch },
  { id: 'lesson', label: 'طرح درس', icon: BookOpen },
  { id: 'worksheet', label: 'برگه تمرین', icon: FileText },
  { id: 'grading', label: 'تصحیح تکلیف', icon: CheckSquare },
  { id: 'dialogue', label: 'دیالوگ و کارت', icon: MessageSquareText },
  { id: 'reading', label: 'متن و درک مطلب', icon: BookOpenText },
  { id: 'placement', label: 'تعیین سطح', icon: ClipboardCheck },
  { id: 'verbs', label: 'صرف فعل و گرامر', icon: Languages },
  { id: 'syllabus', label: 'سرفصل دوره', icon: CalendarRange },
  { id: 'library', label: 'کتابخانه و شاگردان', icon: FolderOpen },
  { id: 'sync', label: 'همگام‌سازی دفتر کلاس', icon: RefreshCw },
];

function WorkbenchApp() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeView, setActiveView] = useState<ViewId>('overview');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [materials, setMaterials] = useState<MaterialRecord[]>([]);
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [leads, setLeads] = useState<LeadRecord[]>([]);
  const [sessions, setSessions] = useState<ClassSessionRecord[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [documents, setDocuments] = useState<DocumentAnalysisSummary[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLogItem[]>([]);
  const [activeDocId, setActiveDocId] = useState<number | null>(null);
  const [dataLoading, setDataLoading] = useState(false);

  const [selectedLesson, setSelectedLesson] = useState<LessonPlanData | null>(null);
  const [selectedWorksheet, setSelectedWorksheet] = useState<WorksheetData | null>(null);
  const [selectedGrading, setSelectedGrading] = useState<{ data: GradingData; studentName?: string } | null>(null);
  const [selectedDialogue, setSelectedDialogue] = useState<DialogueDeckData | null>(null);
  const [lessonPrefill, setLessonPrefill] = useState<ToolPrefill | null>(null);
  const [worksheetPrefill, setWorksheetPrefill] = useState<ToolPrefill | null>(null);
  const [syllabusPrefill, setSyllabusPrefill] = useState<ToolPrefill | null>(null);
  const [placementCandidateName, setPlacementCandidateName] = useState<string>('');
  const [dossierStudent, setDossierStudent] = useState<StudentRecord | null>(null);
  const [commandOpen, setCommandOpen] = useState(false);

  useEffect(() => {
    testConnection();
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const refreshData = useCallback(async (triggerAutoSync = false) => {
    if (!auth.currentUser) return;
    setDataLoading(true);
    try {
      const [mats, stus, nextLeads, nextSessions, nextPayments] = await Promise.all([
        fetchMaterials(),
        fetchStudents(),
        fetchLeads(),
        fetchSessions(),
        fetchPayments(),
      ]);
      setMaterials(mats);
      setStudents(stus);
      setLeads(nextLeads);
      setSessions(nextSessions);
      setPayments(nextPayments);
      void Promise.all([
        fetchDocuments().then(setDocuments).catch(() => {}),
        fetchActivityLogs().then(setActivityLogs).catch(() => {}),
      ]);
      if (triggerAutoSync && getAutoSyncEnabled()) {
        // Non-blocking background push to Daftar Kelas
        pushSnapshotToDaftarKelas(stus, mats).catch((err) => {
          console.error('Background auto-sync failed:', err);
        });
      }
    } catch (err) {
      console.error('Failed to load workspace records:', err);
    } finally {
      setDataLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authReady && user) {
      refreshData();
    } else if (authReady && !user) {
      setMaterials([]);
      setStudents([]);
      setLeads([]);
      setSessions([]);
      setPayments([]);
      setDocuments([]);
      setActivityLogs([]);
      setActiveDocId(null);
    }
  }, [authReady, user, refreshData]);

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      console.error('Sign in failed:', err);
      setAuthError('ورود با گوگل انجام نشد. لطفاً مسدودکننده پاپ‌آپ مرورگر را بررسی کرده و دوباره تلاش کنید.');
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setActiveView('overview');
  };

  const handleNavigate = (view: ViewId) => {
    if (view === 'lesson') {
      setSelectedLesson(null);
      setLessonPrefill(null);
    }
    if (view === 'worksheet') {
      setSelectedWorksheet(null);
      setWorksheetPrefill(null);
    }
    if (view === 'grading') setSelectedGrading(null);
    if (view === 'dialogue') setSelectedDialogue(null);
    if (view === 'syllabus') setSyllabusPrefill(null);
    if (view === 'docs') setActiveDocId(null);
    setActiveView(view);
    setMobileNavOpen(false);
  };

  const handleOpenDoc = (docId: number) => {
    setActiveDocId(docId);
    setActiveView('docs');
    setMobileNavOpen(false);
  };

  const handleDocsChanged = useCallback((nextDocs: DocumentAnalysisSummary[]) => {
    setDocuments(nextDocs);
    void fetchActivityLogs().then(setActivityLogs).catch(() => {});
  }, []);

  const handleLaunchLesson = (prefill: ToolPrefill) => {
    setSelectedLesson(null);
    setLessonPrefill(prefill);
    setActiveView('lesson');
    setMobileNavOpen(false);
  };

  const handleLaunchWorksheet = (prefill: ToolPrefill) => {
    setSelectedWorksheet(null);
    setWorksheetPrefill(prefill);
    setActiveView('worksheet');
    setMobileNavOpen(false);
  };

  const handleLaunchSyllabus = (prefill: ToolPrefill) => {
    setSyllabusPrefill(prefill);
    setActiveView('syllabus');
    setMobileNavOpen(false);
  };

  const handleStartPlacement = (candidateName: string) => {
    setPlacementCandidateName(candidateName);
    setActiveView('placement');
    setMobileNavOpen(false);
  };

  const handleOpenMaterial = (item: MaterialRecord) => {
    if (item.kind === 'lesson_plan') {
      setSelectedLesson(item.content as LessonPlanData);
      setActiveView('lesson');
    } else if (item.kind === 'worksheet') {
      setSelectedWorksheet(item.content as WorksheetData);
      setActiveView('worksheet');
    } else if (item.kind === 'grading') {
      setSelectedGrading({ data: item.content as GradingData, studentName: item.studentName });
      setActiveView('grading');
    } else if (item.kind === 'dialogue_deck') {
      setSelectedDialogue(item.content as DialogueDeckData);
      setActiveView('dialogue');
    }
    setMobileNavOpen(false);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F6F7F9] flex items-center justify-center">
        <div className="text-center space-y-2">
          <p className="font-display-es text-2xl font-semibold text-slate-900">Taller Español</p>
          <p className="text-sm text-slate-500">در حال آماده‌سازی میزکار...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthLanding onSignIn={handleSignIn} authError={authError} />;
  }

  const countByKind = {
    lesson_plan: materials.filter((m) => m.kind === 'lesson_plan').length,
    worksheet: materials.filter((m) => m.kind === 'worksheet').length,
    grading: materials.filter((m) => m.kind === 'grading').length,
    dialogue_deck: materials.filter((m) => m.kind === 'dialogue_deck').length,
  };

  const today = todayIsoDate();
  const activeStudentsCount = students.filter((s) => (s.status || 'active') === 'active').length;
  const openLeadsCount = leads.filter((l) => l.stage !== 'enrolled' && l.stage !== 'lost').length;
  const dueFollowUpsCount =
    leads.filter((l) => l.stage !== 'enrolled' && l.stage !== 'lost' && l.nextFollowUp && l.nextFollowUp <= today)
      .length +
    students.filter((s) => (s.status || 'active') === 'active' && s.nextFollowUp && s.nextFollowUp <= today).length;
  const lowCreditStudentsCount = students.filter(
    (s) => (s.status || 'active') === 'active' && typeof s.sessionsBalance === 'number' && s.sessionsBalance <= 1
  ).length;

  const currentNavLabel = NAV_ITEMS.find((n) => n.id === activeView)?.label || 'پیشخوان';

  return (
    <div className="min-h-screen bg-[#F6F7F9] text-slate-900 flex">
      {/* Desktop Right Sidebar (natural for RTL Persian) */}
      <aside className="hidden lg:flex flex-col w-60 shrink-0 bg-white border-l border-slate-200 sticky top-0 h-screen no-print">
        <div className="h-16 px-6 flex items-center border-b border-slate-200">
          <button
            type="button"
            onClick={() => handleNavigate('overview')}
            className="font-display-es text-xl font-semibold tracking-tight text-slate-900 whitespace-nowrap cursor-pointer"
          >
            Taller Español
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activeView === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleNavigate(id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-slate-100 text-[#1D4ED8]'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-3">
          <div className="min-w-0">
            <p className="text-sm font-medium text-slate-900 truncate">
              {user.displayName || 'مدرس اسپانیایی'}
            </p>
            <p className="text-xs text-slate-500 truncate font-mono" dir="ltr">
              {user.email}
            </p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-600 hover:text-red-700 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>خروج از حساب</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden no-print">
          <div
            className="fixed inset-0 bg-slate-900/30"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="fixed top-0 right-0 bottom-0 w-64 bg-white border-l border-slate-200 flex flex-col">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
              <span className="font-display-es text-lg font-semibold text-slate-900">
                Taller Español
              </span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="p-1.5 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleNavigate(id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer ${
                    activeView === id
                      ? 'bg-slate-100 text-[#1D4ED8]'
                      : 'text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{label}</span>
                </button>
              ))}
            </nav>
            <div className="p-4 border-t border-slate-200">
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-600 hover:text-red-700 rounded-lg cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>خروج از حساب</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 px-5 sm:px-8 bg-white border-b border-slate-200 flex items-center justify-between gap-4 sticky top-0 z-20 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-1.5 text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
              aria-label="باز کردن منو"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-base font-semibold text-slate-900 truncate">{currentNavLabel}</h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
              title="جستجوی سریع (Ctrl+K)"
            >
              <Search className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">جستجوی سریع</span>
              <span className="hidden md:inline font-mono text-[10px] text-slate-400" dir="ltr">
                Ctrl K
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleNavigate(activeView === 'grading' ? 'lesson' : 'grading')}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {activeView === 'grading' ? 'طرح درس جدید' : 'تصحیح تکلیف'}
            </button>
          </div>
        </header>

        <main className="flex-1 p-5 sm:p-8 max-w-[1280px] w-full mx-auto">
          {activeView === 'overview' && (
            <div className="space-y-8">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div>
                  <h2 className="text-2xl font-bold text-slate-900">
                    سلام {user.displayName?.split(' ')[0] || 'استاد'}، امروز چه کلاسی دارید؟
                  </h2>
                  <p className="text-sm text-slate-600 mt-1">
                    ابزار موردنظرتان را انتخاب کنید تا کارهای تکراری آماده‌سازی و تصحیح را کوتاه کنید.
                  </p>
                </div>
                <p className="text-xs text-slate-500 tabular-nums">
                  {materials.length} محتوا · {documents.length} فایل تحلیل‌شده · {students.length} زبان‌آموز
                </p>
              </div>

              {/* Quick Actions Bar */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleNavigate('crm')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] transition-colors cursor-pointer"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>مدیریت سرنخ‌های CRM</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleNavigate('ops')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:border-[#1D4ED8]/50 transition-colors cursor-pointer"
                >
                  <CalendarCheck className="w-3.5 h-3.5 text-[#1D4ED8]" />
                  <span>ثبت جلسه و شهریه</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleNavigate('docs')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:border-[#1D4ED8]/50 transition-colors cursor-pointer"
                >
                  <FileSearch className="w-3.5 h-3.5 text-[#1D4ED8]" />
                  <span>تحلیل فایل جدید</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleNavigate('placement')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:border-[#1D4ED8]/50 transition-colors cursor-pointer"
                >
                  <ClipboardCheck className="w-3.5 h-3.5 text-[#1D4ED8]" />
                  <span>آزمون تعیین سطح</span>
                </button>
              </div>

              {/* CRM & Student Operations KPI Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <button
                  type="button"
                  onClick={() => handleNavigate('library')}
                  className="text-right bg-white border border-slate-200 rounded-xl p-4 hover:border-[#1D4ED8]/50 transition-colors cursor-pointer"
                >
                  <p className="text-xs text-slate-500">زبان‌آموزان فعال</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                    {activeStudentsCount}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => handleNavigate('crm')}
                  className="text-right bg-white border border-slate-200 rounded-xl p-4 hover:border-[#1D4ED8]/50 transition-colors cursor-pointer"
                >
                  <p className="text-xs text-slate-500">سرنخ‌های باز CRM</p>
                  <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                    {openLeadsCount}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => handleNavigate('crm')}
                  className={`text-right border rounded-xl p-4 transition-colors cursor-pointer ${
                    dueFollowUpsCount > 0
                      ? 'bg-amber-50/70 border-amber-200 hover:border-amber-400'
                      : 'bg-white border-slate-200 hover:border-[#1D4ED8]/50'
                  }`}
                >
                  <p className={`text-xs ${dueFollowUpsCount > 0 ? 'text-amber-800' : 'text-slate-500'}`}>
                    پیگیری‌های امروز / معوق
                  </p>
                  <p
                    className={`text-2xl font-bold font-mono tabular-nums mt-1 ${
                      dueFollowUpsCount > 0 ? 'text-amber-900' : 'text-slate-900'
                    }`}
                  >
                    {dueFollowUpsCount}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => handleNavigate('ops')}
                  className={`text-right border rounded-xl p-4 transition-colors cursor-pointer ${
                    lowCreditStudentsCount > 0
                      ? 'bg-amber-50/70 border-amber-200 hover:border-amber-400'
                      : 'bg-white border-slate-200 hover:border-[#1D4ED8]/50'
                  }`}
                >
                  <p className={`text-xs ${lowCreditStudentsCount > 0 ? 'text-amber-800' : 'text-slate-500'}`}>
                    نیاز به تمدید شهریه (≤۱)
                  </p>
                  <p
                    className={`text-2xl font-bold font-mono tabular-nums mt-1 ${
                      lowCreditStudentsCount > 0 ? 'text-amber-900' : 'text-slate-900'
                    }`}
                  >
                    {lowCreditStudentsCount}
                  </p>
                </button>
              </div>

              {/* 9 Workload-Saving Tool Cards */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                <button
                  type="button"
                  onClick={() => handleNavigate('docs')}
                  className="text-right bg-white border border-slate-200 rounded-xl p-5 hover:border-[#1D4ED8]/50 transition-colors cursor-pointer space-y-2"
                >
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <FileSearch className="w-5 h-5 text-[#1D4ED8]" />
                    <span>PDF · Office</span>
                  </div>
                  <h3 className="text-base font-semibold text-slate-900 pt-1">تحلیل فایل و جزوه</h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    خلاصه‌سازی، استخراج جدول و واژگان و پرسش‌وپاسخ روی PDF، Word، Excel و PowerPoint.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => handleNavigate('lesson')}
                  className="text-right bg-white border border-slate-200 rounded-xl p-5 hover:border-[#1D4ED8]/50 transition-colors cursor-pointer space-y-2"
                >
                  <div className="flex items-center justify-between text-xs text-slate-500 tabular-nums">
                    <BookOpen className="w-5 h-5 text-[#1D4ED8]" />
                    <span>{countByKind.lesson_plan} طرح درس</span>
                  </div>
                  <h3 className="text-base font-semibold text-slate-900 pt-1">طرح درس دقیقه‌به‌دقیقه</h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    زمان‌بندی کلاس، ارائه زنده با تایمر و خلاصه پای تخته.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => handleNavigate('worksheet')}
                  className="text-right bg-white border border-slate-200 rounded-xl p-5 hover:border-[#1D4ED8]/50 transition-colors cursor-pointer space-y-2"
                >
                  <div className="flex items-center justify-between text-xs text-slate-500 tabular-nums">
                    <FileText className="w-5 h-5 text-[#1D4ED8]" />
                    <span>{countByKind.worksheet} برگه</span>
                  </div>
                  <h3 className="text-base font-semibold text-slate-900 pt-1">برگه تمرین و آزمون</h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    چاپ نسخه زبان‌آموز، کلید مدرس و تمرین تعاملی.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => handleNavigate('grading')}
                  className="text-right bg-white border border-slate-200 rounded-xl p-5 hover:border-[#1D4ED8]/50 transition-colors cursor-pointer space-y-2"
                >
                  <div className="flex items-center justify-between text-xs text-slate-500 tabular-nums">
                    <CheckSquare className="w-5 h-5 text-[#1D4ED8]" />
                    <span>{countByKind.grading} تصحیح</span>
                  </div>
                  <h3 className="text-base font-semibold text-slate-900 pt-1">تصحیح تکلیف هوشمند</h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    نمره‌دهی معیارمند، درج اکسان و ساخت تمرین رفع اشکال.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => handleNavigate('dialogue')}
                  className="text-right bg-white border border-slate-200 rounded-xl p-5 hover:border-[#1D4ED8]/50 transition-colors cursor-pointer space-y-2"
                >
                  <div className="flex items-center justify-between text-xs text-slate-500 tabular-nums">
                    <MessageSquareText className="w-5 h-5 text-[#1D4ED8]" />
                    <span>{countByKind.dialogue_deck} بسته</span>
                  </div>
                  <h3 className="text-base font-semibold text-slate-900 pt-1">دیالوگ و فلش‌کارت</h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    مکالمه صوتی اسپانیا/لاتین و آزمون سریع واژگان.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => handleNavigate('reading')}
                  className="text-right bg-white border border-slate-200 rounded-xl p-5 hover:border-[#1D4ED8]/50 transition-colors cursor-pointer space-y-2"
                >
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <BookOpenText className="w-5 h-5 text-[#1D4ED8]" />
                    <span>جدید</span>
                  </div>
                  <h3 className="text-base font-semibold text-slate-900 pt-1">متن‌ساز و درک مطلب</h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    هم‌سطح‌سازی متن‌های واقعی با پخش صوتی کند و تند.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => handleNavigate('placement')}
                  className="text-right bg-white border border-slate-200 rounded-xl p-5 hover:border-[#1D4ED8]/50 transition-colors cursor-pointer space-y-2"
                >
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <ClipboardCheck className="w-5 h-5 text-[#1D4ED8]" />
                    <span>جدید</span>
                  </div>
                  <h3 className="text-base font-semibold text-slate-900 pt-1">تعیین سطح CEFR</h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    آزمون A1 تا C1، کارنامه سطح‌بندی و ثبت مستقیم شاگرد.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => handleNavigate('verbs')}
                  className="text-right bg-white border border-slate-200 rounded-xl p-5 hover:border-[#1D4ED8]/50 transition-colors cursor-pointer space-y-2"
                >
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <Languages className="w-5 h-5 text-[#1D4ED8]" />
                    <span>گرامر</span>
                  </div>
                  <h3 className="text-base font-semibold text-slate-900 pt-1">صرف فعل و مرجع</h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    صرف ۶ زمان با صدا و جدول مقایسه Ser/Estar و Por/Para.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => handleNavigate('syllabus')}
                  className="text-right bg-white border border-slate-200 rounded-xl p-5 hover:border-[#1D4ED8]/50 transition-colors cursor-pointer space-y-2"
                >
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <CalendarRange className="w-5 h-5 text-[#1D4ED8]" />
                    <span>ترم‌بندی</span>
                  </div>
                  <h3 className="text-base font-semibold text-slate-900 pt-1">سرفصل و نقشه دوره</h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    برنامه ۴ تا ۱۶ جلسه‌ای با اتصال مستقیم به طرح درس.
                  </p>
                </button>
              </div>

              {/* Today's Action Queue */}
              {(() => {
                const dueLeadsList = leads.filter(
                  (l) => l.stage !== 'enrolled' && l.stage !== 'lost' && l.nextFollowUp && l.nextFollowUp <= today
                );
                const lowBalList = students.filter(
                  (s) =>
                    (s.status || 'active') === 'active' &&
                    typeof s.sessionsBalance === 'number' &&
                    s.sessionsBalance <= 1
                );
                const scheduledList = sessions.filter((s) => s.attendance === 'scheduled');
                if (dueLeadsList.length === 0 && lowBalList.length === 0 && scheduledList.length === 0) {
                  return null;
                }
                return (
                  <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-slate-900">اقدام‌های امروز و یادآورها</h3>
                      <span className="text-xs text-slate-500 tabular-nums">
                        {dueLeadsList.length + lowBalList.length + scheduledList.length} مورد باز
                      </span>
                    </div>
                    <div className="divide-y divide-slate-100">
                      {dueLeadsList.slice(0, 3).map((l) => (
                        <button
                          key={`due-${l.id}`}
                          type="button"
                          onClick={() => handleNavigate('crm')}
                          className="w-full text-right px-6 py-3 hover:bg-slate-50 flex items-center justify-between gap-4 cursor-pointer"
                        >
                          <div className="text-xs sm:text-sm min-w-0">
                            <span className="font-medium text-slate-900">پیگیری سرنخ CRM: {l.name}</span>
                            <span className="text-slate-500 mr-2 text-xs">({l.source})</span>
                          </div>
                          <span className="text-[11px] font-mono text-amber-700 shrink-0" dir="ltr">
                            {l.nextFollowUp}
                          </span>
                        </button>
                      ))}
                      {lowBalList.slice(0, 3).map((s) => (
                        <button
                          key={`bal-${s.id}`}
                          type="button"
                          onClick={() => setDossierStudent(s)}
                          className="w-full text-right px-6 py-3 hover:bg-slate-50 flex items-center justify-between gap-4 cursor-pointer"
                        >
                          <span className="text-xs sm:text-sm font-medium text-slate-900 truncate">
                            تمدید شهریه: {s.name}
                          </span>
                          <span className="text-[11px] font-mono text-amber-700 shrink-0 tabular-nums">
                            {s.sessionsBalance} جلسه باقیمانده
                          </span>
                        </button>
                      ))}
                      {scheduledList.slice(0, 3).map((ses) => (
                        <button
                          key={`ses-${ses.id}`}
                          type="button"
                          onClick={() => handleNavigate('ops')}
                          className="w-full text-right px-6 py-3 hover:bg-slate-50 flex items-center justify-between gap-4 cursor-pointer"
                        >
                          <span className="text-xs sm:text-sm font-medium text-slate-900 truncate">
                            جلسه برنامه‌ریزی‌شده: {ses.studentName}
                            <span className="text-xs font-normal text-slate-500 mr-2">
                              ({ses.topic})
                            </span>
                          </span>
                          <span className="text-[11px] font-mono text-[#1D4ED8] shrink-0" dir="ltr">
                            {ses.sessionDate}
                          </span>
                        </button>
                      ))}
                    </div>
                  </section>
                );
              })()}

              {/* Teacher & CRM Analytics */}
              <OverviewAnalytics
                students={students}
                materials={materials}
                leads={leads}
                sessions={sessions}
                payments={payments}
              />

              {/* Recent Library Items & Activity Timeline */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-slate-900">آخرین موارد ذخیره‌شده</h3>
                    <button
                      type="button"
                      onClick={() => setActiveView('library')}
                      className="text-xs font-medium text-[#1D4ED8] hover:underline underline-offset-4 cursor-pointer"
                    >
                      مشاهده همه
                    </button>
                  </div>
                  {dataLoading ? (
                    <div className="p-6 space-y-3 animate-pulse">
                      <div className="h-12 bg-slate-100 rounded-lg" />
                      <div className="h-12 bg-slate-100 rounded-lg" />
                    </div>
                  ) : materials.length === 0 ? (
                    <div className="p-10 text-center text-sm text-slate-500">
                      هنوز موردی ذخیره نکرده‌اید. از ابزارهای بالا شروع کنید و پس از تولید، دکمه «ذخیره» را بزنید.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {materials.slice(0, 6).map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleOpenMaterial(item)}
                          className="w-full text-right px-6 py-4 hover:bg-slate-50 transition-colors flex items-center justify-between gap-4 cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 text-xs text-slate-500 tabular-nums mb-0.5">
                              <span>{MATERIAL_KIND_LABELS[item.kind]}</span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono">{item.cefrLevel}</span>
                              {typeof item.score === 'number' && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono">نمره {item.score}</span>
                                </>
                              )}
                            </div>
                            <p className="text-sm font-medium text-slate-900 truncate">{item.title}</p>
                          </div>
                          <span className="text-xs text-slate-400 whitespace-nowrap shrink-0">
                            {formatPersianDate(item.updatedAt)}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </section>

                <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Clock className="w-4 h-4 text-slate-400" />
                      <h3 className="text-sm font-semibold text-slate-900">تاریخچه فعالیت‌های اخیر</h3>
                    </div>
                    <span className="text-xs text-slate-400 tabular-nums">
                      {activityLogs.length} رویداد
                    </span>
                  </div>
                  {activityLogs.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-500 leading-relaxed">
                      رویدادهای ثبت سرنخ، حضور و غیاب، پرداخت شهریه و تحلیل فایل اینجا نمایش داده می‌شود.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 max-h-[420px] overflow-y-auto">
                      {activityLogs.slice(0, 10).map((log) => (
                        <div key={log.id} className="px-5 py-3 space-y-0.5">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-medium text-slate-900 truncate">{log.action}</span>
                            <span className="text-[11px] text-slate-400 shrink-0 tabular-nums">
                              {formatPersianDate(new Date(log.createdAt))}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600 truncate">
                            {log.entityName}
                            {log.details ? ` · ${log.details}` : ''}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </div>
          )}

          {activeView === 'lesson' && (
            <LessonPlanTool
              initialData={selectedLesson}
              prefill={lessonPrefill}
              onSaved={() => refreshData(true)}
            />
          )}

          {activeView === 'worksheet' && (
            <WorksheetTool
              initialData={selectedWorksheet}
              prefill={worksheetPrefill}
              onSaved={() => refreshData(true)}
            />
          )}

          {activeView === 'grading' && (
            <GradingTool
              students={students}
              materials={materials}
              initialData={selectedGrading?.data || null}
              initialStudentName={selectedGrading?.studentName}
              onSaved={() => refreshData(true)}
              onCreateRemedialWorksheet={handleLaunchWorksheet}
            />
          )}

          {activeView === 'dialogue' && (
            <DialogueDeckTool initialData={selectedDialogue} onSaved={() => refreshData(true)} />
          )}

          {activeView === 'reading' && (
            <ReadingStudioTool onCreateWorksheet={handleLaunchWorksheet} />
          )}

          {activeView === 'docs' && (
            <DocAnalyzerTool
              initialDocId={activeDocId}
              onLaunchLesson={handleLaunchLesson}
              onLaunchWorksheet={handleLaunchWorksheet}
              onDocsChanged={handleDocsChanged}
            />
          )}

          {activeView === 'crm' && (
            <CrmPipelineView
              leads={leads}
              students={students}
              onRefresh={() => refreshData(false)}
              onStartPlacement={handleStartPlacement}
              onOpenStudent={setDossierStudent}
            />
          )}

          {activeView === 'ops' && (
            <StudentOpsView
              students={students}
              sessions={sessions}
              payments={payments}
              onRefresh={() => refreshData(true)}
              onOpenStudent={setDossierStudent}
            />
          )}

          {activeView === 'placement' && (
            <PlacementTestTool
              initialCandidateName={placementCandidateName}
              onStudentCreated={() => refreshData(true)}
              onLaunchSyllabus={handleLaunchSyllabus}
            />
          )}

          {activeView === 'verbs' && (
            <VerbLabTool onCreateWorksheet={handleLaunchWorksheet} />
          )}

          {activeView === 'syllabus' && (
            <SyllabusTool
              prefill={syllabusPrefill}
              onLaunchLesson={handleLaunchLesson}
              onLaunchWorksheet={handleLaunchWorksheet}
            />
          )}

          {activeView === 'library' && (
            <LibraryView
              materials={materials}
              students={students}
              onOpenMaterial={handleOpenMaterial}
              onOpenStudent={setDossierStudent}
              onRefresh={() => refreshData(true)}
            />
          )}

          {activeView === 'sync' && (
            <SyncView
              students={students}
              materials={materials}
              onRefreshData={() => refreshData(false)}
            />
          )}
        </main>
      </div>

      {dossierStudent && (
        <StudentDossierModal
          student={students.find((s) => s.id === dossierStudent.id) || dossierStudent}
          materials={materials}
          sessions={sessions}
          payments={payments}
          onClose={() => setDossierStudent(null)}
          onOpenMaterial={handleOpenMaterial}
          onLaunchLesson={handleLaunchLesson}
          onLaunchWorksheet={handleLaunchWorksheet}
          onNavigateOps={() => {
            setDossierStudent(null);
            setActiveView('ops');
          }}
          onStudentUpdated={() => refreshData(true)}
        />
      )}

      {commandOpen && (
        <CommandPaletteModal
          navItems={NAV_ITEMS.map(({ id, label }) => ({ id, label }))}
          materials={materials}
          students={students}
          leads={leads}
          documents={documents}
          onClose={() => setCommandOpen(false)}
          onNavigate={(id) => handleNavigate(id as ViewId)}
          onOpenMaterial={handleOpenMaterial}
          onOpenStudent={setDossierStudent}
          onOpenDoc={handleOpenDoc}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WorkbenchApp />
    </ErrorBoundary>
  );
}
