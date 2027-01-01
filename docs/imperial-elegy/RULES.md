# Imperial Elegy — 规则覆盖与实现状态

依据 `IE_rule.pdf`（含 2026-03-20 勘误）与 `IE_playbook.pdf`。卡牌事件与数据修正见 [`CARDS.md`](CARDS.md)，界面与验收见 [`UI.md`](UI.md)，不变量见 [`INVARIANTS.md`](INVARIANTS.md)。

状态标签：**已实现**（类型化状态、带校验的 move/effect、确定性结算并有测试）、**部分实现**（覆盖印刷规则一部分或做了简化）、**自动默认**（规则要求选择而引擎确定性代选）、**未实现**（无实战路径）。

## 章节矩阵

| 规则 | 状态 | 要点 |
| --- | --- | --- |
| 1–4 基本概念 | 已实现 | 席位顺序 4.3、骰与半 FP 取整 4.1/4.1.1、回合与行动轮 4.5、每行动轮一牌 12.0（`impulseAlreadyUsed`）；4.2 计数片表（六列强 + 24 非玩家行）拦截全部创建路径，表外六行保持 `null`，海军上限 2/2（A092 为 4/4）；4.2.1 五小国上限；4.4 机动轮、4.7 关键区、4.8 对外事务、4.9.3 WTT 危机、4.9.4 战争名册；1.1、2.1 基本读法。 |
| 5 单位、堆叠、LoC | 已实现 | 类型化单位与堆叠上限（主图 3、子图与奥斯曼家乡 2、港口 4 海军）、5.5.3 超堆叠、5.6/5.6.2/5.6.3 两个补给时点与断交位移（补给源为受控家乡关键区，无补给点/消耗经济）、5.1.2 预备军、5.1.3–5.1.6 独自精英清除、5.3.2/18.6.3 EF 耦合、5.6.1 意大利例外、5.7 事件位移。 |
| 6–7 面板与轨道 | 已实现 | 稳定/人力/工业/关键区/预备/公民权/TSRR/圣战轨道（表格转录于 `constant/powers.ts`，7.1/7.2/7.4 约束）、英国殖民关键区 7；`engine/characteristicsCoverage.ts` 39 条印刷条目全部 `live`。 |
| 8 同盟与 MPIT | 已实现 | 8.1/8.1.2 成员禁宣战（`declarationDefenders`）、8.2–8.6 全流程（8.3 苛刻条款、8.5 MPIT、8.4 三人上限经唯一 `shiftAlliance`）、8.6.1 平局、8.7；Aux Armes 双中立按 Triple Entente 优先；8.6 结算写公开 `allianceReport`；MPIT 矩阵与同盟轨在档案栏「轨道」页（`components/TracksPanel.tsx`，桌面），手机为地图轨道浮层，开战后只读。 |
| 9–12 卡牌与行动阶段 | 已实现 | 数据 100 行动/12 本土/10 大战/49 目标；年代牌堆；外交 11.0/11.1；行动 12.0–12.17（12.1 要塞、12.2 预备军、12.4 整备、12.5/12.5.1/12.5.3 影响力、12.6 移除、12.7 第三共和国战时授权、12.8 盟约、12.9/12.9.1 翻转、12.10 EF 目的地、12.11 平定、12.13/12.13.1 工业化、12.14 CP 链、12.15 行军/15.2.4、12.16 叛军、12.17 宣战）、存牌 12.0、响应与战斗牌窗口、9.1.1/9.1.1.1 随机弃牌与本土牌；信息保密：`engine/privacy.ts#redactForView` 隐藏对手手牌/目标/牌堆/秘密标志/待决，公开日志白名单 `PUBLIC_POWER_FLAGS`，热座/单人一步撤回（`engine/undo.ts`）。 |
| 13–17 有限战争 | 已实现 | 宣战校验、预算、盟友同意与拒绝处罚 14.0、停战阻断、先手 14.3、机动与部署 15.0/15.1/15.2（15.2.3 预备军、15.2.4/15.2.5 战时移动、15.2.6 相邻门禁）、16.1.3/16.1.4/16.1.5 防守性胜利与和谈/投降提议、16.2/16.2.1/16.2.4/16.2.5 条约与正义防御、15.3 占领、15.5 投降、15.6 退出战争、17.1 封锁、13.1.1 友方叛军、13.4.2/13.4.3/13.4.4/13.4.5 求援、13.6/13.7 预算牌、14.1 双目标、14.2/14.2.1 同盟转换。 |
| 18–19 战斗 | 已实现 | CRT/BDRM、18.3.1/18.3.2/18.3.3 支援空间与半额、18.5 液压反冲、18.6/18.6.2/18.6.3 损失、18.7/18.7.1/18.8、要塞、战壕、机枪、EC/EF；海战 19.0–19.11（19.1 拦截、19.2 避战、19.4/19.6/19.6.1 水雷与无畏舰、19.5 DRM、19.7 撤退、19.8 港口分裂、19.9、19.10 两栖、19.11 位移）、联合海军。 |
| 20–23 结束阶段、叛军、意大利/波兰、危机 | 已实现 | `beginEndPhase` 按印刷 12 步（`endPhaseOrder`）、`resolveEnd` 确定性驱动并在规则要求选择处暂停（20.1–20.12：20.2 要塞衰减、20.3 非玩家建造、20.4 最近港口、20.5 裁减、20.6 工业化、20.7 停战倒计时、20.8 WoI、20.9 同盟平局、20.10 WTT −1、20.11 抽留目标；A026 中国干预在 20.12 顶部）；叛军/WoI 与逐空间独立战争 21.0/21.1/21.2/21.4；意大利表 22.1/22.1.3、统一 22.2、王国表 22.3.1、再部署 22.4；波兰 22.5；危机表 23.0–23.5（23.3 国际会议、23.5 中立加入）。 |
| 24–32 大战 | 已实现 | 爆发 25.3–25.7（25.4/25.5/25.6/25.6.1/25.7/25.7.1）、26.0 重洗、26.2 CP 转移、27.1–27.7（27.3/27.4/27.5.1/27.5.3/27.5.4、27.7 停牌与中立行动顺序）、28.1/28.1.1/28.1.2、29.1/29.1.1 封锁、29.2 殖民战争、29.3 中立加入、30.0/30.1/30.2、31.0、32.1/32.2/32.4。 |
| 33–34 国民特性、机器人、剧本 | 已实现 | 39 条全部 `live`（零 display-only）；33.1/33.1.1 铁血与德国统一、33.2/33.2.2 UK、33.4 梅特涅遗产、33.5 TSRR 与第二罗马；失败的 Unstable Situation 把 −1 卡牌标记并入总数；TSRR 是移动额度；印刷剧本全部可玩，规则 34 机器人引擎、BOT BOX、随机插件，任意席位可设机器人并中途交出/收回。 |

