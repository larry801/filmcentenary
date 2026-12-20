# Virgin Queen: Wars of Religion ~ 1559-1598

基于 `boardgame.io` 实现的卡驱/骰驱策略游戏，依据仓库根目录 2024 Living Rules、Scenario Book、勘误、参考卡与教学手册，支持 Campaign / Tournament（2–6 人）及双人“勒班陀海战”教学。

- 入口：在线 `/virginQueen`、本地热座 `/localVQ`、双人教学 `/localVQ/tutorial`（P1 奥斯曼，P2 西班牙）；API 游戏名 `virginQueen`。
- 热座快捷键：数字 `1–6`（双人 `1–2`）切换玩家面板，`[` / `]` 循环切换（输入框与菜单内不触发）。

## 文档地图

- 本文件：入口、实现范围、已知简化与待补项、代码结构与验证（权威主文档）。
- `docs/VQ_RULES_EXTRACTION.md`：2024 Living Rules 条款抽取与关键数值阈值。
- `docs/virgin-queen/BOARD_UI.md`：棋盘界面契约（令牌、布局、选择器/ARIA、测试映射）。
- `docs/vq-negotiation.md`：外交谈判桌（9.1）状态机、校验与隐私边界。
- `docs/vq-invariant-property-tests.md`：规则不变量、属性模拟与收缩复现。
- `src/virginQueen/data/README.md`：官方场景/卡牌/地图数据来源与底图生成。
- `tools/vq-sim/README.md`：种子自对弈与属性测试 CLI 用法。

## 结算核对与日志

线上与热座（含教学）默认启用共同核对：重要判定按步骤展示规则、公开骰点与结果，当事人按席位去重确认后写入棋面（年度计分与胜利须全员确认）；可编辑项限当步公开结果，修正或恢复会清空签认，确认前禁止撤销/结束回合/跳过阶段。冬季返港、返营与损耗可在当步改选；普通移动、主动招募、用牌换 CP 与抽牌沿用原操作。

对局结束后结束面板支持“导出完整日志”：`GET /games/virginQueen/:id/log` 仅对已结束对局返回未删减日志（未结束返回 403）；本地热座或静态托管回退时导出浏览器当前日志（不含 `redact` 隐藏项）。

## 一、实现范围

| 模块 | 数据与实现摘要 |
| --- | --- |
| 地图与数据 | VASSAL 4.6.0 印刷欧洲地图 155 地区、249 陆地邻接（17 山口）与 13 海域（`data/print-map.ts`）；112 张官方卡牌、30 枚有限宝藏池、王室/赞助/海船长/科技奖励/将领集中于 `src/virginQueen/data/`；欧洲/世界底图由 Natural Earth 离线生成；世界地图点位与邻接为近似数据 |
| 回合与发牌 | 完整 8 阶段循环（Card Draw → Diplomacy → Spring → Action → Winter → Marriage → Patronage → Victory）。按场景与入场回合发牌、计算抽牌修正与宝藏池补给/回洗、殖民地 2d6 掷骰与将领/船长/王室入场 |
| 外交与谈判 | 按 PAC3 外交表付费宣战（含西英可变费与跨宣战 `warCredit`）、小国评议与介入/孤立选择、小国激活/去激活、行动阶段宣战的立即海战、同盟限制、赎回/归还将领、让渡地区、赠牌/宝藏/雇佣兵与海军借调；结构化谈判桌见 `docs/vq-negotiation.md` |
| 春季与行动 | 秘密留 Home 牌（苏莱曼 2 张）、西班牙珍宝护航、英格兰海船长任海军将领、六人局 HRE 秘密宗教倾向、首都免费部署；行动阶段按 Impulse 轮转、宝藏延长行动轮（跨行动类型限制）、征募/造船/筑城/控区/清动荡与 17.1 实体兵力池上限（含新教休格诺/荷兰分池与被灭海军重建延迟） |
| 陆战与海战 | 陆军移动/海运/内河港（安特卫普、鹿特丹）、交互式陆军拦截与避战、退入要塞与续行、野战/围城/强攻/解围（含要塞留守兵种与撤退目的地选择）；海军移动、交互式海军拦截顺序/避战/撤退、港口战、欧洲与世界海盗、西班牙阿马达（含将领随舰与装卸）；正式局野战/强攻/海战均支持双方交互声明战斗牌（无交互上下文沿用自动结算） |
| 宗教与谍报 | 四大宗教区核心存在保护、18.5 交互式转化（6 降 5 抵消动荡、大/小转化与动荡分配）、新教叛乱；第 3 回合启用谍报（Plant Operative、Gain Intelligence、Assassination、English Catholic Rebellion）、耶稣会士生命周期与沃尔辛厄姆/斯塔福德嵌套响应 |
| 世界与境外战争 | 船长远征、殖民地、贸易风/危险航路 Navigation Check、环航、世界巡逻舰/要塞、世界海盗（含目标/奖励/宝藏/德雷克修复交互）、西班牙珍宝舰队袭击；波斯/波兰境外战争出兵、作战、增援与结束结算 |
| 冬季、婚姻与赞助 | 20.4 海军返港、陆军返营与损耗改选、世界船长返航、首都增补、摩尔人动荡、天主教联盟检查（20.10）；21.1–21.4 婚姻表、王室特殊加值、童贞女王 VP、老化与统治者死亡；22.1–22.2 艺术/科学赞助评级与科技奖励 |
| 事件牌与响应 | 官方 112 张卡已接入卡池与效果；多分支/目标牌由 `eventBranches.ts` 与 `eventTargets.ts` 提供按局势过滤的交互选项（无自由文本框）；支持大维齐尔、凯瑟琳、烽火、公历、斯塔福德、霍金斯、童贞女王取回与战斗牌窗口等响应阶段 |
| 多人局与教学 | Campaign/Tournament 2–6 人局（含激活强国归属、无席位强国禁外交、双人/三人/四人/五人组件移除与规则差异）；双人“勒班陀海战”教学（第 1–3 回合、#1–31 牌、禁入区限制、引导面板与教学专用响应流程） |
| 胜利与界面 | 即时胜利（军事、宗教、天主教叛乱）与年度胜利（标准 ≥25、第 4 回合起支配 ≥5、第 7 回合时限、历史回溯与 Impulse 平局裁定）；手机优先无组件库原生界面（`docs/virgin-queen/BOARD_UI.md`）、中英卡面与全量中文战报（`logText.ts`） |

