import type {
  DialogueDeckData,
  GradingData,
  LessonPlanData,
  MaterialKind,
  WorksheetData,
} from '../types';

export const MATERIAL_KIND_LABELS: Record<MaterialKind, string> = {
  lesson_plan: 'طرح درس',
  worksheet: 'برگه تمرین',
  dialogue_deck: 'دیالوگ و فلش‌کارت',
  grading: 'تصحیح تکلیف',
};

export function formatPersianDate(date?: Date | null): string {
  if (!date) return 'همین الان';
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(date);
  } catch {
    return '';
  }
}

export function formatLessonPlanText(plan: LessonPlanData): string {
  const lines: string[] = [
    `${plan.title} (${plan.cefrLevel} · ${plan.durationMinutes} دقیقه)`,
    `مهارت اصلی: ${plan.focusSkill}`,
    `خلاصه: ${plan.summaryFa}`,
    '',
    'اهداف یادگیری:',
    ...plan.learningGoalsFa.map((g, i) => `${i + 1}. ${g}`),
    '',
    'واژگان کلیدی:',
    ...plan.keyVocabulary.map((v) => `- ${v.es} (${v.fa}) — ${v.example}`),
    '',
    `نکته گرامری: ${plan.grammarNoteFa}`,
    '',
    'روند کلاس:',
    ...plan.stages.flatMap((s) => [
      `[${s.minutes} دقیقه] ${s.phase}: ${s.objectiveFa}`,
      s.teacherStepsFa,
      ...s.spanishExamples.map((ex) => `  • ${ex}`),
      '',
    ]),
    'خلاصه روی تخته:',
    ...plan.boardSummary.map((b) => `- ${b}`),
    '',
    `تکلیف: ${plan.homeworkFa}`,
    `Prompt (ES): ${plan.homeworkPromptEs}`,
  ];
  return lines.join('\n');
}

export function formatWorksheetText(sheet: WorksheetData, includeAnswers: boolean): string {
  const lines: string[] = [
    `${sheet.title} (${sheet.cefrLevel} · ${sheet.estimatedMinutes} دقیقه)`,
    sheet.summaryFa,
    '',
  ];
  if (sheet.readingPassage) {
    lines.push(sheet.readingPassage.titleEs, sheet.readingPassage.textEs, '');
  }
  for (const section of sheet.sections) {
    lines.push(`--- ${section.titleFa} ---`, section.instructionEs);
    for (const q of section.questions) {
      lines.push(`${q.number}. ${q.prompt}`);
      if (q.options && q.options.length > 0) {
        lines.push(`   ${q.options.map((opt, idx) => `${String.fromCharCode(65 + idx)}) ${opt}`).join('   ')}`);
      }
      if (includeAnswers) {
        lines.push(`   [پاسخ]: ${q.answer} — ${q.explanationFa}`);
      }
    }
    lines.push('');
  }
  return lines.join('\n');
}

export function formatGradingText(grading: GradingData, studentName?: string): string {
  const lines: string[] = [
    `گزارش تصحیح تکلیف${studentName ? ` — ${studentName}` : ''} (${grading.cefrLevel})`,
    `نمره کل: ${grading.overallScore}/100 · سطح برآوردی: ${grading.estimatedLevel}`,
    '',
    'پیام بازخورد برای زبان‌آموز:',
    grading.studentFeedbackFa,
    '',
    'نسخه اصلاح‌شده:',
    grading.correctedText,
    '',
    'بازنویسی طبیعی‌تر:',
    grading.naturalRewriteEs,
    '',
    'خطاهای مهم:',
    ...grading.errors.map(
      (e, i) => `${i + 1}. [${e.category}] "${e.original}" ← "${e.corrected}" — ${e.explanationFa}`
    ),
    '',
    `تمرین پیشنهادی بعدی: ${grading.nextExerciseEs}`,
  ];
  return lines.join('\n');
}

export function formatDialogueText(deck: DialogueDeckData): string {
  const lines: string[] = [
    `${deck.title} (${deck.cefrLevel})`,
    `فضا: ${deck.settingFa}`,
    '',
    'مکالمه:',
    ...deck.dialogue.map((line) => `${line.speaker}: ${line.es}\n   ${line.fa}`),
    '',
    'اصطلاحات کلیدی:',
    ...deck.idioms.map((id) => `- ${id.es}: ${id.fa} (${id.usageFa})`),
    '',
    'فلش‌کارت‌ها:',
    ...deck.flashcards.map((c) => `- ${c.es} [${c.pronunciation}] = ${c.fa} (${c.exampleEs})`),
  ];
  return lines.join('\n');
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', 'true');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      return ok;
    } catch {
      return false;
    }
  }
}

