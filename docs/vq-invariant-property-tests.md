# Virgin Queen：规则不变量与属性型模拟测试

`tools/vq-sim/` 下的规则不变量与生成式模拟测试：每条不变量对应 2024 Living Rules 条款，每个用例可用 seed 复现，失败给出收缩后的最短动作序列。

## 分层

| 层 | 文件 | 回答的问题 |
| --- | --- | --- |
| 规则不变量目录 | `invariants.ts` | 每一步后棋盘是否仍满足规则 |
| 生成式属性测试 | `properties.ts` + `property.test.ts` | 大量 seed/场景/座位数下是否始终满足 |
| 变异测试 | `invariantMutation.test.ts` | 每条不变量被破坏时是否真的报错 |
| 待决窗口一致性 | `pendingWindow.test.ts` | `pendingDecider` 列出的窗口是否真的阻塞操作 |

## 不变量分级与规则出处

`INVARIANTS` 每条带 `rule`（规则章节）与 `tier`：

- **A 级（硬失败）**：棋盘记账关系，违反即 bug。
- **B 级（规则审计）**：规则有规定但引擎状态表达更宽松处；每次仍跑，仅输出 `AUDIT ...`，不判失败（避免把有意简化当缺陷）。

| 不变量 id | 规则 | 级别 | 检查内容 |
|---|---|---|---|
| `cards.single-copy` / `cards.known` / `cards.hand-unique` | 6.2 | A | 实体牌只在 deck/discard/removed/futureDeck/homeSetAside/手牌/春季暗置区之一；卡号在牌表内 |
| `cards.home-aside` | 10.5 | A | 春季暗置区仅本势力 Home 卡 |
| `treasures.mix` / `treasures.values` / `treasures.vp-never-discarded` | 6.3 | A | 30 枚宝藏按印刷配比；1 VP 宝藏不进弃牌堆；面值合法 |
| `counters.cp` / `vp` / `ruler` / `markers.scm` | 5/11/25.2/2.4 | A | CP、VP 加成、统治者修正、SCM 标记为非负整数 |
| `influence.cap` | 24.5 | A | 每小国影响力 0–9 |
| `units.land` / `naval` / `naval-lost` | 5.3/5.4/17.3 | A | 陆地/海上/损失计数为非负整数 |
| `piracy.actions` | 16.4 | A | 每势力每回合海盗行动 ≤3 |
| `zones.space` / `zones.sea` | 2.1/2.5 | A | 地区/海域与地图定义一致 |
| `leaders.location` / `single-place` / `known` | 5.1 | A | 将领位置与棋盘一致且只出现一次 |
| `leaders.captured` | 14 | A | 被俘将领有合法俘获方 |
| `leaders.kind` | 5.1 | A | 纯陆军将领不在海上；纯海军将领不在内陆 |
| `naval.port` / `naval.inland-port` | 16.1/16.7 | A | 内陆地区/港（Antwerp、Rotterdam）无舰队 |
| `control.valid` / `religion.valid` | 2.2/2.3 | A | 控制者与宗教取值合法 |
| `siege.besieger` / `siege.clock` | 15/15.1 | A | 围城方为主要势力；围城起始冲动不晚于当前 |
| `siege.fortified` / `siege.garrison` | 15 | B | 围城只在设防地区；城内 ≤4（解围战可临时超限） |
| `diplomacy.wars` / `symmetry` | 9.4 | A | 战争对称、不重复、不对己宣战 |
| `diplomacy.allies` / `symmetry` / `war-and-ally` | 9.2 | A | 同盟对称、不重复、不与战争并存 |
| `diplomacy.minors` / `activated` | 24.2/23 | A | 小国只被一家结盟；激活主要势力有席位 |
| `piracy.zone` / `zone-cap` | 16.4 | A | 每海域每回合最多 2 家海盗且不重复 |
| `espionage.informant` / `assassination` | 19.2/19.3 | A | 同一目标一个情报员；刺杀每回合一次 |
| `patronage.once` | 22 | A | 同赞助类型本回合一次；待结算赞助人不重复 |
| `turn.year` / `impulse` / `passes` / `counters` | 7/11 | A | 年份在剧本区间；连续 pass 不超座位数；回合计数非负 |
| `vp.history` / `derivation` | 25.2/25.3 | A | VP 记录合法；总分等于各项之和 |
| `pending.owner` | 7 | A | 阻塞待决窗口的势力必须有控制席位 |
| `pending.battle-seat` | 15.1 | A | 战斗攻守双方都有控制席位（空要塞的防守方为地区控制者） |
| `victory.reason` / `power` / `seat` / `standard` / `domination` / `time-limit` / `automatic` | 25 | A | `gameover` 与规则 25 一致 |
| `force.land` / `naval` / `walloons` / `minor` | 17.1/17.2/17.3/24.3 | B | 棋子池不超印刷上限；瓦隆 ≤3；小国按 24.3 |
| `religion.core-presence` | 18.1 | B | 每宗教区至少保留一天主教格与一新教格 |
| `virgin-queen.cap` | 21.2 | B | 童贞女王 VP 不超上限 |

B 级中兵力上限偏差是有意的记账分离（地图、境外战争卡、损失堆、小国控制分账，规则按实体棋子计数）。

