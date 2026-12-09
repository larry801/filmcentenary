# Rules coverage map

**Snapshot:** 2026-11-24 refresh, verified against the printed *Imperial Elegy*
rulebook (`IE_rule.pdf`, MD5 `39b2a3e22371366867511f31e3af4e3c`). **Campaign
scenario only.**

This is the rule-by-rule map for the *live* campaign implementation — the code
reachable from `game.ts` / `moves.ts` in this workspace. A rule is counted when
that live path has typed state, validation and deterministic resolution.
Modules that exist and are tested but are not imported by the live moves are
called out separately (they are noted, not counted as coverage).

Status labels:

- **Implemented** — live path plus test coverage.
- **Partial** — live path covers part of the printed rule, or is simplified.
- **Automatic fallback** — a printed choice is resolved by a deterministic engine
  default instead of a prompt.
- **Not implemented** — no live path.

> **Wiring at this refresh.** `engine/limitedWar.ts`, `engine/treatyChoice.ts`,
> `engine/greatWarFlow.ts`, `engine/crisisTable.ts`, `engine/counters.ts`,
> `engine/alliance.ts`, `engine/endPhase.ts`, `engine/navalMovement.ts`,
> `engine/nationality.ts`, `engine/combatCards.ts`, `engine/privacy.ts` and
> `engine/economy.ts` are imported by the live game. `engine/characteristics.ts`
> is imported by `rules.ts`, `combat.ts`, `deck.ts`, `effects.ts` and `moves.ts`:
> `recruit` now delegates its ceilings to `recruitmentLimits`/`canRecruitIn`, and
> the AU/FR/RU/OT special actions are live moves. Exact gaps are in
> [`IMPLEMENTATION_STATUS.md`](IMPLEMENTATION_STATUS.md).

## Printed-rule audit round 5 (2026-11-27)

Continuation of the printed-rule audit on branch `fix/ie-audit-round5-mediums`:
the round's MEDIUM batch, driven by the eight audit reports under
`~/.capy/work/ie-r5` and pushed only after the local gate (see
`IMPLEMENTATION_STATUS.md` for the run record).

**Movement, rails and stacking (15.2).**
- **15.2.4/15.2.5 dominator DRM** reads live flashpoint dominance
  (`dominatedFlashpoints`) instead of a flag written nowhere; the printed
  "may apply" is exercised automatically for the dominator (the S4 finding's
  deliberate reading, noted below).
