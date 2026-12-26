# Imperial Elegy — 不变量目录

范围：`A`（结构守恒）、`B`（印刷规则状态）与 `E`（终局）已实现并作为门禁；`C`（状态转移）实现了子集，除 `C11` 为 `warn` 外均为 `error`；`D`（协议）包含确定性、验证器一致性、视图隐私、视图可玩性与随机调用扫描。范围例外：线上桌面修正模式（`G.tabletop`、仅主持人可用的 `tabletop*` moves）允许记录印刷规则不产生的状态，本目录只描述引擎驱动的对局。规则与实现状态见 [`RULES.md`](RULES.md)。

## 命令

```sh
# 门禁：6 模式 × 3 种子 = 18 轮，19200 步（CI 约 10 分钟）；本地缩短：IE_MODES=campaign,war IE_SEEDS=IE-SIM-1
npx jest --testPathPatterns "tools/ie-sim/invariants" --testPathIgnorePatterns "/node_modules/" --runInBand
# D 确定性门禁
npx jest --testPathPatterns "tools/ie-sim/determinism" --testPathIgnorePatterns "/node_modules/" --runInBand
```

## 布局

- `src/imperialElegy/testing/invariants/`：`types.ts`（`Violation`、`Invariant`、级别与严重度）、`structural.ts`（`A01`–`A16`）、`printed.ts`（`B`）、`transition.ts`（`C` 与 `E`）、`index.ts`（注册表、`checkAll`、报告格式）；`src/imperialElegy/testing/hash.ts` 稳定序列化与 FNV-1a 状态哈希。
- 用例与套件：`src/imperialElegy/invariants.test.ts` 每条约束的正/反例（随 `yarn test` 运行）；`src/imperialElegy/validatorAgreement.test.ts` 为 `D01`；`src/imperialElegy/engineDeterminism.test.ts` 为 `D04`；`tools/ie-sim/{invariants,determinism,views}.test.ts` 为普查/`D`/`D02`+`D03`；`tools/ie-sim/harness.ts` 每动作后跑 cheap 集、阶段边界与每 25 步跑 full 集；`docs/imperial-elegy/invariants.baseline.json` 记录并分类的已知破例。检查代码在 `src/` 下；`game.ts` 不引用 `testing/`，打包时可被摇树移除。
- 级别：**cheap** 单状态检查（每个派发动作后）；**full** 额外做棋盘重算（`A07`）与整状态遍历（`A16`），阶段边界与每 25 步；**error** 失败即门禁失败（印刷规则下不可能出现），**warn** 只报告不拦截。

## A — 结构守恒

每个动作后、所有阶段均成立。

- `A01`（9.x/10.x）牌只属牌堆/弃牌堆/移除区/`delayedCards`/手牌/`cpChain`/工业牌/GW 牌之一（`homeCards` 是永久池，10.4）；`A02`（9.x）区域无重复条目、`pending`/`pendingStack` id 唯一；`A03`（5.x）`G.units` 与 `space.units` 双向一致、后备军计数片不在棋盘上；`A04`（5.1/5.3/5.4）步数 1 或 2、精锐恰 1 步、`naval` 与兵种一致、中队/无畏舰在海军框或港口；`A05`（4.2，full）计数片不超牌池（含海军上限，EF 与精锐殖民 EF 共用一池）；`A06`（7.1/7.2/7.4/3.7）稳定 0..6、人力/工业/关键区 ≥0、`wtt` 0..`worldTensionMax`、`cpRemaining` ≥0；`A07`（4.7/7.2，full）战役回合开始关键区数与 `recomputeTracks` 一致；`A08`（5.5/19.9，warn）陆军不超堆叠上限（主图 3、子图 2、奥斯曼本土 2）、港口舰船 ≤4；`A09`（12.12）要塞等级 1..3 且仅主地图（33.2.3 印度要塞豁免），不检查三座上限；`A10`（12.14）CP 链最多两张且不含工业牌；`A11`（4.2.1，warn）每玩家最多五个不同小国盟友。
- `A12`（8.4）每同盟最多三强（意大利/美国豁免），`defenderShift.forced`/`coDefenderShift.forced` 记录额外成员；`A13`（pending.ts）每个决策有所有者、已知种类、非空且 id 唯一的选项；`A14`（2.1/24.1）phase/回合 1..8/GW 回合 0..6/`activePower`/`turnIndex`/`passed`；`A15`（15/19/24/25）进行中战斗空间、攻方、兵种/阶段、主攻与 `forceOwners`、支援组、引用计数片类型；`A16`（sync，full）无 `NaN`/`Infinity`/函数/`Map`/`Set`/类实例/`undefined` 数组项，阶段边界做 JSON 往返。
- **已知边界**：`A03`/`A05` 不报告 `space === null` 且不在后备列表中的计数片，也不断言非玩家池；`A08` 保持 warn（5.5.3 的步数损失由 `C` 检查，两叛军进入两军奥斯曼本土空间可在拥有者行动轮前保持 4/2）；`A09` 不断言 12.12 三要塞上限（卡牌效果也可放置）；`A11` 无字段区分第六个小国盟友来自勘误 13.4.5 还是绕过 `canGainMinorAlly`；`A15` 不断言 `war`/`battle`/`gw` 互斥，也不要求战斗单位 id 仍存活，只有陆战目标检查海军框。

