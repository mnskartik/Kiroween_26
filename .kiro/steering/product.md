---
inclusion: always
---

# Product: Crypt CI

Crypt CI is a test and CI dashboard shaped like a haunted graveyard. **The spooky UI must carry the function.** Every visual metaphor encodes real test data:

| Spirit | Meaning | Data rule |
| --- | --- | --- |
| 🌱 Plant (alive) | Passed cleanly | latest outcome `passed`, no retries, < 2 flips in window |
| 🪦 Tombstone (dead) | Failing now | latest outcome `failed` and not flaky |
| 👻 Ghost (haunting) | Flaky | passed only after retries, **or** ≥ 2 pass↔fail flips in the last 10 runs |
| ⛰️ Mound (dormant) | Skipped / todo | latest outcome `skipped` |
| 🌕 Moon | Suite health | fullness = pass rate; turns into a blood moon below 80 % |
| Plot (fenced bed) | One test file | one plot per file, label = file path + count |
| Plant height | Speed | faster tests grow taller |
| Ghost flicker | Flakiness | higher flakiness → more frequent glitches |

## Audience
Developers and team leads who want to see, at a glance, what is broken, what is flaky and whether a fix stuck. Hackathon judges (Kiroween 2026, **Costume Contest** category) who will open the URL on any device.

## Non-negotiables
- A judge must understand the dashboard in < 10 seconds without reading docs: the legend (`?`) and the verdict line help.
- Every decoration must map to data or be clearly ambient (fog, trees, fireflies).
- Works with no setup: the **Demo** source always loads offline.
- Real feeds: Vitest JSON (upload or this repo's own runs), GitHub Actions (public repos, optional token).
- Accessible fallback: the **Ledger** lists every test; it is used automatically when WebGL is missing.
