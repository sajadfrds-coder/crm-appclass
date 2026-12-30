import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import {
  checkSyncRateLimit,
  computeFingerprint,
  getDkSecret,
  getValidatedDkBaseUrl,
  requireFirebaseUser,
  signSyncBody,
  syncState,
  verifyInboundSyncHeaders,
} from './serverSync.ts';
import { requireAuth, type AuthenticatedRequest } from './src/middleware/auth.ts';
import {
  addActivityLog,
  addDocumentQuestion,
  createDocumentAnalysis,
  deleteDocumentAnalysis,
  getDocumentAnalysisWithQuestions,
  getOrCreateUser,
  listActivityLogs,
  listDocumentAnalyses,
} from './src/db/documents.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const MODEL_NAME = 'gemini-helium';

const app = express();

// --- Inbound HMAC-SHA256 sync push from "Daftar Kelas" (raw body preserved for exact signature check) ---
app.post(
  '/api/sync/push',
  express.raw({ type: '*/*', limit: '8mb' }),
  (req: Request, res: Response) => {
    const clientIp = req.ip || 'unknown';
    if (!checkSyncRateLimit(`inbound:${clientIp}`)) {
      res.status(429).json({ ok: false, error: 'rate-limited' });
      return;
    }

    const secret = getDkSecret();
    if (!secret) {
      res.status(503).json({ ok: false, error: 'sync-not-configured' });
      return;
    }

    const rawBody = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';
    if (!rawBody) {
      res.status(400).json({ ok: false, error: 'empty-body' });
      return;
    }
    if (Buffer.byteLength(rawBody, 'utf8') > 8 * 1024 * 1024) {
      res.status(413).json({ ok: false, error: 'payload-too-large' });
      return;
    }

    const check = verifyInboundSyncHeaders(secret, rawBody, {
      timestamp: req.header('x-sync-timestamp'),
      nonce: req.header('x-sync-nonce'),
      signature: req.header('x-sync-signature'),
    });
    if (!check.ok) {
      res.status(401).json({ ok: false, error: check.code });
      return;
    }

    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(rawBody) as Record<string, unknown>;
    } catch {
      res.status(400).json({ ok: false, error: 'invalid-json' });
      return;
    }

    // Echo guard: ignore our own outbound pushes
    if (payload.fromId === 'taller_espanol_studio') {
      res.json({ ok: true, ignored: 'self-echo' });
      return;
    }

    const incomingStudentsRaw = Array.isArray(payload.students) ? payload.students : [];
    const parsedStudents = incomingStudentsRaw
      .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object' && !s.archived))
      .slice(0, 200)
      .map((s) => {
        const rawLevel = typeof s.level === 'string' ? s.level.toUpperCase() : 'A1';
        const validLevel = ['A1', 'A2', 'B1', 'B2', 'C1'].includes(rawLevel) ? rawLevel : 'A1';
        return {
          id: typeof s.id === 'string' ? s.id.slice(0, 128) : '',
          name: typeof s.name === 'string' ? s.name.trim().slice(0, 100) : '',
          level: validLevel,
          status: typeof s.status === 'string' ? s.status.slice(0, 40) : 'active',
          goal: typeof s.goal === 'string' ? s.goal.slice(0, 240) : '',
          updatedAt: typeof s.updatedAt === 'string' ? s.updatedAt : new Date().toISOString(),
        };
      })
      .filter((s) => s.id && s.name);

    syncState.inboundStudents = parsedStudents;
    syncState.lastInboundAt = new Date().toISOString();
    syncState.lastInboundFrom = typeof payload.from === 'string' ? payload.from.slice(0, 60) : 'daftar-kelas';
    syncState.lastInboundFp = typeof payload.fp === 'string' ? payload.fp.slice(0, 64) : null;

    res.json({
      ok: true,
      received: {
        students: parsedStudents.length,
      },
    });
  }
);

// --- Authenticated Document Analyzer (PDF/DOCX/XLSX/PPTX) with route-scoped 25mb body limit ---
const ALLOWED_DOC_MIMES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
]);

const analyzeDocReqSchema = z.object({
  filename: z.string().trim().min(1).max(240),
  mimeType: z.string().trim().min(1).max(160),
  fileSize: z.number().int().min(1).max(13 * 1024 * 1024),
  base64Data: z.string().trim().min(16).max(18 * 1024 * 1024),
  focusPrompt: z.string().trim().max(500).optional(),
});

const askDocReqSchema = z.object({
  analysisId: z.number().int().positive(),
  question: z.string().trim().min(2).max(1200),
  base64Data: z.string().trim().max(18 * 1024 * 1024).optional(),
  mimeType: z.string().trim().max(160).optional(),
});

function getFileTypeLabel(mimeType: string): string {
  if (mimeType === 'application/pdf') return 'PDF';
  if (mimeType.includes('wordprocessingml')) return 'Word (.docx)';
  if (mimeType.includes('spreadsheetml')) return 'Excel (.xlsx)';
  if (mimeType.includes('presentationml')) return 'PowerPoint (.pptx)';
  return 'سند';
}

