# Imperial Elegy — 界面：视觉、版面与验收

规则见 [`RULES.md`](RULES.md)，卡牌见 [`CARDS.md`](CARDS.md)。本文规定视觉令牌、桌面与手机版面、地图与 3D 牌桌、谈判桌，并给出手工验收清单；移动控件或测试 id 的视觉改动视为该改动的失败。

## 1. 范围

覆盖 `/localIE` 本地热座（含机器人）、`/localIE/solo` 单人、在线 2–6 人、观战、`/board/imperialElegy` 印刷版图与手机 390×844 / 320×568 布局，中英双语。规则引擎行为不在本清单内（见 [`RULES.md`](RULES.md)）。`data-testid` 指对应元素，可在控制台用 `document.querySelector('[data-testid="…"]')` 定位。

## 2. 色彩、字体与令牌

- 棋面配色：深绿毡面 `--ie-felt`（`#142F29`）、象牙纸 `#F3EBD8`、墨色 `#29271F`、黄铜装饰 `--ie-gilt`（`#B99A5C`）、朱红决策印 `--ie-overprint`（`#99392E`）。`--ie-brass` 是旧命名，现为纸面上的深绿色主操作色。
- 标题用衬线/宋体（`--ie-font-display`）；控件用系统无衬线字体与等宽数字。CJK 行高由 `[data-locale="zh_CN"]` 覆盖，不复制选择器。
- 所有色值只存在于 `src/imperialElegy/design/tokens.json`；其他文件不得手写十六进制色值。圆角只用于印刷点数、计数片、按键字形与相机摇杆。Three.js（3D 牌桌）读取同一组自定义属性，`table3d/palette.ts` 不含字面量。

```sh
yarn ie:tokens        # 由 tokens.json 生成样式（00-tokens.generated.css）
yarn ie:tokens:check  # 检查生成文件未漂移
yarn ie:contrast      # 校验全部文本/边框/布面环对比度
yarn ie:table:check   # 3D 派生纹理校验和
```

## 3. 对比度契约

- 正文文本在其实际底色上达到 4.5:1，大字号与图形边界达到 3:1；布面环形选中/目标色在毛毡上达到 3:1。`scripts/check-ie-contrast.mjs` 从 `tokens.json` 计算，不手写数值。
- 印刷图上的国名等装饰文字同样按令牌取色，不得用字面量十六进制加透明度（旧实现因此降到 1.65:1，门禁看不到，见 `mapContinentLabels.test.ts`）。
- 门禁读取 `tokens.json`，因此新增颜色必须先入令牌再使用。

## 4. 版面

- `70-archive.css` 定义共享棋盘与桌面档案栏；`90-phone.css` 在 768 px 以下接管手机布局。样式按有序层拆分，`imperial-elegy.css` 是唯一导入点。
- 桌面：72 px 左侧导航（`DesktopNav.tsx`）打开右侧栏（`TurnPanel.tsx`），地图占中间；侧栏宽度 `clamp(320px, 27vw, 420px)`，可折叠收起。顶部时间线 56 px，棋盘只有两行（状态行 + 牌桌）。手牌**浮在地图下缘**、不占行（`ie-hand-bar` 是 `.ie-map-stage` 内的浮层，只对私席渲染，观战者/机器人席位没有），且**不画托盘头**：收起时只是地图右下角、图例上方的一小叠卡背（`ie-hand-toggle` 的 `ie-hand-stack`，`ie-tray-toggle` 开合；张数徽标 `ie-hand-stack-count`，大战爆发后隐藏），没有任何标题或 chip 文字；3D 牌桌视图（`.ie-map-stage[data-legend="true"]`）把卡堆抬到图例条上方：3D 图例条高 33 px、距地图底边 60 px，卡堆底边据此再留 16 px 间隙（`calc(60px + 33px + 16px)`），二维平面图不改，仍按 `bottom: 40px` 落地；3D 图例条的手势提示移到条末（仍在 DOM 中），地图容器窄于 700 px 时由容器查询隐藏；展开时从地图下缘升起 `clamp(220px, 34dvh, 360px)` 的浮条（边框、圆角与阴影由 `.ie-hand-surface` 承担）、内部滚动，浮条右上角一枚关闭 chip（同一个 `ie-tray-toggle`，`ie-hand-close`），`Esc` 先收它；全屏地图里卡堆也留着，HUD 的 Hand 按钮是第二个入口。浮在地图上，所以开合都不改变地图尺寸；1440×900、1280×720、1024×640 下无整页滚动条。右栏只有 Orders / War / Log 三页（Hand 不再是档案页）。浮条正文顶部一行 quiet meta（张数 `ie-hand-count`、CP 链、已存/预约/响应/工业 chip）与谈判引导，取代原来的头部；手机 dock 仍保留托盘头。展开时手牌是**横向扇形**（`HandTray` 的 `fan`，`40-cards.css` 的 hand fan 段）：每张牌是完整卡面瓷砖，端点按位置微倾、彼此重叠、按宽度横向滚动；悬停或键盘聚焦时瓷砖摆正、抬高，卡脚浮出「作为 CP 打出 / 打出事件」两个印刷出法；点击瓷砖把它钉住（`data-pinned`），浮条临时增高到 `clamp(300px, 46dvh, 440px)` 并改为该牌整页——卡面、放大（`ie-card-zoom` 开检查器）与全部操作；再点收起回到扇形与原高度。托盘在收起时保持挂载，所以折起不会丢掉已展开的牌。卡面沿用显示菜单的 svg/print 偏好，`ie-card-cp`／`ie-card-name` 等 test id 不变。六国席位条 `ie-seat-strip` 在 ☰ 菜单的「席位」小节（两列网格，选中后菜单关闭），键盘 `1–6`、`[` `]` 照常切席。状态行（`TrackStrip.tsx`）44 px 是唯一常驻框架：回合与年代、当前步骤与行动方（步骤标签的 `?` 打开对应规则）、本方 VP/稳定/人力/工业、世界紧张点与“3：禁战”、当前有限战争、手机 CP 徽标、`?` 与菜单；大战爆发后改为 `GW n`，隐去紧张点。（同盟轨与 MPIT 不在状态行，见 6.1 的 `ie-tracks-panel`。）
- 只有一个回合引导：桌面在国势摘要下，手机在地图上（`ie-next-bar`）；折叠档案或全景时仍可用，无第二排阶段按钮。
- 手机：单列布局，44 px 状态行 + 地图 + 唯一底部 dock `ie-mobile-dock`（`data-open`/`data-expanded`/`data-tab`/`data-decision`；关闭 44 px、有待决 56 px、半屏 40 dvh（短屏 ≤699 px 高为 44 dvh，且半屏不超过 `100% - 216px`，给地图留底）、全屏 `calc(100dvh - 140px)`）。状态行只印当前阶段，且必须整条读全：条内间距为零、年代/紧张点/CP 的内边距收紧，320 px 下阶段按钮仍有 44 px；英文阶梯的较长标题（`Demobilization`、`Victory & treaty`）在按钮内折行，不省略。dock 页签 `orders|hand|panel|log`（战时加 `war`），各页保持挂载；手牌行在手机上可折行——卡名占首行，被禁原因在放不下时整行落到第二行，不再被省略号截断（桌面行仍是单行、扇形瓷砖不变）。☰ 菜单里每个控件（含「交给机器人托管」与键盘快捷键折叠行）至少 44 px。拖拽 dock 顶栏上下各 40 px 落一档（关→半屏→全屏，反之亦然；有待决时封顶半屏，`data-dragging` 期间取消高度过渡），抽屉正文左右滑 56 px 且水平位移大于垂直两倍时前后翻一页，首尾不循环；两者都只是按钮（收起/全屏、页签）之外的附加通道，手势落点若落在表单控件、按钮或可横向滚动的行上则不启动。手机取景条 `.ie-map-views`（视图 / 查找）有纸面底色 `--ie-paper`、阴影与圆角，不再直接浮在地图原图上；状态行里的行动方代码 `.ie-track-step-power` 是 12 px 半粗徽标（手机收窄其内边距，给阶段按钮留足宽度），而不是继承字号的裸文本。
- 开局设置页（`/localIE` 的新游戏屏与 `/localIE/solo`）同属手机布局：机器人席位两列（≤360 px 单列）、列强与难度各一整行、剧本与 “No GW” 整行，条目与开始按钮均 ≥44 px；320 px 无横向滚动。
- 手机弹窗（`Modal` 的 `ie-choice-modal`、`ie-decision-modal`、`ie-battle-result-modal`、意大利表与结果弹窗）是贴底全宽抽屉：顶栏、底栏按钮至少 44 px，必选提示文案视觉隐藏但保留无障碍文本，正文是唯一滚动区。卡牌检查器（`ie-card-inspector`）同样是贴底抽屉，但限高约 60 dvh 且自身是唯一滚动区：标题与关闭按钮、操作按钮在首屏，卡面滚动可达，上方保留地图；桌面仍是右侧整高抽屉。参考抽屉关闭按钮与 6 个页签（3 列 × 2 行）同为 44 px；图表灯箱顶栏折成两行，印刷原图可 1× / 2× / 3× 缩放并在灯箱内原生滚动平移。
- 页面切换由共享 `mobileTab` 状态驱动；地图保持挂载，各页保留自己的滚动容器。隐藏的热座客户端继续驱动机器人，但不渲染私有页面。最小字号、圆角、阴影、动效与焦点样式以 `tokens.json` 及其检查脚本为准；`prefers-reduced-motion` 下禁用过渡、悬停上浮与欠决脉冲。
- 安全区：`index.html` 的 viewport 带 `viewport-fit=cover`，`.ie-surface`、全屏地图、印刷版图页与站内顶栏/抽屉按 `env(safe-area-inset-*)` 让位；`calc(100dvh - 48px)` 的偏移把状态栏 inset 一并减掉（顶栏含该 inset），VQ 的 `--vq-appbar-height` 同步。手机上棋盘内所有 `select`、`textarea` 与非勾选类输入框为 16 px，避免 iOS 聚焦时放大整页。
- 打开棋盘时 `body` 带 `ie-chrome-merged`，`.MuiAppBar-root` 不可见，`.ie-local` 为 `100dvh`；站内导航在 ☰ 菜单（`ie-site-menu`、`ie-site-home`、`ie-site-locale`）。

