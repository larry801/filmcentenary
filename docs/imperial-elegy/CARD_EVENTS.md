# Imperial Elegy — 卡牌事件

122 张印刷卡牌的逐卡记录（100 行动牌 + 12 本土牌 + 10 大战牌）：引擎执行什么、印刷文本是否转成玩家选择、哪些行为有已知边界。数据来源为 `constant/cards.data.ts`、`engine/effects.ts`、`engine/playability.ts`、`engine/combatCards.ts`；与 [`RULES_COVERAGE.md`](RULES_COVERAGE.md)（按规则）和 [`IMPLEMENTATION_STATUS.md`](IMPLEMENTATION_STATUS.md)（按模块）互补。

## 1. 概览

- 122 张牌全部有实现，每张都能打出并答完所有 pending；`fuzz.test.ts` 只是“逐张打出不崩溃”的安全网。
- 95 处 `special`，涉及 89 个处理器；声明式效果 15 种（`special` 95、`flag` 19、`wtt` 7、`stability` 7、`industry` 3、`drawReplacement` 3、`allianceResolution` 2，其余 `mpitChoice`/`targetSpace`/`fort`/`removeCard`/`removeThisCard`/`cityOfLight`/`reserve`/`jihad` 各 1）。
- `doSpecial` 有 92 个 case，其中 3 个未引用（`deathOfFranzJoseph`、`nationalism`、`southGermanConfederationHome`）；其余 31 个 `choice` 打开 pending，58 个 `auto` 自行结算，另有 3 个 `mixed`（A015、A111 等）。
- 3 月 2026 勘误：A023/A024 的修正为“总计 +1，不是每支陆军 +1”，只给打出该响应牌的玩家一方；A096 仅在明治维新之后且日本未被其他玩家控制时可打出（`japan-controlled`）。
- 23 与 28 号牌的依赖项是 `warLandDrm` 字段（响应牌记录玩家，战斗开始时给该方一次 +1）；A053 的第二次 WTT 由 `powderKeg` 分支处理；A100 的后续文本挂在 `balkanWars`/`balkanWarsAward` 的危机续跑上。

## 2. 处理器架构

每张牌走两条路径之一：

1. **声明式**：`cards.data.ts` 的 `Effect` 数组由 `engine/effects.ts#performEffect` 执行。
2. **命令式**：`Effect.type === "special"` 带 `handler`，由 `effects.ts#doSpecial` 分发。`choice` 处理器调用 `openDecision`/`openSpecialSpace` 让玩家回答；`auto` 直接改状态。缺失处理器会在 `default` 分支静默记录，但所有 89 个被引用处理器都存在。

## 3. 关键卡牌行为与裁定

### 稳定性与状态修正

