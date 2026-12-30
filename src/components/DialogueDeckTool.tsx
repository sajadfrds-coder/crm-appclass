import { useState, useEffect, useMemo } from 'react';
import { Bookmark, Check, Copy, Loader2, Printer, RotateCcw, RotateCw, Volume2 } from 'lucide-react';
import type { CefrLevel, DialogueDeckData, FlashcardItem, SpanishVariety } from '../types';
import { copyToClipboard, formatDialogueText } from '../lib/formatters';
import { speakSpanish } from '../lib/speech';
import { saveMaterial } from '../lib/store';

const LEVELS: CefrLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1'];
const PRESETS = [
  'اجاره آپارتمان و صحبت با صاحب‌خانه',
  'مراجعه به پزشک و شرح علائم',
  'قرار دوستانه در کافه مادرید',
  'خرید بلیط قطار و تغییر ساعت سفر',
];

function buildQuizOptions(cards: FlashcardItem[], targetIndex: number): string[] {
  const correct = cards[targetIndex]?.fa;
  if (!correct) return [];
  const distractors = cards
    .filter((_, idx) => idx !== targetIndex)
    .map((c) => c.fa)
    .filter((fa, idx, arr) => fa !== correct && arr.indexOf(fa) === idx);
  // Deterministic ordering per card so choices never jump during re-renders
  const rotated = [...distractors];
  const shift = (targetIndex * 3 + 1) % Math.max(1, rotated.length);
  const picked = rotated.slice(shift).concat(rotated.slice(0, shift)).slice(0, 3);
  const combined = [correct, ...picked];
  const swapIdx = (targetIndex * 5 + 2) % combined.length;
  const tmp = combined[0];
  combined[0] = combined[swapIdx];
  combined[swapIdx] = tmp;
  return combined;
}

interface DialogueDeckToolProps {
  initialData?: DialogueDeckData | null;
  onSaved: () => void;
}

