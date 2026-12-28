# Imperial Elegy — 界面：视觉、版面与验收

规则见 [`RULES.md`](RULES.md)，卡牌见 [`CARDS.md`](CARDS.md)。本文规定视觉令牌、对比度契约、桌面与手机版面、控件、棋盘界面与手工验收。
移动控件或测试 id 的视觉改动视为该改动的失败；`data-testid` 指对应元素，可在控制台用 `document.querySelector('[data-testid="…"]')` 定位。本文只列契约级 id，完整选择器以 `e2e/` 与组件源码为准。

## 1. 范围
- 覆盖 `/localIE` 本地热座（含机器人）、`/localIE/solo` 单人、在线 2–6 人、观战、`/board/imperialElegy` 印刷版图与手机 390×844 / 320×568 布局，中英双语。规则引擎行为不在本清单内（见 [`RULES.md`](RULES.md)）。

## 2. 色彩、字体与令牌
- 棋面配色：深绿毡面 `--ie-felt`（`#142F29`）、象牙纸 `#F3EBD8`、墨色 `#29271F`、黄铜装饰 `--ie-gilt`（`#B99A5C`）、朱红决策印 `--ie-overprint`（`#99392E`）。`--ie-brass` 是旧命名，现为纸面上的深绿主操作色。
- 标题用衬线/宋体（`--ie-font-display`），控件用系统无衬线字体与等宽数字；CJK 行高由 `[data-locale="zh_CN"]` 覆盖，不复制选择器。
- 所有色值只在 `src/imperialElegy/design/tokens.json`，其他文件不得手写十六进制色值。圆角只用于印刷点数、计数片、按键字形与相机摇杆。Three.js（3D 牌桌）读取同一组自定义属性，`table3d/palette.ts` 不含字面量。
- 门禁命令：`yarn ie:tokens`（由 tokens.json 生成样式）、`yarn ie:tokens:check`（检查生成文件未漂移）、`yarn ie:contrast`（校验全部文本/边框/布面环对比度）、`yarn ie:table:check`（3D 派生纹理校验和）。

## 3. 对比度契约
- **1** 正文文本在其实际底色上达到 4.5:1；**2** 大字号、图形边界与毛毡上的布面环形选中/目标色达到 3:1。`scripts/check-ie-contrast.mjs` 从 `tokens.json` 计算，不手写数值。
- **3** 门禁读取 `tokens.json`，新增颜色必须先入令牌再使用。
- **4** 印刷图上的国名等装饰文字同样按令牌取色，不得用字面量十六进制加透明度（旧实现因此降到 1.65:1 且门禁看不到，见 `mapContinentLabels.test.ts`）。

