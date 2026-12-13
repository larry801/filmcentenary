# Rules coverage map

**Snapshot:** 2026-11-24 refresh, verified against the printed *Imperial Elegy*
rulebook (`IE_rule.pdf`, MD5 `39b2a3e22371366867511f31e3af4e3c`). **Campaign scenario only.**

Rule-by-rule map for the *live* campaign implementation — the code reachable from
`game.ts` / `moves.ts`. A rule counts when that live path has typed state,
validation and deterministic resolution; tested modules not imported by the live
moves are noted, not counted. Exact gaps:
[`IMPLEMENTATION_STATUS.md`](IMPLEMENTATION_STATUS.md).

Status labels: **Implemented** — live path plus test coverage; **Partial** — covers
part of the printed rule, or is simplified; **Automatic fallback** — a printed
choice is resolved by a deterministic engine default instead of a prompt; **Not
implemented** — no live path.

The automation/manual split behind these labels, and the correction model for
**Automatic fallback** entries, is in [`SETTLEMENT.md`](SETTLEMENT.md).

Module wiring lives once in [`README.md`](README.md)'s engine map;
`engine/characteristics.ts` is also imported by `rules.ts`, `combat.ts`, `deck.ts`,
`effects.ts` and `moves.ts` (recruitment ceilings via
`recruitmentLimits`/`canRecruitIn`; AU/FR/RU/OT special actions are live moves).

## Rulebook audit (2026-12-13)

This pass follows `IE_rule.pdf`, the scenario exceptions in `IE_playbook.pdf`
and the 20 March 2026 errata, particularly §§13.5, 15.6, 16.1.4, 16.2 and 17.
**Fixed** identifies a reproduced defect. **Checked** covers the example shown
only. Suite names omit `.test.ts` or `.test.tsx`. The rows sample each chapter
and supplement the detailed coverage below.

### 2–11 · Foundations

| Rule and requirement | Live entry | Reproduction and expected result | Status and evidence |
|---|---|---|---|
| 2.2.1, 2.3 · Highest VP wins jointly on ties | `scoreBreakdowns`, `gameOutcome` | Tie two leaders after goals and stability adjustments. Both remain in `winners`. | Checked · `scoreBreakdown`, `game` |
| 2.2.2 · The surviving alliance wins as a team | `checkGwVictory`, `endGreatWar` | Eliminate a high-scoring ally. With no neutrals all surviving teammates win regardless of VP. | Fixed · `game`, `capitalSurrender` |
| 2.2.2, 2.3 · Compare the best adjusted teammate to the best neutral | `scoreBreakdowns`, `endGreatWar`, `ScorePanel` | With neutrals on GW turns 1, 4 and 5 apply +3, 0 and −1 respectively to each surviving winner. Match displayed and final totals, including joint winners on equality. | Fixed · `rulebookAudit`, `components/scorePanel` |
| 2.2.3 · Unresolved GW after turn 5 | `endGreatWar` | With neutrals use their highest VP. Without them use the highest surviving stability. Preserve ties. | Checked · `greatWarFlow`, `game` |
| 2.2.4 · Territorial control wins immediately | `setSpaceControl`, `resolveAutoVictory`, `standardTurn().onMove` | GE at 14 keys occupies Vienna while FR leads in VP. Occupation alone has no effect. Once control transfers and settlement ends, GE wins before free actions. | Fixed · `rulebookAudit` |
| 2.2 and playbook · Scenario endings override campaign scoring | `finishScenario`, `noGwVictory`, `gameOutcome` | Tutorial and equal No GW alliance totals leave `winners` empty and omit the single winner. Special GW setups retain their victory rules. | Fixed · `rulebookAudit`, `gwScenarioSetup`, `scenarioData` |
| 3.4.1 · Dardanelles follow Istanbul | `setSpaceControl` | Occupy Istanbul, transfer control to RU, then restore OT. Only the two control transfers change the strait. | Fixed · `rulebookAudit` |
| 4.5, 4.9.4 · Impulse duration and friendly spaces | `clearActionImpulseSpend`, `combatFriendlySpace` | End a funded impulse and check the next seat's budget. An enemy occupier prevents a friendly retreat. | Checked · `cpChainRules`, `ordinaryRetreatChoice` |
| 5.5.3 · Stacking at impulse start | `beginImpulseUpkeep` | Start an impulse over the stacking limit and resolve the excess before acting. | Checked · `overstacking` |
| 6 · CP Chain counter | `cpChain`, `discardCpChainsAtActionEnd` | A parked card stays face up until the phase ends, even when spent. | Checked · `cpChainRules` |
| 7.1 · Stability track | `changeStability` | A GW player reaching zero is eliminated immediately. | Checked · `capitalSurrender` |
| 8.4 · Alliance maximum | `canJoinAlliance` | Refuse a voluntary fourth player and preserve forced defender entry. | Checked · `allianceCap` |
| 9.1.1 · Home cards | `chooseHomeCard` | Offer the owner's available home cards and put the selected card in hand. | Checked · `components/homeCardChoice` |
| 10.3 · Card modifiers | `prepBegin` | Deal with a plus or minus marker and consume it after the deal. | Checked · `economyIntegration` |
| 11.1 · Give action cards | `settleDeals` | Settle an accepted transfer from a mixed hand. Random selection excludes home cards. | Checked · `negotiationSettlement` |

### 12–17 · Actions and limited wars

| Rule and requirement | Live entry | Reproduction and expected result | Status and evidence |
|---|---|---|---|
| 12.0 · Consecutive passes | `pass`, `playCard`, `cpChain`, `industrialize` | GE passes. An invalid UK play preserves the pass. A successful play in any of these modes reopens GE's seat. A pass alone leaves manpower unchanged. | Fixed · `rulebookAudit` |
| 12.0 · Saving limit | `canPassNow`, `pass` | Two response/combat cards prevent GE passing. UK may save two but cannot pass with three. | Fixed · `rulebookAudit`, `campaign` |
| 12.14 · Each chain funds one action | `useCpChain`, `spendCpFor`, `ensureStateDefaults` | Spend GE's chain, then try again as GE and UK. Refuse only GE, including after loading a legacy owner flag. Clear all chains at phase end or outbreak. | Fixed · `cpChainRules`, `rulebookAudit` |
| 13.5, 14 · Invitations during the alliance step | `callWarAlly`, `callWarMinor`, `allyCallEligibility` | Try before choosing the war aim, during alliance and after maneuver begins. Only the alliance step permits a call. | Fixed · `limitedWar`, `italyLimitedWar`, `allyAidShift` |
| 13.5, 16.3 · No joining against a truce partner | `joinBreaksTruce`, `truceRivals`, `minorTruceRivals` | Add a truce with a secondary enemy after invitation. Refuse acceptance without spending a card. A same-side truce alone permits entry. Count former participants even after knockout. | Fixed · `rulebookAudit`, `limitedWarIntegration` |
| 15.6 · Knocked-out armies return to an unoccupied home | `displaceKnockedOutArmies` | Occupy an ally's capital and one home. Exclude occupied or lost homes and leave enemy occupation intact. | Fixed, automatic fallback below · `auditRound5` |
| 16.1.4 · Ally consent to negotiated terms | `resolveWarTreatyPending`, `resolveWarPeaceAnswer`, `settleWarImmediately` | Target RU as AU's ally. Only RU can accept. Refusal returns the choice and direct submission without consent cannot end the war. | Fixed · `rulebookAudit` |
| 16.1.6, 16.2 · Separate ordinary and knockout awards | `treatyOptionsFor`, `canApplyTreaty` | Offer a legal ordinary option against an enemy ally, refuse a second against that ally and reject neutral targets. Reserve knockout picks for the recorded target and captor's side. | Fixed · `rulebookAudit`, `treatyChoice`, `loserKnockoutChooser`, `italyKnockoutTreaty` |
| 16.3, 17 · Truces and demobilization | `demobilizeWar`, `beginDemobilizationFreeActions` | End a war. Record truces, remove reserves and displace units outside eligible homes before winner-first free actions. | Checked · `demobilization`, `rules` |

### 18–22 · Battles and end phase

| Rule and requirement | Live entry | Reproduction and expected result | Status and evidence |
|---|---|---|---|
| 18.7 · Friendly land retreats | `landRetreatDestinations` | Compare enemy-occupied friendly territory and a friendly-occupied enemy space. Occupation takes precedence over printed ownership. | Fixed · `ordinaryRetreatChoice` |
| 19.7 · Legal naval retreats | `navalRetreatDestinations` | Exclude hostile occupation even at a controlled port. Require an eligible home for a home retreat. | Fixed · `ordinaryRetreatChoice` |
| 20.7 · Progress truces | `runEndPhase` | A new two-turn truce counts down at each end phase. Expired truces permit entry. | Checked · `endPhaseSteps` (phase), `rulebookAudit` (expiry) |
| 21.1 · Rebels suppress control benefits | `recomputeTracks` | Remove the final rebel army and restore the key. A remaining rebel still suppresses it. | Checked · `rebelElimination` |
| 22.3.1 · Kingdom of Italy and truces | `italyTable`, `minorTruceRivals` | Roll a modified 7 with an active Italian truce. Apply result 5 and prevent an opposing call until expiry. | Fixed · `rulebookAudit`, `italyLimitedWar` |

### 23–32 · Great War

| Rule and requirement | Live entry | Reproduction and expected result | Status and evidence |
|---|---|---|---|
| 23.5 · Involved neutrals enter during crisis | `resolveCrisisPending` | Target a neutral in a qualifying crisis and resolve alliance entry before outbreak. | Checked · `crisisFlow` |
| 24.1, 25.1 · Outbreak replaces ordinary play | `outbreakGreatWar` | Trigger outbreak mid-phase. Discard hand and chained cards and clear chain spending state. | Fixed · `rulebookAudit`, `outbreakChoices` |
| 25.5, 25.7.1 · Goals and bonus impulses | `outbreakGreatWar`, `activateBonusSlot` | Score goals at outbreak. Replace an eliminated slot with a living chooser when several allies qualify. | Fixed for replacement · `outbreakChoices`, `gwBonusImpulseChoice` |
| 26.3 · Non-player impulses | `advanceGwImpulse` | With both participating, activate US before Italy and use their separate budgets. | Checked · `greatWarFlow` |
| 27.1 · One ordinary action | `gwActionAllowance` | Attempt a second action. Require a valid card bonus and a different eligible action. | Checked · `gwImpulseRules` |
| 28.1.5 · Movement and trenches | `trenchBattleSpace` | Attack across a trench and resolve the battle in the correct space. | Checked · `trenchBattleSpace` |
| 29.3 · Winter entry | `neutralEntrySides` | A neutral may join an eligible smaller alliance. Exclude larger or full sides. | Checked · `gwNeutralEntry` |
| 30.1 · Surrender | `capitalOccupiedByEnemy`, `eliminatePower` | Occupy one of AU's two capitals, then both. Only the second occupation forces surrender. | Checked · `capitalSurrender` |
| 31 · Alliance defeat | `checkGwVictory` | With one side down to one and the other larger, a living neutral prevents immediate defeat. Elimination of the entire side ends play. | Checked, ambiguity below · `capitalSurrender`, `greatWarFlow` |
| 32.1 · US movement | `usCanLeaveNorthAmerica` | Enemy Canada or Mexico blocks US departure until the allies occupy each enemy-held neighbor. | Checked · `gwMajors` |

