export type CefrLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1';
export type MaterialKind = 'lesson_plan' | 'worksheet' | 'dialogue_deck' | 'grading';
export type SpanishVariety = 'es-ES' | 'es-MX';
export type StudentStatus = 'active' | 'trial' | 'paused' | 'graduated';
export type ClassFormat = 'private' | 'group' | 'online';
export type LeadStage = 'new' | 'contacted' | 'placement' | 'trial' | 'enrolled' | 'lost';
export type AttendanceStatus = 'present' | 'absent' | 'excused' | 'scheduled';
export type CurrencyType = 'تومان' | 'EUR' | 'USD';
export type PaymentMethod = 'کارت‌به‌کارت' | 'نقدی' | 'آنلاین' | 'ارزی';
export type PaymentStatus = 'paid' | 'pending' | 'refunded';

export interface StudentRecord {
  id: string;
  ownerId: string;
  name: string;
  cefrLevel: CefrLevel;
  goal: string;
  notes: string;
  phone?: string;
  email?: string;
  status?: StudentStatus;
  classType?: ClassFormat;
  schedule?: string;
  tuitionPerSession?: number;
  sessionsBalance?: number;
  nextFollowUp?: string;
  source?: string;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface LeadRecord {
  id: string;
  ownerId: string;
  name: string;
  phone: string;
  email?: string;
  targetLevel: CefrLevel;
  stage: LeadStage;
  source: string;
  interest: string;
  nextFollowUp?: string;
  expectedValue?: number;
  notes: string;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface ClassSessionRecord {
  id: string;
  ownerId: string;
  studentId: string;
  studentName: string;
  sessionDate: string;
  durationMinutes: number;
  attendance: AttendanceStatus;
  topic: string;
  homeworkAssigned?: string;
  notes?: string;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface PaymentRecord {
  id: string;
  ownerId: string;
  studentId: string;
  studentName: string;
  amount: number;
  currency: CurrencyType;
  sessionsAdded: number;
  paymentDate: string;
  method: PaymentMethod;
  status: PaymentStatus;
  note?: string;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface LessonStage {
  phase: string;
  minutes: number;
  objectiveFa: string;
  teacherStepsFa: string;
  spanishExamples: string[];
}

export interface LessonPlanData {
  title: string;
  cefrLevel: CefrLevel;
  durationMinutes: number;
  focusSkill: string;
  topic: string;
  summaryFa: string;
  learningGoalsFa: string[];
  keyVocabulary: { es: string; fa: string; example: string }[];
  grammarNoteFa: string;
  stages: LessonStage[];
  boardSummary: string[];
  homeworkFa: string;
  homeworkPromptEs: string;
}

export interface WorksheetQuestion {
  number: number;
  prompt: string;
  options?: string[];
  answer: string;
  explanationFa: string;
}

export interface WorksheetSection {
  titleFa: string;
  instructionEs: string;
  kind: 'multiple_choice' | 'fill_blank' | 'translation' | 'correction' | 'open_response';
  questions: WorksheetQuestion[];
}

export interface WorksheetData {
  title: string;
  cefrLevel: CefrLevel;
  topic: string;
  estimatedMinutes: number;
  summaryFa: string;
  readingPassage?: {
    titleEs: string;
    textEs: string;
    glossaryFa: string[];
  };
  sections: WorksheetSection[];
  teacherTipFa: string;
}

export interface GradingErrorItem {
  original: string;
  corrected: string;
  category: 'گرامر' | 'واژگان' | 'املا و اکسان' | 'ساختار جمله' | 'نشانه گذاری';
  explanationFa: string;
}

export interface GradingRubricItem {
  labelFa: string;
  score: number;
  maxScore: number;
  commentFa: string;
}

export interface GradingData {
  title: string;
  cefrLevel: CefrLevel;
  estimatedLevel: string;
  overallScore: number;
  summaryFa: string;
  originalText: string;
  correctedText: string;
  naturalRewriteEs: string;
  strengthsFa: string[];
  errors: GradingErrorItem[];
  rubric: GradingRubricItem[];
  studentFeedbackFa: string;
  nextExerciseEs: string;
}

export interface DialogueLine {
  speaker: string;
  es: string;
  fa: string;
  noteFa?: string;
}

export interface FlashcardItem {
  es: string;
  pronunciation: string;
  fa: string;
  posFa: string;
  exampleEs: string;
  exampleFa: string;
}

export interface DialogueDeckData {
  title: string;
  cefrLevel: CefrLevel;
  variety: SpanishVariety;
  topic: string;
  settingFa: string;
  summaryFa: string;
  dialogue: DialogueLine[];
  idioms: { es: string; fa: string; usageFa: string }[];
  roleplayPromptsFa: string[];
  flashcards: FlashcardItem[];
}

export type MaterialContent = LessonPlanData | WorksheetData | GradingData | DialogueDeckData;

export interface MaterialRecord {
  id: string;
  ownerId: string;
  kind: MaterialKind;
  title: string;
  cefrLevel: CefrLevel;
  topic: string;
  summary: string;
  studentId?: string;
  studentName?: string;
  score?: number;
  content: MaterialContent;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export interface VerbTenseRow {
  tenseEs: string;
  tenseFa: string;
  isIrregular: boolean;
  noteFa?: string;
  forms: {
    yo: string;
    tu: string;
    el: string;
    nosotros: string;
    vosotros: string;
    ellos: string;
  };
}

export interface VerbConjugationData {
  infinitive: string;
  meaningFa: string;
  verbGroup: string;
  regularityFa: string;
  gerund: string;
  participle: string;
  persianPitfallFa: string;
  tenses: VerbTenseRow[];
  examples: { es: string; fa: string; tenseEs: string }[];
  relatedExpressions: { es: string; fa: string }[];
}

export interface SyllabusSession {
  sessionNumber: number;
  titleFa: string;
  topicEs: string;
  grammarFocus: string;
  vocabularyThemeFa: string;
  speakingMilestoneFa: string;
  homeworkFa: string;
  durationMinutes: number;
}

export interface SyllabusData {
  title: string;
  track: string;
  cefrLevel: CefrLevel;
  totalSessions: number;
  minutesPerSession: number;
  overviewFa: string;
  finalGoalFa: string;
  assessmentPlanFa: string;
  sessions: SyllabusSession[];
}

export interface ToolPrefill {
  topic: string;
  cefrLevel: CefrLevel;
  durationMinutes?: number;
  focusSkill?: string;
  extraNotes?: string;
  autoSubmit?: boolean;
  nonce: number;
}

export interface PlacementQuestion {
  number: number;
  level: CefrLevel;
  skill: 'گرامر' | 'واژگان' | 'درک مطلب';
  promptEs: string;
  options: string[];
  correctIndex: number;
  explanationFa: string;
}

export interface PlacementTestData {
  title: string;
  candidateName?: string;
  summaryFa: string;
  questions: PlacementQuestion[];
  writingPromptEs: string;
  writingPromptFa: string;
  speakingPromptEs: string;
  speakingPromptFa: string;
}

export interface ReadingGlossaryItem {
  es: string;
  fa: string;
  posFa: string;
}

export interface ReadingQuestionItem {
  number: number;
  questionEs: string;
  options: string[];
  correctIndex: number;
  explanationFa: string;
}

export interface ReadingStudioData {
  titleEs: string;
  titleFa: string;
  cefrLevel: CefrLevel;
  variety: SpanishVariety;
  mode: 'generate' | 'adapt';
  estimatedMinutes: number;
  wordCount: number;
  summaryFa: string;
  adaptedTextEs: string;
  glossary: ReadingGlossaryItem[];
  grammarHighlightsFa: string[];
  comprehensionQuestions: ReadingQuestionItem[];
  discussionPromptsFa: string[];
}
