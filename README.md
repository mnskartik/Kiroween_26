# 🪦 Crypt CI — where your tests rest

**A haunted test & CI dashboard.** Passing tests grow as living plants, failing tests become tombstones, and flaky tests haunt the yard as flickering ghosts. It's built with three.js and GSAP and fed by real **Vitest** results and **GitHub Actions** runs.

> Kiroween 2026 · Category: **Costume Contest** (a haunting UI where the spooky design *is* the function)

![Crypt CI on desktop: a moonlit graveyard of glowing plants, red-ember tombstones and pale ghosts, grouped into fenced plots per test file](docs/media/hero-desktop.png)

| Flaky test up close | Phone | Phone ledger |
| --- | --- | --- |
| ![Details drawer for a flaky test: 50% flakiness and a red/green history strip](docs/media/ghost-details.png) | ![The graveyard on a phone, reshaped into a tall yard](docs/media/phone.png) | ![The Ledger as a bottom sheet listing every test](docs/media/phone-ledger.png) |

**Live app:** `https://<your-project>.vercel.app` *(replace with your Vercel URL)*
**Demo video:** `https://youtu.be/<id>` *(see [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md))*

---

## How to read the graveyard

| You see | It means | Exact rule |
| --- | --- | --- |
| 🌱 **Plant** (Alive) | Test passed cleanly | latest = passed, no retries, fewer than 2 pass↔fail flips in the last 10 runs |
| 🪦 **Tombstone** (Dead) | Test is failing | latest = failed and not flaky. The red ember glows until it is fixed. |
| 👻 **Ghost** (Haunting) | Test is flaky | passed only after a retry, **or** ≥ 2 pass↔fail flips in the last 10 runs |
| ⛰️ **Mound** (Dormant) | Test skipped / todo | latest = skipped |
| Fenced plot | One test file | label = path and test count |
| Plant height | Speed | faster tests grow taller |
| Flicker intensity | Flakiness score | `(flips − 1) / (decided runs − 2)`, so a single break or fix scores 0 |
| 🌕 Moon | Suite health | fullness = pass rate; it becomes a **blood moon** below 80 % |

A single pass→fail is a **real break** (tombstone), and fail→pass is a **fix** (plant). Only a back-and-forth counts as haunting.

## Features

- **Four feeds**
  - **Demo**: a deterministic 12-night history of a fictional app, offline. Press **Summon next night** (`N`) to watch plants wilt into tombstones and ghosts appear.
  - **This repo**: this project's own Vitest suite, recorded by a custom reporter. Under `npm run dev` it is **live**: re-run the tests and the yard re-grows without a reload.
  - **GitHub Actions**: any public repo (or private with a token). Every job is a grave, and jobs that only passed after a *re-run* haunt as ghosts. Shareable URL: `?source=github&repo=vitest-dev/vitest`.
  - **Upload JSON**: drop one or more Vitest `--reporter=json` files (or `crypt-results.json`) anywhere on the page. Several files become a history.
- **Time travel**: scrub through runs with the slider or `←` `→`. GSAP animates every change: plants wilt, tombstones rise in a burst of dust, exorcised ghosts drift away.
- **Explain, don't just show**: each grave's drawer has an *epitaph* that says why it is what it is ("Dead for 3 runs, since Nightly #9"), a 10-run history strip, flakiness, retries, the cause of death, CI steps and a link to the job.
- **Filter & find**: the spirit counts double as filter chips. `/` searches names, files and suites.
- **The Ledger** (`L`): an accessible list view of every test, grouped by file and sorted by severity. Selecting a row flies the camera to the grave. It is also the automatic fallback when WebGL is unavailable.
- **Responsive throughout**: desktop side panels, tablet and phone bottom sheets (swipe down to close), a phone layout that reshapes the yard to be tall, short-landscape mode and safe-area insets. Quality adapts to the device. If it can't hold 30 fps, resolution steps down, then bloom and shadows switch off.
- **Respectful motion**: with `prefers-reduced-motion` (or `?still`), every tween is instant and flicker and sway stop.

- **Built to scale**: plants are GPU-instanced (two draw calls for any number of passing tests). 2,000 tests render in about 760 draw calls instead of about 4,500, and the 54-test demo in under 100.

### URL flags
| Flag | Effect |
| --- | --- |
| `?source=github&repo=owner/name[&branch=…&workflow=…&runs=…]` | open straight into a GitHub repo's graveyard |
| `?source=self` | open on this repo's own tests |
| `?lite` | start in low-power mode (no bloom, shadows or antialiasing) |
| `?hq` | pin full quality and disable adaptive downgrades (good for recording videos) |
| `?still` | no motion (same as the OS reduced-motion setting) |
| `?debug` | exposes `__crypt.stats()` in the console: draw calls, triangles, quality level |