### 33–34 · National characteristics and bots

| Rule and requirement | Live entry | Reproduction and expected result | Status and evidence |
|---|---|---|---|
| 33.1 · German Confederation | `applyGermanConfederationHomeOverrides` | Gain a qualifying German space by treaty and preserve its permanent GE home status. | Checked · `geCharacteristicsLive` |
| 33.5 · Second Rome | `applyWarEndCharacteristics` | RU takes Istanbul. Use Ankara as the Ottoman capital for later captures. | Checked · `characteristicsLive`, `capitalSurrender` |
| 34.4.4 · Bot invitations | `botPendingMove` | A committed bot joins an eligible call. An aligned bot needs 3+. | Checked · `botPrintedRules` |

### Automatic choices and open interpretations

- **Automatic fallback, 15.6.** The engine takes the first legal unoccupied home.
  With no legal home the errata give the captor the choice. The engine logs
  that situation and still lacks an interactive placement decision.
- **Automatic fallback, 18.7 and 19.7.** Identical destination sets use the
  first common retreat. Split retreat enumeration is bounded at 512 combinations.
- **Ambiguity, 2.2.2 and 2.3.** A tie between the best adjusted teammate and
  the best neutral awards the surviving team and all tied neutrals a joint win.
  The playbook's No GW comparison uses alliance totals and its own tie rule.
- **Ambiguity, 31.** With one surviving player on each side and no neutrals,
  both sides meet the same defeat condition. Play continues until elimination
  or the turn limit. **Bot policy, 34.** Bots decline negotiated peace where
  the printed procedure gives no acceptance policy.

## Printed-rule audit round 5 (2026-11-27)

MEDIUM batch from the eight audit reports under `~/.capy/work/ie-r5` (branch
`fix/ie-audit-round5-mediums`; run record in `IMPLEMENTATION_STATUS.md`).

**Movement, rails, stacking (15.2).**
- **15.2.4/15.2.5:** the dominator DRM reads live `dominatedFlashpoints`; "may apply" runs
  automatically (S4 reading below). Rail refuses severe connections (the march's one-space
  case stays legal), and an EC railed with its army spends no rail slot.
- **15.6 knockout:** the power leaves the rosters at once (no impulse, spaces stop counting,
  `knockoutsFor` keeps the 16.1.6 record, captor record trusted); armies overstack on one
  unoccupied home space, else the settlement's 5.7 displacement plus a logged captor prompt
  (no resumable choice); `holdsWarImpulse` refuses a knocked-out power.
- **16.2.3 reparations:** an **occupied** home the loser still controls (no
  `control === winner` half) plus 33.1's `homeOverride`. **16.3:** `minorTruceRivals` rows
  make `minorWarInfo` refuse a fresh Italy declaration while `truceTurns` runs.

**Italy and the Crisis Table (22/23).**
- **22.1** dominator −2 DRM live; **22.1.1** uprising placement scans **all
  player-controlled Italian spaces**, and rebel independence hands the space to the
  **closer of Sardinia-Piedmont and the Two Sicilies**. **22.1.5** the +1 unification box is
  the winner's card (playbook p.16), not a third DRM.
- **22.4** "choose between two spaces, roll a die": lone-defender displacement and the
  reserve deploy roll (ctx-less callers keep list order).
- **23.3** a Balkan Table draw stamps its state as a GW belligerent; the marker is replaced
  only when its alliance differs (Powder Keg keeps Bosnia). **23.5** the inciting card's
  player is drawn into the GW even when no row names them (A103, A102/A071); A103's annexer
  is AU whoever plays it.

**Great War (25/32).**
- **25.6** National Will bands key on VP adjusted by current stability (7.1 applies the
  penalty at scoring). The EC attaches to a reserve army in the holding box (UK: the chosen
  on-map army, 25.6.1) and deploys with it, never a reserve-list entry of its own. Boosts
  honour the one-per-track cap (bots cycle stability → industry → manpower), respect each
  display's maximum, and a boost of a maxed track grants the **bonus reserve army** (a
  reserve counter, 4.2; only the holding-box limit exempt; `reserveArmyLimited` when none is
  left). UK armies still wait in `joinYourCountrysArmyPending`.
- **32.1** no non-US units in `the-south` while the GW is active: land battles, amphibious
  assaults and naval entries refused (ACW squadrons untouched).

**Cards (A95/A112).** Both open the printed OR as a decision — full citizenship for a
nationality that already has rights, or rights for one. Each half then asks which
nationality receives it; a single legal candidate resolves directly (`auGrantChoice.test.ts`).

**Also on the branch:** map retypes and key classification, the Italian unification
shortcut roll, rebel path stops, the Aux Armes OR, the Third Republic's 20.9 CP, the
conquest-objective gate, naval-base marches, the 19.10 same-box origin, the
Dardanelles-first landing, the amphibious land-first flow, the Danish-strait denial, the
control cascades, one elite per side per battle, the machine-gun floor on the rolling side's
own rebels, the geographic NG metric, NG-38, 19.6.1's caught land units, the GW-07
submarine gate, 25.4's outbreak stability grant and 27.3's 0-budget Exhaustion.

**Documented readings (deliberate fallbacks, not bugs):**
- **22.1 "may apply a −2 DRM":** applied automatically (a lower roll removes the card via A
  Lost Dream or stands); no resumable choice.
- **15.6 captor-chooses displacement:** with no unoccupied home space the choice is logged
  (`warKnockoutDisplacementBlocked`); the armies hold for 5.7.
- **18.7 support from a trench-battle space in a normal battle** keeps the 28.1.3 halving
  while auto-adjacency stays intra-space only; **18.5's machine-gun floor** attaches to the
  rolling side's own units (21.0: rebels never benefit).
- **Flashpoint member sets** (S3#4): the engine's sets stand; playbook p.3 "No other
  Flashpoints are controlled" is the sloppy sentence (23.1 commentary and the turn-2
  "Master of the Caucasus" example agree).
- **18.7.1's optional extra advance:** only the mandatory advance of one attacker unit
  runs; the optional main-force advance is not offered (no resumable multi-unit decision) —
  closed as documentation.

## Printed-rule audit round 4 (2026-11-26)

- **Printed map retypes** (pixel-validated): Bosnia-Herzegovina/Serbia/Bulgaria/
  Macedonia keys; Erzurum/Van/Kayseri/Arabia/Cyprus territories; Kuwait uncontrolled;
  OT's Arab keys Syria/Mecca/Baghdad/Mosul/Palestine.
- **3.2.1:** keys without a track type classify by owner — RU/AU/OT territorial, UK/FR/GE
  by the controlled land path to their capital. **22.1.3:** Sardinia-Piedmont / Two Sicilies
  shortcut rolls (either alone with 3+ keys, once per turn) at impulse end; `unifyItaly`
  records `italyUnifiedAt`.
- **15.2.4/15.2.5:** enemy rebels stop a march/rail path passing through (entering
  allowed); liberation-war rebels exempt; a rebel-only block reports the stop.
- **H-FR-6 Aux Armes:** the printed OR is a mode decision — war half 2 reserve steps
  + declaration entitlement, retrieval half keeps FR's impulse open.
- **A046 French Intervention:** eligible uncontrolled spaces include Europe; the EF
  is placed or moved and the pacification roll follows. **33.3:** the Third
  Republic's 2 free alliance CP move to 20.9, once per turn, no belligerent gate,
  spendable on the MPIT that turn.
- **Scenarios:** 'Italy Status: Unified' applies the unified half; 1870/1880
  overrides carry A71-style home/key-type halves for the Egyptian spaces.
- **Sim hardening:** a force-less pass cannot escape the GW loop; WOI/Qing tracks
  recompute; the harness pre-checks war and naval moves.

## March 2026 errata pass (2026-11-26)

- **33.6 / 12.2 elite-corps ceiling.** The errata caps only the Ottomans at one EC
  "until the play of the Young Turks"; 12.2 prints no per-player ceiling, so the
  counter chart binds (4.2: GE four, FR three, UK/AU/RU two) via
  `characteristics.ts#eliteCorpsCap` (read by `canRecruitIn`, `recruit`, the 27.5.3
  GW draft). A106 lifts the Ottoman ceiling to two.
- **19.1 / 19.8 naval continuation.** `finishBattle` requires `battle.decisive`; a
  plain win ends the move. 19.8's port move is unchanged. **3.2.5.2:** Egypt is a
  dual home space, so 13.1 bars a war of liberation there (`limitedWar.ts#defaultDualHome`).
- **Cards:** 96 Empire of the Sun gated by `japan-controlled`; 23/24 New Rifles /
  New Artillery give a total +1 on the playing belligerent's side either way,
  stamped per power and routed by side.
- Coverage: `src/imperialElegy/errataMar2026.test.ts` (13), the corrected
  `flagEnforcement` EC test, the naval/GW/war-aim suites.

## Solo Historical Great War pass (2026-11-25)

- **8.0 in the GW (UI):** the influence matrix was clickable in a GW impulse and only
  produced `invalid move: placeMpit`; it is read-only outside the action phase with
  the printed reason, matching the 27.5 gate. No rule changed.
- **27.1–27.6 prompts:** `components/actionHints.ts` adds the click path and live
  budget under the dock summary (`ie-next-step`); see
  [`docs/qa/ie-solo-gw-2026-11-25/REPORT.md`](../qa/ie-solo-gw-2026-11-25/REPORT.md).
  **27.2:** the duplicate campaign `warBudget` line (always 0 in a GW) is gone.
- **27.5 / 19.10 amphibious assault:** `amphibiousAssaultCheck` accepts the GW
  maneuver as a naval action and charges one war-budget CP through the 27.1 ledger,
  so the Historical GW's p. 7 UK clause fires. `amphibiousInterception.test.ts`
  covers the legal assault, the one-action limit and the scenario refusal;
  [`SCENARIOS.md`](SCENARIOS.md) §3.7 is fixed.

## Residual rules pass (2026-11-18)

- **15.1 start-of-maneuver naval battles** — `combat.ts#beginNavalStartBattles`
  queues every naval box with opposing fleets; `resolveNextNavalStartContact`
  fights them with the 19.2 avoidance window. Wired into `startWarManeuver` and
  `startGwManeuver`.
- **34.4.5 free bot redeployment** — `engine/botRedeployment.ts`: Easy 1 army /
  Normal half / Hard all, at a war or GW maneuver step start, through controlled
  spaces (34.1's `G.botDifficulty`).
- **12.2 / 12.4 minor-ally builds** — in a minor ally's home space (a port for
  naval), via `moves.ts#buildForMinor` and `characteristics.ts#minorBuildDecision`.
- **26.1 GW combat-card gifts** — a faceup GW combat card may be given to an ally
  after the planning-step flip (`greatWarFlow.ts#giftGwCombatCard`).
