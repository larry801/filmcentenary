# 不变量目录

范围：`A`（结构守恒）、`B`（印刷规则状态）与 `E`（终局）已实现并作为门禁；`C`（状态转移）实现了子集，除 `C11` 为 `warn` 外均为 `error`；`D`（协议）包含确定性、验证器一致性、视图隐私、视图可玩性与随机调用扫描。

**范围例外**：线上桌面修正模式（`G.tabletop`、仅主持人可用的 `tabletop*` moves）允许记录印刷规则不产生的状态；本目录只描述引擎驱动的对局。

## 命令

```sh
# 门禁：6 模式 × 3 种子 = 18 轮，19200 步（CI 约 10 分钟）
# 本地缩短：IE_MODES=campaign,war IE_SEEDS=IE-SIM-1
npx jest --testPathPatterns "tools/ie-sim/invariants" \
  --testPathIgnorePatterns "/node_modules/" --runInBand

# D 确定性门禁
npx jest --testPathPatterns "tools/ie-sim/determinism" \
  --testPathIgnorePatterns "/node_modules/" --runInBand
```

## 布局

| 路径 | 作用 |
| --- | --- |
| `src/imperialElegy/testing/invariants/types.ts` | `Violation`、`Invariant`、级别与严重度 |
| `src/imperialElegy/testing/invariants/structural.ts` | `A01`–`A16` |
| `src/imperialElegy/testing/invariants/printed.ts` | `B` 组 |
| `src/imperialElegy/testing/invariants/transition.ts` | `C` 组与 `E` 组 |
| `src/imperialElegy/testing/invariants/index.ts` | 注册表、`checkAll`、报告格式 |
| `src/imperialElegy/testing/hash.ts` | 稳定序列化与 FNV-1a 状态哈希 |
| `src/imperialElegy/invariants.test.ts` | 每条约束的正/反例，随 `yarn test` 运行 |
| `tools/ie-sim/invariants.test.ts` | 按种子×模式普查、基线棘轮、warn 报告 |
| `tools/ie-sim/determinism.test.ts` | `D` 确定性门禁：同种子两次运行哈希一致 |
| `tools/ie-sim/views.test.ts` | `D02`/`D03`：裁剪视图不泄露私牌，门控与主状态一致 |
| `src/imperialElegy/engineDeterminism.test.ts` | `D04`：扫描 reducer 可达模块中的环境随机数与时钟读取 |
| `src/imperialElegy/validatorAgreement.test.ts` | `D01`：卡牌与阶段门控和对应 move 一致 |
| `tools/ie-sim/harness.ts` | 每个动作后跑 cheap 集，阶段边界和每 25 步跑 full 集 |
| `docs/imperial-elegy/invariants.baseline.json` | 记录并分类的已知破例 |

检查代码在 `src/` 下，使 `yarn test` 运行逐条用例；`game.ts` 不引用 `testing/`，打包时可被摇树移除。

## 级别与严重度

- **cheap**：单状态检查，不克隆；每个派发动作后运行。
- **full**：额外做棋盘重算（`A07`）与整状态遍历（`A16`）；阶段边界与每 25 步运行。
- **error**：失败即门禁失败（印刷规则下不可能出现）；**warn**：只报告不拦截（瞬时合法状态或已知子集检查）。

## A — 结构守恒

每个动作后、所有阶段均成立。

