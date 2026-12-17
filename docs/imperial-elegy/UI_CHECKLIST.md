# Imperial Elegy — 界面手工验收清单

手工检查清单（非自动化测试）。`data-testid` 指对应元素，可在控制台用 `document.querySelector('[data-testid="…"]')` 定位。范围：`/localIE` 本地棋盘（热座与机器人）、观战、手机布局与中英双语，不含规则引擎（见 [`IMPLEMENTATION_STATUS.md`](IMPLEMENTATION_STATUS.md)、[`RULES_COVERAGE.md`](RULES_COVERAGE.md)）。视觉规范见 [`VISUAL_SYSTEM.md`](VISUAL_SYSTEM.md)；移动控件或测试 id 的视觉改动视为该改动的失败。

标注 **（待确认）** 的条目需手动核对。

## 1. 开局

- [ ] `yarn install && yarn start` 成功并打印 5173 端口地址；用 Chrome 1440×900 打开 `/localIE`。
- [ ] 标题为 `帝国挽歌 — 本地热座` / `Imperial Elegy — local hotseat`；棋盘立即运行，不出现席位设置页。
- [ ] **只有一条顶栏**：挂载棋盘时 `body` 有 `ie-chrome-merged`，`.MuiAppBar-root` 不可见，`ie-track-strip` 为顶行，`.ie-local` 为 `100dvh`；站内导航在 ☰ 菜单（`ie-site-menu`、`ie-site-home`、`ie-site-locale` 切换中英文不刷新）。
- [ ] 席位条 `ie-seat-strip` 按 GE · UK · FR · AU · RU · OT 显示 `ie-seat-status-*`；按 `2` 或 `]` 切到英国且不重开对局，`1`–`6`、`[`/`]` 均可切换。
- [ ] 其他席位有待决时，其标签显示 `决策中`/“Deciding”，提示 `ie-seat-alert` 具名并给出 `前往`（在线房间不显示 `前往`）；dock 摘要与标题使用同一表述。
- [ ] **新游戏**（`ie-seat-setup`）先弹 `ie-new-game-dialog`；取消不改动对局，确认进入席位设置，`ie-back-to-match` 可返回，只有 `ie-start-match` 开新局。
- [ ] `/localIE?solo=1` 先显示 `ie-local-bot-seats` 与 `ie-start-match`；`/localIE/solo` 每列强一个单选项（`ie-solo-power-*`），其余五席为机器人，不链接到热座壳；在线大厅可选 2–6 名真人（`#outlined-ie-humans`），席位预览 `ie-lobby-seats` 标明尾部 🤖，提交 `numPlayers: 6` 与 `setupData.bots`。

## 2. 外交档案页

- [ ] 1440×900、1280×720 下中英文均无整页滚动条；56 px 时间线、右侧档案、48 px 席位行；当前步骤高亮，每步可打开规则；战时以战争预算替代普通 CP。
- [ ] 1440×900、1280×720、1024×640、390×844、320×568 下只有一个回合引导（桌面在国势摘要下，手机在地图上），折叠档案或全景时仍可用，无第二排阶段按钮。
- [ ] 依次走 Ready、Deals、本土牌、Hand、Orders、结束行动轮、War、Continue；检查普通 CP、事件 CP、战争 CP 与地图一致；导航打开对应页后消失，返回时保留滚动位置；Ready/Continue 原地生效。
- [ ] 检查行动中、同时谈判、他方决策、自动冬季的状态图标与公告；仅负责方可以重新打开折叠的决策；席位切换只针对本地真人席位；单人/在线/观战不泄露私有操作。
- [ ] 键盘与触摸可打开“查看说明”：桌面就地展开，手机打开对话框时地图不动；Esc/关闭返回；主操作至少 44×44 px，长标签换行。
- [ ] 选地点打开 Orders，选单位显示合法目的地；平移缩放、切到 Hand、展开手牌与卡面后回到 Orders，空间选择、地图取景与滚动位置保留；成功出牌后回到 Orders 或 War。
- [ ] War/Log 切换正常：参战方、目的、预算、顺序、战壕状态与战斗复核；日志按回合分隔，可点历史卡牌只读查看；终局显示裁决、胜者、六方排名、平局与 VP 明细。
- [ ] 用 `ie-panel-close` 或再次点当前导航项折叠侧栏，只留 72 px 导航栏；直接打开其他页；展开的手牌卡在切换后保留；`F` 进入全景，Esc 先关浮层再退出全景。
- [ ] 桌面导航「玩家面板」（`ie-nav-panel`）与档案栏共用右列且互斥：打开后 `data-player-panel="true"`、档案栏隐藏；点任一档案页签会收起面板。面板有「我的面板」「各国总览」两页，切换后各自保留滚动位置；关闭再打开也保留。我的面板顶部只有一个 `ie-mat-display` 印刷面板入口，依次显示国家特色、数值摘要、可折叠 `ie-mat-details` 计划与完整个人信息；没有重复的 `ie-mat-characteristics` 折叠块。打开图表灯箱后 Esc 先关灯箱并恢复原滚动位置。
- [ ] 全屏地图且侧栏关闭时，浮动条上的 `ie-map-hud-panel` 可开合玩家面板；观战者同样可用，且只显示公开的各国总览与观战提示。

