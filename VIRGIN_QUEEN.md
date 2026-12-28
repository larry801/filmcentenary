# Virgin Queen: Wars of Religion ~ 1559-1598

基于 `boardgame.io` 实现的卡驱/骰驱策略游戏，依据 [`docs/reference/virgin-queen/`](docs/reference/virgin-queen/) 中的 2024 Living Rules、Scenario Book、勘误、参考卡与教学手册，支持 Campaign / Tournament（2–6 人）及双人“勒班陀海战”教学。本文件是入口、实现范围、已知简化与验证的权威主文档。

- 入口：在线 `/virginQueen`、本地热座 `/localVQ`、双人教学 `/localVQ/tutorial`（P1 奥斯曼，P2 西班牙），API 游戏名 `virginQueen`；热座快捷键数字 `1–6`（双人 `1–2`）切换玩家面板，`[` / `]` 循环切换（输入框与菜单内不触发）。

## 文档地图
- [`docs/reference/README.md`](docs/reference/README.md)：官方规则书、场景书、勘误、参考卡、教学与卡表索引。
- [`docs/VQ_RULES_EXTRACTION.md`](docs/VQ_RULES_EXTRACTION.md)：2024 Living Rules 条款抽取与关键数值阈值。
- [`docs/virgin-queen/BOARD_UI.md`](docs/virgin-queen/BOARD_UI.md)：棋盘界面契约（令牌、布局、选择器/ARIA、测试映射）。
- [`docs/vq-negotiation.md`](docs/vq-negotiation.md)：外交谈判桌（9.1）状态机、校验与隐私边界。
- [`docs/vq-invariant-property-tests.md`](docs/vq-invariant-property-tests.md)：规则不变量、属性模拟与收缩复现。
- [`src/virginQueen/data/README.md`](src/virginQueen/data/README.md)：官方场景/卡牌/地图数据来源与底图生成。
- [`tools/vq-sim/README.md`](tools/vq-sim/README.md)：种子自对弈与属性测试 CLI。

## 结算核对与日志
- 线上与热座（含教学）默认启用共同核对：重要判定按步骤展示规则、公开骰点与结果，当事人按席位去重确认后写入棋面（年度计分与胜利须全员确认）；可编辑项限当步公开结果，修正或恢复会清空签认，确认前禁止撤销/结束回合/跳过阶段。冬季返港、返营与损耗可在当步改选，普通移动、主动招募、用牌换 CP 与抽牌沿用原操作。结束后可“导出完整日志”：`GET /games/virginQueen/:id/log` 仅对已结束对局返回未删减日志（未结束 403）；本地热座或静态托管回退时导出浏览器当前日志（不含 `redact` 隐藏项）。

