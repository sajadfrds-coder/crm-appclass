// Security Rules Test Specification (Dirty Dozen)
// Verified against DRAFT_firestore.rules & firestore.rules logic.
export const DIRTY_DOZEN_CASES = [
  { id: 1, name: 'Cross-tenant list without ownerId filter', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Spoofed ownerId on student create', expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'Write with email_verified = false', expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'Shadow field isAdmin on create', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'Shadow field role on update', expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'Mutating ownerId on material update', expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Forged createdAt differing from request.time', expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Stale updatedAt on update', expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Invalid document ID with special chars / length > 128', expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'Invalid CEFR enum value Z9 or oversized name', expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Orphaned or cross-tenant studentId reference on material create', expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'Mutating immutable kind or out-of-range score > 100', expected: 'PERMISSION_DENIED' },
] as const;
