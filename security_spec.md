# Al-Maqbouli Online Security Specification

## 1. Data Invariants
- Wallet balances are stored only in Firestore `/wallets/{accountId}` and never in `localStorage`.
- `balance` must always be `>= 0` and currency must always be `'YER'`.
- Every financial operation (`transfer`, `topup`, `purchase`, `point_pay`, `refund`, `commission`) uses an `idempotencyKey` as document ID in `/transactions/{idempotencyKey}` so duplicates are blocked atomically.
- Passwords, wallet PINs, and admin passcodes are hashed with PBKDF2-HMAC-SHA256 (120,000 iterations, random 16-byte salt, constant-time comparison). Legacy salted SHA-256 hashes auto-upgrade upon verification.
- PII (`phone`, `idNumber`, `idFrontData`, `idBackData`, `passwordHash`, `pinHash`) lives only in `/accounts/{accountId}` readable strictly by the owner or verified admin (`/admins/{uid}` or `VITE_ADMIN_EMAILS` synced with `firestore.rules`).
- Public transfer recipient resolution uses `/directory/{lookupKey}` (`get`-only for signed-in verified users, never `list`).
- Orders that reach terminal states (`completed`, `failed`, `rejected`) cannot be modified by non-admins.
- Admin actions must write an immutable record in `/audit_logs/{logId}`.
- Every document write validates exact keys, field types, string sizes, ID regexes, and `request.time` timestamps.

## 2. Dirty Dozen Payloads (Must Return PERMISSION_DENIED)
1. Unauthenticated read of `/accounts/u1`
2. Unverified email user writing to `/accounts/u1`
3. Shadow field injection (`isAdmin: true`) on `/accounts/u1` create
4. Setting negative balance (`balance: -500`) on `/wallets/u1`
5. Non-owner reading another customer's `/accounts/other`
6. Non-owner listing `/accounts` without admin privilege
7. Non-owner changing another user's `dailyTransferLimit` or `kycStatus`
8. Spoofed timestamp (`createdAt: '2020-01-01'`) on `/transactions/tx1`
9. Client-side currency mutation (`currency: 'USD'`) on `/wallets/u1`
10. Non-admin modifying `/audit_logs/log1` or deleting it
11. Non-admin listing `/directory` to scrape accounts
12. Overwriting a terminal order (`status: 'completed'` -> `status: 'pending'`) as non-admin