app.post(
  '/api/analyze-doc',
  requireAuth,
  express.json({ limit: '25mb' }),
  async (req: AuthenticatedRequest, res: Response) => {
    const parsed = analyzeDocReqSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'اطلاعات فایل ارسالی معتبر نیست یا حجم آن بیش از ۱۲ مگابایت است.' });
      return;
    }

    const { filename, mimeType, fileSize, base64Data, focusPrompt } = parsed.data;
    if (!ALLOWED_DOC_MIMES.has(mimeType)) {
      res.status(400).json({
        error: 'فرمت فایل پشتیبانی نمی‌شود. فقط PDF، Word (.docx)، Excel (.xlsx) و PowerPoint (.pptx) مجاز است.',
      });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(500).json({ error: 'کلید Gemini API در تنظیمات سرور تعریف نشده است.' });
      return;
    }

    try {
      const dbUser = await getOrCreateUser({
        uid: req.user!.uid,
        email: req.user!.email,
        displayName: req.user!.name,
      });

      const systemInstruction = `You are an expert bilingual document analyst assisting a Persian-speaking Spanish teacher.
Analyze the attached file accurately and strictly grounded in its actual contents. Never invent facts not present in the document.
Write titles, documentType, summaryFa, keyPoints, Persian translations, and table headers in clear, natural modern Persian (Farsi).
Keep Spanish terms, phrases, and exact numerical/proper-noun data accurate with proper accents (á, é, í, ó, ú, ñ, ¿, ¡).
For extractedTextExcerpt, capture up to ~4000 characters of the most important factual text/data from the document so follow-up Q&A remains grounded even without re-uploading.`;

      const prompt = `این فایل ${getFileTypeLabel(mimeType)} با نام «${filename}» را دقیق تحلیل کن.
${focusPrompt ? `تمرکز ویژه درخواست‌شده توسط مدرس: ${focusPrompt}` : 'خلاصه کاربردی، نکات کلیدی، جداول/داده‌های ساختاریافته (در صورت وجود)، و واژگان یا اصطلاحات اسپانیایی مهم را استخراج کن.'}`;

      const schema = {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Concise descriptive Persian title for this document.' },
          documentType: { type: 'string', description: 'e.g. جزوه آموزشی، آزمون، لیست نمرات، اسلاید ارائه، گزارش مالی' },
          cefrEstimate: { type: 'string', enum: ['A1', 'A2', 'B1', 'B2', 'C1'] },
          summaryFa: { type: 'string', description: 'Clear 3-6 sentence executive summary in Persian.' },
          keyPoints: {
            type: 'array',
            items: { type: 'string' },
            description: '5 to 12 concise, grounded key takeaways in Persian.',
          },
          extractedData: {
            type: 'object',
            properties: {
              headers: { type: 'array', items: { type: 'string' } },
              rows: {
                type: 'array',
                items: { type: 'array', items: { type: 'string' } },
              },
            },
            required: ['headers', 'rows'],
          },
          vocabulary: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                spanish: { type: 'string' },
                persian: { type: 'string' },
                note: { type: 'string' },
              },
              required: ['spanish', 'persian'],
            },
          },
          extractedTextExcerpt: {
            type: 'string',
            description: 'Important factual text/entries excerpted from the document (up to 4000 chars).',
          },
          tags: { type: 'array', items: { type: 'string' } },
        },
        required: [
          'title',
          'documentType',
          'cefrEstimate',
          'summaryFa',
          'keyPoints',
          'extractedData',
          'vocabulary',
          'extractedTextExcerpt',
          'tags',
        ],
      };

      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        input: [
          {
            type: 'document',
            mime_type: mimeType,
            data: base64Data,
          },
          {
            type: 'text',
            text: prompt,
          },
        ],
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema,
        },
        store: false,
      });

      const raw = interaction.output_text?.trim();
      if (!raw) {
        throw new Error('پاسخ خالی از سرویس تحلیل فایل دریافت شد.');
      }

      const result = JSON.parse(raw) as {
        title?: string;
        documentType?: string;
        cefrEstimate?: string;
        summaryFa?: string;
        keyPoints?: string[];
        extractedData?: { headers?: string[]; rows?: string[][] };
        vocabulary?: Array<{ spanish?: string; persian?: string; note?: string }>;
        extractedTextExcerpt?: string;
        tags?: string[];
      };

      const cleanCefr = ['A1', 'A2', 'B1', 'B2', 'C1'].includes(String(result.cefrEstimate || '').toUpperCase())
        ? String(result.cefrEstimate).toUpperCase()
        : 'A2';

      const headers = Array.isArray(result.extractedData?.headers)
        ? result.extractedData.headers.map((h) => String(h)).slice(0, 12)
        : [];
      const rows = Array.isArray(result.extractedData?.rows)
        ? result.extractedData.rows
            .filter((r) => Array.isArray(r))
            .map((r) => r.map((cell) => String(cell ?? '')).slice(0, 12))
            .slice(0, 60)
        : [];

      const saved = await createDocumentAnalysis({
        userId: dbUser.id,
        filename,
        mimeType,
        fileSize,
        title: typeof result.title === 'string' && result.title.trim() ? result.title.trim() : filename,
        documentType:
          typeof result.documentType === 'string' && result.documentType.trim()
            ? result.documentType.trim()
            : getFileTypeLabel(mimeType),
        cefrEstimate: cleanCefr,
        summaryFa: typeof result.summaryFa === 'string' ? result.summaryFa.trim() : '',
        keyPoints: Array.isArray(result.keyPoints)
          ? result.keyPoints.map((p) => String(p).trim()).filter(Boolean)
          : [],
        extractedData: headers.length > 0 && rows.length > 0 ? { headers, rows } : null,
        vocabulary: Array.isArray(result.vocabulary)
          ? result.vocabulary
              .filter((v) => v && typeof v.spanish === 'string' && typeof v.persian === 'string')
              .map((v) => ({
                spanish: String(v.spanish).trim(),
                persian: String(v.persian).trim(),
                ...(typeof v.note === 'string' && v.note.trim() ? { note: v.note.trim() } : {}),
              }))
          : [],
        extractedTextExcerpt:
          typeof result.extractedTextExcerpt === 'string' ? result.extractedTextExcerpt : '',
        tags: Array.isArray(result.tags)
          ? result.tags.map((t) => String(t).trim()).filter(Boolean)
          : [],
      });

      await addActivityLog({
        userId: dbUser.id,
        entityType: 'document',
        entityId: String(saved.id),
        entityName: saved.title,
        action: 'تحلیل فایل',
        details: `${getFileTypeLabel(mimeType)} · ${filename}`,
      });

      res.json({
        document: {
          ...saved,
          questions: [],
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('mime') || msg.includes('MIME') || msg.includes('unsupported') || msg.includes('INVALID_ARGUMENT')) {
        console.error('Document analysis format error:', msg);
        res.status(400).json({
          error: 'سرویس تحلیل در خواندن مستقیم این فایل خطا داد. برای فایل‌های Office قدیمی یا پیچیده، لطفاً نسخه PDF آن را بارگذاری کنید.',
        });
        return;
      }
      sendApiError(res, err);
    }
  }
);

app.post(
  '/api/analyze-doc/ask',
  requireAuth,
  express.json({ limit: '25mb' }),
  async (req: AuthenticatedRequest, res: Response) => {
    const parsed = askDocReqSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'پرسش ارسالی معتبر نیست.' });
      return;
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(500).json({ error: 'کلید Gemini API در تنظیمات سرور تعریف نشده است.' });
      return;
    }

    try {
      const dbUser = await getOrCreateUser({
        uid: req.user!.uid,
        email: req.user!.email,
        displayName: req.user!.name,
      });

      const doc = await getDocumentAnalysisWithQuestions(dbUser.id, parsed.data.analysisId);
      if (!doc) {
        res.status(404).json({ error: 'فایل موردنظر در آرشیو شما یافت نشد.' });
        return;
      }

      const systemInstruction = `You are a precise bilingual assistant answering a Persian-speaking Spanish teacher's questions about an uploaded document.
Answer strictly based on the provided document (or its extracted archive content if raw bytes are not attached).
If a detail is not present in the provided content, say so honestly in Persian instead of guessing.
Write clearly in modern Persian (Farsi) with accurate Spanish examples when relevant.`;

      const recentHistory = doc.questions
        .slice(-5)
        .map((q) => `سوال قبلی: ${q.question}\nپاسخ قبلی: ${q.answer}`)
        .join('\n\n');

      const archiveContext = `عنوان سند: ${doc.title}
نام فایل: ${doc.filename}
خلاصه: ${doc.summaryFa}
نکات کلیدی: ${doc.keyPoints.join(' | ')}
${doc.extractedData ? `جدول (${doc.extractedData.headers.join(' / ')}): ${doc.extractedData.rows.slice(0, 30).map((r) => r.join(' | ')).join('\n')}` : ''}
${doc.extractedTextExcerpt ? `گزیده متن استخراج‌شده:\n${doc.extractedTextExcerpt}` : ''}
${recentHistory ? `\nپرسش‌های پیشین:\n${recentHistory}` : ''}`;

      const hasInlineBytes =
        Boolean(parsed.data.base64Data) &&
        Boolean(parsed.data.mimeType) &&
        ALLOWED_DOC_MIMES.has(parsed.data.mimeType!);

      const inputContent = hasInlineBytes
        ? [
            {
              type: 'document' as const,
              mime_type: parsed.data.mimeType!,
              data: parsed.data.base64Data!,
            },
            {
              type: 'text' as const,
              text: `${recentHistory ? `پرسش‌های قبلی:\n${recentHistory}\n\n` : ''}سوال فعلی مدرس: ${parsed.data.question}`,
            },
          ]
        : `${archiveContext}\n\nسوال فعلی مدرس: ${parsed.data.question}`;

      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        input: inputContent,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'medium' },
        store: false,
      });

      const answer = interaction.output_text?.trim();
      if (!answer) {
        throw new Error('پاسخ خالی از سرویس دریافت شد.');
      }

      const item = await addDocumentQuestion({
        userId: dbUser.id,
        analysisId: doc.id,
        question: parsed.data.question,
        answer,
      });

      if (!item) {
        res.status(404).json({ error: 'فایل موردنظر یافت نشد.' });
        return;
      }

      res.json({ item });
    } catch (err) {
      sendApiError(res, err);
    }
  }
);