- **15.2.5 rail:** rail paths refuse **severe** connections (the march's
  one-space case stays legal), and an **EC attached to an army railed in the
  same action** spends no rail-allowance slot (15.2.5's printed free EC rail).
- **15.6 knockout (limited wars):** the immediate capture hook now carries the
  full printed consequence set — the knocked-out power leaves the war rosters
  at once (no impulse, its spaces stop counting for either side, the
  settlement's `knockoutsFor` keeps reading the historical record for the
  16.1.6 option, and the captor record is trusted over the live board), its
  own armies displace to one unoccupied home space and **overstack** there
  ("If there is no such space" falls to the settlement's 5.7 displacement
  with a logged captor prompt — a resumable choice is not wired for the rare
  case), and `holdsWarImpulse` refuses a knocked-out power.
- **16.2.3 war reparations** require an **occupied** home the loser still
  controls (the old `control === winner` half counted UK's Egypt and homes
  the winner took by an earlier treaty pick) and accept 33.1's `homeOverride`
  homes; a treaty-ceded-but-unoccupied loser home no longer opens
  reparations, which closes the winner's stage at once when no legal entry
  remains.
- **16.3 unified-Italy truce:** settled wars against (or with) a unified Italy
  record non-player truce rows (`minorTruceRivals`), so `minorWarInfo` refuses
  a fresh declaration on Italy while the shared `truceTurns` runs.

**Italy and the Crisis Table (22/23).**
- **22.1:** the dominator's -2 DRM is live (see above); **22.1.1** uprising
  placement scans **all player-controlled Italian spaces** (not the actor's),
  and rebel independence hands the space to the **closer of Sardinia-Piedmont
  and the Two Sicilies** instead of a phantom "Italian Rebels" minor.
- **22.1.5:** the +1 unification box is the winner's card (playbook p.16), so
  it no longer distorts the unification roll as a third DRM.
- **22.4:** "If Italy ever has to choose between two spaces, roll a die" — the
  lone-defender displacement and the reserve deploy roll between qualifying
  goal spaces (a ctx-less caller keeps the list-order fallback).
- **23.3:** a Balkan Table draw always stamps its state as a GW belligerent;
  the existing alliance marker is replaced only when its alliance differs
  from the target (the printed Powder Keg example keeps Bosnia's marker).
- **23.5:** the inciting card's player is drawn into the GW even when no row
  names them (A103 sets no target; A102/A071 only name the losing space's
  controller), and A103's printed annexer is AU whoever plays the card; a
  crisis opened by a bare player action names nobody.

**Great War (25/32).**
- **25.6:** the National Will bands key on the VP total adjusted by the current
  stability, as 25.5 prints ("score can be modified by their current
  stability"), without banking the stability VP into `vp` (7.1 applies the
  penalty at scoring).  The EC is attached to a reserve army in the holding box
  (UK: the on-map army the UK chooses, 25.6.1) and rides along when that army
  deploys; it never enters the reserve list on its own.  The boosts honour the
  printed one-per-track cap (the player chooses a track each time; bots and
  unattended seats cycle stability → industry → manpower),
  respect each display's printed maximum (the GW majors' 3-stability track, the
  per-power industry box, the manpower ceiling), and a boost of an already-maxed
  track grants the **bonus reserve army** ("can exceed players' reserve armies
  holding box limit"), which is a *reserve army* counter (4.2 charges it against
  the reserve-army row, never the standing-army row), only the holding-box limit
  is exempt, and it is a deployable box resident; when every reserve counter is
  already in play 4.2 still binds and the gain logs `reserveArmyLimited`.  The
  UK's armies still wait in `joinYourCountrysArmyPending`.
- **32.1:** "Only the US can have units in the South space, thus the US can
  never be invaded" — land battles, amphibious assaults and naval entries into
  `the-south` are refused for every non-US owner while the GW is active (the
  ACW's pre-GW supporting squadrons are untouched).

**Cards (A95/A112).**
- **A95 Death of Franz Joseph / A112 Franz Ferdinand** open the printed OR as
  a decision: grant full citizenship to a nationality that already has rights,
  or grant rights to a nationality.  A single legal half resolves directly;
  the nationality auto-pick keeps the first eligible.

**Earlier rounds of this batch (already on the branch):** the map retypes and
key classification, the Italian unification shortcut roll, rebel path stops,
the Aux Armes OR, the Third Republic's 20.9 CP, the conquest-objective gate,
naval-base marches, the 19.10 same-box origin, the Dardanelles-first landing,
the amphibious land-first flow, the Danish-strait denial, the control
cascades, one elite per side per battle, the machine-gun floor on the rolling
side's own rebels, the geographic NG metric, NG-38's Eastern Ambitions, the
19.6.1 caught land units, the GW-07 submarine gate, 25.4's outbreak stability
grant and 27.3's 0-budget Exhaustion.

**Documented readings (deliberate fallbacks, not bugs):**
- **22.1 "may apply a -2 DRM":** the dominator applies it automatically (a
  lower roll either removes the card through A Lost Dream — often the
  dominator's aim — or stands); a resumable choice is not wired.
- **15.6 captor-chooses displacement:** when no unoccupied home space exists
  the printed captor choice is logged (`warKnockoutDisplacementBlocked`) and
  the armies hold for the settlement's 5.7 displacement; the resumable
  choice is not wired.
- **18.7 support from a trench-battle space in a normal battle** keeps the
  28.1.3 halving while the auto-adjacency stays gated to intra-space battles;
  **18.5's machine-gun floor** attaches to the rolling side's own units (21.0:
  rebels never benefit), so an opponent's rebels never lift the floor.
- **Flashpoint member sets** (S3#4): the engine's member sets stand — the
  playbook p.3 line "No other Flashpoints are controlled" is the sloppy
  sentence; the 23.1 card commentary and the example of play's turn-2
  "Master of the Caucasus" both support the implemented sets.
- **18.7.1's optional extra advance:** the engine performs the printed
  mandatory advance of one attacker unit; the remaining main-force units
  (including allied minor armies) are not offered the printed optional
  advance, because no resumable multi-unit advance decision is wired —
  recorded by this round's audit and closed as documentation.

## Printed-rule audit round 4 (2026-11-26)

Fourth batch of the printed-rule audit: the map questions were settled
against the board scan before any rule change, and the sim hardening closed
the stalling cases the census had found.

- **Printed map retypes** (pixel-validated against the board scan):
  Bosnia-Herzegovina/Serbia/Bulgaria/Macedonia are keys,
  Erzurum/Van/Kayseri/Arabia/Cyprus are territories, Kuwait is uncontrolled,
  and OT's Arab keys are Syria/Mecca/Baghdad/Mosul/Palestine (22.1.3
  cross-checked against the campaign display, the 1870/1880 setups and the
  Ottoman manpower table).
- **3.2.1:** printed keys without a track type classify by owner — RU/AU/OT
  territorial, UK/FR/GE by the controlled land path to their capital,
  key/capital/subcapital spaces only.
- **22.1.3:** the Sardinia-Piedmont / Two Sicilies shortcut rolls for
  unification (either minor alone holding 3+ keys, once per turn) and runs
  when an action impulse ends; `unifyItaly` records `italyUnifiedAt`.
- **15.2.4/15.2.5:** enemy rebels stop a march or rail path passing through
  (entering is allowed); liberation-war rebels are exempt, and a march
  blocked only by rebels reports the rebel stop.
- **H-FR-6 Aux Armes:** the printed OR is a mode decision; the war half
  grants 2 reserve army steps (two 1-step counters) and keeps the
  declaration entitlement; the retrieval half keeps FR's impulse open so the
  taken card can be played immediately.
- **A046 French Intervention:** eligible uncontrolled spaces include Europe;
  the EF is placed or moved and the pacification roll follows.
- **33.3:** the Third Republic's 2 free alliance CP move to the alliance
  resolution step (20.9), once per turn with no belligerent gate, still
  spendable on the MPIT in the granting turn.
- **Scenarios:** 'Italy Status: Unified' applies the unified-Italy half;
  1870/1880 control overrides carry A71-style home/key-type halves for the
  Egyptian spaces.
- **Sim hardening:** a force-less pass can no longer escape the Great War
  impulse loop; the WOI and Qing tracks recompute from their records; the
  sim harness pre-checks war and naval moves before submitting them.

## March 2026 errata pass (2026-11-26)

The whole errata was re-read against the live path. Five clauses changed:

- **33.6 / 12.2 elite-corps ceiling.** The errata limits only the Ottomans to
  one EC "until the play of the Young Turks"; 12.2 prints no per-player
  ceiling, so every other power is bounded by the printed counter chart (4.2:
  GE four, FR three, UK/AU/RU two). The old hard cap of one for every power is
  gone (`characteristics.ts#eliteCorpsCap`, read by `canRecruitIn`, `recruit`
  and the 27.5.3 GW draft). A106 still lifts the Ottoman ceiling to two.
- **19.1 / 19.8 naval continuation.** "Units using naval movement in European
  Waters that were intercepted may continue moving in European Waters if they
  win a decisive victory." `finishBattle` now requires `battle.decisive`; a
  plain win ends the move. 19.8's port move is unchanged (unconditional).
- **3.2.5.2 dual home spaces.** "Egypt starts the campaign game as a dual home
  space", so 13.1's exception bars a war of liberation on Egypt
  (`limitedWar.ts#defaultDualHome`); it must be conquered.
- **Card 96 Empire of the Sun.** Playable "if Japan is not controlled by
  another player" — a new `japan-controlled` event gate.
- **Cards 23/24 New Rifles / New Artillery.** The +1 is "a total of +1, not
  +1 per army", and it belongs to the playing belligerent's side whether it
  attacks or defends; the flag is now stamped per power and routed by side.

Coverage: `src/imperialElegy/errataMar2026.test.ts` (13) plus the corrected
`flagEnforcement` EC test and the existing naval/GW/war-aim suites.

## Solo Historical Great War pass (2026-11-25)

A solo play of the printed Historical Great War (`gwTutorial`) surfaced three
board-level defects and one dead printed rule:

- **8.0 in the Great War (UI):** the influence matrix was still clickable in a
  GW impulse and only produced `invalid move: placeMpit`.  The matrix is now
  read-only outside the action phase, with the printed reason, matching the
  engine's existing 27.5 gate.  No rule changed.
- **27.1–27.6 prompts:** the dock summary named the rule ("play Exhaustion",
  "spend a war-budget CP") but never the control.  `components/actionHints.ts`
  adds the concrete click path and the live budget under the summary
  (`ie-next-step`); see [`docs/qa/ie-solo-gw-2026-11-25/REPORT.md`](../qa/ie-solo-gw-2026-11-25/REPORT.md).
- **27.2 duplicate budget readout:** the GW panel printed the campaign
  `warBudget` field (always 0 in a GW) under the real `gwBudget` grid.  The
  duplicate line is gone.
- **27.5 / 19.10 amphibious assault:** `amphibiousAssaultCheck` now accepts the
  GW maneuver as a naval action, charges one war-budget CP through the 27.1
  ledger, and therefore lets the Historical Great War's p. 7 clause ("The UK
  cannot amphibiously assault GE home spaces containing a GE naval unit(s)")
  fire for the first time.  `amphibiousInterception.test.ts` covers the legal
  assault, the one-action limit and the scenario refusal; the previous entry
  in [`SCENARIOS.md`](SCENARIOS.md) §3.7 is marked fixed.

## Residual rules pass (2026-11-18)

Five printed/errata clauses that earlier refreshes listed as open are live:

- **15.1 start-of-maneuver naval battles** — at each maneuver step,
  `combat.ts#beginNavalStartBattles` queues every naval box holding opposing
  fleets; `resolveNextNavalStartContact` fights them one at a time with the
  usual 19.2 avoidance window and drains the queue across pending decisions.
  Wired into both `startWarManeuver` and `startGwManeuver`.
- **34.4.5 free bot redeployment** — `engine/botRedeployment.ts` grants Easy 1
  army / Normal half / Hard all of the bot's armies at the start of a war or GW
  maneuver step, moving only through spaces the bot controls. The difficulty is
  34.1's table-wide `G.botDifficulty`.
- **12.2 / 12.4 minor-ally builds** — recruitment and construct-fleet actions
  may now build for a minor ally in that minor's home space (a port for naval
  units), via `moves.ts#buildForMinor` and
  `characteristics.ts#minorBuildDecision`.
- **26.1 GW combat-card gifts** — after the planning-step flip, a player may
  give a faceup GW combat card to an ally (`greatWarFlow.ts#giftGwCombatCard`).
- **27.5.2 Zouave substitution** — FR may rebuild the Zouaves through the GW
  draft when it has none in play; the decision offers them in place of the
  second drafted army.

## Printed-rulebook audit (2026-11-23)

This refresh re-read the whole printed rulebook rather than the earlier docs.
Two results:

- **19.11 displaced naval units during wartime was the last unimplemented
  printed rule**, and it is now live:
  `combat.ts#queuePortNavalDisplacements` moves the enemy ships out of the port
  *during* the land move (so 15.3 occupation and the rest of the action are
  unblocked), records the contact on `G.flags.portDisplacementQueue`, and
  `combat.ts#resolveDeferredNavalWork` opens the 19.1 interception window and
  then the battle once the active player's action closes — with the displaced
  fleet as the attacker and **no** 19.2 avoidance step, exactly as printed
  (“displacing naval units cannot attempt to avoid battle”). Hooks:
  `moves.ts#moveOneWartimeLandUnit` / `redeploy` / `resolvePending` /
  `declinePending` and `greatWarFlow.ts#performGwManeuver`’s two land-action
  exits. Tests: `displacedNavalUnits.test.ts` (17).
- **Stale “partial” labels closed as relabels, not new code.** Several items in
  this map were marked partial because the audit had never gone back to the
  printed text after the code landed: 4.2 counter pools, 5.7 event
  displacement, 12.13.1 Ottoman Modernization, the 22.5 Poland model and the
  §33 display-only claim. Each now carries the live helper and its regression
  suite by name. §22.5 in particular no longer says “no separate
  reserve/build-limit model” — `engine/poland.ts` has carried the printed
  3 standing / 2 reserve allowance since the Poland pass.

Also corrected from the printed book: the map **does** have a Rome space
(`constant/spaces.ts` `rome` is the Papal States capital, and
`engine/gwMajors.ts#ITALIAN_CAPITAL` points at it), so the “Rome taken” Italian
surrender clause is not inert.

## §13–17 refinements (2026-11-24)

Two gaps left by the section's promotion are now live and pinned.

- **15.6 / 16.1.6's special option is a real chooser for Italy.**  A unified
  Italy knocked out when Rome falls is no longer settled by an automatic
  "occupier keeps Rome" cession.  `classifyVictory` exposes
  `victory.italyKnockout`; `treatyPickCounts`, `treatyChooserGroups` and
  `treatyOptionsFor` add `"Italy"` as a knockout target, so the captor gets a
  mandatory `treatyOption` decision (and, when the losing side made the
  knockout, that side answers after the winner).  The legal set is the ordinary
  16.2 list restricted to a non-player major: territorial cession of the
  occupied Italian key/territory (Rome plus any Italian-controlled war
  objective the winner holds), realignment of Italy's minor allies and, for a
  defender-made knockout, righteous defense; war reparations and colonial
  cession are rejected because they target players.  `settleLimitedWar` applies
  the chosen option exactly once and only then logs `italyKnockoutCession`.
  Coverage: `italyKnockoutTreaty.test.ts` (6) and `italyLimitedWar.test.ts` (6).
- **15.2.2 joint naval movement runs the 19.1 transit chain.**  `jointNaval`
  validates one shared 12.3 route, parks the combined force at the first
  intermediate box adjacent to an enemy port, records the typed `navalTransit`
  cursor with every ally, and opens the same interception window a single
  power's `navalMove` opens.  Declining/failing resumes the whole joint move and
  still opens the destination 19.1/19.2 contact chain; winning carries every
  ally into the 19.1 continuation (`NavalTransitState` /
  `NavalContinuationState.allies`; `navalMoveAllies` keeps the singular `ally`
  for GW saves).  Coverage: `jointNaval.test.ts` (7, three transit cases) and
  `jointTransitInterception.test.ts` (GW joint path).

## Partial-section audit (2026-11-23, second pass)

The remaining **Partial** sections — §8, §9–12, §13–17, §20, §24–32 and §34 —
were audited against the printed book and its March 2026 errata.  This pass
closed what the printed text actually owes and recorded the rest per section.
**§8, §9–12, §20, §24–32 and §34 are now Implemented**, and §13–17 followed
on 2026-11-24: every named blocker is live and pinned.

**Closed by live code in this pass:**

- **§8.1.2 / §8.4:** an alliance member can no longer be a war target —
  `moves.ts#declareWar` and `engine/declarationTargets.ts#declarationDefenders`
  apply rule 8.1.2 to single- and two-power declarations (a minor defended by
  an alliance member is equally protected).  A92 Naval Arms Race's event shift
  now goes through `engine/alliance.ts#shiftAlliance`, so it can no longer seat
  a fourth player into a full alliance.  Pinned by
  `allianceDeclarationGate.test.ts` (6).
- **§9–12:** `recruit` now reads the shared 15.2/27.5 phase gate
  (`engine/phaseActions.ts#phaseActionProblem`), so a limited-war or GW
  maneuver cannot recruit; a same-space battle against rebels is legal
  (12.16, `combat.ts#beginLandBattle`); the US is never a declaration target
  (12.17.1, `engine/limitedWar.ts#WAR_IMMUNE_NON_PLAYERS`); a peacetime naval
  transport must end in a controlled port (12.3 errata,
  `engine/navalMovement.ts#planNavalTransport`).  Pinned by
  `auditFixes.test.ts` (8).
- **§13–17:** the errata cells are applied — Denmark's 3rd Choice on the
  13.4.3 Non-Player Alliance Table is Austria, and 13.4.4's Qing army is placed
  in the **targeted key** (not merely the first listed space).  Pinned by
  `seekingAid.test.ts` and `rulesCompletion.test.ts`.
- **§24–32:** 26.0 reshuffles the GW discard pile into the GW deck at each
  planning step (`greatWarFlow.ts#beginGwTurn`); 25.2 keeps the US off the GW
  track while the ACW runs / after the CSA wins; 25.4 gives a player entering
  the GW at 0 stability +1.  Pinned by `greatWarFlow.test.ts`.
- **§24–32 follow-up (same day):** **15.2.3's multi-army GW deploy** —
  `performGwManeuver`'s deploy case now places up to the printed half-industry
  allowance (min 1, max 3) in one 1-CP action, validating the batch against the
  reserve box, the allowance and the stacking cap (`gwDeploy` passes `unitIds`
  and defaults to the whole allowance); **28.1.5's trench-battle port** — a
  port holding a trench battle marker may be entered and left by naval
  movement without an amphibious assault (`planNavalMove`'s
  `allowTrenchPort`, `planNavalTransport`'s hostile-port exception); **26.2's
  US planning transfer** — `transferGwMajorBudget` / `gwUsTransferBudget`
  debit `gw.usBudget` once per planning step, requiring an ally and a
  transatlantic LoC to the recipient's capital.  Pinned by
  `greatWarFlow.test.ts` (25) and `trenchBattleSpace.test.ts` (12).
- **§9–12 follow-up:** five printed clauses are closed.  **10.3's card-marker
  expiry** — transient `cardMarkers` are discarded after the turn's deal, while
  A094's Boxer marker lives in `persistentCardMarkers` until the last Boxer army
  is eliminated.  **10.4's UK India flip** — a new
  `discardForIndianStability` prep move (random card, own once-per-prep guard,
  board control) flips the Indian Stability marker stable.  **12.2's EC LoC** —
  `canRecruitIn`'s elite-corps branch now requires the army to have a LoC.
  **12.6's bar** — the once-per-impulse removal limit applies only to influence,
  not diplomacy markers.  **12.17 errata** — an ordinary declaration must spend
  the whole `impulseCardCp` and nothing may have been spent from it yet, with
  the War panel locking the declaration to that value.  Pinned by
  `cardsPartialFixes.test.ts` (7).
- **§9–12 final items:** **9.1.4's discarded-mandatory trigger** is live — a
  mandatory/mandatory-response card discarded by a random-discard effect is
  queued and resolved by its discarder in 4.3 seat order (`effects.ts`'s
  `discardRandomHandCardTriggering` / `queueMandatoryDiscardTrigger` /
  `drainMandatoryDiscardQueue`, used by A073 Economic Panic and A109
  Revolution of 1905).  **12.8's generic minor EC** builds through
  `minorBuildDecision`/`buildForMinor` (2 CP, MP-marked, one per minor, with the
  controller's or the minor's army that has a LoC, Orders-panel row).
  **12.15 Special Redeployment** lets an EC / elite colonial EF / Zouave trace a
  naval-box route to a port holding a friendly army (`specialRedeployPath`,
  shared by the move and the map rings).  Pinned by `cardsPartialFixes.test.ts`
  (10).  §9–12 is promoted to Implemented; its 9.1.3 response-window timing and
  12.14 chain-action granularity remain documented interpretation notes.
- **§34 / §17.0 follow-up:** five printed bot decisions are closed —
  **34.3.2** Priority-2 auto-pacification on rolls 1–4, **34.4.1**'s no-declare
  guard at ≥4 more army steps, **34.4.7**'s −2…+2 EC differential, **34.4.8**'s
  self-only treaty options and **34.5**'s Impulsive-Ruler CP play
  (`botPrintedRules.test.ts`, 5).  **17.0's errata displacement** now displaces
  every belligerent **land** unit outside its own controlled home space,
  including units in ally-controlled/occupied spaces (`demobErrta.test.ts`, 1);
  naval units keep their 20.4/free-naval-move return.
- **§34 placement/war-aim follow-up:** **34.3.1** now orders bot builds
  capital-first, then home keys bordering another player (avoiding allied
  borders while a non-allied target exists), with the same order for forts and
  a random controlled port for naval units; **34.4.2** picks the closest
  objectives and targets two spaces when the closest target controls two legal
  ones (one at 0 industry); **34.4.4** has the bot always call eligible allies
  in the alliance step, join a call on 3+ when aligned (committed allies always
  join), join Balance of Power on 3+, and always aid an attacked minor power.
  Pinned by `botPrintedRules.test.ts` (9).  Still open: 34.2's random home-card
  pile order and 34.4.3's top-card war-budget draw.
- **§34 final follow-up:** **34.2's home-card pile** is modelled by the bot's
  hand order (the dealt action cards are already in shuffled deck order): every
  bot now adds a `randomIndex` home card, GE/OT put it on top, the UK on the
  bottom and FR/AU/RU shuffle it in.  **34.4.3's war budget** has the defending
  bot play its top non-home, non-mandatory card for the 13.7 budget.  Pinned by
  `botPrintedRules.test.ts` (12).  §34 is promoted to Implemented; the shipped
  bot PAC is not in this repository, so the B1/B2 transcription cannot be
  re-checked against the printed chart.
- **§13–17 war-ending follow-up:** **15.5** now ends the maneuver step at once
  when a primary capital falls (the bot settles immediately; `resolveWar`
  accepts that boundary) and **16.1.3(2)** computes the live 17.1 blockade at
  settlement, so a blockaded attacker that missed its aims gives the defender a
  defensive victory.  Pinned by `warEndingRules.test.ts` (3).
- **§13–17 errata follow-up:** **13.4.5** now resolves the printed Bismarck
  two-minor declaration in one step: the ally of one named minor immediately
  allies the unaligned minor on every space it controls, over the five-ally cap,
  without a 13.4.1 fight-or-abandon choice or a 13.4.2 aid search, and the war's
  defending primary is that player in either target order; a refused
  declaration leaves no marker behind.  The War panel offers the allied minor
  as a second target beside an unaligned first target and explains the
  immediate alliance.  **16.2** rejects a second treaty option imposed on a
  player who is not a primary belligerent.  Coverage: `bismarckWar.test.ts`,
  `declarationTargets.test.ts`, `components/warDeclarationPanel.test.tsx` and
  `treatyAllocation.test.ts`.
- **§13–17 pass-rule follow-up:** **15.0** refuses a wartime pass while the
  seat holds more than 2 budget and has not acted (handing over after acting
  stays legal, so the engine's one-move impulse model cannot deadlock); the bot
  spends the budget on a reserve deploy or a legal march/rail instead of
  passing (`warPassRule.test.ts`).
- **§24–32 order follow-up:** **25.7's alliance-set GW order** is live.
  `greatWar.ts#setGwOrderChoice` / `rebuildGwOrder` let one member of each
  alliance submit a permutation of its members during GW turn 0 planning; the
  alternating track is rebuilt with GE's alliance still first (the submitted
  order decides which member gets the first impulse), the 25.7.1 bonus slots
  are preserved, and an alliance that never submits keeps its 4.3 seat order
  (`startGwManeuver` reveals the result).  The `chooseGwOrder` move is
  registered; the planning panel selector is still pending.  Pinned by
  `gwOrderChoice.test.ts` (4).  25.6's EC attachment/deploy-with-host and the
  stability-aware band are live (`nationalWillEliteCorps.test.ts`); the
  Outbreak Step's three printed choices — 25.5's "choose one to keep", 25.6's
  track boost and 25.6.1's UK host — are played by the deciding seat through a
  resumable `OutbreakRun` (`outbreakChoices.test.ts`), with the deterministic
  pick kept for bots and direct callers.

**Still open (the exact reasons these sections stay Partial):**

- **None.**  §13–17 is **Implemented** (2026-11-24): 13.2.1 Italian
  unification wars, 13.4.4's aider marker, 14.0/15.4.1/15.6 unified Italy in a
  limited war, 15.2.2 limited-war joint naval operations and 16.1.4/16.1.5
  negotiated/white peace all have live paths and regression suites.  (15.0's
  pass cap, 15.5's capital ending, 16.1.3(2)'s blockade victory and 16.2's
  non-primary cap were already live; §34 is Implemented.)

## 1–4 Key concepts

- 1.0 abbreviations, 4.3 seat order (GE, UK, FR, AU, RU, OT), 4.4 active player,
  4.6 powers, 4.7 control, 4.8 markers, 4.9 war/peace/GW state — **implemented**
  in the live game.
- 4.1 dice/rounding and 4.1.1 half-FP rounding — **implemented** (`die`,
  `engine/combat.ts`).
- 4.2 counter limits — **implemented**. `engine/counters.ts` transcribes the
  printed counter chart: `PLAYER_COUNTER_CHART` for GE/UK/FR/AU/RU/OT and
  `NON_PLAYER_COUNTER_CHART`'s 24 rows (Poland 5 armies + 1 EC, Italy
  5/1/3/1/5, and so on). `hasCounterFor`/`counterRemaining`/
  `nonPlayerHasCounterFor` gate every creation path — `recruit`, `buildEf`,
  `constructFleet`, `minorBuildDecision`, the GW draft and
  `polishRecruitDecision` — and `navalCounterLimit` adds the printed 2/2
  squadron/dreadnought ceiling (A092 raises it to 4/4; GE Continental Focus
  keeps 2/2 until unification). The six chart-less non-player rows (Tuscany,
  Papal States, Egypt, Morocco, Korea, Mexico) stay `null` by design rather
  than invented. Pinned by `counterLimits`, `counterPoolChart`,
  `nonPlayerCounters` and `nonPlayerPlacementLimits`.
- 4.5 impulses vs turns — **implemented**: an impulse ends when CP are spent or
  the active player ends it; one `pass` move covers both readings (12.0), then
  advances to the next seat with a hand, otherwise to the end phase.
- 12.0 one card per impulse — **implemented and enforced**: `playCard` refuses a
  second card in the same impulse. The impulse counts as used while CP are
  banked **and** after they have all been spent
  (`impulseAlreadyUsed`: `cpRemaining > 0` or the action-phase
  `actionCpSpentThisImpulse` flag), so a mandatory event's 2 CP may be spent but
  the seat may not then open another card in that impulse. `cardAvailability`
  reads the same predicate, and the hand's reason line says
  “One card per impulse; finish this impulse first”.

## 5 Units, stacking, LoC

- Standing/reserve armies, ECs, EFs, elite colonial EFs, Zouaves, squadrons and
  dreadnoughts — typed units; armies two steps, EC/EF one step.
- Stacking caps — 3 on the main map (North Africa included), 2 on the submaps and for all Ottoman home spaces;
  ports hold 4 naval units; EC/EF attachment and loss rules are applied in
  combat. **5.5.3 overstacking** now costs one step per overstacked stack at the
  start of the owning player's impulse (owner chooses; one step total) and caps
  overstacked defenders' contributing FP.
- `hasLoc` / `isSupplySource` / `brokenLoc` — BFS trace through friendly or
  occupied spaces; a supply source is a controlled home key connected to
  another. **5.6.2 broken LoC** costs one step at the start of the owning
  player's impulse, gives −1 BDRM and forbids support; **5.6.3** displaces a
  peacetime broken-LoC army to the nearest friendly LoC space. **5.7 event
  displacement** is implemented: `effects.ts#displaceUnitToFriendlyLoc` /
  `displaceUnitsNotFriendlyTo` / `navalDisplacementTarget` and
  `rules.ts#sweepOrphanedMinorUnits` are the single shared path — land units go
  to the nearest friendly LoC space, ships to an adjacent naval box, and a unit
  with no legal destination is eliminated. Live callers: `limitedWar.ts`
  (16.2 cession, 17.0 war end), `scenarioSetup.ts`, `effects.ts` (20.8 WoI
  independence and 21.x events), `moves.ts` and the 5.7 sweep. Pinned by
  `displacementRules.test.ts`.
- **5.6's two clocks (audited 2026-11-21).**  5.6 reads "if, **at any point**,
  an army cannot trace to a supply source it has a broken LoC"; 5.6.2 then
  charges its step loss "(1) … at the start of the player's impulse" while
  (2) the −1 land battle modifier and (3) the loss of support are properties of
  the battle.  The two clocks are now kept apart in one place — the engine's
  broken-LoC predicate (`rules.ts#brokenLoc` / `minorBrokenLoc` /
  `italianBrokenLoc`) is answered at the moment of the check, and only the
  **step** is charged on an impulse boundary:
  - **(2)/(3) are live at "any point"**: `combat.ts#locBlocksSupport` filters the
    support candidates at every support window and the broken-LoC DRM block is
    re-evaluated at every battle start, so a LoC cut inside an impulse — by a
    won battle, an event, a treaty, an alliance shift, a detachment of the
    column — forbids support and gives −1 for the rest of that impulse.
  - **(1) is charged only at the start of the owner's next impulse** and once
    per impulse (`beginImpulseUpkeep` → `impulsePenalties`, with the
    `impulseUpkeepStamp` guard).  A stack whose corridor is restored before
    that point is not broken at the printed moment of step (1) and keeps its
    step; a stack cut mid-impulse pays at the next impulse start, never inside
    the battle that cut it.
  Coverage: `supplyWindow5_6.test.ts` (timing, once-per-impulse, in-supply and
  -1/no-support-before-the-step behaviour).
- **5.6 is a supply *check*, not a supply *economy*.**  The printed 5.6 has no
  supply points, no consumption and no forage step: an army either traces an
  uninterrupted chain of land connections and/or naval boxes back to a supply
  source or it is out of supply, and the only effects are 5.6.2's three
  penalties and 5.6.3's peacetime displacement.  The errata (March 2026) and
  the playbook add none.  There is no printed supply to consume, so none is
  invented; the "consumption/forage step" an earlier refresh listed as a gap
  does not exist in the printed rules and adding one would change the game.
- **Only armies check a LoC (5.6).**  "Naval units, ECs, EFs, and Elite Colonial
  EFs do not check for LoCs", so they never take a 5.6.2 penalty and never
  supply themselves; the supply check in a space is its army's.  The engine
  already keeps them out of `impulsePenalties` (armies only) and the support
  filter, which is the printed reading.
- **5.1.3 / 5.1.5 / 5.1.6 "alone in a space" (audited 2026-11-21).**  "If an EC
  is ever alone in a space at the end of a combat or at the end of a movement,
  it is eliminated."  `rules.ts#eliminateAloneEliteUnits` sweeps every EC, elite
  colonial EF and Zouave that has no land army of its own owner in its space.
  It runs at the end of a battle (`combat.ts#finishBattle`, claim-based: only a
  counter that battle stranded) and at the impulse boundary
  (`beginImpulseUpkeep`) — the end of the movement, whatever move produced the
  split (redeploy, march, rail, naval transport, 5.7 displacement, an event
  placement).  Two exemptions keep printed positions legal: the campaign setup's
  own lone counters (the FR Zouave in Algeria, the UK elite colonial EF at Suez)
  and A78's placement carry a `setupPlacedTurn` stamp until the game has moved
  on.  5.1.4's ordinary EFs and 5.1.2's reserve armies print the weaker "must
  end a move with a standing army" form and are not swept.  Coverage:
  `aloneEliteElimination.test.ts` (8).
- **33.2.2's port clause.**  "Land units using this movement must end their
  movement in a friendly port" is transitive: the grant is one free naval
  movement, which embarks no land unit, and every path out of that movement
  (`freeNavalDestinations`, the 5.5.4/movement-end checks, 12.3's transport) is
  already friendly-port gated, so no separate clause is owed.  Verified by
  `ukRapidDeployment.test.ts` (the free move ends in a friendly port or box, and
  a land unit is never carried by it).
- **5.1.2 has no "standing army" movement clause.**  The printed 5.1.2 lists
  exactly three differences from a standing army (the peacetime holding box,
  wartime-only deployment and the demobilisation return) after "reserve armies
  function identically to standing armies", so only the deployment gate is owed;
  the earlier "must end a move with a standing army" note was not printed.
- **5.3.2 / 18.6.3 loss coupling (audited 2026-11-21).**  `lossCandidates` keeps
  an EF out of the loss list whenever its force holds an army (5.3.2's "a force
  comprised of EFs and armies cannot take losses on the EFs" / 18.6.3's first
  bullet) and a force of EFs only may not eliminate a full-strength non-rebel
  army, only reduce it.  18.6.3's third bullet — "when a force comprised of EFs
  and armies takes a step loss on an army they must also eliminate an EF" — now
  runs for the whole loss group (`combat.ts#eliminateCoupledEfs`), not only when
  the army happens to be eliminated; the counter is recorded on the battle and
  in the public `BattleReport.efCouplings`, and the per-unit elimination
  fallback is kept.  5.1.5's elite colonial EF and 5.1.6's Zouave are "treated
  as ECs for the purposes of elimination", so a force that also holds one does
  not print the plain EF coupling.  Coverage: `efLossCoupling.test.ts` (9).
- **2026-11-21 supply audit:**
  - 5.6's source list is enforced.  `isSupplySource` now requires an actual
    controlled **home key** for the acting power, and a wartime second source
    may also be an allied minor's home key (`isSupplySource` + the new
    `alliedMinorController`); a foreign key a power merely occupies, such as
    Britain holding Shanghai, no longer supplies its garrison.
  - 5.6.3's "immediately displace" is now immediate.  New
    `rules.ts#repairBrokenLinesOfCommunication` re-checks every army's LoC and
    runs after every resolved pending decision (`resolvePending`), at
    `startWarManeuver`, and on the impulse boundary (which stays the fallback
    for older saves).  Coverage: `supplyRule5_6.test.ts`.

## 6–7 Displays and tracks

- Stability, manpower, industry, territorial/colonial/Arab keys, reserve box,
  City of Light, citizenship/rights, India stability, TSRR and Jihad are typed
  and displayed. Track starts match the playbook/module cross-check.
- Stability VP/BM/card tables, industry card counts and key→manpower tables are
  transcribed in `constant/powers.ts`.
- **Corrections carried in the data:** UK colonial keys start at **7** (not 9);
  the UK secondary-manpower track follows the printed boxes (1 at box 4, 2 at
  box 8, 3 at box 12, 4 from box 17); four port↔naval-box sea links were added so
  every listed port connects; Egypt is an independent minor with
  `minorHome: "Egypt"` and the three Egyptian spaces under an Egypt control
  override. `data.test.ts` and `mapValidation.test.ts` pin these.
- **Display bullets are all live.** `engine/characteristicsCoverage.ts` holds
  one entry per printed characteristic bullet: 39 `status: "live"`, zero
  `display-only` entries. The registry is the audit layer for §33 — see that
  section and
  `IMPLEMENTATION_STATUS.md#national-characteristics-enforced-vs-sub-clause-approximations`
  for the per-bullet sub-clauses that remain approximations.

## 8 Alliance system — **Implemented**

- **Shifting Alliances away-shift (2026-11-26).**  "Shift both powers away
  from each other" (`effects.ts#shiftAllianceAway`) had an inverted ternary on
  the second power's direction, pulling it toward the first power in every
  mixed track position; each power now moves away from the other.
- Alliance track boxes, committed/aligned state, card-driven shifts and the
  declaration shift — **implemented**.  **8.1.1/8.1.2/8.1.3** are live:
  neutral-box prohibitions, the UK-defender / Aux Armes invitation exceptions,
  the status-quo and Balance of Power paths, the committed-box step rule and
  14.0's refusal penalties.  **Rule 8.1.2's first bullet is enforced in the
  engine, not just the panel:** an alliance member (or a minor defended by
  one) is refused by `moves.ts#declareWar` for a single- or two-power
  declaration, and `engine/declarationTargets.ts#declarationDefenders` filters
  the same set for the War panel (`allianceDeclarationGate.test.ts`, 6).
- MPIT influence and the 8.6 alliance resolution step (one d6 per positive
  marker + influence; differential ≥10 = two boxes; highest total first, ties
  by turn order; Italy rerolls ties) — **implemented** in `engine/effects.ts`;
  `placeMpit` spends 1 CP.  The action-phase Alliance System/Shifting Alliances
  tie uses the same `allianceTie` pending.
- **8.4 three-player maximum is absolute.**  Every chit write goes through
  `engine/alliance.ts#shiftAlliance` / `setAlliance`: the 20.9 step, the A015/
  A111 events, 13.4.1/13.4.2 shifts, GW 29.3 entry — and **A92 Naval Arms
  Race**, whose event shift now uses the capped helper too
  (`allianceDeclarationGate.test.ts` pins the blocked fourth member).  The
  printed declaration exception is used only by 8.2's forced defender shift;
  the US and a unified Italy are exempt because they are not player powers.
- **8.2 declaration shift:** a declaration moves the defender away from the
  attacker; a both-neutral direction is the defender's choice, defaulted at the
  maneuver start if unanswered.  A unified Italy's random declaration shift and
  13.4.1/13.4.2 abandonment/Seeking Aid are modelled.  **Interpretation note:**
  the Aux Armes neutral-volunteer path (`limitedWar.ts#joinWarAsNeutral`)
  performs the same 8.2 shift and currently takes the deterministic
  Triple-Entente-first direction when both chits are neutral (the defender has
  no prompt on that one path); the declaration and 14.2 paths do prompt.
- **A015/A111** complete their printed sequence: legal adjacent initial shift,
  an impulse-start neutral lock scoped to this resolution, and the conditional
  post-resolution WTT increase (allied players > neutral players OR three
  players in an alliance; only +1, excluding Italy).  Tied decisions retain the
  event's original actor and inciting card, so WTT 5 opens the correct crisis.
  The one-d6-per-positive-marker rule also applies to Italy; Italian ties reroll.
- **8.3 / 16.2 harsh terms:** two actual treaty options against the losing
  primary shift both primaries away from each other at settlement completion.
  The both-neutral case rolls independently; the three-player cap still applies.
  Unused major-victory picks and ally-knockout terms do not count.  The saved
  interactive ledger and explicit settlement use the same idempotent resolver
  (`harshTerms.test.ts`), with bilingual public logs.

## 9–12 Cards and the action phase — **Implemented**

- **Card audit round 3 (2026-11-26).**  Four printed clauses the audit's
  earlier rounds left open, each with a test (`auditRound3.test.ts`, 12):
  - **A051 Polish Revolt:** the armies are placed **once**, in two spaces the
    victim controls that the **actor** picks (the print names no nationality
    for the spaces) — the old flow placed the auto-picked Polish spaces at
    victim selection *and again* at the victim's answer, doubling the armies
    and orphaning the first rebellion record; a rebellion record that has
    already lost its rebels is reset instead of overwritten.
  - **A049 South German Confederation:** "as long as Austria controls Bavaria,
    Austria is still treated as allied to the Bavaria minor power for the
    purpose of National Goals" — the NG metrics (`engine/victory.ts#
    ngMinorAlliesOf`) read the annexed space so AU's "Look to Vienna" keeps
    its pre-annexation count; nothing outside the NG metrics sees a synthetic
    alliance.
  - **A110 Extreme Militarism:** "If the Great War does not occur you receive
    -1 VP" — the charge is provisional (one flag entry per play) and
    `outbreakGreatWar` refunds every recorded play once the GW does occur.
  - **A105 Impulsive Ruler:** "MUST be played as a response card if the WTT
    increases" — `changeWtt` stamps `wttIncreasedTurn`, the mandatory-response
    card is admitted to the response window when that trigger stands
    (`responseTriggerBlock`, `responseCardEligibility`), the CP mode closes
    while it stands, and the response play keeps its printed shape (WTT +1,
    no CP, one extra card).  The same 9.1.3 timing interpretation as
    A44/A89/A109 applies: the holder answers at its impulse start.
- **Card audit round (2026-11-26, batch 2).** The printed clauses the engine
  paraphrased or auto-resolved are now literal, each with a test:
  - **A073 Economic Panic:** every uneliminated player is asked in print
    order; an empty hand is still asked and its "discard" converts to the
    printed -1 card marker at the player's own step (`cardsPartialFixes`).
  - **A020 Diplomatic Incident:** any allied minor is a candidate (the print
    names no region), and the removed alliance marker flips to its diplomacy
    side (12.9), so the former ally's diplomacy marker remains
    (`cardTargets`).
  - **A053 Powder Keg (errata):** the two rebel armies are placed by player
    choice in OT-controlled Balkan spaces, Istanbul barred, one space may take
    both (the errata drops the two-different-spaces clause); each chosen space
    takes its 0 WoI marker through the rebellion record.  The placement waits
    for the crisis roll (23.1) like the rest of the text (`crisisFlow`).
  - **A064 Secret Treaty / A065 Indian Ocean Arms Trade / A078 Crack Colonial
    Troops:** the printed "choose" clauses are player choices — every
    enemy-allied minor (4.2.1 cap bound), the pacification marker to reduce
    (still draws the printed card) or the rebel army to flip (the card's normal
    event, played from the hand), the colonial key to garrison (Russia: any
    controlled Asian space) — and the resolution wiring applies the flip, the
    reduction+draw and the elite colonial EF placement
    (`responseAlliance`, `nationalityIntegration`, `egyptKeyType`).
  - **Card 74 Berlin Conference (errata):** the seat order (active player,
    UK, FR, GE, unified Italy's ally) repeats round after round until every
    uncontrolled space on the Africa submap carries a player marker, not once
    through the queue.
  - **A099 Dreadnought** docks in a friendly European port of the player's
    choice; **A038 Great Game** charges one -1 card marker to the single
    marker holder (control outranks influence) before clearing the space;
    **A046 French Intervention** "(or moves an EF)" teleports the chosen EF.
  - **H-AU-7 Habsburg Dynasty** may remove an allied German minor's ally
    marker (the printed Special overrides 12.8) and pays the printed +1 card
    marker for two German allies; **H-AU-8 Kaiserreich** resolves the printed
    rights/citizenship halves, the citizenship attempt rolling 3+ with +1 per
    nationality already holding citizenship and the printed forgo-stability
    +2 DRM stage; the **Nationalist Uprising** victim chooses stability -1 or
    the random discard; **A087 Mahdist War** places the 0-value pacification
    default (reducing an existing marker by 1 instead) and charges the -1 card
    marker to the space's control-or-influence owner
    (`nonPlayerPlacementLimits`, `cardTargetChoices`, `cardEventDefects`).
  - **H-RU-10 God Save the Tsar, builds half:** "you can only gain 1 elite
    corps through this event" rides on the event's free-build grant wallet
    (`rules.ts#FreeCpGrant`, turn flag `godSaveTsarEc`): the first EC may be
    paid from the grant, a second is refused with its own log; recruitment and
    fort construction/upgrades spend from the grant wallet.  Both halves open
    as the printed player choice before the A093-gated stability roll
    (`flagEnforcement`, `turnDurationFlags`).
- **Data:** 100 action cards 13–112, 12 home cards, 10 Great War cards, 49
  National Goals (48 in the campaign). Action types: 57 event, 23 mandatory,
  12 response, 7 combat, 1 mandatory-response. Action CP: 24×1, 54×2, 17×3, 5×4.
- **Deck/prep:** printed decade build **58 / 11 / 10 / 8 / 13** for 1850s/1870s/
  1880s/1890s/1900s (cards 13–70 / 71–81 / 82–91 / 92–99 / 100–112), reshuffle,
  draw, optional random discard for +1 stability, initial deal. Campaign turn
  labels are the seven playbook values: turns 1–7 = 1850s, 1860s, 1870s, 1880s,
  1890s, 1900s, 1910s. The 1860s and 1910s are **empty label-only bands** — no action card is
  printed for either — so per-turn additions are 58/0/11/10/8/13/0 (turns 1–7;
  turns 2 and 7 add none) and no card was moved into either band. `prepBegin`
  calls
  `beginTurnDecade`, advances `G.decade`, and passes its `entering` list —
  already filtered against deck/discard/removed, hands, home slots, CP chains
  and the industry slot — to `prepareDeck`. `deck.ts` re-exports economy's
  canonical `decadeForTurn`, and `logText` localizes the 1860s/1910s labels.
  The first deal now uses the printed 10.2 `cardsToDraw` formula (industry
  cards, stability, flashpoints and characteristics), not a hard-coded table.
- **Diplomacy (11.0/11.1):** home-card selection, Metternich’s Legacy on turn 1,
  and the **negotiation table** — **implemented**. 11.0’s “players are allowed
  to show other players their action cards” is `showCard`/`hideCard`; a shown
  card is faceup to the whole table (or privately to one power) for the
  diplomacy phase that showed it, and never has a rules effect. 11.1’s card
  transfer is a **formal agreement, not a one-way gift**: `proposeDeal` takes
  counts only (a specific card can never be named), the other side
  `respondDeal`s or `counterDeal`s, and `settleDeals` performs the random draws
  in printed seat order when the diplomacy phase closes — so accepting a deal
  moves nothing by itself. Every draw excludes home cards and is announced in
  the public log (“the random card draw is done in full view of all players”).
  Unconfirmed offers lapse at the phase’s end rather than blocking it. The deal
  form is one-way in practice: a give/take switch plus a count dropdown, with
  the inactive direction zero. See [`NEGOTIATION.md`](NEGOTIATION.md). The
  **home-card choice** comes after the table in this implementation, and the
  order is enforced: every surviving seat presses `finishNegotiation`
  (`ie-finish-negotiation`) and `chooseHomeCard` refuses until
  `negotiationConcluded`; only then do the dock (`ie-open-home-card`) and the
  Deals page (`ie-deals-home-step`) offer the dialog. It closes without
  answering while the choice stays owed. It used to pop up as diplomacy opened
  and covered the negotiation table.
- **Bot box (9.2 / 34.3.4):** the printed 2×3 box under each action card’s CP
  value is transcribed card by card (`BOT_BOX` in `constant/cards.data.ts`,
  read onto `CardDef.botBox`). 32 action cards print a box; the rest print none
  or an all-blank grid, which read the same at the table. Cards 21 and 82 print
  no box at all, so no bot auto-plays them (`CORRECTIONS.md` §8). The Rule 34
  bot now honours B1 Priority 1 step 3 (`botBoxEvent`) and 34.3.4’s “always
  play the event” rule, gated by `eventPlayability` so a refused event is never
  re-sent. The card list’s Flags column and the vector card face both show the
  box.
- **Action:** CP/event play, mandatory handling, recruitment, fleet construction,
  naval movement, influence/diplomacy placement/removal, minor alliances, EF
  build/move, pacification, forts, industrialisation, CP chain, redeployment
  (12.15 in the action phase, 15.2.4 march / 15.2.5 rail in a war),
  declarations of war and land battles — **live**, with the simplifications
  below. **12.10 EF destination is enforced** from the March 2026 errata text
  (`efDestinationAllowed`: a friendly controlled/home space or the player's
  influence marker; no LoC, no path; naval boxes refused) by the move, the
  Rules 34 bot and the Orders panel. **12.1 forts are complete:** a new fort
  needs a European space you control or occupy with a land unit, its level is
  the CP spent (1 or 2), and a fort of your own upgrades one level for 1 CP and
  never past level 2 — all four rows share the move's gate, and 20.1 offers only
  your own forts to protect.
- **A16 Liberal Reforms** now applies its no-new-armies restriction to the
  minor-ally build gate as well as the player's own recruitment.
- **H-GE-2 German General Staff** offers the printed "take a response/combat
  card from the discard pile OR gain two elite corps" choice, with the ECs
  stacked on an army as 5.1.3 requires.
- **H-FR-6 Aux Armes** takes French Intervention or Papal Influence from the
  discard and allows that card to be played immediately, once, as printed.
- `minorAlliance` and event-driven `gainMinorAlliance` recompute the tracks at
  once, so 3.3.1's allied-minor naval units reach Power Projection immediately.
- **12.11 pacification is complete.** One shared gate
  (`engine/pacification.ts#pacificationProblem`) requires either the acting
  power's own influence marker (an uncontrolled space, which the success
  replaces with control) or its control marker (12.11.2's event marker in a
  player-controlled space), one of its land units in the space, no rebel army
  (12.12.1: "it must first be eliminated in a land battle before a pacification
  roll can be attempted") and the printed once-per-space, **per impulse** limit
  — the old `pacified_<space>` flag was permanent, so one failed roll locked a
  space for the rest of the match. A65's marker mode is the printed pre-roll
  window; its *rebel* half is the printed normal-event play ("play as a normal
  event to flip a rebel army from reduced to full strength"), resolved by
  `playCard(..., "event")` with no roll and no pacification preconditions, and
  it never touches a pacification marker.
  The marker lifecycle is reconciled at the impulse boundary
  (`rules.ts#reconcilePacificationMarkers`): a land unit entering an
  uncontrolled space places the printed 0 marker (2 in a naval base), and the
  marker goes when the last land unit leaves. A 0-value marker is a real marker:
  `SpaceState.pacificationMarker` records presence separately from the value, so
  a controlled space's 0 marker costs its key (`recomputeTracks`) and a
  controlled space with no marker has no "Pacify" action (`no-marker`).
  Controlled spaces keep their event markers, and their controller now clears
  them (12.11.2). The two special counters use their printed targets in
  `pacificationTarget`: Graveyard of Empires on 12+ and the Boers on 11+;
  success removes the counter.
- **15.2 / 27.5's action lists are enforced.** `engine/phaseActions.ts` is the
  single gate: 12.1's peacetime actions (recruit, fleet, refit, influence,
  diplomacy, minor alliance, break alliance, EF, pacification, fort,
  industrialisation, MPIT) are refused once a limited war's maneuver step or the
  Great War replaces the list, and the Orders panel disables the same rows with
  the printed reason. 33.3's Third Republic grant remains spendable on 12.7
  during the war, because that clause names the moment and the action itself.
- **13.4.4 Attacking China (errata):** a war of conquest on Qing China places
  the Qing army at full strength in the targeted key, and the aiding player
  gains a +1 card marker regardless of the outcome. 12.4's refit row is live as `refitNavalUnit`: 1 CP flips a reduced
  squadron/dreadnought in a friendly port, refuses naval boxes, enemy ports and
  a limited-war phase (15.2), and leaves the GW to its own 27.5.4
  `gwRefitFleet`. 12.4's placement rule is enforced before CP is spent: a new
  fleet goes only in a controlled **territorial** home key on the **main map**
  with a port, so a colonial home key on a submap (Canada, India, South Africa,
  Australia) is refused. The Orders panel mirrors both gates: a selected
  reduced fleet in a friendly port shows the 1-CP "Refit fleet" row, and the
  build rows are disabled with the main-map/territorial reason on colonial
  home ports.
- **Foreign-affairs markers (4.8 / 12.5.1–12.5.3 / 12.6 / 12.8 / 12.9):** one
  shared gate in `engine/foreignAffairs.ts`, read by both the moves and the
  Orders panel, so a row is never offered for a marker the engine refuses.
  - 12.5.3 diplomacy markers go **only** in minor power spaces: player spaces,
    the US (`the-south`) and a unified Italy (`IT`) are refused, per 4.6.2’s
    “the United States and a unified Italy are major powers.” Qing China’s
    spaces are barred outright; the South needs the American Civil War in
    effect; Japan takes none before Meiji Restoration (3.4.6); an independent
    India takes none at all (33.2.2). When a minor still holds its namesake
    space the marker must go there (Egypt → `egypt`, not Sinai).
  - Diplomacy needs **no LoC** — 5.6 lists one only for influence — which the
    engine used to demand anyway.
  - 12.5.1 influence needs an uncontrolled land space: naval boxes are refused,
    and the 12.5.2 African cap and LoC requirement remain. For this action only,
    the LoC may pass through spaces controlled by a minor power allied to the
    player (“players can trace LoCs through allied minor power spaces”);
    `hasLoc` gains an explicit `throughAlliedMinorSpaces` option so supply and
    every other LoC check keep the strict rule.
  - 12.8 allies only from your own diplomacy marker on the minor, one player per
    minor, and 4.2.1’s five-ally cap (counted per minor, not per space).
  - 12.6 removal is own markers only; the Berlin-Conference bar and the
    “another player’s unit present” bar are both printed against influence, so
    neither applies to removing a diplomacy marker.
  - 12.9 “flip any one ally marker … to its diplomacy side”: **any** player may
    do it, and the flipped marker keeps the ally’s owner (the engine used to
    hand it to whoever paid).
  - 12.9.1 Naval Supremacy: when the marker sits in a port space adjacent to a
    naval box where the acting player has **more** naval units than the player
    allied to the minor, the flip costs 3 CP instead of 4. `navalSupremacyPort`
    checks every box the port touches and requires a strict majority; a tie, a
    landlocked minor and an unallied minor all stay at the printed 4 CP. The
    Orders row quotes the cost it will actually charge.
- **Response cards:** live at the start of an action impulse, a limited-war
  maneuver impulse, the limited-war alliance step (A063/A064) and a Great War
  maneuver impulse. `responseWindowFor` requires the active power (every
  belligerent at the alliance step), no pending decision, no battle, and no
  CP/action spent in the current impulse (`actionCpSpentThisImpulse` /
  `warCpSpentThisImpulse` / `gwActionsThisImpulse`). `responseCardEligibility`
  enforces `warOnly`/`gwOnly` and the printed A063/A064 window restrictions;
  combat cards and GW-06 are rejected from this path and stay in the combat-card
  window. The board hides or disables the response control with the same gate.
  Each response's own printed trigger is checked too (`responseTriggerBlock`):
  A44/A89/A109 need France's/Russia's recorded stability (or lost-war) trigger;
  A67 (International Conference) is printed "Play when the WTT reaches 5", so
  both of its faces are gated on that trigger: as a response inside the open
  crisis decision (WTT 5) it adds its +2 DRM and keeps the roll open, and as a
  normal event in the holder's impulse at WTT 5 it decreases the WTT by 1 — the
  same `eventPlayability` predicate drives the tray and the move, so the event
  control is shown and refused with the printed reason below 5.  A crisis
  incited by A105 at WTT 5 is refused; A65 (Indian
  Ocean Arms Trade) is printed with two halves: its white marker box is offered
  by `pacify`'s pre-roll mode, and its grey box — "play as a normal event to
  flip a rebel army from reduced to full strength. Draw an additional card." —
  is an ordinary impulse event through `playCard(..., "event")`, refused with
  `no-reduced-rebel` when no rebel army is reduced. A066
  is a combat card, not a response card.
  A063's free-deploy and extra-reserve clauses are live through the
  deploy-reserves action (see §13–17).
- **Combat-card window:** appears after support declarations, attacker then
  defender, before dice; a post-dice window handles GW-05/GW-06. The card set is
  data-driven: all seven printed action combat cards plus GW-03–GW-06.
  A061 and A066 expose their printed modes.
- **A058 Siege Guns is live.** It is offered only against an enemy fort,
  reduces that fort by two levels before the dice (a level-2 fort is removed)
  and queues the printed end-of-battle draw. If the fort was the battle space’s
  only defender, the battle ends before dice and the attacker advances.
- **A059 Flank Attack is live.** Attacker-only; it puts one step loss on an
  enemy army in the main defense (never an EC/EF) before dice and queues the
  extra draw. If it removes the last step in the space the battle ends
  immediately as a battle-level **decisive victory**, not a war-level major
  victory, and `G.war.victor` is not set. The printed card says “major victory”;
  the official playbook correction is “decisive victory”.
- **A062 Miscommunication is live.** It opens an explicit choice of a space
  that cannot support, denies that space for the rest of the battle, strips any
  committed support from it on either side and recomputes the recorded BDRM
  totals; a decline reopens the choice. It also queues the extra draw.
- **Extra draws:** A058/A059/A062 queue `battle.extraDraws`; `finishBattle`
  draws them, including when the battle ended before dice.
- **GW-05 is live for both printed modes:** after dice the player chooses a
  side, that side rerolls one die, and the differential and CRT losses are
  recomputed; it is limited to one reroll per battle. At the start of a GW
  impulse its normal-event mode flips one facedown in-front combat card face up
  (once per impulse). GW-05 is now typed `response` and the event is consumed
  into `G.gw.discard`.
- **GW-03/GW-04 lifecycle is live:** after the battle the card is placed face
  down in front of the opponent and is never discarded or redealt; planning
  flips in-front cards face up, after which they are usable and public. A power
  may hold both cards. GW-05/GW-06 go to `G.gw.discard`, never the action
  discard.
- **Card-text specials are live:** A043 requires a German elite corps and may
  be played from the discard pile by discarding a hand card (without its
  extra draw); A061 is removed and replaced when drawn after Dreadnoughts; and
  GW-06 can be marked face up.
- **Saving a card (12.0):** implemented; UK may save two, others one.
- **Every card is a CP card (12.0/12.1):** response and combat cards are spent
  for their printed CP like any other card — only their *event* modes are
  window-bound (`playResponseCard` / the combat-card window). A mandatory event
  has no plain CP mode: playing it “for CP” resolves its printed event first and
  then grants its CP, so the move shares the event path and the event gates. The
  single printed CP restriction is A105 Impulsive Ruler (“may be played for CP
  if you have 3 or fewer cards in hand”), enforced by `cpPlayability` and
  reported as `impulsive-ruler-hand`. `cardAvailability` derives
  `cpAllowed`/`cpModeOk` from the same predicate, so the tray button and
  `playCard(id, "cp")` always agree; the bot's `isCpSpendable` no longer filters
  by card type and consults the predicate before naming a card. 9.1.5's
  compensation is live too: resolving A105 clears the mandatory CP, raises the
  WTT by 1 and draws a card (`impulsiveRuler`), while its CP mode resolves no
  event.
- **Free colonial CP (A088 / UK-3):** both cards' printed "free CP" grant is
  live. `rules.ts#spendColonialCp` drains `flags.freeColonialCp` before the
  ordinary wallet, `moves.ts#requireColonialCp` is the shared payer for the four
  printed colonial actions (naval movement, construct fleet, expeditionary force,
  pacification) and restores the grant when an action is refused, and the Orders
  panel enables those rows when the grant alone can pay.
- **CP chain (12.14):** **implemented.** `cpChain` moves up to two cards from
  hand into `PowerState.cpChain`; a chained mandatory event resolves immediately,
  controlled by the active player. On a future impulse the player must **play a
  card for CP** (`useCpChain(cardId)`, rendered as a card select plus the
  “Use CP chain” button); the card is discarded normally and its CP joins the
  chain's spendable amount, with the single action capped at 4 CP. The two
  chained cards do not include that funding card (errata), stay face-up while
  the phase runs and are discarded at action-phase end; they are not returned
  to hand and their CP does not carry over. `spendCpFor`/`requireColonialCp`
  mark the chain's one CP-funded action, so a second action cannot draw on the
  same chain. Chained cards cannot be used to industrialize.
- **Industrialisation:** card + end-phase roll (`d6 + CP + DRM` vs 5; RU/OT
  target 6), with `autoIndustry` carrying a failed roll into the next turn.
  The selected home card may be used as the industry card; it leaves the hand,
  clears the home selection and returns to the permanent home slot after the
  end-phase roll instead of being discarded. `resolveEnd` now uses
  `industryTarget`/`industryRollNeeded` and the auto-chit helper. A mandatory
  event (or the mandatory response) placed into the slot still triggers its
  event, with no CP granted (12.13 *Important*). **12.13.1 Ottoman
  Industrialization** is a separate path: the Ottomans cannot use their own
  cards at all (33.6 Europeanization, enforced by the move and shown in the
  tray), and only OT-11 Modernization puts a card into their slot. That card
  asks every other power in seat order whether it will gift a card (announcing
  its true CP); with at least one offer the Ottoman seat **must** accept one,
  the giver draws a replacement and the card becomes the industrialization
  card, while the auto chit survives the gift; a gifted mandatory event is
  conducted by the Ottoman player without its CP. Only a round with no offer at
  all lets the home card be spent for its printed 3 CP. **Implemented**: the
  printed sequence has no modifiers of its own, and each step has a live
  branch — `effects.ts#openModernizationStep` (offer round in seat order, “tell
  the OT player the CP value … they cannot lie”: the option label and
  `args.card` carry the true CP and only non-home cards are offerable),
  `resolveCardDecision` (mandatory gift → `industryCard` + the event is
  conducted for OT, giver draws a replacement, `modernizationNoOffer` when
  nobody offers, and the industry-slot-already-full path spends the home card
  for 3 CP), plus `economy.ts#industryTarget` / `industryRollNeeded` /
  `autoIndustrySuccess` for RU/OT’s printed 6 target. Pinned by
  `ottomanRecruitmentUi`, `cardAvailability` and `cardEventSettlement`.
  Berlin Conference’s 12.5.2 Africa influence limit and 12.6 removal exception
  are live.
- **Card targets:** explicit, validated choices now exist for Second Opium
  War, Rebellions in China, Berlin Conference (incl. 12.5.2/12.6), Urabi Revolt
  and Moroccan Crisis (printed card auctions), Naval Arms Race, High Seas Fleet,
  Empire of the Sun, The Balkan Wars (independence + Macedonia award),
  Submarines (blockade condition, ±2 DRM), Political Pressure, Exhaustion,
  Nicholas II and The Young Turks. Older explicit choices remain for Diplomatic
  Incident, Chinese Intervention, Decline of the Qing, The Great Game, French
  Intervention, Loose Grip, Nationalist Uprising and Mahdist War; Quagmire and
  Divide and Conquer also prompt; A13/A14 now require a player-controlled,
  not-yet-marked space as printed. A025 now asks which space receives the +2 and
  resolves the printed two-dice pacification roll (including the errata's
  Egyptian special); A037 follows the five spaces' normal placement
  restrictions and makes its printed pacification roll. A097 now chooses which
  0 WoI marker to flip and runs 20.8's displacement/stability independence
  sequence. The cards whose printed “OR” used to resolve by
  a deterministic default (A045 A048 A051 A052 A068 A073 A107 A109, GW-01 and
  AU-7) now open real player choices; A073 and A107 run a per-player sequential
  chain. A039 offers the UK its printed 3/4-CP discard-to-ignore window, A069’s
  removal is conditional on the campaign turn (`removeFromTurn`), A072 places the
  naval squadron, and A099 grants its first-card-of-the-turn dreadnought.
  Urabi’s Egypt colonial-home key type switches
  for a UK/FR winner (with a legacy-save fallback), Loose Grip applies every
  named Ottoman space, and auction cards are publicly revealed; see
  [`CARD_EVENTS.md`](CARD_EVENTS.md) for the card-by-card record — the
  previously recorded defects (the four stability gains applied twice and the
  printed “OR” cards that auto-resolved) are closed there with per-clause
  regressions — and `IMPLEMENTATION_STATUS.md` for the current per-card
  boundaries.

- **Audited 2026-11-23 (second pass, still Partial).**  Four printed clauses
  were closed: 15.2/27.5's “cannot recruit in wartime” now gates `recruit`
  through the shared phase helper; 12.16's same-space battle against rebels is
  legal; 12.17.1's “never declare war on the US or the CSA” is enforced in
  both the panel list and `declareWar`; 12.3's errata requires a peacetime
  landing to end in a **controlled** port.  Pinned by `auditFixes.test.ts` (8).
  Follow-up closures: **10.3's marker expiry**, **10.4's UK India flip**,
  **12.2's EC LoC**, **12.6's influence-only bar** and **12.17's all-card CP**
  (`cardsPartialFixes.test.ts`, 7).  Final follow-up closures: **9.1.4's
  discarded-mandatory trigger**, **12.8's generic minor EC** and **12.15's
  Special Redeployment** (`cardsPartialFixes.test.ts`, 10 total).  The section
  is Implemented; the only remaining notes are the 9.1.3 response-window timing
  and 12.14 chain-action granularity interpretations, not unwired rules.

## Information security (playerView)

- `game.ts#playerView` calls `engine/privacy.ts#redactForView`; secret moves are
  `redact: true`. Framework undo is disabled (`disableUndo: true`). **Implemented.**
- The local hotseat and solo shells add a one-step undo through
  `engine/undo.ts` (`withUndo`); the online definition is untouched. The
  pre-move snapshot lives in the `ieUndo` plugin's state, never in `G`, so
  `redactForView` cannot leak it; every client's filtered plugin data is only
  `{available: boolean}`, true for the seat that owns the point. The undo
  restores `G`, the core ctx (phase, turn, active players) and the PRNG, and
  skips bot seats' moves, so a solo undo rewinds past the bots' reply.
- Each seat sees only its own hand, goals, goal deck, GW card and per-power
  flags. Opponents’ private zones are emptied and replaced by `handCounts` /
  `goalCounts`; deck, discard and removed order become public counts.
- Active and suspended pending decisions (`pending`, `pendingStack`) expose
  options, context and prompt arguments only to the deciding seat. The inciting
  card fields at the top level and in `flags` are hidden from non-owners.
- Log arguments naming a card (`card`, `incitingCard`) are masked for
  non-owners **unless the printed rules play that card in the open**:
  - 12.0/12.1 — any `cardPlayed` line names the card to every seat: an event is
    announced and its text followed in the open, and a card spent for CP is
    played openly as well (the log never says “played a hidden card for CP”).
    Only the card identity is public; the discard order and hand stay redacted.
  - 9.1.2/9.1.3 and 27.2 — response, combat and Great War cards are played
    openly; `responsePlayed`/`combatCardPlayed` are public, and so is
    `gwCardPlayed` (27.1/27.2: the seat's GW card — hidden in `gwCard` until
    then — is played faceup from its own slot, so the play is the reveal).
  - 12.13/12.14 — industrialization cards and CP-chain cards are placed faceup;
    `industrializeCard` and `cpChained` are public. (A 11.1 card gift is a random
    draw, so `cardGiven` stays masked like any other random discard: the
    recipient learns the card from their own hand, not from the public log.)
  - 26.1 — GW combat cards are public information even while facedown;
    `gwCombatCardFaceup`/`gwCombatCardFlipped` are public.
  - the notes a resolving card emits about itself (`noLegalTarget`,
    `unhandledSpecial`, `gwTurnZero`) name the same played card, as does
    `incitingCard` (that card is resolving, so it was announced); a removal or WTT
    maximum about a card already played this turn stays readable. Without this
    the public log said “played a hidden card as an event”, contradicting the
    table.
  - Everything else keeps the mask: a card saved for the next turn, discarded at
    random, drawn and removed (Ironclads after Dreadnoughts) or refused for play
    was never revealed.
- Public log entries are otherwise unchanged. Face-up Great War combat cards
  are exposed through `faceupCombat`; the identities of in-front GW combat cards
  (`G.gw.combatCardsInFront`) are public even while facedown.
- Spectators (`playerID === null`) see no private zones or decision details.
- **Caveat:** per-power flags are split by an explicit `PUBLIC_POWER_FLAGS`
  allowlist (power projection, professional army, rapid mobilization, reserve
  bonus, naval limit/discount, etc.) rather than a full public/private field
  split. A future flag must be added to the allowlist to be visible; secret flags
  and auction bids stay hidden.

## 13–17 Limited war — **Implemented**

- **A081 Conquest of Central Asia, the permanent clauses (2026-11-26).**
  `russianAsiaReserve` was written at the card and read nowhere.  Now:
  **17.0's demobilization** leaves one Russian reserve army standing in Asia
  (`limitedWar.ts#returnReserveArmies` skips it, so the war report lists only
  what actually went back to the box), and the **peacetime 20.5 step** first
  eliminates any Russian reserve army standing off-Asia ("it is eliminated if
  during peacetime it is not on the Asia submap" — a live war or the GW keeps
  the normal reserve rules).  The card's own placement stands in Central
  Asia, a main-map space, so "the Asia submap" is read as the Asian part of
  the map (`region: "asia"`) — the panel reading would eliminate the very
  army the card places; recorded as an interpretation note.  The printed
  "does not count against peacetime manpower" already rides on the reserve
  kind being outside 20.5's standing-army count.  Coverage:
  `auditRound3.test.ts`.
- Declaration validation (aim and objectives checked before CP is spent), war
  aim, one or two objectives controlled by the defender, CP war budget (card CP
  + industry), **13.7's one defender card played into that budget**, ally calls,
  initiative, march/rail/naval/land-battle/deploy/reserves actions, surrender
  move, victory classification, interactive treaty chooser, truce length and
  demobilisation — **live**; the residual items are the printed-choice
  fallbacks under **Fallbacks and interpretation notes** below.
- **Step ownership (4.4):** the aim and maneuver start belong to the attacker,
  a maneuver impulse to exactly one belligerent (`holdsWarImpulse`), and the war
  settles at 15.0's all-passed boundary.  The panel and the moves read the same
  helper, so dispatch widening (`{all: "play"}`, needed for the defender's 13.7
  and 15.5 answers) no longer lets an arbitrary seat act out of turn.
- **Live details:**
  - `declareWar` uses `validateWarAim`; conquest applies the WTT/stability
    penalty; the attacker’s starting control is snapshotted for defensive
    victory.  4.9.3's "player actions" half of the WTT trigger is live too: when
    the 13.3 penalty lands on 5 the declaration opens the Crisis Table roll
    itself (`openCrisisDecision` with no inciting card, so the roll answers the
    fallback row).  12.17.1 still forbids a fresh declaration at WTT 3+, so the
    reachable case is a declaration validated below the gate that finalizes
    after the tension rose while its 13.4.2/33.3 decision was open; the war is
    created first, so the roll never suspends the declaration
    (`conquestCrisis.test.ts`).
  - `startWarManeuver` computes `war.initiative` from card CP, GE’s
    Bewegungskrieg tie-break, industry and a deterministic seat-order fallback.
    A063 Rapid Mobilization then moves the belligerent that played it to the
    front of the maneuver order.
  - `deployReserves` implements 15.2.3: one CP, reserve armies equal to half
    industry (rounded up, minimum 1, maximum 3), a controlled or occupied
    main-map space with a land-only LoC, and no attack/support/move in the
    placement impulse. A063 makes the first deploy free and adds one reserve
    army per deploy (still capped at three).
  - **15.2.4 / 15.2.5 land movement is live** (`engine/wartimeMovement.ts`):
    a march is one space, or two over clear connections, and stops at an enemy
    land unit, an enemy fort or neutral territory (an enemy space with no enemy
    land unit/fort may be passed through); a rail move traces an unlimited
    friendly-only land path and spends one slot of the half-industry allowance
    (`ceil(industry / 2)`, minimum 1) per army. `redeploy` routes wartime land
    moves through the planner, logs `wartimeMoveRejected` with the printed
    reason, and `components/legalTargets.ts` draws the rings from the same
    planner. Peacetime keeps the 12.15 unlimited redeployment. **19.11** is
    attached to this path: a march/rail that displaces enemy ships resolves
    its interception window and naval battle when the action closes
    (`combat.ts#resolveDeferredNavalWork`, drained from `resolvePending`/
    `declinePending`).
  - `war.treaties` is populated by the treaty chooser. Realignment with more than
    one legal minor opens a follow-up `treatySpace` decision with
    `context.kind = "minor"`; exactly one legal minor applies the validated
    default, and the GE-unification group special still applies.
  - `resolveWar` classifies major/normal/defensive/negotiated/white peace and
    ally knockout, opens a `treatyOption` pending for the winner when legal
    options exist, and demobilises after the chooser (or “Finish treaties”).
  - Demobilisation returns reserve armies, records the war in `G.wars`, clears
    `G.war` and hands the action phase to the winning side.
  - `resolveEnd` counts truces down at the end of each turn.
- **Live additions:** ally calls are consented (private accept/refuse for the
  called ally; 14.0 refusal penalties, truce exemption, no second call);
  multi-ally treaty allocation and ally-knockout target choosers are live
  (territorial cession/reparations may go to allies; realignment/colonial cession
  stay primary-only); demobilisation free actions are prompted per entitled
  power (winning side first, free land redeploy/naval move, done/decline,
  archived on the war); truces block declarations and allied calls.
- **Fallbacks and interpretation notes:**
  - 13.5’s “war on a minor with a player ally counts as declaring war on that
    player” is live through the minor-war path; treaty beneficiaries are player
    powers and independent minors (colonial cessions included), not arbitrary
    neutral minors; the both-sides-knockout
    white-peace order is negotiated (proposal/response/counter with an
    initiative fallback); a treaty decline can skip outstanding optional picks.
  - The final initiative tie-break is a die roll-off (`initiativeRollOff`,
    rerolling ties).
  - **16.2.4/16.2.5 follow-up:** righteous defense honors the defending major
    victory's occupation exemption and returns homes to their actual allied
    owner, while keeping LoC and knockout-target checks. Colonial cession uses
    the losing power's owned-land connection to its capital (3.2.1), including
    AU/RU/OT overseas keys and keys without a printed track type. Space-choice
    continuations preserve beneficiary and knockout target; event-granted home
    status and stale-choice validation are covered in `treatyTerritoryRules`.
  - **Living Rules v1.1 16.2.4:** acquisition now validates the post-cession
    peacetime LoC. The separate home-return option restores the actual owner
    without an occupation/LoC requirement. Minority liberation is an explicit
    space/nationality choice: occupied target, independent control and immediate
    defensive alliance, with AU citizenship, ally cap, permanent-minor and
    knockout-target guards. Dynamic independent homes survive reconquest and
    participate in supply, subsequent declarations and realignment. See
    `righteousDefenseV11.test.ts` and the real treaty-panel rendering regression.
  - **15.5 surrender:** an attacking primary's offer opens a defending-primary
    accept/refuse decision. Refusal preserves the current impulse; acceptance
    records the major result for `resolveWar`'s classification/treaty step.
    Defender surrender remains immediate (including 13.6), and a lone minor
    never owns a player prompt. The shared UI/engine boundary check, saved
    continuation and private options are covered by `surrenderConsent.test.ts`.

- **Audited 2026-11-23 (second pass, still Partial).**  The 13.4.3 errata cell
  (Denmark's 3rd Choice is Austria) and 13.4.4's “place the Qing army in the
  **targeted key**” are applied; `seekingAid.test.ts` and
  `rulesCompletion.test.ts` pin them; **17.0's errata displacement** is live
  (`demobErrta.test.ts`).  **15.5's capital-capture end**, **16.1.3(2)'s
  blockade defensive victory** (`warEndingRules.test.ts`, 3), **13.4.5's
  Bismarck auto-alliance errata** (completed 2026-11-24 with the printed
  Denmark/Hanover example, the UI second-target row and the five-ally-cap
  guard: `bismarckWar.test.ts`, `declarationTargets.test.ts`,
  `components/warDeclarationPanel.test.tsx`) and **16.2's
  one-option-per-non-primary player cap** (`treatyAllocation.test.ts`) are now
  live, and **15.0's pass rule** now refuses a wartime pass while the seat still
  holds more than 2 budget and has not acted (handing over after acting stays
  legal); the bot spends the budget on a reserve deploy or a legal march/rail
  (`warPassRule.test.ts`).  Closed 2026-11-24: 13.2.1 Italian unification
  wars, 13.4.4's aider card marker, 15.2.2 limited-war joint naval operations
  and 16.1.4/16.1.5 negotiated/white peace (`italianUnificationWar.test.ts`,
  `jointNaval.test.ts`, `warPeaceAgreement.test.ts`).  Closed 2026-11-24:
  unified Italy in a limited war — 14.0's join-at-discretion, 15.4.1's separate
  two-CP Italian impulse and 15.6's Rome knockout (`italyLimitedWar.test.ts`,
  6; `italyMilitary.test.ts`).  The 2026-11-24 refinements above replace the
  former automatic Rome cession with the full 16.1.6 chooser and split the
  joint naval move at 19.1 transit boxes.  **§13–17 is Implemented.**

## 18–19 Combat

- Land combat: CRT, BDRM, support (full/half, two spaces, capped at two spaces
  per side with no duplicate), elite units, losses (18.6 main-force first, then
  supporting armies), EC/EF elimination, retreat, advance, forts, trench
  modifiers, machine guns, hydraulic recoil, stability DRMs,
  A043/A058/A059/A062 specials with end-of-battle draws, the GW-05 reroll,
  the GW-03/04 face-down lifecycle,
  18.8 decisive-battle follow-ups (another land battle or one free space, once
  per impulse) and minor-defender windows/support halving —
  **implemented** in `engine/combat.ts`; the only residual limits are the
  interpretation notes listed below.
- **18.5 Machine Guns / Hydraulic Recoil:** machine guns floor land-battle dice
  at 3 for non-rebel units only (`combat.ts#machineGunsApplies` refuses naval
  battles and any side fighting or fielding a rebel army); hydraulic recoil
  applies the CRT's `**` row (both sides +1 loss, mandatory) and `*` row (the
  victor chooses, via the `hydraulicRecoil` pending). Both are permanent once the
  card is played. A078's elite combat bonus is now live too: the controlling
  player commits an elite corps / elite colonial EF / Zouave for +1 after the
  combat-card windows (`combatElite`), and the counter is destroyed after a
  non-rebel battle (`engine/eliteBonus.ts`). The addendum is printed on the
  sub-rule, so an ordinary EC keeps its counter until A080 Machine Guns or A091
  Hydraulic Recoil is in effect, while an elite colonial EF and the Zouave
  (5.1.6) always carry the clause. Building on 18.6.2/18.6.3, ECs never take
  step losses, an eliminated army takes an attached EC (and, except for the
  elite colonial EF/Zouave exception, an attached EF) with it, and an army can
  only be targeted while one is present. The elite bonus is a pre-war rule, so
  it is not offered once the GW is active.
- **12.16 land-battle legality:** outside wartime only rebel armies are legal
  targets; in a war the defender must be an enemy player or a non-player power
  that the declaration actually made a belligerent (13.4's declared minor, an
  enemy-controlled minor, or one allied to the enemy). `beginLandBattle` and
  the board's target ring share `rules.ts#legalLandBattleTarget`.
- Minor-defender support (18.3.2): a controlling player gets the defender
  support and combat-card windows; an independent minor (no player controller)
  auto-commits its legal support and skips the defender window. The defending
  minor’s own armies are full FP; the controller’s and other minors’ armies are
  halved. Both sides are capped at two supporting spaces with no duplicates.
- Naval combat: naval dice, dreadnought/squadron FP, a defending fort's FP,
  mines in a defended port and the combat-card window — **implemented**. Mines
  are deferred until after the pre-dice card window, so A061/A066 can cancel
  them (`navalPortContinuation`, `portMinesAll`). 19.7–19.9
  retreat/occupation/port-fort handling, GW-06's naval no-retreat and **19.11
  displaced naval units** are live.
- **19.11 displaced naval units during wartime:** when a land move enters an
  enemy port holding enemy ships, `combat.ts#queuePortNavalDisplacements`
  displaces them to an adjacent naval box immediately (so the 15.3 occupation
  and the rest of the action proceed), then parks one
  `G.flags.portDisplacementQueue` entry per displaced fleet
  (`combat.ts#parsePortDisplacementQueue` / `setPortDisplacementQueue` /
  `portDisplacementQueuePending`). `resolveDeferredNavalWork` runs at action
  close (`moves.ts#moveOneWartimeLandUnit` / `redeploy` / `resolvePending` /
  `declinePending`, `greatWarFlow.ts#performGwManeuver` march/rail exits): it
  opens the 19.1 interception window first
  (`combat.ts#openNavalInterceptionWindow` with `{displaced, port}`), then
  fights the battle with the displaced ships as `attackerUnits` and **no**
  19.2 avoidance step, as printed. It drains one entry at a time and falls back
  to the 15.1 `navalStartQueue`. Pinned by `displacedNavalUnits.test.ts`.
- **Live additions:** 28.1 trenches (terrain at GW turn 1 on every printed key,
  attack restrictions, extra attacker loss, support halving, trench-battle
  markers/lifecycle), 19.10 amphibious assault, 19.1 naval interception, 19.2
  naval avoidance (defender destination choice, printed DRMs, split-port
  fallback, failure −1), 28.1.2 intra-space trench battles and the adjacent
  attack prohibition, 28.1.5 first-space restriction, movement-end stacking/port
  capacity for redeploy/GW march/rail/navalMove/free demobilisation, and
  minor-owned broken-LoC penalties; 5.5.3 overstacking and 5.6.2 broken-LoC
  penalties are applied at impulse start.
- **Remaining interpretation notes (not missing features):**
  - 19.5’s non-port DRM entries (stability, reduced-only, manpower exhausted)
    are applied in `beginNavalBattle`; 19.4/19.6 dreadnought-majority losses are
    enforced by `recordDreadnoughtRequirement`/`withDreadnoughtPriority`.
    19.1’s interception is destination-contact for ordinary moves and opens for
    12.3 transports at their first transit box (`firstTransitInterceptHop`).
    19.11’s interception window is the same 19.1 window, opened after the
    action closes rather than mid-move, as 19.11 explicitly orders.
  - 19.1 keeps the interrupted movement for ships left at sea after a partial
    19.8 port move (only a whole-force move consumes it), and since the March
    2026 errata only after a **decisive** victory (errata 19.1/19.8; a plain win
    ends the move); the 19.4 mine-retreat choice is unconditional and a force
    that cannot retreat is eliminated by 19.7; defenders cannot retreat into the
    box the attacker came from.
  - Split retreats enumerate completely up to 512 assignments; 19.8 enumerates
    every legal port split up to 512 list options and uses a complete per-unit
    chooser above that. Interception battles cannot be avoided (19.2), and an
    unescorted transport caught alone is not given 19.6.1(2) elimination — it
    has no attacking ships, so no battle opens.
  - 19.5 correctly provides no adjacent support in naval battles; only naval
    units and a defending fort add FP. The 19.7–19.9 retreat, occupation and
    port-fort rules are live.

## 20 End phase — **Implemented**

- **A026 Chinese Intervention, the printed 20.12 deadline (2026-11-26).**
  "If the Qing army is not eliminated by the end of the turn remove the Qing
  army and the control marker from the space. If the control marker is removed
  the owning player must either decrease stability by 1 or gain a -1 card
  marker."  The scan (`moves.ts#resolveQingInterventionDeadline`) now runs at
  the top of the 20.12 step while `G.turn` is still the play turn: a surviving
  Qing army loses its unit and rebellion and the space its control marker, the
  expiry is logged (`qingInterventionExpired`), and the owner's choice opens as
  the new `qingPenalty` end-phase pending routed through
  `resolvePending`/`declinePending` — declining takes the printed stability
  default, so an unattended end phase cannot stall, and resuming the suspended
  20.12 step advances the turn exactly once.  Coverage:
  `a26QingIntervention.test.ts` (4).
- The live end phase (`beginEndPhase`, with `resolveEnd` as the deterministic
  one-shot driver) walks `engine/economy.ts#endPhaseOrder()` and suspends on
  decisions where the print offers a choice: **20.1** one army step or
  protection for one own level 1–2 fort per player in seat order; **20.2** fort
  decay (maintained forts and the Indian fort exempt); **20.3** non-player
  build box (Poland 2; Italy through the shared 22.4 rebuild plan); **20.4**
  naval return, including the owner-chosen nearest port when several tie;
  **20.5** owner-chosen trimming of standing armies over the final manpower;
  **20.6** industrialisation; **20.7** truces; **20.8** WoI
  progress/independence with the printed displacement, −1 stability and 0→+1
  flip; **20.9** alliance resolution with a player choice on a tied roll;
  20.10 WTT −1; 20.11 NG draw (turns 1/3/5) with the printed choice of which
  Goal to return when the player would hold a fourth; 20.12 turn/decade
  advance and the turn-7 finish.  `endPhaseTurn` keeps the first drawn Goal
  only when the NG choice itself is still undecided.
- **Audited 2026-11-23 against printed pp. 41–42 and the March 2026 errata.**
  The step numbering, the 12.12 obsolescence/maintain-one-fort sentence, the
  20.3 build-box rules (one army step, Poland exception, name-space placement,
  minors not in the box) and the 20.4 “nearest friendly port, adjacent if
  possible, influence ports allowed, eliminate with no port” wording are all
  matched.  Remaining items are **interpretation notes, not gaps**: 20.1’s
  “skip” is offered only when no benefit exists (the printed benefit is
  mandatory); 20.1 protects only the player’s own forts; 20.3’s Italy
  `heldBack` counters are the 22.2/22.3.1/4.2 counter ceiling; 20.4 leaves a
  ship at sea when every legal port is full (the print is silent); 20.4 treats
  a friendly-controlled port with enemy units in it as not friendly; 20.11’s
  keep-one defaults to the first drawn Goal if the turn ends undecided.
  Pinned by `endPhaseSteps`, `endPhaseResiduals`, `navalEndReturn`,
  `manpowerTrackChoice`, `ngDrawShuffle`, `ngLimit`, `italianRebuild`,
  `minorBuildIndependence`, `industryCeilings`, `economyIntegration`,
  `polishLimits` and `components/phaseSteps` (175 tests across 16 suites).

## 21–23 Rebels, Italy/Poland, crisis

- **A051 Polish Revolt placement (2026-11-26, round 3).**  The revolt's armies
  are placed once, by the actor, in two spaces the victim controls — the
  old flow placed twice (once at victim selection, again at the victim's
  answer), could hand a card-holding victim four Polish armies from the
  printed two, and restricted the targets to Polish-nationality spaces the
  print does not name.  A rebellion record that has already lost its rebels
  is reset rather than orphaned.  Coverage: `auditRound3.test.ts`.
- **Rebels in wars of liberation (13.1.1 / 21.2 / 21.4, 2026-11-26).**  Three
  printed clauses the engine used to miss, fixed together:
  - 21.4's first-strike rule — a space holding rebel armies *and* units of
    enemy powers was resolved with the rebels defending inside the same
    battle.  `combat.ts#landBattleForces` now strips the rebels from the
    defence force whenever an enemy-power unit defends too; the attacker may
    turn on them on a later impulse (or from a decisive battle), and a
    rebel-only space remains the legal rebel battle of 12.16.
  - 13.1.1's friendly rebels — rebels standing in a liberation war's targeted
    spaces are friendly to the attacking side (`rules.ts#hostileOwner` gains
    the space-aware liberation check; `legalLandBattleTarget` follows), so the
    attacker can no longer be forced to fight the very rebels the aim
    liberates.  The defender still fights them, and rebels outside the
    objectives stay hostile to everyone.
  - 21.2's occupation-for-the-attacker — a solely-rebel objective counts as
    held by the attacking side (`limitedWar.ts#spaceHeldBySide`), which is what
    makes a liberation war winnable without garrisoning; `rules.ts`
    `locFriendlySpace` supplies a stack standing in such a space, and
    `recordOccupation` marks the side's own occupation beside friendly rebels
    (21.4's occupation exception) while hostile rebels keep blocking both.
  Coverage: `liberationRebels.test.ts` (9).

- Rebels, per-space WoI state, control denial and rebel armies — **implemented**
  as state plus card/GW events.  21.1's key penalty is applied in
  `recomputeTracks` whenever a space actually contains a rebel army, and 21.0's
  rule — eliminating a rebel under a WoI marker removes the marker and restores
  the key — is handled by `removeUnit`.
- Italy: Italian Minor Power Table, unification roll, Kingdom of Italy table and
  Italian units — **implemented** (`engine/greatWar.ts#italyTable`):
  - 22.1 A Lost Dream (≤0) removes IE-A030; 22.1.1 Uprising unifies immediately
    when no Italian space is player-controlled, else places the Italian Rebels;
    22.1.2 Petition removes an allied Italian minor's marker and sets the
    permanent `italyPetition` +1 (`placeItalianUnificationCardMarker` /
    `applyItalianPetition`, interactive chooser when several qualify); 22.1.3
    Internal Italian War goes through the 4.2 pool
    (`applyInternalItalianWar`, prompts for the minor when both are legal);
    22.1.4 Nationalist Wave takes the two named uncontrolled keys then rolls;
    22.1.5 `italianUnificationRoll` applies the printed DRMs (+2 if no player
    controls an Italian space, +1 per space held by the strongest Italian minor,
    plus the unification-box +1 card marker from 22.1.2). The book's "+1 per
    **key** controlled by the minor with the most keys" is counted over the
    Italian spaces; every one of them is a key except Rome, which is the Papal
    States capital, so the two counts agree in practice. The table's "-2 for the
    player who dominates the Italy flashpoint" DRM is applied too.
  - 22.2 `unifyItaly` flips the marker, converts uncontrolled Italian spaces
    (Rome included) to `IT`, strips influence/ally markers, removes the Italian
    minor units, grants three standing armies + one squadron, and runs the 22.4
    redeployment.
  - 22.3.1 the Kingdom table is live for 1–2 (2 neutral MPIT), 3–4 (control
    marker on an uncontrolled naval base, optional prompt), 5–6
    (`grantItalianReinforcement`: one reserve army + one naval unit), 7+
    (`resolveItalyOttomanWar` with the printed +1/−1/`−2 if OT army in Africa`
    DRMs, ≥4 to win, Tunisia/Libya choice, `Do not increase the WTT`, and the
    “treat this result as a 5” fallback when OT holds none of the targets or a
    truce is up). **22.3.1's allied clause** shifts Italy's chit straight to the
    neutral box and ends the procedure
    (`setItalyAllianceBox` / `italyAlliedToOttomans`).
  - 22.4 `greatWarFlow.ts#redeployItaly` uses
    `rules.ts#italianRedeployPlan` / `italianArmyDeploySpaces` /
    `italianNavalDeploySpace`: Rome first, then up to two frontier spaces
    adjacent to player control, then the remaining Italian spaces; the squadron
    goes to Naples, or Piedmont when Naples is not Italian. The same plan drives
    the 20.3 rebuild, so the two paths cannot drift. Counter ceilings:
    `ITALIAN_ARMY_COUNTER_MAX` = 5, `ITALIAN_EXTRA_NAVAL_MAX` = 2, and the 4.2
    `IT` rows.
  - **22.4's lone-defender clauses are live** through `engine/italyMilitary.ts`,
    called from `moves.ts#startWarManeuver`:
    `displaceItalyForLoneDefense` moves every non-Rome standing army onto the declared war goals (one per goal, stacking-respecting) when Italy defends alone; `deployItalianReserveForGoal` deploys the Italian reserve army to the threatened goal first (defend), else the first goal with room (support); `italyWartimeCommander` returns the allied player earliest in the war's initiative order (falling back to Italy's sovereign `IT`), and `greatWarFlow.ts#italyCommander` uses the same helper outside the GW. **“Treat Italy as 1 industry”** is applied to deploy reserves (`limitedWar.ts#deployReserveLimit`) and rail (`wartimeMovement.ts#railAllowance`/`planRail`). `italianRedeployPlan`'s naval order is exactly the printed one: Naples when Italian, otherwise Piedmont — there is no third port in the printed rule.
  - Tests: `italianMilitary` (5), plus `italianInternalWar`, `gwRuleGaps`,
    `italianRebuild`, `greatWarIntegration`, `italyRandomShift` and
    `italyRomeRedeploy`.
- Poland (22.5): the printed special rules are a live model in
  `engine/poland.ts` — `POLISH_STANDING_COUNTERS` = 3 and
  `POLISH_RESERVE_ARMY_COUNT` = 2, `polishArmyCap` (controlled Polish spaces
  +1), `polishArmyTotal` / `polishMapArmyCap` (the 4th/5th armies are reserves
  that sit in the holding box in peacetime), `polishReserveIds` /
  `polishReserveDeployer` (one extra reserve army on a wartime deploy-reserves
  action), `polishRecruitDecision` (the +1 key build limit), the 20.3
  two-step rebuild for an independent Poland, and the TSRR interaction.
  Wired through `moves.ts#polishRecruit` / `deployPolishReserve`, the end-phase
  induction and `registerPolishIndependence`; pinned by `polishLimits`,
  `polishRecruitment`, `polishCap`, `foreignAffairs`, `ottomanRecruitmentUi`,
  `pacificationAndDecline` and `fortConstruction`. **Implemented** — printed
  22.5 says Poland “follows all normal minor power rules” plus three special
  ones, so the minor-power ally/controller machinery is the correct driver
  rather than a fallback.
- Crisis: **the printed 23.0–23.5 table is implemented** (`engine/crisisTable.ts`
  + live `crisisRoll`): every row/column, the Balkan States table, the `*`/`**`/
  `†`/`>6` footnotes, 23.3 special results, 23.4 impossible results, 23.5
  neutral joins with the three-player limit, conference once/reroll and the real
  blamed incident driving 25.3 Italy. A067’s +2 DRM is live. **Remaining:**
  minor powers drawn into the GW are ally markers (no minor-belligerent list);
  Powder Keg/Balkan Wars apply their whole handler before the crisis opens; some
  rows are reachable only when the inciting card actually raises the WTT.

## 24–32 The Great War — **Implemented**

- Outbreak via crisis roll; discard action/home cards; form alliances; score
  National Goals; national will; build the alternating order with a bonus slot;
  deal GW cards; budgets; planning → maneuver → winter; blockade; colonial war;
  neutral entry; turn-5 limit; elimination and victory — **live**; the
  printed-choice defaults that remain are under **Fallbacks and interpretation
  notes** below.
- **Live flow (`engine/greatWarFlow.ts`, wired):**
  - `beginGwTurn` reshuffles the GW discard pile into the GW deck (26.0),
    deals/refreshes GW cards, marks combat cards face-up, resets
    budgets (`max(2, industry)`, plus FR Second Empire +1) and planning flags.
  - `startGwManeuver`/`advanceGwImpulse` run the order. `"bonus"` slots open
    an alliance member/pass choice, and the last ordinary pass still processes
    bonus and US/Italian slots later in the initiative track. Outbreak slots
    alternate and fill missing player positions; 30.1 permits multiple markers
    for one alliance and removes all markers if both alliances would hold them.
  - `performGwManeuver` validates deploy, draft, refit, march, rail, naval,
    joint naval and land battle, each costing one GW budget.
  - **27.1–27.3:** `engine/gwImpulse.ts` shares the one-budget-action allowance
    with all live maneuvers, transport, cards, controls and the bot. A card funds
    an immediate distinct non-land-battle action; GE's free deploy is separate.
    Finishing an action is distinct from passing an unused ≤2-budget impulse.
    Exhaustion resolves its event and bonus and activates only at impulse end.
  - **27.7 / 27.4:** actions clear the consecutive-pass history. Turn-end checks
    reject premature winter; neutral players then get event-only impulses in
    normal seat order, with serializable continuation.
  - **27.5.1 / 27.5.3 / 27.5.4:** refit requires LoC, fleet refit requires a
    friendly port, and the live 1-CP EC move attaches to a supplied friendly
    army. Fleet-refit/EC moves have board controls and share the action allowance.
  - Planning player CP transfer (`gwTransferBudget`) is allied-only, exactly
    one CP, once per donor, and requires a LoC to the recipient.
  - GW combat cards are offered from `gwCard` and from face-up cards in front,
    including the post-dice GW-05/GW-06 window. Face-up combat cards are public
    via `G.flags.gwFaceupCombat` and `revealGwCombatCard`.
  - Planning flips every facedown in-front GW combat card face up. GW-03/GW-04
    are placed face down in front of the opponent after battle and never
    discarded or redealt; GW-05/GW-06 go to `G.gw.discard`. GW-05’s normal
    event at the start of a GW impulse flips one facedown in-front card face up.
  - `resolveGwWinter` runs blockade, colonial war, the 29.3 neutral-entry
    procedure (a live player choice, not an automatic entry), elimination, the
    turn-5 limit and the next planning step.
- **Fallbacks and interpretation notes:**
  - US and Italy entry are live through GW #2 (`majorEntryOptions` /
    `resolveMajorPowerEntry` → `enterGwAlly`), and an entered major takes its
    own impulse after the players on its own budget. 25.3 Italy in the GW is
    live (`engine/italyEntry.ts`, `resolveItalyAtOutbreak`): Italy's Alliance
    Track chit (neutral stays out / aligned rolls 4+ / committed is automatic /
    a blamed incident forces the join), the independent Kingdom of Italy on the
    map, and 25.4's 1 stability for an Italy entering at 0. 32.1’s Mexico/Canada
    exit restriction is live in march/rail/battle/naval transport.
    Major initiative slots now recur each cycle and keep their budget, pass
    history, commanded units and upkeep separate from the player's. Controlled
    minor armies/fleets can move through the controller's march/naval paths.
  - 32.4 GW non-player declarations are live (`engine/gwNonPlayerWar.ts`):
    a belligerent may declare on a neutral non-player during its impulse, the
    opposing alliance immediately places its ally marker (agreed member or the
    printed die-roll fallback), and a neutral player holding an ally/diplomacy
    marker in the space is asked whether to join the opposing alliance
    (`gwNonPlayerJoin`).  `G.gw.nonPlayerBelligerents` is the public ledger read
    by `hostileOwner`/`legalLandBattleTarget`; 30.2's effective elimination of a
    minor (no troops, home space(s) occupied) marks the row and inherits its
    marker to a surviving alliance member.
  - 30.2 / 32.1 / 32.2 / 29.1.1 US and Italian stability and surrender are
    live (`engine/gwMajors.ts`): US army loss, decisive defeats of a
    US-/Italian-led force, the US North Atlantic winter check, Italian home-key
    loss/recapture, and immediate surrender at 0 that removes the major’s
    units. Italy’s “Rome taken” surrender is live: `constant/spaces.ts` defines
    `rome` (the Papal States capital) and `engine/gwMajors.ts#ITALIAN_CAPITAL`
    points at it, so `combat.ts` records the capital loss like any other major.
    Note that 25.3’s `resolveItalyAtOutbreak` and 22.2’s `unifyItaly` already
    treat Rome as an Italian unification space.
  - 30.0 key loss (−1; RU Scorched Earth absorbs the first) and recapture (+1)
    apply on a GW land advance (`applyGwKeyCapture`).
  - **29.3 neutral entry is a player choice:** each living neutral chooses a
    legal alliance (three-player cap, not larger than the opposing alliance) or
    to stay out; multiple neutrals roll off for order; a joiner gets a free
    redeployment, a free deploy-reserves and the next order slot; a stayer may
    redeploy and give one bonus CP to a legal belligerent.
  - **30.1 capital-occupation surrender is live in the GW:** AU/RU/OT need both
    capital and subcapital; enemy occupation is immediate and idempotent; the
    eliminated power’s alliance chit is removed, its initiative slot becomes a
    bonus impulse for its alliance (multiple markers for one alliance; removal
    and compaction only if both alliances would have markers), and its minor ally markers
    are reassigned. **22.4** places one Italian army in Rome and two on the
    frontier with the squadron in Naples/Piedmont; **15.6** records an ally
    knockout when a capital is taken so a retaken capital does not erase it.
  - 28.1 trench terrain/markers are live: `beginGwTurn` creates trenches on the
    printed keys at GW turn 1, attacks need a full-strength army and cost the
    extra step, support is halved, and the battle path maintains the trench-battle
    marker.  The old `engine/greatWar.ts#beginGwPlanning` helper has been
    removed; the live loop is the only writer.
  - GW-05 and GW-06 are both `response`-typed and are played from the GW slot
    in the battle window. GW-06 can now be marked face-up; GW-05's event mode
    flips another combat card.
  - **29.1 blockade** tracks the blockaded set from capital→naval-box LoC
    (Baltic/Black Sea endings count; RU Pacific needs the TSRR; sea hops respect
    a closed/blocked Suez and a refused Dardanelles), reduces each
    blockaded power’s maximum industry by 1 per GW year (floor 3) and clamps
    industry; the US North Atlantic check is part of the winter result.
    4.9.4's "RU and its allies" is now read from the running war: the new
    `blockade.ts#ruWarAlly` refuses a neutral RU whose 8.x box happens to match
    a belligerent's, so one alliance's neutrality can no longer cut the other
    alliance's ordinary Pacific sea route (`blockadeNeutralRu.test.ts`).
  - **29.2 colonial war** applies the printed EF/elite/army/naval-supremacy
    modifiers, opposed rolls, one/two-step losses, territorial transfer, UK/RU
    stability and the 1/3 bonus CP at the next planning step. Transfer LoC
    traces apply the same Suez/Dardanelles gates; the losing side’s loss
    choice, the winner’s transfer and the bonus-CP split are live pendings.
  - **Round-8 additions:** 30.0 charges the −1 stability for a lost dreadnought
    and counts committed supporting armies for the decisive-force threshold;
    31.0’s second defeat condition (one living power in an alliance with no
    neutral players left) ends the GW immediately at the winter step or the end
    of any battle; 29.3’s free redeployment moves all of a neutral’s land units.
  - Multi-ally treaty allocation, the ally-knockout chooser, independent-minor
    and colonial-cession beneficiaries and the negotiated both-sides-knockout
    white-peace order are live; arbitrary neutral-minor beneficiaries remain a
    gap.

### 2026-11-23 scenario-start audit

- **GW scenarios now actually start in the Great War.** boardgame.io always
  enters the static `prep` phase, and `prepBegin` used to write `G.phase = "prep"`
  over the scenario's `gwPlanning`, so a live match never dealt GW cards, never
  set budgets and could be driven through the campaign phases.  `prepBegin` now
  hands a scenario that opens at GW turn 0 to `gwPlanning`, and `beginGwTurn`
  runs once the scenario's opening setup decisions are answered.
- **Alternate-GW step 2 build points are live decisions** (`gwBuildPoint`),
  opened from the opening planning step instead of the unreachable `finishPrep`,
  and budgets are computed after the boosts.
- **Alternate-GW steps 3–4 are implemented**: `scenario.ts#applyAltGwUncontrolledSpaces`
  takes the printed uncontrolled keys in GW turn order (UK two per placement)
  with a LoC trace as the deterministic legal default, then `recomputeTracks`
  derives manpower and the key tracks.
- **Step 5 placement is legal**: `placeAltGwInventory` respects port capacity 4,
  the normal stacking limit, the printed "2 armies per space" setup cap, "2
  naval units per submap", and places a unified Italy via the 22.4 order.
- **25.7 alternate order**: GE's alliance first, else the UK's (then FR/AU/RU),
  with 25.7.1's bonus chit before the larger alliance's last slot; alt GW 3 now
  starts `UK, FR, OT, RU`.
- **25.5/25.6/25.6.1/25.6.2**: the Outbreak Step's printed choices are the
  deciding seat's: 25.5's NG top-up draws 3 and the player keeps one, 25.6's
  boosts pick a track each (capped at one per track), and 25.6.1's UK EC joins
  the on-map army the UK names (a non-UK EC attaches to a reserve army in the
  holding box).  The EC deploys with its army and is never a reserve-list entry
  of its own.  Bots and direct callers keep the deterministic pick.  The bands
  read the VP total adjusted by current stability.  Pacification markers are
  cleared at the end of the step.
- **Scenario printed status is live**: a scenario with `italy.unified` writes
  `persistent.italyUnified`; printed minor allies are `allyMarkers`; Poland's
  reserve army is in its 22.5(1) box; the historical tutorial's Rapid Deployment
  is recorded as already accounted for; the alternate pages' "the team that wins
  the GW wins the game" is enforced by `altGwVictoryOnly`.

- **Audited 2026-11-23 (second pass, still Partial).**  Three printed rules are
  closed: **26.0** reshuffles the GW discard pile into the GW deck at every
  planning step (`greatWarFlow.ts#beginGwTurn`); **25.2** removes the US chit
  from the GW track while the ACW runs or after the CSA wins; **25.4** gives a
  player entering the GW at 0 stability +1.  Follow-up closures: **15.2.3's
  multi-army GW deploy**, **28.1.5's trench-battle port naval movement** and
  **26.2's US planning transfer** (`transferGwMajorBudget` /
  `gwUsTransferBudget`).  `greatWarFlow.test.ts` and
  `trenchBattleSpace.test.ts` pin the closures.
  **25.7 is live** as a GW-turn-0 planning choice (`chooseGwOrder` /
  `setGwOrderChoice` / `rebuildGwOrder`, `gwOrderChoice.test.ts`); an alliance
  that never submits keeps seat order.  Both the **25.7 order selector** and
  the **26.2 US transfer control** are now in the GW planning panel (the
  order's up/down draft submits one permutation; the US row appears for a
  player on the US's side, `gwControls.test.tsx`).  25.6's EC
  attachment/deploy-with-host and the stability-aware band are live
  (`nationalWillEliteCorps.test.ts`); the Outbreak Step's three printed
  choices (25.5 keep-one, 25.6 track boost, 25.6.1 UK host) are now player
  decisions on the live crisis path (`outbreakChoices.test.ts`), with the
  deterministic pick retained for bots and direct callers.

## 33 National characteristics

All six displays’ characteristics are transcribed and shown.
`engine/characteristicsCoverage.ts` holds one typed registry entry per printed
bullet — **39 `live`, zero `display-only`** — and
`characteristicsCoverage.test.ts` pins both directions (every printed bullet has
exactly one entry, every entry points at a real bullet). The authoritative
enforced-vs-sub-clause table, including the per-bullet approximations that remain
approximations, is in
`IMPLEMENTATION_STATUS.md#national-characteristics-enforced-vs-sub-clause-approximations`.
Summary:

- **GE:** Bewegungskrieg’s initiative tie-break and GW first move; German
  unification control conversion; Imperial Germany’s +1 manpower; Continental
  Focus pacification 2 CP and the 2/2 naval cap until unification; **Superior
  Staff Work**, **German Confederation**, **Zollverein** (GE-controlled German
  unification spaces are keys) and **Blood and Iron!** (turn-1 NG search).
  Full Zollverein home/source treatment remains limited.
- **UK:** no reserve armies; global pre-GW British army limit; separate British
  / Indian / Commonwealth build locations, refits and **5 / 4 / 1** printed
  counters; starting 1st Army +1 DRM; India card/DRM; Crown Jewel; pass/save at two; Indian armies limited
  by colonial manpower at build and auto-displaced to Bengal/India at end of
  turn/war; Indian Fort placement/exemption; **India independence** (33.2.2
  displacement/fort/army removal/1-army cap); the **March 2026 errata clause**
  — an enemy occupation of India *or* Bengal flips the marker unstable, both
  occupied grants independence at once (`engine/effects.ts#settleIndiaOccupation`,
  applied by the `recordOccupation` wrapper, the `finishBattle` tail and the
  impulse upkeep; `indiaOccupation.test.ts`) — **Rapid Deployment**; **Join Your
  Country’s Army!**; **Maintaining the Status Quo** and the **CW army**; treaty/
  event marker writes into independent India are rejected; **13.4.1/13.4.2**
  minor abandonment/Seeking Aid are live.
- **FR:** City of Light; Second Empire → Third Republic (stability ≤1 or lost war
  outside the GW); Second Empire +1 GW budget; Third Republic 2 free CP; Zouave
  +1 DRM/pacification, 1-CP Algeria rebuild and free prep rebuild; the
  card-driven `lostWar` switch and Napoleon’s Legacy reveal are live.
- **AU:** Metternich; Dual Monarchy card and turn-2 add-to-hand; 3 CP
  Reforms/Expand Citizenship/Incorporate; full Unstable Situation
  discard-or-marker choice (private pending);
  A New Way Forward; Continental Power pacification; Bind Them Together; wars of
  unification on citizen nationalities and Arbiter of Italy liberation targets
  (validated in `auWarAims.test.ts`); full citizenship now removes a nationality
  from the minority list for Nationalist Uprising targeting, and granting
  citizenship also records rights.
- **Italy (5.6.1 Italian Exception):** after unification, `IT` units trace a
  player-style LoC to an Italian controlled home key that has a LoC to another
  Italian controlled home key; a broken Italian LoC is charged to the combat
  DRM/support/impulse paths.
- **RU:** TSRR +1 card/+2 keys and free rail move; Endless Space; Agrarian 6;
  Tsarist Repression; Second Rome VP/Istanbul capture (the start-of-GW 2 VPs
  are awarded separately at outbreak); Scorched Earth; Russian Steamroller
  reserve limit; Endless Space keys on the battle spaces only; the printed
  Total Keys ladder (MP 5 at keys 10-14, the first MP 6 at key 15). The TSRR is
  a movement allowance, not a distinct railroad unit (as printed).
- **OT:** 2-stack home limit; Local Autonomy incl. Egypt Arab key and
  Tunisia/Tripoli LoC; Turkish/Arab split with separate Arab manpower and
  separate **4 / 2** standing counters, war-draft family and refit targets;
  Europeanization 6 and no-own-card rejection; Jihad gain/use/discard; A106 two
  ECs; the 29.2 colonial-war EF/elite/naval modifiers. OT colonial-war Jihad
  interaction remains simplified.

- **Audited 2026-11-23 (second pass, still Partial — bots only).**  The
  **scenario sub-scope is complete** (all eight printed setups plus Scenario 4's
  No-GW modifier; see `SCENARIOS.md` and `scenarioPlaythrough.test.ts`).  The
  bot sub-scope still approximates printed answers: **closed 2026-11-23** —
  34.3.2's Priority-2 auto-pacification, 34.4.1's ≥4-army-step declaration
  guard, 34.4.7's −2…+2 EC rule, 34.4.8's self-only treaty options and 34.5's
  Impulsive-Ruler CP play (`botPrintedRules.test.ts`, 5).  Follow-up closures: **34.3.1** placement order (capital → bordering another
  player with allied borders last, same for forts, random controlled port for
  naval), **34.4.2** closest/two-space war aims and **34.4.4** ally calls,
  3+/committed joins, Balance-of-Power joins and always-aid (`botPrintedRules`
  now 9).  Final follow-up closures: **34.2**'s random home card with the printed
  GE/OT-top, UK-bottom, FR/AU/RU-shuffled pile order (the bot's dealt hand is
  the pile) and **34.4.3**'s top-card war-budget play (`botPrintedRules`, now
  12).  The section is Implemented; the shipped bot PAC is not in this
  repository, so B1/B2 cannot be re-checked against the printed chart.  The printed bot PAC is
  not published in this repository (`ASSETS.md`), so the B1/B2 transcription
  itself cannot be re-checked against the chart.