## 4. 版面
- 样式分层：`15-touch.css` 是平台触控基线（去 tap 高亮、控件 `touch-action: manipulation`、控件 `user-select: none`、`:active` 亮度按压反馈），只作用于 `.ie-surface` 与控件，正文文本仍可选中；`70-archive.css` 定义共享棋盘与桌面档案栏，`90-phone.css` 在 768 px 以下或短屏触控横屏接管手机布局；样式按有序层拆分，`imperial-elegy.css` 是唯一导入点。
- 桌面：72 px 左侧导航（`DesktopNav.tsx`）打开右侧栏（`TurnPanel.tsx`，宽 `clamp(320px, 27vw, 420px)`，可折叠），地图占中间；顶部时间线 56 px，棋盘只有两行（状态行 + 牌桌）；右栏是 Orders / War / 轨道 / 势力 / Log 五页（Hand 不再是档案页）。「势力」（`ie-turn-tab-powers`）把玩家面板的六国总览升为一级页面：点它把面板页签钉到 powers 并打开右侧面板，再点收起；底部工具里的「我的面板」（`ie-nav-panel`）是本国面板（mat）的单独开关，观战者没有它。两处都与档案栏互斥（`data-player-panel="true"`）。1440×900、1280×720、1024×640 下无整页滚动条。
- 手牌**浮在地图下缘**、不占行：`ie-hand-bar` 是 `.ie-map-stage` 内的浮层，只对私席渲染；**不画托盘头**，收起时只是地图右下角的一小叠卡背（`ie-tray-toggle` 开合 `ie-hand-stack`，张数徽标 `ie-hand-stack-count`，大战爆发后隐藏）。展开时升出 `clamp(220px, 34dvh, 360px)` 的**裸卡面**浮条——`.ie-hand-surface` 没有边框、底色与阴影，卡面本身就是唯一的纸面；右上角关闭 chip（`ie-hand-close`），内部滚动，`Esc` 先收它。浮层本体 `pointer-events: none`，只有卡面瓷砖、大战卡与外挂块、开合 chip 接收指针（无 quiet meta 纸面 pill 或引导句，不报手牌张数、CP 链合计、响应牌张数或已存／预约／工业牌 chip），其余空档的点击、拖拽与右键都落到地图上；桌面浮条不画 CP 链条或摘要 chip（链的操作在每张牌上）；浮条抬高到二维图例与缩放条之上（`bottom: 92px`，3D 牌桌按图例带 `calc(60px + 33px + 16px)`），免得裸卡面压住地图自己的底栏。全屏地图里卡堆也留着，HUD 的 Hand 按钮是第二个入口。开合都不改变地图尺寸；收起时保持挂载，折起不丢已展开的牌。
- 展开的手牌是**横向扇形**（`HandTray` 的 `fan`，`40-cards.css`）：完整卡面瓷砖端点微倾、彼此重叠、横向滚动；悬停或键盘聚焦时摆正抬高并浮出「作为 CP 打出 / 打出事件」；点击钉住（`data-pinned`）后**浮条铺满地图**——不是第二个高度变量，而是按边定位（`top: 56px` 让出取景条、`bottom` 仍是浮条自己的 92 px／三维图例的 `calc(60px + 33px + 16px)`），高度随舞台变化，1440×900 下卡面约 500 px 高、400 px 宽。**钉住的这张牌就是可读的那张牌**：卡身一行居中，卡面吃满操作栏之外的宽度（`flex: 1 1 0`，按卡身高度撑满，`object-fit: contain` 保持印刷 3:4），操作栏换回 `clamp(200px, 32%, 380px)`；桌面因此**不再有第二次放大**（无 `ie-card-zoom`，原先再点一层 `ie-card-inspector` 只重复屏上已有的内容）。钉住期间回合引导（`ie-next-bar`）让位隐藏（它会落在操作栏上），卡片一关即回；关闭 chip 从浮条上缘挪进右上角（`top: 6px`），卡头留 `padding-right: 40px` 避让。收起用卡头一行（`ie-card-open`，`aria-expanded="true"`）或关闭 chip。**钉开时可翻阅手牌**：`←/→` 方向键或在卡面上横向滑动（指针拖动，阈值与手机 dock 同为 56 px 且水平位移大于垂直两倍）按扇面顺序（`pinHomeCards`，本土牌在前）切到另一张手牌，首尾循环，切换后焦点落在新卡的 `ie-card-open`；弹窗、待决或输入控件内不抢键。卡面沿用显示菜单的 svg/print 偏好，`ie-card-cp`／`ie-card-name` 等 test id 不变。手机 dock、档案页与嵌入（`expandAll`）仍保留 `ie-card-zoom` 与检查器。
- 检查器（`ie-card-inspector`）是**模态**，不是浮条里的一张牌：`.ie-inspector-backdrop` 自带 `pointer-events: auto`，把浮条 `pointer-events: none` 放过去的指针收回；又因 `.ie-map-region` 的 `container-type: inline-size` 会建立包含块／层叠上下文（`@container` 取景规则要用它），浮条在**检查器挂载期间**把自己的层叠序抬到 1500（`:has(.ie-inspector-backdrop)`），关闭后立刻回到 13。这样对话框不会被右栏或回合引导压住，也不会把点击交给下面的地图。
- 3D 牌桌视图（`.ie-map-stage[data-legend="true"]`）把卡堆抬到图例条上方：图例条高 33 px、距地图底边 60 px，卡堆底边再留 16 px（`calc(60px + 33px + 16px)`）；二维平面图不改，仍按 `bottom: 40px` 落地。
- 状态行（`TrackStrip.tsx`）桌面 56 px、手机 44 px，是唯一常驻框架：回合与年代（回合数是纸面小徽标）、当前步骤（当前步深色块加金线）与带国色边/点的行动方徽标 `ie-track-step-power`、本方 VP/稳定/人力/工业、世界紧张点与「3：禁战」、当前有限战争、CP 读数 `ie-command-cp`、全屏、`?` 与菜单；大战爆发后改为 `GW n` 并隐去紧张点。六国席位条 `ie-seat-strip` 在 ☰ 菜单的「席位」小节（两列卡片网格，选中后菜单关闭；P 编号与状态词视觉隐藏但保留在无障碍名称中），键盘 `1–6`、`[` `]` 照常切席。只有一条回合引导（桌面在国势摘要下；手机是地图与 dock 之间、`.ie-table > .ie-next-bar` 的行动页脚），无第二排阶段按钮。
- 桌面右栏国势摘要（`ie-country-summary`）带国色左条、明确的「总览」入口提示、四格指标卡（VP/稳定/人力/工业，标签在上数值在下）与独立的 × 收起钮（`ie-panel-close`）；可选随机弃牌按钮用 `ie-btn secondary`，不与「准备完毕」等主操作争用深绿填充。右栏收起后的浮动 `ie-next-bar` 避开右下角手牌叠：手牌展开或钉住时自动抬到扇面之上，不与手牌互相遮挡。
- 手机：单列布局，44 px 状态行 + 地图 + 行动页脚 + 唯一底部 dock `ie-mobile-dock`（`data-open`/`data-expanded`/`data-tab`/`data-decision`；关闭 48 px（另加安全区）、半屏 40 dvh（短屏 ≤699 px 高为 44 dvh，且半屏不超 `100% - 216px`）、全屏取满牌桌（竖屏 `height: 100%`，横屏触控 `calc(100dvh - 104px)`，让出状态行与页脚）；页签 `orders|hand|panel|log`（战时加 `war`），各页保持挂载；轨道没有页签（再加一个 44 px 页签在 320 px 放不下），仍从地图「视图」菜单的「轨道」行（`ie-map-tracks-menu`）打开地图浮层 `ie-tracks-panel`，与桌面「轨道」页是同一个 `TracksPanel` 正文。地图、页脚与 dock 是**一叠**：`.ie-table` 手机 `gap: 0`，地图（`order 1`）、`ie-next-bar` 页脚（`order 2`）、dock（`order 3`）依次相接，不加行间空隙；地图因此直接落在 44 px 状态行下，回合引导从「地图之上」挪进拇指可及的页面底部（`TurnGuide` 仍是同一条，桌面浮层不受影响）。
- dock 顶栏（`.ie-mobile-bar`，`touch-action: none` 作为拖动面）：左端收起/展开的静默 chevron、右端半屏/全屏的 `minimize`/`maximize` 字形，各保住 44 px 目标但不再画边框和底色；中段页签是**图标在上、文字在下**（`ie-mobile-tab-icon` 16 px + `ie-mobile-tab-label` 全称，无障碍名仍是文字），320 px 下五个图标页签加两端控件仍整排放下；选中页是墨色文字/图标加标签下缘 18 × 2 px 金色短划（`::after`），不再用满高填充块；有待决的「决策」页签换成 `seal-decision` 图标与 `urgent` 色。顶栏不画抓握条：居中的短条会压在中间页签的图标上、被读成第二个选中标记；顶栏上缘的 2 px 黄铜线就是抽纸层的接缝，整条顶栏本来就是拖动手柄。悬停态只在 `(hover: hover) and (pointer: fine)` 下生效。
- 手机细节：状态行只印当前阶段且必须整条读全（条内间距为零、320 px 下阶段按钮仍 44 px，`Demobilization`／`Victory & treaty` 在按钮内折行不省略），行动方代码 `.ie-track-step-power` 是 12 px 半粗徽标；取景条 `.ie-map-views`（视图 / 查找）有纸面底色 `--ie-paper`、阴影与圆角；手牌行卡名占首行、被禁原因放不下时整行落到第二行（不省略号）；☰ 菜单里每个控件（含「交给机器人托管」与键盘快捷键折叠行）至少 44 px。
- 手势：拖 dock 顶栏上下各 40 px 落一档（关→半屏→全屏，有待决时封顶半屏，`data-dragging` 期间取消高度过渡）；抽屉正文左右滑 56 px 且水平位移大于垂直两倍时前后翻一页，首尾不循环；落点在表单控件、按钮或可横向滚动的行上则不启动。
- 手机弹窗（`Modal` 的 `ie-choice-modal`、`ie-decision-modal`、`ie-battle-result-modal`、意大利表与结果弹窗）是贴底全宽抽屉：顶栏与底栏按钮至少 44 px，必选提示文案视觉隐藏但保留无障碍文本，正文是唯一滚动区。卡牌检查器（`ie-card-inspector`）同为贴底抽屉但限高约 60 dvh、自身是唯一滚动区（桌面仍是右侧整高抽屉）；参考抽屉关闭按钮与 6 个页签（3 列 × 2 行）同为 44 px；图表灯箱顶栏折成两行，印刷原图可 1× / 2× / 3× 缩放并在灯箱内原生滚动平移。
- 页面切换由共享 `mobileTab` 状态驱动；地图保持挂载，各页保留自己的滚动容器。隐藏的热座客户端继续驱动机器人，但不渲染私有页面。最小字号、圆角、阴影、动效与焦点样式以 `tokens.json` 及其检查脚本为准；`prefers-reduced-motion` 下禁用过渡、悬停上浮与欠决脉冲。
- 安全区：`index.html` 的 viewport 带 `viewport-fit=cover`，`.ie-surface`、全屏地图、印刷版图页与站内顶栏/抽屉按 `env(safe-area-inset-*)` 让位；手机上棋盘内所有 `select`、`textarea` 与非勾选类输入框为 16 px。打开棋盘时 `body` 带 `ie-chrome-merged`，`.MuiAppBar-root` 不可见，`.ie-local` 为 `100dvh`；站内导航在 ☰ 菜单（`ie-site-menu`、`ie-site-home`、`ie-site-locale`）。

