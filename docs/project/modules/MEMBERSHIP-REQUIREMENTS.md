# SCMS Membership Module — Requirements and Functionality Specification

- **Status:** Requirements agreed; household model decision approved
- **Product scope:** One church; initially one branch, with support for additional branches of the same church later
- **Related decisions:** ADR-0001 (Unified Member Directory and Optional Portal Access); ADR-0002 (Server-Side Member Directory Authorization)
- **Discovery baseline:** Repository code and module records reviewed through `main` at `46dc443096046e9b7fedeb6c5f998c89e396cdf8`; latest `main` documentation checkpoint: `4ef083c15961d5ff0cc54bc5e79284f6147203e4`

## 1. Purpose

The Membership Module is the church's authoritative system for registering and maintaining people who belong to or are associated with the church, managing their membership lifecycle, controlling optional portal access, processing membership transfers, organizing family/household relationships, and producing membership information and reports.

A church person must be representable whether or not they have an email address, portal login, or assigned application role.

## 2. Governing product and data decisions

1. SCMS currently represents one church, not multiple customer organizations or tenants.
2. The church starts with one branch. The data model and workflows must support additional branches of that same church later.
3. Every person has one stable canonical person/member ID.
4. The accepted canonical directory decision uses `profiles` as the person/member record. The stable profile ID is independent of authentication identity; `auth_user_id` is optional and nullable.
5. A person can be registered without an email address and without portal access.
6. Membership status and portal-account status are separate lifecycles.
7. Portal access is optional and is not created merely by creating a member record.
8. Role assignment is a separate authorization workflow. Registering or editing a member must not silently grant a role or permissions.
9. A person's branch cannot be changed through ordinary profile editing. Use the approved transfer workflow.
10. Archive/status workflows are preferred to deleting member records; historical relationships must remain attributable.
11. During development, mock authentication and the mock Supabase-compatible data client remain enabled. Do not connect to or deploy to live Supabase as part of this module plan without explicit authorization.

## 3. Users and permissions

The final permission catalogue is governed by the Authentication, Roles and Permissions module. Membership screens may use these capabilities for presentation, but database authorization must independently enforce access.

| User category | Expected membership capabilities |
|---|---|
| Super Admin / Admin | Church-wide member administration, subject to trusted active authorization |
| District Admin | Member administration only within assigned district scope, if districts are adopted as church administrative structures |
| Pastor | Member administration only within assigned branch scope |
| Finance Officer | No general directory access; only minimum member details required for authorized finance workflows |
| Leader / Worker | No general directory access by default; only explicitly granted minimum access |
| Member | Own profile and permitted self-service fields only |

Requirements:
- Read access must be limited to the minimum fields required by the task.
- Staff permissions must be evaluated using active database-backed role assignments and their church/district/branch scope.
- UI visibility is not security enforcement.
- Sensitive create, update, transfer, portal-lifecycle and household operations must use protected database APIs/RLS or equivalent trusted server-side enforcement.
- Record the actor, timestamp, action and relevant before/after state for sensitive lifecycle and administrative changes.

## 4. Functional areas

### 4.1 Member Directory and Records

The directory must:
- Register a new person/member through one staff-facing registration workflow.
- Support a person with no email address and no portal access.
- Capture and maintain the person's identity, contact and membership information.
- Display a member's complete authorized profile.
- Edit permitted personal and membership fields without changing the stable person ID.
- Search by name and available contact details.
- Filter by membership status and branch; additional filters may include registration date, baptism status and portal access.
- Display relevant ministry, department, cell, household and transfer relationships where the user is authorized.
- Detect likely duplicate email addresses and normalized phone numbers; define whether duplicates are blocked or require an authorized override.
- Archive and restore records through controlled lifecycle actions.
- Preserve historical references from attendance, events, ministries, welfare and finance-related records.

Minimum person/member information:
- Stable person ID.
- First and last name; optional middle/other names if agreed.
- Contact details: email and phone (email is not mandatory unless portal access is enabled).
- Date of birth, gender and marital status where collected by church policy.
- Address and emergency contact details, subject to an agreed privacy policy.
- Home branch.
- Membership date and membership status.
- Baptism status, date and officiant where applicable.
- Marriage date where applicable.
- Record creation/update metadata and actor attribution.

