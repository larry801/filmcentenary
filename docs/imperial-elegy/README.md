# Imperial Elegy — 实现说明

**Imperial Elegy: The Imperial World at War, 1850–1920**（VUCA Simulations，设计 Michael Lorino）的网页实现。本文是总览与入口；各主题的权威文档如下。

## 文档地图

- [`RULES_COVERAGE.md`](RULES_COVERAGE.md)：逐条规则覆盖、自动裁定、未决解释与延期项。
- [`IMPLEMENTATION_STATUS.md`](IMPLEMENTATION_STATUS.md)：状态矩阵、模块接线、卡牌清点与数据修正、命令。
- [`CARD_EVENTS.md`](CARD_EVENTS.md)：122 张卡牌事件的逐卡记录。
- [`SETTLEMENT.md`](SETTLEMENT.md)：结算核对（人工确认/修正模型）。
- [`QA_EGYPT_AID.md`](QA_EGYPT_AID.md)：奥斯曼单人「埃及被法/奥结盟」排查（13.4.2 求援）。
- [`SCENARIOS.md`](SCENARIOS.md)：八个剧本的数据、剧本规则与新增方法。
- [`VISUAL_SYSTEM.md`](VISUAL_SYSTEM.md)：Diplomatic Archive 视觉规范与令牌来源。
- [`UI_CHECKLIST.md`](UI_CHECKLIST.md)：手工验收清单。
- [`MAP.md`](MAP.md)：地图与目标选择交互。
- [`TABLE_3D.md`](TABLE_3D.md)：3D 牌桌。
- [`NEGOTIATION.md`](NEGOTIATION.md)：谈判桌（11.0/11.1）。
- [`INVARIANTS.md`](INVARIANTS.md)：规则不变量。
- [`CORRECTIONS.md`](CORRECTIONS.md)：VASSAL 模块勘误与数据修正。
- [`ASSETS.md`](ASSETS.md)：资产来源与清单。

## 资料来源与优先级

1. `IE_playbook.pdf`：现行剧本册；战役设置、国家目标、卡牌说明与大战教学优先。
2. `IE_rule.pdf`：现行规则书（2026-03-20 勘误一并适用；其中 31.0（页 52）双方各剩一国、2.2.2/2.3（页 6）并列最佳分数等歧义按 [`RULES_COVERAGE.md`](RULES_COVERAGE.md) 记录的现行解释执行）。
3. `Imperial Elegy 1.1.0-beta.4.vmod`：VASSAL 模块，提供美术、印刷空间位置与战役存档交叉核对。

模块是 beta，存在已知制作错误；修正见 [`CORRECTIONS.md`](CORRECTIONS.md) 与数据中的 `source`/`correction` 字段。卡面文字据印刷面转录。

## 重现资产

```sh
python3 scripts/extract-imperial-elegy.py          # 发布资产 + 模块元数据
python3 scripts/extract-imperial-elegy.py --check  # 校验和检查
```

脚本读取 `.vmod`，复制美术到 `public/imperial-elegy/`，并生成：

- `public/imperial-elegy/manifest.json`：每个资产的路径、SHA-256、大小与尺寸（不含时间戳，输出稳定）。
- `src/imperialElegy/data/generated/module.json`：棋盘、区域、卡槽与图像。
- `src/imperialElegy/data/generated/campaign-setup.json`：解码后的 `campaign-setup.vsav`。
- `src/imperialElegy/data/generated/deck-entry.json`：牌堆放置，仅用于交叉核对印刷年代带。

促销卡 P1–P3 不发布；两张机器人参考表取自模块 `images/Chart Bot 1.png` / `2.png`，发布为 `charts/bot-pac-1.png` / `bot-pac-2.png` 并在 `referenceCharts/` 提供双语转录。

## 运行

```sh
yarn start          # Vite 开发服务器
yarn serve          # 构建 + boardgame.io 服务器（多人）
```

- 本地热座：<http://localhost:5173/localIE>
- 单人（选择一个列强，其余五个为规则 34 机器人）：<http://localhost:5173/localIE/solo>
- 印刷棋面（静态 1:1）：<http://localhost:5173/board/imperialElegy>
- 3D 牌桌：在地图“视图 / View”菜单切换 `3D`，选择会被记住。
- 全屏地图：地图取景栏或轨道条上的 `⛶`，或按 `f`。
- 在线建局：`/imperialElegy`；加入/观战：`/join/imperialElegy/:matchID/:player` 或 `/spectate`。

席位顺序固定（4.3）：**GE、UK、FR、AU、RU、OT**（0–5）。本地热座始终挂载六个客户端，切标签不会重开对局；`1`–`6` 或 `[` / `]` 切换席位。