## 5. 图标、控件与提示

- 图标为单一家族内联 SVG（16 × 16、1.5 px 描边、`currentColor`），无其他可访问名称时需 `aria-label`（`components/Icon.tsx`）。
- 主操作至少 44×44 px，长标签换行。二次确认由 `ConfirmButton.tsx` 两次点击（出 CP、事件、停牌/结束、结束外交、继续、宣战）；投降独立确认；其他操作读取 `confirmActions`（默认开启，失焦、Esc 或 5 秒解除）。
- 读记录时的提示延后（`ie_defer_while_reading`，默认开启）：停在记录页时，他人席位的待决不再把手机 dock 切到指令、也不再把桌面档案栏顶开；战报与结算结果（战斗、城市之光、意大利表、平定、工业化、8.6 同盟结算、掷骰结果）暂不弹出，离开记录页后按 `dismissed*` 正常补弹一次。「正在读记录」唯一由 `components/readingPrompts.ts` 判定（手机＝Log 页签且面板展开；桌面＝档案栏 Log 页签且玩家面板未覆盖；参考抽屉 `rules:log` 亦算）；本席位自己的必选决策、强制结算核对不受影响。☰ 菜单的 `ie-defer-while-reading` 关闭即恢复即时弹出。
- 掷骰结果提示（`components/rollNotice.ts`）：引擎每次掷骰都会写日志，棋盘把这条日志说出来，而不是让花钱掷骰的席位只去翻记录。花钱或丢位置的四项用结果弹窗（`RollNoticeModal.tsx`，`ie-roll-modal`、`ie-roll-dismiss`、`ie-roll-<logKey>`；正文是日志原句＋关键数）：放宽公民权（`auCitizenshipRoll`）、天佑沙皇的西伯利亚铁路（`godSaveTsrr`）、意土战争（`italyOttomanWar` 的 `won`/`lost`）、GW #2 意大利参战（`gwMajorEntry` 有骰点的行）。其余只写日志的掷骰用轻提示 toast（标题按 `ROLL_NOTICES`，正文即 `logText` 原句）：动荡局势、苛刻条款、小国参战/拒绝、事件反噬、拦截、避战、冲动的统治者、求援掷骰、意大利爆发判定、25.2.2 爆发同盟、美国内战、殖民战争、危机表（跳过 `impossible` 的 0 点行）、8.2 意大利随机换框（仅 `random: true`）。已有结果弹窗的战斗/城市之光/意大利表/绥靖/工业化/同盟不重复弹（`EXCLUDED_ROLL_KEYS`，`rollNoticeCoverage.test.ts` 解析引擎源码，新增掷骰键必须进表或进排除表）。归属：有 `power` 的只弹给该席位；无 `power` 的是桌面公开掷骰（美国内战、危机表、殖民战争、25.2.2、25.3、求援掷骰）弹给所有席位。弹窗按条目 id 记录关闭、重连后仍补弹未关闭的一条（与战报同约）；toast 用挂载水位，重连不重播旧骰；热座换席位时两者都按席位重置；机器人席位自己掷骰不弹。
- 掷骰前概率提示（`engine/diceOdds.ts` 只做算术、不掷骰、不写状态）：战斗面板在 `attackerRoll` 未记录时于 DRM 列表后渲染 `BattleOddsTable.tsx`（`ie-battle-odds`、`ie-battle-odds-row-<min>`、`ie-battle-odds-summary`、`ie-battle-odds-mines`）：逐印刷 CRT 差值行列出「攻损／守损、胜方、概率%」，末尾汇总攻方胜率、决定性概率与攻方/守方期望损失；`battleDrmTotals` 已含精英加值与兵力点优势，表不重算；A080 机枪下限按重新加权的骰面计（双方各自），18.8 海军决胜双倍、战壕 +1 与已记录的 `battle.mines` 计入，仍未掷的水雷单行注明「另计」。绥靖行（`pacify`/`pacifyA065Marker`）在 `SpaceAction.hint` 里写 `2d6 需 N+（约 X%）`（A65 版按标记 −1 后计）。手牌区工业化按钮旁 `ie-industry-odds-<id>` 写「需 N+（约 X%）」或「自动成功」；12.13.1 奥斯曼的「工业化」控件与赔率都不画（`cardAvailability.showIndustry`，检查器列欧洲化原因），其余禁用态（本轮已出牌、槽位已占）仍画禁用按钮与标题。AU 公民权提示在「掷 N+（难度…）」后追加百分比。拦截与避战选项的 label/labelZh 内嵌「掷 N+（约 X%）」。危机表 `crisis` 决策用 `details`/`detailsZh` 列六面结果（`engine/crisisOdds.ts`；会议已用时重掷归一化）。百分比一律「约 X%」；预览只读公开状态，绝不把隐藏字段带进敌方视图。
- 所有拒绝经 `doAction` 包装提示 `ie-toast`（`role="status"`、`aria-live`）；本地等 400 ms、远程等 4 s 看 `_stateID` 是否推进，避免静默失败。
- 提示带「查看记录」（`Toast.tsx` 的 `action`、`ie-toast-action`，标签由 `toastLogAction` 按语言给）：掷骰提示与随机弃牌提示都带自己的日志条目 id，按下即关掉提示并跳到记录页（手机先展开底栏）、展开该条目所在的回合（即使不是最新回合）、高亮并滚动到该行（`ie-log-focus`、`data-focused="true"`、`tabIndex=-1` 供读屏器落到该句），约 9 秒后取消高亮。拒绝提示没有日志行，所以不给此按钮；该提示停留 8 秒（普通提示 4.5 秒），鼠标悬停时不计时。
- `?` 打开规则参考（`referenceShortcut.ts`）：桌面就地展开、手机打开对话框；参考抽屉（`ReferenceDrawer.tsx`）只含 CRT/费用/流程表、分数、图表与日志，不再含玩家面板；`ie-chart-<id>` 打开全屏灯箱（`ie-chart-image`、`ie-chart-close`），焦点初始在关闭按钮并困在框内。
- 桌面导航是纵向 `tablist`，支持方向键与 Home/End；☰ 菜单里的席位条整体只占一个 tab 停靠点（roving tablist），选中一个席位即关闭菜单并把焦点交回该席。地图画布只在存在合法目标时是 tab 停靠点，合法目标以屏外按钮（`ie-space-*`）暴露给读屏器，避免上百个 Tab 停留点。