### 4.2 Membership Lifecycle

The module must maintain membership status independently from portal-account status.

Proposed membership statuses already identified in project discovery:
- Active
- Inactive
- Suspended
- Transferred
- Archived

Required lifecycle behavior:
- Authorized staff can change membership status with validation and an audit trail.
- A status change must not automatically suspend, delete or create portal access.
- Transferred status must be coordinated with the approved transfer workflow and destination branch.
- Archived records remain historically attributable and are not hard-deleted through ordinary UI actions.
- Re-activation/restoration rules and which roles may perform them must be explicit.
- Record reason, effective date and actor for status changes where appropriate.

### 4.3 Portal Access Management

Portal access is optional and distinct from church membership.

Required capabilities:
- Enable portal access for an existing member through an explicit invitation/provisioning workflow.
- Require a valid email address when portal access is enabled.
- Keep member registration possible when portal access is disabled and email is absent.
- Show portal access/account status separately from membership status.
- Support invitation, activation, suspension, reactivation and revocation as distinct states/actions.
- Revoke or suspend portal access without deleting the person's member record or changing membership status.
- Preserve the person record if an authentication identity is removed; clear the optional auth link rather than cascade-delete the person.
- Do not store plaintext passwords, temporary passwords or credentials in profile data or browser local storage.
- Do not assign an application role merely because portal access is enabled. Role assignment is managed by the authorization module.
- Audit portal lifecycle actions and prevent unauthorized self-escalation.

The exact real-auth provider, password recovery, invitation delivery and production session policies belong to the Authentication module. The Membership Module must integrate with those workflows without taking ownership of credentials.

### 4.4 Member Transfers

The transfer workflow must move a member between branches of the same church while preserving the stable person identity and history.

Required workflow:
1. An authorized requester selects the member and destination branch.
2. The system validates that the member is eligible for transfer and that the destination branch is active.
3. A transfer request records source branch, destination branch, requester, request date, reason and supporting notes/documents if the church adopts them.
4. The system prevents conflicting duplicate pending transfers for the same member.
5. An authorized reviewer checks the request.
6. The reviewer approves or rejects it with actor, timestamp and reason/notes.
7. Approval updates the member's home branch and transfer record atomically.
8. Rejection leaves the member's current branch and membership status unchanged.
9. Cancellation is allowed only under defined requester/manager rules and before completion.
10. The member's prior branch and transfer history remain available to authorized users.

Transfer integrity requirements:
- Request and review permissions must be checked against source and destination branch scopes as defined by church policy.
- No ordinary member edit may bypass the transfer workflow.
- Transfer must not delete attendance, event, finance, welfare or ministry history.
- The church must define what happens to active ministry, department, cell, leadership and household relationships on transfer. These should be reconciled explicitly, not silently discarded.
- Transfer lifecycle must be transactionally safe and auditable.

### 4.5 Family and Household Management

Family and Household Management is an approved part of the Membership Module scope.

Core principles:
- A household is a grouping of individual church people, not a replacement for individual member records.
- Every person retains their own stable member ID, membership status and optional portal identity.
- Household membership does not imply a shared login or shared permissions.

Required capabilities:
- Create, view, edit and archive a household record.
- Link and unlink individual member records to a household.
- Assign a household head or primary contact.
- Record relationships such as spouse, child, parent, guardian and dependant.
- Maintain shared household details such as address and primary contact details without overwriting an individual's personal contact data.
- View household membership from both the household and individual member profile.
- Support changes in household composition while preserving history where needed.
- Prevent accidental duplicate or contradictory household links according to the agreed household model.
- Apply privacy and authorization controls to sensitive household/family information.

Approved household model decision:
- A person may belong to **one active household at a time**.
- Members of one household may have **different home branches**.
- A household is not automatically moved when its head or another member transfers branch. Household identity and membership remain independent of each individual's home branch.
- Household membership is optional; creating a member does not require a household.
- Household records must preserve history when membership changes or a household is archived.

Still to be confirmed before the household work package is implemented:
- Required household fields and relationship types beyond the core spouse/child/parent/guardian/dependant set.
- Whether children/dependants without formal church membership are represented as member records or household-only people.
- Split/merge/dissolution policy and whether a household can be reactivated.
- Household-level address/contact precedence and privacy rules.