- **不重复结算稳定性**：A047、H-GE-1、H-UK-3、H-FR-5 只在声明式 `stability` 效果中 +1（A047 带 `target: "AU"`）。
- **A083 Quagmire**：对任意有绥靖标记的空间 `applyPacification(-2)`（下限 0），控制者（否则影响者）`cardMarkers -= 1`；不扣稳定度，不限非洲或敌方空间。
- **A013/A014 Colonial Conflict**：排除本土时使用 `isHomeSpace`（含剧本 `homeOverride`）；**A040 British Trade** 返回另一张本土牌且不重复打出；**A052 Eastern Orthodoxy** 走五小国上限并刷新轨道。
- **A080 Machine Guns / A091 Hydraulic Recoil**：Machine Guns 只把非叛军陆战的骰点下限抬到 3（海战、叛军战斗无效）；`*` 结果开 `hydraulicRecoil` pending 由胜者选择，`**` 强制双方 +1 损失，仅 `persistent.hydraulicRecoil` 生效时触发；GW-05 重骰会重新判定。
- **A078/A080/A091 的精锐战斗加值**（`engine/eliteBonus.ts`）：战斗牌窗口之后、掷骰之前由玩家选择是否 +1 BDRM；对非叛军陆战，使用加值后该单位战后销毁。首次承诺时记录 `eliteBonusVsRebel`。大战中不询问（精锐殖民 EF 是战前单位）。只有精锐殖民 EF 与 Zouaves 总是带该条款，普通 EC 需 A080/A091 生效。
- **A069 Concert of Europe**：仅在第 5 回合及以后打出时移出游戏（`CardDef.removeFromTurn = 5`，统一由 `playability.ts#removesAfterPlay` 判定）。
- **A072 Meiji Restoration**：同时放置 `minorArmy` 与 `squadron`。
- **A096/A099**：A099 通过 `G.flags.firstCardThisTurn` 在本回合首张牌时多建一艘无畏舰；A096 写 `japanAlliancePending`，战争结束时由 `demobilizeWar` 让日本成为行动方盟友。
- **A032 American Civil War**：每个结束阶段掷 1d6（UK/FR 在南方的每个外交标记与中队 +1 DRM；两者各自至多一枚外交标记，`diplomacy`+`diplomacyExtra`），≥6 使 CSA 独立；南方计数片最多者（含外交标记；并列最高时按卡面掷骰决胜）成为永久盟友并 +1 殖民关键区，每个支持者 −1 `cardMarkers`；每结束阶段一次（`acwRolledTurn`）。
- **A039 Uprising in Ireland**：英国可立即弃一张 3/4 CP 牌抵消事件；无合法弃牌则立即结算。
- **A017/A018/A056/A073/A107/A109** 的“稳定度或弃牌”类选择走 `choosePlayerStabilityOrCard` 或逐席位链式选择，由玩家决定。
- **A052/A051/A045/H-AU-7** 各自打开空间或玩家选择；不再自动取第一个目标。
- **A048/A095/A112**：奥匈授予权利/公民权时必须选择接受国籍；A48 的 4+ 尝试只列出有权利者；无合法目标的一半自动省略（`auGrantChoice.test.ts`）。

### 宣战本国牌

- **H-GE-1 Otto von Bismarck**：+1 稳定度并获得“用本牌 CP 宣战”的权利（`grantWarDeclarationEntitlement`），行动轮保持开放；`declareWar` 不扣 `cpRemaining`，宣战记录 `war.declarationCard = IE-H-GE-1`，14.2.1 Balance of Power 不能响应。可指定两个目标并禁止玩家参战（小国盟友仍可加入）。卡面限定唯一目标为统一，宣战即确定战争目标并直接进入联盟步骤，无需在 War 页再次设定战争目标。
- **H-FR-6 Aux Armes, Citoyens!**：可指定两个关键区/目标，征服战目标下允许两个目标；允许中立玩家加入对抗攻击方。
- **H-RU-9 Russo-Turkish Wars**：仅可对奥斯曼宣战，不计 WTT/稳定度惩罚，宣战前先从符合条件的巴尔干小国中结盟一个（多个候选时选择）；非白和平获胜额外 +1 稳定度。
- **H-OT-12 Jihad**：可对控制奥斯曼本土空间或俄国的强国宣战（俄小国盟友视为俄国），不计 WTT/稳定度惩罚。
- 宣战界面集中在常驻的 War 页（`Components/WarDeclarationPanel.tsx`）；宣战成功后自动切到 War 页。双目标建模边界：最多两个目标（14.1），`coDefenders` 再多一个；防御方主防御者由现任主防御者让给副防御者（`moves.ts#chooseWarPrimary`）。16.2.1 的领土割让按印刷夺取全部目标空间（双目标声明含两名被点名防御方的空间），只算一次条约选项，不按目标拆分。

### 其他重要事件

