import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  makeDocId,
  OperationType,
  sanitizeString,
} from './firebase';
import type {
  AttendanceStatus,
  CefrLevel,
  ClassFormat,
  ClassSessionRecord,
  CurrencyType,
  LeadRecord,
  LeadStage,
  MaterialContent,
  MaterialKind,
  MaterialRecord,
  PaymentMethod,
  PaymentRecord,
  PaymentStatus,
  StudentRecord,
  StudentStatus,
} from '../types';

function toDate(value: unknown): Date | null {
  if (!value) return null;
  if (typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as Timestamp).toDate === 'function') {
    return (value as Timestamp).toDate();
  }
  return null;
}

function clampNumber(val: unknown, min: number, max: number, fallback: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

function mapStudentDoc(d: { id: string; data: () => Record<string, unknown> }, fallbackUid: string): StudentRecord {
  const data = d.data();
  return {
    id: d.id,
    ownerId: String(data.ownerId || fallbackUid),
    name: String(data.name || ''),
    cefrLevel: (data.cefrLevel || 'A1') as CefrLevel,
    goal: String(data.goal || ''),
    notes: String(data.notes || ''),
    phone: typeof data.phone === 'string' ? data.phone : undefined,
    email: typeof data.email === 'string' ? data.email : undefined,
    status: typeof data.status === 'string' ? (data.status as StudentStatus) : 'active',
    classType: typeof data.classType === 'string' ? (data.classType as ClassFormat) : 'private',
    schedule: typeof data.schedule === 'string' ? data.schedule : undefined,
    tuitionPerSession: typeof data.tuitionPerSession === 'number' ? data.tuitionPerSession : undefined,
    sessionsBalance: typeof data.sessionsBalance === 'number' ? data.sessionsBalance : undefined,
    nextFollowUp: typeof data.nextFollowUp === 'string' ? data.nextFollowUp : undefined,
    source: typeof data.source === 'string' ? data.source : undefined,
    createdAt: toDate(data.createdAt),
    updatedAt: toDate(data.updatedAt),
  };
}

export async function fetchStudents(): Promise<StudentRecord[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const path = 'students';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(100)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapStudentDoc(d, uid));
  } catch (err) {
    try {
      const qFallback = query(collection(db, path), where('ownerId', '==', uid), limit(100));
      const snap = await getDocs(qFallback);
      return snap.docs
        .map((d) => mapStudentDoc(d, uid))
        .sort((a, b) => (b.updatedAt?.getTime() || 0) - (a.updatedAt?.getTime() || 0));
    } catch {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  }
}

export interface StudentMutationInput {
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
}

function buildStudentFields(input: StudentMutationInput): Record<string, unknown> {
  const out: Record<string, unknown> = {
    name: sanitizeString(input.name, 100),
    cefrLevel: input.cefrLevel,
    goal: sanitizeString(input.goal || '', 240),
    notes: sanitizeString(input.notes || '', 1000),
  };
  if (input.phone !== undefined) out.phone = sanitizeString(input.phone, 40);
  if (input.email !== undefined) out.email = sanitizeString(input.email, 120);
  if (input.status !== undefined) out.status = input.status;
  if (input.classType !== undefined) out.classType = input.classType;
  if (input.schedule !== undefined) out.schedule = sanitizeString(input.schedule, 120);
  if (input.tuitionPerSession !== undefined && Number.isFinite(input.tuitionPerSession)) {
    out.tuitionPerSession = clampNumber(input.tuitionPerSession, 0, 100000000, 0);
  }
  if (input.sessionsBalance !== undefined && Number.isFinite(input.sessionsBalance)) {
    out.sessionsBalance = Math.round(clampNumber(input.sessionsBalance, -100, 500, 0));
  }
  if (input.nextFollowUp !== undefined) out.nextFollowUp = sanitizeString(input.nextFollowUp, 20);
  if (input.source !== undefined) out.source = sanitizeString(input.source, 60);
  return out;
}