## 引擎模块

| 模块 | 作用 | 接线 |
| --- | --- | --- |
| `engine/limitedWar.ts` / `engine/treatyChoice.ts` | 战争目的校验、预算、盟友同意/拒绝、先手、胜负分类、条约校验与选项/受益人展开、复员与免费行动 | `moves.ts`、`treatyChoice.ts` |
| `engine/greatWarFlow.ts` | GW 规划发牌/刷新、正面战斗牌、CP 转移、奖励/盟友行动轮、机动、冬季、战壕、封锁、29.1–29.3 | `game.ts`、`moves.ts`、`privacy.ts` |
| `engine/greatWar.ts` + 子模块 `italyEntry.ts`（25.3）/`gwMajors.ts`（30.2/32.1/32.2/29.1.1）/`gwNonPlayerWar.ts`（32.4）/`gwImpulse.ts`（27.1–27.5） | 一次性大战规则（危机编排、爆发、意大利入场、大国投降、非玩家宣战）与 27.1–27.5 单一预算行动判定；回合循环在 `greatWarFlow.ts` | `greatWarFlow.ts` |
| `engine/crisisTable.ts` / `engine/crisisOdds.ts` | 印刷 23.0–23.5 表数据与结算、六面结果的概率（会议重掷归一化） | `greatWar.ts#crisisRoll`、`openCrisisDecision` |
| `engine/diceOdds.ts` / `engine/battleOdds.ts` | 掷骰前概率算术（d6、A080 下限、2d6、百分比措辞）与逐差值战损/胜方/概率（18.8 双倍、战壕、水雷）；无导入，供各引擎模块共用 | `battleOdds.ts`（消费 `diceOdds`）、`crisisOdds.ts`、`combat.ts`、`pacification.ts`、`components/BattleOddsTable.tsx` |
| `engine/characteristics.ts` | 国民特性：稳定、抽牌、DRM、支援、征兵上限、公民权、AU/FR/RU/OT 特别行动；`characteristicsCoverage.ts` 登记 39 条 | `rules.ts`、`combat.ts`、`deck.ts`、`effects.ts`、`moves.ts` |
| `engine/nationality.ts` / `engine/combatCards.ts` | 主体/少数民族与 AU 公民权匹配；数据驱动战斗牌、模式、GW-03/04 生命周期 | `rules.ts`、`victory.ts`、`effects.ts`、`combat.ts`、`moves.ts` |
| `engine/privacy.ts` / `engine/undo.ts` | `redactForView` 脱敏；热座/单人一步撤回（快照在插件状态、不在 `G`，跳过机器人 move） | `game.ts#playerView` |
| `engine/economy.ts` / `engine/playability.ts` | 年代/回合映射、CP 链、工业/预备辅助、结束阶段顺序；事件可打性判定 | `game.ts`、`moves.ts`、`board.tsx` |
| `engine/counters.ts` / `engine/alliance.ts` | 4.2 海军上限与计数片池拦截；同盟框、三人上限、位移 | `moves.ts`、`greatWarFlow.ts`、20.9、事件、29.3 |
| `engine/poland.ts` / `engine/endPhase.ts` / `engine/navalMovement.ts` | 22.5 波兰；20.1/20.3/20.4/20.5/20.8/20.9 类型化步骤；12.3 海军移动点、苏伊士/达达尼尔、港口进出 | `beginEndPhase`、`resolveEnd`、`limitedWar.ts`、`navalMove`、复员海军移动 |
| `engine/phaseActions.ts` / `foreignAffairs.ts` / `responseWindows.ts` / `wartimeMovement.ts` | 15.2/27.5 行动清单门禁、4.8/12.5–12.9 对外事务判定、响应窗口与持牌资格（`moves.ts` 仅再导出）、15.2.4/15.2.5 行军与铁路 | `moves.ts`、`greatWarFlow.ts` |