- **H-FR-5 The City of Light**：先获得 CP，再开 `eventChoice`（`cityOfLightHome`/`stage: "drm"`）选择是否在掷骰前放弃 X CP 换 −X DRM（上限 3 且不超过钱包）；掷骰结果写入公开 `G.cityOfLightReport`，由 `components/CityOfLightResultModal.tsx` 向所有席位显示（骰点、放弃 CP、调整总值、结果、`X / 6`），遇到决策/战斗/结算时让位。
- **A063 Rapid Mobilization**：使打出方在 `startWarManeuver` 中排第一，首个战时机动部署免费，每次部署额外 1 个后备军（上限 3）。
- **A067 International Conference**：危机掷骰开放时可加 +2 DRM 并保留掷骰；作为普通事件在 WTT 5 时打出则 WTT −1，拒绝 A105 引发的危机。
- **A065 Indian Ocean Arms Trade**：白色条款在绥靖掷骰前响应（标记 −1）；灰色条款作为普通事件翻转减员叛军（无标记限制）。
- 战斗/响应牌：A058 要塞降 2 级且可无骰结束战斗；A059 仅攻方，战前敌方陆军 1 步损失（最后一步被消灭时为战斗级决定性胜利，不是战争级大胜）；A060/A061/A066 在掷骰前窗口生效，A061 的 +2 与无雷同时生效且无畏舰之后被抽到会移除替换，A062 打开支援拒绝选择；A043 需德国 EC，可从弃牌堆打出（弃一张手牌且不额外抽牌）；结束战斗的额外抽牌队列在 `battle.extraDraws`。
- 大战牌：GW-05 为掷骰后重掷（每战一次，重算差值/CRT/机枪下限），事件模式翻开一张对面已盖放的牌（每行动轮一次）；GW-03/GW-04 战后盖放对手面前，计划阶段翻开，不弃置重发；GW-06 保留失败方单位在原空间；GW-08/GW-09 政治压力与 GW-10 精疲力竭由 `persistent.politicalPressure` / `persistent.exhaustion` 与冬季结算执行。
- 12.13.1 奥斯曼工业化：奥斯曼不能用本国牌，按座次向其他玩家索要赠牌，有出价时必须接受；无出价才消耗本土牌换 3 CP。

### 卡牌检查器的“这张牌将涉及”预览（2026-12）

- `constant/cards.data.ts` 没有声明式 `targetSpace`/`targetPower`：122 张牌的目标全部由 `special`
  处理器在打牌时计算，因此静态推导不出候选。检查器预览改为**试算**：
  `components/cardSituation.ts#probeCardTargets` 在去掉 `log`、清空 `pending`/`pendingStack`
  的状态副本上调用 `engine/effects.ts#resolveCard`（桩 `ctx.random`：固定骰点；无 `events`，
  `eventsOf` 已是 no-op），读它打开的第一个 `eventTargetSpace`/`eventTargetPower`，选项经
  `data.space`、id 或前缀 id（`pacify:<space>`）识别为空间，经 `isPower` 识别为势力。
- 首个待决是 `eventChoice` 且选项 ≤4（A048、A056 等）时，对每个分支再克隆并调用
  `resolveCardDecision`，把分支自己的目标一并联出；分支选项自带空间（`pacify:<id>`）时直接用该空间。
- 打印只读**真实** `G`：控制者/占领者、`effectiveKeyType`、`spaceUnitGroups`（种类×数量、受损）、
  要塞、绥靖（含 0 值标记）、叛乱、战壕；势力行打印同盟框、与查看者的关系（`atWar`/`allied`/
  `hasTruce`/“就是你自己”）、公开数值（稳定、人力含次要人力、工业、领土与殖民地关键区）。
  每类最多 10 行，其余“另有 N 处”；决策者不是查看者时标“由英国作答”。
- 不预览：`response`/`combat`/`mandatoryResponse`、`greatWar` 牌、`eventPlayability` 当前门控不通过的
  牌（检查器自身的“不可打出”行已说明原因）、试算抛错或首个待决不是空间/势力选择的牌。没有任何
  目标行时也整块不显示；只有处理器记录 `noLegalTarget` 时才打印“当前没有符合条件的地点或势力”。
- **空候选统一记账**：`openSpecialSpace` 在候选为空时，以及 A013/A014 手写的空分支，都记录
  `noLegalTarget`（`power` 为行动方，即使 `decisionPower` 是别人）。因此“印刷说明可能没有合法
  空间、因而事件无效果”的牌（A020、A026、A034、A036、A046、A057、A084、A087…）不再无声
  空转：日志有一行、检查器显示无效果行。A027/A068/A070/RU-9 空转时仍有别的效果或前置，不在此列。