## 5. 图标、控件与提示
- 图标为单一家族内联 SVG（16 × 16、1.5 px 描边、`currentColor`），无其他可访问名称时需 `aria-label`（`components/Icon.tsx`）。主操作至少 44×44 px，长标签换行。二次确认由 `ConfirmButton.tsx` 两次点击（出 CP、事件、停牌/结束、结束外交、继续、宣战），投降独立确认；其他操作读取 `confirmActions`（默认开启，失焦、`Esc` 或 5 秒解除）。
- 拒绝经 `doAction` 包装提示 `ie-toast`（`role="status"`、`aria-live`），本地等 400 ms、远程等 4 s 看 `_stateID` 是否推进。提示带「查看记录」（`ie-toast-action`，标签由 `toastLogAction` 按语言给）：按下即跳到记录页、展开该回合、高亮并滚动到该行（`ie-log-focus`、`data-focused="true"`），约 9 秒后取消；拒绝提示没有日志行，故不给该按钮，停留 8 秒（普通提示 4.5 秒），悬停时不计时。
- 读记录时的提示延后（`ie_defer_while_reading`，默认开启）：停在记录页时，他人席位的待决不再把手机 dock 切到指令、也不把桌面档案栏顶开，战报与结算结果暂不弹，离开记录页后按 `dismissed*` 补弹一次。「正在读记录」唯一由 `components/readingPrompts.ts` 判定；本席位自己的必选决策与强制结算核对不受影响。☰ 菜单的 `ie-defer-while-reading` 关闭即恢复即时弹出。
- 掷骰提示（`components/rollNotice.ts`）：引擎每次掷骰都写日志，棋盘把这条日志说出来。花钱或丢位置的四项用结果弹窗（`RollNoticeModal.tsx`、`ie-roll-modal`、`ie-roll-dismiss`、`ie-roll-<logKey>`）：放宽公民权、天佑沙皇的铁路、意土战争、GW #2 意大利参战；其余掷骰用轻提示 toast（标题按 `ROLL_NOTICES`，正文即 `logText`）。已有结果弹窗的战斗/城市之光/意大利表/绥靖/工业化/同盟不重复弹（`EXCLUDED_ROLL_KEYS`，`rollNoticeCoverage.test.ts` 解析引擎源码，新增掷骰键必须进表或排除表）。有 `power` 的只弹该席位，无 `power` 的是桌面公开掷骰弹给所有席位；热座换席与重连按原有约定重置，机器人席位自己掷骰不弹。
- 掷骰前概率（`engine/diceOdds.ts`，只做算术、不掷骰、不写状态）：战斗面板在 `attackerRoll` 未记录时于 DRM 列表后渲染 `BattleOddsTable.tsx`（`ie-battle-odds`、`ie-battle-odds-row-<min>`、`ie-battle-odds-summary`、`ie-battle-odds-mines`），逐印刷 CRT 差值行列出攻损/守损、胜方与概率%，末尾汇总攻方胜率与期望损失；`battleDrmTotals` 已含精英加值与兵力优势，表不重算。绥靖行在 `SpaceAction.hint` 写 `2d6 需 N+（约 X%）`；工业化按钮 `ie-industrialize-<id>` 自身带 `ie-industry-odds-<id>`，在按钮标签下另起一行写「需 N+（约 X%）」或「自动成功」——投入的牌与它要掷的骰是同一个目标，赔率不另立旁注；槽位被拒时按钮禁用但赔率照印，先读到代价再看原因（12.13.1 奥斯曼的工业化控件与赔率都不画）。百分比一律「约 X%」，预览只读公开状态。
- `?` 打开规则参考（`referenceShortcut.ts`）：桌面就地展开、手机打开对话框；参考抽屉（`ReferenceDrawer.tsx`）只含 CRT/费用/流程表、分数、图表与日志，不含玩家面板；`ie-chart-<id>` 打开全屏灯箱（`ie-chart-image`、`ie-chart-close`），焦点初始在关闭按钮并困在框内。桌面导航是纵向 `tablist`（方向键与 Home/End）；☰ 菜单里的席位条整体只占一个 tab 停靠点，地图画布只在存在合法目标时是停靠点，合法目标以屏外按钮（`ie-space-*`）暴露给读屏器。