## 属性型模拟

`properties.ts` 对每个 seed 生成完整对局，每次操作后检查：

1. A 级不变量失败即失败；B 级输出 `AUDIT ...`。
2. 可序列化：`JSON.stringify → parse → stringify` 逐字相等（不得含 `Map`/`Set`/`Date`/`NaN`/`Infinity`）。
3. `playerView` 隐私：观战者与各座位视图中，他人手牌/宝藏/春季暗置区为空且只暴露数量；自己的手牌不被抹掉；deck/futureDeck/discard 内容为空只暴露数量；面向下宝藏池不暴露面值；隐藏牌号不出现在日志/待决标记等其他位置（`espionage.inspections` 合法获知的手牌不算泄漏）。
4. 可继续：提前停止（`steps` 远小于 `maxSteps` 且无 `gameover`）视为卡死失败；结束时 `gameover` 须满足规则 25。
5. 确定性：同 seed 产生相同动作轨迹与状态快照。

配置矩阵（每 seed 4 种）：

| label | 剧本 | 座位 | chaos | 步数预算 |
|---|---|---|---|---|
| `campaign-6` | campaign | 6 | 0（固定策略） | 500 |
| `campaign-4-chaos` | campaign | 4 | 0.5 | 350 |
| `tournament-2-chaos` | tournament | 2 | 0.5 | 350 |
| `tutorial-2` | tutorial | 2 | 0.35 | 300 |

检查分层：**cheap**（cards/treasures/counters/zones/leaders/naval/control/diplomacy/piracy/espionage/patronage/pending/victory）每步跑；**full**（turn 的 `vpBreakdown`、force 兵力池、religion 区域统计与严格 JSON 往返）在阶段切换与每 25 步跑一次（`PropertyConfig.fullEvery`）。每步另跑零分配 JSON 安全检查（NaN/Infinity、数组 `undefined`、Map/Set、class 实例、函数）。

## 失败复现与收缩

自对弈确定性（seeded RNG + 纯 reducer）：报告中的 `seed` + `maxSteps = step + 1` 可重放：

```ts
runSeededGame({seed: "VQ-PROP-1-c4x", numPlayers: 4, chaos: 0.5, maxSteps: 999});
```

`shrink.ts#shrinkTrace` 用 ddmin 删块法：把动作序列删块后用 `forced` 重放，违规仍出现才保留。`VQ_PROPERTY_SHRINK`：`off`（只报 seed/步号，CI 用）、`auto`（默认，每配置收缩第一条）、`always`（收缩全部）。

## 变异测试与豁免

`invariantMutation.test.ts` 在真实中局（6 人局第 2 回合、2 人局第 1 回合）注入 25 个规则破坏，逐条断言触发对应不变量 id（如牌同时进 deck 与手牌→`cards.single-copy`、面值 9 宝藏→`treasures.values`、单方面战争→`diplomacy.symmetry`、无席位 HRE 为战斗防守方→`pending.battle-seat`、西班牙舰船超池→`force.naval` 等），并以未变异状态 A 级零违反为基线。

B 级豁免：教学剧本 `TUTORIAL_POWER_CARDS` 不按实体池计数，`checkForcePools` 在 `scenario === "tutorial"` 返回空；`checkForcePools` 复用引擎 `landPoolLimit`/`navalPoolLimit`/`navalPoolUsed`（正规军/雇佣兵/骑兵共用实体棋子）；`checkReligion` 只在剧本实际使用的宗教区审计。

`pendingDecider` 只列出 `moveError` 真的会阻塞的窗口（不含冬季设置/春季 `onBegin` 结算的非阻塞窗口）；`pendingWindow.test.ts` 逐步断言 `pendingDecider` 与 `moveError` 一致（或由 `ctx.activePlayers` stage 承担）。

## 运行

```sh
# 不变量变异测试
npx jest --testPathPatterns "tools/vq-sim/invariantMutation" \
  --testPathIgnorePatterns "/node_modules/" --runInBand

# 待决窗口与 moveError 一致性
npx jest --testPathPatterns "tools/vq-sim/pendingWindow" \
  --testPathIgnorePatterns "/node_modules/" --runInBand

# 属性模拟（默认 1 seed、4 配置）
npx jest --testPathPatterns "tools/vq-sim/property" \
  --testPathIgnorePatterns "/node_modules/" --runInBand

# 更多 seed/更长 soak
VQ_PROPERTY_SEEDS=VQ-PROP-1,VQ-PROP-2 VQ_PROPERTY_STEPS=1500 \
  npx jest --testPathPatterns "tools/vq-sim/property" \
  --testPathIgnorePatterns "/node_modules/" --runInBand

# sweep
VQ_SEEDS=VQ-SIM-1 npx jest --testPathPatterns "tools/vq-sim/sweep" \
  --testPathIgnorePatterns "/node_modules/" --runInBand
```

`tools/` 被 `jest.config.js` 排除在 `yarn test` 外，以上均须显式指定 `--testPathPatterns`。规则编号来源为 `docs/VQ_RULES_EXTRACTION.md`，原文为 `VQ 2024 Living Rules Final Low-Res.pdf.txt`。