## B — 印刷规则状态（已实现子集）

只检查单状态可裁定的规则；需前一状态的留给 `C`，卡牌效果可覆盖的作为已知边界。

- `B02`（10.4/11.1/11.2）每张本土牌属于一个席位池且不重复、选中的本土牌属本席位；`B04`（12.1/14.3/26.2）战争与大战预算（现存与归档）为非负整数 CP；`B07`（13.x/14.x）攻方为玩家、守方为玩家或 `minorTarget` 隐含的非玩家 id（意大利 `IT`）、盟友不重复且不相交、目标存在唯一、战争目标合法或未选；`B10`（20.1–20.12）结束阶段进度只在结束阶段、游标在十二步内、20.1 列表每强国一次、20.9/20.11 游标在顺序内；`B18`（29.1）工业不超过封锁上限且记录上限为整数、≥3、不超印刷值；`B22`（33.x）特性标记只属拥有者（GE `unified`；RU `tsrr`/`scorchedEarth`；OT `jihad`；UK `indiaStable`/`indiaIndependent`；FR `cityOfLight`/`government`）。
- `B23`（13.0/15.5/17.0）战争 `status` 为五阶段之一且 `G.wars` 中每场战争均为 `done`；`B24`（16.3/17.0/20.7）`truceTurns` 为 0..2 整数（创建 2、结算写 1 或 2、20.7 只递减）；`B25`（15.5/16.1）`victor` 为 `attacker`/`defender`/null，`victoryPrimary` 为印刷分类之一；`B26`（16.2）`treaties`/`treatyTargets` 每项为印刷条约选项且不重复；`B27`（25.2/29.3）大战两同盟不相交、均在交战方中、不列中立强国；`B28`（26.1）`gw.combatCardsInFront` 为真实 GW 战斗牌、在玩家强国前方、`faceup` 为布尔且不重复；`B29`（27.4/27.6）27.4 中立行动顺序为不同玩家强国且游标在 `0..order.length`、27.6 队列模式为 `stability`/`vp`；`B30`（21.0/21.1）叛乱 `step` 为 0/1、有国籍、`rebels` 每个 id 是唯一存活 `rebelArmy`；`B31`（21.0）空间列出的叛军仍在该空间。
- **已知边界**：变更类规则留给 `C`（十年发牌/卡标记、每行动轮一牌；动作边界由 `D01` 验证 move 门禁）；`B07` 接受 15.4.2 非玩家守方并绑定 `minorTarget`，但不检查目标数量是否匹配战争目标；`B18` 直接读存储的 `maxIndustry`；`B02` 不断言本土牌不进入牌堆/弃牌堆；`B23` 不检查进行中战争的 status 与阶段匹配（`wartimeBegin` 保留 `alliance`/`maneuver`/`victory`），`B25` 不要求 `victory` 必有 victor；`B26` 只检查选项名，`B27` 不断言 `te ∪ ta === belligerents`；`B29` 不要求顺序是 `neutrals` 子集；`B30` 只要求单向半集，设置可留无记录叛军、耗尽池可留无军队记录。

## C — 状态转移（已实现子集）

比较动作产生的状态与执行前状态（`CheckContext.before`），无 `before` 时不生效，均为 cheap 级别。

