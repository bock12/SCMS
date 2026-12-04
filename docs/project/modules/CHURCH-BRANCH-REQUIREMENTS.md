# Church and Branch Management — Requirements and Functionality Specification

**Status:** Draft for product-owner review  
**Repository baseline:** `main` at `8e0db0231e9b86c4dd7affcf55bfed5205355735`  
**Module boundary:** One church, with one initial branch and support for additional branches of that same church.

## 1. Purpose

Provide a reliable place to maintain the church's identity and operating configuration, its branches, optional district groupings, and the governance relationships needed to administer those locations. The module is the source of truth for church and branch structure used by membership, roles and permissions, finance, attendance, events, ministries, welfare and reporting.

This is not a multi-tenant product. A church is the single top-level ownership boundary. Adding branches later must not create separate church tenants.

## 2. Product principles and known constraints

1. One church owns all church settings, districts and branches.
2. The initial setup has one active main branch. Additional branches may be introduced later, after branch-scoped workflows and authorization are verified.
3. A branch belongs to at most one district. District assignment is optional in the current architecture.
4. Districts group branches; they do not represent separate churches or tenants.
5. A member's home branch is independent of household membership. Branch changes are performed through the approved Membership transfer workflow, not by editing a member's branch directly.
6. Branch/district leadership appointments are distinct from portal role assignments. An appointment must not silently grant application permissions.
7. Role and permission scope is authoritative. Hiding a button or tab is not a security boundary.
8. Keep mock authentication and the mock Supabase-compatible client for development. No live Supabase connection, deployment, or production data operation is authorized by this discovery.
9. Preserve history for structural and governance changes where records are operationally significant; do not casually hard-delete branches or referenced districts.

## 3. Functional areas

### 3.1 Church identity and profile

Maintain one canonical church profile, including:
- Church name and display/subtitle branding.
- Senior pastor or principal church leader display information.
- Official contact details: email, phone, postal address, city and country.
- Logo and website.
- Mission/vision or descriptive statement.
- Brand primary and secondary colors.
- Church service-time information.
- Church-level location coordinates and geofence configuration, if church-wide rather than branch-specific operation is retained.

Requirements:
- Church profile values must have one authoritative persistence source.
- Changes must survive reloads and be reflected consistently in the header, branding, settings and dependent features.
- Validate and normalize contact, URL, color, location and geofence values.
- Keep church-level settings separate from branch operational details.
- Define who can view and who can edit each setting; sensitive governance changes require server/database enforcement.

### 3.2 Branch directory and lifecycle

Maintain branches belonging to the church, with:
- Name and stable unique code.
- Optional district assignment.
- Address, city, state/region and country.
- Operational contact details (phone/email), where supported.
- Optional geographic coordinates.
- Main-branch designation and branch status.

Required workflows:
- View and search branches; filter by district and status.
- Create and edit a branch through a validated service contract.
- Activate, deactivate, and archive a branch according to an approved lifecycle.
- Prevent unsafe deletion when members, finance records, attendance, events, ministries, leadership appointments or other records still reference the branch.
- Show branch-level summary information without exposing unnecessary personal data.
- Make the initial branch bootstrap deterministic and idempotent.

A branch's status must be considered by dependent workflows. Inactive or archived branches must not accept new membership assignments, new scoped role assignments, or new operational records unless an explicitly approved exception exists. Existing history remains readable to appropriately authorized users.

### 3.3 District directory and lifecycle

Districts are optional groupings of branches within the one church.

Required workflows:
- View, search and edit district name, region, country, description and status.
- Create a district only for users with church-wide branch-management authority.
- Assign or reassign branches to districts only through a validated operation that checks both source and destination scopes.
- Support an empty district where needed for setup or administration.
- Prevent destructive deletion while branches or other dependent records remain attached.
- Preserve district and branch history when status or grouping changes.

District-level administrators may manage only the districts and branches covered by their effective role assignment. District-scoped administrators must not create districts, change church-wide settings, or change church-wide main-branch designation unless they separately hold the required church-scoped permission.

### 3.4 Branch and district governance

Provide authorized administration for:
- Viewing effective branch and district leadership appointments.
- Appointing a church member to a branch- or district-scoped leadership position.
- Recording appointment title, responsibilities, effective dates, end date, status and end reason.
- Ending an appointment while preserving its history.
- Viewing leadership coverage and branch/district summary indicators.

Governance rules:
- Appointment is not equivalent to a portal role or permission grant.
- Portal access and role assignment remain governed by Authentication, Roles and Permissions.
- Only members from the canonical Member Directory may be appointed.
- Scope and appointment dates must be validated by a trusted service/database operation.

### 3.5 Scope-aware administration and access

Use the established permission and role-assignment model:
- `manage_branches` for branch/district administration, resolved at church, district or branch scope as supported by the permission model.
- `manage_roles` for role-assignment actions, independently of branch-management rights.
- Church-scoped administrators can manage church-wide structure.
- District-scoped administrators are constrained to their assigned district.
- Branch-scoped users cannot modify another branch or move records across scopes without explicit authority.
- All protected mutations must be checked by database policies or narrowly scoped protected RPCs; client-side permission calculations are presentation support only.
- Fail closed when actor identity, assignment status, effective dates, role status or scope cannot be established.

### 3.6 Cross-module branch ownership and reporting

