# Design: Crypt CI core

## Overview
A static single-page app. Pure domain functions turn **runs** into **graves**; the scene reconciles graves into three.js entities; the HUD renders the same snapshot as DOM.

```mermaid
flowchart LR
  subgraph Feeds
    D[Demo generator] --> R
    U[Upload JSON] --> P[parseAnyReport]
    S[crypt-results.json] --> P
    G[GitHub REST] --> GH[runFromGithub]
    P --> R[(Run[])]
    GH --> R
  end
  R --> B[buildSnapshot]
  B --> C[classify + flakiness]
  B --> SN[CryptSnapshot]
  SN --> L[layoutGraves]
  L --> SC[Crypt scene<br/>three.js + GSAP]
  SN --> H[HUD: health, timeline,<br/>drawer, ledger]
  VR[Vitest + crypt-reporter] --> S
  VP[Vite plugin: crypt-live] -. HMR event .-> H
```

## Data model
- `TestResult { id, name, suite[], file, outcome, durationMs, retries, failureMessages[], url?, notes? }`
- `Run { id, source, label, startedAt, tests[], url?, branch?, commit? }`
- `Grave { id, name, file, suite, spirit, latest, history[], flakiness }`
- Identity: `id = [file, ...suite, name].join(' › ')`. For GitHub: `[workflowPath, workflowName, jobName]`.

## Key decisions
| Decision | Why |
| --- | --- |
| Flip-count flakiness over a 10-run window | Works for any source, even without retry data, and old flakiness is forgiven. |
| The first flip is not flakiness | A break or a fix is a real change. Flagging it as flaky would cry wolf. (A property test caught the earlier formula scoring `[P,F]` as 100 % flaky.) |
| Carry-forward snapshot | Partial runs (watch mode, multi-workflow repos) still show the whole yard. |
| Deterministic layout from ids | Graves don't jump between runs, so position becomes something people can remember. |
| Aspect-aware yard shape | Portrait phones get a tall yard that fills the screen. |
| Shared geometries/materials | Hundreds of graves at 60 fps; only ghost materials are per-entity. |
| Invisible hit cylinders for picking | Thin stems are hard to tap; cylinders give generous touch targets. |
| CSS for panel open/close, GSAP for content | Transforms differ per breakpoint (side vs bottom sheet); CSS handles that cleanly. GSAP drives the expressive motion. |
| Adaptive fog density | Keeps the yard readable from far away and moody up close. |

## Scene reconciliation (`Crypt.setGraves`)
1. Compute layout for the new graves.
2. Graves no longer present sink and are disposed.
3. New graves rise with staggered `back.out`.
4. Existing graves tween to new positions; if their spirit or flakiness changed, `morph()` runs the death/rise timeline.
5. Plots, fireflies (∝ plants) and the moon colour are refreshed.

## Error handling
`FeedError` carries user-facing messages (bad file, rate limit, 404, bad token). Network or abort errors never leave an empty yard; we fall back to the demo.

## Testing strategy
See `.kiro/steering/testing.md`. Property tests: classify, flakiness, snapshot, layout, parsers. Example tests: named stories and API mapping.
