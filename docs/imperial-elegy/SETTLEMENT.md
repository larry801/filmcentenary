# 结算与纠错模型

**定位**：本文回答一个设计取舍——复杂卡牌驱动兵棋（帝国挽歌）的规则细节，应该让玩家完全自行结算，
还是让引擎全自动、玩家只做修正。结论是**分层，不是二选一**。

**范围**：单人（一名人类对五个 Rule 34 bot）。hotseat 与线上多桌的修正权限另议，见 §5。

## 1. 结论

1. **引擎是唯一权威**，默认全自动：骰子、CRT、卡牌事件、阶段顺序、补给与轨道重算都由代码完成。
2. **打印规则明确给出选择时**，引擎挂起 `PendingDecision`，由玩家作答——这已经就是“半自动”。
3. **规则含糊、只有 playbook 数据、或尚未被 playtest 覆盖时**，引擎给一个可辨识的默认值，
   并允许玩家覆盖；覆盖必须留痕、可导出、可反哺测试。
4. **不提供任意 state 编辑器，不关闭引擎**。修正的对象是“一条结算”，不是整个世界状态。

一句话：**自动跑、必要处提问、拿不准可改、改完留证。**

## 2. 现状：三层已经存在

这不是一套待建的新架构。IE 目前同时具备以下三层，本文只是把它们命名、划界并给出演进路线。

| 层 | 机制 | 代码入口 | 边界 |
| --- | --- | --- | --- |
| 引擎层 | 合法性校验 + 确定性结算 | `src/…/moves.ts`、`src/…/engine/`（`combat.ts`、`effects.ts`、`crisisTable.ts` 等） | 每次 move 自校验，非法返回 `INVALID_MOVE` |
| 决策层 | 规则要求选择时挂起 | `src/…/engine/pending.ts`（`openDecision` / `resolvePending`）、`G.pending` / `pendingStack` | 只问打印规则真正给出的选择 |
| 修正层 | 物理桌实际结果回填 | `src/…/engine/tabletop.ts`、`moves.ts#tabletop*`、`components/TabletopPanel.tsx` | host-only；只改 state，不触发规则副作用 |

修正层的关键约束（`engine/tabletop.ts` 头部有完整说明）：

- 每次写入追加 `tabletopAdjusted` 公共日志，带 scope / target / field / before / after；
- 派生量保持派生：控制变化经 `recomputeTracks` 重算 key 与 manpower，海军变化刷新 power projection；
- **不触发规则副作用**：修正一次移除不会扣 GW 稳定度，修正一次放置不会从盒子里消耗 counter；
- 拒绝条件：不在修正模式、不是 host、是 bot 座位、对局已结束、或正有一场战斗占用棋盘；
- 隐藏信息不碰：卡牌修正只在 host 自己的手牌与公共牌堆之间移动，身份由 `engine/privacy.ts` 屏蔽。

**solo 已经支持**：solo 设置页的“桌游修正”开关会让人类座成为 `G.tabletopHost`，
所以五个 bot 行动时玩家仍能修正（`IMPLEMENTATION_STATUS.md` 2026-12-11 条目）。

## 3. 三类规则

按“引擎能否可靠地自行判定”划分，而不是按规则章节划分。

### A. 可判定 → 引擎自动，不弹窗

骰子、CRT、DRM 求和、阶段推进、牌堆洗切、轨道重算等。玩家不需要看到过程。

### B. 打印明确给出选择 → 必弹 `PendingDecision`

例如损失分配、撤退目的地、支援选择、条约选项、战斗卡窗口、拍卖出价、开战目标。
这些是玩家在实体桌上本来就要做的决定，引擎不能替他们做。

### C. 含糊 / playbook-only / 待 playtest → 自动默认 + 标记 + 可覆盖

这是本模型的重点。当前这类规则被标记为 **Automatic fallback**（见 `RULES_COVERAGE.md` 的
状态标签与 `IMPLEMENTATION_STATUS.md#status-key`），意思是“规则期望选择，但引擎确定性地取了
一个默认值”。问题不在于取默认值——问题在于这个默认值目前只写在文档里，**牌桌上的玩家看不见，
也因此无法纠正**。

代表例子（只列位置，不复制整张表）：

- Crisis Table 的 conference / respondent 边界（23.x；`IMPLEMENTATION_STATUS.md` “Crisis table”）；
- 大战爆发（GW）的选择 25.5 / 25.6 / 25.7（`SCENARIOS.md` “仍然存在”）；
- 1870 法普赔款的部分步骤（`docs/qa/ie-solo-au-1870-2026-11-23/`）；
- 32.4 中立非玩家宣战缺失（`docs/qa/ie-full-game-2026-11-23/REPORT.md`）；
- 16.2 条约受益人排除任意中立小国（`README.md` “Known implementation boundaries”）。

C 类规则的目标不是“永远可改”，而是“在引擎拿不准时，把判断权交回玩家，并把判断留下”。

## 4. 修正模型

### 4.1 最小单位是一条结算

不要把修正理解成“编辑游戏状态”。一次修正记录的是：

> 规则 X 的一次结算，引擎给出 `engineValue`，玩家改为 `playerValue`。

