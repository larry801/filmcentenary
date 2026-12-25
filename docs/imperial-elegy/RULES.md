# Imperial Elegy — 规则覆盖与实现状态

对照 `IE_rule.pdf`（含 2026-03-20 勘误）与 `IE_playbook.pdf` 的现状。逐卡记录见 [`CARDS.md`](CARDS.md)，界面与验收见 [`UI.md`](UI.md)，不变量见 [`INVARIANTS.md`](INVARIANTS.md)。

状态标签：**已实现**（类型化状态、带校验的 move/effect、确定性结算并有测试）、**部分实现**（覆盖印刷规则一部分或做了简化）、**自动默认**（规则要求选择而引擎确定性代选）、**未实现**（无实战路径）。

## 章节矩阵

| 规则 | 状态 | 要点 |
| --- | --- | --- |
| 1–4 基本概念 | 已实现 | 席位顺序、阶段、骰子与半 FP 取整、行动轮每轮一牌；4.2 计数片表（六列强 + 24 非玩家行）拦截全部创建路径，表外六行保持 `null`。 |
| 5 单位、堆叠、LoC | 已实现 | 类型化单位与上限、5.5.3 超堆叠、5.6 补给两个时点与位移、5.1.3–5.1.6 独自精英清除；无补给点/消耗经济。 |
| 6–7 面板与轨道 | 已实现 | 稳定/人力/工业/关键区/预备/公民权等轨道与表格；英国殖民关键区 7；39 条国民特性条目全部 live。 |
| 8 同盟与 MPIT | 已实现 | 同盟框、宣战位移、8.1.2 成员禁宣战、8.2–8.6 全流程；Aux Armes 双中立按 Triple Entente 优先默认。 |
| 9–12 卡牌与行动阶段 | 已实现 | 100/12/10/49 卡牌数据；年代牌堆；外交与谈判；行动、平定、要塞、对外事务门禁、响应/战斗窗口、CP 链、工业化。 |
| 信息保密 | 已实现 | `redactForView` 隐藏对手手牌/目标/牌堆/秘密标志/待决；公开日志白名单；热座/单人一步撤回。 |
| 13–17 有限战争 | 已实现 | 宣战校验、预算、盟友同意与拒绝处罚、停战阻断、先手、机动/部署/战时移动、多盟友条约分配、投降、白和平、复员。 |
| 18–19 战斗 | 已实现 | CRT/BDRM、支援、精锐、损失、EC/EF、要塞、战壕/机枪、全部海战规则、19.10 两栖、19.1 拦截、19.2 避战、联合海军。 |
| 20 结束阶段 | 已实现 | 印刷 12 步顺序及每步玩家选择；20.1 保护/一步、20.3 非玩家建造、20.4 最近港口、20.5 裁减、20.8 WoI、20.9 同盟平局选择、20.11 抽留目标；A026 中国干预截止。 |
| 21–23 叛军、意大利/波兰、危机 | 已实现 | 叛军/WoI、意大利小国表与统一、波兰 22.5、完整危机表与归咎事件、23.5 中立加入、关闭 22.1.3 选择。 |
| 24–32 大战 | 已实现 | 爆发、同盟、目标、国家意志、顺序/奖励槽、规划/机动/冬季、GW 弃牌重洗、封锁、殖民战争、29.3 中立加入、30.0 失守/收复、30.1 首都投降、30.2 大国投降、32.4 非玩家宣战、25.3/GW #2、25.5/25.6 爆发选择、28.1 战壕、32.1 美国限制、26.2 CP 转移。 |
| 33 国民特性 | 已实现 | `characteristicsCoverage` 39 条全部 live；失败的 Unstable Situation 把 −1 卡牌标记并入总数；TSRR 是移动额度。 |
| 34 机器人、剧本 | 已实现 | 印刷剧本全部可玩；规则 34 机器人引擎、BOT BOX、随机插件；任意席位可设机器人并中途交出/收回。 |

## 已接入的引擎模块

| 模块 | 作用 | 接线 |
| --- | --- | --- |
| `engine/limitedWar.ts` | 战争目的校验、预算、盟友同意/拒绝、先手、胜负分类、条约校验、复员与免费行动 | `moves.ts`、`treatyChoice.ts` |
| `engine/treatyChoice.ts` | 条约选项/空间生成、受益人/击出展开、待决选择与应用 | `moves.ts` |
| `engine/greatWarFlow.ts` | GW 规划发牌/刷新、正面战斗牌、CP 转移、奖励/盟友行动轮、机动、冬季、战壕、封锁、29.1–29.3 | `game.ts`、`moves.ts`、`privacy.ts` |
| `engine/crisisTable.ts` | 印刷 23.0–23.5 表数据与结算 | `greatWar.ts#crisisRoll` |
| `engine/diceOdds.ts` | 掷骰前概率算术（d6、A080 下限、2d6、百分比措辞）；无导入，供各引擎模块共用 | `battleOdds.ts`、`crisisOdds.ts`、`combat.ts`、`pacification.ts` |
| `engine/battleOdds.ts` | 战斗掷骰前的逐差值战损/胜方/概率（含 18.8 双倍、战壕、水雷） | `components/BattleOddsTable.tsx` |
| `engine/crisisOdds.ts` | 危机表六面结果的概率（会议重掷归一化） | `greatWar.ts#openCrisisDecision` |
| `engine/characteristics.ts` | 国民特性：稳定、抽牌、DRM、支援、征兵上限、公民权、AU/FR/RU/OT 特别行动 | `rules.ts`、`combat.ts`、`deck.ts`、`effects.ts`、`moves.ts` |
| `engine/nationality.ts` | 主体/少数民族与 AU 公民权匹配 | `rules.ts`、`victory.ts`、`effects.ts` |
| `engine/combatCards.ts` | 数据驱动战斗牌、模式、GW-03/04 生命周期 | `combat.ts`、`moves.ts`、`effects.ts` |
| `engine/privacy.ts` | `redactForView` 脱敏 | `game.ts#playerView` |
| `engine/economy.ts` | 年代/回合映射、CP 链、工业/预备辅助、结束阶段顺序 | `game.ts`、`moves.ts`、`board.tsx` |
| `engine/playability.ts` | 事件可打性判定 | `moves.ts`、`board.tsx` |
| `engine/counters.ts` | 4.2 海军上限与计数片池拦截 | `moves.ts`、`greatWarFlow.ts` |
| `engine/poland.ts` | 22.5 波兰独立/控制/上限/补给/预备 | `endPhase.ts`、`limitedWar.ts`、`moves.ts` |
| `engine/alliance.ts` | 同盟框、三人上限、位移 | 20.9、事件、29.3 |
| `engine/endPhase.ts` | 20.1/20.3/20.4/20.5/20.8/20.9 的类型化步骤 | `beginEndPhase`、`resolveEnd` |
| `engine/navalMovement.ts` | 12.3 海军移动点、苏伊士/达达尼尔、港口进出 | `navalMove`、复员海军移动 |

`engine/greatWar.ts` 保留一次性大战规则（危机编排、爆发、意大利、关键区失守辅助、胜利），回合循环在 `greatWarFlow.ts`。

## 1–4 基本概念

席位顺序（GE、UK、FR、AU、RU、OT）、行动方、列强、控制、标记、战争/和平/大战状态、骰子与半 FP 取整（4.1/4.1.1）、回合与行动轮（4.5）、每行动轮一张牌（12.0，`impulseAlreadyUsed`）均为 **已实现**。

4.2 计数片上限 **已实现**：`engine/counters.ts` 转录六列强与 24 行非玩家表，拦截征兵、建 EF、建舰队、小国建造、大战抽兵与波兰征兵；海军上限 2/2（A092 为 4/4；GE 大陆聚焦在统一前保持 2/2）。UK 的 “Join Your Country's Army!” 免费陆军按 British 5 / Indian 4 / CW 1 分池检查。表外六行（Tuscany、Papal States、Egypt、Morocco、Korea、Mexico）保持 `null`，不臆造上限。

## 5 单位、堆叠、交通线

- 军队（两步）、预备军、EC/EF/精英殖民 EF、Zouave、分舰队、无畏舰均为类型化单位；堆叠上限主地图（含北非）3、子图与所有奥斯曼家乡 2、港口 4 海军；5.5.3 超堆叠在行动轮开始损失一步并限制防守 FP。
- 5.6 补给：`hasLoc`/`isSupplySource`/`brokenLoc` 经友方或占领空间做 BFS，补给源为受控家乡关键区。5.6.2 在行动轮开始扣一步、−1 BDRM、无支援（2/3 项在每次战斗/支援窗口实时判断，1 项在本方下一行动轮开始只扣一次）；5.6.3 平时断交军队移往最近友方 LoC；只有军队检查 LoC。地图上不存在补给点/消耗经济。
- 5.7 事件位移：陆军去最近友方 LoC 空间，舰船去相邻海军盒，无去处则消灭（`effects.ts#displaceUnitToFriendlyLoc` 等、`rules.ts#sweepOrphanedMinorUnits`）。
- 5.1.3–5.1.6 独自留下的 EC、精英殖民 EF、Zouave 在战斗结束与行动轮边界被清除（`eliminateAloneEliteUnits`），剧本开局与 A78 放置豁免；5.3.2/18.6.3 EF 损失耦合按每个军团每次步损结算一次（`combat.ts#coupleEfLoss`，含消灭路径，记入 `battle.efCouplings` 与战报）；5.1.2 预备军无额外移动条款。33.2.2 英国快速部署的“在友方港口结束移动”由 `planNavalTransport` 强制。

## 6–7 面板与轨道

稳定、人力、工业、领土/殖民/阿拉伯关键区、预备框、光之城、公民权、印度稳定、TSRR、圣战均有类型化状态与显示；表格转录于 `constant/powers.ts`。数据修正：英国殖民关键区起始 **7**（非 9）；英国次级人力轨道按印刷框；补四处港口↔海军盒海路；埃及为独立小国（`minorHome: "Egypt"`）。`engine/characteristicsCoverage.ts` 记录 39 条印刷条目，全部 `live`。

## 8 同盟与 MPIT

