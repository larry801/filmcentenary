# 童贞女王规则与卡牌实现审计报告

审计日期为 2026-12-17。被审查的源码基线为 `8d677a25a7b1e79d9e5d3eb5d2e5037032743237`，即审查开始时的 `origin/master`。审查对照了仓库内 2024 Living Rules、Living Scenario Book、卡牌定义、事件结算代码、战斗与宗教规则引擎，以及玩家可达的卡牌和行动界面。

本报告记录可从规则文本、卡牌效果和当前代码路径确认的差异。审查为静态审查，没有运行游戏测试或模拟完整对局。报告结论不等同于测试通过。

## 结论摘要

| 严重度 | 数量 | 判定标准 |
| --- | ---: | --- |
| P1，高 | 0 | 未发现足以确认会阻断整局或造成大范围状态损坏的问题 |
| P2，中 | 14 | 规则要求的玩家决策被自动处理、界面不能表达卡牌目标，或效果会改变战局结果 |
| P3，低 | 1 | 实现状态文档与当前实现不符 |

主要差异集中在规则要求玩家作出决定的地方。正式对局会自动决定陆军拦截与避战、宗教转化分配、部分战斗牌、撤退，以及若干卡牌效果的目标。世界地图海盗行动也缺少规则要求的对象和奖励选择。

## 已确认问题

### P2-01 陆军拦截和避战由程序自动决定

规则允许防守方决定是否尝试拦截或避战。拦截时由防守方声明编队，避战时由防守方决定目的地和参加单位。正式局的 `attemptLandInterception` 会自动让所有符合条件的候选编队按程序指定的编队掷骰，成功后自动加入战斗。`attemptLandAvoidBattle` 会自动掷骰、移动整支部队，并选择第一个合法邻区。常规行动界面没有这些响应选择。

