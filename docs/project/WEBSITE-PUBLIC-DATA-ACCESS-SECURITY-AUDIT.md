# WEB-CMS-002 — Public Website Data Access & Security Audit

**Repository:** `bock12/SCMS`  
**Branch:** `main`  
**Reviewed baseline:** `26cf44ca4ee5efd2a9d004e8951c74ca2a29c5f7`  
**Scope:** Public Church Website reads, CMS reads, public submission RPCs, and related RLS/grants visible in repository migrations.  
**Method:** Static source and migration review only. No live database was queried.

## Executive summary

The public website already uses several well-designed, narrow SECURITY DEFINER read/write RPCs. The CMS, public giving submissions, contact inquiries, news subscriptions, media recordings, stream chat and shared prayer feeds generally use explicit RPC boundaries and revoke direct table access to sensitive records.

However, the public page still performs direct `SELECT *` queries against core operational tables. This creates a mismatch between the intended public data contract and the actual table-level privilege model. In addition, the current ministry table grants authenticated SELECT only, while the public website requests ministry data for anonymous visitors. The stream table also grants anonymous SELECT even though a safe broadcast RPC exists. These should be resolved before expanding the public visitor experience.

No application code or database migration was changed as part of this audit.

## 1. Public website read inventory

The data loader in `PublicChurchWebsite.tsx` issues these direct reads:

| Table | Query | Current application filtering | Audit result |
|---|---|---|---|
| `districts` | `select('*')` | No client filter before data enters state | Public contract not explicit in this component; database policy/grant needs a dedicated public projection review. |
| `church_branches` | `select('*')` | Filters inactive status in React | Public contract not explicit; client filtering is not an authorization boundary. |
| `events` | `select('*')` | Projects recurrence and upcoming cycles in React | Anonymous row policy allows upcoming/ongoing rows, but table-wide SELECT means every granted column on those rows is readable. |
| `ministries` | `select('*')` | Filters inactive status in React | Confirmed mismatch: migration revokes anon and authenticated privileges, then grants SELECT only to authenticated. The public anonymous visitor cannot rely on this query. Authenticated RLS is scope-aware, not a public-directory contract. |
| `branch_service_schedules` | `select('*')` | Explicit `is_active = true` and `is_public = true` filters | Good query predicate, but the database RLS policy must remain authoritative and should be tested independently. |
| `public_website_cms` | `select('*')` for singleton row | Row id = 1 | Public read policy intentionally exposes the CMS JSON document. Every field stored in that JSON must therefore be considered public. |
| `public_website_leaders` | `select('*')` | Sorts and client-filters unpublished rows | Anonymous RLS policy restricts to published rows. Authenticated policy also permits Super Admin to read unpublished rows. |

The same public loader calls `listPublicMediaBroadcasts` and `listPublicMediaRecordings`. The primary paths use dedicated RPCs; the broadcast service also has direct-table fallbacks.

## Remediation status — 2026-12-14