- `C01`（move 派发）被拒动作（`INVALID_MOVE` 或返回输入不变）使状态逐字节不变；`C02`（9.x）`removed` 的牌不重现于活跃区域，除非日志按名记录（A027、33.4）；`C03`（12.0/14.3）CP 钱包只在与已记录授予/出牌/开放决策同一动作中增长；`C04`（18.4/18.6）战斗期间离场的主战陆军/舰船须出现在 `casualties` 或 `G.battleReport`（随陆军销毁的挂靠 EC/EF 不在范围）；`C05`（7.x）稳定/人力/次级人力/工业只在有日志、决策变更或结束阶段步骤时变化（关键区由 `A07`）；`C06`（3.7/13.3/20.10）世界紧张同样受约束、单动作最多 2 步（爆发设 5 跳过）；`C07`（4.7/12.11/12.12/13.x/15.3/30.x）空间控制同样受约束；`C08`（8.0/8.2/8.6）同盟指示物单动作最多移两格；`C09`（pending）一个动作最多关闭一个决策；`C10`（5.x/12.3/12.15/15.2/27.x）两状态都在且改空间归属的单位须有日志、决策变更或结束阶段步骤；`C11`（pending，warn）状态未变时决策 id 不变；`C12`（2.2/25.5/33.5）`powers[*].vp` 与 `G.scores` 只在有解释的动作中变化。
- **已知边界**：`C01` 看不到正常返回却改了 `G` 的拒绝（boardgame.io 只回滚 `INVALID_MOVE`）；`C03` 视决策变更为解释；`C09` 只证明「关闭」这一半；`C05`/`C07`/`C10` 只证明无静默变化，不判断距离/网络/控制者是否实占（距离是规则模型：12.15 无限、12.3 NMP 预算、15.2、27.x、5.7、16.x/17.x）；`C08` 不判路径合法性（8.2/8.3 一格、8.6 仅差值 10+ 两格，`G.gw.active` 置真与拒绝动作跳过）。
- **C delta 规则**：`C06` 单动作 −2..+2 并钳制 `0..worldTensionMax`——上升来自 13.3 征服（+1 `warDeclared`）与事件（+1 `wttMax`，两牌同动作 +2），下降来自 20.10、A067/World's Fair、事件（−1 `cardPlayed`），达 5 不必开危机掷骰，四处直接赋值（爆发 5、会议/GW 设 4）由 `A06`/`E05` 负责；`C07` 新控制者不必占有空间（`treatyApplied`、`auctionCardsRevealed`、`gwColonialTransfer`），级联按空间分别报告；`C12` 合法写入含解析内 `vp += delta`（事件、A110 临时 −1 与退还、33.5 第二罗马 +2、25.5 目标得分）与仅 `finishGame`/`finishScenario` 的 `G.scores`，算术由 `E06` 固定。

## D — 协议（已实现子集）

- **D 确定性**：`determinism.test.ts` 同种子跑 reducer 两次，按固定步间隔比较 `testing/hash.ts` 的 FNV-1a 摘要，第二个种子作阴性对照；大战路径单独一对。**D01 验证器一致性**：`validatorAgreement.test.ts` 成对测试纯门控与对应 move——行动/本土牌 × `event`/`cp` × 六席位（`eventPlayability`/`cpPlayability` 与 `playCard` 一致）、响应牌 × 六席位、每张 `IE-GW-*` × 两模式 × 六席位、阶段门控（recruit、constructFleet、placeInfluence、placeDiplomacy、minorAlliance、buildFort、placeMpit 在行动阶段可用、在 `wartime`/`gwManeuver` 同样被拒）。它证明门控与 move 一致，不证明门控建模了印刷规则。
- **D02 不泄露**：`views.test.ts` 对六模式、一种子、每 10 步为各席位与观战者裁剪，要求不出现他人 `hand`/`goals`/`goalDeck`/`gwCard` 牌 id，也不出现 `deck`、`gw.discard` 或隐藏顺序（日志除外）。按规则公开而排除：`homeCards`/`selectedHomeCard`（10.4）、`revealedGoals`（33.1）、25.5 已结算 `outbreakGoalScores`、`industryCard`（12.13）、`cpChain`（12.14）、已结算 `negotiation.shown`、`gw.impulse.cardId`、共享 `crisisIncitingCard` 戳；未结算所持 NG 与补抽日志 id 仍隐藏，`delayedCards` 以 `delayedCardCounts` 代替（`privacy.test.ts` 固定）。**D03 视图可玩性**：同一套件要求所有者裁剪视图（经 `ensureStateDefaults`）对 `eventPlayability`、`cpPlayability`、`responseCardEligibility`、`gwCardProblem` 与七类阶段门控回答与主状态一致（六视图 × 六模式）。
- **D04 随机调用审计**：`engineDeterminism.test.ts` 扫描 reducer 可达模块中的 `Math.random(`、`Date.now(`、`performance.now(`、无参 `new Date()` 与 `crypto.*`，报告文件/行/原因；注释与测试剥离，`new Date(value)` 允许。**harness 底层属性**：`saveMigration.test.ts` 逐个删除文档化的可选字段并继续游玩；`batch.test.ts` 报告未覆盖的 move/阶段（非门禁），崩溃/卡死/未完成对局失败；`fullGame.test.ts` 与 `scenarios.test.ts` 要求每个印刷剧本到达最后回合或战争序列结束。

