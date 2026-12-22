# Imperial Elegy — 卡牌事件与数据修正

122 张印刷卡牌的逐卡记录（100 行动牌 + 12 本土牌 + 10 大战牌），以及 VASSAL 模块勘误与据此修正的卡牌数据。数据来源为 `constant/cards.data.ts`、`engine/effects.ts`、`engine/playability.ts`、`engine/combatCards.ts`；按规则的覆盖见 [`RULES.md`](RULES.md)。

## 1. 概览

- 122 张牌全部有实现，每张都能打出并答完所有 pending；`fuzz.test.ts` 是“逐张打出不崩溃”的安全网。
- 95 处 `special`，涉及 89 个处理器；声明式效果 15 种（`special` 95、`flag` 19、`wtt` 7、`stability` 7、`industry` 3、`drawReplacement` 3、`allianceResolution` 2，其余 `mpitChoice`/`targetSpace`/`fort`/`removeCard`/`removeThisCard`/`cityOfLight`/`reserve`/`jihad` 各 1）。
- `doSpecial` 有 92 个 case，其中 3 个未引用（`deathOfFranzJoseph`、`nationalism`、`southGermanConfederationHome`）；其余 31 个 `choice` 打开 pending，58 个 `auto` 自行结算，另有 3 个 `mixed`（A015、A111 等）。
- 3 月 2026 勘误：A023/A024 的修正为“总计 +1，不是每支陆军 +1”，只给打出该响应牌的玩家一方；A096 仅在明治维新之后且日本未被其他玩家控制时可打出（`japan-controlled`）。
- 23 与 28 号牌的依赖项是响应牌的玩家记录字段（战斗开始时给该方一次 +1）；A053 的第二次 WTT 由事件分支处理；A100 的后续文本挂在 `balkanWarsAward` 的危机续跑上。

## 2. 处理器架构

每张牌走两条路径之一：

1. **声明式**：`cards.data.ts` 的 `Effect` 数组由 `engine/effects.ts#performEffect` 执行。
2. **命令式**：`Effect.type === "special"` 带 `handler`，由 `effects.ts#doSpecial` 分发。`choice` 处理器调用 `openDecision`/`openSpecialSpace` 让玩家回答；`auto` 直接改状态。缺失处理器会在 `default` 分支静默记录，但所有 89 个被引用处理器都存在。

## 3. 关键卡牌行为与裁定

### 稳定性与状态修正

- **不重复结算稳定性**：A047、H-GE-1、H-UK-3、H-FR-5 只在声明式 `stability` 效果中 +1（A047 带 `target: "AU"`）。
- **A083 Quagmire**：对任意有绥靖标记的空间 `applyPacification(-2)`（下限 0），控制者（否则影响者）`cardMarkers -= 1`；不扣稳定度，不限非洲或敌方空间。
- **A013/A014 Colonial Conflict**：排除本土时使用 `isHomeSpace`（含剧本 `homeOverride`）；**A040 British Trade** 返回另一张本土牌且不重复打出；**A052 Eastern Orthodoxy** 走五小国上限并刷新轨道。
- **A080 Machine Guns / A091 Hydraulic Recoil**：Machine Guns 只把非叛军陆战的骰点下限抬到 3；`*` 结果开 `hydraulicRecoil` pending 由胜者选择，`**` 强制双方 +1 损失，仅 `persistent.hydraulicRecoil` 生效时触发；GW-05 重骰会重新判定。
- **A078/A080/A091 的精锐战斗加值**（`engine/eliteBonus.ts`）：战斗牌窗口之后、掷骰之前由玩家选择是否 +1 BDRM；对非叛军陆战，使用加值后该单位战后销毁。首次承诺时记录 `eliteBonusVsRebel`。大战中不询问。只有精锐殖民 EF 与 Zouaves 总是带该条款，普通 EC 需 A080/A091 生效。
- **A069 Concert of Europe**：仅在第 5 回合及以后打出时移出游戏（`CardDef.removeFromTurn = 5`，由 `playability.ts#removesAfterPlay` 判定）。
- **A072 Meiji Restoration**：同时放置 `minorArmy` 与 `squadron`。
- **A096/A099**：A099 通过 `G.flags.firstCardThisTurn` 在本回合首张牌时多建一艘无畏舰；A096 写 `japanAlliancePending`，战争结束时由 `demobilizeWar` 让日本成为行动方盟友。
- **A032 American Civil War**：每个结束阶段掷 1d6（UK/FR 在南方的外交标记与中队 +1 DRM），≥6 使 CSA 独立；南方计数片最多者（并列按卡面掷骰）成为永久盟友并 +1 殖民关键区，每个支持者 −1 `cardMarkers`。
- **A039 Uprising in Ireland**：英国可立即弃一张 3/4 CP 牌抵消事件；无合法弃牌则立即结算。
- **A017/A018/A056/A073/A107/A109** 的“稳定度或弃牌”类选择走 `choosePlayerStabilityOrCard` 或逐席位链式选择。
- **A048/A095/A112**：奥匈授予权利/公民权时必须选择接受国籍；A48 的 4+ 尝试只列出有权利者，无合法目标的一半自动省略（`auGrantChoice.test.ts`）。
- **A052/A051/A045/H-AU-7** 各自打开空间或玩家选择，不再自动取第一个目标。