- **WEB-CMS-003A (Streams):** listPublicMediaBroadcasts() is RPC-only; anonymous direct public.streams SELECT is revoked by 20261214000100_revoke_anon_direct_streams_read.sql; mock behavior and public_media_anon_boundary.sql cover the boundary.
- **WEB-CMS-003B (Events):** public event reads use get_public_website_events() and a fixed projection; anonymous direct public.events SELECT is revoked by 20261214000200_public_website_events_rpc_boundary.sql; mock behavior and public_website_events_boundary.sql cover the boundary.
- **WEB-CMS-003C (Ministries):** public directory reads use get_public_website_ministries() and an explicit display-field projection; PUBLIC/anon direct table privileges are revoked by 20261214000300_public_website_ministries_rpc_boundary.sql; the operational table retains authenticated scope-aware reads. The public website service fails closed on RPC errors; mock behavior and public_website_ministries_boundary.sql cover the boundary.
- **WEB-CMS-003D (Districts & Branches):** baseline grants/policies verified (`districts` and `church_branches` are `authenticated`-only with `districts_authorized_read` and `branches_authorized_read`, zero `anon` policies/privileges). Public website reads now use `get_public_website_districts()` and `get_public_website_branches()` (`20261214000400_public_website_locations_rpc_boundary.sql`), omitting internal operational fields (`code`, `geofence_radius_meters`, `status`, timestamps) and sanitizing media URLs; `PublicChurchWebsite.tsx` consumes fail-closed `listPublicWebsiteDistricts` / `listPublicWebsiteBranches` (`publicLocationsService.ts`), mock RPC parity + `publicLocationsBoundary.test.ts` + `public_website_locations_boundary.sql` cover the boundary.
- **WEB-CMS-004 (Privacy, Consent & Abuse Controls — 2026-12-15):** `20261215000100_public_privacy_and_abuse_controls.sql` enforces `confidentiality_tier = 'pastoral_confidential'` isolation on `prayer` and `pastoral_care` enquiries (restricted to `super_admin` or active scoped `view_private_prayer_requests` stewards with assignee role eligibility checks), requires explicit `consent_confirmed = true` and SHA-256 hashed single-use unsubscribe tokens + non-enumerating email unsubscribe on church news (`unsubscribe_from_church_news`), shifts public giving recognition to opt-in (`is_public_recognition = false` default), and adds private rate-limit buckets, article-view cooldown deduplication, and payload-checked idempotency across `submit_public_contact_inquiry`, `subscribe_to_church_news`, `unsubscribe_from_church_news`, `increment_public_news_view`, `submit_public_giving_donation`, and `submit_public_event_rsvp`. Client services, UI, `supabaseClient.ts` mock parity, unit tests, and `supabase/tests/public_website_privacy_and_abuse_controls.sql` are wired locally and into `.github/workflows/test-supabase-baseline-postgres.yml`; CI PostgreSQL 17 replay is pending push/dispatch.
- **WEB-CMS-005 (Anonymous Visitor Browser Acceptance — 2026-12-17):** Added `browser-tests/public-website.pw.ts` (7 Playwright scenarios covering desktop/mobile navigation, `/portal` redirect boundaries, active-only locations/branch detail/ministries filtering, events RSVP and duplicate protection, media private/unpublished/credential exclusion and replay modal, contact validation/privacy notice/confidentiality tiers, news filtering/view cooldown/explicit consent/non-enumerating email and single-use token unsubscribe, and giving opt-in recognition/tabs/FAQs) and isolated GitHub Actions workflow `.github/workflows/public-website-browser.yml` (plus removed the dangling reference to deleted `browser-tests/playwright-input-smoke.pw.ts` from `.github/workflows/events-browser.yml`). Local Chromium Playwright run against the mock-mode Vite dev server passed (`7/7`), and `bun test` passed (`396/396`); CI workflow replay awaits push/dispatch.

These are repository implementations and local mock-mode checks, not proof of hosted database state. WEB-CMS-003C, WEB-CMS-003D, and WEB-CMS-004 application and SQL tests are wired into the disposable PostgreSQL 17 workflow, and WEB-CMS-005 is wired into `.github/workflows/public-website-browser.yml`; CI validation is pending. No hosted Supabase query, migration, or deployment was performed as part of this remediation.

## 2. Confirmed findings

### WEB-SEC-01 — Ministry directory is not anonymously readable (High functional priority)

`20261124180000_secure_ministry_definition_management.sql` revokes table privileges from anon and authenticated, then grants SELECT only to authenticated. Its `ministries_scoped_read` policy is also an authenticated policy and applies branch/access checks. `PublicChurchWebsite.tsx` nevertheless requests `ministries` using its public read client.

**Impact:** Anonymous visitors cannot depend on the public Social Groups/Ministries page loading the canonical directory. The component's client-side active-status filter does not fix the missing anonymous grant/policy.

**Recommended correction:** Add a narrow `get_public_website_ministries()` read RPC returning only approved public display fields for active/public ministry definitions. Grant EXECUTE to anon and authenticated; keep direct table access restricted. The RPC must enforce publication/active status and public branch visibility in SQL. Avoid simply granting anon SELECT on the full ministry table.

### WEB-SEC-02 — Events public read exposes all columns of qualifying rows (High security review priority)

`20261208000200_public_events_anon_read.sql` grants SELECT on `public.events` to anon and creates a row policy limited to `status IN ('upcoming', 'ongoing')`. The website queries `select('*')`.

RLS restricts which rows are visible; it does not restrict which columns can be selected. Because the table-level grant permits SELECT, an anonymous caller can request every column on each row allowed by the policy, not merely the fields rendered by the public page.

**Recommended correction:** Replace the anonymous table grant with a purpose-built `get_public_website_events()` RPC (or a carefully controlled public view with column-level grants). Return only the fields needed for the public calendar and RSVP flow, enforce status/publication/time-window rules in SQL, and remove the public page's direct table read. Keep authenticated operational event reads and write APIs unchanged.

