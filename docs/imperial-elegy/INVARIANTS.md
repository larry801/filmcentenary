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
| A12 | 8.4 | cheap | warn | at most three player powers per alliance; Italy and the US are exempt by the rule itself. A recorded `defenderShift.forced` excuses the fourth member 8.4 prints; an unexplained fourth still warns |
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
- **A08** is a warn because 5.5.3 lets a stack overstack until its owner's next
  impulse (the actual requirement is the step loss, a `C` check).  The census's
  loudest case is Rebel placement (Powder Keg / Balkan Wars): two rebel armies
  dropped into an Ottoman home space holding two armies leave it at 4/2, and the
  rebels never move, so the penalty waits for the owner's own next impulse.
- **A12** is still a warn, but now it can see the printed exception: 8.4 lets a
  defender forced to shift after a declaration join a full alliance, and the
  engine records that as `defenderShift.forced` on the war.  A12 accepts one
  extra member per recorded forced shift (current war or `G.wars`) and still
  warn on an unexplained fourth or on a fifth.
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

`C01`, `C02`, `C09` and `C11` ship as `warn`.  `C03`, `C04`, `C05`, `C06`,
`C07`, `C08`, `C10` and `C12` are `error`.  The first four were promoted after
a coverage probe measured the write population each judges with no hit: 1146 CP
increases (C03), 160 battle steps of which 41 removed a committed army/ship —
all 41 recorded (C04), 376 display-track changes (C05).  `C06`–`C08`/`C10`
came from the six-seed census (36 runs, 38 362 steps).  `C01`/`C02` stay warn
because the census gives them *no* population to earn promotion: the bots never
get an action refused, and no card ever leaves `removed` and returns.  `C12`
was promoted after its own sweep: 34 in-loop `vp` changes plus a 41-change
replay of the setup outbreak action, all explained, and direct fixtures for
the three writers the bots never reach (A110, 33.5, GW-10).