## 实现范围
| 模块 | 摘要 |
| --- | --- |
| 地图与数据 | VASSAL 4.6.0 印刷欧洲地图 155 地区、249 陆地邻接（17 山口）、13 海域（`data/print-map.ts`）；112 张卡牌、30 枚宝藏池、王室/赞助/海船长/科技/将领在 `src/virginQueen/data/`；底图由 Natural Earth 离线生成。 |
| 回合、外交与行动 | 完整 8 阶段循环（Card Draw → Diplomacy → Spring → Action → Winter → Marriage → Patronage → Victory）；按场景与入场回合发牌、抽牌修正、宝藏池补给/回洗、殖民地 2d6；PAC3 付费宣战（含西英可变费与 `warCredit`）、小国评议/介入、行动阶段宣战的立即海战、同盟限制、赎回与让渡；秘密留 Home 牌、珍宝护航、六人局 HRE 宗教倾向；Impulse 轮转、宝藏延长行动轮、17.1 兵力池上限。 |
| 战斗、宗教与世界战争 | 陆军移动/海运/内河港、交互拦截与避战、退入要塞与续行、野战/围城/强攻/解围（野战战败者按 14.1 选择最多 4 单位撤入要塞与撤退地）；海军移动、拦截顺序/避战/撤退、港口战、海盗、阿马达，正式局多防御方各自声明战斗牌，海战伤亡由失船方选船、无敌舰队吸收命中由西班牙选择（无上下文时自动结算）；四大宗教区核心存在保护、18.5 交互式转化、新教叛乱，第 3 回合起谍报（Plant Operative 等）、耶稣会士生命周期、沃尔辛厄姆/斯塔福德响应；船长远征、殖民地、危险航路、环航、世界海盗与珍宝舰队袭击、波斯/波兰境外战争。 |
| 冬季、婚姻、赞助与事件牌 | 20.4 海军返港、陆军返营与损耗、首都增补、天主教联盟检查；21.1–21.4 婚姻表与统治者死亡；22.1–22.2 赞助与科技奖励；112 张卡效果全接入，多分支/目标牌由 `eventBranches.ts`、`eventTargets.ts` 过滤（无自由文本框），含大维齐尔、烽火、公历、霍金斯、童贞女王取回等响应。 |
| 多人局、胜利与界面 | 2–6 人局含激活强国归属、无席位强国禁外交、各人数组件移除与规则差异；双人勒班陀教学（第 1–3 回合、#1–31 牌、禁入区、引导面板）；即时/年度胜利（≥25、第 4 回合起支配 ≥5、第 7 回合时限、历史回溯与 Impulse 平局）；手机优先原生界面、中英卡面与全量中文战报（`logText.ts`）；结束面板给出最终积分、实际达成门槛（标准/支配分差、宗教计数、关键城市）、已激活强国限制与同行动多即时胜利（`components/board/VictoryReport.tsx`）。 |

## 已知简化
- **卡牌例外**：多分支牌的目标/落点多为玩家手选（#34 调解、#80 密探落点、#13 黑骑士点名 1–2 处雇佣兵堆叠，无目标时按地图顺序补齐）；#43 老练领航员标记随船长保留；#110 敦刻尔克私掠船不写海盗标记、不耗本回合海盗额度；#66 海上乞丐的免费海盗行动仍受 16.4 上限约束；#65 清教徒执行方式由英格兰在响应阶段选择。
- **规则近似**：世界地图点位与邻接为近似重建；20.4 船长入口海域不区分北大西洋/几内亚海岸；殖民地过冬留在相邻海域并保留宝藏；摩尔人以“奥斯曼正规军 + `morisco` 标记”近似，圣约翰骑士团暂用 `independent`；晚入场赞助人不追加；13.4 续行只接受非敌对目的地、不触发拦截/野战；9.4 宣战付费无界面选择，自动取最便宜适用牌再按顺序取宝藏。
- **界面待补**：攻城、野战、海战、婚姻、刺杀等完整 UI 路径尚未系统覆盖。
## 代码结构
```text
src/virginQueen/
  constant/ 类型与规则常量、155 地区/13 海域、112 卡索引、将领；data/ 场景/卡牌/印刷地图/王室/赞助/船长/科技/将领与离线底图
  setup.ts util.ts moves.ts game.ts 初始化、规则引擎、moves、阶段与 playerView；negotiation*.ts 谈判桌；cardEvents/eventBranches/eventTargets 事件；espionage*.ts 谍报；combat/navalCombat/interception/piracy/tutorialEvents 战斗与教学；ownership/configuration/tutorial/logText；ui/ 与 components/ 原生界面、SVG 地图与本地热座
```

## 测试与验证
```sh
./node_modules/.bin/tsc --noEmit           # 类型检查
./node_modules/.bin/jest src/virginQueen   # VQ 单元/集成测试
npx jest --testPathPatterns "tools/vq-sim" --testPathIgnorePatterns "/node_modules/" --runInBand
```

完整测试以 GitHub Actions（`.github/workflows/ci.yml` 的 `types`、`test`、`vq-sim-*`、`vq-browser`、`build`）为准。
