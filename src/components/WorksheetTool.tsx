import { useState, useEffect } from 'react';
import { Bookmark, Check, Copy, Eye, EyeOff, Loader2, PenLine, Printer, RotateCcw } from 'lucide-react';
import type { CefrLevel, ToolPrefill, WorksheetData, WorksheetQuestion } from '../types';
import { copyToClipboard, formatWorksheetText } from '../lib/formatters';
import { saveMaterial } from '../lib/store';

const LEVELS: CefrLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1'];
const PRESETS = [
  'صرف افعال باقاعده زمان حال ساده',
  'مقایسه گذشته ساده و استمراری',
  'واژگان سفر، فرودگاه و هتل',
  'کاربرد Subjuntivo در جملات خواسته و نظر',
];

function normalizeText(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[.!?،؛]+$/g, '');
}

function isMultipleChoiceCorrect(q: WorksheetQuestion, userValue: string, optIndex?: number): boolean {
  const ansNorm = normalizeText(q.answer);
  const valNorm = normalizeText(userValue);
  if (!valNorm) return false;
  if (valNorm === ansNorm) return true;
  if (typeof optIndex === 'number') {
    const letter = String.fromCharCode(97 + optIndex); // a, b, c, d
    if (ansNorm === letter || ansNorm === `${letter})` || ansNorm.startsWith(`${letter}) `) || ansNorm.startsWith(`${letter}. `)) {
      return true;
    }
  }
  return ansNorm.includes(valNorm) && valNorm.length >= 2 && ansNorm.length <= valNorm.length + 5;
}

function isOptionAnswer(q: WorksheetQuestion, opt: string, optIndex: number): boolean {
  return isMultipleChoiceCorrect(q, opt, optIndex);
}

interface WorksheetToolProps {
  initialData?: WorksheetData | null;
  prefill?: ToolPrefill | null;
  onSaved: () => void;
}