这会改变哪些部队进入战斗、战斗是否发生，以及单位最终所在地区。规则依据为 [13.2 拦截](../../VQ%202024%20Living%20Rules%20Final%20Low-Res.pdf.txt#L1895) 和 [13.3 避战](../../VQ%202024%20Living%20Rules%20Final%20Low-Res.pdf.txt#L1980)。实现见 [陆军避战与拦截](../../src/virginQueen/util.ts#L5383)、[移动行动调用拦截](../../src/virginQueen/moves.ts#L7378) 和 [到达地区后的避战结算](../../src/virginQueen/moves.ts#L7452)。

### P2-02 海军避战和撤退地点由程序自动决定

规则允许海军所有者选择是否尝试避战，并指定撤退地点。当前常规海战路径会自动让符合条件的敌方舰队逐一掷避战骰。成功后 `retreatNaval` 选择排序后的第一个合法地点。海战后的败方撤退也使用同一自动目的地逻辑，没有让舰队所有者选择。

程序选择的港口或海域可能不符合玩家的战略意图。规则依据为 [16.1 海军移动的避战程序](../../VQ%202024%20Living%20Rules%20Final%20Low-Res.pdf.txt#L2462) 和 [16.2 海战撤退规则](../../VQ%202024%20Living%20Rules%20Final%20Low-Res.pdf.txt#L2550)。实现见 [自动海军避战](../../src/virginQueen/navalCombat.ts#L243)、[自动撤退目的地](../../src/virginQueen/navalCombat.ts#L202) 和 [海战结算](../../src/virginQueen/navalCombat.ts#L580)。

### P2-03 正式战斗会自动打出手中的战斗牌

规则要求攻守双方依次声明要打出的战斗牌。正式野战自动打出可用的 #8 精锐部队、#13 黑骑士和 #40 提尔伯里演讲。攻城自动使用 #7 强攻、#10 围城工事、#39 洪水和 #40。海战自动使用 #9 火攻战船、#12 加莱赛战船和 #40。规则中的可选牌因此变成自动消耗，玩家也无法保留牌以用于后续战斗。

规则要求双方声明战斗牌，见 [14 野战的战斗牌步骤](../../VQ%202024%20Living%20Rules%20Final%20Low-Res.pdf.txt#L2110) 和 [16.2 海战的战斗牌步骤](../../VQ%202024%20Living%20Rules%20Final%20Low-Res.pdf.txt#L2522)。卡牌上的“可打出”时机见 [#7、#8 与 #9](../../src/virginQueen/data/cards.ts#L157)、[#13](../../src/virginQueen/data/cards.ts#L299)、[#39 与 #40](../../src/virginQueen/data/cards.ts#L887) 和 [#12](../../src/virginQueen/data/cards.ts#L275)。正式局自动结算见 [野战](../../src/virginQueen/util.ts#L4980)、[攻城](../../src/virginQueen/util.ts#L5599) 和 [海战](../../src/virginQueen/navalCombat.ts#L472)。交互战斗状态有战斗牌选项，但常规正式战斗路径直接调用自动结算函数。

### P2-04 陆军撤退与解围战缺少规则要求的选择

野战失败后，规则允许地区控制者自行选择至多 4 支单位退入要塞，并由撤退方选择外部部队的目的地。当前自动野战固定让最多 4 支防守单位留在要塞，撤退目的地由 `retreatDestination` 选择第一个合法地区。

解围战中，规则允许要塞内的同势力单位选择不参战。当前 `reliefBattle` 将本方所有单位纳入掷骰。战败后界面仅让玩家选择留在要塞的单位数量，具体哪些兵种和单位撤出仍由 `transferLandUnits` 自动决定。

这些差异可能造成非自愿的单位损失、错误撤退方向或战斗骰数变化。规则依据为 [14.1 撤退](../../VQ%202024%20Living%20Rules%20Final%20Low-Res.pdf.txt#L2139) 和 [15.2 解围部队](../../VQ%202024%20Living%20Rules%20Final%20Low-Res.pdf.txt#L2271)。实现见 [自动陆军撤退](../../src/virginQueen/util.ts#L4874)、[自动野战退入要塞](../../src/virginQueen/util.ts#L5128)、[解围战自动参战](../../src/virginQueen/util.ts#L5274) 和 [解围失败后的数量选择](../../src/virginQueen/components/board/panels/ActionPhasePanel.tsx#L55)。

### P2-05 宗教转化没有让执行方分配转化和动荡地区

规则 18.5 允许执行方逐个决定 6 是保留为主要转化还是用于普通转化，并由执行方选择每次转化的合法地区。执行方也要选择放置动荡标记的已转化地区。当前 `pickCandidate` 优先选择关键地区后随机选目标，动荡标记则放到程序生成的转化列表前部。玩家可见的 `PendingConversionPanel` 只让玩家决定是否将一个 6 降为 5 以取消动荡。

这影响所有调用 `resolveConversions` 的行动与事件，可能令关键地区、宗教控制和动荡位置与玩家决定不同。规则依据为 [18.5 宗教程序](../../VQ%202024%20Living%20Rules%20Final%20Low-Res.pdf.txt#L3101)。实现见 [自动挑选转化目标](../../src/virginQueen/util.ts#L4615)、[自动分配转化骰](../../src/virginQueen/util.ts#L4722)、[自动放置动荡](../../src/virginQueen/util.ts#L4744) 和 [目前的转化选择面板](../../src/virginQueen/components/board/PendingPanels/ConversionPanel.tsx#L9)。

### P2-06 #3 西班牙之路的特殊部署没有正式局界面入口，状态也不会过期

卡牌要求西班牙以春季部署规则立即从米兰行军。引擎注册了 `spanishRoadMove`，但常规卡牌和行动界面没有调用此动作的入口。玩家打出事件后无法通过正常界面选择部署目的地、部队和将领。`spanishRoadAvailable` 只在打出事件时设置，在成功调用特殊移动后删除，没有行动轮或回合过期处理。若通过动作接口调用，该状态可能留到之后的西班牙行动轮次。

卡牌文本与 FAQ 依据为 [#3 西班牙之路](../../src/virginQueen/data/cards.ts#L65) 和 [Scenario Book FAQ](../../VQ%202024%20Living%20ScenBook%20Final%20Low-Res.pdf.txt#L2607)。事件与动作实现见 [特殊部署状态](../../src/virginQueen/moves.ts#L1375)、[动作校验与状态清除](../../src/virginQueen/moves.ts#L1395)、[动作注册](../../src/virginQueen/game.ts#L555) 和 [卡牌目标界面](../../src/virginQueen/eventTargets.ts#L61)。

### P2-07 #19 和 #20 外交牌的目标界面无法表达卡面选择

**#19 外交失策**只让玩家选择受影响的主要势力。卡面允许总计移除至多 5 点影响力，但结算按影响力轨道数值从高到低自动扣除，没有让玩家决定影响力从哪些势力轨道移除。**#20 雄辩的使节**卡面允许任意分配 3 点影响力并选择一个势力进行评议。界面只让玩家选一个次要势力，导致 3 点全部进入该势力，且评议对象被固定为该选择。

结果可能改变外交评议及盟友归属。卡面依据为 [#19 外交失策](../../src/virginQueen/data/cards.ts#L435) 和 [#20 雄辩的使节](../../src/virginQueen/data/cards.ts#L457)。目标界面见 [#19 与 #20 选项](../../src/virginQueen/eventTargets.ts#L99)，自动分配逻辑见 [外交牌结算](../../src/virginQueen/moves.ts#L2389)。

### P2-08 #21 外国志愿军不能选择部队部署地区

卡牌允许将 3 支正规军按玩家意愿分配到符合条件的受控地区。卡牌界面没有 #21 地区选择器，点击事件时不会传部署目标。未传目标时，结算按地图数据顺序把部队分配给前三个合格地区。

部队可能被放到玩家不希望增援的地区。卡面依据为 [#21 外国志愿军](../../src/virginQueen/data/cards.ts#L478)。自动部署见 [#21 目标解析与放置](../../src/virginQueen/moves.ts#L2309)，界面只在有枚举目标时显示选择器，见 [CardDetail](../../src/virginQueen/components/board/panels/CardDetail.tsx#L59)。

### P2-09 #50 血腥委员会自动夺取地区且不能放弃可选效果

卡面写明西班牙之后“可”夺取最多 3 个合格地区。当前没有目标选项。未传目标时，程序从地图数组顺序挑选前三个合格地区并强制夺取，玩家无法决定目标地区或放弃该效果。

这会改变政治控制和后续征募、补给及胜利点条件。卡面依据为 [#50 血腥委员会](../../src/virginQueen/data/cards.ts#L1138)。筛选及默认结算见 [自动夺取地区](../../src/virginQueen/moves.ts#L1127)，事件目标列表对没有专用选项的卡牌返回空列表，见 [默认分支](../../src/virginQueen/eventTargets.ts#L327)。

### P2-10 #52 福克斯殉道者名录固定英格兰的两个转化目标

卡牌要求把英格兰的两个天主教地区转为新教。当前结算按 `SPACES` 数组顺序选择前两个地区，卡牌目标下拉只用于后续的 5 次传教尝试，不能选择英格兰地区。目标地区因地图数据顺序固定。

这会让玩家无法按对局状态选择转换目标。卡面依据为 [#52 福克斯殉道者名录](../../src/virginQueen/data/cards.ts#L1184)。结算与区域目标下拉见 [固定英格兰目标](../../src/virginQueen/moves.ts#L1110) 和 [传教区域选项](../../src/virginQueen/eventTargets.ts#L202)。

### P2-11 #69 什一税的叛乱目标由程序自动选择

卡牌允许新教在尼德兰地区发动一次 5 CP 叛乱。界面只让玩家在叛乱和抽牌两种模式间选择，没有提供叛乱目标地区。执行叛乱时，程序直接选择 `rebellionTargets` 返回的第一个合法尼德兰地区。

玩家不能决定被夺取控制权的地区，可能影响随后部队部署、政治控制和战争状态。卡面依据为 [#69 什一税](../../src/virginQueen/data/cards.ts#L1577)。界面选项见 [#69 目标选项](../../src/virginQueen/eventTargets.ts#L167)，默认目标见 [叛乱结算](../../src/virginQueen/moves.ts#L3636)。

### P2-12 #111 巴黎值得一场弥撒的界面只能选择至多两个地区

卡牌允许新教在巴黎及相邻地区中选择至多 3 个地区夺取控制权。结算支持最多 3 个目标并优先巴黎，但界面只暴露一个地区下拉项。巴黎自动计入时，玩家最多只能通过界面表达巴黎加一个相邻地区，无法指定第三个地区。

玩家因此无法完整使用卡牌给出的地区选择权。卡面依据为 [#111 巴黎值得一场弥撒](../../src/virginQueen/data/cards.ts#L2544)。引擎目标解析见 [#111 结算](../../src/virginQueen/moves.ts#L3203)，单选目标界面见 [#111 选项](../../src/virginQueen/eventTargets.ts#L323)。

### P2-13 #57 爱尔兰叛乱的兵力损失算法和免费移动目标不符

Scenario Book FAQ 要求先合计都柏林与金赛尔的正规军，再将总数减半并向下取整，由英格兰任意分配损失，然后对雇佣兵重复计算。当前代码在两个地区分别计算损失，并在每个地区至少扣除 1 支。若都柏林与金赛尔各有 1 支正规军，代码会扣 2 支，FAQ 要求总数减半向下取整则只扣 1 支。

爱尔兰激活后的免费移动规则只允许从 Ulster 移动到 Dublin。当前响应界面提供 Ulster 所有相邻地区，`chooseRebelMove` 也接受任意相邻地区。

规则依据为 [#57 FAQ](../../VQ%202024%20Living%20ScenBook%20Final%20Low-Res.pdf.txt#L2742) 和 [Ireland 激活后的免费移动规则](../../VQ%202024%20Living%20Rules%20Final%20Low-Res.pdf.txt#L4486)。损失与移动实现见 [#57 事件结算](../../src/virginQueen/moves.ts#L468)、[相邻地区校验](../../src/virginQueen/moves.ts#L1323) 和 [玩家移动选项](../../src/virginQueen/components/board.tsx#L182)。

### P2-14 世界地图海盗行动自动决定攻击对象、奖励和宝藏处理

规则允许远征队选择攻击西班牙或葡萄牙。常规界面调用海盗动作时不传目标，两国在同一海域都有据点时程序会自动选择西班牙。每次命中应由目标方选择摧毁巡逻舰、让远征队抽取宝藏或给予 VP，并由西班牙选择分配多次命中及堡垒保护的宝藏。德雷克在场时由英格兰选择奖励，并可以用一次命中修复远征队。当前程序按均衡计数自动分配奖励，堡垒默认保护索引 0 的宝藏，没有德雷克修复选择。

远征队超出宝藏容量时，规则让远征队所有者选择丢弃哪些超额宝藏，当前实现直接丢弃新取得的宝藏。#106 只有德雷克与霍金斯的联合远征队在海盗骰出 6 时可摧毁当地堡垒，当前检查只看 `captain === "drake"`，并自动摧毁数据顺序中的第一座当地堡垒，因此普通德雷克远征也会触发该效果。

这些自动选择会影响攻击目标、宝藏、VP、巡逻舰和远征队状态。规则依据为 [16.5 世界地图海盗程序](../../VQ%202024%20Living%20Rules%20Final%20Low-Res.pdf.txt#L2683)、[德雷克能力](../../VQ%202024%20Living%20ScenBook%20Final%20Low-Res.pdf.txt#L2946) 和 [#106 联合远征队](../../src/virginQueen/data/cards.ts#L2422)。界面入口见 [海盗按钮未传入目标](../../src/virginQueen/components/board/panels/ActionExtras.tsx#L194)，结算见 [目标默认值与远征受损](../../src/virginQueen/moves.ts#L6822)、[德雷克与堡垒处理](../../src/virginQueen/moves.ts#L6888) 和 [自动奖励及超额宝藏处理](../../src/virginQueen/moves.ts#L6901)。

## P3 文档过期

[VIRGIN_QUEEN.md](../../VIRGIN_QUEEN.md#L302) 仍说明 #111 尚未把巴黎建模为新教本土。当前事件已设置 `parisHuguenotHome`，而 `spaceTreatsAsHome` 会将巴黎视为新教本土。该条是状态文档过期，不是当前代码缺陷。

实现依据为 [巴黎事件结算](../../src/virginQueen/moves.ts#L3215) 和 [本土判断](../../src/virginQueen/util.ts#L4351)。

## 旧报告条目的复核

上一版报告把 #109 阿拉斯联盟列为界面不能选择五个地区、转化方式和卫队目的地。当前 `eventBranches.ts` 已提供地区、每区转化方式、卫队数量和驻扎地区的选择，因此不列为问题，见 [#109 事件选项](../../src/virginQueen/eventBranches.ts#L620)。上一版关于 Campaign 后续赞助人无法入场的判断未能从已审查到的场景规则中确认明确的后续入场名单，故不作为已确认缺陷。

## 审查边界

- 世界地图海域和连接数据属于近似重建。涉及航路距离、邻接和危险边的结果还受该地图数据限制，见 [world.ts](../../src/virginQueen/data/world.ts#L1)。
- 本次没有运行测试、浏览器流程或完整对局模拟。完整测试状态应以本报告提交对应的 GitHub Actions 运行为准。