### 宣战本国牌

- **H-GE-1 Otto von Bismarck**：+1 稳定度并获得“用本牌 CP 宣战”的权利（`grantWarDeclarationEntitlement`），行动轮保持开放；`declareWar` 不扣 `cpRemaining`，宣战记录 `war.declarationCard = IE-H-GE-1`，14.2.1 Balance of Power 不能响应。可指定两个目标并禁止玩家参战（小国盟友仍可加入）。卡面限定唯一目标为统一，宣战即确定战争目标并直接进入联盟步骤。
- **H-FR-6 Aux Armes, Citoyens!**：可指定两个关键区/目标；允许中立玩家加入对抗攻击方。
- **H-RU-9 Russo-Turkish Wars**：仅可对奥斯曼宣战，不计 WTT/稳定度惩罚，宣战前先从符合条件的巴尔干小国中结盟一个；非白和平获胜额外 +1 稳定度。
- **H-OT-12 Jihad**：可对控制奥斯曼本土空间或俄国的强国宣战（俄小国盟友视为俄国），不计 WTT/稳定度惩罚。
- **CP 模式边界**：这四张牌只有结算**事件**时才授予「用本牌 CP 宣战」的授权（`grantWarDeclarationEntitlement`）；把它们当普通 CP 牌打出（含经 CP 链供 CP）不会授权，也不带印刷限制——Bismarck 的统一限定/双目标/禁止参战、俄土与圣战的目标清单、征服免罚与胜利 +1 稳定都不适用，宣战只按 13.0 的一般规则发起。12.17 勘误要求「本牌的 CP 全部用于宣战」，`declareWar` 以 `impulseCardCp` 校验；`useCpChain` 会把该值改成「本牌 + 链牌」的 4 CP 封顶合计，所以经链供 CP 再宣战时提交的是合计值，链上 CP 一并计入战争预算（引擎不区分二者，普通行动牌供链时同样如此）。反过来，已持授权时本行动轮的出牌机会已被事件用掉（12.0），`cpChain` 与 `useCpChain` 都会拒绝，授权与链不能叠加；链只能为尚未发放权的普通 CP 出牌垫钱。
- 宣战界面集中在常驻的 War 页（`components/WarDeclarationPanel.tsx`），成功后自动切到 War 页。双目标建模边界：最多两个目标（14.1），`coDefenders` 再多一个；防御方主防御者由现任主防御者让给副防御者（`moves.ts#chooseWarPrimary`）。16.2.1 的领土割让按印刷夺取全部目标空间，只算一次条约选项。

### 其他重要事件

- **H-FR-5 The City of Light**：先获得 CP，再开 `eventChoice` 选择是否在掷骰前放弃 X CP 换 −X DRM（上限 3 且不超过钱包）；结果写入公开 `G.cityOfLightReport`，由 `CityOfLightResultModal.tsx` 向所有席位显示。
- **A063 Rapid Mobilization**：使打出方在 `startWarManeuver` 中排第一，首个战时机动部署免费，每次部署额外 1 个后备军（上限 3）。
- **A067 International Conference**：危机掷骰开放时可加 +2 DRM 并保留掷骰；作为普通事件在 WTT 5 时打出则 WTT −1。
- **A065 Indian Ocean Arms Trade**：白色条款在绥靖掷骰前响应（标记 −1）；灰色条款作为普通事件翻转减员叛军。
- 战斗/响应牌：A058 要塞降 2 级且可无骰结束战斗；A059 仅攻方，战前敌方陆军 1 步损失（最后一步被消灭时为战斗级决定性胜利）；A060/A061/A066 在掷骰前窗口生效，A061 的 +2 与无雷同时生效；A062 打开支援拒绝选择；A043 需德国 EC，可从弃牌堆打出（弃一张手牌且不额外抽牌）。
- 大战牌：GW-05 为掷骰后重掷；GW-03/GW-04 战后盖放对手面前，计划阶段翻开，不弃置重发；GW-06 保留失败方单位在原空间；GW-08/GW-09 与 GW-10 由 `persistent.politicalPressure` / `persistent.exhaustion` 与冬季结算执行。
- 12.13.1 奥斯曼工业化：奥斯曼不能用本国牌，按座次向其他玩家索要赠牌，有出价时必须接受；无出价才消耗本土牌换 3 CP。

