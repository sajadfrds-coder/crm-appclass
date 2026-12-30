import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  Download,
  FileSearch,
  FileSpreadsheet,
  FileText,
  FileUp,
  Loader2,
  MessageSquare,
  Paperclip,
  Presentation,
  Printer,
  Search,
  Send,
  Trash2,
  Volume2,
} from 'lucide-react';
import {
  analyzeUploadedDocument,
  askDocumentQuestion,
  fetchDocumentDetail,
  fetchDocuments,
  removeDocument,
  resolveSupportedMime,
  type DocumentAnalysisDetail,
  type DocumentAnalysisSummary,
} from '../lib/docsClient';
import { copyToClipboard, downloadTextFile, formatPersianDate } from '../lib/formatters';
import { speakSpanish } from '../lib/speech';
import type { CefrLevel, ToolPrefill } from '../types';

const MAX_FILE_BYTES = 12 * 1024 * 1024;
const VALID_CEFR: CefrLevel[] = ['A1', 'A2', 'B1', 'B2', 'C1'];

type FileFilter = 'all' | 'PDF' | 'DOCX' | 'XLSX' | 'PPTX';

const QUICK_QUESTIONS = [
  '۵ سوال امتحانی از این فایل طراحی کن',
  'نکات گرامری کلیدی این فایل را خلاصه کن',
  'یک پیام کوتاه برای ارسال خلاصه این فایل به شاگرد بنویس',
  'مهم‌ترین تاریخ‌ها، اعداد یا اسامی فایل چیست؟',
];

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getFileIcon(mimeType: string) {
  if (mimeType.includes('spreadsheetml')) return FileSpreadsheet;
  if (mimeType.includes('presentationml')) return Presentation;
  return FileText;
}

function getFileBadge(mimeType: string): Exclude<FileFilter, 'all'> | 'DOC' {
  if (mimeType === 'application/pdf') return 'PDF';
  if (mimeType.includes('wordprocessingml')) return 'DOCX';
  if (mimeType.includes('spreadsheetml')) return 'XLSX';
  if (mimeType.includes('presentationml')) return 'PPTX';
  return 'DOC';
}

function csvCell(value: string): string {
  const safe = String(value ?? '').replace(/"/g, '""');
  return `"${safe}"`;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error('خواندن فایل در مرورگر ناموفق بود.'));
    reader.readAsDataURL(file);
  });
}