- 同盟框、承诺/结盟状态、宣战位移、卡牌位移、8.1 中立框限制与 UK/Aux Armes 例外、Status Quo/均势路径、8.1.2 同盟成员不可宣战（`declarationDefenders`；小国战争封锁扫描该小国全部受控空间的外交/同盟标记）、8.2 宣战位移（双中立由防守方选，默认在机动开始时确定）、8.3/16.2 苛刻条款、8.4 三人上限经唯一 `shiftAlliance` 强制（仅 8.2 强制防守方位移例外）、8.5/8.6 MPIT 与同盟结算、8.6 结算（每正向标记 d6+影响力，≥10 移两格，平局按回合顺序，意大利重掷）、8.7 示例均为 **已实现**。
- A015/A111 完整流程：合法相邻位移、行动轮开始中立锁定、结算后条件性 WTT +1（同盟玩家数多于中立或三人同盟；仅 +1，排除意大利）。
- 8.6 公共结算记录：20.9 回合结束步骤与行动阶段卡牌触发的同盟结算完成后都写入公开的 `allianceReport`（`AllianceResolutionResultModal.tsx`，`ie-alliance-resolution-modal`），逐国与统一意大利列出结算前 MPIT 影响力、每轨原始骰点与合计、偏移方向、应移/实移格数、8.4 上限或轨道端点阻挡、平局由玩家选择及顺序合计；该窗立即弹出并保留到手动关闭（不随回合推进消失）。平局决策的 `details`/`detailsZh` 打印各轨骰点与 8.6.1 说明，其他席位也可见。
- 解释：Aux Armes 双中立默认按 Triple Entente 优先（无提示）；宣战与 14.2 路径会询问。MPIT 矩阵在地图的轨道浮层上（`components/TracksPanel.tsx`，矩阵本体 `MpitMatrix`）；开战后只读并换成两阵营名册。

## 9–12 卡牌与行动阶段

- 数据：行动牌 100（13–112），本土牌 12，大战牌 10（均 1 CP：5 事件、2 战斗、2 响应、1 强制），国家目标 49（24 排名 + 25 成就；战役 48，每列强 8 张）；类型 57 事件/23 强制/12 响应/7 战斗/1 强制响应；CP 24×1/53×2/18×3/5×4。A021/A082/NG-22 由补充原始扫描核对并发布（见 [`CARDS.md`](CARDS.md)）。
- 牌堆/准备：印刷年代带 58/11/10/8/13；洗牌、抽牌、可选随机弃牌换 +1 稳定；首轮按 `cardsToDraw` 公式；回合 1–7 标签 1850s–1910s，1860s/1910s 为空标签带，每回合新增 58/0/11/10/8/13/0（`prepBegin` 调用 `beginTurnDecade` 并推进 `G.decade`）。
- 外交（11.0/11.1）：本土牌选择、梅特涅遗产（第 1 回合）、谈判桌（`showCard`/`hideCard` 仅展示；11.1 随机转交由 `proposeDeal`/`respondDeal`/`counterDeal`/`settleDeals` 在阶段关闭时按席位顺序抽取，排除本土牌；见 [`UI.md`](UI.md) 谈判桌）。
- 行动：CP/事件、强制事件、征兵、建舰队、海军移动、影响力/外交、小国同盟、建/移 EF、平定、要塞、工业化、CP 链、再部署（12.15/15.2.4 行军/15.2.5 铁路）、宣战与陆战均已接入；12.10 EF 目的地校验；12.1 新要塞须在受控/占领的欧洲空间且陆军在场，等级等于花费 CP（1 或 2），可 1 CP 升级至多 2 级；12.16 平时仅可打叛军，战时防守方须为敌国或宣战造成的交战非玩家。
- 12.2 预备军征募按花费步骤执行：优先补员已有减员预备军，否则按 1/2 CP 新建 1/2 步。常备军团的整补可显式指定具体军团（`recruit(..., {unitId})`，同格同族减员军团中的一支；不属于候选则拒绝而不新建），地点门禁仍为本土领土关键区。12.11 平定完整：`pacificationProblem` 要求影响力/控制标记、陆军在场、无叛军，并且每空间每行动轮一次；A65 标记模式在掷骰前窗口使用；进入未受控空间的陆军放置 0 标记（海军基地 2），随最后陆军移除；阿尔及利亚 Pac 0 与西非影响力转化各立即恢复一个关键区。
- 15.2/27.5 行动清单由 `engine/phaseActions.ts` 强制：有限战争机动或大战开始后拒绝平时行动；第三共和国 12.7 授权在战时仍可用。13.4.4 进攻中国（勘误）：清军满编放入目标关键区，协助方获得 +1 卡牌标记。12.4 整备（`refitNavalUnit`：1 CP、友方港口、非大战）与建造地点由同一门禁校验。
- 对外事务标记（4.8/12.5–12.9）统一由 `engine/foreignAffairs.ts` 判定。12.5.3 只能放小国空间；外交无需 LoC；12.5.1 影响力须为未受控陆地且可经盟友小国追踪 LoC；12.6 移除限制仅影响影响力；12.9 任何玩家可翻转盟友标记且保留原主；12.9.1 海军优势港口翻转费用 3 CP。12.8 的盟约是一枚实体标记：13.4.2/realignment 为便于判定在受控空间都写 `ally`，地图由 `allyMarkerHere` 只在同名空间画一次。13.4.2 求援同样受 4.2.1 五小国上限约束（超限玩家不再被询问；勘误 13.4.5 的 Bismarck 越限分支不经求援）。
- 响应卡窗口：行动轮开始、有限战争机动轮开始、战时同盟步骤（A063/A064）、大战机动轮开始；`responseWindowFor` 与 `responseCardEligibility` 强制 `warOnly`/`gwOnly` 与各卡触发（A44/A89/A109 需记录的战败/稳定下降；A67 需 WTT 5 且在开放危机内；A65 在平定掷骰前；A105 的 WTT 上升回合内可响应但 CP 模式关闭）。这两个函数已迁到 `engine/responseWindows.ts`，`moves.ts` 仅再导出，以便预约排空在不引入 `moves` 循环的前提下复用同一判定。
- 响应预约（引擎提供的便利，非印刷规则）：`reserveResponse` / `cancelReservedResponse` 让持牌者在自己的行动阶段行动轮（或战时机动轮、大战机动轮）内、私下把一张可预约响应牌（`RESERVABLE_RESPONSE_CARDS`：`type === "response"`，排除战斗/战斗窗/`gwOnly`，以及窗口不是行动轮边界的 A064（联盟步骤，无触发点）、A65（平定掷骰前）、A67（开放危机））登记到 `powers[].flags.reservedResponses`（与 `savedCards` 同形的逗号串，私有，不进 `PUBLIC_POWER_FLAGS`）。预约不检查 `responseCardEligibility`（A54 的窗口属于奥斯曼行动轮，英国只能在英方行动轮预约）；登记后在窗口打开时由 `effects.ts#fireReservedResponses` 按 4.3 席位序结算，且在结算瞬间才用 `responseCardEligibility` 判定，故 A54 的“青年土耳其党之后”与 A41/A98 的大战无效照常生效。触发点：`finishImpulse`、`startFirstActionImpulse`、`recordWarPass`、`startWarManeuver`、`greatWarFlow` 的 `activateImpulse` 与 `startGwManeuver`（均在 `beginImpulseUpkeep` 之后、大战还须在 `beginGwImpulse` 重置 `gwActionsThisImpulse` 之后、且在任何 `beginNavalStartBattles` 之前），以及 `resolvePending` / `declinePending` 尾部（被待决挡住的预约在决策关闭后排空；预约只开出 `eventChoice` 类待决、不会开出战斗，故 `finishBattle` 无需再接排空）。`discardCard`/`removeCard` 与 `playCard` 的移出手牌处清理同牌预约，触发时若牌已离手则静默丢弃。结算复用 `settleResponseCard`（与手动 `playResponseCard` 同一函数体）。预约与取消的日志键为私有（`privacy.ts` 的 `OWNER_ONLY_LOG_KEYS` 令非持有者读不到该行，避免“有人握着响应牌”本身成为泄漏）。机器人仍走 `playResponseCard` 实时打出，不参与预约；触发型响应（A44/A89/A109/A105）仍以即时打出为主，若在其行动轮边界已成立则会被一并预约结算。
- 战斗牌窗口：支援声明后、掷骰前，攻方再守方；掷骰后有 GW-05/GW-06 窗口。数据驱动全部 7 张行动战斗牌与 GW-03–06；A061 的 +2 与无地雷合并，A066 选择无地雷或任一方 +1；A058 降两级要塞并可提前结束战斗；A059 仅攻方、对敌陆军一步损失，最后一步为战斗级决定性胜利；A062 选择不能支援的空间并剥离已承诺支援；A043 需德国 EC、可从弃牌堆打出；附加抽牌入 `battle.extraDraws`，在 `finishBattle` 抽取。GW-05 掷骰后重掷一次；GW-03/04 面向下摆在对手面前，规划时翻开，永不重新发牌。
- 9.1.1.1 随机弃牌统一排除本回合已选的本土牌；A040 记住本回合打出的本土牌并返回另一张；A052 走 4.2.1 五小国上限；A013/A014 排除本土改用 `isHomeSpace`（含 `homeOverride`）。
- 存牌（12.0）：英国可存 2 张，其余 1 张（含响应/战斗牌）；成功出牌重置连续停牌。所有牌都可作 CP 打出，唯一限制是 A105 冲动统治者（手牌 ≤3）。免费殖民 CP（A088/UK-3）由 `spendColonialCp` 优先扣减。
- CP 链（12.14）：最多 2 张；链上的强制事件立即结算；之后须再出一张牌供 CP（`useCpChain`），单次行动上限 4 CP，供牌不计入两张；牌面朝上留到行动阶段结束弃掉，CP 不结转。链上牌不可用于工业化。手牌为空但 CP 链有牌时该席位不被跳过（保留行动轮，可停牌），行动阶段在所有手牌与 CP 链牌都处理完/全部停牌后才结束。「使用 CP 链」是每一张可作 CP 手牌自身的操作，仅在该牌此刻能供 CP 时出现（强制牌没有；9.1.1 的本土牌属于普通 CP 牌，在手的选中本土牌与 A040 给的另一张本土牌都可作供牌，打出后回本土牌池而不进弃牌堆，检查器与展开行同列），点击按「操作确认」偏好确认；链栏只显示链上牌与合计（链空或其余不可供时用 `ie-cp-chain-reason` 说明），某张手牌可用时不再需要先在下拉框选牌；链满 2 张时「CP 链」加牌按钮不再出现。CP 链可用且只剩最后一张手牌时，界面（回合提示与手牌区）提醒先用 CP 链打出该牌。
- 工业化：卡牌 + 结束阶段掷骰（d6 + CP + DRM ≥5，RU/OT ≥6）；本土牌可作工业牌并在掷骰后归位；槽位中的强制事件仍触发但不产生 CP（12.13）。12.13.1 奥斯曼不能使用本国牌，只能由 OT-11 现代化或依席位顺序由其他列强赠牌；其手牌因此不画「工业化」控件（`showIndustry`），原因由检查器列出。
- 卡牌目标：Second Opium War、Rebellions in China、Berlin Conference、Urabi Revolt、Moroccan Crisis（暗拍：顺序面朝下出价、d6+CP、埃及 +2、英国援助、平局重掷、至少两牌 WTT +1）、Naval Arms Race、High Seas Fleet、Empire of the Sun、The Balkan Wars、Submarines、Political Pressure、Exhaustion、Nicholas II、The Young Turks 均有校验选择；印刷 “OR” 卡（A045 A048 A051 A052 A068 A073 A107 A109、GW-01、AU-7）开出真实选择；A48/A95/A112 询问哪个民族获得权利/公民权。详见 [`CARDS.md`](CARDS.md)。
- 信息保密：`playerView` 调用 `engine/privacy.ts#redactForView`；秘密 move 标记 `redact: true`；框架撤销关闭。热座/单人经 `engine/undo.ts` 提供一步撤回（快照在插件状态，不在 `G`，跳过机器人 move）。各席位只看到自己的手牌、目标、目标牌堆、GW 牌与秘密标志；牌名日志参数对非持有者隐藏，除非规则公开打出；`PUBLIC_POWER_FLAGS` 为公开标志白名单。打到桌上、CP 计入公开预算的牌一并公开：`warBudgetCard`（13.7 防守方预算牌）与 `allyJoinedWar`（14.0 参战牌）在日志中点名牌，由 `discardCard(..., {log: false})` 让动作行成为唯一一条记录。