## 6. 棋盘界面

### 6.1 面板与页签

- **Orders**：`actions`（`ie-orders-tab-actions`，页首是 33.x 国家特殊行动 `ie-national-actions`：FR 重建祖阿夫、AU 改革/扩大公民权/吞并、RU 西伯利亚铁路与「东方野心」，都不需要地点且只列合格目标；AU 改革与公民权的民族下拉只列尚未获权/入籍的民族，空候选时下拉禁用并给出空状态原因，按钮下另有 `ie-action-reason` 行写明拒绝原因。其下只排一列：`ie-orders-heading` / `ie-actions-space` 一行给出地区名、控制方与唯一一份 `ie-orders-heading-count`：该计数有三种取值——本席位可行动时印「N 项可做」，本阶段仍可由该席位操作（准备、外交、结束等 `canPhaseAct` 阶段）时印阶段名（如「准备阶段」），只有观战、机器人或非本方行动轮才印「只读」；单位选择只在本地区有己方单位时出现；`ie-action-available` 是唯一一份可做清单，按费用排序、每项渲染一次，按钮整行、名称在左费用在右，最便宜的一项填色；分节标题只写「可做行动 / Actions」，不再重复数量，数字只留在页首 `ie-orders-heading-count` 一处（清单的 `data-count` 与它同源）；无需地点的行动也并入同一清单，以 `ie-spaceless-spaceless` 小标签区分；不可用行动折叠在 `ie-unavailable` 并保留印刷原因，折叠状态记忆在 `ie_show_unavailable`；`ie-action-foot` 只在有事件赠予 CP 时出现，剩余 CP 与已选单位回显分别留给 `ie-command-cp` 与单位选择器）、`space`（共享顶部地区信息行，正文从地区类型开始，只读控制/标记/要塞/平定/连接/补给与驻军片 `ie-space-unit-<id>`）、`deals`（谈判桌，仅外交阶段）、`naval`（`ie-amphibious`、`ie-naval-transport`、`ie-naval-intercept`）。行动/地区页之外不显示所选地区标题。待决、战斗或结果替换 Orders 正文。8.0 的 MPIT 矩阵不再是 Orders 页：它在地图的轨道浮层（§6.1 `TracksPanel.tsx`）。
- **War**：常驻（`ie-turn-tab-war`）。战前显示宣战表单：目的、目标、目标空间、CP 是控件，说明性文字（拥有牌、14.1 双目标、被排除的列强、13.4.2 求援链）收在一处 `ie-war-declare-notes` 折叠里，目标为非玩家时求援链决定谁参战，故默认展开；战时页首是阶段条，机动阶段其下是「移动与战斗」台（`ie-war-move-console`），其余材料折叠：`ie-war-decisions`（目的、主防御者、同盟转换、召集盟友/小国、13.7 预算牌，本席位当前欠答时默认展开）、`ie-war-peace`（投降与议和，`ie-surrender`、`ie-war-peace-negotiated`、`ie-war-peace-white`）、`ie-war-report`（阵营、目的、预算、停牌、先手、条约，摘要行直接给两方预算；预算合计下一行 `ie-war-budget-card-report` 按 13.7/14.0 列出 `war.defenderBudgetCards` 打出的牌与 +CP，所有席位与观战者可见，无此类牌时不渲染）；大战时另有战壕板，大战页的「阵营、预算与顺序」（`ie-gw-report`）与「阵前战斗牌」（`ie-gw-front-fold`）也折叠，有明置战斗牌或可赠牌时默认展开。折叠用 `<details>` 实现，内容不卸载，按钮的 test id 不因折叠消失。
- 战局页的选择不再必须回到地图：「移动与战斗」台列出本席位可指挥的部队（`ie-war-force`，按空间分组，`ie-war-force-space-<space>` / `ie-war-force-unit-<unitId>`，与地图计数片、Orders 单位按钮走同一 `selectToken`），点选后该台的 `ie-war-targets` 把合法目的地列为按钮（`ie-war-target-<spaceId>`，每个按钮注明移动/陆战/铁路），提交走地图的同一 `submitTargeting`（确认偏好、扣 CP、拒绝 toast 均不变）；地图仍可点，两处读同一选中状态。
- **Log**：公开历史，最新在前，按回合分块（`details.ie-log-turn-group`，`data-testid` 为 `ie-log-turn-t<N>` / `ie-log-turn-gw<N>`；大战回合与同号战役回合也是两组）；最新回合默认展开，已发生的旧回合默认收起，摘要行 `summary.ie-log-turn` 给回合标签与该回合条数，点击可展开/收起；折叠只用 `<details>`，内容不卸载，旧回合里的卡牌 chip 仍可打开检查器。其上方是「仍生效的永久事件」块（`components/inForceEvents.ts` / `RulesInForce.tsx`，`ie-inforce-events`）。该块是 `<details>` 折叠，默认展开，摘要行 `summary.ie-inforce-summary`（`data-testid` 为 `ie-inforce-summary`）给标题与条数（`ie-inforce-count`），点击可收起/展开；检查器在折叠之外，收起不卸载已打开的卡面。它只列 `G.persistent` 仍在生效的永久规则牌（柏林会议、机枪、液压后坐、尼古拉二世、无畏舰、苏伊士、明治维新、双重君主制、美国内战、俄国亚洲预备军、青年土耳其党、海军军备竞赛等），每条给卡名 chip（`ie-inforce-card-<id>` 打开只读检查器）、当前效果与来源：公开日志有该牌事件打出行时为「第 N 回合由某国打出」（`ie-inforce-event-<key>` 的 `data-provenance="played"`），剧本定义能解释时为「剧本开局即生效」（`scenario`），其余（9.1.4 弃牌触发、桌面直写）只写「已生效」（`active`），不编造回合。空列表整块不渲染。终局（`G.result` 写出且无 `settlementReviews` 待核对）后日志对所有席位与观战者开放：`playerView` 不再截断 `LOG_TAIL` 也不再遮蔽卡名，记录页显示全量完整历史；结算块（`ie-final-score` 内）另有 `ie-export-log-json` 与 `ie-export-log-text` 两个按钮，下载完整未遮蔽日志的 JSON（`imperialElegy-<matchID|local>-log.json`，本机热座标 `local: true`）与按回合分组的可读文本（`.txt`，沿用记录页回合标签与 `logText`，随当前语言）。
- 空间行动统一由 `spaceActions`（`actionAvailability.ts`）计算；不可逆与确认行为见上节。行动阶段唯一出口是 `pass`（12.0）：未用行动轮时显示「停牌」，已出牌或存入 CP 后显示「结束行动轮」。
- 12.2 / 22.5 的征募预备军不需要地点（`moves.recruit` 收到 `null` 空间，放进场外预备军框），因此不再出现在任何空间的行动列表里，改由 `spacelessActionRows`（同一文件）算一次。Orders 行动页通过 `SpaceActionsPanel` 的 `spacelessRows` 把可用行并入同一份 `ie-action-available`（`ie-spaceless-spaceless`、`ie-spaceless-action-<id>`），不可用行并入同一份 `ie-unavailable`；玩家面板 `国家概况` 下方仍由 `SpacelessActions.tsx` 渲染紧凑副本（`ie-mat-reserve-action`、`ie-mat-action-<id>`，面板只接收现成节点，不含 moves）。三个宿主共用 `ActionRow.tsx` 的行动行。额度已满但场上有减员预备军时按 12.2 仍可花 1 CP 翻满；A093 的 `freeBuildCp` 计入可付额；阶段门（15.2 / 27.5）同空间列表。
- 预备军框按棋子支数汇总满编／减员（`components/reserveSummary.ts`；忽略陈旧 id，不把 25.6 的 `army` 类棋子算作 12.2 可翻满的预备军）：玩家面板国家概况 `预备军 X/Y` 下方与详细块 `ie-mat-reserves` 显示「满编 X · 减员 Y」（`ie-mat-reserve-strength`、`ie-mat-reserves-strength`，带 `data-full`／`data-reduced`）；六国公共总览的预备军指标 `ie-dash-reserves-<power>` 在非空时附同样汇总；3D 桌面面板标签用紧凑写法 `R N（满 X 减 Y）`（空框仍为 `R 0`）。`SpaceAction.hint` 由 `ActionRow` 渲染在按钮外（`ie-action-hint-<id>`，不随按钮名变化，启用时也显示）：征募预备军行在有减员预备军时提示「本次补满 1 支减员预备军」，否则提示「本次新建 1 支预备军（1 步）」；战时部署预备军、`gwDeploy` 行与大战面板 `ie-gw-deploy` 旁的 `ie-gw-deploy-hint` 只汇总引擎 `planDeployReserves` 实际会带走的那几支（「将部署 N 支（满编 X · 减员 Y）」）。
- 12.2 单支军团的整补：所选空间里每支本方减员常备军团（`kind === "army"`、`steps < 2`、仅行动阶段）旁有一个「补满 · 1 CP」小按钮 `ie-unit-refill-<unitId>`（War 页副本 `ie-war-unit-refill-<unitId>`，同一前缀），点击即以该军团为 `unitId` 调 `moves.recruit(space, "army", 1, {…族别, unitId})`，不会翻成同格第一支减员军团，也不触发选单位。门禁与「征募军团」行同源（`canRecruitIn`、15.2/27.5 阶段门、钱包；印军计 `freeIndianCp`），不可用时按钮禁用并给出原因；受指挥的盟国小国军团没有此按钮；大战仍用 27.5.1 的「整补」行。单位面状态中文统一写「满编／减员」，与 `unitLabel` 一致。
- 必选卡牌选择是对话框（`CardChoiceModal.tsx`）：本土牌从 `ie-open-home-card` 打开，每个在场席位按 `ie-finish-negotiation` 后才开放；国家目标选择自动弹出。本席位欠下的决定以 `DecisionModal.tsx` 覆盖棋盘；其他席位的决定、战斗与终局比分留在 Orders 正文，并在席位条、面板标题、dock 摘要与 `ie-seat-alert` 中具名。8.6 同盟结算结果窗（`AllianceResolutionResultModal.tsx`，`ie-alliance-resolution-modal`）在 20.9 与卡牌触发结算后立即弹出，展示影响力、骰点、方向与位移，排在工业化结算窗之后，保留到手动关闭。

