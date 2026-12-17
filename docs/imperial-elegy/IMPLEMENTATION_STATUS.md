# Imperial Elegy — 实现状态

对照 `IE_rule.pdf`（含 2026-03-20 勘误）与 `IE_playbook.pdf` 的当前状态快照。本文记录状态矩阵、模块接线、数据清点与命令；逐条规则细节与未决解释见 [`RULES_COVERAGE.md`](RULES_COVERAGE.md)，逐卡记录见 [`CARD_EVENTS.md`](CARD_EVENTS.md)。

状态标签：**已实现**（类型化状态、校验、确定性结算并有测试）、**部分实现**（覆盖印刷规则一部分或简化）、**自动默认**（规则要求选择而引擎确定性代选）、**未实现**（无实战路径）。

## 规则章节矩阵

| 规则 | 状态 | 当前实现要点 | 主要默认 / 解释 |
| --- | --- | --- | --- |
| 1–4 基本概念 | 已实现 | 席位顺序、阶段、骰子、半 FP 取整、行动轮、每轮一牌；4.2 计数片表（六列强 + 24 非玩家行）在所有创建路径拦截；五小国盟友上限经 `canGainMinorAlly` 统一。 | 表外六行保持 `null`。 |
| 5 单位、堆叠、LoC | 已实现 | 类型化单位与上限；5.5.3 超堆叠；5.6 补给两个时点与 5.6.3 位移；5.1.3–5.1.6 独自精英清除；5.3.2/18.6.3 EF 耦合；5.7 位移助手；5.6.1 小国补给与意大利例外。 | 无补给点/消耗经济；5.1.2 无额外移动条款。 |
| 6–7 面板与轨道 | 已实现 | 稳定/人力/工业/关键区/预备/公民权等轨道与表格；英国殖民关键区 7；39 条国民特性条目全部 live。 | A71 埃及殖民关键区为显式覆盖 + 旧档兜底。 |
| 8 同盟与 MPIT | 已实现 | 同盟框、宣战位移、8.1.2 成员禁宣战、8.2/8.3/8.4/8.5/8.6、A015/A111 全流程。 | Aux Armes 双中立按 Triple Entente 优先默认。 |
| 9–12 卡牌与行动阶段 | 已实现 | 100/12/10/49 卡牌数据；年代牌堆；外交与谈判；行动、平定、要塞、对外事务门禁、响应/战斗窗口、CP 链、工业化与奥斯曼现代化、全部卡牌目标与 “OR” 选择。 | 少数卡牌只有印刷列出的战斗牌集合；详见 [`CARD_EVENTS.md`](CARD_EVENTS.md)。 |
| 信息保密 | 已实现 | `redactForView` 隐藏对手手牌/目标/牌堆/秘密标志/待决；公开日志白名单；热座/单人一步撤回（`engine/undo.ts`）。 | 列强标志按 `PUBLIC_POWER_FLAGS` 白名单公开。 |
| 13–17 有限战争 | 已实现 | 宣战校验、预算、盟友同意与拒绝处罚、停战阻断、先手、机动/部署/战时移动、多盟友条约分配、击出选择、投降同意、条约选择、白和平、复员免费行动、停战倒计时。 | 条约受益方限玩家列强与独立小国；白和平顺序经谈判，兜底先手；19.11 在此解析。 |
| 18–19 战斗 | 已实现 | CRT/BDRM、支援、精锐、损失、EC/EF、要塞、战壕/机枪、全部海战规则、19.10 两栖、19.1 拦截、19.2 避战、19.4/19.6 无畏舰损失、19.5 DRM、19.7–19.9、19.11 被位移舰船、GW 多盒 NMP、过境拦截、联合海军。 | 分裂撤退/港口枚举上限 512 后转逐单位选择；19.1 仅决定性胜利保留中断移动；无护航运输不引发战斗。 |
| 20 结束阶段 | 已实现 | 印刷 12 步顺序及每步玩家选择；20.1 保护/一步、20.3 非玩家建造、20.4 最近港口、20.5 裁减、20.8 WoI、20.9 同盟平局选择、20.11 抽留目标；A026 中国干预截止。 | 20.1 仅无收益时提供跳过；20.4 满港留海且敌占友港不算友方；20.11 未决定保留首张。 |
| 21–23 叛军、意大利/波兰、危机 | 已实现 | 叛军/WoI、意大利小国表与统一/王国表/22.4 部署、波兰 22.5、完整危机表与归咎事件、23.5 中立加入、关闭 22.1.3 选择；第 2 步会议同样中止爆发并恢复余文。 | 邻接由印刷家乡陆路导出。 |
| 24–32 大战 | 已实现 | 爆发、同盟、目标、国家意志、顺序/奖励槽、规划/机动/冬季、GW 弃牌重洗、封锁、殖民战争、29.3 中立加入、30.0 失守/收复、30.1 首都投降、30.2 大国投降、32.4 非玩家宣战、25.3/GW #2、25.5/25.6 爆发选择、28.1 战壕、32.1 美国限制、26.2 CP 转移。 | 25.5 真人补抽逐轮重洗/暂扣/选择后放回，短牌堆与空堆显式记日志，选项含印刷 VP，计分公开并固定爆发时稳定度快照；机器人取最高印刷 VP（34.1 交互为未决歧义）；详见 [`RULES_COVERAGE.md`](RULES_COVERAGE.md)。 |
| 33 国民特性 | 已实现 | `characteristicsCoverage` 39 条全部 live：六列强全部特性、AU 特别行动与民族选择、波兰 22.5、意大利 LoC 例外。 | 失败的 Unstable Situation 把 −1 卡牌标记并入总数；TSRR 是移动额度。 |
| 34 机器人、剧本、促销 | 已实现 | 印刷剧本全部可玩；规则 34 机器人引擎、BOT BOX、随机插件；任意席位可设机器人并中途交出/收回；在线 2–6 真人由服务器驱动机器人。B1/B2 机器人 PAC 已发布并双语转录，BDIT（含 OT 埃及脚注、并列目标掷骰）、2 CP 小国同盟、自动绥靖必成及 2 CP 费用、BMPIT 单次行动轮单一目标与双骰投意大利、Priority 2 修正 DRM、放置并移除外交、各强国本土牌选择与战争目标、GW 守方领先 4 步不进攻、Priority 2 军队子骰、自动工业化与 34.5 响应/战斗排除已按图交叉核对。 | 促销卡 P1–P3 与 Quick Start 脚本延期；剩余近似为战时/GW 优先级细化与 GW DRM（见规则 34 覆盖说明）；21/82 的 BOT BOX 已由补充原始扫描核对。 |

