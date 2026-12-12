# Imperial Elegy — the 3D table

Desktop opens on the 3D table. Phones and browsers without WebGL start on the printed sheet. A saved view takes precedence when supported.
**Related:** [`MINIMAL_UI.md`](MINIMAL_UI.md) (the sheet it coexists with), [`README.md`](README.md) (layout and behaviour), [`ASSETS.md`](ASSETS.md) (where the map scan comes from).

## 1. Intent

The same board, read as the physical game: the printed map sheet lying on a table, the live control plates on top of it, and the unit counters standing as cardboard standees. It is a *presentation*, not a second implementation — the same `G`, the same selection, the same legal targets, the same `onSelect`.

| Material | What it is | When |
| --- | --- | --- |
| `felt` (default) | dark green cloth, a wooden rim, a warm key light, soft shadows | the tabletop reading |
| `paper` | the One Sheet palette: plain paper ground, neutral light, no rim | the table without leaving the document's colours |

The reader switches with the map's own chip (`平面图 / 3D`) or from Display → Map. The choice is stored (`ie_map_view`, `ie_table_art`) and read back on the next visit.

The counters themselves have a second reading: **立牌 / Standees** (the default, the cardboard stand-ups the table was built around) and
**平放 / Flat**, which lays the printed face on the sheet like a physical chit. The setting lives in the map's 视图 menu, Presentation section
(`ie-table-counters-standee` / `ie-table-counters-flat`), is stored under `ie_table_tokens`, and changes nothing about the counters' data, only
their presentation. A flat counter keeps the map's own heading, lies just above the printed sheet and its track chits, and casts no shadow.

## 2. Controls

| Gesture | Effect |
| --- | --- |
| left drag on the table | pan |
| right drag / one finger | orbit (yaw and elevation, floored at 29°) |
| wheel / pinch | zoom at the pointer / zoom toward the look-at point |
| right click / long press | open the local action menu |
| click / drag an active counter | select the entire group / lift after 6 px and release on a legal destination |
| double click / Space | focus a space / restore the overhead view |
| Alt while hovering | enlarge the stack or hand preview |
| Escape | cancel the drag or close the active selection or layer |
| `W A S D` | walk the look-at point up / left / down / right, screen-relative |
| the corner stick (touch) | the same walk, with the knob's deflection as the speed |
| click a marker | select the space (`onSelect`, same as the sheet) |
| click the influence chart | open that power's TE / TA / neutral card (place a marker in your action phase) |
| `⌂` | frame the whole table, player displays included |
| arrows / Home / End | walk the legal targets |
| Enter | select the focused target |
| `+ / − / ⟲ / ◎ / ⌃` | zoom, reset, fit targets, overhead 65° |

Direct picking defaults on and follows `ie_direct_move`. Pick a counter to toggle individual units in Orders. Both maps use `legalStackTargets` for the entire selection. Blue rings indicate movement, red combat, gold rail and a double ring multiple options. Great War land maneuvers require a single unit. The preview stays local until release. Changes to the game snapshot or loss of the acting seat cancel an unfinished drag.

### Manual acceptance checklist

- At 1440×900 and 1366×768 check the fan, right panel, log, phase actions and map controls together without page scrolling.
- At 390×844 select a counter, play a card through the inspector and finish an impulse. Check pinch and long press.
- Switch views with a selection, check cursor zoom and rotate without committing. Cancel moves outside the map, with Escape, on disconnect and on a new decision. Verify CP and every unit position.
- Try a full destination, an exhausted rail allowance, a mixed stack and a newly deployed unit. Check single-unit splitting and the battle confirmation preference.
- Try CP, event, response and Great War drops. Check disabled modes, returning cards to the hand, hotseat changes, spectator privacy and reduced motion.

Walking is a *held* movement, not one nudge per press: a key or a deflected stick moves the camera every frame at `WALK_PIXELS_PER_SECOND` (620 px/s of the stage, so it feels the same at any zoom), and the look-at point is clamped to the sheet, so a held key can never walk the table out of sight. A drag is unbounded on purpose — it ends when the pointer lifts. The walk is pure arithmetic in `table3d/walk.ts` (keys → axis, stick → axis, the two summed), and `walkCamera` in `camera.ts` turns an axis pair into the same pan a drag performs.

The elevation has a floor (`MIN_PITCH`, 0.5 rad ≈ 29°): below it the sheet foreshortens into a sliver, the printed names disappear behind the front counters, and every flat layer squeezes into the same depth buckets. It is not a preference, so it lives in the camera rather than in a setting.

Every camera control has a keyboard equivalent, so the stage is one focus stop whether or not a move is in progress: the camera is always walkable, and the arrow keys pick up the legal targets as soon as there are any. The legal targets are also exposed as off-screen buttons (`ie-space-*`) so a screen reader hears the same list the rings describe without 145 tab stops.

## 3. Geometry and picking

Board units are the SVG map's (`x` right, `y` down, 7706 × 5462). World units are board units / 1000 with `y` up, so the table is the `y = 0` plane.

