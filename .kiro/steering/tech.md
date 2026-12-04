---
inclusion: always
---

# Tech stack & conventions

- **Language**: TypeScript (strict, `noUncheckedIndexedAccess`). No `any` in `src/domain`.
- **Build**: Vite. `base: './'` so the build runs on Vercel and any static host. Deploy config: `vercel.json`.
- **3D**: three.js with `OrbitControls`, `EffectComposer` + `UnrealBloomPass`. Share geometries/materials across entities; only per-ghost materials are cloned (they flicker individually).
- **Animation**: GSAP for every state transition (grave rise/sink, morphs, camera flights, HUD counters, panels' contents, toasts, intro veil). CSS handles only simple hover/open states.
- **Tests**: Vitest + fast-check. Domain logic is pure and must have property-based tests.
- **No backend.** The GitHub feed calls `api.github.com` directly from the browser. Tokens live in `sessionStorage` only and are never logged or sent anywhere else.
- **No UI framework.** Plain DOM modules in `src/ui`. Escape every string that came from a report (`esc()`).

## Rules
1. `src/domain/**` must stay pure: no DOM, no three.js, no `fetch` except `github.ts`, where `fetchImpl` is injectable.
2. Any change to `classify.ts` must keep the spirit table in `product.md` true, and its property tests must pass.
3. Respect `prefers-reduced-motion`: every GSAP duration goes through the `reducedMotion` flag.
4. Never block the main thread on large reports: parsing is linear and the reporter keeps ≤ 20 runs.
5. Run `npm run typecheck && npm test` before calling a task done.