## 已接入的引擎模块

| 模块 | 作用 | 接线 |
| --- | --- | --- |
| `engine/limitedWar.ts` | 战争目的校验、预算、盟友同意/拒绝、先手、胜负分类、条约校验、复员与免费行动 | `moves.ts`、`treatyChoice.ts` |
| `engine/treatyChoice.ts` | 条约选项/空间生成、受益人/击出展开、待决选择与应用 | `moves.ts` |
| `engine/greatWarFlow.ts` | GW 规划发牌/刷新、正面战斗牌、CP 转移、奖励/盟友行动轮、机动、冬季、战壕、封锁、29.1–29.3 | `game.ts`、`moves.ts`、`privacy.ts` |
| `engine/crisisTable.ts` | 印刷 23.0–23.5 表数据与结算 | `greatWar.ts#crisisRoll` |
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

`engine/greatWar.ts` 保留一次性大战规则（危机编排、爆发、意大利、关键区失守辅助、胜利），旧流程辅助已删除或委托给 `greatWarFlow.ts`。

## 卡牌清点与数据修正

| 清点 | 数量 | 备注 |
| --- | --- | --- |
| 行动牌 | 100 | 13–112（`IE-A013`–`IE-A112`） |
| 行动牌类型 | 57 事件、23 强制、12 响应、7 战斗、1 强制响应 | — |
| 行动牌 CP | 24×1、53×2、18×3、5×4 | — |
| 本土牌 | 12 | 每列强 2 张，均 3 CP 事件 |
| 大战牌 | 10 | 均 1 CP：5 事件、2 战斗、2 响应、1 强制 |
| 国家目标 | 49 | 24 排名 + 25 成就；战役 48（AU #31 仅剧本用），每列强 8 张 |
| 牌堆 / 年代 | 1850s 58；1870s 11；1880s 10；1890s 8；1900s 13 | 回合 1–7 标签 1850s–1910s；1860s 与 1910s 无牌 |
| 每回合新增 | 58/0/11/10/8/13/0 | 回合 1 的 58 张为开局发牌 |
| 已发布牌面 | 100 行动、12 本土、10 大战、49 目标 | 行动牌 21/82 与目标 22 为补充原始扫描 |
| 已发布资产 | 506 | 2 地图、6 面板、11 图表、4 牌背、312 计数片 + 卡牌（另含单位面 57） |