## Deliberately deferred

- Bots (rule 34) **implemented**: `engine/bot.ts` provides Priority 1/2 action tables, BDIT targeting, BMPIT influence, wartime/GW priorities and pending-decision auto-answers; wired into `ImperialElegyGameDef` as `ai.enumerate`; hotseat local mode has a per-seat bot toggle. The printed BOT BOX (9.2/34.3.4) is transcribed for every action card that prints one and drives B1 Priority 1 step 3. **PAC dice are rolled**, not fixed: `engine/botRandom.ts` supplies a state-keyed random plugin when the board/server ctx has none (so hotseat and solo bots do not collapse onto the 3-4 row), unlisted pending decisions roll per 34.3 (`botPendingMove`), and GW maneuver land battles are chosen by die among every legal target (`gwPriorityTwo`). The power-specific home-card pile order (GE/OT on top, UK on the bottom, FR/AU/RU shuffled) follows 34.2 and the PAC.
- ~~Alternate scenarios (1870, 1880, No GW, alternate GW) and the 1850 tutorial.~~
  **Implemented** — every printed scenario in `IE_playbook.pdf` pp. 3-10 is
  playable: `constant/scenarios/` holds the transcribed data and
  `engine/scenario.ts` / `engine/scenarioSetup.ts` hold the printed rules that
  differ per scenario. See [`SCENARIOS.md`](SCENARIOS.md).