- **27.5.2 Zouave substitution** — FR may rebuild the Zouaves through the GW draft
  when none are in play, in place of the second drafted army.

## Printed-rulebook audit (2026-11-23)

- **19.11 displaced naval units during wartime was the last unimplemented printed
  rule; it is now live.** `combat.ts#queuePortNavalDisplacements` moves enemy ships
  out during the land move (15.3 occupation unblocked) and records
  `G.flags.portDisplacementQueue`; `combat.ts#resolveDeferredNavalWork` opens the
  19.1 interception window then the battle at action close, the displaced fleet as
  attacker and **no** 19.2 avoidance. Hooks: `moves.ts#moveOneWartimeLandUnit` /
  `redeploy` / `resolvePending` / `declinePending`,
  `greatWarFlow.ts#performGwManeuver`'s land exits. Tests:
  `displacedNavalUnits.test.ts` (17).
- **Stale "partial" labels closed as relabels, not new code:** 4.2 counter pools,
  5.7 event displacement, 12.13.1 Ottoman Modernization, the 22.5 Poland model and
  the §33 display-only claim each name the live helper and suite (§22.5:
  `engine/poland.ts` has carried the printed 3 standing / 2 reserve allowance).
- **Corrected:** the map **does** have a Rome space (`constant/spaces.ts` `rome`,
  the Papal States capital; `engine/gwMajors.ts#ITALIAN_CAPITAL`), so the "Rome
  taken" surrender clause is not inert.

## §13–17 refinements (2026-11-24)

- **15.6 / 16.1.6's option is a real chooser for Italy.** A unified Italy knocked
  out with Rome is no longer settled by an automatic cession: `classifyVictory`
  exposes `victory.italyKnockout`, and `treatyPickCounts`/`treatyChooserGroups`/
  `treatyOptionsFor` add `"Italy"` as a knockout target, giving the captor a
  mandatory `treatyOption` (the losing side answers after the winner when it made
  the knockout). The set is 16.2's list restricted to a non-player major: cession
  of the occupied key/territory (Rome plus held war objectives), realignment of
  Italy's minor allies, righteous defense for a defender-made knockout;
  reparations and colonial cession rejected. `settleLimitedWar` applies it once,
  then logs `italyKnockoutCession`. Coverage: `italyKnockoutTreaty.test.ts` (6),
  `italyLimitedWar.test.ts` (6).
- **15.2.2 joint naval movement runs the 19.1 transit chain.** `jointNaval`
  validates one shared 12.3 route, parks the force at the first intermediate box
  adjacent to an enemy port, records `navalTransit` with every ally and opens the
  same interception window as `navalMove`; declining resumes the whole move and
  still opens the destination chain, winning carries every ally into the 19.1
  continuation (`NavalTransitState` / `NavalContinuationState.allies`;
  `navalMoveAllies` keeps the singular `ally` for GW saves). Coverage:
  `jointNaval.test.ts` (7, three transit cases), `jointTransitInterception.test.ts`.
  A GW joint operation may also start its two contingents in different boxes: each
  traces its own 12.3 route to the shared destination (`performGwManeuver`'s
  `splitStart`), with a transit interception still requiring them to move together
  first. Coverage: `jointTransitInterception.test.ts` (split-start case).

## Partial-section audit (2026-11-23, second pass)

The remaining **Partial** sections — §8, §9–12, §13–17, §20, §24–32 and §34 — were audited
against the book and the March 2026 errata. §8, §9–12, §20, §24–32 and §34 are now
**Implemented**; §13–17 followed on 2026-11-24.

- **§8.1.2 / §8.4:** `moves.ts#declareWar` and
  `engine/declarationTargets.ts#declarationDefenders` refuse an alliance member (or a minor
  defended by one) for single- and two-power declarations; A92's shift goes through
  `engine/alliance.ts#shiftAlliance` (`allianceDeclarationGate.test.ts`, 6).
- **§9–12:** `recruit` reads the shared 15.2/27.5 gate
  (`engine/phaseActions.ts#phaseActionProblem`); a same-space rebel battle is legal (12.16,
  `combat.ts#beginLandBattle`); the US is never a declaration target (12.17.1,
  `engine/limitedWar.ts#WAR_IMMUNE_NON_PLAYERS`); a peacetime transport must end in a
  controlled port (12.3 errata, `engine/navalMovement.ts#planNavalTransport`) —
  `auditFixes.test.ts` (8). Follow-ups: 10.3 marker expiry, 10.4's India flip
  (`discardForIndianStability`), 12.2's EC LoC, 12.6's influence-only removal bar, 12.17's
  whole-`impulseCardCp` declaration (`cardsPartialFixes.test.ts`, 7); then 9.1.4's
  discarded-mandatory trigger (`effects.ts`'s `discardRandomHandCardTriggering`/
  `queueMandatoryDiscardTrigger`/`drainMandatoryDiscardQueue`, A073/A109), 12.8's generic
  minor EC (`minorBuildDecision`/`buildForMinor`) and 12.15's `specialRedeployPath` (10).
  9.1.3's triggered response moments (`responseTriggers.test.ts`) and 12.14's one-action granularity (`cpChainRules.test.ts`) are closed.
- **§13–17:** Denmark's 3rd Choice is Austria (13.4.3) and 13.4.4's Qing army sits in the
  **targeted key** (`seekingAid.test.ts`, `rulesCompletion.test.ts`); 15.5 ends the maneuver
  step on a primary capital loss and 16.1.3(2) computes the 17.1 blockade at settlement
  (`warEndingRules.test.ts`, 3); 15.0 refuses a wartime pass while the seat holds >2 budget
  and has not acted (`warPassRule.test.ts`); 13.4.5 resolves the printed Bismarck two-minor
  declaration in one step (the ally of one named minor allies the unaligned minor on every
  space it controls, over the five-ally cap, no 13.4.1 choice or 13.4.2 aid search; a refusal
  leaves no marker); 16.2 rejects a second option imposed on a non-primary —
  `bismarckWar.test.ts`, `declarationTargets.test.ts`,
  `components/warDeclarationPanel.test.tsx`, `treatyAllocation.test.ts`.
- **§24–32:** 26.0 reshuffles the GW discard each planning step
  (`greatWarFlow.ts#beginGwTurn`); 25.2 keeps the US off the GW track while the ACW runs /
  after the CSA wins; 25.4 gives +1 stability on entering at 0; 15.2.3's multi-army GW deploy
  (half-industry allowance, min 1 max 3, one 1-CP action; `gwDeploy` passes `unitIds`);
  28.1.5's trench-battle port (`planNavalMove`'s `allowTrenchPort`, `planNavalTransport`'s
  hostile-port exception); 26.2's US planning transfer (`transferGwMajorBudget`/
  `gwUsTransferBudget`, ally + transatlantic LoC) — `greatWarFlow.test.ts` (25),
  `trenchBattleSpace.test.ts` (12). Order follow-up: 25.7's alliance-set GW order
  (`greatWar.ts#setGwOrderChoice`/`rebuildGwOrder`: one permutation per alliance at GW turn
  0, GE's alliance first, 25.7.1 bonus slots preserved, an unsubmitted alliance keeps 4.3
  seat order; `chooseGwOrder` registered, selector pending) — `gwOrderChoice.test.ts` (4);
  25.6's EC attachment/band (`nationalWillEliteCorps.test.ts`); the Outbreak choices through
  a resumable `OutbreakRun` (`outbreakChoices.test.ts`).
- **§34 / §17.0:** 34.3.2, 34.4.1's ≥4-army-step guard, 34.4.7's −2…+2 EC differential,
  34.4.8's self-only treaty options and 34.5's Impulsive-Ruler CP play
  (`botPrintedRules.test.ts`, 5); 17.0's errata displacement moves every belligerent **land**
  unit outside its controlled home space, ally-controlled/occupied included
  (`demobErrta.test.ts`, 1). **Placement/war aims:** 34.3.1 capital-first builds then home
  keys bordering another player (allied borders last), same for forts, a random controlled
  port for naval; 34.4.2 closest objectives (two spaces when it controls two); 34.4.4 calls
  eligible allies, joins on 3+ when aligned (committed always), joins Balance of Power on 3+,
  always aids an attacked minor (9); 34.2's home-card pile order and 34.4.3's top-card
  war-budget draw (`randomIndex` home card, GE/OT top, UK bottom, FR/AU/RU shuffled; 12).
  §34 Implemented; the shipped bot PAC is not in this repository, so B1/B2 cannot be
  re-checked against the printed chart.

**Still open (why these sections stayed Partial): None.** §13–17 is **Implemented**
(2026-11-24): 13.2.1, 13.4.4's aider marker, 14.0/15.4.1/15.6 unified Italy in a limited
war, 15.2.2 limited-war joint naval, 16.1.4/16.1.5 negotiated/white peace all have live
paths and suites (15.0's pass cap, 15.5's capital ending, 16.1.3(2)'s blockade victory and
16.2's non-primary cap were already live; §34 is Implemented).

## 1–4 Key concepts

- 1.0 abbreviations, 4.3 seat order (GE, UK, FR, AU, RU, OT), 4.4 active player,
  4.6 powers, 4.7 control, 4.8 markers, 4.9 war/peace/GW state — **implemented**.
- 4.1 dice/rounding and 4.1.1 half-FP rounding — **implemented** (`die`,
  `engine/combat.ts`).
- 4.2 counter limits — **implemented**. `engine/counters.ts` transcribes the chart:
  `PLAYER_COUNTER_CHART` (GE/UK/FR/AU/RU/OT) and `NON_PLAYER_COUNTER_CHART`'s 24 rows
  (Poland 5 armies + 1 EC, Italy 5/1/3/1/5, …);
  `hasCounterFor`/`counterRemaining`/`nonPlayerHasCounterFor` gate every creation path —
  `recruit`, `buildEf`, `constructFleet`, `minorBuildDecision`, the GW draft,
  `polishRecruitDecision` — and `navalCounterLimit` adds the printed 2/2 ceiling (A092 →
  4/4; GE Continental Focus keeps 2/2 until unification). The six chart-less non-player rows
  (Tuscany, Papal States, Egypt, Morocco, Korea, Mexico) stay `null`. Pinned by
  `counterLimits`, `counterPoolChart`, `nonPlayerCounters`, `nonPlayerPlacementLimits`.
- 4.5 impulses vs turns — **implemented**: an impulse ends when CP are spent or the
  active player ends it; one `pass` move covers both readings (12.0).
- 12.0 one card per impulse — **implemented and enforced**: `playCard` refuses a
  second card per impulse, counting banked and spent CP alike
  (`impulseAlreadyUsed`); `cardAvailability` reads the same predicate.

## 5 Units, stacking, LoC

- Standing/reserve armies, ECs, EFs, elite colonial EFs, Zouaves, squadrons and
  dreadnoughts — typed units; armies two steps, EC/EF one step.
- Stacking caps — 3 on the main map (North Africa included), 2 on the submaps and
  all Ottoman home spaces; ports hold 4 naval units. **5.5.3 overstacking** costs
  one step per overstacked stack at impulse start (owner chooses, one step total)
  and caps overstacked defenders' FP.
- `hasLoc` / `isSupplySource` / `brokenLoc` — BFS through friendly or occupied
  spaces; a supply source is a controlled home key connected to another. **5.6.2**
  costs one step at impulse start, −1 BDRM and no support; **5.6.3** displaces a
  peacetime broken-LoC army to the nearest friendly LoC space. **5.7 event
  displacement** — `effects.ts#displaceUnitToFriendlyLoc` /
  `displaceUnitsNotFriendlyTo` / `navalDisplacementTarget`,
  `rules.ts#sweepOrphanedMinorUnits`: land to the nearest friendly LoC space, ships
  to an adjacent naval box, no destination = eliminated. Callers: `limitedWar.ts`
  (16.2, 17.0), `scenarioSetup.ts`, `effects.ts`, `moves.ts`, the 5.7 sweep; pinned
  by `displacementRules.test.ts`.
- **5.6's two clocks.** The step is charged on an impulse boundary; the −1 DRM and loss of
  support are battle properties. The predicate (`rules.ts#brokenLoc` / `minorBrokenLoc` /
  `italianBrokenLoc`) is answered at check time: `combat.ts#locBlocksSupport` filters
  support at every window and the DRM block re-evaluates at every battle start, so a cut
  mid-impulse forbids support and gives −1 for the rest of it. The **step** is charged at
  the owner's next impulse start, once (`beginImpulseUpkeep` → `impulsePenalties`,
  `impulseUpkeepStamp` guard). `supplyWindow5_6.test.ts`.