## 3. 地图与目标选择

先点 `前往` 或当前行动席位。

- [ ] 点击 `ie-space-berlin` 打开 `ie-space-card`（纸质卡片样式）。本局首次选择自动打开 Orders 并关闭 Hand；之后保持用户上次状态，也可用 `ie-open-orders` 打开。
- [ ] 右键任意空间打开 `ie-space-actions-popover`，合法行（`ie-space-action-<id>`）就地执行（1 CP 行动扣 1 CP）；Esc 或 `ie-space-actions-close` 关闭且不清除选择；点击外部关闭。空间卡的 `行动`（`ie-open-actions`）也能打开，手机上可用。
- [ ] 选陆军：在 Actions 页 `ie-unit-picker` 点单位（`ie-unit-<unitId>`），底部 `ie-action-selected` 回显，按钮 `aria-pressed="true"`，地图立即为合法目的地加环（`ie-target-ring`）。
- [ ] 环数量等于 `ie-mode-pill` 的合法目标数；点击未加环空间不移动。点合法友方空间移动，`ie-command-cp` 恰减 1。
- [ ] 视图菜单打开 `ie-direct-move`（存储 `ie_direct_move`）后可直接点计数片进行软目标选择与攻击；拖地图不误选；3D 下点击立牌选中同类单位。
- [ ] 未武装时点非目标：软目标仅改变选中的空间；已武装时弹提示并取消，CP 不变。
- [ ] 被拒的陆战（`ie-action-landBattle`）与海战（`ie-action-navalBattle`）在 `不可用` 折叠中给出真实原因；点击已失效的战斗行弹出 `ie-toast` 说明原因而不武装。同空间战斗有独立行 `ie-action-landBattle@here`。
- [ ] 两栖（`ie-amphibious-map`）、海运（`ie-naval-transport-map`）、拦截（`ie-intercept-map`）面板的“地图选择”按钮启动同一地图目标模式；`Esc` 退出模式并恢复原选择，第二次清除选择；意图选择器打开时 Esc 先关选择器。
- [ ] 手机双指缩放保持（`ie-map` 的 `data-k` 不跳回），改变视口高度或打开 dock 不重置缩放。
- [ ] 取景与全景：桌面在查找/视图旁提供 Europe & America、Asia、Africa、World；手机在视图菜单（连同全屏）；搜索 Berlin 并定位选择，地图与 Orders 一致，支持键盘与输入法。3D 检查阴影计数片、选中环、缩放、地名层、左下工具栏、WASD、镜头旋转与复位、切回平面图、重载后恢复视图与美术偏好。全景可由地图或时间线进入，Esc 先关档案再恢复时间线，待决选择仍可回答。

## 4. 行动与确认

