import { useState } from 'react';
import { ArrowLeft, Copy, Check, Loader2, Printer, Volume2 } from 'lucide-react';
import type { CefrLevel, ToolPrefill, VerbConjugationData } from '../types';
import { speakSpanish } from '../lib/speech';
import { copyToClipboard } from '../lib/formatters';

const LEVELS: CefrLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1'];
const QUICK_VERBS = ['ser', 'estar', 'ir', 'tener', 'hacer', 'poder', 'saber', 'querer', 'decir', 'poner', 'venir', 'gustar'];

const SER_ESTAR_ROWS = [
  { key: 'هویت و ملیت', ser: 'Soy iraní / Es médico', estar: '—' },
  { key: 'ویژگی ذاتی / شخصیت', ser: 'Ella es amable y alta', estar: 'Hoy está muy contenta' },
  { key: 'زمان و تاریخ', ser: 'Son las tres / Es lunes', estar: 'Estamos a lunes / en verano' },
  { key: 'موقعیت مکانی', ser: 'La clase es en el aula 2 (رویداد)', estar: 'El libro está en la mesa (اشیاء/افراد)' },
  { key: 'حالت موقت و سلامتی', ser: '—', estar: 'Estoy cansado / ¿Cómo estás?' },
  { key: 'نتیجه عمل (صفت مفعولی)', ser: 'La puerta es de madera (جنس)', estar: 'La puerta está cerrada (وضعیت)' },
];

const POR_PARA_ROWS = [
  { key: 'دلیل / علت در برابر هدف', por: 'por la lluvia (به‌خاطر باران)', para: 'para aprender (برای یادگیری)' },
  { key: 'مدت زمان در برابر مهلت', por: 'por dos horas (به مدت دو ساعت)', para: 'para mañana (تا فردا)' },
  { key: 'مسیر عبوری در برابر مقصد', por: 'por el parque (از میان پارک)', para: 'para Madrid (به مقصد مادرید)' },
  { key: 'مبادله / قیمت در برابر گیرنده', por: 'por 10 euros (در ازای ۱۰ یورو)', para: 'para ti (برای تو)' },
  { key: 'وسیله ارتباطی در برابر نظر شخصی', por: 'por teléfono (از طریق تلفن)', para: 'para mí (به نظر من)' },
];

interface VerbLabToolProps {
  onCreateWorksheet: (prefill: ToolPrefill) => void;
}

