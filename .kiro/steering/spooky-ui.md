---
inclusion: fileMatch
fileMatchPattern: ["src/scene/**", "src/ui/**", "src/styles.css", "index.html"]
---

# Spooky UI design language

**Haunting, but never at the cost of legibility.**

## Palette (keep CSS variables and `COLORS` in `entities.ts` in sync)
- Background `#07060c`, panels `rgba(16,12,26,.72)` with blur, hairlines `rgba(170,140,255,.18)`
- Alive `#4dffa6` · Dead `#ff3b4e` · Haunting `#bfe9ff` · Dormant `#a08872` · Accent `#b18cff` · Selection `#ffb347`
- Text `#e9e3f5`, muted `#9d93b5`. Body text contrast must stay ≥ 4.5:1.

## Type
- Display: **Creepster**, only for the brand, dialog titles and the Ledger title. Never for data.
- UI: Inter. Data (durations, paths, counts): IBM Plex Mono with tabular numbers.

## Motion
- Rise: `back.out` (graves dig themselves up). Death: `power2.in` then rise with `elastic.out`.
- A plant that dies **wilts** (rotates and shrinks) before its tombstone rises with a dust burst.
- Ghosts that are exorcised **drift upward**.
- Camera flights: 1.2 s `power3.inOut`. Intro: veil dissolves, camera swoops.
- With reduced motion every duration is 0 and flicker/sway stop.

## Copy voice
Short, wry, gothic: "Here lies …", "Something stirs…", "Raise the dead". Error messages stay plain and actionable ("GitHub API rate limit reached — add a token or try again later.").

## Responsive
- ≥ 1100 px: health card top-left, drawer right, ledger left, timeline bottom-centre.
- ≤ 820 px: two-row top bar, compact health strip, drawer and ledger become bottom sheets (swipe down to close).
- ≤ 560 px: chips show counts only, the Summon button gets its own row.
- Short landscape: brand text hidden, side sheets, search hidden.
- The yard layout reshapes to the viewport aspect: tall on phones, wide on desktops.
