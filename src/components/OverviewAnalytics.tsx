import type {
  CefrLevel,
  ClassSessionRecord,
  LeadRecord,
  LeadStage,
  MaterialRecord,
  PaymentRecord,
  StudentRecord,
} from '../types';
import { formatMoney, LEAD_STAGE_LABELS } from '../lib/formatters';

const LEVELS: CefrLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1'];
const FUNNEL_STAGES: LeadStage[] = ['new', 'contacted', 'placement', 'trial', 'enrolled'];

interface OverviewAnalyticsProps {
  students: StudentRecord[];
  materials: MaterialRecord[];
  leads?: LeadRecord[];
  sessions?: ClassSessionRecord[];
  payments?: PaymentRecord[];
}

export function OverviewAnalytics({
  students,
  materials,
  leads = [],
  sessions = [],
  payments = [],
}: OverviewAnalyticsProps) {
  const gradedItems = materials
    .filter((m) => m.kind === 'grading' && typeof m.score === 'number')
    .sort((a, b) => (a.updatedAt?.getTime() || 0) - (b.updatedAt?.getTime() || 0))
    .slice(-10);

  const avgScore =
    gradedItems.length > 0
      ? Math.round(gradedItems.reduce((sum, item) => sum + (item.score || 0), 0) / gradedItems.length)
      : null;

  const levelCounts = LEVELS.map((lvl) => ({
    level: lvl,
    count: students.filter((s) => s.cefrLevel === lvl).length,
  }));
  const maxLevelCount = Math.max(1, ...levelCounts.map((c) => c.count));

  const funnelCounts = FUNNEL_STAGES.map((st) => ({
    stage: st,
    count: leads.filter((l) => l.stage === st).length,
  }));
  const maxFunnelCount = Math.max(1, ...funnelCounts.map((c) => c.count));
  const enrolledCount = leads.filter((l) => l.stage === 'enrolled').length;
  const conversionRate = leads.length > 0 ? Math.round((enrolledCount / leads.length) * 100) : 0;

  const heldSessions = sessions.filter((s) => s.attendance !== 'scheduled');
  const presentSessions = heldSessions.filter((s) => s.attendance === 'present').length;
  const attendanceRate =
    heldSessions.length > 0 ? Math.round((presentSessions / heldSessions.length) * 100) : null;

  const paidByCurrency = payments
    .filter((p) => p.status === 'paid')
    .reduce<Record<string, number>>((acc, p) => {
      acc[p.currency] = (acc[p.currency] || 0) + p.amount;
      return acc;
    }, {});
  const paidEntries = Object.entries(paidByCurrency);

  if (students.length === 0 && gradedItems.length === 0 && leads.length === 0 && sessions.length === 0) {
    return null;
  }

  return (
    <div className="space-y-5">
      {/* Row 1: CRM Funnel + Operations Health */}
      {(leads.length > 0 || sessions.length > 0 || payments.length > 0) && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
            <div className="flex items-baseline justify-between gap-4 mb-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">قیف جذب زبان‌آموز (CRM)</h3>
                <p className="text-xs text-slate-500 mt-0.5">توزیع متقاضیان از ورود اولیه تا ثبت‌نام</p>
              </div>
              <div className="text-left shrink-0">
                <span className="text-[11px] text-slate-500 block">نرخ تبدیل</span>
                <span className="text-xl font-bold font-mono tabular-nums text-emerald-700">
                  {conversionRate}٪
                </span>
              </div>
            </div>
            <div className="space-y-2.5">
              {funnelCounts.map((item) => {
                const pct = Math.round((item.count / maxFunnelCount) * 100);
                return (
                  <div key={item.stage} className="grid grid-cols-12 items-center gap-3 text-xs">
                    <span className="col-span-3 text-slate-700 truncate">
                      {LEAD_STAGE_LABELS[item.stage]}
                    </span>
                    <div className="col-span-7 h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          item.stage === 'enrolled' ? 'bg-emerald-600' : 'bg-[#1D4ED8]'
                        }`}
                        style={{ width: `${item.count > 0 ? Math.max(6, pct) : 0}%` }}
                      />
                    </div>
                    <span className="col-span-2 text-left font-mono tabular-nums text-slate-600">
                      {item.count}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between gap-4">
            <h3 className="text-sm font-semibold text-slate-900">خلاصه عملکرد کلاس و مالی</h3>
            <div className="grid grid-cols-2 gap-3">
              <div className="bg-slate-50 rounded-xl p-3.5">
                <p className="text-[11px] text-slate-500">نرخ حضور کلاس‌ها</p>
                <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                  {attendanceRate !== null ? `${attendanceRate}٪` : '—'}
                </p>
                <p className="text-[10px] text-slate-400 mt-0.5 tabular-nums">
                  {presentSessions} از {heldSessions.length} جلسه برگزارشده
                </p>
              </div>
              <div className="bg-slate-50 rounded-xl p-3.5">
                <p className="text-[11px] text-slate-500">کل جلسات ثبت‌شده</p>
                <p className="text-xl font-bold font-mono tabular-nums text-slate-900 mt-1">
                  {sessions.length}
                </p>
                <p className="text-[10px] text-slate-400 mt-0.5 tabular-nums">
                  {sessions.filter((s) => s.attendance === 'scheduled').length} جلسه در پیش
                </p>
              </div>
            </div>
            <div className="pt-3 border-t border-slate-100">
              <p className="text-[11px] text-slate-500 mb-1">مجموع دریافتی تسویه‌شده</p>
              {paidEntries.length === 0 ? (
                <p className="text-sm font-medium text-slate-400">هنوز پرداختی ثبت نشده است</p>
              ) : (
                <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                  {paidEntries.map(([currency, total]) => (
                    <span key={currency} className="text-base font-bold tabular-nums text-slate-900">
                      {formatMoney(total, currency)}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Row 2: CEFR Distribution + Graded Scores */}
      {(students.length > 0 || gradedItems.length > 0) && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
            <div>
              <div className="flex items-baseline justify-between mb-4">
                <h3 className="text-sm font-semibold text-slate-900">توزیع سطح زبان‌آموزان</h3>
                <span className="text-xs text-slate-500 font-mono tabular-nums">{students.length} نفر</span>
              </div>
              <div className="space-y-3">
                {levelCounts.map((item) => {
                  const pct = Math.round((item.count / maxLevelCount) * 100);
                  return (
                    <div key={item.level} className="grid grid-cols-12 items-center gap-3 text-xs">
                      <span className="col-span-2 font-mono font-medium text-slate-700">{item.level}</span>
                      <div className="col-span-8 h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#1D4ED8] rounded-full transition-all"
                          style={{ width: `${item.count > 0 ? Math.max(6, pct) : 0}%` }}
                        />
                      </div>
                      <span className="col-span-2 text-left font-mono tabular-nums text-slate-500">
                        {item.count}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
            <div className="flex items-baseline justify-between gap-4 mb-4">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">روند نمرات تکلیف‌های تصحیح‌شده</h3>
                <p className="text-xs text-slate-500 mt-0.5">بر اساس آخرین گزارش‌های ذخیره‌شده</p>
              </div>
              {avgScore !== null && (
                <div className="text-left shrink-0">
                  <span className="text-[11px] text-slate-500 block">میانگین کل</span>
                  <span className="text-xl font-bold font-mono tabular-nums text-slate-900">
                    {avgScore}
                    <span className="text-xs font-normal text-slate-400"> / 100</span>
                  </span>
                </div>
              )}
            </div>

            {gradedItems.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">
                هنوز نمره تکلیفی ذخیره نشده است؛ پس از اولین تصحیح، نمودار روند اینجا نمایش داده می‌شود.
              </p>
            ) : (
              <div className="w-full overflow-x-auto">
                <svg
                  viewBox={`0 0 ${Math.max(360, gradedItems.length * 46)} 130`}
                  className="w-full h-32"
                  role="img"
                  aria-label="نمودار نمرات تکلیف‌های تصحیح‌شده"
                >
                  {[25, 50, 75, 100].map((mark) => {
                    const y = 104 - mark * 0.85;
                    return (
                      <g key={mark}>
                        <line
                          x1={0}
                          x2={Math.max(360, gradedItems.length * 46)}
                          y1={y}
                          y2={y}
                          stroke="#EEF2F6"
                          strokeWidth={1}
                        />
                      </g>
                    );
                  })}
                  {gradedItems.map((item, idx) => {
                    const score = item.score || 0;
                    const barW = 24;
                    const x = 18 + idx * 44;
                    const h = Math.max(4, score * 0.85);
                    const y = 104 - h;
                    return (
                      <g key={item.id}>
                        <rect x={x} y={y} width={barW} height={h} rx={4} fill="#1D4ED8" fillOpacity={0.88} />
                        <text
                          x={x + barW / 2}
                          y={y - 5}
                          textAnchor="middle"
                          fontSize="10"
                          fontFamily="IBM Plex Mono, monospace"
                          fill="#334155"
                        >
                          {score}
                        </text>
                        <text
                          x={x + barW / 2}
                          y={121}
                          textAnchor="middle"
                          fontSize="9"
                          fill="#64748B"
                        >
                          {(item.studentName || `#${idx + 1}`).slice(0, 6)}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