- **5.6 is a supply *check*, not an *economy*:** no supply points, consumption or forage step
  in the print, errata or playbook — only 5.6.2's three penalties and 5.6.3's displacement.
  **Only armies check a LoC:** naval units, ECs, EFs and elite colonial EFs never take a
  5.6.2 penalty, matching `impulsePenalties` (armies only) and the support filter.
- **5.1.3 / 5.1.5 / 5.1.6 "alone in a space".**
  `rules.ts#eliminateAloneEliteUnits` sweeps every EC, elite colonial EF and Zouave
  with no land army of its owner in the space — at `combat.ts#finishBattle`
  (claim-based) and at `beginImpulseUpkeep` (the end of the movement, whatever move
  split it). Exempt: the campaign setup's lone counters (FR Zouave in Algeria, UK
  elite colonial EF at Suez) and A78's placement, via `setupPlacedTurn`. 5.1.4's
  ordinary EFs and 5.1.2's reserve armies print the weaker "must end a move with a
  standing army" form and are not swept. `aloneEliteElimination.test.ts` (8).
- **5.1.2 has no "standing army" movement clause:** the print lists exactly three
  differences (peacetime holding box, wartime-only deployment, demobilisation
  return), so only the deployment gate is owed.
- **5.3.2 / 18.6.3 loss coupling.** `lossCandidates` keeps an EF out of the loss list
  while its force holds an army, and an EF-only force may only reduce a
  full-strength non-rebel army. 18.6.3's third bullet runs for the whole loss group
  (`combat.ts#eliminateCoupledEfs`), recorded in `BattleReport.efCouplings`, with the
  per-unit fallback kept; 5.1.5/5.1.6 units count as ECs for elimination.
  `efLossCoupling.test.ts` (9).
- **33.2.2's port clause** is live on the grant: Rapid Deployment is a full free 12.3
  naval movement, including one army transport, and `planNavalTransport` enforces the
  friendly-port ending, stacking and trench rules (`ukRapidDeployment.test.ts`).
- **Supply audit:** `isSupplySource` requires a controlled **home key** (a wartime second
  source may be an allied minor's, `alliedMinorController`), so an occupied foreign key such
  as Shanghai no longer supplies its garrison; 5.6.3's displacement is immediate via
  `rules.ts#repairBrokenLinesOfCommunication` (after each resolved pending decision, at
  `startWarManeuver`, and on the impulse boundary as the older-save fallback) —
  `supplyRule5_6.test.ts`.

## 6–7 Displays and tracks

- Stability, manpower, industry, territorial/colonial/Arab keys, reserve box, City of Light,
  citizenship/rights, India stability, TSRR and Jihad are typed and displayed; starts match
  the playbook/module cross-check, and the tables (stability VP/BM/card, industry card
  counts, key→manpower) are transcribed in `constant/powers.ts`.
- **Data corrections:** UK colonial keys start at **7** (not 9); the UK secondary-manpower
  track follows the printed boxes (1 at box 4, 2 at 8, 3 at 12, 4 from 17); four
  port↔naval-box sea links were added; Egypt is an independent minor with
  `minorHome: "Egypt"` (`data.test.ts`, `mapValidation.test.ts`).
- **Display bullets are all live:** `engine/characteristicsCoverage.ts` holds one entry per
  printed bullet — 39 `status: "live"`, zero `display-only` — the §33 audit layer (see §33 and
  `IMPLEMENTATION_STATUS.md#national-characteristics-enforced-vs-sub-clause-approximations`).

## 8 Alliance system — **Implemented**

- Alliance track boxes, committed/aligned state, card-driven shifts and the declaration
  shift — **implemented**. **8.1.1/8.1.2/8.1.3** live: neutral-box prohibitions, the
  UK-defender / Aux Armes exceptions, status-quo and Balance of Power paths, the
  committed-box step rule, 14.0's refusal penalties. **8.1.2's first bullet is
  engine-enforced:** `moves.ts#declareWar` and
  `engine/declarationTargets.ts#declarationDefenders` (`allianceDeclarationGate.test.ts`,
  6).
- **Shifting Alliances away-shift:** `effects.ts#shiftAllianceAway` pulled the second power
  toward the first on mixed track positions; each now moves away.
- MPIT influence and the 8.6 alliance resolution step (one d6 per positive marker +
  influence; differential ≥10 = two boxes; highest total first, ties by turn order; Italy
  rerolls ties) — **implemented** in `engine/effects.ts`; `placeMpit` spends 1 CP; the
  action-phase tie uses the same `allianceTie` pending.
- **8.4 three-player maximum is absolute.** Every chit write goes through
  `engine/alliance.ts#shiftAlliance`/`setAlliance` (20.9, A015/A111, 13.4.1/13.4.2, GW 29.3
  entry, A92 — pinned by `allianceDeclarationGate.test.ts`); only 8.2's forced defender
  shift is exempt, and the US and a unified Italy are not player powers.
- **8.2 declaration shift:** the defender moves away from the attacker; a both-neutral
  direction is the defender's choice, defaulted at maneuver start. A unified Italy's random
  shift and 13.4.1/13.4.2 abandonment/Seeking Aid are modelled. **Interpretation note:** the
  Aux Armes neutral-volunteer path (`limitedWar.ts#joinWarAsNeutral`) takes the
  deterministic Triple-Entente-first direction when both chits are neutral (no prompt
  there); the declaration and 14.2 paths do prompt.
- **A015/A111** complete their printed sequence: legal adjacent initial shift, an
  impulse-start neutral lock, and the conditional post-resolution WTT increase (allied >
  neutral players, or three players in an alliance; +1 only, Italy excluded); tied decisions
  keep the original actor and inciting card, and Italy's ties reroll.
- **8.3 / 16.2 harsh terms:** two actual treaty options against the losing primary shift
  both primaries apart at settlement completion; the both-neutral case rolls independently;
  the three-player cap applies; unused major-victory picks and ally-knockout terms do not
  count. One idempotent resolver (`harshTerms.test.ts`), bilingual public logs.

## 9–12 Cards and the action phase — **Implemented**

- **Data:** 100 action cards 13–112, 12 home cards, 10 GW cards, 49 National Goals
  (48 in the campaign); types 57 event, 23 mandatory, 12 response, 7 combat, 1
  mandatory-response; CP 24×1, 54×2, 17×3, 5×4.
- **Deck/prep:** printed decade build **58 / 11 / 10 / 8 / 13** (cards 13–70 / 71–81 /
  82–91 / 92–99 / 100–112); reshuffle, draw, optional random discard for +1 stability,
  initial deal. Turn labels 1–7 = 1850s…1910s; the 1860s and 1910s are **empty label-only
  bands**, so per-turn additions are 58/0/11/10/8/13/0. `prepBegin` calls `beginTurnDecade`,
  advances `G.decade` and passes the filtered `entering` list to `prepareDeck`; the first
  deal uses the printed 10.2 `cardsToDraw` formula.
- **Diplomacy (11.0/11.1)** — **implemented**: home-card selection, Metternich's Legacy on
  turn 1, the negotiation table. `showCard`/`hideCard` expose a card for that diplomacy
  phase (no rules effect). 11.1's transfer is a **formal agreement**: `proposeDeal` counts
  only, `respondDeal`/`counterDeal`, `settleDeals` drawing randomly in seat order at phase
  close (home cards excluded, publicly announced, unconfirmed offers lapse). The home-card
  choice comes after the table and is enforced (`finishNegotiation`, `chooseHomeCard`,
  `negotiationConcluded`). See [`NEGOTIATION.md`](NEGOTIATION.md).
- **Bot box (9.2 / 34.3.4):** the 2×3 box under each card's CP value is transcribed
  (`BOT_BOX` in `constant/cards.data.ts`, `CardDef.botBox`); 32 action cards print one, cards
  21 and 82 none, so no bot auto-plays them (`CORRECTIONS.md` §8). The bot honours B1
  Priority 1 step 3 (`botBoxEvent`) and 34.3.4, gated by `eventPlayability`.
- **Action:** CP/event play, mandatory handling, recruitment, fleet construction, naval
  movement, influence/diplomacy, minor alliances, EF build/move, pacification, forts,
  industrialisation, CP chain, redeployment (12.15, 15.2.4 march, 15.2.5 rail),
  declarations and land battles — **live**, with the simplifications below. **12.10 EF
  destination is enforced** (`efDestinationAllowed`) by move, bot and Orders panel.
  **12.1 forts:** a new fort needs a European space you control or occupy with a land unit,
  level = CP spent (1 or 2), an own fort upgrades one level for 1 CP, never past 2; 20.1
  offers only your own forts.
- **A16 Liberal Reforms** applies its no-new-armies restriction to the minor-ally build
  gate too. **H-GE-2 German General Staff** offers the printed
  response/combat-card-from-discard OR two ECs (stacked per 5.1.3). **H-FR-6 Aux Armes**
  takes French Intervention or Papal Influence from the discard and allows it
  immediately, once. `minorAlliance`/`gainMinorAlliance` recompute tracks at once
  (3.3.1).
- **12.11 pacification is complete.** `engine/pacification.ts#pacificationProblem` requires
  the power's influence marker (uncontrolled space) or control marker (12.11.2), a land unit
  present, no rebel army (12.12.1), and the printed once-per-space **per impulse** limit.
  A65's marker mode is the pre-roll window; its rebel half is a normal event
  (`playCard(..., "event")`, no roll). `rules.ts#reconcilePacificationMarkers` runs at
  impulse start: a land unit entering an uncontrolled space places the printed 0 marker (2
  in a naval base), removed with the last land unit; `SpaceState.pacificationMarker` records
  presence separately, so a controlled 0 marker costs its key. France starts with no
  colonial keys in 1850. Clearing Algeria's Pac 0 and converting influence in West Africa
  to control each restore one key immediately, in either order. Special counters: Graveyard
  of Empires 12+, Boers 11+ (`pacificationTarget`).
- **15.2 / 27.5's action lists are enforced** by `engine/phaseActions.ts`: 12.1's peacetime
  actions are refused once a limited war's maneuver step or the GW replaces the list, and the
  Orders panel disables the same rows with the printed reason; 33.3's Third Republic grant
  stays spendable on 12.7 during the war.
- **13.4.4 Attacking China (errata):** the Qing army is placed at full strength in the
  targeted key and the aider gains a +1 card marker. **12.4's refit**
  (`refitNavalUnit`: 1 CP, friendly port, no naval box/enemy port/limited war; the GW
  uses 27.5.4 `gwRefitFleet`) and **placement** (controlled **territorial** home key on
  the **main map** with a port) are enforced before CP is spent; the Orders panel
  mirrors both gates.
- **Foreign-affairs markers (4.8 / 12.5.1–12.5.3 / 12.6 / 12.8 / 12.9):** one gate in
  `engine/foreignAffairs.ts`, read by moves and the Orders panel.
  - 12.5.3 diplomacy markers only in minor power spaces: player spaces, `the-south` and
    `IT` refused (4.6.2: both are major powers); Qing China barred; the South needs the ACW;
    Japan none before Meiji (3.4.6); an independent India none (33.2.2); a minor holding its
    namesake space takes the marker there.
  - Diplomacy needs **no LoC** (5.6 lists one only for influence). 12.5.1 influence needs
    an uncontrolled land space; the 12.5.2 African cap and LoC remain, and for this action
    only the LoC may pass through an allied minor's spaces (`hasLoc`'s
    `throughAlliedMinorSpaces`).
  - 12.8 allies only from your own diplomacy marker, one player per minor, 4.2.1's
    five-ally cap (counted per minor). 12.6 removal is own markers only: the
    Berlin-Conference and "another player's unit present" bars are influence-only.
  - 12.9 "flip any one ally marker" — **any** player may, and the marker keeps the ally's
    owner. 12.9.1 Naval Supremacy: in a port adjacent to a box where the acting player has
    **more** naval units, the flip costs 3 CP instead of 4 (`navalSupremacyPort`, strict
    majority; a tie, a landlocked minor and an unallied minor stay at 4).
