# Imperial Elegy — 剧本

来源：`IE_playbook.pdf` pp. 3–10 与 `IE_rule.pdf` 相关章节。代码：`src/imperialElegy/constant/scenarios/`（数据）、`src/imperialElegy/engine/scenario.ts` 与 `engine/scenarioSetup.ts`（规则）。规则书印刷 **8 个可玩剧本设定**，另有 Scenario 4 的胜利条件修正。

## 1. 剧本一览

| id | 印刷剧本 | 回合 | 主要规则差异 |
| --- | --- | --- | --- |
| `campaign` | Scenario 1 — Campaign and Tutorial (p. 3) | 1–7 | 基准剧本，一切默认 |
| `tutorial1850` | 1850 Tutorial (p. 3) | 1–2 | 不计 VP；不抽 NG |
| `s1870` | Scenario 2 — 1870 (p. 4) | 3–6 | 普法战争；NG 在 3/5 回合抽；GE 只抽 2 张 |
| `s1880` | Scenario 3 — 1880 (p. 5) | 4–7 | 柏林会议；OT 每回合多 1 张；NG 在 4/6 回合抽 |
| `gwTutorial` | Historical Great War (p. 7) | GW 回合 0 | 直接从大战开始；印刷先手顺序 |
| `altGw1` | Alternate GW 1 (p. 8) | GW 回合 0 | 各国控制列表与建设点 |
| `altGw2` | Alternate GW 2 — Independent Poland (p. 9) | GW 回合 0 | 独立波兰；波兰与 AU 结盟并向 RU 开战 |
| `altGw3` | Alternate GW 3 — Colonial War (p. 10) | GW 回合 0 | 殖民地战争阵营 |
| — | Scenario 4 — No GW (p. 7) | 任意 | `setupData.noGw`：同盟 VP 决胜 |

Scenario 4 不是独立设定（印刷原文为 "Set up whichever scenario you wish to play and modify the victory conditions as follows."），以 `noGw` 开关叠加在任意前 7 个剧本之上。

### 代码结构

```
src/imperialElegy/constant/scenarios/
  ids.ts / types.ts    SCENARIO_IDS / ScenarioId / isScenarioId；ScenarioDef 及印刷条目类型
  campaign.ts          Scenario 1 + 1850 教学（index.ts 中派生）
  s1870.ts             Scenario 2
  s1880.ts             Scenario 3
  gwTutorial.ts        Historical Great War
  altGw.ts             Alternate GW 1–3
  index.ts             SCENARIOS 注册表、scenarioById、scenarioOf

src/imperialElegy/engine/
  scenario.ts          各剧本不同的规则（回合窗口、NG 抽取、No-GW 决胜、GW 教学特殊规则、建设点）
  scenarioSetup.ts     印刷的开局后步骤（普法战争认输、AU 目标牌堆编辑、IMP 标记）
```

`constant/setup.ts` 保留历史导出（`CAMPAIGN_SETUP`、`SetupUnit`、`START_BUILD_BOX`、`MINOR_POWER_HOMES`、`createEmptyPowerState`），现从剧本数据派生。

## 2. 引擎如何按剧本分支

唯一开关点是 `engine/scenario.ts` 中的纯函数。`moves.ts`、`game.ts`、`victory.ts` 不直接比较 `G.scenario === "…"`（唯一例外是 `scenarioSetup.ts` 中判断普法战争的 `hasFrancoPrussianWar`）。

| 规则 | 印刷出处 | 实现 |
| --- | --- | --- |
| 回合窗口 / 结束原因 | 2.2.1 | `campaignWindow` / `isFinalTurn` / `finishScenario`（`endOfTurn<lastTurn>`） |
| NG 抽取回合 / 张数 | 2.4 / 20.11 | `drawsNgsThisTurn` / `ngDrawTurns` / `ngDrawCount`（`special.ngDrawCount`） |
| 开局 NG | 20.11 Play Note | `special.startingGoalDraw` |
| OT 多抽 1 张 | 1880 Special Rules | `extraPrepCards` |
| 铁血政策 | 33.1（仅战役） | `hasBloodAndIron` |
| No-GW 决胜 | Scenario 4 | `noGwVictory` |
| GW 起始回合 | pp. 7–10 | `startingGwTurn` |
| 建设点 | p. 8 步骤 2 | `buildPointsRemaining` / `spendBuildPoint` |
| AU/塞尔维亚、OT 冬季加入、UK 两栖限制 | p. 7 Special Rules | `applyAuSerbiaClause` / `applyOttomanWinterJoin` / `blocksUkAmphibiousPort` |
| 印刷停战 | 1880 | `scenarioTruceTurns` + 20.7 递减 |
| IMP 标记 | 1870/1880 | `independentMinorMarkers` |
| 目标牌堆编辑 | 1870/1880 AU | `applyGoalDeckEdits` / `resolveGoalChoice` |