app.use(express.json({ limit: '1mb' }));

// --- Request validation schemas ---
const cefrSchema = z.enum(['A1', 'A2', 'B1', 'B2', 'C1']);
const varietySchema = z.enum(['es-ES', 'es-MX']).default('es-ES');

const lessonPlanReqSchema = z.object({
  topic: z.string().trim().min(2).max(200),
  cefrLevel: cefrSchema,
  durationMinutes: z.number().int().min(20).max(180),
  focusSkill: z.string().trim().min(2).max(80),
  classType: z.string().trim().max(80).optional(),
  extraNotes: z.string().trim().max(500).optional(),
});

const worksheetReqSchema = z.object({
  topic: z.string().trim().min(2).max(200),
  cefrLevel: cefrSchema,
  questionCount: z.number().int().min(4).max(20),
  includeReading: z.boolean().default(true),
  exerciseFocus: z.string().trim().max(120).optional(),
  extraNotes: z.string().trim().max(500).optional(),
});

const gradeHomeworkReqSchema = z.object({
  studentText: z.string().trim().min(5).max(4000),
  taskPrompt: z.string().trim().max(500).optional(),
  cefrLevel: cefrSchema,
  studentName: z.string().trim().max(100).optional(),
});

const dialogueDeckReqSchema = z.object({
  topic: z.string().trim().min(2).max(200),
  cefrLevel: cefrSchema,
  variety: varietySchema,
  cardCount: z.number().int().min(4).max(16).default(8),
  extraNotes: z.string().trim().max(500).optional(),
});

async function callGeminiJson(
  systemInstruction: string,
  userPrompt: string,
  schema: Record<string, unknown>
): Promise<Record<string, unknown>> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw Object.assign(new Error('کلید Gemini API در تنظیمات سرور تعریف نشده است.'), { status: 500 });
  }

  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        input: userPrompt,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema,
        },
        store: false,
      });

      const raw = interaction.output_text?.trim();
      if (!raw) {
        throw new Error('پاسخ خالی از سرویس دریافت شد.');
      }
      return JSON.parse(raw) as Record<string, unknown>;
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED') || msg.includes('403') || msg.includes('400')) {
        break;
      }
    }
  }
  throw lastError;
}

function sendApiError(res: Response, err: unknown) {
  const rawMessage = err instanceof Error ? err.message : 'خطای نامشخص در ارتباط با سرور.';
  const statusFromErr =
    typeof err === 'object' && err !== null && 'status' in err && typeof (err as { status?: unknown }).status === 'number'
      ? (err as { status: number }).status
      : 500;

  let userMessage = 'در تولید محتوا خطایی رخ داد. لطفاً دوباره تلاش کنید.';
  let status = statusFromErr;

  if (rawMessage.includes('PERMISSION_DENIED') || rawMessage.includes('API_KEY_INVALID') || rawMessage.includes('403')) {
    status = 403;
    userMessage = 'دسترسی به کلید Gemini API معتبر نیست. لطفاً تنظیمات کلید را در بخش Secrets بررسی کنید.';
  } else if (rawMessage.includes('RESOURCE_EXHAUSTED') || rawMessage.includes('429')) {
    status = 429;
    userMessage = 'سقف استفاده موقت تکمیل شده است. کمی صبر کنید و دوباره امتحان کنید.';
  } else if (rawMessage.includes('NOT_FOUND') || rawMessage.includes('404')) {
    status = 404;
    userMessage = 'مدل انتخاب‌شده در دسترس نیست.';
  }

  console.error('API Error:', rawMessage);
  res.status(status).json({ error: userMessage });
}

// --- Route 1: Lesson Plan Generator ---
app.post('/api/lesson-plan', async (req: Request, res: Response) => {
  const parsed = lessonPlanReqSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'اطلاعات ورودی طرح درس کامل یا معتبر نیست.' });
    return;
  }

  const { topic, cefrLevel, durationMinutes, focusSkill, classType, extraNotes } = parsed.data;

  const systemInstruction = `You are a seasoned ELE (Español como Lengua Extranjera) curriculum designer helping a Persian-speaking Spanish teacher prepare classes effortlessly.
Output ALL teacher explanations, objectives, instructions, grammar notes, summaries, and homework descriptions in clear, natural, modern Persian (Farsi).
Output ALL Spanish examples, vocabulary entries, dialogue lines, and student prompts in natural, accurate Spanish with proper accent marks (á, é, í, ó, ú, ñ, ¿, ¡).
Ensure the stage minutes sum EXACTLY to the requested durationMinutes.
Keep answers practical, concise, classroom-ready, and immediately teachable.`;

  const prompt = `یک طرح درس کاربردی اسپانیایی طراحی کن:
- موضوع: ${topic}
- سطح CEFR: ${cefrLevel}
- مدت کلاس: ${durationMinutes} دقیقه
- مهارت اصلی: ${focusSkill}
- نوع کلاس: ${classType || 'کلاس عمومی'}
- توضیحات اضافی مدرس: ${extraNotes || 'ندارد'}`;

  const schema = {
    type: 'object',
    properties: {
      title: { type: 'string', description: 'Short Persian title including the Spanish focus.' },
      cefrLevel: { type: 'string', enum: ['A1', 'A2', 'B1', 'B2', 'C1'] },
      durationMinutes: { type: 'integer' },
      focusSkill: { type: 'string' },
      topic: { type: 'string' },
      summaryFa: { type: 'string', description: 'Concise 1-2 sentence Persian overview.' },
      learningGoalsFa: { type: 'array', items: { type: 'string' } },
      keyVocabulary: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            es: { type: 'string' },
            fa: { type: 'string' },
            example: { type: 'string' },
          },
          required: ['es', 'fa', 'example'],
        },
      },
      grammarNoteFa: { type: 'string', description: 'Clear Persian grammar tip with Spanish examples.' },
      stages: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            phase: { type: 'string', description: 'e.g. گرم‌کردن کلاس، آموزش اصلی، تمرین گروهی، جمع‌بندی' },
            minutes: { type: 'integer' },
            objectiveFa: { type: 'string' },
            teacherStepsFa: { type: 'string' },
            spanishExamples: { type: 'array', items: { type: 'string' } },
          },
          required: ['phase', 'minutes', 'objectiveFa', 'teacherStepsFa', 'spanishExamples'],
        },
      },
      boardSummary: { type: 'array', items: { type: 'string' }, description: 'Concise lines to write on the whiteboard.' },
      homeworkFa: { type: 'string' },
      homeworkPromptEs: { type: 'string' },
    },
    required: [
      'title',
      'cefrLevel',
      'durationMinutes',
      'focusSkill',
      'topic',
      'summaryFa',
      'learningGoalsFa',
      'keyVocabulary',
      'grammarNoteFa',
      'stages',
      'boardSummary',
      'homeworkFa',
      'homeworkPromptEs',
    ],
  };

  try {
    const data = await callGeminiJson(systemInstruction, prompt, schema);
    res.json(data);
  } catch (err) {
    sendApiError(res, err);
  }
});