## 二、已知简化与待补项

- **卡牌与事件**：#80 黑太后选项 1（法兰西刺杀）与选项 2（密探/间谍行动）已接入，选项 2 的两个密探落点均由玩家手选（不再自动补第二个目标），其余目标一直为手选；#34 调解的陆军将领移动已接入，被宣战方“可放骚乱于任意神罗本土地区”由对手在自己的响应阶段逐个选择，也可一键让程序补齐剩余（无席位或整窗放弃时同样自动放置）；#43 老练领航员标记随远征状态保存，殖民地过冬时清除（冬季/返航的其他清理点仍需逐张核对）；其他自由时点 Response/Event 组合及完整小国事件例外仍需逐张核对。
- **数据与规则近似**：
  - 世界地图点位与邻接为近似重建；20.4 船长“殖民地过冬”按回池处理。
  - 摩尔人单位以“奥斯曼正规军 + `morisco` 标记”近似表示（移动按距格拉纳达 2 格限制，不区分同格其他奥斯曼正规军）；圣约翰骑士团暂以 `independent` 单位表示。
  - 晚入场赞助人未在后续回合追加，赞助仅用开局名单；8 名无官方入场依据的将领以 `offMap` 保留永不自动入场；苏格兰 Deactivate 列表因扫描件颜色不清晰保持现状。
  - 13.4 续行（`continueMove`）仅接受非敌对目的地、不触发拦截/野战；海运期间拦截仍自动；20.4 同距返港不拆分编队、无舰队时海军将领回首都为近似实现；统治者死亡主要接入婚姻表 6/7（其他路径共用 `rulerStats`）。
- **界面与自动化待补**：
  - 结束面板/状态提示待补：已激活强国不提示“不参与军事胜利”；支配胜利仅显示静态门槛、未显示领先差距；VP 历史未标注平局裁决回合；未绘制新教地区仅在侧栏计数；天主教胜利未显示法/苏新教地区数；同行动多即时胜利未在结束面板并列说明。
  - 攻城、野战、海战、婚姻、刺杀、天主教联盟成立等完整 UI 路径尚未系统覆盖；`controlMarker` 仍靠大小写约定；长局自动推进驱动无法结算强制事件；新增 pass/外交限制、战报或 pending 窗口时需人工同步 `passBlock`、`diplomacyPolicy.ts`、`logText.ts` 与 `setActivePlayers`。

## 三、代码结构

```text
src/virginQueen/
  constant/       类型、规则常量、155 地区/13 海域、112 卡索引、将领
  data/           官方场景/卡牌/印刷地图/王室/赞助/船长/科技/将领与离线底图
  setup.ts / util.ts / moves.ts / game.ts  状态初始化、规则引擎、moves、阶段与 playerView
  negotiation.ts / negotiationMoves.ts     谈判桌（9.1）
  cardEvents.ts / eventBranches.ts / eventTargets.ts  多分支/目标事件与取消窗口
  espionage.ts / espionageTypes.ts         谍报、耶稣会士与英格兰天主教叛乱
  navalCombat.ts / combat.ts / interception.ts / piracy.ts / tutorialEvents.ts  战斗与教学响应
  ownership.ts / configuration.ts / tutorial.ts / logText.ts  归属、场景配置、教学与战报
  ui/             无组件库原生组件与 tokens.css/ui.css（见 docs/virgin-queen/BOARD_UI.md）
  components/     SVG 欧洲/世界地图、棋盘、面板与本地热座
```

## 四、测试与验证

```sh
./node_modules/.bin/tsc --noEmit           # 类型检查
./node_modules/.bin/jest src/virginQueen   # VQ 单元/集成测试
npx jest --testPathPatterns "tools/vq-sim" --testPathIgnorePatterns "/node_modules/" --runInBand
```

完整测试以 GitHub Actions（`.github/workflows/ci.yml` 的 `types`、`test`、`vq-sim-*`、`vq-browser`、`build`）为准。