- **Response cards:** live at an action impulse start, a limited-war maneuver impulse, the
  limited-war alliance step (A063/A064) and a GW maneuver impulse. `responseWindowFor`
  requires the active power (every belligerent at the alliance step), no pending decision,
  no battle and no CP/action spent this impulse; `responseCardEligibility` enforces
  `warOnly`/`gwOnly` and A063/A064's windows (combat cards and GW-06 rejected). Per-card
  triggers via `responseTriggerBlock`: A44/A89/A109 need the recorded stability/lost-war
  trigger; A67's faces need WTT 5; a crisis incited by A105 at WTT 5 is refused; A65's grey
  box is an ordinary event (`no-reduced-rebel`); A066 is a combat card; A063's
  free-deploy/extra-reserve clauses run through deploy-reserves.
- **Combat-card window:** after support declarations, attacker then defender, before dice;
  a post-dice window handles GW-05/GW-06. Data-driven: all seven printed action combat cards
  plus GW-03–GW-06; A061 applies its +2 and no-mines clauses together, A066 chooses no-mines
  or a +1 to either side.
- **A058 Siege Guns:** enemy fort only; reduces it two levels before dice and queues the
  end-of-battle draw; if the fort was the only defender the battle ends before dice and the
  attacker advances.
- **A059 Flank Attack:** attacker-only; one step loss on an enemy army (never an EC/EF)
  before dice plus the extra draw; removing the last step is a battle-level **decisive
  victory**, not a war-level major victory (`G.war.victor` unset).
- **A062 Miscommunication:** explicit choice of a space that cannot support; denies it for
  the battle, strips committed support, recomputes BDRM; a decline reopens the choice;
  queues the extra draw. **Extra draws:** A060/A061/A058/A059/A062/A066 queue
  `battle.extraDraws` (A043 too, except its discard-pile play), drawn by `finishBattle`
  even pre-dice.
- **GW-05** both modes: post-dice side choice, one reroll per battle, recomputed
  differential/losses; its event mode flips one facedown in-front card (once per
  impulse). Typed `response`; consumed into `G.gw.discard`. **GW-03/GW-04:** placed face
  down in front of the opponent after battle, never discarded or redealt; planning flips
  them up; a power may hold both.
- **Card-text specials:** A043 needs a German EC and may be played from the discard by
  discarding a hand card (no extra draw); A061 is removed and replaced when drawn after
  Dreadnoughts; GW-06 can be marked face up.
- **Saving a card (12.0).** UK may save two and others one, counting response
  and combat cards. A successful card play resets consecutive passes.
- **Every card is a CP card (12.0/12.1):** response and combat cards are spent for CP
  like any other; only their *event* modes are window-bound. A mandatory event has no
  plain CP mode — its event resolves first, then the CP. The single restriction is A105
  Impulsive Ruler ("3 or fewer cards in hand", `cpPlayability`, `impulsive-ruler-hand`);
  `cardAvailability` and the bot use the same predicate. 9.1.5's compensation: resolving
  A105 clears the mandatory CP, raises WTT by 1 and draws (`impulsiveRuler`).
- **Free colonial CP (A088 / UK-3):** `rules.ts#spendColonialCp` drains
  `flags.freeColonialCp` first; `moves.ts#requireColonialCp` is the shared payer for the
  four printed colonial actions and restores the grant when refused; the Orders panel
  enables those rows.
- **CP chain (12.14): implemented.** `cpChain` holds up to two cards; a chained mandatory
  event resolves immediately (active player controls it). Later the player must **play a
  card for CP** (`useCpChain(cardId)`), its CP joining the chain, the single action capped
  at 4 CP; the funding card is not one of the two (errata); cards stay face-up and are
  discarded at phase end, CP not carried over. `spendCpFor`/`requireColonialCp` mark the
  one funded action, which may itself cost more than one CP (up to the printed 4); a
  second action is refused (`cpChainRules.test.ts`). Each power retains its own
  spent flag until phase end, including on outbreak. Chained cards cannot industrialize.
- **Industrialisation:** card + end-phase roll (`d6 + CP + DRM` vs 5; RU/OT 6),
  `autoIndustry` carrying a failure; the home card may serve as the industry card and returns
  to the home slot after the roll; `resolveEnd` uses `industryTarget`/`industryRollNeeded`. A
  mandatory event in the slot still triggers, with no CP (12.13 *Important*). **12.13.1
  Ottoman Industrialization:** the Ottomans cannot use their own cards (33.6) and only OT-11
  Modernization fills their slot — every other power is asked in seat order to gift a card
  (true CP announced); with any offer the Ottomans **must** accept, the giver draws a
  replacement, the auto chit survives, a gifted mandatory event is conducted without CP, and
  only a no-offer round spends the home card for 3 CP. Branches:
  `effects.ts#openModernizationStep`, `resolveCardDecision` (`modernizationNoOffer`,
  slot-full path), `economy.ts#industryTarget`/`industryRollNeeded`/`autoIndustrySuccess`;
  pinned by `ottomanRecruitmentUi`, `cardAvailability`, `cardEventSettlement`.