// --- Route 2: Worksheet & Quiz Builder ---
app.post('/api/worksheet', async (req: Request, res: Response) => {
  const parsed = worksheetReqSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'اطلاعات ورودی برگه تمرین معتبر نیست.' });
    return;
  }

  const { topic, cefrLevel, questionCount, includeReading, exerciseFocus, extraNotes } = parsed.data;

  const systemInstruction = `You are an expert ELE Spanish assessment writer assisting a Persian-speaking teacher.
Create a crisp, printable, classroom-ready Spanish worksheet/quiz calibrated strictly to the requested CEFR level.
Instructions for students (` + '`instructionEs`, `prompt`, `options`, `readingPassage`' + `) must be in clean Spanish with accurate accents and punctuation (¿, ¡).
Persian metadata (` + '`title`, `summaryFa`, `titleFa`, `explanationFa`, `teacherTipFa`, `glossaryFa`' + `) must be written in clear natural Persian.
Include diverse exercise types across 2-4 logical sections so total questions roughly match the requested questionCount.
For fill_blank items, use "______" for the blank. For multiple_choice, provide exactly 4 plausible options.`;

  const prompt = `یک برگه تمرین و آزمون اسپانیایی قابل چاپ بساز:
- موضوع: ${topic}
- سطح CEFR: ${cefrLevel}
- تعداد کل سوالات حدودی: ${questionCount}
- شامل متن کوتاه خواندن باشد؟ ${includeReading ? 'بله' : 'خیر'}
- تمرکز تمرین: ${exerciseFocus || 'ترکیب واژگان و گرامر'}
- یادداشت مدرس: ${extraNotes || 'ندارد'}`;

  const schema = {
    type: 'object',
    properties: {
      title: { type: 'string' },
      cefrLevel: { type: 'string', enum: ['A1', 'A2', 'B1', 'B2', 'C1'] },
      topic: { type: 'string' },
      estimatedMinutes: { type: 'integer' },
      summaryFa: { type: 'string' },
      readingPassage: {
        type: 'object',
        properties: {
          titleEs: { type: 'string' },
          textEs: { type: 'string' },
          glossaryFa: { type: 'array', items: { type: 'string' } },
        },
        required: ['titleEs', 'textEs', 'glossaryFa'],
      },
      sections: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            titleFa: { type: 'string' },
            instructionEs: { type: 'string' },
            kind: {
              type: 'string',
              enum: ['multiple_choice', 'fill_blank', 'translation', 'correction', 'open_response'],
            },
            questions: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  number: { type: 'integer' },
                  prompt: { type: 'string' },
                  options: { type: 'array', items: { type: 'string' } },
                  answer: { type: 'string' },
                  explanationFa: { type: 'string' },
                },
                required: ['number', 'prompt', 'answer', 'explanationFa'],
              },
            },
          },
          required: ['titleFa', 'instructionEs', 'kind', 'questions'],
        },
      },
      teacherTipFa: { type: 'string' },
    },
    required: ['title', 'cefrLevel', 'topic', 'estimatedMinutes', 'summaryFa', 'sections', 'teacherTipFa'],
  };

  try {
    const data = await callGeminiJson(systemInstruction, prompt, schema);
    if (!includeReading) {
      delete data.readingPassage;
    }
    res.json(data);
  } catch (err) {
    sendApiError(res, err);
  }
});

// --- Route 3: Student Homework Grader ---
app.post('/api/grade-homework', async (req: Request, res: Response) => {
  const parsed = gradeHomeworkReqSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'متن تکلیف زبان‌آموز برای تصحیح کوتاه یا نامعتبر است.' });
    return;
  }

  const { studentText, taskPrompt, cefrLevel, studentName } = parsed.data;

  const systemInstruction = `You are a supportive, meticulous Spanish (ELE) teacher assisting a Persian-speaking instructor in grading student writing quickly and accurately.
Carefully check grammar (ser/estar, por/para, gender/number agreement, verb conjugations, subjunctive vs indicative), vocabulary choice, accent marks (tildes), punctuation (¿¡), and sentence flow.
Explain EVERY error clearly in simple, helpful Persian (Farsi) so the teacher can share it straight with the student.
Score realistically against the target CEFR level on a 0-100 scale, with 4 rubric dimensions summing to 100 (25 points each):
1. دقت دستوری
2. دایره واژگان
3. انسجام و روانی
4. املا و اکسان`;

  const prompt = `این تکلیف نوشتاری زبان‌آموز${studentName ? ` (${studentName})` : ''} در سطح هدف ${cefrLevel} را تصحیح و ارزیابی کن.
${taskPrompt ? `موضوع/صورت‌سؤال تکلیف: ${taskPrompt}\n` : ''}
متن زبان‌آموز:
"""
${studentText}
"""`;

  const schema = {
    type: 'object',
    properties: {
      title: { type: 'string', description: 'Short Persian title summarizing this submission.' },
      cefrLevel: { type: 'string', enum: ['A1', 'A2', 'B1', 'B2', 'C1'] },
      estimatedLevel: { type: 'string', description: 'e.g. A2 نزدیک به B1' },
      overallScore: { type: 'integer' },
      summaryFa: { type: 'string' },
      originalText: { type: 'string' },
      correctedText: { type: 'string' },
      naturalRewriteEs: { type: 'string' },
      strengthsFa: { type: 'array', items: { type: 'string' } },
      errors: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            original: { type: 'string' },
            corrected: { type: 'string' },
            category: {
              type: 'string',
              enum: ['گرامر', 'واژگان', 'املا و اکسان', 'ساختار جمله', 'نشانه گذاری'],
            },
            explanationFa: { type: 'string' },
          },
          required: ['original', 'corrected', 'category', 'explanationFa'],
        },
      },
      rubric: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            labelFa: { type: 'string' },
            score: { type: 'integer' },
            maxScore: { type: 'integer' },
            commentFa: { type: 'string' },
          },
          required: ['labelFa', 'score', 'maxScore', 'commentFa'],
        },
      },
      studentFeedbackFa: { type: 'string', description: 'Warm, ready-to-send Persian feedback message for the student.' },
      nextExerciseEs: { type: 'string', description: 'A short targeted Spanish follow-up prompt based on the student errors.' },
    },
    required: [
      'title',
      'cefrLevel',
      'estimatedLevel',
      'overallScore',
      'summaryFa',
      'originalText',
      'correctedText',
      'naturalRewriteEs',
      'strengthsFa',
      'errors',
      'rubric',
      'studentFeedbackFa',
      'nextExerciseEs',
    ],
  };

  try {
    const data = await callGeminiJson(systemInstruction, prompt, schema);
    data.originalText = studentText;
    const rawScore = Number(data.overallScore);
    data.overallScore = Number.isFinite(rawScore) ? Math.max(0, Math.min(100, Math.round(rawScore))) : 0;
    res.json(data);
  } catch (err) {
    sendApiError(res, err);
  }
});

