# Imperial Elegy — 卡牌事件实现进度 / Card-event implementation progress

Range: `aa7f3a3d` (master, 2026-11-18). Per-card record for the 122 printed card events (100 action + 12
home + 10 Great War): what the engine runs, whether the printed text makes the player choose, and whether a
test names the card. Snapshot from `constant/cards.data.ts`, `engine/effects.ts`, `engine/playability.ts` and
`engine/combatCards.ts`, every claim **confirmed by running the engine**; complements
[`RULES_COVERAGE.md`](RULES_COVERAGE.md) (rule sections) and
[`IMPLEMENTATION_STATUS.md`](IMPLEMENTATION_STATUS.md) (modules), it does not replace them.

> Bilingual note: this record serves both languages; Chinese is kept only for card titles and rule terms
> (卡牌事件, 稳定性, 绥靖, 宣战 …). 中英读者共用本文档，中文仅保留卡名与规则术语。

## 1. 结论摘要 / Summary

| 项目 Item | 数量 Count | 说明 Notes |
| --- | --- | --- |
| 印刷卡牌 Printed cards | 122 | 100 action + 12 home + 10 GW |
| 有 `special` 处理器的卡 Cards with a `special` handler | 95 处 / 89 个处理器 | see §2 |
| `doSpecial` 中的 case 分支 | 92 | 3 unreferenced (dead code) |
| 处理器仍缺失 Referenced-but-missing handlers | **0** | all 89 referenced handlers exist |
| 流出到 `resolveEffects` 的声明式效果 Declarative effects | 15 种 | `wtt`/`stability`/`industry`/`flag`/… |
| 从未走到 `unhandledSpecial` 的卡 | **0** | all 122 resolve |
| 有直接单测提及的卡 Cards named directly in a test | 91 / 122 → **111** | `cardEventDefects.test.ts` added 20 weak/zero-coverage cards |
| 完全无测试信号 Cards with no test signal at all | 24 → **18** | see §5 |

**结论 / Conclusion.** 每张牌都有实现，`fuzz.test.ts` 把 122 张牌逐一打出并答完所有 pending，全部通过
——在"能跑通"这一层是完整的 (at the "does it run" level the set is complete). Rounds: **2026-11-18 repair**
(`fix/ie-card-event-defects`, every §3 defect fixed, 45 assertions in
`src/imperialElegy/cardEventDefects.test.ts`); **2026-11-18 follow-up** (`feat/ie-card-limitations`, 14
assertions in `src/imperialElegy/cardLimitations.test.ts`, §6); **2026-11-19** (`warDeclaration`, §3.12:
`bismarckWar.test.ts` 6, `components/bismarckDeclarePanel.test.tsx` 3).

## 2. 处理器架构 / Handler architecture

One of two paths per card effect:

1. **声明式 Declarative** — the `Effect` array in `cards.data.ts`, run by
   `engine/effects.ts#performEffect`. 15 types: `special`(95) `flag`(19) `wtt`(7) `stability`(7)
   `industry`(3) `drawReplacement`(3) `allianceResolution`(2) `mpitChoice` `targetSpace` `fort`
   `removeCard` `removeThisCard` `cityOfLight` `reserve` `jihad` (1 each).
2. **命令式 Imperative** — `Effect.type === "special"` with a `handler` string, dispatched by
   `effects.ts#doSpecial`: **89** handlers, **92** cases — `choice` 31 (calls
   `openDecision`/`openSpecialSpace`; the player must answer) and `auto` 58 (mutates state, `return true`).