export function downloadTextFile(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function escapeCsvCell(val: string | number): string {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function exportStudentsToCsv(
  students: {
    name: string;
    cefrLevel: string;
    status?: string;
    phone?: string;
    schedule?: string;
    sessionsBalance?: number;
    goal: string;
    notes: string;
    gradedCount: number;
    avgScore: string;
  }[]
): void {
  const header = [
    'نام زبان‌آموز',
    'سطح CEFR',
    'وضعیت',
    'تماس',
    'برنامه کلاس',
    'اعتبار جلسه',
    'هدف یادگیری',
    'تعداد تکلیف تصحیح‌شده',
    'میانگین نمره',
    'یادداشت',
  ];
  const rows = students.map((s) =>
    [
      s.name,
      s.cefrLevel,
      s.status || 'فعال',
      s.phone || '',
      s.schedule || '',
      s.sessionsBalance ?? '',
      s.goal,
      s.gradedCount,
      s.avgScore,
      s.notes,
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  // Prepend UTF-8 BOM so Persian text displays cleanly in Microsoft Excel
  const csv = '\uFEFF' + [header.map(escapeCsvCell).join(','), ...rows].join('\r\n');
  downloadTextFile('taller-espanol-students.csv', csv, 'text/csv;charset=utf-8');
}

export const STUDENT_STATUS_LABELS = {
  active: 'فعال',
  trial: 'آزمایشی',
  paused: 'متوقف',
  graduated: 'فارغ‌التحصیل',
} as const;

export const CLASS_FORMAT_LABELS = {
  private: 'خصوصی',
  group: 'گروهی',
  online: 'آنلاین',
} as const;

export const LEAD_STAGE_LABELS = {
  new: 'جدید',
  contacted: 'تماس اولیه',
  placement: 'تعیین سطح',
  trial: 'جلسه آزمایشی',
  enrolled: 'ثبت‌نام‌شده',
  lost: 'منصرف',
} as const;

export const ATTENDANCE_LABELS = {
  present: 'حاضر',
  absent: 'غایب',
  excused: 'غیبت موجه',
  scheduled: 'زمان‌بندی‌شده',
} as const;

export const PAYMENT_STATUS_LABELS = {
  paid: 'پرداخت‌شده',
  pending: 'در انتظار پرداخت',
  refunded: 'مستردشده',
} as const;

export const LEAD_SOURCES = ['اینستاگرام', 'تلگرام', 'معرفی شاگرد', 'سایت', 'تبلیغات', 'سایر'];

export function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatMoney(amount: number, currency = 'تومان'): string {
  try {
    return `${new Intl.NumberFormat('fa-IR').format(Math.round(amount))} ${currency}`;
  } catch {
    return `${amount} ${currency}`;
  }
}

export function exportLeadsToCsv(
  leads: {
    name: string;
    phone: string;
    targetLevel: string;
    stage: string;
    source: string;
    interest: string;
    nextFollowUp?: string;
    expectedValue?: number;
    notes: string;
  }[]
): void {
  const header = ['نام', 'تماس', 'سطح هدف', 'مرحله', 'منبع آشنایی', 'علاقه و هدف', 'تاریخ پیگیری', 'ارزش برآوردی', 'یادداشت'];
  const rows = leads.map((l) =>
    [
      l.name,
      l.phone,
      l.targetLevel,
      l.stage,
      l.source,
      l.interest,
      l.nextFollowUp || '',
      l.expectedValue ?? '',
      l.notes,
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  const csv = '\uFEFF' + [header.map(escapeCsvCell).join(','), ...rows].join('\r\n');
  downloadTextFile('taller-espanol-crm-leads.csv', csv, 'text/csv;charset=utf-8');
}

export function exportPaymentsToCsv(
  payments: {
    studentName: string;
    amount: number;
    currency: string;
    sessionsAdded: number;
    paymentDate: string;
    method: string;
    status: string;
    note?: string;
  }[]
): void {
  const header = ['زبان‌آموز', 'مبلغ', 'ارز', 'تعداد جلسه اضافه‌شده', 'تاریخ', 'روش پرداخت', 'وضعیت', 'توضیحات'];
  const rows = payments.map((p) =>
    [p.studentName, p.amount, p.currency, p.sessionsAdded, p.paymentDate, p.method, p.status, p.note || '']
      .map(escapeCsvCell)
      .join(',')
  );
  const csv = '\uFEFF' + [header.map(escapeCsvCell).join(','), ...rows].join('\r\n');
  downloadTextFile('taller-espanol-payments.csv', csv, 'text/csv;charset=utf-8');
}

export function exportSessionsToCsv(
  sessions: {
    studentName: string;
    sessionDate: string;
    durationMinutes: number;
    attendance: string;
    topic: string;
    homeworkAssigned?: string;
    notes?: string;
  }[]
): void {
  const header = ['زبان‌آموز', 'تاریخ جلسه', 'مدت (دقیقه)', 'وضعیت حضور', 'موضوع تدریس', 'تکلیف محول‌شده', 'یادداشت'];
  const rows = sessions.map((s) =>
    [
      s.studentName,
      s.sessionDate,
      s.durationMinutes,
      s.attendance,
      s.topic,
      s.homeworkAssigned || '',
      s.notes || '',
    ]
      .map(escapeCsvCell)
      .join(',')
  );
  const csv = '\uFEFF' + [header.map(escapeCsvCell).join(','), ...rows].join('\r\n');
  downloadTextFile('taller-espanol-sessions.csv', csv, 'text/csv;charset=utf-8');
}

export function addDaysIsoDate(isoDate: string, days: number): string {
  const base = /^\d{4}-\d{2}-\d{2}$/.test(isoDate) ? new Date(`${isoDate}T12:00:00`) : new Date();
  base.setDate(base.getDate() + days);
  const y = base.getFullYear();
  const m = String(base.getMonth() + 1).padStart(2, '0');
  const d = String(base.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function buildLeadFollowUpMessage(lead: {
  name: string;
  stage: 'new' | 'contacted' | 'placement' | 'trial' | 'enrolled' | 'lost';
  targetLevel: string;
  interest?: string;
}): string {
  const goal = lead.interest ? ` (${lead.interest})` : '';
  switch (lead.stage) {
    case 'new':
      return `سلام ${lead.name} عزیز، ممنون از پیامتون برای کلاس‌های اسپانیایی${goal}. سطح تخمینی شما ${lead.targetLevel} ثبت شده؛ اگر مایلید یک جلسه تعیین سطح کوتاه هماهنگ کنیم تا برنامه دقیق رو براتون بچینم.`;
    case 'contacted':
      return `سلام ${lead.name} عزیز، پیرو گفتگوی قبلی برای شروع کلاس اسپانیایی (سطح ${lead.targetLevel}${goal}) در خدمتتون هستم. چه روز و ساعتی برای تعیین سطح یا معارفه براتون مناسب‌تره؟`;
    case 'placement':
      return `سلام ${lead.name} عزیز، امیدوارم حالتون خوب باشه. برای تکمیل تعیین سطح اسپانیایی (${lead.targetLevel}) و مشخص شدن برنامه کلاس، منتظر هماهنگی شما هستم.`;
    case 'trial':
      return `سلام ${lead.name} عزیز، خوشحالم که در جلسه آزمایشی شرکت کردید. اگر درباره برنامه کلاس‌های سطح ${lead.targetLevel}${goal} یا شرایط ثبت‌نام سؤالی دارید خوشحال میشم راهنمایی‌تون کنم.`;
    case 'lost':
      return `سلام ${lead.name} عزیز، امیدوارم خوب باشید. دوره جدید کلاس‌های اسپانیایی سطح ${lead.targetLevel} به‌زودی شروع میشه؛ اگر هنوز قصد شروع یادگیری رو دارید، با کمال میل در خدمتتون هستم.`;
    default:
      return `سلام ${lead.name} عزیز، خوش اومدید به کلاس‌های اسپانیایی سطح ${lead.targetLevel}. هر زمان برای شروع جلسه بعدی آماده‌اید اطلاع بدید.`;
  }
}

export function buildRenewalReminderMessage(student: {
  name: string;
  sessionsBalance?: number;
  tuitionPerSession?: number;
}): string {
  const bal = typeof student.sessionsBalance === 'number' ? student.sessionsBalance : 0;
  const balText =
    bal <= 0
      ? 'اعتبار بسته جلسات شما به پایان رسیده است'
      : `تنها ${bal} جلسه از اعتبار بسته فعلی شما باقی مانده است`;
  const priceText =
    typeof student.tuitionPerSession === 'number' && student.tuitionPerSession > 0
      ? ` (شهریه هر جلسه: ${formatMoney(student.tuitionPerSession)})`
      : '';
  return `سلام ${student.name} عزیز، یادآوری دوستانه بابت تمدید شهریه کلاس اسپانیایی: ${balText}${priceText}. لطفاً برای رزرو بسته جدید و حفظ زمان کلاس‌هاتون اطلاع بدید. سپاسگزارم!`;
}

