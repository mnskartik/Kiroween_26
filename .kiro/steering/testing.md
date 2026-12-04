---
inclusion: fileMatch
fileMatchPattern: ["src/domain/**", "tests/**", "reporters/**"]
---

# Testing strategy

- Use **property-based tests (fast-check)** for anything in `src/domain`. Shared generators live in `tests/arbitraries.ts`.
- Use example tests for named scenarios that explain behaviour ("pass → fail → pass haunts as a ghost").
- Properties that must always hold:
  - `classify` returns exactly one known spirit; skipped latest ⇒ dormant; failed latest ⇒ tombstone | ghost.
  - Skipped or missing history entries never change the verdict.
  - `flakiness ∈ [0,1]`; it is 0 for a single break or fix and > 0 iff there are ≥ 2 flips.
  - `buildSnapshot`: one grave per id, independent of input order, graves only from the flake window.
  - `layoutGraves`: every grave placed once, no overlaps, deterministic, plots disjoint.
  - Parsers never throw on odd-but-valid shapes and never produce negative or NaN durations.
- Network code takes an injectable `fetchImpl`; tests never hit the real GitHub API.
- `npm run test:crypt` runs the same suite through the Crypt reporter so the app can render its own tests.