- 限制：预览是打开检查器那一刻的局面与固定骰点的试算，不保证打牌时的候选完全相同（掷骰先行的
  处理器、留一手的随机弃牌）；试算在副本上运行，处理器对 `G` 的改动不会回流。
- **决策框同款提示**：`pendingSituation`（同文件）直接读**引擎已给出的选项**，不再试算，供
  `PendingPanel`/`DecisionModal` 的 `DecisionBody` 在提示语下方打印 `ie-pending-situation`
  （“当前局面”）。覆盖空间/势力选项的 `eventTargetSpace`/`eventTargetPower`、条约的
  `treatySpace`（领土/殖民地割让与重新结盟）、`movementDestination`（复员、逐出位移）、
  意大利小国表的 `italyNavalBase`/`italianPetition`/`italianInternalWar`/`italianNationalistWave`
  （小国选项按其本土空间、`first|second` 键对展开为两个空间）/`italyOttomanWar`（突尼斯或利比亚
  → 印刷空间），以及大战中立的 `gwNeutralDeploy`/`gwNeutralDestination`。
  只在该决策属于查看者时显示（他席选项已脱敏）；两部分共用 `components/SituationBlock.tsx`，
  行文与检查器完全一致。选项标签里的指令语（“在……增加 2 点绥靖值”）不会重复成行，
  每行只写地点名与现状。

## 4. 已确认正确的约束

- **可打出门控**：`engine/playability.ts` 的 24 个卡牌门控与 10 个 `POWER_LIST_GATES`；`eventPlayability` 与 `cardAvailability` 共用同一谓词；`cpPlayability` 统一 12.0 的“任意牌可当 CP”与 A105 “手牌 ≤3”；12.0 每行动轮一张牌由 `impulseAlreadyUsed` 判定。
- **回应触发**：A44/A89/A109 通过 `responseTriggerBlock` 检查 `stabilityDecreased(Turn)` / `frLostWarTurn`；A67 只在 WTT 5；A65 只在 `pacify` 掷骰前。
- **战斗/响应牌资格**：`responseCardEligibility` 强制 A023/A024 仅机动、A063 同盟→机动与机动、A064 仅同盟步、A041/A098 `no-effect-gw` 等。
- **持续标记清理**：`TURN_DURATION_FLAG_DEFAULTS` 覆盖 12 个回合标记（含 A41 的 `landDrm`），`WAR_DURATION_FLAG_DEFAULTS` 覆盖 2 个战争标记；所有 31 个 `choice` 处理器都打开 pending；CP 链的 4 CP 上限与强制事件即时结算生效。

## 5. 逐卡清单

图例：`引擎入口` 为 `special` 处理器或声明式效果；`交互` 中 `choice` 打开玩家选择，`auto` 自行结算，`mixed` 两者兼有，`—` 无。

### 动作牌（100）

