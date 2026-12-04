# Implementation plan: GitHub Actions feed

- [x] 1. `parseRepo` with URL tolerance and clear errors. _Req 1.1–1.2_
- [x] 2. `mapConclusion` covering all conclusions; property test that it is total. _Req 2.4_
- [x] 3. `runFromGithub`: collapse attempts, retries from failed attempts, failed steps, durations, stable ids. _Req 2.2–2.7_
- [x] 4. `fetchGithubRuns` with branch/workflow/run-count options and error mapping. _Req 2.1, 3_
- [x] 5. Tests with an injected fake `fetch` (call shapes + rate-limit message).
- [x] 6. Dialog UI: repo, branch, runs, workflow, token (sessionStorage), example repos. _Req 1.3–1.4_
- [x] 7. Shareable URL state (without the token). _Req 1.5_