### 6.2 地图

- 地图由矢量绘制：地形（海岸线、区域底色、海域）描摹到 `src/imperialElegy/data/map-background.json`（与 `constant/spaces.ts` 共用 7706×5462 坐标系），空间标记、连线、名称、单位数与控制色随棋面实时更新。空间计数片同时显示在平面图与 3D 单位堆上方：控制、战时占领、影响力、外交、同盟与严格中立各有独立计数片，要塞与绥靖显示当前数值（含放置的 0）；平面图在点状缩放级别只对选中空间与目标显示。大战棋盘（`maps/greatWar.jpg`）仍是静态参考图（约 1.6 MB，无交互空间），仅其页签打开时加载。
- 两张图集：**亚洲**（亚洲棋盘与太平洋框）与**非洲**（非洲插图），切换在地图的 `视图 / View` 菜单（`ie-map-menu`）；**整幅地图** 恢复完整印刷图，欧洲与美洲只在此查看。空间查找自动切到目标所在图集。
- 轨道浮层（`TracksPanel.tsx`，`ie-tracks-panel-wrap` / `ie-tracks-panel`）是 8.0 与 8.5 的地图入口，不再是 Orders 页。桌面上取景条的 `ie-map-tracks` chip（View / Find / Full screen / 3D 之间）打开它，手机上从 View 菜单的「同盟与影响力」打开（`ie-map-tracks-menu`）；与查询浮层、View 菜单互斥，点地图、`Esc` 或「关闭」收起，`Esc` 后焦点回到打开它的 chip。面板保持挂载、`hidden` 收起，所以已按下的确认按钮不会丢。同盟轨是浮层的主角：两列布局中左列（窄屏先于矩阵，`ie-tracks-grid` 在 1100 px 以下改为单列）、标题用衬线体并带黄铜下划线，五格印刷框（`ie-tracks-box-<box>`）逐格写「承诺/倾向 · 同盟国、中立、协约国」，每国是一枚带国名缩写的印刷棋子 `ie-tracks-chit-<P>`（屏幕阅读器读全名），边框上缘按同盟国/协约国着色；统一后的意大利另有 `ie-tracks-italy`（框位与三轨影响力）；大战爆发后改为两阵营名册 `ie-tracks-roster-<te|ta|neutral>`。右列是矩阵本体 `MpitMatrix`（与 3D 影响力图、`ie-mpit-place-<P>-<track>` 同一套 1 CP 门禁与确认偏好），开战后 `ie-mpit-locked` 说明只读。规则读 `allianceTrack.ts` 的纯函数（`allianceTrackModel`），不读组件。
- 地形由脚本描摹，替换扫描图后运行 `python3 scripts/generate-ie-map.py --preview /tmp/board.png`（需要 numpy 与 pillow）；`map-background.test.ts` 校验提交的 JSON 与扫描图 SHA-256 一致、每条子路径闭合、每个空间落在印刷纸面内。
- 连接线全部来自 `CONNECTIONS`，样式在 `components/connectionStyle.ts`：深色实线为陆地边界、深色虚线为困难边界、粗虚线为严酷边界、点划线为西伯利亚大铁路、红色水上实线为海路。海路静止时由港口锚标表达，选中空间时显示航线。
- 交互规则在 `components/map-geometry.ts`：点击半径按屏幕像素（鼠标 14 px、触摸 22 px）并钳制；最近标记获胜，合法目标有优先权重；滚轮与双指围绕指针缩放，双指缩放抬起一指后不弹回；地名按重要性贪心布置且不重叠。
- 拖动与缩放的手势不经过逐帧 React 渲染：手势把 `view` 写进 `viewRef`，按帧（rAF 合并）直接改根组的 `transform` 与 `data-k`；平移不改 `view.k`，因此按下到抬起之间不提交任何渲染，抬起时提交一次终态。滚轮/双指会改 `view.k`（标记描边宽度、地名密度、细节层级都依赖它），所以最多每 `GESTURE_COMMIT_MS`（100 ms）提交一次，松手再提交终态，图层最多滞后约 100 ms，不会弹回。按下期间 `pointerenter` 不开悬停卡（拖动会扫过许多地块，旧实现每个地块各触发一次渲染加一次 `elementFromPoint` 强制布局）。事件处理器（命中测试、卡片定位）读 `viewRef`，所以滚轮后立刻点击仍命中所见地块。`perf/ie-map-pan.test.tsx` 固定这一形状（每次平移 0 次渲染），`e2e/ie-map-actions.spec.ts` 的拖动用例固定“拖动即平移、松手不弹回、不误选”。
- 悬停空间打开同一张卡（`components/StackPopover.tsx`）：名称/类型/关键区、控制与外交/同盟、要塞/绥靖/叛乱、壕沟、燃点、港口、相邻空间、本席位补给线（观战者省略）、兵力分组（`spaceFacts` 与 `stackSummary` 共用减员规则）。触屏用 `ie-map-space-info` 为选中空间打开同一张卡。
- 空间操作弹出层（`components/SpaceActionPopover.tsx`）：右键（未拖动）、长按 500 ms（移动超过 6 px 或第二指取消）或空间卡的 `ie-open-actions`；与 Orders 共用 `spaceActionRowsForSpace` 的标签、费用与拒绝原因。Esc（捕获阶段）或外部点击关闭；观战者、机器人席位与待决棋面只给只读卡。
- 空间选择器（`components/SpacePicker.tsx`）支持中英两种搜索、按地区过滤、只显示当前决策可用空间；过滤逻辑在 `spaceFilter.ts`。
- 印刷版图 `/board/imperialElegy`（`PrintedBoardPage.tsx` / `PrintedBoard.tsx`）是单一静态矢量版图：保留扫描图 6693×4382 纸面框，运行时零请求，页面 **Download SVG** 按原生尺寸导出为 `public/imperial-elegy/maps/imperial-elegy-board.svg`；支持 100–400% 查看缩放。`printedBoard.test.tsx` 检查全部陆地空间、海军框底板、十一张印刷图表、四种边界线型与无位图/网络引用。
- 实时地图沿用印刷视觉语言：受控计数片带米色纸边与印刷国旗（少数民族国旗优先），首都八角星、海军基地三角形、领土圆形，地名印在米色名牌上；共享件在 `components/printedStyle.tsx`，`printedMap.test.tsx` 固定这些层。