## 3. 逐剧本记录

### 3.1 Campaign（`campaign`）与 1850 教学（`tutorial1850`）

Campaign：p. 3，7 回合，1850s–1910s。所有玩家从中立框开始，WTT 0，电厂投射 UK 8 / FR 3 / RU 3，结束阶段建造框 Tuscany、Serbia、Bosnia、Bulgaria、Romania。`data.test.ts` / `mapValidation.test.ts` / `setup.test.ts` 锁定数量，并与模组 `campaign-setup.vsav`（`campaign-setup.json`）交叉核对。

1850 教学与战役共用 setup，只改 `lastTurn: 2` 与 `countVp: false`；结束时 `G.result.reason === "tutorialNoVp"`，`winners` 为空。

### 3.2 1870（`s1870`）

p. 4，4 回合（3–6）。WTT 1；苏伊士运河已通航；意大利已统一；移除 8 张牌；结束阶段建造框 Bulgaria/Serbia/Bosnia。

1. **显示值**：`powers` 记录印刷的 Stability/Industry/Manpower/关键区。RU 带 `autoIndustry: true`，AU 带 `citizenship: ["Hungarians"]`。Power Projection 印在 p. 4 Flashpoints 段：`UK 8, FR 4, RU 3, OT 0, AU 0, GE 0`；`powerProjection` 直接存这组值。FR 4 比战役多 1（Indochina 港口：北大西洋 1 + 西地中海 2 + 印度洋 1）。AU 存 3.3.1 由 Croatia 港口与起始中队推导出的 1（印刷 `AU 0` 为笔误），使开局显示与首次结束阶段重算一致。
2. **单位/要塞/标记**：62 个单位、4 个要塞（含 India 的 `indian: true`）、ally markers（GE → Bavaria/Saxony，RU → Romania）、influence、Pac 值。
3. **移除卡牌**：`removedCards` 按印刷英文名列出，开局放入 `G.removed`。
4. **NG**：开局抽 3 留 1（GE 抽 2）；结束阶段在回合 3、5 抽，GE 抽 2。
5. **AU 目标牌堆编辑**：`goalDeck: [{power: "AU", add: "NG-31", removeOneOf: ["NG-29","NG-30"]}]`；`goalsForPower("AU", "s1870")` 纳入第九张目标，`applyGoalDeckEdits` 放入牌堆，二选一通过 `scenarioGoalChoice` pending 交给 AU。
6. **普法战争**（可选，在回合 3 准备阶段之前）：`special.francoPrussianWar`。FR 通过 `francoPrussianConcession` pending 回答；认输时 `applyFrancoPrussianConcession` 逐条执行印刷 6 步：
   1. GE 取得 Alsace-Lorraine/Bavaria/Saxony，消灭 Saxon+Bavarian 军队与两个 GE EC，1 个 GE 常备军降级，记录 GE 关键区 10，+1 卡标记，GE–FR 停战 2 回合；
   2. FR 在 Alsace-Lorraine 的单位被推离，消灭 2 个常备军 + 1 个 EC，记录 FR 关键区 8，−1 卡标记；
   3. 同盟轨道：GE → Triple Alliance (uncommitted)，FR → committed TE；
   4. 第 4 回合的 −1 卡标记由 `applyFrancoPrussianTurnMarkers` 在该回合准备阶段抽牌前施加给 FR，抽完后按 10.3 丢弃；
   5. 首回合 GE 不选本土牌；FR 开局手牌少 1 张（随机放回牌堆并洗牌），GE 的 +1 卡标记使其开局多抽 1 张——两者在认输结算时直接作用于已发的回合 3 手牌并按 10.3 丢弃；
   6. 跳过 GE 第一个行动轮（行动阶段由 UK 开启）。
   日志 `francoPrussianConcession` 记录实际生效项（含 `geOpeningDrawn`/`frOpeningReturned`）。
7. **IMP**：`independentMinorMarkers` 记录 Egypt/Great Sand Sea/Sinai。
8. **梅特涅遗产（33.4）**：1870 的首回合为第 3 回合，AU 在该回合外交阶段结束时按规则 33.4 获得两个小国盟友（`engine/scenario.ts#isScenarioFirstTurn`）。

### 3.3 1880（`s1880`）

p. 5，4 回合（4–7）。WTT 1；GE 已统一；同盟轨 GE = committed TA、FR = committed TE；移除 12 张牌；建造框 Egypt/Bosnia。与 1870 的差异：