| id | rule | asserts |
| --- | --- | --- |
| C01 | move dispatch | a refused action — an `INVALID_MOVE`, or a dispatch that returned its input unchanged — leaves the state byte-identical. Read only when the harness says the action was refused; a shallow field/length/signature pass decides before any serialization |
| C02 | 9.x | a card in `removed` does not reappear in a live zone unless the action logs a line naming it (A027 Foreign Investment, 33.4 Dual Monarchy) |
| C03 | 12.0 / 14.3 | the CP wallet grows only in the same action as a logged grant, a card play, or a change in the open decision; a cross-phase comparison is skipped (a war/GW budget is a different wallet) |
| C04 | 18.4 / 18.6 | a committed main-force army/ship that leaves the board during a battle appears in the battle's `casualties` (live) or `G.battleReport` (ended). An attached EC/EF destroyed with its army (18.6.2) is outside the check's scope by construction |
| C05 | 7.x | stability, manpower, secondary manpower and industry move only in an action that adds a log entry or opens/closes/answers a decision. The key counts are excluded: `recomputeTracks` derives them from the board (A07 checks them) |
| C06 | 3.7 / 13.3 / 20.10 | world tension moves only with a log entry, a decision change or an end-phase step, and by at most two steps (Balkan Wars' double print, World's Fair's −2). The outbreak's assignment to 5 is skipped; a reaching-5 increase is not required to have rolled a crisis |
| C07 | 4.7 / 12.11 / 12.12 / 13.x / 15.3 / 30.x | a space's control changes only with a log entry, a decision change or an end-phase step. Not asserted: that the new controller holds the space — treaty transfers, area bids and colonial transfers change hands with no unit present. A cascade reports one violation per space |
| C08 | 8.0 / 8.2 / 8.6 | an alliance chit moves at most two boxes in one action (8.6's double shift is the printed maximum). The outbreak's 25.2.2 placement, 29.3's neutral entry and 30.1's elimination reset are all two-box placements and pass; the check does not judge whether the two boxes were walked legally |
| C09 | pending | an action closes at most one decision. Opening several is normal (a card chain's stages); losing two means one was resolved or dropped without its owner's answer |
| C10 | 5.x / 12.3 / 12.15 / 15.2 / 27.x | a unit present in both states changes space only with a log entry, a decision change or an end-phase step. Distance and network are not judged: 12.15 is unlimited, 12.3 is an NMP budget, 15.2's rail is industry-limited. A counter new to this state is a placement, not a move |
| C12 | 2.2 / 25.5 / 33.5 | `powers[*].vp` moves only with a log entry, a decision change or an end-phase step, and `G.scores` only appears in an explained action. `scoreGame`'s arithmetic is E06's fixture |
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

### The remaining C checks — delta-table design

The five outstanding checks were held back because each needs a per-rule delta
table rather than the "two states are equal" shape the shipped seven use.  The
tables below were written against the printed text and then measured with
probes over the census seeds.  Unless a count says otherwise it is `IE-SIM-1`
over all six modes; C10's move counts, C12's `vp` counts and the alliance-
distance samples are measured on a narrower set and say so where quoted.  The
`warn`-first policy still applies, and the probe is what earns a later
promotion.

None of the five is implemented yet.  Each is specified here so the code has
one owner and one failure mode.

#### C06 — world tension moves at most two steps, and only when something says why (implemented)

**Reads** `G.wtt`, with `G.flags.wttIncreasedTurn` and the `wttMax` entry as
witnesses.  **Legal deltas:** −2 … +2 in one action, clamped to
`0..worldTensionMax`; a delta of 0 is not a change.  A single printed effect is
always ±1 or −2; +2 is reachable only through a card whose effect list prints
`wtt` twice.  **Explained by** a new log entry (`wttMax`, `cardPlayed`,
`warDeclared`, `allianceResolution`, `internationalConference`, …).  **Out of scope:** the four direct assignments
that are not increments — `G.wtt = 5` at the GW outbreak and `G.wtt = 4` on the
International Conference and the GW setup paths — which set the value outright;
A06's range and E05's terminal shape already cover those.

| direction | printed source | delta | log key |
| --- | --- | --- | --- |
| up | 13.3 war of conquest | +1 (clamped) | `warDeclared` |
| up | event effects (`{"type":"wtt"}`) | +1 (two cards print it twice in one action) | `wttMax` at the crossing |
| up | A105 Impulsive Ruler response | +1 | `wttMax` |
| down | 20.10 end phase | −1 | (end-phase step; no separate key) |
| down | A067 International Conference / World's Fair | −1 / −2 | `worldsFairResolved` |
| down | event effects | −1 | `cardPlayed` |

**Check (shipped).** With no new log entry, no decision change and no end-phase
step advancing, `wtt` may not move — C05's silent half with the WTT in the
track set, which is why C05 excludes it.  With an explanation, a delta of
magnitude > 2 is reported.  Do **not** assert that an increase reaching 5 must
open a crisis roll — the roll follows the crossing, not every increase.

The end-phase step is part of the explanation because 20.10's −1 runs inside
the phase driver and can add no entry of its own; `G.endPhase.step` advancing is
the witness.  The outbreak's assignment to 5 is skipped explicitly (the action
that makes `G.gw.active` true), matching C08.

**Evidence.** 85 changes, 0 silent, all six modes at `IE-SIM-1`.  Keys:
`allianceResolution` 162, `cardPlayed` 30, `warDeclared` 14, `allianceShifted`
11.  The ±2 bound comes from the call sites, not the probe: `changeWtt` is
handed ±1 everywhere, −2 by World's Fair, and a card that prints `wtt` twice in
one list (Balkan Wars) reaches +2.  The probe did not record magnitudes, so the
bound is the printed maximum rather than an observed one; the check stays
`warn`, and the first census with it registered produced no C06 violation.

**Risk.** The end-phase decrease runs inside the phase driver and may add no
entry of its own, so the check must accept "an end-phase step advanced"
(`G.endPhase.step` changed) as an explanation, the way C05 accepts a decision
change.

#### C07 — a space changes hands only when something says why (implemented)

**Reads** `G.spaces[*].control`, cascade included.  **Not a rule model:** the
new controller need not hold the space.  The probe found legitimate writes with
no unit of the new owner present — `treatyApplied` (13.x transfer),
`auctionCardsRevealed` (12.14 area bid) and `gwColonialTransfer` (30.x) — so
"the new owner has a unit in the space" is false and must not be asserted.

**Check (shipped).** The underlying silent half of C05, read per space: a
`control` write with no new log entry, no decision change and no end-phase step
is a violation.  Everything stronger (13.1 objectives, 16.2 treaty terms) is a
rule model and belongs to the B group.

**Evidence.** 106 changes, 24 silent — all 24 `resolvePending` with an open
action-phase decision (Qing China → UK/FR/GE/RU, Korea → Japan, Nigeria →
Belgium, Tuscany → Sardinia-Piedmont, the Egypt trio → FR).  A follow-up probe
applied C05's decision-change test to those 24: all 24 pass it, so the check
would report nothing over this seed, and the run is 106/106 attributable.

**Risk.** The tripoli↔benghazi and Egypt-trio cascade writes up to three spaces
in one action, and the check reports per space on purpose: three visible changes
with no explanation is three findings, and a legitimate cascade carries an
entry (or an open decision) that explains all three at once.

#### C08 — an alliance chit moves at most two boxes (implemented)

**Reads** `G.powers[*].alliance`.  **The bound:** two boxes along the five-box
track.  8.2/8.3 move one; 8.6 moves two only on a 10+ differential, so two is
the largest move any printed rule makes in one action.

**Why not "a two-box move needs a `steps: 2` entry".**  The design first
proposed exactly that, and the code says it is a false-positive generator:
`formAlliances` (25.2.2) puts two powers into opposing committed boxes,
`joinNeutralAlliance` (29.3/23.x) sends a joining neutral straight to a
committed box, and `removeGwSurrenderMarkers` (30.1) returns an eliminated
power's chit to `neutral`.  Every one of those is a *placement* of exactly two
boxes with no resolution behind it.  Requiring a `steps: 2` line would report
every Great War outbreak and every neutral entry.  The shipped check therefore
drops the entry requirement and keeps only the distance bound, which all three
placements satisfy.

**Check.** `|index(after) − index(before)| ≤ 2`, skipping the action that makes
`G.gw.active` true (the outbreak's setup writes).  A refused action is C01's.

**Not asserted:** which two boxes were walked (8.1.3's committed barrier, 8.4's
cap, a blocked step).  Those are the shift helper's and A12's jobs; a
`neutral → teCommitted` placement and a legal `taAligned → neutral → teAligned`
double shift are indistinguishable at the state level.

**Evidence.** 133 changes across six modes, 0 silent; a campaign + greatWar
probe measured 32 samples, all one box.  The bound of two is the printed
maximum, not an observed one, so the check stays `warn`.  The first census with
it registered (six modes, three seeds, 18 074 steps) produced no C08 violation.

**Risk.** Two declared effect types, `allianceShift` and `shiftAllianceOf`,
call `shiftAlliance` without logging, and no card in `cards.data.ts` uses
either today.  They obey the two-box bound like every other writer.

#### C10 — a unit changes space only when something says why (implemented)

**Reads** `G.units[*].space`.  **The only provable half is the silent half:** a
unit that changes space with no new log entry, no decision change and no battle
opened is a violation.  Distance, network and LoC are rule models — 12.3's NMP
budget, 12.15's unlimited redeployment, 15.2's wartime march/rail and 27.x's GW
maneuver each compute a legal set — and A03/A08 already hold the placement
shape.

| path | printed distance | log key |
| --- | --- | --- |
| 12.15 redeployment | unlimited | `demobilizationFreeAction`, free redeploy |
| 12.3 naval movement | one NMP budget | `navalMove` |
| 15.2 wartime march | adjacent | `wartimeMarch` |
| 15.2 wartime rail | industry-limited | (redeploy action) |
| 27.x GW march / rail | adjacent / friendly | `gwManeuverAction` |
| 5.7 displacement | nearest friendly | `unitDisplaced` |
| 16.x victory / 17.x demobilization | redeploy or remove | `warVictory`, `warEnded` |

**Evidence.** Over all six modes at `IE-SIM-1`, 1266 space changes with 0
silent.  A narrower probe (campaign + greatWar) isolated 265 of them and found
the 2 silent ones are both rebel-army *placements* inside a crisis
`resolvePending` — new counters, which the shipped check skips because the unit
did not exist in the before state.  Of the remaining 263, 33 were land moves to
a non-adjacent space, every one carrying `demobilizationFreeAction` (12.15),
`unitDisplaced` or `warVictory`, so "non-adjacent" is legal on its own and must
not be asserted.

**Risk.** `cardsDrawn` appears 30 times among the entries of an action that also
moved a unit.  The key list is "entries this action added", not a cause, so the
check must accept *any* entry or a decision change, never a movement-specific
key.

#### C12 — victory points move only when something says why (implemented)

**Reads** `G.powers[*].vp` and `G.scores`.  **Legal writes:** `vp += delta`
inside a resolution (event `vp` effects, A110's provisional −1 and its outbreak
refund, 33.5 Second Rome's +2, 25.5's outbreak goal score), and `G.scores` only
in `finishGame`/`finishScenario`.  **Not a scoring model:** `scoreGame`'s
goal/rank/stability arithmetic is E06's fixture.

**Check (shipped).** `powers[*].vp` may not move without a new log entry, a
decision change or an end-phase step.  `G.scores` may only appear in an action
with an explanation — a score line written silently mid-game is the break whose
final shape E05 already gates.

**Evidence.** The first six-mode probe at `IE-SIM-1` saw no `vp` write at all —
neither the campaign nor the greatWar run scored anyone before it stopped.  A
second probe, three seeds over campaign and chaos, found 11 `vp` changes, 0
silent.  A wider sweep — six seeds over campaign, chaos, war and greatWar —
found 34 in-loop `vp` changes, 0 silent, 0 `C12` hits.  Keys:
`gwOutbreakDiscard` (the outbreak action, which runs 25.5), `outbreakGoalTopUp`,
`jihadMarkersGained`, `gwItalyOutbreak`, `nationalWillEc*`, `gwNeutralEntry`,
`minorAlliance`, `cardRemoved`, `crisisRoll`.  Every one of the 34 was the
outbreak scoring or a card-resolution write.  The probe also replayed the
harness's *setup* `simOutbreak` action (see Risk) for eight seeds: 41 `vp`
changes, all six seats scoring at once, 390 log entries, 0 silent.  The three
writers the sweep never reached — A110's provisional −1/refund, 33.5's Second
Rome +2 and GW-10's exhaustion vp mode — were then driven directly: each logs
(`cardPlayed`, `extremeMilitarismRefund`, `secondRomeVp`, `gwExhaustionActivated`)
in the same action and reports no `C12`; those cases are permanent tests in
`invariants.test.ts`.

**Risk.** The outbreak scores every seat inside one action, so five or six
seats' `vp` move together under one long entry list; the check reports each seat
independently and never looks for a per-seat key.  `G.scores` appeared 4 times
in the narrow probe, every one with `gameOver`.

The greatWar census mode fires `simOutbreak` before the observation loop
(`tools/ie-sim/harness.ts` `runSeededGame`), so the six-seat 25.5 write is
invisible to the census in that mode; campaign games cover it only when they
reach the outbreak before the turn cap.  The 41-change setup replay above
exists because the census cannot see that write, not because the engine is
unexercised: `outbreakChoices.test.ts`, `botGoals.test.ts` and
`scoreBreakdown.test.ts` drive it directly.

#### Promotion

`C03`, `C04`, `C05`, `C06`, `C07`, `C08` and `C10` are `error`.  `C01`–`C05`
came from a dedicated coverage probe (two seeds, six modes, 12 772 steps and a
separate three-seed C01/C02 sweep of 18 074 steps): C03 saw 1146 same-phase CP
increases with no hit, C04 saw 41 committed counters removed in battle with
every one recorded, C05 saw 376 display-track changes with no silent write.
`C01` and `C02` saw zero population — the bots never had an action refused and
no card ever returned from `removed` — so a quiet run proves nothing about
them.  `C06`–`C08`/`C10` came from the six-seed census (85 WTT moves, 106
control moves, 133 alliance moves, 1266 unit moves).  `C12` is `error`: the
25.5 outbreak score and every card `vp` effect have real-game population (34
in-loop changes plus the 41-change setup replay, all explained, 0 silent), and
the three writers the bots never reach — 33.5 Second Rome's +2, A110's
provisional −1 and its refund, and GW-10's exhaustion `vp` mode — are exercised
directly in `invariants.test.ts` (each logs in the same action, C12 silent).
No card in `cards.data.ts` uses the generic `vp` effect, so that path cannot
write in a real game today.  Promotion is per check, on its own measured
population; the shared explanation test is irrelevant to that decision.

The wide census also surfaced two *pre-existing* `error` breaks outside this
group's scope — A05 and E02.  A05 (RU holds 6 army counters against a pool of
5, IE-SIM-4 navy and IE-SIM-5 war/amphibious) was a real engine bug: 25.6's
bonus reserve army was created as a standing `army` counter, so it consumed a
standing-army slot; it is now a `reserveArmy`.  E02 (an eliminated GE is the
active power in `gwManeuver`, IE-SIM-4 war) was a check bug, not an engine bug:
30.0/30.1 print one exception where a seat killed mid-impulse keeps
`G.activePower` so its pass can wind the slot down (git `af7faa5c`), and E02
flagged that deliberate window.  E02 now exempts exactly that state — GW
maneuver, no open decision, seat already out of the belligerents — and still
reports every other eliminated active power.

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
| E02 | 30.1 | an eliminated power holds no deciding seat and, in a live match, is never the active power — except the one printed window where a seat killed mid-impulse keeps `activePower` to wind its GW slot down with a pass (no open decision, already out of the belligerents) |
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

**C — the remaining items.** None.  `C06`–`C08`, `C10` and `C12` all shipped and
are in the table above.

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
