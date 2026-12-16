# Virgin Queen 规则不变量与属性模拟

`tools/vq-sim/` 下的规则不变量、变异测试与生成式自对弈套件：每条不变量映射 2024 Living Rules（编号见 `docs/VQ_RULES_EXTRACTION.md`），可用 seed 复现并收缩最短失败序列。

## 套件分层

| 文件 | 职责 |
| --- | --- |
| `invariants.ts` | `INVARIANTS` 目录：A 级硬失败（记账 bug）、B 级仅输出 `AUDIT`（有意简化/分账） |
| `properties.ts` + `property.test.ts` | 多场景/人数/chaos 矩阵生成式属性模拟 |
| `invariantMutation.test.ts` | 在真实中局注入 25 项规则破坏，验证对应不变量 id 触发 |
| `pendingWindow.test.ts` | 断言 `pendingDecider` 与 `moveError` / `ctx.activePlayers` 阻塞一致 |
| `shrink.ts` | ddmin 删块收缩失败动作序列（`VQ_PROPERTY_SHRINK=off|auto|always`） |

## 不变量目录

| 不变量 id | 规则 | 级 | 检查内容 |
| --- | --- | --- | --- |
| `cards.single-copy` / `known` / `hand-unique` / `home-aside` | 6.2/10.5 | A | 实体牌唯一归属且卡号合法；春季暗置区仅本国 Home 牌 |
| `treasures.mix` / `values` / `vp-never-discarded` | 6.3 | A | 30 枚配比与面值合法；1 VP 宝藏不进弃牌堆 |
| `counters.cp` / `vp` / `ruler` / `markers.scm` | 5/11/25.2/2.4 | A | CP、VP 加成、统治者修正、SCM 为非负整数 |
| `influence.cap` / `units.land` / `naval` / `naval-lost` | 24.5/5.3/17.3 | A | 小国影响力 0–9；兵力与损失计数非负整数 |
| `zones.space` / `sea` / `control.valid` / `religion.valid` | 2.1–2.5 | A | 地区、海域、控制者与宗教取值合法 |
| `leaders.location` / `single-place` / `known` / `captured` / `kind` | 5.1/14 | A | 将领位置唯一合法；被俘有合法俘获方；纯陆/海将领不越界 |
| `naval.port` / `inland-port` | 16.1/16.7 | A | 内陆地区及内河港（Antwerp/Rotterdam）无舰队 |
| `siege.besieger` / `clock` | 15/15.1 | A | 围城方为主要势力；围城起始不晚于当前冲动 |
| `diplomacy.wars` / `allies` / `symmetry` / `war-and-ally` / `minors` / `activated` | 9.2/9.4/23/24.2 | A | 战争/同盟对称互斥；小国单一盟友；激活主要势力有席位 |
| `piracy.actions` / `zone` / `zone-cap` | 16.4 | A | 每势力 ≤3 次、每海域 ≤2 家海盗且不重复 |
| `espionage.informant` / `assassination` / `patronage.once` | 19/22 | A | 单目标单密探；刺杀/同类型赞助每回合一次 |
| `turn.year` / `impulse` / `passes` / `counters` / `vp.history` / `derivation` | 7/11/25 | A | 回合/年份/pass 合法；VP 总分等于各项之和 |
| `pending.owner` / `battle-seat` | 7/15.1 | A | 阻塞待决窗口与战斗双方均有控制席位 |
| `victory.*` | 25 | A | `gameover` 原因/势力/席位符合规则 25 |
| `siege.fortified` / `garrison` | 15 | B | 围城仅设防地区、城内 ≤4（解围可临时超限） |
| `force.land` / `naval` / `walloons` / `minor` | 17/24.3 | B | 兵力池上限（教学豁免；记账分账处仅审计） |
| `religion.core-presence` / `virgin-queen.cap` | 18.1/21.2 | B | 宗教核心存在（仅审计剧本启用区）；童贞女王 VP ≤5 |

## 属性模拟与收缩

`properties.ts` 按 4 组配置运行（`campaign-6` chaos 0 / 500 步、`campaign-4-chaos` 0.5 / 350 步、`tournament-2-chaos` 0.5 / 350 步、`tutorial-2` 0.35 / 300 步），验证：

1. **不变量分层**：`cheap` 组与零分配 JSON 安全检查每步运行；`full` 组（`vpBreakdown`、兵力池、宗教统计、严格 `JSON.stringify` 往返）在阶段切换与每 25 步运行。
2. **隐私与确定性**：`playerView` 对观战者与各席位隐藏他人手牌/宝藏/暗置区与牌堆内容（合法谍报查看除外）；无早停卡死；同 seed 确定性重放。

复现直接传报告中的 `seed` 与 `maxSteps = step + 1` 调用 `runSeededGame`；CI 设 `VQ_PROPERTY_SHRINK=off`，本地默认 `auto` 自动收缩每配置首条失败。

## 运行

`tools/` 被 `jest.config.js` 排除在 `yarn test` 外，须显式指定 `--testPathPatterns`（详见 `tools/vq-sim/README.md`）：

```sh
npx jest --testPathPatterns "tools/vq-sim/(invariantMutation|pendingWindow)" --testPathIgnorePatterns "/node_modules/" --runInBand
VQ_PROPERTY_SEEDS=VQ-PROP-1,VQ-PROP-2 VQ_PROPERTY_STEPS=1500 npx jest --testPathPatterns "tools/vq-sim/property" --testPathIgnorePatterns "/node_modules/" --runInBand
```
