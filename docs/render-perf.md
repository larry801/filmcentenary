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
not `jsonEqual`; `perf/bench` scrubs them for digest. `FinalScoreTable` is
**not** memoized (its `G` identity changes every move); what it no longer does
is read `Date.now()` during render — the clock is captured once per state
(`src/components/boards/finalClock.ts`). Moving `*Ms` out of `G` entirely is
**still not done**: it is synchronized state today, and removing it changes the
snapshot/visibility contract, so it needs its own design. `getLogText` does
**not** read `G`.

## Measured results (this branch — `perf/table3d-instancing`)

All numbers are from the harnesses above, on one machine, same scenario and
clean reloads. They are **structure and committed-React-work**, not FPS.

### 3D table: standees + target rings batch, shadow map cached

Before: 34 standees = a `Group` of 4 meshes each; every legal-target ring a
separate mesh; the shadow map was redrawn on every frame.

After: `InstancedMesh` layers (paper body / printed back / ink base / one batch
per printed face) and one batch per ring style; `sun.shadow.autoUpdate = false`
with `needsUpdate` set when the framing, the layers or the standee yaw change.

| measure | before | after |
| --- | --- | --- |
| `renderer.info` draw calls (felt, still frame) | **242** | **36** |
| `renderer.info` draw calls (paper material, no shadow) | **132** | **32** |
| `renderer.info` triangles (felt) | 7348 | 5032 |
| `data-markers` / `data-tokens` / `data-faces` | 145 / 34 / 16 | 145 / 34 / 16 |

The shadow cache is separable: forcing `autoUpdate = true` on the *batched*
build (same code, one line) measured **59 draw calls / 7800 triangles for the
same pixels** — the shadow pass costs 23 calls and 2768 triangles on every
frame that does not need it. The picture is byte-identical between the two
(`sha256` equal), so the cache changes cost, not output.

Pixel equivalence (`perf/table3d-shot*.mjs`, SwiftShader, fixed camera):
`cmp` is **not** byte-identical, but the diff is tiny — felt material
**11 of 2,165,856 channels** (max delta 43), paper material **5 channels**
(max delta 44), all at counter edges. The same-revision control run diffed
**0 channels**, so the harness is deterministic; the few pixels are Float32
instance-matrix rounding versus the old per-mesh transforms.
`e2e-table3d` passes all 6 specs (picking, orbit repaint, standee faces,
material switch, joystick) and now also asserts the draw-call batch
(`data-draw-calls < 80`, measured 36).

### 2D React: `FinalScoreTable` clock

`G.timeTracking.*Ms` is synchronized state, so the table painted a running
clock from `Date.now()` inside render. The clock is now captured once per state
(`finalClock.ts`), and a snapshot from another turn is ignored rather than
added to the current start. `renderToString` of the component is ~5 ms; a
committed update is ~5.5 ms; the **board + dialogs HTML dumps are byte-identical
before/after** (`perf/html-dump`). This does **not** make the table memoizable
on its own (`G` identity still changes every move), it only makes one state
paint one picture.

### App-level Profiler harness

`perf/app-profiler.test.tsx` mounts the real boards in jsdom and wraps them in
`React.Profiler`; committed renders for the Imperial Elegy board: mount 2
commits, same-ref update 1, deep-equal-new-ref 1, real move 1 (~52 ms of
committed work per update on the dev machine). `perf/ie-hook-vs-layout.test.tsx`
splits that: the hook alone is ~1 ms; the layout (`BoardLayout` + SVG map)
is ~53 ms. Use it before claiming a render change helps.

## Round 2 — measured in production React (`perf/ie-region-cost`, `perf/ie-map-cost`)

The earlier app-level numbers came from a **development** React build, which
inflates committed work 5–10×. Measured with `NODE_ENV=production` (where
`React.Profiler` is a no-op, so the harness times the `flushSync` commit), one
real Imperial Elegy update costs:

| region | update |
| --- | --- |
| whole `BoardLayout` (hook + every region) | **~2.9 ms** |
| `MapPanel` alone (mounted by itself) | ~7.9 ms |
| `PlayerMat` / `OrdersRegion` / `TrackStrip` | 0.5–1.2 ms |
| `TurnPanel`, `War`, `Hand`, `Reference`, `LogList` | ≤ 0.7 ms |

So the 2D board is **not** where a player's frame time goes; the remaining
React memo work (region `memo`s, `FinalScoreTable` memo, `sliceModel` dedup)
would buy tenths of a millisecond. Two cheap wins were taken anyway:

- **`shrinkMarkers`**: rank neighbours by squared distance and call `hypot`
  once for the winner — **10.0 ms → 0.22 ms** per pass, bit-identical output
  (a test pins that against a full `hypot` scan). The pass was already memoised
  by a space-membership signature instead of `G.spaces` identity.
- **`sliceModel` once per render** (it was built twice) and
  `choicesProps`/`choiceKinds` memoised.
- `MemoBoardClient` was dead code (the per-configuration component cache is
  what keeps board identity stable); removed rather than left as a no-op.

**Not done, and why:** `FinalScoreTable` overall `memo`, `BoardLayout`/region
`React.memo`, `deltaState`/PATCH, `useSyncExternalStoreWithSelector` and moving
`*Ms` out of `G` are all bigger than the measured win. `*Ms` lives in the
**Film** `IG` only (Imperial Elegy has no wall-clock fields in `G`); changing it
is a synchronized-state design change, not a rendering tweak.

### 3D: unit-layer signature

`syncTokens` now keys on `unitsSignature` (id, space, kind, owner, steps, sea/land)
instead of `id:space:steps`, so a captured or refitted counter rebuilds its
batch. Pixels unchanged (`perf/table3d-shot` control diff still 11 channels).

`perf/html-dump`'s `dialogs.html` is not a usable byte control: its jsdom has no
`matchMedia`, so `FinalScoreTable` throws and the dump embeds an ErrorBoundary
stack trace that changes with line numbers. `board.html` **is** byte-identical
before/after all of the above.