### 卡牌检查器的“这张牌将涉及”预览

- `constant/cards.data.ts` 没有声明式 `targetSpace`/`targetPower`：122 张牌的目标全部由 `special` 处理器在打牌时计算，因此静态推导不出候选。检查器预览改为**试算**：`components/cardSituation.ts#probeCardTargets` 在去掉 `log`、清空 `pending`/`pendingStack` 的状态副本上调用 `engine/effects.ts#resolveCard`（桩 `ctx.random`），读它打开的第一个 `eventTargetSpace`/`eventTargetPower`。
- 首个待决是 `eventChoice` 且选项 ≤4（A048、A056 等）时，对每个分支再克隆并调用 `resolveCardDecision`，把分支自己的目标一并联出。
- 选项经 `data.space`、id 或前缀 id（如 `pacify:<space>`）识别为空间，经 `isPower` 识别为势力。打印只读**真实** `G`：控制者/占领者、`effectiveKeyType`、`spaceUnitGroups`、要塞、绥靖（含 0 值标记）、叛乱、战壕；势力行打印同盟框、与查看者的关系（`atWar`/`allied`/`hasTruce`/“就是你自己”）、公开数值（稳定、人力含次要人力、工业、领土与殖民地关键区）。每类最多 10 行，其余“另有 N 处”；决策者不是查看者时标“由英国作答”。
- 不预览：`response`/`combat`/`mandatoryResponse`、`greatWar` 牌、`eventPlayability` 当前门控不通过的牌、试算抛错或首个待决不是空间/势力选择的牌。只有处理器记录 `noLegalTarget` 时才打印“当前没有符合条件的地点或势力”。
- **空候选统一记账**：`openSpecialSpace` 候选为空时，以及 A013/A014 手写的空分支，都记录 `noLegalTarget`。因此 A020、A026、A034、A036、A046、A057、A084、A087 等牌不再无声空转（日志有一行、检查器显示无效果行）；A027/A068/A070/RU-9 空转时仍有别的效果或前置，不在此列。
- **决策框同款提示**：`pendingSituation` 直接读引擎已给出的选项，供 `PendingPanel`/`DecisionModal` 打印 `ie-pending-situation`（“当前局面”）。覆盖 `eventTargetSpace`/`eventTargetPower`、`treatySpace`、`movementDestination`、意大利小国表与民族主义浪潮、大战中立的 `gwNeutralDeploy`/`gwNeutralDestination`。只在该决策属于查看者时显示；两部分共用 `components/SituationBlock.tsx`，选项标签里的指令语（“在……增加 2 点绥靖值”）不会重复成行。意大利小国按本土空间展开，民族主义浪潮的键对与奥斯曼战争的“突尼斯或利比亚”按印刷空间展开。
- 限制：预览是打开检查器那一刻的局面与固定骰点的试算，不保证打牌时候选完全相同；试算在副本上运行，处理器对 `G` 的改动不会回流。

### 自动结算牌的“这张牌现在会带来的变化”