### WEB-SEC-03 — Public broadcast table grant duplicates a safer RPC boundary (Medium security priority)

`20261208000300_public_media_centre_broadcasts.sql` grants SELECT on the entire `streams` table to anon and creates an RLS row policy for public streams in scheduled/live/ended/archived states. The migration also creates `get_public_media_broadcasts()`, which returns an explicit projection and excludes stream destination/credential tables. `listPublicMediaBroadcasts()` prefers the RPC but falls back to direct `streams` queries selecting a limited set of columns.

**Impact:** The fallback query itself selects a limited projection, but the table-level anon grant means callers are not constrained to that projection. The RPC is the safer and already implemented contract.

**Recommended correction:** Revoke anon SELECT on `public.streams`, drop the anonymous table policy, and make the client fail closed to an empty public feed if the RPC is unavailable. Retain the RPC as the only anonymous broadcast read path. Confirm authenticated operational reads are unaffected.

### WEB-SEC-04 — Branch and district public projection needs a conclusive database contract (Needs further verification)

The public page directly queries full rows from `districts` and `church_branches` and filters status only in React. The reviewed branch/district authorization migration defines authenticated district-scoped reads, but this audit did not establish a complete anonymous column-level/public projection contract for both tables.

**Recommended correction:** Inspect the complete baseline grants and policies, then expose narrow public branch/district read RPCs or views. Do not infer safety from the React status filter or from an authenticated-only policy.

## 3. Positive security controls verified

- **Website CMS:** `public_website_cms` and `public_website_leaders` have RLS enabled. Direct table writes are revoked. CMS and leadership changes use dedicated SECURITY DEFINER RPCs with empty search paths, active linked profile checks and Super Admin authorization. Anonymous leader reads are limited to published rows.
- **Service schedules:** The public query explicitly asks for active and public schedules. This is the correct shape, subject to database policy verification.
- **Public event RSVP:** Uses `submit_public_event_rsvp`; direct anonymous access to `event_registrations` is revoked. The routine validates the event and attendee input and returns a restricted receipt payload.
- **Contact enquiries:** The public submission table has RLS enabled and direct table privileges revoked. Anonymous callers use `submit_public_contact_inquiry`; staff list/update/delete operations are separate authenticated routines with permission/scope checks.
- **Giving submissions:** `public_giving_donations` has RLS enabled and all direct table access revoked. Public donation intent uses a SECURITY DEFINER RPC. The public recent-donor feed returns a limited display projection and excludes email, phone and payment reference fields.
- **News subscriptions and counters:** Subscriber and view-counter tables are locked down; public actions use explicit RPCs.
- **Broadcast recordings:** Public recordings use a narrow RPC that requires published/ready-or-archived recordings linked to public streams.
- **Stream chat and prayer display:** Public RPCs return visible chat and only prayer requests explicitly marked shared. They omit profile IDs and avoid returning private prayer requests.
- **Sensitive stream writes:** Chat and prayer submission operations use authenticated routines; stream management and destination/credential operations use separate protected routines.

## 4. Privacy and abuse-control gaps to resolve

### WEB-PRIV-01 — Prayer and pastoral-care contact categories share the general inquiry inbox

The public contact routine accepts `prayer` and `pastoral_care` categories in the same `public_contact_inquiries` table as general, first-visit and media enquiries. The staff list routine authorizes a broad set of member/branch permissions and then applies branch/district scope. The current schema and routine do not establish a separate pastoral-care confidentiality class or distinct pastoral assignment policy.

**Required decision:** Define who may read prayer and pastoral-care inquiries, whether they may be assigned to a named pastoral team, and how retention/deletion works. Until then, do not represent the public contact form as a confidential pastoral channel.

### WEB-PRIV-02 — News subscription lifecycle is incomplete in the reviewed migration

The reviewed subscription migration provides subscribe/reactivate behavior and stores subscriber email/name with direct table access revoked. It does not define a public unsubscribe/consent-confirmation flow in that migration. A separate delivery implementation may exist elsewhere; it must be mapped before claiming confirmed opt-in, unsubscribe, or campaign delivery.

### WEB-PRIV-03 — Public giving is a donation-intent record, not payment settlement

The public RPC records a donation submission with a chosen method and reference and returns a receipt code. This is not evidence that a payment provider charged or settled funds. The finance review/accounting workflow must remain the authority for verification and posting. The public recognition flag and consent UX should be reviewed to ensure public display is genuinely opt-in rather than default-on.