## 裁定与默认

- **32.1 美国**（2026-12-29，回归 `usRules.test.ts`）：墨西哥/加拿大的「now enemies of the US」按 32.3/32.4 判定——对方同盟玩家控制/占领/驻军、32.4 参战或被对方玩家控制的小国才算敌人，**中立的独立小国（战役默认的墨西哥）不算**，美军可自由离开北美；南方只能有 US 单位按**部队归属**判定（US 行动轮由玩家执行，26.3），US 舰队/军团可以回南方；32.1 授予的 3 个美军不受 5.5.1 子图 2 军团上限约束（`landStackingLimit("the-south")` 为 3），否则每个 US 行动轮都会触发 5.5.3；26.3 的「这些单位仍可参加玩家发动的陆战」覆盖同阵营的 US/意军，主攻与支援都可参与；29.1.1 的「敌方舰船」同样覆盖 32.4 小国。GW-07 潜艇在 US 参战后不再移动 US 同盟标记。
- **12.17 勘误与印刷顺序**：印「用本牌 CP 宣战」的本土牌只有打出**事件**才取得授权，作为 CP 牌打出（含经 12.14 CP 链）只是普通 CP——经链供 CP 时 `impulseCardCp` 改为「本牌 + 链牌」合计、宣战按合计校验且链上 CP 一并计入预算；12.17.2 的顺序（13.7 预算牌 → 14.0 召唤盟友 → 14.2 同盟转换 → 14.3 先手）按「只强制必选项」执行：13.7/14.0 可选且窗口内任意先后，14.2 必答（`finishWarDefenseSetup` 未答返回 `INVALID_MOVE` 并记 `warDefenseRefused`），「完成防守准备」是关闭 13.7、防守方 14.0 与 13.6 投降窗口的显式开关；12.17.1 在 WTT≥3 时禁止新宣战。
- **8.6 公共结算**：行动阶段卡牌与 20.9 触发的同盟结算都写公开 `allianceReport`（`AllianceResolutionResultModal.tsx`），逐国与统一意大利列出结算前 MPIT 影响力、骰点、偏移、应移/实移与 8.4/轨道端点阻挡，窗口保留到手动关闭；Aux Armes 双中立默认按 Triple Entente 优先（无提示），宣战与 14.2 路径会询问。
- **12.3/19.10/19.11 海运**：勘误只限制平时（陆军须结束于受控港口）；战时/大战可结束在海军框（`planNavalTransport` 只在 `wartime`/`gwManeuver` 放行），3.2.8 海军基地禁入不变；19.11 由 `queuePortNavalDisplacements` 立即位移以便 15.3 占领，`resolveDeferredNavalWork` 逐个排空并兜底 15.1 队列。
- **9.1 谈判段收口**：`negotiationConcluded`（全桌每个存活席位 `finishNegotiation` 后）即关闭谈判桌——`dealsVisible` 转假，Orders 的 `deals` 页与导航项一起消失；此时 `proposeDeal`/`counterDeal` 返回 `INVALID_MOVE`，已确认的交易仍在阶段末由 `settleDeals` 结算，未确认的提议由 `expireOffers` 按 11.1 失效。11.0 的展示（`showCard`/`hideCard`）不受影响，入口在手牌行。本国牌由 `ie-open-home-card` 打开的必答对话框完成。
- **18.7/19.7 撤退**：仅唯一合法分配时自动结算，多个目的地打开 `combatRetreat` 选择，组合超 512 逐单位待决；无路可退的部队消灭并按 19.7 记入公开 `battleReport`（满编制步数、不计 CRT 步损）；19.1 在部分 19.8 移动后仅决定性胜利才保留中断移动。
- **13.4.2 求援与 15.6 退出**：奥斯曼对埃及宣战触发求援（13.4.3 表，埃及行第一选择 UK/FR 掷骰），机器人按 PAC「Bots will aid minor powers」必然接受、达 4.2.1 上限的玩家不再作候选，宣战面板提示「第一个接受援助的玩家立即获得该小国结盟，并作为防守主方」；15.6 盟友退出时境内参战友军撤离，退出玩家陆军集中至首个合法未占本土空间（优先空地），无合法本土空间时由占领首都的玩家选定陆地空间。
- **25.2.2 目标选择**：只有「一方有玩家、另一方没有」这一支是选择——由**有玩家同盟的首席位**作答（待决 `gwOutbreakTarget`，选项为全部中立玩家），未作答或该席位是机器人时按印刷「roll a die to break a dispute」掷骰兜底并记 review default；「两个同盟都没有玩家」仍是印刷 1–6 表掷骰，不问。
- **25.7 掷骰定序**：未提交顺序的同盟在 `startGwManeuver` 时按 25.7「If players cannot decide, use a die roll」逐人掷 d6（最高者先行、并列组重掷，固定骰面回落 4.3 席位顺序），结果写入 `G.gw.orderChoice` 并以 `gwOrderChosen rolled:true` 公开；此后 `rebuildGwOrder`（各计划阶段、30.1）沿用同一顺序。此前用 4.3 席位顺序作确定性默认并只记录一条 `engineDefault`。
- **26.2 的 LoC**：按「到受赠方**首都**」判定（`transferGwBudget` 等 `hasLoc(G, from, capitalOf(G, to))`）。5.6 的更一般读法是「到该势力的任一补给源」，首都只是代理；受赠方首都以外家乡关键区相连、首都却断绝的极端情形会被拒绝，反之首都易手而受赠方仍有家乡关键区时仍可转移。此处保留首都判读，不改变现有平衡。
- **27.2 的陆战禁令**按宽读：牌用于**奖励行动**时，整个行动轮不得再有陆战（双向成立：先打预算陆战则牌不能付奖励行动，先付奖励行动则预算不能用于陆战），依据印「conduct a land battle action during their impulse」。27.3 的 Exhaustion 在预算已为 0 时仍可打出（印 play note 只作建议，避免死锁），且持牌时 25.7.1 的奖励行动轮免费 pass 不适用。
- **未决解释**：25.5 事件负 VP 已在 `powers.vp` 计一次、无独立 −1 VP 标记故不另造修正项；33.4 梅特涅遗产按 `isMetternichTurn`（`G.turn === 1`）触发，即战役与 1850，1870/1880/首回合为 7 的 GW 教学与 altGw 不触发；2.2.2/2.3 最佳队友与最佳中立平局时同盟与所有并列中立共同获胜；31.0 双方各剩一人且无中立时 1v1 不算单方同盟失败；3.2.5/3.2.6 让 Alsace-Lorraine 同时为德统一空间与 FR 家乡；3.2.8 海军基地禁入、3.3.1 电厂投射推导值、3.4.6 日本外交标记、10.3 卡标记用完归零；34.1 机器人是否经历 25.5 抽留属规则未明。所有实战 move 都有棋盘控件，`openDecision` 期间仅按 boardgame.io 扩大活动席位，规则仍由 `G.activePower` 与 `resolvePending` 把守。