## E 组 — 终局（已实现）

`E01`–`E06` 为 `error`。`E01`（2.2/2.3）结果只列玩家强国且有非空原因；`E02`（30.1）被消灭强国不持有决定席位、也不是行动方，除印刷窗口（行动轮中被消灭的席位保留 `activePower` 用一次 pass 结束其 GW 槽）；`E03`（2.2.1/2.2.2）每个记录获胜者都有记录分数（教学无获胜者豁免），不比较是否最高分（2.2.2 大战加成与架空 GW 页允许获胜者低于中立）；`E04`（2.2/2.3/12.0）结束的对局不留开放决策/挂起决策/开放战斗/未花 CP（GW 牌故意不检查）；`E05`（2.2.1–2.2.4）阶段与原因族匹配（`endOfTurn<N>`/`tutorialNoVp`/`noGw:*` 要求 `end`，`greatWar:*`/`gwTurnLimit:*` 要求 `gameOver`，`autoVictory:*` 不声明阶段）；`E06`（2.2.1）`G.scores` 与结果记录的分数逐强国一致（旧存档无分数行豁免）。不设门禁的一项：**已发出的大战牌** —— 所有到达 `gameOver` 的模式都会让六席位各持一张 `gwCard`，`playerView` 隐藏他人牌，印刷 2.2 无清理义务，故 `E04` 不检查该牌堆；普查不会到达 `tutorialNoVp` 或 Scenario 4 的 `noGw:*`，两者与 `autoVictory:*` 由 `src/imperialElegy/invariants.test.ts` 用例覆盖。

## 已编目但未实现

- **B**：十年发牌及卡标记（10.1–10.3）、每行动轮一张牌（12.0）、常备/后备上限（7.2/7.3/12.2）、宣战 WTT 门控（12.17.1）、停战到期（13.5）、领土转移（13.1–13.3）、结束阶段各步除游标外的义务（20.2–20.12）、21.x 叛乱的*控制*记账、意大利（22.x）、危机修正（23.2–23.4）、GW 爆发（25.x）、GW 行动轮（27.1–27.5）、殖民地战争（29.2）、投降与消灭（30.1/30.2）、机器人合法性（34.x）——多数是解析断言，需要 `C` delta。**C**：无。**D**：`D01`–`D04` 已覆盖卡牌/阶段门控与协议属性，剩下的是非卡牌 move 的每个 helper 配对。**E**：原列表已清空；仍可增加 2.2.1/2.2.2 的规则模型。

## 基线棘轮

`docs/imperial-elegy/invariants.baseline.json` 记录普查当前观察到的每个 `error` 破例，含规则引用、原因、欠修复代码指针及复现的种子/模式。

- 不在基线中的破例使普查失败；基线中已不再复现的破例同样失败，修复时须同步删除条目。条目只收 `error`；warn 不门禁也不记录，但打印在独立表中（`IE_CENSUS_DUMP` 写到 `warned`）。某 warn 整轮普查只命中真实问题时提升为 error，命中合法游玩时保持 warn。
- `IE_CENSUS_DUMP=path` 写出完整观察结果，作为添加基线条目的输入。
