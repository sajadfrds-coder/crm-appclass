import { useState, useEffect } from 'react';
import { Bookmark, Check, Copy, Loader2, Play, Printer, Volume2 } from 'lucide-react';
import type { CefrLevel, LessonPlanData, ToolPrefill } from '../types';
import { LiveClassModal } from './LiveClassModal';
import { copyToClipboard, formatLessonPlanText } from '../lib/formatters';
import { speakSpanish } from '../lib/speech';
import { saveMaterial } from '../lib/store';

const LEVELS: CefrLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1'];
const DURATIONS = [30, 45, 60, 90];
const SKILLS = ['مکالمه و تعامل', 'گرامر کاربردی', 'واژگان روزمره', 'درک مطلب', 'نوشتاری', 'شنیداری'];
const PRESETS = [
  'سفارش غذا و نوشیدنی در رستوران',
  'تفاوت کاربرد Ser و Estar',
  'روایت خاطرات گذشته با Indefinido و Imperfecto',
  'مصاحبه کاری به اسپانیایی',
];

interface LessonPlanToolProps {
  initialData?: LessonPlanData | null;
  prefill?: ToolPrefill | null;
  onSaved: () => void;
}

export function LessonPlanTool({ initialData, prefill, onSaved }: LessonPlanToolProps) {
  const [topic, setTopic] = useState(initialData?.topic || '');
  const [cefrLevel, setCefrLevel] = useState<CefrLevel>(initialData?.cefrLevel || 'A2');
  const [durationMinutes, setDurationMinutes] = useState<number>(initialData?.durationMinutes || 60);
  const [focusSkill, setFocusSkill] = useState(initialData?.focusSkill || SKILLS[0]);
  const [classType, setClassType] = useState('کلاس خصوصی / آنلاین');
  const [extraNotes, setExtraNotes] = useState('');

  const [result, setResult] = useState<LessonPlanData | null>(initialData || null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(Boolean(initialData));
  const [copied, setCopied] = useState(false);
  const [liveOpen, setLiveOpen] = useState(false);

  useEffect(() => {
    if (initialData) {
      setResult(initialData);
      setTopic(initialData.topic);
      setCefrLevel(initialData.cefrLevel);
      setDurationMinutes(initialData.durationMinutes);
      setFocusSkill(initialData.focusSkill);
      setSaved(true);
    }
  }, [initialData]);

  useEffect(() => {
    if (prefill) {
      setTopic(prefill.topic);
      setCefrLevel(prefill.cefrLevel);
      if (prefill.durationMinutes && DURATIONS.includes(prefill.durationMinutes)) {
        setDurationMinutes(prefill.durationMinutes);
      }
      if (prefill.focusSkill) {
        setFocusSkill(prefill.focusSkill);
      }
      if (typeof prefill.extraNotes === 'string') {
        setExtraNotes(prefill.extraNotes);
      }
      setSaved(false);
      setError(null);
    }
  }, [prefill]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (topic.trim().length < 2) {
      setError('لطفاً موضوع درس را وارد کنید.');
      return;
    }
    setLoading(true);
    setError(null);
    setSaved(false);
    try {
      const res = await fetch('/api/lesson-plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: topic.trim(),
          cefrLevel,
          durationMinutes,
          focusSkill,
          classType,
          extraNotes: extraNotes.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'خطا در تولید طرح درس.');
      }
      setResult(data as LessonPlanData);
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
        kind: 'lesson_plan',
        title: result.title,
        cefrLevel: result.cefrLevel,
        topic: result.topic,
        summary: result.summaryFa,
        content: result,
      });
      setSaved(true);
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در ذخیره‌سازی طرح درس.');
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async () => {
    if (!result) return;
    const ok = await copyToClipboard(formatLessonPlanText(result));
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
          <h2 className="text-lg font-semibold text-slate-900">طراحی طرح درس</h2>
          <p className="text-sm text-slate-500 mt-1">
            موضوع و سطح کلاس را مشخص کنید تا روند دقیقه‌به‌دقیقه آماده شود.
          </p>
        </div>

        <div className="space-y-2">
          <label htmlFor="lp-topic" className="block text-sm font-medium text-slate-700">
            موضوع جلسه
          </label>
          <input
            id="lp-topic"
            type="text"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="مثلاً: تفاوت Por و Para در سطح B1"
            className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
          />
          <div className="flex flex-wrap gap-x-3 gap-y-1.5 pt-1">
            {PRESETS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setTopic(p)}
                className="text-xs text-slate-500 hover:text-[#1D4ED8] transition-colors cursor-pointer underline-offset-4 hover:underline"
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
          <span className="block text-sm font-medium text-slate-700">مدت زمان کلاس (دقیقه)</span>
          <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 rounded-lg">
            {DURATIONS.map((dur) => (
              <button
                key={dur}
                type="button"
                onClick={() => setDurationMinutes(dur)}
                className={`py-1.5 text-xs font-medium tabular-nums rounded-md transition-colors cursor-pointer ${
                  durationMinutes === dur ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {dur} دقیقه
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label htmlFor="lp-skill" className="block text-sm font-medium text-slate-700">
              مهارت اصلی
            </label>
            <select
              id="lp-skill"
              value={focusSkill}
              onChange={(e) => setFocusSkill(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
            >
              {SKILLS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="lp-type" className="block text-sm font-medium text-slate-700">
              نوع کلاس
            </label>
            <select
              id="lp-type"
              value={classType}
              onChange={(e) => setClassType(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
            >
              <option value="کلاس خصوصی / آنلاین">کلاس خصوصی / آنلاین</option>
              <option value="کلاس گروهی بزرگسالان">کلاس گروهی بزرگسالان</option>
              <option value="کلاس نوجوانان">کلاس نوجوانان</option>
              <option value="آمادگی آزمون DELE">آمادگی آزمون DELE</option>
            </select>
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="lp-notes" className="block text-sm font-medium text-slate-700">
            یادداشت اختیاری برای مدرس
          </label>
          <textarea
            id="lp-notes"
            rows={2}
            value={extraNotes}
            onChange={(e) => setExtraNotes(e.target.value)}
            placeholder="مثلاً: تأکید روی اشتباهات رایج فارسی‌زبانان..."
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
              <span>در حال طراحی طرح درس...</span>
            </>
          ) : (
            <span>ساخت طرح درس</span>
          )}
        </button>
      </form>

      {/* Output Sheet */}
      <div className="lg:col-span-8 print-sheet">
        {loading ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-5 animate-pulse">
            <div className="h-6 bg-slate-100 rounded w-1/2" />
            <div className="h-4 bg-slate-100 rounded w-3/4" />
            <div className="pt-4 space-y-3 border-t border-slate-100">
              <div className="h-16 bg-slate-100 rounded-lg" />
              <div className="h-16 bg-slate-100 rounded-lg" />
              <div className="h-16 bg-slate-100 rounded-lg" />
            </div>
          </div>
        ) : !result ? (
          <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
            <p className="font-display-es text-lg text-slate-400 mb-2">Plan de Clase</p>
            <h3 className="text-base font-semibold text-slate-900 mb-2">
              هنوز طرح درسی تولید نشده است
            </h3>
            <p className="text-sm text-slate-500 max-w-md mx-auto leading-relaxed">
              موضوع، سطح و مدت کلاس را از ستون سمت راست انتخاب کنید تا یک طرح درس منظم شامل زمان‌بندی، واژگان، نکته گرامری و تکلیف آماده شود.
            </p>
          </div>
        ) : (
          <article className="bg-white border border-slate-200 rounded-xl overflow-hidden print-sheet">
            {/* Sheet Header */}
            <div className="p-6 sm:p-8 border-b border-slate-200 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-2 tabular-nums">
                  <span className="font-mono">{result.cefrLevel}</span>
                  <span aria-hidden="true">·</span>
                  <span>{result.durationMinutes} دقیقه</span>
                  <span aria-hidden="true">·</span>
                  <span>{result.focusSkill}</span>
                </div>
                <h2 className="text-2xl font-bold text-slate-900 leading-snug">{result.title}</h2>
                <p className="text-sm text-slate-600 mt-2 leading-relaxed">{result.summaryFa}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0 no-print">
                <button
                  type="button"
                  onClick={() => setLiveOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#1D4ED8] text-white hover:bg-[#1E40AF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  <span>ارائه در کلاس</span>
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
                  <span>{saved ? 'ذخیره شد' : saving ? 'ذخیره...' : 'ذخیره'}</span>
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

            <div className="p-6 sm:p-8 space-y-8">
              {/* Goals */}
              <section>
                <h3 className="text-sm font-semibold text-slate-900 mb-3">اهداف یادگیری جلسه</h3>
                <ul className="space-y-2 text-sm text-slate-700 leading-relaxed list-disc pr-5">
                  {result.learningGoalsFa.map((goal, idx) => (
                    <li key={idx}>{goal}</li>
                  ))}
                </ul>
              </section>

              {/* Stages Timeline */}
              <section className="pt-6 border-t border-slate-100">
                <h3 className="text-sm font-semibold text-slate-900 mb-4">زمان‌بندی و روند اجرا</h3>
                <div className="divide-y divide-slate-100">
                  {result.stages.map((stage, idx) => (
                    <div key={idx} className="py-4 first:pt-0 last:pb-0 grid grid-cols-1 sm:grid-cols-12 gap-4">
                      <div className="sm:col-span-3">
                        <div className="text-sm font-semibold text-slate-900">{stage.phase}</div>
                        <div className="text-xs text-[#1D4ED8] font-medium tabular-nums mt-0.5">
                          {stage.minutes} دقیقه
                        </div>
                      </div>
                      <div className="sm:col-span-9 space-y-2">
                        <p className="text-xs text-slate-500">هدف: {stage.objectiveFa}</p>
                        <p className="text-sm text-slate-700 leading-relaxed">{stage.teacherStepsFa}</p>
                        {stage.spanishExamples?.length > 0 && (
                          <div className="pt-1 space-y-1.5">
                            {stage.spanishExamples.map((ex, i) => (
                              <div key={i} className="flex items-center justify-between gap-3 bg-slate-50 rounded-lg px-3 py-2">
                                <span className="spanish-text text-sm text-slate-800">{ex}</span>
                                <button
                                  type="button"
                                  onClick={() => speakSpanish(ex)}
                                  title="پخش تلفظ"
                                  className="text-slate-400 hover:text-[#1D4ED8] transition-colors shrink-0 cursor-pointer no-print"
                                >
                                  <Volume2 className="w-4 h-4" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* Key Vocabulary */}
              <section className="pt-6 border-t border-slate-100">
                <h3 className="text-sm font-semibold text-slate-900 mb-3">واژگان کلیدی</h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs text-slate-500">
                        <th className="py-2 pl-3 text-right font-medium">اسپانیایی</th>
                        <th className="py-2 px-3 text-right font-medium">معادل فارسی</th>
                        <th className="py-2 pr-3 text-right font-medium">مثال کاربردی</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {result.keyVocabulary.map((vocab, idx) => (
                        <tr key={idx}>
                          <td className="py-2.5 pl-3 whitespace-nowrap">
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => speakSpanish(vocab.es)}
                                className="text-slate-400 hover:text-[#1D4ED8] cursor-pointer no-print"
                                title="پخش تلفظ"
                              >
                                <Volume2 className="w-3.5 h-3.5" />
                              </button>
                              <span className="spanish-text font-medium text-slate-900">{vocab.es}</span>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-slate-700">{vocab.fa}</td>
                          <td className="py-2.5 pr-3">
                            <span className="spanish-text text-slate-600">{vocab.example}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* Grammar Note & Whiteboard Summary */}
              <section className="pt-6 border-t border-slate-100 grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 mb-2">نکته گرامری مدرس</h3>
                  <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                    {result.grammarNoteFa}
                  </p>
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 mb-2">خلاصه برای نوشتن روی تخته</h3>
                  <ul className="space-y-1.5 bg-slate-50 rounded-lg p-4">
                    {result.boardSummary.map((line, i) => (
                      <li key={i} className="spanish-text text-sm text-slate-800">
                        {line}
                      </li>
                    ))}
                  </ul>
                </div>
              </section>

              {/* Homework */}
              <section className="pt-6 border-t border-slate-100">
                <h3 className="text-sm font-semibold text-slate-900 mb-2">تکلیف پیشنهادی پایان جلسه</h3>
                <p className="text-sm text-slate-700 leading-relaxed mb-2">{result.homeworkFa}</p>
                <div className="bg-slate-50 rounded-lg px-4 py-3 flex items-center justify-between gap-3">
                  <span className="spanish-text text-sm text-slate-800">{result.homeworkPromptEs}</span>
                  <button
                    type="button"
                    onClick={() => speakSpanish(result.homeworkPromptEs)}
                    className="text-slate-400 hover:text-[#1D4ED8] cursor-pointer shrink-0 no-print"
                    title="پخش تلفظ"
                  >
                    <Volume2 className="w-4 h-4" />
                  </button>
                </div>
              </section>
            </div>
          </article>
        )}
      </div>

      {liveOpen && result && (
        <LiveClassModal plan={result} onClose={() => setLiveOpen(false)} />
      )}
    </div>
  );
}
