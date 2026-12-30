import { auth } from './firebase';
import type { MaterialRecord, StudentRecord } from '../types';

export interface SyncStatusResponse {
  configured: boolean;
  baseUrlConfigured: boolean;
  baseUrlIssue: string | null;
  baseUrlHost: string | null;
  secretConfigured: boolean;
  lastOutboundAt: string | null;
  lastOutboundOk: boolean | null;
  lastOutboundStatus: string | null;
  lastOutboundCounts: {
    students: number;
    grades: number;
    tasks: number;
    sessions: number;
    handouts: number;
  } | null;
  lastInboundAt: string | null;
  lastInboundFrom: string | null;
  lastInboundFp: string | null;
  inboundStudentsCount: number;
  peerStatus: { reachable: boolean; httpStatus?: number; error?: string } | null;
}

export interface InboundStudentItem {
  id: string;
  name: string;
  level: 'A1' | 'A2' | 'B1' | 'B2' | 'C1';
  status: string;
  goal: string;
  updatedAt: string;
}

export interface SendSyncResult {
  ok: boolean;
  httpStatus?: number;
  counts?: {
    students: number;
    grades: number;
    tasks: number;
    sessions: number;
    handouts: number;
  };
  fingerprint?: string;
  sentAt?: string;
  error?: string;
}

const AUTO_SYNC_KEY = 'taller_espanol_dk_auto_sync';

export function getAutoSyncEnabled(): boolean {
  try {
    return window.localStorage.getItem(AUTO_SYNC_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setAutoSyncEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(AUTO_SYNC_KEY, enabled ? 'true' : 'false');
  } catch {
    // ignore storage errors
  }
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) throw new Error('لطفاً ابتدا وارد حساب کاربری شوید.');
  const token = await user.getIdToken();
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
}

export async function fetchSyncStatus(checkPeer = false): Promise<SyncStatusResponse> {
  const headers = await getAuthHeaders();
  const resp = await fetch(`/api/sync/status${checkPeer ? '?checkPeer=1' : ''}`, {
    method: 'GET',
    headers,
  });
  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data.error || 'خطا در دریافت وضعیت همگام‌سازی.');
  }
  return data as SyncStatusResponse;
}

export async function fetchSyncInbox(): Promise<{
  students: InboundStudentItem[];
  lastInboundAt: string | null;
  lastInboundFrom: string | null;
}> {
  const headers = await getAuthHeaders();
  const resp = await fetch('/api/sync/inbox', { method: 'GET', headers });
  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data.error || 'خطا در خواندن صندوق ورودی.');
  }
  return data;
}

export async function clearSyncInbox(): Promise<void> {
  const headers = await getAuthHeaders();
  const resp = await fetch('/api/sync/inbox/clear', { method: 'POST', headers });
  if (!resp.ok) {
    throw new Error('خطا در پاک‌کردن صندوق ورودی.');
  }
}

export async function pushSnapshotToDaftarKelas(
  students: StudentRecord[],
  materials: MaterialRecord[]
): Promise<SendSyncResult> {
  const headers = await getAuthHeaders();
  const body = {
    students: students.map((s) => ({
      id: s.id,
      name: s.name,
      cefrLevel: s.cefrLevel,
      goal: s.goal || '',
      notes: s.notes || '',
      createdAt: s.createdAt ? s.createdAt.toISOString() : undefined,
      updatedAt: s.updatedAt ? s.updatedAt.toISOString() : undefined,
    })),
    materials: materials.map((m) => ({
      id: m.id,
      kind: m.kind,
      title: m.title,
      cefrLevel: m.cefrLevel,
      topic: m.topic || '',
      summary: m.summary || '',
      studentId: m.studentId || undefined,
      studentName: m.studentName || undefined,
      score: typeof m.score === 'number' ? m.score : undefined,
      content: (m.content || {}) as unknown as Record<string, unknown>,
      createdAt: m.createdAt ? m.createdAt.toISOString() : undefined,
      updatedAt: m.updatedAt ? m.updatedAt.toISOString() : undefined,
    })),
  };

  const resp = await fetch('/api/sync/send', {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  const data = (await resp.json()) as SendSyncResult;
  if (!resp.ok) {
    return { ok: false, error: data.error || 'ارسال به دفتر کلاس ناموفق بود.' };
  }
  return data;
}
