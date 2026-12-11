# Imperial Elegy — implementation notes

The web implementation of **Imperial Elegy: The Imperial World at War, 1850–1920** (VUCA
Simulations, design Michael Lorino). This file maps the implementation and points to the document
that owns each topic.

## The 3D table

`TABLE_3D.md` describes the map's second presentation: a 3D tabletop (three.js, orbit camera,
standee counters) beside the printed sheet. The sheet stays the default; the `3D` chip in the
map's 视图 / View menu switches, and the choice is remembered.

## Visual system

[`MINIMAL_UI.md`](MINIMAL_UI.md) (2026-11-25, "One Sheet") specifies the board's visual language
— palette, typography, surfaces, components, motion, verification — and replaced the Field Atlas
direction ([`VISUAL_SYSTEM.md`](VISUAL_SYSTEM.md) is now a pointer). Layout and behaviour are
specified here; the visual spec must not change them.

## Scenarios

Eight playable scenario setups plus Scenario 4's "No GW" victory modifier are printed, and all
are implemented. [`SCENARIOS.md`](SCENARIOS.md) records each page by page: the transcribed data
(`constant/scenarios/`), the per-scenario printed rules (`engine/scenario.ts` /
`engine/scenarioSetup.ts`), the evidence, and how to add one.

## Sources of truth

1. `IE_playbook.pdf` — the living playbook; its campaign setup, national goals, card descriptions
   and Great War tutorial take precedence.
2. `IE_rule.pdf` — the living rulebook.
3. `Imperial Elegy 1.1.0-beta.4.vmod` — the VASSAL module: artwork, printed space positions and the
   saved campaign setup cross-check.

The module is a **beta** with known production errors; corrections live in `CORRECTIONS.md` and in
the data (`source` / `correction` fields on cards and goals). Card text was transcribed from the
printed faces, OCR being only an aid, and every card was reviewed.

## Reproducing the assets

```sh
python3 scripts/extract-imperial-elegy.py          # publish assets + module metadata
python3 scripts/extract-imperial-elegy.py --check  # verify checksums
```

The script reads the `.vmod` archive, copies the required artwork to `public/imperial-elegy/`, and
writes:

- `public/imperial-elegy/manifest.json` — module name/version, original filename, published path,
  SHA-256, byte size and dimensions per asset;
- `src/imperialElegy/data/generated/module.json` — boards, zones, card slots and used images from
  `buildFile.xml`;
