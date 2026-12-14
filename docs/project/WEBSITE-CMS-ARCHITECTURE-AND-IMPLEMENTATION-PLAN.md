# SCMS Public Website and CMS — Architecture & Implementation Plan

**Repository:** `bock12/SCMS`  
**Branch reviewed:** `main`  
**Review baseline:** `34ef69eb5dcd6aba2af106f7cc98d0274a52a7d6` (2026-12-13)  
**Product direction:** Option B — Full Church Digital Platform  
**Status:** Architecture baseline; implementation phases are not yet signed off.

## 1. Product direction and governing principles

The SCMS public website is the public-facing digital platform of the church. It is not a separate church management application and must not become a second source of truth for operational data.

1. SCMS operational modules remain authoritative for branches, service schedules, ministries, events, broadcast records, giving and member identity.
2. The CMS owns public presentation: brand assets, public page copy, page composition, curated leadership profiles, news and media editorial content.
3. Public users may read only explicitly published/public data and submit narrowly defined public interactions.
4. Public submissions enter controlled workflows; they do not grant access to member records or directly create posted finance ledger entries.
5. Sensitive actions must be enforced by database policies and permission-checked routines, not only by hidden UI controls.
6. Preserve the mock authentication and mock Supabase-compatible development path. No live Supabase connection, migration, seed, write or deployment is authorized by this plan.
7. Build/unit tests, browser/runtime tests, disposable PostgreSQL tests and live provider/live Supabase verification are separate evidence categories.

The product is initially for one church and one branch, while preserving the existing same-church district/branch structure so additional branches can be supported without introducing generic multi-tenancy.

## 2. Existing implementation inventory

### 2.1 Public website and CMS

- `PublicChurchWebsite.tsx` implements the public site and routes for Home, About, Leadership, Locations, Ministries, Events, Media, News, Contact and Giving.
- `WebsiteCmsAdminTab.tsx` provides Super Admin-only editing for branding, homepage sections, page subtitles, leadership, social-group/location framing, media/news and contact/giving copy.
- `websiteCmsService.ts` loads/saves CMS content, manages leader profiles, sanitizes media/link URLs and supports image/audio upload paths.
- `supabase/migrations/20261207000500_public_website_cms.sql` creates the singleton `public_website_cms` record and `public_website_leaders`, enables RLS, grants public read access, revokes direct client table writes and exposes permission-checked Super Admin RPCs.
- CMS JSON is size-limited by the database routine. Leader profiles are stored in a separate table. News and editorial media items are currently represented in CMS JSON rather than dedicated content tables.
- CMS administration is restricted in the UI to Super Admin; the database routines independently require an authenticated active linked profile and church-wide Super Admin authorization.

### 2.2 Existing public engagement and operational integrations

| Public experience | Existing implementation / integration | Boundary to preserve |
|---|---|---|
| Locations and service information | Branch, district and branch service schedule data | Only active/public locations and public schedules are exposed. |
| Ministries / social groups | Ministry records and ministry membership workflows | Public directory reads approved groups; joining remains a member/authorized workflow. |
| Events and registration | Events module and `submit_public_event_rsvp` RPC via `eventRegistrationService.ts` | RSVP is not a church membership registration; event capacity/state checks belong to the trusted routine. |
| Contact and enquiries | `contactInquiryService.ts` and public inquiry RPCs | Public submissions are separate from member records and require controlled staff review. |
| News subscriptions | `publicNewsService.ts` and subscription RPC | Subscription and delivery/consent lifecycle must be handled separately. |
| Giving | `publicGivingService.ts`, public donation RPCs and giving receipt flow | A public donation submission is not a posted journal; finance verification and canonical accounting remain authoritative. |
| Live media | `liveBroadcastService.ts`, streams and recordings | Only public broadcasts/recordings are displayed; provider runtime and credential safety require separate verification. |
| Stream chat and prayer | Public stream chat/prayer routines and moderation workflows | Prayer/chat visibility, moderation and retention must be explicit; member-only experiences remain behind portal access. |

The current public website already has substantial interactive functionality. The next step is therefore an integration and assurance programme, not a wholesale rewrite.

## 3. Public information architecture

### Primary navigation
- Home
- About
- Ministries
- Media
- Events
- Giving

### Secondary navigation
- Leadership
- Our Locations
- News & Announcements
- Contact

### Public page responsibilities

