# SCMS Master Implementation Plan

**Repository:** [bock12/SCMS](https://github.com/bock12/SCMS)  
**Governing branch:** `main`  
**Plan status:** Active — living project control document  
**Last reviewed:** 2026-12-03  
**Current observed HEAD:** `a6cc2daf7b5fa9d7ae0ffbd5a37f8c5644b94588`

> This document is the canonical project roadmap. The companion [TASK-QUEUE.md](./TASK-QUEUE.md) is the operational source of truth for the next task. Every completed task must update both documents in the same completion checkpoint, including commit and validation evidence.

## 1. Product and development decisions

These decisions govern all tasks unless the user explicitly changes them.

- SCMS is for one church. Start with one branch while keeping the data model capable of supporting additional branches belonging to that church.
- Do not introduce a generic multi-tenant/organization model.
- Keep mock authentication and the mock Supabase-compatible client for development, including convenient demo login/user switching.
- Do not connect to, migrate, or deploy to live Supabase unless the user explicitly authorizes it.
- Real authentication, production-grade secret management and final production access hardening remain pre-production gates.
- Work directly on `main`; do not create feature branches or pull requests unless explicitly requested.
- Deliver small, coherent, dependency-aware changes. Run relevant automated tests and builds; use disposable PostgreSQL 17 for database/security integration validation where applicable.
- Report separately what was code-reviewed, unit-tested, built, browser/runtime-tested, validated against disposable PostgreSQL, and actually deployed. Never infer one from another.
- Never claim a workflow passed unless its run is verified against the exact commit being reported.

## 2. Delivery lifecycle

Every task follows this lifecycle:

1. **Select:** Read this plan and the task queue; verify current `main`, recent commits and relevant CI.
2. **Define:** Confirm scope, dependencies, acceptance criteria, security implications and files likely to change.
3. **Implement:** Make the smallest coherent change directly on `main`.
4. **Validate:** Run focused tests, relevant build/browser checks and disposable PostgreSQL checks when the change affects database behavior or security.
5. **Commit:** Commit only after the change is validated to the level appropriate for the task.
6. **Update plan:** Mark the task complete (or blocked), record commit SHA, changed areas, exact validation results and known gaps in both plan documents.
7. **Continue:** Select the next unblocked task. Do not silently skip a failed gate.

A task is **Complete** only when its acceptance criteria are met and evidence is recorded. A merged/committed change without its required validation is **Implemented — validation pending**, not Complete.

## 3. Project phases and gates

### Phase 0 — Governance and development foundation
- Maintain this plan and task queue as canonical project records.
- Preserve the agreed single-church/branch-ready model and mock development environment.
- Keep CI, migration replay and test fixtures reproducible.
- Gate: documented decisions, reliable build/test workflow, and no accidental live-service dependency.

### Phase 1 — Core church operations
- Membership directory and canonical member identity, including members without portal accounts.
- Role assignments and authoritative permission resolution with scope and expiry.
- Ministries, departments, rosters and leadership appointments integrated with membership.
- Attendance, events, resources, surveys and dashboard workflows.
- Gate: end-to-end module integration, consistent identity/permissions, and database-enforced protection for sensitive mutations.

### Phase 2 — Finance and accounting completion
- Canonical double-entry finance workflow for receipts and payments.
- Canonical mock finance state and adapter aligned with database RPC semantics.
- Approval, rejection, posting, idempotency, branch scope, transfers, reconciliation and reporting.
- Secure database routines, grants, RLS and PostgreSQL 17 lifecycle/security tests.
- Gate: mock and database workflows behave consistently; no legacy finance write path falsely represents a canonical posted transaction; browser and database validation pass.

### Phase 3 — Live broadcast and communications
- Review live broadcast management, stage authorization, prayer requests, recording history and reliability.
- Validate server-side authorization, provider configuration boundaries, failure/reconnect behavior and UI flows.
- Treat Render/LiveKit configuration as code/configuration only until separately deployed and runtime-verified.
- Gate: automated tests plus explicit staging/runtime verification before claiming operational streaming.

### Phase 4 — Multi-branch capability
- Activate additional branches within the same church.
- Add branch-level permissions, scoped administration, inter-branch workflows and consolidated reporting.
- Gate: branch isolation and cross-branch workflows validated in PostgreSQL and application tests.

### Phase 5 — Pre-production readiness
- Replace mock authentication with real authentication only when authorized.
- Review secure database access, secrets, deployment configuration, backups, observability, recovery and operational controls.
- Run a production security and privacy review.
- Gate: explicit user approval and production-readiness checklist; no live deployment is implied by completing earlier phases.

## 4. Cross-cutting definition of done

For each task, record and satisfy the applicable items:

- [ ] Scope and acceptance criteria are explicit.
- [ ] No regression to agreed product decisions or previously integrated modules.
- [ ] Authorization is enforced at the trusted data/API/database boundary for sensitive operations; UI hiding alone is not enforcement.
- [ ] Scope, ownership, lifecycle state, idempotency and audit behavior are considered where relevant.
- [ ] Unit/integration tests cover success, failure and security boundaries.
- [ ] Build and relevant browser/runtime checks are run where applicable.
- [ ] Database migrations replay from a clean PostgreSQL 17 database and relevant SQL security tests pass.
- [ ] No live Supabase connection/deployment was made without explicit authorization.
- [ ] Commit SHA, changed files, workflow run IDs/links, test outcomes and residual risks are recorded.
- [ ] Both plan documents are updated before the next task begins.

## 5. Task status vocabulary

- **Pending:** Not started.
- **In Progress:** Actively being implemented.
- **Implemented — validation pending:** Code committed or present, but required validation is incomplete.
- **Blocked:** Cannot proceed safely; blocker and decision required are recorded.
- **Complete:** Acceptance criteria and required validation passed with evidence.
- **Deferred:** Intentionally scheduled for a later phase by an explicit project decision.

## 6. How to resume from any chat

The user can say **“Continue SCMS from the master plan”**, **“Show the SCMS task queue”**, or simply **“Proceed.”**

On resumption:
1. Fetch this file and [TASK-QUEUE.md](./TASK-QUEUE.md) from `main`.
2. Verify the current `main` SHA and inspect commits since the recorded checkpoint.
3. Verify CI for the current SHA; do not rely on older run results.
4. Resume the highest-priority unblocked task in the queue.
5. Update both plan files after each completed task.

If these documents are unavailable in a future chat, retrieve them from the repository before asking the user to repeat project context. The repository documents—not a chat transcript—are authoritative for task ordering and status.

## 7. Change log

| Date (UTC) | Update |
|---|---|
| 2026-12-03 | Established canonical master plan and task queue. Recorded current observed `main` HEAD `a6cc2daf7b5fa9d7ae0ffbd5a37f8c5644b94588`; CI re-verification is the first gate. |
