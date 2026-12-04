# Requirements: GitHub Actions feed

## Introduction
Let anyone point Crypt CI at a GitHub repository and see its recent workflow runs as a graveyard, with no backend.

## Requirement 1: Connect to a repository
**User story:** As a developer, I want to type `owner/name` (or paste a URL) and see that repo's CI graveyard.

1. The system SHALL accept `owner/name`, `https://github.com/owner/name` and a trailing `.git` or `/`.
2. The system SHALL reject other input with "Repository must look like "owner/name"."
3. The system SHALL accept an optional branch, workflow file and number of runs (1–30, default 12).
4. The system SHALL accept an optional token, store it only in `sessionStorage`, and send it only to `api.github.com`.
5. The state SHALL be shareable via URL: `?source=github&repo=…&branch=…&workflow=…&runs=…` (never the token).

## Requirement 2: Map runs and jobs to graves
1. The system SHALL fetch completed workflow runs, then each run's jobs with `filter=all` (all attempts).
2. Each distinct job name in a run SHALL become one test. Its final attempt decides the outcome.
3. WHEN a job's final attempt passed after earlier failed attempts THEN its retries SHALL equal the number of failed attempts, so it haunts as a ghost.
4. Conclusions SHALL map as: success → passed; failure, timed_out, startup_failure → failed; everything else → skipped.
5. Failed steps SHALL become the cause-of-death messages; all steps are listed in the drawer; the job URL is linked.
6. Job duration SHALL be `completed_at − started_at`, or 0 if unknown.
7. Job identity SHALL be stable across runs (workflow path + workflow name + job name).

## Requirement 3: Errors
1. 404 → "Repository or workflow not found (private repos need a token)."
2. 401 → "GitHub rejected the token."
3. 403/429 → "GitHub API rate limit reached — add a token or try again later."
4. No completed runs → a clear message. The previous graveyard stays visible.