## 6. 棋盘界面
### 6.1 面板与页签
- **Orders**：`actions`（`ie-orders-tab-actions`，页首是 33.x 国家特殊行动 `ie-national-actions`，无需地点）、`space`（共享地区信息行，正文从地区类型开始，含 `ie-space-unit-<id>`）、`deals`（谈判桌，仅谈判段：全桌结束谈判后关闭）、`naval`（`ie-amphibious`、`ie-naval-transport`、`ie-naval-intercept`）。行动清单只有一份 `ie-action-available`（`ie-action-now-<id>`，按费用排序、每项一次、最便宜填色），不可用行动折叠在 `ie-unavailable` 并保留原因；页首唯一一份 `ie-orders-heading-count` 给「N 项可做」／阶段名／「只读」；无需地点的行动并入同一清单（`ie-spaceless-spaceless`）；`ie-action-foot` 只在事件赠予 CP 时出现。待决、战斗或结果替换 Orders 正文。8.0 的 MPIT 矩阵与同盟轨不在 Orders 页，而是与 Orders / War / Log 并列的独立页「轨道」（见下）。
- **War**：常驻（`ie-turn-tab-war`）。战前是宣战表单，说明性文字收在 `ie-war-declare-notes` 折叠里（目标为非玩家时默认展开）；战时页首是阶段条，机动阶段其下是「移动与战斗」台（`ie-war-move-console`），其余材料折叠：`ie-war-decisions`、`ie-war-peace`、`ie-war-report`。选择可全在战局页完成：`ie-war-force`（`ie-war-force-space-<space>`／`ie-war-force-unit-<unitId>`）→ `ie-war-targets`（`ie-war-target-<spaceId>`，注明移动/陆战/铁路），与地图走同一 `selectToken`、`submitTargeting`，两处读同一选中状态。折叠用 `<details>`，内容不卸载，按钮的 test id 不因折叠消失。
- **轨道**（`ie-turn-tab-tracks`，正文 `ie-turn-panel-tracks`）：8.0 的 MPIT 矩阵与印刷同盟轨合成一页，与 Orders / War / Log 并列——同盟轨在前且占宽（五个印刷格 `ie-tracks-box-<id>`，格内是各国筹码 `ie-tracks-chit-<id>`；大战爆发（25.1）后换成三方名册 `ie-tracks-roster-<side>`；统一意大利另有 `ie-tracks-italy`），矩阵在后（`ie-mpit`、`ie-mpit-place-<id>`、`ie-mpit-locked`，1 CP 与确认偏好只有一份）。正文由 `TracksPanel.tsx` 渲染，桌面上**不弹地图浮层**：取景条的「轨道」chip（`ie-map-tracks`，`aria-controls="ie-turn-panel-tracks"`）只是聚焦这一页，再按一次收起档案栏。窄栏（320–420 px）下单列、每行三格。`onClose` 为空时不画头，关闭由档案栏自己的 × 负责。
- **势力**（`ie-turn-tab-powers`）：玩家面板的六国总览单独成页——六张势力卡（本国国家特性在前、公开计数在后）、公开目标与战争赔款标记（`ie-player-powers`、`ie-power-<P>`、`ie-dash-*`）。点它把面板页签钉到 `powers` 并打开右侧面板，再点收起；只显示公开信息，观战者也从这里进入。同一面板的「我的面板」（`ie-nav-panel`）是本国面板（`mat`）的独立开关，观战者没有；面板内部的两页签（`ie-player-tab-mat`/`ie-player-tab-powers`）保留，手机「面板」页仍靠它切换。
- **Log**：公开历史，最新在前，按回合分块（`ie-log-turn-t<N>`／`ie-log-turn-gw<N>`），最新回合展开、旧回合收起（`<details>`，内容不卸载）。其上方「仍生效的永久事件」（`ie-inforce-events`、`ie-inforce-summary`、`ie-inforce-count`）只列 `G.persistent` 仍在生效的永久规则牌，来源按 `played`／`scenario`／`active` 给出，不编造回合，空列表整块不渲染。终局后 `playerView` 不再截断 `LOG_TAIL` 或遮蔽卡名，结算块另有 `ie-export-log-json`／`ie-export-log-text`。行动阶段唯一出口是 `pass`（12.0）；无地点行动由 `spacelessActionRows` 算一次，三个宿主共用 `ActionRow.tsx`。必选卡牌选择是 `CardChoiceModal.tsx`（本土牌从 `ie-open-home-card` 打开），本席位欠下的决定以 `DecisionModal.tsx` 覆盖棋盘，他席决定与终局比分明细留在 Orders 正文并在席位条、`ie-seat-alert` 具名；8.6 同盟结算窗（`ie-alliance-resolution-modal`）结算后立即弹出并保留到手动关闭。
### 6.2 地图
- 矢量绘制：地形（海岸线、区域底色、海域）描摹到 `data/map-background.json`（与 `constant/spaces.ts` 共用 7706×5462 坐标系）；计数片分控制、战时占领、影响力、外交、同盟与严格中立，平面图在点状缩放级别只对选中空间与目标显示；大战棋盘（`maps/greatWar.jpg`）是静态参考图，仅其页签打开时加载。两张图集（亚洲、非洲）在地图顶部的分段取景条 `.ie-map-views`（合并纸面底、边框与阴影，当前分册用深绿选中态并同步 `selected` 与 `aria-pressed`）或 `视图 / View` 菜单（`ie-map-menu`、`ie-display-menu`、`ie-map-layers`、`ie-map-layers-menu`、`ie-map-tracks`）切换，整幅地图恢复完整印刷图；全屏为 `ie-map-fullscreen`（退出 `ie-map-fullscreen-exit`、菜单 `ie-map-fullscreen-menu`、HUD `ie-map-hud`）。
- 交互：点击半径按屏幕像素（鼠标 14 px、触摸 22 px）并钳制，最近标记获胜、合法目标有优先权重（`components/map-geometry.ts`）；边界线型在 `components/connectionStyle.ts`。手势把 `view` 写进 `viewRef`，按帧（rAF 合并）直接改根组 `transform` 与 `data-k`：平移 0 次渲染、抬起提交一次终态，缩放最多每 `GESTURE_COMMIT_MS`（100 ms）提交一次；`perf/ie-map-pan.test.tsx` 与 `e2e/ie-map-actions.spec.ts` 的拖动用例固定这一形状。
- 浮层：悬停空间打开同一张卡（`components/StackPopover.tsx`，触屏用 `ie-map-space-info`）；空间操作弹层 `SpaceActionPopover.tsx` 由右键、长按 500 ms 或 `ie-open-actions` 打开（`ie-space-actions-popover`、`ie-space-action-<id>`、`ie-space-actions-close`），与 Orders 共用 `spaceActionRowsForSpace`。空间选择器 `SpacePicker.tsx` 支持中英搜索与按地区过滤。印刷版图 `/board/imperialElegy` 运行时零请求、Download SVG 导出 `public/imperial-elegy/maps/imperial-elegy-board.svg`、支持 100–400% 缩放。
### 6.3 3D 牌桌
- 桌面端默认 3D，手机与不支持 WebGL 的浏览器默认平面图，已保存的偏好优先（`ie_map_view`、`ie_table_art`）；它与平面图共享同一 `G`、选择、合法目标与 `onSelect`，不是第二套实现。首次打开 3D 牌桌与平面图一样按本方首都所在战区取景（`table3d/openingView.ts` 的 `openingTableBox`；观战者无首都时取景整幅纸面，指定图集分册优先），避免开局棋子只有几像素；`⟲` 复位仍适配当前纸面，切席保持现有镜头。材质 `felt`／`paper`，计数片可立牌或平放（`ie_table_tokens`），只改呈现不改数据。
- 控制：左键拖动平移；右键拖动或单指拖动环绕（俯仰下限 29°）；滚轮/双指缩放；右键点击或长按开局部动作菜单；点击计数片选中整组；双击/Space 聚焦空间或恢复俯视；Alt 放大堆叠预览；`WASD` 与角落摇杆移动注视点；方向键/Home/End 循环合法目标，Enter 选择；`+ / − / ⟲ / ◎ / ⌃` 缩放与复位。几何与相机在 `camera.ts`（纯算术、`nearestCandidate` 求交），`camera.test.ts` 固定往返精度。
- 性能与降级：热缓存首帧 < 1.5 s、约 16 个 draw call（e2e 上限 80）；纸面先解码 1024 px 预览再换 4096 px，降级顺序为关阴影 → 像素比降 1 → 小纹理；无 WebGL 或上下文丢失时回退平面图并提示（`ie-table-3d-fallback`）；three.js 仅由 `TableMap` 经 `React.lazy` 引入。验证在 `table3d/*.test.ts` 与 `MapPanel.test.tsx`，浏览器与 WebGL 覆盖在 CI 的 `ie-mobile-browser` job（`playwright.table3d.config.ts`，`--grep 'the diplomatic archive'`）。
### 6.4 谈判桌（11.0 / 11.1）
- **11.0**：可向其他玩家出示行动牌；除 11.1 外协议不具约束力。**11.1 转交行动牌**是唯一有约束力、必须兑现的条款：须双方正式同意，外交阶段结束时执行，不能指定具体牌（随机抽取），本土牌永不参与，结果对全桌公开。**许诺**是纯文本，引擎永不执行、不进公开日志、阶段结束清空。
- 代码与流程：`engine/negotiation.ts`（`dealProblem`、`settleDeals`、`expireOffers`、`shownCardsFor`）、`moves.ts` 的 `showCard`/`hideCard`/`proposeDeal`/`respondDeal`/`counterDeal`/`withdrawDeal`（均 `redact: true`）、`DiplomacyPanel.tsx`（Orders 的 `deals` 页，收到提议时 `urgent`）。状态机：提议 → 确认/拒绝/还价/撤回；阶段结束按 `status === "accepted"` 依印序座位与 `seq` 结算，牌池来自 `dealableCards`（排除本土牌），手牌不足记 `shortfall`，`settledTurn` 保证幂等；未确认提议只给双方，`history` 公开。响应预约（9.1.3，`ie-reserve-<id>`／`ie-unreserve-<id>`）只写本方私有旗标，结算由引擎在窗口打开时自动完成。先结束谈判（`ie-deals-negotiation-step`／`ie-finish-negotiation`）；全桌结束后谈判页对所有席位关闭（`dealsVisible` 为假，`ie-orders-tab-deals` 与导航的「谈判」一起消失），`proposeDeal`／`counterDeal` 由引擎拒绝（仍可在此时结算的只有已确认的交易，未确认提议按 11.1 在阶段末失效），11.0 的展示仍在手牌行（`ie-show-card-<id>`）；下一步只剩 `ie-open-home-card` 打开的必答对话框（不可关闭，`data-dismissible="false"`、无 `ie-choice-close`），选出一张后进入下一席。机器人收到提议直接拒绝后结束谈判。验证：`negotiation*.test.ts` 四件与 `diplomacyPanel.test.tsx`、`homeCardChoice.test.tsx`。

