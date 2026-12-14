# Security Specification & Red Team Invariants

## 1. Data Invariants
1. A `UserProfile` document at `/users/{userId}` can only be read, created, updated, or deleted by the authenticated owner whose `request.auth.uid == userId` and `email_verified == true`.
2. A `Book` document at `/books/{bookId}` must have `ownerId == request.auth.uid`, valid ID format (`^[a-zA-Z0-9_\-]+$`), valid mode (`prose | play | lyrics`), and server-verified timestamps (`createdAt == request.time` on create; `createdAt` immutable and `updatedAt == request.time` on update).
3. A `BookSection` document at `/books/{bookId}/sections/{sectionId}` must reference an existing parent `Book` whose `ownerId == request.auth.uid` (Master Gate), must carry `bookId == bookId` and `ownerId == request.auth.uid`, and must strictly enforce key allowlists and string size bounds.
4. `allow list` on `/books` and `/books/{bookId}/sections` enforces `resource.data.ownerId == request.auth.uid` so unauthorized scraping is impossible.

## 2. Dirty Dozen Adversarial Payloads (Must Return PERMISSION_DENIED)
1. Unauthenticated read on `/books/{bookId}` or `/users/{userId}`.
2. Unverified email (`email_verified: false`) attempting write on `/books/{bookId}`.
3. Spoofed `ownerId` on create (`ownerId: "victim_uid"` while signed in as `"attacker_uid"`).
4. Shadow update on `/books/{bookId}` adding ghost field `isAdmin: true`.
5. Oversized ID poisoning (`bookId` > 128 chars or containing `/` / `$`).
6. Oversized title (`title.size() > 160`) or oversized synopsis (`> 2000`) Denial-of-Wallet attack.
7. Invalid writing mode (`mode: "malicious_mode"`).
8. Client-forged `createdAt` or `updatedAt` timestamp (not equal to `request.time`).
9. Mutating immutable `ownerId` or `createdAt` during `update`.
10. Creating a `BookSection` under another user's `Book` (Master Gate violation).
11. Mismatched `bookId` inside `BookSection` payload (`data.bookId != path.bookId`).
12. Querying `/books` without scoping to `ownerId == request.auth.uid`.
