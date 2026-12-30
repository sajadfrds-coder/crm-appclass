import { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  X,
} from 'lucide-react';
import type { LessonPlanData } from '../types';
import { speakSpanish } from '../lib/speech';

interface LiveClassModalProps {
  plan: LessonPlanData;
  onClose: () => void;
}

export function LiveClassModal({ plan, onClose }: LiveClassModalProps) {
  const [stageIndex, setStageIndex] = useState(0);
  const [showTeacherNotes, setShowTeacherNotes] = useState(true);
  const currentStage = plan.stages[stageIndex];

  const [secondsLeft, setSecondsLeft] = useState((currentStage?.minutes || 10) * 60);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    setSecondsLeft((plan.stages[stageIndex]?.minutes || 10) * 60);
    setRunning(false);
  }, [stageIndex, plan.stages]);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (!currentStage) return null;

  const mins = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;
  const formattedTime = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  const isOver = secondsLeft === 0;
  const progressPct = Math.round(((stageIndex + 1) / plan.stages.length) * 100);

  return (
    <div className="fixed inset-0 z-50 bg-[#F6F7F9] flex flex-col no-print" role="dialog" aria-modal="true">
      {/* Top Bar */}
      <header className="h-16 px-6 bg-white border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
        <div className="min-w-0">
          <p className="text-xs text-slate-500 tabular-nums truncate">
            {plan.cefrLevel} · مرحله {stageIndex + 1} از {plan.stages.length} · {plan.title}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowTeacherNotes((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            {showTeacherNotes ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{showTeacherNotes ? 'مخفی‌کردن یادداشت مدرس' : 'نمایش یادداشت مدرس'}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-slate-900 text-white rounded-lg hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <X className="w-3.5 h-3.5" />
            <span>خروج</span>
          </button>
        </div>
      </header>

      {/* Thin Progress Line */}
      <div className="h-1 bg-slate-200 w-full shrink-0">
        <div className="h-full bg-[#1D4ED8] transition-all" style={{ width: `${progressPct}%` }} />
      </div>

      {/* Main Stage Canvas */}
      <main className="flex-1 overflow-y-auto p-6 sm:p-10">
        <div className="max-w-4xl mx-auto space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6">
            <div>
              <p className="text-xs font-medium text-[#1D4ED8] mb-1">مرحله فعلی</p>
              <h2 className="text-3xl sm:text-4xl font-bold text-slate-900">{currentStage.phase}</h2>
              {showTeacherNotes && (
                <p className="text-base text-slate-600 mt-2">{currentStage.objectiveFa}</p>
              )}
            </div>

            {/* Live Stage Countdown Timer */}
            <div className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex items-center gap-5 shrink-0">
              <div className="text-left" dir="ltr">
                <span
                  className={`font-mono text-3xl font-bold tabular-nums ${
                    isOver ? 'text-amber-700' : 'text-slate-900'
                  }`}
                >
                  {formattedTime}
                </span>
                <span className="block text-[11px] text-slate-500">
                  {isOver ? 'زمان این مرحله تمام شد' : `از ${currentStage.minutes} دقیقه`}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setRunning((r) => !r)}
                  className="p-2.5 text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg cursor-pointer"
                  title={running ? 'توقف' : 'شروع تایمر'}
                >
                  {running ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRunning(false);
                    setSecondsLeft(currentStage.minutes * 60);
                  }}
                  className="p-2.5 text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                  title="شروع مجدد"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {showTeacherNotes && (
            <section className="bg-white border border-slate-200 rounded-xl p-6">
              <h3 className="text-xs font-semibold text-slate-500 mb-2">راهنمای اجرای مدرس</h3>
              <p className="text-base text-slate-800 leading-[1.9]">{currentStage.teacherStepsFa}</p>
            </section>
          )}

          {currentStage.spanishExamples?.length > 0 && (
            <section className="space-y-3">
              <h3 className="text-xs font-semibold text-slate-500">مثال‌ها روی تخته (آماده نمایش به زبان‌آموز)</h3>
              <div className="space-y-3">
                {currentStage.spanishExamples.map((ex, idx) => (
                  <div
                    key={idx}
                    className="bg-white border border-slate-200 rounded-xl px-6 py-5 flex items-center justify-between gap-4"
                  >
                    <p className="spanish-text text-xl sm:text-2xl font-medium text-slate-900 leading-relaxed">
                      {ex}
                    </p>
                    <button
                      type="button"
                      onClick={() => speakSpanish(ex)}
                      className="p-3 text-slate-500 hover:text-[#1D4ED8] hover:bg-slate-50 rounded-lg shrink-0 cursor-pointer"
                      title="پخش تلفظ"
                    >
                      <Volume2 className="w-5 h-5" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      </main>

      {/* Bottom Stage Navigation */}
      <footer className="h-16 px-6 bg-white border-t border-slate-200 flex items-center justify-between gap-4 shrink-0">
        <button
          type="button"
          onClick={() => setStageIndex((i) => Math.max(0, i - 1))}
          disabled={stageIndex === 0}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
        >
          <ChevronRight className="w-4 h-4" />
          <span>مرحله قبل</span>
        </button>

        <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500">
          {plan.stages.map((st, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => setStageIndex(idx)}
              className={`px-3 py-1 rounded-md cursor-pointer transition-colors ${
                idx === stageIndex
                  ? 'bg-slate-100 text-[#1D4ED8] font-medium'
                  : 'hover:bg-slate-50 text-slate-500'
              }`}
            >
              {idx + 1}. {st.phase}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setStageIndex((i) => Math.min(plan.stages.length - 1, i + 1))}
          disabled={stageIndex === plan.stages.length - 1}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] disabled:opacity-40 cursor-pointer"
        >
          <span>مرحله بعد</span>
          <ChevronLeft className="w-4 h-4" />
        </button>
      </footer>
    </div>
  );
}
