# Imperial Elegy — 资产来源

`Imperial Elegy: The Imperial World at War, 1850–1920`（VUCA Simulations，Michael Lorino）的网页实现。所有公开图片直接取自 `Imperial Elegy 1.1.0-beta.4.vmod`（VASSAL 3.7.26），提取脚本逐字节复制。

十一张参考表在 `src/imperialElegy/components/referenceCharts/`（`ChartTextView.tsx`）另有双语文字转录；表格、规则书与 2026 年 3 月勘误不一致时，显示表格内容并附注（见 [`CORRECTIONS.md`](CORRECTIONS.md) 与 [`IMPLEMENTATION_STATUS.md`](IMPLEMENTATION_STATUS.md)）。

| 类别 | 数量 | 发布位置 | 来源 |
| --- | --- | --- | --- |
| 地图 | 2 | `maps/world.jpg`、`maps/greatWar.jpg` | `Map-World f.jpg`、`GW Main Map T3.jpg` |
| 玩家面板 | 6 | `displays/GE.jpg`、`displays/UK.png`、`displays/FR.jpg`、`displays/AU.jpg`、`displays/RU.jpg`、`displays/OT.jpg` | 六张 `Playerboard *`；UK 使用模块选中的 PNG |
| 参考表 | 11 | `charts/*` | 全部印刷图表，含 B1/B2 机器人 PAC |
| 行动牌 | 100 | `cards/action-013.jpg` … `cards/action-112.jpg` | `Action Card N_result.jpg`；021、082 为补充原始扫描 |
| 本土牌 | 12 | `cards/home-GE-01.png` … `cards/home-OT-12.png` | `Home Card N P.png` |
| 大战牌 | 10 | `cards/great-war-01.png` … `-10.png` | `Great War Card N.png` |
| 国家目标 | 49 | `cards/goal-P-01.png` … | `Card P Objective N.png`；FR-22 为补充原始扫描 |
| 牌背 | 4 | `cards/back-*.png` | 行动/大战/目标/本土牌背 |
| 计数片 | 312 | `counters/*` | 每个唯一的 `PieceSlot` 图像 |
| 单位面 | 57 | `units/*` | 各强国正面与减员背面、UK 第 1/印度/英联邦陆军、OT 阿拉伯陆军、后备军徽标 |

权威清单为 `public/imperial-elegy/manifest.json`：每个资产记录 `kind`、游戏 id、`original`（压缩包路径或补充扫描源路径）、`published`（相对 `public/imperial-elegy/` 的路径）、`checksum`（SHA-256）、`bytes`/`width`/`height`、`source` 与 `note`。模块缺少三张牌面（行动牌 #21、Wilhelm II #82、法国国家目标 #22）或槽位图像错误，现由 `scripts/imperial-elegy-supplements/` 中的补充原始扫描补齐：`action-021.jpg`、`action-082.jpg`、`goal-FR-22.png`（由提供的 JPEG 无损转为 PNG 以匹配目标牌扩展名）。提取脚本将这些文件逐字节发布为 `cards/action-021.jpg`、`cards/action-082.jpg`、`cards/goal-FR-22.png`，并在清单中记录补充来源、尺寸与校验和；不再有文字重建卡面。详见 [`CORRECTIONS.md`](CORRECTIONS.md)。

两张机器人玩家辅助表也取自模块：`charts/bot-pac-1.png` = `images/Chart Bot 1.png`，`charts/bot-pac-2.png` = `images/Chart Bot 2.png`；`referenceCharts/botPlayerAid1.ts` / `botPlayerAid2.ts` 是它们的双语转录，`engine/bot.ts` 的 B1/B2 行为已按图表逐项交叉核对，修正与仍保留的近似项记录在 [`RULES_COVERAGE.md`](RULES_COVERAGE.md) 的规则 34 部分。

## 3D 牌桌纹理

`maps/world-table.jpg`（4096×2903，约 2.9 MB）与 `world-table-small.jpg`（1024×726，约 0.2 MB）；`panels/{GE,UK,FR,AU,RU,OT}.jpg`（1000×1282–1283，约 0.2 MB）及 `-small`（560×718，约 0.06 MB）；`panels/influence-track.jpg`（900×1333，约 0.24 MB）及 `-small`（480×711，约 0.07 MB）。

`scripts/generate-ie-table-textures.py` 将校验和写入 `src/imperialElegy/data/generated/table-textures.json`，`yarn ie:table:check` 在 CI 中校验。它们不属于模块清单（清单已覆盖源扫描图 `maps/world.jpg`、`displays/*`、`charts/influence-track.png`）。立牌使用模块计数片，`units/` 按角色名发布：每个强国/单位族一个正面、“Reduced”背面及 `units/reserve-badge.jpg`。

校验命令：`python3 scripts/extract-imperial-elegy.py --check`；生成器不写时间戳，因此重复提取结果稳定。

## 不发布的资产

- 推广卡 P1–P3（`Action Card P1.jpg` 等）：延期内容。
- `Playerboard UK.jpg`（被模块选中的 PNG 取代）及牌堆布局板 `Card Deck Map.jpg` / `Map Card Deck.jpg`：非游戏美术。

## 版权

美术与卡牌文字归 VUCA Simulations 及相关画师所有，仅用于本仓库现有私有 boardgame.io 部署中对已发行游戏的忠实实现。