数据修正与重建：

1. **Wilhelm II 是 82 号牌**（非 81）；补充原始扫描确认 2 CP、强制、1880s，本回合结束时移除俾斯麦（`IE-H-GE-1`），该牌留在德国玩家面前作为提醒。
2. **法国国家目标 22（Peace in Our Time）** 模块缺失，补充原始扫描确认 3 VP、大战未发生，已在 `constant/goals.ts` 补回并发布扫描。
3. **行动牌 21（National Railroad）** 模块 21 槽位重复 27 号；补充原始扫描确认 3 CP，事件文字为投入工业化时结束阶段自动工业 +1，BOT BOX 为 GE/UK/FR/AU/RU，事件不可由 OT 打出。
4. **英国面板**采用模块选定的 `Playerboard UK.png`。
5. **年代按印刷牌号与牌面**：13–70 / 71–81 / 82–91 / 92–99 / 100–112；100 号在 1900s，1890s/1900s 边界为 99/100。
6. **国家目标 31（Precarious Position, AU）** 仅剧本用，不进 `CAMPAIGN_GOALS`。
7. 95 与 112 号牌共享印刷的公民权模板，并非转录错误。
8. 英国殖民关键区起始 **7**；英国次级人力轨道按印刷框修正；补四处港口海路；埃及为独立小国（`minorHome: "Egypt"`，含 `egypt`、`sinai`、`great-sand-sea`）。

## 已知默认、简化与未决项