| id | 规则 | 级别 | 严重度 | 断言 |
| --- | --- | --- | --- | --- |
| A01 | 9.x / 10.x | cheap | error | 一张牌最多属于牌堆、弃牌堆、移除区、`delayedCards`、手牌、`cpChain`、工业牌、GW 牌之一；`homeCards` 是永久池而非区域（10.4） |
| A02 | 9.x | cheap | error | 任何区域无重复条目；`pending` / `pendingStack` id 唯一 |
| A03 | 5.x | cheap | error | `G.units` 与每个 `space.units` 双向一致；后备军计数片不在棋盘上；单位不同时位于两个空间 |
| A04 | 5.1 / 5.3 / 5.4 | cheap | error | 步数为 1 或 2；精锐恰为 1 步；`naval` 与兵种一致；中队/无畏舰位于海军框或港口（陆军可位于海军框，12.3/19.10） |
| A05 | 4.2 | full | error | 强国持有的某种计数片不超过其牌池（含海军上限；EF 与精锐殖民 EF 共用一池） |
| A06 | 7.1 / 7.2 / 7.4 / 3.7 | cheap | error | 稳定度 0..6，人力/次级人力 ≥0，工业 ≥0，关键区 ≥0，`wtt` 0..`worldTensionMax`，`cpRemaining` ≥0 |
| A07 | 4.7 / 7.2 | full | error | 战役回合开始时领土/殖民/阿拉伯关键区数与 `recomputeTracks` 一致 |
| A08 | 5.5 / 19.9 | cheap | warn | 陆军不超过堆叠上限（主地图 3、子地图 2、奥斯曼本土 2），港口舰船 ≤4；5.5.3 允许败退堆叠超限至其拥有者下个行动轮 |
| A09 | 12.12 | cheap | error | 要塞等级 1..3 且仅主地图（33.2.3 印度要塞豁免）；不检查三座要塞上限 |
| A10 | 12.14 | cheap | error | CP 链最多两张牌且不含工业牌 |
| A11 | 4.2.1 | cheap | warn | 每玩家最多五个不同小国盟友；勘误 13.4.5 可越过上限且状态不记录来源 |
| A12 | 8.4 | cheap | error | 每同盟最多三个玩家强国；意大利/美国按规则豁免；`defenderShift.forced`/`coDefenderShift.forced` 记录可解释额外成员 |
| A13 | pending.ts | cheap | error | 每个决策有玩家所有者、已知种类、非空且 id 唯一的选项 |
| A14 | 2.1 / 24.1 | cheap | error | phase 在枚举内，回合 1..8，GW 回合 0..6，`activePower` 合法，`turnIndex` 非负，`passed` 无重复 |
| A15 | 15 / 19 / 24 / 25 | cheap | error | 进行中的战斗空间存在、攻方为玩家、兵种/阶段已知、主攻非空并等待 pending；`forceOwners` 与主列表一致；支援组指向存在且有效 FP 的空间；引用的计数片在棋盘上则类型匹配（陆战不对海军框，海战只在框/港）；大战双方列表只有强国且无同时交战与中立者 |
| A16 | sync | full | error | 无 `NaN`、`Infinity`、函数、`Map`/`Set`、类实例或 `undefined` 数组项；阶段边界做结构遍历加 JSON 往返 |

### A 组的已知边界

- `A03`/`A05` 不报告 `space === null` 且不在任何后备列表中的计数片（引擎这样保存已消灭或预置计数片），也不断言非玩家池（意大利、美国、小国）。
- `A08` 保持 warn：5.5.3 的步数损失由 `C` 检查；最响的情况是两个叛军进入已有两军的奥斯曼本土空间（4/2），在拥有者行动轮前不移动。
- `A09` 不断言 12.12 的三要塞上限：上限约束 `buildFort`，但卡牌效果也可放置要塞。
- `A11` 保持 warn：无字段区分第六个小国盟友来自勘误 13.4.5 还是绕过 `canGainMinorAlly` 的路径。
- `A15` 不断言 `war`/`battle`/`gw` 互斥（单独面对非玩家小国的战斗无需 `G.war`；大战战斗有 `G.gw` 无 `G.war`；WTT 5 危机可在战争中开启 GW），也不要求战斗单位 id 仍存活（战损在战斗结束前移除计数片）；只有陆战目标检查海军框。

## B — 印刷规则状态（已实现子集）

只检查单个状态能裁定的规则；需要前一状态的留给 `C`，卡牌效果可合法覆盖的作为已知边界。