- **Card targets:** explicit validated choices for Second Opium War, Rebellions in China,
  Berlin Conference (incl. 12.5.2/12.6), Urabi Revolt, Moroccan Crisis, Naval Arms Race,
  High Seas Fleet, Empire of the Sun, The Balkan Wars, Submarines, Political Pressure,
  Exhaustion, Nicholas II (A093) and The Young Turks; older ones for Diplomatic Incident, Chinese
  Intervention, Decline of the Qing (A094), The Great Game (A038), French Intervention, Loose Grip,
  Nationalist Uprising and Mahdist War; Quagmire/Divide and Conquer also prompt; A13/A14
  need a player-controlled unmarked space; A025 asks for the +2 space and rolls; A037
  follows the five spaces' restrictions; A097 chooses the 0 WoI marker (20.8). The printed
  "OR" cards (A045 A048 A051 A052 A068 A073 A107 A109, GW-01, AU-7) open real choices
  (A073/A107 sequentially); A039 offers the UK's 3/4-CP discard-to-ignore, A069's removal
  is turn-conditional (`removeFromTurn`), A072 places the squadron, A099 grants its
  first-card dreadnought; A48/A95/A112 ask which nationality receives rights or citizenship
  (A48's 4+ attempt offers rights-holders only). A27 Foreign Investment returns a replaced
  industry card to its discard pile or home slot (`foreignInvestment.test.ts`). Detail:
  [`CARD_EVENTS.md`](CARD_EVENTS.md); boundaries: `IMPLEMENTATION_STATUS.md`.
- **Card audit rounds (2026-11-26, `auditRound3.test.ts`, 12):** A051 Polish Revolt places
  its armies **once**, in two victim-controlled spaces the actor picks (a lost-rebel record is
  reset); A049 keeps AU's pre-annexation National-Goal count for Bavaria
  (`engine/victory.ts#ngMinorAlliesOf`); A110's −1 VP is provisional and refunded by
  `outbreakGreatWar`; A105 is admitted to the response window while `wttIncreasedTurn` stands
  (CP mode closed; 9.1.3 timing as A44/A89/A109). Batch 2 (`cardsPartialFixes`): A073 asks
  every player in print order; A020 allows any allied minor and flips the marker (12.9);
  A053 (errata) places two rebel armies by choice in OT Balkan spaces, Istanbul barred,
  waiting for the crisis roll (23.1, `crisisFlow`); A064/A065/A078's choose clauses are
  player choices (`responseAlliance`, `nationalityIntegration`, `egyptKeyType`); card 74 repeats
  the seat order until Africa is fully marked; H-AU-7/H-AU-8/Nationalist Uprising/A087 resolve
  their printed choices; H-RU-10's one-EC limit rides on `rules.ts#FreeCpGrant`
  (`godSaveTsarEc`). Helpers: `nonPlayerPlacementLimits`, `cardTargetChoices`,
  `cardEventDefects`, `flagEnforcement`, `turnDurationFlags`.

## Information security (playerView)

- `game.ts#playerView` calls `engine/privacy.ts#redactForView`; secret moves are
  `redact: true`; framework undo is disabled (`disableUndo: true`). **Implemented.**
- Local hotseat and solo shells add a one-step undo via `engine/undo.ts` (`withUndo`); the
  snapshot lives in the `ieUndo` plugin state, never in `G`; each client sees only
  `{available: boolean}`; the undo restores `G`, core ctx and the PRNG, and skips bot moves.
- Each seat sees only its own hand, goals, goal deck, GW card and per-power flags; opponent
  zones become `handCounts`/`goalCounts`; `pending`/`pendingStack` details go only to the
  deciding seat.
- Card-naming log arguments are masked for non-owners **unless the printed rules play the
  card in the open**: 12.0/12.1 `cardPlayed`; 9.1.2/9.1.3 and 27.2
  `responsePlayed`/`combatCardPlayed`/`gwCardPlayed`; 12.13/12.14
  `industrializeCard`/`cpChained` (an 11.1 gift is random, so `cardGiven` stays masked);
  26.1 `gwCombatCardFaceup`/`gwCombatCardFlipped`; card notes (`noLegalTarget`,
  `unhandledSpecial`, `gwTurnZero`) and `incitingCard` name the played card. Saved, randomly
  discarded, drawn-and-removed or refused cards keep the mask.
- `faceupCombat` exposes face-up GW combat cards; `G.gw.combatCardsInFront` identities are
  public even facedown; spectators see no private zones or details. **Caveat:** per-power
  flags use a `PUBLIC_POWER_FLAGS` allowlist, not a full public/private split, so a new flag
  must be added to be visible.

## 13–17 Limited war — **Implemented**

- Declaration validation (aim/objectives before CP), war aim, CP war budget (card CP +
  industry), **13.7's one defender card**, ally calls, initiative,
  march/rail/naval/land-battle/deploy/reserves, surrender, treaty chooser, truce and
  demobilisation are **live**; residual fallbacks are under **Fallbacks** below.
- **A081 Conquest of Central Asia:** 17.0's demobilization leaves one Russian reserve army
  in Asia (`limitedWar.ts#returnReserveArmies` skips it) and the peacetime 20.5 step
  eliminates one standing off-Asia; "the Asia submap" is read as `region: "asia"` (a
  main-map space), since the panel reading would eliminate the very army the card places.
  Coverage: `auditRound3.test.ts`.
- **Step ownership (4.4):** aim and maneuver start belong to the attacker, a maneuver
  impulse to one belligerent (`holdsWarImpulse`), settlement at 15.0's all-passed
  boundary; panel and moves share the helper.
- **Live details:**
  - `declareWar` uses `validateWarAim`; conquest applies the WTT/stability penalty; the
    attacker's starting control is snapshotted. 4.9.3's "player actions" WTT trigger is
    live (`openCrisisDecision` with no inciting card when the 13.3 penalty lands on 5);
    12.17.1 still forbids a fresh declaration at WTT 3+ (`conquestCrisis.test.ts`).
  - `startWarManeuver` computes `war.initiative` (card CP, GE Bewegungskrieg tie-break,
    industry, seat-order fallback); A063 moves the player to the front.
  - `deployReserves` (15.2.3): one CP, half industry rounded up (1–3), a
    controlled/occupied main-map space with a land-only LoC, no attack/support/move that
    impulse; A063 makes the first free and adds one army (cap three).
  - **15.2.4 / 15.2.5** (`engine/wartimeMovement.ts`): a march is one space, or two over
    clear connections, stopping at an enemy land unit, enemy fort or neutral territory; a rail
    move traces an unlimited friendly-only path and spends one half-industry slot
    (`ceil(industry / 2)`, min 1) per army. `redeploy` logs `wartimeMoveRejected`;
    `components/legalTargets.ts` draws the rings from the same planner; peacetime keeps
    12.15's unlimited redeployment. **19.11** attaches here
    (`combat.ts#resolveDeferredNavalWork`).
  - `war.treaties` comes from the chooser; realignment with several legal minors opens a
    `treatySpace` follow-up (`context.kind = "minor"`).
  - `resolveWar` classifies major/normal/defensive/negotiated/white peace and ally
    knockout, opens `treatyOption`, and demobilises; demobilisation returns reserves,
    records the war in `G.wars`, clears `G.war` and hands the action phase to the winning
    side; `resolveEnd` counts truces down.
- **Live additions.** Ally calls check opposing truces at invitation and acceptance.
  Ordinary treaty options can target eligible enemy players, subject to the
  non-primary cap and negotiated consent. Beneficiary restrictions and dedicated
  knockout picks remain separate. Demobilisation uses player prompts.
- **Fallbacks and interpretation notes:**
  - 13.5's minor-with-player-ally rule is live; treaty beneficiaries are player powers and
    independent minors (not arbitrary neutral minors); the both-sides-knockout white-peace
    order is negotiated (initiative fallback); a decline can skip optional picks. The
    final initiative tie-break is a die roll-off (`initiativeRollOff`).
  - **16.2.4/16.2.5:** righteous defense honours the defending major victory's occupation
    exemption and returns homes to their allied owner, keeping LoC and knockout-target
    checks; colonial cession uses the losing power's owned-land connection to its capital
    (3.2.1); space-choice continuations preserve beneficiary and knockout target
    (`treatyTerritoryRules`).
  - **Living Rules v1.1 16.2.4:** acquisition validates the post-cession peacetime LoC;
    home-return restores the actual owner; minority liberation is an explicit
    space/nationality choice with AU citizenship, ally-cap, permanent-minor and
    knockout-target guards; dynamic independent homes survive reconquest
    (`righteousDefenseV11.test.ts`).
  - **15.5 surrender:** an attacking primary's offer opens a defending-primary
    accept/refuse decision; refusal preserves the impulse; defender surrender stays
    immediate (13.6); a lone minor never owns a prompt (`surrenderConsent.test.ts`).
- **Audit closures:** 13.4.3/13.4.4, 17.0's errata displacement, 15.5/16.1.3(2), 13.4.5,
  16.2's non-primary cap and 15.0's pass rule are pinned above (see **Partial-section
  audit**); 13.2.1, 13.4.4's aider marker, 15.2.2 and 16.1.4/16.1.5 run
  `italianUnificationWar.test.ts`, `jointNaval.test.ts`, `warPeaceAgreement.test.ts`;
  unified Italy in a limited war — 14.0, 15.4.1, 15.6 — `italyLimitedWar.test.ts` (6),
  `italyMilitary.test.ts`.

## 18–19 Combat

- Land combat: CRT, BDRM, support (full/half, two spaces), elite units, losses (18.6
  main-force first), EC/EF elimination, retreat, advance, forts, trenches, machine guns,
  hydraulic recoil, stability DRMs, A043/A058/A059/A062 with end-of-battle draws, the GW-05
  reroll, the GW-03/04 lifecycle, 18.8 follow-ups, minor-defender windows — **implemented**
  in `engine/combat.ts`; only the notes below remain.
- **18.5 Machine Guns / Hydraulic Recoil:** machine guns floor land dice at 3 for non-rebel
  units only (`combat.ts#machineGunsApplies`); hydraulic recoil applies the `**` row (both
  +1, mandatory) and `*` row (victor chooses, `hydraulicRecoil` pending); both permanent.
  **A078's elite bonus:** a committed EC/elite colonial EF/Zouave gives +1 after the
  combat-card windows (`combatElite`), counter destroyed after a non-rebel battle
  (`engine/eliteBonus.ts`); only elite colonial EFs and the Zouave always carry the clause, an
  ordinary EC once A080/A091 is in effect. ECs never take step losses (18.6.2), and an eliminated army
  takes its EC (and EF) with it. The bonus is pre-war, not offered in the GW.
- **12.16 land-battle legality:** outside wartime only rebels are legal; in a war the
  defender must be an enemy player or a non-player power the declaration (13.4) made a belligerent
  (`rules.ts#legalLandBattleTarget`, shared with the target ring).
- Minor-defender support (18.3.2): a controller gets the defender support and combat-card
  windows, an independent minor auto-commits and skips them; the defending minor's armies
  are full FP, the controller's and other minors' halved; both sides capped at two spaces.
- Naval combat: naval dice, dreadnought/squadron FP, a defending fort's FP, mines in a
  defended port, the combat-card window — **implemented**. Mines resolve after the
  pre-dice window so A061/A066 can cancel them (`navalPortContinuation`, `portMinesAll`).
  19.7–19.9 retreat/occupation/port-fort, GW-06's no-retreat and **19.11** are live.
- **19.11 displaced naval units:** entering an enemy port with ships queues
  `combat.ts#queuePortNavalDisplacements` (immediate adjacent-box displacement so 15.3
  occupation proceeds; `G.flags.portDisplacementQueue` with
  `parsePortDisplacementQueue`/`setPortDisplacementQueue`/`portDisplacementQueuePending`).
  `resolveDeferredNavalWork` runs at action close, opens the 19.1 interception window first
  (`openNavalInterceptionWindow` with `{displaced, port}`), then fights with the displaced
  ships as `attackerUnits` and **no** 19.2 avoidance, draining one entry at a time and
  falling back to the 15.1 `navalStartQueue`. Pinned by `displacedNavalUnits.test.ts`.
- **Live additions:** 19.10 amphibious assault, 19.1 interception, 19.2 avoidance (defender
  destination choice, DRMs, split-port fallback, failure −1), 28.1.2 intra-space battles and
  the adjacent-attack ban, 28.1.5 first-space restriction, movement-end stacking/port
  capacity, minor-owned broken-LoC penalties (28.1 trenches are in §24–32).
- **Remaining interpretation notes (not missing features):**
  - 19.5's non-port DRM entries apply in `beginNavalBattle`; 19.4/19.6
    dreadnought-majority losses via `recordDreadnoughtRequirement`/
    `withDreadnoughtPriority`; 19.1's interception is destination-contact, opening for
    12.3 transports at their first transit box (`firstTransitInterceptHop`); 19.11's
    window is that same 19.1 window at action close.
  - 19.1 keeps the interrupted movement for ships left at sea after a partial 19.8 port
    move, and since the March 2026 errata only after a **decisive** victory; the 19.4
    mine-retreat choice is unconditional; a force that cannot retreat is eliminated
    (19.7); defenders cannot retreat into the attacker's origin box.
  - Split retreats enumerate up to 512 assignments; 19.8 port splits up to 512 options
    with a complete per-unit chooser above. Interception battles cannot be avoided (19.2);
    an unescorted transport alone opens no battle, so no 19.6.1(2) elimination.
  - 19.5 provides no adjacent support in naval battles; only naval units and a defending
    fort add FP.

## 20 End phase — **Implemented**

- The live end phase (`beginEndPhase`, `resolveEnd` as one-shot driver) walks
  `engine/economy.ts#endPhaseOrder()` and suspends on printed choices: **20.1** one army
  step or protection for one own level 1–2 fort per player in seat order; **20.2** fort
  decay (maintained forts and the Indian fort exempt); **20.3** non-player build box (Poland
  2; Italy through the 22.4 plan); **20.4** naval return, owner-chosen nearest port on ties;
  **20.5** owner-chosen trimming over final manpower; **20.6** industrialisation; **20.7**
  truces; **20.8** WoI progress/independence with displacement, −1 stability and the 0→+1
  flip; **20.9** alliance resolution (player choice on a tie); 20.10 WTT −1; 20.11 NG draw
  (turns 1/3/5) with the return-a-Goal choice; 20.12 turn/decade advance and the turn-7
  finish. `endPhaseTurn` keeps the first drawn Goal only while the NG choice is undecided.
- **A026 Chinese Intervention (20.12 deadline):**
  `moves.ts#resolveQingInterventionDeadline` runs at the top of the 20.12 step while `G.turn`
  is still the play turn — a surviving Qing army loses its unit and rebellion, the space its
  control marker (`qingInterventionExpired`), and the owner's choice opens as the
  `qingPenalty` pending (declining takes the printed stability default, so an unattended end
  phase cannot stall). `a26QingIntervention.test.ts` (4).
- **Audited against pp. 41–42 and the March 2026 errata:** step numbering, the 12.12
  obsolescence/maintain-one-fort sentence, 20.3's build-box rules and 20.4's "nearest
  friendly port" wording match. **Interpretation notes, not gaps:** 20.1's "skip" is offered
  only when no benefit exists and protects only own forts; 20.3's Italy `heldBack` counters
  are the 22.2/22.3.1/4.2 ceiling; 20.4 leaves a ship at sea when every legal port is full
  and treats a friendly port with enemy units as unfriendly; 20.11's keep-one defaults to the
  first Goal. Pinned by `endPhaseSteps`, `endPhaseResiduals`, `navalEndReturn`,
  `manpowerTrackChoice`, `ngDrawShuffle`, `ngLimit`, `italianRebuild`,
  `minorBuildIndependence`, `industryCeilings`, `economyIntegration`, `polishLimits`,
  `components/phaseSteps` (175 tests, 16 suites).

## 21–23 Rebels, Italy/Poland, crisis

- Rebels, per-space WoI state, control denial and rebel armies — **implemented** as state
  plus card/GW events. 21.1's key penalty applies in `recomputeTracks` while a rebel army
  is present; 21.0's elimination-under-a-WoI-marker rule is in `removeUnit`.
- **A051 Polish Revolt placement:** armies placed once, by the actor, in two
  victim-controlled spaces (the print names no nationality); a lost-rebel record is reset
  (`auditRound3.test.ts`).
- **Rebels in wars of liberation (13.1.1 / 21.2 / 21.4):** 21.4's first strike
  (`combat.ts#landBattleForces` strips rebels from the defence when an enemy-power unit
  defends too; a rebel-only space stays the legal 12.16 battle); 13.1.1's friendly rebels
  (`rules.ts#hostileOwner` gains the liberation check, `legalLandBattleTarget` follows);
  21.2's occupation-for-the-attacker (`limitedWar.ts#spaceHeldBySide`, `locFriendlySpace`,
  `recordOccupation` marks the side's occupation beside friendly rebels).
  `liberationRebels.test.ts` (9).
- Italy: Italian Minor Power Table, unification roll, Kingdom table and units —
  **implemented** (`engine/greatWar.ts#italyTable`):
  - 22.1 A Lost Dream (≤0) removes IE-A030; 22.1.1 Uprising unifies immediately when no
    Italian space is player-controlled, else places the Italian Rebels; 22.1.2 Petition
    removes an allied minor's marker and sets `italyPetition` +1
    (`placeItalianUnificationCardMarker`/`applyItalianPetition`); 22.1.3 Internal Italian War
    through the 4.2 pool (`applyInternalItalianWar`); 22.1.4 Nationalist Wave takes the two
    named keys then rolls; 22.1.5 `italianUnificationRoll` applies the printed DRMs (+2 no
    player-controlled Italian space, +1 per space held by the strongest Italian minor, the
    unification-box +1). The "+1 per **key**" count agrees in practice; the dominator −2 DRM
    applies.
  - 22.2 `unifyItaly` flips the marker, converts Italian spaces (Rome included) to `IT`,
    strips markers, removes minor units, grants three armies + one squadron, runs the 22.4
    redeployment.
  - 22.3.1 Kingdom table 1–2 (2 neutral MPIT), 3–4 (control marker on an uncontrolled naval
    base), 5–6 (`grantItalianReinforcement`), 7+ (`resolveItalyOttomanWar`, ≥4 to win,
    Tunisia/Libya choice, "treat as a 5" fallback); the allied clause shifts Italy's chit to
    neutral (`setItalyAllianceBox`/`italyAlliedToOttomans`).
  - 22.4 `greatWarFlow.ts#redeployItaly` uses
    `rules.ts#italianRedeployPlan`/`italianArmyDeploySpaces`/`italianNavalDeploySpace`: Rome
    first, up to two frontier spaces, then the rest; the squadron to Naples, or Piedmont (the
    same plan drives the 20.3 rebuild). Ceilings: `ITALIAN_ARMY_COUNTER_MAX` = 5,
    `ITALIAN_EXTRA_NAVAL_MAX` = 2, plus 4.2's `IT` rows.
  - **22.4's lone-defender clauses** (`engine/italyMilitary.ts`, from
    `moves.ts#startWarManeuver`): `displaceItalyForLoneDefense`,
    `deployItalianReserveForGoal`, `italyWartimeCommander`
    (`greatWarFlow.ts#italyCommander` outside the GW). "Treat Italy as 1 industry" applies
    to deploys (`limitedWar.ts#deployReserveLimit`) and rail
    (`wartimeMovement.ts#railAllowance`/`planRail`). Naval order is exactly
    Naples-then-Piedmont.
  - Tests: `italianMilitary` (5), `italianInternalWar`, `gwRuleGaps`, `italianRebuild`,
    `greatWarIntegration`, `italyRandomShift`, `italyRomeRedeploy`.
