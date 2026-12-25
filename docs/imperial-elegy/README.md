# Imperial Elegy — 实现说明

**Imperial Elegy: The Imperial World at War, 1850–1920**（VUCA Simulations，设计 Michael Lorino）的网页实现。本文是总览、运行与资产入口。

## 文档地图

- [`RULES.md`](RULES.md)：逐条规则覆盖、实现状态、引擎模块、剧本、自动默认与未决解释。
- [`CARDS.md`](CARDS.md)：122 张卡牌的逐卡记录，以及 VASSAL 模块勘误与数据修正。
- [`UI.md`](UI.md)：视觉令牌、桌面与手机版面、地图、3D 牌桌、谈判桌与手工验收清单。
- [`INVARIANTS.md`](INVARIANTS.md)：规则不变量目录与普查命令。

## 资料来源与优先级

1. `IE_playbook.pdf`：现行剧本册；战役设置、国家目标、卡牌说明与大战教学优先。
2. `IE_rule.pdf`：现行规则书（2026-03-20 勘误一并适用；31.0、2.2.2/2.3 等歧义按 [`RULES.md`](RULES.md) 记录的现行解释执行）。
3. `Imperial Elegy 1.1.0-beta.4.vmod`：VASSAL 模块，提供美术、印刷空间位置与战役存档交叉核对。

模块是 beta，存在已知制作错误；修正见 [`CARDS.md`](CARDS.md) 与数据中的 `source`/`correction` 字段。卡面文字据印刷面转录。

## 重现资产

```sh
python3 scripts/extract-imperial-elegy.py          # 发布资产 + 模块元数据
python3 scripts/extract-imperial-elegy.py --check  # 校验和检查
```

脚本读取 `.vmod`，逐字节复制美术到 `public/imperial-elegy/`，并生成：

- `public/imperial-elegy/manifest.json`：每个资产的路径、SHA-256、大小、尺寸、`kind`、`original`（压缩包路径或补充扫描源）、`source` 与 `note`；不含时间戳，输出稳定。
- `src/imperialElegy/data/generated/module.json`：棋盘、区域、卡槽与图像。
- `src/imperialElegy/data/generated/campaign-setup.json`：解码后的 `campaign-setup.vsav`。
- `src/imperialElegy/data/generated/deck-entry.json`：牌堆放置，仅用于交叉核对印刷年代带。

### 资产清单

| 类别 | 数量 | 发布位置 | 来源 |
| --- | --- | --- | --- |
| 地图 | 2 | `maps/world.jpg`、`maps/greatWar.jpg` | `Map-World f.jpg`、`GW Main Map T3.jpg` |
| 玩家面板 | 6 | `displays/{GE,UK,FR,AU,RU,OT}.{jpg,png}` | 六张 `Playerboard *`；英国用模块选中的 PNG |
| 参考表 | 11 | `charts/*` | 全部印刷图表，含 B1/B2 机器人 PAC |
| 行动牌 | 100 | `cards/action-013.jpg` … `-112.jpg` | `Action Card N_result.jpg`；021、082 为补充原始扫描 |
| 本土牌 | 12 | `cards/home-*.png` | `Home Card N P.png` |
| 大战牌 | 10 | `cards/great-war-01.png` … `-10.png` | `Great War Card N.png` |
| 国家目标 | 49 | `cards/goal-P-01.png` … | `Card P Objective N.png`；FR-22 为补充原始扫描 |
| 牌背 | 4 | `cards/back-*.png` | 行动/大战/目标/本土牌背 |
| 计数片 | 312 | `counters/*` | 每个唯一的 `PieceSlot` 图像 |
| 单位面 | 57 | `units/*` | 各强国正面与减员背面、UK 第 1/印度/英联邦陆军、OT 阿拉伯陆军、后备军徽标 |

已发布资产共 **506** 个（上表除单位面外之和：2 地图、6 面板、11 图表、4 牌背、312 计数片 + 100 行动、12 本土、10 大战、49 目标；另含单位面 57）；权威清单为 `public/imperial-elegy/manifest.json`。

