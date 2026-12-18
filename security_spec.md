# Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. **Strict User Ownership & PII Isolation**: All PII (`email`, `displayName`, `photoURL`) lives in `/users/{userId}/private/profile` and is strictly readable/writable only when `request.auth.uid == userId` and `request.auth.token.email_verified == true`.
2. **Thread Ownership & Parent Gate**: A `ChatMessage` at `/users/{userId}/threads/{threadId}/messages/{messageId}` cannot exist without a valid parent `ChatThread` at `/users/{userId}/threads/{threadId}` owned by `request.auth.uid`, and `message.threadId == threadId` and `message.ownerId == userId == request.auth.uid`.
3. **Immutable Ownership & Timestamps**: `ownerId`, `threadId`, and `createdAt` are immutable once written; `createdAt` and `updatedAt` must equal `request.time`.
4. **Strict Keys & Bounded Payloads**: Every entity enforces `hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update, and explicit `.size()` bounds on all strings, IDs, and arrays.
5. **No Blanket Reads or Client-Delegated List**: Every `allow list` verifies `request.auth.uid == userId && resource.data.ownerId == request.auth.uid`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Cross-User Thread Read**: User B attempts `get` on `/users/userA/threads/thread1`. -> `PERMISSION_DENIED`.
2. **Cross-User Thread List**: User B attempts `list` on `/users/userA/threads` without matching UID. -> `PERMISSION_DENIED`.
3. **Identity Spoofing on Thread Create**: User A attempts to create `/users/userA/threads/t1` with `ownerId: "userB"`. -> `PERMISSION_DENIED`.
4. **Shadow Field Injection on Thread**: User A creates a thread with an extra undeclared field `isAdmin: true`. -> `PERMISSION_DENIED`.
5. **Unverified Email Write**: Authenticated user with `email_verified: false` attempts to create a thread. -> `PERMISSION_DENIED`.
6. **ID Poisoning**: User A attempts to create a thread with document ID `"bad/id..with$chars"` or > 128 chars. -> `PERMISSION_DENIED`.
7. **Orphaned Message Write**: User A attempts to create `/users/userA/threads/nonexistent/messages/m1`. -> `PERMISSION_DENIED`.
8. **Thread-ID Mismatch on Message**: User A creates `/users/userA/threads/t1/messages/m1` with `threadId: "t2"`. -> `PERMISSION_DENIED`.
9. **Immutable Owner Mutation**: User A updates `/users/userA/threads/t1` attempting to change `ownerId` or `createdAt`. -> `PERMISSION_DENIED`.
10. **Client Timestamp Forgery**: User A creates a thread with `createdAt` set to a past client timestamp instead of `request.time`. -> `PERMISSION_DENIED`.
11. **Oversized Content / Array Overflow**: User A creates a message with `content` > 60,000 chars or `attachments` with 5 items or invalid element shape. -> `PERMISSION_DENIED`.
12. **PII Cross-Read**: User B attempts to read `/users/userA/private/profile`. -> `PERMISSION_DENIED`.