// --- Route 4: Dialogue & Flashcard Deck Studio ---
app.post('/api/dialogue-deck', async (req: Request, res: Response) => {
  const parsed = dialogueDeckReqSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'اطلاعات ورودی دیالوگ و فلش‌کارت معتبر نیست.' });
    return;
  }

  const { topic, cefrLevel, variety, cardCount, extraNotes } = parsed.data;
  const varietyLabel = variety === 'es-ES' ? 'اسپانیای مادرید (vosotros / اصطلاحات اسپانیا)' : 'آمریکای لاتین / مکزیک (ustedes / اصطلاحات رایج لاتام)';

  const systemInstruction = `You are a native-level ELE Spanish curriculum creator working with a Persian-speaking teacher.
Write natural, lively, culturally authentic Spanish dialogues matching the specified regional variety (${varietyLabel}) and CEFR level.
Provide accurate Persian translations line-by-line, practical idiom notes in Persian, classroom roleplay prompts in Persian, and crisp flashcards with Persian pronunciation guides (showing stressed syllable cleanly in Persian/Latin letters).`;

  const prompt = `یک بسته مکالمه و فلش‌کارت آموزشی اسپانیایی بساز:
- موقعیت / موضوع: ${topic}
- سطح CEFR: ${cefrLevel}
- لهجه و تنوع زبانی: ${varietyLabel}
- تعداد فلش‌کارت: ${cardCount}
- یادداشت مدرس: ${extraNotes || 'ندارد'}`;

  const schema = {
    type: 'object',
    properties: {
      title: { type: 'string' },
      cefrLevel: { type: 'string', enum: ['A1', 'A2', 'B1', 'B2', 'C1'] },
      variety: { type: 'string', enum: ['es-ES', 'es-MX'] },
      topic: { type: 'string' },
      settingFa: { type: 'string' },
      summaryFa: { type: 'string' },
      dialogue: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            speaker: { type: 'string' },
            es: { type: 'string' },
            fa: { type: 'string' },
            noteFa: { type: 'string' },
          },
          required: ['speaker', 'es', 'fa'],
        },
      },
      idioms: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            es: { type: 'string' },
            fa: { type: 'string' },
            usageFa: { type: 'string' },
          },
          required: ['es', 'fa', 'usageFa'],
        },
      },
      roleplayPromptsFa: { type: 'array', items: { type: 'string' } },
      flashcards: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            es: { type: 'string' },
            pronunciation: { type: 'string' },
            fa: { type: 'string' },
            posFa: { type: 'string', description: 'e.g. اسم، فعل، صفت، عبارت' },
            exampleEs: { type: 'string' },
            exampleFa: { type: 'string' },
          },
          required: ['es', 'pronunciation', 'fa', 'posFa', 'exampleEs', 'exampleFa'],
        },
      },
    },
    required: [
      'title',
      'cefrLevel',
      'variety',
      'topic',
      'settingFa',
      'summaryFa',
      'dialogue',
      'idioms',
      'roleplayPromptsFa',
      'flashcards',
    ],
  };

  try {
    const data = await callGeminiJson(systemInstruction, prompt, schema);
    data.variety = variety;
    res.json(data);
  } catch (err) {
    sendApiError(res, err);
  }
});

// --- Route 5: Spanish Verb Conjugation & Grammar Lab ---
const conjugateReqSchema = z.object({
  verb: z.string().trim().min(2).max(60),
  cefrLevel: cefrSchema.default('A2'),
});

app.post('/api/conjugate', async (req: Request, res: Response) => {
  const parsed = conjugateReqSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'لطفاً یک فعل اسپانیایی معتبر (مثلاً hablar، ser، ir) وارد کنید.' });
    return;
  }

  const { verb, cefrLevel } = parsed.data;
  const systemInstruction = `You are a meticulous Spanish (ELE) linguistics professor helping a Persian-speaking teacher explain verb conjugation clearly.
Return exact, verified Spanish conjugations with accurate accent marks (á, é, í, ó, ú, ñ).
Include these 6 essential tenses in order:
1. Presente de Indicativo
2. Pretérito Indefinido
3. Pretérito Imperfecto
4. Futuro Simple
5. Condicional Simple
6. Presente de Subjuntivo
Write all explanations, pitfalls for Persian speakers, and translations in crisp, natural Persian.`;

  const prompt = `فعل اسپانیایی "${verb}" را برای آموزش در سطح ${cefrLevel} به‌صورت کامل و دقیق صرف و تحلیل کن.`;

  const schema = {
    type: 'object',
    properties: {
      infinitive: { type: 'string' },
      meaningFa: { type: 'string' },
      verbGroup: { type: 'string', description: 'e.g. -ar / -er / -ir / reflexivo' },
      regularityFa: { type: 'string', description: 'باقاعده / بی‌قاعده / تغییر ریشه (e→ie)' },
      gerund: { type: 'string' },
      participle: { type: 'string' },
      persianPitfallFa: { type: 'string', description: 'Common mistake Persian speakers make with this verb.' },
      tenses: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            tenseEs: { type: 'string' },
            tenseFa: { type: 'string' },
            isIrregular: { type: 'boolean' },
            noteFa: { type: 'string' },
            forms: {
              type: 'object',
              properties: {
                yo: { type: 'string' },
                tu: { type: 'string' },
                el: { type: 'string' },
                nosotros: { type: 'string' },
                vosotros: { type: 'string' },
                ellos: { type: 'string' },
              },
              required: ['yo', 'tu', 'el', 'nosotros', 'vosotros', 'ellos'],
            },
          },
          required: ['tenseEs', 'tenseFa', 'isIrregular', 'forms'],
        },
      },
      examples: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            es: { type: 'string' },
            fa: { type: 'string' },
            tenseEs: { type: 'string' },
          },
          required: ['es', 'fa', 'tenseEs'],
        },
      },
      relatedExpressions: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            es: { type: 'string' },
            fa: { type: 'string' },
          },
          required: ['es', 'fa'],
        },
      },
    },
    required: [
      'infinitive',
      'meaningFa',
      'verbGroup',
      'regularityFa',
      'gerund',
      'participle',
      'persianPitfallFa',
      'tenses',
      'examples',
      'relatedExpressions',
    ],
  };

  try {
    const data = await callGeminiJson(systemInstruction, prompt, schema);
    res.json(data);
  } catch (err) {
    sendApiError(res, err);
  }
});

// --- Route 6: Term / Course Syllabus Generator ---
const syllabusReqSchema = z.object({
  track: z.string().trim().min(2).max(120),
  cefrLevel: cefrSchema,
  totalSessions: z.number().int().min(4).max(16),
  minutesPerSession: z.number().int().min(30).max(120),
  learnerProfile: z.string().trim().max(300).optional(),
});

