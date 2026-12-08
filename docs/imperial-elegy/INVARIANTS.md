# Invariant catalog

**Snapshot:** 2026-12-08. Scope: `A` (structural), `B` (printed-rule state) and
`E` (terminal) are implemented and gating; a `C` (transition) subset is
implemented, shipping as `warn` until a census earns it `error`; `D` (protocol)
has determinism, validator agreement, view privacy, view playability and
random-call accounting, with the last non-card pairing catalogued below.

The self-play harness already proved the engine does not crash, does not deadlock
and does not refuse its own legal moves. This catalog covers the other half: that
the states it produces are ones the printed rules allow. It replaces the six
ad-hoc structural checks that used to live in `tools/ie-sim/harness.ts`.

```sh
# the gate (all six simulation modes x three seeds: 18 runs, 19 200 steps;
# measured 566 s of play on ubuntu-24.04, so the CI job is ~10 min)
npx jest --testPathPatterns "tools/ie-sim/invariants" \
  --testPathIgnorePatterns "/node_modules/" --runInBand

# a narrower local loop
IE_MODES=campaign,war IE_SEEDS=IE-SIM-1 npx jest \
  --testPathPatterns "tools/ie-sim/invariants" \
  --testPathIgnorePatterns "/node_modules/" --runInBand

# the D determinism gate (~2 min)
npx jest --testPathPatterns "tools/ie-sim/determinism" \
  --testPathIgnorePatterns "/node_modules/" --runInBand
```

## Layout

| path | role |
| --- | --- |
| `src/imperialElegy/testing/invariants/types.ts` | `Violation`, `Invariant`, levels and severities |
| `src/imperialElegy/testing/invariants/structural.ts` | `A01`–`A16` |
| `src/imperialElegy/testing/invariants/printed.ts` | `B` group (printed-rule state) |
| `src/imperialElegy/testing/invariants/transition.ts` | `C` group (transition) and `E` group (terminal) |
| `src/imperialElegy/testing/invariants/index.ts` | registry, `checkAll`, report formatting |
| `src/imperialElegy/testing/hash.ts` | stable serialization + FNV-1a state hash |
| `src/imperialElegy/invariants.test.ts` | per-constraint positive and negative cases, in `yarn test` |
| `tools/ie-sim/invariants.test.ts` | census over seeds x modes, baseline ratchet, warn report |
| `tools/ie-sim/determinism.test.ts` | the `D` determinism gate: two runs of one seed must hash identically |
| `tools/ie-sim/views.test.ts` | `D02`/`D03`: a redacted view leaks no private card and answers every gate as the master does |
| `src/imperialElegy/engineDeterminism.test.ts` | `D04`: a static scan of the reducer-reachable modules for ambient randomness or clock reads |
| `src/imperialElegy/validatorAgreement.test.ts` | `D01`: each card and phase gate agrees with the move it guards |
| `tools/ie-sim/harness.ts` | runs the cheap set after every action, the full set at phase boundaries and every 25th step |
| `docs/imperial-elegy/invariants.baseline.json` | the recorded, triaged breaks |

The checks live under `src/` — not `tools/` — so `yarn test` runs the
per-constraint cases. Nothing imports `testing/` from `game.ts`; it is test-only
code and tree-shakes out of the production bundle.

## Levels and severities

- **cheap** — one state in isolation, no cloning. Measured 0.17–0.22 ms on a
  129–215 KB state. Runs after every dispatched action.
- **full** — adds the checks that recompute the board (`A07`) and walk the whole
  state (`A16`). Measured on the 215 KB end state of a 1369-step campaign:
  6.0 ms at a phase boundary (3.4 ms of it the `A16` walk, 2.2 ms the JSON round
  trip) and 3.7 ms on a cadence step, where `A16` skips the round trip. Runs at
  every phase boundary and every 25th step: 106 passes in that run, 53 of them
  phase boundaries.
- **error** — impossible under the printed rules; the census fails on it.
- **warn** — the printed rules permit the state transiently, or the check is
  known to be a subset. Reported, never gating.

The invariant layer is not what the census spends its time on. In the same run
the reducer took 26.4 s of 31.2 s, the per-seat view clone 3.2 s, the bot 0.7 s
and every invariant pass together 0.9 s — 0.49 s of it `A16` alone, which the
walk cut to 0.28 s. The reducer's share is boardgame.io's: every move runs
against an Immer draft of the whole state, so this engine's read-heavy moves pay
a proxy hop per object access. That is why the per-pass costs above, not a per-step budget, are the
number to reason about.

