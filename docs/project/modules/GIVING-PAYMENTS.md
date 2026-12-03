# Module Plan — Giving and Payment Channels

**Assessment baseline:** `main` at `b4658e56e13ef0621891b9e28d04d188c923f1fb`  
**Status:** Member submission and finance verification foundation implemented; payment-provider operation not established.

## Purpose
Allow members to submit giving records, let authorized finance staff verify them, and maintain payment-channel configuration without bypassing the accounting ledger.

## Verified implementation
- Member giving UI/service and tests exist.
- Finance-side giving review workspace exists.
- Payment channel service, workspace and scoped database configuration API exist.
- Database includes `giving_records`, payment gateway transaction and private provider-payload tables.
- Browser test covers member giving.

## Gaps / cautions
- A member submission is not itself a posted accounting journal.
- Provider credentials/payloads must remain server-side; private payload storage is deny-all to clients.
- No live payment-provider settlement or webhook operation is claimed by this code inventory.
- Ensure verified giving is linked to canonical finance documents and posted ledger entries.

## Dependencies
Membership/portal identity; finance documents and ledger; permissions; secure provider integration.

## Next milestones
1. Verify member submission → finance review → receipt/document → journal lifecycle.
2. Validate payment channel configuration scope and secret handling.
3. Add provider webhook/settlement contracts only when a provider is selected and authorized.
4. Reconcile giving reports against posted ledger records.

## Acceptance criteria
- Member submissions are attributable and idempotent.
- Staff verification requires finance permission and scope.
- Provider secrets never reach browser storage or responses.
- Reconciliation distinguishes submitted, verified, settled and posted states.

## Evidence
`memberGivingService.ts`, `MemberGivingReviewWorkspace.tsx`, `paymentChannelService.ts`, `PaymentChannelsWorkspace.tsx`, `supabase/migrations/20261201000100_add_secure_member_giving_submissions.sql`, `supabase/tests/payment_channel_settings_lifecycle.sql`, `browser-tests/member-giving.pw.ts`.
