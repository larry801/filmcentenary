# Imperial Elegy — 实现说明

**Imperial Elegy: The Imperial World at War, 1850–1920**（VUCA Simulations，设计 Michael Lorino）的网页实现；本文是总览、运行与资产入口。

## 文档地图
- [`RULES.md`](RULES.md)：逐条规则覆盖、实现状态、引擎模块、剧本、自动默认与未决解释。
- [`CARDS.md`](CARDS.md)：122 张卡牌的事件与裁定、VASSAL 模块勘误与数据修正。
- [`UI.md`](UI.md)：视觉令牌、桌面与手机版面、地图、3D 牌桌、谈判桌与手工验收清单。
- [`INVARIANTS.md`](INVARIANTS.md)：规则不变量目录与普查命令。
## 资料来源与优先级
1. `IE_playbook.pdf`：现行剧本册；战役设置、国家目标、卡牌说明与大战教学优先。
2. `IE_rule.pdf`：现行规则书（2026-03-20 勘误一并适用；31.0、2.2.2/2.3 等歧义按 [`RULES.md`](RULES.md) 的现行解释）。
3. `Imperial Elegy 1.1.0-beta.4.vmod`：VASSAL 模块，提供美术、印刷空间位置与战役存档交叉核对。模块是 beta，有已知制作错误：修正见 [`CARDS.md`](CARDS.md) 与数据中的 `source`/`correction` 字段；卡面文字据印刷面转录。
## 重现资产
```sh
python3 scripts/extract-imperial-elegy.py          # 发布资产 + 模块元数据
python3 scripts/extract-imperial-elegy.py --check  # 校验和检查
```
脚本读取 `.vmod`，逐字节复制美术到 `public/imperial-elegy/`，并生成 `manifest.json`（每资产路径、SHA-256、大小、尺寸、`kind`、`original`、`source`、`note`，不含时间戳、输出稳定）、`data/generated/module.json`（棋盘/区域/卡槽/图像）、`campaign-setup.json`（解码 `campaign-setup.vsav`）与 `deck-entry.json`（牌堆放置，仅交叉核对年代带）。资产共 **506** 个，权威清单为 `public/imperial-elegy/manifest.json`：地图 2、玩家面板 6、参考表 11、牌背 4、计数片 312，行动牌 100、本土牌 12、大战牌 10、国家目标 49，另含单位面 57。模块缺三张卡面（行动 #21、Wilhelm II #82、法国国家目标 #22），由 `scripts/imperial-elegy-supplements/` 的补充原始扫描补齐（`action-021.jpg`、`action-082.jpg`、`goal-FR-22.png`），提取时逐字节发布并在清单记来源与校验和；不再有文字重建卡面。详见 [`CARDS.md`](CARDS.md)。

- 十一张参考表在 `src/imperialElegy/components/referenceCharts/`（`ChartTextView.tsx`）另有双语文字转录；表格、规则书与勘误不一致时显示表格内容并附注。
- **3D 牌桌纹理**：`maps/world-table.jpg`（4096×2903，约 2.9 MB）与 `world-table-small.jpg`（1024×726，约 0.2 MB）；`panels/{GE,UK,FR,AU,RU,OT}.jpg`（约 1000×1282）及 `-small`；`panels/influence-track.jpg` 及 `-small`。`scripts/generate-ie-table-textures.py` 把校验和写入 `data/generated/table-textures.json`，`yarn ie:table:check` 在 CI 校验；派生纹理不属于模块清单。
- **不发布的资产与版权**：推广卡 P1–P3（延期内容）与牌堆布局板 `Card Deck Map.jpg` / `Map Card Deck.jpg` 不发布（非游戏美术），`Playerboard UK.jpg` 已被模块选中的 PNG 取代。美术与卡牌文字归 VUCA Simulations 及相关画师，仅用于本仓库私有 boardgame.io 部署中对该游戏的忠实实现。

## 运行
```sh
yarn start   # Vite 开发服务器
yarn serve   # 构建 + boardgame.io 服务器（多人）
```

- 本地热座 `/localIE`；单人（选一个列强，其余五个为规则 34 机器人）`/localIE/solo`；印刷棋面（静态 1:1）`/board/imperialElegy`；在线建局 `/imperialElegy`，加入/观战 `/join/imperialElegy/:matchID/:player` 或 `/spectate`；3D 牌桌在地图“视图 / View”菜单切换 `3D`（选择被记住），全屏地图点取景栏或轨道条的 `⛶`，或按 `f`。
- 席位顺序固定（4.3）GE、UK、FR、AU、RU、OT（0–5）；本地热座始终挂载六个客户端，`1`–`6` 或 `[` / `]` 切换席位；**新游戏**先弹 `ie-new-game-dialog`，`ie-back-to-match` 可返回原对局。
- 单人：**开始单人** 写入 `{power, scenario, noGw}` 并进入 `/localIE/solo/play`，只挂所选列强与五个无界面机器人；唯一真人席位在外交阶段开始时自动结束谈判。`/localIE?solo=1` 预勾 P2–P6 机器人。
- 在线 2–6 名真人：始终建立六个座位，大厅只选真人数量，其余为机器人；`configuration.ts` 做切分与校验（少于两名真人被拒），机器人在服务端由 `src/game/ieBotDriver.ts` 驱动（连续三次被拒走阶段退出），可中途交出/收回席位（`toggleBotSeat`）。