Branch identity must be stable and consistently consumed by:
- Member home-branch and transfer records.
- Scoped role assignments and permission resolution.
- Ministries, departments, cells and leadership.
- Attendance sessions and records.
- Events and event registrations where branch-scoped.
- Finance documents, journals, budgets, requisitions, giving and reports where branch-scoped.
- Welfare and other branch-owned operations.
- Consolidated church-wide dashboards and reports.

Requirements:
- Each module must define whether a record is church-wide, district-scoped or branch-scoped.
- Cross-branch operations must validate both source and destination scopes.
- Consolidated reports must reconcile to the underlying branch records and must not bypass row-level authorization.
- Branch changes must not silently rewrite historical financial, attendance or membership records.

## 4. Non-functional requirements

- **Integrity:** enforce unique branch codes and valid district/branch relationships; prevent conflicting main-branch designations according to the agreed rule.
- **Security:** database-enforced scope checks, least-privilege grants, safe SECURITY DEFINER functions with fixed search paths, and explicit EXECUTE grants.
- **Auditability:** record who changed church settings, branch/district details, status, district assignment and leadership appointments, with timestamps and meaningful reasons for lifecycle changes.
- **Reliability:** idempotent bootstrap; atomic structural operations; deterministic mock behavior aligned with PostgreSQL constraints and RPC semantics.
- **Usability:** responsive admin interface, clear status and scope indicators, confirmations for consequential actions, and useful validation errors.
- **Compatibility:** preserve the mock auth/mock data development workflow; do not require live Supabase.
- **Privacy:** branch and district summary views should avoid exposing member PII when aggregate counts suffice.

## 5. Out of scope for this module

- Multi-tenant or multiple independent church organizations.
- Real authentication activation, live Supabase connection or production deployment.
- Member registration, member lifecycle and member transfers (owned by Membership).
- Defining or assigning portal roles and permissions (owned by Authentication, Roles and Permissions).
- Full financial configuration and accounting (owned by Finance).
- Detailed event, attendance, ministry or welfare workflows beyond their branch ownership contracts.
- Public-facing church website/CMS functionality.

## 6. Acceptance criteria

1. Exactly one church-level settings record is authoritative.
2. A fresh development setup can initialize one church and one active main branch without creating duplicates on replay.
3. Branch and district records can be read and managed only through authorized, scope-checked workflows.
4. Districts remain optional; a branch can be standalone or belong to one district.
5. Branch and district status/lifecycle changes preserve dependent history and prevent unsafe new activity.
6. Main-branch and district-HQ rules are unambiguous and enforced by database constraints and protected operations.
7. Leadership appointments retain history and do not create or alter portal role assignments.
8. Branch-scoped data is isolated, and authorized church-wide reporting reconciles to branch-level records.
9. Mock tests and disposable PostgreSQL tests cover authorized and unauthorized actors, invalid scope, inactive/archived branches, duplicate bootstrap, and cross-branch operations.
10. No test or documentation claim implies that live Supabase is connected or that a migration is deployed.

## 7. Confirmed product decisions

The product owner approved the following decisions on 2026-12-04. These govern the implementation plan:

1. **Districts:** Retain districts as an optional grouping layer in the first release. Branches may remain standalone.
2. **Main branch vs district HQ:** Enforce exactly one active church-wide main branch. Each district may independently have one district HQ branch. A district HQ is not a second church-wide main branch; model these as distinct concepts/fields or equivalent constraints.
3. **Branch lifecycle:** Prefer deactivation and archival over deletion. Existing branches should not be hard-deleted once created. Reactivation is allowed only through an authorized, audited workflow after validation of dependencies and readiness to resume operations.
4. **Branch settings:** Support branch-specific contacts, service times and locations. Church identity and branding remain church-wide. Other branch-specific operational settings (such as logo/geofence) must be justified by module requirements rather than copied automatically.
5. **Church profile leadership:** Senior pastor information in church branding is descriptive display information. Formal leadership appointments remain separately governed records and do not silently update branding or portal roles.
6. **Initial setup:** Require one active church-wide main branch before setup is considered complete. Setup must be idempotent. The implementation plan must define and validate the minimum required church and branch fields.
7. **Country and currency:** Church country and base currency are configured at church level. Branch country inherits the church country by default but can be overridden. Branches do not independently set the church's accounting base currency.
8. **Audit visibility:** Church administrators may view church-wide structural/settings audit history. District administrators may view only history within their assigned districts. Branch-scoped users receive no broader governance audit access unless separately authorized.

## 8. Dependencies

- Authentication, Roles and Permissions: effective scoped authorization.
- Membership: canonical member identity and transfer workflow.
- Finance: branch ownership and church-wide currency/accounting configuration.
- Attendance and Events: branch-specific operations and location rules.
- Ministries and Departments: branch/district scope.
- Reporting: consolidated metrics and reconciliation.

## 9. Source references

- `BranchesAndDistrictsTab.tsx`
- `branchManagementService.ts`
- `churchProfileService.ts`
- `types.ts` (`ChurchBranch`, `District`, `ChurchProfile`)
- `supabase/schema.sql`
- `supabase/migrations/20261124130000_align_branch_district_membership_architecture.sql`
- `supabase/tests/branch_district_membership_alignment.sql`
- `branchGovernance.test.ts`
- `supabase/baseline/church-bootstrap.template.sql`
