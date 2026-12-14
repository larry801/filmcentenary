# Virgin Queen 种子自对弈工具

使用**真实引擎**（无 mock）：seed 的 boardgame.io 随机插件、阶段/回合流转、move 校验、`playerView` 裁剪与 `game.ts` 全部 move。每个席位由 `decision.ts` 策略行动，决策枚举与热座棋盘相同（`game.ts#choiceStages`、`components/board/PendingPanels/`、地图高亮的 `legalTargets`、行动阶段的 `passBlockReasons`）。`tools/` 不在 `yarn test` 路径中（`jest.config.js` 排除），须显式运行。

```sh
npx jest --testPathPatterns "tools/vq-sim" \
  --testPathIgnorePatterns "/node_modules/" --runInBand

VQ_SEEDS=VQ-SIM-1,VQ-SIM-2 npx jest --testPathPatterns "tools/vq-sim" \
  --testPathIgnorePatterns "/node_modules/" --runInBand
```

## 选项

| 选项 | 作用 |
| --- | --- |
| `scenario` | `campaign`（默认）、`tournament` 或 `tutorial` |
| `numPlayers` | 2–6（由场景决定合法值） |
| `chaos` | `0` 取首个合法选择；`0.5` 半随机探索固定策略到不了的分支 |
| `maxSteps` | 动作硬上限（默认 40000） |
| `stopAfterTurn` | 指定规则回合结束后停止 |
| `onState` | 每次动作后回调；属性套件用它每步跑规则目录 |

## 不变量与属性模拟

| 文件 | 作用 |
| --- | --- |
| `invariants.ts` | 带规则引用的 `INVARIANTS` 目录：A 级硬失败、B 级规则审计 |
| `properties.ts` | 生成式运行器：每步 cheap 层、定期 full 层不变量、JSON 安全检查、`playerView` 隐私、规则 25 结果、确定性 |
| `shrink.ts` | 失败动作序列的 ddmin 收缩（`VQ_PROPERTY_SHRINK=off|auto|always`） |
| `property.test.ts` | 场景/人数/chaos 矩阵属性套件（`VQ_PROPERTY_SEEDS`、`VQ_PROPERTY_STEPS`、`VQ_PROPERTY_SHRINK`） |
| `invariantMutation.test.ts` | 在中局状态逐条注入规则破坏并断言检查器报错 |
| `sweep.test.ts` | 引擎是否接受棋盘操作的扫描 |
| `pendingWindow.test.ts` | `pendingDecider` 与 `moveError` 一致性 |

```sh
npx jest --testPathPatterns "tools/vq-sim/invariantMutation" \
  --testPathIgnorePatterns "/node_modules/" --runInBand

VQ_PROPERTY_SEEDS=VQ-PROP-1,VQ-PROP-2 npx jest \
  --testPathPatterns "tools/vq-sim/property" \
  --testPathIgnorePatterns "/node_modules/" --runInBand
```

设计、完整不变量表与规则映射见 `docs/vq-invariant-property-tests.md`。

## 检查内容

- **被拒动作**：引擎拒绝的决策连同 boardgame.io 错误与完整阶段/回合/待决上下文一起报告。
- **死锁**：同一被拒决策连续三次视为卡死。
- **结构不变量**：每步后检查实体牌唯一、将领位置一致、计数非负/整数、战斗记账合理。
- **完成性**：对局须有结果而非触及步数上限。
- **规则不变量**：A 级违规即失败；`playerView` 不泄漏隐藏牌；结果满足规则 25；同 seed 可复现。