## 结算核对
单人、热座与在线局在战斗和标注的引擎选择后自动暂停等待共同核对：陆战、海战、壕沟战完成损失与撤退后先核对战报，再处理追击、进港与胜负；`engineDefault` 记录的代选逐条核对。人类参战方确认，无人类当事人时按印刷座次由首位人类玩家确认；单人局由玩家核对全部结算。可改本次单位步数、移除与恢复、位置、控制/占领标记与相关公开轨道，派生数据由引擎重算；任何修改或恢复原判定都会清除本轮确认，确认后公开日志记 `settlementConfirmed`/`settlementAdjusted`。实现为 `G.settlementReviews` 与 `adjustSettlement`/`confirmSettlement`，核对期间拒绝普通操作与本地撤销。

## 数据布局
```text
src/imperialElegy/
  types.ts game.ts moves.ts（状态、阶段/playerView、moves）、configuration.ts（固定席位与剧本）、constant/（spaces、powers、cards、cards.data、goals、scenarios、setup）
  engine/（规则、牌堆、效果、待决、战斗、大战、胜负：limitedWar/treatyChoice/greatWarFlow…）、components/（轨道条、回合面板、抽屉、手牌、地图）
```

矢量卡面（`components/CardFace.tsx`）按 `CardDef.clauses` 分段绘制正文，`shade: "grey"` 段落复现印刷灰条，`playNote` 复现底部条件条；两者纯展示，`text`/`textZh` 仍是完整转录。内容按 2026-03-20 勘误显示（A053 废除分支不画、A100 灰条保留、A096 条件条含日本条款），见 [`CARDS.md`](CARDS.md) §5。

## 验证
```sh
./node_modules/.bin/jest src/imperialElegy
./node_modules/.bin/tsc --noEmit && ./node_modules/.bin/tsc -p tsconfig.server.json
yarn build && yarn test && yarn test:e2e
python3 scripts/extract-imperial-elegy.py --check
```

IE 浏览器覆盖由 CI 的 `ie-mobile-browser` job 跑 `e2e/ie-mobile-dock.spec.ts`、`e2e/ie-contrast.spec.ts`、`e2e/ie-map-actions.spec.ts` 及 `playwright.table3d.config.ts` 的 3D 档案检查；设计门禁为 `yarn ie:tokens:check`、`yarn ie:contrast`、`yarn ie:table:check`。测试中不用固定 `setTimeout`/`waitForTimeout`，套件读 `_stateID` 变化、Playwright 等具体状态；完整结果以 GitHub Actions 为准。

## 实现边界
- 条约受益方限于独立小国，不允许任意中立小国。
- 18.7/19.7 撤退仅唯一合法目的地自动结算，组合超过 512 种时逐单位待决；25.5/25.6 机器人默认选择由引擎确定性裁定并在日志标 `engineDefault`，对机器人取最高印刷 VP。负 VP 修正已并入 `vp`，仓库没有独立的 −1 VP 标记来源，不另造机制。
- 架空大战第 2–5 步均为真实 setup 待决（建设点、未控制关键区、人力、按席位私密暂存后统一公开的部署）；历史大战教学的 Fiji 以离图控制标记保存，`Mediterranean` 按裁定采用西地中海。
- 大战联运两支分队可分盒出发，但途中拦截要求先会合；两栖/海运装载与航行在同一行动轮完成；19.1 延续需同队移动。
- 促销卡 P1–P3 与印刷 Quick Start 教程不在范围；机器人 PAC 剩余近似（“+1 DRM 才进攻”预览不含未承诺精锐/支援、预算 >2 必须行动时仍按旧行进攻、海军行不进该门禁、18 处仅能按“≤2 CP 才打”兜底的普通事件行）见 [`RULES.md`](RULES.md) 规则 34。
- 33.4 梅特涅遗产按印刷第 1 回合触发（战役/1850）；1870、1880 与 GW 系列开局晚于第 1 回合，不触发。
- 2026 规则审计修复见 `RULES.md` 末尾与 `rulebookAuditFixes.test.ts`；17.1/29.1 的 TSRR 共用者印刷差异按各自步骤执行。
