# The vector board

The board used to be rendered as one bitmap: `maps/world.jpg`, a 7706x5462 scan
of the printed map at roughly 15 MB. Opening the board downloaded and decoded
all of it before a single space appeared, and everything — place names,
counters, the connection lines — was baked into those pixels, so at fit zoom a
space was a handful of pixels wide and hard to hit.

The map is now drawn as vectors:

- **Terrain** — coastlines, region washes and the seas — is traced once from the
  scan into `src/imperialElegy/data/map-background.json` (about 120 KB of SVG
  paths, in the same 7706x5462 coordinate space as `constant/spaces.ts`).
- **Everything else** — space markers, connection lines, place names, unit
  counts, control colours — is drawn live from game state, so it stays sharp at
  any zoom and always matches the rules.
- **The Great War board** (`maps/greatWar.jpg`) is still an image: it is a small
  (1.6 MB) reference map with no interactive spaces, fetched only when its tab is
  opened.

## Three atlas sheets

The interactive board is split into the three playable sheets the war is
actually fought on:

- **Europe & America (`欧美`)** — the Atlantic/European board plus the North
  America inset;
- **Asia (`亚洲`)** — the Asian board and its Pacific boxes;
- **Africa (`非洲`)** — the African board, including the Africa inset and the
  North African spaces printed on the main map.

The chips live in the map's **视图 / View** menu (`ie-map-menu`;
`ie-map-section-europeAmerica`, `ie-map-section-asia`,
`ie-map-section-africa`) — they were the framing bar's own chips until the bar
was collapsed to three controls, and on a phone they are ordinary rows in the
menu's sheet instead of `display: none` below 460 px.  Selecting one crops the
SVG viewBox in `components/map.tsx` to the section's box and clamps pan/zoom to
that crop, so the three sheets can each use the full panel instead of sharing it
with the whole world map.  The **Whole map** chip still restores the complete
printed sheet, and the space finder automatically switches to the sheet
containing the space it locates.

## Regenerating the terrain

The traced paths are generated, not hand-drawn. Regenerate them after replacing
the scan:

```sh
python3 -m pip install --user numpy pillow
python3 scripts/generate-ie-map.py --preview /tmp/board.png
```

The script:

1. blanks every printed overlay the runtime redraws (space counters, adjacency
   lines, the naval-box plates and the chart panels);
2. classifies the remaining paper as land (warm parchment) or water (cool tint);
3. inpaints the blanked counters from their surroundings with a bounded
   breadth-first fill, so a counter sitting on a coast cannot gouge the
   shoreline and a chart printed over a gulf cannot seal it;
4. traces the resulting land, simplifies and smooths it, and writes one even-odd
   path per board region — the main map plus the Africa and North America inset
   panels.

`src/imperialElegy/map-background.test.ts` verifies the committed JSON against
the committed scan (SHA-256), checks that every subpath is closed, that the
inset panels sit inside the main map, and that every space falls inside the
printed paper.

## Printed connection lines

The board draws a line between every pair of adjacent spaces, and which line it
is matters:

| Line | Meaning |
| --- | --- |
| Solid dark | ordinary land frontier |
| Dashed dark | difficult frontier (the Alps, the Carpathians, the Caucasus) |
| Heavy dash | severe frontier |
| Dash-dot | the Trans-Siberian Railroad |
| Solid red, over water only | a sea route |

All of them are drawn, from `CONNECTIONS` in `constant/spaces.ts`, with the
styles in `components/connectionStyle.ts`.  Each line is trimmed at both ends so
it stops at the marker edge (a line running under a counter reads as a smudge on
the counter), and the sea routes are masked to the traced water so a long route
never cuts across a continent.  The selected space's own links are redrawn on
top, brighter.

Ports also print an anchor mark, which is the board's cue that a fleet can reach
the space; drawing a red line for each of the 120 sea routes at once turned the
sea into a web, so the anchors carry that information at rest and the routes
appear when a space is selected.

## Interaction

The interaction rules live in `components/map-geometry.ts` and are tested
without a DOM in `components/map-geometry.test.ts`:

- the clickable radius of a space is derived from **screen pixels** (14 px for a
  mouse, 22 px for touch) and clamped, so a space stays clickable at fit zoom
  without becoming a target for near misses when zoomed in;
- the nearest marker to the pointer wins, and legal targets get a small
  preference, so clicking two adjacent spaces in Germany selects the one aimed
  at rather than whichever is painted on top;
- the wheel and pinch zoom about the pointer, and panning is clamped so the
  board always covers the viewport;
- a pinch **sticks**: the zoom a pinch reaches is the zoom that remains. Fingers
  never leave the glass together, and the finger left behind drifts a few pixels
  before it goes; that drift pans the zoomed view (`panBy`) instead of dragging
  it back to the view the whole gesture started from. A resize of the map
  element — the phone's browser chrome sliding away, the bottom dock opening —
  does not re-frame either, because the view is in board units and only the
  first measurement needs a frame;
- place names are placed greedily by importance (selection, legal targets,
  occupied spaces, capitals, the rest), never overlapping each other or a
  neighbouring marker's counter, and more names are revealed as the player zooms
  in.

### Reading a space

Hovering a space — on the sheet or on the 3D table — opens one card
(`components/StackPopover.tsx`, the same element both presentations mount), and
it is the space's whole record rather than a count of its counters:

| Line | Source |
| --- | --- |
| name, space type, key class | `SPACES[id]`, `effectiveKeyType` |
| control, wartime occupation, influence / diplomacy / ally | `G.spaces[id]`, `controlLabel` |
| fort, pacification, rebellion | `G.spaces[id]` |
| trench posture or trench line | `state.trench?.status`, `state.trenchLine` |
| flashpoint theatre | `spaceFlashpointNames` |
| ports | `SPACES[id].ports` (the anchors the board prints) |
| adjacent spaces (six, then a count) | `neighboursOf` |
| the seat's supply line | `hasLoc` (5.6); omitted for a spectator |
| every counter group, by power, kind and step | `spaceFacts` |

