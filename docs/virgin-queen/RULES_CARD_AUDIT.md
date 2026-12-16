# 童贞女王规则与卡牌实现审计报告

审计基线为 `ea3226bc24d070d92731cc6afcd8219e998f60d6`，日期为 2026-12-17。审查对照了仓库中的 2024 Living Rules、Living Scenario Book、112 张卡牌定义、规则结算代码、卡牌目标选择界面、现有测试和实现状态文档。

本次为静态审查，没有运行测试或完整对局模拟。以下问题均能从卡牌文本、规则条文与当前可达的代码路径确认。测试文件只用于检查已有断言，不代表本次测试通过。

## 结论摘要

| 严重度 | 数量 | 影响 |
| --- | ---: | --- |
| P1，高 | 0 | 未确认会直接破坏整局进程的问题 |
| P2，中 | 7 | 多张卡牌的玩家选择被硬编码或未接入常规界面，另有战役赞助人无法按回合入场 |
| P3，低 | 1 | 实现状态文档保留了已过期的 #111 限制 |

主要风险集中在卡牌效果和世界地图海盗行动缺少规则要求的选择入口。#50、#52、#109、#111 会自行决定地区或转换目标；#3 的特殊部署没有常规界面入口；世界地图海盗行动会自动决定攻击对象和奖励。战役赞助人数据也没有后续入场机制。

## 已确认问题

### 1. #3 西班牙之路的特殊部署不能从常规界面完成，且可跨行动轮次保留

**严重度 P2，中。**

卡牌要求西班牙打出事件后以春季部署限制从米兰发兵。当前事件处理器只设置 `spanishRoadAvailable`，并没有在事件结算中打开部署选择。`spanishRoadMove` 虽然注册在游戏动作表，但手牌详情面板没有调用它的按钮或目标流程。用户无法通过正常界面选择目的地、部队和将领。

引擎动作只验证 `ctx.phase === "action"`、西班牙席位和 `spanishRoadAvailable`。状态没有记录产生它的卡牌或行动轮次，也没有在行动轮次结束时清除。若通过动作接口延后调用，该部署可在之后的西班牙行动轮次甚至下一回合行动阶段使用，偏离卡牌事件的部署时机。