## A — structural conservation

Every check holds after *every* action in every phase.

| id | rule | level | severity | asserts |
| --- | --- | --- | --- | --- |
| A01 | 9.x / 10.x | cheap | error | a card is in at most one of deck, discard, removed, delayedCards, hand, cpChain, industryCard, gwCard. `homeCards` is a permanent pool, not a zone (10.4) |
| A02 | 9.x | cheap | error | no zone lists an entry twice; `pending` and `pendingStack` ids are unique |
| A03 | 5.x | cheap | error | `G.units` and every `space.units` list agree in both directions; a reserve counter owned by a power is off the board; no unit is listed in two spaces |
| A04 | 5.1 / 5.3 / 5.4 | cheap | error | steps are 1 or 2; elite counters have exactly one; `naval` matches the kind; squadrons/dreadnoughts sit in a naval box or a port. An army *may* sit in a box: 12.3 transport and 19.10 embark it there |
| A05 | 4.2 | full | error | no power holds more counters of a kind than its pool (naval limits included, EF/elite-colonial EF share one pool) |
| A06 | 7.1 / 7.2 / 7.4 / 3.7 | cheap | error | stability 0..6, manpower/secondary >= 0, industry >= 0, keys >= 0, `wtt` 0..`worldTensionMax` (3.7), `cpRemaining` >= 0 |
| A07 | 4.7 / 7.2 | full | error | at the start of a campaign turn, territorial/colonial/arab keys equal a `recomputeTracks` of the board. 7.2 recomputes them in the end phase, so a mid-turn lag is the printed sequence |
| A08 | 5.5 / 19.9 | cheap | **warn** | armies <= the space's stacking limit (3 main map, 2 submaps, 2 Ottoman home), ships in a port <= 4. 5.5.3 lets a retreating stack exceed the limit until its owner's next impulse, so this warns |
| A09 | 12.12 | cheap | error | fort level 1..3 and forts only on the main map (the Indian fort of 33.2.3 is exempt). The three-fort cap is **not** asserted — see below |
| A10 | 12.14 | cheap | error | a CP chain holds at most two cards and never the industry card |
| A11 | 4.2.1 | cheap | **warn** | at most five distinct minor allies per player. Errata 13.4.5 (Bismarck) allies the unaligned minor even past the cap, and the state does not record which path produced the sixth, so the count warns |
| A12 | 8.4 | cheap | warn | at most three player powers per alliance; Italy and the US are exempt by the rule itself. 8.3's forced shift can legally fill a full alliance, so this warns |
| A13 | pending.ts | cheap | error | every decision has a player owner, a known kind, and non-empty options with unique ids |
| A14 | 2.1 / 24.1 | cheap | error | phase in the enum, turn 1..8 (20.12 advances the counter before the end), GW turn 0..6 (the winter step advances it before 2.2.2 scores), `activePower` a power, `turnIndex` a non-negative integer (it indexes a seat, then the GW impulse order, then 27.4's neutral order, and keeps the last used value after an order clears), `passed` duplicate-free |
| A15 | 15 / 24 / 25 | cheap | error | a live battle names existing spaces, a player attacker and a known stage (15.4.2 lets `defender` hold a non-player control id); a live Great War's lists hold only powers, and no power is belligerent and neutral at once |
| A16 | sync | full | error | no `NaN`, `Infinity`, function, `Map`/`Set` or class instance; no `undefined` array entry (it arrives as `null`). One structural walk that builds a path only when it reports, plus `JSON.parse(JSON.stringify(G))` at phase boundaries, which is what catches a `toJSON` or a cycle. A property explicitly set to `undefined` is *not* a break: transport drops it and every reader treats it as absent |

### Known limits of the A group

- **A03** asserts one direction for pinned units only: a unit with
  `space === null` that is in no reserve list is *not* reported, because the
  engine legitimately holds eliminated and pre-placed counters that way. The
  board-to-unit direction is asserted fully.
- **A05** covers the six printed player counter kinds. Non-player pools
  (`nonPlayerCounterPool`: Italy, the US, the minors) are enforced by the live
  build paths but not yet asserted here.
- **A08** and **A12** are warns for the same reason: the printed rules allow the
  state to exceed the limit in one specific case, and the state does not record
  which case produced it. 5.5.3 lets a retreating stack overstack until its
  owner's next impulse (the actual requirement is the step loss, a `C` check);
  8.3 lets a forced alliance shift fill an already-full alliance, and no field
  says whether a member joined voluntarily.
- **A11** is a warn for the same reason as A08 and A12: errata 13.4.5 (Bismarck)
  allies the unaligned minor of a two-target declaration "even if that player
  already has five minor power allies", and no field says whether the sixth came
  from that errata or from a construction path that skipped `canGainMinorAlly`.
- **A09** does not assert 12.12's three-fort cap. The cap bounds the Construct
  Fort action (`buildFort`), while a card effect may also place a fort
  (`effects.ts`), so a state-level count cannot tell a legal fourth fort from an
  illegal one. The cap stays enforced where it is decidable.
- **A15** does not yet assert `war`/`battle`/`gw` mutual exclusion across the
  phase machine; the referential part is what a hand-built state can get wrong.

## B — printed-rule state (implemented subset)

The printed rules a *single state* can adjudicate. Everything that needs the
previous state is left to `C`, and everything a card effect may legally override
is recorded as a limit below rather than shipped as an error.

| id | rule | level | severity | asserts |
| --- | --- | --- | --- | --- |
| B02 | 10.4 / 11.1 / 11.2 | cheap | error | each home card belongs to one seat's pool, no pool lists a card twice, and a selected home card is one of its own seat's |
| B04 | 12.1 / 14.3 / 26.2 | cheap | error | war and Great War budgets — live and archived — are whole, non-negative CP |
| B07 | 13.x / 14.x | cheap | error | a war's allies are player powers listed once, the two sides are disjoint (allies of both, attacker on its own side), its objectives exist on the board and are unique, and its aim is liberation/unification/conquest or not yet chosen |
| B10 | 20.1–20.12 | cheap | error | end-phase progress exists only in the end phase, its step cursor is inside the twelve printed steps, 20.1's settlement list holds each power once, and the 20.9/20.11 cursors are inside their orders |
| B18 | 29.1 | cheap | error | industry never exceeds its blockade maximum; a stored maximum is a whole number, at least 3, and no higher than the printed display maximum |
| B22 | 33.x | cheap | error | the characteristic markers sit only on the power that owns them: GE `unified`; RU `tsrr`/`scorchedEarth`; OT `jihad`; UK `indiaStable`/`indiaIndependent`; FR `cityOfLight`/`government` |
| B23 | 13.0 / 15.5 / 17.0 | cheap | error | a war's `status` is one of the five printed rungs (`warAim`, `alliance`, `maneuver`, `victory`, `done`), and every war in `G.wars` is `done` — `demobilizeWar` writes it before archiving |
| B24 | 16.3 / 17.0 / 20.7 | cheap | error | `truceTurns` is a whole number 0..2: `createWarState` starts at 2, `applyVictoryOutcome` writes 1 (white peace) or 2, and 20.7 only decrements |
| B25 | 15.5 / 16.1 | cheap | error | `victor` is `attacker`, `defender` or null, and a present `victoryPrimary` is one of `major`/`normal`/`defensive`/`negotiated`/`whitePeace` |
| B26 | 16.2 | cheap | error | every entry in `treaties` and `treatyTargets` is a printed treaty option, and no option appears twice in either list (`canApplyTreaty` rejects a repeat before `applyTreaty` appends) |
| B27 | 25.2 / 29.3 | cheap | error | the Great War's two alliances are disjoint, both are inside the belligerents, and neither lists a power that is still neutral (the partition A15's per-list checks do not assert) |
| B28 | 26.1 | cheap | error | a card in `gw.combatCardsInFront` is a real GW combat card, sits in front of a player power, has a boolean `faceup`, and no card id appears twice (`placeGwCombatCardFaceDown` keys the list by id) |
| B29 | 27.4 / 27.6 | cheap | error | 27.4's neutral-impulse order holds distinct player powers with a cursor inside `0..order.length`; 27.6's queue has mode `stability`/`vp`, a player power and a whole GW turn |
| B30 | 21.0 / 21.1 | cheap | error | a rebellion's `step` is 0 or 1, it names a nationality, and every id in `rebels` is a distinct live `rebelArmy` (the one-way half only) |
| B31 | 21.0 | cheap | warn | a rebel army listed by a space still stands in that space; a path that moves one without rewriting the record would trip this |

