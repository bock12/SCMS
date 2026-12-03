# Module Plan — Surveys and Feedback

**Assessment baseline:** `main` at `b4658e56e13ef0621891b9e28d04d188c923f1fb`  
**Status:** Survey UI and atomic database submission foundation present; client/database contract alignment remains open.

## Purpose
Allow authorized staff to create event surveys and eligible members/guests to submit feedback, with reliable response validation and reporting.

## Verified implementation
- Admin and member survey screens exist.
- Survey services include authoring, online and member-facing paths.
- Database includes surveys, questions, responses and answers.
- A private atomic survey submission routine and eligibility tests exist.
- Event-survey eligibility and mock integration tests exist.

## Gaps / cautions
- The security audit identifies a mismatch between the online service's public RPC name/payload and the private baseline routine.
- Direct response/answer INSERT and compensating DELETE fallbacks must not bypass the atomic database contract.
- Survey authoring tables are not broadly writable; no broad grants should be added.

## Dependencies
Events; member identity/eligibility; role permissions; branch scope.

## Next milestones
1. Align public client wrapper and payload contract to the private atomic routine.
2. Remove direct response/answer DML fallback.
3. Define protected survey/question authoring operations.
4. Test eligibility, date windows, required questions, answer validation and reporting.

## Acceptance criteria
- Only eligible respondents can submit during the active window.
- Submission and answers are atomic.
- Question/answer shape is validated.
- Authoring requires manage_surveys at the event branch.
- Negative authorization and duplicate-submission cases are covered.

## Evidence
`eventSurveyService.ts`, `onlineSurveyService.ts`, `memberEventSurveyService.ts`, `EventSurveysAdminTab.tsx`, `MemberEventSurveysPage.tsx`, `supabase/migrations/20261112000100_add_atomic_event_survey_submission.sql`, `supabase/tests/`, `docs/security/SCMS-DATA-MUTATION-AUTHORIZATION-AUDIT-2026-11-17.md`.