app.post('/api/syllabus', async (req: Request, res: Response) => {
  const parsed = syllabusReqSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'اطلاعات ورودی سرفصل دوره کامل یا معتبر نیست.' });
    return;
  }

  const { track, cefrLevel, totalSessions, minutesPerSession, learnerProfile } = parsed.data;

  const systemInstruction = `You are a senior ELE curriculum director designing a coherent, progressive multi-session Spanish course syllabus for a Persian-speaking instructor.
Output ALL Persian titles, descriptions, goals, vocabulary themes, speaking milestones, and homework summaries in clean, natural Persian.
Keep topicEs and grammarFocus concise in Spanish/bilingual form so the teacher can click any session to immediately generate a lesson plan or worksheet.
Return EXACTLY totalSessions sessions numbered 1..totalSessions.`;

  const prompt = `یک سرفصل ترم آموزشی اسپانیایی طراحی کن:
- مسیر / هدف دوره: ${track}
- سطح هدف CEFR: ${cefrLevel}
- تعداد کل جلسات: ${totalSessions}
- مدت هر جلسه: ${minutesPerSession} دقیقه
- ویژگی زبان‌آموزان: ${learnerProfile || 'بزرگسالان فارسی‌زبان'}`;

  const schema = {
    type: 'object',
    properties: {
      title: { type: 'string' },
      track: { type: 'string' },
      cefrLevel: { type: 'string', enum: ['A1', 'A2', 'B1', 'B2', 'C1'] },
      totalSessions: { type: 'integer' },
      minutesPerSession: { type: 'integer' },
      overviewFa: { type: 'string' },
      finalGoalFa: { type: 'string' },
      assessmentPlanFa: { type: 'string' },
      sessions: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            sessionNumber: { type: 'integer' },
            titleFa: { type: 'string' },
            topicEs: { type: 'string' },
            grammarFocus: { type: 'string' },
            vocabularyThemeFa: { type: 'string' },
            speakingMilestoneFa: { type: 'string' },
            homeworkFa: { type: 'string' },
            durationMinutes: { type: 'integer' },
          },
          required: [
            'sessionNumber',
            'titleFa',
            'topicEs',
            'grammarFocus',
            'vocabularyThemeFa',
            'speakingMilestoneFa',
            'homeworkFa',
            'durationMinutes',
          ],
        },
      },
    },
    required: [
      'title',
      'track',
      'cefrLevel',
      'totalSessions',
      'minutesPerSession',
      'overviewFa',
      'finalGoalFa',
      'assessmentPlanFa',
      'sessions',
    ],
  };

  try {
    const data = await callGeminiJson(systemInstruction, prompt, schema);
    res.json(data);
  } catch (err) {
    sendApiError(res, err);
  }
});

// --- Route: CEFR Placement Test Generator ---
const placementTestReqSchema = z.object({
  candidateName: z.string().trim().max(100).optional(),
  questionCount: z.number().int().min(10).max(20).default(15),
  focusArea: z.string().trim().max(120).optional(),
});

app.post('/api/placement-test', async (req: Request, res: Response) => {
  const parsed = placementTestReqSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'اطلاعات ورودی آزمون تعیین سطح معتبر نیست.' });
    return;
  }

  const { candidateName, questionCount, focusArea } = parsed.data;
  const perLevel = Math.max(2, Math.floor(questionCount / 5));

  const systemInstruction = `You are a certified DELE / Instituto Cervantes examiner designing a calibrated CEFR Spanish placement test for Persian-speaking learners.
Generate progressive multiple-choice questions evenly distributed from A1 -> A2 -> B1 -> B2 -> C1 (at least ${perLevel} questions per band, totaling EXACTLY ${questionCount} questions).
Mix grammar, vocabulary, and brief reading comprehension items with 4 unambiguous Spanish options and exactly 1 correct answer (correctIndex 0..3).
Write ALL explanations, summary, and teacher prompts in natural modern Persian (Farsi).
Write ALL Spanish prompts, options, and writing/speaking prompts in accurate Spanish with proper accent marks (á, é, í, ó, ú, ñ, ¿, ¡).`;

  const prompt = `یک آزمون تعیین سطح دقیق اسپانیایی (A1 تا C1) طراحی کن:
- تعداد کل سؤال‌ها: دقیقاً ${questionCount} سؤال چهارگزینه‌ای (به‌صورت متوازن در هر ۵ سطح A1 تا C1)
- نام متقاضی: ${candidateName || 'زبان‌آموز جدید'}
- تمرکز ویژه (اختیاری): ${focusArea || 'ارزیابی عمومی گرامر، واژگان و درک مطلب'}
همچنین یک تمرین کوتاه نوشتاری و یک سؤال مکالمه برای تأیید نهایی مدرس قرار بده.`;

  const schema = {
    type: 'object',
    properties: {
      title: { type: 'string' },
      summaryFa: { type: 'string' },
      questions: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            number: { type: 'integer' },
            level: { type: 'string', enum: ['A1', 'A2', 'B1', 'B2', 'C1'] },
            skill: { type: 'string', enum: ['گرامر', 'واژگان', 'درک مطلب'] },
            promptEs: { type: 'string' },
            options: { type: 'array', items: { type: 'string' } },
            correctIndex: { type: 'integer' },
            explanationFa: { type: 'string' },
          },
          required: ['number', 'level', 'skill', 'promptEs', 'options', 'correctIndex', 'explanationFa'],
        },
      },
      writingPromptEs: { type: 'string' },
      writingPromptFa: { type: 'string' },
      speakingPromptEs: { type: 'string' },
      speakingPromptFa: { type: 'string' },
    },
    required: [
      'title',
      'summaryFa',
      'questions',
      'writingPromptEs',
      'writingPromptFa',
      'speakingPromptEs',
      'speakingPromptFa',
    ],
  };

  try {
    const data = await callGeminiJson(systemInstruction, prompt, schema);
    res.json({
      ...data,
      candidateName: candidateName || undefined,
    });
  } catch (err) {
    sendApiError(res, err);
  }
});

// --- Route: Smart Reading & Graded Article Simplifier ---
const readingStudioReqSchema = z.object({
  mode: z.enum(['generate', 'adapt']).default('generate'),
  topicOrText: z.string().trim().min(3).max(5000),
  cefrLevel: cefrSchema,
  variety: varietySchema,
  questionCount: z.number().int().min(3).max(8).default(5),
  wordTarget: z.number().int().min(80).max(450).default(180),
});