- `src/imperialElegy/data/generated/campaign-setup.json` — the decoded `campaign-setup.vsav`
  (VASSAL's `!VCSK` envelope XORed with `0xCC`): each piece's board, coordinates and zone;
- `src/imperialElegy/data/generated/deck-entry.json` — the saved deck placement, a cross-check
  for the printed decade bands only.

The manifest omits timestamps, so extractions are diff-stable. Promotional cards P1–P3 and the two
bot reference charts are not published; the bot player aid lives in `engine/bot.ts` (B1/B2).

## Running

```sh
yarn start          # Vite dev server
yarn serve          # build + boardgame.io server (multiplayer)
```

- Local hotseat: <http://localhost:5173/localIE>
- Solo (pick one great power): <http://localhost:5173/localIE/solo>
- Printed board (static, 1:1 vector sheet): <http://localhost:5173/board/imperialElegy>
- 3D table: the `3D` chip in the map's 视图 / View menu on any board page.
- Full-screen map: the `⛶` in the map's framing bar or the track strip, or `f`.
- Online match creation: `/imperialElegy`
- Join/spectate: `/join/imperialElegy/:matchID/:player` (or `/spectate`)

Seat order is fixed by rule 4.3: **GE, UK, FR, AU, RU, OT** (seats 0–5). Local hotseat keeps all
six clients mounted (switching tabs never restarts the match); `1`–`6` or `[` / `]` switch seats.

### Solo: one great power against five bots

`/localIE/solo` is the solo setup page: one radio per great power, the printed scenario picker and
Scenario 4's "No GW" modifier, and one **Start solo match** button. The five unpicked powers become
Rule 34 bot seats, so the page writes `{power, scenario, noGw}` (`components/localSetup.ts`) and
opens `/localIE/solo/play` (`components/soloMatch.tsx`), which mounts **one** board, the chosen
power, plus five headless bot clients; it never mounts the hotseat shell and has no seat strip, seat
switching or bot board. **New game** confirms, then returns to `/localIE/solo`; it never silently
deals the same setup.

The hotseat shell's header button is also **New game** (`ie-seat-setup`): it confirms
(`ie-new-game-dialog`), then opens the seat-setup screen, whose `ie-back-to-match` returns to the
running match; only `ie-start-match` deals a new match. The multi-seat entrance `/localIE?solo=1`
still exists (it pre-ticks P2–P6), and plain `/localIE` starts on P1 with six human seats; neither is
used by solo mode.

### Online tables of 2–6 humans

An online match always creates all six seats: every power owns a hand, a deck and a national
characteristic, and the phase flow walks `POWERS` by name, so fewer boardgame.io players would leave
powers nobody can move. The lobby chooses the number of **humans** (2–6); the rest are Rule 34 bots:

- The create panel (`src/components/create-match.tsx`) offers 2–6 humans, previews which powers
  become bots (the seat order's tail: 2 humans give `FR, AU, RU, OT`), and posts
  `{numPlayers: 6, setupData: {bots: [...]}}`.
- `configuration.ts` owns the split (`IE_MIN_HUMANS`, `parseBotPowers`, `humanPowers`,
  `firstHumanSeat`, `validateIESetupData`); `validateSetupData` refuses fewer than two humans,
  because 1 human + 5 bots is the solo entrance, not an online match.
- `engine/setup.ts` copies the list into the public `G.bots`: the board marks those seats read-only
  and shows the bot banner, the lobby's match table labels them 🤖, and the join page offers invite
  links for human seats only.
- The server plays them. `src/game/ieBotDriver.ts` seats each bot with its own name and credentials
  at match creation (which stops a human joining a bot seat), then after every stored state change
  asks `botDecision` what the bot seat does and dispatches it through a Master authenticated as that
  seat — Socket.IO has no `bots` hook and boardgame.io's Master accepts moves only from active
  players. A decision refused three times falls back to the phase's own exit move, the hotseat
  driver's escape. `server.ts` wires the driver to the storage wrapper and the per-match pub-sub
  channel.

### Tabletop corrections (online and solo)

An online match can be created with the lobby's **桌游修正 / Tabletop corrections** switch, and the
solo setup page offers the same switch (the engine still runs the five bot seats). The engine keeps
resolving every rule automatically; the switch only adds an escape hatch for the **host seat** (the
first human seat in an online match, the player's own power in solo) so the table can record what it
actually did:

- `setupData.tabletop: true` is stored as `G.tabletop` and pins `G.tabletopHost`. Local hotseat does
  not pass it, so the mode does not exist there; solo stores the flag in `localStorage` and hands it
  to its own match page.
- The board menu grows a host-only **桌游修正** dialog (`components/TabletopPanel.tsx`; in solo the
  one human seat is the host): powers
  (stability/industry/VP/alliance/MPIT), spaces (control/occupation/influence/diplomacy/ally/trench,
  forts, pacification, key type and home overrides), units (place/remove/move/steps/owner, including
  reserve boxes and attached elites), cards (the host's own hand ↔ deck/discard/removed) and a
  whitelist of once-per-game persistent markers.
- Every correction is an auditable public log line (`tabletopAdjusted` with before/after). It does
  not consume CP, advance a phase, roll dice or trigger a rules-side elimination; derived tracks
  (keys, manpower, power projection) recalculate from the corrected map. A correction is refused
  outside the mode, from another seat, from a bot seat, after the match ended, or while a live
  battle owns the board. A pending decision does not block it — recording the state a decision was
  waiting on is one of the mode's uses.
- Other seats' hands are never touched, and the corrected card's identity is masked in their logs by
  the existing privacy layer.

### Settlement and correction model

[`SETTLEMENT.md`](SETTLEMENT.md) explains why the answer to "manual settlement or full automation" is
layered rather than either one: the engine stays authoritative, printed choices become pending
decisions, and ambiguous or not-yet-tested rules take a marked engine default that the player may
correct. It defines the correction record, the solo-first permission boundary and a P0–P4 roadmap;
it does not change the rules or the tabletop mode described above.

### SVG card faces

`components/CardFace.tsx` renders all 100 action cards, 12 home cards, 10 Great War cards and 49
National Goals from the transcribed data. Inline SVG draws the frame, CP/VP, type, title, rules and
vector emblems; a face makes no raster-image or external-font request. The original card assets
total approximately 13.4 MiB and remain as source references.

A face prints the selected UI language only: there is no **English text / 中文译文** disclosure
beside a face in the hand or inspector; a player switches the board's language instead. The
inspector opens on the vector face in the reader's language, and one full-width button beneath the
card's operations — **英文原图 / Original card image** — swaps the body to the printed English scan
and back (**中文卡面 / Localized face**); it is the chart lightbox's *文字 / 印刷原图* swap, nothing
is fetched until pressed, and the operations and sticky header (its ✕ brass-filled and always on
screen) stay put. The edit-in-place (`expandAll`) body also drops the translation disclosure. Long
rules extend the SVG height instead of being clipped or set in tiny type. Missing module faces,
including action cards 21/82 and goal 22, use the same renderer; photographs become lightweight
vector emblems.

### Card choices

Whenever the rules ask the player to *pick a card*, the choice renders the printed face, not a title
button: the diplomacy home card, the end-phase National Goal draw-and-keep, the combat windows
(A043/A058–A062, GW-03–GW-06) and the face-down auctions. A card offered in several printed modes
(A066, the UK's two auction sides) keeps one face with one button per mode; A061's two clauses are one combined play.
`components/CardChoice.tsx` is the shared wrapper; `HandChoices` (top of the Orders tab) and
`PendingPanel` both use it. Space, power and unit options stay plain buttons.

Two card moves are **draws, not picks**, and show no face: the prep-phase discard for +1 stability
and the 11.1 deal's transfer both take random cards from the giver's hand (print: "discard a random
card"; "all card draws must be random"). The engine resolves each card from `ctx.random` when the
rule names (the prep discard immediately, a deal when diplomacy closes), so no move takes a card
argument; mandatory events and home cards are excluded from every draw. A deal is a **formal
agreement**: proposed with counts, accepted by the other seat, and only then drawn — see
[`NEGOTIATION.md`](NEGOTIATION.md).

### Required versus optional

The home card and the National Goal draw-and-keep are mandatory; the prep-phase stability discard and
the 11.0 "show a card" control are optional. The board distinguishes them, so an optional action
never reads as "you cannot continue until you pick":

- mandatory: a gold-bordered box, and the dock summary names the step (`尚未选择本土牌` / "Home card
  not chosen yet" in diplomacy, `需要选择卡牌` / "Required card choice" for the Goal);
- optional: a dashed frame and an `可选` / "Optional" tag, summary `可选：随机弃牌换稳定` /
  "Optional: discard a random card for stability", and a hint naming the way out ("press Ready to
  continue without discarding" / "转交卡牌并非必须").

`handChoiceAvailability` returns `{required, optional}` so the turn panel's summary and the hand
tray's pointer follow one rule. The discard is offered only when a legal card is in hand, so an
empty optional section is never rendered.

### The turn panel

The 348 px turn panel in the right-hand column (`components/TurnPanel.tsx`) replaced the deleted
`components/CommandBar.tsx` and `components/RailTabs.tsx`; on a phone the four-tab dock presents its
bodies one at a time ([Phones](#phones)) and its tab strip is hidden. The head carries the desktop CP
readout (`ie-command-cp`) and the step buttons (准备完毕, 停牌, 继续); the track strip's phone chip
reuses the id (`ie-track-cp`, `display: none` from 768 px up), so exactly one is visible at 1440×900.
Three tabs:

- **Orders** — five pages behind one segmented control (`components/OrdersPanel.tsx`):
  - **Actions** (`ie-orders-tab-actions`) — space name and control, the legal rows (cheapest first,
    each printed **once**), and the refused rows folded into one `ie-unavailable` section keeping
    every printed reason; the fold is remembered (`ie_show_unavailable`, also in the Display menu).
  - **Space** (`ie-orders-tab-space`) — control, markers, fort, pacification, key type, connections,
    supply and read-only unit chips; the unit buttons (`ie-unit-<id>`, `ie-select-stack`) stay on
    Actions, where they arm the map's rings.
  - **Influence** (`ie-orders-tab-influence`) — the 8.0 MPIT matrix and 33.x national actions.
  - **Deals** (`ie-orders-tab-deals`) — the 11.0/11.1 table (faceup cards, offer form, inbox with
    confirm / refuse / counter / withdraw, this turn's settlements), diplomacy phase only, pulled
    forward by an arriving offer. The form is **one-way**: a `给出 / 获取` switch
    (`ie-deals-direction-give|take`) and a count (`ie-deals-count`) bounded by that direction's
    dealable hand, so there is no second count. Until the table finishes it shows the 9.1 step
    (`ie-deals-negotiation-step`, button `ie-finish-negotiation-from-deals`), then the home-card
    step (`ie-deals-home-step`, button `ie-open-home-card-from-deals`).
  - **Naval** (`ie-orders-tab-naval`) — amphibious assault, naval transport, interception, while one
    is offered; an interception window pulls it forward.

  Pages stay mounted (inactive ones `hidden`), so an armed confirmation, a half-filled naval form
  and the bots' effects survive a switch; all share one `spaceActions` computation
  (`useSpaceActions`). A pending decision, battle or result replaces the Orders body (`PendingPanel`).
- **War** — only during a limited war or the Great War: trench board, war panel and Great War panel,
  whose controls live in the Orders drawer's War tab.
- **Log** — public history, newest first.

Both required card choices are dialogs (`components/CardChoiceModal.tsx`). The **home card** opens
from `ie-open-home-card` (or `ie-open-home-card-from-deals`), because 9.1 puts negotiation first:
cards (11.0) and random-draw deals (11.1) come *before* a Home card. Each seat presses
`ie-finish-negotiation` (or `ie-finish-negotiation-from-deals`) and the entry stays absent until
every surviving seat has; it can be closed unanswered (`ie-choice-close`; `ie-choice-continue` reads
`暂时关闭——稍后再选` / "Close for now — choose later") and stays owed until a card is picked. The
**National Goal** pick raises itself (the end step cannot continue) and continuing keeps the first
Goal. With a decision already in the Orders body the choice falls back to the inline form; the
stability discard stays inline atop the Actions page.

A decision **this** seat owes is a dialog too (`components/DecisionModal.tsx`, sharing
`components/Modal.tsx`) over the board, the Orders body behind it still mounted. Another seat's
decision, an open battle and the final score stay in the Orders body. Another seat's decision is
**named** (`法国决策中` / "France is deciding", `decidingText` in `components/i18n.ts`) in the seat
strip's pending label, panel heading, dock summary, status badge and track-strip notice
(`ie-seat-alert`, which adds the kind); only the hotseat's notice carries `前往` / "Go to seat".

Home cards are pinned to the front of the hand (`pinHomeCards` in `components/cardDisplay.ts`). The
tab bar is a roving `tablist`; on a phone the dock bar owns selection and `ie-turn-tabs` is hidden.
The panel keeps the historic `ie-dock` / `ie-dock-summary` / `ie-pending` / `ie-command-cp` ids for
the Control and static-markup suites.

The action phase has one exit (12.0): `停牌` while the impulse is unused, `结束行动轮` once a card
was played or CP banked; both call `pass`, and only the unused form is subject to 12.0's
zero-or-one-card restriction. `pass` is the only exit — it forfeits remaining CP on a used impulse
and enforces `canPassNow` on an unused one; there is no `endImpulse`.

**One card per impulse.** 12.0 allows one card per impulse — for CP or as its event — then that
card's CP. `playCard` refuses a second card while the impulse is used, and “used” survives the last
CP spent (`impulseAlreadyUsed` reads `G.cpRemaining > 0` **or** `actionCpSpentThisImpulse`). A
mandatory event's 2 CP are that impulse's budget: spendable, but no second card. `cardAvailability`
uses the same predicate, so disabled buttons and the refused move agree;
`oneCardPerImpulse.test.ts` pins the CP card, the mandatory event and the next impulse.

A mandatory event is one control: 12.0's CP play *is* its event, so the tray hides the CP button and
keeps the event button with the printed type — `打出强制事件` / `Play mandatory event`. A105 alone
keeps both (its "played for CP the event does not trigger" clause) and reads `打出强制响应`;
ordinary cards keep `打出事件` / `Play event`. A playable hand row shows no type badge. Once a seat
has chosen its home card the pending-choice faces remain but the summary and the "required card
choice" state clear.

### Layout at 1440×900

`components/BoardLayout.tsx` and the stylesheet split the board into three regions plus two surfaces
that open on demand (see [`MINIMAL_UI.md`](MINIMAL_UI.md) §5):

```
+--------------------------------------------------------------+
| status row (44 px): turn · step · seats · figures · CP · menu|
+--------------------------------------------------------------+
| [ orders / hand drawer ]                                     |
| [ 348 px, left edge    ]   map (full width underneath)       |
| [ only while open      ]                                     |
| [ floating bar: seat · CP · Orders · Hand, bottom-left ]     |
+--------------------------------------------------------------+
```

- **Status row** — `components/TrackStrip.tsx`, 44 px, the only permanent chrome: turn and decade,
  one **step label** naming the current step and the acting power (a span, not a control — the `?`
  opens that step's reference; it replaced the four-button stepper), the hotseat's seat tabs
  (`SeatUiContext.seats`), the viewer's four figures (VP, stability, manpower, industry), World
  Tension pips with the "3: no war" warning, the five alliance boxes (cTA / aTA / N / aTE / cTE), the
  current limited war, the phone CP chip, `?` and the menu. World Tension
  and the viewer's seat print once (the repeated `n/5` badge is gone). From the Great War's outbreak
  the clock stops and the Alliance Track is resolved, so the cluster shows `GW n` in place of the
  campaign turn and drops the tension pips and alliance boxes; the war's rosters live in the Great
  War panel. The hotseat shell's controls (new game, help, difficulty) render inside that menu via
  `SeatUiContext.shellMenu`, so no second header row.
- **Map** — `components/MapPanel.tsx` (`map.tsx` draws spaces and units) owns the width the mat column
  used to take: 1392 px at 1440×900 with the hand folded.
- **Floating bar** — `components/MapHud.tsx`, absolute in the map stage's bottom-left: the seat, the CP
  left, `指令 / Orders` (reading `决策 / Decision` with its pip while this seat owes one) and `手牌 / Hand`
  with the card count. It is the desktop's permanent route to both left drawers (the status row no
  longer carries them), and in full screen it adds `退出全屏 / Exit full screen`. An open left drawer
  slides it right of the drawer, and the map's bottom legend indents its content past the bar, so the
  legend's ⓘ button and help text stay clear.
- **Player display** — the status row prints VP, stability, manpower and industry from `core.me`; the
  full printed display (`components/PlayerMat.tsx`) is the reference drawer's first section
  (`ie-ref-mat`) and the dock's Mat tab, reproduced item for item (tracks, key boxes, Reserve Armies
  and Box Limit, per-turn draw, VP, Industry Card and CP Chain slots, National Goals,
  characteristics). Every number comes from `POWER_DEFS` and the engine helpers (`cardsToDraw`,
  `reserveAllowance`, `industryTarget`).
- **Orders drawer** — 348 px over the **left** of the map, closed until asked for. The floating bar's
  `指令 / Orders` button opens it (it reads `决策 / Decision` with a red dot while this seat owes a
  decision), a pending decision or battle opens it by itself, and `Esc` or its × closes it; while
  closed it is `inert`. Opening the hand closes it (the two drawers share the edge). Its War tab is
  always present and is the single home of war operations:
  `components/WarDeclarationPanel.tsx` declares a war before one exists (defender, aim, objective and
  the 14.1 clauses picked in the panel, no map selection), `components/WarPanel.tsx` runs it once it
  does, and the Great War's `components/TrenchBoard.tsx` rows mount there while active. On a phone
  the same node is the dock's body for the Orders, Log and War tabs (`.ie-turn-slot` is
  `display: contents`).
- **Hand** — `components/HandTray.tsx`, the second **left** drawer (same 348 px, full table height),
  closed until the floating bar's `手牌 / Hand` button opens it; its own header folds it again and
  opening Orders closes it. The card body scrolls inside the drawer. Each
  card is one line — CP value, name, its two printed plays (for CP, the event) with every blocked
  button carrying its reason as a title; industrialise, show, the CP chain and Save live in the
  `CardInspector` the name opens, and a stuck card prints its first blocking reason. No filter, no
  sort select (always printed order), no type icon; every card may be played for CP (12.0), so a
  playable row carries no badge.
- **Reference drawer** — `components/ReferenceDrawer.tsx` opens from the right at an anchor (the
  row's `?`, the hand's rule links) and closes on Esc: the viewer's printed display (`ie-ref-mat`),
  the engine's tables — CRT from `crt()`, action costs from `ACTION_COSTS`, sequence of play from
  `phaseSteps` (`components/referenceTables.tsx`) — the other powers' dashboards, then the nine
  printed PNG charts (a chart opens `components/ChartLightbox.tsx` full screen). No rail or
  board-wide Reference tab, no always-open chart grid. Anchors are `chart:<id>`, `rules:<key>` or
  `display:<POWER>` — the power's board under `public/imperial-elegy/displays/`, opened by the mat's
  "Printed display" button (`displayAnchor` / `playerDisplayChart` in `ChartLightbox.tsx`). Each
  display keeps its own extension (UK board PNG, five JPGs) and an explicit `src`. The MPIT matrix is
  **not** here: `components/MpitPanel.tsx` is an action on the Orders Influence page (`ie-mpit`,
  `ie-mpit-controls`).

Actions in the space panel (`components/SpacePanel.tsx`) are one list computed by `spaceActions`
(`components/actionAvailability.ts`), grouped by kind (recruit, build, diplomacy, move, Great War).
`SpaceDetailPanel` holds the facts and read-only units, `SpaceActionsPanel` the possible actions with
`SpaceUnitPicker` for the unit buttons, mounted as the Orders Space and Actions pages. A legal row is
a button with a cost chip; a refused row is folded into `ie-unavailable` with its visible reason
line (the printed restriction is a block, not only a tooltip), and each row renders once.
Irreversible controls need two clicks, arm then confirm, through `components/ConfirmButton.tsx`:
play for CP, play the event, pass / end impulse, end diplomacy, continue, declare war.
`ie-declare-war` arms with `确认：宣战（n CP）` / `Confirm: declare war (n CP)`, naming the CP the
click will spend. Surrender keeps its own inline arm/confirm flag. All except surrender read the
`confirmActions` preference (`components/preferences.ts`; on by default, disarms on blur, Esc or
after 5 s).

A refused move is explained, not silent. Every labelled control — card play, response / industry /
chain / save, the phase buttons, declare war, pending options, map targeting and the Great War, war,
national-action, MPIT and naval panels — runs through the board's `doAction` wrapper
(`components/useBoardModel.ts`). boardgame.io answers a refusal with a bare `INVALID_MOVE` and does
not advance `_stateID`, so the wrapper waits 400 ms (local) or 4 s (remote) for the counter to move
and raises the `ie-toast` notice with the action's label and the reason the control computed. The
remaining limits are in [`UI_CHECKLIST.md`](UI_CHECKLIST.md) §12. Map interaction itself
(`components/useInteraction.ts` soft targeting, `components/IntentChooser.tsx`, the CP-spending
`submitTargeting`) is described in [`MAP.md`](MAP.md).

### Phones

Below 768 px the board is one column: the 44 px status row (step label, no figures or alliance boxes,
seat tabs scrolling, CP readout because the turn panel head hides `ie-command-cp`), the map, and
**one** bottom dock `data-testid="ie-mobile-dock"` replacing the old hand sheet and separate turn
panel. Attributes: `data-open` (`false` / `true`), `data-expanded` (`false` half, `true` full; only
while open), `data-tab` (`orders` / `hand` / `mat` / `log`, `war` while a war runs) and
`data-decision` (`true` while a decision, battle or result is owed).

The dock bar carries `ie-mobile-toggle` (open / close), `ie-mobile-expand` (half ↔ full) and the tabs
`ie-mobile-tab-orders|hand|mat|log` (`ie-mobile-tab-war` while a war runs); the active tab shows
inside `ie-mobile-body`. Closed 44 px (56 px with a decision owed), half 40 dvh, full
`calc(100dvh - 140px)`, and the map keeps the space above. A tab press while closed opens to half;
the toggle also starts at half, never full. `TurnPanel`'s tab strip and `HandTray`'s toggle / expand
are hidden on phones while their bodies stay mounted, so a switch resets neither panel state nor the
bots' effects. On desktop the wrapper and body are `display: contents` and the dock bar is hidden.
Short phones (≤ 699 px tall): 44 dvh half, `calc(100dvh - 120px)` full, 46 dvh decision cap.

- **Orders** — the [five pages](#the-turn-panel) behind a sticky segmented control (`ie-orders-nav`,
  tabs `ie-orders-tab-actions|space|influence|deals|naval`). Each page is its own scroll surface,
  pinned to its natural height (`flex: 0 0 auto`) so a tall page is reachable with a drag instead of
  being clipped by `overflow: hidden`. Every matrix track value is a 44 px target (three equal
  columns per power) and arming one does not reflow the grid. A decision owed makes the decision the
  Orders body.
- **Hand** — the card row with its per-card operations (on the row on desktop, in the inspector on a
  phone).
- **Mat** — the player mat, reachable on a phone now (the old layout hid it at this width); the same
  figures appear in the reference drawer's dashboards.
- **Log** — public history, newest first.
- **War** — only during a limited war or the Great War (as on desktop).

Hand and Mat are seat-only; a spectator's dock offers Orders and Log (plus War while a war runs).

While a decision, battle or result is owed the dock reports `data-decision="true"`. A decision
arriving on a mounted board opens the dock to **half** on **Orders**; collapsing it gives the 56 px
peek, the one-line `ie-mobile-decision-peek` (`有决策待处理` / "A decision is waiting", or
`法国决策中` / "France is deciding" while another seat owes it) in place of the 44 px bar, only while
owed **and** closed. The open dock is capped at **50 dvh** while a decision is owed and
`ie-mobile-expand` is inert, so the sheet stays at half rather than covering the map target.

The strip's ☰ menu is one full-width sheet at this width, every row reachable (card face, the two
switches, the three reference rows, the shell's new-game control); it is mounted, closed by an
outside press, a choice or `Esc`, which returns focus to `☰`.

The desktop mat remains narrower than the brief's 320 px column: 148 px beside the map (132 px below
1100 px), scrolling its own figures, [`UI_CHECKLIST.md`](UI_CHECKLIST.md) §12 item 9.

## Implementation status

The campaign game is playable end-to-end, but this is an **in-progress implementation**. The
rule-by-rule matrix, exact card inventory, known fallbacks and test/build evidence are in
[`IMPLEMENTATION_STATUS.md`](IMPLEMENTATION_STATUS.md); the rule map is
[`RULES_COVERAGE.md`](RULES_COVERAGE.md); the per-card record — what each of the 122 printed card
events runs, whether its printed “OR” became a real player choice, and which cards have no test — is
[`CARD_EVENTS.md`](CARD_EVENTS.md); the automation/manual split and its correction model is
[`SETTLEMENT.md`](SETTLEMENT.md). At a glance, the live game covers:

| Area | Live behaviour |
| --- | --- |
| Prep | Decade deck build, reshuffle, draw, optional random discard for +1 stability (mandatory events and home cards stay). |
| Diplomacy | Home-card selection and Metternich's Legacy, plus the 11.0/11.1 negotiation table: show cards to the table or privately, propose a formal pact to exchange randomly drawn cards, accept / refuse / counter, and every confirmed deal is drawn in seat order when the phase closes ([`NEGOTIATION.md`](NEGOTIATION.md)). |
| Action | Cards for CP or events, recruitment, fleets, influence, diplomacy, minor alliances, EFs, pacification, forts, industry, redeployment, declarations of war. Every card is a CP card (12.0), response and combat cards included; a mandatory event played for CP resolves its event then grants its CP; A105's printed hand-size clause is the only CP gate. |
| CP chain (live) | Up to two cards per action phase; mandatory events resolve on insertion; `useCpChain` funds one action per action phase (capped at 4 CP); chained cards stay face-up and are discarded at the end of the action phase. |
| Alliance events A015/A111 | Legal adjacent shifts, the impulse-start neutral restriction and the conditional WTT increase after resolution. Each positive MPIT marker rolls one d6; tied player rolls prompt, Italian ties reroll, crisis continuation retains the original card and player. |
| Harsh terms (8.3 / 16.2) | Two actual treaty options on the losing primary shift both primaries away from each other, with independent dice when both are neutral and the ordinary three-player cap; applies to interactive and explicit settlements, ally-knockout terms counted separately. |
| Territorial treaty eligibility (16.2.4–16.2.5) | Righteous defense permits unoccupied enemy keys/territories after a major defensive victory and returns an ally's own homes; colonial cession checks the losing power's controlled land connection to its capital, including AU/RU/OT overseas keys; follow-up space choices retain the chosen beneficiary and knockout target. |
| Righteous defense (Living Rules v1.1) | Acquisition tests a peacetime LoC after cession; returning a home is a separate option; occupied minorities may be liberated and immediately allied to the defender. Space/nationality choices, dual-home persistence, supply and later diplomacy are shared by the interactive and direct settlement paths. |
| Limited war | Validated declarations and aims, objectives, alliance and minor calls, initiative order (including A063 Rapid Mobilization's first-impulse priority), war budgets, maneuver, deploy reserves (with A063's free deploy and extra reserve army), land/naval battles, victory classification, an interactive treaty chooser with the realignment minor chooser, demobilisation and truce recording. |
| Response and combat windows | Response cards at the start of an action impulse, a wartime maneuver impulse, the wartime alliance step (A063/A064) and a Great War maneuver impulse; `warOnly`/`gwOnly` enforced, mid-impulse play blocked. Printed triggers too: A44/A89/A109 need the recorded French/Russian loss, A67 is played inside the open crisis decision (with the Impulsive Ruler exception), A65 inside `pacify`'s pre-roll mode; data-driven action and Great War combat cards with A066's side choice, A061's combined +2/no-mines play, A043's discard-pile special and A061's post-Dreadnoughts replacement remain in the battle window, including the post-dice GW-05/GW-06 window. |
| End | The printed 12-step order: reserves/militarism, fort decay, non-player builds, naval return to port, manpower, industrialization, truces, Wars of Independence, alliance resolution, World Tension, National Goal draws, turn/decade advance. |
| Crisis | The printed Crisis Table with every row/column, conference once/reroll, special Balkan/bordering/neutral results and the real blamed incident driving Italy's entry. |
| The Great War | Outbreak, alliance formation, NG scoring, national will, alternating turn order (including the bonus-impulse slot), planning, CP transfer, the face-down/face-up combat-card lifecycle, maneuver, winter, blockade, colonial war, neutral entry, elimination and victory. |
| Combat | CRT, support, elite units, EFs/EC losses, 18.6 support-army loss allocation, machine guns, forts, trench modifiers, retreats and advances; A043/A058/A059/A062 effects with end-of-battle draws, the GW-05 reroll, minor-defender windows, 18.8 decisive-battle follow-ups, 28.1 trench terrain/markers, overstacking/broken-LoC penalties and naval 19.7–19.9 retreat/occupation/port-fort resolution. |
| Information security | Server-authoritative randomness; hands, goal decks, deck order and pending private options are stripped by `engine/privacy.ts#redactForView`; secret moves are `redact: true`. Undo is disabled online; the local hotseat (`/localIE`) and solo (`/localIE/solo/play`) shells offer a one-step undo (撤回) of the seat's last action, handover actions included, through `engine/undo.ts`'s plugin — its snapshot lives in plugin state and each client sees only an availability flag. |

The per-area boundaries are summarized under [Known implementation
boundaries](#known-implementation-boundaries); the status document has the full list.

## Data layout

```
src/imperialElegy/
  types.ts                    JSON-serializable game state
  game.ts                     ImperialElegyGameDef (phases, playerView, moves)
  moves.ts                    validated moves
  configuration.ts            fixed seats and scenario list
  constant/spaces.ts          map spaces, connections, ports, home spaces
  constant/powers.ts          player displays, tracks, national characteristics
  constant/cards.ts           card/effect type definitions
  constant/cards.data.ts      all 100 action, 12 home and 10 GW cards
  constant/goals.ts           all 49 National Goals
  constant/setup.ts           campaign setup from the playbook
  engine/                     rules, deck, effects, pending, combat, GW, victory
  engine/limitedWar.ts        war-aim validation, initiative, victory, treaties (wired)
  engine/treatyChoice.ts      treaty option/space decision layer (wired)
  engine/greatWarFlow.ts      GW planning/maneuver/bonus/ally/winter (wired)
  engine/characteristics.ts   national-characteristic decisions (wired in part)
  engine/nationality.ts       core/minority nationality helpers (wired)
  engine/combatCards.ts       data-driven combat cards and modes (wired)
  engine/privacy.ts           playerView redaction (wired)
  engine/economy.ts           decade/CP-chain/industry/reserve helpers (wired)
  components/                 track strip, turn panel, mat, drawer, hand, map
```

`engine/greatWar.ts` remains the home of the one-off Great War rules (crisis, outbreak, Italy,
victory) and holds older flow helpers (`beginGwPlanning`, `winter`, `nextGwImpulse`) the live game no
longer calls; the live turn loop is `engine/greatWarFlow.ts`.

## QA screenshots

See `docs/qa/ie-hotseat-2026-11-12/REPORT.md` for the bilingual hotseat, map, chart and
online/spectator checks with screenshots.

## Validation

```sh
./node_modules/.bin/jest src/imperialElegy
./node_modules/.bin/tsc --noEmit
./node_modules/.bin/tsc -p tsconfig.server.json
yarn build            # tsc && vite build
yarn test             # existing regressions
yarn test:e2e         # Playwright browser tests
python3 scripts/extract-imperial-elegy.py --check
```

### Waiting in tests

Suites that drive six boardgame.io clients share one embedded `Local` master, so a move only becomes
visible once that master settles. Do not wait with `setTimeout`; read `_stateID` and wait for it to
change (`settle` in `src/imperialElegy/campaign.test.ts`), because fixed sleeps race the master on a
loaded runner. In Playwright, wait for the state the sleep was guessing at (`data-active` on a seat
panel, a button disappearing, a pending decision's `id` changing) rather than `waitForTimeout`.

### Browser suite

The four IE specs of the old shell (regression, controls, spectator, phone) and their
`playwright.ie-*.config.ts` files were deleted with the minimal-UI redesign; they pinned the old
shell's regions, ports and `data-testid` placement. IE's remaining browser coverage is
`e2e/ie-map-actions.spec.ts` (the map's action entries) and `e2e/strip-menu.spec.ts` (the ☰ menu) in
the default `yarn test:e2e` suite, plus `e2e/table3d.spec.ts` under `playwright.table3d.config.ts`;
that suite still runs the lobby, Virgin Queen and the shared card tables. What replaces the rest: the
Jest component suites, the design gates (`yarn ie:tokens:check`, `yarn ie:contrast`) and the manual
screenshots under `docs/qa/` (see [`MINIMAL_UI.md`](MINIMAL_UI.md) §7).

**Evidence:** the IE Jest suite passes **2641/2641 tests in 205/205 suites**; `tsc`, server `tsc`,
`yarn build` and `yarn build:server` are clean;
`python3 scripts/extract-imperial-elegy.py --check` verifies **501 assets**; the declared
`@i18n-chain/react@2.0.1` is installed in this checkout’s `node_modules`, so no shim is needed (see
[`IMPLEMENTATION_STATUS.md`](IMPLEMENTATION_STATUS.md#test-and-build-evidence)). The run includes
the combat-card, crisis, settlement, characteristics, logistics, card-choice, end-phase, alliance,
naval, privacy, Great War home-front, India/UK, Rome/GW-major and playability/UI suites.

The suites and their counts: `data.test.ts`; `components/phaseSteps`, `moveFeedback`,
`cardAvailability`, `legalTargets`, `stackSummary`, `PlayerMat`, `ConfirmButton`, `referenceTables`
and `board`; `mapValidation.test.ts`; `decadeLabels` (7), `decadeAudit` (8), `cardDecadeBand` (4);
`economy` and `economyIntegration`; `treatyResponse` (10), `responseAlliance` (7),
`responseWindows` (8); `combatResiduals` (17), `combatFallbacks` (27), `combatCards` (43),
`rules` (11), `combatCardsIntegration` (9), `gw05Flip` (5); `limitedWarIntegration`, `treatyChoice`,
`greatWarIntegration`, `greatWarFlowStability`, `characteristicsIntegration`,
`nationalityIntegration`, `combatCardModesIntegration`, `responseCardOptions`, `privacy`,
`privateInfo`, `oneCardPerImpulse`; `multiplayerBots` (17), `ieBotDriver` (18). What each asserts and
the run record are in [`IMPLEMENTATION_STATUS.md`](IMPLEMENTATION_STATUS.md).

## Asset counts

The manifest's counts on this checkout are:

- 2 maps, 6 player displays, 9 reference charts;
- 98 published action-card faces (cards 21 and 82 are text reconstructions) plus the 10 Great War
  cards and 12 home cards;
- 48 published National Goal faces (goal 22 is a text reconstruction);
- 4 card backs and 312 counter images.

That is **501 published assets**. `data.test.ts` asserts the published file list and key counts; the
manifest is authoritative for checksums.

## Exact inventory

- 100 action cards, numbers 13–112; 12 home cards; 10 Great War cards.
- Action types: 57 event, 23 mandatory, 12 response, 7 combat, 1 mandatory-response; CP values
  24×1, 54×2, 17×3, 5×4.
- National Goals: 49 in the component inventory, 48 in the campaign pool (AU NG-31 is scenario-only).
- Printed decade bands: 13–70 1850s (58), 71–81 1870s (11), 82–91 1880s (10), 92–99 1890s (8),
  100–112 1900s (13).

The per-turn deck additions for turns 1–7 are **58 / 0 / 11 / 10 / 8 / 13 / 0** (turn 1’s 58 are the
setup deal). Card 100 is printed in the 1900s band; labels run turn 1 = 1850s to turn 7 = 1910s, and
the 1860s and 1910s bands contain no printed cards, so turns 2 and 7 add nothing.

## Known implementation boundaries

Summary only; the per-rule record is [`RULES_COVERAGE.md`](RULES_COVERAGE.md) and [`IMPLEMENTATION_STATUS.md`](IMPLEMENTATION_STATUS.md).

| Area | Live | Remaining |
| --- | --- | --- |
| Treaty chooser | The winning primary chooses territorial cession, realignment, reparations, righteous defense or colonial cession through a pending decision; declining settles the war. Realignment opens a `treatySpace` minor chooser when more than one minor is legal (a single legal minor takes the default). Allied beneficiaries are selectable for cession and reparations, an ally-knockout target can be chosen, and demobilisation prompts the optional free redeploy/naval moves and archives them. Ally calls need the ally's private accept/refuse; refusal applies 14.0 (truce exemption, no second call), and truces (13.5) block declarations and calls. 13.4.1/13.4.2 are live; 16.1.6's loser choice is two-stage, and a unified Italy knocked out when Rome falls takes the same mandatory `treatyOption` chooser (non-player-legal 16.2 options only). | Arbitrary neutral-minor beneficiaries, which the printed 16.2 does not allow. |
| Crisis Table | `engine/crisisTable.ts` carries the printed 23.0–23.5 table: all ten rows, six result columns, the Balkan States table and the `*`/`**`/`†` footnotes. One International Conference is possible (WTT resets to 4, a second conference rerolls); every other result causes the Great War, with the printed special results (bordering nation, Balkan states, neutral joins) and the blamed incident driving Italy's 25.3 entry. | Minor powers drawn into the GW are recorded as belligerents (`gwMinorBelligerents`) as well as ally markers; Powder Keg/Balkan Wars open the crisis before their remaining text. |
| Combat cards A058–A062, A066, GW-05 | A058 drops an enemy fort two levels before the dice (ending the battle if it was the only defender); A059 costs one army step and can end the battle decisively when it removes the last step (the printed “major victory” is corrected to “decisive victory”); A060 gives the opponent −1; A061 applies +2 and no mines together; A062 opens a support-denial choice, strips that space's committed support and recomputes the BDRM; A066 chooses no mines or +1 to either side; all queue their printed extra card at battle end. GW-05 rerolls one side's die and recomputes the CRT, once per battle, and its normal-event mode flips a facedown in-front card face up. GW-03/04 are placed face down in front of the opponent after combat, flipped at planning and usable once; GW-05/06 use `G.gw.discard`. **A043 is text-complete** (German elite corps, the extra draw, playable from the discard pile without it); **A061** cannot be used after Dreadnoughts and is removed for a replacement if drawn then; **GW-06 may be marked face up** through the reveal move. | — |
| Naval 19.1–19.9 | Movement traces the 12.3 NMP path (Suez/Dardanelles gates, enemy boxes/ports refused); amphibious assault (19.10), interception (19.1) and 19.2 avoidance (defender destination choice, printed DRMs, split-port fallback, failure −1) are live moves, with adjacent-port attempts resolved before avoidance and a won interception able to continue the move. Two-box port battles ask for the box and apply 19.5 DRMs and 19.4/19.6 dreadnought losses; the Dardanelles prompt covers the direct, free-demob and rapid-deploy paths; GW movement traces the multi-box NMP and is interceptable in transit; 28.1.1 intra-space retreat and diverging land/naval retreats offer per-unit destinations. Joint naval movement runs through `gwJointNaval`/`performGwManeuver`, and 19.11 displaced naval units are live. Naval battles have no adjacent support (19.5: only naval units and a defending fort add FP); the loser retreats to a friendly port or empty box, the attacker occupies or displaces after a port battle, a port fort dies with its defender (19.7–19.9), and GW-06's no-retreat clause applies. | A GW joint operation may start its contingents in different boxes (each traces its own 12.3 route to the shared destination); a transit interception still requires them to move together first, and amphibious/transport loading and sailing happen in one impulse. |
| Card targets | Second Opium War, Rebellions in China, Berlin Conference, Urabi Revolt and Moroccan Crisis (auctions), Naval Arms Race, High Seas Fleet, Empire of the Sun, The Balkan Wars, Submarines, Political Pressure, Exhaustion, Nicholas II and The Young Turks open their printed choices and are validated. Playability conditions (A70's CP removal, A54's Young Turks gate, the “playable by” lists) are gated in `engine/playability.ts`; Urabi's Egypt key type switches for the UK/FR winner; auctions reveal after every bid; Loose Grip applies all named Ottoman spaces; a live 12.3 land-plus-naval transport supports the 32.1 US exit route; A48/A95/A112 choose the nationality for rights/citizenship. | A44/A89/A109/A105 are playable at their printed trigger moment, and the Italian table raises a public result dialog for every row (`components/ItalyTableResultModal.tsx`). |
| A063 Rapid Mobilization | The belligerent is first in the `startWarManeuver` order, with one free deploy in its first maneuver impulse and one extra reserve army per deploy (cap three). | — |
| Minor defenders | A controlling player gets the defender support and combat-card windows; an independent minor auto-commits its legal support. Support is capped at two spaces per side, and the defending minor's units are full FP while the controller's and other minors' are halved. | — |
| National characteristics | `engine/characteristics.ts` drives draws, stability loss, land DRMs, support halving, save limits, recruitment ceilings and the AU/FR/RU/OT special actions (Dual Monarchy, Third Republic, TSRR/Second Rome, Turkish-Arab manpower, Jihad, Europeanization). UK: **India independence**, Indian army, **Rapid Deployment**, **Join Your Country’s Army!**, **Maintaining the Status Quo**, **CW army**; GE: **Superior Staff Work**, **German Confederation**, **Zollverein**, **Blood and Iron!**; AU: **unification wars**, **Arbiter of Italy**, and a real nationality choice on A48/A95/A112; FR: **Napoleon’s Legacy**; **22.5 Poland** (recruitment, reserve box, TSRR allowance, no railroad-army unit printed). Non-player pools come from the printed chart (24 rows), and the `characteristicsCoverage` registry maps all 39 printed bullets to helpers/moves with zero display-only entries. | A failed Unstable Situation uses the card-marker total. Poland's 22.5 cap counts map and reserve counters together, and the non-player chart lists the rows the printed sheet omits as "not printed" rather than inventing a cap. |
| Great War entry 25.3, GW #2 | 25.3 runs in the Outbreak Step: a neutral unified Italy's chit stays out, joins on a 4+ from an aligned box (3 or less withdraws), joins automatically from a committed box, and is forced in when blamed for the inciting incident; an Italy entering on its own fights under its own flag from its home keys. GW #2 brings in the US (alliance chit, committed box, units in the South) or moves Italy one box and rolls 4–6; an entered major takes its own impulse on its own budget. US/Italian stability and surrender (30.2/32.1/32.2), the Rome/Papal States space and Italy's surrender when Rome is enemy-held are live, as are 30.1 capital-occupation surrender (AU/RU/OT need capital and subcapital), 22.4's Roman garrison, 15.6 knockouts (a retaken capital does not erase one; a Rome knockout opens 16.1.6), 32.1 US Mexico/Canada, the Ottoman Ankara capital, 29.1 blockade, 29.2 colonial war and 29.3 neutral entry. 15.6/30.1/30.2 displace allied units and enforce march/rail and chit cleanup; 29.1 reads the war's side rosters; 28.1 trench terrain is laid at GW turn 1 and its marker lifecycle is kept by the battle path. | — |
| AU Unstable Situation; unified Italy's LoC | A failed AU stability roll opens a private discard-or-marker decision, and 5.6.1's Italian Exception gives unified `IT` units a player-style LoC between Italian controlled home keys. 5.6 supply starts only from a controlled home **key**, and 5.6.3's peacetime displacement is immediate (`rules.ts#repairBrokenLinesOfCommunication` after every resolved decision). | — |
| Old saves | `ensureStateDefaults` fills every round-1–7 field (build box, Italy MPIT/reinforcements, minor declarations/markers, naval transit/continuation, winter/neutral/exhaustion, archived wars) at setup/prep and before end-phase resolution. | — |
| Decade labels | `Decade` has seven values; turns 1–7 map to 1850s, 1860s, 1870s, 1880s, 1890s, 1900s and 1910s, while the printed card bands stay 1850s/1870s/1880s/1890s/1900s (58/11/10/8/13). The 1860s and 1910s bands are label-only: turns 2 and 7 add no cards. `G.decade` advances in prep and `resolveEnd`, `deck.ts` re-exports economy's mapping, and `logText` localizes both labels — see [`DECADE_AUDIT.md`](DECADE_AUDIT.md). | — |
| Bots and scenarios | Rule 34's bot engine and the 2–6-human online bot driver are live, and every printed scenario in `IE_playbook.pdf` pp. 3–10 is playable ([`SCENARIOS.md`](SCENARIOS.md)). | **Promotional cards P1–P3 and the printed Quick Start script stay out of scope**; the rule-34 bot's approximations are listed in `IMPLEMENTATION_STATUS.md`, and the published bot PAC is not in this repository. |
| Non-active-seat decisions | A pending decision belonging to a non-active seat surfaces on that seat's board; the hotseat names the seat to open, and online clients expose `resolvePending` only to the deciding player. | — |