| Route | Public content | Canonical source |
|---|---|---|
| `/` | Welcome, visit calls-to-action, featured news/events/media | CMS + published module records |
| `/about` | History, vision, mission, values | CMS |
| `/leadership` | Approved public leadership biographies | CMS leadership records |
| `/locations`, `/locations/:branchId`, `/branches/:branchId` | Districts, branches, addresses, public service times | Branch Management + Service Schedules |
| `/ministries` | Public ministry/social-group directory | Ministries module |
| `/events` | Public events and RSVP | Events module |
| `/media` | Public live streams, recordings and editorial media | Live Broadcasting + CMS media |
| `/news` | Approved church news and announcements | CMS editorial content |
| `/contact` | Office contact, enquiries and visitor contact | CMS + Contact Inquiry workflow |
| `/give` | Approved giving instructions and public donation entry | CMS giving copy + Giving/Finance workflow |

The public website must not expose member directory records, private event registrations, internal branch configuration, finance journals, approval notes, private stream credentials or pastoral case notes.

## 4. CMS administration structure

Keep a single website CMS entry point, organized around clear editorial responsibilities:

1. **Brand & identity:** church/site name, logo, theme assets and social sharing defaults.
2. **Page content:** homepage, About, page introductions, calls-to-action and section visibility/order.
3. **Leadership:** approved public profiles, portrait, biography, role label, publication state and ordering.
4. **News & announcements:** editorial draft, review, publication, expiry and archive lifecycle.
5. **Media library:** approved images, audio/video references, captions, attribution, visibility and reuse.
6. **Navigation & SEO:** page titles, descriptions, canonical URLs, social cards, sitemap/robots policy.
7. **Contact & visitor engagement:** contact details, enquiry categories, branch routing and visitor follow-up settings.
8. **Giving presentation:** approved giving instructions and public payment channel display; no ledger configuration or provider secret editing in the CMS.
9. **Publishing controls:** preview, draft/published state, scheduled publication, revision history and rollback.

Operational data (events, branches, service schedules, ministries, streams and finance) should be linked or selected from the owning module, not copied into independent CMS tables.

## 5. Data, storage and publishing architecture

### Retain
- `public_website_cms` for singleton site-wide/page presentation settings where the data is genuinely CMS-owned.
- `public_website_leaders` for curated public leadership profiles.
- Existing module tables and RPCs for operational content and public submissions.

### Introduce only when justified by the next implementation phase
- Dedicated news/article records with draft/review/published/archived states, slug uniqueness, publication windows and author/audit metadata.
- A media asset catalogue with metadata and references to Supabase Storage objects; avoid storing large base64 payloads inside CMS JSON.
- CMS revision/audit history and a preview/publish workflow.
- Per-page SEO metadata and sitemap generation.
- Delivery/consent records for news subscriptions if not already adequately represented by the existing subscription workflow.

### Storage rules
- Public assets must use a designated public bucket and safe content types/size limits.
- Private source files and provider credentials must never be exposed through public URLs or browser-readable configuration.
- Prefer Storage object references over base64 data URLs for production media. Retain any current local/mock fallback only for development.
- Validate URLs, content types, file sizes and image processing both client-side and at the trusted boundary.

### Publishing model
A CMS change should be previewable before publication. Public queries must select only published/active records. Publishing, unpublishing and deletion must be auditable and permission-checked. A draft must never become public because a client omits a filter.

## 6. Integration contracts

- **Branches / service schedules:** public site consumes active branches and explicitly public active schedules; branch administrators own operational details.
- **Ministries:** public site consumes approved/public ministries; member join requests and rosters remain in Ministries.
- **Events:** public site consumes public events and calls the existing RSVP routine. Capacity, registration windows, waitlists, cancellation and idempotency remain server/database responsibilities.
- **Live Broadcasting:** public site consumes public stream and recording metadata. Stage credentials, provider secrets, stream administration and webhooks remain server-side.
- **Contact / prayer:** general enquiries and prayer requests must be routed to distinct privacy classes. Prayer requests require a defined requester/pastoral visibility policy, moderation and retention schedule.
- **News:** editorial publication is distinct from subscriber delivery. Subscription confirmation, consent, unsubscribe and delivery retry need explicit lifecycle controls.
- **Giving:** public giving invokes the established donation submission path. Finance staff verify submissions and create/approve/post canonical accounting records through Finance; public website code must never insert ledger journals directly.
- **Identity:** public visitors remain anonymous unless a workflow explicitly requires portal authentication. Public submissions must not silently create member or portal accounts.

## 7. Security, privacy and abuse controls

- Enforce RLS on all public-facing tables and revoke broad direct DML grants.
- Use narrow RPCs/Edge Functions for public submission and privileged mutation; set safe `search_path`, qualify objects and restrict EXECUTE grants.
- Public reads must have explicit publication/visibility predicates and return only fields intended for public display.
- Validate all public inputs server-side; add rate limiting, abuse controls, duplicate/idempotency handling and bot mitigation for anonymous forms.
- Avoid leaking whether a private member, donor, prayer requester or event registrant exists.
- Separate general enquiries, pastoral care and confidential prayer request access.
- Keep donation payment/provider payloads and credentials in private server-side storage; distinguish submitted, verified, settled and posted states.
- Apply retention/deletion policies to enquiries, prayer requests, subscriptions, chat and uploaded media.
- Record who published or changed public content and when.
- Test anonymous, authenticated non-admin, branch-scoped admin and Super Admin behavior independently.
- UI hiding is usability only; it is not an authorization control.