| id | 规则 | 级别 | 严重度 | 断言 |
| --- | --- | --- | --- | --- |
| B02 | 10.4 / 11.1 / 11.2 | cheap | error | 每张本土牌属于一个席位的池且不重复；选中的本土牌属于本席位 |
| B04 | 12.1 / 14.3 / 26.2 | cheap | error | 战争与大战预算（现存与归档）为非负整数 CP |
| B07 | 13.x / 14.x | cheap | error | 攻方为玩家，守方为玩家或 `minorTarget` 隐含的非玩家 id（意大利为 `IT`）；盟友为玩家强国、不重复、双方不相交；目标存在且唯一；战争目标合法或未选择 |
| B10 | 20.1–20.12 | cheap | error | 结束阶段进度仅出现在结束阶段，游标在十二步内，20.1 列表每强国一次，20.9/20.11 游标在顺序内 |
| B18 | 29.1 | cheap | error | 工业不超过封锁上限；记录的上限为整数、≥3 且不超过印刷显示上限 |
| B22 | 33.x | cheap | error | 特性标记只属于拥有者（GE `unified`；RU `tsrr`/`scorchedEarth`；OT `jihad`；UK `indiaStable`/`indiaIndependent`；FR `cityOfLight`/`government`） |
| B23 | 13.0 / 15.5 / 17.0 | cheap | error | 战争 `status` 为五个印刷阶段之一（`warAim`、`alliance`、`maneuver`、`victory`、`done`），`G.wars` 中每场战争均为 `done` |
| B24 | 16.3 / 17.0 / 20.7 | cheap | error | `truceTurns` 为 0..2 的整数（创建为 2，结算写 1 或 2，20.7 只递减） |
| B25 | 15.5 / 16.1 | cheap | error | `victor` 为 `attacker`/`defender`/null；`victoryPrimary` 为 `major`/`normal`/`defensive`/`negotiated`/`whitePeace` 之一 |
| B26 | 16.2 | cheap | error | `treaties` 与 `treatyTargets` 中每项为印刷条约选项且不重复 |
| B27 | 25.2 / 29.3 | cheap | error | 大战两同盟不相交、均在交战方中，且不列出仍中立的强国 |
| B28 | 26.1 | cheap | error | `gw.combatCardsInFront` 中的牌是真实 GW 战斗牌、位于玩家强国前方、`faceup` 为布尔值且不重复 |
| B29 | 27.4 / 27.6 | cheap | error | 27.4 中立行动顺序为不同玩家强国且游标在 `0..order.length`；27.6 队列模式为 `stability`/`vp`、玩家强国与整数 GW 回合 |
| B30 | 21.0 / 21.1 | cheap | error | 叛乱 `step` 为 0/1，有国籍，`rebels` 中每个 id 是唯一的存活 `rebelArmy`（单向半集） |
| B31 | 21.0 | cheap | error | 空间列出的叛军仍位于该空间（放置在同一空间写记录，`removeUnit` 清除，32.5 位移跳过 `REBEL:` 拥有者） |

### B 组的已知边界

- 变更类规则留给 `C`：十年发牌/卡标记、每行动轮一张牌；动作边界（常备军与人力、后备上限、宣战 WTT 门控）由 `D01` 验证 move 门控。
- `B07` 接受 15.4.2 的非玩家守方 id 并绑定 `minorTarget`，但不检查目标数量是否匹配战争目标。
- `B18` 直接读取存储的 `maxIndustry`（`maxIndustryOf` 会钳制，无法报告坏值）；`addReserve` 按整 2 步计数片建模，步骤授予数量的规则建模不在本检查内。
- `B02` 不断言本土牌不进入牌堆/弃牌堆（`A01` 把 `homeCards` 视为区域外永久池）。
- `B23` 不检查进行中战争的 status 与阶段匹配（`wartimeBegin` 保留 `alliance`/`maneuver`/`victory`）；`B25` 不要求 `victory` 必有 victor（`surrender` 后尚有出站决策，`applyVictoryOutcome` 下一步分类）。
- `B26` 只检查选项名；非主要方上限需要 `treatyTargets` 与败方一致。`B27` 不断言 `te ∪ ta === belligerents`（30.1 一次性移除被消灭方，旧存档可能某交战方不在任何同盟）。
- `B29` 不要求顺序是 `neutrals` 子集（`joinNeutralAlliance` 会过滤新加入的中立方）。
- `B30` 只要求存在性单向子集：设置可放置无叛乱记录的叛军，耗尽池可留下无军队的记录，记录的 `minor` 不总等于单位拥有者。