- `auto` 处理器不打开待决，`probeCardTargets` 读不到任何目标，所以这类牌原先在检查器里完全不出块。`components/cardSituation.ts#cardEffectPreview` 为它们单独维护手写描述器（`EFFECT_DESCRIBERS`），只读真实局面，输出第二个块 `ie-card-effect`（标题“这张牌现在会带来的变化”），由 `HandTray.tsx` 与目标块并列传给检查器。
- 覆盖范围：全部 100 张行动牌与 12 张本土牌中，**70 张在开局局面就有块**（目标块或变化块），前置局面满足后另有 8 张（A031/A034/A036/A037/A049/A079/A081/A088，以及 A096/A102/A108/H-AU-8）显示。变化块覆盖如下：
  - **声明式差值**：A029 经济繁荣、A042 鲁尔区、A075 第二次工业革命（含“不占用工业化牌”与给其他人的 +2 DRM）、A090 埃菲尔铁塔、A101 黑手党、A104 爱德华七世葬礼、A069 欧洲协调（同时说明第 5 回合起改为移出游戏）。稳定度按 0–6 夹取、工业按 `maxIndustryOf`（含封锁）、光之城按 6、世界紧张按 0–5 夹取；到达上限时打印“已在上下限、无变化”，世界紧张触顶时点名危机表。
  - **永久规则牌**：A080 机枪、A091 液压后坐（各自已生效时不重复承诺）、A093 尼古拉二世、A085 匈牙利顽固、A082 威廉二世（读德国本土牌池，不读对所有人清空的 `removed`）。
  - **简单处理器**：A016 自由主义改革（逐势力预备军步数前后 + 建造限制）、A019 熟练外交官（4 点影响力逐次分配）、A021 国家铁路（事件模式无立即效果）、A027 外国投资（两个收牌方的工业化槽：自动结算、旧牌退回本土牌槽或弃牌堆、已持自动标记时工业必 +1）、A028 海权的影响（副本重算 `refreshPowerProjection`，按处理器算术判定英国两倍门槛）、A031 帝国坟场、A032 美国内战（掷骰与英法 +1 DRM 条款）、A033 印度兵变、A035 欧洲病夫、A040 英国贸易、A047 双重君主制、A049 南德意志邦联、A050 1860 年代改革（只列三个骰点分支）、A055 苏伊士运河（读 `persistent.suezCanal` 与埃及控制者）、A068 美国（贸易与大棒两支）、A072 明治维新、A076 祖鲁人、A077 印度民族主义、A081 征服中亚、A086 布尔战争、A088 阳光下的地盘、A094 义和团运动、A106 青年土耳其党（精英军与人力）、A110 极端军国主义（预备军框 + 大战未爆发 −1 VP）、及本土牌 H-GE-1、H-UK-3、H-UK-4、H-FR-6、H-RU-9、H-OT-12。
- **刻意不出块**，理由写在代码注释里：A022 新政（从私有目标牌堆抽三张）、A030 意大利（掷表）、A048/A095/A112 奥匈授予（掷骰 + 选择，且 A048 会顺带触发奥匈不稳定局势）、A071/A102/A103 暗拍（打出的牌对所有人隐藏）、H-GE-2（弃牌堆内容对所有视图清空）、H-AU-8 凯撒帝国（掷骰）。A040 只点名本土牌池而不说具体是哪张——选择记录在私有标记里。H-FR-6 只说“若法国干预/教宗影响在弃牌堆中”，因为弃牌堆内容在 `privacy.ts` 中对每个视图都清空，预览不能声称它不在。
- 与目标块同样的门控：`response`/`combat`/`mandatoryResponse`、`greatWar`、`eventPlayability` 未通过的牌、观察者、未列入描述器的牌一律不出块。A035 的 `changeStability` 可能顺带触发奥匈不稳定局势（公开掷骰），预览不承诺该后续；骰点牌不代入骰面。

## 4. 已确认正确的约束

- **可打出门控**：`engine/playability.ts` 的 24 个卡牌门控与 10 个 `POWER_LIST_GATES`；`eventPlayability` 与 `cardAvailability` 共用同一谓词；`cpPlayability` 统一 12.0 的“任意牌可当 CP”与 A105 “手牌 ≤3”；每行动轮一张牌由 `impulseAlreadyUsed` 判定。
- **回应触发**：A44/A89/A109 通过 `responseTriggerBlock` 检查 `stabilityDecreased(Turn)` / `frLostWarTurn`；A67 只在 WTT 5；A65 只在 `pacify` 掷骰前。`responseCardEligibility` 强制 A023/A024 仅机动、A063 同盟→机动与机动、A064 仅同盟步、A041/A098 `no-effect-gw` 等。
- **持续标记清理**：`TURN_DURATION_FLAG_DEFAULTS` 覆盖 12 个回合标记（含 A41 的 `landDrm`），`WAR_DURATION_FLAG_DEFAULTS` 覆盖 2 个战争标记；所有 31 个 `choice` 处理器都打开 pending；CP 链的 4 CP 上限与强制事件即时结算生效。

## 5. 模块勘误与数据修正