app.post('/api/reading-studio', async (req: Request, res: Response) => {
  const parsed = readingStudioReqSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'متن یا موضوع ورودی برای بخش درک مطلب معتبر نیست.' });
    return;
  }

  const { mode, topicOrText, cefrLevel, variety, questionCount, wordTarget } = parsed.data;
  const varietyLabel = variety === 'es-MX' ? 'Latin American Spanish (es-MX)' : 'Peninsular Spanish (es-ES)';

  const systemInstruction = `You are an expert ELE reading specialist helping a Persian-speaking Spanish teacher prepare authentic graded readers.
Write ALL Spanish content strictly tailored to CEFR level ${cefrLevel} using ${varietyLabel}, with proper Spanish punctuation and accents (á, é, í, ó, ú, ñ, ¿, ¡).
Write ALL translations, glossary meanings, grammar notes, summaries, question explanations, and discussion prompts in crisp, natural modern Persian (Farsi).
For "adapt" mode, faithfully preserve the core facts and meaning of the teacher's pasted text while rewriting vocabulary and sentence structures cleanly to match CEFR ${cefrLevel}.
Include 4 options per comprehension question with exactly 1 correct option (correctIndex 0..3).`;

  const prompt =
    mode === 'adapt'
      ? `متن اسپانیایی زیر را برای سطح ${cefrLevel} بازنویسی و هم‌سطح‌سازی کن (معنی اصلی حفظ شود و واژگان و گرامر متناسب با ${cefrLevel} شود).
متن اصلی:
"""
${topicOrText}
"""
خروجی شامل واژه‌نامه کلیدی با معنی فارسی، نکات گرامری دیده‌شده در متن، دقیقاً ${questionCount} سؤال درک مطلب چهارگزینه‌ای و ۳ سؤال بحث کلاسی باشد.`
      : `یک متن جذاب، واقعی و فرهنگی به زبان اسپانیایی در سطح ${cefrLevel} با حدود ${wordTarget} کلمه بنویس:
- موضوع: ${topicOrText}
- لهجه: ${variety === 'es-MX' ? 'آمریکای لاتین' : 'اسپانیا'}
خروجی شامل واژه‌نامه کلیدی با معنی فارسی، نکات گرامری کاربردی متن، دقیقاً ${questionCount} سؤال درک مطلب چهارگزینه‌ای و ۳ سؤال بحث کلاسی باشد.`;

  const schema = {
    type: 'object',
    properties: {
      titleEs: { type: 'string' },
      titleFa: { type: 'string' },
      cefrLevel: { type: 'string', enum: ['A1', 'A2', 'B1', 'B2', 'C1'] },
      estimatedMinutes: { type: 'integer' },
      wordCount: { type: 'integer' },
      summaryFa: { type: 'string' },
      adaptedTextEs: { type: 'string' },
      glossary: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            es: { type: 'string' },
            fa: { type: 'string' },
            posFa: { type: 'string' },
          },
          required: ['es', 'fa', 'posFa'],
        },
      },
      grammarHighlightsFa: { type: 'array', items: { type: 'string' } },
      comprehensionQuestions: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            number: { type: 'integer' },
            questionEs: { type: 'string' },
            options: { type: 'array', items: { type: 'string' } },
            correctIndex: { type: 'integer' },
            explanationFa: { type: 'string' },
          },
          required: ['number', 'questionEs', 'options', 'correctIndex', 'explanationFa'],
        },
      },
      discussionPromptsFa: { type: 'array', items: { type: 'string' } },
    },
    required: [
      'titleEs',
      'titleFa',
      'cefrLevel',
      'estimatedMinutes',
      'wordCount',
      'summaryFa',
      'adaptedTextEs',
      'glossary',
      'grammarHighlightsFa',
      'comprehensionQuestions',
      'discussionPromptsFa',
    ],
  };

  try {
    const data = await callGeminiJson(systemInstruction, prompt, schema);
    res.json({
      ...data,
      variety,
      mode,
    });
  } catch (err) {
    sendApiError(res, err);
  }
});

// --- Outbound / Status Sync Routes with "Daftar Kelas" (authenticated teacher only) ---
const outboundSyncReqSchema = z.object({
  students: z
    .array(
      z.object({
        id: z.string().max(128),
        name: z.string().min(1).max(100),
        cefrLevel: cefrSchema,
        goal: z.string().max(240).optional(),
        notes: z.string().max(1000).optional(),
        createdAt: z.string().optional(),
        updatedAt: z.string().optional(),
      })
    )
    .max(200)
    .default([]),
  materials: z
    .array(
      z.object({
        id: z.string().max(128),
        kind: z.enum(['lesson_plan', 'worksheet', 'dialogue_deck', 'grading']),
        title: z.string().min(1).max(160),
        cefrLevel: cefrSchema,
        topic: z.string().max(200).optional(),
        summary: z.string().max(600).optional(),
        studentId: z.string().max(128).optional(),
        studentName: z.string().max(100).optional(),
        score: z.number().min(0).max(100).optional(),
        content: z.record(z.string(), z.unknown()).optional(),
        createdAt: z.string().optional(),
        updatedAt: z.string().optional(),
      })
    )
    .max(200)
    .default([]),
});

app.get('/api/sync/status', requireFirebaseUser, async (req: Request, res: Response) => {
  const baseUrlCheck = getValidatedDkBaseUrl();
  const secretConfigured = Boolean(getDkSecret());
  let baseUrlHost: string | null = null;
  if (baseUrlCheck.url) {
    try {
      baseUrlHost = new URL(baseUrlCheck.url).host;
    } catch {
      baseUrlHost = null;
    }
  }

  let peerStatus: { reachable: boolean; httpStatus?: number; error?: string } | null = null;
  if (req.query.checkPeer === '1' && baseUrlCheck.url) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      const pingResp = await fetch(`${baseUrlCheck.url}/api/ping`, {
        method: 'GET',
        signal: controller.signal,
      });
      clearTimeout(timeout);
      peerStatus = { reachable: pingResp.ok, httpStatus: pingResp.status };
    } catch {
      peerStatus = { reachable: false, error: 'ارتباط با سرور دفتر کلاس برقرار نشد.' };
    }
  }

  res.json({
    configured: Boolean(baseUrlCheck.url && secretConfigured),
    baseUrlConfigured: Boolean(baseUrlCheck.url),
    baseUrlIssue: baseUrlCheck.reason || null,
    baseUrlHost,
    secretConfigured,
    lastOutboundAt: syncState.lastOutboundAt,
    lastOutboundOk: syncState.lastOutboundOk,
    lastOutboundStatus: syncState.lastOutboundStatus,
    lastOutboundCounts: syncState.lastOutboundCounts,
    lastInboundAt: syncState.lastInboundAt,
    lastInboundFrom: syncState.lastInboundFrom,
    lastInboundFp: syncState.lastInboundFp,
    inboundStudentsCount: syncState.inboundStudents.length,
    peerStatus,
  });
});

app.get('/api/sync/inbox', requireFirebaseUser, (_req: Request, res: Response) => {
  res.json({
    students: syncState.inboundStudents,
    lastInboundAt: syncState.lastInboundAt,
    lastInboundFrom: syncState.lastInboundFrom,
  });
});

app.post('/api/sync/inbox/clear', requireFirebaseUser, (_req: Request, res: Response) => {
  syncState.inboundStudents = [];
  res.json({ ok: true });
});