## C 组 — 状态转移（已实现子集）

比较动作产生的状态与执行前状态（`CheckContext.before`），无 `before` 时不生效，均为 cheap 级别。

| id | 规则 | 严重度 | 断言 |
| --- | --- | --- | --- |
| C01 | move 派发 | error | 被拒绝的动作（`INVALID_MOVE` 或返回输入不变）使状态逐字节不变（仅在 harness 判定被拒时读取） |
| C02 | 9.x | error | `removed` 中的牌不重新出现在活跃区域，除非动作日志按名记录（A027 Foreign Investment、33.4 Dual Monarchy） |
| C03 | 12.0 / 14.3 | error | CP 钱包只在与已记录授予、出牌或开放决策变更同一动作中增长；跨阶段比较跳过 |
| C04 | 18.4 / 18.6 | error | 战斗期间离开棋盘的主战陆军/舰船出现在战斗 `casualties` 或 `G.battleReport`；随陆军销毁的挂靠 EC/EF 不在范围 |
| C05 | 7.x | error | 稳定度、人力、次级人力与工业只在有日志条目、决策变更或结束阶段步骤的动作中变化；关键区数不计入（由 `A07` 检查） |
| C06 | 3.7 / 13.3 / 20.10 | error | 世界紧张只在有日志、决策变更或结束阶段步骤时变化，单动作最多 2 步；爆发设为 5 跳过 |
| C07 | 4.7 / 12.11 / 12.12 / 13.x / 15.3 / 30.x | error | 空间控制只在有日志、决策变更或结束阶段步骤时变化；不检查新控制者是否实际占有 |
| C08 | 8.0 / 8.2 / 8.6 | error | 同盟指示物单动作最多移两格（8.6 双移为印刷上限）；不判断移动路径是否合法 |
| C09 | pending | error | 一个动作最多关闭一个决策（打开多个正常；同时丢失两个意味着有决策未经所有者回答被解析或丢弃） |
| C10 | 5.x / 12.3 / 12.15 / 15.2 / 27.x | error | 两状态都存在且改变空间的单位须有日志条目、决策变更或结束阶段步骤；不判断距离与网络 |
| C11 | pending | warn | 状态未变化时所有决策 id 保持不变 |
| C12 | 2.2 / 25.5 / 33.5 | error | `powers[*].vp` 仅在有日志、决策变更或结束阶段步骤时变化，`G.scores` 只在有解释的动作中出现 |

**C 组已知边界**：`C01` 看不到正常返回却修改了 `G` 的拒绝（boardgame.io 只回滚 `INVALID_MOVE`）；`C03` 视决策变更为解释（解析内的授予对调用方不可见）；`C09` 只证明“关闭”这一半。

**C delta 规则**：