### 6.3 3D 牌桌

- 桌面端默认打开 3D 牌桌；手机与不支持 WebGL 的浏览器默认平面图；已保存的偏好优先（`ie_map_view`、`ie_table_art`）。它与平面图共享同一 `G`、选择、合法目标与 `onSelect`，不是第二套实现。材质 `felt`（深绿布面、木框、暖光、柔影）与 `paper`（纸面、中性光、无边框）；计数片可立牌或平放（`ie_table_tokens`），只改呈现不改数据。
- 控制：左键拖动平移；右键拖动或单指拖动环绕（俯仰下限 29°）；滚轮/双指缩放；右键点击或长按开局部动作菜单；点击计数片选中整组，拖动超过 6 px 后在合法目的地释放；双击/Space 聚焦空间或恢复俯视；Alt 放大堆叠预览；`WASD` 与角落摇杆按屏幕方向移动注视点；方向键/Home/End 循环合法目标，Enter 选择；`+ / − / ⟲ / ◎ / ⌃` 缩放与复位。行走按住即持续移动（`table3d/walk.ts`），拖动不设限。
- 几何：棋盘单位与 SVG 一致（7706×5462），世界单位为棋盘单位 / 1000 且 `y` 向上；`camera.ts` 以纯算术持有相机与投影，指针反投影后与桌面求交，再经 `nearestCandidate`。`camera.test.ts` 固定往返精度与地平线以上无桌面点。
- 绘制：纸面扫描 `maps/world-table.jpg` 1:1 铺在桌面上，纸边是两个平行平面并用高度与 `polygonOffsetUnits` 分开，避免闪烁；六张面板三上三下、影响力图表在右侧，实时标记覆盖印刷框（`panelLayout.ts` 的梯子，原点由 `panelLayout.test.ts`）；地图自身轨道指示物在 `y = 0.009` 的平面印刷计数片上，同格多枚按 1/2/3 枚布局（`mapTokens.ts`）。立牌用模块计数片绘制到 canvas 纹理（`unitArt.ts`、`counterFace.ts`），解码前显示占位立牌。
- 点击影响力图表列打开 TE/TA/中立卡并接同一 `placeMpit`、`canSpend(1)` 与确认偏好（`influenceChart.ts`，命中检测不用 `Raycaster`）。
- 性能与降级：预算为热缓存首帧 < 1.5 s、约 16 个 draw call（e2e 上限 80）；纸面先解码 1024 px 预览再换 4096 px 全图，`maxTextureSize` 不足时只请求小图；降级顺序为关阴影 → 像素比降 1 → 小纹理，均不改变棋盘信息。无 WebGL 或上下文丢失时宿主渲染平面图并提示（`ie-table-3d-fallback`）；扫描加载失败保留占位并报 `data-sheet-texture="failed"`。three.js 仅由 `TableMap` 引入并经 `React.lazy` 加载，平面图、SSR 与单元测试不加载它。
- 手动验收：1440×900 与 1366×768 下浮在地图上的手牌（收起与展开两种状态）、右栏、日志、阶段操作与地图控件同屏且页面不滚动；390×844 下选择计数片、经检查器出牌并结束行动轮，检查双指缩放与长按；带选择切换视图、在地图外/Esc/断线/新决策时取消拖动；尝试已满目的地、耗尽铁路额度、混合堆叠与新部署单位；尝试 CP、事件、响应与大战出牌，检查禁用模式与热座切换。
- 验证：`components/table3d/*.test.ts`（相机、行走、取景、拾取、计数片覆盖、面板梯子、图表与轨道标记）、`MapPanel.test.tsx`（开关、懒加载边界、回退）。浏览器与 WebGL 覆盖在 CI 的 `ie-mobile-browser` job（`playwright.table3d.config.ts`，`--grep 'the diplomatic archive'`）。

### 6.4 谈判桌（11.0 / 11.1）

- **11.0**：可向其他玩家出示行动牌；除 11.1 外协议不具约束力。**11.1 转交行动牌**是唯一有约束力、必须兑现的条款：须双方正式同意，外交阶段结束时执行，不能指定具体牌（随机抽取），本土牌永不参与，抽牌结果对全桌公开。**许诺**是纯文本，引擎永不执行、不进公开日志、阶段结束清空。
- 代码：`engine/negotiation.ts`（`dealProblem`、`settleDeals`、`expireOffers`、`shownCardsFor`）、`moves.ts` 的 `showCard`/`hideCard`/`proposeDeal`/`respondDeal`/`counterDeal`/`withdrawDeal`（均 `redact: true`）、`components/DiplomacyPanel.tsx`（Orders 第五页 `deals`，收到提议时 `urgent`）、`components/logText.ts` 双语文案。
- 数据：`G.negotiation` 是可选字段（`engine/migrations.ts#ensureStateDefaults` 补齐），`give`/`take` 只是数字，随机抽取只发生在 `settleDeals`。状态机：提议 → 确认 / 拒绝 / 还价（反向新提议，旧提议 `countered`）/ 撤回；阶段结束按 `status === "accepted"` 依印序座位与 `seq` 结算，牌池来自 `dealableCards`（排除本土牌），手牌不足记 `shortfall`，`settledTurn` 保证幂等。
- 隐私：未确认提议只给双方，第三方读到空数组；`history` 公开，`shown` 中公开展示公开、指定对象只有双方可见；`redactLog` 把 `cardShownPublic`、`dealCardDrawn` 视为公开牌面。
- 界面：明牌列表 → 提议表单（「给出 / 获取」开关一次一个方向，默认单向；最多 3 条许诺并标注“引擎不强制执行”；非法条件禁用并说明原因）→ 收件箱（确认/拒绝/还价/撤回）→ 本回合结算记录。手牌行在外交阶段有「向他人展示」按钮（全桌或指定强国私下），已展示的牌在托盘下方按收件人列出并可收回。
- 响应预约（9.1.3，`ie-reserve-<id>` / `ie-unreserve-<id>`）：可预约的响应牌在自己行动阶段行动轮的行内/检查器出现「预约自动打出」，已预约改为「取消预约」并在 meta 行 `reservedChip` 处具名（手机在托盘头、桌面在浮条正文顶部）；预约只写本方私有旗标，不画全桌徽标、不进入他席日志。结算由引擎在窗口打开时自动完成（日志出现 `responsePlayed`），持牌者无需切席或抢点击。结束阶段若手中仍有未预约的可预约响应牌，`actionHints` 只在本方棋盘给出「下次可预约」的私有提示。
- 先结束谈判，再选本土牌：外交阶段开始时不开放本土牌选择；每个席位经 `ie-deals-negotiation-step` / `ie-finish-negotiation` 结束谈判，全桌结束后才出现 `ie-open-home-card`。单人对局中唯一真人席位在阶段开始时由 `closeLoneHumanNegotiation` 自动结束谈判并记 `negotiationFinished`（`args.auto`），不再显示按钮。
- 机器人收到提议直接 `respondDeal(id, false)` 后 `finishNegotiation`，不还价；未确认提议在阶段结束时失效。
- 验证：`negotiation.test.ts`、`negotiationSettlement.test.ts`、`negotiationPrivacy.test.ts`、`negotiationStage.test.ts`、`components/diplomacyPanel.test.tsx`。