## 13–17 有限战争

- 宣战校验（目的/目标在花 CP 前）、战争预算（卡 CP + 工业）、13.7/14.0 战争预算牌只排除强制事件、13.7 防守方一张牌、盟友调用（需被邀方私下同意，拒绝按 14.0 处罚且不能二次调用，停战伙伴不能加入）、先手、行军/铁路/海军/陆战/部署预备、投降、条约选择、停战与复员均已接入。13.7 与 14.0 打出的预算牌是公开牌：日志点名该牌与 +CP，战局报告「阵营、预算与目的」（`ie-war-report`）在预算合计后按 `war.defenderBudgetCards` 列出「国别：牌名（+N CP）」，含观战者。
- 12.17.2 的印刷顺序（13.7 预算牌 → 14.0 召唤盟友 → 14.2 同盟转换 → 14.3 先手）在引擎里按「只强制必选项」执行：13.7 与 14.0 是可选动作，窗口内任意先后；14.2 的同盟框选择（`war.defenderShift.choice`）是必做项，`finishWarDefenseSetup` 在该选择未答时返回 `INVALID_MOVE` 并记 `warDefenseRefused`，界面 `finishWarDefense` 门禁为 `allianceShiftOpen`、下一步引导指向战局页。主防御方换人时该选择先按既有默认结算（`chooseWarPrimary` 让位与 14.2.1 势力均衡接受之前），避免选择落在 `chooseAllianceShift` 不认的盟友记录上；机器人（规则 34 与 Victoria）在防守准备前先答 8.2（协约国优先，满三或进攻方在协约侧时改同盟国）。「完成防守准备」按钮不是印刷步骤，而是关闭 13.7 / 防守方 14.0 / 13.6 投降窗口的显式开关，二次确认文案写明。
- 4.4、14.3、15.0：攻方启动机动，参战方按先手顺序轮流行动。每轮可用 1 CP 执行一项行动，行动后交棒会中断连续停牌。同一行军、铁路或海军行动可分批移动，每个单位限动一次。参战且有玩家指挥的意大利排在每圈最后，整场共用 2 CP，独立停牌。全员连续停牌或主战国首都失守时进入胜利步骤。
- 12.17 勘误「本牌的 CP 全部用于宣战」的边界：印「用本牌 CP 宣战」的本土牌（Bismarck、Aux Armes、俄土战争、圣战）只有打出**事件**才拿授权，作为 CP 牌打出（含经 12.14 CP 链）只是普通 CP，无印刷限制；经链供 CP 时 `impulseCardCp` 已被 `useCpChain` 改成「本牌 + 链牌」的 4 CP 封顶合计，宣战会按合计校验（`cp === impulseCardCp` 且 `cpRemaining === impulseCardCp`），链上 CP 因此一并计入战争预算——引擎区分不了哪几 CP 来自链，普通行动牌供链时也一样。
- 细节：`declareWar` 使用 `validateWarAim`；征服施加 WTT/稳定惩罚；4.9.3 玩家行动致 WTT 5 可触发危机；12.17.1 在 WTT≥3 时禁止新宣战。`startWarManeuver` 计算先手（卡 CP、GE 运动战破平、工业、席位兜底），A063 把该交战方提前。`deployReserves`（15.2.3）：1 CP、半数工业向上取整（1–3）、须有仅陆地的 LoC；A063 首次免费并多一支预备军（上限三）。15.2.6 陆战相邻由 `checkLandBattle`（`not-adjacent`）强制，同格仅 12.16 叛军与 28.1.2 战壕例外。15.2.4/15.2.5（`engine/wartimeMovement.ts`）：行军一步或两格清晰连接，遇敌军/敌方要塞/中立领土停止；铁路走友方路径并消耗每支军队一个半工业槽（至少 1）。19.11 在此解析延迟海军工作。
- 16.2.4/16.2.5 正义防御：荣誉防守方胜利的占领豁免并把家乡归还原主；殖民割让检查失败方首都到受控陆地的连接。Living Rules v1.1：割让后验证平时 LoC，归还家乡恢复实际所有者，少数民族解放为显式空间/民族选择，动态独立家乡可保留。16.2.1 领土割让按印刷夺取声明的全部目标空间（双目标 14.1 声明含两名防御方的空间），只消耗一次条约选项（`bismarckWar` 回归）。
- 15.5 投降：攻方开出的条件由防守主方接受/拒绝（拒绝保留行动轮）；小国不单独立出提示。
- 17.1 战后封锁：按印刷把俄国玩家及本次战争中的俄国盟友纳入太平洋 TSRR 门控（`blockade.ts#blockadeTrace(..., "17.1")`；战争名册按 4.9.4，无战争时才退回 8.x 同盟框）。15.2.5/33.5 允许俄国及其战时盟友使用已完成的铁路。
- 解释/默认：条约受益方为玩家列强与独立小国；双方都击出时的白和平顺序经提议/应答/还价，兜底按先手；最终先手平局掷骰（`initiativeRollOff`）；A081 中亚征服让一支俄国预备军留在亚洲（按 `region:"asia"` 读取）。
- 13.4.2 求援（2026-12 排查）：奥斯曼对埃及宣战会触发求援——埃及无玩家盟友时按 13.4.3 表求援，埃及行第一选择是 UK/FR 掷骰，机器人按 PAC「Bots will aid minor powers」必然接受，且达上限的玩家不再作为候选。这是规则本身；宣战面板会提示“第一个接受援助的玩家立即获得该小国结盟，并作为防守主方与你作战”。地图上盟约只画一枚标记（同名空间）。

## 18–19 战斗

- 陆战：CRT、BDRM、支援（18.3.1 支援空间取两个战斗空间邻域并集，两栖仅取守方邻接；18.3.2/18.3.3 逐单位判定半额并只对整格总和向上取整一次；每方至多两空间）、精锐、损失（18.6 主力优先；紫色单位仅当会因此被消灭且同格仍有未减员玩家单位时受保护）、EC/EF 消灭、撤退、18.7.1 推进（主攻至少一支必进，支援不可推进，18.8 跟进使用实际推进单位）、要塞、战壕、机枪（非叛军骰值下限 3）、液压反冲、稳定 DRM、战斗牌与战后抽牌、18.8 后续、小国防守窗口。
- A078 精锐加成：投入的 EC/精英殖民 EF/Zouave 在战斗牌窗口后 +1，非叛军战斗后消灭该片；大战不适用。小国防守（18.3.2）：有控制玩家的空间由控制者获得防守支援与战斗牌窗口；独立小国自动承诺支援且不开窗口。
- 海军：海军骰、无畏舰/分舰队 FP（分舰队基础 FP 先合计，对无畏舰只对总和减半时向上取整一次）、防守要塞 FP、受防关键区港口水雷（在战斗牌窗口之后结算，因此 A061/A066 可取消）、战斗牌窗口、19.7–19.9 撤退/占领/港口要塞、GW-06 不可撤退、19.10 两栖、19.1 拦截、19.2 避战、19.5 全部 DRM、19.4/19.6 无畏舰多数损失（水雷与海战两池多数相加并按无畏舰步数封顶）、19.11 被位移海军单位、GW 多盒 NMP、过境拦截、联合海军。
- 12.3 海运目的地：勘误只限制**平时**——“Land units using naval movement during peacetime must end the impulse in a port they control”。战时/大战中军团可结束在海军框（19.10 唯一可能的备战方式；`planNavalTransport` 只在 `wartime`/`gwManeuver` 放行框目的地），平时仍要求己方控制港口，3.2.8 的海军基地禁入不变。
- 19.11 细节：`queuePortNavalDisplacements` 立即位移至相邻盒以便 15.3 占领；`resolveDeferredNavalWork` 逐个排空，兜底走 15.1 海军开局队列。
- 解释/默认：分裂撤退在 512 种合法组合以内直接枚举完整列表，超过时改用逐单位待决选择器（所有合法分配仍可达）；19.8 港口分裂同样处理；只要存在多个合法撤退目的地/分配就打开玩家选择，仅唯一合法目的地时自动结算；19.1 在部分 19.8 移动后仅决定性胜利才保留中断移动（2026-03 勘误）；19.4 水雷撤退选择无条件开放；无法撤退的部队被消灭（19.7）；防守方不能撤入攻方出发盒；无护航运输单独不引发战斗；19.5 海战无相邻支援。

## 20 结束阶段

`beginEndPhase` 按印刷 12 步（`endPhaseOrder`）执行，`resolveEnd` 为确定性驱动，在规则提供选择处暂停：

20.1 每玩家选择一步陆军或保护己方 1–2 级要塞（仅无任何收益时才提供跳过）；20.2 要塞衰减（维护中与印度要塞豁免）；20.3 非玩家建造框（波兰 2，意大利走 22.4 计划）；20.4 海军返回最近友方/影响力港口（平局由所有者选，敌占港口不算友方，满港留海）；20.5 所有者裁减超人力陆军；20.6 工业化；20.7 停战倒计时；20.8 独立战争推进/独立；20.9 同盟结算（平局由玩家选）；20.10 WTT −1；20.11 国家目标抽取（回合 1/3/5，选择归还一张，未决定时保留首张）；20.12 回合/年代推进并在第 7 回合结束。

A026 中国干预在 20.12 顶部、`G.turn` 仍为当前回合时结算（`qingPenalty` 未决）；清军并入空间中已有的叛乱记录，截止时只移除 `REBEL:Qing` 单位。20.3 意大利 `heldBack` 计数片按 22.2/22.3.1/4.2 上限。