### 单人

`/localIE/solo` 每列强一个单选项，可选剧本与 Scenario 4 的 “No GW” 修正；**开始单人** 写入 `{power, scenario, noGw}` 并进入 `/localIE/solo/play`，只挂载所选列强与五个无界面机器人客户端，不显示热座壳与席位条。单人桌唯一的真人席位在外交阶段开始时自动结束谈判（其余席位都是机器人），不再需要手点「结束谈判」。**新游戏** 确认后回到 `/localIE/solo`。

热座壳的 **新游戏**（`ie-seat-setup`）先弹出 `ie-new-game-dialog`，确认后进入席位设置；`ie-back-to-match` 可返回原对局，只有 `ie-start-match` 才会开新局。`/localIE?solo=1` 预勾 P2–P6 机器人；`/localIE` 默认六个人类席位。

### 在线 2–6 名真人

在线对局始终建立六个座位（每个列强都有手牌、牌堆与国民特性），大厅只选择 **真人数量**（2–6），其余为机器人：

- 建房面板（`src/components/create-match.tsx`）预览哪些列强是机器人（席位顺序尾部），提交 `{numPlayers: 6, setupData: {bots: [...]}}`。
- `configuration.ts` 负责切分（`parseBotPowers`、`humanPowers`、`validateIESetupData` 等）；少于两名真人会被拒绝（单人是独立入口）。
- `engine/setup.ts` 写入公开的 `G.bots`：机器人席位只读并显示横幅，大厅标 🤖，加入页只给真人席位邀请链接。
- 服务器由 `src/game/ieBotDriver.ts` 驱动机器人：每个机器人以独立身份入座（阻止真人占座），每次状态变化后询问 `botDecision`，以该席位身份派发；连续三次被拒则走阶段的退出 move。`server.ts` 把它接到存储与频道。

允许任意席位成为机器人或中途交接收回（`toggleBotSeat`、`moves.ts#setSeatBot`）。

### 结算核对

单人、热座与在线局在战斗和标注的引擎选择后自动暂停等待共同核对，详见 [`SETTLEMENT.md`](SETTLEMENT.md)，无需设置开关。

### SVG 卡面

`components/CardFace.tsx` 用内联 SVG 绘制 100 张行动牌、12 张本土牌、10 张大战牌与 49 张国家目标；不请求位图或外部字体。卡面只显示当前界面语言；检查器底部的 **英文原图 / Original card image** 按钮切换到英文扫描件并可切回（中文卡面），内容按需加载。21/82 号牌与 22 号目标的补充原始扫描已发布（见下），检查器与卡牌表仍可绘制本地化矢量卡面。

### 卡牌选择

规则要求“选一张牌”时显示印刷卡面而非武器按钮：外交本土牌、结束阶段国家目标抽留、战斗窗口（A043/A058–A062、GW-03–GW-06）与暗拍。同一牌有多种印刷模式时（A066、英国拍卖两面）保留一张卡面、每种模式一个按钮；A061 两条合并为一次打出。`components/CardChoice.tsx` 为共享封装，`HandChoices` 与 `PendingPanel` 共用。

两类移动是 **随机抽牌而非选择**，不显示卡面：准备阶段随机弃牌换 +1 稳定、11.1 协议转交。两者都由 `ctx.random` 在规则指定时点结算（弃牌立即，协议在外交关闭时），排除强制事件与本土牌。

### 必选与可选

本土牌与国家目标抽留是必选；准备阶段稳定弃牌与 11.0 展示是可选。界面区分两者：必选项为金边并在摘要中命名步骤（`尚未选择本土牌`、`需要选择卡牌`）；可选项为虚线框加 `可选` 标签，并说明如何跳过。`handChoiceAvailability` 返回 `{required, optional}`，摘要与手牌指针共用。

### 回合面板与桌面布局（≥768 px）

72 px 左侧导航（`DesktopNav.tsx`）直接打开右侧栏（`TurnPanel.tsx`）的页面；地图占据中间。再次点当前页或关闭按钮可把宽度还给地图。全屏且关闭侧栏时由紧凑地图控件接管。导航工具区另有**玩家面板**按钮（`ie-nav-panel`），与档案栏共用右列并互斥：打开面板时收起档案栏，点档案页则收起面板。玩家面板分为「我的面板」（本席位`PlayerMat`）与「各国总览」（六国卡片）两页；观战者只有公开的各国总览。两页在同一个正文滚动容器内各记各的滚动位置，桌面关闭后仍挂载以保留位置。手机使用底部 dock 与 Orders 页签选择。