## 8. Phased implementation roadmap

| Phase | Work package | Main outputs | Exit criteria |
|---|---|---|---|
| 0 | Architecture baseline (this document) | Inventory, boundaries, target IA, phased backlog | Architecture and product boundaries documented |
| 1 | CMS content/publishing foundation | Draft/published states, preview, revisions, audit trail, publication scheduling | Anonymous reads cannot see drafts; authorized publish/rollback tests pass |
| 2 | News and media library | Dedicated editorial records where needed, media metadata/storage references, captions/attribution | Safe upload, publish, archive and public read lifecycle validated |
| 3 | Visitor engagement | Visitor/first-visit journey, enquiry routing, prayer privacy and moderation | Public submissions are rate-limited, scoped, auditable and routed to authorized staff |
| 4 | Events and ministry integration | Public directory and RSVP acceptance; canonical module data | No duplicate operational records; RSVP and visibility rules tested |
| 5 | Media and streaming integration | Public live/replay catalogue, chat/prayer controls and provider runtime checks | Public/private visibility and provider operations verified in staging |
| 6 | Giving and payment integration | Public giving journey, receipts, finance review and reconciliation | No public ledger writes; submitted-to-posted lifecycle reconciles |
| 7 | Communications and subscriptions | Consent, confirmation, unsubscribe, delivery queue/retry and notification policy | Delivery is idempotent, auditable and privacy-compliant |
| 8 | SEO, accessibility and performance | Metadata, sitemap, structured data, accessibility, caching and monitoring | Core pages pass defined accessibility/performance checks |
| 9 | End-to-end acceptance | Security, browser, PostgreSQL and staging acceptance matrix | All required tests pass; production readiness separately approved |

## 9. First implementation priorities

Do not start by adding more public features. First close the publishing and assurance gaps that affect every page:

1. Map every public query and RPC used by `PublicChurchWebsite.tsx` to its exact RLS/policy/grant or trusted routine.
2. Verify that all public branch, schedule, ministry, event, stream, recording, news, leader and giving reads filter by publication/visibility in the database—not only in React.
3. Audit public form RPCs for anonymous EXECUTE scope, validation, rate limits, idempotency and privacy-safe responses.
4. Decide the editorial workflow and data ownership for news/media before introducing dedicated tables.
5. Replace production reliance on large base64 CMS assets with Storage-backed references and server-enforced upload constraints.
6. Add dedicated browser coverage for public visitor journeys and permission boundaries.

The first safe code change should be a read-only public-surface inventory/test harness, or a narrowly scoped regression test where an existing visibility gap is confirmed. Do not perform broad schema changes until the contracts above are mapped.

## 10. Acceptance checklist

- [ ] Public site routes and navigation work on desktop and mobile.
- [ ] Public pages show only approved/published data.
- [ ] Public data is sourced from canonical SCMS modules.
- [ ] CMS draft, preview, publish, unpublish and rollback are permission-checked and audited.
- [ ] Anonymous visitors cannot read private member, prayer, donor, registration or finance data.
- [ ] Public forms validate inputs, resist abuse and return privacy-safe receipts.
- [ ] Event RSVP respects event state, capacity, duplicate and cancellation rules.
- [ ] Giving submissions reconcile to finance review and posted ledger state without public ledger writes.
- [ ] Public media never exposes private stream credentials or unpublished recordings.
- [ ] News subscription consent and unsubscribe are implemented and verified.
- [ ] SEO, accessibility, responsive layout, performance and error states are tested.
- [ ] Unit, browser and disposable PostgreSQL tests pass independently.
- [ ] Staging provider checks are completed before any live streaming/payment capability is claimed.
- [ ] Live Supabase changes and production deployment require separate explicit authorization.

## 11. Current verification caveats

At review baseline `34ef69e`, the latest reported SCMS Events Browser workflow failed and the Finance PostgreSQL Validation workflow passed. The Events Browser failure is not evidence of a website CMS defect; it must be diagnosed separately. A passing Finance PostgreSQL workflow is limited to its disposable PostgreSQL test scope and does not establish live Supabase state or production provider connectivity.

The module plans also identify outstanding operational verification for live broadcasting, payment-provider settlement and prayer/notification publishing. These remain explicit dependencies rather than capabilities to assume from the presence of UI or source code.
