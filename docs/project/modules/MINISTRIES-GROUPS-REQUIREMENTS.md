# SCMS Ministries, Departments and Groups — Requirements and Functionality Specification

- **Status:** Initial requirements agreed; detailed current-state assessment and implementation plan pending
- **Repository:** `bock12/SCMS` · default branch `main`
- **Discovery baseline:** `25d8ff8bed4799039715caf5924ee84e05acb171`
- **Product scope:** One church, initially one branch, with support for additional branches of the same church
- **Related modules:** Membership; Church and Branch Management; Authentication, Roles and Permissions
- **Execution status:** Discovery only. This document does not authorize application-code, schema, migration, or live database changes.

## 1. Purpose

The Ministries, Departments and Groups module organizes the church's service teams, fellowship groups, departments, cells and other approved ministry structures. It manages their organizational placement, leaders, participants, participation lifecycle, member requests, rosters and operational reporting.

The module must use the canonical church-person records established by Membership. A person may participate or serve without having a portal login. Ministry appointments and participation records are distinct from application role assignments and must never grant portal permissions implicitly.

## 2. Governing product decisions

The following decisions were approved during discovery:

1. **Cells are in scope.** Cells and small groups are included in this module, while retaining their distinct domain identity where appropriate. The existing schema already has separate `cells` and `cell_members` tables.
2. **Flexible organizational arrangements.** SCMS must support these arrangements without requiring every church to use every level:
   - Church → Ministry → Department → Team/Group
   - Church → Department → Team/Group
   - Branch → Ministry/Department → Team/Group
3. **Multiple concurrent leadership appointments.** A person may lead more than one ministry, department, fellowship or cell at the same time. Each appointment is independently scoped and has its own title, start date, status and history.
4. The product remains for one church, not a multi-tenant platform.
5. Branch scope must be consistent with the Church and Branch Management module. Church-wide structures may be supported where appropriate; branch-owned structures must respect their branch.
6. Ministry/group participation references canonical church-person records and does not require a portal account.
7. Appointments and participation do not assign, modify or imply system roles or permissions.

## 3. Functional scope

### 3.1 Organizational structures

Authorized users can:
- Create, view, update, activate, deactivate and archive ministries and departments.
- Create and manage fellowships, groups, teams and cells.
- Categorize structures and record their name, description, purpose, branch scope and relevant meeting details.
- Represent the approved optional hierarchy without forcing every entity to have a parent or child.
- View structures by church, branch and parent structure where applicable.
- Prevent invalid parent-child relationships, circular hierarchy, duplicate names/codes within the applicable scope, and assignment to inactive/archived parents.
- Preserve historical records when a structure is deactivated or archived.

The final entity taxonomy, parent-child model, and whether all group types share one table or use distinct domain tables must be resolved during the gap assessment and schema design. The current schema distinguishes ministries, departments and fellowships through `ministries.entity_type`, while cells use separate tables.

### 3.2 Branch and organizational scope

- A structure may be church-wide or assigned to a specific branch, subject to the approved module rules.
- A branch-scoped structure is visible and manageable only within the actor's effective authorization scope.
- District administrators may act only within their assigned district scope and its branches, where the relevant permission is granted.
- Branch administrators and leaders cannot manage structures in other branches merely because they hold a similarly named role.
- Moving a structure between branches is a controlled operation with validation and audit history; it must not silently move its participants or historical activity.
- Inactive or archived branches must not accept new structures or new operational assignments.

### 3.3 Leadership and appointments

- Appoint leaders and assistant leaders from canonical Membership records, including people without portal access.
- Support multiple concurrent appointments for one person across different structures.
- Each appointment records the structure, person, title/position, duties or responsibilities, scope, start date, optional end date, status, appointing actor and relevant reason/history.
- Support appointment, replacement, resignation, removal, suspension/leave where applicable, and reappointment.
- Validate that a person is eligible for the appointment and that the appointing actor has authority over the target structure.
- Preserve former appointments and their history rather than overwriting the record.
- A leader designation must not silently add a person to a system role, alter their portal role, or grant permissions.

### 3.4 Participation and rosters

- Add eligible church people to a ministry, department, fellowship, team or cell roster.
- Support active, inactive, on-leave and in-training participation states where appropriate to the entity type.
- Record join date, assigned participation role/title, duties, status, and the actor who made the change.
- Support roster search, filtering, member profile links and structure-level summaries.
- Prevent duplicate active participation records for the same person and structure unless an explicit business rule allows multiple distinct assignments.
- Preserve participation history when a person leaves, transfers, or a structure is archived.
- Membership in a structure is independent of household membership and portal account status.

### 3.5 Join and participation requests

- Allow eligible members with portal access to express interest in a structure.
- Capture preferred roles, availability, contact details and optional notes.
- Support pending, approved, declined and withdrawn request states, with review actor, timestamp and review note.
- Approval must create or activate the corresponding roster assignment in one protected transaction.
- Prevent duplicate pending requests and duplicate active assignments.
- Allow authorized reviewers to reopen a request where policy permits.
- A person without portal access can still be added to a roster by an authorized staff member.
- Notifications are supplementary; failure to send a notification must not leave the request or roster in an inconsistent state.

### 3.6 Cell and small-group operations

- Create cells/groups within an allowed church or branch scope.
- Record cell name, description, meeting location/day and lifecycle status.
- Appoint a cell leader and assistant leader from canonical Membership records.
- Manage cell participants and their participation status.
- Support a person participating in a cell while also belonging to ministries, departments or fellowships.
- Preserve cell and participation history when leaders change, members transfer or cells close.
- Any future reporting of cell attendance, pastoral care or outreach must integrate through explicit module contracts rather than duplicating cell membership data.