- **Orders**：
  - **Actions**（`ie-orders-tab-actions`）：空间名与控制、合法行动（按费用排序，每项只渲染一次）、不可用行动折叠在 `ie-unavailable`（保留印刷原因；折叠状态记忆在 `ie_show_unavailable` 与显示菜单）。
  - **Space**（`ie-orders-tab-space`）：控制、标记、要塞、平定、关键区类型、连接、补给与只读单位片；单位按钮留在 Actions（`ie-unit-<id>`、`ie-select-stack`）。
  - **Influence**（`ie-orders-tab-influence`）：8.0 MPIT 矩阵与 33.x 国家行动。
  - **Deals**（`ie-orders-tab-deals`）：11.0/11.1 谈判桌（明牌、单向 `给出/获取` 表单、收件箱与确认/拒绝/还价/撤回、本回合协议）；仅外交阶段，收到提案时提前展开。包括 9.1 结束谈判与打开本土牌步骤。
  - **Naval**（`ie-orders-tab-naval`）：两栖突击、海运、拦截；拦截窗口会提前展开。
  - 页面保持挂载（非活动页 `hidden`），共享 `useSpaceActions` 计算；待决事项、战斗或结果替换 Orders 正文。
- **Hand**：仅当前席位可见的手牌与操作。
- **War**：宣战、战壕板、有限战争与大战面板。
- **Log**：公开历史，最新在前。

两个必选卡牌选择为对话框（`CardChoiceModal.tsx`）：本土牌从 `ie-open-home-card` 打开（9.1 先谈判后选牌）；每个在场席位按 `ie-finish-negotiation` 后才开放，可选择暂不选择但持续欠选。单人桌中唯一的真人席位在阶段开始时已自动结束谈判，按钮不会出现。国家目标选择自动弹出，继续则保留第一张。本席位欠下的决定也以对话框（`DecisionModal.tsx`）覆盖棋盘，正文仍在后面挂载；其他席位的决定、战斗与终局比分留在 Orders 正文。其他席位的决定会在席位条、面板标题、dock 摘要与 `ie-seat-alert` 中具名，热座提示带 `前往`。

本土牌固定在手中最前（`pinHomeCards`）。桌面导航是纵向 `tablist`，支持方向键、Home/End。面板保留 `ie-dock`、`ie-dock-summary`、`ie-pending`、`ie-command-cp` 等 id。

行动阶段唯一出口是 `pass`（12.0）：未用行动轮时显示 `停牌`，已出牌或存入 CP 后显示 `结束行动轮`；只有未用形式受“0 或 1 张手牌”限制。没有 `endImpulse`。每行动轮只能出一张牌（12.0），`playCard` 与 `cardAvailability` 共用 `impulseAlreadyUsed`；强制事件的 2 CP 即该行动轮预算，不能再出第二张牌。强制事件只保留一个事件按钮（A105 例外保留两个按钮）。

**状态行**（`TrackStrip.tsx`，44 px）是唯一常驻框架：回合与年代、当前步骤与行动方（步骤标签的 `?` 打开对应规则）、热座席位标签、本方 VP/稳定/人力/工业、世界紧张点与“3：禁战”、五个同盟框、当前有限战争、手机 CP 徽标、`?` 与菜单。大战爆发后改为 `GW n`，隐去紧张点与同盟框。热座壳控件位于该菜单内，不再有第二条顶栏。

**地图**（`MapPanel.tsx` / `map.tsx`）占据原面板列宽度；**浮动条**（`MapHud.tsx`）在左下保留席位、选择、Orders、Hand、显示、规则与日志入口，全屏时也提供玩家面板开关（`ie-map-hud-panel`）；**玩家面板**（`PlayerPanel.tsx` / `PlayerMat.tsx`）显示本席位面板与六国总览：顶部只有一个印刷面板入口（`ie-mat-display`），随后是国家特色条与规则、紧凑的数值摘要（VP、稳定、人力、工业等）、可折叠的详细轨道（`details[data-testid="ie-mat-details"]`）与完整个人信息（目标不截断）。**Orders 面板**宽至 348 px，选单位或待决时打开，关闭时 `inert`。**手牌**（`HandTray.tsx`）为底部可滚动扇面，悬停放大、拖到合法区域或点击进检查器；展开可查看目标、展示牌与 CP 链，热座中每位玩家需自行翻开手牌。**参考抽屉**（`ReferenceDrawer.tsx`）从锚点打开，只含 CRT/费用/流程表、分数、图表与日志等参考资料，不再含玩家面板或六国总览；十一张印刷图表用 `ChartLightbox.tsx` 全屏查看；MPIT 矩阵在 Influence 页（`MpitPanel.tsx`），不在抽屉。