- `C06`：`G.wtt` 单动作 −2..+2 并钳制到 `0..worldTensionMax`；上升来自 13.3 征服宣战（+1 `warDeclared`）与事件（+1 `wttMax`，两张牌同一动作可 +2）；下降来自 20.10（−1，以推进步骤为证）、A067/World's Fair（−1/−2，`worldsFairResolved`）与事件（−1 `cardPlayed`）。达到 5 不必打开危机掷骰；四处直接赋值（爆发 `G.wtt = 5`、国际会议与 GW 设置 `G.wtt = 4`）由 `A06`/`E05` 负责。
- `C07`：新控制者不必占有空间（`treatyApplied`、`auctionCardsRevealed`、`gwColonialTransfer`），更强的占领/条约建模属于 `B` 组；级联按空间分别报告。
- `C08`：五格轨道上最多两格（8.2/8.3 一格，8.6 仅差值 10+ 两格）；使 `G.gw.active` 为真的动作与拒绝动作跳过；路径合法性属于 `A12`。
- `C10`：只证明无静默变化；距离是规则模型（12.15 无限、12.3 NMP 预算、15.2 行军/铁路、27.x 大战机动、5.7 位移、16.x/17.x 再部署），放置形态由 `A03`/`A08` 检查。
- `C12`：合法写入包括解析内的 `vp += delta`（事件、A110 临时 −1 与退还、33.5 第二罗马 +2、25.5 爆发目标得分）与仅 `finishGame`/`finishScenario` 中的 `G.scores`；`scoreGame` 算术由 `E06` 固定。

## D 组 — 协议（已实现子集）

- **D 确定性**：`tools/ie-sim/determinism.test.ts` 将同一种子通过 reducer 跑两次，在固定步间隔比较 `testing/hash.ts` 的 FNV-1a 摘要，并用第二个种子作阴性对照；大战路径单独一对。
- **D01 验证器一致性**：`src/…/validatorAgreement.test.ts` 成对测试纯门控与对应 move——每张行动/本土牌 × `event`/`cp` 模式 × 六席位（`eventPlayability`/`cpPlayability` 与 `playCard` 必须一致，强制事件的 CP 打出即其事件）；每张响应牌 × 六席位（`responseCardEligibility`/`playResponseCard` 及已用行动轮）；每张 `IE-GW-*` × 两种模式 × 六席位（GW 回合 0、1）；阶段门控（recruit、constructFleet、placeInfluence、placeDiplomacy、minorAlliance、buildFort、placeMpit 在行动阶段可用，在 `wartime`/`gwManeuver` 被 `phaseActionProblem` 拒绝时同样被拒）。它证明门控与 move 一致，不证明门控建模了印刷规则；直接调用 move 的“未变化”不含 `card*NotPlayable` 日志行（`C01` 负责 reducer 回滚）。
- **D02 不泄露**：`tools/ie-sim/views.test.ts` 对六模式、一种子、每 10 步的状态为各席位与观战者裁剪，要求不出现其他席位 `hand`、`goals`、`goalDeck`、`gwCard` 的牌 id，也不出现 `deck`、`gw.discard` 或隐藏顺序（日志除外）。按规则公开而排除：`homeCards`/`selectedHomeCard`（10.4）、`revealedGoals`（33.1）、25.5 已公开结算的 `outbreakGoalScores`、`industryCard`（12.13）、`cpChain`（12.14）、已结算 `negotiation.shown`、`gw.impulse.cardId`、共享 `crisisIncitingCard` 戳。未结算的所持 NG 与补抽日志中的所抽/所留/放回 id 仍对对手隐藏。`delayedCards` id 隐藏，视图以 `delayedCardCounts` 代替（`privacy.test.ts` 固定）。观战裁剪日志提到某牌 id 不算泄露（`privacy.ts` 遮蔽未公开打出的牌）；反向方向也被断言。
- **D03 视图可玩性**：同一套件要求所有者的裁剪视图（经 `ensureStateDefaults`）对 `eventPlayability`、`cpPlayability`、`responseCardEligibility`、`gwCardProblem` 与七类阶段门控回答与主状态一致（六种视图 × 六模式）。
- **D04 随机调用审计**：`src/…/engineDeterminism.test.ts` 扫描 reducer 可达模块（`engine/`、`moves.ts`、`game.ts`、`configuration.ts` 及两个共享 helper）中的 `Math.random(`、`Date.now(`、`performance.now(`、无参 `new Date()` 与 `crypto.*`，失败时报告文件、行与原因；注释与测试剥离，`new Date(value)` 允许。
- **harness 底层属性**：`tools/ie-sim/saveMigration.test.ts` 逐个删除文档化的可选字段并继续游玩；`tools/ie-sim/batch.test.ts` 报告未覆盖的 move/阶段（非门禁），崩溃、卡死或未完成对局失败；`tools/ie-sim/fullGame.test.ts` 与 `scenarios.test.ts` 要求每个印刷剧本到达最后回合或战争序列结束，且普查不因步数上限提前停止。