## 7. 手工验收清单
标注 **（待确认）** 的条目需手动核对。
### 7.1 开局与档案页
- [ ] `/localIE` 标题为 `帝国挽歌 — 本地热座`、棋盘立即运行、只有一条顶栏；☰「席位」小节（`ie-menu-seats`、`ie-seat-status-*`）两列 ≥44 px，点席或按 `2`/`]` 切席且不重开对局；`ie-seat-alert` 具名他席待决；新游戏先弹 `ie-new-game-dialog`（`ie-back-to-match` 返回、只有 `ie-start-match` 开新局）；`/localIE/solo` 每列强一个 `ie-solo-power-*`（`ie-solo-start` 开局），在线 `ie-lobby-seats` 可选 2–6 人。
- [ ] 桌面手牌浮在地图下缘（`ie-hand-bar` 在 `.ie-map-stage` 内）、无托盘头：收起只有右下角一叠卡背（`ie-hand-stack`），`ie-tray-toggle` 展开 220–360 px **裸卡面**浮条（无边框、底色与阴影，`ie-hand-close` 关闭）并内部滚动；开合不改地图高度、整页无滚动条，浮条不压二维图例与缩放条；扇形两侧空档上的点击、拖拽与右键仍落到地图；右栏没有 Hand 页；钉住一张牌后浮条铺满地图（上至取景条、下至地图底栏），**卡面即最终可读尺寸**（1440×900 约 400 px 宽、印刷 3:4，无 `ie-card-zoom`、不再有第二级检查器），卡头与关闭 chip 可收起，操作栏与卡面并排且都在舞台内，回合引导在钉住期间隐藏、关闭即回；钉开时 `←/→` 与横向拖动按扇面顺序切换另一张牌并首尾循环，切换后焦点在新卡头；手机 dock／档案页／日志／国家目标／大战卡的 `ie-card-inspector` 仍可打开并盖过右栏与回合引导，`ie-card-inspector-close`、操作按钮、遮罩与「英文原图」切换都可点击（`Esc` 关闭）；玩家面板与档案栏互斥（`data-player-panel="true"`）：左栏「势力」（`ie-turn-tab-powers`）打开六国总览，底部「我的面板」（`ie-nav-panel`）打开本国面板；面板内部仍可切换 `ie-player-tab-mat`/`ie-player-tab-powers`，`ie-mat-display` 是本方印刷面板的唯一入口，观战者只有「势力」与 `ie-player-spectator`。
- [ ] 记录分回合（`ie-log-turn-t<N>`／`ie-log-turn-gw<N>`）：最新回合展开、旧回合收起，摘要行给回合与条数；「仍生效的永久事件」（`ie-inforce-events`、`ie-inforce-summary`）来源与效应正确、可收起且不卸载已打开的检查器；终局出现 `ie-export-log-json`／`ie-export-log-text`，未结束则截断并遮蔽。
### 7.2 地图与目标选择
- [ ] `ie-space-berlin` 打开 `ie-space-card`；右键打开 `ie-space-actions-popover`，合法行就地执行扣 1 CP，`Esc` 关闭且不清除选择；选陆军后按钮 `aria-pressed="true"`、目的地加 `ie-target-ring`、`ie-command-cp` 减 1；`ie-unit-refill-<unitId>` 只翻这支军团；`ie-direct-move` 后可直接点计数片。
- [ ] 战局页不点地图即可移动（`ie-war-force` → `ie-war-targets`，CP 只扣一次、地图环同步消失，多意图弹 `ie-intent-chooser`）；被拒战斗在 `ie-unavailable` 给真实原因；取景 Europe & America、Asia、Africa、World 与搜索 Berlin 一致；3D 检查阴影计数片、选中环、`WASD`、复位与重载后恢复偏好。
### 7.3 行动与确认
- [ ] 禁用行动折叠在 `ie-unavailable`（有原因与费用，不带 `0` 计数徽章），合法行只在 `ie-action-available`（`ie-action-now-<id>`）出现一次，无合法行动且已选地区时显示 `ie-action-none`；顶部只有一份地区标题与可做数量。
- [ ] 出 CP／出事件两次点击，`ie-pass` 依偏好一或两次；`ie-confirm-actions` 与 `ie-defer-while-reading` 即时生效；`ie-map-key` 按 `move`/`attack`/`rail`/`choice`/`pending` 上色；本席位待决弹 `ie-decision-modal`（`aria-modal="true"`），战斗弹 `ie-battle-result-modal`，意大利表弹 `ie-italy-table-modal`，同盟结算弹 `ie-alliance-resolution-modal`，花钱掷骰弹 `ie-roll-modal`，其余掷骰弹 `ie-toast`。
### 7.4 大战
- [ ] `ie-gw-start-dock`／`ie-gw-pass-dock`（27.7 允许时 `ie-gw-end-dock`）；`ie-track-turn` 显示 `GW <turn>`、有限战争显示 `ie-track-war`；战壕板 `ie-trench-board` 每场一行 `ie-trench-<spaceId>` 且点击只选中空间；中文棋盘默认 `data-mode="text"`（`ie-chart-text`），`ie-chart-mode-print` 切印刷原图；状态以 `ie-gw`、`ie-gw-majors`、`ie-gw-combat-cards-in-front` 呈现。
### 7.5 机器人与观战
- [ ] `/localIE/solo/play` 只挂载所选棋盘（无 `ie-seat-strip`、无 `ie-seat-setup`）；`ie-hand-over-seat` 后出现 `ie-bot-banner`、机器人席位只读，日志随机器人增长且控制台无 `invalid move`；观战无 Orders 控件、无 `ie-mat`、无手牌，原手牌位置为 `ie-private-info`，他席待决在 `ie-ref-pending` 具名。
### 7.6 手机 390×844 与 320×568
- [ ] 横屏触控手机（如 844×390）使用 dock 单列布局，桌面导航隐藏，半屏与全屏 dock 均保持地图和底部控件可操作。
- [ ] 清除偏好后默认平面图、重载恢复；五个底部入口无需横向滚动、44 px 触控目标与安全区正常、`ie-action-available` 首行落首屏、半屏地图 ≥150 px；`.ie-map-views` 有纸面底色与阴影，`.ie-track-step-power` 是 12 px 半粗徽标。
- [ ] `ie-next-bar` 作为地图与 dock 之间的行动页脚（`.ie-table > .ie-next-bar`，桌面浮层的几何不变），390×844 低于 60 px、320×568 低于 80 px 且不出 `ie-next-shortcut`；地图、页脚、dock 之间无空隙，页脚底边与 dock 顶边相接（关闭/半屏/全屏三档都成立）；dock 顶栏两端的 chevron／`minimize`/`maximize` 仍是 44 px 目标但无边框底色，顶栏不画抓握条（它会被读成第二个选中标记）；五个页签各为 16 px 图标 + 全称文字、选中页只有金色短划与墨色字而非填充块，320 px 下仍整排放下；顶栏五个紧张格、达 3 变红；被禁手牌行原因读全且行高 ≥44 px；CP 链（`ie-cp-chain`、`ie-use-cp-chain-<id>`、`ie-cp-chain-reason`）只读；拖 `ie-mobile-bar` 落档、左右滑翻页不循环、松手不误按；检查器贴底约 60 dvh；☰ 菜单无小于 44 px 的控件。
### 7.7 仅键盘
- [ ] 选陆军后 `Tab` 聚焦 `ie-map`，方向键/Home/End/Enter/Esc 全通；检查器焦点落在 `ie-card-inspector-close` 并困在内部，`Esc`/遮罩关闭并还焦点；`ie-desktop-nav` 单停靠点，欠决时高亮 `ie-turn-tab-action`。
- [ ] `ie-card-situation`、`ie-pending-situation`、`ie-card-effect` 三块按规则打印（上下限写「已在上下限、无变化」，A022/A030/A048/A095/A112/H-GE-2/H-AU-8 不出块）；`ie-card-clause-grey`／`ie-card-play-note` 随语言本地化，A053 不画已废除的灰条，320 px 下最长牌面不横向溢出。
### 7.8 双语与减少动态效果
- [ ] 中文走遍棋盘无残留英文（允许 `CP`、`VP`、列强代码、规则编号与十一张印刷英文图表原图），渲染文本不出现 `{{`、`undefined`、`[object Object]` 或裸键名；`document.documentElement.lang`（`zh-CN`/`en`）与 `document.title`（`帝国挽歌`/`Imperial Elegy`）随语言切换、卸载后恢复站点壳。
- [ ] 「减少动态效果」下手牌不悬停上浮或摆正抬高、欠决标签不脉冲、过渡为 `none`，关闭后恢复。**（待确认）** 检查器滑入动画（`ie-inspector-in`）与地图悬停环是否也应受约束。

## 8. 已知边界
- 参考抽屉不含玩家面板与六国总览；MPIT 矩阵与同盟轨是档案栏的「轨道」页（桌面）/ 地图轨道浮层（`ie-tracks-panel`，手机，见 §6.1）；大战侧板缺少对应印刷图表，最近的是影响力图表。
- 手机弹窗的必选提示文案视觉隐藏但保留无障碍文本，`ie-choice-required` 的读屏文本是必选性的唯一来源。
- 3D 牌桌的浏览器覆盖只跑 `--grep 'the diplomatic archive'` 的档案场景，其余交互由 Jest 与手工清单覆盖。
- 「仍生效的永久事件」只列永久规则，刻意不含 `kielCanal`、A112 的前置闩、`italyUnified`/`italyAlliance`/`imperialGermany`、`usAlliance` 与 GW 的 `politicalPressure`/`exhaustion`；该块只做显示，可打出门控仍直接读 `persistent`。