export function VerbLabTool({ onCreateWorksheet }: VerbLabToolProps) {
  const [subTab, setSubTab] = useState<'conjugator' | 'cheatsheet'>('conjugator');
  const [verb, setVerb] = useState('');
  const [cefrLevel, setCefrLevel] = useState<CefrLevel>('A2');
  const [result, setResult] = useState<VerbConjugationData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const runConjugation = async (targetVerb: string) => {
    const clean = targetVerb.trim();
    if (clean.length < 2) {
      setError('لطفاً یک فعل اسپانیایی وارد کنید.');
      return;
    }
    setVerb(clean);
    setSubTab('conjugator');
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/conjugate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ verb: clean, cefrLevel }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'خطا در صرف فعل.');
      }
      setResult(data as VerbConjugationData);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در ارتباط با سرور.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    runConjugation(verb);
  };

  const handleCopy = async () => {
    if (!result) return;
    const lines = [
      `${result.infinitive} — ${result.meaningFa} (${result.regularityFa})`,
      `Gerundio: ${result.gerund} | Participio: ${result.participle}`,
      '',
      ...result.tenses.flatMap((t) => [
        `[${t.tenseEs} · ${t.tenseFa}]`,
        `yo: ${t.forms.yo} | tú: ${t.forms.tu} | él/ella: ${t.forms.el}`,
        `nosotros: ${t.forms.nosotros} | vosotros: ${t.forms.vosotros} | ellos: ${t.forms.ellos}`,
        '',
      ]),
      `نکته مهم برای فارسی‌زبانان: ${result.persianPitfallFa}`,
    ];
    if (await copyToClipboard(lines.join('\n'))) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <div className="space-y-6">
      {/* Segmented Switch */}
      <div className="flex flex-wrap items-center justify-between gap-4 no-print">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
          <button
            type="button"
            onClick={() => setSubTab('conjugator')}
            className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors cursor-pointer ${
              subTab === 'conjugator' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            صرف کامل فعل
          </button>
          <button
            type="button"
            onClick={() => setSubTab('cheatsheet')}
            className={`px-4 py-1.5 text-sm font-medium rounded-md transition-colors cursor-pointer ${
              subTab === 'cheatsheet' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            مرجع سریع کلاسی (Ser/Estar · Por/Para)
          </button>
        </div>
      </div>

      {subTab === 'cheatsheet' ? (
        <div className="space-y-6 print-sheet">
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-slate-900">مقایسه سریع Ser و Estar</h2>
                <p className="text-xs text-slate-500 mt-0.5">آماده اشتراک‌گذاری صفحه در کلاس آنلاین یا چاپ</p>
              </div>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 cursor-pointer no-print"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>چاپ</span>
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs text-slate-500">
                    <th className="py-3 px-5 text-right font-medium">کاربرد</th>
                    <th className="py-3 px-4 text-left font-medium font-mono">SER</th>
                    <th className="py-3 px-5 text-left font-medium font-mono">ESTAR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {SER_ESTAR_ROWS.map((row) => (
                    <tr key={row.key}>
                      <td className="py-3 px-5 font-medium text-slate-900">{row.key}</td>
                      <td className="py-3 px-4 spanish-text text-slate-700">{row.ser}</td>
                      <td className="py-3 px-5 spanish-text text-slate-700">{row.estar}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">مقایسه سریع Por و Para</h2>
              <p className="text-xs text-slate-500 mt-0.5">پنج تفاوت پرتکرار در مکالمه و آزمون‌های DELE</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs text-slate-500">
                    <th className="py-3 px-5 text-right font-medium">محور مقایسه</th>
                    <th className="py-3 px-4 text-left font-medium font-mono">POR</th>
                    <th className="py-3 px-5 text-left font-medium font-mono">PARA</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {POR_PARA_ROWS.map((row) => (
                    <tr key={row.key}>
                      <td className="py-3 px-5 font-medium text-slate-900">{row.key}</td>
                      <td className="py-3 px-4 spanish-text text-slate-700">{row.por}</td>
                      <td className="py-3 px-5 spanish-text text-slate-700">{row.para}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Input Panel */}
          <form
            onSubmit={handleSubmit}
            className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-5 no-print"
          >
            <div>
              <h2 className="text-lg font-semibold text-slate-900">آزمایشگاه صرف فعل</h2>
              <p className="text-sm text-slate-500 mt-1">
                هر فعل باقاعده، بی‌قاعده یا انعکاسی را وارد کنید تا ۶ زمان اصلی با تلفظ صوتی و نکات فارسی آماده شود.
              </p>
            </div>

            <div className="space-y-2">
              <label htmlFor="verb-input" className="block text-sm font-medium text-slate-700">
                فعل اسپانیایی (مصدر)
              </label>
              <input
                id="verb-input"
                type="text"
                dir="ltr"
                value={verb}
                onChange={(e) => setVerb(e.target.value)}
                placeholder="مثلاً: tener, hablar, ponerse"
                className="w-full px-3.5 py-2.5 text-sm spanish-text bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
              />
              <div className="pt-1">
                <p className="text-xs text-slate-400 mb-2">فعل‌های پرکاربرد و بی‌قاعده:</p>
                <div className="flex flex-wrap gap-x-3 gap-y-1.5" dir="ltr">
                  {QUICK_VERBS.map((qv) => (
                    <button
                      key={qv}
                      type="button"
                      onClick={() => runConjugation(qv)}
                      className="text-xs font-mono text-slate-600 hover:text-[#1D4ED8] hover:underline underline-offset-4 cursor-pointer"
                    >
                      {qv}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <span className="block text-sm font-medium text-slate-700">سطح توضیح و مثال‌ها</span>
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
                  <span>در حال صرف فعل...</span>
                </>
              ) : (
                <span>صرف و تحلیل فعل</span>
              )}
            </button>
          </form>

          {/* Output Panel */}
          <div className="lg:col-span-8 print-sheet">
            {loading ? (
              <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-4 animate-pulse">
                <div className="h-7 bg-slate-100 rounded w-1/3" />
                <div className="h-32 bg-slate-100 rounded-lg" />
                <div className="h-32 bg-slate-100 rounded-lg" />
              </div>
            ) : !result ? (
              <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
                <p className="font-display-es text-lg text-slate-400 mb-2">Conjugador de Verbos</p>
                <h3 className="text-base font-semibold text-slate-900 mb-2">
                  یک فعل انتخاب کنید یا تایپ نمایید
                </h3>
                <p className="text-sm text-slate-500 max-w-md mx-auto leading-relaxed">
                  بلافاصله ۶ زمان اصلی را همراه با پخش تلفظ تک‌تک صرف‌ها، اشتباه رایج فارسی‌زبانان و دکمه ساخت برگه تمرین دریافت می‌کنید.
                </p>
              </div>
            ) : (
              <article className="bg-white border border-slate-200 rounded-xl overflow-hidden print-sheet">
                <div className="p-6 sm:p-8 border-b border-slate-200 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span className="font-mono">{result.verbGroup}</span>
                      <span aria-hidden="true">·</span>
                      <span>{result.regularityFa}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">Gerundio: {result.gerund}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">Participio: {result.participle}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <h2 className="font-display-es text-3xl font-bold text-slate-900">
                        {result.infinitive}
                      </h2>
                      <button
                        type="button"
                        onClick={() => speakSpanish(result.infinitive)}
                        className="p-1.5 text-slate-400 hover:text-[#1D4ED8] cursor-pointer no-print"
                        title="پخش تلفظ"
                      >
                        <Volume2 className="w-4 h-4" />
                      </button>
                    </div>
                    <p className="text-base text-slate-700">{result.meaningFa}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0 no-print">
                    <button
                      type="button"
                      onClick={() =>
                        onCreateWorksheet({
                          topic: `صرف و کاربرد فعل ${result.infinitive} (${result.meaningFa})`,
                          cefrLevel,
                          nonce: Date.now(),
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <span>ساخت تمرین از این فعل</span>
                      <ArrowLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={handleCopy}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer"
                    >
                      {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copied ? 'کپی شد' : 'کپی'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>چاپ</span>
                    </button>
                  </div>
                </div>

                <div className="p-6 sm:p-8 space-y-8">
                  {/* Pitfall Callout */}
                  <div className="bg-amber-50/70 border border-amber-200/80 rounded-lg p-4">
                    <p className="text-xs font-semibold text-amber-900 mb-1">اشتباه رایج فارسی‌زبانان</p>
                    <p className="text-sm text-amber-900/90 leading-relaxed">{result.persianPitfallFa}</p>
                  </div>

                  {/* 6 Tenses Grid */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    {result.tenses.map((tense) => (
                      <section key={tense.tenseEs} className="border border-slate-200 rounded-xl overflow-hidden">
                        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-baseline justify-between gap-2">
                          <div>
                            <h3 className="spanish-text text-sm font-semibold text-slate-900">
                              {tense.tenseEs}
                            </h3>
                            <p className="text-xs text-slate-500">{tense.tenseFa}</p>
                          </div>
                          <span className={`text-[11px] font-medium ${tense.isIrregular ? 'text-amber-800' : 'text-slate-500'}`}>
                            {tense.isIrregular ? 'بی‌قاعده' : 'باقاعده'}
                          </span>
                        </div>
                        <div className="divide-y divide-slate-100 text-sm">
                          {(
                            [
                              ['yo', tense.forms.yo],
                              ['tú', tense.forms.tu],
                              ['él / ella / usted', tense.forms.el],
                              ['nosotros', tense.forms.nosotros],
                              ['vosotros', tense.forms.vosotros],
                              ['ellos / ustedes', tense.forms.ellos],
                            ] as const
                          ).map(([pronoun, form]) => (
                            <div key={pronoun} className="px-4 py-2 flex items-center justify-between gap-3">
                              <span className="spanish-text text-xs text-slate-500">{pronoun}</span>
                              <div className="flex items-center gap-2">
                                <span className="spanish-text font-medium text-slate-900">{form}</span>
                                <button
                                  type="button"
                                  onClick={() => speakSpanish(`${pronoun.split(' / ')[0]} ${form}`)}
                                  className="text-slate-300 hover:text-[#1D4ED8] transition-colors cursor-pointer no-print"
                                  title="تلفظ"
                                >
                                  <Volume2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                        {tense.noteFa && (
                          <p className="px-4 py-2.5 bg-slate-50/50 border-t border-slate-100 text-xs text-slate-600">
                            {tense.noteFa}
                          </p>
                        )}
                      </section>
                    ))}
                  </div>

                  {/* Real Examples */}
                  <section className="pt-6 border-t border-slate-100">
                    <h3 className="text-sm font-semibold text-slate-900 mb-3">مثال‌های کاربردی در جمله</h3>
                    <div className="divide-y divide-slate-100">
                      {result.examples.map((ex, i) => (
                        <div key={i} className="py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-3">
                          <div className="space-y-0.5">
                            <p className="spanish-text text-sm font-medium text-slate-900">{ex.es}</p>
                            <p className="text-xs text-slate-600">{ex.fa} · <span className="font-mono">{ex.tenseEs}</span></p>
                          </div>
                          <button
                            type="button"
                            onClick={() => speakSpanish(ex.es)}
                            className="p-1.5 text-slate-400 hover:text-[#1D4ED8] cursor-pointer shrink-0 no-print"
                          >
                            <Volume2 className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </section>

                  {/* Related Expressions */}
                  {result.relatedExpressions?.length > 0 && (
                    <section className="pt-6 border-t border-slate-100">
                      <h3 className="text-sm font-semibold text-slate-900 mb-3">عبارات و اصطلاحات مرتبط</h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {result.relatedExpressions.map((expr, i) => (
                          <div key={i} className="bg-slate-50 rounded-lg px-4 py-2.5 flex items-center justify-between gap-3">
                            <div>
                              <p className="spanish-text text-sm font-medium text-slate-900">{expr.es}</p>
                              <p className="text-xs text-slate-600">{expr.fa}</p>
                            </div>
                            <button
                              type="button"
                              onClick={() => speakSpanish(expr.es)}
                              className="text-slate-400 hover:text-[#1D4ED8] cursor-pointer no-print"
                            >
                              <Volume2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </section>
                  )}
                </div>
              </article>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