`spaceFacts.ts#spaceFacts` is the one source for the units line: it groups the
space's whole stack, including the minor powers', rebels', US and Italian
counters that `stackSummary` leaves to the SVG's colours, so the total a reader
sees always matches the counters under the pointer. `majorGroups` is exactly
`stackSummary`, which the printed tokens paint; both share `isOneStep` so
"reduced" means the same thing in each.

The card never takes focus when it is opened by hover — the pointer crossing the
board would otherwise steal focus from whatever the player is typing in — and a
press on the board clears it, so it cannot hang over the space a player is about
to act on. A finger has no hover, so the map's **i** button
(`ie-map-space-info`, in the map's own controls) opens the same card for the
selected space; the `+N` counter still opens it too. The map's one-line hint
(`mapHint`) is printed at the foot of the card, and `heading` names what a click
would do when the space is one of the current legal targets.

### Acting on a space from the map

A space's action rows are reachable without opening the Orders drawer. The
popover (`components/SpaceActionPopover.tsx`) opens on:

- **right-click** on the sheet or the 3D table (a right-drag still pans the
  table; only a right-click that did not drag opens the card);
- **long-press** for 500 ms (`LONG_PRESS_MS` in `map-geometry.ts`), which is
  cancelled by 6 px of travel (`DRAG_THRESHOLD_PX`), a second finger, or a
  synthetic `contextmenu` — so a pan or a pinch never opens it;
- the **Actions** button on the selected-space card, both on desktop and on a
  phone (the phone card hides only the drawer's button, not this one).

The rows are the drawer's own: the popover and the Orders list both run
`spaceActions` (`spaceActionModel.ts#spaceActionRowsForSpace`), so labels,
costs, enablement and the printed refusal reasons cannot drift. The popover
titles itself from the space it was opened on, not from the map selection, and
it never changes that selection — opening it must not cancel a soft targeting
mode. A selection-dependent row ("Move selected unit") therefore appears only in
the space the selected unit actually stands in.

Only `submitTargeting` spends CP on a map click; the rows run through `doAction`
exactly as the drawer's do. The drawer keeps its complete list: the popover is a
faster entry, not a replacement. A spectator, a bot seat, or a board owned by a
pending decision / battle / result gets no popover; a seat that may not act
*this* impulse still gets a read-only card naming the space.

Escape closes the card (in the capture phase, so the board's own Escape handler
does not also cancel the selection), as does a press outside it.

Every board panel folds from its title bar (`IEPanel` in `components/theme.tsx`),
which matters on a phone and whenever a player is reading their hand, the log or
a decision instead of the map.  Clicking anywhere in the bar toggles the body;
the controls that live there — tabs, badges, close buttons — keep their own
behaviour, and a caret button carries `aria-expanded` for keyboard and
assistive-tech users.

A folded panel can still say what it holds, so folding never hides something
required: the map panel shows how many spaces are legal right now, and the
decision panel says that a decision is waiting.

The space chooser (`components/SpacePicker.tsx`) replaces the previous
145-entry `<select>`: it searches both printed languages ("柏林" and "berlin"
both find Berlin), filters by region, can show only the spaces the current
decision can use, and can centre the map on a space without selecting it. Its
filtering logic is `components/spaceFilter.ts`, tested in
`components/spaceFilter.test.tsx`.

## The printed sheet

`/board/imperialElegy` is the board as a single static vector sheet, not the
interactive map. It keeps the scan's 6693 × 4382 paper box and draws every
space, frontier, naval-box plate, counter flag, nameplate, chart and track from
`constant/spaces.ts` and the printed values beside it. Nothing is fetched at
runtime: the sheet has no `<image>`, no external font and no stylesheet
dependency when it is exported.

- **Route** — `src/imperialElegy/components/PrintedBoardPage.tsx`, linked from
  the map's 视图 menu as **印刷版图 / Printed board**.
- **Sheet** — `src/imperialElegy/components/PrintedBoard.tsx`; it uses the same
  traced terrain as the game map, so the two cannot drift apart.
- **Export** — the page's **Download SVG** button serialises the inline SVG at
  its native size. The checked-in snapshot is
  `public/imperial-elegy/maps/imperial-elegy-board.svg`, served directly at
  `/imperial-elegy/maps/imperial-elegy-board.svg`. The page also offers 100–400 %
  viewing zoom; printing hides the toolbar and app bar.
- **Tests** — `printedBoard.test.tsx` checks every land space, every naval
  plate, all nine printed charts, the four frontier line styles and the absence
  of raster or network references.

## The live map uses the printed language

The interactive map is no longer a flat set of coloured blocks. It now draws the
same counter vocabulary as the printed sheet:

- every controlled counter is a cream paper edge under the control colour, with
  a printed national flag; a minority nationality's flag wins over the
  controller's, exactly as the sheet prints it;
- capitals are eight-point stars, naval bases triangles, territories circles,
  and naval boxes are cream plates with a blue title band and an anchor;
- names are printed on cream nameplates rather than free-floating text, and the
  selected/highlighted plate is tinted gold;
- the sea, paper, coastline and graticule use the standalone sheet's palette.

The shared primitives (`Flag`, `capitalStar`, `PrintedNameplate`,
`markerRadius`, flag selection) live in `components/printedStyle.tsx`, so the
reference sheet and the live board cannot drift apart. `printedMap.test.tsx`
pins the flag, nameplate and naval-plate layers.
