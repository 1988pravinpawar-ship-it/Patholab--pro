# PathoLab Pro Cloud Sync Security Specification

## 1. Data Invariants
1. Every lab workspace `/labs/{labId}` strictly belongs to the authenticated, email-verified user where `labId == request.auth.uid` and `ownerId == request.auth.uid`.
2. Every subcollection document (`reports`, `invoices`, `doctors`, `doctorPayments`, `expenses`, `inventory`, `tests`, `profiles`) and `meta` document can ONLY be read, listed, created, updated, or deleted if the parent `/labs/{labId}` document exists and its `ownerId == request.auth.uid`, AND the document's `ownerId == request.auth.uid`.
3. `ownerId`, `createdAt`, `recordId`/`metaKey`, and `entityType` are immutable after creation.
4. `createdAt` and `updatedAt` must always equal server `request.time`.
5. No unknown shadow fields may exist on any document (`hasAll` + `hasOnly` on create; `affectedKeys().hasOnly(...)` + full validator on update).
6. All path IDs match `^[a-zA-Z0-9_\-]+$` and are `<= 128` characters.
7. List queries explicitly enforce `resource.data.ownerId == request.auth.uid` inside the rules.

## 2. The "Dirty Dozen" Attack Payloads (All MUST Return `PERMISSION_DENIED`)
1. Unauthenticated read of `/labs/userA/reports/r1` (no auth token).
2. Unverified email user (`email_verified: false`) attempting to create `/labs/userA`.
3. Cross-tenant read: `userB` attempting `get` or `list` on `/labs/userA/reports`.
4. Identity spoofing on create: `userA` creating `/labs/userA/reports/r1` with `ownerId: "userB"`.
5. Orphaned subcollection write: `userA` writing `/labs/userA/reports/r1` before `/labs/userA` root exists.
6. Shadow field injection: `userA` creating a report with extra field `isAdmin: true`.
7. Client timestamp forgery: `userA` creating/updating with `updatedAt: "2020-01-01T00:00:00Z"` instead of `request.time`.
8. Immutable field tampering: `userA` updating `ownerId` or `createdAt` on an existing report.
9. Entity type mismatch: `userA` writing `entityType: "invoice"` into `/labs/userA/reports/r1`.
10. ID poisoning: `userA` creating `/labs/userA/reports/bad$id..with spaces` or a 200-char ID.
11. Oversized `updatedByDevice` (> 64 chars) or invalid `data` type (string instead of map).
12. Invalid `metaKey` written to `/labs/userA/meta/arbitraryKey`.