`components/table3d/camera.ts` owns the camera and the projection as plain arithmetic, and `scene.ts` builds the `THREE.PerspectiveCamera` from exactly those numbers: `getBoundingClientRect` cannot describe a perspective transform, so a CSS-tilted sheet would mis-map every click. A pointer is unprojected through the same basis, its ray is intersected with the table plane, and the result goes through the map's own `nearestCandidate` (`MOUSE_HIT_PX` / `TOUCH_HIT_PX`, clamped to `MIN_HIT_UNITS`..`MAX_HIT_UNITS`). A legal target carries the same quarter-radius weight the SVG rings carry, so it wins a tie and never steals a click from a clearly nearer marker. `camera.test.ts` pins the contract: `unproject(project(p))` round-trips to the pixel for overhead, tilted and grazing cameras, and a pointer above the horizon has no table point.

## 4. What is drawn

| Layer | Source |
| --- | --- |
| table | felt plane + wooden rim, or the paper ground; sized to `TABLE_BOUNDS` |
| sheet | the published map scan (`maps/world-table.jpg`), 1:1 with the space coordinates |
| sheet edge | the sheet's cardboard thickness, stacked strictly *below* the sheet |
| player displays | the six published display scans (`panels/{POWER}.jpg`), three above and three below the sheet, with the live track markers over their printed boxes |
| influence chart | `panels/influence-track.jpg` beside the sheet, with each power's TE / TA / neutral markers |
| map tokens | the printed campaign turn, Great War turn, World Tension and alliance chits on the map's own tracks |
| control plates | `G.spaces[id].control`, printed shape per space type, edge in ink |
| target rings | `MapTarget.style`, the printed key's vocabulary (pip / crosshair / rail / double) |
| selection ring | the lamp-toned ring, plus a hairline outer ring |
| counters | `stackSummary` → one standee per (power, kind, reduced), top three + `+N`, wearing the module's printed counter face; in flat mode the same batches are one printed face lying on the sheet |
| names and spaces | the hover card (`spaceFacts`), the same card the sheet opens |

The sheet and its edge are two parallel planes, separated in both height (`SHEET_EDGE_TOP`) and depth (`SHEET_DEPTH_OFFSET`, a constant `polygonOffsetUnits` pull toward the camera): a coplanar pair makes the depth test a coin toss and the printed map flashed blank under a drag. The constant offset, rather than a slope offset, keeps the sheet in front at every camera distance.

A standee wears the module's own counter. `unitArt.ts` maps (power, kind, reduced) to a published face under `units/` — the printed front, or the back the module's "Reduced" layer flips to after a step loss — painted into a canvas texture (`counterFace.ts`), with the module's reserve badge over a reserve army. The UK's 1st, Indian and Commonwealth armies keep their own faces (`UK-armyFirst`, `UK-armyIndian`, `UK-armyCw`), and the Ottoman Arab army uses `OT-armyArab`; the module has no reduced backs for those four, so the table keeps the front and draws the printed removal band over it. A squadron keeps its printed 200 × 120 proportions, so its standee is wider and shorter than an army's.

The standee is on the table before the image decodes, so the canvas is first painted with a drawn stand-in — the printed family's shape in the power's colour, "R" for a reserve, the reduction band. A face that fails to decode keeps that stand-in; `data-faces` reports how many textures came from the module. Colours never appear as literals: `palette.ts` reads the `--ie-*` custom properties, including the felt ring set (`felt-move` … `felt-selection`) that `scripts/check-ie-contrast.mjs` holds to 3:1 on the cloth.

### The player displays and the influence chart