export async function createStudent(input: StudentMutationInput): Promise<StudentRecord> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('لطفاً ابتدا وارد حساب خود شوید.');
  const id = makeDocId('stu');
  const path = `students/${id}`;
  const fields = buildStudentFields(input);
  if (!fields.name) throw new Error('نام زبان‌آموز الزامی است.');

  try {
    await setDoc(doc(db, 'students', id), {
      ownerId: uid,
      ...fields,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      id,
      ownerId: uid,
      ...(fields as unknown as StudentMutationInput),
      status: (fields.status as StudentStatus) || 'active',
      classType: (fields.classType as ClassFormat) || 'private',
      createdAt: new Date(),
      updatedAt: new Date(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateStudent(id: string, input: StudentMutationInput): Promise<void> {
  const path = `students/${id}`;
  const fields = buildStudentFields(input);
  try {
    await updateDoc(doc(db, 'students', id), {
      ...fields,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function adjustStudentBalance(id: string, nextBalance: number): Promise<void> {
  const path = `students/${id}`;
  const safeBalance = Math.round(clampNumber(nextBalance, -100, 500, 0));
  try {
    await updateDoc(doc(db, 'students', id), {
      sessionsBalance: safeBalance,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateStudentQuickFields(
  id: string,
  fields: {
    status?: StudentStatus;
    sessionsBalance?: number;
    nextFollowUp?: string;
    schedule?: string;
  }
): Promise<void> {
  const path = `students/${id}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (fields.status !== undefined) payload.status = fields.status;
  if (fields.sessionsBalance !== undefined && Number.isFinite(fields.sessionsBalance)) {
    payload.sessionsBalance = Math.round(clampNumber(fields.sessionsBalance, -100, 500, 0));
  }
  if (fields.nextFollowUp !== undefined) payload.nextFollowUp = sanitizeString(fields.nextFollowUp, 20);
  if (fields.schedule !== undefined) payload.schedule = sanitizeString(fields.schedule, 120);
  try {
    await updateDoc(doc(db, 'students', id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function removeStudent(id: string): Promise<void> {
  const path = `students/${id}`;
  try {
    await deleteDoc(doc(db, 'students', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// --- Materials ---
export async function fetchMaterials(): Promise<MaterialRecord[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const path = 'materials';
  try {
    const q = query(
      collection(db, path),
      where('ownerId', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(80)
    );
    const snap = await getDocs(q);
    return snap.docs.map(mapMaterialDoc);
  } catch (err) {
    try {
      const qFallback = query(collection(db, path), where('ownerId', '==', uid), limit(80));
      const snap = await getDocs(qFallback);
      return snap.docs
        .map(mapMaterialDoc)
        .sort((a, b) => (b.updatedAt?.getTime() || 0) - (a.updatedAt?.getTime() || 0));
    } catch {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  }
}

function mapMaterialDoc(d: { id: string; data: () => Record<string, unknown> }): MaterialRecord {
  const data = d.data();
  return {
    id: d.id,
    ownerId: String(data.ownerId || ''),
    kind: (data.kind || 'lesson_plan') as MaterialKind,
    title: String(data.title || ''),
    cefrLevel: (data.cefrLevel || 'A1') as CefrLevel,
    topic: String(data.topic || ''),
    summary: String(data.summary || ''),
    studentId: typeof data.studentId === 'string' && data.studentId ? data.studentId : undefined,
    studentName: typeof data.studentName === 'string' && data.studentName ? data.studentName : undefined,
    score: typeof data.score === 'number' ? data.score : undefined,
    content: (data.content || {}) as MaterialContent,
    createdAt: toDate(data.createdAt),
    updatedAt: toDate(data.updatedAt),
  };
}

export async function saveMaterial(input: {
  kind: MaterialKind;
  title: string;
  cefrLevel: CefrLevel;
  topic: string;
  summary: string;
  content: MaterialContent;
  studentId?: string;
  studentName?: string;
  score?: number;
}): Promise<MaterialRecord> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('لطفاً ابتدا وارد حساب خود شوید.');
  const id = makeDocId('mat');
  const path = `materials/${id}`;

  const payload: Record<string, unknown> = {
    ownerId: uid,
    kind: input.kind,
    title: sanitizeString(input.title || 'محتوای آموزشی', 160),
    cefrLevel: input.cefrLevel,
    topic: sanitizeString(input.topic || '', 200),
    summary: sanitizeString(input.summary || '', 600),
    content: stripUndefined(input.content),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (input.studentId) payload.studentId = sanitizeString(input.studentId, 128);
  if (input.studentName) payload.studentName = sanitizeString(input.studentName, 100);
  if (typeof input.score === 'number' && Number.isFinite(input.score)) {
    payload.score = Math.max(0, Math.min(100, Math.round(input.score)));
  }

  try {
    await setDoc(doc(db, 'materials', id), payload);
    return {
      id,
      ownerId: uid,
      kind: input.kind,
      title: String(payload.title),
      cefrLevel: input.cefrLevel,
      topic: String(payload.topic),
      summary: String(payload.summary),
      studentId: input.studentId || undefined,
      studentName: input.studentName || undefined,
      score: typeof payload.score === 'number' ? payload.score : undefined,
      content: input.content,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function removeMaterial(id: string): Promise<void> {
  const path = `materials/${id}`;
  try {
    await deleteDoc(doc(db, 'materials', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// --- CRM Leads ---
function mapLeadDoc(d: { id: string; data: () => Record<string, unknown> }, fallbackUid: string): LeadRecord {
  const data = d.data();
  return {
    id: d.id,
    ownerId: String(data.ownerId || fallbackUid),
    name: String(data.name || ''),
    phone: String(data.phone || ''),
    email: typeof data.email === 'string' ? data.email : undefined,
    targetLevel: (data.targetLevel || 'A1') as CefrLevel,
    stage: (data.stage || 'new') as LeadStage,
    source: String(data.source || 'اینستاگرام'),
    interest: String(data.interest || ''),
    nextFollowUp: typeof data.nextFollowUp === 'string' ? data.nextFollowUp : undefined,
    expectedValue: typeof data.expectedValue === 'number' ? data.expectedValue : undefined,
    notes: String(data.notes || ''),
    createdAt: toDate(data.createdAt),
    updatedAt: toDate(data.updatedAt),
  };
}

export async function fetchLeads(): Promise<LeadRecord[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const path = 'leads';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(120));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapLeadDoc(d, uid))
      .sort((a, b) => (b.updatedAt?.getTime() || 0) - (a.updatedAt?.getTime() || 0));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export interface LeadMutationInput {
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
}

function buildLeadFields(input: LeadMutationInput): Record<string, unknown> {
  const out: Record<string, unknown> = {
    name: sanitizeString(input.name, 100),
    phone: sanitizeString(input.phone || '', 40),
    targetLevel: input.targetLevel,
    stage: input.stage,
    source: sanitizeString(input.source || 'سایر', 60),
    interest: sanitizeString(input.interest || '', 240),
    notes: sanitizeString(input.notes || '', 1000),
  };
  if (input.email !== undefined) out.email = sanitizeString(input.email, 120);
  if (input.nextFollowUp !== undefined) out.nextFollowUp = sanitizeString(input.nextFollowUp, 20);
  if (input.expectedValue !== undefined && Number.isFinite(input.expectedValue)) {
    out.expectedValue = clampNumber(input.expectedValue, 0, 500000000, 0);
  }
  return out;
}

export async function createLead(input: LeadMutationInput): Promise<LeadRecord> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('لطفاً ابتدا وارد حساب خود شوید.');
  const id = makeDocId('lead');
  const path = `leads/${id}`;
  const fields = buildLeadFields(input);
  if (!fields.name) throw new Error('نام متقاضی الزامی است.');

  try {
    await setDoc(doc(db, 'leads', id), {
      ownerId: uid,
      ...fields,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      id,
      ownerId: uid,
      ...(fields as unknown as LeadMutationInput),
      createdAt: new Date(),
      updatedAt: new Date(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateLead(id: string, input: Partial<LeadMutationInput>): Promise<void> {
  const path = `leads/${id}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (input.name !== undefined) payload.name = sanitizeString(input.name, 100);
  if (input.phone !== undefined) payload.phone = sanitizeString(input.phone, 40);
  if (input.email !== undefined) payload.email = sanitizeString(input.email, 120);
  if (input.targetLevel !== undefined) payload.targetLevel = input.targetLevel;
  if (input.stage !== undefined) payload.stage = input.stage;
  if (input.source !== undefined) payload.source = sanitizeString(input.source, 60);
  if (input.interest !== undefined) payload.interest = sanitizeString(input.interest, 240);
  if (input.nextFollowUp !== undefined) payload.nextFollowUp = sanitizeString(input.nextFollowUp, 20);
  if (input.expectedValue !== undefined && Number.isFinite(input.expectedValue)) {
    payload.expectedValue = clampNumber(input.expectedValue, 0, 500000000, 0);
  }
  if (input.notes !== undefined) payload.notes = sanitizeString(input.notes, 1000);

  try {
    await updateDoc(doc(db, 'leads', id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function removeLead(id: string): Promise<void> {
  const path = `leads/${id}`;
  try {
    await deleteDoc(doc(db, 'leads', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// --- Class Sessions & Attendance ---
function mapSessionDoc(d: { id: string; data: () => Record<string, unknown> }, fallbackUid: string): ClassSessionRecord {
  const data = d.data();
  return {
    id: d.id,
    ownerId: String(data.ownerId || fallbackUid),
    studentId: String(data.studentId || ''),
    studentName: String(data.studentName || ''),
    sessionDate: String(data.sessionDate || ''),
    durationMinutes: typeof data.durationMinutes === 'number' ? data.durationMinutes : 60,
    attendance: (data.attendance || 'scheduled') as AttendanceStatus,
    topic: String(data.topic || ''),
    homeworkAssigned: typeof data.homeworkAssigned === 'string' ? data.homeworkAssigned : undefined,
    notes: typeof data.notes === 'string' ? data.notes : undefined,
    createdAt: toDate(data.createdAt),
    updatedAt: toDate(data.updatedAt),
  };
}

export async function fetchSessions(): Promise<ClassSessionRecord[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const path = 'sessions';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(150));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapSessionDoc(d, uid))
      .sort((a, b) => b.sessionDate.localeCompare(a.sessionDate));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createSession(input: {
  studentId: string;
  studentName: string;
  sessionDate: string;
  durationMinutes: number;
  attendance: AttendanceStatus;
  topic: string;
  homeworkAssigned?: string;
  notes?: string;
}): Promise<ClassSessionRecord> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('لطفاً ابتدا وارد حساب خود شوید.');
  const id = makeDocId('ses');
  const path = `sessions/${id}`;
  const payload: Record<string, unknown> = {
    ownerId: uid,
    studentId: sanitizeString(input.studentId, 128),
    studentName: sanitizeString(input.studentName, 100),
    sessionDate: sanitizeString(input.sessionDate, 20),
    durationMinutes: Math.round(clampNumber(input.durationMinutes, 15, 240, 60)),
    attendance: input.attendance,
    topic: sanitizeString(input.topic || 'جلسه آموزشی اسپانیایی', 200),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (input.homeworkAssigned !== undefined) payload.homeworkAssigned = sanitizeString(input.homeworkAssigned, 300);
  if (input.notes !== undefined) payload.notes = sanitizeString(input.notes, 600);

  try {
    await setDoc(doc(db, 'sessions', id), payload);
    return {
      id,
      ownerId: uid,
      studentId: String(payload.studentId),
      studentName: String(payload.studentName),
      sessionDate: String(payload.sessionDate),
      durationMinutes: Number(payload.durationMinutes),
      attendance: input.attendance,
      topic: String(payload.topic),
      homeworkAssigned: input.homeworkAssigned,
      notes: input.notes,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateSessionAttendance(id: string, attendance: AttendanceStatus): Promise<void> {
  const path = `sessions/${id}`;
  try {
    await updateDoc(doc(db, 'sessions', id), {
      attendance,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateSession(
  id: string,
  input: Partial<{
    sessionDate: string;
    durationMinutes: number;
    attendance: AttendanceStatus;
    topic: string;
    homeworkAssigned: string;
    notes: string;
  }>
): Promise<void> {
  const path = `sessions/${id}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (input.sessionDate !== undefined) payload.sessionDate = sanitizeString(input.sessionDate, 20);
  if (input.durationMinutes !== undefined && Number.isFinite(input.durationMinutes)) {
    payload.durationMinutes = Math.round(clampNumber(input.durationMinutes, 15, 240, 60));
  }
  if (input.attendance !== undefined) payload.attendance = input.attendance;
  if (input.topic !== undefined) payload.topic = sanitizeString(input.topic || 'جلسه آموزشی اسپانیایی', 200);
  if (input.homeworkAssigned !== undefined) payload.homeworkAssigned = sanitizeString(input.homeworkAssigned, 300);
  if (input.notes !== undefined) payload.notes = sanitizeString(input.notes, 600);
  try {
    await updateDoc(doc(db, 'sessions', id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function removeSession(id: string): Promise<void> {
  const path = `sessions/${id}`;
  try {
    await deleteDoc(doc(db, 'sessions', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// --- Tuition Payments ---
function mapPaymentDoc(d: { id: string; data: () => Record<string, unknown> }, fallbackUid: string): PaymentRecord {
  const data = d.data();
  return {
    id: d.id,
    ownerId: String(data.ownerId || fallbackUid),
    studentId: String(data.studentId || ''),
    studentName: String(data.studentName || ''),
    amount: typeof data.amount === 'number' ? data.amount : 0,
    currency: (data.currency || 'تومان') as CurrencyType,
    sessionsAdded: typeof data.sessionsAdded === 'number' ? data.sessionsAdded : 0,
    paymentDate: String(data.paymentDate || ''),
    method: (data.method || 'کارت‌به‌کارت') as PaymentMethod,
    status: (data.status || 'paid') as PaymentStatus,
    note: typeof data.note === 'string' ? data.note : undefined,
    createdAt: toDate(data.createdAt),
    updatedAt: toDate(data.updatedAt),
  };
}

export async function fetchPayments(): Promise<PaymentRecord[]> {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const path = 'payments';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(150));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapPaymentDoc(d, uid))
      .sort((a, b) => b.paymentDate.localeCompare(a.paymentDate));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createPayment(input: {
  studentId: string;
  studentName: string;
  amount: number;
  currency: CurrencyType;
  sessionsAdded: number;
  paymentDate: string;
  method: PaymentMethod;
  status: PaymentStatus;
  note?: string;
}): Promise<PaymentRecord> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('لطفاً ابتدا وارد حساب خود شوید.');
  const id = makeDocId('pay');
  const path = `payments/${id}`;
  const payload: Record<string, unknown> = {
    ownerId: uid,
    studentId: sanitizeString(input.studentId, 128),
    studentName: sanitizeString(input.studentName, 100),
    amount: clampNumber(input.amount, 0, 500000000, 0),
    currency: input.currency,
    sessionsAdded: Math.round(clampNumber(input.sessionsAdded, 0, 200, 0)),
    paymentDate: sanitizeString(input.paymentDate, 20),
    method: input.method,
    status: input.status,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (input.note !== undefined) payload.note = sanitizeString(input.note, 400);

  try {
    await setDoc(doc(db, 'payments', id), payload);
    return {
      id,
      ownerId: uid,
      studentId: String(payload.studentId),
      studentName: String(payload.studentName),
      amount: Number(payload.amount),
      currency: input.currency,
      sessionsAdded: Number(payload.sessionsAdded),
      paymentDate: String(payload.paymentDate),
      method: input.method,
      status: input.status,
      note: input.note,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updatePaymentStatus(id: string, status: PaymentStatus): Promise<void> {
  const path = `payments/${id}`;
  try {
    await updateDoc(doc(db, 'payments', id), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function removePayment(id: string): Promise<void> {
  const path = `payments/${id}`;
  try {
    await deleteDoc(doc(db, 'payments', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

function stripUndefined<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefined(item)) as unknown as T;
  }
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefined(v);
      }
    }
    return out as T;
  }
  return value;
}
