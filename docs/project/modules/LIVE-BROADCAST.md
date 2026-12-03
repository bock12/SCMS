# Module Plan — Live Broadcasting

**Assessment baseline:** `main` at `b4658e56e13ef0621891b9e28d04d188c923f1fb`  
**Status:** Broad application/database foundation implemented; provider runtime and some server operations remain unverified.

## Purpose
Manage broadcasts, destinations, event links, chat, prayer requests, stage participation, recording history and operational reliability.

## Verified implementation
- Admin and member streaming routes and multiple workspace components exist.
- `liveBroadcastService.ts` covers stream operations, chat, stage/prayer, recordings and reliability.
- Database migrations cover streams, realtime, chat, event links, destinations, prayer/stage, LiveKit token authorization and reliability/history.
- Deployable Edge Function source exists for LiveKit stage tokens and webhooks.
- Unit tests cover foundation, destinations, event linking, prayer/stage and token behavior.

## Gaps / cautions
- Source code and Render configuration do not prove provider credentials, deployment or live streaming operation.
- The tracked Edge Function inventory does not show a dedicated deployable stream-admin function; verify credential creation/rotation and playback access before enabling those operations.
- Recording provider lifecycle, retention and recovery must be validated against a real staging provider.
- Keep secrets server-side and never expose private stream credentials.

## Dependencies
Member identity; permissions and branch scope; events; secure server secrets; provider accounts.

## Next milestones
1. Audit every privileged stream action and ensure a deployable JWT/permission/scope-checked server endpoint exists.
2. Validate stage token issuance, webhook signatures and secret handling.
3. Test reconnect, provider outage, recording failure and retry scenarios.
4. Perform explicit staging/runtime verification before operational claims.

## Acceptance criteria
- Only authorized users can create/manage streams and issue stage credentials.
- Tokens are short-lived and scoped to stream/role.
- Private credentials never reach browser storage or public APIs.
- Operational events and recording state are auditable.
- Staging smoke tests prove actual provider connectivity.

## Evidence
`liveBroadcastService.ts`, `supabase/functions/livekit-stage-token/index.ts`, `supabase/functions/livekit-webhook/index.ts`, `supabase/migrations/20261202*`, `supabase/migrations/20261203000100_live_broadcast_reliability_and_history.sql`, `supabase/tests/live_broadcasting_*.sql`, `liveBroadcastingFoundation.test.ts`, `render.yaml`.
