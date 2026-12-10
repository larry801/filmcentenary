# Invariant catalog

**Snapshot:** 2026-12-08. Scope: `A` (structural), `B` (printed-rule state) and `E`
(terminal) are implemented and gating; a `C` (transition) subset is implemented,
shipping as `warn` until a census earns it `error`; `D` (protocol) has determinism,
validator agreement, view privacy, view playability and random-call accounting, with
the last non-card pairing catalogued below.

The self-play harness already proved the engine does not crash, does not deadlock and
does not refuse its own legal moves; this catalog covers the other half, that the states
it produces are ones the printed rules allow. It replaces six ad-hoc `harness.ts` checks.

**Scope exception.** The online **tabletop correction mode** (`G.tabletop`, the host-only
`tabletop*` moves) deliberately lets a host record a state the printed rules may not have
produced: the table is the authority there. The catalog therefore describes engine-driven
play only; a census never dispatches a correction move, and a corrected match is expected
to be judged by its own table, not by these invariants.

## Commands

```sh
# the gate: six modes x three seeds = 18 runs, 19 200 steps, ~566 s on ubuntu-24.04
# (CI job ~10 min). Narrower local loop: set IE_MODES=campaign,war IE_SEEDS=IE-SIM-1.
npx jest --testPathPatterns "tools/ie-sim/invariants" \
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

The checks live under `src/` — not `tools/` — so `yarn test` runs the per-constraint
cases; nothing imports `testing/` from `game.ts`, so it tree-shakes out of the bundle.

## Levels and severities

- **cheap** — one state in isolation, no cloning; 0.17–0.22 ms on a 129–215 KB
  state. Runs after every dispatched action.
- **full** — adds the board recompute (`A07`) and the whole-state walk (`A16`):
  6.0 ms on the 215 KB end state of a 1369-step campaign at a phase boundary
  (3.4 ms the walk, 2.2 ms the JSON round trip) and 3.7 ms on a cadence step. Runs
  at every boundary and every 25th step — 106 passes, 53 of them boundaries.
- **error** fails the census (impossible under the printed rules); **warn** reports
  without gating (the state is legal transiently, or the check is a known subset).

In that run the reducer took 26.4 s of 31.2 s and all invariant passes 0.9 s (0.49 s
`A16`), so per-pass cost, not a per-step budget, is the number to reason about.

## A — structural conservation

Every check holds after *every* action in every phase.

| id | rule | level | severity | asserts |
| --- | --- | --- | --- | --- |
| A01 | 9.x / 10.x | cheap | error | a card is in at most one of deck, discard, removed, delayedCards, hand, cpChain, industryCard, gwCard. `homeCards` is a permanent pool, not a zone (10.4) |
| A02 | 9.x | cheap | error | no zone lists an entry twice; `pending` and `pendingStack` ids are unique |
| A03 | 5.x | cheap | error | `G.units` and every `space.units` list agree in both directions; a reserve counter is off the board; no unit is in two spaces |
| A04 | 5.1 / 5.3 / 5.4 | cheap | error | steps are 1 or 2; elite counters have exactly one; `naval` matches the kind; squadrons/dreadnoughts sit in a naval box or port. An army *may* sit in a box (12.3, 19.10) |
| A05 | 4.2 | full | error | no power holds more counters of a kind than its pool (naval limits included, EF/elite-colonial EF share one pool) |
| A06 | 7.1 / 7.2 / 7.4 / 3.7 | cheap | error | stability 0..6, manpower/secondary >= 0, industry >= 0, keys >= 0, `wtt` 0..`worldTensionMax`, `cpRemaining` >= 0 |
| A07 | 4.7 / 7.2 | full | error | at the start of a campaign turn, territorial/colonial/arab keys equal a `recomputeTracks` of the board (7.2 recomputes them in the end phase) |
| A08 | 5.5 / 19.9 | cheap | **warn** | armies <= the space's stacking limit (3 main map, 2 submaps, 2 Ottoman home), ships in a port <= 4. 5.5.3 lets a retreating stack exceed it until its owner's next impulse |
| A09 | 12.12 | cheap | error | fort level 1..3 and forts only on the main map (the Indian fort of 33.2.3 is exempt). The three-fort cap is **not** asserted |
| A10 | 12.14 | cheap | error | a CP chain holds at most two cards and never the industry card |
| A11 | 4.2.1 | cheap | **warn** | at most five distinct minor allies per player. Errata 13.4.5 (Bismarck) allies past the cap and the state does not record the path |
| A12 | 8.4 | cheap | error | at most three player powers per alliance; Italy and the US are exempt by the rule. Each recorded `defenderShift.forced` or `coDefenderShift.forced` explains one member while that defender still sits in the alliance; an unexplained fourth is a break, and a fifth needs two records |
| A13 | pending.ts | cheap | error | every decision has a player owner, a known kind, and non-empty options with unique ids |
| A14 | 2.1 / 24.1 | cheap | error | phase in the enum, turn 1..8, GW turn 0..6, `activePower` a power, `turnIndex` a non-negative integer, `passed` duplicate-free |
| A15 | 15 / 19 / 24 / 25 | cheap | error | a live battle names existing spaces, a player attacker, a known kind and stage, a non-empty main attack, and waits on a pending decision; its `forceOwners` snapshot matches each main list, support groups name existing spaces with units and a whole non-negative FP, and every referenced counter still on the board is a land unit in a land battle or a ship in a naval battle; a land battle never targets a naval box and a naval battle is fought in boxes or ports (15.4.2 lets `defender` hold a non-player control id and `defenderNonPlayer` is never a player); a live Great War's lists hold only powers, and no power is belligerent and neutral at once |
| A16 | sync | full | error | no `NaN`, `Infinity`, function, `Map`/`Set` or class instance; no `undefined` array entry. One structural walk plus `JSON.parse(JSON.stringify(G))` at phase boundaries, which catches a `toJSON` or a cycle. A property explicitly set to `undefined` is *not* a break |

### Known limits of the A group

- **A03**/**A05**: pinned units with `space === null` in no reserve list are not
  reported (the engine holds eliminated and pre-placed counters that way), and
  non-player pools (`nonPlayerCounterPool`: Italy, the US, the minors) are enforced
  by the build paths but not asserted here.
- **A08** stays `warn` because 5.5.3's requirement is the step loss, a `C` check; the
  census's loudest case is two rebels dropped into an Ottoman home space holding two
  (4/2), where they never move and the penalty waits for the owner's impulse.
- **A09** does not assert 12.12's three-fort cap: the cap bounds `buildFort`, while a
  card effect may also place a fort (`effects.ts`), so a state count cannot tell a
  legal fourth fort from an illegal one.
- **A11** stays `warn` because no field says whether a sixth minor ally came from
  errata 13.4.5 (`applyMinorAidAlliance` deliberately skips the cap) or from a path
  that skipped `canGainMinorAlly`. A12 no longer shares that limit: 8.2's primary and
  co-defender shifts each record the player they moved, so the exception is countable.
- **A15** does not assert `war`/`battle`/`gw` mutual exclusion: a battle against a
  lone non-player minor is legal in the action phase without `G.war`, and a GW battle
  has `G.gw` but no `G.war` (and a WTT-5 crisis can open the GW while a war is live).
  It also does not require battle unit ids to be live: losses remove counters from
  `G.units` while the battle is still open, and three sampled eliminations were not in
  `battle.casualties`; the land/naval unit-kind check only sees ids still on the board.
  Only a land battle's target is checked against naval boxes — an amphibious attacker
  may start in one.

## B — printed-rule state (implemented subset)

The printed rules a *single state* can adjudicate. Everything that needs the previous
state is left to `C`, and everything a card effect may legally override is a limit
below rather than an error.

| id | rule | level | severity | asserts |
| --- | --- | --- | --- | --- |
| B02 | 10.4 / 11.1 / 11.2 | cheap | error | each home card belongs to one seat's pool, no pool lists a card twice, and a selected home card is one of its own seat's |
| B04 | 12.1 / 14.3 / 26.2 | cheap | error | war and Great War budgets — live and archived — are whole, non-negative CP |
| B07 | 13.x / 14.x | cheap | error | the attacker is a player, the defender is a player or the non-player control id `minorTarget` implies (`IT` for Italy), a war's allies are player powers listed once, the two sides are disjoint, its objectives exist and are unique, and its aim is liberation/unification/conquest or unchosen |
| B10 | 20.1–20.12 | cheap | error | end-phase progress exists only in the end phase, its cursor is inside the twelve printed steps, 20.1's settlement list holds each power once, and the 20.9/20.11 cursors are inside their orders |
| B18 | 29.1 | cheap | error | industry never exceeds its blockade maximum; a stored maximum is a whole number, at least 3, and no higher than the printed display maximum |
| B22 | 33.x | cheap | error | characteristic markers sit only on the owning power: GE `unified`; RU `tsrr`/`scorchedEarth`; OT `jihad`; UK `indiaStable`/`indiaIndependent`; FR `cityOfLight`/`government` |
| B23 | 13.0 / 15.5 / 17.0 | cheap | error | a war's `status` is one of the five printed rungs (`warAim`, `alliance`, `maneuver`, `victory`, `done`), and every war in `G.wars` is `done` |
| B24 | 16.3 / 17.0 / 20.7 | cheap | error | `truceTurns` is a whole number 0..2: `createWarState` starts at 2, `applyVictoryOutcome` writes 1 or 2, and 20.7 only decrements |
| B25 | 15.5 / 16.1 | cheap | error | `victor` is `attacker`, `defender` or null, and a present `victoryPrimary` is one of `major`/`normal`/`defensive`/`negotiated`/`whitePeace` |
| B26 | 16.2 | cheap | error | every entry in `treaties` and `treatyTargets` is a printed treaty option, and no option appears twice in either list |
| B27 | 25.2 / 29.3 | cheap | error | the Great War's two alliances are disjoint, both inside the belligerents, and neither lists a power that is still neutral |
| B28 | 26.1 | cheap | error | a card in `gw.combatCardsInFront` is a real GW combat card, sits in front of a player power, has a boolean `faceup`, and no card id appears twice |
| B29 | 27.4 / 27.6 | cheap | error | 27.4's neutral-impulse order holds distinct player powers with a cursor inside `0..order.length`; 27.6's queue has mode `stability`/`vp`, a player power and a whole GW turn |
| B30 | 21.0 / 21.1 | cheap | error | a rebellion's `step` is 0 or 1, it names a nationality, and every id in `rebels` is a distinct live `rebelArmy` (one-way half only) |
| B31 | 21.0 | cheap | error | a rebel army listed by a space still stands in that space. Placement writes the record in the same space, `removeUnit` clears it (combat retreats rebels through `removeUnit`), and 32.5's displacement skips `REBEL:` owners |

### Known limits of the B group

- **B01** (decade deals, card markers) and **B03** (one card per impulse) describe a
  *change*, so they belong with `C`. **B05** (standing armies vs manpower, reserve
  ceilings) and **B06** (the WTT declaration gates) bound an *action*, enforced in
  `canRecruitIn`/`recruit` and the declaration validators, so they land with `D01`.
- **B07** accepts a non-player control id for `defender` (15.4.2) and ties it to
  `minorTarget`, but does not check that the objective count matches the aim.
- **B18** reads the stored `maxIndustry` directly: `maxIndustryOf` clamps, so the
  helper cannot report a bad stored value. `addReserve` models a step grant as whole
  2-step counters, so how many steps Aux Armes grants is a rule-modelling question; the
  4.2 pool is what this catalog can prove.
- **B02** does not assert that home cards never enter deck or discard: `A01` treats
  `homeCards` as a permanent pool outside the zones by design.
- **B23** does not check that a live war's status matches its phase, because
  `wartimeBegin` preserves `alliance`/`maneuver`/`victory` across a re-entry. **B25**
  does not require a victor once a war is `victory`: `surrender` leaves the status set
  with an outgoing decision open, and `applyVictoryOutcome` classifies a step later.
- **B26** checks only option *names*; the 16.2 non-primary cap needs `treatyTargets`
  to agree with the losing side. **B27** does not assert `te ∪ ta === belligerents`:
  30.1 removes an eliminated power from all three lists in one write, so an older
  save can hold a belligerent in neither alliance.
- **B29** does not require the order to be a subset of `neutrals`:
  `joinNeutralAlliance` filters an entering neutral out while the list stays as it was.
- **B30** keeps the existence half a one-way subset: setup places a rebel army with
  no rebellion record, an exhausted pool can leave a record with no army, and the
  record's `minor` does not always name the unit's owner. **B31** can be an error
  because no path moves a rebel: creation writes the record where the unit stands,
  elimination clears it, and displacement skips rebels.

## C group — transition (implemented subset)

Every check compares the state an action produced against the state it ran on
(`CheckContext.before`) and is a no-op when `before` is absent — which keeps the direct
`checkAll(fresh)` calls and the card sweeps unchanged — at the `cheap` level.

| id | rule | severity | asserts |
| --- | --- | --- | --- |
| C01 | move dispatch | error | a refused action — an `INVALID_MOVE`, or a dispatch that returned its input unchanged — leaves the state byte-identical. Read only when the harness says the action was refused |
| C02 | 9.x | error | a card in `removed` does not reappear in a live zone unless the action logs a line naming it (A027 Foreign Investment, 33.4 Dual Monarchy) |
| C03 | 12.0 / 14.3 | error | the CP wallet grows only in the same action as a logged grant, a card play, or a change in the open decision; a cross-phase comparison is skipped |
| C04 | 18.4 / 18.6 | error | a committed main-force army/ship that leaves the board during a battle appears in the battle's `casualties` (live) or `G.battleReport` (ended). An attached EC/EF destroyed with its army (18.6.2) is out of scope |
| C05 | 7.x | error | stability, manpower, secondary manpower and industry move only in an action that adds a log entry or opens/closes/answers a decision. Key counts are excluded (`A07` checks them) |
| C06 | 3.7 / 13.3 / 20.10 | error | world tension moves only with a log entry, a decision change or an end-phase step, and by at most two steps. The outbreak's assignment to 5 is skipped |
| C07 | 4.7 / 12.11 / 12.12 / 13.x / 15.3 / 30.x | error | a space's control changes only with a log entry, a decision change or an end-phase step. Not asserted: that the new controller holds the space |
| C08 | 8.0 / 8.2 / 8.6 | error | an alliance chit moves at most two boxes in one action (8.6's double shift is the printed maximum). The check does not judge whether the boxes were walked legally |
| C09 | pending | error | an action closes at most one decision. Opening several is normal; losing two means one was resolved or dropped without its owner's answer |
| C10 | 5.x / 12.3 / 12.15 / 15.2 / 27.x | error | a unit present in both states changes space only with a log entry, a decision change or an end-phase step. Distance and network are not judged |
| C11 | pending | warn | a state that did not change keeps every decision id |
| C12 | 2.2 / 25.5 / 33.5 | error | `powers[*].vp` moves only with a log entry, a decision change or an end-phase step, and `G.scores` only appears in an explained action |

**Known limits of C.** C01 cannot see a refusal that returned normally and mutated
`G` (boardgame.io rolls back only `INVALID_MOVE`, which is why the check exists).
C03 treats a changed decision as an explanation, since a grant inside a resolution is
invisible to a caller, and C09's "closed" is the only provable half. A per-effect
attribution whitelist was dropped: a probe's 26 silent deltas all sat inside an open
crisis decision's chain.

### The C delta rules

- **C06 — `G.wtt`.** Deltas are −2 … +2 per action, clamped to `0..worldTensionMax`;
  0 is not a change. Upwards: 13.3's war of conquest (+1, `warDeclared`) and event
  effects (+1, `wttMax`; two cards print it twice in one action, reaching +2).
  Downwards: 20.10's end phase (−1, the advancing step is the witness), A067
  International Conference / World's Fair (−1/−2, `worldsFairResolved`) and event
  effects (−1, `cardPlayed`). An increase reaching 5 need not open a crisis roll, and
  the four direct assignments (`G.wtt = 5` at the GW outbreak, `G.wtt = 4` on the
  International Conference and the GW setup paths) are A06/E05's business. Evidence:
  85 changes, 0 silent; the ±2 bound is the printed maximum, not an observed one, so
  the check stays `warn`.
- **C07 — `G.spaces[*].control`, cascade included.** The new controller need not hold
  the space (`treatyApplied`, `auctionCardsRevealed`, `gwColonialTransfer`), and
  anything stronger (13.1 objectives, 16.2 treaty terms) is a B-group rule model.
  Evidence: 106 changes, 24 silent — all 24 `resolvePending` with an open action-phase
  decision, all 24 passing C05's decision-change test — and a cascade reports per
  space.
- **C08 — `G.powers[*].alliance`.** Two boxes along the five-box track is the printed
  maximum (8.2/8.3 move one, 8.6 two only on a 10+ differential); the action that
  makes `G.gw.active` true is skipped and a refused action is C01's. Which boxes were
  walked is A12's job (8.1.3's barrier, 8.4's cap); a `steps: 2` requirement was
  rejected because `formAlliances` (25.2.2), `joinNeutralAlliance` (29.3/23.x) and
  `removeGwSurrenderMarkers` (30.1) each place a chit two boxes with no resolution
  behind it. Evidence: 133 changes, 0 silent, so it stays `warn`.
- **C10 — `G.units[*].space`.** Only the silent half is provable: distance is a rule
  model (12.15 unlimited, 12.3's NMP budget, 15.2's march/rail, 27.x's GW maneuver,
  5.7's displacement, 16.x/17.x redeployment) and A03/A08 hold the placement shape.
  The key list is "entries this action added", not a cause, so the check accepts *any*
  entry or a decision change. Evidence: 1266 changes, 0 silent — a narrower probe's
  only 2 silent ones were rebel-army *placements* inside a crisis `resolvePending`,
  which the check skips — and 33 of its 263 real moves were non-adjacent with an
  explanation, so distance must not be asserted.
- **C12 — `G.powers[*].vp`, `G.scores`.** Legal writes are `vp += delta` inside a
  resolution (event `vp` effects, A110's provisional −1 and refund, 33.5 Second Rome's
  +2, 25.5's outbreak goal score) and `G.scores` only in
  `finishGame`/`finishScenario`; `scoreGame`'s arithmetic is E06's fixture. Evidence:
  a first probe found 11 `vp` changes, 0 silent; a wider sweep (six seeds,
  campaign/chaos/war/greatWar) found 34 in-loop changes across
  `gwOutbreakDiscard`, `outbreakGoalTopUp`, `jihadMarkersGained`, `gwItalyOutbreak`,
  `nationalWillEc*`, `gwNeutralEntry`, `minorAlliance`, `cardRemoved` and `crisisRoll`,
  all explained, plus 41 `vp` changes in an eight-seed replay of the setup outbreak
  action (six seats scoring at once); 4 `G.scores` writes, all with `gameOver`. The
  writers the sweep never reached — A110's provisional −1/refund, 33.5's Second Rome
  +2 and GW-10's exhaustion vp mode — are driven directly in `invariants.test.ts`
  (each logs `cardPlayed`, `extremeMilitarismRefund`, `secondRomeVp` or
  `gwExhaustionActivated` in the same action, C12 silent); no card uses the generic
  `vp` effect, so that path cannot write in a real game today. The greatWar census
  fires `simOutbreak` before it observes, so the 25.5 write is invisible there;
  campaign games cover it only when they reach the outbreak.

**Promotion.** Every C check is `error` except `C11`. Promotion is per check on its
own measured population: the coverage probe (two seeds, six modes, 12 772 steps, plus
a three-seed C01/C02 sweep of 18 074 steps) saw 1146 same-phase CP increases with no
C03 hit, 41 committed counters removed in battle with C04 recording every one, and 376
display-track changes with no silent C05 write. C12 earned it with 34 in-loop plus 41
setup-replay `vp` changes, all explained, and direct fixtures for 33.5 Second Rome,
A110's provisional −1/refund and GW-10's exhaustion mode. C09 earned it on 5438
closed decisions in 21 201 actions (six seeds × four modes), none closing two. C01
earned it on three real refusal paths (`resolvePending`, `playCard`, `recruit`)
dispatched through the reducer, each leaving `G` byte-identical. C02 earned it when
the A027 fixture exposed the one engine path that pulls a card out of `removed` with
no naming line — `foreignInvestment` now logs `industrializeCard`, and the fixture
drives the exception. A sweep over all six modes (29 443 actions) still saw 0
refusals and 0 removed-card returns, so the in-game count is 0 by construction:
those paths exist for human input, not for the bots. `C11` stays `warn`: its
decision-stack comparison used to be unreachable (`sameState` skips any id change);
it now runs on `sameExceptDecisions`, but no engine action produces silent decision
churn, so it has fixture evidence only. B31 earned `error` on a three-seed × three-mode
probe: 14 003 rebel-unit sightings and 2 928 rebellion states, with 22 rebel
eliminations, 0 rebel space changes and 0 stale records, and an audit of every movement
path (retreats and 32.5's displacement remove or skip rebels). A12 earned it on 5 189
states with the cap live (three members, no forced shift in these seeds) plus
`declarationShift` fixtures that drive the forced exception; its old one-per-side
allowance would have hidden a fifth, so it now counts the defenders each record still
explains, and `declareWar` records the co-defender's shift beside the primary's so the
8.4 exception stays countable for both attacked powers. It
also surfaced two pre-existing breaks: A05 (25.6's bonus reserve army was a standing
`army` counter, now a `reserveArmy`) and E02 (30.0/30.1 let a seat killed mid-impulse
keep `G.activePower`, git `af7faa5c`; the check now exempts exactly that state).

## D group — protocol (implemented subset: determinism, validator agreement)

**D — determinism.** `tools/ie-sim/determinism.test.ts` runs one seed twice through
the reducer and compares `testing/hash.ts`'s FNV-1a digest at fixed step intervals,
then runs a second seed as a negative control; the Great War path gets its own pair.

**D01 — validator agreement.** `src/…/validatorAgreement.test.ts` (in `yarn test`,
so the three CI shards run it) pairs each pure gate with the move it guards:

- **Cards** — every action and home card × `event`/`cp` mode × six seats:
  `eventPlayability`/`cpPlayability` must say `allowed` iff `playCard` returns
  `undefined`, and `blocked` iff it returns `INVALID_MOVE` with nothing else
  changed; `threw` is always a failure. A mandatory event's CP play *is* its event.
- **Responses** — every response card × six seats against
  `responseCardEligibility`/`playResponseCard`, plus the spent-impulse case.
- **Great War cards** — every `IE-GW-*` card × both modes × six seats at GW turn 0
  and 1 against `gwCardProblem`/`playGwCardMove` (GW-02's window closes on turn 0).
- **Phase gate** — recruit, constructFleet, placeInfluence, placeDiplomacy,
  minorAlliance, buildFort and placeMpit are legal in the action phase and refused
  in `wartime`/`gwManeuver` wherever `phaseActionProblem` blocks them.

It proves the gate and the move agree, not that the predicate models the printed
rule; `playCard`'s outer guards are preconditions the test sets up; and since it
calls the move directly, "unchanged" excludes the `card*NotPlayable` log line (C01
owns the reducer's rollback).

**D02 — no leak.** `tools/ie-sim/views.test.ts` (own CI step) redacts every sampled
state — six modes, one seed, every 10th step — for each seat and the spectator, and
requires no card id from another seat's `hand`, `goals`, `goalDeck`, `gwCard` or
`outbreakGoalScores`, nor any `deck`, `gw.discard` or hidden ordering; the log is
excluded. Public by rule, so excluded: `homeCards`/`selectedHomeCard` (10.4),
`revealedGoals` (33.1), `industryCard` (12.13), `cpChain` (12.14), the settled
`negotiation.shown` sides, `gw.impulse.cardId` (27.1/27.2) and the shared
`crisisIncitingCard` stamp (23.1; every holder must be able to judge A67's ban on
answering Impulsive Ruler). `delayedCards` ids are hidden too (10.1): the view carries
`delayedCardCounts` instead, which `privacy.test.ts` pins. An id the spectator's
redacted log still names is not a leak, since `privacy.ts` masks every card not played
in the open; the reverse direction is asserted too, so the check is known sensitive.

**D03 — view playability.** The same suite requires the owner's redacted view (after
`ensureStateDefaults`) to answer `eventPlayability`, `cpPlayability`,
`responseCardEligibility`, `gwCardProblem` and the seven phase families through
`phaseActionProblem` exactly as the master does, on all six views across the same six
modes: D01 proves the gate matches the move, D03 that the view matches the gate. Kept
out of the census: seven projections per step would several-fold the 10-minute shards.

**D04 — random-call accounting.** `src/…/engineDeterminism.test.ts` (in `yarn
test`) scans every reducer-reachable module (`engine/`, `moves.ts`, `game.ts`,
`configuration.ts`, and the two shared helpers one level up) for `Math.random(`,
`Date.now(`, `performance.now(`, argument-less `new Date()` and `crypto.*`, failing
with file, line and the reason it breaks a replay. Comments and tests are stripped;
`new Date(value)` parsing is allowed. A planted call in `engine/victory.ts` proved
the scan reports it.

**D underneath the harness** — three more properties, covered by suites already in
CI:

- **save round-trip** — `tools/ie-sim/saveMigration.test.ts` deletes documented
  optional fields one at a time and keeps *playing*, so a save that only loads fails.
- **move coverage** — `tools/ie-sim/batch.test.ts` reports every move and phase the
  batch never touched (not a gate, by design) and fails on a crash, stall or
  unfinished game.
- **termination** — `tools/ie-sim/fullGame.test.ts` and `scenarios.test.ts` require
  every printed scenario to reach its printed last turn or its war sequence's ending,
  and no census run stops at the step cap.

## E group — terminal (implemented)

`E01`–`E06` ship as `error`: a finished match's result is easy to check and any break
in it is unambiguous, so no baseline entry was needed.

| id | rule | severity | asserts |
| --- | --- | --- | --- |
| E01 | 2.2 / 2.3 | error | a result names only player powers and carries a non-empty reason |
| E02 | 30.1 | error | an eliminated power holds no deciding seat and, in a live match, is never the active power — except the printed window where a seat killed mid-impulse keeps `activePower` to wind its GW slot down with a pass |
| E03 | 2.2.1 / 2.2.2 | error | every recorded winner has a recorded score (the tutorial's no-winner result is exempt). The winner is *not* compared to the top score: 2.2.2's GW bonus and the alternate GW pages both allow a winner below a neutral |
| E04 | 2.2 / 2.3 / 12.0 | error | a finished match keeps no open decision, no suspended decision, no open battle and no unspent CP. Deliberately silent on the Great War cards |
| E05 | 2.2.1–2.2.4 | error | the phase a result was written in matches the family its reason names: `endOfTurn<N>` and the tutorial's no-VP ending require `end`; `noGw:*` requires `end`; `greatWar:*`/`gwTurnLimit:*` require `gameOver`; `tutorialNoVp` also names no winner. `autoVictory:*` makes no phase claim, and an unclassified reason is left to E01 |
| E06 | 2.2.1 | error | the public scoreboard `G.scores` equals the score line the result recorded, power by power — the drift E03 cannot see. A result saved before the score line existed records no numbers and is exempt |

One thing the catalog deliberately does not gate: **GW cards left dealt**. Every mode
reaching `gameOver` leaves all six seats holding a `gwCard`; `playerView` hides other
seats' cards and the printed 2.2 sets no cleanup obligation, so E04 checks the states
a finished match truly cannot carry and leaves the pile alone. The census never
reaches `tutorialNoVp` or Scenario 4's `noGw:*`, so those (and `autoVictory:*`) rest
on fixtures in `src/…/invariants.test.ts`; everything E04–E06 asserts was seen at the
final state of the campaign, the 1850 tutorial, the 1870 scenario and the Great War
runs before the check was written.

## Still catalogued, not implemented

**B** — decade deals and their card markers (10.1–10.3), one card per impulse (12.0),
standing/reserve ceilings (7.2/7.3/12.2), WTT declaration gates (12.17.1), truce expiry
(13.5), territory transfer (13.1–13.3), what each end-phase step owes beyond its cursor
(20.2–20.12), the 21.x rebellion's *controlling* bookkeeping, Italy (22.x), crisis
modifiers (23.2–23.4), the GW outbreak (25.x), GW impulses (27.1–27.5), colonial war
(29.2), surrender and elimination (30.1/30.2) and bot legality (34.x) — mostly
assertions about a *resolution*, so they need a `C` delta rather than a lone state.

**C** — none; `C06`–`C08`, `C10` and `C12` shipped. **D** — `D01` covers the card and
phase gates, `D02`–`D04` the protocol properties, and what is left is the same pairing
for every non-card move's helper. **E** — nothing on the original list: the terminal
path is `E05`, the cleanup `E04` (minus the untested GW card pile) and the score line
`E06`. A rule model of which side 2.2.1/2.2.2 should pick could still be added, but
the printed tie and neutral readings vary by scenario (E03's note).

## The baseline ratchet

`invariants.baseline.json` records every `error` break the census currently observes,
with a rule citation, a reason, a pointer to the code that owes the fix, and a
seed/mode pair that reproduces it.

- A break not in the baseline fails the census; a baselined break that no longer
  reproduces also fails it, so fixing one deletes its entry in the same change.
- Entries are `error` only; warns never gate and are never recorded, though they print
  in their own table (`IE_CENSUS_DUMP` writes them under `warned`) — a warn naming
  only real breaks for a whole census is promoted, one that fires on legal play stays.
- `IE_CENSUS_DUMP=path` writes the full observation, the input for adding an entry.