## E 组 — 终局（已实现）

`E01`–`E06` 为 `error`。

| id | 规则 | 断言 |
| --- | --- | --- |
| E01 | 2.2 / 2.3 | 结果只列玩家强国，且有非空原因 |
| E02 | 30.1 | 被消灭强国不持有决定席位，进行中对局中也不是行动方——除印刷窗口：行动轮中被消灭的席位保留 `activePower` 用一次 pass 结束其 GW 槽 |
| E03 | 2.2.1 / 2.2.2 | 每个记录获胜者都有记录分数（教学无获胜者结果豁免）；不比较获胜者是否最高分（2.2.2 的大战加成与架空 GW 页允许获胜者低于中立） |
| E04 | 2.2 / 2.3 / 12.0 | 结束的对局不保留开放决策、挂起决策、开放战斗或未花 CP；对 GW 牌故意不检查 |
| E05 | 2.2.1–2.2.4 | 写入结果的阶段与原因族匹配：`endOfTurn<N>` 与教学无 VP 要求 `end`；`noGw:*` 要求 `end`；`greatWar:*`/`gwTurnLimit:*` 要求 `gameOver`；`tutorialNoVp` 还要求无获胜者；`autoVictory:*` 不声明阶段 |
| E06 | 2.2.1 | 公开记分板 `G.scores` 与结果记录的分数逐强国一致（旧存档无分数行则豁免） |

不设门禁的一项：**已发出的大战牌**。所有到达 `gameOver` 的模式都会让六个席位各持一张 `gwCard`；`playerView` 隐藏其他席位牌的视图，印刷 2.2 无清理义务，故 `E04` 不检查该牌堆。普查不会到达 `tutorialNoVp` 或 Scenario 4 的 `noGw:*`，它们与 `autoVictory:*` 由 `src/…/invariants.test.ts` 用例覆盖。

## 已编目但未实现

- **B**：十年发牌及卡标记（10.1–10.3）、每行动轮一张牌（12.0）、常备/后备上限（7.2/7.3/12.2）、宣战 WTT 门控（12.17.1）、停战到期（13.5）、领土转移（13.1–13.3）、各结束阶段步骤除游标外的义务（20.2–20.12）、21.x 叛乱的*控制*记账、意大利（22.x）、危机修正（23.2–23.4）、GW 爆发（25.x）、GW 行动轮（27.1–27.5）、殖民地战争（29.2）、投降与消灭（30.1/30.2）、机器人合法性（34.x）——多数是解析断言，需要 `C` delta。
- **C**：无。**D**：`D01`–`D04` 已覆盖卡牌/阶段门控与协议属性，剩下的是非卡牌 move 的每个 helper 配对。**E**：原列表已清空；仍可增加 2.2.1/2.2.2 的规则模型（印刷平局与中立读法因剧本而异）。

## 基线棘轮

`invariants.baseline.json` 记录普查当前观察到的每个 `error` 破例，含规则引用、原因、欠修复代码指针及复现的种子/模式。

- 不在基线中的破例使普查失败；基线中已不再复现的破例同样失败，修复时须同步删除条目。
- 条目只收 `error`；warn 不门禁也不记录，但打印在独立表中（`IE_CENSUS_DUMP` 写到 `warned`）。某 warn 整轮普查只命中真实问题时提升为 error，命中合法游玩时保持 warn。
- `IE_CENSUS_DUMP=path` 写出完整观察结果，作为添加基线条目的输入。