- `ngDrawTurns: [4, 6]`；
- Power Projection 显示值同为 `UK 8, FR 4, RU 3, OT 0, AU 0, GE 0`（AU 存推导值 1）；
- `berlinConference: true`：开局从牌堆取 5 张随机行动牌与 A074 柏林会议洗匀后压到牌堆顶；
- `extraPrepCards: {OT: 1}`：每个准备阶段 OT 多抽 1 张；
- 印刷停战：GE–FR、RU–OT 各 1 回合（`truces`），`truceRivals` 阻止宣战/参战，20.7 每回合递减；
- FR 为第三共和国（`government: "thirdRepublic"`）：移除牌表把巴黎公社与 1860 年代改革视为既成事实，且第二帝国会给 FR 多 1 点大战预算；
- 梅特涅遗产（33.4）：1880 的首回合为第 4 回合，AU 在该回合外交阶段结束时获得两个小国盟友。

### 3.4 No GW（`noGw`）

p. 7。大战未爆发则正常结算；若爆发，按同盟总 VP 决胜：总 VP 高的一方获胜，平局则所有玩家都输（`winners: []`）；同盟间差值即胜利差，若有中立玩家，把最高中立 VP 与该差值比较，中立更高或相等则中立获胜。`setupData.noGw` → `G.noGw` → `finishScenario` 走 `engine/scenario.ts#noGwVictory`；真实 `outbreakGreatWar` 入口（同盟领先、同盟总分平局、中立与胜利差额平分）由 `src/imperialElegy/noGwOutbreak.test.ts` 回归覆盖。

### 3.5 Historical Great War（`gwTutorial`）

p. 7。`engine/greatWar.ts#beginScenarioGw` 在 `setup` 构造 `G.gw`：

- `turn: 0`，`outbreakDone` / `nationalWillDone` 均为 `true`（印刷 setup 已含两步）；
- 印刷先手顺序 `["GE","RU","AU","FR","bonus","UK"]`，`bonusImpulses: ["OT"]`；
- 同盟：TE = FR/UK/RU，TA = GE/AU，中立 = OT（Italy 不在同盟列表）；
- 常驻事件 Machine Guns、Hydraulic Recoil；运河 Suez、Kiel；`ukBonusArmies: 2`（I Want You）；OT 获得 3 个 Jihad 标记；
- 三条特殊规则（`gwSpecial`）：AU 若在 GW 回合 0 未对 Serbia 发动陆战则失去 1 稳定度（`applyAuSerbiaClause`，`combat.ts` 记录回合 0 陆战，`resolveGwWinter` 检查）；UK 不得对含 GE 海军单位的 GE 本土港口两栖登陆（`blocksUkAmphibiousPort`）；OT 在 GW 回合 0 冬季步骤加入 Triple Alliance（`applyOttomanWinterJoin`）。

`firstTurn`/`lastTurn` 均为 7，`wtt: 4`。

### 3.6 Alternate GW 1–3（`altGw1` / `altGw2` / `altGw3`）

pp. 8–10。共同流程（p. 8）：

1. **Initial Control**：取得明列空间的控制；
2. **Build Points**：稳定度/工业从战役起始值开始，每点提升其一（`gwBuildPoint` 逐点打开，`spendBuildPoint`）；
3. **Taking Control of Uncontrolled Spaces**：`applyAltGwUncontrolledSpaces` 按 GW 顺序、英国每次 2 个、可追溯 LoC 作出确定性合法默认；**没有玩家选择待决**（已知简化）；
4. **Set Manpower**：由 `recomputeTracks` 按最终棋盘导出；
5. **Placing Units**：`placeAltGwInventory` 按首都/本土关键区有序填充，遵守港口容量 4、每空间 2 个 setup 陆军、每玩家每 submap 2 个海军、`landStackingLimit`/`PORT_NAVAL_LIMIT`；超出的印刷数量记入 `G.flags.altGwOverstacked`，不丢单位。**没有按席位私密写下初始位置的待决入口**，因此第 5 步不是印刷的秘密部署流程（已知简化）。

印刷数据写作 `altGw.control` / `allHomeSpaces` / `uncontrolledKeys` / `buildPoints` / `units`。British/Indian 与 Turkish/Arab 区分用 `units[].flags` 保留；统一但无席位的意大利以 `italianArmy` 放置，运行时写入 `italyUnified`，按 22.4 顺序落位（罗马/边境陆军、那不勒斯或皮埃蒙特舰队）。

