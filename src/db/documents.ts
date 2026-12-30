import { and, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  activityLogs,
  documentAnalyses,
  documentQuestions,
  users,
  type ExtractedTableData,
  type ExtractedVocabItem,
} from './schema.ts';

export async function getOrCreateUser(params: {
  uid: string;
  email?: string;
  displayName?: string;
}) {
  try {
    const [row] = await db
      .insert(users)
      .values({
        uid: params.uid,
        email: params.email ?? null,
        displayName: params.displayName ?? null,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: params.email ?? null,
          displayName: params.displayName ?? null,
          updatedAt: new Date(),
        },
      })
      .returning();
    return row;
  } catch (error) {
    console.error('getOrCreateUser failed:', error);
    throw new Error('خطا در همگام‌سازی حساب کاربری با پایگاه داده.', { cause: error });
  }
}

export interface CreateDocumentAnalysisInput {
  userId: number;
  filename: string;
  mimeType: string;
  fileSize: number;
  title: string;
  documentType: string;
  cefrEstimate: string;
  summaryFa: string;
  keyPoints: string[];
  extractedData?: ExtractedTableData | null;
  vocabulary: ExtractedVocabItem[];
  extractedTextExcerpt: string;
  tags: string[];
}

export async function createDocumentAnalysis(input: CreateDocumentAnalysisInput) {
  try {
    const [created] = await db
      .insert(documentAnalyses)
      .values({
        userId: input.userId,
        filename: input.filename.slice(0, 240),
        mimeType: input.mimeType.slice(0, 140),
        fileSize: Math.max(0, Math.round(input.fileSize)),
        title: input.title.slice(0, 200),
        documentType: input.documentType.slice(0, 80),
        cefrEstimate: input.cefrEstimate.slice(0, 12),
        summaryFa: input.summaryFa,
        keyPoints: input.keyPoints.slice(0, 30),
        extractedData: input.extractedData ?? null,
        vocabulary: input.vocabulary.slice(0, 50),
        extractedTextExcerpt: input.extractedTextExcerpt.slice(0, 16000),
        tags: input.tags.slice(0, 12),
      })
      .returning();
    return created;
  } catch (error) {
    console.error('createDocumentAnalysis failed:', error);
    throw new Error('ذخیره نتیجه تحلیل فایل با خطا مواجه شد.', { cause: error });
  }
}

export async function listDocumentAnalyses(userId: number, limit = 40) {
  try {
    return await db
      .select({
        id: documentAnalyses.id,
        filename: documentAnalyses.filename,
        mimeType: documentAnalyses.mimeType,
        fileSize: documentAnalyses.fileSize,
        title: documentAnalyses.title,
        documentType: documentAnalyses.documentType,
        cefrEstimate: documentAnalyses.cefrEstimate,
        summaryFa: documentAnalyses.summaryFa,
        keyPoints: documentAnalyses.keyPoints,
        extractedData: documentAnalyses.extractedData,
        vocabulary: documentAnalyses.vocabulary,
        tags: documentAnalyses.tags,
        createdAt: documentAnalyses.createdAt,
      })
      .from(documentAnalyses)
      .where(eq(documentAnalyses.userId, userId))
      .orderBy(desc(documentAnalyses.createdAt))
      .limit(Math.min(Math.max(limit, 1), 100));
  } catch (error) {
    console.error('listDocumentAnalyses failed:', error);
    throw new Error('دریافت فهرست فایل‌های تحلیل‌شده ناموفق بود.', { cause: error });
  }
}

export async function getDocumentAnalysisWithQuestions(userId: number, analysisId: number) {
  try {
    const [doc] = await db
      .select()
      .from(documentAnalyses)
      .where(and(eq(documentAnalyses.id, analysisId), eq(documentAnalyses.userId, userId)));

    if (!doc) return null;

    const questions = await db
      .select({
        id: documentQuestions.id,
        question: documentQuestions.question,
        answer: documentQuestions.answer,
        createdAt: documentQuestions.createdAt,
      })
      .from(documentQuestions)
      .where(
        and(eq(documentQuestions.analysisId, analysisId), eq(documentQuestions.userId, userId))
      )
      .orderBy(documentQuestions.createdAt);

    return { ...doc, questions };
  } catch (error) {
    console.error('getDocumentAnalysisWithQuestions failed:', error);
    throw new Error('دریافت جزئیات فایل با خطا مواجه شد.', { cause: error });
  }
}

export async function addDocumentQuestion(params: {
  userId: number;
  analysisId: number;
  question: string;
  answer: string;
}) {
  try {
    const [owned] = await db
      .select({ id: documentAnalyses.id })
      .from(documentAnalyses)
      .where(and(eq(documentAnalyses.id, params.analysisId), eq(documentAnalyses.userId, params.userId)));

    if (!owned) return null;

    const [created] = await db
      .insert(documentQuestions)
      .values({
        analysisId: params.analysisId,
        userId: params.userId,
        question: params.question.slice(0, 1200),
        answer: params.answer,
      })
      .returning();
    return created;
  } catch (error) {
    console.error('addDocumentQuestion failed:', error);
    throw new Error('ثبت پرسش و پاسخ با خطا مواجه شد.', { cause: error });
  }
}

export async function deleteDocumentAnalysis(userId: number, analysisId: number) {
  try {
    const deleted = await db
      .delete(documentAnalyses)
      .where(and(eq(documentAnalyses.id, analysisId), eq(documentAnalyses.userId, userId)))
      .returning({ id: documentAnalyses.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('deleteDocumentAnalysis failed:', error);
    throw new Error('حذف فایل تحلیل‌شده ناموفق بود.', { cause: error });
  }
}

export async function addActivityLog(params: {
  userId: number;
  entityType: string;
  entityId: string;
  entityName: string;
  action: string;
  details?: string;
}) {
  try {
    const [created] = await db
      .insert(activityLogs)
      .values({
        userId: params.userId,
        entityType: params.entityType.slice(0, 40),
        entityId: params.entityId.slice(0, 128),
        entityName: params.entityName.slice(0, 160),
        action: params.action.slice(0, 80),
        details: (params.details || '').slice(0, 500),
      })
      .returning();
    return created;
  } catch (error) {
    console.error('addActivityLog failed:', error);
    throw new Error('ثبت رویداد با خطا مواجه شد.', { cause: error });
  }
}

export async function listActivityLogs(userId: number, limit = 30) {
  try {
    return await db
      .select({
        id: activityLogs.id,
        entityType: activityLogs.entityType,
        entityId: activityLogs.entityId,
        entityName: activityLogs.entityName,
        action: activityLogs.action,
        details: activityLogs.details,
        createdAt: activityLogs.createdAt,
      })
      .from(activityLogs)
      .where(eq(activityLogs.userId, userId))
      .orderBy(desc(activityLogs.createdAt))
      .limit(Math.min(Math.max(limit, 1), 100));
  } catch (error) {
    console.error('listActivityLogs failed:', error);
    throw new Error('دریافت گزارش فعالیت‌ها ناموفق بود.', { cause: error });
  }
}