## 剧本

来源 `IE_playbook.pdf` pp. 3–10；代码 `src/imperialElegy/constant/scenarios/`（数据）与 `engine/scenario.ts`、`engine/scenarioSetup.ts`（规则）。印刷 **8 个可玩剧本**，另有 Scenario 4 的胜利条件修正；唯一开关点是 `engine/scenario.ts` 的纯函数。

| id | 印刷剧本 | 回合与主要差异 |
| --- | --- | --- |
| `campaign` | Scenario 1 — Campaign and Tutorial (p. 3) | 1–7；基准剧本，一切默认 |
| `tutorial1850` | 1850 Tutorial (p. 3) | 1–2；不计 VP、不抽 NG（`G.result.reason === "tutorialNoVp"`） |
| `s1870` | Scenario 2 — 1870 (p. 4) | 3–6；普法战争；NG 在 3/5 回合抽；GE 只抽 2 张 |
| `s1880` | Scenario 3 — 1880 (p. 5) | 4–7；柏林会议；OT 每回合多 1 张；NG 在 4/6 回合抽 |
| `gwTutorial` | Historical Great War (p. 7) | GW 回合 0；直接从大战开始，印刷先手顺序 |
| `altGw1` | Alternate GW 1 (p. 8) | GW 回合 0；各国控制列表与建设点 |
| `altGw2` | Alternate GW 2 — Independent Poland (p. 9) | GW 回合 0；独立波兰，波兰与 AU 结盟并向 RU 开战 |
| `altGw3` | Alternate GW 3 — Colonial War (p. 10) | GW 回合 0；殖民地战争阵营 |
| — | Scenario 4 — No GW (p. 7) | 任意；`setupData.noGw`：大战爆发则按同盟 VP 决胜 |

