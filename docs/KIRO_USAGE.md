# How Kiro was used to build Crypt CI

> **Before you submit:** this write-up describes the Kiro setup that ships in `.kiro/`. Judges score how *effectively you* used Kiro, so every block marked **✍️** must be replaced with what actually happened in your sessions: real prompts, real surprises, real numbers. Delete this note afterwards.

## At a glance

| Kiro feature | Where it lives | What it did for this project |
| --- | --- | --- |
| Spec-driven development | `.kiro/specs/crypt-ci-core`, `.kiro/specs/github-actions-feed` | Turned the haunted-graveyard metaphor into rules you can test (EARS acceptance criteria) before any 3D code existed |
| Steering | `.kiro/steering/*.md` | Kept the spirit contract, stack rules, design language and testing strategy in every relevant request |
| Agent hooks | `.kiro/hooks/*.kiro.hook` | Tests on save, the spirit-contract guard, the accessibility and responsiveness review, docs sync, a release check |
| MCP | `.kiro/settings/mcp.json` | GitHub MCP for real Actions payloads; Playwright MCP for screenshots at four viewports |
| Custom agent | `.kiro/agents/crypt-keeper.json` | A project-specific agent preloaded with steering, specs and MCP tools |
| Property-based testing | `tests/*.test.ts`, `.kiro/steering/testing.md` | Properties written from the spec's acceptance criteria; one caught a real flakiness-formula bug |

---

## Kiro IDE vs CLI vs Web vs Crew

✍️ *Which surfaces did you use, and for what? A suggested split you can confirm or correct: the IDE for spec authoring, hooks and the visual work on the three.js scene; the CLI with the `crypt-keeper` agent for terminal-heavy loops (running `npm run test:crypt`, checking the GitHub API with MCP). Describe one concrete moment where each surface fit the job better than the other.*

## Spec-driven development

**How the spec is structured**

- `crypt-ci-core/requirements.md` has six requirements with EARS-style criteria. The most important is **Requirement 1**, which turns "flaky tests appear as ghosts" into checkable rules:
  - 1.2: a pass that needed retries is a ghost.
  - 1.3: two or more pass↔fail flips in the last 10 runs make a ghost.
  - 1.6: skipped and missing runs are ignored.
  - 1.7: a single break or fix is not flakiness.
- `design.md` records the decisions *and why* (carry-forward snapshots, deterministic layout, aspect-aware yard, CSS vs GSAP split) with a Mermaid data-flow diagram.
- `tasks.md` is ordered so the pure domain (classify → history → layout → parsers) was finished and property-tested before the scene and HUD were built on top of it. Every task links back to its requirement numbers.
- The GitHub feed was a separate spec. Its design records why **jobs**, not tests, are the honest unit: the REST API has no per-test data.

**Why it beat vibe coding here**

The risky part of a "metaphor UI" is the metaphor drifting away from the data, for example a ghost that means "slow" in one place and "flaky" in another. Writing the spirit table first made it the contract. The steering file (`product.md`), the in-app legend and the README all repeat it, and a hook keeps them in sync.

✍️ *Add your own comparison: something Kiro generated from the spec that would have been vague or wrong if you had just asked "make a spooky CI dashboard", and how long the spec phase took compared with implementation.*

## Steering docs

| File | Inclusion | Why |
| --- | --- | --- |
| `product.md` | always | The spirit table and the non-negotiables ("every decoration maps to data", "the demo works offline", "the Ledger fallback") |
| `tech.md` | always | Strict TS, a pure domain, GSAP for motion, no backend, token handling, a definition of done |
| `structure.md` | always | Where code goes; canonical names (`plant/tombstone/ghost/dormant` and their labels) |
| `spooky-ui.md` | fileMatch: scene, ui, CSS, HTML | Palette with hex values, type roles, motion vocabulary (wilt, rise, drift), copy voice, breakpoints |
| `testing.md` | fileMatch: domain, tests, reporters | The list of properties that must always hold |

