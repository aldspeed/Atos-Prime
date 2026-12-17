# Security Specification — Atos Prime

## 1. Data Invariants
- Every document in `/videos/{videoId}` must contain all required fields (`title`, `subtitle`, `category`, `year`, `durationLabel`, `durationSeconds`, `ageRating`, `directorOrMinister`, `scriptureRef`, `scriptureText`, `synopsis`, `posterMotif`, `accentHex`, `isCustom`, `ownerUid`, `createdAt`, `updatedAt`) and no unallowed ghost keys.
- `ownerUid` must equal `request.auth.uid` on creation and cannot be changed on update.
- `createdAt` must equal `request.time` on creation and remain immutable on update; `updatedAt` must equal `request.time` on creation and update.
- Only verified administrators (`request.auth.token.email_verified == true` and either bootstrapped owner email `aldspeed@gmail.com` or an existing `/admins/$(request.auth.uid)` record) may create, update, or delete `/videos/{videoId}`.
- `videoUrl`, when present, must match `^https?://.+` and stay within `1000` characters to block `javascript:` and `data:` payloads.
- Document IDs (`videoId`, `userId`) must match `^[a-zA-Z0-9_\-]+$` and stay within `128` characters.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated write to `/videos/v1` (`request.auth == null`).
2. Non-admin authenticated user writing to `/videos/v1`.
3. Spoofed email (`email == 'aldspeed@gmail.com'` with `email_verified == false`) writing to `/videos/v1`.
4. Shadow field injection (`isAdminOverride: true`) in `/videos/v1` create payload.
5. `ownerUid` spoofing (`ownerUid: 'other-uid'`) during create.
6. Invalid `videoUrl` (`"javascript:alert(1)"`) in `/videos/v1`.
7. Oversized `title` (`> 120` chars) or `synopsis` (`> 500` chars).
8. Oversized document ID (`150` chars) or invalid characters in `videoId`.
9. Client-forged `createdAt` timestamp (`!= request.time`) on create.
10. Mutating immutable `createdAt` or `ownerUid` during update.
11. Self-promoting to `/admins/{uid}` via client write.
12. Reading `/admins/{otherUid}` as a non-admin user.