- Poland (22.5) — **implemented** in `engine/poland.ts`: `POLISH_STANDING_COUNTERS` = 3,
  `POLISH_RESERVE_ARMY_COUNT` = 2, `polishArmyCap` (controlled Polish spaces +1),
  `polishArmyTotal`/`polishMapArmyCap`, `polishReserveIds`/`polishReserveDeployer`,
  `polishRecruitDecision` (+1 key build limit), the 20.3 two-step rebuild and the TSRR
  interaction, wired via `moves.ts#polishRecruit`/`deployPolishReserve`, the end-phase
  induction and `registerPolishIndependence`; pinned by `polishLimits`, `polishRecruitment`,
  `polishCap`, `foreignAffairs`, `ottomanRecruitmentUi`, `pacificationAndDecline`,
  `fortConstruction`. Printed 22.5 says Poland follows normal minor power rules plus three
  special ones, so the minor-power machinery is the correct driver.
- Crisis: **the printed 23.0–23.5 table is implemented** (`engine/crisisTable.ts`, live
  `crisisRoll`): every row/column, the Balkan States table, the `*`/`**`/`†`/`>6` footnotes,
  23.3/23.4 results, 23.5 neutral joins with the three-player limit, conference once/reroll,
  the blamed incident driving 25.3 Italy, A067's +2 DRM. Minor powers drawn into the GW
  are recorded as belligerents (`gwMinorBelligerents`) as well as ally markers. **Remaining:**
  a step-2 conference on the Powder Keg/Balkan Wars rows is treated as "no respondent";
  some rows need the inciting card to raise the WTT.

## 24–32 The Great War — **Implemented**

- Outbreak through crisis roll, alliances, National Goals, national will, the order, GW
  cards, budgets, planning → maneuver → winter, blockade, colonial war, neutral entry,
  turn-5 limit, elimination and victory are **live**; remaining defaults are under
  **Fallbacks** below.
- **Live flow (`engine/greatWarFlow.ts`):** `beginGwTurn` reshuffles the GW discard (26.0),
  deals GW cards, marks combat cards face-up, resets budgets (`max(2, industry)`, FR Second
  Empire +1) and planning flags. `startGwManeuver`/`advanceGwImpulse` run the order;
  `"bonus"` slots open an alliance member/pass choice, the last ordinary pass still
  processing later bonus and US/Italian slots; 30.1 permits multiple markers for one
  alliance. `performGwManeuver` validates deploy, draft, refit, march, rail, naval, joint
  naval and land battle, each costing one budget. `resolveGwWinter` runs blockade, colonial
  war, 29.3 neutral entry, elimination, the turn-5 limit and the next planning step.
- **27.1–27.3:** `engine/gwImpulse.ts` shares the one-budget-action allowance with all live
  maneuvers, transport, cards, controls and the bot; a card funds an immediate distinct
  non-land-battle action; GE's free deploy is separate; finishing is distinct from passing
  an unused ≤2-budget impulse; Exhaustion resolves its event and bonus and activates only at
  impulse end. **27.7 / 27.4:** actions clear the consecutive-pass history, turn-end checks
  reject premature winter, and neutral players get event-only impulses with serializable
  continuation. **27.5.1/27.5.3/27.5.4:** refit needs a LoC, fleet refit a friendly port, and
  the 1-CP EC move attaches to a supplied friendly army.
- Planning CP transfer (`gwTransferBudget`) is allied-only, one CP, once per donor, with a
  LoC. GW combat cards come from `gwCard` and face-up cards in front, including the
  post-dice GW-05/GW-06 window; face-up cards are public via
  `G.flags.gwFaceupCombat`/`revealGwCombatCard`. Planning flips in-front cards up;
  GW-03/GW-04 stay in front and are never redealt; GW-05/GW-06 go to `G.gw.discard`.
- **Fallbacks and interpretation notes:**
  - US and Italy entry are live through GW #2 (`majorEntryOptions`/
    `resolveMajorPowerEntry` → `enterGwAlly`), an entered major taking its own impulse on its
    own budget. 25.3 Italy is live (`engine/italyEntry.ts`, `resolveItalyAtOutbreak`):
    chit-based entry (neutral out / aligned 4+ / committed automatic / a blamed incident
    forces the join), the Kingdom on the map, 25.4's 1 stability at 0; 32.1's Mexico/Canada
    exit restriction is live. Major slots recur each cycle with their own budget, pass
    history, commanded units and upkeep; controlled minor armies/fleets move through the
    controller's paths.
  - 32.4 GW non-player declarations (`engine/gwNonPlayerWar.ts`): declaration during an
    impulse, the opposing alliance's ally marker (agreed member or die-roll fallback), a
    neutral marker holder asked to join (`gwNonPlayerJoin`); `G.gw.nonPlayerBelligerents`
    is read by `hostileOwner`/`legalLandBattleTarget`; 30.2's effective minor elimination
    marks the row and inherits its marker.
  - 30.2 / 32.1 / 32.2 / 29.1.1 US and Italian stability and surrender are live
    (`engine/gwMajors.ts`), including immediate surrender at 0; Italy's "Rome taken"
    surrender uses `constant/spaces.ts` `rome` and `gwMajors.ts#ITALIAN_CAPITAL`. 30.0 key
    loss (−1; RU Scorched Earth absorbs the first) and recapture (+1) apply on a GW land
    advance (`applyGwKeyCapture`).
  - **29.3 neutral entry is a player choice:** each living neutral picks a legal alliance
    (three-player cap) or stays out; multiple neutrals roll off; a joiner gets free
    redeployment, deploy-reserves and the next slot, a stayer one bonus CP.
  - **30.1 capital-occupation surrender:** AU/RU/OT need capital and subcapital; occupation
    is immediate and idempotent; the chit is removed, the slot becomes a bonus impulse for
    its alliance, minor ally markers reassigned. **22.4** places one army in Rome, two on the
    frontier, the squadron in Naples/Piedmont; **15.6** records an ally knockout on capital
    loss. **28.1** trenches are live (`beginGwTurn` at GW turn 1; attacks need a full-strength
    army and cost the extra step; support halved; GW-06's no-retreat clause keeps a
    losing same-space attacker in place so the marker can shift to defender advantage,
    `trenchCreation.test.ts`); the old `greatWar.ts#beginGwPlanning` helper is gone.
  - **29.1 blockade** tracks the set from capital→naval-box LoC (Baltic/Black Sea endings; RU
    Pacific needs the TSRR; hops respect a closed Suez and a refused Dardanelles), cuts each
    maximum industry by 1 per GW year (floor 3); the US North Atlantic check is part of the
    winter result. 4.9.4's "RU and its allies" reads the running war
    (`blockade.ts#ruWarAlly`; `blockadeNeutralRu.test.ts`).
  - **29.2 colonial war** applies the EF/elite/army/naval-supremacy modifiers, opposed rolls,
    losses, territorial transfer, UK/RU stability and the 1/3 bonus CP at the next planning
    step; transfer LoC applies the same Suez/Dardanelles gates; loss choice, transfer and
    bonus-CP split are live pendings.
  - **Round-8 additions:** 30.0 charges −1 stability for a lost dreadnought and counts
    committed supporting armies for the decisive-force threshold; 31.0's second defeat
    condition ends the GW at winter or any battle's end; 29.3's free redeployment moves all
    of a neutral's land units.
  - Multi-ally treaty allocation, the ally-knockout chooser, independent-minor and
    colonial-cession beneficiaries and the negotiated white-peace order are live; arbitrary
    neutral-minor beneficiaries remain a gap.

