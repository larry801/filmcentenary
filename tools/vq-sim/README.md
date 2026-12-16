# Virgin Queen 种子自对弈与属性模拟

使用真实引擎（无 mock），经 `decision.ts` 模拟棋盘合法操作，检查被拒动作、连续三次同错误死锁、结构/规则不变量、完成性、隐私与确定性。`tools/` 不在 `yarn test` 默认路径中，须显式指定 `--testPathPatterns`。

## 常用命令

```sh
# 全部自对弈与不变量套件
npx jest --testPathPatterns "tools/vq-sim" --testPathIgnorePatterns "/node_modules/" --runInBand

# 仅变异测试与待决窗口一致性
npx jest --testPathPatterns "tools/vq-sim/(invariantMutation|pendingWindow)" --testPathIgnorePatterns "/node_modules/" --runInBand

# 自定义 seed / 步数运行属性模拟或 sweep
VQ_PROPERTY_SEEDS=VQ-PROP-1,VQ-PROP-2 VQ_PROPERTY_STEPS=1500 npx jest --testPathPatterns "tools/vq-sim/property" --testPathIgnorePatterns "/node_modules/" --runInBand
VQ_SEEDS=VQ-SIM-1,VQ-SIM-2 npx jest --testPathPatterns "tools/vq-sim/sweep" --testPathIgnorePatterns "/node_modules/" --runInBand
```

## 运行器选项（`runSeededGame`）

| 选项 | 说明 |
| --- | --- |
| `scenario` | `campaign`（默认）、`tournament` 或 `tutorial` |
| `numPlayers` | 2–6（受场景合法值约束） |
| `chaos` | `0` 固定取首合法项；`0.5` 半随机探索分支 |
| `maxSteps` / `stopAfterTurn` | 动作上限（默认 40000）/ 指定规则回合后停止 |
| `onState` | 每步动作后回调（属性套件用于跑规则目录） |

不变量目录、属性矩阵、变异测试与 `VQ_PROPERTY_SHRINK` 收缩说明见 `docs/vq-invariant-property-tests.md`。