- Promotional cards P1–P3.
- The printed Quick Start tutorial script.

These are the campaign release’s deliberate exclusions. They are not the only
gaps: the partial/fallback items above are live-code approximations, not
deferred content. Excluding P1–P3 and the tutorial script, **every printed
rule now has a live path** — the 2026-11-23 audit found no unimplemented
printed rule after 19.11 landed.

## Inventory and test evidence

- Card counts, corrections and the exact inventory: see
  `IMPLEMENTATION_STATUS.md#exact-card-inventory-and-corrections`.
- Test/build commands and the evidence gathered for this refresh: see
  `IMPLEMENTATION_STATUS.md#test-and-build-evidence`.
- **Recorded evidence (2026-11-23, 19.11 pass):** targeted regressions green —
  `displacedNavalUnits` (17), the naval suites (`navalStartBattle`,
  `navalTransport`, `navalAvoidance`, `displacementRules`, `amphibiousInterception`,
  `navalPortContinuation`, `portMinesAll`, `gwNavalContact`), the movement
  suites (`wartimeMovement`, `redeployActionCost`, `formerlyControlledRail`,
  `ordinaryRetreatChoice`, `components/logText`), the combat residuals
  (`navalSequenceOrder`, `transitInterception`, `interceptionContinuation`,
  `occupationRecording`, `redeployPath`, `combatResiduals`, `fuzz`,
  `selfPlayRegression`), the counter suites (`counterLimits`,
  `counterPoolChart`, `nonPlayerCounters`, `characteristicsCoverage`,
  `nonPlayerPlacementLimits`) and the settlement/integration suites (`data`,
  `mapValidation`, `limitedWarIntegration`, `treatyTerritoryRules`,
  `demobilization`, `surrenderConsent`, `righteousDefenseV11`,
  `treatyAllocation`, `italianInternalWar`, `gwRuleGaps`, `italianRebuild`,
  `cardEventSettlement`, `greatWarIntegration`); `npx tsc --noEmit` is clean.
  The project carries no ESLint config, so no lint pass is runnable. GitHub
  Actions is the authoritative full-suite result for this commit.
- **Earlier recorded evidence (round 8):** the full IE Jest suite passed
  **2641/2641 tests in 205/205 suites**, `tsc --noEmit`, `yarn build` and
  `yarn build:server` were clean, and `python3 scripts/extract-imperial-elegy.py
  --check` verified 501 assets. The browser specs were rerun on that build:
  **5/5 regression, 3/3 controls, 3/3 spectator**. See
  `IMPLEMENTATION_STATUS.md#test-and-build-evidence` for the new suites and
  targeted files.