- **No GW**（非独立设定，叠加前 7 个剧本）：未爆发则正常结算；爆发则总 VP 高者胜、平局全输，有中立玩家时把最高中立 VP 与同盟差比较，中立更高或相等则中立获胜（`noGwVictory`）。
- **1870 / 1880**：1870 WTT 1、苏伊士通航、意大利已统一、移除 8 张牌、62 单位 4 要塞、OT 关键区按推导存 8、Alsace-Lorraine 为德统一空间（GE 9/10）且同时仍是 FR 本土、普法战争在回合 3 准备前经 `francoPrussianConcession` 待决逐条执行印刷 6 步、IMP 标记写 Egypt/Great Sand Sea/Sinai；1880 WTT 1、GE 已统一（`absorbedMinors`）、移除 12 张牌、柏林会议把 5 张随机牌与 A074 压顶、OT 每准备多抽 1、印刷停战 GE–FR 与 RU–OT 各 1 回合、`dualMonarchy`/`meiji` 保留既成效果。
- **Historical GW**：`wtt: 4`、先手 `["GE","RU","AU","FR","bonus","UK"]`、`bonusImpulses: ["OT"]`、常驻机枪/液压反冲、运河 Suez/Kiel、UK 免费 2 军团、OT 三 Jihad 标记、三条特殊规则（AU 未攻塞尔维亚 −1 稳定、UK 不得两栖 GE 本土港口、OT 冬季加入 TA）。
- **Alternate GW 1–3**：Initial Control（`controlOverrides`）→ Build Points（`gwBuildPoint`）→ 未控制关键区（`gwUncontrolledKey`）→ Set Manpower → Placing Units（逐单位 `gwDeployUnit`，选择暂存私有 `altGwDeployPicks`）；第 2–5 步为真实 setup 待决，胜利为「赢得大战的同盟获胜」；历史大战的 Fiji 作为离图控制标记（`offMapControlMarkers`）。
- **已知边界**：`Mediterranean` 按 A06 裁定放入西地中海；altGw 秘密部署的池冲突只记 overstack 标志而不会丢单位；验证见 `scenarioData.test.ts`、`gwScenarioSetup.test.ts`、`noGwOutbreak.test.ts` 与 `tools/ie-sim/{scenarios,gwScenarios}.test.ts`（CI 的 `ie-sim-gw-scenarios` 矩阵）。新增剧本：`constant/scenarios/` 导出 `ScenarioDef` → `ids.ts`/`index.ts` 注册 → 规则入 `engine/scenario.ts`、选择入 `engine/scenarioSetup.ts` 并在 `moves.ts#openSetupDecisions` 排队 → 补测试并更新本文件与 [`CARDS.md`](CARDS.md)。