## 7. 手工验收清单

标注 **（待确认）** 的条目需手动核对。

### 7.1 开局与档案页

- [ ] `yarn install && yarn start` 打印 5173 端口；Chrome 1440×900 打开 `/localIE`，标题为 `帝国挽歌 — 本地热座` / `Imperial Elegy — local hotseat`，棋盘立即运行。
- [ ] 只有一条顶栏（见 §4）；☰ 菜单「席位」小节（`ie-menu-seats`）里的 `ie-seat-strip` 按 GE·UK·FR·AU·RU·OT 显示 `ie-seat-status-*`（六席两列、≥44 px），点一席菜单关闭并切到该席；菜单关闭时按 `2`/`]` 切到英国且不重开对局。
- [ ] 桌面手牌浮在地图下缘（`ie-hand-bar` 在 `.ie-map-stage` 内）、无托盘头：收起时地图右下角只有一小叠卡背（`ie-tray-toggle`、张数徽标），`ie-tray-toggle` 展开到 220–360 px 浮条（右上角关闭 chip）且内部滚动，正文顶部有 meta 行；全屏地图里卡堆与 HUD Hand 按钮都能开合；开合都不改变地图高度、整页无滚动条；右栏没有 Hand 页；折叠/换席后上一次展开的卡牌与检查器不复现。
- [ ] 展开的浮条是横向扇形：卡面瓷砖重叠微倾，悬停/聚焦摆正抬高并浮出「作为 CP 打出 / 打出事件」，点击钉住后显示卡面、`ie-card-zoom` 与全部操作；手牌多于 6 张时横向滚动；1440×900 与 1024×640 无横向溢出或整页滚动条。
- [ ] 其他席位有待决时标签显示 `决策中`/“Deciding”，`ie-seat-alert` 具名并给出 `前往`（在线房间不显示）。
- [ ] **新游戏**（`ie-seat-setup`）先弹 `ie-new-game-dialog`；取消不改动对局，`ie-back-to-match` 可返回，只有 `ie-start-match` 开新局。
- [ ] `/localIE/solo` 每列强一个单选项（`ie-solo-power-*`），其余五席为机器人；在线大厅可选 2–6 名真人，`ie-lobby-seats` 标明尾部 🤖。
- [ ] 1440×900、1280×720 下中英文均无整页滚动条；当前步骤高亮且可打开规则；战时以战争预算替代普通 CP。
- [ ] 依次走 Ready、Deals、本土牌、Hand（底部横栏展开）、Orders、结束行动轮、War、Continue，CP 与地图一致；导航打开对应页后消失，返回时保留滚动位置。
- [ ] 桌面「玩家面板」（`ie-nav-panel`）与档案栏互斥：打开后 `data-player-panel="true"`、档案栏隐藏；「我的面板」「各国总览」两页各自保留滚动位置，只有一个 `ie-mat-display` 入口，`ie-mat-details` 可折叠。全屏且侧栏关闭时，浮动条 `ie-map-hud-panel` 可开合面板；观战者只有公开总览与 `ie-player-spectator` 提示。
- [ ] Esc 先关浮层再退出全景；`F` 进入全景。
- [ ] 记录分回合显示：最新回合展开、旧回合默认收起（`ie-log-turn-t<N>` / `ie-log-turn-gw<N>`），摘要行显示回合与条数，点击可展开/收起；大战回合不与同号战役回合合并；手机摘要行触控高度 ≥44 px。
- [ ] 终局开放完整日志：对局结束后记录页显示全量历史、其他席位存入/保存的卡名不再显示为 hidden；结算块出现 `ie-export-log-json` 与 `ie-export-log-text`，分别下载含全部条目与真实卡名的 JSON 和按回合可读文本；未结束的对局不出现这两个按钮、日志仍按 `LOG_TAIL` 截断并遮蔽。
- [ ] 记录页顶部「仍生效的永久事件」（`ie-inforce-events`）：1880 开局见双重君主制/明治维新/苏伊士，来源为「剧本开局即生效」；打出柏林会议后条目改为「第 N 回合由某国打出」，效应写明非洲影响限制解除；`ie-inforce-card-<id>` 打开只读卡面；手机 390×844 与 320×568 下不横向溢出；无条目时整块消失；摘要行点击可收起整块，收起后卡名 chip 仍保持已打开检查器不卸载。

### 7.2 地图与目标选择

- [ ] 点击 `ie-space-berlin` 打开 `ie-space-card`；首次选择自动打开 Orders 并收起浮在地图上的手牌，之后保持上次状态。
- [ ] 右键任意空间打开 `ie-space-actions-popover`，合法行 `ie-space-action-<id>` 就地执行并扣 1 CP；Esc 或 `ie-space-actions-close` 关闭且不清除选择。
- [ ] 选陆军（`ie-unit-<unitId>`）后该单位按钮 `aria-pressed="true"`（再点一次取消）、地图为合法目的地加 `ie-target-ring`；环数量等于 `ie-mode-pill`，点合法友方空间移动后 `ie-command-cp` 减 1。
- [ ] 本国核心领土内的减员本方军团旁有 `ie-unit-refill-<unitId>`，点击只翻这支军团并扣 1 CP；满编军团没有该按钮；非本土时按钮禁用并显示原因；单位状态文案为「减员」。
- [ ] 预备军框混有满编与减员棋子时，玩家面板、公共总览与 3D 面板显示「满编 X · 减员 Y」；征募行提示将补满减员或新建；部署行提示只汇总本次实际部署的棋子。
- [ ] 视图菜单打开 `ie-direct-move` 后可直接点计数片选择与攻击；拖地图不误选；3D 下点击立牌选中同类单位。
- [ ] 被拒的陆战/海战在 `ie-unavailable` 中给出真实原因；点击已失效战斗行弹 `ie-toast` 而不武装；同空间战斗有独立行 `ie-action-landBattle@here`。
- [ ] 战时战局页不点地图即可完成一次移动：在 `ie-war-force` 点选单位 → `ie-war-targets` 点选目的地，CP 只扣一次、地图环同步消失；多意图目的地弹出 `ie-intent-chooser`；折叠 `ie-war-decisions` / `ie-war-peace` / `ie-war-report` 后其内按钮仍可展开并点击，本席位欠答时 `ie-war-decisions` 默认展开。
- [ ] 两栖/海运/拦截面板的“地图选择”启动同一目标模式；Esc 退出并恢复原选择，第二次清除选择。
- [ ] 手机双指缩放保持（`data-k` 不跳回），改变视口高度或打开 dock 不重置缩放。
- [ ] 取景 Europe & America、Asia、Africa、World 与搜索 Berlin 定位一致；3D 检查阴影计数片、选中环、缩放、地名层、WASD、旋转与复位、切回平面图、重载后恢复偏好。