- **Scenario 2 独立波兰**：`independentPoland: true`，`minorControl` 把 Poland/Western Ukraine/Belorussia 交给 Poland，`startingWars` 记录波兰与 AU 结盟并向 RU 开战；波兰后备军登记入 `G.nonPlayerBuildBox.poland.reserveArmies`（reduced）。
- **小国同盟**：印刷同盟写入 `allyMarkers`。
- **胜利**（p. 8）："the team that wins the GW wins the game, all other players lose." 由 `scenario.ts#altGwVictoryOnly` 与 `endGreatWar` 执行，不让中立玩家抢走胜利。
- **UK Rapid Deployment**：历史大战中发放后立即标记 `spent`；架空剧本保留。

## 4. 已知边界

1. **`Fiji`** 在 GW 教学的 UK 控制列表中，但地图上没有该空间且不新增离图标记；因此该控制标记无法表达在棋盘状态中，开局数据不包含它（其余九个空间已转录，例外记录于 `gwTutorial.ts` 的 `notes`）。
2. **"Mediterranean"** 在 GW 教学未指明西地中海或东地中海；当前裁定放入西地中海（Malta 所在海域，与战役开局一致）。未取得出版方澄清前保留此裁定与测试。
3. **位置秘密选择**：Alternate GW 第 5 步印刷为“秘密写下”，引擎不打开按席位保存的 setup 待决选择，也不提供保密部署流程，而以确定性默认值自动填充；这是产品层面的已知简化，不是完整热座规则流程。
4. **第 3 步“取得无人关键区”** 同样没有玩家待决入口，由引擎按规则作出确定性默认；数据中记录数量。
5. **普法战争第 4 回合 −1 卡标记** 记录在 `G.flags`，影响第 4 回合 FR 抽牌数，并与全局 `-1 card marker`（`G.powers.FR.cardMarkers -= 1`）并存。
6. **IMP 标记**（`impMarker:<space>`）只在 1870/1880 写入 `G.persistent`；战役用 `controlOverrides` 表达，不写 persistent 标记（`legacySaveDefaults.test.ts` 锁定迁移不播种一次性标记）。

## 5. 验证

- `src/imperialElegy/scenarioData.test.ts`：8 个剧本注册与定义完整、空间/卡牌 id 存在、可建立合法开局、回合窗口与 NG 抽取表、AU 目标牌堆编辑、Scenario 4 只改胜利条件、普法战争 6 步逐条断言与幂等、印刷停战、IMP 标记、建设点、GW 教学初始状态与三条特殊规则、三个 Alternate 的单位与标记、意大利统一状态、未知 id 回退到战役。
- `src/imperialElegy/noGwOutbreak.test.ts`：从启用 `noGw` 的剧本开局经真实 `outbreakGreatWar` 入口跑到 `gameOver`，覆盖同盟领先、同盟总分平局与中立并列胜利差额三种情况。
- `tools/ie-sim/scenarios.test.ts`：长程场景自对弈验证（该目录被默认 `jest.config.js` 的 `<rootDir>/tools/` 排除，需显式运行，命令见文件头）。非大战剧本（campaign / tutorial1850 / s1870 / s1880）播放到各自印刷结束回合并断言 `G.result` 与结束原因；`gwTutorial` 与 `altGw1–3` **只播放到第一个大战回合**（`gw.turn >= 1` 触发停止），断言大战已开局、规划/机动/冬季步骤均被访问且无拒绝，不保证完整大战打到结局。

热座 `Local()` 创建对局时硬编码 `setupData: undefined`，因此热座把剧本放进传给 Client 的游戏定义 `setup`（`components/local.tsx#hotseatGame`）；在线大厅走 `setupData`。测试用同样方式注入剧本。

## 6. 如何新增一个剧本

1. 在 `constant/scenarios/` 新建模块，导出 `ScenarioDef`；所有数量照抄印刷页，不要从相邻剧本推断。
2. 在 `ids.ts` 的 `SCENARIO_IDS` 加入 id（`ScenarioId` 由其派生），在 `index.ts` 的 `SCENARIOS` 注册。
3. 印刷的**新规则**（非数据）放入 `engine/scenario.ts` 的纯函数并在唯一调用点接入；涉及玩家选择的，在 `engine/scenarioSetup.ts` 加步骤并在 `moves.ts#openSetupDecisions` 排队。
4. 在 `scenarioData.test.ts` 增加断言（新剧本自动被 `test.each(SCENARIO_IDS)` 覆盖基础检查）；长程覆盖放在 `tools/ie-sim/scenarios.test.ts`（该目录默认被 Jest 排除，需显式运行；大战剧本只验证到第一个 GW 回合，如需要完整大战结局保证应另加可控长程用例）。
5. 更新本文件与 `RULES_COVERAGE.md`、`IMPLEMENTATION_STATUS.md`。
