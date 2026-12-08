# Loopin AI Security Specification (Phase 0)

## 1. Data Invariants
1. **Identity & Role Integrity**: No user may self-assign `college_admin`, `club_coordinator`, or `transport_admin` during profile creation or update; only the verified bootstrap administrator or an existing `college_admin` can grant elevated roles in `/admins/{userId}` and `/users_public/{userId}`.
2. **PII Isolation**: User email addresses and private preferences reside strictly in `/users/{userId}/private/{docId}` and are readable only by the owning user (`request.auth.uid == userId`) or verified administrators on single-document `get`.
3. **Verified Event & Official Announcement Gate**: Events (`approvalStatus`) and official announcements (`isOfficial == true`) cannot be published directly as `approved` by students; administrator approval is enforced by Firestore rules.
4. **Transport Isolation**: Bus routes, stops, schedules, and delay updates in `/bus_routes/{routeId}` can only be created, modified, or deleted by verified `transport_admin` or `college_admin` accounts.
5. **Personal Scope Isolation**: Reminders, notifications, and sustainability logs under `/users/{userId}/*` are strictly bound to `userId == request.auth.uid`.
6. **Immutable Audit Trail**: `/audit_logs/{logId}` entries cannot be updated or deleted once created.
7. **Temporal & Structural Integrity**: Document IDs must match `^[a-zA-Z0-9_-]+$` (max 128 chars), strings enforce `.size()` bounds, arrays enforce `.size()` bounds, and writes strictly whitelist allowed keys via `hasOnly()`.

## 2. The "Dirty Dozen" Attack Payloads (Expected: `PERMISSION_DENIED`)
1. **Role Self-Escalation**: Student sends `POST /users_public/{uid}` with `{ role: "college_admin" }`.
2. **Shadow Field Injection**: User sends `UPDATE /events/{eventId}` with `{ title: "Hackathon", approvalStatus: "approved", isVerified: true }`.
3. **PII Harvesting**: Student sends `GET /users/{otherUid}/private/info` trying to read another student's email.
4. **Unverified Email Spoofing**: Unverified token (`email_verified: false`) attempts to write to `/events/{eventId}` or `/admins/{uid}`.
5. **Student Bus Tampering**: Student attempts `UPDATE /bus_routes/{routeId}` with `{ status: "delayed", delayMinutes: 90 }`.
6. **Student Official Announcement Bypass**: Student creates `/community_posts/{postId}` with `{ isOfficial: true, approvalStatus: "approved" }`.
7. **Cross-User Reminder Injection**: User A attempts `CREATE /users/{userB}/reminders/{remId}` with `{ userId: userB }`.
8. **ID Poisoning**: Attacker sends `CREATE /events/{2000-char-invalid-id}` with `{ id: "../../admin" }`.
9. **Denial-of-Wallet Payload**: Attacker sends `CREATE /community_posts/{postId}` with a 50,000-char `content` field.
10. **Orphan Comment Injection**: Attacker creates `/community_posts/nonexistent_post/comments/{cId}` without a valid parent post.
11. **Audit Log Tampering**: Attacker sends `UPDATE` or `DELETE` on `/audit_logs/{logId}`.
12. **Admin Registry Poisoning**: Club coordinator attempts `CREATE /admins/{targetUid}` with `{ role: "college_admin" }`.