## 21–23 叛军、意大利/波兰、危机

- 叛军、逐空间独立战争、控制权剥夺与叛军陆军均已实现；21.1 关键区惩罚与热点判定读取棋盘上存活的叛军单位；21.0 在 WoI 标记下消灭的规则在 `removeUnit`；21.4 先击、13.1.1 友方叛军、21.2 攻方占领均实时。
- 意大利（`greatWar.ts#italyTable`）：22.1 失去梦想、起义、请愿（永久 +1 标记）、内部意大利战争（4.2 池）、民族主义浪潮、统一掷骰 DRM；22.2 `unifyItaly` 翻面、转化为 `IT`、清标记、移除小国部队、给三军一分舰队并执行 22.4 再部署；22.3.1 王国表 1–2/3–4/5–6/7+ 与意土战争；22.4 `redeployItaly` 用共享计划（罗马先、最多两个边境、分舰队到那不勒斯或皮埃蒙特；上限 5 陆军、额外 2 海军）；22.4 单独防守条款。
- 波兰（22.5，`engine/poland.ts`）：常备 3、预备 2、上限受控波兰空间 +1、预留框、征兵决定、20.3 两步重建与 TSRR 互动。
- 危机：`engine/crisisTable.ts` 完整实现印刷 23.0–23.5 表（10 行、6 列结果、巴尔干表、`*`/`**`/`†`/`>6` 脚注）；`crisisRoll` 处理一次国际会议（WTT 回 4，第二次重掷）、特殊结果，且只有危机表显式选中意大利为边境国时驱动 25.3 意大利（引发牌自身不归咎）；Powder Keg/Balkan Wars 第 2 步掷出国际会议同样中止爆发、WTT 回 4 并恢复引发牌余下文本；23.5 中立加入按引发事件只拉入目标、威胁/应答方、相关盟友与明确卷入的牌。A067 +2 DRM；被卷入大战的小国同时记入 `gwMinorBelligerents` 与盟友标记。
- 未决/默认：邻接关系由印刷家乡的陆地连接导出；部分行需引发牌实际提高 WTT 才可达；A100 的第二次 WTT 上升仍可能在其子决定后触发第二次危机。

## 24–32 大战

- 流程（`engine/greatWarFlow.ts`）：`beginGwTurn` 重洗 GW 弃牌（26.0）、发 GW 牌、标记正面战斗牌、重置预算（`max(2, industry)`，FR 第二帝国 +1）与规划标志；`startGwManeuver`/`advanceGwImpulse` 推进顺序与 `"bonus"` 槽；`performGwManeuver` 校验部署、抽兵、整备、行军、铁路、海军、联合海军与陆战（各花 1 预算）；`resolveGwWinter` 处理封锁、殖民战争、29.3 中立加入、消灭、第 5 回合上限与下一规划步。
- 27.1–27.3：`engine/gwImpulse.ts` 共享单一预算行动判定；卡牌资助一个不同的非陆战即时行动；GE 免费部署独立；结束与停牌区分；精疲力竭在行动轮结束激活。27.7/27.4：行动重置连续停牌历史，拒绝过早冬季，中立玩家只获得事件行动轮并可恢复。27.5.1/27.5.3/27.5.4：整备需 LoC，舰队整备需友方港口，1 CP EC 移动并入有补给的友方陆军。
- 26.2 规划 CP 转移：仅盟友、1 CP、每个施予者一次、需 LoC。GW 战斗牌来自 `gwCard` 与面前正面牌，含掷骰后 GW-05/06 窗口；正面牌经 `gwFaceupCombat`/`revealGwCombatCard` 公开；GW-03/04 留在面前不重发；GW-05/06 进 `gw.discard`。
- 25.3 与 GW #2：美国/意大利经 `majorEntryOptions`/`resolveMajorPowerEntry` 入场；25.3 意大利（`engine/italyEntry.ts`）：中立不加入、结盟框才掷骰（4+ 参战、3− 退回中立；其余框不消耗骰子）、承诺自动加入；23.3 危机表显式选中意大利为边境国时强制加入**与目标敌对**的同盟（引发牌本身从不归咎意大利，无危机表结果即不归咎），25.4 入场稳定为 0 时 +1；GW #2 意大利 4–6 移向所选同盟并参战，标记钉在本方（`pinItalyChitToSide`，日志记 `from`/`to`），1–3 不位移也不参战；32.1 美国离开受墨西哥/加拿大限制。美国、意大利入场后各自拥有行动轮与预算。
- 32.4 大战非玩家宣战（`engine/gwNonPlayerWar.ts`）：行动轮内宣战，反对同盟放置盟友标记（协议成员或掷骰兜底），持中立标记者可被询问加入（`gwNonPlayerJoin`）；`gw.nonPlayerBelligerents` 被 `hostileOwner`/`legalLandBattleTarget` 读取；30.2 小国消灭继承标记。
- 30.2/32.1/32.2/29.1.1 美国与意大利稳定与投降（`engine/gwMajors.ts`）；罗马被敌占立即投降。
- 29.3 中立加入为玩家选择：选合法同盟（三人上限）或留在局外；多个中立掷骰排序；加入者获免费再部署、部署预备与下一槽位，留下者获 1 奖励 CP。
- 30.1 首都占领投降：AU/RU/OT 须同时失首都与副首都；占领即时、幂等；标记移除，槽位变为该同盟奖励行动轮，小国盟友标记重分配。30.0 关键区失守 −1（RU 焦土吸收第一次）、收复 +1（`applyGwKeyCapture`）。28.1 战壕在 GW 第 1 回合建立，攻击需满编陆军并多付一步，支援减半，GW-06 不可撤退导致战线转移。冬季（或规划步）淘汰的席位立刻交还 `activePower` 给秩序轨上首个存活席位（机动步中途淘汰仍保留席位直到它自行 `gwPass`，即 30.0/30.1 的印刷例外），见 `eliminatePower` 与不变式 E02。
- 29.1 封锁：从首都到海军盒的 LoC 集合（波罗的海/黑海终点；苏伊士关闭与达达尼尔拒绝生效；每大战年最高工业 −1，下限 3；美国北大西洋检查并入冬季结果）。17.1/29.1 的 TSRR 共用者印刷差异按各自步骤执行：17.1（有限战争结束）门控俄国及其该战争盟友，29.1（大战冬季）只门控俄国玩家本身，俄国盟友保留自己的普通太平洋海路（`blockadeTrace`/`blockadedAt` 显式接收 `"17.1" | "29.1"`；15.2.5/33.5 的已建成铁路共用不变）。29.2 殖民战争：EF/精锐（Zouave 按 5.1.6 等同精英殖民 EF 计 +2）/陆军/海军优势修正、对抗掷骰、损失、领土转移、英俄稳定与下一规划步 1/3 奖励 CP，损失/转移/分配为实时待决。
- 25.5/25.6 爆发选择：25.5 真人补抽每轮只重洗一次并暂扣所抽目标，选择后才把未留目标放回牌堆；牌堆不足 3 张仍打开强制选择并记 `outbreakGoalShortDeck`，空堆记 `outbreakGoalDeckEmpty`；所持 NG 在爆发结算时公开（`outbreakGoalScores` 不再对他人隐藏，并记录公开的 `outbreakGoalsScored` 日志），补抽过程中对手只见张数，所抽/所留/放回 id 在日志中脱敏；稳定度修正按计分时点快照（`outbreakStabilityVp`）供 25.6 与终局使用。25.6 每轨一项、25.6.1 UK EC 选择所在陆军。

## 自动默认与未决解释

- **15.6**：盟友退出战争时，境内参战友军撤离，敌方占领持续至战争结束。退出的玩家陆军集中至首个合法未占本土空间，优先选空地；无合法本土空间时由实际占领首都的玩家选定一个陆地空间。
- **18.7 / 19.7**：仅当合法撤退分配唯一时自动结算；存在多个合法目的地时打开 `combatRetreat` 玩家选择；组合数超过 512 时逐单位询问。没有合法撤退空间的单位被消灭，并按 19.7 的写法记入战斗公开报告（`battleReport.defenderUnits`/`attackerUnits`，满编制步数、不计入 CRT 步损），避免该计数片无声消失（不变式 C04）。
- **剧本**：Alternate GW 第 2–5 步均为真实 setup 待决；`applyAltGwUncontrolledSpaces` 与 `placeAltGwInventory` 仅保留为确定性默认/测试后备。历史大战教学的 Fiji 作为离图控制标记状态存在。
- **2.2.2 / 2.3**（`IE_rule.pdf` 页 6）：最佳调整后队友与最佳中立平局时，同盟与所有并列中立共同获胜；No GW 按同盟总分及自身平局规则。出版方未澄清前维持。
- **31.0**（页 52）：双方各剩一人且无中立时，1v1 终局不算单方同盟失败，游戏继续至一方被消灭或 GW 回合上限。
- **机器人 34**：印刷 PAC 未给和谈接受策略，`warPeace`（含和约条款同意）按 34.3 掷骰在可选项间决定。
- **机器人 25.5 / 34.1**：25.5 的 NG 补抽对机器人取最高印刷 VP 的确定性默认；34.1 机器人是否经历 25.5 抽留属规则未明。
- **25.5 计分**：现有事件负 VP 已在 `powers.vp` 中计一次；仓库没有独立的 −1 VP 标记或 GE/RU 特性修改 NG 分的印刷来源，故不另造修正项。
- **33.4 梅特涅遗产**：按规则原文以 `engine/scenario.ts#isMetternichTurn`（`G.turn === 1`）触发，即战役与 1850 教学；1870（第 3 回合）、1880（第 4 回合）与首回合为 7 的 GW 教学/altGw 不触发，特性面板显示「本剧本不触发」。
- **所有实战 move 都有棋盘控件**；`openDecision` 在待决期间按 boardgame.io 需要扩大活动席位，规则仍由 `G.activePower` 与 `resolvePending` 席位检查把守。

## 33 国民特性

`engine/characteristicsCoverage.ts` 的 39 条全部 `live`（零 display-only）：