- [ ] **禁用行动仍可见、有原因与费用**：拒绝行动在 `ie-unavailable` 折叠（默认关闭，状态记忆在 `localStorage`），按钮显示 `· n CP`，原因以文字显示而非仅 tooltip。
- [ ] **每行只渲染一次**：合法行在 `ie-action-available`（`ie-action-now-<id>`，按费用排序），保留 `ie-action-<id>` 与 `data-enabled="true"`；无合法行动时显示 `ie-action-none` 且折叠仍列出印刷限制。
- [ ] 大战行保留测试 id：`ie-gw-march`、`ie-gw-rail`、`ie-gw-deploy-action`、`ie-gw-elite-corps`、`ie-gw-naval`、`ie-gw-refit`、`ie-refit-fleet`、`ie-deploy-reserves`；联合海军行使用 `uid ?? id` 作为 key 与 testid。
- [ ] **Space** 页（`ie-orders-tab-space`）只读显示控制、影响力、外交、同盟、要塞、平定、叛乱、港口、关键区、连接、补给及只读单位片（`ie-space-unit-<id>`）。
- [ ] **Influence** 页（`ie-orders-tab-influence`）显示 `ie-mpit` 6×3 矩阵与 AU/FR/RU 的 `ie-national-actions`；大战爆发后该页消失。
- [ ] **Naval** 页按可用性显示 `ie-amphibious`、`ie-naval-transport`、`ie-naval-intercept`；桌面不再有 `ie-more-actions` 折叠。
- [ ] 单位移动从单位所在空间的 `ie-action-move`（“移动所选单位…”）武装地图环；所有战争操作在 War 页（`ie-turn-tab-war` 常驻）：战前显示宣战表单，战时显示 `ie-war`，大战时显示战壕板。
- [ ] 战局页顶部 `ie-war-stage` 显示当前阶段、责任方、战争预算与受限原因；准备阶段不出现 `ie-war-move-console`，机动阶段移动控制区排在 `ie-war` 之前；有限战争的「完成防守准备」「开始机动」「战争停牌」「结束行动轮」「结算战争」分别接入固定引导栏的 `ie-war-finish-defense`、`ie-war-start-maneuver`、`ie-war-pass`、`ie-war-resolve`，阶段推进遵循确认偏好且快速连点只提交一次；引导栏收起档案栏或在手机 dock 上时，战局页自身的 `ie-war-advance` 提供同样按钮，且同一按钮不会同时出现在引导栏和战局页。
- [ ] 责任席位与具体待办同时出现在三处且一致：`ie-next-bar` 的等待文案（如 `等待法国完成防守准备`、`等待德国执行大战行动轮`）、席位条上的 `data-responsible="true"` 与 `ie-seat-todo-<POWER>`（`防守准备`/`开始机动`/`战争行动轮`/`结算战争`/`大战计划`/`大战行动轮`）、战局页 `ie-war-stage` 的 `data-responsible`；机器人席位文案带 `（机器人）`，热座等待时为人类责任席位显示 `切换席位`。
- [ ] 固定目的卡（俾斯麦、公民拿起武器、俄土战争、圣战）宣战后 `ie-war-stage` 提示「该牌已固定战争目的」，下一阶段直接进入防守准备或机动，不再询问目的。
- [ ] 宣战表单在提交前显示 `ie-war-declare-summary` 完整摘要（目的、对象、目标空间、CP、禁止参战与主要防守方等）。
- [ ] 在 War 页选择地图空间、单位或目的地时停留在 War 页，不再跳到 Orders；手机端从 sheet 开始地图选目标会自动收起面板，完成或取消后恢复原页与展开状态，玩家主动切页或收起时以玩家选择为准。
- [ ] 宣战表单（`ie-war-declare`）自足：防守方 `ie-war-declare-defender`、第二目标 `ie-war-second-power`、目的/目标等；选独立小国显示 `ie-war-nonplayer-aid` 与候选人；列表均来自引擎枚举且重新校验。
- [ ] 宣战（`ie-declare-war`）两次点击，武装后文字为 `确认：宣战（n CP）`；`ie-war-primary-choice` 支持共同防守方决定主防守方；本土牌宣战在同一面板完成并锁定不可改字段。
- [ ] 出 CP（`ie-play-cp-<cardId>`）与出事件（`ie-play-event-<cardId>`）两次点击；强制事件保留印刷类型标签（A105 例外）；其他牌一轮后禁用并提示 `请先结束本次行动`。
- [ ] `ie-pass` 依 `confirmActions` 偏好一或两次点击，快速连点只发一次 move；`ie-end-diplomacy` 两次点击；`ie-finish-prep` 单击；`ie-end-phase-turn` 两次点击；显示菜单 `ie-display-menu` 的 `ie-confirm-actions` 可即时关闭二次确认。
- [ ] 本土牌选择：`ie-finish-negotiation` 全部完成后才开放 `ie-open-home-card`；关闭对话框仍欠选。11.0 展示经 `ie-show-card-<id>` 选择公开（`ie-show-target-table`）或私下目标（`ie-show-target-<POWER>`）；11.1 协议表单单向（`ie-deals-direction-give|take` + `ie-deals-count`）。
- [ ] 本席位待决弹出 `ie-decision-modal`（`role="dialog"`、`aria-modal="true"`、`ie-decision-modal-backdrop`），内含 `ie-pending`/`ie-pending-kind`；战斗结束所有席位弹出 `ie-battle-result-modal`；意大利表弹出 `ie-italy-table-modal`。
- [ ] 地图图例 `ie-map-key` 为每种目标样式（`move`/`attack`/`rail`/`choice`/`pending`）给出不同颜色与 `data-*`；本土牌固定在手中最前。
- [ ] **拒绝操作有解释**：触发引擎拒绝（如不可负担的宣战、当前窗口不允许的牌、非本回合阶段按钮）显示 `ie-toast`（`role="status"`、`aria-live`）。