### Keyboard
`/` search · `L` ledger · `F` frame all · `←` `→` runs · `N` next demo night · `?` legend · `Esc` close

## Quick start

```bash
npm install
npm run dev          # http://localhost:5173
```

Watch your own tests live:

```bash
# terminal 1
npm run dev          # open the "This repo" tab
# terminal 2
npm run test:crypt   # every run appears in the graveyard instantly
```

Other scripts:

| Script | What it does |
| --- | --- |
| `npm test` | Vitest + fast-check property tests |
| `npm run test:crypt` | the same suite, also writing `public/crypt-results.json` (last 20 runs) |
| `npm run typecheck` | `tsc --noEmit` (strict) |
| `npm run build` | type-check and production build to `dist/` |
| `npm run preview` | serve the production build |

### Use it on your own project
1. Copy `reporters/crypt-reporter.ts` (and `src/domain/types.ts` and `src/domain/vitest.ts`, which it imports) into your repo.
2. Run `vitest run --reporter=default --reporter=./reporters/crypt-reporter.ts`, then upload the resulting `crypt-results.json`.
3. Or simply upload the output of `vitest run --reporter=json --outputFile=report.json`.

See [docs/DATA_FEEDS.md](docs/DATA_FEEDS.md) for formats and mappings.

## Deploy

**Vercel** (pre-configured in `vercel.json`): import the GitHub repo at [vercel.com/new](https://vercel.com/new) and deploy. No settings or environment variables are needed. Or, from a terminal: `npx vercel --prod`.

Each Vercel build first runs the tests through the Crypt reporter, so the deployed **This repo** tab shows that commit's real results, labelled with the commit message. A failing test does not block the deploy; it shows up as a tombstone. Typecheck or build errors still fail the deploy.

Because `vite.config.ts` uses `base: './'` and there is no backend, `dist/` also works on any other static host (Netlify, Cloudflare Pages, S3).

## Architecture in one picture

```
Feeds (demo · upload · self · GitHub) → Run[] → buildSnapshot → classify → Grave[]
     → layoutGraves (deterministic plots) → Crypt scene (three.js + GSAP)
     → HUD (moon, counts, timeline, drawer, ledger)
Vitest + crypt-reporter → public/crypt-results.json → Vite plugin → HMR push → live yard
```

More in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Built with Kiro

The `.kiro/` directory holds the steering, specs, hooks, MCP config and custom agent that drove this build:

- **Steering**: `product.md` (the spirit contract), `tech.md`, `structure.md`, `spooky-ui.md` (palette, motion and copy voice; loaded only for UI files), `testing.md` (the properties that must hold)
- **Specs**: `crypt-ci-core` and `github-actions-feed`, each with requirements, design and tasks
- **Hooks**: run tests on save, the spirit-contract guard, the accessibility and responsiveness review, docs sync and a manual release check
- **MCP**: GitHub (real workflow and job shapes) and Playwright (screenshots at four viewports)
- **Custom agent**: `crypt-keeper`

The full write-up is in [docs/KIRO_USAGE.md](docs/KIRO_USAGE.md).

## Testing

42 tests, most of them **property-based** with fast-check: the classifier is total and stable under noise, flakiness stays in [0, 1], snapshots are order-independent, layouts never overlap, parsers never emit NaN, and untrusted report files are rebuilt field by field, with links restricted to http(s). One property caught a real bug: the first flakiness formula scored a single honest break (`[pass, fail]`) as **100 % flaky**.

## Project structure

```
src/domain   pure logic (types, classify, history, layout, parsers)
src/feeds    demo generator and loaders
src/scene    three.js world and entities
src/ui       DOM panels and formatting
reporters/   Vitest reporter
tests/       Vitest + fast-check
docs/        architecture, feeds, Kiro write-up, submission, demo script
.kiro/       steering, specs, hooks, MCP, agent
```

## Credits & licences

- [three.js](https://threejs.org) (MIT), [GSAP](https://gsap.com) (standard "no charge" GSAP licence), [Vite](https://vite.dev) and [Vitest](https://vitest.dev) (MIT), [fast-check](https://fast-check.dev) (MIT)
- Fonts: Creepster, Inter and IBM Plex Mono, self-hosted via [Fontsource](https://fontsource.org) (SIL Open Font License)
- Data from the GitHub REST API, used under GitHub's terms
- All 3D models are procedural; there are no third-party assets.

No pre-existing code was used beyond the libraries above.

Released under the [MIT License](LICENSE).