### 7.3 行动与确认

- [ ] 禁用行动折叠在 `ie-unavailable`，有原因与费用（按钮显示 `· n CP`，原因以文字显示，不带 `0` 计数徽章）；合法行只在 `ie-action-available`（`ie-action-now-<id>`）出现一次；无合法行动且已选地区时显示 `ie-action-none`。顶部只有一份地区标题与可做数量，页面底部不再重复剩余 CP，只有事件赠予 CP 时出现 `ie-action-foot`。
- [ ] 大战行保留 `ie-gw-march`、`ie-gw-rail`、`ie-gw-deploy-action`、`ie-gw-elite-corps`、`ie-gw-naval`、`ie-gw-refit`、`ie-refit-fleet`、`ie-deploy-reserves`；联合海军行用 `uid ?? id`。
- [ ] 战局页 `ie-war-stage` 显示阶段、责任方与预算；`ie-war-finish-defense`、`ie-war-start-maneuver`、`ie-war-pass`、`ie-war-resolve` 各只出现一次，快速连点只提交一次。
- [ ] 防守准备按 12.17.2 的印刷顺序提示（`ie-war-prep-order`）；14.2 同盟框未选时 `ie-war-finish-defense` 禁用并给出原因，引导栏改指「为防守方选择同盟框（8.2）」；按钮第二击文案列出会关闭的 13.7 / 14.0 / 13.6 窗口；`ie-call-minor-select` 的小国名按双语标签显示（巴伐利亚、两西西里），id 仍为选项值。
- [ ] 责任席位与待办在 `ie-next-bar`、席位条 `data-responsible="true"`/`ie-seat-todo-<POWER>`、`ie-war-stage[data-responsible]` 三处一致；机器人席位文案带 `（机器人）`。
- [ ] 固定目的卡（俾斯麦、公民拿起武器、俄土战争、圣战）宣战后提示「该牌已固定战争目的」，下一阶段直接进入防守准备或机动。
- [ ] 宣战表单自足：`ie-war-declare-defender`、`ie-war-second-power`、`ie-war-nonplayer-aid`、`ie-war-declare-summary`、`ie-declare-war` 两次点击；本土牌宣战在同一面板完成并锁定字段。说明文字在 `ie-war-declare-notes` 折叠内，选玩家目标时默认收起，选无玩家盟友的非玩家目标时默认展开；折叠时目标、目标空间与宣战按钮仍可直接操作。
- [ ] 出 CP、出事件两次点击；强制事件保留印刷类型标签（A105 例外）；`ie-pass` 依偏好一或两次点击；`ie-display-menu` 的 `ie-confirm-actions` 可即时关闭二次确认；`ie-defer-while-reading` 开启时停在记录页，他席待决不切页、战报不弹，离开记录页后战报补弹，关闭后恢复即时弹出。
- [ ] 本土牌与目标选择、11.0 展示（`ie-show-card-<id>`、`ie-show-target-table`/`ie-show-target-<POWER>`）、11.1 协议表单（`ie-deals-direction-give|take`、`ie-deals-count`）均按 §6.4。
- [ ] 本席位待决弹出 `ie-decision-modal`（`role="dialog"`、`aria-modal="true"`、`ie-decision-modal-backdrop`），战斗结束弹出 `ie-battle-result-modal`，意大利表弹出 `ie-italy-table-modal`，同盟结算（8.6）弹出 `ie-alliance-resolution-modal`（任意席位可见，`ie-alliance-resolution-dismiss` 关闭）；花钱换结果的掷骰（33.4.1 放宽公民权、天佑沙皇铁路、22.3.1 意土战争、GW #2 意大利参战）弹出 `ie-roll-modal`（`ie-roll-dismiss` 关闭），其余掷骰弹 `ie-toast`，有 `power` 的只给该席位、无 `power` 的给所有席位。
- [ ] 地图图例 `ie-map-key` 为每种目标样式（`move`/`attack`/`rail`/`choice`/`pending`）给出不同颜色与 `data-*`。
- [ ] 触发引擎拒绝（不可负担的宣战、窗口不允许的牌）显示 `ie-toast`。

### 7.4 大战

- [ ] 引导提供 `ie-gw-start-dock`（规划）与 `ie-gw-pass-dock`（行动轮）；27.7 允许时才提供 `ie-gw-end-dock`；精疲力竭与卡牌奖励提示齐全。
- [ ] 被拒大战行说明原因（如已驻三支陆军的家乡关键区、计数片耗尽的 Draft 行）。
- [ ] 轨道条显示 `ie-track-turn` 的 `GW <turn>`，有限战争显示 `ie-track-war`。
- [ ] 战壕板 `ie-trench-board` 每场一行 `ie-trench-<spaceId>`，点击只选中空间不发动战斗。
- [ ] 中文棋盘默认文本视图（`data-mode="text"`、`ie-chart-text`），`ie-chart-mode-print` 切印刷原图；**（待确认）** 大战侧板没有对应图表，最近的是 `ie-chart-influence-track`，确认能满足规则查阅。
- [ ] 大战状态以 `ie-gw`、`ie-gw-italy-track`、`ie-gw-majors`/`ie-gw-major-<power>`、`ie-gw-combat-cards-in-front`/`ie-gw-in-front-<cardId>`（含 `data-faceup`）呈现。

### 7.5 机器人与观战

- [ ] `/localIE/solo/play` 只挂载所选棋盘：无 `ie-seat-strip`、无其他席位标签、无 `ie-seat-setup`、无规则 34 交出控件；`ie-solo-summary` 显示所选列强与五个机器人席位；`ie-solo-new-game` 先弹确认。
- [ ] 对局中交出真人席位（`ie-hand-over-seat`）：`ie-bot-banner` 出现、席位条显示 `机器人`、机器人席位只读；有待决或战斗时不显示交出控件。
- [ ] 留在棋盘不动，日志随机器人行动增长；控制台不应出现 `invalid move`/`INVALID_MOVE`（允许 `[IE b…]` 兜底记录）。**（待确认）** 观察一整回合并截图。
- [ ] 观战（`/join/imperialElegy/<matchID>/spectate`）：无 Orders 控件、无 `ie-mat`、无手牌；席位条显示 `观战者`，原手牌位置显示 `ie-private-info`；CP 显示公开钱包；参考抽屉与日志可用，他席待决在 `ie-ref-pending` 具名且无法解决。

### 7.6 手机 390×844 与 320×568