空间行动统一由 `spaceActions`（`actionAvailability.ts`）计算：合法行为带费用按钮，被拒行动折叠在 `ie-unavailable` 并显示原因；不可逆操作经 `ConfirmButton.tsx` 两次点击（出 CP、事件、停牌/结束、结束外交、继续、宣战）；投降保留独立确认；其他操作读取 `confirmActions` 偏好（默认开启，失焦、Esc 或 5 秒后解除）。所有拒绝经 `doAction` 包装提示 `ie-toast`（本地等 400 ms、远程等 4 s 看 `_stateID` 是否推进），避免静默失败。

### 手机（<768 px）

单列布局：44 px 状态行（步骤、席位标签、CP）、地图、唯一底部 dock `ie-mobile-dock`（`data-open`、`data-expanded`、`data-tab`、`data-decision`）。dock 栏含开关 `ie-mobile-toggle`、半屏/全屏 `ie-mobile-expand` 与页签 `orders|hand|panel|log`（战时加 `war`）；关闭 44 px（有待决时 56 px）、半屏 40 dvh、全屏 `calc(100dvh - 140px)`，短屏（≤699 px 高）为 44 dvh / `100dvh - 120px`。各页保持挂载，切换不丢状态。Panel 页在 `TurnPanel` 内渲染粘性分页条（我的面板 / 各国总览，按钮至少 44 px）与唯一的正文滚动容器，两页各自记忆滚动位置；非 Panel 页仅隐藏正文而保留挂载。Hand 与本席位面板仅本席位可见；观战者只有 Orders、Log（战时有 War）及 Panel 的公开六国总览。Orders 页签粘性分段控件；矩阵数值 44 px 触控目标。有待决/战斗/结果时 dock 自动开到半屏的 Orders，折叠后显示 `ie-mobile-decision-peek` 提示条，打开高度上限 50 dvh 且禁用全屏；☰ 菜单为整宽面板。手机上的决策/选择/结果弹窗是贴底全宽抽屉，顶栏收起必选提示文案、按钮保持 44 px，正文是唯一滚动容器；参考抽屉的关闭按钮 44 px、六个页签排成 3 列 × 2 行；图表灯箱顶栏折成两行，印刷原图可切换 1× / 2× / 3×，放大后在灯箱内原生滚动平移。

## 数据布局

```
src/imperialElegy/
  types.ts               可序列化游戏状态
  game.ts                阶段、playerView、moves
  moves.ts               校验后的 moves
  configuration.ts       固定席位与剧本列表
  constant/spaces.ts     地图空间、连接、港口、家乡
  constant/powers.ts     玩家面板、轨道、国民特性
  constant/cards.ts      卡牌/效果类型
  constant/cards.data.ts 100 行动牌、12 本土牌、10 大战牌
  constant/goals.ts      49 张国家目标
  constant/setup.ts      战役开局设置
  engine/                规则、牌堆、效果、待决、战斗、大战、胜负
  engine/limitedWar.ts   战争目标、先手、胜负、条约
  engine/treatyChoice.ts 条约选项/空间决策
  engine/greatWarFlow.ts 大战规划/机动/奖励/同盟/冬季
  engine/characteristics.ts 国民特性决策
  engine/nationality.ts  主体/少数民族辅助
  engine/combatCards.ts  数据驱动战斗牌
  engine/privacy.ts      playerView 脱敏
  engine/economy.ts      年代/CP 链/工业/预备辅助
  components/            轨道条、回合面板、面板、抽屉、手牌、地图
```

`engine/greatWar.ts` 保留一次性大战规则（危机、爆发、意大利、胜利），实际回合循环在 `greatWarFlow.ts`。

## 验证

```sh
./node_modules/.bin/jest src/imperialElegy
./node_modules/.bin/tsc --noEmit
./node_modules/.bin/tsc -p tsconfig.server.json
yarn build
yarn test
yarn test:e2e
python3 scripts/extract-imperial-elegy.py --check
```

测试中不要用固定 `setTimeout`/`waitForTimeout` 等待状态：套件读取 `_stateID` 变化（如 `campaign.test.ts#settle`），Playwright 等待具体状态。完整结果以 GitHub Actions 为准。IE 浏览器覆盖为 `e2e/ie-map-actions.spec.ts`、`e2e/strip-menu.spec.ts` 与 `e2e/table3d.spec.ts`；其余由 Jest 组件套件与设计门禁（`yarn ie:tokens:check`、`yarn ie:contrast`）覆盖。

## 资产与库存