## 机器人

- 规则 34（`engine/bot.ts`）：Priority 1/2 表、BDIT/BMPIT、战时/GW 优先级、结束阶段偏好、待决自动应答；BOT BOX 转录 33 张牌驱动 B1 第 3 步与 34.3.4；未列出的待决按 34.3 掷骰（34.5 的响应/战斗/`mandatoryResponse`/A105 排除先于 BOT BOX）；`botRandom.ts` 提供骰子；任意席位可 `setSeatBot` 中途交出/收回。
- PAC（A12）：`charts/bot-pac-1.png`/`bot-pac-2.png` 与 `referenceCharts/botPlayerAid1.ts`/`2.ts` 双语转录，`botReferenceCharts.test.ts`、`botBdit.test.ts` 固定；战时战争目标行（`wartimePriorityTwo`，34.4.1 四步门禁）与海军行（`wartimeNavalOrders`/`gwNavalAttack`，19.10 → 19.0 → 出海 → 12.3 备战）2026-12 接入，19.1 拦截改按 `interceptionModifiers` 的 DRM 判定，停牌顺序先非停牌动作再战争目标/海军行；回归 `wartimeWarGoals.test.ts`、`botWartimeNaval.test.ts`。机器人从不主动提议和谈或投降（16.1.4/16.1.5 仍只由真人提议）。
- 近似：B2 的「+1 DRM 以上才进攻」读**开战前** BDRM（`prepareLandBattle`/`landAttackDrm`/`attackMeetsDrm`），未承诺精锐与未宣布支援不计，海军行不设该门禁；GW 四步门禁在必须行动时放宽；`eventHelpsBot` 的 `SPECIAL_DIRECTION` 表已覆盖 103 处 `special` 中的 37 处（34 个处理器），点名受益方/受害方的按关系判向；受害者或受益方由玩家选的（泥潭、民族起义、波兰起义、马赫迪战争、外交承认、中国干预、外国投资、公海舰队）由 `harmTargetMove` / `gainTargetMove` 把待决指向 敌 > 中立 > 盟友 > 自己（受益方反过来）；未进表的只剩 8 处，方向由玩家选择或骰子决定，仍按「≤2 CP 才打」兜底；Priority 2 骰点由 `stableDie(...)` 在行动轮内固定；34.4.5 难度档仅印刷机器人使用。有意延期：促销卡 P1–P3、印刷 Quick Start 教学脚本。
- Victoria（v2，第三方辅助卡，非规则 34 变体）：`engine/botVictoria.ts`/`botVictoriaTables.ts`，`setupData.botProfile = "victoria"`（旧档/未知值按 `rule34`）；牌堆即手牌、2d6 Priority 2、超额 CP 顺序、本土牌分支（`botHomeCards.ts`）、NG 合计上限 10 VP（`botGoals.ts#goalCap`）；与 34 共享 `wartimePriorityOne/Two`、`gwPriorityTwo`，印刷专属判定加 `botProfileOf === "rule34"` 门；回归 `victoriaBot.test.ts`、`botAudit.test.ts`，`IE_BOT_PROFILE=victoria` 可让 `tools/ie-sim` 自走。

## 2026–2027 规则审计修正