- **GE**：运动战破平与大战先手；统一转化；+1 人力；大陆聚焦平定 2 CP 与统一前 2/2 海军上限；高级参谋部（首个战争/GW 行动轮一次免费部署，不与 A063 叠加）；德意志邦联（打赢统一战争后合并巴伐利亚/萨克森/汉诺威，含再调整收益，永久家乡）；关税同盟（GE 控制的德国统一空间计领土关键区并作家乡/补给源）；铁血！。
- **UK**：无预备军；平时英国陆军全球上限；伦敦第一军团 +1 DRM；印度卡/DRM；王冠珠宝；可存 2 张；印度陆军受殖民人力限制并在回合/战争结束自动位移；印度要塞豁免；印度独立（33.2.2）；2026-03 勘误；快速部署；加入你的国家军队！；维持现状与 CW 陆军。
- **FR**：光之城（≥4 关键区 +1 牌）；第二帝国→第三共和国；第二帝国 +1 GW 预算；第三共和国每回合 2 免费同盟 CP；Zouave +1 DRM/平定与重建；拿破仑遗产。
- **AU**：梅特涅（第 1 回合外交阶段结束时触发；1870/1880/GW 系列不触发）；双重君主制；三项特别行动（改革 3 CP、扩展公民权 3 CP、合并 3 CP）；不稳定局势完整弃牌/标记选择（私有待决，失败无独立 −1 视觉）；新出路；大陆强权平定；团结他们；公民民族统一战争与意大利仲裁者；完全公民权移除少数民族并把该民族移出民族起义目标；A48/A95/A112 选择民族。
- **意大利（5.6.1 例外）**：统一后 `IT` 单位按玩家式 LoC 追溯至受控意大利家乡关键区。
- **RU**：TSRR（+1 牌/+2 关键区、每行动轮免费铁路，只是移动额度无铁路单位）；无尽空间只作用于战斗空间；农业工业 6；沙皇镇压；第二罗马（伊斯坦布尔终局 +2 VP，大战爆发另有 +2，胜战争后交给俄国；奥斯曼首都切到安卡拉）；焦土；蒸汽车预备上限；总关键区阶梯。
- **OT**：穷基础设施 2 堆叠上限；地方自治；土耳其/阿拉伯分池与阿拉伯人力、4/2 常备计数片；欧洲化 6 且不能使用本国牌；圣战；A106 两 EC。

## 34 机器人

- 机器人（`engine/bot.ts`）：Priority 1/2 表、BDIT 目标、BMPIT 影响力、战时/GW 优先级、结束阶段偏好、待决自动应答；印刷 BOT BOX 转录 33 张牌，驱动 B1 Priority 1 第 3 步与 34.3.4；`engine/botRandom.ts` 提供骰子；未列出待决（含 `warPeace` 和谈与 `francoPrussianConcession` 等）按 34.3 掷骰；任意席位可设机器人并中途交出/收回（`setSeatBot`、`ieBotDriver.ts`）。
- 机器人 PAC（A12）：模块 `images/Chart Bot 1.png` / `2.png` 已发布为 `charts/bot-pac-1.png` / `bot-pac-2.png`，并在 `referenceCharts/botPlayerAid1.ts` / `botPlayerAid2.ts` 双语转录。已按 B1/B2 交叉核对并测试：`botReferenceCharts.test.ts` 固定 BDIT 主/子地图逐骰对应，`botBdit.test.ts` 覆盖 BDIT 决策。已实现：小国同盟 2 CP；自动绥靖必成且预留实际费用；Priority 2 roll 1 的 BDIT 子地图影响力与 EF 建造/移动后尝试绥靖；roll 2 的 2 CP 同盟、OT 的 B2 脚注（优先在埃及放外交/结盟）、主地图 BDIT 外交与随后“放置并移除”；同一区域内多个合法目标按 34.3 掷骰；Priority 2 印刷 DRM；未列出的待决（含 `allianceTie`、GW 中立/殖民选择、`auUnstable` 等）按 34.3 掷骰而非取首项；BMPIT 单次行动轮单一目标、双骰投意大利；中立机器人 BMPIT 在自身与目标列之间按剩余 CP 奇偶分摊、奇数归自己；行动轮开始时若 Priority 2 掷出 5-6 且牌堆顺序有可打事件牌，则直接以事件牌开局（不再先花 CP 导致该行不可达）；各强国本土牌选择（`botPreferredHomeCard`，含 GE 宣战兵力门槛）与 B2 战争目标；B2“守方陆军步数领先 ≥4 不进攻”硬门禁；roll 3-4 的子骰；roll 5-6 与 BOT BOX 排除 34.5 的响应/战斗牌和 A105；自动工业化仅用 1/2 CP 牌。
- 战时优先级 2（`bot.ts#wartimePriorityTwo`，2026-12）：B2 的“Attack/defend war goals”在有限战争机动步生效——对本方尚未拿下的战争目标（攻方：未被己方持有；守方：未被攻方持有）在 34.4.1 的 4 步强度门禁内发起相邻陆战；无可战时朝最近目标走一步行军/铁路；守方另把受威胁首都并入目标。不主动提议和谈、不投降（16.1.4/16.1.5 仍只由真人提议）。接入 `botDecisionInPhase` 与 `victoriaWartime`；回归见 `wartimeWarGoals.test.ts`。此前缺少该行时，机器人只会攻相邻敌都，随后预算花完即停牌，机器人对局几乎必然在全员停牌边界判白和。
- 战时/GW 海军行（`bot.ts#wartimeNavalOrders`、`gwNavalAttack`，2026-12）：B2 把“Attack*”与陆战同等对待，19.0/19.1/19.10 因此必须被机器人真正尝试。顺序为：19.10 两栖突击（框内 1–2 支军团 + 本方舰队，探 `amphibiousAssaultCheck`）→ 19.0 接触战（相邻敌舰队，按舰船 FP 的“敌方多出 ≥4 FP 不进攻”门禁）→ 朝最近敌舰队出海一步（`planNavalMove` 逐段，跳过满港与敌框）→ 12.3 备战（港口军团随同格舰队驶入贴敌港的海军框）。GW 的 1–3 行在陆战候选之后接同一套扫描，经 `gwRequestAccepted({kind:"naval"})` 探针后才给出 `navalMove`。进入 `botDecisionInPhase` 与 `victoriaWartime`（Victoria 把海军机动视为 HPD，这里就是它的默认解）。回归见 `botWartimeNaval.test.ts`。
- 19.1 拦截（2026-12）：`botPendingMove` 不再为 `navalInterception` 掷骰，改按 `interceptionModifiers` 的 DRM 判定——DRM ≥ +1（掷 4+，约五成）选择 `intercept:<port>`，DRM ≤ 0（需掷 5+）选 `skip`；一个窗口内各港 DRM 相同，故取第一个拦截选项。
- B2 停牌顺序（2026-12）：优先级 1 的 `passWarMove` 不再抢跑。印刷停牌三条件中的“无可行攻击*”要求战争目标行与海军行都空手，因此 `botDecisionInPhase` 先取优先级 1 的非停牌动作 → 战争目标行 → 海军行 → 才落到优先级 1 的停牌 → 预算 >2 的强制行动。
- 2026-12 补齐（B1/B2 逐行）：避战 `navalAvoid` 按 34.3 在 `pending.options`（`fight` 与各 `avoid:*`）上掷骰，不再硬编码“永远交战”；34.5 的响应/战斗/`mandatoryResponse`/A105 排除先于 BOT BOX 判定（A41 的普通事件仍走 `eventPlayability` 的放行线）；现代化只赠 ≤2 CP 牌（B1“不会给 OT 3 CP 牌”）；同盟投票优先牌堆顶的**非本土牌**（B2“用牌堆顶的非本土牌加入战争”）；中立 BMPIT 改掷 `alliedBmpitDice`+`bmpitTarget`（命中自己顺移下一列），奇数 CP 仍归自己；allied 分支新增 `prohibitedBmpit` / `alliedBmpitTargetLegal`（不鼓动盟友离盟、不强化敌方同盟，命中时以含 attempt 的状态键骰重掷 1–6）。
- 2026-12 补齐（战时/GW 优先级与本土牌）：战时 Priority 1 的敌都一律取自 `capitalOf(G, enemy)`（OT 用 `otCapital`），并新增“受威胁首都驰援”（`wartimeCapitalDefense`）；GW 新增 `gwPriorityOne`（攻/进敌都 → 护己都 → 未部署预备军 >1 时 `gwDeploy`），`gwPriorityTwo` 加“每减员军团 +1 DRM”、4–5 行全满编转 6、6 行“征召不得耗尽人力”（`gwDraftSpaceWithoutExhaustion`）、1–3 行“移动以防守稳定度空间”（`gwDefendStabilitySpaces`）；GW 行军/部署候选先过 `maneuverDestinationProblem`（5.5.3 落点堆叠），不再只信 fixture 放行的 flow 探针。B2“Bot War Budget”：防守方牌堆顶为本土牌或强制事件时新增 `setAsideWarBudgetCard` move 把该牌放回牌堆底再打下一张（仅 bot 席位可用，日志只记“放回一张牌”不记牌名）。AU 统一战争目标按 AU BDIT 列排序（1–2 德意志 / 3–4 意大利 / 5–6 巴尔干，状态键骰），Victoria 仍优先 Bavaria/Saxony/Hanover；FR 征服战争按 B2 掷骰择一相邻玩家强国、再掷 1–3 取 2 key / 4–6 取 1 key、BDIT 区域选点；GE Bismarck 在存在第二个**无玩家盟友**小国时补 `secondTarget`（经 `declareWar` 克隆探针），仅 rule34。3 CP 事件按 B1 的 (1)(2)(3) 逐条判向（`eventHelpsBot` 只读确定方向的印刷 effects，`choice`/`special`/`targetPower` 等返回“未表态”并回落到“≤2 CP 才打”）。
- 2026-12 补齐（近似项再收一轮）：B2 脚注“*Bot attacks — Bots will only attack with a +1 DRM or greater”按**引擎自己的 BDRM 播种**判定——`combat.ts` 把 `beginLandBattle` 的修正计算抽成纯函数 `prepareLandBattle`，新增 `landAttackDrm(G, actor, from, to)` 返回该战不触碰状态的攻方 BDRM（火力边、稳定、人力耗尽、仅减员、国家特性、地形、卡牌标志、断补给都在内），`bot.ts#attackMeetsDrm` 要求 ≥1 且仅 `botProfileOf === "rule34"` 生效（Victoria 无此句），`botAttackAllowed` 把 34.4.1 的 4 步门禁与它合起来。落点为战时 P1 敌都攻击、战时战争目标行（`wartimeObjectiveBattle`）、GW P1 敌都攻击、GW P2 的 1–3 行；每处都保留 27.1/15.0 的必须行动逃生（不通过 DRM 门禁的候选只在禁止 pass 时才用），GW 的 4 步门禁仍是硬门禁（`mustAct` 只在没有别处可去时才放宽它）。roll 2 的“放置并移除”改为按同一 BDIT 区域选**自己的**主地图外交标记（区域优先、优先旧于本次放置的标记；只有本次放置是唯一候选时才移除它，见 `diplomacyRemovalTarget`）。3 CP 事件新增 `SPECIAL_DIRECTION`：只收印刷文字点名受益/受害方的 `special` 处理器（looseGrip / impregnable / crackColonialTroops / ourPlaceInTheSun / newAdministration / papalInfluence / conquestCentralAsia / southGermanConfederation / easternOrthodoxy / britishTrade / secondOpiumWar / kaiserreich / sickMan / folieDeGrandeur / indianNationalism / uprisingInIreland / boerWars / zulus，24 条表项覆盖 103 处 `special` 中的 26 处（全库共 92 个不同处理器），按 `powerRelation` 判为帮自己/帮盟友/帮敌人/伤自己/伤敌人。点名“控制某空间的玩家”（爱尔兰、南非两条）读 `spaceControlPower`，点名“该空间上的玩家标记持有者”（阿富汗）读 `markerHolderPower`（控制优先、其次影响），两者都不看占领与盟友标记。受害者由玩家自选的五条（泥潭、民族起义、波兰起义、马赫迪战争、外交承认）在表里写成 `holdersAmong`：候选集合直接取引擎自己的合法性助手（`pacifiedSpaces` / `eligibleNationalistUprisingSpaces` / `polishNationalitySpaces` / `africanMarkedSpaces` / `woiZeroSpaces`，处理器也改用同一份，判定与结算不会走样），且因 34.3 让机器人**掷骰**挑空间，候选里只要出现自己或盟友就整张判为伤自己。对应的待决由 `harmTargetMove` 接住：34.3 只印“未列在 PAC 上的决定掷骰”，但牌面既然点名受害者，掷骰落到自己或盟友身上就是最坏答案，所以这五张牌挑目标时按 敌 > 无玩家标记的空间 > 中立 > 盟友 > 自己 排序，同一档内仍掷骰保持变化；其余待决照旧掷骰。
- 仍为近似：+1 DRM 门禁读的是**开战前**的 BDRM——未承诺的精锐加成与未宣布的支援不在其中（按印刷顺序它们本就在后），所以靠精锐或支援才达 +1 的仗会被拒；海军行不设该门禁（B2 未印海军行，且 19.10 两栖的 −1 登陆 DRM 会把它一票否决）；GW 的 4 步门禁在必须行动、别无他法的局面下仍会放宽（印刷两条规则在此自相矛盾）。`eventHelpsBot` 对未进表的 `special` 处理器仍按“≤2 CP 才打”兜底，但“未进表”远多于“真会走到这条兜底”：全库 103 处 `special` 里，只有落在普通事件行、且 BOT BOX 未点名该席位的 **18 处（18 个处理器）** 才读到这条兜底；其余 59 处根本不经过它——强制事件 23 处、34.5 响应/战斗/`mandatoryResponse` 与 A21 共 13 处、本土牌 11 处、GW 牌 7 处、BOT BOX 六格全满的牌 5 处（`worthPlayingForEvent` 在此之前就返回，34.5 的排除甚至更早）。这 18 处里 3 CP 的 3 个（A56 选玩家、A102 暗拍、A107 全桌弃牌）方向随被选中对象而变，单一名单表达不了；其余 ≤2 CP 的牌方向都由玩家的选择或骰子决定，表里写不出一个确定答案：A25 绥靖一处还是消灭叛军、A26 把清军放进谁的空间、A27 把牌送给 OT 还是 RU、A34/A36/A37/A46/A48 由玩家选点、A47 只对 AU 说话、A50 掷骰（1–2 对 RU 是伤，其余是帮）、A71 暗拍、A103 选 Bosnia 后对 OT 的处置、A108 送无畏舰给谁、A110 只在没爆发大战时 −1 VP（`outbreakGreatWar` 会退还）、A112 给哪个民族权利。事件开局只在行动轮开始时判定一次。Priority 2 骰点自 2026-12 起由 `stableDie(seed|turn|activePower|power|impulseCard)` 派生并在行动轮内固定（`priorityTwoImpulseDie` / `bditImpulseDie`），B1 的“每次指令掷一次”由此落地。