## 5. 大战

先准备一局进入大战或读取存档状态。

- [ ] 引导提供 `ie-gw-start-dock`（规划）与 `ie-gw-pass-dock`（行动轮）；27.7 允许时才提供 `ie-gw-end-dock`；精疲力竭或卡牌奖励提示齐全。
- [ ] 被拒的大战行说明原因：例如已驻三支陆军的家乡关键区或计数片耗尽的 Draft 行（`ie-action-gwDraft`）禁用并显示 27.5.2/4.2 原因。
- [ ] 战时出现 `ie-turn-tab-war`（正文 `ie-turn-panel-war`），大战或有限战争结束后消失；宣战后不点 War 页也已自动选中并显示 `ie-war`（手机 dock 同理）。
- [ ] 轨道条显示 `GW <turn>`（`ie-track-turn`），有限战争显示 `ie-track-war`。
- [ ] 战壕板 `ie-trench-board` 每场一行 `ie-trench-<spaceId>`，显示状态与兵力；点击仅选中该空间（更新空间卡与地图），不发动战斗。
- [ ] 参考抽屉图表 `ie-chart-<id>` 打开全屏 `ie-chart-lightbox`（`ie-chart-image`、`ie-chart-close`）；中文棋盘默认文本视图（`data-mode="text"`、`ie-chart-text`），`ie-chart-mode-print` 切到印刷原图；焦点初始在关闭按钮且 Tab 困在框内，Esc 关闭并还焦点。
- [ ] **（待确认）** 大战侧板没有对应图表，最近的是 `ie-chart-influence-track`；`ie-rule-ref-chart-colonial-great-wars` 打开该图表，确认能满足规则查阅。
- [ ] 大战状态以标记呈现：`ie-gw`（双方、行动轮顺序、预算）、`ie-gw-italy-track`、`ie-gw-majors`/`ie-gw-major-<power>`、`ie-gw-combat-cards-in-front` 与 `ie-gw-in-front-<cardId>`（含 `data-faceup`）。

## 6. 机器人

- [ ] `/localIE/solo` 选列强（`ie-solo-power-<power>`）、剧本（`ie-solo-scenario`）并开始；`ie-solo-summary` 显示所选列强与五个机器人席位。
- [ ] 进入 `/localIE/solo/play` 只挂载所选棋盘：无 `ie-seat-strip`、无其他席位标签、无 `ie-seat-setup`、无规则 34 交出控件；其余五席由无界面客户端驱动。
- [ ] `ie-solo-new-game` 先弹 `ie-solo-new-game-dialog`，取消不改 `match id`，确认返回 `/localIE/solo`。
- [ ] `?solo=1` 的席位设置列出六个机器人复选框，P2–P6 预勾；任意席位（含 P1）可勾为机器人；在线大厅同样可切换任意席位。
- [ ] 对局中把真人席位交给机器人（`ie-hand-over-seat`）：`ie-bot-banner` 出现，席位条显示 `机器人`；有待决或战斗时不显示交出控件；机器人席位只读（`ie-bot-banner` 提示仅供观战）。
- [ ] 留在棋盘不动，日志随机器人行动增长；机器人席位不弹拒绝提示；控制台不应出现 `invalid move`/`INVALID_MOVE`（允许出现 `[IE b…]` 兜底记录）。
- [ ] **（待确认）** 在浏览器控制台观察一整回合，记录是否出现 `invalid move` 行并截图。

## 7. 观战

仅在线可用：`/join/imperialElegy/<matchID>/spectate`（先建局）。

