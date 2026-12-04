# Architecture

Crypt CI is a static single-page app with no backend. Data flows one way:

```mermaid
flowchart TD
  subgraph Sources
    demo[feeds/demo.ts<br/>seeded nightly history]
    up[Upload / drag-drop<br/>Vitest JSON or crypt-ci/v1]
    self[public/crypt-results.json<br/>written by crypt-reporter]
    gh[GitHub REST<br/>runs + jobs?filter=all]
  end
  demo & up & self & gh --> runs[(Run[])]
  runs --> snap[domain/history.buildSnapshot]
  snap -->|per test| cls[domain/classify<br/>spirit + flakiness]
  snap --> graves[(Grave[])]
  graves --> layout[domain/layout.layoutGraves]
  layout --> scene[scene/Crypt.setGraves<br/>reconcile + GSAP]
  graves --> hud[ui/panels<br/>moon · counts · drawer · ledger]
  reporter[reporters/crypt-reporter.ts] --> self
  plugin[vite-plugin-crypt-live.ts] -. "HMR: crypt:results" .-> main[main.ts]
  main --> runs
```

## Layers

| Layer | Files | Rules |
| --- | --- | --- |
| Domain | `src/domain/*` | Pure and deterministic, with no DOM or three.js. Property-tested. |
| Feeds | `src/feeds/*` | Fetch, read and generate data. Throw `FeedError` with user-facing text. |
| Scene | `src/scene/*` | Owns WebGL. Shared geometries and materials. GSAP for all motion. |
| UI | `src/ui/*`, `index.html`, `styles.css` | DOM only. Escapes all report text. |
| Wiring | `src/main.ts` | State, URL, keyboard, live feed. |

## The spirit classifier

```
classify(latest, history):
  latest skipped                      → dormant
  latest passed and retries > 0       → ghost
  flips(last 10 decided runs) ≥ 2     → ghost
  latest failed                       → tombstone
  otherwise                           → plant

flakiness(history) = 0                               if decided < 3 or flips < 2
                   = (flips − 1) / (decided − 2)     otherwise
```

`decided` counts only passed and failed runs. Skipped or missing runs neither break nor extend a streak.

## Snapshots

`buildSnapshot(runs, i)` normalises runs (sorts by time, de-duplicates by id), takes the 10-run window ending at `i`, and creates one grave per test id seen in that window, using its newest result. This "carry-forward" keeps partial runs (watch mode, repos with several workflows) from emptying the yard.

## Layout

One plot per file. Each plot is a grid of `ceil(sqrt(n·1.4))` columns with spacing 1.6. Plots are packed into rows whose target width is `sqrt(totalArea · aspect)` (aspect clamped to 0.55–1.8), so portrait phones get a tall yard. Each grave gets a small deterministic jitter and yaw from an FNV-1a hash of its id, which makes the yard feel hand-planted while staying stable between runs.

## Scene

- **World**: exp² fog whose density adapts to camera distance, a hemisphere light, a shadow-casting moon light, undulating ground, procedural dead trees, and fireflies whose count is proportional to the number of plants.
- **Entities** (`entities.ts`)
  - Plants are drawn by `PlantField`: two `InstancedMesh`es (body and bloom) for all plants. Each plant keeps an empty `Group` in the scene graph, so GSAP tweens (rise, wilt, filter) work unchanged. Every frame the field copies those world transforms into instance matrices and adds the sway (about 0.007 ms for 54 plants).
  - Plant: stem, leaves and an emissive bloom; it sways.
  - Tombstone: headstone and mound merged into one vertex-coloured mesh, plus an "R.I.P" plate, an ember and an additive ground glow. The glow fakes a point light. Real per-grave lights would recompile every shader whenever the number of failures changed, and they cost per-pixel work.
  - Ghost: a lathe-turned sheet with a rippled hem. Its flicker is randomised, with frequency and depth scaled by flakiness.
  - Mound: dirt and a grey sprout.
- **Reconciliation**: entities are keyed by test id. New graves rise (`back.out`), removed ones sink, moved ones tween, and changed ones `morph()`: a plant wilts, a tombstone rises with a dust burst, an exorcised ghost drifts up.
- **Picking**: invisible cylinders per grave give generous touch targets. A click only counts if the pointer moved less than 8 px, so orbit drags don't select.
- **Post-processing**: UnrealBloom (skipped in `?lite` and on ≤ 4-core devices), ACES tone mapping. Pixel ratio is capped at 2, or 1.6 on small screens.
- **Adaptive quality**: after a 3 s warm-up, frame rate is sampled in 2 s windows. Two slow windows (< 30 fps) in a row step the pixel ratio down by 0.35 (to a minimum of 1), then disable bloom (switching to a "flat look" with stronger ambient light and saturated emissives), then disable shadows. Quality never steps back up, which avoids oscillation. `?hq` pins full quality.
- Rendering pauses while the tab is hidden.

## Responsiveness

| Width | Layout |
| --- | --- |
| > 1100 px | Health card top-left, ledger left, drawer right, timeline bottom-centre |
| ≤ 1100 px | Narrower side panels |
| ≤ 820 px | Two-row top bar, compact health strip, drawer and ledger as bottom sheets (swipe to close), tall yard |
| ≤ 560 px | Chips show counts only; Summon gets a full-width row |
| Landscape, height ≤ 520 px | Compact side sheets, search hidden, brand icon only |

## Performance notes

- Draw calls measured with `?debug` (`__crypt.stats()`): the demo (54 tests) needs about 65–80; 2,000 tests need about 760. Before instancing and merging they needed 153 and about 4,500.
- Plot beds, rails and posts are merged into one mesh per plot, and plots are rebuilt only when the layout actually changes (not on every run scrub). Replaced geometries and textures are disposed.
- Hover raycasts are throttled to one per animation frame, and slider scrubbing renders at most once per frame.
- GSAP runs with `overwrite: 'auto'`, so rapid scrubbing never leaves competing tweens.
- The render loop pauses in background tabs. WebGL context loss is handled: rendering stops and the user is told.
- Bundle: split into `three` (~147 kB gz), `gsap` (~27 kB gz) and the app (~18 kB gz), so app updates don't invalidate the cached vendor code. Fonts are latin subsets in woff2.
- Parsing is linear. The reporter keeps the last 20 runs; uploads are capped at 25 MB.

## Security & privacy

- All report text is HTML-escaped before it reaches the DOM.
- A GitHub token is optional. It is stored in `sessionStorage`, sent only to `api.github.com`, and never placed in the URL.
- Uploaded and fetched reports are rebuilt field by field (`sanitizeRun`/`sanitizeTest`). Only http(s) links survive, so a `javascript:` URL in a report can't become a clickable link.
- Fonts are self-hosted. The only third-party request is to the GitHub API, and only when you choose it.
- `vercel.json` sends a strict Content-Security-Policy (`script-src 'self'`, `connect-src 'self' https://api.github.com`, `frame-ancestors 'none'`), `nosniff`, a referrer policy and a permissions policy. Hashed assets are cached as immutable for a year, and `crypt-results.json` is never cached.
