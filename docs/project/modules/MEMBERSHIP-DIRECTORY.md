# Module Plan — Membership Directory and Member Transfers

**Assessment baseline:** `main` at `b4658e56e13ef0621891b9e28d04d188c923f1fb`  
**Status:** Implemented foundation; ongoing integration and verification.

## Purpose
Maintain one canonical record for every church person, whether or not they have portal access. Membership lifecycle is independent of portal-account lifecycle.

## Verified implementation
- `Profile` is the canonical person model with optional `auth_user_id`, membership fields and separate membership/portal status.
- `memberService.ts` and `memberDirectoryService.ts` provide canonical directory operations.
- Portal enable/disable and invitation lifecycle are represented in services and Edge Function code.
- Member transfer service, scoped database routines and PostgreSQL lifecycle tests exist.
- Relevant tests include `memberService.integration.test.ts`, `memberTransferService` coverage in SQL, and membership workflow acceptance documentation.

## Gaps / cautions
- Do not infer live Supabase migration state from repository migrations.
- Browser verification of all registration, editing, portal invitation/revocation and transfer paths has not been established by this inventory.
- Continue removing legacy dual-write, local-storage and compatibility paths only after consumer/test audit.
- Transfer workflow must validate both source and destination scope and preserve ministry/cell history.

## Dependencies
Identity and authorization; branch scope; ministry, event, attendance, welfare and giving references.

## Next milestones
1. Re-run membership tests and browser acceptance on the current application SHA.
2. Audit every remaining `members`, `profile_id`, `member_id` and auth-ID consumer.
3. Verify transfer permissions, both-branch authorization, history preservation and audit records.
4. Document database-vs-mock parity and production migration prerequisites.

## Acceptance criteria
- A person can exist without email or portal account.
- Portal access can be enabled/revoked without deleting the person or changing membership status.
- Transfers preserve dependent records and history.
- Unauthorized or out-of-scope users cannot mutate or enumerate protected directory data.
- Tests cover duplicate links, orphan handling, lifecycle transitions and both transfer scopes.

## Evidence
`types.ts`, `memberService.ts`, `memberDirectoryService.ts`, `memberTransferService.ts`, `supabase/migrations/`, `supabase/tests/member-portal-lifecycle.sql`, `supabase/tests/member_transfer_lifecycle.sql`, `docs/architecture/ADR-0001-unified-member-directory.md`.