app.post('/api/sync/send', requireFirebaseUser, async (req: Request, res: Response) => {
  const baseUrlCheck = getValidatedDkBaseUrl();
  const secret = getDkSecret();
  if (!baseUrlCheck.url || !secret) {
    res.status(400).json({
      error:
        'تنظیمات اتصال به «دفتر کلاس» کامل نیست. لطفاً DK_BASE_URL و DK_SYNC_SECRET را در بخش Settings > Secrets مقداردهی کنید.',
    });
    return;
  }

  const parsed = outboundSyncReqSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'ساختار داده‌های ارسالی برای همگام‌سازی معتبر نیست.' });
    return;
  }

  const nowIso = new Date().toISOString();
  const { students, materials } = parsed.data;

  // Map Taller Español entities to Daftar Kelas v15 sync payload
  const dkStudents = students.map((s) => ({
    id: s.id,
    name: s.name,
    level: s.cefrLevel,
    status: 'active',
    xp: 0,
    archived: false,
    email: null,
    parentEmail: null,
    notes: s.notes || '',
    createdAt: s.createdAt || nowIso,
    updatedAt: s.updatedAt || nowIso,
  }));

  const dkGrades = materials
    .filter((m) => m.kind === 'grading')
    .map((m) => ({
      id: `grd_${m.id}`,
      studentId: m.studentId || '',
      title: m.title,
      score: typeof m.score === 'number' ? m.score : 0,
      maxScore: 100,
      note:
        typeof m.content?.studentFeedbackFa === 'string'
          ? m.content.studentFeedbackFa.slice(0, 1200)
          : m.summary || '',
      createdAt: m.createdAt || nowIso,
      updatedAt: m.updatedAt || nowIso,
    }));

  const dkTasks = materials
    .filter((m) => m.kind === 'grading')
    .map((m) => ({
      id: `tsk_${m.id}`,
      studentId: m.studentId || '',
      title: m.title,
      status: 'checked',
      note: m.summary || '',
      createdAt: m.createdAt || nowIso,
      updatedAt: m.updatedAt || nowIso,
    }));

  const dkSessions = materials
    .filter((m) => m.kind === 'lesson_plan')
    .map((m) => ({
      id: `ses_${m.id}`,
      date: (m.createdAt || nowIso).slice(0, 10),
      topics: `${m.title} (${m.cefrLevel})`,
      notes: m.summary || '',
      status: 'planned',
      createdAt: m.createdAt || nowIso,
      updatedAt: m.updatedAt || nowIso,
    }));

  const dkHandouts = materials
    .filter((m) => m.kind === 'worksheet' || m.kind === 'dialogue_deck')
    .map((m) => ({
      id: `hnd_${m.id}`,
      title: m.title,
      level: m.cefrLevel,
      topic: m.topic || '',
      summary: m.summary || '',
      content: m.content || {},
      createdAt: m.createdAt || nowIso,
      updatedAt: m.updatedAt || nowIso,
    }));

  const basePayload: Record<string, unknown> = {
    v: 15,
    from: 'taller-espanol',
    fromId: 'taller_espanol_studio',
    students: dkStudents,
    tasks: dkTasks,
    grades: dkGrades,
    sessions: dkSessions,
    handouts: dkHandouts,
    tombs: [],
  };
  const fp = computeFingerprint(basePayload);
  const fullPayload = { ...basePayload, fp };
  const rawBody = JSON.stringify(fullPayload);

  const { timestamp, nonce, signature } = signSyncBody(secret, rawBody);
  const counts = {
    students: dkStudents.length,
    grades: dkGrades.length,
    tasks: dkTasks.length,
    sessions: dkSessions.length,
    handouts: dkHandouts.length,
  };

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    const resp = await fetch(`${baseUrlCheck.url}/api/sync/push`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-sync-timestamp': timestamp,
        'x-sync-nonce': nonce,
        'x-sync-signature': signature,
      },
      body: rawBody,
      signal: controller.signal,
    });
    clearTimeout(timeout);

    const text = await resp.text();
    let parsedResp: Record<string, unknown> = {};
    try {
      parsedResp = JSON.parse(text) as Record<string, unknown>;
    } catch {
      parsedResp = {};
    }

    syncState.lastOutboundAt = nowIso;
    syncState.lastOutboundOk = resp.ok;
    syncState.lastOutboundStatus = `${resp.status}`;
    syncState.lastOutboundCounts = counts;

    if (!resp.ok) {
      const errDetail =
        typeof parsedResp.error === 'string' ? parsedResp.error : `HTTP ${resp.status}`;
      res.status(502).json({
        ok: false,
        httpStatus: resp.status,
        error: `ارسال به «دفتر کلاس» ناموفق بود (${errDetail}). مطمئن شوید DK_SYNC_SECRET دو طرف دقیقاً یکسان است.`,
      });
      return;
    }

    res.json({
      ok: true,
      httpStatus: resp.status,
      counts,
      fingerprint: fp,
      sentAt: nowIso,
      peerResponse: parsedResp,
    });
  } catch (err) {
    syncState.lastOutboundAt = nowIso;
    syncState.lastOutboundOk = false;
    syncState.lastOutboundStatus = 'network-error';
    console.error('Daftar Kelas outbound sync failed:', err);
    res.status(502).json({
      ok: false,
      error: 'اتصال شبکه به آدرس «دفتر کلاس» برقرار نشد. آدرس DK_BASE_URL را بررسی کنید.',
    });
  }
});

// --- Cloud SQL Document Archive & Activity Log CRUD Routes ---
app.get('/api/docs', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const dbUser = await getOrCreateUser({
      uid: req.user!.uid,
      email: req.user!.email,
      displayName: req.user!.name,
    });
    const documents = await listDocumentAnalyses(dbUser.id);
    res.json({ documents });
  } catch (err) {
    console.error('GET /api/docs error:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'دریافت فهرست فایل‌ها ناموفق بود.' });
  }
});

app.get('/api/docs/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'شناسه فایل نامعتبر است.' });
    return;
  }
  try {
    const dbUser = await getOrCreateUser({
      uid: req.user!.uid,
      email: req.user!.email,
      displayName: req.user!.name,
    });
    const doc = await getDocumentAnalysisWithQuestions(dbUser.id, id);
    if (!doc) {
      res.status(404).json({ error: 'فایل موردنظر یافت نشد.' });
      return;
    }
    res.json({ document: doc });
  } catch (err) {
    console.error('GET /api/docs/:id error:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'دریافت جزئیات فایل ناموفق بود.' });
  }
});

app.delete('/api/docs/:id', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'شناسه فایل نامعتبر است.' });
    return;
  }
  try {
    const dbUser = await getOrCreateUser({
      uid: req.user!.uid,
      email: req.user!.email,
      displayName: req.user!.name,
    });
    const existing = await getDocumentAnalysisWithQuestions(dbUser.id, id);
    if (!existing) {
      res.status(404).json({ error: 'فایل موردنظر یافت نشد.' });
      return;
    }
    const ok = await deleteDocumentAnalysis(dbUser.id, id);
    if (!ok) {
      res.status(404).json({ error: 'فایل موردنظر یافت نشد.' });
      return;
    }
    await addActivityLog({
      userId: dbUser.id,
      entityType: 'document',
      entityId: String(id),
      entityName: existing.title,
      action: 'حذف فایل',
      details: existing.filename,
    });
    res.json({ ok: true });
  } catch (err) {
    console.error('DELETE /api/docs/:id error:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'حذف فایل ناموفق بود.' });
  }
});

const activityLogReqSchema = z.object({
  entityType: z.string().trim().min(1).max(40),
  entityId: z.string().trim().min(1).max(128),
  entityName: z.string().trim().min(1).max(160),
  action: z.string().trim().min(1).max(80),
  details: z.string().trim().max(500).optional(),
});

app.get('/api/activity-logs', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  try {
    const dbUser = await getOrCreateUser({
      uid: req.user!.uid,
      email: req.user!.email,
      displayName: req.user!.name,
    });
    const logs = await listActivityLogs(dbUser.id);
    res.json({ logs });
  } catch (err) {
    console.error('GET /api/activity-logs error:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'دریافت گزارش فعالیت‌ها ناموفق بود.' });
  }
});

app.post('/api/activity-logs', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
  const parsed = activityLogReqSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'اطلاعات رویداد نامعتبر است.' });
    return;
  }
  try {
    const dbUser = await getOrCreateUser({
      uid: req.user!.uid,
      email: req.user!.email,
      displayName: req.user!.name,
    });
    const log = await addActivityLog({ userId: dbUser.id, ...parsed.data });
    res.status(201).json({ log });
  } catch (err) {
    console.error('POST /api/activity-logs error:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'ثبت رویداد ناموفق بود.' });
  }
});

// --- Serve Vite in dev / dist in production ---
async function start() {
  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, '.');
    const clientDist = path.resolve(__dirname, '../dist');
    const serveDir = path.basename(distPath) === 'dist' ? distPath : clientDist;
    app.use(express.static(serveDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(serveDir, 'index.html'));
    });
  } else {
    const noopViteClient = `
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  }
  style.textContent = content;
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url) {
  return url;
}
export class ErrorOverlay extends HTMLElement {}
`;
    app.get('/@vite/client', (_req, res) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.send(noopViteClient);
    });
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Taller Español server listening on http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
