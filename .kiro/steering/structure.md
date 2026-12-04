---
inclusion: always
---

# Project structure

```
src/
  domain/      pure logic: types, classify (spirits), history (snapshots/stats),
               layout (deterministic plots), vitest + github parsers
  feeds/       data sources: demo generator, loaders (self / upload / GitHub)
  scene/       three.js: Crypt (renderer, camera, reconciliation, picking), entities (meshes)
  ui/          DOM panels: health/moon, timeline, details drawer, ledger, toasts, formatting
  main.ts      state + wiring + keyboard + live feed
  styles.css   all styles, mobile-first breakpoints at 1100 / 820 / 560 px + short-landscape
reporters/     crypt-reporter.ts — Vitest reporter writing public/crypt-results.json
tests/         Vitest + fast-check (arbitraries.ts holds shared generators)
docs/          architecture, data feeds, Kiro write-up, submission text, demo script
.kiro/         steering, specs, hooks, MCP settings, custom agent
```

Naming: spirits are `plant | tombstone | ghost | dormant`. User-facing labels are `Alive | Dead | Haunting | Dormant` (`SPIRIT_LABEL`). Do not invent new names.
