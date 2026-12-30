import { useRef, useState, useEffect } from 'react';
import { Bookmark, Check, Copy, FileText, Loader2, Printer, Volume2 } from 'lucide-react';
import type { CefrLevel, GradingData, MaterialRecord, StudentRecord, ToolPrefill } from '../types';
import { copyToClipboard, formatGradingText } from '../lib/formatters';
import { speakSpanish } from '../lib/speech';
import { saveMaterial } from '../lib/store';

const LEVELS: CefrLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1'];
const ACCENT_CHARS = ['á', 'é', 'í', 'ó', 'ú', 'ü', 'ñ', '¿', '¡'];
const SAMPLE_TEXT =
  'Ayer yo fui a un restaurante muy bueno con mis amigos. Yo comí paella y bebí agua. La comida estaba muy delicioso, pero el camarero era un poco lento. Despues nosotros caminamos por el parque y hablamos mucho sobre nuestro viaje a España.';

interface GradingToolProps {
  students: StudentRecord[];
  materials?: MaterialRecord[];
  initialData?: GradingData | null;
  initialStudentName?: string;
  onSaved: () => void;
  onCreateRemedialWorksheet?: (prefill: ToolPrefill) => void;
}

export function GradingTool({
  students,
  materials = [],
  initialData,
  initialStudentName,
  onSaved,
  onCreateRemedialWorksheet,
}: GradingToolProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [studentText, setStudentText] = useState(initialData?.originalText || '');
  const [taskPrompt, setTaskPrompt] = useState('');
  const [cefrLevel, setCefrLevel] = useState<CefrLevel>(initialData?.cefrLevel || 'A2');
  const [selectedStudentId, setSelectedStudentId] = useState('');

  const [result, setResult] = useState<GradingData | null>(initialData || null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(Boolean(initialData));
  const [copiedFeedback, setCopiedFeedback] = useState(false);
  const [copiedAll, setCopiedAll] = useState(false);

  useEffect(() => {
    if (initialData) {
      setResult(initialData);
      setStudentText(initialData.originalText);
      setCefrLevel(initialData.cefrLevel);
      setSaved(true);
    }
  }, [initialData]);

  const selectedStudent = students.find((s) => s.id === selectedStudentId);
  const selectedStudentGrades = selectedStudent
    ? materials.filter((m) => m.kind === 'grading' && m.studentId === selectedStudent.id && typeof m.score === 'number')
    : [];
  const selectedAvgScore =
    selectedStudentGrades.length > 0
      ? Math.round(
          selectedStudentGrades.reduce((sum, item) => sum + (item.score || 0), 0) /
            selectedStudentGrades.length
        )
      : null;

  const insertAccentChar = (ch: string) => {
    const el = textareaRef.current;
    if (!el) {
      setStudentText((prev) => prev + ch);
      return;
    }
    const start = el.selectionStart ?? studentText.length;
    const end = el.selectionEnd ?? studentText.length;
    const next = studentText.slice(0, start) + ch + studentText.slice(end);
    setStudentText(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + ch.length, start + ch.length);
    });
  };

  const wordCount = studentText.trim() ? studentText.trim().split(/\s+/).length : 0;

  const handleGrade = async (e: React.FormEvent) => {
    e.preventDefault();
    if (studentText.trim().length < 5) {
      setError('لطفاً متن تکلیف زبان‌آموز را وارد کنید.');
      return;
    }
    setLoading(true);
    setError(null);
    setSaved(false);
    try {
      const res = await fetch('/api/grade-homework', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentText: studentText.trim(),
          taskPrompt: taskPrompt.trim(),
          cefrLevel,
          studentName: selectedStudent?.name || initialStudentName || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'خطا در تصحیح تکلیف.');
      }
      setResult(data as GradingData);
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
        kind: 'grading',
        title: result.title,
        cefrLevel: result.cefrLevel,
        topic: taskPrompt.trim() || 'تکلیف نوشتاری',
        summary: result.summaryFa,
        studentId: selectedStudent?.id,
        studentName: selectedStudent?.name,
        score: result.overallScore,
        content: result,
      });
      setSaved(true);
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در ذخیره گزارش تصحیح.');
    } finally {
      setSaving(false);
    }
  };

  const copyFeedbackOnly = async () => {
    if (!result) return;
    const ok = await copyToClipboard(result.studentFeedbackFa);
    if (ok) {
      setCopiedFeedback(true);
      setTimeout(() => setCopiedFeedback(false), 1800);
    }
  };

  const copyFullReport = async () => {
    if (!result) return;
    const ok = await copyToClipboard(formatGradingText(result, selectedStudent?.name || initialStudentName));
    if (ok) {
      setCopiedAll(true);
      setTimeout(() => setCopiedAll(false), 1800);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <form
        onSubmit={handleGrade}
        className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-5 no-print"
      >
        <div>
          <h2 className="text-lg font-semibold text-slate-900">تصحیح تکلیف زبان‌آموز</h2>
          <p className="text-sm text-slate-500 mt-1">
            متن اسپانیایی را بچسبانید تا خطاها، نمره معیارمند و پیام بازخورد فارسی آماده شود.
          </p>
        </div>

        <div className="space-y-2">
          <label htmlFor="gr-student" className="block text-sm font-medium text-slate-700">
            انتخاب زبان‌آموز (اختیاری)
          </label>
          <select
            id="gr-student"
            value={selectedStudentId}
            onChange={(e) => {
              setSelectedStudentId(e.target.value);
              const found = students.find((s) => s.id === e.target.value);
              if (found) setCefrLevel(found.cefrLevel);
            }}
            className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
          >
            <option value="">بدون اتصال به زبان‌آموز مشخص</option>
            {students.map((stu) => (
              <option key={stu.id} value={stu.id}>
                {stu.name} ({stu.cefrLevel})
              </option>
            ))}
          </select>
          {selectedStudent && (
            <p className="text-[11px] text-slate-500 tabular-nums">
              {selectedStudentGrades.length > 0
                ? `${selectedStudentGrades.length} تکلیف قبلی · میانگین ${selectedAvgScore}/100`
                : 'اولین تکلیف ثبت‌شده برای این زبان‌آموز'}
            </p>
          )}
        </div>

        <div className="space-y-2">
          <span className="block text-sm font-medium text-slate-700">سطح هدف</span>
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

        <div className="space-y-1.5">
          <label htmlFor="gr-prompt" className="block text-sm font-medium text-slate-700">
            موضوع تکلیف (اختیاری)
          </label>
          <input
            id="gr-prompt"
            type="text"
            value={taskPrompt}
            onChange={(e) => setTaskPrompt(e.target.value)}
            placeholder="مثلاً: یک تجربه شام بیرون از خانه را تعریف کن"
            className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label htmlFor="gr-text" className="text-sm font-medium text-slate-700">
              متن ارسالی زبان‌آموز (اسپانیایی)
            </label>
            <button
              type="button"
              onClick={() => setStudentText(SAMPLE_TEXT)}
              className="text-xs text-[#1D4ED8] hover:underline underline-offset-4 cursor-pointer"
            >
              متن نمونه
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-1 py-0.5" dir="ltr">
            {ACCENT_CHARS.map((ch) => (
              <button
                key={ch}
                type="button"
                onClick={() => insertAccentChar(ch)}
                className="px-2 py-0.5 text-xs font-mono bg-slate-100 hover:bg-slate-200 text-slate-800 rounded cursor-pointer"
                title={`درج کاراکتر ${ch}`}
              >
                {ch}
              </button>
            ))}
            <span className="text-[11px] text-slate-400 mr-auto ml-2 tabular-nums" dir="rtl">
              {wordCount} کلمه
            </span>
          </div>
          <textarea
            ref={textareaRef}
            id="gr-text"
            rows={7}
            dir="ltr"
            value={studentText}
            onChange={(e) => setStudentText(e.target.value)}
            placeholder="Escribe o pega el texto del estudiante aquí..."
            className="w-full px-3.5 py-2.5 text-sm spanish-text bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8] resize-y leading-relaxed"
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
              <span>در حال بررسی دقیق متن...</span>
            </>
          ) : (
            <span>تصحیح و ارزیابی</span>
          )}
        </button>
      </form>

      <div className="lg:col-span-8 print-sheet">
        {loading ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-5 animate-pulse">
            <div className="h-6 bg-slate-100 rounded w-1/3" />
            <div className="h-20 bg-slate-100 rounded-lg" />
            <div className="h-32 bg-slate-100 rounded-lg" />
          </div>
        ) : !result ? (
          <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
            <p className="font-display-es text-lg text-slate-400 mb-2">Corrección Guiada</p>
            <h3 className="text-base font-semibold text-slate-900 mb-2">
              متنی برای تصحیح ارسال نشده است
            </h3>
            <p className="text-sm text-slate-500 max-w-md mx-auto leading-relaxed">
              تکلیف زبان‌آموز را وارد کنید تا نسخه اصلاح‌شده، فهرست خطاها با توضیح فارسی و بازخورد آماده ارسال در اختیار شما قرار گیرد.
            </p>
          </div>
        ) : (
          <article className="bg-white border border-slate-200 rounded-xl overflow-hidden print-sheet">
            <div className="p-6 sm:p-8 border-b border-slate-200 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-2 tabular-nums">
                  <span className="font-mono">هدف {result.cefrLevel}</span>
                  <span aria-hidden="true">·</span>
                  <span>سطح برآوردی: {result.estimatedLevel}</span>
                  {(selectedStudent?.name || initialStudentName) && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{selectedStudent?.name || initialStudentName}</span>
                    </>
                  )}
                </div>
                <h2 className="text-2xl font-bold text-slate-900">{result.title}</h2>
                <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">{result.summaryFa}</p>
              </div>
              <div className="flex flex-col sm:items-end gap-3 shrink-0">
                <div className="text-right sm:text-left">
                  <span className="text-xs text-slate-500 block">نمره کل</span>
                  <span className="text-3xl font-bold font-mono tabular-nums text-slate-900">
                    {result.overallScore}
                    <span className="text-sm font-normal text-slate-400"> / 100</span>
                  </span>
                </div>
                <div className="flex items-center gap-2 no-print">
                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={saving || saved}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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
                    onClick={copyFullReport}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copiedAll ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedAll ? 'کپی شد' : 'کپی گزارش'}</span>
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
            </div>

            <div className="p-6 sm:p-8 space-y-8">
              {/* Rubric Grid */}
              <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                {result.rubric.map((item, idx) => {
                  const pct = Math.max(0, Math.min(100, Math.round((item.score / (item.maxScore || 25)) * 100)));
                  return (
                    <div key={idx} className="space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-xs font-medium text-slate-700">{item.labelFa}</span>
                        <span className="font-mono text-xs font-semibold tabular-nums text-slate-900">
                          {item.score}/{item.maxScore}
                        </span>
                      </div>
                      <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                        <div className="h-full bg-[#1D4ED8] rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                      <p className="text-xs text-slate-500 leading-relaxed">{item.commentFa}</p>
                    </div>
                  );
                })}
              </section>

              {/* Corrected vs Natural Rewrite */}
              <section className="pt-6 border-t border-slate-100 grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-slate-900">متن اصلاح‌شده</h3>
                    <button
                      type="button"
                      onClick={() => speakSpanish(result.correctedText)}
                      className="text-slate-400 hover:text-[#1D4ED8] cursor-pointer no-print"
                      title="پخش تلفظ"
                    >
                      <Volume2 className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="spanish-text text-sm text-slate-800 bg-slate-50 rounded-lg p-4 leading-[1.85]">
                    {result.correctedText}
                  </p>
                </div>
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-slate-900">نسخه روان‌تر و طبیعی‌تر</h3>
                    <button
                      type="button"
                      onClick={() => speakSpanish(result.naturalRewriteEs)}
                      className="text-slate-400 hover:text-[#1D4ED8] cursor-pointer no-print"
                      title="پخش تلفظ"
                    >
                      <Volume2 className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="spanish-text text-sm text-slate-800 bg-slate-50 rounded-lg p-4 leading-[1.85]">
                    {result.naturalRewriteEs}
                  </p>
                </div>
              </section>

              {/* Error Breakdown Table */}
              <section className="pt-6 border-t border-slate-100">
                <h3 className="text-sm font-semibold text-slate-900 mb-3">
                  خطاهای شناسایی‌شده ({result.errors.length})
                </h3>
                {result.errors.length === 0 ? (
                  <p className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg p-4">
                    خطای قابل‌توجهی در این متن دیده نشد.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 text-xs text-slate-500">
                          <th className="py-2 pl-3 text-right font-medium">دسته</th>
                          <th className="py-2 px-3 text-right font-medium">عبارت قبلی</th>
                          <th className="py-2 px-3 text-right font-medium">اصلاح‌شده</th>
                          <th className="py-2 pr-3 text-right font-medium">توضیح فارسی</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {result.errors.map((errItem, idx) => (
                          <tr key={idx}>
                            <td className="py-3 pl-3 text-xs text-slate-500 whitespace-nowrap align-top">
                              {errItem.category}
                            </td>
                            <td className="py-3 px-3 align-top">
                              <span className="spanish-text text-red-700 line-through">{errItem.original}</span>
                            </td>
                            <td className="py-3 px-3 align-top">
                              <span className="spanish-text text-emerald-700 font-medium">{errItem.corrected}</span>
                            </td>
                            <td className="py-3 pr-3 text-slate-700 leading-relaxed align-top">
                              {errItem.explanationFa}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {/* Ready-to-send Feedback */}
              <section className="pt-6 border-t border-slate-100 space-y-3">
                <div className="flex items-center justify-between gap-4">
                  <h3 className="text-sm font-semibold text-slate-900">پیام بازخورد آماده ارسال برای زبان‌آموز</h3>
                  <button
                    type="button"
                    onClick={copyFeedbackOnly}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1D4ED8] hover:underline underline-offset-4 cursor-pointer no-print"
                  >
                    {copiedFeedback ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedFeedback ? 'کپی شد' : 'کپی پیام'}</span>
                  </button>
                </div>
                <p className="text-sm text-slate-700 bg-slate-50 rounded-lg p-4 leading-[1.9] whitespace-pre-line">
                  {result.studentFeedbackFa}
                </p>
                {result.nextExerciseEs && (
                  <div className="pt-2">
                    <p className="text-xs font-medium text-slate-500 mb-1.5">تمرین کوتاه پیشنهادی بعدی</p>
                    <p className="spanish-text text-sm text-slate-800">{result.nextExerciseEs}</p>
                  </div>
                )}
                {onCreateRemedialWorksheet && result.errors.length > 0 && (
                  <div className="pt-3 no-print">
                    <button
                      type="button"
                      onClick={() => {
                        const topCats = Array.from(new Set(result.errors.map((e) => e.category))).slice(0, 3);
                        onCreateRemedialWorksheet({
                          topic: `رفع اشکال هدفمند (${topCats.join('، ')}) — سطح ${result.cefrLevel}`,
                          cefrLevel: result.cefrLevel,
                          nonce: Date.now(),
                        });
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#1D4ED8] text-white rounded-lg hover:bg-[#1E40AF] transition-colors cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>ساخت برگه تمرین رفع اشکال از این خطاها</span>
                    </button>
                  </div>
                )}
              </section>
            </div>
          </article>
        )}
      </div>
    </div>
  );
}
