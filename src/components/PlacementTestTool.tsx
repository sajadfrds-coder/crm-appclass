import { useEffect, useState } from 'react';
import {
  CalendarRange,
  Check,
  Copy,
  Eye,
  EyeOff,
  Loader2,
  Printer,
  RotateCcw,
  UserPlus,
  Volume2,
} from 'lucide-react';
import type { CefrLevel, PlacementTestData, ToolPrefill } from '../types';
import { speakSpanish } from '../lib/speech';
import { copyToClipboard } from '../lib/formatters';
import { createStudent } from '../lib/store';

const LEVELS: CefrLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1'];
const QUESTION_COUNTS = [10, 15, 20];

interface PlacementTestToolProps {
  initialCandidateName?: string;
  onStudentCreated: () => Promise<void>;
  onLaunchSyllabus: (prefill: ToolPrefill) => void;
}

function estimateCefrLevel(
  questions: PlacementTestData['questions'],
  answers: Record<number, number>
): {
  level: CefrLevel;
  totalCorrect: number;
  byLevel: { level: CefrLevel; correct: number; total: number; pct: number }[];
  weakestSkills: string[];
} {
  const byLevel = LEVELS.map((lvl) => {
    const band = questions.filter((q) => q.level === lvl);
    const correct = band.filter((q) => answers[q.number] === q.correctIndex).length;
    const pct = band.length > 0 ? Math.round((correct / band.length) * 100) : 0;
    return { level: lvl, correct, total: band.length, pct };
  });

  // Highest level achieved where candidate got >= 60% without collapsing earlier core bands
  let estimated: CefrLevel = 'A1';
  for (const row of byLevel) {
    if (row.total > 0 && row.pct >= 60) {
      estimated = row.level;
    } else if (row.total > 0 && row.pct < 40) {
      break;
    }
  }

  const skillStats = ['گرامر', 'واژگان', 'درک مطلب'].map((skill) => {
    const items = questions.filter((q) => q.skill === skill);
    const correct = items.filter((q) => answers[q.number] === q.correctIndex).length;
    return { skill, pct: items.length > 0 ? correct / items.length : 1 };
  });
  const weakestSkills = skillStats
    .filter((s) => s.pct < 0.7)
    .sort((a, b) => a.pct - b.pct)
    .map((s) => s.skill);

  const totalCorrect = questions.filter((q) => answers[q.number] === q.correctIndex).length;
  return { level: estimated, totalCorrect, byLevel, weakestSkills };
}

