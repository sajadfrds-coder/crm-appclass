import { authFetch } from './firebase';

export interface ExtractedTableData {
  headers: string[];
  rows: string[][];
}

export interface ExtractedVocabItem {
  spanish: string;
  persian: string;
  note?: string;
}

export interface DocumentQuestionItem {
  id: number;
  question: string;
  answer: string;
  createdAt: string;
}

export interface DocumentAnalysisSummary {
  id: number;
  filename: string;
  mimeType: string;
  fileSize: number;
  title: string;
  documentType: string;
  cefrEstimate: string;
  summaryFa: string;
  keyPoints: string[];
  extractedData: ExtractedTableData | null;
  vocabulary: ExtractedVocabItem[];
  tags: string[];
  createdAt: string;
}

export interface DocumentAnalysisDetail extends DocumentAnalysisSummary {
  extractedTextExcerpt: string;
  questions: DocumentQuestionItem[];
}

export interface ActivityLogItem {
  id: number;
  entityType: string;
  entityId: string;
  entityName: string;
  action: string;
  details: string;
  createdAt: string;
}

export const SUPPORTED_DOC_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

export const SUPPORTED_DOC_MIMES = new Set(Object.values(SUPPORTED_DOC_TYPES));

export function resolveSupportedMime(file: File): string | null {
  if (SUPPORTED_DOC_MIMES.has(file.type)) return file.type;
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  return SUPPORTED_DOC_TYPES[ext] || null;
}

export async function analyzeUploadedDocument(payload: {
  filename: string;
  mimeType: string;
  fileSize: number;
  base64Data: string;
  focusPrompt?: string;
}): Promise<DocumentAnalysisDetail> {
  const resp = await authFetch('/api/analyze-doc', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    document?: DocumentAnalysisDetail;
    error?: string;
  };
  if (!resp.ok || !data.document) {
    throw new Error(data.error || 'تحلیل فایل ناموفق بود.');
  }
  return data.document;
}

export async function fetchDocuments(): Promise<DocumentAnalysisSummary[]> {
  const resp = await authFetch('/api/docs', { method: 'GET' });
  const data = (await resp.json().catch(() => ({}))) as {
    documents?: DocumentAnalysisSummary[];
    error?: string;
  };
  if (!resp.ok) {
    throw new Error(data.error || 'دریافت فهرست فایل‌ها ناموفق بود.');
  }
  return data.documents || [];
}

export async function fetchDocumentDetail(id: number): Promise<DocumentAnalysisDetail> {
  const resp = await authFetch(`/api/docs/${id}`, { method: 'GET' });
  const data = (await resp.json().catch(() => ({}))) as {
    document?: DocumentAnalysisDetail;
    error?: string;
  };
  if (!resp.ok || !data.document) {
    throw new Error(data.error || 'دریافت جزئیات فایل ناموفق بود.');
  }
  return data.document;
}

export async function askDocumentQuestion(payload: {
  analysisId: number;
  question: string;
  base64Data?: string;
  mimeType?: string;
}): Promise<DocumentQuestionItem> {
  const resp = await authFetch('/api/analyze-doc/ask', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    item?: DocumentQuestionItem;
    error?: string;
  };
  if (!resp.ok || !data.item) {
    throw new Error(data.error || 'پاسخ‌گویی به پرسش ناموفق بود.');
  }
  return data.item;
}

export async function removeDocument(id: number): Promise<void> {
  const resp = await authFetch(`/api/docs/${id}`, { method: 'DELETE' });
  const data = (await resp.json().catch(() => ({}))) as { error?: string };
  if (!resp.ok) {
    throw new Error(data.error || 'حذف فایل ناموفق بود.');
  }
}

export async function fetchActivityLogs(): Promise<ActivityLogItem[]> {
  const resp = await authFetch('/api/activity-logs', { method: 'GET' });
  const data = (await resp.json().catch(() => ({}))) as {
    logs?: ActivityLogItem[];
    error?: string;
  };
  if (!resp.ok) {
    throw new Error(data.error || 'دریافت تاریخچه فعالیت‌ها ناموفق بود.');
  }
  return data.logs || [];
}

export async function logActivity(payload: {
  entityType: string;
  entityId: string;
  entityName: string;
  action: string;
  details?: string;
}): Promise<void> {
  try {
    await authFetch('/api/activity-logs', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  } catch {
    // Non-blocking audit trail helper
  }
}
