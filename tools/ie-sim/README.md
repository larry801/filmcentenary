# Imperial Elegy — 种子自走棋

驱动真实引擎（无 mock）：种子化的 boardgame.io random 插件、阶段/回合流转、move 校验、`playerView` 脱敏，以及 `game.ts` 中的全部 move；所有席位由 `engine/bot.ts` 的规则 34 机器人操作。这里报告的问题属于引擎或规则实现，不是界面问题。

工具在 `tools/` 下，`yarn test` 会排除它，不拖慢常规测试。需显式运行：

```sh
npx jest --testPathPatterns "tools/ie-sim" \
  --testPathIgnorePatterns "/node_modules/" --runInBand

IE_SEEDS=IE-SIM-1,IE-SIM-2 npx jest --testPathPatterns "tools/ie-sim" \
  --testPathIgnorePatterns "/node_modules/" --runInBand
```

## 模式

| 选项 | 覆盖内容 |
| --- | --- |
| 默认 | 1850 战役，从 setup 到第 7 回合结束阶段 |
| `war` | 合法有限战争，跑 `wartime` 阶段（先手、预算、机动、战斗、胜利、停战） |
| `greatWar` | 在 move 内通过真实 `outbreakGreatWar` 进入大战，种子随机插件生效 |
| `aggressive` | 大战中主动接触/战斗/撤退与占领，而非空过 |
| `navy` | 舰队建造、航行、19.0 接触战与 19.1 拦截决策 |
| `amphibious` | 两支部队加护航在敌港旁，执行 19.10 登陆 |
| `chaos` | 待决事项随机作答而非总选第一项 |
| `IE_BATCH=N` | 对 N 个种子 × 全部模式做批量统计 |

## 测试套件

- `sweep.test.ts`：每种子跑战役 + 大战，默认门禁。
- `scenarios.test.ts`：每个印刷剧本（`IE_playbook.pdf` pp. 3–10）从自己的 setup 运行，是唯一覆盖七个非战役 setup 的套件。
- `fullGame.test.ts`：固定种子从战役第 1 回合打到真实大战爆发和 GW 回合 0–5，六席全由人类控制（无 `G.bots`），断言印刷里程碑且无被拒 move（约 35 秒）。
- `soloProgress.test.ts`：单人页面进度契约——五个种子完整对局逐个席位从自己的脱敏视图推进，加上页面实际接线的六个 `Local()` 客户端；每步对全状态做 draft/freeze，耗时数分钟（独立 CI job）。仅 fixture 的死席位检查留在 `src/…/soloProgress.test.ts`。
- `determinism.test.ts`：D 组协议门禁——一种子在真实 reducer 的每个采样步哈希一致，带负对照（约 2 分钟，独立 CI job）。
- `views.test.ts`：D 组真实对局——任何席位或观战者视图都不含其他席位的私有牌 ID，所有门禁与主状态一致，覆盖全部六种模式采样。
- `invariants.test.ts`：按种子 × 模式的 A/B/C/E 普查；A/B/E 以 `error` 门禁，C 报告 `warn` 直到普查将其提升。对照 `../../docs/imperial-elegy/invariants.baseline.json`，目录见 `../../docs/imperial-elegy/INVARIANTS.md`。
- `war.test.ts` / `navy.test.ts` / `amph.test.ts`：有限战争、舰队与 19.1–19.9 海战、19.10 两栖突击。
- `stress.test.ts`：较长的混合对局，一半种子随机待决选择。
- `cardCombo.test.ts` / `cardTriple.test.ts` / `cardComboSituations.test.ts`：所有有序事件对（约 6642）、有序三元组（种子抽样，`IE_TRIPLES`，默认 20000），以及各棋盘情境（行动、战时机动、战时同盟、大战）中的事件对，每张牌后检查不变量；情境套件覆盖四张 `warOnly` 响应牌。
- `deckBands.test.ts`：行动牌的年代带对照模块保存的牌堆位置（42 条，1870s–1900s，按印刷标题匹配）。
- `moduleCrossCheck.test.ts`：战役 setup 对照发行方 VASSAL 存档（591 个计数片）；真实表示差异维护为一张表并由第二个测试保持诚实。
- `saveMigration.test.ts`：逐个删除一个文档化可选字段（然后全部加容器记录）后继续对局；进度守卫断言每个剧本都推进。
- `exceptionHunt.test.ts`：广种子扫描，只断言无引擎异常，报告 `src/…` 内首个栈帧（`IE_HUNT`，默认 3）。
- `cardStates.test.ts`：每张行动牌对照十个极端棋盘（空手牌、无预备队、稳定度极值、被消灭的强国等）。
- `cardSweep.ts`：共享脚手架：`sides` 感知骰子、单份卡牌注入、结算循环、报告。
- `batch.test.ts`：N 种子 × 六模式聚合：完成率、结果原因、带复现种子的致命签名、未改动 move；打印报告，仅在崩溃、卡死或未完成时失败。

```sh
# tools/ 不在 jest 默认路径内
IE_BATCH=20 npx jest --testPathPatterns "tools/ie-sim/batch" \
  --testPathIgnorePatterns "/node_modules/" --runInBand
```

大批量可分片后合并：

```sh
mkdir -p /tmp/ie-batch
for i in 0 1 2 3; do
  IE_BATCH=50 IE_BATCH_SHARD=$i/4 IE_BATCH_DUMP=/tmp/ie-batch/shard-$i.json \
    npx jest --testPathPatterns "tools/ie-sim/batch" \
    --testPathIgnorePatterns "/node_modules/" --runInBand \
    > /tmp/ie-batch/log-$i.txt 2>&1 &
done
wait
node tools/ie-sim/batch-report.js /tmp/ie-batch/shard-*.json
```

`batch-report.js` 合并为一份报告，附加步数分布和致命签名占比，并在崩溃、卡死或未完成时非零退出。

## 检查内容

- **被拒 move**：按流程自身原因报告（如 `performGwManeuver` 的错误或 `INVALID_MOVE`）。
- **死锁**：同一拒绝决策在未改变状态上连续出现三次即报告并逃逸，对齐热座棋盘的兜底。
- **结构不变量**：每个动作后运行 `harness.ts#checkInvariants`——每张牌仅一个物理副本、单位恰在一个空间、稳定度/人力/工业不为负、待决选项非空，以及 `src/…/testing/invariants/` 的 A 组（计数器池、关键区重算、堆叠、要塞、CP 链、同盟上限、JSON 往返）。廉价检查每步执行，完整集合在阶段边界和每 25 步执行。
- **完成性**：对局必须到达结果，而不是步数上限。

自走棋发现的回归由 `src/imperialElegy/selfPlayRegression.test.ts` 锁定；当前已知问题与限制见 `../../docs/imperial-elegy/IMPLEMENTATION_STATUS.md`。