- [ ] 无 Orders 控件：`ie-dock` 无 `ie-phase-actions`，Actions 页显示 `ie-action-none`；无 `ie-mat`；无 `ie-hand-tray` 与 `.ie-card`；席位条显示 `观战者`，原手牌位置显示 `ie-private-info`（`私有: 隐藏. 观战者.`）。
- [ ] CP 显示公开钱包（`G.cpRemaining`）；参考抽屉（CRT、费用、流程、分数、图表、日志，不含 `ie-ref-tab-mat` 与 `ie-ref-tab-dashboard`）与日志（`ie-turn-tab-log` → `ie-log`、`ie-ref-log-entries`）可用；他席待决在 `ie-ref-pending` 具名且抽屉内无法解决。观战者的玩家面板（`ie-nav-panel`）只有 `data-tab="powers"` 公开总览、无 `ie-player-mat`，并显示 `ie-player-spectator` 提示。

## 8. 手机 390×844 与 320×568

- [ ] 清除保存的地图偏好后默认平面图；切 3D、旋转、双指缩放、长按空间；重载后恢复视图偏好，WebGL 不可用时回退。
- [ ] 中英文下底部栏五个入口（指令 / 手牌 / 面板 / 记录 / 战局）无需横向滚动；44 px 触控目标、安全区、peek/半屏/全屏高度正常；各页都能滚到最后一个操作；阶段按钮与地图保持可达。
- [ ] 切到 Panel 页只显示玩家面板正文：分页按钮（`ie-player-tab-mat` / `ie-player-tab-powers`）至少 44 px，正文是唯一滚动容器；切到其他 dock 页时 `ie-player-body` 隐藏但保持挂载。两页各自记忆滚动位置，离开 Panel 再返回仍停在原处；320 px 宽无横向溢出。
- [ ] 从 sheet 开始目标选择时自动折叠地图，选择或取消后恢复原页；待决可折叠并重开；查看卡牌后经系统菜单换席不残留私有卡；观战者与机器人可见内容正确。
- [ ] 在地图上选空间或经“查找空间”选定后，底部 dock 保持关闭，地图不被遮挡；空间卡显示所选地点，`行动`（`ie-open-actions`）打开该空间的浮层。
- [ ] 打开手牌行后，`作为 CP 打出` / `打出事件` 等操作位于卡面之上，首屏无需滚过卡面；卡牌检查器同样是标题、操作、卡面。
- [ ] 手牌头一行内排下标题、44×44 的规则链（只剩 `?`，名称作为无障碍名称）、张数与 CP 链（可横向滑动）；选择提示单独一行并以省略号收尾，完整句子在 `title` 中。
- [ ] `ie-next-bar` 在 390×844 下低于 60 px、320×568 下低于 80 px；标题与摘要上下两行、摘要最多两行后省略，“查看说明”保留 44×44 的箭头按钮和完整无障碍名称；行动方名称不重复绘制。
- [ ] 下一步栏在手机上不重复 dock 已有入口（`orders` / `hand` / `war` 不出 `ie-next-shortcut`），`处理决策`、`查看目标`、`查看战斗`、`打开谈判` 与 `切换席位` 仍以按钮出现。
- [ ] 指令页的稳定弃牌块标题、按钮与首行卡牌同屏可见，卡牌清单在块内滚动；选择提示最多两行。
- [ ] 顶栏始终可见世界紧张度：5 个紧张格与数值，达到 3 时变红；390 与 320 宽度下顶栏都不横向滚动。
- [ ] ☰ 菜单中的席位条完整显示六个席位（每席 44 px，两列三行），并显示 `FR 法国` 这类国家名。
- [ ] 全屏地图的退出按钮（`ie-map-fullscreen-exit`）至少 44×44 px；手机框架条只有 `视图` 与查找两个控件，全屏与地名图层改在 `视图` 菜单的 `ie-map-fullscreen-menu` / `ie-map-layers-menu` 中切换，菜单在全屏后关闭。
- [ ] 手机弹窗（决策 `ie-decision-modal`、本土牌/目标选择 `ie-choice-modal`、战斗结果 `ie-battle-result-modal`、意大利表与各结果弹窗）贴底全宽、顶部圆角，`ie-choice-required` 的提示文案视觉隐藏但可被读屏读出；撤销 / 收起 / 关闭 / 底栏按钮至少 44×44 px；正文 `ie-choice-body` 是唯一滚动区，头部与底栏在滚动时保持原位；320 px 不横向溢出。
- [ ] 参考抽屉 `ie-reference-drawer` 关闭按钮 `ie-reference-close` 至少 44×44 px，6 个页签排成 3 列 × 2 行且每项至少 44 px，320/390 px 不出屏。
- [ ] 图表灯箱 `ie-chart-lightbox` 手机顶栏两行（标题 + 关闭 / 模式 + 缩放），关闭、模式与缩放按钮至少 44 px；文字模式无缩放控件；印刷原图可 1× / 2× / 3× 缩放，放大后图片超出 stage 并可拖动平移，点图在适应视图与 2× 间切换，关闭重开回到 1×。