### Victoria 机器人（v2，可选策略）

来源：`~/Downloads/Imperial_Elegy_Victoria_bot_(v2).pdf`（`Imperial_Elegy_Victoria_bot_(v2)`，16 页）。这是**第三方**辅助卡，不是印刷规则 34 的变体；上面的 B1/B2 描述与图表均指印刷机器人，仍未改动。

- 开关：`setupData.botProfile = "victoria"`（`configuration.ts#BotProfile`），单人页与热座页各有一个「机器人策略」单选（`localSetup.ts`、`solo.tsx`、`local.tsx`）；离线保存、旧档或未知值一律按 `rule34` 读取（`botProfileOf`、`migrations.ts`）。难度档保留给印刷机器人，Victoria 不使用（其唯一与难度挂钩的 34.4.5 复员在 v2 里固定为 1 个军团）。
- 代码：`engine/botVictoria.ts`（决策）、`engine/botVictoriaTables.ts`（BDIT、本土牌行、战争目标表）。`engine/bot.ts#botDecision` 只在 Victoria 席位时转调 `victoriaDecision`，`enumerateBot` 同理（另导出 `enumerateVictoria`）。
- 牌堆：机器人手牌就是牌堆，顶牌为 `hand[0]`；`pileHomeCard` 新增 `top` / `bottom` / `shuffled` / `bottomHalf` 四种放置（GE 在 Bismarck 移除或德国统一后进打乱的下半堆，UK 底，FR/AU/RU 随机，OT 顶）。
- 本土牌与事件：本土牌翻开按 v2 第 8–9 页；AU 第 1 回合打 Habsburg Dynasty，之后回合掷骰 **[1-4] Kaiserreich、[5-6] Habsburg Dynasty**；Modernization 出牌轮先掷骰（与 OT 结盟 -2、为敌 +2 DRM，1-3 才出牌），从牌堆顺序找第一张非本土、非 3–4 CP、非 BOT BOX 牌，OT 取最高 CP 且平局优先盟友；行动轮开始时先判 Priority 2 事件行，[3] 及重定向后的 [2] 直接以顶牌事件开局。完整 home-card 分支（UK Balance of Power / Sun Never Sets 拨款、GE Bismarck→GGS/下一张、FR Aux Armes→City of Light、AU Habsburg 宣战骰与 BDIT、RU Wars→God Save）见下文 home-card 分支段。
- 回归：`victoriaBot.test.ts` 固定表、牌堆、决策分派、上限与 v2 专属规则；`botAudit.test.ts` 固定这次核对的 Victoria/规则 34 偏差；`tools/ie-sim` 可用 `IE_BOT_PROFILE=victoria` 让整局跑 Victoria 自走棋（默认仍是印刷机器人）。
- Priority 2：**2d6**，双骰进「突然战争 / 造军 + 超额 CP VI」分支，其余按**首骰**走 v2 第 3–4 页的 [1]/[2]/[3]/[4]/[5-6] 行（与 B1 的行义不同）；[1] 的 AU 及统一前 GE → [3]，[2] 的 FR（第 5 回合前）与 UK → [1]、其余 → [3]。v2 没有 B1 的 AU/GE +1、UK/FR −1 优先级 DRM。
- 超额 CP：绥靖 → 造军 → AU 3 CP 特别行动骰（合并/权利/公民权）→ NAR 造舰 → UK/FR/RU 电力投射造舰 → BMPIT，先依次检查战略对手（GE：回合顺序中首个控制德意志统一空间或与德意志小国结盟的玩家；RU 恒为 OT；不互指）、强化同盟、突袭同盟；中立机器人在自身与掷出的另一强国之间按剩余 CP 奇偶分摊（奇数归自己）；GE/RU 不得投自己或战略对手使其加入对方/己方同盟；BMPIT 双骰在可用时改投意大利。
- 战争：仅用本土牌宣战（突然战争除外）；不与陆军步数更多的一方开战（本国、附属小国、可召入的大国盟友及其小国盟友计入，aligned 大国及其小国 ×½、committed 全额）；对无盟友小国只要求常备军达人力上限且预备军过半；战争目标数与目标按 v2 第 11 页；战斗同样按双方联军兵力比较，上述人力/预备军门槛只用于对无盟友小国的宣战；`victoriaWarBudgetCard` 按 v2 第 12–13 页从牌堆取预算牌并跳过本土/强制/BOT BOX 牌，选中的响应/战斗牌在机动步经 `playResponseCard` 打出。
- 其它 v2 规则：结盟移除固定 3 CP；绥靖标记 ≥2 自动成功（Boers、GoE 除外）；NG 固定抽 4 张且机器人 NG 合计上限 10 VP（见 `engine/botGoals.ts`、`engine/victory.ts#scoreBreakdowns` 的 `goalCap`）；战时/GW 机动步与结束阶段各免费再部署 1 个军团；A105「冲动的统治者」按 v2 第 15 页掷骰（`moves.ts#botImpulsiveRuler`，仅 Victoria 机器人席位）；封锁由引擎在战争结束时按 17.1 强制结算。
- BDIT 与 B1/B2 的两处差异（按第 16 页渲染图核对）：RU 子图骰 6 为太平洋/阿曼/亚丁；AU 巴尔干 5-6 带「仅第 2 回合起，首回合重掷」脚注。印刷机器人的表与其测试保持原样。
- 确定性：所有 HPD（人类裁量）项按确定性启发式落地（就近敌军复员、最近目标、第 7 页的建造/要塞/舰船优先级）；引擎没有对应 move 的印刷指令（移除**对手**外交标记、纸面「人类否决」）按 v2「无法执行则跳过」处理，人类否决由既有 `setSeatBot` 交还席位覆盖。
- 未数字化：v2 的 2/3 人局同盟限制属桌面对局约定（引擎已限制至少两位真人，未再另加同盟约束）。
- 仍为近似：战争预算按「牌堆顺序取第一张合法牌」而不真正抽出替牌再洗回（牌堆本身对他人不可见，洗回只影响真人偷看），也未实现“只有强制事件则拒绝参战”；[3] 行把「3-4 CP 事件若无助于己方」定为只打 ≤2 CP 或 BOT BOX 牌；[4] 的「移除对手外交标记」引擎无对应 move，按 can't-do 跳过；p. 6 的「影响力类型合并到已有更多的那种」与 p. 5 的「结盟投票时 GE/RU 不自愿拉战略对手」仅在 BMPIT 与宣战目标排序中落地。突然战争没有本土牌权益，目标列表按 `declarationDefenders` / `declarationObjectives`（不带权益）取合法的陆上接壤方，非德意志闪电点目标优先、其余按最近距离；宣战门禁在 `moves.ts#declareWar`：Victoria 机器人无本土牌权益且 `cp` 不等于本张行动牌 CP 时拒绝，真人用最后一张牌向 Victoria 机器人宣战时拒绝。
- home-card 分支（`engine/botHomeCards.ts`，规则 34 与 Victoria 共用，按 profile 区分兵力门禁/目标排序）：UK 在战争宣告窗口（`warAim`/`alliance` 且守方尚未完成部署）按状态固定骰 1–2 自动打 Balance of Power；若所选 Sun Never Sets 尚未打出，机器人引擎允许从 `homeCards` 用该槽位打出 Balance of Power（人类仍只能从手牌打出）。GE Bismarck 不能/不会宣战时，若满足 German General Staff 条件（GE 最后一张牌且不能宣战、Bismarck 已移除或德国已统一）改打 GGS，否则打出下一张非本土 GE 牌并让 Bismarck 留在牌堆顶；GGS 在德国未统一且可宣战时先用其 CP 发动统一战争，事件选项按“至少 2 个可用 EC 或弃牌堆无响应/战斗牌选 `ec`，否则选最高 CP 的响应/战斗牌”结算。FR Aux Armes 只在可宣战且征服惩罚后仍 ≥3 稳定时选 `war`；否则若意大利 +1 标记与合法统一战争存在，则以 Aux Armes 的 CP 宣战（意大利受益方），再否则改打 City of Light；City of Light DRM 在已无法于第 7 回合结束前达到 4 点时选 `x0`，否则取 `min(3, 6 - turn)`（可用 CP 不足取可支付上限，且若更少 CP 已能保底则不多花）。AU Habsburg 打后另掷骰 1–2 且存在合法统一目标时以本牌 CP 宣战，否则结算事件；事件目标 Victoria 先选德意志小国（Bavaria/Saxony/Hanover），否则按 AU BDIT 区域掷骰并重掷到有合法候选，规则 34 同样按 BDIT；无任何合法同盟目标时 Victoria 改打 Kaiserreich；`germanAlly` 选择移除对手标记以取得同盟。RU Russo-Turkish Wars 无法/不会宣战时改打 God Save the Tsar（含与 OT 休战检查）。God Save 的 `builds` 4 CP 免费拨款现计入未花拨款并跨待决保留，按“陆军步（含常备军）→ EC → 要塞”顺序花完。Sun Never Sets 的 `fleet` 待决以印度稳定状态解释 v2 的 first/second option（稳定取第一项，否则第二项）；行动轮内仍持有 `freeOperationCp` / `freeIndianCp` 时在普通 CP 决策前按 v2 优先级花费：operation grant 先建 EF（UK 少于 2 个 EF 或恰好 1 个可绥靖空间，目标优先可绥靖空间）→ 绥靖 → 移动 EF 去绥靖；Indian grant 花在 India/Bengal 的印度军队步或 EF。Balance of Power 待决中 Victoria 的原始防守方机器人总是接受，规则 34 保留 3+ 掷骰。
- 近似项：Sun Never Sets 的 `fleet` 选择用印度稳定映射 v2 的 first/second option（辅助卡未写舰种）；God Save 的 `builds`/`tsrr` 与 Aux Armes 的 `retrieve` 子选择无印刷指引，仍按 34.3 掷骰/最高 CP 处理；AU Habsburg 的 BDIT 区域重掷有界并在无匹配时回退到字典序候选；Victoria 的 Balance of Power 仅覆盖引擎已有的防守方接受选项（无“邀请第三国加入”的引擎决定）。
- 与规则 34 共享层（2026-12 核对，Victoria 行为不变）：`wartimePriorityOne` / `wartimePriorityTwo` / `gwPriorityTwo` 由两边共用，但印刷专属的判定都加了 `botProfileOf(G) === "rule34"` 门——GW Priority 2 的“每减员军团 +1 DRM”、AU 统一战争的 BDIT 排序、FR 征服战争的掷骰、GE 双小国 `secondTarget`、以及“只带 +1 DRM 以上才进攻”（`botAttackAllowed`/`attackMeetsDrm`）都只对 rule34 生效；`gwPriorityOne` 不接入 `victoriaGw`（v2 的 GW 只有 P2 行）；`worthPlayingForEvent`、`priorityTwoEventCard`、`excessCp`、`neutralBmpitTarget` 与新增的 BMPIT 禁令只被 rule34 路径调用。Victoria 仍按 v2 自己的 `rollDie` 掷行（同一行动轮内每次决策重掷，v2 未印“每条指令只结算一次”），战争预算仍按“牌堆顺序取第一张合法牌”而不走 `setAsideWarBudgetCard`。