模块缺少三张牌面（行动牌 #21、Wilhelm II #82、法国国家目标 #22），由 `scripts/imperial-elegy-supplements/` 中的补充原始扫描补齐（`action-021.jpg`、`action-082.jpg`、`goal-FR-22.png`），提取脚本逐字节发布并在清单中记录来源与校验和；不再有文字重建卡面。详见 [`CARDS.md`](CARDS.md)。

十一张参考表在 `src/imperialElegy/components/referenceCharts/`（`ChartTextView.tsx`）另有双语文字转录；表格、规则书与勘误不一致时显示表格内容并附注。

### 3D 牌桌纹理

`maps/world-table.jpg`（4096×2903，约 2.9 MB）与 `world-table-small.jpg`（1024×726，约 0.2 MB）；`panels/{GE,UK,FR,AU,RU,OT}.jpg`（约 1000×1282）及 `-small`；`panels/influence-track.jpg` 及 `-small`。`scripts/generate-ie-table-textures.py` 把校验和写入 `data/generated/table-textures.json`，`yarn ie:table:check` 在 CI 中校验；派生纹理不属于模块清单。

### 不发布的资产与版权

- 推广卡 P1–P3（`Action Card P1.jpg` 等）：延期内容。
- `Playerboard UK.jpg`（被模块选中的 PNG 取代）及牌堆布局板 `Card Deck Map.jpg` / `Map Card Deck.jpg`：非游戏美术。

美术与卡牌文字归 VUCA Simulations 及相关画师所有，仅用于本仓库现有私有 boardgame.io 部署中对已发行游戏的忠实实现。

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

席位顺序固定（4.3）：**GE、UK、FR、AU、RU、OT**（0–5）。本地热座始终挂载六个客户端，切标签不会重开对局；`1`–`6` 或 `[` / `]` 切换席位。**新游戏**（`ie-seat-setup`）先弹 `ie-new-game-dialog`，`ie-back-to-match` 可返回原对局。

### 单人

`/localIE/solo` 每列强一个单选项，可选剧本与 Scenario 4 的 “No GW” 修正；**开始单人** 写入 `{power, scenario, noGw}` 并进入 `/localIE/solo/play`，只挂载所选列强与五个无界面机器人客户端。唯一真人席位在外交阶段开始时自动结束谈判；**新游戏** 确认后回到 `/localIE/solo`。`/localIE?solo=1` 预勾 P2–P6 机器人。

### 在线 2–6 名真人

在线对局始终建立六个座位；大厅只选择真人数量（2–6），其余为机器人：

- 建房面板（`src/components/create-match.tsx`）预览尾部机器人席位，提交 `{numPlayers: 6, setupData: {bots: [...]}}`；`configuration.ts` 负责切分与校验，少于两名真人被拒绝。
- `engine/setup.ts` 写入公开的 `G.bots`；服务器由 `src/game/ieBotDriver.ts` 驱动机器人（独立身份入座、状态变化后询问 `botDecision`、连续三次被拒走阶段退出 move）。
- 允许任意席位中途交出/收回（`toggleBotSeat`、`moves.ts#setSeatBot`）；热座 `Local()` 创建对局时硬编码 `setupData: undefined`，因此热座把剧本放进传给 Client 的游戏定义 `setup`（`components/local.tsx#hotseatGame`），在线大厅走 `setupData`。

### 结算核对

单人、热座与在线局在战斗和标注的引擎选择后自动暂停等待共同核对，无需设置开关。陆战、海战和壕沟战完成损失与撤退后先核对战报，再处理追击、进港、后续海战与战斗胜负检查；`engineDefault` 记录的引擎代选（同盟移动、意大利表、危机表、大战爆发、1870 剧本赔款）逐条核对。规则要求玩家决定的普通事项仍由 `G.pending` 处理。

人类参战方与代选的当事人确认；没有人类当事人时按印刷座次由首位人类玩家确认。单人局由玩家核对全部结算，其他座位与观战者只读。窗口可收起查看地图，点击棋盘上的核对提示可重新打开；热座可切换到待确认座位；断线不代替确认，重连后继续。

可改本次涉及的单位步数、移除与恢复、位置、控制与占领标记及相关公开轨道，派生数据由引擎重算；保留骰点与原始战报，不重放整个规则链，隐藏目标、牌堆、叙事判定与行动顺序不开放直接编辑。任何修改或恢复原判定都会清除本轮确认；所有确认人认可同一版本后，修正才写入棋面，公开日志 `settlementConfirmed`/`settlementAdjusted` 记录，公开理由不要填写隐藏信息。