### Known limits of the B group

- **B01** (decade deals, card markers) and **B03** (one card per impulse) describe
  a *change*, not a state, so they belong with `C`, which already receives the
  previous state.
- **B05** (standing armies vs manpower, reserve ceilings) and **B06** (the WTT
  declaration gates) bound an *action*: the engine enforces them in
  `canRecruitIn`/`recruit` and the declaration validators, and a state-level
  version cannot tell a mid-resolution state from a violation. They land with
  `D01` (validator agreement), where "allowed ⇒ dispatch succeeds" is decidable.
- **B07** deliberately does not check `defender` against the player list: 15.4.2
  stores a non-player control id there ("Serbia", "IT"). It also does not check
  that the objective count matches the aim, because the printed count depends on
  the aim and on the declaring card.
- **B18** reads the stored `maxIndustry` directly: `maxIndustryOf` clamps to the
  floor and the printed maximum, so the helper cannot report a bad stored value.
- `addReserve` models a "reserve army step" grant as whole 2-step counters, so
  the *number of steps* a card like Aux Armes grants is a rule-modelling
  question this catalog does not adjudicate; the 4.2 pool is what it can prove,
  and the helper now respects it.
- **B02** does not assert that home cards never enter deck or discard. `A01`
  treats `homeCards` as a permanent pool outside the zones by design (10.4), so a
  card appearing there is not a double placement.