### 2026-11-23 scenario-start audit

- **GW scenarios now start in the Great War.** `prepBegin` no longer overwrites a scenario's
  `gwPlanning` with `G.phase = "prep"`; it hands a GW-turn-0 scenario to `gwPlanning`, and
  `beginGwTurn` runs once the opening decisions are answered.
- **Alternate-GW:** step 2 build points are live (`gwBuildPoint`), budgets computed after the
  boosts; steps 3–4 via `scenario.ts#applyAltGwUncontrolledSpaces` (printed uncontrolled keys
  in GW turn order, UK two per placement, LoC as the deterministic default) then
  `recomputeTracks`; step 5 via `placeAltGwInventory` (port capacity 4, stacking, "2 armies
  per space", "2 naval units per submap", unified Italy by the 22.4 order).
- **25.7 alternate order:** GE's alliance first, else the UK's (then FR/AU/RU), with 25.7.1's
  bonus chit before the larger alliance's last slot; alt GW 3 starts `UK, FR, OT, RU`.
  **25.5/25.6/25.6.1/25.6.2:** the Outbreak choices belong to the deciding seat (25.5 draws
  3, keeps one; 25.6 boosts one track each, capped per track; 25.6.1's UK EC joins the named
  on-map army, a non-UK EC a holding-box reserve army). Bots keep the deterministic pick;
  bands read VP adjusted by stability; pacification markers clear at the step's end.
- **Scenario printed status is live:** `italy.unified` writes `persistent.italyUnified`;
  printed minor allies are `allyMarkers`; Poland's reserve army sits in its 22.5(1) box; the
  tutorial's Rapid Deployment is recorded as accounted for; the alternate pages' "team that
  wins the GW wins the game" is enforced by `altGwVictoryOnly`.

## 33 National characteristics

All six displays' characteristics are transcribed and shown.
`engine/characteristicsCoverage.ts` holds one typed entry per printed bullet — **39 `live`,
zero `display-only`** — pinned both ways by `characteristicsCoverage.test.ts`. The
enforced-vs-sub-clause table is
`IMPLEMENTATION_STATUS.md#national-characteristics-enforced-vs-sub-clause-approximations`.
Summary:

- **GE:** Bewegungskrieg's tie-break and GW first move; unification conversion; +1 manpower;
  Continental Focus pacification 2 CP and the 2/2 naval cap until unification; **Superior
  Staff Work**, **German Confederation**, **Zollverein**, **Blood and Iron!** (full Zollverein
  home/source treatment remains limited).
- **UK:** no reserve armies; global pre-GW army limit; separate British / Indian /
  Commonwealth build locations, refits and **5 / 4 / 1** counters; starting 1st Army +1 DRM;
  India card/DRM; Crown Jewel; pass/save at two; Indian armies limited by colonial manpower
  at build and auto-displaced at turn/war end; Indian Fort exemption; **India independence**
  (33.2.2); the **March 2026 errata clause** — occupation of India *or* Bengal (or both)
  flips the marker unstable or grants independence
  (`engine/effects.ts#settleIndiaOccupation`, applied by the `recordOccupation` wrapper, the
  `finishBattle` tail and impulse upkeep; `indiaOccupation.test.ts`); **Rapid Deployment**;
  **Join Your Country's Army!**; **Maintaining the Status Quo** and the **CW army**;
  treaty/event writes into independent India rejected; **13.4.1/13.4.2** live.
- **FR:** City of Light; Second Empire → Third Republic (stability ≤1 or lost war outside the
  GW); +1 GW budget; Third Republic 2 free CP; Zouave +1 DRM/pacification, 1-CP Algeria
  rebuild; the card-driven `lostWar` switch and Napoleon's Legacy reveal.
- **AU:** Metternich; Dual Monarchy and turn-2 add-to-hand; 3 CP Reforms/Expand Citizenship/
  Incorporate; full Unstable Situation discard-or-marker choice (private pending); A New Way
  Forward; Continental Power pacification; Bind Them Together; unification wars on citizen
  nationalities and Arbiter of Italy targets (`auWarAims.test.ts`); full citizenship removes
  a minority and records rights.
- **Italy (5.6.1 Italian Exception):** after unification, `IT` units trace a player-style LoC
  to an Italian controlled home key with a LoC to another; a broken Italian LoC is charged
  to the combat DRM/support/impulse paths.
- **RU:** TSRR +1 card/+2 keys and free rail; Endless Space; Agrarian 6; Tsarist
  Repression; Second Rome VP/Istanbul capture (the start-of-GW 2 VPs are separate); Scorched
  Earth; Russian Steamroller reserve limit; Endless Space keys on battle spaces only; the
  Total Keys ladder (MP 5 at keys 10-14, MP 6 at 15). TSRR is a movement allowance.
- **OT:** 2-stack home limit; Local Autonomy incl. Egypt Arab key and Tunisia/Tripoli LoC;
  Turkish/Arab split with separate Arab manpower and **4 / 2** standing counters, war-draft
  family and refit targets; Europeanization 6 and no-own-card rejection; Jihad
  gain/use/discard; A106 two ECs; the 29.2 colonial-war modifiers; OT colonial-war Jihad
  interaction remains simplified.

- **Audited 2026-11-23 (second pass, still Partial — bots only).** The **scenario sub-scope
  is complete** (all eight setups plus Scenario 4's No-GW modifier; `SCENARIOS.md`,
  `scenarioPlaythrough.test.ts`). Bot closures: 34.3.2, 34.4.1, 34.4.7, 34.4.8 and 34.5
  (`botPrintedRules.test.ts`, 5); then 34.3.1, 34.4.2 and 34.4.4 (9); then 34.2's random
  home card (GE/OT top, UK bottom, FR/AU/RU shuffled) and 34.4.3's top-card budget (12). The
  shipped bot PAC is not in this repository (`ASSETS.md`), so B1/B2 cannot be re-checked
  against the printed chart.

## Deliberately deferred

- Bots (rule 34) **implemented**: `engine/bot.ts` (Priority 1/2 tables, BDIT targeting,
  BMPIT influence, wartime/GW priorities, pending auto-answers), wired as `ai.enumerate`;
  hotseat has a per-seat toggle. The BOT BOX (9.2/34.3.4) drives B1 Priority 1 step 3. **PAC
  dice are rolled**, not fixed: `engine/botRandom.ts` supplies a state-keyed random plugin
  when the ctx has none, unlisted pendings roll per 34.3 (`botPendingMove`), and GW land
  battles are chosen by die (`gwPriorityTwo`). Home-card order follows 34.2.
- ~~Alternate scenarios (1870, 1880, No GW, alternate GW) and the 1850 tutorial.~~
  **Implemented** — every printed scenario in `IE_playbook.pdf` pp. 3-10 is
  playable (`constant/scenarios/`, `engine/scenario.ts`/`engine/scenarioSetup.ts`);
  see [`SCENARIOS.md`](SCENARIOS.md).
- Promotional cards P1–P3.
- The printed Quick Start tutorial script.

These are the campaign release's deliberate exclusions, not the only gaps — the
partial/fallback items above are live-code approximations. Excluding P1–P3 and the tutorial
script, **every printed rule now has a live path** (the 2026-11-23 audit found none
unimplemented after 19.11 landed).

## Inventory and test evidence

- Card counts, corrections and inventory:
  `IMPLEMENTATION_STATUS.md#exact-card-inventory-and-corrections`; commands and evidence:
  `IMPLEMENTATION_STATUS.md#test-and-build-evidence`.
- **Recorded evidence (2026-11-23, 19.11 pass):** targeted regressions green —
  `displacedNavalUnits` (17); the naval suites (`navalStartBattle`, `navalTransport`,
  `navalAvoidance`, `displacementRules`, `amphibiousInterception`,
  `navalPortContinuation`, `portMinesAll`, `gwNavalContact`); the movement suites
  (`wartimeMovement`, `redeployActionCost`, `formerlyControlledRail`,
  `ordinaryRetreatChoice`, `components/logText`); the combat residuals
  (`navalSequenceOrder`, `transitInterception`, `interceptionContinuation`,
  `occupationRecording`, `redeployPath`, `combatResiduals`, `fuzz`,
  `selfPlayRegression`); the counter suites (`counterLimits`, `counterPoolChart`,
  `nonPlayerCounters`, `characteristicsCoverage`, `nonPlayerPlacementLimits`); the
  settlement/integration suites (`data`, `mapValidation`, `limitedWarIntegration`,
  `treatyTerritoryRules`, `demobilization`, `surrenderConsent`,
  `righteousDefenseV11`, `treatyAllocation`, `italianInternalWar`, `gwRuleGaps`,
  `italianRebuild`, `cardEventSettlement`, `greatWarIntegration`); `npx tsc --noEmit`
  is clean. No ESLint config exists, so no lint pass is runnable; GitHub
  Actions is the authoritative full-suite result.
- **Earlier evidence (round 8):** the full IE Jest suite passed **2641/2641 tests in
  205/205 suites**, `tsc --noEmit`, `yarn build` and `yarn build:server` clean,
  `python3 scripts/extract-imperial-elegy.py --check` verified 501 assets; browser
  specs **5/5 regression, 3/3 controls, 3/3 spectator**.