**Strategy that mattered most:** *conditional* inclusion for the design language. UI requests get the palette and motion rules; domain requests stay focused on correctness and don't drift into styling.

✍️ *Describe a response that changed after you added or edited a steering file.*

## Agent hooks

| Hook | Trigger | Automation |
| --- | --- | --- |
| `run-tests-on-save` | save in `src/domain`, `src/feeds`, `reporters`, `tests` | runs typecheck and `test:crypt`, then explains failures with the fast-check counterexample. With `npm run dev` open, the graveyard updates live, so the dashboard watches its own development. |
| `spirit-contract-guard` | save `classify.ts` | diffs the rules against steering, requirements, the legend and the README; fixes the docs or asks when code and spec disagree |
| `a11y-responsive-review` | save UI files | checks contrast, focus, reduced motion, touch targets and the four reference viewports |
| `docs-sync-on-feed-change` | save a parser or the reporter | keeps `docs/DATA_FEEDS.md` accurate |
| `pre-commit-gate` | manual | typecheck, tests and build, then a release note in the Crypt CI voice |

✍️ *Which hook saved you the most time? Give one instance where it caught something.*

## MCP

- **GitHub MCP server**: configured to pull real `workflow_runs` and `jobs?filter=all` payloads, so the `GhWorkflowRun`/`GhJob` types and the mapping (attempts → retries → ghosts) were built against real data rather than guessed.
- **Playwright MCP server**: configured to screenshot the app at 1440×900, 820×1180, 390×844 and 844×390 after UI changes. Screenshot checks at those sizes surfaced issues you can't see from code: the yard filled only a sliver of a portrait phone, fog swallowed the scene at a distance, and plot labels covered the drawer up close. The fixes were the aspect-aware layout, distance-adaptive fog and label fading.

✍️ *Confirm which of these you actually ran through Kiro's MCP integration, and what would have been hard without it.*

## Property-based testing

Properties come straight from the acceptance criteria. Shared generators are in `tests/arbitraries.ts`.

| Requirement | Property |
| --- | --- |
| 1.1–1.5 | `classify` always returns one known spirit; skipped ⇒ dormant; failed ⇒ tombstone or ghost |
| 1.6 | inserting skipped or missing runs never changes the verdict |
| 1.7 | `flakiness ∈ [0,1]`, 0 for one break or fix, and > 0 exactly when there are ≥ 2 flips |
| 2.2–2.3 | one grave per id; snapshot independent of input order; graves only from the window |
| 3.2–3.3 | layout places each grave once, never overlaps, is deterministic, and keeps plots disjoint |
| 5.2 | the parser never throws on odd shapes and never emits NaN or negative durations |
| GitHub 2.4 | `mapConclusion` is total |

**A bug PBT caught that example tests missed:** the first `flakiness()` returned `flips / (decided − 1)`. Every hand-written example used clearly flaky histories, so the tests passed. The property "flakiness is 0 for a monotone history" failed immediately with the counterexample `[pass, fail]`: a test that broke *once* scored **100 % flaky**. In the UI that would have made every fresh tombstone flicker like a ghost. The fix (`(flips − 1) / (decided − 2)`, ignoring the first flip) is now Requirement 1.7.

✍️ *Note whether Kiro proposed this property from the spec or you wrote it, and any other counterexamples you hit.*

## Kiro powers

✍️ *List any Kiro powers you enabled (for example ones for testing, three.js or GitHub workflows), what they contributed, and any third-party tooling they introduced you to. Delete this section if you used none.*

## Custom agent: `crypt-keeper`

`.kiro/agents/crypt-keeper.json` preloads the steering, specs and architecture doc as resources, enables the GitHub and Playwright MCP tools, and has one standing order: *every visual must encode data; run typecheck and `test:crypt` after every change.*

✍️ *Which Kiro app did you run it in, and how did its answers differ from the default agent's?*