export function PlacementTestTool({
  initialCandidateName,
  onStudentCreated,
  onLaunchSyllabus,
}: PlacementTestToolProps) {
  const [candidateName, setCandidateName] = useState(initialCandidateName || '');
  const [questionCount, setQuestionCount] = useState(15);
  const [focusArea, setFocusArea] = useState('');

  useEffect(() => {
    if (initialCandidateName) {
      setCandidateName(initialCandidateName);
    }
  }, [initialCandidateName]);

  const [test, setTest] = useState<PlacementTestData | null>(null);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [submitted, setSubmitted] = useState(false);
  const [showKey, setShowKey] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savingStudent, setSavingStudent] = useState(false);
  const [studentSaved, setStudentSaved] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setAnswers({});
    setSubmitted(false);
    setShowKey(false);
    setStudentSaved(false);
    try {
      const res = await fetch('/api/placement-test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          candidateName: candidateName.trim() || undefined,
          questionCount,
          focusArea: focusArea.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'خطا در تولید آزمون تعیین سطح.');
      }
      setTest(data as PlacementTestData);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در ارتباط با سرور.');
    } finally {
      setLoading(false);
    }
  };

  const result = test && submitted ? estimateCefrLevel(test.questions, answers) : null;
  const answeredCount = Object.keys(answers).length;

  const handleSaveAsStudent = async () => {
    if (!test || !result || savingStudent || studentSaved) return;
    const finalName = (test.candidateName || candidateName).trim() || 'زبان‌آموز جدید';
    setSavingStudent(true);
    setError(null);
    try {
      const weakNote =
        result.weakestSkills.length > 0
          ? `نیاز به تقویت در: ${result.weakestSkills.join('، ')}`
          : 'عملکرد متوازن در گرامر، واژگان و درک مطلب';
      await createStudent({
        name: finalName,
        cefrLevel: result.level,
        status: 'trial',
        goal: focusArea.trim() || `تعیین سطح اولیه (${result.totalCorrect}/${test.questions.length})`,
        notes: `${weakNote} · تعیین سطح‌شده با آزمون ${test.questions.length} سؤالی.`,
      });
      setStudentSaved(true);
      await onStudentCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در ثبت زبان‌آموز.');
    } finally {
      setSavingStudent(false);
    }
  };

  const handleCopySummary = async () => {
    if (!test || !result) return;
    const text = [
      `نتیجه تعیین سطح اسپانیایی — ${test.candidateName || candidateName || 'زبان‌آموز'}`,
      `سطح برآوردی CEFR: ${result.level}`,
      `امتیاز کل: ${result.totalCorrect} از ${test.questions.length}`,
      ...result.byLevel.map((r) => `${r.level}: ${r.correct}/${r.total} (${r.pct}%)`),
      result.weakestSkills.length > 0
        ? `اولویت‌های پیشنهادی شروع: ${result.weakestSkills.join('، ')}`
        : 'وضعیت: تسلط متوازن در مهارت‌های اصلی',
    ].join('\n');
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Control Panel */}
      <form
        onSubmit={handleGenerate}
        className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-5 no-print"
      >
        <div>
          <h2 className="text-lg font-semibold text-slate-900">تعیین سطح هوشمند (CEFR)</h2>
          <p className="text-sm text-slate-500 mt-1">
            آزمون استاندارد A1 تا C1 بسازید، در کلاس اجرا کنید و زبان‌آموز را با یک کلیک ثبت نمایید.
          </p>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="pt-name" className="block text-sm font-medium text-slate-700">
            نام زبان‌آموز جدید (اختیاری)
          </label>
          <input
            id="pt-name"
            type="text"
            value={candidateName}
            onChange={(e) => setCandidateName(e.target.value)}
            placeholder="مثلاً: علی رضایی"
            className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
          />
        </div>

        <div className="space-y-2">
          <span className="block text-sm font-medium text-slate-700">تعداد سؤال‌ها</span>
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
            {QUESTION_COUNTS.map((count) => (
              <button
                key={count}
                type="button"
                onClick={() => setQuestionCount(count)}
                className={`py-1.5 text-xs font-medium tabular-nums rounded-md transition-colors cursor-pointer ${
                  questionCount === count ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {count} سؤال
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="pt-focus" className="block text-sm font-medium text-slate-700">
            هدف یادگیری / تمرکز (اختیاری)
          </label>
          <input
            id="pt-focus"
            type="text"
            value={focusArea}
            onChange={(e) => setFocusArea(e.target.value)}
            placeholder="مثلاً: مهاجرت تحصیلی، سفر یا آمادگی DELE"
            className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
          />
        </div>

        {error && (
          <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-5 text-sm font-semibold text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] disabled:opacity-60 transition-colors cursor-pointer"
        >
          {loading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>در حال طراحی آزمون تعیین سطح...</span>
            </>
          ) : (
            <span>ساخت آزمون تعیین سطح</span>
          )}
        </button>
      </form>

      {/* Test Sheet */}
      <div className="lg:col-span-8 print-sheet">
        {loading ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-4 animate-pulse">
            <div className="h-6 bg-slate-100 rounded w-1/2" />
            <div className="h-20 bg-slate-100 rounded-lg" />
            <div className="h-20 bg-slate-100 rounded-lg" />
            <div className="h-20 bg-slate-100 rounded-lg" />
          </div>
        ) : !test ? (
          <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
            <p className="font-display-es text-lg text-slate-400 mb-2">Prueba de Nivel</p>
            <h3 className="text-base font-semibold text-slate-900 mb-2">
              آزمون تعیین سطحی ساخته نشده است
            </h3>
            <p className="text-sm text-slate-500 max-w-md mx-auto leading-relaxed">
              تعداد سؤال‌ها را مشخص کنید تا یک آزمون تدریجی از سطح A1 تا C1 به همراه تمرین نوشتاری و مکالمه برای سنجش دقیق زبان‌آموز آماده شود.
            </p>
          </div>
        ) : (
          <article className="bg-white border border-slate-200 rounded-xl overflow-hidden print-sheet">
            <div className="p-6 sm:p-8 border-b border-slate-200 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-2 tabular-nums">
                  <span className="font-mono">A1 → C1</span>
                  <span aria-hidden="true">·</span>
                  <span>{test.questions.length} سؤال چهارگزینه‌ای</span>
                  {test.candidateName && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{test.candidateName}</span>
                    </>
                  )}
                </div>
                <h2 className="text-2xl font-bold text-slate-900">{test.title}</h2>
                <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">{test.summaryFa}</p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0 no-print">
                <button
                  type="button"
                  onClick={() => setShowKey((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    showKey
                      ? 'bg-amber-50 border-amber-200 text-amber-800'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  <span>{showKey ? 'مخفی‌کردن کلید' : 'نمایش کلید مدرس'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>چاپ</span>
                </button>
              </div>
            </div>

            {/* Diagnostic Result Banner */}
            {result && (
              <section className="p-6 sm:p-8 bg-slate-50 border-b border-slate-200 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <p className="text-xs font-medium text-[#1D4ED8] mb-1">نتیجه تشخیص سطح</p>
                    <div className="flex items-baseline gap-3">
                      <span className="text-3xl font-bold font-mono text-slate-900">{result.level}</span>
                      <span className="text-sm text-slate-600 tabular-nums">
                        {result.totalCorrect} از {test.questions.length} پاسخ صحیح (
                        {Math.round((result.totalCorrect / test.questions.length) * 100)}٪)
                      </span>
                    </div>
                    {result.weakestSkills.length > 0 && (
                      <p className="text-xs text-slate-600 mt-1.5">
                        اولویت پیشنهادی برای شروع: {result.weakestSkills.join('، ')}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 no-print">
                    <button
                      type="button"
                      onClick={handleSaveAsStudent}
                      disabled={savingStudent || studentSaved}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        studentSaved
                          ? 'bg-emerald-50 border border-emerald-200 text-emerald-700'
                          : 'bg-[#1D4ED8] text-white hover:bg-[#1E40AF]'
                      }`}
                    >
                      {studentSaved ? <Check className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
                      <span>{studentSaved ? 'در شاگردان ثبت شد' : savingStudent ? 'در حال ثبت...' : 'ثبت به‌عنوان زبان‌آموز'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onLaunchSyllabus({
                          topic: focusArea.trim() || `دوره جامع اسپانیایی سطح ${result.level}`,
                          cefrLevel: result.level,
                          nonce: Date.now(),
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <CalendarRange className="w-3.5 h-3.5" />
                      <span>ساخت سرفصل {result.level}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleCopySummary}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copied ? 'کپی شد' : 'کپی کارنامه'}</span>
                    </button>
                  </div>
                </div>

                {/* Level Breakdown Bars */}
                <div className="grid grid-cols-5 gap-3">
                  {result.byLevel.map((row) => (
                    <div key={row.level} className="space-y-1.5">
                      <div className="flex items-baseline justify-between text-xs font-mono tabular-nums">
                        <span className="font-semibold text-slate-800">{row.level}</span>
                        <span className="text-slate-500">
                          {row.correct}/{row.total}
                        </span>
                      </div>
                      <div className="h-2 bg-slate-200/80 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            row.pct >= 60 ? 'bg-[#1D4ED8]' : row.pct >= 40 ? 'bg-amber-600' : 'bg-slate-400'
                          }`}
                          style={{ width: `${Math.max(row.correct > 0 ? 8 : 0, row.pct)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Questions List */}
            <div className="p-6 sm:p-8 space-y-6 divide-y divide-slate-100">
              {test.questions.map((q) => {
                const picked = answers[q.number];
                return (
                  <div key={q.number} className="pt-5 first:pt-0 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <span className="font-mono text-xs font-semibold text-slate-500 pt-0.5 tabular-nums shrink-0">
                          {q.number}.
                        </span>
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 text-[11px] text-slate-500">
                            <span className="font-mono font-medium text-slate-700">{q.level}</span>
                            <span aria-hidden="true">·</span>
                            <span>{q.skill}</span>
                          </div>
                          <p className="spanish-text text-sm sm:text-[15px] text-slate-900 leading-relaxed">
                            {q.promptEs}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => speakSpanish(q.promptEs)}
                        className="text-slate-400 hover:text-[#1D4ED8] cursor-pointer shrink-0 no-print"
                        title="پخش تلفظ"
                      >
                        <Volume2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pr-6">
                      {q.options.map((opt, idx) => {
                        const isPicked = picked === idx;
                        const isCorrect = idx === q.correctIndex;
                        let cls = 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300';
                        if (submitted) {
                          if (isCorrect) {
                            cls = 'bg-emerald-50 border-emerald-300 text-emerald-900';
                          } else if (isPicked && !isCorrect) {
                            cls = 'bg-red-50 border-red-300 text-red-900';
                          } else {
                            cls = 'bg-slate-50 border-transparent text-slate-400';
                          }
                        } else if (isPicked) {
                          cls = 'bg-blue-50 border-[#1D4ED8] text-[#1D4ED8]';
                        }
                        return (
                          <button
                            key={idx}
                            type="button"
                            disabled={submitted}
                            onClick={() => setAnswers((prev) => ({ ...prev, [q.number]: idx }))}
                            className={`spanish-text text-sm text-left px-3.5 py-2 rounded-lg border transition-colors cursor-pointer disabled:cursor-default ${cls}`}
                          >
                            {String.fromCharCode(65 + idx)}) {opt}
                          </button>
                        );
                      })}
                    </div>

                    {(showKey || submitted) && (
                      <div className="mr-6 bg-amber-50/70 border border-amber-200/80 rounded-lg px-3.5 py-2 text-xs text-amber-900 leading-relaxed">
                        <span className="font-semibold">
                          پاسخ صحیح: {String.fromCharCode(65 + q.correctIndex)}){' '}
                          <span className="spanish-text">{q.options[q.correctIndex]}</span>
                        </span>
                        <span aria-hidden="true" className="mx-1.5">·</span>
                        <span className="text-amber-800">{q.explanationFa}</span>
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Writing & Speaking Verification Prompts */}
              <section className="pt-6 grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="bg-slate-50 rounded-xl p-5 space-y-2">
                  <h3 className="text-xs font-semibold text-slate-500">تکلیف نوشتاری برای تأیید نهایی</h3>
                  <p className="spanish-text text-sm font-medium text-slate-900">{test.writingPromptEs}</p>
                  <p className="text-xs text-slate-600 leading-relaxed">{test.writingPromptFa}</p>
                </div>
                <div className="bg-slate-50 rounded-xl p-5 space-y-2">
                  <h3 className="text-xs font-semibold text-slate-500">سؤال مکالمه شفاهی در مصاحبه</h3>
                  <p className="spanish-text text-sm font-medium text-slate-900">{test.speakingPromptEs}</p>
                  <p className="text-xs text-slate-600 leading-relaxed">{test.speakingPromptFa}</p>
                </div>
              </section>

              {/* Submit Action Bar */}
              <div className="pt-6 flex flex-wrap items-center justify-between gap-4 no-print">
                <div className="flex items-center gap-2.5">
                  {!submitted ? (
                    <button
                      type="button"
                      disabled={answeredCount === 0}
                      onClick={() => setSubmitted(true)}
                      className="inline-flex items-center gap-1.5 px-5 py-2.5 text-sm font-semibold text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] disabled:opacity-50 cursor-pointer"
                    >
                      <Check className="w-4 h-4" />
                      <span>محاسبه سطح CEFR</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setSubmitted(false);
                        setAnswers({});
                        setStudentSaved(false);
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>شروع دوباره آزمون</span>
                    </button>
                  )}
                </div>
                <p className="text-xs text-slate-500 tabular-nums">
                  {answeredCount} از {test.questions.length} سؤال پاسخ داده شده
                </p>
              </div>
            </div>
          </article>
        )}
      </div>
    </div>
  );
}