实现为 `G.settlementReviews` 与 `adjustSettlement`/`resetSettlementAdjustment`/`confirmSettlement`（校验座位、结算编号与版本）；核对期间拒绝普通操作与本地撤销并暂停机器人驱动，没有核对队列的旧存档从下一次结算开始使用。模拟器通过真实确认操作推进，纯电脑模拟没有人类核对人，玩家创建的对局须保留至少一个人类座位。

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
  constant/scenarios/    剧本数据
  constant/setup.ts      战役开局设置
  engine/                规则、牌堆、效果、待决、战斗、大战、胜负
    limitedWar.ts treatyChoice.ts greatWarFlow.ts greatWar.ts
    characteristics.ts nationality.ts combatCards.ts privacy.ts
    economy.ts playability.ts counters.ts poland.ts alliance.ts
    endPhase.ts navalMovement.ts crisisTable.ts
  components/            轨道条、回合面板、面板、抽屉、手牌、地图
```

矢量卡面（`components/CardFace.tsx`）按 `CardDef.clauses` 分段绘制正文，`shade: "grey"` 的段落复现印刷灰色条；`CardDef.playNote` 复现底部深色条件条（“Play at the start of…”“Playable by…”）。两者纯展示，`text` / `textZh` 仍是卡牌表与检查器读取的完整转录。内容按 2026-03-20 勘误显示：A053 已废除的小国 OR 分支不画，A100 灰条保留（引擎仍结算），A096 条件条含勘误追加的日本控制条款。见 [`CARDS.md`](CARDS.md) §5。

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

测试中不要用固定 `setTimeout`/`waitForTimeout` 等待状态：套件读取 `_stateID` 变化，Playwright 等待具体状态。完整结果以 GitHub Actions 为准。IE 浏览器覆盖由 CI 的 `ie-mobile-browser` job 运行 `e2e/ie-mobile-dock.spec.ts`、`e2e/ie-contrast.spec.ts`、`e2e/ie-map-actions.spec.ts`，以及 `playwright.table3d.config.ts` 的 3D 档案检查；设计门禁为 `yarn ie:tokens:check`、`yarn ie:contrast`、`yarn ie:table:check`。

## 实现边界摘要

完整逐条记录见 [`RULES.md`](RULES.md)。主要限制：

- 条约受益方限于独立小国，不允许任意中立小国。
- 18.7/19.7 撤退仅唯一合法目的地自动结算，组合超过 512 种时逐单位待决；25.5/25.6 的机器人默认选择由引擎确定性裁定并在日志标 `engineDefault`。
- 架空大战第 2–5 步均为真实 setup 待决（建设点、未控制关键区、人力、按席位私密暂存后统一公开的部署）；历史大战教学的 Fiji 以离图控制标记保存，`Mediterranean` 按裁定采用西地中海。
- 大战联运的两支分队可分盒出发，但途中拦截仍要求先会合；两栖/海运装载与航行在同一行动轮完成；19.1 延续需同队移动。
- 促销卡 P1–P3 与印刷 Quick Start 教程脚本不在范围；机器人 PAC 的剩余近似（“+1 DRM 才进攻”的预览不含未承诺精锐/支援、预算 >2 必须行动时仍按旧行进攻、海军行不进该门禁、未进方向表而只能按“≤2 CP 才打”兜底的普通事件行（18 处处理器，方向由玩家选择或骰子决定））见 [`RULES.md`](RULES.md) 规则 34。
- 25.5 对机器人取最高印刷 VP。现有负 VP 修正已并入 `vp`；仓库没有独立的 −1 VP 标记或 GE/RU 特性改 NG 分的印刷来源，故不另造机制。
- 33.4 梅特涅遗产按印刷的第 1 回合触发（战役/1850）；1870、1880 与 GW 系列开局晚于第 1 回合，不触发。
- 2026 规则审计修复见 `RULES.md` 末尾与 `rulebookAuditFixes.test.ts`；17.1/29.1 的 TSRR 共用者印刷差异按各自步骤执行。