### 3.7 Reporting and directory integration

Provide authorized views and reports for:
- Structure directory by type, status and branch.
- Roster size and active/inactive participation.
- Current and former leadership appointments.
- Pending and completed join requests.
- Member affiliations across ministries, departments, fellowships and cells.
- Branch-level and church-wide summaries, subject to scope permissions.

Member Directory may display current affiliations and leadership titles, but the Membership module remains authoritative for person identity and the Authorization module remains authoritative for portal permissions.

### 3.8 Lifecycle and audit

- Prefer deactivation and archival over hard deletion.
- Block or warn on archival where active appointments, participants, pending requests or dependent operational records require resolution.
- Require explicit decisions for reassignment or closure; do not automatically move participants, appointments or history.
- Record actor, timestamp, action, target structure/person, scope, reason and safe before/after values for material changes.
- Audit creation and edits, branch/parent changes, appointments, roster changes, request reviews and lifecycle transitions.
- Protect audit records from ordinary client modification and restrict audit visibility by church/district/branch authorization.

### 3.9 Authorization and security

- Use the canonical Roles and Permissions model, including active assignments, effective permissions, expiry and scope.
- UI visibility checks are usability features only; sensitive reads and writes must be enforced by RLS, protected database functions/RPCs or trusted server operations.
- Review all direct table DML, RPCs, Edge Functions, grants and policies for the module.
- Prevent unauthorized cross-branch and cross-district reads or mutations.
- Validate parent structure, branch ownership, person eligibility and actor authority at the trusted boundary.
- Use secure `SECURITY DEFINER` routines only where necessary, with fixed safe `search_path`, schema-qualified objects and explicit EXECUTE grants.
- Do not expose broad direct DML grants as a shortcut.

## 4. Data ownership and integration boundaries

| Concern | Authoritative module |
|---|---|
| Person identity and membership status | Membership |
| Branch and district hierarchy/status | Church and Branch Management |
| Portal identity and effective permissions | Authentication, Roles and Permissions |
| Ministry/department/fellowship/cell definitions | Ministries, Departments and Groups |
| Participation and roster history | Ministries, Departments and Groups |
| Formal ministry/group leadership appointments | Ministries, Departments and Groups |
| Portal permissions for an appointed leader | Authentication, Roles and Permissions; never inferred from appointment |
| Attendance records | Attendance module, linked to the relevant structure where supported |
| Finance records and approvals | Finance module, linked by explicit branch/structure references where required |

Cross-module integrations must use stable identifiers and explicit contracts. They must not create competing copies of member identity, role assignments, branch scope or financial/attendance history.

## 5. Development and deployment constraints

1. Preserve the current mock authentication and mock Supabase-compatible client for development and demo user switching.
2. Keep mock behavior aligned with agreed business semantics, while documenting that mock checks do not prove PostgreSQL security.
3. Do not connect to, migrate, seed or deploy to live Supabase as part of discovery or implementation unless separately authorized.
4. Validate database work using a disposable PostgreSQL 17 environment and fresh-install baseline/migration replay where available.
5. Keep changes incremental and reviewable on `main`, with exact commit, test and build evidence.
6. Distinguish unit tests, application build, browser/runtime verification, disposable PostgreSQL results and live service state.

## 6. Acceptance outcomes

The module is not complete until:

- Approved structure types and optional hierarchy work consistently in UI, services, mock client and PostgreSQL.
- Church-wide and branch-scoped structures obey the agreed scope model.
- Leaders and participants are selected from canonical Membership records, including people without portal access.
- Multiple concurrent leadership appointments are supported with complete independent history.
- Appointments do not grant portal roles or permissions.
- Join request approval and roster assignment are atomic and secure.
- Cells and their rosters have lifecycle and scope behavior consistent with the module.
- Archival preserves history and handles dependent records safely.
- Sensitive reads and writes are protected at the database/trusted boundary.
- Audit visibility follows church/district/branch authorization.
- Unit, integration, security-negative, migration replay, mock parity and browser acceptance tests pass on the exact validated commit.
- No live Supabase state is claimed or changed without explicit authorization.

## 7. Open design questions for the gap assessment and schema review

These are not silently decided by this requirements document:

1. Whether teams/groups are first-class records, child structures, or roster subgroups.
2. Whether a department may belong to a ministry, and whether a department may also exist directly under the church or branch.
3. Whether fellowships share the same hierarchy and lifecycle constraints as service departments.
4. Whether cell membership permits only one active cell per person, or multiple concurrent cells.
5. Whether one person may hold multiple roles within the same structure simultaneously, beyond the approved multiple-leadership-across-structures rule.
6. Which lifecycle states are common to all structure types and which are entity-specific.
7. Which structure-level operational features (attendance, budgets, events, pastoral care) are in this module versus integrations with other modules.
8. Whether member-initiated leave/transfer requires approval for all entity types or only selected ones.

## 8. Discovery exit

This specification records the approved scope and product decisions. The next stage is a code-and-database gap assessment against the latest `main`, including current UI, services, schema, migrations, RLS, grants, RPCs, tests and cross-module consumers. The assessment will distinguish verified implementation from proposed requirements and unresolved design questions. No implementation is authorized until the assessment and subsequent detailed plan are reviewed and agreed.