- 已发布资产 **506** 个：2 张地图、6 个玩家面板、11 张参考图表、4 个牌背、312 个计数片、100 张行动牌面、10 张大战牌面、12 张本土牌面、49 张国家目标面（行动牌 21/82 与目标 22 为补充原始扫描，源文件在 `scripts/imperial-elegy-supplements/`）。
- 100 张行动牌（13–112）：57 事件、23 强制、12 响应、7 战斗、1 强制响应；CP 24×1、53×2、18×3、5×4。
- 12 张本土牌（每强国 2 张，3 CP 事件）；10 张大战牌（均 1 CP）；49 张国家目标（战役卡池 48，AU NG-31 仅剧本用）。
- 印刷年代带：1850s 58、1870s 11、1880s 10、1890s 8、1900s 13；回合 1–7 标签为 1850s–1910s，1860s 与 1910s 为空标签带，因此每回合新增 58/0/11/10/8/13/0。详细清点与数据修正见 [`IMPLEMENTATION_STATUS.md`](IMPLEMENTATION_STATUS.md)。

## 实现边界摘要

完整逐条记录见 [`RULES_COVERAGE.md`](RULES_COVERAGE.md) 与 [`IMPLEMENTATION_STATUS.md`](IMPLEMENTATION_STATUS.md)。主要限制：

- 条约受益方限于独立小国，不允许任意中立小国。
- Powder Keg/Balkan Wars 第 2 步掷出国际会议同样按规则中止爆发、WTT 回 4 并恢复引发牌余文；部分行只有在引发牌实际提高 WTT 时才可达。
- 18.7/19.7 撤退在一个以上合法目的地/分配时打开玩家选择，仅唯一合法目的地自动结算；超过 512 种组合时改为逐单位待决选择。25.5/25.6 的机器人默认选择仍由引擎确定性裁定并在日志中以 `engineDefault` 标出；真人席位的 25.5 补抽每轮独立重洗、抽后暂扣、选择后才放回未留目标，牌堆不足与空堆均有中英文日志，选项显示印刷 VP，结算时公开所计目标。
- 素材：模块缺失的 A021、A082、NG-22 三张牌面已由补充原始扫描补齐并逐项核对，不再有文字重建卡面（详见 [`CORRECTIONS.md`](CORRECTIONS.md)）。
- 架空大战第 2–5 步均为真实 setup 待决：建设点、按 GW 先手顺序/LoC 的未控制关键区选择（英国每次 2 个）、按最终关键区设置人力，以及按席位私密暂存并在全员完成后统一公开的秘密单位部署；历史大战教学的 Fiji 以离图控制标记状态保存并显示，`Mediterranean` 在 playbook 页 7 未指明海域框，按裁定采用西地中海（Malta 所在框）。
- 大战联运的两支分队可分盒出发，但途中拦截仍要求先会合；两栖/海运装载与航行在同一行动轮完成。
- 已进入大战的联合海军操作可分工，但 19.1 延续需同队移动；航路与港口数据为印刷地图的转录。
- 促销卡 P1–P3 与印刷 Quick Start 教程脚本不在范围；两张印刷机器人 PAC 已发布并双语转录，B1/B2 的 BDIT（含 OT 埃及脚注与并列目标掷骰）、2 CP 小国同盟、自动绥靖必成与其 2 CP 费用、BMPIT 单次行动轮单一目标与双骰投意大利、Priority 2 修正 DRM、放置并移除外交、各强国本土牌选择、各强国战争目标、GW 守方陆军步数领先 4 步以上不进攻、Priority 2 军队子骰、自动工业化与 34.5 排除已交叉核对（`botBdit.test.ts`），剩余近似（保护受威胁首都等战时/GW 细化、GW 每减员军团 +1 DRM、仅 +1 DRM 以上才进攻）详见 [`RULES_COVERAGE.md`](RULES_COVERAGE.md)。
- 25.5 对机器人沿确定性默认（最高印刷 VP）；34.1 与 25.5 的交互为记录在案的规则歧义。25.5 计分按爆发时稳定度快照修正一次，现有事件对 `vp` 的负修正已计入；仓库没有独立的 −1 VP 标记或 GE/RU 特性改 NG 分的印刷来源，故不另造机制。
- 33.4 梅特涅遗产按剧本首回合触发：战役/1850 教学第 1 回合、1870 第 3 回合、1880 第 4 回合。
- 2026 规则审计修复见 `RULES_COVERAGE.md` 末尾与 `rulebookAuditFixes.test.ts`；17.1/29.1 的 TSRR 共用者印刷差异按各自步骤执行（17.1 含俄国战时盟友，29.1 仅俄国），详见 `RULES_COVERAGE.md`。
