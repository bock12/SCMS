# Module Plan — Bible School

**Assessment baseline:** `main` at `b4658e56e13ef0621891b9e28d04d188c923f1fb`  
**Status:** Planned / discovery required; no implementation located in the inspected repository tree.

## Purpose
Provide the church's Bible School administration and learner-facing workflows once the product requirements are defined.

## Current evidence
- No dedicated Bible School route, service, database table family, migration, or test was identified in the tracked repository inventory.
- This is a statement about the inspected codebase, not a decision to exclude the module.

## Requirements still to define
- Courses/classes and terms.
- Learner enrolment and membership linkage.
- Teachers/instructors and role permissions.
- Lessons, attendance and completion records.
- Assessments/certificates, if required.
- Whether materials are downloadable resources or structured learning content.
- Reporting, privacy, retention and branch scope.

## Dependencies
Membership identity; roles/permissions; events/calendar if class sessions use the calendar; resources; reporting.

## Next milestones
1. Confirm the Bible School business scope and user roles.
2. Produce workflow and data-model requirements before selecting architecture.
3. Define a small MVP and acceptance criteria.
4. Only then create schema, services, screens and tests.

## Acceptance criteria
To be defined with the product owner before implementation. Do not assume a full LMS or introduce learning-platform features without approval.