## 9. 仅键盘

- [ ] 先选陆军产生合法目标；`Tab` 聚焦地图 `<svg data-testid="ie-map">`（仅当存在合法目标时是 tab 停靠点，否则 `tabindex=-1`）。
- [ ] 方向键按顺序在合法目标间移动并高亮，空间卡 `ie-space-card` 标 `聚焦目标` 并显示该目标自身信息；Home/End 到首尾；Enter/Space 提交，Esc 取消并恢复原选择。
- [ ] 仅一个合法目标时，页面上的 Enter 也可确认；在文本框/下拉框中按 Esc 不取消目标模式。
- [ ] 卡牌检查器 `ie-card-inspector`（`role="dialog"`、`aria-modal="true"`）打开时焦点落在 `ie-card-inspector-close` 并困在内部，Esc/点击遮罩关闭并还焦点；只显示当前语言卡面，滚动时吸顶关闭按钮可见。
- [ ] 会询问空间或势力的事件牌，检查器在操作按钮下方打印 `ie-card-situation`（“这张牌将涉及”）：每个候选地点给出控制者、关键区类型、驻军与设施；每个候选势力给出同盟框、与你的关系与公开数值；由别的席位作答的分组具名；列表超过 10 行时以“另有 N 处”收尾；不该预览的牌（回应/战斗/大战牌、门控未开、无目标）不出现该块。
- [ ] 待决面板与决策对话框在提示语下方打印同款 `ie-pending-situation`（“当前局面”），行文与检查器一致；只在查看者就是决策者、且选项是空间或列强/小国时出现（含条约空间、复员/逐出位移、意大利小国表与民族主义浪潮、大战中立部署/重新部署）；他席的决策与纯选项型决策不出现该块。
- [ ] 席位条整体只占一个 tab 停靠点（roving tablist）；桌面导航 `ie-desktop-nav` 同样单停靠点，方向键/Home/End 切页，Enter 切换选中页，欠决时高亮 `ie-turn-tab-action`；手机 `ie-orders-nav` 保留自身分页导航。

## 10. 双语

- [ ] 从中文（zh_CN）开始走遍棋盘，记录仍为英文的字符串：轨道条（年代、世界紧张、禁战、`?`/`☰` 提示、步骤标签）、回合面板（`指令`、CP 标签、`停牌`/`结束行动轮`、页签、摘要）、地图（空间卡、空间详情、行动组标题、`.ie-action-reason`、图例）、面板（`稳定`、`人力`、工业、关键区、预备、提示、印刷说明）、手牌（CP 链、状态行、行动按钮，不出现语言切换开关，原文在检查器 `英文原图` 后）、参考抽屉（标题、CRT 列头、费用表、流程、`ie-ref-log`）以及切换英文后的同一组字符串。
- [ ] 用站点顶栏语言开关切英文再切回中文，逐项确认翻转且无残留；渲染文本中不得出现 `{{`、`}}`、`undefined`、`[object Object]` 或裸键名。
- [ ] 中文界面允许保留英文的仅限：`CP`、`VP`、列强代码、规则编号与十一张印刷英文图表原图；其余应全部翻译。
- [ ] 挂载棋盘时 `document.documentElement.lang`（`zh-CN` / `en`）与 `document.title`（`帝国挽歌` / `Imperial Elegy`）随语言切换，卸载后恢复站点壳。

## 11. 减少动态效果

- [ ] 在操作系统中开启“减少动态效果”，保持浏览器为唯一前台应用。
- [ ] 手牌 `ie-card-<id>` 悬停/聚焦不再上浮 4 px 或放大 4%；欠决席位标签（`data-state="decide"`、`.ie-seat-tab-decide`）不再 1.6 s 脉冲；轨道条、回合面板、面板与手牌托盘的过渡均为 `none`。
- [ ] 关闭减少动态效果并刷新后，脉冲与悬停效果恢复。
- [ ] **（待确认）** 检查器滑入动画（`ie-inspector-in`，0.16 s）与地图悬停环透明度是否也应受减少动态效果约束，并确认实际表现。
