# Module Plan — Surveys and Feedback

**Assessment baseline:** `main` at `2026-12-20` (`CORE-SUR-001`)  
**Status:** Implemented — validation pending CI (`bun test` and build pass locally; PostgreSQL 17 CI replay awaiting push).

## Purpose
Allow authorized staff to create event surveys and eligible members to submit feedback atomically, with reliable response validation and reporting.

## Verified implementation
- `20261220000400_harden_atomic_event_survey_submission.sql` reaffirms revoked direct DML on all four `event_survey*` tables, adds `'yes_no'` to `event_survey_questions.question_type`, hardens `private.submit_event_survey` (active member check, `'active'` status, active window, scope check across `all_members`/`registrants`/`attendees`, duplicate guard, foreign-question guard, required-question guard, rating/choice/boolean shape checks, accepts both `'answer'` and `'answer_value'`), reaffirms `submit_event_survey_response`, and adds `save_event_survey` (normalizing `'published'` to `'active'`, preserving existing question IDs when responses exist) plus `delete_draft_event_survey`.
- `eventSurveyService.ts` and `memberEventSurveyService.ts` route authoring and submissions strictly through RPCs with direct table insert/delete fallbacks removed.
- `eventSurveyEligibility.ts`, `EventSurveysAdminTab.tsx`, and `AdminDashboard.tsx` align on `'active'` and `'published'` status filtering.
- `eventSurveyAtomic.test.ts`, `resourcesSurveysMockIntegration.test.ts`, and `supabase/tests/event_surveys_atomic_submission.sql` verify atomic rejection with zero leaked response rows, question ID preservation, and role/branch authorization.

## Gaps / cautions
- PostgreSQL 17 CI replay of `supabase/tests/event_surveys_atomic_submission.sql` awaits repository push/dispatch.

## Dependencies
Events; member identity/eligibility; role permissions (`manage_surveys`); branch scope.

## Next milestones
1. Verify `event_surveys_atomic_submission.sql` in PostgreSQL 17 CI on push.

## Acceptance criteria
- Only eligible respondents can submit during the active window.
- Submission and answers are atomic.
- Question/answer shape is validated.
- Authoring requires `manage_surveys` at the event branch.
- Negative authorization and duplicate-submission cases are covered.

## Evidence
`eventSurveyService.ts`, `onlineSurveyService.ts`, `memberEventSurveyService.ts`, `eventSurveyEligibility.ts`, `EventSurveysAdminTab.tsx`, `MemberEventSurveysPage.tsx`, `supabase/migrations/20261112000100_add_atomic_event_survey_submission.sql`, `supabase/migrations/20261220000400_harden_atomic_event_survey_submission.sql`, `supabase/tests/event_surveys_atomic_submission.sql`, `eventSurveyAtomic.test.ts`, `resourcesSurveysMockIntegration.test.ts`.
