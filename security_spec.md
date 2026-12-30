# Security Specification — Taller Español (Teacher Workbench)

## 1. Data Invariants
1. **Strict Tenant Isolation**: Every document in `/students/{studentId}` and `/materials/{materialId}` belongs to exactly one teacher (`ownerId == request.auth.uid`). No teacher can read, list, update, or delete another teacher's records.
2. **Verified Identity**: All writes require `request.auth != null && request.auth.token.email_verified == true`.
3. **Immutable Ownership & Timestamps**: `ownerId` and `createdAt` can never be mutated after creation. `kind` on `/materials` is immutable after creation.
4. **Server Temporal Integrity**: `createdAt` must equal `request.time` on create; `updatedAt` must equal `request.time` on create and update.
5. **Relational Consistency**: If a `/materials` document includes a non-empty `studentId`, that student document must exist in `/students/{studentId}` and have `ownerId == request.auth.uid`.
6. **Bounded Payloads**: Every string, ID, and map field enforces explicit `.size()` constraints to prevent storage exhaustion and shadow fields via `hasAll` + `hasOnly`.

## 2. The "Dirty Dozen" Attack Payloads
1. **Cross-Tenant Read/List**: Teacher B calls `getDocs(collection(db, 'materials'))` with no `where('ownerId', '==', uidB)` filter -> `PERMISSION_DENIED`.
2. **Identity Spoofing on Create**: Teacher A creates `/students/s1` with `ownerId: 'teacher-B-uid'` -> `PERMISSION_DENIED`.
3. **Unverified Email Write**: Authenticated user with `email_verified: false` creates `/materials/m1` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection (Create)**: Create `/students/s1` with extra field `isAdmin: true` -> `PERMISSION_DENIED`.
5. **Shadow Field Injection (Update)**: Update `/students/s1` modifying `notes` plus ghost field `role: 'super'` -> `PERMISSION_DENIED`.
6. **Owner Hijack (Update)**: Update `/materials/m1` changing `ownerId` -> `PERMISSION_DENIED`.
7. **Timestamp Forgery (Create)**: Create `/students/s1` with client-supplied `createdAt` differing from `request.time` -> `PERMISSION_DENIED`.
8. **Timestamp Forgery (Update)**: Update `/students/s1` leaving `updatedAt` unchanged from old value -> `PERMISSION_DENIED`.
9. **ID Poisoning**: Create `/students/bad$id$with$symbols` or 200-char ID -> `PERMISSION_DENIED`.
10. **Invalid CEFR Enum / Value Poisoning**: Update `/students/s1` with `cefrLevel: 'Z9'` or 5000-char `name` -> `PERMISSION_DENIED`.
11. **Orphaned Student Reference**: Create `/materials/m1` with `studentId: 'nonexistent-id'` or another teacher's student ID -> `PERMISSION_DENIED`.
12. **Kind Mutation / Oversized Content Map**: Update `/materials/m1` changing `kind` from `'lesson_plan'` to `'grading'`, or score `> 100` -> `PERMISSION_DENIED`.