- **B23** does not check that a live war's status matches the phase it is in.
  `wartimeBegin` deliberately preserves `alliance`/`maneuver`/`victory` across a
  re-entry, and the war is settled from several moves, so only the *values* and
  the archive's `done` are provable from one state.
- **B25** does not require a victor once a war is `victory`, because `surrender`
  leaves `status = "victory"` with an outgoing decision still open and a
  negotiated peace records `peace` first; the classification is written by
  `applyVictoryOutcome` a step later.
- **B26** checks only the option *names*.  The 16.2 non-primary cap needs
  `treatyTargets` to agree with the losing side, which is a classification
  question, and B07 already proves the objectives and sides.
- **B27** does not assert `te ∪ ta === belligerents`: 30.1 removes an eliminated
  power from all three lists in one write, but a save that predates the field's
  maintenance can hold a belligerent in neither alliance, and that history is
  what `A15`'s per-list validity already tolerates.
- **B29** does not require the order to be a subset of `neutrals`:
  `joinNeutralAlliance` filters an entering neutral out of `neutrals` while the
  list it is walking stays as it was, and an eliminated neutral is skipped by the
  cursor rather than pruned.
- **B30/B31** are split because only one direction is provable. The campaign
  setup places a rebel army with no rebellion record at all, an exhausted
  non-player counter pool can leave a record with no army, and the record's
  `minor` does not always name the unit's owner (`"Italian Rebels"` vs
  `REBEL:Italian`), so none of those are asserted. B30 gates; B31 (the space
  match) warns so a census can decide whether a mover exists.

## C group — transition (implemented subset)

Every check in this group compares the state an action produced against the
state it ran on (`CheckContext.before`).  All of them are no-ops when `before`
is absent, which is what keeps the direct `checkAll(fresh)` calls and the card
sweeps unchanged, and all run at the `cheap` level (they read two states and no
board derivation).

The group ships as `warn`, not `error`: a fresh check's false-positive rate is
unknown until it has run a full census.  Each promotes to `error` (and then the
baseline ratchet holds it) once a census shows it names only real breaks.