### 4.6 Membership Reporting and Administration

The module should provide authorized staff with reliable operational reports, initially including:
- Total registered people/members.
- Counts by membership status.
- New registrations over a selected period.
- Membership growth over time.
- Counts by branch when multiple branches are enabled.
- Baptism status/counts.
- Portal-enabled versus portal-disabled counts.
- Transfer requests by status and transfer history.
- Household counts and household composition summaries, subject to privacy controls.

Administrative capabilities to assess/confirm:
- Export of authorized member lists (CSV/Excel).
- Printable member profile or member card.
- Bulk import with validation, duplicate detection, preview and error report.
- Bulk status changes, if needed, with strict permission and audit controls.
- Saved report filters and date-range selection.

Reports and exports must respect the same data scope and field-level privacy controls as the directory. Export must not become a way to bypass RLS or branch restrictions.

## 5. Cross-module integrations

Membership is the canonical source for a person's identity and membership state. Other modules should reference the stable person ID rather than duplicate person records.

Expected integrations:
- Authentication: optional auth identity link and portal lifecycle.
- Roles and Permissions: separate scoped role assignments; no role writes from member registration.
- Church and Branch Management: valid home branch and transfer destinations.
- Ministries and Departments: membership/leadership affiliations linked to canonical person IDs.
- Cells: member participation and leadership links.
- Attendance: attendee identity and attendance history.
- Events: member registration/check-in; guest attendance may remain unlinked.
- Finance/Giving: member attribution where appropriate, with finance records remaining governed by Finance.
- Welfare: member case and assistance relationships with sensitive access restrictions.
- Reporting: scoped member counts and lifecycle data.

## 6. Business rules and validation

- Stable person ID never changes because of name, email, phone, portal status or branch transfer.
- A member record can exist without email, auth identity or portal access.
- Portal-enabled registration requires valid email and a supported invitation/provisioning operation.
- No credential is stored in member profile fields or local storage.
- Membership status and portal status are independent.
- Branch changes occur only through an approved transfer workflow.
- A transfer approval changes branch and transfer state atomically.
- No hard delete through ordinary directory workflows.
- Duplicate contact checks must be normalized and concurrency-safe.
- A role assignment is never inferred from ministry appointment or membership registration.
- All sensitive operations enforce actor permission and scope at the trusted database/server boundary.
- Household records group people; they do not replace individual person records.
- History from dependent modules must remain linked after archive, transfer or portal revocation.

## 7. Acceptance criteria

The module is accepted only when:
1. Staff use one registration workflow for all people.
2. Staff can register a person without email or portal access.
3. Portal access is explicitly optional and separately provisioned.
4. The directory uses one canonical person record and stable person ID.
5. Membership and portal lifecycles can change independently.
6. Role assignment is separate from member registration and editing.
7. Authorized staff can edit allowed member details without changing identity.
8. Branch changes cannot bypass the transfer workflow.
9. Transfers are authorized, audited, atomic and preserve history.
10. Household records can group individuals without replacing their identities; all household policy decisions are resolved.
11. Directory search, filters, reports and any approved export/print functions work within the actor's scope.
12. Sensitive data reads and writes are protected by database/server authorization, not only UI checks.
13. Mock development workflows remain usable without connecting to live Supabase.
14. Automated tests cover service behavior, lifecycle transitions, authorization, scope, duplicate handling and integrations.
15. Browser acceptance verifies complete staff workflows; PostgreSQL security/integration tests verify actual database enforcement.
16. Production readiness is not claimed until real-auth browser acceptance and production security review are completed.

## 8. Decisions to confirm before implementation planning

The following are deliberately left open for product-owner confirmation:
- Whether the proposed membership statuses are all required and what each means operationally.
- Whether membership status changes require approval and/or supporting reasons.
- Household policy questions listed in section 4.5.
- Whether export, bulk import, member cards and printable profiles are first-release requirements.
- Which member fields are mandatory, optional or sensitive.
- Duplicate contact override policy.
- Exact transfer eligibility, reviewer and ministry/cell/leadership reconciliation policy.
- Whether districts affect membership administration in the first release or only later.