- [ ] 清除保存的偏好后默认平面图；切 3D、旋转、双指缩放、长按空间；重载后恢复偏好，WebGL 不可用时回退。
- [ ] 中英文下底部五个入口（指令/手牌/面板/记录/战局）无需横向滚动；44 px 触控目标、安全区、peek/半屏/全屏高度正常，各页都能滚到最后一个操作。
- [ ] 指令页停半屏、选好地区后，`ie-action-available` 的第一行动作整行落在正文滚动区首屏内，第二行至少露出开头（320×568 与 390×844 都是）；页签行视觉 34 px、单排「选择单位」条、`ie-action-section-head` 里的成本表链接视觉 28 px，三者都靠伪元素保持 44 px 触达；地图在 320×568 半屏时仍有 ≥150 px。
- [ ] 手机取景条 `.ie-map-views`（视图 / 查找）有纸面底色与阴影，不直接浮在地图原图上。
- [ ] 状态行里的行动方代码 `.ie-track-step-power` 是一枚 12 px 半粗徽标，不是继承字号的裸文本。
- [ ] Panel 页分页按钮（`ie-player-tab-mat`/`ie-player-tab-powers`）≥44 px，正文是唯一滚动容器，两页各自记忆位置，320 px 无横向溢出。
- [ ] 在地图上选空间后 dock 保持关闭；空间卡 `行动` 打开该空间浮层。
- [ ] 打开手牌行后操作位于卡面之上；手牌头一行排下标题、44×44 规则链、张数与 CP 链。
- [ ] CP 链栏（`ie-cp-chain`）只读：标题、`ie-cp-chain-total` 合计与链上牌名，没有任何选择框或按钮；「使用 CP 链」仅在该牌此刻能供 CP 时出现在手牌（`ie-use-cp-chain-<id>`）与检查器操作里（链空、本轮已用过、行动已花掉一半 CP、非当前行动国、链上牌无 CP、强制牌都不画按钮）；链上牌都无牌可付时栏内出现 `ie-cp-chain-reason` 说明；链满 2 张时不再出现 `ie-cp-chain-add-<id>`；开启「操作确认」时点击先确认。
- [ ] `ie-next-bar` 在 390×844 下低于 60 px、320×568 下低于 80 px；标题与摘要两行，摘要最多两行；手机上不重复 dock 已有入口（`orders`/`hand`/`war` 不出 `ie-next-shortcut`）。
- [ ] 顶栏始终显示 5 个紧张格与数值，达到 3 时变红；两个宽度都不横向滚动；当前阶段按钮整条读全（中英文、含大战的 `Demobilization` 等长标题折行不省略），行动方代码仍在。
- [ ] 手牌里被禁的行把原因读全（可折到第二行，无省略号），行高仍 ≥44 px。
- [ ] ☰ 菜单席位条完整显示六席（每席 44 px，两列三行）并显示国家名；菜单内没有小于 44 px 的控件（含「交给机器人托管」与键盘快捷键折叠行）。
- [ ] 全屏地图退出按钮 `ie-map-fullscreen-exit` 至少 44×44 px；手机框架条只有 `视图` 与查找，全屏与地名图层改在 `ie-map-fullscreen-menu`/`ie-map-layers-menu`。
- [ ] 图表灯箱手机顶栏两行，关闭/模式/缩放 ≥44 px；文字模式无缩放控件；印刷原图可 1×/2×/3× 缩放并拖动平移。
- [ ] 开局设置屏（`ie-seat-setup` → `ie-new-game-confirm`）与 `/localIE/solo` 在 320 px 下：六席勾选项、列强、难度、剧本、`ie-start-match`/`ie-solo-start` 全部 ≥44 px，页面无横向滚动。
- [ ] 展开的手牌行里每个操作按钮与检查器操作 ≥44 px。
- [ ] 点卡面打开卡牌检查器时是贴底抽屉：高度约 60 dvh、底边贴住视口，上方仍可见地图；标题与关闭按钮、操作按钮在首屏，卡面在抽屉内滚动可达，320 px 无横向溢出。
- [ ] 拖 `ie-mobile-bar` 上/下各落一档，有待决时上拖不再升高；抽屉正文左右滑翻页，`orders` 与 `war` 两端不循环；滑动松手不会顺便按下落点处的页签或按钮。

### 7.7 仅键盘

- [ ] 选陆军产生合法目标后 `Tab` 聚焦地图 `<svg data-testid="ie-map">`；方向键按顺序移动高亮，Home/End 到首尾，Enter/Space 提交，Esc 取消并恢复原选择。
- [ ] 仅一个合法目标时页面上的 Enter 也可确认；文本框/下拉框内按 Esc 不取消目标模式。
- [ ] 卡牌检查器 `ie-card-inspector` 打开时焦点落在 `ie-card-inspector-close` 并困在内部，Esc/遮罩关闭并还焦点；只显示当前语言卡面。
- [ ] 会询问空间或势力的事件牌，检查器在操作按钮下方打印 `ie-card-situation`（“这张牌将涉及”）；待决面板与决策对话框打印同款 `ie-pending-situation`，只对决策者显示。
- [ ] 自动结算的事件牌在目标块之后打印 `ie-card-effect`（“这张牌现在会带来的变化”），覆盖声明式差值（A029/A042/A069/A075/A090/A101/A104）、永久规则（A080/A082/A085/A091/A093）、简单处理器（A016/A019/A021/A027/A028/A031/A032/A033/A035/A040/A047/A049/A050/A055/A068/A072/A076/A077/A081/A086/A088/A094/A106/A110）与六张本土牌；到达稳定/工业/世界紧张上下限时打印“已在上下限、无变化”，世界紧张触顶时点名危机表；A022/A030/A048/A071/A095/A102/A103/A112/H-GE-2/H-AU-8 等结果由掷骰或私有信息决定的牌不出现该块。
- [ ] 矢量卡面复现印刷版式：A065/A067/A048/A095/A112 等牌的替代条款印在 `ie-card-clause-grey` 灰底段落里，底部深色 `ie-card-play-note` 条印打出条件（A021/A065/A067 等）；切换中英文后灰条与条件条文字随之本地化，编号仍在右下角；A053 不画已被勘误废除的小国灰条，A096 条件条含“日本未被其他玩家控制”；320 px 下检查器内 A025/A068/H-UK-3 等最长牌面不横向溢出。
- [ ] 桌面导航 `ie-desktop-nav` 单停靠点，方向键/Home/End 切页，Enter 切换；欠决时高亮 `ie-turn-tab-action`。

### 7.8 双语与减少动态效果

- [ ] 从中文走遍棋盘，记录仍为英文的字符串（轨道条、回合面板、地图空间卡、面板、手牌、参考抽屉），切换英文后逐项翻转且无残留；渲染文本不得出现 `{{`、`}}`、`undefined`、`[object Object]` 或裸键名。
- [ ] 中文界面允许保留英文的仅限 `CP`、`VP`、列强代码、规则编号与十一张印刷英文图表原图。
- [ ] 挂载棋盘时 `document.documentElement.lang`（`zh-CN`/`en`）与 `document.title`（`帝国挽歌`/`Imperial Elegy`）随语言切换，卸载后恢复站点壳。
- [ ] 开启“减少动态效果”：手牌悬停/聚焦不再上浮或放大（桌面扇形的瓷砖也不再摆正抬高），欠决席位标签不再脉冲，轨道条、回合面板、面板与手牌托盘过渡为 `none`；关闭后恢复。**（待确认）** 检查器滑入动画（`ie-inspector-in`）与地图悬停环是否也应受约束。

## 8. 已知边界

- 参考抽屉不含玩家面板与六国总览；MPIT 矩阵与同盟轨在地图的轨道浮层（`ie-tracks-panel`，见 §6.1）；大战侧板缺少对应印刷图表，最近的是影响力图表。
- 手机弹窗的必选提示文案视觉隐藏但保留无障碍文本；`ie-choice-required` 的读屏文本是必选性的唯一来源。
- 3D 牌桌的浏览器覆盖按 `--grep 'the diplomatic archive'` 只跑档案场景；其余交互由 Jest 与上面的手工清单覆盖。
- 横屏手机（如 844×390）宽于 767 px，仍走桌面三栏；本次只保证 `viewport-fit=cover` 下不被刘海裁切，不重排横屏版式。
- 「仍生效的永久事件」只列永久规则，刻意不含 `kielCanal`（被记录但无规则读取）、`franzJosephDead`（A112 前置闩）、`italyUnified`/`italyAlliance`/`imperialGermany`（棋面状态，轨道条与面板已有）、`usAlliance`（大战中移动的同盟片）与 GW 的 `politicalPressure`/`exhaustion`（只当个 GW 回合生效）；该块只做显示，可打出门控仍直接读 `persistent`。