| id | rule | asserts |
| --- | --- | --- |
| C01 | move dispatch | a refused action — an `INVALID_MOVE`, or a dispatch that returned its input unchanged — leaves the state byte-identical. Read only when the harness says the action was refused; a shallow field/length/signature pass decides before any serialization |
| C02 | 9.x | a card in `removed` does not reappear in a live zone unless the action logs a line naming it (A027 Foreign Investment, 33.4 Dual Monarchy) |
| C03 | 12.0 / 14.3 | the CP wallet grows only in the same action as a logged grant, a card play, or a change in the open decision; a cross-phase comparison is skipped (a war/GW budget is a different wallet) |
| C04 | 18.4 / 18.6 | a committed main-force army/ship that leaves the board during a battle appears in the battle's `casualties` (live) or `G.battleReport` (ended). An attached EC/EF destroyed with its army (18.6.2) is outside the check's scope by construction |
| C05 | 7.x | stability, manpower, secondary manpower and industry move only in an action that adds a log entry or opens/closes/answers a decision. The key counts are excluded: `recomputeTracks` derives them from the board (A07 checks them) |
| C09 | pending | an action closes at most one decision. Opening several is normal (a card chain's stages); losing two means one was resolved or dropped without its owner's answer |
| C11 | pending | a state that did not change keeps every decision id |

**Known limits of C.** C01 cannot see a refusal that returned normally and
mutated `G` (boardgame.io rolls back only `INVALID_MOVE`, so the check exists
precisely for that path) — it can only prove the unchanged side.  C03 treats a
changed decision as an explanation because a grant inside a resolution is
invisible to a caller; a chained card that grants CP with a stale decision id
would slip through.  C09's "closed" is the only provable half.  C05 proves
only the silent half of a track change: an action with *no* new log entry and
*no* decision change may not move a display track.  A rule-level attribution
table (which line explains which delta) was dropped on purpose — the probe over
all six modes found 26 silent deltas, every one inside an open crisis decision's
chain, so a per-effect whitelist would report false positives the day a new
effect key appeared.

## D group — protocol (implemented subset: determinism, validator agreement)

**D — determinism.** `tools/ie-sim/determinism.test.ts` runs one seed twice
through the real reducer and compares `testing/hash.ts`'s FNV-1a digest at fixed
step intervals, then runs a second seed as a negative control so the comparison
is known to be sensitive; the Great War path gets its own pair.  Every census,
every baseline entry and every reproduced bug assumes the property, and a saved
online match assumes the server and client agree.

**D01 — validator agreement.** `src/…/validatorAgreement.test.ts` (in `yarn
test`, so the three CI shards run it) pairs each pure gate with the move it
guards and requires the same answer in both directions:

- **Card gates.** Every action and home card, in both `event` and `cp` mode,
  for all six seats: `eventPlayability`/`cpPlayability` (folded exactly as
  `playCard` folds them — a mandatory event's CP play *is* its event) must say
  `allowed` iff `playCard` returns `undefined`, and `blocked` iff it returns
  `INVALID_MOVE` with nothing else in the state changed.  A `threw` outcome is
  always a failure.
- **Responses.** Every response card × six seats against
  `responseCardEligibility`/`playResponseCard`, plus the spent-impulse case
  where the window itself is the reason.
- **Great War cards.** Every `IE-GW-*` card × both modes × six seats at GW turn
  0 and 1 against `gwCardProblem`/`playGwCardMove`; the two turns matter because
  GW-02's event window closes on turn 0 only.
- **Phase gate.** A representative table (recruit, constructFleet,
  placeInfluence, placeDiplomacy, minorAlliance, buildFort, placeMpit) is
  legal in the action phase and refused in `wartime`/`gwManeuver` wherever
  `phaseActionProblem` blocks it.

Known limits of D01: it proves the gate and the move agree, not that the
predicate models the printed rule correctly; `playCard`'s outer guards (active
seat, card in hand, unused impulse, no open decision, Aux Armes' free play) are
preconditions the test sets up, and a refusal from one of them is not a
divergence; and because the test calls the move directly rather than through
the reducer, a refusal's `card*NotPlayable` log line appears in the state it
inspects — "unchanged" is asserted with the log excluded (C01 owns the reducer's
rollback).

**D02 — no leak.** `tools/ie-sim/views.test.ts` (own CI step in
`ie-sim-determinism`) redacts every sampled state — all six census modes
(campaign, `war`, `greatWar`, `navy`, `amphibious`, `chaos`), one seed, every
10th step — for each of the six seats and for the spectator, and requires the
view to carry no card id from another seat's `hand`, `goals`, `goalDeck`,
`gwCard` or `outbreakGoalScores`, nor any `deck`, `gw.discard` or other hidden
ordering.  The log is excluded (it has its own masking rules and its own
suite).  Public by rule, and therefore excluded: `homeCards`/`selectedHomeCard`
(10.4's permanent pool, and `chooseHomeCard` announces the choice),
`revealedGoals` (33.1 faceup), `industryCard` (12.13 "played faceup, placed
next to the player display"), `cpChain` (12.14 faceup), the settled
`negotiation.shown` entries a viewer is a side of, `gw.impulse.cardId`
(27.1/27.2: the impulse's card is played faceup and the log announces it), and
the shared `crisisIncitingCard` stamp (23.1: the inciting event is read out,
and A67's "cannot be played in response to Impulsive Ruler" must be judgeable
by every holder).  An id the spectator's redacted log still names is likewise
not counted as a leak: `privacy.ts` masks every card argument that was not
played in the open, so a state that names such a card (a battle report's DRM
breakdown cites the combat card it was fought with even after it returns to the
deck) is repeating something already public.  `delayedCards` ids are hidden
too: 10.1 gives each card the decade it enters, so a band is future draw
material like the deck.  `redactForView` empties the bands and publishes
`delayedCardCounts` instead, for every seat and the spectator, and
`privacy.test.ts` pins that directly (the census never fills a band, so the
views suite alone could not).  The test also asserts the reverse direction —
an owner still sees every card in its own hand — so the check is known to be
sensitive.

**D03 — view playability.** The same suite requires the owner's redacted view
(after `ensureStateDefaults`) to answer every gate exactly as the master state
does: `eventPlayability`, `cpPlayability`, `responseCardEligibility`,
`gwCardProblem` and the seven phase families through `phaseActionProblem`, on
each of the six views, sampled across the same six census modes.  A board
built from a view that disagrees with the server offers or disables the wrong
action; D01 proves the gate matches the move, D03 proves the view matches the
gate.  Kept out of the census on purpose: seven extra projections per step would
several-fold the 10-minute shards.

**D04 — random-call accounting.** `src/…/engineDeterminism.test.ts` (in `yarn
test`) is the static complement to the determinism gate: every reducer-reachable
module (`engine/`, `moves.ts`, `game.ts`, `configuration.ts`, and the two shared
helpers one level up) is scanned for `Math.random(`, `Date.now(`,
`performance.now(`, argument-less `new Date()` and `crypto.*`, and any hit fails
with file, line and the reason it breaks a replay.  Comments and tests are
stripped/skipped; `new Date(value)` parsing is allowed.  A planted call in
`engine/victory.ts` was used to prove the scan reports it, then removed.

**D underneath the harness.** The other three D items are covered, not by a
new check, but by an existing suite that already runs in CI:

- **save round-trip** — `tools/ie-sim/saveMigration.test.ts` deletes documented
  optional fields one at a time and keeps *playing*, so a save that only loads
  fails.
- **move coverage** — `tools/ie-sim/batch.test.ts` reports every move and phase
  the batch never touched (not a pass/fail gate, by design) and fails on a
  crash, stall or unfinished game.
- **termination** — `tools/ie-sim/fullGame.test.ts` and `scenarios.test.ts`
  require every printed scenario to reach its printed last turn or its war
  sequence's own ending, and the census asserts no run stops at the step cap.

The remaining D work is the per-move pairing D01 does for the card and phase
gates, extended to every other move's own helper, which needs a per-move table.

## E group — terminal (implemented)

`E01`–`E06` ship as `error`: a finished match's result is easy to check and any
break in it is unambiguous.  Error checks gate the census immediately, so no
baseline entry was needed.

| id | rule | asserts |
| --- | --- | --- |
| E01 | 2.2 / 2.3 | a result names only player powers and carries a non-empty reason |
| E02 | 30.1 | an eliminated power holds no deciding seat and, in a live match, is never the active power |
| E03 | 2.2.1 / 2.2.2 | every recorded winner has a recorded score (the tutorial's no-winner result is exempt). The winner is *not* compared to the top score: 2.2.2's GW bonus and the alternate GW pages both allow a winner below a neutral |
| E04 | 2.2 / 2.3 / 12.0 | a finished match keeps no open decision, no suspended decision, no open battle and no unspent CP. Deliberately silent on the Great War cards: the census leaves them in `powers[].gwCard` at `gameOver` in every mode, they are hidden from non-owners, and 2.2 does not require their return — a cleanup target, not a rule |
| E05 | 2.2.1–2.2.4 | the phase a result was written in matches the family its reason names: `endOfTurn<N>` and the tutorial's no-VP ending require `end` and `N` equal to the scenario's last turn; `noGw:*` requires `end`; `greatWar:*`/`gwTurnLimit:*` require `gameOver`; `tutorialNoVp` also names no winner. `autoVictory:*` makes no phase claim (2.2.4 is written from `finishImpulse` while the phase is still `action`), and an unclassified reason is left to E01 |
| E06 | 2.2.1 | the public scoreboard `G.scores` equals the score line the result recorded, power by power — the drift E03 cannot see, since E03 only asks that each winner has *some* number. A result saved before the score line existed records no numbers and is exempt, as in E03 |

One thing the catalog deliberately does not gate: **GW cards left dealt**.  In
every mode that reaches `gameOver` the census finds all six seats still holding
a `gwCard`; `playerView` hides other seats' cards and the printed 2.2 sets no
cleanup obligation, so returning them is machine tidiness, not a rule.  E04
therefore checks the three states a finished match truly cannot carry (open
decision, open battle, unspent CP) and leaves the pile alone.

The census never reaches two of E05's families — the tutorial's `tutorialNoVp`
and Scenario 4's `noGw:*` — so those (and `autoVictory:*`) are covered by
fixtures in `src/…/invariants.test.ts`, not by a live run.  Everything E04–E06
asserts was observed at the final state of the campaign, the 1850 tutorial, the
1870 scenario and the Great War runs before the check was written.

## Still catalogued, not implemented

**B — the items still open.** The decade deal and its card markers (10.1–10.3),
one card per impulse (12.0), the standing/reserve ceilings (7.2/7.3/12.2), the WTT
declaration gates (12.17.1), truce expiry (13.5), territory transfer bookkeeping
(13.1–13.3), what each of the twelve end-phase steps owes beyond its cursor
(20.2–20.12), the 21.x rebellion's *controlling* bookkeeping (the 21.1 key
suppression itself), Italy (22.x), the crisis table's modifiers (23.2–23.4), the
GW outbreak (25.x), GW impulses (27.1–27.5), colonial war (29.2), surrender and
elimination (30.1/30.2) and bot legality (34.x). Most of these are assertions
about a *resolution*, so they will be written against a `C` delta rather than a
lone state. The victory/treaty family (16.x), the GW combat cards (26.1),
exhaustion (27.6), the neutral impulses (27.4) and the rebellion record itself
(21.0/21.1) are now implemented as `B23`–`B31`.

**C — the remaining items.** `C06` (WTT delta by phase), `C07` (control change
justified by entry, victory or event), `C08` (alliance shift adjacency), `C10`
(movement legality) and `C12` (VP timing).  Each needs a per-rule delta table;
the seven shipped checks above were the ones provable without one.

**D — the remaining items.** Validator agreement for the card and phase gates is
`D01`, and the remaining protocol properties are `D02`–`D04` or the harness
suites mapped above.  What is left is the same pairing for every non-card
move's own helper, which needs a per-move table.

**E — the remaining items.** None of the original list is still open: the
terminal path is `E05`, the cleanup is `E04` (minus the deliberately ungated GW
card pile, explained above) and the score-line agreement is `E06`.  What could
still be added is a check that the *winning* side is the one 2.2.1/2.2.2 picks
— but that is a rule model, not a state invariant, and the printed tie and
neutral readings vary by scenario (E03's note).

## The baseline ratchet

`invariants.baseline.json` records every `error` break the census currently
observes, with a rule citation, a reason, a pointer to the code that owes the
fix, and a seed/mode pair that reproduces it.

- A break that is not in the baseline fails the census.
- A baselined break that no longer reproduces fails the census, so fixing it
  forces the entry to be deleted in the same change.
- Entries are `error` only. Warns never gate and are never recorded.
- Warns are not gating, but the census now prints them in their own table (and
  `IE_CENSUS_DUMP` writes them under `warned`).  That is how the `C` group's
  first census earns its checks a promotion to `error`: a warn that names only
  real breaks for a whole census is promoted, and one that fires on legal play
  stays a warn or is rewritten.
- `IE_CENSUS_DUMP=path` writes the full observation, which is the input for
  adding an entry.