代码见 [事件处理器与特殊部署动作](../../src/virginQueen/moves.ts#L1375)、[动作注册](../../src/virginQueen/game.ts#L555) 和 [手牌详情的事件目标及出牌调用](../../src/virginQueen/components/board/panels/CardDetail.tsx#L59)。卡牌效果见 [#3 卡面定义](../../src/virginQueen/data/cards.ts#L65)，FAQ 的米兰与将领条件见 Living Scenario Book 第 31 页文本 [#3 FAQ](../../VQ%202024%20Living%20ScenBook%20Final%20Low-Res.pdf.txt#L2607)。当前 [spanishRoad.test.ts](../../src/virginQueen/spanishRoad.test.ts#L27) 直接调用动作函数，因此没有覆盖正常界面是否可完成部署，也没有检查未使用状态是否过期。

上一版报告发现的米兰骚乱/围城条件、将领起始围城条件、路线敌军和骚乱检查已补齐，本条只记录仍未完成的时机与界面流程。

### 2. #50 血腥委员会自动夺取地图顺序靠前的地区，无法选择放弃

**严重度 P2，中。**

卡面写明西班牙“可”取得三个符合条件地区的控制权，地区需要在尼德兰、由新教控制、无驻军且不是关键地区。当前没有 #50 的常规目标选项。目标为空时，`resolveCouncilOfTroubles` 直接使用筛选结果中的前三个地区；传入未匹配的目标也会回退到相同默认值。这样会强制执行可选效果，并按 `SPACES` 的数据顺序选择地区。

代码见 [#50 目标筛选与默认结算](../../src/virginQueen/moves.ts#L1127) 和 [目标回退逻辑](../../src/virginQueen/moves.ts#L1157)。卡面见 [#50](../../src/virginQueen/data/cards.ts#L1138)。[eventTargets.ts 的默认分支](../../src/virginQueen/eventTargets.ts#L327) 没有 `vq-050` 选项，[CardDetail](../../src/virginQueen/components/board/panels/CardDetail.tsx#L105) 仅在存在选项时才显示目标选择器。现有 [councilOfTroubles.test.ts](../../src/virginQueen/councilOfTroubles.test.ts#L16) 断言了无目标时自动夺取，也用直接传入 `target` 的方式测试选择，未覆盖界面选择或拒绝可选效果。

### 3. #52 福克斯殉道者名录固定转换前两个英格兰天主教地区

**严重度 P2，中。**

卡牌要求把英格兰两个天主教地区转为新教，但没有指定具体地区。实现按 `SPACES` 顺序过滤后直接取前两个，`target` 参数只用于选择随后五次传播尝试所覆盖的区域，因此英格兰的转换目标固定由地图数据顺序决定。界面显示的地区选项用于传播尝试，不能指定英格兰的转换目标。

代码见 [英格兰地区的固定选择](../../src/virginQueen/moves.ts#L1110)、[#52 传播地区选项](../../src/virginQueen/eventTargets.ts#L202) 和 [手牌详情的目标选择器](../../src/virginQueen/components/board/panels/CardDetail.tsx#L105)。卡面文本见 [#52](../../src/virginQueen/data/cards.ts#L1184)。现有 [foxesBook.test.ts](../../src/virginQueen/foxesBook.test.ts#L30) 只检查默认的伦敦、约克，没有测试英格兰转换目标选择。

### 4. #109 阿拉斯联盟的五个地区、转换模式和卫队目的地没有常规选择入口

**严重度 P2，中。**

卡牌明确让西班牙选择五个双色地区，并分别决定转为天主教或西班牙政治控制，还可选择一个卫队放置地区。当前界面只提供“自动选择”与瓦隆卫队数量。引擎在目标为空时按地区数组顺序补足前五个合格地区，模式则用 `defaultDutchConversionMode` 自动决定，卫队也自动放到第一个符合条件的西班牙控制地区。

引擎的目标解析器确实接受手写的 `space=mode`、`dest=space` 等目标串，但常规卡牌界面没有相应选择器，用户无法提交这些目标。代码见 [#109 界面目标选项](../../src/virginQueen/eventTargets.ts#L312)、[手牌详情只渲染目标选项下拉框](../../src/virginQueen/components/board/panels/CardDetail.tsx#L105)、[自动补足五个目标](../../src/virginQueen/moves.ts#L3107) 和 [卫队自动目的地](../../src/virginQueen/moves.ts#L3163)。卡面及 FAQ 明确目标数量、目标状态和转换选项，见 [#109](../../src/virginQueen/data/cards.ts#L2497)。

上一版报告提出的无效转换模式筛选已修正。现有 [unionArras.test.ts](../../src/virginQueen/unionArras.test.ts#L21) 和 [cardAuditBatch2.test.ts](../../src/virginQueen/cardAuditBatch2.test.ts#L120) 直接传入目标字符串验证引擎，但没有验证手牌面板能否让玩家选出这些目标。

### 5. #111 巴黎值得一场弥撒的目标下拉只能表达一个地区

**严重度 P2，中。**

卡牌让新教选择巴黎周边至多三个地区并取得其政治控制。界面为 #111 提供“自动选择”或单个地区的下拉项，无法表达三个选择。无目标时结算默认按地区顺序取得巴黎和最多两个邻区。即使在引擎接口直接传入冒号分隔的多个地区，常规界面也没有办法生成该参数。

代码见 [#111 多地区解析](../../src/virginQueen/moves.ts#L3189) 和 [单地区选项列表](../../src/virginQueen/eventTargets.ts#L323)。卡面见 [#111](../../src/virginQueen/data/cards.ts#L2544)。当前 [parisMass.test.ts](../../src/virginQueen/parisMass.test.ts#L16) 使用直接目标串测试结算，没有检查界面最多三个地区的选择。

### 6. 世界地图海盗对象、战利品和德雷克能力被自动结算

**严重度 P2，中。**

Living Rules 16.5 允许海盗选择攻击西班牙或葡萄牙。地图上的远征队按钮调用 `worldPiracy` 时不传目标，代码只会在当前海域没有西班牙据点时才自动改选葡萄牙，因此两国据点并存时无法攻击葡萄牙。规则还要求西班牙为每个命中选择奖励；德雷克在场时由英格兰选择，并可消耗一次命中修复受损远征队。当前结算从可用奖励中自动选择命中数最少的一项，平手时按巡逻舰、宝藏、VP 的列表顺序决定，没有提供攻击对象、奖励或修复选择。若西班牙要塞令其可保留一份宝藏，未传 `worldPiracyWithholds` 时会固定保护宝藏行索引 0。若掠夺所得超过远征队容量，代码固定丢弃新取得的宝藏，未让远征队所有者从超额宝藏中选择。#106 仅让德雷克与霍金斯的联合远征队在海盗骰出 6 时可选择摧毁一座同海域要塞；代码对任何德雷克远征触发该效果，并按数据顺序自动摧毁第一座要塞。

代码见 [世界地图入口未传目标](../../src/virginQueen/components/board/panels/ActionExtras.tsx#L194)、[海盗目标自动回退](../../src/virginQueen/moves.ts#L6840)、[宝藏保护的默认选择](../../src/virginQueen/moves.ts#L6901)、[奖励自动分配与超额宝藏处理](../../src/virginQueen/moves.ts#L6910) 和 [德雷克与要塞结算](../../src/virginQueen/moves.ts#L6888)。攻击对象及奖励规则见 Living Rules [16.5 第 1 和第 5 步](../../VQ%202024%20Living%20Rules%20Final%20Low-Res.pdf.txt#L2684)，超额宝藏的所有者选择见 [16.5 第 6 步](../../VQ%202024%20Living%20Rules%20Final%20Low-Res.pdf.txt#L2752)，德雷克选择与修复能力见 Living Scenario Book [Sea Captain Table](../../VQ%202024%20Living%20ScenBook%20Final%20Low-Res.pdf.txt#L2946)，联合远征要塞效果见 [#106 卡面定义](../../src/virginQueen/data/cards.ts#L2422) 和现有 [drakeFortress.test.ts](../../src/virginQueen/drakeFortress.test.ts#L16) 对单独德雷克的断言。

这会影响要塞、巡逻舰、宝藏、VP 和远征状态，结果可能与玩家选择不同。

### 7. Campaign 后续入场的艺术家与科学家永远不会加入可用池

**严重度 P2，中。**

Living Scenario Book 要求将后续回合入场的艺术家和科学家放在赞助表底部。战役数据只登记开局的 7 位艺术家和 7 位科学家，`setupGame` 只按该列表初始化 `patronsAvailable`。之后的 `restorePatrons` 只归还先前被暂时移出的赞助人，没有按回合加入新人物。因此未列在开局战役数组中的后续人物不会在 Campaign 中变为可赞助对象。

代码见 [Campaign 赞助人名单](../../src/virginQueen/data/patrons.ts#L204)、[场景初始化](../../src/virginQueen/util.ts#L506) 和 [只处理暂时返池的年度恢复](../../src/virginQueen/util.ts#L6368)。后续入场规则见 Living Scenario Book [Patronage Charts](../../VQ%202024%20Living%20ScenBook%20Final%20Low-Res.pdf.txt#L124)。赞助行动只能从 `G.patronsAvailable` 抽取对象，见 [patronize](../../src/virginQueen/moves.ts#L7151)。

## 上一版报告问题复核

| 旧发现 | 当前状态 |
| --- | --- |
| #3 的米兰前置条件和路线限制 | 已补充骚乱/围城/敌军等校验。特殊部署流程仍有本报告第 1 项的问题 |
| #63 诺查丹玛斯自动保留最高 CP 卡 | 已改为由执行席位选择保留牌，见 [nostradamus.test.ts](../../src/virginQueen/nostradamus.test.ts#L17) |
| #70 特兰托教理问答不能选择两个区域，且拆成两批结算 | 已改为选择区域对并作为一个八骰批次结算，见 [tridentine.test.ts](../../src/virginQueen/tridentine.test.ts#L18) |
| #109 允许无效转换目标 | FAQ 目标过滤已补充，五个目标及转换模式的界面选择仍有本报告第 4 项的问题 |

## 过期的实现状态条目

[VIRGIN_QUEEN.md](../../VIRGIN_QUEEN.md#L302) 仍写着 #111 没有把巴黎设置为新教本土。当前代码已设置 `parisHuguenotHome`，并由 `spaceTreatsAsHome` 认可，且测试会验证新教可在巴黎招募。实现见 [moves.ts](../../src/virginQueen/moves.ts#L3217)、[util.ts](../../src/virginQueen/util.ts#L4352) 和 [cardAuditBatch2.test.ts](../../src/virginQueen/cardAuditBatch2.test.ts#L146)。该状态描述应更新。

## 审查边界与已知近似

- 世界地图海域与连接采用粗略重建数据，仓库说明该图层并非实体地图的精确数字化版本。涉及航路距离、邻接和危险边的结果需要把这一数据限制与规则逻辑分开看，见 [world.ts](../../src/virginQueen/data/world.ts#L3)。
- 本次只做静态代码与规则文本对照，没有运行测试、模拟完整回合或验证多人实时界面。
- `VIRGIN_QUEEN.md` 还记录了冬季返港同距港口处理、晚入场赞助人、部分响应组合和自动推进器等限制。本报告将能从具体当前路径确认的卡牌及规则缺口单独列出，没有把所有已记录近似都当作新缺陷重复计数。