| 卡牌 | 名称 | 类型 | CP | 引擎入口 | 交互 |
| --- | --- | --- | --- | --- | --- |
| `IE-A013` | Colonial Conflict | mandatory | 2 | `colonialConflict` | choice |
| `IE-A014` | Colonial Conflict | mandatory | 2 | `colonialConflict` | choice |
| `IE-A015` | Shifting Alliances | mandatory | 2 | `shiftingAlliances` + `allianceResolution` + `allianceSystemTension` | mixed |
| `IE-A016` | Liberal Reforms | mandatory | 2 | `liberalReforms` | auto |
| `IE-A017` | Assassination! | mandatory | 2 | `wtt` + `choosePlayerStabilityOrCard` | choice |
| `IE-A018` | Socialist Musings | event | 1 | `choosePlayerStabilityOrCard` | choice |
| `IE-A019` | Skilled Diplomats | event | 2 | `mpitChoice` | choice |
| `IE-A020` | Diplomatic Incident | event | 1 | `removeAnyMinorAlliance` | choice |
| `IE-A021` | National Railroad | event | 3 | 投入工业化时结束阶段自动 `industry` +1；事件模式无立即效果（OT 禁打） | — |
| `IE-A022` | New Administration | event | 2 | `newAdministration` | choice |
| `IE-A023` | New Rifles | response | 3 | `warLandDrm` | — |
| `IE-A024` | New Artillery | response | 3 | `warLandDrm` | — |
| `IE-A025` | Divide and Conquer | event | 2 | `divideAndConquer` | choice |
| `IE-A026` | Chinese Intervention | event | 2 | `chineseIntervention` | choice |
| `IE-A027` | Foreign Investment | event | 2 | `foreignInvestment` | choice |
| `IE-A028` | The Influence of Sea Power | mandatory | 2 | `influenceSeaPower` | auto |
| `IE-A029` | Economic Boom | event | 4 | `stability` | — |
| `IE-A030` | Italy | mandatory | 2 | `italy` | choice |
| `IE-A031` | Graveyard of Empires | event | 2 | `graveyardOfEmpires` | auto |
| `IE-A032` | American Civil War | mandatory | 2 | `americanCivilWar` | auto |
| `IE-A033` | Sepoy Mutiny | mandatory | 2 | `sepoyMutiny` | auto |
| `IE-A034` | Decline of the Qing | event | 2 | `declineOfQing` | choice |
| `IE-A035` | Sick Man of Europe | event | 3 | `sickMan` | auto |
| `IE-A036` | Rebellions in China | event | 2 | `rebellionsInChina` | choice |
| `IE-A037` | The Great Game | event | 2 | `greatGame` | choice |
| `IE-A038` | Second Opium War | event | 1 | `secondOpiumWar` | choice |
| `IE-A039` | Uprising in Ireland | event | 2 | `uprisingInIreland` | choice |
| `IE-A040` | British Trade | event | 1 | `britishTrade` | auto |
| `IE-A041` | Prussian Military Tradition | response | 2 | `prussianTradition` | auto |
| `IE-A042` | The Ruhr | event | 4 | `industry`→GE | — |
| `IE-A043` | At Any Cost | combat | 2 | `combatDrm` | — |
| `IE-A044` | Paris Commune | response | 1 | `stability` + `drawReplacement`（需法国战败/稳定度触发） | — |
| `IE-A045` | Folie de Grandeur | event | 3 | `folieDeGrandeur` | choice |
| `IE-A046` | French Intervention | event | 1 | `frenchIntervention` | choice |
| `IE-A047` | The Dual Monarchy | event | 2 | `stability` + `dualMonarchy` | auto |
| `IE-A048` | Multicultural Empire | event | 1 | `multiculturalEmpire` | choice |
| `IE-A049` | South German Confederation | event | 3 | `southGermanConfederation` | auto |
| `IE-A050` | Reforms of the 1860s | event | 1 | `reforms1860s` | auto |
| `IE-A051` | Polish Revolt | event | 2 | `polishRevolt` | choice |
| `IE-A052` | Eastern Orthodoxy | event | 3 | `easternOrthodoxy` | choice |
| `IE-A053` | Powder Keg | mandatory | 2 | `wtt` + `powderKeg` | auto |
| `IE-A054` | Failed Reforms | response | 3 | `failedReforms` | auto |
| `IE-A055` | Suez Canal | mandatory | 2 | `suezCanal` | auto |
| `IE-A056` | Nationalism | event | 3 | `choosePlayerStabilityOrCard` | choice |
| `IE-A057` | Impregnable | mandatory | 3 | `targetSpace`→`fort` + `fort` | — |
| `IE-A058` | Siege Guns | combat | 2 | `siegeGuns` | — |
| `IE-A059` | Flank Attack | combat | 1 | `flankAttack` | — |
| `IE-A060` | Charge of the Light Brigade | combat | 1 | `enemyLandDrm` | — |
| `IE-A061` | Ironclads | combat | 2 | `navalDrm` | — |
| `IE-A062` | Miscommunication | combat | 2 | `miscommunication` | auto |
| `IE-A063` | Rapid Mobilization | response | 1 | `rapidMobilization` | — |
| `IE-A064` | Secret Treaty | response | 3 | `secretTreaty` | auto |
| `IE-A065` | Indian Ocean Arms Trade | response | 1 | `indianOceanArms`（`pacify(..., "marker")`）/ `flipReducedRebelToFull`（普通事件） | choice |
| `IE-A066` | Damn the Torpedoes | combat | 2 | `noMines` | — |
| `IE-A067` | International Conference | response | 4 | `internationalConference`（危机 +2 DRM / 普通事件 WTT −1） | auto |
| `IE-A068` | The United States | event | 4 | `theUnitedStates` | choice |
| `IE-A069` | Concert of Europe | event | 2 | `wtt` | — |
| `IE-A070` | Papal Influence | event | 2 | `papalInfluence` | choice |
| `IE-A071` | Urabi Revolt | event | 2 | `urabiRevolt` | choice |
| `IE-A072` | Meiji Restoration | mandatory | 2 | `meijiRestoration` | auto |
| `IE-A073` | Economic Panic | mandatory | 2 | `economicPanic` | choice |
| `IE-A074` | Berlin Conference | mandatory | 2 | `berlinConference` | choice |
| `IE-A075` | Second Industrial Revolution | event | 4 | `industry` + `industryDrm` | — |
| `IE-A076` | Zulus | event | 1 | `zulus` | auto |
| `IE-A077` | Indian Nationalism | event | 2 | `indianNationalism` | auto |
| `IE-A078` | Crack Colonial Troops | event | 3 | `crackColonialTroops` | auto |
| `IE-A079` | Loose Grip | event | 3 | `looseGrip` | auto |
| `IE-A080` | Machine Guns | event | 2 | `machineGuns` | — |
| `IE-A081` | Conquest of Central Asia | event | 1 | `conquestCentralAsia` | auto |
| `IE-A082` | Wilhelm II | mandatory | 2 | 回合结束时移除俾斯麦 `IE-H-GE-1`；自身留在德国玩家面前作提醒（`reminderFor`） | — |
| `IE-A083` | Quagmire | event | 3 | `quagmire` | choice |
| `IE-A084` | Nationalist Uprising | event | 3 | `nationalistUprising` | choice |
| `IE-A085` | Hungarian Obstinacy | event | 2 | `auNoCitizenship` | — |
| `IE-A086` | Boer Wars | event | 1 | `boerWars` | auto |
| `IE-A087` | Mahdist War | event | 1 | `mahdistWar` | choice |
| `IE-A088` | Our Place in the Sun | event | 3 | `ourPlaceInTheSun` | auto |
| `IE-A089` | Cossacks | response | 2 | `stability` + `drawReplacement` | — |
| `IE-A090` | The Eiffel Tower | event | 1 | `cityOfLight` | — |
| `IE-A091` | Hydraulic Recoil | event | 2 | `hydraulicRecoil` | — |
| `IE-A092` | Naval Arms Race | event | 2 | `navalArmsRace` | choice |
| `IE-A093` | Nicholas II | event | 2 | `nicholasII` | — |
| `IE-A094` | The Boxer Rebellion | mandatory | 2 | `boxerRebellion` | auto |
| `IE-A095` | Death of Franz Joseph | mandatory | 2 | `grantRightsOrCitizenship` | choice |
| `IE-A096` | Empire of the Sun | event | 1 | `empireOfTheSun` | choice |
| `IE-A097` | Diplomatic Recognition | event | 1 | `diplomaticRecognition` | choice |
| `IE-A098` | Dreyfus Affair | response | 1 | `frLandDrm` + `drawReplacement` | — |
| `IE-A099` | Dreadnought | event | 1 | `dreadnought` | auto |
| `IE-A100` | The Balkan Wars | mandatory | 2 | `wtt` + `balkanWars` + `wtt` + `balkanWarsAward` | choice |
| `IE-A101` | The Black Hand | mandatory | 2 | `wtt` | — |
| `IE-A102` | Moroccan Crisis | event | 3 | `moroccanCrisis` | choice |
| `IE-A103` | Bosnian Crisis | event | 1 | `bosnianCrisis` | auto |
| `IE-A104` | The Funeral of Edward VII | mandatory | 2 | `wtt` | — |
| `IE-A105` | Impulsive Ruler | mandatoryResponse | 2 | `impulsiveRuler` | auto |
| `IE-A106` | The Young Turks | mandatory | 2 | `youngTurks` | auto |
| `IE-A107` | World's Fair | event | 3 | `worldsFair` | choice |
| `IE-A108` | High Seas Fleet | event | 1 | `highSeasFleet` | choice |
| `IE-A109` | Revolution of 1905 | response | 2 | `revolution1905` | choice |
| `IE-A110` | Extreme Militarism | event | 2 | `reserve` + `reserveLimitBonus` + `extremeMilitarism` | auto |
| `IE-A111` | The Alliance System | mandatory | 2 | `shiftingAlliances` + `allianceResolution` + `allianceSystemTension` | mixed |
| `IE-A112` | Franz Ferdinand | event | 1 | `grantRightsOrCitizenship` | choice |

