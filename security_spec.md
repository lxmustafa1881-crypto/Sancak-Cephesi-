# Sancak Cephesi — Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Default Deny:** Every path not explicitly matched is denied (`allow read, write: if false`).
2. **Identity Integrity:** `users/{userId}`, `users/{userId}/private/info`, `publicProfiles/{userId}`, `supportTickets/{ticketId}`, and `matches/{matchId}` bind ownership strictly to `request.auth.uid`.
3. **Email Verification Gate:** Standard client write operations require `request.auth.token.email_verified == true`.
4. **PII Isolation:** Player email addresses live exclusively in `/users/{userId}/private/info`, readable and writable only by `isOwner(userId)` or `isAdmin()`.
5. **No Self-Assigned Admin Roles:** `/admins/{adminUid}` denies all client writes. Admin check uses `exists(/databases/$(database)/documents/admins/$(request.auth.uid))` or verified bootstrap email `lxmustafa1881@gmail.com`.
6. **Temporal Integrity:** `createdAt` equals `request.time` on creation and is immutable on update. `updatedAt` equals `request.time` on create/update.
7. **Strict Keys & Types:** Every `create` checks `hasAll` + `hasOnly`; every `update` checks `isValid[Entity](incoming())` AND `incoming().diff(existing()).affectedKeys().hasOnly(...)`.
8. **Path ID Hardening:** All single-doc path variables validate `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, length `<= 128`).
9. **Terminal State Locking:** `supportTickets` with `status == 'closed'` reject non-admin updates. `matches` are immutable after creation for non-admins.
10. **Bounded Arrays:** Every array field (`unlockedCommanders`, `unlockedSoldiers`, `unlockedVehicles`, `selectedSoldiers`, `selectedVehicles`) has an explicit `.size() <= MAX` bound and first-element string check.
11. **Secure List Queries:** Every `allow list` validates `resource.data` directly (never client-delegated blanket `isSignedIn()`).
12. **Atomicity Guarantee:** Creating `/users/{userId}` requires matching `/users/{userId}/private/info` in the same batch or existing state (`existsAfter`).

## 2. The "Dirty Dozen" Attack Payloads
1. **Shadow Field Injection** on `/users/{uid}`: includes `isAdmin: true`. -> `PERMISSION_DENIED` (`hasOnly`).
2. **Identity Spoofing** on `/users/{otherUid}`: `uid: otherUid` while signed in as `uid`. -> `PERMISSION_DENIED`.
3. **Unverified Admin Email Spoof** on `/announcements/a1`: token email matches bootstrap email, `email_verified: false`. -> `PERMISSION_DENIED`.
4. **PII Cross-Read** on `/users/{victimUid}/private/info` as non-owner. -> `PERMISSION_DENIED`.
5. **Admin Self-Grant** create `/admins/{uid}`. -> `PERMISSION_DENIED`.
6. **Poisoned ID** create `/matches/a$b<script>` or 200-char ID. -> `PERMISSION_DENIED` (`isValidId`).
7. **Client Timestamp Forgery** create `/matches/m1` with `createdAt: 2020-01-01`. -> `PERMISSION_DENIED` (`== request.time`).
8. **Support Ticket Reply Forgery** create `/supportTickets/t1` with `status: 'answered'` and `reply: 'fake'`. -> `PERMISSION_DENIED`.
9. **Closed Ticket Reopen** update closed `/supportTickets/t1` as non-admin. -> `PERMISSION_DENIED`.
10. **Unbounded Array Flood** update `/users/{uid}` with `unlockedVehicles` of size `31`. -> `PERMISSION_DENIED`.
11. **Blanket Ticket Scrape** list `/supportTickets` without `where('ownerUid', '==', uid)`. -> `PERMISSION_DENIED`.
12. **Type Poisoning** update `/users/{uid}` with `money: "infinite"`. -> `PERMISSION_DENIED`.

## 3. Master Source of Truth & Relationships
- `/users/{userId}` is the player's canonical progression record (synced alongside server state).
- `/users/{userId}/private/info` is isolated PII belonging to `/users/{userId}`.
- `/publicProfiles/{userId}` derives its identity from `/users/{userId}` (`uid == userId`).
- `/admins/{adminUid}` is the trusted RBAC document (server/console managed).
- `/announcements` and `/storeItems` are admin-managed catalogs.
- `/supportTickets` and `/matches` are owner-created, owner/admin-read records.