**No `unhandledSpecial` risk:** the `default` branch logs and returns silently, and all 89 referenced handlers
exist. **Dead code:** `deathOfFranzJoseph`, `nationalism`, `southGermanConfederationHome` — no card references
them (folded into `grantRightsOrCitizenship` / A056's `choosePlayerStabilityOrCard`, or an empty `return true`).

## 3. 已确认的语义缺陷 / Confirmed semantic defects

### 3.1 稳定性重复结算 / Stability granted twice (4 cards)

`cards.data.ts` declared `{type:"stability", delta:1}` **and** a handler also calling
`changeStability(+1)` → each play **+2**: from 3, `IE-A047`/`IE-H-GE-1`/`IE-H-UK-3`/`IE-H-FR-5` reached 5,
`IE-A029` 4 (correct). **Fix.** `dualMonarchy`, `bismarckWar`, `sunNeverSets`, `cityOfLightHome`
(`engine/effects.ts`) drop their `changeStability`; the declared effect stays the single source (A047
carries `target:"AU"`). No other effect type duplicates. `cardEventDefects.test.ts` pins it, A029 control.

### 3.2 Quagmire 符号与方向 / `IE-A083` applied the wrong sign

Printed "−1 card marker to any player pacifying, −2 to their pacification marker (min 0)"; code did **+1**
pacification, docked **stability**, enemy African spaces only (6 → 7, UK 3 → 2). **Fix.** `quagmire`: any
space with a marker > 0, any map/owner — `applyPacification(G, space, -2)` (0 floor) and `cardMarkers -= 1`
on the controller (else influencer). Test: 6 → 4, markers 0 → −1, stability unchanged.

### 3.3 Machine Guns 作用域过宽 / `IE-A080` scope and missing clause

Printed: min roll 3 for **non-rebel units in land battles**; naval and rebel battles rolled 3s too.
**Fix.** `combat.ts#machineGunsApplies(G, battle, side)` requires `kind === "land"` and no `rebelArmy` on
either side, used by both die sites (`rollBattleDice`, GW-05 reroll) — tests: land both sides 3, rebel
defender 1, naval 1, no card raw. Second clause (EC/elite EF auto-elimination): `engine/eliteBonus.ts`,
§6.1.

### 3.4 Hydraulic Recoil 完全无效果 / `IE-A091` was a no-op

`crt()` flagged `star`/`doubleStar`; nothing read them. **Fix.** `BattleState` records both and
`resolveRollOutcome` consults `combat.ts#hydraulicRecoilApplies` before losses: `**` ("both sides +1 loss")
forced, `*` opening a `hydraulicRecoil` pending the victor answers (`resolveHydraulicRecoil`). Gated on
`persistent.hydraulicRecoil`; the GW-05 reroll re-evaluates. Second clause: as §3.3, §6.1.

### 3.5 A069 Concert of Europe 移出条件 / removal condition never evaluated

Printed "remove if played during or after turn 5"; the data said `{remove: true}` (removed from turn 1,
`deck.ts:125` reading only the boolean). **Fix.** `CardDef.removeFromTurn` plus `engine/playability.ts#removesAfterPlay` unify "always" and "from
turn N" for the 8 `card.remove` reads in `deck.ts`/`effects.ts`/`combat.ts`/`moves.ts`; A069 =
`{removeFromTurn: 5}` (1/3/4 discarded, 5/6 removed).

### 3.6 A039 Uprising in Ireland 缺 UK 取消 / missing UK cancel option

Printed "the UK player may immediately discard a 3 or 4 CP card of their choice to ignore this event".
**Fix.** UK not the player, alive, holding a 3/4 CP card → UK-seated `eventChoice` (cancel, or discard
one); discarding ignores the event entirely, else `resolveUprisingInIreland` runs. No legal discard →
immediate resolution.

### 3.7 A072 Meiji Restoration 少 1 艘 / missing naval squadron

`meijiRestoration` now places `minorArmy` **and** `squadron` (Japan's port reaches the Pacific); test
asserts `["minorArmy","squadron"]`.

### 3.8 A096/A099 两处条件子句 / two conditional clauses

- `IE-A099` ("first card this turn → an additional dreadnought"): `moves.ts#playCard` records
  `G.flags.firstCardThisTurn` (vs `firstCardPlayTurn`), `dreadnought` adding a second ship in the same port
  (tests: first card → 2, after a card → 1).
- `IE-A096` ("at the end of the war the active player becomes the ally of Japan"): the event only writes
  `G.flags.japanAlliancePending`, `engine/limitedWar.ts#demobilizeWar` applying `G.spaces.japan.ally` when the
  war ends (`cardTargetChoices.test.ts` follows this).

### 3.9 A032 American Civil War 只置标志 / flag only

**Fix.** `effects.ts#resolveAmericanCivilWarEndPhase`: 1d6 at end-phase start, UK/FR +1 DRM per diplomacy
marker and squadron in The South, ≥6 → `csaIndependent`, most counters in The South → permanent ally + 1
colonial key, each supporter −1 `cardMarkers`; `moves.ts#runEndPhase` calls it first, `flags.acwRolledTurn`
allowing one roll per end phase.

### 3.10 印刷 OR 未转成选择 / printed "OR" resolved automatically

Twelve `auto` handlers chose for the player (`G.pending === null`); pre-fix behaviour in brackets:
`IE-A068` American Trade **OR** Carry a Big Stick [`die(ctx, 2)`]; `IE-A107` **may** discard [forced];
`IE-A073` discard **or** −1 stability and `IE-A109` −stability **or** discard [always discard]; `IE-A052`
**chooses** a Balkan minor [`balkan[0]`]; `IE-A051` **choose** a player controlling a Polish space [first
match]; `IE-A048` (1) rights **(2)** citizenship roll 4+ [flat, no roll]; `IE-A045` marker in **any** French
space [first match]; `IE-A083` **any** player pacifying [§3.2]; `IE-GW-01` **choose** a minor, side **of your
choice** [`minors[0]`, only on 5+]; `IE-H-AU-7` **choose** a European minor [first German hotspot];
`IE-H-UK-4` "if the defender agrees" [Option B only]. **Fix.** `A068` three-way choice; `A073`/`A107`
per-seat chains (`economicPanic`/`worldsFair` in `CARD_CHAIN_SPECIALS`); `A109` reuses A017/A018/A056's
`choosePlayerStabilityOrCard` (Russian seat); `A052`/`A051`/`A045`/`H-AU-7` pick a space or player; `A048`
offers (1)/(2) once the Dual Monarchy is out, keeping the 4+ roll; `GW-01` picks the minor before rolling,
plus its printed strict-neutrality branch (`SpaceState.strictNeutrality`, §6). **2026-12-11:** the AU grant
cards now ask which nationality receives the chosen right or citizenship; A48 offers only rights-holders
for its 4+ attempt, and A48/A95/A112 omit a half with no legal target (`auGrantChoice.test.ts`).

### 3.11 A073/A109 与 A017/A018/A056 的一致性

A017/A018/A056 share `choosePlayerStabilityOrCard`; `A109` uses the same choice, `A073` the per-player
chain, so both settle as the player wants.

### 3.12 俾斯麦事件无法发动统一战争 / the Bismarck event could not launch its war

`IE-H-GE-1` prints "Gain 1 stability. Declare a war of unification using this card's CP value." Measured:
3 → 4, then the impulse ended — `warDeclaration` set but **read by nothing**, `cpRemaining` 0, `declareWar`
rejecting `cp < 1`; the `{type:"war"}` / `special:"warDeclaration"` decision in `engine/effects.ts` is
referenced by no card and has no `resolvePending` branch. **Fix (2026-11-19).** A declaration entitlement
(errata 12.17: the card's CP goes entirely to it) from `engine/rules.ts`'s
`grantWarDeclarationEntitlement`/`warDeclarationEntitlement`/`clearWarDeclarationEntitlement`, on the public
`warDeclaration` flag plus `warDeclarationCard`: `bismarckWar` registers it, `playCard` keeps the impulse
open, `finishImpulse` clears it; `declareWar` consumes it without charging `cpRemaining` (CP = the card's 3,
aim `unification`) and sets `war.declarationCard = IE-H-GE-1`, so 14.2.1 Balance of Power cannot answer it
(`balanceOfPower.test.ts` used to set that field by hand). `SpacePanel` then locked aim/CP and accepted
non-player targets (13.4) — unification hits German minors, which `isPowerKey(control)` hid (superseded by
§3.12.1). Tests: `bismarckWar.test.ts` (6), `components/bismarckDeclarePanel.test.tsx` (3); two-power and
forbid-join clauses: §3.14.

### 3.12.1 宣战收回战局面板 / declarations live in the War panel

Declarations were split over the Orders panel (only after clicking a legal space), a home-card dialog and a
War tab that existed only mid-war. **Fix (2026-11-19).** The War tab always exists
(`components/turnPanelTab.ts` drops `warVisible`; desktop tab and mobile drawer): declaration form before a
war, `WarPanel`/`GreatWarPanel` after. New `components/WarDeclarationPanel.tsx` (defender, aim, target space,
CP, 14.1's second power / primary defender, Bismarck's forbid-join) reconciles local state against the engine
each render; `engine/declarationTargets.ts` adds `declarationDefenders` / `declarationObjectives` /
`declarationSecondObjectives`, one question at a time through the same `declareWar` validation (13.0, 13.5,
13.4, `validateWarAim`), while `declarationTargetCandidates` keeps its home-card-only contract. Deleted: the
Orders-panel block and its state (`warAim`, `warCp`, `secondObjective`, `warTargetControl`),
`components/WarTargetDialog.tsx` + test, dead `warCp`/`onDeclareWar`; an entitlement still auto-switches to the
War tab (`!` badge on mobile). Tests: `components/warDeclarationPanel.test.tsx` (8),
`components/turnPanelTab.test.ts`, two `e2e/imperial-elegy-controls.spec.ts` cases (Bohemian declaration,
Bismarck unification, no map clicks). §3.12.2 and earlier notes describe the dialogs this replaced.

### 3.12.2 宣战后没切到战争界面 / the war screen did not open after a declaration

`declareWar` succeeded (`phase` = `wartime`, `G.war` built) but the panel stayed on Orders: the "raise the war
panel" effect wrote `railTab`, while desktop `TurnPanel` used its own state and only received `activeTab` on
mobile. **Fix (2026-11-19).** `components/turnPanelTab.ts` owns the page list — `turnTabKeys` (War only while
`war` or `gw`), `resolveTurnTab` (fallback to Orders), `mobileTabForTurnTab`/`turnTabForMobileTab`;
`BoardLayout` passes `activeTab={resolveTurnTab(railTab, warVisible)}` and writes `onTabChange` back, and the
effect sets both `railTab` and `mobileTab` to `"war"` on the rising edge only. Tests:
`components/turnPanelTab.test.ts` (4) plus e2e (`ie-war` visible, `ie-turn-tab-war` `aria-selected="true"`,
no tab click).

### 3.12.3 同一行动轮还能出第二张牌 / a second card in Bismarck's impulse

The event keeps the impulse open, so other cards could still use "industrialize" (12.13) and the "CP chain"
(12.14) — 12.0's one-card rule lived only in `playCard`; now `moves.industrialize`/`moves.cpChain` read
`impulseAlreadyUsed` and `cardAvailability`'s `industOk`/`chainOk` close with them (the old path's
`finishImpulse` destroyed the unconsumed entitlement). Tests: `oneCardPerImpulse.test.ts` (3),
`components/HandTray.test.tsx` (1). Second route: after a **won** unification war, 17.0's "victor takes the
action phase" handed it back to the declarer; a declared war is paid from the declarer's impulse, so per 4.3
an **attacker win** passes like a white peace and only a **defender win** resumes —
`engine/limitedWar.ts#postWarActionPower`, read by `demobilizeWar` and three `postWarWinner` sites in
`moves.ts` (`bismarckWar.test.ts` plus the `campaignWar`/`limitedWar`/`limitedWarIntegration`/`demobilization`
cases).

### 3.13 其余三张宣战本国牌 / the other three declaration home cards

`IE-H-FR-6` Aux Armes ("declare war using this card's CP value; if you choose a conquest war aim you may
target up to two keys"), `IE-H-RU-9` Russo-Turkish Wars ("against the Ottomans … do not increase the WTT or
decrease your stability"), `IE-H-OT-12` Jihad ("against a power controlling an OT home space or RU …; a RU
minor ally counts as RU"). **Fix (2026-11-19).** The three handlers call `grantWarDeclarationEntitlement`
(card + printed CP), so the impulse stays open and `declareWar` charges no `cpRemaining` while enforcing the
per-card `WarDeclarationPolicy` in `engine/rules.ts`: legal aims and targets (RU-9 the Ottomans only; OT-12
RU or any power holding an Ottoman home space), conquest key cap (2 for Aux Armes, else 1), conquest waiver
of the WTT/stability penalty (RU-9, OT-12), 13.1.2 Balkan exception (RU-9). Checks use the 13.4 resolved
principal defender (a RU minor ally is Russia), minors gated by `minorWarInfo`; `declareWar`, `chooseWarAim`
and the post-Napoleon re-validation read the same policy, `finalizeWarDeclaration` skips the penalty per
`G.flags.declarationCard`, and `SpacePanel` shows only the legal aims, disabling the button
(`warTargetAllowed`). Tests: `src/imperialElegy/homeWarDeclarations.test.ts` and the RU-9/OT-12 panel
assertions in `components/bismarckDeclarePanel.test.tsx`. Aux Armes' two targets: §3.14; RU-9's alliance and
the win bonus: §3.15.

### 3.14 双目标宣战与参战限制 / two-power declarations and join limits

`IE-H-GE-1` may target two powers and then forbid player joins (minor allies still join); `IE-H-FR-6` may
target two keys and/or two powers on a conquest aim, but then neutral powers may join against the attacker.
Per 14.1 the defenders settle who is primary, else the attacker decides.

| 轮次 Wave | 补齐 What was added |
| --- | --- |
| 2026-11-19 | `declareWar`'s optional 5th argument `{secondTarget, primary, forbidPlayers}` and `WarDeclarationPolicy`'s `maxPowers` / `twoPowerAims` / `mayForbidPlayerJoins` / `neutralJoinOnDouble` (Bismarck unification-only, Aux Armes conquest-only); one war — `WarState.defender` primary, `coDefenders` the second power (also a `defenderAllies` member, budgeted on its industry alone per 14.3), 8.2 shifts (primary `chooseAllianceShift`, second the 8.6-style Entente-first fallback so two pendings cannot collide), `validateWarAim`'s `defenders` accepting either key; `WarState.forbidPlayerJoins` → `allyCallEligibility` `forbid-join` (`joinWarAsMinor` untouched, 14.0), plus the follow-up that `beginSeekingAid` skips 13.4.2 aid under `G.flags.declarationForbid` (`minorAidForbidden`, minor defends alone per 15.4.2, `finalizeMinorAid` guarding too); Aux Armes' `WarState.allowNeutralJoin` + `joinWarAsNeutral` (event card as budget, 8.2, 8.4's cap); UI second target / primary choice / forbid checkbox, war panel limits and join button. Tests: `bismarckWar.test.ts` (13), `homeWarDeclarations.test.ts` (19), `components/warDeclarationPanel.test.tsx` (6). |
| 2026-11-22 | `DeclareWarOptions.secondTarget`/`primary` became `WarTarget` ("minor + player", "minor + minor" in one move); 13.4's order kept (first target through 13.4.1/13.4.2, the rest as `coDefenderMinors`), only players as `primary`, `warTargetKey`/`warTargetFromKey` encoding a target as a string so it crosses the Napoleon-legacy and 13.4.1/13.4.2 decisions; UI `ie-war-second-power` fed by `declarationSecondTargets`, space list the union of `declarationObjectives`/`declarationSecondObjectives` (13.0's two-space cap), new `ie-war-nonplayer-aid` (diplomacy holder → 13.4.3's 1/2/3, `(*)` a die contest, read from `seekingAidSlots`; "defends alone (15.4.2)" under forbid-join). Tests: `declarationTargets.test.ts` (6), `components/warDeclarationPanel.test.tsx` (4), one e2e case. |
| 2026-11-24 | 13.4.5: an unallied minor paired with an allied one allies *immediately* past the five-ally cap — `applyMinorAidAlliance` marks all its spaces (4.2.1's cap ignored, no marker after a refusal), the ally is primary defender regardless of order, and neither 13.4.1 nor 13.4.2 opens even under forbid-join; `declarationSecondTargets` shows allied minors as `Hanover (Austria)`. Per-target aims: the box needs its own legal objective (`declarationObjectives(G, power, entitlement, candidate, aim)`) instead of the union, leaving France (Alsace-Lorraine), Bavaria, Denmark, Hanover, Saxony — Austria only when it holds a German space or is allied to a minor that does; `ie-war-nonplayer-aid` states the five-ally point, `ie-war-nonplayer-pair-preview` warns before choosing. Tests: `bismarckWar.test.ts` (example, order independence, cap, player second target, refusal), `declarationTargets.test.ts`, `components/warDeclarationPanel.test.tsx`, `e2e/imperial-elegy-controls.spec.ts`. |

**建模边界（仍是近似）:** at most two targets (14.1), `coDefenders` one element beyond that. The
attacker's `primary` is the printed fallback; the defending side settles it by the current primary's
concession to a co-defender (`moves.ts#chooseWarPrimary`, UI `ie-war-primary-choice`) during the
war-aim/alliance step, and a refusal leaves the attacker's designation. The second defender shares
treaties but losing its capital follows 15.6's ally knockout, not a primary's war-ending; a non-player
second target also triggers 13.4.2, hinted but not rehearsed (the 13.4.5 pairing skips aid).

### 3.15 RU-9 巴尔干结盟与获胜稳定度 / RU-9 alliance and win stability

**Fix (2026-11-19).** RU-9 allies first: candidates are `BALKAN_MINORS` home spaces controlled by that minor
**and** carrying a Russian `diplomacy` marker, filtered by 12.8's `minorAllianceProblem` (already allied,
five-ally cap — skipped under "if possible"); one candidate allies automatically, several open an
`eventTargetSpace` choice, all through `gainMinorAlliance` (`diplomacy = null`, `ally = RU`, `minorAlliance`
log), like `habsburgDynasty`/`easternOrthodoxy`. The win bonus is `WarDeclarationPolicy.winStability`:
`applyVictoryOutcome` adds `+1` when `war.victor === "attacker"` and the win is not a white peace, outside
16.1's `+1/-1`, logging `warWinStability` (white peace — incl. one decided by a 16.1.6 ally knockout — never
counts); `finalizePendingCard` keeps the impulse open while the entitlement exists. Tests:
`homeWarDeclarations.test.ts` (9 new: Romania auto-allies, skip when impossible, multi-candidate choice, +1
per card, none on white peace, an ordinary CP declaration gets only 16.1's +1), `components/logText.test.ts`.

### 3.16 H-FR-5 光之城缺"放弃 CP 换 DRM" / `IE-H-FR-5` never offered the pre-roll CP purchase

Printed "3 CP to spend … **Before rolling you may forgo X CP to apply a -X DRM**", but `cityOfLightHome` gave
the CP and immediately `die(ctx, 6)`. **Fix.** It banks the CP then opens an `eventChoice`
(`special: "cityOfLightHome"`, `stage: "drm"`): `x0` unmodified, `x1…xN` forgo N CP (capped at 3 and the
wallet) for −N DRM via `spendCpFor` (so the CP chain's one-action rule applies), then `rollCityOfLight` clamps
1–6 and still scores `≤ current turn` with the 6-point cap; new bilingual `cityOfLightRoll` log. **掷骰结果弹窗:**
`rollCityOfLight` also writes public `G.cityOfLightReport` (`{id, power, roll, drm, total, turn, gained, pointsBefore, points}`; id from `nextLogId`'s pre-increment value so two rolls in a turn do not collide), shown
by `components/CityOfLightResultModal.tsx` (raw die, forgone CP, adjusted total, the `3 ≤ T3` comparison,
`X / 6`) for **every seat** (`redactForView` deep-copies `G`); it yields to decisions, live battles, battle
results and final scoring, and at 6 points says "已达上限：未增加点数" via `gained && points === pointsBefore`. Tests: `frCityOfLightDrm.test.ts` (options, CP spent, −X DRM, unmodified roll, cap,
default-first on decline, report fields and id), `components/logText.test.ts`, `cityOfLightReport.test.ts`,
`components/cityOfLightResultModal.test.tsx`, a "the City of Light result dialog" case in
`components/board.test.tsx`.

### 3.17 2026 年 3 月勘误 / the March 2026 card errata

`IE_ERRATA_-_Mar_20_2026.pdf` changes two cards. **A023 New Rifles / A024 New Artillery** — the errata adds
"this modifier is a total of +1, not +1 per army"; the code added `warLandDrm` to the **attacker**
unconditionally, so the owner gained nothing when defending and other players' attacks got a free +1. Now
`playResponseCard` records the player in `G.powers[p].flags.warLandDrm` (public per `privacy.ts`) and
`beginLandBattle` gives the +1 to that player's side once per battle; the card text carries the errata.
**A096 Empire of the Sun** — playable only "after Meiji Restoration **and if Japan is not controlled by
another player**": `playability.ts` adds the `japan-controlled` reason (Japan's controller and an independent
Japan may play it), bilingual hint in `components/i18n.ts`. Tests: `errataMar2026.test.ts` (A023 defending
+1, A024 attacking +1, two armies still +1; A096's three control states).

## 4. 已确认正确的实现 / Verified-correct behaviour

Regression baseline, confirmed by running the engine.

- **Playability gates** — 24 card-id gates + 10 `POWER_LIST_GATES` in `engine/playability.ts`;
  `eventPlayability` and `cardAvailability` share one predicate, so buttons and `playCard` cannot diverge;
  `cpPlayability`/`canPlayForCp` unify 12.0's "any card as CP" with A105's "≤3 in hand"; 12.0's one-card rule
  is `impulseAlreadyUsed`.
- **Printed response triggers** — 9.1.3 via `responseTriggerBlock` (`stabilityDecreased(Turn)`,
  `frLostWarTurn`) for A44/A89/A109. A67 ("play when the WTT reaches 5") adds +2 DRM inside an open `crisis`
  and keeps the roll, or as a normal impulse event at WTT 5 drops the WTT by 1, refusing A105's crisis; A65's
  white block is `pacify`'s `a065`, its grey block `playCard(..., "event")` flipping the rebel without the
  marker (`no-reduced-rebel` closes it).
- **Combat / response cards** — 7 combat cards + GW-03–06 data-driven (A058 drops a fort 2 levels, A059 1 step
  loss + "decisive victory", A062's compulsory support denial, refusing reopens); `responseCardEligibility`:
  A023/A024 maneuver only, A063 alliance→maneuver and maneuver, A064 alliance only, A041/A098 `no-effect-gw`.
- **Flag cleanup** — `TURN_DURATION_FLAG_DEFAULTS` covers the 12 `duration:"turn"` flags (incl. A41's
  `landDrm`), `WAR_DURATION_FLAG_DEFAULTS` the 2 `duration:"war"` ones (`turnDurationFlags.test.ts`,
  `warFlagCleanup.test.ts`); all 31 `choice` handlers open a pending; `cpChain`'s two caps, the 4-CP cap and
  immediate forced-event resolution pass.

## 5. 测试覆盖 / Test coverage

Counted by literal card id in a test file ("direct") vs. handler name only. Before the repair round: **91 /
122** direct, **24** zero-signal; after it (`cardEventDefects.test.ts`, 45 assertions): **114 / 122** direct,
**8** handler-only, **0** zero-signal. The repair round covered A080/A091 (§3.3/§3.4), A032/A073/A107/A109/
A048/A045/A052/A051/A068/GW-01/H-AU-7/H-FR-5/A029/A039/A072/A099/A083/A096/GE-1/UK-3; later rounds added
A025/A037 (space choice + pacification roll, 2026-11-21), A097 (marker choice + 20.8 sequence), A086
(12.11.2's 11+ marker), A014 (shared colonial-conflict filter with A013), A022 and 20.11's NG cap, A016's
training decree, A033 (keys recomputed on rebel placement), H-GE-2 ("discard-pile card or 2 elite armies"),
H-FR-6 (pickup + immediate play), and A042/A050/A090/H-OT-12/H-RU-9. A050 (three die bands) and A097 (WoI
+1 → independence) have the most branches and the highest priority. `fuzz.test.ts` is only a safety net
("play every card, answer 20 decisions, no throw"): no crash, never a value, so it catches no §3 item.

## 6. 已补齐的三项限制 / Previously-listed limitations, now closed

All three are implemented (`feat/ie-card-limitations`), coverage in
`src/imperialElegy/cardLimitations.test.ts` (14 assertions).

| 项 Item | 卡 Card | 补齐方式 How it was closed |
| --- | --- | --- |
| EC/精英殖民 EF 战斗加值 | `A078` `A080` `A091` 第二句 | `engine/eliteBonus.ts`: a **player choice** — a `combatElite` decision after the combat-card window, before the roll, +1 BDRM; against a non-rebel land battle the unit is eliminated after combat |
| 严格中立标记 | `GW-01` 第二分支 | `SpaceState.strictNeutrality`; GW-01 offers both printed branches ("roll to enter" / "place the marker"), marked minors leave the candidate list |
| `A100` 第二次 WTT | `A100` | `crisis → crisisIncident → crisisAlliance`; the card's remaining text used to run only on the `conference` outcome, now it hangs on the crisis run and runs when the sequence ends (discarded on outbreak, 23.1) |

### 6.1 EC 战斗加值的实现要点

- **Why a choice:** A078 prints "**may** provide a +1 modifier" and only "using the bonus" triggers
  self-destruction, so an automatic bonus would leave the second clause untriggered; the `combatElite`
  pending was already registered in `types.ts`/`i18n`/`bot`/`pendingSafety`. **Timing:** after
  `afterCombatCardWindow`, before the roll. Self-destruction is decided at commitment (`eliteBonusVsRebel`
  stores "was the opponent a rebel then"), since the main force may already be wiped by step losses.
- **Not in a Great War:** elite colonial EFs are pre-war units and asking would interrupt 27.x's automatic
  pulse, so `eliteBonusCandidates` returns empty while `gw.active`; the unit still dies to ordinary combat
  losses (`eliteBonusDestroyed` marks only the printed clause).

### 6.2 危机续跑的实现要点

- The tail lives on `CrisisRun.resumeEffects`, not just the first `crisis` pending's context, or it is lost at
  the second or third step; `crisisResumeEffects(pending)` recovers it from either.
- **Outbreak must discard it:** 23.1 ("if GW breaks out the rest of the text on the event is ignored"),
  asserted in `crisisFlow.test.ts`.

## 7. 逐卡清单 / Per-card inventory

图例 Legend — `Engine entry`: `special` handler or declarative effect; `Interaction`: `choice`
opens a player choice, `auto` resolves itself, `mixed` both, `—` none; `Test`: `yes` direct unit
test, `handler` handler-level only, `no` zero signal.

#### 动作牌 Action cards (100)

| Card | 名称 Name | Type | CP | 引擎入口 Engine entry | 交互 Interaction | 测试 Test |
| --- | --- | --- | --- | --- | --- | --- |
| `IE-A013` | Colonial Conflict | mandatory | 2 | `colonialConflict` | choice | yes |
| `IE-A014` | Colonial Conflict | mandatory | 2 | `colonialConflict` | choice | yes |
| `IE-A015` | Shifting Alliances | mandatory | 2 | `shiftingAlliances` + `allianceResolution` + `allianceSystemTension` | mixed | yes |
| `IE-A016` | Liberal Reforms | mandatory | 2 | `liberalReforms` | auto | yes |
| `IE-A017` | Assassination! | mandatory | 2 | `wtt` + `choosePlayerStabilityOrCard` | choice | yes |
| `IE-A018` | Socialist Musings | event | 1 | `choosePlayerStabilityOrCard` | choice | yes |
| `IE-A019` | Skilled Diplomats | event | 2 | `mpitChoice` | choice | yes |
| `IE-A020` | Diplomatic Incident | event | 1 | `removeAnyMinorAlliance` | choice | yes |
| `IE-A021` | National Railroad | event | 2 | `industry` | — | yes |
| `IE-A022` | New Administration | event | 2 | `newAdministration` | choice | yes |
| `IE-A023` | New Rifles | response | 3 | `warLandDrm` | — | yes |
| `IE-A024` | New Artillery | response | 3 | `warLandDrm` | — | yes |
| `IE-A025` | Divide and Conquer | event | 2 | `divideAndConquer` | choice | yes |
| `IE-A026` | Chinese Intervention | event | 2 | `chineseIntervention` | choice | yes |
| `IE-A027` | Foreign Investment | event | 2 | `foreignInvestment` | choice | yes |
| `IE-A028` | The Influence of Sea Power | mandatory | 2 | `influenceSeaPower` | auto | yes |
| `IE-A029` | Economic Boom | event | 4 | `stability` | — | yes |
| `IE-A030` | Italy | mandatory | 2 | `italy` | choice | handler |
| `IE-A031` | Graveyard of Empires | event | 2 | `graveyardOfEmpires` | auto | yes |
| `IE-A032` | American Civil War | mandatory | 2 | `americanCivilWar` | auto | yes |
| `IE-A033` | Sepoy Mutiny | mandatory | 2 | `sepoyMutiny` | auto | yes |
| `IE-A034` | Decline of the Qing | event | 2 | `declineOfQing` | choice | yes |
| `IE-A035` | Sick Man of Europe | event | 3 | `sickMan` | auto | handler |
| `IE-A036` | Rebellions in China | event | 2 | `rebellionsInChina` | choice | yes |
| `IE-A037` | The Great Game | event | 2 | `greatGame` | choice | yes |
| `IE-A038` | Second Opium War | event | 1 | `secondOpiumWar` | choice | yes |
| `IE-A039` | Uprising in Ireland | event | 2 | `uprisingInIreland` | choice | yes |
| `IE-A040` | British Trade | event | 1 | `britishTrade` | auto | yes |
| `IE-A041` | Prussian Military Tradition | response | 2 | `prussianTradition` | auto | yes |
| `IE-A042` | The Ruhr | event | 4 | `industry`→GE | — | yes |
| `IE-A043` | At Any Cost | combat | 2 | `combatDrm` | — | yes |
| `IE-A044` | Paris Commune | response | 1 | `stability` + `drawReplacement`; needs France's lost-war/stability trigger | — | yes |
| `IE-A045` | Folie de Grandeur | event | 3 | `folieDeGrandeur` | choice | yes |
| `IE-A046` | French Intervention | event | 1 | `frenchIntervention` | choice | yes |
| `IE-A047` | The Dual Monarchy | event | 2 | `stability` + `dualMonarchy` | auto | yes |
| `IE-A048` | Multicultural Empire | event | 1 | `multiculturalEmpire` | choice | yes |
| `IE-A049` | South German Confederation | event | 3 | `southGermanConfederation` | auto | yes |
| `IE-A050` | Reforms of the 1860s | event | 1 | `reforms1860s` | auto | yes |
| `IE-A051` | Polish Revolt | event | 2 | `polishRevolt` | choice | yes |
| `IE-A052` | Eastern Orthodoxy | event | 3 | `easternOrthodoxy` | choice | yes |
| `IE-A053` | Powder Keg | mandatory | 2 | `wtt` + `powderKeg` | auto | yes |
| `IE-A054` | Failed Reforms | response | 3 | `failedReforms` | auto | yes |
| `IE-A055` | Suez Canal | mandatory | 2 | `suezCanal` | auto | handler |
| `IE-A056` | Nationalism | event | 3 | `choosePlayerStabilityOrCard` | choice | yes |
| `IE-A057` | Impregnable | mandatory | 3 | `targetSpace`→`fort` + `fort` | — | yes |
| `IE-A058` | Siege Guns | combat | 2 | `siegeGuns` | — | yes |
| `IE-A059` | Flank Attack | combat | 1 | `flankAttack` | — | yes |
| `IE-A060` | Charge of the Light Brigade | combat | 1 | `enemyLandDrm` | — | yes |
| `IE-A061` | Ironclads | combat | 2 | `navalDrm` | — | yes |
| `IE-A062` | Miscommunication | combat | 2 | `miscommunication` | auto | yes |
| `IE-A063` | Rapid Mobilization | response | 1 | `rapidMobilization` | — | yes |
| `IE-A064` | Secret Treaty | response | 3 | `secretTreaty` | auto | yes |
| `IE-A065` | Indian Ocean Arms Trade | response | 1 | **Decrease a pacification marker by 1（掷骰前响应）→ `indianOceanArms`, `pacify(..., "marker")` / Flip a reduced rebel army to full strength as a normal event → `flipReducedRebelToFull`, `playCard(..., "event")`** | choice | yes |
| `IE-A066` | Damn the Torpedoes | combat | 2 | `noMines` | — | yes |
| `IE-A067` | International Conference | response | 4 | **Apply +2 DRM to the open crisis roll/Decrease the WTT by 1 as a normal event** → `internationalConference` | auto | yes |
| `IE-A068` | The United States | event | 4 | `theUnitedStates` | choice | yes |
| `IE-A069` | Concert of Europe | event | 2 | `wtt` | — | yes |
| `IE-A070` | Papal Influence | event | 2 | `papalInfluence` | choice | yes |
| `IE-A071` | Urabi Revolt | event | 2 | `urabiRevolt` | choice | yes |
| `IE-A072` | Meiji Restoration | mandatory | 2 | `meijiRestoration` | auto | yes |
| `IE-A073` | Economic Panic | mandatory | 2 | `economicPanic` | choice | yes |
| `IE-A074` | Berlin Conference | mandatory | 2 | `berlinConference` | choice | yes |
| `IE-A075` | Second Industrial Revolution | event | 4 | `industry` + `industryDrm` | — | yes |
| `IE-A076` | Zulus | event | 1 | `zulus` | auto | yes |
| `IE-A077` | Indian Nationalism | event | 2 | `indianNationalism` | auto | yes |
| `IE-A078` | Crack Colonial Troops | event | 3 | `crackColonialTroops` | auto | yes |
| `IE-A079` | Loose Grip | event | 3 | `looseGrip` | auto | yes |
| `IE-A080` | Machine Guns | event | 2 | `machineGuns` | — | yes |
| `IE-A081` | Conquest of Central Asia | event | 1 | `conquestCentralAsia` | auto | yes |
| `IE-A082` | Wilhelm II | mandatory | 2 | `removeCard` + `removeThisCard` | — | yes |
| `IE-A083` | Quagmire | event | 3 | `quagmire` | choice | yes |
| `IE-A084` | Nationalist Uprising | event | 3 | `nationalistUprising` | choice | yes |
| `IE-A085` | Hungarian Obstinacy | event | 2 | `auNoCitizenship` | — | yes |
| `IE-A086` | Boer Wars | event | 1 | `boerWars` | auto | yes |
| `IE-A087` | Mahdist War | event | 1 | `mahdistWar` | choice | yes |
| `IE-A088` | Our Place in the Sun | event | 3 | `ourPlaceInTheSun` | auto | yes |
| `IE-A089` | Cossacks | response | 2 | `stability` + `drawReplacement` | — | yes |
| `IE-A090` | The Eiffel Tower | event | 1 | `cityOfLight` | — | yes |
| `IE-A091` | Hydraulic Recoil | event | 2 | `hydraulicRecoil` | — | yes |
| `IE-A092` | Naval Arms Race | event | 2 | `navalArmsRace` | choice | yes |
| `IE-A093` | Nicholas II | event | 2 | `nicholasII` | — | yes |
| `IE-A094` | The Boxer Rebellion | mandatory | 2 | `boxerRebellion` | auto | yes |
| `IE-A095` | Death of Franz Joseph | mandatory | 2 | `grantRightsOrCitizenship` | choice | yes |
| `IE-A096` | Empire of the Sun | event | 1 | `empireOfTheSun` | choice | yes |
| `IE-A097` | Diplomatic Recognition | event | 1 | `diplomaticRecognition` | choice | yes |
| `IE-A098` | Dreyfus Affair | response | 1 | `frLandDrm` + `drawReplacement` | — | yes |
| `IE-A099` | Dreadnought | event | 1 | `dreadnought` | auto | yes |
| `IE-A100` | The Balkan Wars | mandatory | 2 | `wtt` + `balkanWars` + `wtt` + `balkanWarsAward` | choice | yes |
| `IE-A101` | The Black Hand | mandatory | 2 | `wtt` | — | yes |
| `IE-A102` | Moroccan Crisis | event | 3 | `moroccanCrisis` | choice | yes |
| `IE-A103` | Bosnian Crisis | event | 1 | `bosnianCrisis` | auto | yes |
| `IE-A104` | The Funeral of Edward VII | mandatory | 2 | `wtt` | — | yes |
| `IE-A105` | Impulsive Ruler | mandatoryResponse | 2 | `impulsiveRuler` | auto | yes |
| `IE-A106` | The Young Turks | mandatory | 2 | `youngTurks` | auto | yes |
| `IE-A107` | World's Fair | event | 3 | `worldsFair` | choice | yes |
| `IE-A108` | High Seas Fleet | event | 1 | `highSeasFleet` | choice | yes |
| `IE-A109` | Revolution of 1905 | response | 2 | `revolution1905` | choice | yes |
| `IE-A110` | Extreme Militarism | event | 2 | `reserve` + `reserveLimitBonus` + `extremeMilitarism` | auto | yes |
| `IE-A111` | The Alliance System | mandatory | 2 | `shiftingAlliances` + `allianceResolution` + `allianceSystemTension` | mixed | yes |
| `IE-A112` | Franz Ferdinand | event | 1 | `grantRightsOrCitizenship` | choice | yes |

#### 本国牌 Home cards (12)

| Card | 名称 Name | Type | CP | 引擎入口 Engine entry | 交互 Interaction | 测试 Test |
| --- | --- | --- | --- | --- | --- | --- |
| `IE-H-GE-1` | Otto von Bismarck | event | 3 | `stability` + `bismarckWar`→`declareWar` | choice | yes |
| `IE-H-GE-2` | German General Staff | event | 3 | `germanGeneralStaff` | choice | yes |
| `IE-H-UK-3` | Sun Never Sets | event | 3 | `stability` + `sunNeverSets` (naval/India choice) | choice | yes |
| `IE-H-UK-4` | Balance of Power | event | 3 | `balanceOfPower` | auto | handler |
| `IE-H-FR-5` | The City of Light | event | 3 | `stability` + `cityOfLightHome` | choice | yes |
| `IE-H-FR-6` | Aux Armes, Citoyens! | event | 3 | `auxArmes` | choice | yes |
| `IE-H-AU-7` | Habsburg Dynasty | event | 3 | `habsburgDynasty` | choice | yes |
| `IE-H-AU-8` | Kaiserreich | event | 3 | `kaiserreich` | auto | yes |
| `IE-H-RU-9` | Russo-Turkish Wars | event | 3 | `russoTurkishWars`→`declareWar` | choice | yes |
| `IE-H-RU-10` | God Save the Tsar | event | 3 | `godSaveTheTsar` | auto | yes |
| `IE-H-OT-11` | Modernization | event | 3 | `modernization` | choice | yes |
| `IE-H-OT-12` | Jihad | event | 3 | `jihad` + `jihadWar` | auto | yes |

#### 大战牌 Great War cards (10)

| Card | 名称 Name | Type | CP | 引擎入口 Engine entry | 交互 Interaction | 测试 Test |
| --- | --- | --- | --- | --- | --- | --- |
| `IE-GW-01` | Minor Power Entry | event | 1 | `gwMinorPowerEntry` | choice | yes |
| `IE-GW-02` | Major Power Entry | event | 1 | `gwMajorPowerEntry` | choice | yes |
| `IE-GW-03` | Technological Terror | combat | 1 | `gwCombatDrm` | — | yes |
| `IE-GW-04` | Dawn of Modern Warfare | combat | 1 | `gwCombatDrm` | — | yes |
| `IE-GW-05` | Capable Commander | response | 1 | `gwCapableCommander` | choice | yes |
| `IE-GW-06` | They Shall Not Pass | response | 1 | `noRetreat` | — | yes |
| `IE-GW-07` | Submarines | event | 1 | `gwSubmarines` | choice | yes |
| `IE-GW-08` | Political Pressure | event | 1 | `gwPoliticalPressure` | choice | yes |
| `IE-GW-09` | Political Pressure | event | 1 | `gwPoliticalPressure` | choice | yes |
| `IE-GW-10` | Exhaustion | mandatory | 1 | `gwExhaustion` | choice | yes |
