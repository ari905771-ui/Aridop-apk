# Web Aridop Security Specification

## Master Invariants
1. Only the verified owner account (`ari905771@gmail.com` with `email_verified == true`) may read, list, create, update, or delete `/owners/{ownerUid}` and `/owners/{ownerUid}/cobySnippets/{snippetId}`.
2. Any verified signed-in user (`email_verified == true`) may create and read their own `/users/{userUid}` record (with strict `role: "member"`, never `"admin"`), initialized with `credits: 200`, `fullAccessExpiresAtMs: 0`, and `fullAccessOrderRef: "NONE"`.
3. Non-admin members in Free Mode receive 200 trial tokens usable ONLY for Skill 1 (`python`) at 90 tokens per question. `credits` may never increase after initialization (0..200 monotonic consumption).
4. Only the verified Admin (`ari905771@gmail.com`) may grant purchased items (`files`, `gmail`, or any of the 17 Coby skills) under `/users/{userUid}/unlockedSkills/{skillId}` (when the parent `/users/{userUid}` document exists). Regular users cannot self-unlock paid items from the client SDK.
5. Only the verified Admin (`ari905771@gmail.com`) may activate Full Access (`Rp 500.000 / bulan`) on `/users/{userUid}`, updating only `fullAccessExpiresAtMs`, `fullAccessOrderRef`, and `updatedAt` with immutable `uid`, `email`, `role`, and `createdAt`.
6. Path variables (`ownerUid`, `userUid`, `snippetId`, `skillId`) must match `^[a-zA-Z0-9_\-]+$` (length `<= 128`).
7. Every subcollection document (`cobySnippets`, `unlockedSkills`) verifies parent existence via `exists()` on `create` (Master Gate).
8. Every string field enforces strict `.size()` bounds synchronized verbatim with `firebase-blueprint.json`.
9. No shadow/ghost fields are allowed (`hasAll` + `hasOnly` on `create`, `affectedKeys().hasOnly(...)` on `update`).
10. All timestamps (`createdAt`, `updatedAt`, `unlockedAt`) must equal `request.time`.

## Dirty Dozen Test Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read of `/owners/u1/cobySnippets/s1` or `/users/u1`.
2. Authenticated non-owner (`other@gmail.com`, verified) read of `/owners/u1/cobySnippets/s1` or `/users/anotherUid`.
3. Spoofed owner email (`ari905771@gmail.com` with `email_verified: false`) read/write.
4. User writing `/users/otherUid` or `/users/otherUid/unlockedSkills/python`.
5. `UserAccount` create attempting privilege escalation (`role: "admin"` or `credits: 99999` or `fullAccessExpiresAtMs: 9999999999999`).
6. `UserAccount` update attempting to increase `credits` above existing value, mutate `role`/`email`, or inject `isAdmin: true`.
7. `CobySnippet` or `UnlockedSkill` create with invalid skill/item enum `skill: "exploit"`.
8. `UnlockedSkill` create without an existing parent `/users/{userUid}` document.
9. Any create with client-forged timestamp `createdAt: "2020-01-01T00:00:00Z"`.
10. `CobySnippet` create with oversized `output` (> 20000 chars).
11. Document create with poisoned ID containing spaces or > 128 chars.
12. `UnlockedSkill` create where `skill != skillId` or `userId != userUid`.
