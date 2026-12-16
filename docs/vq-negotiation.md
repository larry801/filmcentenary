# Virgin Queen 谈判桌（规则 9.1）

外交阶段的异步双边谈判系统，对应规则 9.1 的“私下协商 → 宣布 → 后手确认”。

## 范围与原则

- **约束条款**（`terms`，引擎校验并原子执行）：`peace`、`alliance`、`cards`/`treasures`/`mercenaries`（含方向与数量）、`yieldSpace`、`returnLeader`、`betrothal`、`navalLoan`。
- **非约束承诺**（`promises`，最多 4 条文本）：永不由引擎执行，不进公共日志，仅参与双方可见。
- 仅外交阶段开放，同一时间只允许一张双边谈判桌；未密封提议不预占资源，阶段结束自动失效。

## 代码结构

| 文件 | 职责 |
| --- | --- |
| `src/virginQueen/negotiation.ts` | 条款类型、合法性校验、候选列表与原子执行 |
| `src/virginQueen/negotiationMoves.ts` | `proposeDeal`、`respondDeal`、`counterDeal`、`withdrawDeal` |
| `src/virginQueen/game.ts` | `dealOffer`/`dealResponse` 临时 stage、阶段清理与 `playerView` 裁剪 |
| `src/virginQueen/components/board/panels/NegotiationPanel.tsx` | 外交面板顶部的谈判桌 UI（提议/回应/还价/历史） |
| `src/virginQueen/negotiation*.test.*`、`nonPlayerMajorDiplomacy.test.ts` | 引擎、stage、UI 与无席位强国测试 |

## 状态机与宣布顺序

- `proposeDeal` 将双方分别置入 `dealOffer` / `dealResponse` stage（各 1 步），回应方可立即操作。
- `respondDeal(accept)` 在服务端重校验并原子执行，写入 `history` 并清 stage；`reject` 仅清提议不记公共日志；`counterDeal` 反转方向并重置双方步数；`withdrawDeal` 由原提议方撤回。
- 宣布顺序：无论谁先提议，密封后的 `history` 均按 Impulse Order 记为 `proposer=靠前方`、`confirmer=靠后方`。

## 校验与原子执行

`validateNegotiation` 由 UI 与引擎共用（UI 对他人手牌/宝藏以 `handCounts`/`treasureCounts` 近似校验，服务端 `respondDeal` 用完整状态重校验，失败返回 `INVALID_MOVE`）：

- 基本：双方不同且均有玩家席位、至少一条约束条款、仅涉及双方。
- 议和/同盟：按 9.2/9.5 校验交战、西英禁议和、西新教禁同盟、西英宣战费 ≤3 禁同盟、法西/法新教互斥与天主教联盟禁约。
- 赠与：牌/宝藏每回合单向 ≤2，雇佣兵单向 ≤4（奥斯曼不可给，奥斯曼/HRE 不可收，HRE 可用市场轨道，接收方须有可用首都与兵力池空位）。
- 让渡/将领/订婚/借调：让渡限 9.1(a)–(d)；归还限 `captured` 陆军将领；订婚校验可用/非同家族/非交战（或同交易议和）/玛丽未囚；借调须同交易含同盟、每回合单向且港口与纯海域路径合法。

`executeNegotiation` 先对 `G` 做快照，按固定顺序执行：**议和 → 结盟 → 订婚 → 赠牌/宝藏/雇佣兵 → 海军借调 → 让渡地区 → 归还将领**；任一失败则整体回滚。公共日志仅公布约束条款与赠牌/宝藏数量，不公布具体牌面或面值。

## 隐私边界与无席位强国

- 全部谈判 move 均 `client: false` 且 `redact: true`（非行动方日志 `args` 为 `null`）；`playerView` 对非参与方将 `negotiation.offer` 置空并清空 `history[].promises`。
- 2–5 人局未激活的奥斯曼/HRE 无玩家席位（`ownerOf === undefined`）：不出现在谈判对象列表，引擎与外交按钮对除宣战外的操作均返回 `noPlayer` / `INVALID_MOVE`；宣战激活并被接管后恢复正常外交。

## 已知限制

- 仅支持单张双边谈判桌，无多边条件协议、宣布队列或计时器。
- 与 HRE 联姻仍走 `proposeBetroth`；已结盟后的单独借调按钮保留作历史兼容。
- 接收雇佣兵默认入首个合法首都，未开放多首都手动分配；非约束承诺不做语义解析。

## 验证

```sh
./node_modules/.bin/jest src/virginQueen/negotiation.test.ts \
  src/virginQueen/negotiationStage.test.ts \
  src/virginQueen/negotiationUi.test.tsx \
  src/virginQueen/nonPlayerMajorDiplomacy.test.ts --runInBand
```