- 按规则书逐章核验并修复 B–F 批次（18.3 支援空间与半额、15.2.6 相邻门禁、18.6 紫色单位、18.7 推进、19.4/19.6 水雷与无畏舰、13.7/14.0 预算牌、9.1.1.1 随机弃牌、A040/A052/A013/A014、12.2 预备军、8.1.2 小国封锁、22.1 意大利起义、21.1 叛军热点、23.5 危机拉入、29.2 Zouave、4.1.1 分舰队 FP、33.2 英国陆军分池），回归 `rulebookAuditFixes.test.ts`；33.4 梅特涅遗产已改为按第 1 回合触发。
- 战争部分审计（2026-12，回归 `combatAuditFixes.test.ts`、`trenchBattleSpace.test.ts`、`greatWarFlow.test.ts`、`warEndingRules.test.ts`）：19.7 同格海战败方按 19.7 撤退或消灭（随行陆军跟随护航舰）、18.6.3 EF 耦合每军团每次步损一次、18.5 液压后坐力统一进损失步骤、19.10 只投入选定 1–2 军团、18.6.2/18.6.3 只有被消灭军团带走 EC/EF、28.1.1 战壕记录印刷进攻方、25.4 爆发 0 稳定 +1 位置、17.1/29.1 封锁改用 `locFriendlySpace`。
- 其余收尾：Powder Keg/Balkan Wars 第 2 步掷出国际会议中止爆发（`crisisFlow.test.ts`）；机器人 `warPeace` 按 34.3 掷骰；18.7/19.7 多目的地改为玩家选择；`gwScenarios.test.ts` 与 CI 矩阵覆盖全部 GW 剧本；框架已确认的 A06/A07/A08 来源裁定保留（Mediterranean、31.0、2.2.2/2.3）。
- 大战章节复核（2026-12-29，回归 `gwAudit20261229.test.ts`）：15.2.5/27.5 的铁路额度（「半数工业、向上取整」的军团计数）此前只在战时路径生效，大战的 `performGwManeuver` 未校验，现补上（附挂 EC 随军免费、独立 EC/EF 计 1）；18.8 决定性会战奖励「每行动轮一次」在 `beginGwImpulse` 重置 `decisiveBonusUsed`（此前只有行动/战时 impulsive 复位，大战中一次用后整场锁死）。
- 大战章节复核（2027-01-01，回归 `gwRuleAudit20270101.test.ts`）：28.1.5 的堑壕战空间可由行军/铁路**进入**（此前 `marchEnterProblem` 与大战 `friendlyLandPath` 拒绝进入仍有敌军/据堡的堑壕战空间）；28.1.5「离开堑壕战空间时首站不得为敌方控制/占领」此前只校验终点，两格行军的中间格未校验，现由 `planMarch` 的 `trench-first-hop` 判据补上（终点仍由 `trenchExitBlocked` 把守）；30.0 与 32.2 现在也由行军/铁路进入关键区、海军运输登陆触发（此前只有战斗推进与冬季结算 `applyGwKeyCapture`/`syncItalianHomeKeys`），30.2 意大利在机动占领后立即投降；26.3 美/意行动轮内只以该大国部队构成主攻（此前本方席位的陆军也能用大国预算作战）；32.4 被攻击小国的中立玩家「立即加入」不再套用 29.3 冬季换牌的人数平衡条款（8.4 的三人上限仍适用）；26.3/32.2 统一意大利与美国控制的土地按其同盟归属视作友方/敌方，不再算 15.2.4 的中立领土，其家乡关键区因此可被同盟或敌军行军占领。
- 意大利章节复核（2026-12-29，回归 `italianUnificationWar.test.ts`、`auWarAims.test.ts`、`mandatoryCession.test.ts`、`gwMajors.test.ts`）：13.2.1 意大利统一战争改按「声明指定受赠邦国」识别，AU 33.4 公民权统一战争不再误套 16.2.1 强制割让与 22.2 统一掷骰；22.1.2 的 +1 卡标记在战争期间意大利已统一时仍归胜方，22.2 的 2 点免费 MPIT CP 只给本战后立即统一的情形（已统一时割让地归意大利）；22.2 统一时补记四个意大利小国永久出局、清出建造框、意大利同盟标记置于中立格；3.3.3 统一后意大利热点不再计分或授卡；3.2.5.2 伦巴第在统一后计入意大利本土（32.2 稳定度）。
- 印度章节复核（2026-12-30，回归 `indiaControl.test.ts`、`indiaIndependence.test.ts`、`indianArmyDisplacement.test.ts`、`indiaOccupation.test.ts`、`indiaTreatyGuard.test.ts`）：33.2.2「Only the UK player can control India」现在**独立前也成立**——`setSpaceControl`/`mayControlIndia` 是单一防线，卡牌 `controlSpace`、`placeControlMarker`、小国独立、条约（领地/殖民/正义防御/解放）与 29.2 殖民战争转移都不再能把印度交给非英国，`recomputeTracks` 也不给非英国控制者计皇冠明珠；独立后印度军团上限按印刷「limited to 1」执行，**已有 0 个时可在孟加拉补建 1 个**（印度本土不可控制故不能建），满 1 后征募与 GW 27.5.2 征召都拒绝而补员翻面仍允许；独立序列按 5.7 位移全部单位，GW 跳过位移时保留 15.3 `occupiedBy` 占领标记，Bengal 始终是普通独立空间。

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
