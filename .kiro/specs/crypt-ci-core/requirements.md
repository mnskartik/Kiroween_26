# Requirements: Crypt CI core

## Introduction
Crypt CI renders test results as a 3D graveyard so that the state of a test suite (what passes, fails, is flaky or skipped) is obvious at a glance. This spec covers the domain model, the scene, the HUD and the Vitest-based feeds. The GitHub Actions feed has its own spec (`github-actions-feed`).

## Requirement 1: Classify every test into a spirit
**User story:** As a developer, I want each test to appear as a plant, tombstone, ghost or mound, so I can tell its health without reading logs.

### Acceptance criteria
1. WHEN the latest outcome of a test is `skipped` THEN the system SHALL classify it as **dormant**.
2. WHEN the latest outcome is `passed` AND the test needed ≥ 1 retry THEN the system SHALL classify it as **ghost**.
3. WHEN the test flipped between passed and failed ≥ 2 times within the last 10 runs THEN the system SHALL classify it as **ghost**.
4. WHEN the latest outcome is `failed` AND rule 3 does not apply THEN the system SHALL classify it as **tombstone**.
5. OTHERWISE the system SHALL classify it as **plant**.
6. The system SHALL ignore skipped and missing runs when counting flips.
7. The system SHALL compute a flakiness score in [0, 1] that is 0 for a single break or fix.

## Requirement 2: Snapshots and history
**User story:** As a team lead, I want to scrub through recent runs, so I can see when a test died and whether a fix stuck.

1. The system SHALL sort runs by start time and de-duplicate them by id.
2. WHEN a run is selected THEN the system SHALL show one grave per test seen in the 10-run window ending at that run, using each test's most recent result.
3. The result SHALL NOT depend on the order in which runs were supplied.
4. The timeline SHALL support previous/next buttons, a range slider and ← / → keys.

## Requirement 3: Graveyard scene
**User story:** As a viewer, I want a navigable, atmospheric 3D scene that stays readable.

1. The system SHALL group tests into one fenced plot per file, labelled with the path and test count.
2. Layout SHALL be deterministic: the same test always grows in the same place.
3. Graves SHALL never overlap, and plots SHALL be disjoint.
4. WHEN a test's spirit changes THEN the system SHALL animate the transition (wilt → tombstone rise with dust; ghost drifts away; new forms rise).
5. Plant height SHALL encode speed (faster = taller); ghost flicker SHALL encode flakiness.
6. The moon SHALL reflect pass rate and turn red below 80 %.
7. Orbit, zoom and pan SHALL work with mouse and touch; a tap or click selects a grave and flies the camera to it.

## Requirement 4: HUD
1. The health card SHALL show pass rate, a verdict line, and counts per spirit that double as filter toggles.
2. Search SHALL filter graves by name, file or suite (all words must match).
3. The details drawer SHALL show spirit, path, epitaph (why it is this spirit), duration, retries, flakiness, a history strip, failure messages, steps and a link if available.
4. The Ledger SHALL list all visible tests grouped by file, sorted by severity, and selecting a row SHALL focus the grave.

## Requirement 5: Feeds
1. **Demo**: the system SHALL load a deterministic 12-night history offline and SHALL let the user "Summon next night".
2. **Upload**: the system SHALL accept Vitest `--reporter=json` output and `crypt-ci/v1` history files by picker or drag-and-drop, and SHALL reject anything else with a clear message.
3. **This repo**: the system SHALL load `crypt-results.json` produced by the Crypt reporter; during `npm run dev` it SHALL update live when tests re-run.
4. The Crypt reporter SHALL record retry counts and keep the last 20 runs, writing atomically.

## Requirement 6: Responsiveness and accessibility
1. The UI SHALL be usable from 320 px phones up to wide desktops, including short landscape phones.
2. On ≤ 820 px screens the drawer and the Ledger SHALL become bottom sheets; the drawer SHALL close on a downward swipe.
3. The system SHALL honour `prefers-reduced-motion` (no flicker, sway or long tweens).
4. WHEN WebGL is unavailable THEN the system SHALL fall back to the Ledger.
5. Every control SHALL be keyboard operable with visible focus; shortcuts: `/`, `L`, `F`, `N`, `←`, `→`, `?`, `Esc`.