这样一条记录才能被聚合、被检索、被变成回归用例。若只记录 `field: before → after`，
就退化成现有的 tabletop 修正，无法回答“哪条规则老是被改”。

### 4.2 记录字段

建议的 `settlementAdjusted` 日志载荷：

| 字段 | 含义 |
| --- | --- |
| `rule` | 规则号或规则标识（如 `"25.5"`、`"crisis-23.3"`、`"1870-concession"`） |
| `kind` | 结算类别：`combat` / `crisis` / `treaty` / `outbreak` / `setup` / `other` |
| `engineValue` | 引擎原判定（结构化，不只是一句文案） |
| `playerValue` | 玩家采纳的判定 |
| `target` | 受影响的 space / unit / power / card |
| `sourceLog` | 关联的日志条目或结算 id，便于回看上下文 |
| `reason` | 可选，玩家填写的理由 |
| `mode` | `solo`（本期唯一启用） |
| `turn` / `phase` | 发生位置 |

### 4.3 约束

- **只追加**：不改写已有日志，不提供“撤回一条修正”——需要改就再追加一条。
- **派生量重算**：沿用 `recomputeTracks` / `refreshPowerProjection`，不手改派生数。
- **不触发规则副作用**：与 `tabletop.ts` 一致，纠错只落结果，不重新跑整条规则链。
- **隐私不变**：涉及手牌/目标的记录继续走 `engine/privacy.ts` 的遮蔽。
- **与 `tabletopAdjusted` 并存**：`tabletopAdjusted` 记录 state 字段的前后值，
  `settlementAdjusted` 记录结算判定的前后值；P2 可复用同一条日志通道，
  只增加新的 key，不推翻现有实现。

## 5. 权限边界（solo 优先）

| 模式 | 本期 | 理由 |
| --- | --- | --- |
| 单人打 bot | **启用** | 人类座天然是 `G.tabletopHost`；这是发现规则分歧最快的场景 |
| 本地 hotseat | 暂不启用 | 需要一个明确的“桌面主持人”角色，否则任一玩家都能改别人的结算 |
| 线上多桌 | 暂不启用结算纠错 | 只保留现有 host 的 state 修正；跨玩家纠错的信任与审计成本高 |

先做 solo 不是因为多人不重要，而是因为 solo 能用最低成本产出“哪条规则最常被改”的数据；
有了数据，再决定多人场景要不要开放、开放给谁。

## 6. 路线图

### P0 — 本文档（本次）

交付：`SETTLEMENT.md` 与三处索引。
验收：文档内引用的文件、函数、小节存在；与 `RULES_COVERAGE.md` / `IMPLEMENTATION_STATUS.md`
当前 fallback 记录一致。

### P1 — 可见性：让玩家看见“这是引擎默认”（2026-12-11 已交付）

交付：C 类结算的结果弹窗或日志里标注“引擎默认：…”，并链到对应规则号。
不改结算逻辑，只增加显示。

实现：新增 `engineDefault` 日志键，写入 Crisis 表默认值（23.5 随机阵营、第二步会议无应战国、
印刷应战国默认值、23.4 首位反对玩家、统一意大利、巴尔干重掷兜底、强制重掷、兜底行）、
意大利表 22.1 自动 −2 DRM（结果弹窗里也有提示）、1870 赔款受影响部队的选定，以及
无人操作的 25.5 目标补抽、25.6 轨道提升、25.7 默认同盟顺序。
验收：至少 Crisis、Outbreak、1870 赔款三处可见标记；现有测试不回归。

### P2 — solo 结算纠错

交付：新增“纠正本次结算”入口（与 `TabletopPanel` 并列），写入 `settlementAdjusted`，
带 §4.2 字段。
验收：改一条战斗或危机结算后，派生轨道正确、日志有前后值、无规则副作用；bot 座位不可用。

### P3 — 局末汇总

交付：一局结束或菜单中导出 Markdown / JSON 摘要，按 `rule` 聚合次数与前后值。
验收：一次 solo 对局能直接生成可粘贴进 `docs/qa/` 的报告草稿。

### P4 — 反哺自动化

交付：高频修正编码进引擎并补回归测试；同步缩减 `RULES_COVERAGE.md` 的 Automatic fallback 清单。
验收：每轮 playtest 后清单只减不增（或新增项有明确理由）。

## 7. 非目标

- 不做“关闭引擎、全部手工结算”的模式。
- 不做任意 state 编辑器（`debugMove` 刻意不注册进 `ALL_MOVES`）。
- 不做线上非 host 的结算纠错。
- 不在 P0 阶段先建一套大而全的手工结算框架——先用一轮真实对局证明需求。

## 8. 维护

- 三类规则（A/B/C）的划分以 `RULES_COVERAGE.md` 为准；本文不复制规则表。
- 状态标签与 fallback 清单以 `IMPLEMENTATION_STATUS.md` 为准。
- 相关代码入口：`src/…/engine/tabletop.ts`、`src/…/engine/pending.ts`、
  `src/…/moves.ts#tabletop*`、`src/…/components/TabletopPanel.tsx`、`src/…/engine/undo.ts`。
