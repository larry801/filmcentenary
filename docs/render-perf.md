# Rendering-performance infrastructure

What exists to **measure** rendering cost (not itself a rendering change). Keep
claims honest: structural facts and measured numbers only; no invented FPS.

## 2D React (FilmCentenary + Imperial Elegy)

### Existing perf harness — `perf/` (own jest config, NOT `yarn test`)
`npx jest --config perf/jest.config.js` (`perf/README.md`). FilmCentenary:

- `render.test.tsx` — **`renderToString`** cost for early/late states. NOTE:
  `useMemo` does **not** persist across `renderToString` of a fresh tree, and
  `useMemo` is not React client re-render memo; reduce actual work too.
- `count.test.tsx` — per-render helper-call counts (`COUNTS_JSON`/`CALLERS_JSON`).
- `client-render.test.tsx` — jsdom persistent-root **mount + update ms + DOM
  churn**. Needs `npm i --no-save jsdom@24.1.3`. Synthetic `tweak` deep-clones
  + `log` ref is stable, so it can underestimate vs real boardgame.io.
- `html-dump.test.tsx` — `HTML_OUT=...` byte-for-byte `cmp` two revisions.
- `bench.test.ts` — seeded game digest. **DIGEST now scrubs `*Ms`.**
- `player-view.test.ts` — `playerView` equivalence vs reference + timing.
  (reference updated for current master `secretInfo`/`school`.)
- `ie-render.test.tsx` — Imperial Elegy `redactForView` cost + **reuseStable
  identity stability** + `IEMap` `renderToString` smoke.
- `late-state.ts`, `profile-summary.js` (`--cpu-prof` + `NODE_ENV=production`).

**Real-client re-render counting:** `boardgame.io` `WrappedBoard`
`subscribe→forceUpdate` + `{...state}` + `_stateID`; `G` identity is NOT
stable unless `playerView`/`redactForView` **`reuseStable`** (this repo) and
`G` json-equal. Memo effectiveness must be measured, not assumed.

### React Profiler render-count harness — `perf/react-render-count.test.tsx`
`npx jest --config perf/jest.config.js perf/react-render-count.test.tsx`
(needs `jsdom`, `IS_REACT_ACT_ENVIRONMENT`, `react.act`). **Counts committed
renders** via a spy inside the component, comparing counts across updates.
Measured baseline (`React.memo`): `[1,0,0,0,1]` — initial render; shell-only
same-ref `0`; shell-only again `0`; new-ref shallow-equal `0`; changed prop
`1`. Non-memo `Spy` renders every time. Use it to evaluate `React.memo` /
`useMemo` / context-stability apples-to-apples.

### Caveats (measured honestly)
- `React.memo` does NOT block a component's **own** `useReducer`/`useState`
  dispatch (e.g. `useInteraction` in `useBoardModel`), **React context** updates,
  or `WrappedBoard.forceUpdate`. `_stateID` (a rejected move leaves it
  untouched) is in props. `WrappedBoard` re-render still runs `getState()`.
- `React.memo` components are `{$$typeof,type,compare}`, **not functions**;
  manual `walk`/`shallowRender` test helpers must unwrap `React.memo`
  (`navalTransport.test.ts` `walk` now unwraps; this is test infra, no
  behavior change).
- `renderToString` memo/`useMemo` caveats above. screenshot pixels untrusted;
  model may not read images — use `renderer.info` + byte `cmp`, not "looks fine".

## 3D table (`src/imperialElegy/components/table3d`)

- Already **on-demand** `requestRender` single-frame rAF + per-layer
  **content-signature** diff + **cached material/texture** + `dispose*`.
- **`renderer.info` instrumentation** (`scene.stats()` → `data-draw-calls` /
  `data-triangles` / `data-shadows` / `data-pixel-ratio`):
  `renderer.info.autoReset = false`; **`renderer.info.reset()` then
  `renderer.render(...)` then read in `onRendered`** (callback). Reading in a
  React effect before rAF yields a reset-0 frame. `renderer.info.render.calls`
  includes shadow pass + per-geometry groups. **`data-*` are structure, not FPS.**
- `renderer.info` **not** a FPS/Web Vitals source; `e2e-table3d` asserts
  `data-markers=145` + `data-draw-calls>0` + `data-triangles>0` (not visuals).
- `PCFSoftShadowMap` removed in three@0.187 → `PCFShadowMap`.
- HMR + `forceContextLoss` can transiently null WebGL context
  (`null precision`); clean reload fine.
- **marker `InstancedMesh`**: control markers batched; picking uses
  `SPACE_IDS`/`SPACES` not mesh structure. shared geometry/material NOT cached
  across rebuilds (`disposeLayer` disposes). `renderer.info` measure before
  claiming draw-call/FPS change.

### Apples-to-apples real-browser measurement (`browser` skill)
Load `browser`; start `npx vite`; open `http://localhost:5173/localIE`; enable
3D (`ie-map-view-table`); wait `data-sheet-texture=loaded`. **Same scenario,
same device, clean reload; measure both revisions identically.**

1. **Structure**: read `data-*` via `evaluate`. Compare `data-draw-calls` /
   `data-triangles` / `data-markers`.
2. **JS hotspots**: `cpu.start` → identical interaction → `cpu.stop` →
   `cpu.analyze`. (Observed ~91.7% idle / no JS hotspot on idle table; JS
   idle ≠ GPU FPS.)
3. **Frame trace**: `trace.start` → `reload` + interaction → `trace.stop` →
   `trace.analyze` (scripting/rendering/painting + long tasks; "does not
   invent missing Web Vitals"). **FPS only from a real frame trace, not JS
   CPU.**
4. **Memory**: `heap.snapshot` → repeat → `heap.snapshot` → `heap.compare`.
5. `screenshot` saves a server-local file; compare **byte-for-byte `cmp`**
   across revisions (can't rely on reading the image). `--enable-unsafe-
   swiftshader` in e2e-table3d for SwiftShader.

## Game-state reference stability — `src/reuseStable.ts`
`reuseStable(prev,next)` + `StableProjectionCache`; order-sensitive deep
equality; `JSON.stringify(out)===JSON.stringify(next)`. film `playerView` +
IE `redactForView`. **Adds server CPU; payoff is downstream React memo.**
**`*Ms` wall-clock fields in `G`** (`settlementTimeline.*Ms`, `timeTracking.
*Ms`, `serverNowMs`, `currentTurnStartedAtMs`, ...) change every move → `G`
not `jsonEqual`; `perf/bench` scrubs them for digest; `FinalScoreTable`
renders live time and is **not** memoized. `getLogText` does **not** read `G`.