### WEB-ABUSE-01 — Public form RPCs need rate-limit and idempotency verification

The contact inquiry, event RSVP, giving submission, news subscription and public view-counter routines perform input validation and use controlled database functions. The reviewed migrations do not, by themselves, demonstrate effective per-IP/per-device rate limiting, bot mitigation, abuse monitoring or idempotency for all anonymous submission endpoints. These controls may be implemented at an Edge Function or provider layer; that layer needs a separate audit.

## 5. Prioritized implementation sequence

| Work item | Priority | Safe implementation | Status |
|---|---:|---|---|
| WEB-CMS-003A | P1 | Remove anonymous direct `streams` SELECT and client fallback; use the existing public media RPC only. Add PostgreSQL privilege assertions. | Implemented locally (`20261214000100_revoke_anon_direct_streams_read.sql`, `liveBroadcastService.ts`, `supabaseClient.ts`, `publicMediaCentre.test.ts`, `supabase/tests/public_media_anon_boundary.sql`); unit tests pass (`381/381`), CI PostgreSQL replay pending push/dispatch |
| WEB-CMS-003B | P1 | Add narrow public event projection RPC and remove anonymous direct `events` table SELECT. Add tests for allowed fields, status visibility and denial of direct anon table reads. | Implemented locally (`20261214000200_public_website_events_rpc_boundary.sql`, `eventManagementService.ts`, `PublicChurchWebsite.tsx`, `supabaseClient.ts`, `publicEventsBoundary.test.ts`, `supabase/tests/public_website_events_boundary.sql`); unit tests pass (`385/385`), CI PostgreSQL replay pending push/dispatch |
| WEB-CMS-003C | P1 | Add narrow public ministry directory RPC; retain authenticated scoped operational read policy. Add anon and authenticated tests. | Implemented locally (`20261214000300_public_website_ministries_rpc_boundary.sql`, `publicMinistryService.ts`, `PublicChurchWebsite.tsx`, `supabaseClient.ts`, `publicMinistryBoundary.test.ts`, `supabase/tests/public_website_ministries_boundary.sql`); CI PostgreSQL replay pending push/dispatch |
| WEB-CMS-003D | P1 | Verify branch/district baseline grants and policies; add narrow public district & branch projection RPCs and remove direct public page queries. | Implemented locally (`20261214000400_public_website_locations_rpc_boundary.sql`, `publicLocationsService.ts`, `PublicChurchWebsite.tsx`, `supabaseClient.ts`, `publicLocationsBoundary.test.ts`, `supabase/tests/public_website_locations_boundary.sql`); unit tests pass (`393/393`), CI PostgreSQL replay pending push/dispatch |
| WEB-CMS-004 | P1 | Define pastoral inquiry privacy and news consent/unsubscribe lifecycle; add abuse controls and test them. | Implemented locally (`20261215000100_public_privacy_and_abuse_controls.sql`, `types.ts`, `contactInquiryService.ts`, `publicNewsService.ts`, `publicGivingService.ts`, `eventRegistrationService.ts`, `AdminDashboard.tsx`, `ContactInquiriesAdminTab.tsx`, `PublicChurchWebsite.tsx`, `supabaseClient.ts`, `webPrivacyAbuseControls.test.ts`, `supabase/tests/public_website_privacy_and_abuse_controls.sql`); CI PostgreSQL replay pending push/dispatch |
| WEB-CMS-005 | P2 | Add end-to-end anonymous visitor browser tests for locations, ministries, events, media, contact, news and giving. | Implemented locally (`browser-tests/public-website.pw.ts`, `.github/workflows/public-website-browser.yml`); local Chromium Playwright mock-mode run passed (`7/7`), CI replay pending push/dispatch |

Each schema change must be covered by a disposable PostgreSQL test. Browser and build validation must be reported separately. No live Supabase action is included.

## 6. Verification limits

This is a repository static audit, not a live database penetration test. It does not establish the exact current privileges or policies in any hosted Supabase project, does not test anonymous HTTP requests against a deployed API, and does not verify Edge Function rate limiting, payment-provider settlement, email delivery or storage bucket configuration. Those require a disposable PostgreSQL replay and, later, explicitly authorized staging verification.

**Audit conclusion:** The current architecture has good RPC-based security foundations, but the public website still has direct table-read dependencies that should be replaced with narrow public projections before the Full Church Digital Platform work expands.