export function DialogueDeckTool({ initialData, onSaved }: DialogueDeckToolProps) {
  const [topic, setTopic] = useState(initialData?.topic || '');
  const [cefrLevel, setCefrLevel] = useState<CefrLevel>(initialData?.cefrLevel || 'A2');
  const [variety, setVariety] = useState<SpanishVariety>(initialData?.variety || 'es-ES');
  const [cardCount, setCardCount] = useState(8);
  const [extraNotes, setExtraNotes] = useState('');

  const [result, setResult] = useState<DialogueDeckData | null>(initialData || null);
  const [flippedIndices, setFlippedIndices] = useState<Record<number, boolean>>({});
  const [activeTab, setActiveTab] = useState<'dialogue' | 'cards' | 'quiz'>('dialogue');
  const [quizIndex, setQuizIndex] = useState(0);
  const [quizScore, setQuizScore] = useState(0);
  const [quizStreak, setQuizStreak] = useState(0);
  const [selectedChoice, setSelectedChoice] = useState<string | null>(null);
  const [quizFinished, setQuizFinished] = useState(false);
  const [listeningOnly, setListeningOnly] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(Boolean(initialData));
  const [copied, setCopied] = useState(false);

  const resetQuiz = () => {
    setQuizIndex(0);
    setQuizScore(0);
    setQuizStreak(0);
    setSelectedChoice(null);
    setQuizFinished(false);
  };

  useEffect(() => {
    if (initialData) {
      setResult(initialData);
      setTopic(initialData.topic);
      setCefrLevel(initialData.cefrLevel);
      setVariety(initialData.variety);
      setFlippedIndices({});
      setSaved(true);
      resetQuiz();
    }
  }, [initialData]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (topic.trim().length < 2) {
      setError('لطفاً موقعیت مکالمه را وارد کنید.');
      return;
    }
    setLoading(true);
    setError(null);
    setSaved(false);
    setFlippedIndices({});
    try {
      const res = await fetch('/api/dialogue-deck', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: topic.trim(),
          cefrLevel,
          variety,
          cardCount,
          extraNotes: extraNotes.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'خطا در تولید دیالوگ و فلش‌کارت.');
      }
      setResult(data as DialogueDeckData);
      setActiveTab('dialogue');
      resetQuiz();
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
        kind: 'dialogue_deck',
        title: result.title,
        cefrLevel: result.cefrLevel,
        topic: result.topic,
        summary: result.summaryFa,
        content: result,
      });
      setSaved(true);
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در ذخیره بسته مکالمه.');
    } finally {
      setSaving(false);
    }
  };

  const handleCopy = async () => {
    if (!result) return;
    const ok = await copyToClipboard(formatDialogueText(result));
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const toggleFlip = (idx: number) => {
    setFlippedIndices((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  const currentQuizCard = result?.flashcards?.[quizIndex];
  const quizChoices = useMemo(() => {
    if (!result?.flashcards?.length) return [];
    return buildQuizOptions(result.flashcards, quizIndex);
  }, [result, quizIndex]);

  const handleSelectQuizChoice = (choice: string) => {
    if (!currentQuizCard || selectedChoice !== null) return;
    setSelectedChoice(choice);
    if (choice === currentQuizCard.fa) {
      setQuizScore((s) => s + 1);
      setQuizStreak((st) => st + 1);
    } else {
      setQuizStreak(0);
    }
  };

  const handleNextQuiz = () => {
    if (!result) return;
    if (quizIndex + 1 >= result.flashcards.length) {
      setQuizFinished(true);
    } else {
      setQuizIndex((i) => i + 1);
      setSelectedChoice(null);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <form
        onSubmit={handleGenerate}
        className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-5 no-print"
      >
        <div>
          <h2 className="text-lg font-semibold text-slate-900">دیالوگ و فلش‌کارت صوتی</h2>
          <p className="text-sm text-slate-500 mt-1">
            مکالمه واقعی با ترجمه خط‌به‌خط، پخش تلفظ و کارت‌های مرور برای کلاس.
          </p>
        </div>

        <div className="space-y-2">
          <label htmlFor="dd-topic" className="block text-sm font-medium text-slate-700">
            موقعیت یا موضوع مکالمه
          </label>
          <input
            id="dd-topic"
            type="text"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="مثلاً: پیدا کردن آدرس در بارسلونا"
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
            <label htmlFor="dd-cards" className="font-medium text-slate-700">
              تعداد فلش‌کارت
            </label>
            <span className="font-mono text-xs text-slate-600 tabular-nums">{cardCount} کارت</span>
          </div>
          <input
            id="dd-cards"
            type="range"
            min={4}
            max={12}
            step={2}
            value={cardCount}
            onChange={(e) => setCardCount(Number(e.target.value))}
            className="w-full accent-[#1D4ED8]"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="dd-notes" className="block text-sm font-medium text-slate-700">
            یادداشت اختیاری
          </label>
          <textarea
            id="dd-notes"
            rows={2}
            value={extraNotes}
            onChange={(e) => setExtraNotes(e.target.value)}
            placeholder="مثلاً: لحن محاوره‌ای و دوستانه باشد"
            className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8] resize-none"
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
              <span>در حال ساخت دیالوگ و کارت‌ها...</span>
            </>
          ) : (
            <span>ساخت مکالمه و فلش‌کارت</span>
          )}
        </button>
      </form>

      <div className="lg:col-span-8 print-sheet">
        {loading ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-4 animate-pulse">
            <div className="h-6 bg-slate-100 rounded w-1/2" />
            <div className="h-14 bg-slate-100 rounded-lg" />
            <div className="h-14 bg-slate-100 rounded-lg" />
            <div className="h-14 bg-slate-100 rounded-lg" />
          </div>
        ) : !result ? (
          <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
            <p className="font-display-es text-lg text-slate-400 mb-2">Diálogo y Tarjetas</p>
            <h3 className="text-base font-semibold text-slate-900 mb-2">
              هنوز بسته مکالمه‌ای ساخته نشده است
            </h3>
            <p className="text-sm text-slate-500 max-w-md mx-auto leading-relaxed">
              موقعیت موردنظرتان را انتخاب کنید تا دیالوگ طبیعی با لهجه دلخواه، اصطلاحات کلیدی و فلش‌کارت‌های صوتی تولید شود.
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
                    <span>{result.flashcards.length} فلش‌کارت</span>
                  </div>
                  <h2 className="text-2xl font-bold text-slate-900">{result.title}</h2>
                  <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">{result.settingFa}</p>
                </div>

                <div className="flex items-center gap-2 shrink-0 no-print">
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
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copied ? 'کپی شد' : 'کپی'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>چاپ</span>
                  </button>
                </div>
              </div>

              {/* View Switcher Tabs */}
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit no-print">
                <button
                  type="button"
                  onClick={() => setActiveTab('dialogue')}
                  className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    activeTab === 'dialogue' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  مکالمه و اصطلاحات
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('cards')}
                  className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    activeTab === 'cards' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  فلش‌کارت‌های صوتی ({result.flashcards.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('quiz')}
                  className={`px-4 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    activeTab === 'quiz' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  آزمون سریع واژگان
                </button>
              </div>
            </div>

            {activeTab === 'dialogue' ? (
              <div className="p-6 sm:p-8 space-y-8">
                <section className="divide-y divide-slate-100">
                  {result.dialogue.map((line, idx) => (
                    <div key={idx} className="py-4 first:pt-0 last:pb-0 flex items-start justify-between gap-4">
                      <div className="flex-1 space-y-1">
                        <div className="text-xs font-semibold text-[#1D4ED8] spanish-text">
                          {line.speaker}
                        </div>
                        <p className="spanish-text text-[15px] text-slate-900 leading-relaxed">
                          {line.es}
                        </p>
                        <p className="text-sm text-slate-600 leading-relaxed">{line.fa}</p>
                        {line.noteFa && (
                          <p className="text-xs text-slate-500 pt-0.5">نکته: {line.noteFa}</p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => speakSpanish(line.es, result.variety)}
                        className="p-2 text-slate-400 hover:text-[#1D4ED8] hover:bg-slate-50 rounded-lg transition-colors shrink-0 cursor-pointer no-print"
                        title="پخش تلفظ جمله"
                      >
                        <Volume2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </section>

                <section className="pt-6 border-t border-slate-100 grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 mb-3">اصطلاحات کلیدی</h3>
                    <div className="space-y-3">
                      {result.idioms.map((id, i) => (
                        <div key={i} className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => speakSpanish(id.es, result.variety)}
                              className="text-slate-400 hover:text-[#1D4ED8] cursor-pointer no-print"
                              title="پخش تلفظ"
                            >
                              <Volume2 className="w-3.5 h-3.5" />
                            </button>
                            <span className="spanish-text text-sm font-semibold text-slate-900">
                              {id.es}
                            </span>
                          </div>
                          <p className="text-sm text-slate-700">{id.fa}</p>
                          <p className="text-xs text-slate-500">{id.usageFa}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900 mb-3">سناریوهای ایفای نقش در کلاس</h3>
                    <ul className="space-y-2 text-sm text-slate-700 leading-relaxed list-disc pr-5">
                      {result.roleplayPromptsFa.map((rp, i) => (
                        <li key={i}>{rp}</li>
                      ))}
                    </ul>
                  </div>
                </section>
              </div>
            ) : activeTab === 'cards' ? (
              <div className="p-6 sm:p-8">
                <p className="text-xs text-slate-500 mb-5 no-print">
                  برای دیدن معنی و مثال، روی هر کارت کلیک کنید. آیکون بلندگو تلفظ اسپانیایی را پخش می‌کند.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {result.flashcards.map((card, idx) => {
                    const flipped = Boolean(flippedIndices[idx]);
                    return (
                      <div
                        key={idx}
                        onClick={() => toggleFlip(idx)}
                        className={`rounded-xl border p-5 min-h-[168px] flex flex-col justify-between transition-colors cursor-pointer select-none ${
                          flipped
                            ? 'bg-slate-50 border-slate-300'
                            : 'bg-white border-slate-200 hover:border-[#1D4ED8]/40'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs text-slate-500">{card.posFa}</span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                speakSpanish(card.es, result.variety);
                              }}
                              className="p-1.5 text-slate-400 hover:text-[#1D4ED8] rounded-md cursor-pointer no-print"
                              title="پخش تلفظ"
                            >
                              <Volume2 className="w-4 h-4" />
                            </button>
                            <RotateCw className="w-3.5 h-3.5 text-slate-400 no-print" />
                          </div>
                        </div>

                        {!flipped ? (
                          <div className="my-4 text-center space-y-1.5">
                            <p className="spanish-text text-center text-xl font-bold text-slate-900">
                              {card.es}
                            </p>
                            <p className="text-xs text-slate-500">{card.pronunciation}</p>
                          </div>
                        ) : (
                          <div className="my-2 space-y-2">
                            <p className="text-lg font-semibold text-slate-900">{card.fa}</p>
                            <p className="spanish-text text-sm text-slate-700">{card.exampleEs}</p>
                            <p className="text-xs text-slate-500">{card.exampleFa}</p>
                          </div>
                        )}

                        <div className="text-[11px] text-slate-400 text-center no-print">
                          {flipped ? 'کلیک برای نمایش عبارت اسپانیایی' : 'کلیک برای نمایش معنی و مثال'}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="p-6 sm:p-8 no-print">
                {!result.flashcards.length ? (
                  <p className="text-sm text-slate-500 text-center py-8">فلش‌کارتی برای آزمون وجود ندارد.</p>
                ) : quizFinished ? (
                  <div className="max-w-md mx-auto text-center py-8 space-y-4">
                    <p className="text-xs text-slate-500">پایان آزمون سریع واژگان</p>
                    <p className="text-4xl font-bold font-mono tabular-nums text-slate-900">
                      {quizScore} / {result.flashcards.length}
                    </p>
                    <p className="text-sm text-slate-600">
                      {Math.round((quizScore / result.flashcards.length) * 100)}٪ پاسخ صحیح در این بسته واژگان
                    </p>
                    <button
                      type="button"
                      onClick={resetQuiz}
                      className="inline-flex items-center gap-1.5 px-5 py-2.5 text-sm font-semibold text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4" />
                      <span>شروع مجدد آزمون</span>
                    </button>
                  </div>
                ) : currentQuizCard ? (
                  <div className="max-w-xl mx-auto space-y-6">
                    <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 tabular-nums">
                      <span>
                        سؤال {quizIndex + 1} از {result.flashcards.length} · امتیاز: {quizScore} · زنجیره درست:{' '}
                        {quizStreak}
                      </span>
                      <label className="inline-flex items-center gap-2 text-slate-700 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={listeningOnly}
                          onChange={(e) => setListeningOnly(e.target.checked)}
                          className="accent-[#1D4ED8]"
                        />
                        <span>حالت شنیداری (فقط صدا)</span>
                      </label>
                    </div>

                    <div className="h-1 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#1D4ED8] transition-all"
                        style={{
                          width: `${Math.round(((quizIndex + (selectedChoice ? 1 : 0)) / result.flashcards.length) * 100)}%`,
                        }}
                      />
                    </div>

                    <div className="bg-slate-50 rounded-xl p-7 text-center space-y-3">
                      <p className="text-xs text-slate-500">معادل فارسی عبارت زیر چیست؟</p>
                      {listeningOnly && selectedChoice === null ? (
                        <p className="text-sm text-slate-600">برای شنیدن عبارت روی دکمه پخش کلیک کنید.</p>
                      ) : (
                        <>
                          <p className="spanish-text text-2xl sm:text-3xl font-bold text-slate-900">
                            {currentQuizCard.es}
                          </p>
                          <p className="text-xs text-slate-500">{currentQuizCard.pronunciation}</p>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => speakSpanish(currentQuizCard.es, result.variety)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#1D4ED8] bg-white border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
                      >
                        <Volume2 className="w-4 h-4" />
                        <span>پخش تلفظ</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {quizChoices.map((choice, cIdx) => {
                        const isPicked = selectedChoice === choice;
                        const isCorrect = choice === currentQuizCard.fa;
                        let btnCls = 'bg-white border-slate-200 text-slate-800 hover:border-[#1D4ED8]/50';
                        if (selectedChoice !== null) {
                          if (isCorrect) {
                            btnCls = 'bg-emerald-50 border-emerald-300 text-emerald-900';
                          } else if (isPicked && !isCorrect) {
                            btnCls = 'bg-red-50 border-red-300 text-red-900';
                          } else {
                            btnCls = 'bg-slate-50 border-slate-200 text-slate-400';
                          }
                        }
                        return (
                          <button
                            key={cIdx}
                            type="button"
                            disabled={selectedChoice !== null}
                            onClick={() => handleSelectQuizChoice(choice)}
                            className={`px-4 py-3 text-sm font-medium rounded-xl border text-right transition-colors cursor-pointer disabled:cursor-default ${btnCls}`}
                          >
                            {choice}
                          </button>
                        );
                      })}
                    </div>

                    {selectedChoice !== null && (
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-amber-50/70 border border-amber-200/80 rounded-xl px-4 py-3">
                        <div className="space-y-1 text-xs">
                          <p className="font-semibold text-amber-900">
                            {selectedChoice === currentQuizCard.fa ? 'پاسخ درست است.' : `پاسخ صحیح: ${currentQuizCard.fa}`}
                          </p>
                          <p className="spanish-text text-amber-800">{currentQuizCard.exampleEs}</p>
                        </div>
                        <button
                          type="button"
                          onClick={handleNextQuiz}
                          className="px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {quizIndex + 1 >= result.flashcards.length ? 'مشاهده نتیجه' : 'سؤال بعد'}
                        </button>
                      </div>
                    )}
                  </div>
                ) : null}
              </div>
            )}
          </article>
        )}
      </div>
    </div>
  );
}