所用压缩包为 `Imperial Elegy 1.1.0-beta.4.vmod`（VASSAL 3.7.26）。其卡槽存在制作错误，以现行 playbook 与印刷牌面为准。以下修正均已写入代码（数据中的 `source` / `correction` 字段），避免静默回归。

1. **Wilhelm II 是 82 号牌，不是 81 号**。模块没有该牌面：`CardSlot` 指向 `Action Card 81_result.jpg`（与 *Conquest of Central Asia* 重复）。补充原始扫描 `scripts/imperial-elegy-supplements/action-082.jpg`（发布为 `cards/action-082.jpg`）确认：82 号，2 CP，mandatory，1880s，文字为“At the end of this turn remove the German home card Otto von Bismarck from the game. Place this card in front of the German player as a reminder.”。实现：回合结束时把 `IE-H-GE-1` 移出游戏，Wilhelm II 放在德国玩家面前作提醒（`powers.GE.reminders`，公开），不进弃牌堆也不移出游戏。
2. **法国国家目标 22 缺失**。模块只有 17–21 与 23–24。补充扫描 `goal-FR-22.png`（由提供的 JPEG 无损转为 PNG）确认其为 **Peace in Our Time**：3 VP，“The GW does not occur.”，已在 `constant/goals.ts` 补回并计入 49 张总表。
3. **21 号牌的槽位图像错误**。`Action Card 21_result.jpg` 重复了 27 号牌。补充扫描 `action-021.jpg` 确认 *National Railroad*：3 CP 事件，“If played into industrialization automatically increase your Industry by 1 during the end phase.”，底部“Cannot be played by OT”，BOT BOX 的 GE/UK/FR/AU/RU 五格亮起。实现为 3 CP 事件：事件模式无立即效果，OT 事件不可打（`POWER_LIST_GATES`），作工业化牌打出时结束阶段自动工业 +1，并纳入 BOT BOX。
4. 三张补充扫描均由提取脚本逐字节发布，并在 `manifest.json` 记录来源、尺寸与校验和；模块压缩包仍缺这些图像，源文件保存在 `scripts/imperial-elegy-supplements/`。不再有文字重建卡面。
5. **英国面板**：压缩包同时含 `Playerboard UK.jpg` 与 `.png`，模块选用 PNG，提取脚本只发布 PNG。
6. **年代入场**：牌按印刷牌号与牌面入场（13–70 / 71–81 / 82–91 / 92–99 / 100–112），不使用模块按图像槽位记录的存档位置（21 号槽位标错）。存档位置记录在 `data/generated/deck-entry.json` 仅作交叉核对。由此战役牌堆初始 58 张，1870s/1880s/1890s/1900s 回合开始各加入 11、10、8、13 张。
7. **牌面文字**：牌面在模块中为 247×385。OCR 在 5 倍放大下定位并交叉核对，但每张牌正文均对照原图人工复核。95 与 112 号确实共用印刷的权利/公民权模板，不是转录错误。
8. **国家目标牌池**：奥匈有九张国家目标；#31 *Precarious Position* 仅用于 1870 与 1880（规则 2.4 与 playbook），保留在 `GOALS` 但不进入 `CAMPAIGN_GOALS`（48 张）与战役抽牌池。
9. **21 与 82 号的机器人框**：规则 9.2 在部分行动牌 CP 下方印有 2×3 BOT BOX（GE/UK、FR/AU、RU/OT），见 `BOT_BOX`（33 张）。补充扫描确认 **21** 的五格亮起、OT 空白，故 `BOT_BOX[21] = ["GE","UK","FR","AU","RU"]`；**82** 没有 BOT BOX，不列入。机器人按 34.3.4 处理 21 号牌时直接投入工业化。
10. **卡面灰条与底部条件条**：印刷牌面在正文中用灰色底条排第二/替代条款，并在底部深棕色条上印打出条件。矢量卡面按数据里的 `CardDef.clauses`（`shade: "grey"`）与 `CardDef.playNote` 复现这两类结构；内容按 2026-03-20 勘误显示——**A053 Powder Keg** 的灰色小国 OR 分支已被勘误废除，卡面不画（正文只有放叛军一条）；**A100 The Balkan Wars** 的灰条（第二次 WTT 与马其顿授予）引擎仍结算，照画；**A096 Empire of the Sun** 的条件条含勘误追加的“日本未被其他玩家控制”。A065/A067 的灰条与 `options` 一一对应。`text` / `textZh` 不变，卡牌表与检查器理由继续读完整转录。

## 6. 逐卡清单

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