function formatElapsed(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

interface DocAnalyzerToolProps {
  initialDocId?: number | null;
  onLaunchLesson: (prefill: ToolPrefill) => void;
  onLaunchWorksheet: (prefill: ToolPrefill) => void;
  onDocsChanged?: (docs: DocumentAnalysisSummary[]) => void;
}

export function DocAnalyzerTool({
  initialDocId,
  onLaunchLesson,
  onLaunchWorksheet,
  onDocsChanged,
}: DocAnalyzerToolProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const reattachInputRef = useRef<HTMLInputElement | null>(null);
  const onDocsChangedRef = useRef(onDocsChanged);
  onDocsChangedRef.current = onDocsChanged;

  const [docs, setDocs] = useState<DocumentAnalysisSummary[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [selectedDoc, setSelectedDoc] = useState<DocumentAnalysisDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [fileFilter, setFileFilter] = useState<FileFilter>('all');

  const [dragActive, setDragActive] = useState(false);
  const [pendingFile, setPendingFile] = useState<{
    file: File;
    mimeType: string;
    base64: string;
  } | null>(null);
  const [focusPrompt, setFocusPrompt] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);

  const [inMemoryFiles, setInMemoryFiles] = useState<
    Record<number, { base64: string; mimeType: string }>
  >({});

  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [copiedVocab, setCopiedVocab] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);

  useEffect(() => {
    if (!analyzing) {
      setElapsedSec(0);
      return;
    }
    const id = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [analyzing]);

  const loadHistory = useCallback(async () => {
    setLoadingList(true);
    setListError(null);
    try {
      const rows = await fetchDocuments();
      setDocs(rows);
      onDocsChangedRef.current?.(rows);
    } catch (err) {
      setListError(err instanceof Error ? err.message : 'دریافت فهرست فایل‌ها ناموفق بود.');
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const handleOpenDoc = useCallback(async (id: number) => {
    setError(null);
    setNotice(null);
    setConfirmDeleteId(null);
    setLoadingDetail(true);
    try {
      const detail = await fetchDocumentDetail(id);
      setSelectedDoc(detail);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'دریافت جزئیات فایل ناموفق بود.');
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    if (initialDocId && initialDocId > 0) {
      handleOpenDoc(initialDocId);
    }
  }, [initialDocId, handleOpenDoc]);

  const filteredDocs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return docs.filter((item) => {
      if (fileFilter !== 'all' && getFileBadge(item.mimeType) !== fileFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.filename.toLowerCase().includes(q) ||
        item.documentType.toLowerCase().includes(q) ||
        item.summaryFa.toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [docs, searchQuery, fileFilter]);

  const acceptFile = async (file: File) => {
    setError(null);
    setNotice(null);
    const mimeType = resolveSupportedMime(file);
    if (!mimeType) {
      setError(
        'فرمت فایل پشتیبانی نمی‌شود. لطفاً فایل PDF، Word (.docx)، Excel (.xlsx) یا PowerPoint (.pptx) انتخاب کنید.'
      );
      return;
    }
    if (file.size === 0) {
      setError('فایل انتخاب‌شده خالی است.');
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setError('حجم فایل بیش از حد مجاز است (حداکثر ۱۲ مگابایت).');
      return;
    }
    try {
      const base64 = await fileToBase64(file);
      setPendingFile({ file, mimeType, base64 });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خواندن فایل ناموفق بود.');
    }
  };

  const handleReattachFile = async (file: File) => {
    if (!selectedDoc) return;
    setError(null);
    const mimeType = resolveSupportedMime(file);
    if (!mimeType) {
      setError('فرمت فایل پیوست‌شده مجاز نیست.');
      return;
    }
    if (file.size === 0 || file.size > MAX_FILE_BYTES) {
      setError('حجم فایل باید بین ۱ بایت و ۱۲ مگابایت باشد.');
      return;
    }
    try {
      const base64 = await fileToBase64(file);
      setInMemoryFiles((prev) => ({
        ...prev,
        [selectedDoc.id]: { base64, mimeType },
      }));
      setNotice(`فایل «${file.name}» برای پرسش‌وپاسخ دقیق روی متن کامل پیوست شد.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'پیوست کردن فایل ناموفق بود.');
    }
  };

  const handleAnalyze = async () => {
    if (!pendingFile) return;
    setAnalyzing(true);
    setError(null);
    setNotice(null);
    try {
      const detail = await analyzeUploadedDocument({
        filename: pendingFile.file.name,
        mimeType: pendingFile.mimeType,
        fileSize: pendingFile.file.size,
        base64Data: pendingFile.base64,
        focusPrompt: focusPrompt.trim() || undefined,
      });

      setInMemoryFiles((prev) => ({
        ...prev,
        [detail.id]: { base64: pendingFile.base64, mimeType: pendingFile.mimeType },
      }));
      setSelectedDoc(detail);
      const summaryItem: DocumentAnalysisSummary = {
        id: detail.id,
        filename: detail.filename,
        mimeType: detail.mimeType,
        fileSize: detail.fileSize,
        title: detail.title,
        documentType: detail.documentType,
        cefrEstimate: detail.cefrEstimate,
        summaryFa: detail.summaryFa,
        keyPoints: detail.keyPoints,
        extractedData: detail.extractedData,
        vocabulary: detail.vocabulary,
        tags: detail.tags,
        createdAt: detail.createdAt,
      };
      const nextDocs = [summaryItem, ...docs.filter((d) => d.id !== detail.id)];
      setDocs(nextDocs);
      onDocsChangedRef.current?.(nextDocs);
      setPendingFile(null);
      setFocusPrompt('');
      setNotice('فایل با موفقیت تحلیل و در آرشیو ذخیره شد.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تحلیل فایل با خطا مواجه شد.');
    } finally {
      setAnalyzing(false);
    }
  };

  const submitQuestion = async (rawQuestion: string) => {
    if (!selectedDoc || !rawQuestion.trim()) return;
    const qText = rawQuestion.trim();
    setAsking(true);
    setError(null);
    try {
      const cached = inMemoryFiles[selectedDoc.id];
      const item = await askDocumentQuestion({
        analysisId: selectedDoc.id,
        question: qText,
        base64Data: cached?.base64,
        mimeType: cached?.mimeType,
      });
      setSelectedDoc((prev) =>
        prev && prev.id === selectedDoc.id
          ? { ...prev, questions: [...prev.questions, item] }
          : prev
      );
      setQuestion('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'پاسخ‌گویی به پرسش ناموفق بود.');
    } finally {
      setAsking(false);
    }
  };

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitQuestion(question);
  };

  const handleDelete = async (id: number) => {
    setDeletingId(id);
    setError(null);
    try {
      await removeDocument(id);
      const nextDocs = docs.filter((d) => d.id !== id);
      setDocs(nextDocs);
      onDocsChangedRef.current?.(nextDocs);
      if (selectedDoc?.id === id) setSelectedDoc(null);
      setConfirmDeleteId(null);
      setInMemoryFiles((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'حذف فایل ناموفق بود.');
    } finally {
      setDeletingId(null);
    }
  };

  const handleCopySummary = async () => {
    if (!selectedDoc) return;
    const lines = [
      selectedDoc.title,
      `فایل: ${selectedDoc.filename} · سطح ${selectedDoc.cefrEstimate}`,
      '',
      selectedDoc.summaryFa,
      '',
      ...selectedDoc.keyPoints.map((pt, i) => `${i + 1}. ${pt}`),
    ];
    const ok = await copyToClipboard(lines.join('\n'));
    if (ok) {
      setCopiedSummary(true);
      window.setTimeout(() => setCopiedSummary(false), 1800);
    } else {
      setError('کپی در حافظه انجام نشد.');
    }
  };

  const handleCopyVocab = async () => {
    if (!selectedDoc || selectedDoc.vocabulary.length === 0) return;
    const text = selectedDoc.vocabulary
      .map((v) => `${v.spanish} — ${v.persian}${v.note ? ` (${v.note})` : ''}`)
      .join('\n');
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopiedVocab(true);
      window.setTimeout(() => setCopiedVocab(false), 1800);
    }
  };

  const handleExportTableCsv = () => {
    if (!selectedDoc?.extractedData) return;
    const { headers, rows } = selectedDoc.extractedData;
    const csvRows = [
      headers.map(csvCell).join(','),
      ...rows.map((r) => headers.map((_, i) => csvCell(r[i] ?? '')).join(',')),
    ];
    const baseName = selectedDoc.filename.replace(/\.[^.]+$/, '') || 'table';
    downloadTextFile(`${baseName}-data.csv`, `\uFEFF${csvRows.join('\n')}`, 'text/csv;charset=utf-8');
  };

  const handleDownloadMarkdown = () => {
    if (!selectedDoc) return;
    const parts: string[] = [
      `# ${selectedDoc.title}`,
      '',
      `- فایل منبع: \`${selectedDoc.filename}\``,
      `- نوع سند: ${selectedDoc.documentType}`,
      `- سطح تخمینی: ${selectedDoc.cefrEstimate}`,
      '',
      '## خلاصه',
      selectedDoc.summaryFa,
      '',
    ];
    if (selectedDoc.keyPoints.length > 0) {
      parts.push('## نکات کلیدی');
      selectedDoc.keyPoints.forEach((pt, idx) => parts.push(`${idx + 1}. ${pt}`));
      parts.push('');
    }
    if (selectedDoc.vocabulary.length > 0) {
      parts.push('## واژگان مهم');
      selectedDoc.vocabulary.forEach((v) =>
        parts.push(`- **${v.spanish}**: ${v.persian}${v.note ? ` (${v.note})` : ''}`)
      );
      parts.push('');
    }
    if (selectedDoc.extractedData && selectedDoc.extractedData.headers.length > 0) {
      parts.push('## داده‌های جدولی');
      parts.push(`| ${selectedDoc.extractedData.headers.join(' | ')} |`);
      parts.push(`| ${selectedDoc.extractedData.headers.map(() => '---').join(' | ')} |`);
      selectedDoc.extractedData.rows.forEach((row) => {
        parts.push(
          `| ${selectedDoc.extractedData!.headers.map((_, i) => (row[i] ?? '').replace(/\|/g, '/')).join(' | ')} |`
        );
      });
      parts.push('');
    }
    if (selectedDoc.questions.length > 0) {
      parts.push('## پرسش‌وپاسخ');
      selectedDoc.questions.forEach((qa) => {
        parts.push(`**سوال:** ${qa.question}`);
        parts.push('');
        parts.push(qa.answer);
        parts.push('');
      });
    }
    const baseName = selectedDoc.filename.replace(/\.[^.]+$/, '') || 'analysis';
    downloadTextFile(`${baseName}-analysis.md`, parts.join('\n'), 'text/markdown;charset=utf-8');
  };

  const safeCefr = (val: string): CefrLevel => {
    const upper = val.toUpperCase() as CefrLevel;
    return VALID_CEFR.includes(upper) ? upper : 'A2';
  };

  const handleLaunchFromDoc = (target: 'lesson' | 'worksheet') => {
    if (!selectedDoc) return;
    const prefill: ToolPrefill = {
      topic: selectedDoc.title.slice(0, 140),
      cefrLevel: safeCefr(selectedDoc.cefrEstimate),
      extraNotes: `بر اساس فایل «${selectedDoc.filename}»: ${selectedDoc.summaryFa.slice(0, 260)}`,
      nonce: Date.now(),
    };
    if (target === 'lesson') {
      onLaunchLesson(prefill);
    } else {
      onLaunchWorksheet(prefill);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 no-print">
        <div>
          <h2 className="text-xl font-bold text-slate-900">تحلیل هوشمند فایل و جزوه</h2>
          <p className="text-sm text-slate-600 mt-1">
            فایل‌های PDF، Word، Excel یا PowerPoint را آپلود کنید تا خلاصه، نکات کلیدی، جداول و واژگان استخراج شوند و پرسش‌وپاسخ دقیق انجام دهید.
          </p>
        </div>
        <span className="text-xs text-slate-500 tabular-nums shrink-0">
          {docs.length} فایل در آرشیو
        </span>
      </div>

      {/* Upload Panel */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 no-print">
        <input
          ref={fileInputRef}
          type="file"
          accept=".pdf,.docx,.xlsx,.pptx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.openxmlformats-officedocument.presentationml.presentation"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) acceptFile(f);
            e.target.value = '';
          }}
        />
        <input
          ref={reattachInputRef}
          type="file"
          accept=".pdf,.docx,.xlsx,.pptx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.openxmlformats-officedocument.presentationml.presentation"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleReattachFile(f);
            e.target.value = '';
          }}
        />

        <div
          role="button"
          tabIndex={0}
          onClick={() => fileInputRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            const f = e.dataTransfer.files?.[0];
            if (f) acceptFile(f);
          }}
          className={`border border-dashed rounded-xl p-7 text-center transition-colors cursor-pointer ${
            dragActive
              ? 'border-[#1D4ED8] bg-blue-50/40'
              : 'border-slate-300 bg-slate-50/60 hover:border-[#1D4ED8]/60 hover:bg-slate-50'
          }`}
        >
          <FileUp className="w-7 h-7 text-[#1D4ED8] mx-auto mb-2.5" />
          <p className="text-sm font-semibold text-slate-900">
            {pendingFile ? pendingFile.file.name : 'فایل را اینجا رها کنید یا برای انتخاب کلیک کنید'}
          </p>
          <p className="text-xs text-slate-500 mt-1" dir="ltr">
            PDF (.pdf) · Word (.docx) · Excel (.xlsx) · PowerPoint (.pptx) · Max 12 MB
          </p>
          {pendingFile && (
            <p className="text-xs text-[#1D4ED8] mt-2 font-mono" dir="ltr">
              {getFileBadge(pendingFile.mimeType)} · {formatFileSize(pendingFile.file.size)}
            </p>
          )}
        </div>

        {pendingFile && (
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={focusPrompt}
              onChange={(e) => setFocusPrompt(e.target.value)}
              placeholder="تمرکز دلخواه تحلیل (مثلاً: استخراج گرامر درس، لیست نمرات یا خلاصه برای سطح A2)"
              className="flex-1 px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-[#1D4ED8]"
            />
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setPendingFile(null)}
                disabled={analyzing}
                className="px-3.5 py-2.5 text-xs font-medium text-slate-600 bg-slate-100 rounded-lg hover:bg-slate-200 cursor-pointer disabled:opacity-50"
              >
                لغو
              </button>
              <button
                type="button"
                onClick={handleAnalyze}
                disabled={analyzing}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] transition-colors cursor-pointer disabled:opacity-60"
              >
                {analyzing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span className="tabular-nums">در حال تحلیل... ({formatElapsed(elapsedSec)})</span>
                  </>
                ) : (
                  <>
                    <FileSearch className="w-4 h-4" />
                    <span>شروع تحلیل هوشمند</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {error && (
          <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
            {error}
          </p>
        )}
        {notice && (
          <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2.5">
            {notice}
          </p>
        )}
      </section>

      {/* Main Split: Saved History + Active Analysis */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Saved List */}
        <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden no-print">
          <div className="p-3.5 border-b border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">آرشیو فایل‌ها</h3>
              <span className="text-xs text-slate-400 tabular-nums">
                {filteredDocs.length} از {docs.length}
              </span>
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="جستجو در عنوان، برچسب یا نام فایل..."
                className="w-full pr-8 pl-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white focus:border-[#1D4ED8]"
              />
            </div>
            <div className="flex items-center gap-1 flex-wrap">
              {(['all', 'PDF', 'DOCX', 'XLSX', 'PPTX'] as FileFilter[]).map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => setFileFilter(type)}
                  className={`px-2 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer ${
                    fileFilter === type
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                  dir={type === 'all' ? 'rtl' : 'ltr'}
                >
                  {type === 'all' ? 'همه' : type}
                </button>
              ))}
            </div>
          </div>

          {listError ? (
            <div className="p-5 text-xs text-amber-800 space-y-2">
              <p>{listError}</p>
              <button
                type="button"
                onClick={loadHistory}
                className="text-[#1D4ED8] font-medium hover:underline cursor-pointer"
              >
                تلاش مجدد
              </button>
            </div>
          ) : loadingList ? (
            <div className="p-4 space-y-2.5 animate-pulse">
              <div className="h-14 bg-slate-100 rounded-lg" />
              <div className="h-14 bg-slate-100 rounded-lg" />
              <div className="h-14 bg-slate-100 rounded-lg" />
            </div>
          ) : filteredDocs.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500 leading-relaxed">
              {docs.length === 0
                ? 'هنوز فایلی تحلیل نکرده‌اید. یک جزوه PDF، فایل Word، جدول Excel یا اسلاید PowerPoint بارگذاری کنید.'
                : 'فایلی مطابق فیلتر فعلی پیدا نشد.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[600px] overflow-y-auto">
              {filteredDocs.map((item) => {
                const Icon = getFileIcon(item.mimeType);
                const active = selectedDoc?.id === item.id;
                return (
                  <div
                    key={item.id}
                    className={`px-4 py-3 transition-colors ${
                      active ? 'bg-blue-50/60' : 'hover:bg-slate-50'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleOpenDoc(item.id)}
                      className="w-full text-right cursor-pointer"
                    >
                      <div className="flex items-start gap-2.5">
                        <Icon
                          className={`w-4 h-4 mt-0.5 shrink-0 ${
                            active ? 'text-[#1D4ED8]' : 'text-slate-400'
                          }`}
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-slate-900 truncate">{item.title}</p>
                          <p className="text-[11px] text-slate-500 truncate mt-0.5" dir="ltr">
                            {item.filename}
                          </p>
                          <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mt-1 tabular-nums">
                            <span className="font-mono">{getFileBadge(item.mimeType)}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono">{item.cefrEstimate}</span>
                            <span aria-hidden="true">·</span>
                            <span>{formatPersianDate(new Date(item.createdAt))}</span>
                          </div>
                        </div>
                      </div>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </aside>

        {/* Detail Pane */}
        <div className="lg:col-span-8 space-y-5">
          {loadingDetail ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
              <Loader2 className="w-5 h-5 animate-spin text-[#1D4ED8] mx-auto mb-2" />
              در حال بارگذاری جزئیات فایل...
            </div>
          ) : !selectedDoc ? (
            <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-2">
              <FileSearch className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-sm font-medium text-slate-700">
                یک فایل را آپلود کنید یا از آرشیو انتخاب کنید
              </p>
              <p className="text-xs text-slate-500">
                خلاصه اجرایی، نکات کلیدی، داده‌های جدولی، واژگان اسپانیایی و پرسش‌وپاسخ اینجا نمایش داده می‌شود.
              </p>
            </div>
          ) : (
            <>
              {/* Executive Summary Card */}
              <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center flex-wrap gap-1.5 text-xs text-slate-500 mb-1 tabular-nums">
                      <span className="font-mono">{getFileBadge(selectedDoc.mimeType)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{selectedDoc.documentType}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">سطح {selectedDoc.cefrEstimate}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono" dir="ltr">
                        {formatFileSize(selectedDoc.fileSize)}
                      </span>
                    </div>
                    <h3 className="text-lg font-bold text-slate-900">{selectedDoc.title}</h3>
                    <p className="text-xs text-slate-400 font-mono truncate mt-0.5" dir="ltr">
                      {selectedDoc.filename}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 no-print">
                    <button
                      type="button"
                      onClick={handleCopySummary}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 rounded-lg hover:bg-slate-200 cursor-pointer"
                      title="کپی خلاصه و نکات کلیدی"
                    >
                      {copiedSummary ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span className="hidden sm:inline">{copiedSummary ? 'کپی شد' : 'کپی'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleDownloadMarkdown}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 rounded-lg hover:bg-slate-200 cursor-pointer"
                      title="دانلود گزارش کامل Markdown"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 rounded-lg hover:bg-slate-200 cursor-pointer"
                      title="چاپ گزارش"
                    >
                      <Printer className="w-3.5 h-3.5" />
                    </button>

                    {confirmDeleteId === selectedDoc.id ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleDelete(selectedDoc.id)}
                          disabled={deletingId === selectedDoc.id}
                          className="px-2.5 py-1.5 text-xs font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700 cursor-pointer disabled:opacity-50"
                        >
                          {deletingId === selectedDoc.id ? '...' : 'تأیید'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1.5 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                        >
                          انصراف
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(selectedDoc.id)}
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded-lg hover:bg-red-50 cursor-pointer"
                        title="حذف فایل"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                <p className="text-sm text-slate-700 leading-7 whitespace-pre-line">
                  {selectedDoc.summaryFa}
                </p>

                {selectedDoc.tags.length > 0 && (
                  <p className="text-xs text-slate-500">
                    {selectedDoc.tags.join(' · ')}
                  </p>
                )}

                {/* Launch Teaching Workflows */}
                <div className="flex flex-wrap gap-2 pt-3 border-t border-slate-100 no-print">
                  <button
                    type="button"
                    onClick={() => handleLaunchFromDoc('lesson')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] cursor-pointer"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>ساخت طرح درس از این فایل</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleLaunchFromDoc('worksheet')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>ساخت برگه تمرین</span>
                  </button>
                </div>
              </section>

              {/* Key Points */}
              {selectedDoc.keyPoints.length > 0 && (
                <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
                  <h4 className="text-sm font-semibold text-slate-900">نکات کلیدی استخراج‌شده</h4>
                  <ul className="space-y-2">
                    {selectedDoc.keyPoints.map((pt, idx) => (
                      <li key={idx} className="flex items-start gap-2.5 text-sm text-slate-700">
                        <span className="font-mono text-xs text-[#1D4ED8] mt-1 tabular-nums shrink-0">
                          {idx + 1}.
                        </span>
                        <span className="leading-relaxed">{pt}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {/* Structured Table Data */}
              {selectedDoc.extractedData &&
                selectedDoc.extractedData.headers.length > 0 &&
                selectedDoc.extractedData.rows.length > 0 && (
                  <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
                      <h4 className="text-sm font-semibold text-slate-900">
                        داده‌های ساختاریافته و جدولی
                      </h4>
                      <button
                        type="button"
                        onClick={handleExportTableCsv}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 rounded-lg hover:bg-slate-200 cursor-pointer no-print"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>خروجی CSV</span>
                      </button>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm text-right">
                        <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                          <tr>
                            {selectedDoc.extractedData.headers.map((h, i) => (
                              <th key={i} className="px-4 py-2.5 font-semibold whitespace-nowrap">
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {selectedDoc.extractedData.rows.map((row, rIdx) => (
                            <tr key={rIdx} className="hover:bg-slate-50/70">
                              {selectedDoc.extractedData!.headers.map((_, cIdx) => (
                                <td key={cIdx} className="px-4 py-2.5 text-slate-700">
                                  {row[cIdx] ?? '—'}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                )}

              {/* Vocabulary / Terms */}
              {selectedDoc.vocabulary.length > 0 && (
                <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-2">
                    <h4 className="text-sm font-semibold text-slate-900">
                      واژگان و اصطلاحات مهم ({selectedDoc.vocabulary.length})
                    </h4>
                    <button
                      type="button"
                      onClick={handleCopyVocab}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 rounded-lg hover:bg-slate-200 cursor-pointer no-print"
                    >
                      {copiedVocab ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedVocab ? 'کپی شد' : 'کپی لیست'}</span>
                    </button>
                  </div>
                  <div className="divide-y divide-slate-100">
                    {selectedDoc.vocabulary.map((v, idx) => (
                      <div
                        key={idx}
                        className="px-6 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <button
                            type="button"
                            onClick={() => speakSpanish(v.spanish, 'es-ES')}
                            className="p-1.5 text-slate-400 hover:text-[#1D4ED8] rounded-md hover:bg-slate-100 cursor-pointer shrink-0 no-print"
                            title="پخش تلفظ اسپانیایی"
                          >
                            <Volume2 className="w-4 h-4" />
                          </button>
                          <span
                            className="font-display-es text-sm font-semibold text-slate-900"
                            dir="ltr"
                          >
                            {v.spanish}
                          </span>
                        </div>
                        <div className="text-xs text-slate-600 sm:text-left">
                          <span>{v.persian}</span>
                          {v.note && <span className="text-slate-400 mr-2">· {v.note}</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Grounded Q&A */}
              <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-[#1D4ED8]" />
                    <h4 className="text-sm font-semibold text-slate-900">
                      پرسش‌وپاسخ بر اساس متن فایل
                    </h4>
                  </div>
                  {inMemoryFiles[selectedDoc.id] ? (
                    <span className="text-[11px] text-emerald-700">
                      متصل به فایل اصلی
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => reattachInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 text-[11px] text-amber-800 hover:text-[#1D4ED8] cursor-pointer no-print"
                    >
                      <Paperclip className="w-3.5 h-3.5" />
                      <span>پیوست مجدد فایل اصلی برای دقت صفحه‌به‌صفحه</span>
                    </button>
                  )}
                </div>

                <div className="p-5 space-y-4">
                  {selectedDoc.questions.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      یکی از پرسش‌های پیشنهادی زیر را انتخاب کنید یا سوال دلخواه خود را بنویسید.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {selectedDoc.questions.map((qa) => (
                        <div
                          key={qa.id}
                          className="space-y-1.5 pb-3 border-b border-slate-100 last:border-b-0 last:pb-0"
                        >
                          <p className="text-xs font-semibold text-slate-900">سوال: {qa.question}</p>
                          <p className="text-sm text-slate-700 leading-7 whitespace-pre-line">
                            {qa.answer}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Quick-Question Suggestions */}
                  <div className="flex flex-wrap gap-1.5 pt-1 no-print">
                    {QUICK_QUESTIONS.map((qText) => (
                      <button
                        key={qText}
                        type="button"
                        disabled={asking}
                        onClick={() => submitQuestion(qText)}
                        className="px-2.5 py-1.5 text-[11px] font-medium text-slate-600 bg-slate-50 border border-slate-200 rounded-lg hover:border-[#1D4ED8]/50 hover:text-[#1D4ED8] transition-colors cursor-pointer disabled:opacity-50"
                      >
                        {qText}
                      </button>
                    ))}
                  </div>

                  <form onSubmit={handleAsk} className="flex gap-2 pt-1 no-print">
                    <input
                      type="text"
                      value={question}
                      onChange={(e) => setQuestion(e.target.value)}
                      placeholder="سوال خود درباره محتوای این فایل را بنویسید..."
                      className="flex-1 px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:bg-white focus:border-[#1D4ED8]"
                    />
                    <button
                      type="submit"
                      disabled={asking || !question.trim()}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-[#1D4ED8] rounded-lg hover:bg-[#1E40AF] cursor-pointer disabled:opacity-50 shrink-0"
                    >
                      {asking ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Send className="w-4 h-4" />
                      )}
                      <span>ارسال</span>
                    </button>
                  </form>
                </div>
              </section>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