### 本国牌（12）

| 卡牌 | 名称 | 类型 | CP | 引擎入口 | 交互 |
| --- | --- | --- | --- | --- | --- |
| `IE-H-GE-1` | Otto von Bismarck | event | 3 | `stability` + `bismarckWar`→`declareWar` | choice |
| `IE-H-GE-2` | German General Staff | event | 3 | `germanGeneralStaff` | choice |
| `IE-H-UK-3` | Sun Never Sets | event | 3 | `stability` + `sunNeverSets` | choice |
| `IE-H-UK-4` | Balance of Power | event | 3 | `balanceOfPower` | auto |
| `IE-H-FR-5` | The City of Light | event | 3 | `stability` + `cityOfLightHome` | choice |
| `IE-H-FR-6` | Aux Armes, Citoyens! | event | 3 | `auxArmes` | choice |
| `IE-H-AU-7` | Habsburg Dynasty | event | 3 | `habsburgDynasty` | choice |
| `IE-H-AU-8` | Kaiserreich | event | 3 | `kaiserreich` | auto |
| `IE-H-RU-9` | Russo-Turkish Wars | event | 3 | `russoTurkishWars`→`declareWar` | choice |
| `IE-H-RU-10` | God Save the Tsar | event | 3 | `godSaveTheTsar` | auto |
| `IE-H-OT-11` | Modernization | event | 3 | `modernization` | choice |
| `IE-H-OT-12` | Jihad | event | 3 | `jihad` + `jihadWar` | auto |

### 大战牌（10）

| 卡牌 | 名称 | 类型 | CP | 引擎入口 | 交互 |
| --- | --- | --- | --- | --- | --- |
| `IE-GW-01` | Minor Power Entry | event | 1 | `gwMinorPowerEntry` | choice |
| `IE-GW-02` | Major Power Entry | event | 1 | `gwMajorPowerEntry` | choice |
| `IE-GW-03` | Technological Terror | combat | 1 | `gwCombatDrm` | — |
| `IE-GW-04` | Dawn of Modern Warfare | combat | 1 | `gwCombatDrm` | — |
| `IE-GW-05` | Capable Commander | response | 1 | `gwCapableCommander` | choice |
| `IE-GW-06` | They Shall Not Pass | response | 1 | `noRetreat` | — |
| `IE-GW-07` | Submarines | event | 1 | `gwSubmarines` | choice |
| `IE-GW-08` | Political Pressure | event | 1 | `gwPoliticalPressure` | choice |
| `IE-GW-09` | Political Pressure | event | 1 | `gwPoliticalPressure` | choice |
| `IE-GW-10` | Exhaustion | mandatory | 1 | `gwExhaustion` | choice |