- 有意延期：促销卡 P1–P3；印刷 Quick Start 教学脚本。

## 剧本

来源：`IE_playbook.pdf` pp. 3–10。代码：`src/imperialElegy/constant/scenarios/`（数据）、`engine/scenario.ts` 与 `engine/scenarioSetup.ts`（规则）。印刷 **8 个可玩剧本**，另有 Scenario 4 的胜利条件修正。

| id | 印刷剧本 | 回合 | 主要差异 |
| --- | --- | --- | --- |
| `campaign` | Scenario 1 — Campaign and Tutorial (p. 3) | 1–7 | 基准剧本，一切默认 |
| `tutorial1850` | 1850 Tutorial (p. 3) | 1–2 | 不计 VP；不抽 NG |
| `s1870` | Scenario 2 — 1870 (p. 4) | 3–6 | 普法战争；NG 在 3/5 回合抽；GE 只抽 2 张 |
| `s1880` | Scenario 3 — 1880 (p. 5) | 4–7 | 柏林会议；OT 每回合多 1 张；NG 在 4/6 回合抽 |
| `gwTutorial` | Historical Great War (p. 7) | GW 回合 0 | 直接从大战开始；印刷先手顺序 |
| `altGw1` | Alternate GW 1 (p. 8) | GW 回合 0 | 各国控制列表与建设点 |
| `altGw2` | Alternate GW 2 — Independent Poland (p. 9) | GW 回合 0 | 独立波兰；波兰与 AU 结盟并向 RU 开战 |
| `altGw3` | Alternate GW 3 — Colonial War (p. 10) | GW 回合 0 | 殖民地战争阵营 |
| — | Scenario 4 — No GW (p. 7) | 任意 | `setupData.noGw`：大战爆发则按同盟 VP 决胜 |

Scenario 4 不是独立设定（印刷原文为 "Set up whichever scenario you wish to play and modify the victory conditions as follows."），以 `noGw` 开关叠加在任意前 7 个剧本之上。`constant/setup.ts` 保留历史导出（`CAMPAIGN_SETUP`、`SetupUnit`、`START_BUILD_BOX`、`MINOR_POWER_HOMES`、`createEmptyPowerState`），现从剧本数据派生。

- 剧本开局（`prepBegin` 把大战剧本交给 `gwPlanning`）：架空大战第 2–5 步为真实 setup 待决，25.7 先手顺序与 25.7.1 奖励槽；剧本印刷状态（`italy.unified`、`allyMarkers`、波兰预备军、快速部署已计入、离图控制标记）实时生效。

唯一开关点是 `engine/scenario.ts` 中的纯函数；`moves.ts`、`game.ts`、`victory.ts` 不直接比较 `G.scenario`（唯一例外是 `scenarioSetup.ts` 的 `hasFrancoPrussianWar`）。分支项：回合窗口（`campaignWindow`/`isFinalTurn`/`finishScenario`）、NG 抽取（`drawsNgsThisTurn`/`ngDrawTurns`/`ngDrawCount`）、开局 NG（`special.startingGoalDraw`）、OT 多抽（`extraPrepCards`）、铁血政策（33.1，仅战役，`hasBloodAndIron`）、No-GW 决胜（`noGwVictory`）、GW 起始回合、建设点、AU/塞尔维亚与 OT 冬季加入、UK 两栖限制、印刷停战、IMP 标记、目标牌堆编辑。

