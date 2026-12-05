# Security Specification — Repère Firestore Rules

## 1. Data Invariants

1. **Authentication & Verification**: All reads and writes require an authenticated user (`request.auth != null`) with a verified email (`request.auth.token.email_verified == true`).
2. **Strict Road-Safety Scope**: `road_alerts.category` may ONLY be one of `['accident', 'roadworks', 'traffic', 'hazard']`. No non-road categories or PII fields are allowed.
3. **Identity Integrity**: `authorId` on both `road_alerts` and `confirmations` MUST equal `request.auth.uid` on creation and remain immutable on update.
4. **Master Gate on Subcollections**: An `AlertConfirmation` under `/road_alerts/{alertId}/confirmations/{userId}` cannot be created, read, or deleted unless the parent `road_alerts/{alertId}` document exists and has `status == 'active'`, and `{userId}` equals `request.auth.uid`.
5. **Temporal Integrity**: `createdAt` on create and `updatedAt` on create/update MUST equal `request.time`. `createdAt` is immutable on update.
6. **Terminal State Locking**: Once a `road_alerts` document reaches `status == 'resolved'`, no subsequent client updates are permitted. Only the original author may resolve or delete their own alert.
7. **Strict Key & Size Bounds**: Unknown ("ghost") fields are rejected via `keys().hasAll(...) && keys().hasOnly(...)` on create and `diff().affectedKeys().hasOnly(...)` on update. Strings and coordinates are strictly bounded (`description`: 3–240 chars, `lat`: -90..90, `lng`: -180..180, IDs `<= 128` matching `^[a-zA-Z0-9_\-]+$`).
8. **Secure List Queries**: `allow list` on `road_alerts` evaluates `resource.data.status == 'active'` and `resource.data.category in ['accident', 'roadworks', 'traffic', 'hazard']` server-side so resolved/arbitrary documents cannot be scraped.

## 2. The "Dirty Dozen" Payloads

1. **Unauthenticated Create**: Unauthenticated user tries to create a `road_alerts` document (`PERMISSION_DENIED`).
2. **Unverified Email Write**: Signed-in user with `email_verified: false` tries to create a `road_alerts` document (`PERMISSION_DENIED`).
3. **Author Spoofing**: User `uid_attacker` creates a `road_alerts` doc with `authorId: "uid_victim"` (`PERMISSION_DENIED`).
4. **Shadow / Ghost Field Injection**: User creates a `road_alerts` doc with an extra field `isOfficial: true` or `email: "leak@example.com"` (`PERMISSION_DENIED`).
5. **Disallowed Category Injection**: User submits `category: "police_check"` (`PERMISSION_DENIED`).
6. **Timestamp Forgery**: User submits a custom client timestamp (`new Date(2020, 1, 1)`) instead of `serverTimestamp()` (`PERMISSION_DENIED`).
7. **ID Poisoning**: User writes to `/road_alerts/${'a'.repeat(500)}` or `/road_alerts/bad$id` (`PERMISSION_DENIED`).
8. **Description Exhaustion / Empty String**: User submits `description: ""` or `description: "x".repeat(500)` (`PERMISSION_DENIED`).
9. **Invalid Coordinates**: User submits `lat: 120, lng: 250` (`PERMISSION_DENIED`).
10. **Unauthorized Resolve / Update**: Non-author `uid_other` tries to update `status: 'resolved'` on `uid_owner`'s alert (`PERMISSION_DENIED`).
11. **Terminal State Bypass**: Owner tries to reopen or edit a `road_alerts` doc whose existing `status` is `'resolved'` (`PERMISSION_DENIED`).
12. **Orphaned / Cross-User Confirmation**: User `uid_a` tries to write `/road_alerts/missing_id/confirmations/uid_a` or `/road_alerts/active_id/confirmations/uid_b` (`PERMISSION_DENIED`).