逐条记录见 [`RULES_COVERAGE.md`](RULES_COVERAGE.md#自动默认与未决解释) 的「自动默认与未决解释」。摘要：

- 条约受益方不允许任意中立小国。
- 危机表 Powder Keg/Balkan Wars 第 2 步会议按 23.0 与脚注 `*` 中止爆发（WTT 回 4、恢复余文，已用则重掷）；邻接按印刷家乡陆路导出。
- 15.6 无合法家乡时由占领首都者选择落点。18.7/19.7 只要存在多个合法撤退目的地/分配就打开玩家选择，仅唯一合法目的地自动结算；组合数超过 512 时逐单位询问。25.5/25.6 的机器人默认选择仍由引擎确定性裁定，并在日志以 `engineDefault` 标出。
- 架空大战第 2–5 步均为真实 setup 待决：建设点（`gwBuildPoint`）、按 GW 顺序与 LoC 的未控制关键区（`gwUncontrolledKey`，英国每次 2 个）、按最终关键区设置人力、按席位秘密暂存并在所有席位完成后统一公开的部署（`gwDeployUnit`）；历史大战教学的 Fiji 以 `offMapControlMarkers` + `G.persistent.offMapControl:fiji` 记录并在 Great War 面板显示，`Mediterranean` 采用西地中海裁定；来源歧义 2.2.2/2.3 与 31.0 维持已记录解释与测试。
- 素材补充：模块缺失的三张牌面（A021、A082、NG-22）已由 `scripts/imperial-elegy-supplements/` 的补充原始扫描补齐并纳入资产清单，不再使用文字重建卡面。详见 [`ASSETS.md`](ASSETS.md) 与 [`CORRECTIONS.md`](CORRECTIONS.md)。
- 25.5 国家目标补抽：真人席位每轮只重洗一次并暂扣所抽目标，选择后才把未留目标放回牌堆；牌堆不足 3 张仍打开强制选择并记 `outbreakGoalShortDeck`，空堆记 `outbreakGoalDeckEmpty`；结算公开所计目标并快照爆发时稳定度修正。机器人取最高印刷 VP；机器人是否受 25.5 抽留约束（34.1）为未决歧义。现有负 VP 修正已并入 `vp`；独立的 −1 VP 标记与 GE/RU 特性改 NG 分无印刷转录来源，不另设机制。
- 33.4 梅特涅遗产现在在“剧本首回合”触发：战役/1850 教学第 1 回合、1870 第 3 回合、1880 第 4 回合；随后回合不再触发。
- 2026 规则审计已修复有限战争/战斗、卡牌与行动、结束阶段/意大利/危机、大战与特性的缺陷，回归覆盖在 `rulebookAuditFixes.test.ts`；17.1 与 29.1 对 TSRR 共用者的印刷矛盾已按各自步骤分开执行：17.1 门控俄国及其该战争盟友，29.1 只门控俄国，详见 `RULES_COVERAGE.md`。
- 机器人的待决流程与骰子由 `botRandom.ts` 提供；印刷 B1/B2 PAC 已发布并双语转录，B1/B2 的主要表项已交叉核对，仍保留的机器人近似策略见 [`RULES_COVERAGE.md`](RULES_COVERAGE.md) 规则 34 部分。
- 大战联合海军两支分队可不同盒出发；过境拦截仍要求先会合；两栖/海运装载与航行在同一行动轮完成。
- 所有实战 move 都有棋盘控件；`openDecision` 在待决期间按 boardgame.io 需要扩大活动席位，规则仍由 `G.activePower` 与 `resolvePending` 席位检查把守。

## 卡牌检查器的情况提示（2026-12-17）

- 手牌检查器新增“这张牌将涉及”块（`components/CardInspector.tsx` 的 `situation` prop，
  由 `HandTray.tsx` 按打开的牌记忆化计算）：事件牌会询问的每个空间/势力，附当前局面。
  地点行：控制者或占领者、`effectiveKeyType`、驻军分组（种类×数量、受损）、要塞、绥靖、
  叛乱、战壕；势力行：同盟框、与查看者的战争/同盟/停战关系、稳定/人力（含次要人力）/
  工业/关键区。
- 目标的来源是引擎**试算**（`components/cardSituation.ts`）：在状态副本上用桩骰点调用
  `engine/effects.ts#resolveCard`，读它打开的目标决策；`eventChoice` 牌（A048/A056 等）
  逐分支再试算，分支目标一并列出。处理器抛错、门控未开或没有目标时不出块，绝不猜。
- 覆盖：`components/cardSituation.test.ts`（A020 空间列表与设施、A017 五个席位与公开数值、
  A038 由英国作答、A056 分支、A029 无预览、回应/战斗/大战牌、上限与“另有 N 处”、状态不被改写）、
  `components/CardInspector.test.tsx` 与 `components/HandTray.test.tsx`。
- **决策框同款**：`PendingPanel`/`DecisionModal` 的正文在提示语下方打印 `ie-pending-situation`
  （“当前局面”），直接读引擎已给出的选项（空间/势力的 `eventTargetSpace`/`eventTargetPower`、
  条约 `treatySpace`、`movementDestination`、意大利小国表的 `italyNavalBase`/`italianPetition`/
  `italianInternalWar`/`italianNationalistWave`/`italyOttomanWar`、大战中立的 `gwNeutralDeploy`/
  `gwNeutralDestination`），只对决策者本人显示；两部分共用 `components/SituationBlock.tsx`，
  行文与检查器一致。意大利小国按本土空间展开，民族主义浪潮的键对与奥斯曼战争的“突尼斯或
  利比亚”按印刷空间展开。
- **空候选记账**：`openSpecialSpace` 的空列表分支与 A013/A014 的手写空分支统一记录
  `noLegalTarget`（行动方），所以“事件无效果”的牌在日志与检查器里都有交代，不再无声空转。
- 详见 [`CARD_EVENTS.md`](CARD_EVENTS.md) 同节与 [`UI_CHECKLIST.md`](UI_CHECKLIST.md) 的检查项。

## 2026-12 审计收尾

- A01：机器人 `warPeace`（和谈提议与和约条款同意）按 34.3 掷骰选择，不再固定拒绝；回归见 `botPrintedRules.test.ts`。
- A03：18.7/19.7 在多个合法目的地（含单支单位、目的地集合相同的多支单位）时打开玩家选择，仅唯一目的地自动结算；回归见 `ordinaryRetreatChoice.test.ts`、`trenchRetreatChoice.test.ts`。
- A04：分裂撤退组合超过 512 时改为逐单位待决选择，所有合法分配仍可达；回归见 `splitRetreatCap.test.ts`。
- A09：`SCENARIOS.md` 改为实际存在的验证文件；新增 `tools/ie-sim/gwScenarios.test.ts` 与 CI `ie-sim-gw-scenarios` 矩阵，逐个把 `gwTutorial`、`altGw1–3` 从 setup 播放到决定性 `G.result` 并检查无拒绝动作。
- A10：新增 `noGwOutbreak.test.ts`，从 No GW 开局经真实 `outbreakGreatWar` 入口覆盖同盟领先、同盟总分平局与中立并列胜利差额。
- A02：架空大战第 3/5 步改为真实 setup 待决与私密暂存部署（第 2 步建设点、第 3 步 `gwUncontrolledKey`、第 4 步按关键区设置人力、第 5 步 `gwDeployUnit`），并更新 `gwScenarioSetup.test.ts`、`scenarioData.test.ts` 与 `SCENARIOS.md`。
- A05：历史大战教学的 Fiji 以 `offMapControlMarkers` 数据、`G.persistent.offMapControl:fiji` 状态、`offMapControlMarker` 日志与 Great War 面板离图标记显示表达，不新增地图空间。
- A11：已解决——A021/A082/NG-22 的补充原始扫描已发布并逐项核对牌面；A021 修正为 3 CP、OT 事件禁打、工业化结束时自动工业 +1 与 BOT BOX，A082 修正为回合结束时移除俾斯麦并留在德国玩家面前作提醒。见 [`CORRECTIONS.md`](CORRECTIONS.md)。
- A12：模块的两张机器人 PAC（`images/Chart Bot 1.png` / `2.png`）已发布为 `charts/bot-pac-1.png` / `bot-pac-2.png` 并完成双语转录；机器人引擎已按图交叉核对 BDIT（含 OT 埃及脚注与并列目标掷骰）、2 CP 小国同盟、自动绥靖必成及 2 CP 费用、BMPIT 单次行动轮单一目标与双骰投意大利、Priority 2 修正 DRM、放置并移除外交、各强国本土牌选择与战争目标、GW 守方领先 4 步不进攻、Priority 2 军队子骰、自动工业化与 34.5 响应/战斗排除，剩余近似策略（战时/GW 优先级细化、GW 每减员军团 +1 DRM）记录在 [`RULES_COVERAGE.md`](RULES_COVERAGE.md)。
- 仍保留并显式记录的来源/规则限制：A06 Mediterranean 西地中海裁定（playbook 页 7 无海域框名）、A07 31.0 双方各剩一国继续（规则书 31.0）、A08 2.2.2/2.3 并列共同胜利（规则书 2.2.2/2.3）。

## 命令

```sh
./node_modules/.bin/jest src/imperialElegy              # IE 单元/集成测试
./node_modules/.bin/tsc --noEmit
./node_modules/.bin/tsc -p tsconfig.server.json
yarn build && yarn build:server
yarn test                                               # 全仓回归
python3 scripts/extract-imperial-elegy.py --check       # 资产校验
```

`yarn test:e2e` 运行浏览器套件；IE 覆盖为 `e2e/ie-map-actions.spec.ts`、`e2e/strip-menu.spec.ts` 与 `e2e/table3d.spec.ts`，其余由 Jest 组件套件与设计门禁（`yarn ie:tokens:check`、`yarn ie:contrast`）覆盖。完整流程以 GitHub Actions 为准，本文不记录逐次测试数字。
