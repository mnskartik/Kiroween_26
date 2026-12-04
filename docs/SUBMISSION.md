# Devpost submission: Crypt CI

**Category:** Costume Contest
**Bonus categories:** ✍️ *(for example Social Blitz or Blog, if you enter them)*
**Live app:** ✍️ `https://<project>.vercel.app`
**Repository:** ✍️ `https://github.com/<user>/<repo>` (public, MIT licence detected in the About section, `.kiro/` committed)
**Video (< 3 min, public on YouTube):** ✍️ `https://youtu.be/<id>`
**Login needed:** none. The Demo loads instantly, and GitHub Actions works on public repos without a token.

---

## Tagline
Your test suite, as a haunted graveyard: passing tests grow, failures are buried, and flaky tests haunt you.

## Inspiration
CI dashboards are walls of green and red rows that nobody reads. Flaky tests are the worst: they hide among the passes and come back at 2 am. We wanted a UI where the spooky costume **is** the information design. You can feel a haunted suite before you read a single line.

## What it does
- Every test is a living thing in a moonlit 3D graveyard, with one fenced plot per test file.
  - 🌱 **Plants** passed cleanly, and faster tests grow taller.
  - 🪦 **Tombstones** are failing, with an ember that glows until they are fixed.
  - 👻 **Ghosts** are flaky. They passed only on retry, or flipped pass↔fail at least twice in 10 runs, and they flicker harder the flakier they are.
  - ⛰️ **Mounds** are skipped.
  - The 🌕 **moon** is suite health. It becomes a blood moon below 80 %.
- **Time travel** through runs. GSAP animates every change: plants wilt into tombstones with a burst of grave dust, and fixed flaky tests drift away as exorcised ghosts.
- **Real feeds:**
  - Any **GitHub Actions** repo. Jobs become graves, and jobs that needed a re-run become ghosts.
  - **Vitest JSON** uploads by drag and drop.
  - **This repo's own test suite**, recorded by a custom Vitest reporter. It updates live during development and is baked into every deploy by CI.
- Every grave has an **epitaph** that explains its state ("Dead for 3 runs, since Nightly #9"), plus a run-history strip, flakiness score, retries, cause of death and CI steps.
- **The Ledger**: an accessible list view, sorted by severity, which is also the WebGL fallback. Search, filter chips, keyboard shortcuts.
- **Responsive throughout**: desktop side panels; phone bottom sheets you swipe to close; a graveyard that reshapes itself to be tall on portrait phones; reduced-motion support.

## How we built it
- **Kiro**, spec first: the spirit rules were written as EARS acceptance criteria before any 3D code. Steering files hold the spirit contract and the design language. Hooks run the test suite on save, and with the dev server open the graveyard re-grows live. MCP connects GitHub (for real Actions payloads) and Playwright (for screenshots at four viewports). See `docs/KIRO_USAGE.md`.
- **three.js**: procedural plants, tombstones, lathe-turned ghosts, bloom, fog that adapts to the camera, fireflies whose count follows the number of passing tests.
- **GSAP** for every transition, camera flight and HUD counter.
- **Vitest + fast-check**: the domain is pure and property-tested.
- **No backend**: a static site on Vercel that calls the GitHub REST API from the browser.

## Challenges
- **Defining "flaky" honestly.** One break is not flakiness. A property test found that our first formula called a single pass→fail 100 % flaky, which would have made every new failure flicker like a ghost.
- **Readable at every size.** Fog, labels and framing behaved very differently on a portrait phone. We made the yard layout aspect-aware and the fog density distance-adaptive.
- **GitHub has no per-test data.** We used jobs as the honest unit, and re-run attempts as the flakiness signal.

## Accomplishments
- The spooky metaphor is a strict mapping: every plant, ember, ghost flicker and moon phase is data.
- The dashboard visualises its own test suite, live.
- 42 tests, mostly property-based.
- Production-hardened: GPU-instanced plants, adaptive quality, a strict CSP, self-hosted fonts, sanitised uploads.

## What we learned
✍️ *Write this in your own words, especially about the spec-first workflow and hooks in Kiro.*

## What's next
- Per-test results from GitHub by reading JUnit or Vitest artifacts
- Jest, Playwright and pytest (JUnit XML) adapters
- Sound design (a soft toll when a test dies) and a "séance" mode that replays a PR's runs

## Built with
TypeScript · three.js · GSAP · Vite · Vitest · fast-check · GitHub REST API · GitHub Actions · Vercel · Kiro

---

## Submission checklist
- [ ] Repo is public with `LICENSE` (MIT) shown in the About section
- [ ] `.kiro/` is committed and not in `.gitignore` (it isn't by default)
- [ ] Deployed on Vercel (import the repo; `vercel.json` sets everything), and the URL works on desktop and phone
- [ ] Video < 3 min, public on YouTube, no copyrighted music
- [ ] `docs/KIRO_USAGE.md`: every ✍️ replaced with your real experience
- [ ] README links updated (live URL, video)
- [ ] Category: **Costume Contest**
