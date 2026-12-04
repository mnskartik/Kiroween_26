# Data feeds

## 1. Vitest JSON (`--reporter=json`)

```bash
npx vitest run --reporter=json --outputFile=report.json
```

Upload `report.json`, or drag it onto the page. Accepted shape (the Jest-compatible output):

```json
{
  "startTime": 1730000000000,
  "testResults": [
    {
      "name": "/abs/path/src/math.test.ts",
      "status": "failed",
      "message": "",
      "assertionResults": [
        { "ancestorTitles": ["math"], "title": "adds", "status": "passed", "duration": 3, "failureMessages": [] }
      ]
    }
  ]
}
```

| Vitest field | Crypt CI |
| --- | --- |
| `testResults[].name` | `file`. Absolute prefixes are stripped up to `src/`, `tests/`, `test/`, `__tests__/` or `spec/`. |
| `ancestorTitles` | `suite` |
| `title` | `name` |
| `status` | `passed`/`pass` → passed; `failed`/`fail` → failed; anything else (pending, skipped, todo, disabled) → skipped |
| `duration` | `durationMs` (missing, NaN or negative becomes 0) |
| `failureMessages` | cause of death, with ANSI colours stripped |
| `retryCount` *(non-standard, optional)* | `retries` |
| file with `status: "failed"` and no assertions | one tombstone named "(file failed to load)" |

The built-in JSON reporter has no retry counts, so ghosts come from **flip history**. Upload several reports at once, or one after another, to build that history.

## 2. Crypt history (`crypt-ci/v1`), from `reporters/crypt-reporter.ts`

```bash
npx vitest run --reporter=default --reporter=./reporters/crypt-reporter.ts
```

Environment variables: `CRYPT_OUT` (default `public/crypt-results.json`) and `CRYPT_KEEP` (default 20 runs).

```json
{
  "format": "crypt-ci/v1",
  "runs": [
    {
      "id": "self-1796362508727",
      "source": "self",
      "label": "Local run · 2026-12-04 05:35",
      "startedAt": 1796362508727,
      "branch": "main",
      "commit": "abc1234",
      "url": "https://github.com/o/r/actions/runs/1",
      "tests": [
        {
          "id": "tests/a.test.ts › suite › name",
          "name": "name",
          "suite": ["suite"],
          "file": "tests/a.test.ts",
          "outcome": "passed",
          "durationMs": 4,
          "retries": 1,
          "failureMessages": []
        }
      ]
    }
  ]
}
```

- It uses Vitest's reporter API (`onTestRunEnd`, `TestCase.diagnostic().retryCount`), so tests that pass only on `retry` become ghosts straight away.
- It appends to the existing file and writes atomically (`.tmp` then rename).
- In GitHub Actions it labels runs `CI run #N` and links the run URL.
- Under `npm run dev`, `vite-plugin-crypt-live.ts` watches the file and pushes it over Vite's HMR socket (event `crypt:results`).

## 3. GitHub Actions

Dialog fields: repository (`owner/name` or URL), branch, workflow file, runs (1–30) and an optional token. URL form: `?source=github&repo=owner/name&branch=main&workflow=ci.yml&runs=12`.

Requests:

1. `GET /repos/{o}/{r}/actions/runs?status=completed&per_page=N[&branch=…]`, or `/actions/workflows/{workflow}/runs?...`
2. For each run: `GET /repos/{o}/{r}/actions/runs/{id}/jobs?filter=all&per_page=100`

| GitHub | Crypt CI |
| --- | --- |
| workflow run | `Run`, labelled `"{workflow} #{run_number} — {display_title}"` |
| job name, final attempt | one test, with `suite = [workflow]` and `file = workflow path` |
| earlier failed attempts of a job that finally succeeded | `retries`, so the job haunts as a ghost |
| `success` | passed |
| `failure`, `timed_out`, `startup_failure` | failed |
| `cancelled`, `skipped`, `neutral`, `action_required`, `stale`, `null` | skipped (dormant) |
| failed steps | cause of death: `Step 3 “Run tests” failure` |
| all steps | drawer "Steps" list |
| `completed_at − started_at` | `durationMs` |

Errors:

| Status | Message |
| --- | --- |
| 404 | Repository or workflow not found (private repos need a token). |
| 401 | GitHub rejected the token. |
| 403 / 429 | GitHub API rate limit reached — add a token or try again later. |
| no runs | No completed workflow runs found for that repository. |

Without a token GitHub allows 60 requests an hour per IP. One load costs 1 + N requests (13 by default).

## 4. Demo

`feeds/demo.ts` builds 54 tests across 12 files from a seeded PRNG (mulberry32). Each test has a personality: stable, breaks at night *k*, fixed at night *k*, flaky with probability *p*, passes-on-retry, or skipped. **Summon next night** generates night *n + 1* on demand. The same seed always produces the same story.
