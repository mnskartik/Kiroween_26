# Design: GitHub Actions feed

```mermaid
sequenceDiagram
  participant UI as GitHub dialog
  participant F as fetchGithubRuns
  participant API as api.github.com
  UI->>F: { repo, branch?, workflow?, runs, token? }
  F->>API: GET /repos/{o}/{r}/actions[/workflows/{wf}]/runs?status=completed&per_page=N
  API-->>F: workflow_runs[]
  par for each run
    F->>API: GET /runs/{id}/jobs?filter=all&per_page=100
    API-->>F: jobs[] (every attempt)
  end
  F->>F: runFromGithub(run, jobs) → Run
  F-->>UI: Run[] → buildSnapshot → scene
```

- **Cost:** 1 + N requests (13 by default). That fits the 60/h unauthenticated limit for a few loads; the token raises it to 5 000/h.
- **Why jobs, not tests:** the REST API has no per-test results. Jobs are the honest unit. Repos that want per-test graves upload the Vitest report instead, or run the Crypt reporter in CI.
- **Testability:** `fetchImpl` is injectable. Tests use a fake `fetch` returning canned responses, and never call GitHub.
- **Privacy:** the token is never put in the URL, logs or localStorage.