`table3d/panelLayout.ts` gives each of the six displays a 1700 × 2181 board-unit footprint (the scan's 2470 × 3169 aspect), three in a row above the sheet (y = −2481) and three below (y = 5762), with the influence chart (1620 × 2400) at x = 8026, y = 1531; `TABLE_BOUNDS` is the union, and the felt plane and rim are built from that box. The display image is the published scan; the live markers are painted onto the same canvas at the printed box centres, with one ladder per track in `panelLayout.ts` — origin, 150 px pitch (147.5 px on the UK's narrower ladders), and the two-row wrap of the key ladders — each origin pinned to the setup marker in `data/generated/campaign-setup.json` by `panelLayout.test.ts`. A marker at value *v* is `x0 + (v mod perRow)·pitch`, `y0 + floor(v / perRow)·162`. Fixed boxes carry the war budget, CP chain, reserve armies and (when a war's `truceTurns` is running) the truce counter, with a small `WB`/`CP`/`R` label.

`table3d/influenceChart.ts` holds the chart's grid: seven columns at 215 / 448 / 684 / 916 / 1151 / 1389 / 1630 px and eleven rows from y = 613 every 170 px. Clicking a column during the reader's own action phase opens a DOM card with TE / TA / neutral, wired to the same `placeMpit` move, `canSpend(1)` check and `confirmActions` preference as the 2D `MpitPanel`; outside the phase (or for Italy's engine-owned column) it lists the counters read-only. Because the printed chart is a texture, the hit test unprojects the pointer and converts board units into chart pixels (`chartHitFromBoard`); it never uses `Raycaster`.

The map's own tracks are flat printed counters at y = 0.009: the campaign turn marker at `5915 + 180·(turn−1)`, the Great War turn at `5917 + 180·gw.turn`, the World Tension marker at `5921 + 180·wtt`, and one alliance chit per power on the Alliance Track at `2227 + 366·box`, all from `table3d/mapTokens.ts`, which agrees with `PrintedBoard.tsx` within a few board units.

## 5. Assets and performance

`scripts/generate-ie-table-textures.py` derives two textures from the published scan and records their checksums in `data/generated/table-textures.json`; `yarn ie:table:check` fails when they drift (CI runs it). The derivatives are *not* in the VASSAL manifest: `maps/world.jpg` already covers the source.

| Texture | Size | Bytes | Used when |
| --- | --- | --- | --- |
| `maps/world-table.jpg` | 4096 × 2903 | 2.9 MB | `maxTextureSize >= 4096` |
| `maps/world-table-small.jpg` | 1024 × 726 | 0.2 MB | small GPUs, phones |
| `panels/{POWER}.jpg` | 1000 × 1282–1283 | ~0.2 MB each | the six player displays, `maxTextureSize >= 4096` |
| `panels/{POWER}-small.jpg` | 560 × 718 | ~0.06 MB each | small GPUs, phones |
| `panels/influence-track.jpg` | 900 × 1333 | 0.24 MB | the MPIT chart (480 × 711 on phones) |
| `units/*` | 141 × 141 (army, elite, EF) or 200 × 120 (squadron, dreadnought) | ~10–30 KB each | one face per standee, decoded once and shared |

The sheet loads in two steps. The 1024 px derivative is applied as soon as it
decodes (on a desktop the table shows it while the 4096 px scan downloads), and
the full scan replaces it on decode; a renderer whose `maxTextureSize` cannot
hold 4096 only ever requests the small one. Until either arrives the sheet is a
drawn paper-and-title stand-in, so the table never opens on an untextured white
plane. `data-sheet-texture` reports `pending` / `preview` / `loaded` / `failed`;
`data-sheet-resolution` reports the width actually on the sheet (0 / 1024 /
4096). The map panel also starts the preview and the lazy table chunk when the
reader reaches for the 3D chip, and the server caches `/imperial-elegy/` assets,
so a remount or a repeat visit does not fetch the scans again.

Budget, measured on the 1440 × 900 desktop target: first frame under 1.5 s on a warm cache, and the opening table draws 145 markers and ~34 standees over 16 distinct faces. The displays and the chart add seven draws (one textured plane each) and the map's nine printed counters one each — about sixteen draws in all, under the e2e ceiling of 80. A display repaints only when one of its own values changes (or a marker counter decodes): the canvas is reused, so a move never re-uploads a scan. The renderer is created with `powerPreference: "high-performance"`, `pixelRatio` capped at 2, and soft shadows only in the felt material. Order of degradation when a device cannot keep up: shadows off → pixel ratio down to 1 → the small texture. None of these changes what the board says.

## 6. Failure and lifecycle

- **No WebGL, or a lost context:** the host renders the sheet and says so (`ie-table-3d-fallback`). A renderer problem never blocks a turn.
- **A sheet scan fails:** the table keeps the preview when it has one, otherwise the drawn stand-in, reports `data-sheet-texture="failed"`, and stays playable.
- **Lazy chunk:** three.js is imported only by `TableMap`, which `MapPanel` loads with `React.lazy`. The sheet path, SSR and the unit suites never load it; a source-level test keeps it that way. Reaching for the 3D chip warms the chunk and the preview without mounting either.
- **Hotseat:** only the seat in front mounts a board, so there is one context at a time; `dispose()` releases the context explicitly, because a browser caps how many a page may hold.

## 7. Verification

- `components/table3d/*.test.ts` — camera round-trip and clamps (including the elevation floor), the walk (direction, screen-relativity, distance scaling, sheet clamp), fit framing, pick radius and tie-breaks, counter-face coverage for every power × kind, and `unitArt.test.ts` (every face exists on disk, a two-step counter flips to its printed back, only a reserve army carries the badge, a naval face keeps 200 × 120). `walk.test.ts` pins keys→axis and stick→axis; `panelLayout.test.ts` re-reads the setup and asserts every ladder origin lands on its printed start marker; `influenceChart.test.ts` pins the columns/rows and the board-to-chart mapping; `mapTokens.test.ts` pins the printed turn / tension / alliance boxes.
- `components/MapPanel.test.tsx` — the chips, the lazy boundary, the fallback.
- Browser and WebGL coverage is outside the current CI workflow. Use the manual checklist above when reviewing table interactions.
- `yarn ie:table:check`, `yarn ie:tokens:check`, `yarn ie:contrast`.
