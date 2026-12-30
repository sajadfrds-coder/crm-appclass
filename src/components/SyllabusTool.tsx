import { useEffect, useState } from 'react';
import { BookOpen, FileText, Loader2, Printer } from 'lucide-react';
import type { CefrLevel, SyllabusData, ToolPrefill } from '../types';

const LEVELS: CefrLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1'];
const SESSION_COUNTS = [4, 6, 8, 12, 16];
const TRACK_PRESETS = [
  'اسپانیایی پایه و مکالمه روزمره',
  'مکالمه فشرده سفر و مهاجرت',
  'آمادگی آزمون رسمی DELE',
  'اسپانیایی کاری و مصاحبه شغلی',
];

interface SyllabusToolProps {
  prefill?: ToolPrefill | null;
  onLaunchLesson: (prefill: ToolPrefill) => void;
  onLaunchWorksheet: (prefill: ToolPrefill) => void;
}

export function SyllabusTool({ prefill, onLaunchLesson, onLaunchWorksheet }: SyllabusToolProps) {
  const [track, setTrack] = useState(TRACK_PRESETS[0]);
  const [cefrLevel, setCefrLevel] = useState<CefrLevel>('A1');
  const [totalSessions, setTotalSessions] = useState(8);
  const [minutesPerSession, setMinutesPerSession] = useState(60);
  const [learnerProfile, setLearnerProfile] = useState('');

  const [result, setResult] = useState<SyllabusData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (prefill) {
      setTrack(prefill.topic);
      setCefrLevel(prefill.cefrLevel);
      setError(null);
    }
  }, [prefill]);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (track.trim().length < 2) {
      setError('لطفاً عنوان یا هدف دوره را وارد کنید.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/syllabus', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          track: track.trim(),
          cefrLevel,
          totalSessions,
          minutesPerSession,
          learnerProfile: learnerProfile.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'خطا در تولید سرفصل دوره.');
      }
      setResult(data as SyllabusData);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در ارتباط با سرور.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <form
        onSubmit={handleGenerate}
        className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-5 no-print"
      >
        <div>
          <h2 className="text-lg font-semibold text-slate-900">طراح سرفصل ترم</h2>
          <p className="text-sm text-slate-500 mt-1">
            نقشه کامل ترم را بسازید و از کنار هر جلسه با یک کلیک طرح درس یا برگه تمرین بسازید.
          </p>
        </div>

        <div className="space-y-2">
          <label htmlFor="syl-track" className="block text-sm font-medium text-slate-700">
            مسیر و هدف دوره
          </label>
          <input
            id="syl-track"
            type="text"
            value={track}
            onChange={(e) => setTrack(e.target.value)}
            className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
          />
          <div className="flex flex-wrap gap-x-3 gap-y-1.5 pt-1">
            {TRACK_PRESETS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setTrack(p)}
                className="text-xs text-slate-500 hover:text-[#1D4ED8] hover:underline underline-offset-4 cursor-pointer"
              >
                {p}
              </button>
            ))}
          </div>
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
          <span className="block text-sm font-medium text-slate-700">تعداد جلسات ترم</span>
          <div className="grid grid-cols-5 gap-1 p-1 bg-slate-100 rounded-lg">
            {SESSION_COUNTS.map((cnt) => (
              <button
                key={cnt}
                type="button"
                onClick={() => setTotalSessions(cnt)}
                className={`py-1.5 text-xs font-mono tabular-nums rounded-md transition-colors cursor-pointer ${
                  totalSessions === cnt ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {cnt}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <span className="block text-sm font-medium text-slate-700">مدت هر جلسه</span>
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
            {[45, 60, 90].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMinutesPerSession(m)}
                className={`py-1.5 text-xs font-medium tabular-nums rounded-md transition-colors cursor-pointer ${
                  minutesPerSession === m ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {m} دقیقه
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="syl-profile" className="block text-sm font-medium text-slate-700">
            مشخصات زبان‌آموزان (اختیاری)
          </label>
          <textarea
            id="syl-profile"
            rows={2}
            value={learnerProfile}
            onChange={(e) => setLearnerProfile(e.target.value)}
            placeholder="مثلاً: گروه ۵ نفره بزرگسال، هفته‌ای ۲ جلسه آنلاین"
            className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8] resize-none"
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
              <span>در حال طراحی نقشه ترم...</span>
            </>
          ) : (
            <span>طراحی سرفصل دوره</span>
          )}
        </button>
      </form>

      <div className="lg:col-span-8 print-sheet">
        {loading ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-4 animate-pulse">
            <div className="h-7 bg-slate-100 rounded w-1/2" />
            <div className="h-16 bg-slate-100 rounded-lg" />
            <div className="h-16 bg-slate-100 rounded-lg" />
            <div className="h-16 bg-slate-100 rounded-lg" />
          </div>
        ) : !result ? (
          <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
            <p className="font-display-es text-lg text-slate-400 mb-2">Programa del Curso</p>
            <h3 className="text-base font-semibold text-slate-900 mb-2">
              هنوز سرفصل ترمی طراحی نشده است
            </h3>
            <p className="text-sm text-slate-500 max-w-md mx-auto leading-relaxed">
              تعداد جلسات و سطح را انتخاب کنید تا برنامه منظم کل ترم آماده شود و مستقیم از هر جلسه طرح درس و تمرین بسازید.
            </p>
          </div>
        ) : (
          <article className="bg-white border border-slate-200 rounded-xl overflow-hidden print-sheet">
            <div className="p-6 sm:p-8 border-b border-slate-200 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-2 tabular-nums">
                  <span className="font-mono">{result.cefrLevel}</span>
                  <span aria-hidden="true">·</span>
                  <span>{result.totalSessions} جلسه</span>
                  <span aria-hidden="true">·</span>
                  <span>هر جلسه {result.minutesPerSession} دقیقه</span>
                </div>
                <h2 className="text-2xl font-bold text-slate-900">{result.title}</h2>
                <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">{result.overviewFa}</p>
              </div>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 shrink-0 cursor-pointer no-print"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>چاپ سرفصل</span>
              </button>
            </div>

            <div className="p-6 sm:p-8 space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-slate-50 rounded-xl p-4 text-sm">
                <div>
                  <p className="text-xs font-semibold text-slate-500 mb-1">هدف نهایی ترم</p>
                  <p className="text-slate-800 leading-relaxed">{result.finalGoalFa}</p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-slate-500 mb-1">روش ارزیابی</p>
                  <p className="text-slate-800 leading-relaxed">{result.assessmentPlanFa}</p>
                </div>
              </div>

              <div className="divide-y divide-slate-100">
                {result.sessions.map((ses) => (
                  <div key={ses.sessionNumber} className="py-5 first:pt-2 last:pb-0 space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2 text-xs text-slate-500 tabular-nums">
                          <span className="font-mono font-semibold text-[#1D4ED8]">
                            جلسه {ses.sessionNumber}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{ses.durationMinutes} دقیقه</span>
                          <span aria-hidden="true">·</span>
                          <span className="spanish-text">{ses.topicEs}</span>
                        </div>
                        <h3 className="text-base font-semibold text-slate-900">{ses.titleFa}</h3>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 no-print">
                        <button
                          type="button"
                          onClick={() =>
                            onLaunchLesson({
                              topic: `${ses.titleFa} (${ses.topicEs}) — ${ses.grammarFocus}`,
                              cefrLevel: result.cefrLevel,
                              durationMinutes: ses.durationMinutes,
                              autoSubmit: false,
                              nonce: Date.now(),
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-lg hover:border-[#1D4ED8]/50 hover:text-[#1D4ED8] transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <BookOpen className="w-3.5 h-3.5" />
                          <span>طرح درس</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onLaunchWorksheet({
                              topic: `${ses.topicEs} — ${ses.grammarFocus}`,
                              cefrLevel: result.cefrLevel,
                              nonce: Date.now(),
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-lg hover:border-[#1D4ED8]/50 hover:text-[#1D4ED8] transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>برگه تمرین</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs text-slate-600 pt-1">
                      <div>
                        <span className="text-slate-400 block mb-0.5">گرامر کلیدی</span>
                        <span className="spanish-text text-slate-800">{ses.grammarFocus}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block mb-0.5">محور واژگان</span>
                        <span className="text-slate-800">{ses.vocabularyThemeFa}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block mb-0.5">دستاورد مکالمه</span>
                        <span className="text-slate-800">{ses.speakingMilestoneFa}</span>
                      </div>
                    </div>
                    <p className="text-xs text-slate-500">تکلیف: {ses.homeworkFa}</p>
                  </div>
                ))}
              </div>
            </div>
          </article>
        )}
      </div>
    </div>
  );
}
