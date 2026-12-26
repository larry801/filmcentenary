# Virgin Queen 规则不变量与属性模拟

`tools/vq-sim/` 下的规则不变量、变异测试与生成式自对弈套件：每条不变量映射 2024 Living Rules（编号见 `docs/VQ_RULES_EXTRACTION.md`），可用 seed 复现并收缩最短失败序列；`tools/` 被 `jest.config.js` 排除在 `yarn test` 外，须显式指定 `--testPathPatterns`（详见 `tools/vq-sim/README.md`）。

## 套件分层

| 文件 | 职责 |
| --- | --- |
| `invariants.ts` | `INVARIANTS` 目录：A 级硬失败（记账 bug）、B 级仅输出 `AUDIT`（有意简化/分账） |
| `properties.ts` + `property.test.ts` | 多场景/人数/chaos 矩阵生成式属性模拟 |
| `invariantMutation.test.ts` | 在真实中局注入 25 项规则破坏，验证对应不变量 id 触发 |
| `pendingWindow.test.ts` | 断言 `pendingDecider` 与 `moveError` / `ctx.activePlayers` 阻塞一致 |
| `shrink.ts` | ddmin 删块收缩失败动作序列（`VQ_PROPERTY_SHRINK=off\|auto\|always`） |

## 不变量目录

| 级 | 不变量 id 与规则 | 检查内容 |
| --- | --- | --- |
| A | `cards.single-copy`/`known`/`hand-unique`/`home-aside`（6.2/10.5）、`treasures.mix`/`values`（6.3）、`counters.cp`/`vp`/`ruler`/`markers.scm`（5/11/25.2/2.4）、`zones.space`/`sea`/`control.valid`/`religion.valid`（2.1–2.5）、`leaders.location`/`single-place`/`known`/`captured`/`kind`（5.1/14） | 牌/宝藏/计数/地区/将领的归属与取值合法 |
| A | `influence.cap`/`units.land`/`naval`/`naval-lost`（24.5/5.3/17.3）、`naval.port`/`inland-port`（16.1/16.7）、`siege.besieger`/`clock`（15/15.1）、`diplomacy.wars`/`allies`/`symmetry`/`war-and-ally`/`minors`/`activated`（9.2/9.4/23/24.2）、`piracy.actions`/`zone`/`zone-cap`（16.4）、`espionage.informant`/`assassination`/`patronage.once`（19/22）、`turn.year`/`impulse`/`passes`/`counters`/`vp.history`/`derivation`（7/11/25）、`pending.owner`/`battle-seat`（7/15.1；攻方须有席位，守方无席位时必须是控区势力且其步骤自动结算）、`victory.*`（25，`gameover` 原因/势力/席位） | 影响力/兵力/港口/围城/外交/海盗/谍报/回合/待决/胜负合法 |
| B | `siege.fortified`/`garrison`（15）、`force.land`/`naval`/`walloons`/`minor`（17/24.3）、`religion.core-presence`/`virgin-queen.cap`（18.1/21.2） | 仅审计：围城/兵力池上限（教学豁免）/宗教核心存在 |

## 属性模拟与收缩

- 4 组配置：`campaign-6` chaos 0 / 500 步、`campaign-4-chaos` 0.5 / 350 步、`tournament-2-chaos` 0.5 / 350 步、`tutorial-2` 0.35 / 300 步。
- 不变量分层：`cheap` 组与零分配 JSON 安全检查每步运行；`full` 组（`vpBreakdown`、兵力池、宗教统计、严格 `JSON.stringify` 往返）在阶段切换与每 25 步运行。
- 隐私与确定性：`playerView` 对观战者与各席位隐藏他人手牌/宝藏/暗置区与牌堆内容（合法谍报查看除外）；无早停卡死；同 seed 确定性重放。
- 复现传报告中的 `seed` 与 `maxSteps = step + 1` 调 `runSeededGame`；CI 设 `VQ_PROPERTY_SHRINK=off`，本地默认 `auto` 收缩每配置首条失败。

## 运行

```sh
npx jest --testPathPatterns "tools/vq-sim/(invariantMutation|pendingWindow)" --testPathIgnorePatterns "/node_modules/" --runInBand
VQ_PROPERTY_SEEDS=VQ-PROP-1,VQ-PROP-2 VQ_PROPERTY_STEPS=1500 npx jest --testPathPatterns "tools/vq-sim/property" --testPathIgnorePatterns "/node_modules/" --runInBand
```