- **Campaign / 1850**：7 回合，所有玩家从中立框开始，WTT 0，电厂投射 UK 8 / FR 3 / RU 3，结束阶段建造框 Tuscany、Serbia、Bosnia、Bulgaria、Romania；`data.test.ts`/`mapValidation.test.ts`/`setup.test.ts` 锁定数量并与 `campaign-setup.json` 交叉核对。1850 教学共用 setup，只改 `lastTurn: 2` 与 `countVp: false`，结束时 `G.result.reason === "tutorialNoVp"`、`winners` 为空。
- **1870**：WTT 1；苏伊士通航；意大利已统一；移除 8 张牌；电厂投射存 3.3.1 推导值 UK 8、FR 4（Indochina 港口）、RU 3、AU 1（Croatia 港口加起始分舰队）、OT 0、GE 0（1870 页不印电力投射行）；RU 带 `autoIndustry: true`，AU 带 `citizenship: ["Hungarians"]`；62 单位、4 要塞（含 India 的 `indian: true`）、ally markers（GE → Bavaria/Saxony，RU → Romania）；移除牌按印刷英文名进 `G.removed`；开局抽 3 留 1（GE 抽 2），结束阶段在回合 3、5 抽。OT 领土关键区印刷 7，棋盘推导为 8（战役同为 8），按推导值存 8 以免开局 A07 与首次重算不一致。Alsace-Lorraine 是德意志统一空间（3.2.5.2/3.2.6.1，地图德国旗；架空大战 3 亦写「except Alsace-Lorraine」），因此德国开局 9/10，只有普法战争认输第 1 步取得 AL 后 33.1.1 才成立；该空间同时仍是 FR 本土，GE 取得后为双重家乡。AU 目标牌堆编辑（NG-31 换 NG-29/NG-30 之一，经 `scenarioGoalChoice` 待决）。普法战争可选（回合 3 准备前）：FR 经 `francoPrussianConcession` 回答，认输按印刷 6 步逐条执行（GE 取得 Alsace-Lorraine/Bavaria/Saxony 与 +1 卡标记、FR 关键区 8 与 −1 卡标记、同盟轨位移、第 4 回合 FR −1 卡标记、首回合 GE 不选本土牌与双方开局手牌增减、跳过 GE 第一个行动轮；卡标记与手牌增减按 10.3 在抽牌前施加、抽完后丢弃），日志 `francoPrussianConcession` 记录实际生效项（含 `geOpeningDrawn`/`frOpeningReturned`），待决正文逐条列出印刷 6 步。IMP 标记记 Egypt/Great Sand Sea/Sinai。移除 A047 时以 `historicalEvents.dualMonarchy` 保留既成效果。
- **1880**：WTT 1；GE 已统一；同盟轨 GE committed TA、FR committed TE；移除 12 张牌；建造框 Egypt/Bosnia；`ngDrawTurns: [4, 6]`；柏林会议把 5 张随机行动牌与 A074 洗匀压顶（`drawOne` 用 `pop()` 从 `G.deck` 末尾抽牌，`setup.ts` 的 `push` 正落在顶部，这六张最先发出）；OT 每准备阶段多抽 1 张；印刷停战 GE–FR 与 RU–OT 各 1 回合；FR 为第三共和国；`historicalEvents: {dualMonarchy: true, meiji: true}` 保留日本既成效果（`persistent.meiji`；日本按 3.4.6 可放外交标记，A096 太阳帝国可打，`japanInPlay`）。`truceRivals` 阻止停战对手宣战/参战，20.7 每回合递减。开局状态另有四点：①RU 印 "+1 card marker"，只作用于开局发牌，发完即按 10.3 把 `cardMarkers` 归零，不再泄漏到第 5 回合的准备阶段；②印刷 Manpower 5 高于 10 关键区轨道值 4，差额正是 33.1 Imperial Germany 的一次性 +1，以 `imperialGermanyGranted` 在 setup 写入 `persistent.imperialGermany = "granted"`，`recomputeTracks` 不再抹掉；③"已统一"按 33.1.1 把 Bavaria/Saxony/Hanover 经 `absorbedMinors` 写入 `G.eliminatedMinors`，它们的小国特性、外交标记与民族选项按永久消失读取（`s1880.ts` 也不放置这些小国军团）；④GE/FR 起始在 committed 框，8.5 的"与当前同盟框一致的标记设为 1"使 GE `ta: 1`、FR `te: 1`，其余四国中性 1。
- **No GW**：大战未爆发则正常结算；若爆发，总 VP 高的一方获胜，平局则所有玩家都输；若有中立玩家，把最高中立 VP 与同盟间差值比较，中立更高或相等则中立获胜（`noGwVictory`）。
- **Historical GW**：`firstTurn`/`lastTurn` 均为 7，`wtt: 4`；`beginScenarioGw` 构造 `G.gw`（`turn: 0`，`outbreakDone`/`nationalWillDone` 均为 `true`，先手顺序 `["GE","RU","AU","FR","bonus","UK"]`，`bonusImpulses: ["OT"]`，TE = FR/UK/RU、TA = GE/AU、OT 中立）；常驻 Machine Guns/Hydraulic Recoil、运河 Suez/Kiel、`ukBonusArmies: 2`、OT 三个 Jihad 标记；三条特殊规则（AU 未攻塞尔维亚失 1 稳定、UK 不得两栖 GE 本土港口、OT 冬季加入 TA）。
- **Alternate GW 1–3**：印刷数据写作 `altGw.control`/`allHomeSpaces`/`uncontrolledKeys`/`buildPoints`/`units`；British/Indian 与 Turkish/Arab 用 `units[].flags` 保留，统一但无席位的意大利以 `italianArmy` 放置（运行时写 `italyUnified`）。共同流程为 Initial Control（`controlOverrides`）→ Build Points（`gwBuildPoint`）→ 未控制关键区（`gwUncontrolledKey`，按 `altGwTurnOrder` 与 LoC，英国每次 2 个）→ Set Manpower（按印刷关键区人力轨道显式设置）→ Placing Units（逐单位 `gwDeployUnit`，遵守港口 4、每空间 2 陆军、每子图 2 海军；选择暂存于私有的 `altGwDeployPicks`，全员完成后由 `placeAltGwInventoryAtPicks` 一次性落位；意大利按 22.4 确定性落位）。胜利为“赢得大战的同盟获胜，其他玩家全负”（`altGwVictoryOnly`）。Scenario 2 的独立波兰（`independentPoland`，`minorControl` 把 Poland/Western Ukraine/Belorussia 交给 Poland，`startingWars` 记录波兰与 AU 结盟并向 RU 开战，波兰后备军登记入 `G.nonPlayerBuildBox.poland.reserveArmies`）与各剧本小国同盟按印刷写入。历史大战中 UK 快速部署发放后立即标记 `spent`，架空剧本保留。
- **已知边界**：GW 教学的 `Fiji` 不在图上，以 `offMapControlMarkers` + `G.persistent.offMapControl:fiji` 记录并在 Great War 面板显示，日志行在 `beginScenarioGw` 之后写出（记 GW 0 并带中文名）；剧本开局的爆发行不带引发卡，中立列表按第 7 页印刷含意大利（仅显示，`G.gw.neutrals` 仍是冬季入场名单）；`Mediterranean` 未指明海域框，裁定放入西地中海（Malta 所在框）；普法战争第 4 回合 −1 卡标记与全局 marker 并存；IMP 标记只在 1870/1880 写入；Alternate GW 秘密部署的池冲突只记 overstack 标志、不丢单位。
- **验证**：`scenarioData.test.ts`（8 个剧本注册与定义完整、id 存在、合法开局、回合窗口与 NG 抽取、AU 目标牌堆编辑、Scenario 4 只改胜利条件、普法战争 6 步逐条与幂等、印刷停战、IMP、建设点、1880 的开局卡标记/已统一松紧/同盟框 MPIT、GW 教学初始状态与三条特殊规则、三个 Alternate 的完整 setup）、`gwScenarioSetup.test.ts`（第 2–5 步待决顺序与私密暂存脱敏、无单位丢失、Fiji 离图标记）、`noGwOutbreak.test.ts`（No GW 三种结局）、`tools/ie-sim/scenarios.test.ts` 与 `tools/ie-sim/gwScenarios.test.ts`（长程；`tools/` 默认被 Jest 排除，CI 的 `ie-sim-gw-scenarios` 矩阵逐个跑 GW 剧本到决定性 `G.result`）。
- **新增剧本**：在 `constant/scenarios/` 新建模块并导出 `ScenarioDef`（数量照抄印刷页）→ 在 `ids.ts`/`index.ts` 注册 → 新规则放 `engine/scenario.ts` 纯函数，玩家选择放 `engine/scenarioSetup.ts` 并在 `moves.ts#openSetupDecisions` 排队 → 在 `scenarioData.test.ts` 加断言，长程覆盖放 `tools/ie-sim/scenarios.test.ts` 与 `gwScenarios.test.ts` → 更新本文件及 [`CARDS.md`](CARDS.md)（如涉及卡牌数据）。

## 2026 规则审计修正

已按规则书逐章核验并修复 B–F 批次：18.3 支援空间与半额、15.2.6 相邻门禁、18.6 紫色单位、18.7 推进、19.4/19.6 水雷与无畏舰、19.4 关键区港口水雷、13.7/14.0 预算牌、9.1.1.1 随机弃牌、A040/A052/A013/A014、12.2 预备军、8.1.2 小国封锁、22.1 意大利起义、21.1 叛军热点、23.5 危机拉入、29.2 Zouave、4.1.1 分舰队 FP、33.2 英国陆军分池，回归见 `rulebookAuditFixes.test.ts`；33.4 梅特涅遗产按印刷的第 1 回合触发（早期实现误按剧本首回合，1870/1880 已改正）。后续修复 Powder Keg/Balkan Wars 第 2 步掷出国际会议时错误触发大战的问题（按 23.0 与脚注 `*` 中止爆发、WTT 回 4、恢复引发牌余文），见 `crisisFlow.test.ts`。其余收尾：机器人 `warPeace` 按 34.3 掷骰；18.7/19.7 多目的地打开选择；分裂撤退超过 512 种组合逐单位待决；`gwScenarios.test.ts` 与 CI 矩阵覆盖全部 GW 剧本；`noGwOutbreak.test.ts` 覆盖 No GW 三种结局；框架已确认的 A06/A07/A08 来源裁定保留（Mediterranean、31.0、2.2.2/2.3）。

### 战争部分审计（2026-12）

按 §13–19 与 §24–32 逐条复核后修复的实现问题（回归见 `combatAuditFixes.test.ts`、`trenchBattleSpace.test.ts`、`greatWarFlow.test.ts`、`warEndingRules.test.ts`）：

- **19.7 同格海战的败方**：19.1 拦截、15.1 机动开始接触、19.11 被位移舰队的接触战都以 `from === to` 的同一海盒开战，原先败方舰船既不撤退也不消灭，会与胜方叠在同一盒里、下一机动步 15.1 再次开战。现在败方舰船按 19.7 退往首个合法目的地（相邻友方港口或无敌舰海军盒），无路可退则消灭并记入战报；19.6.1 的随行陆军跟随护航舰（无护航则消灭）。
- **18.6.3 EF 耦合**：只按「每个军团每次步损」结算一次（删除原先按损失组二次扣除的 `eliminateCoupledEfs`），消灭路径同样记入 `efCouplings` 与战报，避免计数片无声消失；`army + EF + EF` 损失一步不再同时消灭两个 EF。
- **18.5 液压后坐力**：`*`/`**` 补充结果改由 `beginLossStep` 统一进入损失步骤，掷骰后的 GW-05/GW-06 战斗牌窗口之后仍结算一次（`hydraulicRecoilResolved` 保证仅一次）。
- **19.10 两栖突击**：只投入选定的 1–2 个军团（`beginLandBattle(..., attackerUnitIds)`），不再把海军盒里其余军团一并带入主攻。
- **18.6.2/18.6.3**：只有被消灭的**军团**才带走同格 EC/EF；被消灭的分舰队/无畏舰不再误删港口 EC/EF。
- **28.1.1 战壕战**：标记记录印刷「进攻方」（`space.trench.attacker`，首次成功攻入时写入）；之后任一方在同一空间发起进攻时，按该角色把战斗相对胜负映射回 Attacker/Defender：占优方获胜才把对手逐出，占优方被击退则为 Deadlock，未占优方获胜只移动状态。原先不记角色，印刷防守方进攻时会把标记与双方堆叠一起搞反（例如把占优方自己逐出）。
- **25.4 爆发时 0 稳定 +1**：`grantOutbreakStability` 原先在 `G.gw` 建立之前调用，是死代码（只有 29.3 加入路径生效）；现移到 25.3 之后、25.5 之前执行。
- **17.1/29.1 封锁 LoC**：改用 5.6 补给线谓词（`locFriendlySpace`）而不是移动的 `friendlySpace`。15.3 让占领优先于控制，因此被敌军占领的本方关键区不再算友方；封锁与 16.1.3(2) 的防守性胜利由此能正确触发（`warEndingRules.test.ts` 的占领用例）。

## 命令

```sh
./node_modules/.bin/jest src/imperialElegy              # IE 单元/集成测试
./node_modules/.bin/tsc --noEmit
./node_modules/.bin/tsc -p tsconfig.server.json
yarn build && yarn build:server
yarn test                                               # 全仓回归
python3 scripts/extract-imperial-elegy.py --check       # 资产校验
```

`yarn test:e2e` 运行浏览器套件；IE 覆盖由 CI 的 `ie-mobile-browser` job 运行，设计门禁为 `yarn ie:tokens:check`、`yarn ie:contrast`、`yarn ie:table:check`。完整流程以 GitHub Actions 为准，本文不记录逐次测试数字。
