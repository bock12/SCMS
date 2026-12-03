# Module Plan — Platform, Authentication and Operations

**Assessment baseline:** `main` at `b4658e56e13ef0621891b9e28d04d188c923f1fb`  
**Status:** Development platform operational; production readiness intentionally deferred.

## Purpose
Maintain a reliable development experience, secure integration boundaries, deployment configuration and operational readiness without prematurely connecting to live services.

## Verified implementation
- Vite/React/TypeScript application with Bun test scripts.
- Mock Supabase-compatible client and mock authentication remain the default development path.
- A separately configured Supabase client exists for explicitly enabled integration work.
- GitHub Actions cover build, finance browser/PostgreSQL validation and baseline validation.
- Edge Function source and Render configuration are present.

## Gaps / cautions
- Mock auth/localStorage are demo-only and not a production security boundary.
- Successful build does not prove browser behavior, PostgreSQL migration replay or live Supabase state.
- The current task queue records a Finance PostgreSQL workflow failure on application SHA `a6cc2daf7b5fa9d7ae0ffbd5a37f8c5644b94588`.
- The fresh-install baseline is documented as inactive/not approved for deployment.
- No live Supabase connection, migration or deployment is authorized by this plan.

## Next milestones
1. Keep CI and disposable PostgreSQL validation deterministic.
2. Resolve the active migration replay failure.
3. Review environment configuration, secrets, logs, backups and recovery before production.
4. Replace mock authentication only after explicit user approval and production readiness review.

## Acceptance criteria
- Default development mode works without a live Supabase project.
- Live integration is opt-in and clearly separated from mock sessions.
- No privileged secret is exposed to browser code.
- Build, browser, PostgreSQL and live-deployment evidence are reported separately.
- No live database action occurs without explicit authorization.

## Evidence
`package.json`, `supabaseClient.ts`, `supabaseIntegration.ts`, `SETUP.md`, `.github/workflows/`, `supabase/baseline/README.md`, `render.yaml`.
