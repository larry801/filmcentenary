# 童贞女王规则与卡牌实现审计报告

审计基线为 `d099a9eab0fc5bd13a953c07d2c86a1bb235a3ba`，日期为 2026-12-16。审计依据包括仓库中的 2024 Living Rules、Living Scenario Book 与卡牌 FAQ、112 张官方卡牌数据、Virgin Queen 事件处理代码和现有实现状态说明。

本报告列出能从当前实现路径直接确认的规则偏差，并单独记录实现状态文档中的已知限制与过期条目。审计采用静态代码和规则文本对照，没有运行测试或完整对局模拟。

## 结论摘要

| 等级 | 数量 | 内容 |
| --- | ---: | --- |
| P1，高 | 1 | #3 西班牙之路允许经过骚乱或有敌军的路线格，目标格检查顺序也可能放行敌军 |
| P2，中 | 3 | #70 转化区域与整批结算不符，#63 自动替玩家选牌，#109 允许无效转换计入五个目标 |
| P3，低 | 1 | `VIRGIN_QUEEN.md` 的数条卡牌状态与当前代码不符 |

## 已确认问题

### 1. #3 西班牙之路遗漏事件前置条件并放宽路线限制

**等级 P1，高。**

官方场景书卡牌 FAQ #3 要求米兰由西班牙控制、没有围城且没有骚乱。移动到米兰的将领在本行动轮开始时也不能处于围城。卡牌路线可以经过中立地区，但路线上的地区不能有敌军，且遵守春季部署中与骚乱、目标敌军、山口和海域有关的限制。规则手册 10.1 与场景书卡牌 FAQ #3、#3 卡牌文本共同定义了这些条件。

当前 `playCard` 的事件合法性检查没有针对 `spanishRoad` 的校验。`resolveSpanishRoad` 只检查米兰的政治控制，未拒绝米兰围城或骚乱，也未阻止从围城地区移动将领。特殊移动在 BFS 中先判断目标是否到达，再检查该格是否有敌军，因此目标格的敌军不会阻止路线。路径搜索也未过滤骚乱地区，且只检查敌方陆军。

这允许西班牙在米兰不满足卡牌 FAQ 条件时打出事件，也允许部队经骚乱地区或进入有敌军的目的地。后一种情况会把部队叠放到敌军所在地区，跳过该次移动本应遵守的目标限制和战斗流程。