export function WorksheetTool({ initialData, prefill, onSaved }: WorksheetToolProps) {
  const [topic, setTopic] = useState(initialData?.topic || '');
  const [cefrLevel, setCefrLevel] = useState<CefrLevel>(initialData?.cefrLevel || 'A1');
  const [questionCount, setQuestionCount] = useState(10);
  const [includeReading, setIncludeReading] = useState(true);
  const [exerciseFocus, setExerciseFocus] = useState('ترکیب گرامر و واژگان');
  const [extraNotes, setExtraNotes] = useState('');

  const [result, setResult] = useState<WorksheetData | null>(initialData || null);
  const [showAnswers, setShowAnswers] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(Boolean(initialData));
  const [copied, setCopied] = useState(false);
  const [practiceMode, setPracticeMode] = useState(false);
  const [userAnswers, setUserAnswers] = useState<Record<number, string>>({});
  const [checkedAnswers, setCheckedAnswers] = useState(false);

  useEffect(() => {
    if (initialData) {
      setResult(initialData);
      setTopic(initialData.topic);
      setCefrLevel(initialData.cefrLevel);
      setSaved(true);
      setUserAnswers({});
      setCheckedAnswers(false);
    }
  }, [initialData]);

  useEffect(() => {
    if (prefill) {
      setTopic(prefill.topic);
      setCefrLevel(prefill.cefrLevel);
      if (typeof prefill.extraNotes === 'string') {
        setExtraNotes(prefill.extraNotes);
      }
      setSaved(false);
      setError(null);
      setUserAnswers({});
      setCheckedAnswers(false);
    }
  }, [prefill]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (topic.trim().length < 2) {
      setError('لطفاً موضوع برگه تمرین را وارد کنید.');
      return;
    }
    setLoading(true);
    setError(null);
    setSaved(false);
    setShowAnswers(false);
    setPracticeMode(false);
    setUserAnswers({});
    setCheckedAnswers(false);
    try {
      const res = await fetch('/api/worksheet', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: topic.trim(),
          cefrLevel,
          questionCount,
          includeReading,
          exerciseFocus,
          extraNotes: extraNotes.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'خطا در تولید برگه تمرین.');
      }
      setResult(data as WorksheetData);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در ارتباط با سرور.');
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    if (!result || saving || saved) return;
    setSaving(true);
    setError(null);
    try {
      await saveMaterial({
        kind: 'worksheet',
        title: result.title,
        cefrLevel: result.cefrLevel,
        topic: result.topic,
        summary: result.summaryFa,
        content: result,
      });
      setSaved(true);
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در ذخیره برگه تمرین.');
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async () => {
    if (!result) return;
    const ok = await copyToClipboard(formatWorksheetText(result, showAnswers));
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const computePracticeScore = () => {
    if (!result) return { correct: 0, total: 0 };
    let correct = 0;
    let total = 0;
    for (const section of result.sections) {
      if (section.kind !== 'multiple_choice' && section.kind !== 'fill_blank') continue;
      for (const q of section.questions) {
        total += 1;
        const val = userAnswers[q.number] || '';
        if (q.options && q.options.length > 0) {
          const pickedIdx = q.options.findIndex((o) => o === val);
          if (isMultipleChoiceCorrect(q, val, pickedIdx >= 0 ? pickedIdx : undefined)) {
            correct += 1;
          }
        } else if (normalizeText(val) && normalizeText(val) === normalizeText(q.answer)) {
          correct += 1;
        }
      }
    }
    return { correct, total };
  };

  const practiceStats = checkedAnswers ? computePracticeScore() : null;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <form
        onSubmit={handleGenerate}
        className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-5 no-print"
      >
        <div>
          <h2 className="text-lg font-semibold text-slate-900">ساخت برگه تمرین و آزمون</h2>
          <p className="text-sm text-slate-500 mt-1">
            با یک کلیک نسخه بدون پاسخ را برای زبان‌آموز چاپ کنید و کلید را نزد خود نگه دارید.
          </p>
        </div>

        <div className="space-y-2">
          <label htmlFor="ws-topic" className="block text-sm font-medium text-slate-700">
            موضوع تمرین
          </label>
          <input
            id="ws-topic"
            type="text"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="مثلاً: تمرین افعال انعکاسی (Verbos reflexivos)"
            className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
          />
          <div className="flex flex-wrap gap-x-3 gap-y-1.5 pt-1">
            {PRESETS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setTopic(p)}
                className="text-xs text-slate-500 hover:text-[#1D4ED8] transition-colors cursor-pointer hover:underline underline-offset-4"
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <span className="block text-sm font-medium text-slate-700">سطح CEFR</span>
          <div className="grid grid-cols-5 gap-1 p-1 bg-slate-100 rounded-lg">
            {LEVELS.map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setCefrLevel(lvl)}
                className={`py-1.5 text-xs font-mono font-medium rounded-md transition-colors cursor-pointer ${
                  cefrLevel === lvl ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {lvl}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-sm">
            <label htmlFor="ws-count" className="font-medium text-slate-700">
              تعداد تقریبی سؤال‌ها
            </label>
            <span className="font-mono text-xs text-slate-600 tabular-nums">{questionCount} سؤال</span>
          </div>
          <input
            id="ws-count"
            type="range"
            min={6}
            max={16}
            step={2}
            value={questionCount}
            onChange={(e) => setQuestionCount(Number(e.target.value))}
            className="w-full accent-[#1D4ED8]"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="ws-focus" className="block text-sm font-medium text-slate-700">
            تمرکز سؤال‌ها
          </label>
          <select
            id="ws-focus"
            value={exerciseFocus}
            onChange={(e) => setExerciseFocus(e.target.value)}
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
          >
            <option value="ترکیب گرامر و واژگان">ترکیب گرامر و واژگان</option>
            <option value="فقط گرامر و صرف فعل">فقط گرامر و صرف فعل</option>
            <option value="واژگان و اصطلاحات">واژگان و اصطلاحات</option>
            <option value="ترجمه فارسی به اسپانیایی">ترجمه فارسی به اسپانیایی</option>
          </select>
        </div>

        <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={includeReading}
            onChange={(e) => setIncludeReading(e.target.checked)}
            className="w-4 h-4 accent-[#1D4ED8] rounded"
          />
          <span>یک متن کوتاه درک مطلب هم اضافه شود</span>
        </label>

        <div className="space-y-1.5">
          <label htmlFor="ws-notes" className="block text-sm font-medium text-slate-700">
            توضیح اضافی (اختیاری)
          </label>
          <textarea
            id="ws-notes"
            rows={2}
            value={extraNotes}
            onChange={(e) => setExtraNotes(e.target.value)}
            placeholder="مثلاً: از مثال‌های مربوط به سفر در اسپانیا استفاده کن"
            className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8] resize-none"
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
              <span>در حال ساخت برگه تمرین...</span>
            </>
          ) : (
            <span>تولید برگه تمرین</span>
          )}
        </button>
      </form>

      <div className="lg:col-span-8 print-sheet">
        {loading ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-5 animate-pulse">
            <div className="h-6 bg-slate-100 rounded w-1/2" />
            <div className="h-24 bg-slate-100 rounded-lg" />
            <div className="h-24 bg-slate-100 rounded-lg" />
          </div>
        ) : !result ? (
          <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
            <p className="font-display-es text-lg text-slate-400 mb-2">Hoja de Ejercicios</p>
            <h3 className="text-base font-semibold text-slate-900 mb-2">
              برگه تمرینی آماده نشده است
            </h3>
            <p className="text-sm text-slate-500 max-w-md mx-auto leading-relaxed">
              موضوع را وارد کنید تا برگه تمرین یا کوییز کلاسی همراه با کلید پاسخ جداگانه برای شما تولید شود.
            </p>
          </div>
        ) : (
          <article className="bg-white border border-slate-200 rounded-xl overflow-hidden print-sheet">
            <div className="p-6 sm:p-8 border-b border-slate-200 flex flex-col gap-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-2 tabular-nums">
                    <span className="font-mono">{result.cefrLevel}</span>
                    <span aria-hidden="true">·</span>
                    <span>زمان تقریبی: {result.estimatedMinutes} دقیقه</span>
                    <span aria-hidden="true">·</span>
                    <span>{showAnswers ? 'نسخه مدرس (با پاسخ)' : 'نسخه زبان‌آموز (بدون پاسخ)'}</span>
                  </div>
                  <h2 className="text-2xl font-bold text-slate-900">{result.title}</h2>
                  <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">{result.summaryFa}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0 no-print">
                  <button
                    type="button"
                    onClick={() => {
                      setPracticeMode((v) => !v);
                      setCheckedAnswers(false);
                    }}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      practiceMode
                        ? 'bg-[#1D4ED8] border-[#1D4ED8] text-white'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <PenLine className="w-3.5 h-3.5" />
                    <span>{practiceMode ? 'خروج از حالت تمرین' : 'حالت تمرین تعاملی'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAnswers((v) => !v)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      showAnswers
                        ? 'bg-amber-50 border-amber-200 text-amber-800'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {showAnswers ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    <span>{showAnswers ? 'مخفی کردن پاسخ‌ها' : 'نمایش کلید پاسخ'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={saving || saved}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      saved
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {saved ? <Check className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5" />}
                    <span>{saved ? 'ذخیره شد' : 'ذخیره'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copied ? 'کپی شد' : 'کپی'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>چاپ</span>
                  </button>
                </div>
              </div>

              {/* Printable student name/date blank header */}
              <div className="hidden print-only pt-3 border-t border-dashed border-slate-300 text-xs text-slate-600 flex justify-between">
                <span>Nombre: ____________________________</span>
                <span>Fecha: ______________</span>
              </div>
            </div>

            <div className="p-6 sm:p-8 space-y-8">
              {result.readingPassage && (
                <section className="bg-slate-50 rounded-xl p-5 space-y-3">
                  <div className="text-xs text-slate-500">متن درک مطلب</div>
                  <h3 className="spanish-text text-lg font-semibold text-slate-900">
                    {result.readingPassage.titleEs}
                  </h3>
                  <p className="spanish-text text-sm text-slate-800 leading-[1.85] whitespace-pre-line">
                    {result.readingPassage.textEs}
                  </p>
                  {result.readingPassage.glossaryFa?.length > 0 && (
                    <div className="pt-3 border-t border-slate-200 text-xs text-slate-600 flex flex-wrap gap-x-4 gap-y-1">
                      {result.readingPassage.glossaryFa.map((g, i) => (
                        <span key={i}>{g}</span>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {result.sections.map((section, sIdx) => (
                <section key={sIdx} className="space-y-4 pt-6 first:pt-0 border-t first:border-t-0 border-slate-100">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">{section.titleFa}</h3>
                    <p className="spanish-text text-sm text-slate-600 mt-1">{section.instructionEs}</p>
                  </div>
                  <div className="space-y-4">
                    {section.questions.map((q) => (
                      <div key={q.number} className="pb-4 last:pb-0 border-b last:border-b-0 border-slate-100">
                        <div className="flex items-start gap-3">
                          <span className="font-mono text-xs font-semibold text-slate-500 pt-0.5 tabular-nums shrink-0">
                            {q.number}.
                          </span>
                          <div className="flex-1 space-y-2">
                            <p
                              className={
                                section.kind === 'translation'
                                  ? 'text-sm text-slate-900 leading-relaxed'
                                  : 'spanish-text text-sm text-slate-900 leading-relaxed'
                              }
                            >
                              {q.prompt}
                            </p>
                            {q.options && q.options.length > 0 ? (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                                {q.options.map((opt, oIdx) => {
                                  const selected = userAnswers[q.number] === opt;
                                  const isRight = isOptionAnswer(q, opt, oIdx);
                                  let optionCls = 'bg-slate-50 text-slate-700 border-transparent';
                                  if (practiceMode) {
                                    if (checkedAnswers) {
                                      if (isRight) {
                                        optionCls = 'bg-emerald-50 text-emerald-900 border-emerald-300';
                                      } else if (selected && !isRight) {
                                        optionCls = 'bg-red-50 text-red-900 border-red-300';
                                      } else {
                                        optionCls = 'bg-slate-50 text-slate-500 border-transparent';
                                      }
                                    } else if (selected) {
                                      optionCls = 'bg-blue-50 text-[#1D4ED8] border-[#1D4ED8]';
                                    } else {
                                      optionCls = 'bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-300';
                                    }
                                  }
                                  return practiceMode ? (
                                    <button
                                      key={oIdx}
                                      type="button"
                                      onClick={() => {
                                        if (checkedAnswers) return;
                                        setUserAnswers((prev) => ({ ...prev, [q.number]: opt }));
                                      }}
                                      className={`spanish-text text-sm rounded-lg px-3 py-2 border text-left transition-colors cursor-pointer ${optionCls}`}
                                    >
                                      {String.fromCharCode(65 + oIdx)}) {opt}
                                    </button>
                                  ) : (
                                    <div
                                      key={oIdx}
                                      className="spanish-text text-sm text-slate-700 bg-slate-50 rounded-lg px-3 py-1.5"
                                    >
                                      {String.fromCharCode(65 + oIdx)}) {opt}
                                    </div>
                                  );
                                })}
                              </div>
                            ) : (
                              practiceMode && (
                                <div className="pt-1 no-print">
                                  <input
                                    type="text"
                                    dir={section.kind === 'translation' ? 'ltr' : 'ltr'}
                                    value={userAnswers[q.number] || ''}
                                    disabled={checkedAnswers}
                                    onChange={(e) =>
                                      setUserAnswers((prev) => ({ ...prev, [q.number]: e.target.value }))
                                    }
                                    placeholder="پاسخ خود را به اسپانیایی بنویسید..."
                                    className={`w-full px-3.5 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 spanish-text ${
                                      checkedAnswers && section.kind === 'fill_blank'
                                        ? normalizeText(userAnswers[q.number] || '') === normalizeText(q.answer)
                                          ? 'border-emerald-300 bg-emerald-50/60 text-emerald-900'
                                          : 'border-red-300 bg-red-50/60 text-red-900'
                                        : 'border-slate-300 bg-white focus:border-[#1D4ED8]'
                                    }`}
                                  />
                                </div>
                              )
                            )}
                            {(showAnswers || (practiceMode && checkedAnswers)) && (
                              <div className="mt-2 bg-amber-50/70 border border-amber-200/80 rounded-lg px-3.5 py-2.5 space-y-1">
                                <div className="text-xs font-semibold text-amber-900">
                                  پاسخ صحیح:{' '}
                                  <span className="spanish-text font-medium">{q.answer}</span>
                                </div>
                                <p className="text-xs text-amber-800 leading-relaxed">
                                  {q.explanationFa}
                                </p>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              ))}

              {practiceMode && (
                <section className="pt-6 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4 no-print">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setCheckedAnswers(true)}
                      className="inline-flex items-center gap-1.5 px-5 py-2.5 text-sm font-semibold text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] transition-colors cursor-pointer"
                    >
                      <Check className="w-4 h-4" />
                      <span>بررسی پاسخ‌ها</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setUserAnswers({});
                        setCheckedAnswers(false);
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>پاک‌کردن پاسخ‌ها</span>
                    </button>
                  </div>

                  {practiceStats && practiceStats.total > 0 && (
                    <div className="text-sm font-medium text-slate-800 tabular-nums">
                      نتیجه بخش‌های خودارزیابی:{' '}
                      <span className="font-mono font-bold text-[#1D4ED8]">
                        {practiceStats.correct} / {practiceStats.total}
                      </span>
                      <span className="text-xs text-slate-500 mr-2">
                        ({Math.round((practiceStats.correct / practiceStats.total) * 100)}٪)
                      </span>
                    </div>
                  )}
                </section>
              )}

              <section className="pt-6 border-t border-slate-100 no-print">
                <p className="text-xs font-medium text-slate-500 mb-1">پیشنهاد برای مدرس</p>
                <p className="text-sm text-slate-700 leading-relaxed">{result.teacherTipFa}</p>
              </section>
            </div>
          </article>
        )}
      </div>
    </div>
  );
}
