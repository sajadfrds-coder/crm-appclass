import { useState, useEffect } from 'react';
import {
  Check,
  Copy,
  FileText,
  Loader2,
  Printer,
  RotateCcw,
  Square,
  Volume2,
} from 'lucide-react';
import type { CefrLevel, ReadingStudioData, SpanishVariety, ToolPrefill } from '../types';
import { speakSpanish, stopSpeech } from '../lib/speech';
import { copyToClipboard } from '../lib/formatters';

const LEVELS: CefrLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1'];
const SPEEDS = [
  { label: '0.75× آهسته', value: 0.75 },
  { label: '0.92× استاندارد', value: 0.92 },
  { label: '1.08× طبیعی', value: 1.08 },
];
const PRESETS = [
  'یک روز معمولی در بازار سنتی مادرید',
  'فرهنگ قهوه و چت دوستانه در کافه‌های بوینس‌آیرس',
  'تأثیر کار از راه دور روی سبک زندگی جوانان اسپانیا',
  'سفر با قطار سریع‌السیر بین بارسلونا و والنسیا',
];

interface ReadingStudioToolProps {
  onCreateWorksheet: (prefill: ToolPrefill) => void;
}

export function ReadingStudioTool({ onCreateWorksheet }: ReadingStudioToolProps) {
  const [mode, setMode] = useState<'generate' | 'adapt'>('generate');
  const [topicOrText, setTopicOrText] = useState('');
  const [cefrLevel, setCefrLevel] = useState<CefrLevel>('A2');
  const [variety, setVariety] = useState<SpanishVariety>('es-ES');
  const [wordTarget, setWordTarget] = useState(180);
  const [questionCount, setQuestionCount] = useState(5);

  const [result, setResult] = useState<ReadingStudioData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [speechRate, setSpeechRate] = useState(0.92);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [copied, setCopied] = useState(false);

  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    return () => {
      stopSpeech();
    };
  }, []);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (topicOrText.trim().length < 3) {
      setError(mode === 'adapt' ? 'لطفاً متن اسپانیایی را برای هم‌سطح‌سازی وارد کنید.' : 'لطفاً موضوع متن را وارد کنید.');
      return;
    }
    stopSpeech();
    setIsSpeaking(false);
    setLoading(true);
    setError(null);
    setAnswers({});
    setChecked(false);
    try {
      const res = await fetch('/api/reading-studio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode,
          topicOrText: topicOrText.trim(),
          cefrLevel,
          variety,
          wordTarget,
          questionCount,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'خطا در آماده‌سازی متن درک مطلب.');
      }
      setResult(data as ReadingStudioData);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در ارتباط با سرور.');
    } finally {
      setLoading(false);
    }
  };

  const handleToggleSpeech = () => {
    if (!result) return;
    if (isSpeaking) {
      stopSpeech();
      setIsSpeaking(false);
      return;
    }
    setIsSpeaking(true);
    speakSpanish(result.adaptedTextEs, result.variety, speechRate, () => setIsSpeaking(false));
  };

  const handleCopy = async () => {
    if (!result) return;
    const text = [
      `${result.titleEs} (${result.cefrLevel}) — ${result.titleFa}`,
      '',
      result.adaptedTextEs,
      '',
      'واژه‌نامه کلیدی:',
      ...result.glossary.map((g) => `- ${g.es} (${g.posFa}): ${g.fa}`),
      '',
      'سؤال‌های درک مطلب:',
      ...result.comprehensionQuestions.flatMap((q) => [
        `${q.number}. ${q.questionEs}`,
        ...q.options.map((opt, idx) => `   ${String.fromCharCode(65 + idx)}) ${opt}`),
      ]),
    ].join('\n');
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const score =
    result && checked
      ? result.comprehensionQuestions.filter((q) => answers[q.number] === q.correctIndex).length
      : 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Control Panel */}
      <form
        onSubmit={handleGenerate}
        className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-5 no-print"
      >
        <div>
          <h2 className="text-lg font-semibold text-slate-900">متن‌ساز و هم‌سطح‌سازی</h2>
          <p className="text-sm text-slate-500 mt-1">
            متن فرهنگی جدید تولید کنید یا یک خبر اسپانیایی سخت را دقیقاً به سطح کلاس خودتان ساده کنید.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => {
              setMode('generate');
              setTopicOrText('');
            }}
            className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              mode === 'generate' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            تولید متن جدید
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('adapt');
              setTopicOrText('');
            }}
            className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              mode === 'adapt' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            ساده‌سازی متن من
          </button>
        </div>

        <div className="space-y-2">
          <label htmlFor="rs-input" className="block text-sm font-medium text-slate-700">
            {mode === 'adapt' ? 'متن اسپانیایی اصلی' : 'موضوع متن درک مطلب'}
          </label>
          {mode === 'adapt' ? (
            <textarea
              id="rs-input"
              rows={6}
              dir="ltr"
              value={topicOrText}
              onChange={(e) => setTopicOrText(e.target.value)}
              placeholder="Pega aquí cualquier artículo o texto en español..."
              className="w-full px-3.5 py-2.5 text-sm spanish-text bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8] resize-y leading-relaxed"
            />
          ) : (
            <>
              <input
                id="rs-input"
                type="text"
                value={topicOrText}
                onChange={(e) => setTopicOrText(e.target.value)}
                placeholder="مثلاً: رسم‌های شب سال نو در اسپانیا"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
              />
              <div className="flex flex-wrap gap-x-3 gap-y-1.5 pt-1">
                {PRESETS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setTopicOrText(p)}
                    className="text-xs text-slate-500 hover:text-[#1D4ED8] hover:underline underline-offset-4 cursor-pointer"
                  >
                    {p}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>

        <div className="space-y-2">
          <span className="block text-sm font-medium text-slate-700">سطح هدف CEFR</span>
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
          <span className="block text-sm font-medium text-slate-700">لهجه اسپانیایی</span>
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setVariety('es-ES')}
              className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                variety === 'es-ES' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              اسپانیا (España)
            </button>
            <button
              type="button"
              onClick={() => setVariety('es-MX')}
              className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                variety === 'es-MX' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              آمریکای لاتین (LatAm)
            </button>
          </div>
        </div>

        {mode === 'generate' && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <label htmlFor="rs-words" className="font-medium text-slate-700">
                طول تقریبی متن
              </label>
              <span className="font-mono text-xs text-slate-600 tabular-nums">{wordTarget} کلمه</span>
            </div>
            <input
              id="rs-words"
              type="range"
              min={100}
              max={380}
              step={20}
              value={wordTarget}
              onChange={(e) => setWordTarget(Number(e.target.value))}
              className="w-full accent-[#1D4ED8]"
            />
          </div>
        )}

        <div className="space-y-2">
          <div className="flex items-center justify-between text-sm">
            <label htmlFor="rs-qcount" className="font-medium text-slate-700">
              تعداد سؤال درک مطلب
            </label>
            <span className="font-mono text-xs text-slate-600 tabular-nums">{questionCount} سؤال</span>
          </div>
          <input
            id="rs-qcount"
            type="range"
            min={3}
            max={8}
            step={1}
            value={questionCount}
            onChange={(e) => setQuestionCount(Number(e.target.value))}
            className="w-full accent-[#1D4ED8]"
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
              <span>{mode === 'adapt' ? 'در حال هم‌سطح‌سازی...' : 'در حال تولید متن...'}</span>
            </>
          ) : (
            <span>{mode === 'adapt' ? 'بازنویسی به سطح انتخاب‌شده' : 'ساخت متن و سؤال‌ها'}</span>
          )}
        </button>
      </form>

      {/* Output Sheet */}
      <div className="lg:col-span-8 print-sheet">
        {loading ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-5 animate-pulse">
            <div className="h-6 bg-slate-100 rounded w-1/2" />
            <div className="h-32 bg-slate-100 rounded-lg" />
            <div className="h-24 bg-slate-100 rounded-lg" />
          </div>
        ) : !result ? (
          <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
            <p className="font-display-es text-lg text-slate-400 mb-2">Lectura Graduada</p>
            <h3 className="text-base font-semibold text-slate-900 mb-2">
              هنوز متنی آماده نشده است
            </h3>
            <p className="text-sm text-slate-500 max-w-md mx-auto leading-relaxed">
              موضوع دلخواه را بنویسید یا یک متن واقعی اسپانیایی را بچسبانید تا نسخه متناسب با سطح CEFR زبان‌آموزان، واژه‌نامه فارسی، پخش صوتی با سرعت قابل تنظیم و سؤال درک مطلب آماده شود.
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
                    <span>{result.variety === 'es-MX' ? 'آمریکای لاتین' : 'اسپانیا'}</span>
                    <span aria-hidden="true">·</span>
                    <span>{result.wordCount} کلمه</span>
                    <span aria-hidden="true">·</span>
                    <span>حدود {result.estimatedMinutes} دقیقه</span>
                  </div>
                  <h2 className="spanish-text text-2xl font-bold text-slate-900">{result.titleEs}</h2>
                  <p className="text-sm font-medium text-slate-700 mt-1">{result.titleFa}</p>
                  <p className="text-xs text-slate-500 mt-1 leading-relaxed">{result.summaryFa}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0 no-print">
                  <button
                    type="button"
                    onClick={() =>
                      onCreateWorksheet({
                        topic: `درک مطلب و واژگان: ${result.titleEs}`,
                        cefrLevel: result.cefrLevel,
                        nonce: Date.now(),
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#1D4ED8] text-white rounded-lg hover:bg-[#1E40AF] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>ساخت برگه تمرین</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copied ? 'کپی شد' : 'کپی'}</span>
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

              {/* Audio Read-Aloud Controls */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 no-print">
                <button
                  type="button"
                  onClick={handleToggleSpeech}
                  className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                    isSpeaking
                      ? 'bg-amber-50 border-amber-200 text-amber-800'
                      : 'bg-slate-50 border-slate-200 text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  {isSpeaking ? <Square className="w-3.5 h-3.5" /> : <Volume2 className="w-4 h-4" />}
                  <span>{isSpeaking ? 'توقف پخش صوتی' : 'خواندن متن با صدای اسپانیایی'}</span>
                </button>
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {SPEEDS.map((sp) => (
                    <button
                      key={sp.value}
                      type="button"
                      onClick={() => {
                        setSpeechRate(sp.value);
                        if (isSpeaking) {
                          stopSpeech();
                          setIsSpeaking(false);
                        }
                      }}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded-md whitespace-nowrap cursor-pointer ${
                        speechRate === sp.value ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                      }`}
                    >
                      {sp.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="p-6 sm:p-8 space-y-8">
              {/* Reading Body */}
              <section className="bg-slate-50 rounded-xl p-6">
                <p className="spanish-text text-[15.5px] sm:text-base text-slate-900 leading-[2.0] whitespace-pre-line">
                  {result.adaptedTextEs}
                </p>
              </section>

              {/* Glossary & Grammar Highlights */}
              <section className="pt-6 border-t border-slate-100 grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 mb-3">واژه‌نامه کلیدی</h3>
                  <div className="divide-y divide-slate-100">
                    {result.glossary.map((item, idx) => (
                      <div key={idx} className="py-2 flex items-center justify-between gap-3 text-sm">
                        <div className="flex items-center gap-2 min-w-0">
                          <button
                            type="button"
                            onClick={() => speakSpanish(item.es, result.variety, speechRate)}
                            className="text-slate-400 hover:text-[#1D4ED8] cursor-pointer shrink-0 no-print"
                            title="تلفظ"
                          >
                            <Volume2 className="w-3.5 h-3.5" />
                          </button>
                          <span className="spanish-text font-medium text-slate-900 truncate">{item.es}</span>
                          <span className="text-[11px] text-slate-400 shrink-0">{item.posFa}</span>
                        </div>
                        <span className="text-slate-700 text-xs shrink-0">{item.fa}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-6">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 mb-3">نکات گرامری داخل متن</h3>
                    <ul className="space-y-2 text-sm text-slate-700 leading-relaxed list-disc pr-5">
                      {result.grammarHighlightsFa.map((note, idx) => (
                        <li key={idx}>{note}</li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 mb-3">سؤال‌های بحث کلاسی</h3>
                    <ul className="space-y-2 text-sm text-slate-700 leading-relaxed list-disc pr-5">
                      {result.discussionPromptsFa.map((prompt, idx) => (
                        <li key={idx}>{prompt}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </section>

              {/* Interactive Comprehension Questions */}
              <section className="pt-6 border-t border-slate-100 space-y-5">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-sm font-semibold text-slate-900">
                    سؤال‌های درک مطلب ({result.comprehensionQuestions.length})
                  </h3>
                  {checked && (
                    <span className="text-xs font-mono font-semibold text-[#1D4ED8] tabular-nums">
                      نتیجه: {score} / {result.comprehensionQuestions.length}
                    </span>
                  )}
                </div>

                <div className="space-y-5">
                  {result.comprehensionQuestions.map((q) => {
                    const picked = answers[q.number];
                    return (
                      <div key={q.number} className="space-y-2.5">
                        <p className="spanish-text text-sm font-medium text-slate-900">
                          {q.number}. {q.questionEs}
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {q.options.map((opt, idx) => {
                            const isPicked = picked === idx;
                            const isCorrect = idx === q.correctIndex;
                            let cls = 'bg-slate-50 border-slate-200 text-slate-700 hover:border-slate-300';
                            if (checked) {
                              if (isCorrect) cls = 'bg-emerald-50 border-emerald-300 text-emerald-900';
                              else if (isPicked && !isCorrect) cls = 'bg-red-50 border-red-300 text-red-900';
                              else cls = 'bg-slate-50 border-transparent text-slate-400';
                            } else if (isPicked) {
                              cls = 'bg-blue-50 border-[#1D4ED8] text-[#1D4ED8]';
                            }
                            return (
                              <button
                                key={idx}
                                type="button"
                                disabled={checked}
                                onClick={() => setAnswers((prev) => ({ ...prev, [q.number]: idx }))}
                                className={`spanish-text text-sm text-left px-3.5 py-2 rounded-lg border transition-colors cursor-pointer disabled:cursor-default ${cls}`}
                              >
                                {String.fromCharCode(65 + idx)}) {opt}
                              </button>
                            );
                          })}
                        </div>
                        {checked && (
                          <p className="text-xs text-amber-900 bg-amber-50/70 border border-amber-200/80 rounded-lg px-3.5 py-2">
                            {q.explanationFa}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-2.5 pt-2 no-print">
                  {!checked ? (
                    <button
                      type="button"
                      disabled={Object.keys(answers).length === 0}
                      onClick={() => setChecked(true)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] disabled:opacity-50 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>بررسی پاسخ‌ها</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setChecked(false);
                        setAnswers({});
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>تلاش مجدد</span>
                    </button>
                  )}
                </div>
              </section>
            </div>
          </article>
        )}
      </div>
    </div>
  );
}