代码位置包括 [moves.ts 中的西班牙之路事件与移动校验](../../src/virginQueen/moves.ts#L1378)、[路线 BFS](../../src/virginQueen/moves.ts#L1404)、[出牌事件合法性检查](../../src/virginQueen/moves.ts#L4655) 和 [事件目标选项](../../src/virginQueen/eventTargets.ts#L57)。官方 FAQ 可在 [Living Scenario Book 文本第 31 页](../../VQ%202024%20Living%20ScenBook%20Final%20Low-Res.pdf.txt#L2607) 查阅，春季部署路径限制见 Living Rules 10.1。

现有 [spanishRoad.test.ts](../../src/virginQueen/spanishRoad.test.ts#L16) 只覆盖了普通合法移动，没有覆盖米兰围城、米兰骚乱、起始将领围城、路线骚乱或目标敌军。

### 2. #70 特兰托教理问答没有让玩家选择两个区域，并拆分了同一事件的转化结算

**等级 P2，中。**

卡牌文本允许在任意两个宗教斗争区域中进行总计八次天主教转化，首骰自动为 6。Living Rules 18.5 规定同一行动或事件产生的转化尝试必须放在同一流程中结算。同一批次只因至少一个 1 产生一个骚乱标记。

实现只让玩家指定第一个区域，随后按新教地区数量自动选取另一个区域。代码再分别以每区四骰调用 `resolveConversions`。玩家无法选择第二个区域，两个批次也各自计算骚乱并各自执行转化分配。若两个批次都掷出 1，程序可能为一次事件生成两个骚乱标记。拆分还会让第一批转化先改变棋面，影响第二批的转化条件。

代码位置在 [#70 事件分支](../../src/virginQueen/moves.ts#L4379)、[区域目标选择器](../../src/virginQueen/eventTargets.ts#L263) 和 [转化批次与队列处理](../../src/virginQueen/util.ts#L3987)。官方卡牌文本在 [cards.ts #70](../../src/virginQueen/data/cards.ts#L1598)，同批转化规则见 Living Rules 18.5。

现有 [tridentine.test.ts](../../src/virginQueen/tridentine.test.ts#L17) 只断言两个区域都有结算日志，没有检查第二个区域是否可选、八骰作为一个批次结算或骚乱标记数量。

### 3. #63 诺查丹玛斯的预言自动保留 CP 最高的牌

**等级 P2，中。**

官方卡牌要求抽取四张牌，法国则抽八张，由执行者选择一张保留。当前实现按 CP 从高到低排序，自动保留最高 CP 牌，并把其余牌洗回牌堆。没有玩家选择入口。

这改变了明确由玩家决定的卡牌选择。保留一张低 CP 牌可能具有战略价值，现有逻辑始终无法表达。

实现位于 [resolveNostradamus](../../src/virginQueen/moves.ts#L3835)，官方文本位于 [cards.ts #63](../../src/virginQueen/data/cards.ts#L1442)。现有 [nostradamus.test.ts](../../src/virginQueen/nostradamus.test.ts#L17) 将“保留最高 CP”作为预期行为，因此当前测试固化了自动默认，而没有对照卡牌要求验证选择权。

### 4. #109 阿拉斯联盟允许选择不产生转换的目标模式

**等级 P2，中。**

卡牌及 FAQ 要求西班牙将五个合格双色地区转为天主教或西班牙政治控制，并且有足够合法目标时必须转换五个。当前资格筛选正确排除了骚乱、围城和有西班牙敌军的地区，但没有结合目标当前状态检查所选模式是否会改变该地区。

例如，一个已经由西班牙控制且为天主教的地区仍可能按 `control` 模式被选中。`unionArrasTargetIssue` 不会拒绝这种选择，结算只是再次写入相同控制值。它仍计入五个选择之一。自动补足目标时，`defaultDutchConversionMode` 在目标既非新教控制也非新教影响时默认使用 `control`，同样可能生成无效转换。

代码位置包括 [资格筛选与默认模式](../../src/virginQueen/moves.ts#L2962)、[目标解析](../../src/virginQueen/moves.ts#L3017)、[目标合法性检查](../../src/virginQueen/moves.ts#L3081) 和 [实际转换](../../src/virginQueen/moves.ts#L3096)。官方 FAQ 见 [Living Scenario Book 文本第 33 页](../../VQ%202024%20Living%20ScenBook%20Final%20Low-Res.pdf.txt#L2840)。

现有 [unionArras.test.ts](../../src/virginQueen/unionArras.test.ts#L17) 覆盖了资格筛选、混合转换模式和瓦隆卫队，但没有覆盖已满足目标状态的地区。

## 实现状态文档中的过期或不完整条目

[VIRGIN_QUEEN.md 的“已知未修项”](../../VIRGIN_QUEEN.md#L299) 中有些描述已经过期，有些只说明了仍未覆盖的一部分。它们与上面的实际规则缺陷分开记录。

| 文档旧描述 | 当前代码依据 |
| --- | --- |
| #3 未提供将领移至米兰的选择 | [事件目标选项列出位于陆地区域的西班牙或盟友陆军将领](../../src/virginQueen/eventTargets.ts#L59)，事件处理器支持 `leaderId` 目标 |
| #109 未实现完整 FAQ 过滤 | [资格筛选已过滤骚乱、围城与敌军](../../src/virginQueen/moves.ts#L2962)，FAQ 对无效转换模式的限制仍有本报告所列缺口 |
| #62 未按 Drake/Hawkins FAQ 分别检查船长生死 | [远征失败后分别为两位船长掷生存骰](../../src/virginQueen/moves.ts#L3726) |
| #86 不给符合条件的 War Winner VP | [结束境外战争时按 `winnerVp` 标记发放 VP](../../src/virginQueen/moves.ts#L6816) |
| #112 没有放弃夺取巴黎的分支 | [事件分支含夺取和放弃](../../src/virginQueen/eventBranches.ts#L662)，结算接受 `decline` |

#112 的出牌条件没有要求巴黎必须由法国控制。这符合 Scenario Book FAQ #112 的“无论当前由谁控制巴黎均可打出”，不能把卡面原文的条件单独当作缺陷。

## 仓库已记录的其他规则覆盖限制

下列事项已经列在 [VIRGIN_QUEEN.md 未实现与简化章节](../../VIRGIN_QUEEN.md#L283)，本次将其保留为整体规则覆盖风险，没有作为新发现重复定级。

- 正式局仍有部分 Response、Combat 与 Mandatory Event 需要手动处理，见 [实现状态](../../VIRGIN_QUEEN.md#L285)。
- 冬季返营没有覆盖小国部队及自愿返回首都，`lostBattleImpulse` 以势力而非编队记录，见 [冬季限制](../../VIRGIN_QUEEN.md#L302)。
- 新教 Huguenot 与 Dutch 的陆军及海军供应池没有分开追踪，见 [计数器限制](../../VIRGIN_QUEEN.md#L295)。
- 西班牙无敌舰队上的陆军将领没有作为随舰单位移动、撤退和过冬，见 [Armada 限制](../../VIRGIN_QUEEN.md#L296)。
- 行动阶段由外交或事件触发宣战时，同海域舰队不会立即执行规则要求的海战，见 [立即海战限制](../../VIRGIN_QUEEN.md#L297)。
- 卡牌配额仍用简化的关键城市数量映射表，未按势力卡逐格建模，见 [抽牌限制](../../VIRGIN_QUEEN.md#L311)。
- 欧洲与世界地图的部分地区位置和邻接属于重建近似，见 [地图来源说明](../../src/virginQueen/data/README.md#L27)。

## 审计边界

本次报告检查了官方规则与 FAQ 对应条文、卡牌定义、事件目标入口、关键结算函数和现有测试断言。没有运行测试、完整规则模拟或远程 GitHub Actions。报告结论对应上述基线，后续代码变更可能改变问题状态。
