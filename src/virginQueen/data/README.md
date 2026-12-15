# Virgin Queen 官方场景与卡牌数据

本目录存放六人正式局的官方场景/设置数据；`../scenario.ts`、`../game.ts`、`../util.ts` 把记录适配为运行时。建局接受 `setupData.scenario`（`campaign` 或 `tournament`），本地对局同样可选。

## 来源

| 数据 | 来源 |
| --- | --- |
| Campaign/Tournament 设置、VP、战争、同盟、王室、赞助、科学奖励、海船长、将领入场 | `VQ_ScenarioBook_Final_Lo-Res.pdf` |
| 赞助人评级/类别与各 VP 奖励标记 | `Virgin_Queen_4.6.0.vmod`（`images/*.svg`、`buildFile.xml`） |
| 112 张牌的中文名与效果文本 | `public/vq-cards/` 扫描 OCR（RapidOCR + Apple Vision，人工核对） |
| 卡牌 CP、首回合可用性与印刷类别 | `中文規則.pdf` 第 42–56 页 |
| 重建的 92 地区地图与 13 海域 | `../constant/spaces.ts` |

场景与卡表使用 PDF 文本层及字号信息；卡名与效果由卡面扫描 OCR，其他数据不使用图像 OCR。

## 卡牌（`cards.ts`）

- 卡号按 PDF 阅读顺序（每页 3 列 × 6 行），与扫描印刷号核对；关键锚点已核对（`#4`、`#5`、`#11`、`#13`、`#28`、`#37`、`#58`、`#59`）。
- `中文規則.pdf` 42–56 页提供 `cp`、`availableFromTurn`（“輪”列）与印刷类别；每张牌都有 CP，`#111`、`#112` 为 `"variable"`。
- 中文名与效果文本为扫描 OCR（简体），去除排版换行，在 VP 表与两行势力卡加值处补标点。
- 本国/家族牌：奥斯曼 `#1`/`#2`，西班牙 `#3`/`#99`，新教 `#32`/`#111`，法国 `#33`/`#80`，HRE `#34`/`#35`，英格兰 `#36`/`#81`；`#54` 是事件牌不是家族牌。
- 类别映射：強制事件牌→`mandatory`、戰鬥牌→`combat`、應對牌→`response`、事件牌→`event`。
- 复杂效果记为 `{kind: "manual", handler: ...}`，不伪装成简化结构化效果；仅完全捕捉的效果（转化骰、额外战斗骰、简单放兵）使用 `types.ts` 的结构化变体。
- `power` 记录卡牌关联势力，不是通用可打性限制。

## 地图（`spaces.ts`）

- 基于运行时 92 地区重建，移除 `nicosia`，加入官方 `cyprus`。
- 补齐 Scenario Book 放置单位但原重建缺失的 29 个城市/要塞（Salonika、Scutari、Oran、Cartagena、Genoa、Malta、Zara、Corfu、Cyprus、Ravenna、Alkmaar、Haarlem、Arnhem、's-Hertogenbosch、Maastricht、Calais、Amboise、Rennes、Poitiers、Limoges、Montpellier、Avignon、Cognac、Bayonne、Berwick、Carlisle、Kinsale、Perth、Szigetvar）。
- 为天主教联盟（20.10）加入 Reims；Scenario Book 不在该地摆兵，4 条邻接为近似。
- 新增陆地连接标 `approximate: true`、`source: "scenario-book"`，为地理重建而非印刷地图扫描。
- `seville` 代表官方 Seville/Cadiz；`tripoli` 代表 Djerba/Tripoli。
- `OFFICIAL_LAND_LINKS` 已去重（原重建含重复 `geneva`/`turin`）。
- `official-map.ts` 是从 `Virgin_Queen_4.6.0.vmod` 的 `buildFile.xml` 提取的参考数据：183 个地区/世界定居点中心坐标、六组印刷本土区列表（England 13、Scotland 4、France 27、Bayonne 1、Netherlands 21、Germany 2）。模块不编码陆地邻接；该文件目前是替换重建目录的起点，运行时尚不消费。生成脚本：`python3 scripts/generate-vq-map-reference.py /path/to/Virgin_Queen_4.6.0.vmod`。

## 场景（`scenarios.ts`）

- Campaign（第 1–7 回合，1559–1598）与 Tournament（第 3–6 回合，1570–1593）支持 6 人或 2 人；`../scenario.ts` 应用双人移除组件；`../ownership.ts` 处理激活主要势力归属。独立 Lepanto 教学用第 1–3 回合、1–31 号牌及 `../tutorial.ts` 的势力卡轨道。
- 设置依据：2024 Living Scenario Book pp.4–5、10–13；官方 PDF 与发行包在仓库根目录。运行时覆盖与未完成规则见 `../../../VIRGIN_QUEEN.md`。
- `deck.ts` 构建牌池；`cardsInPlay` 与 `cardsRemoved` 划分 112 张牌。
- Tournament 设置把摩尔人起义（`#28`）放上棋盘。
- 场景 `phaseOrder` 为 `cardDraw → diplomacy → spring → action`；Card Draw 开始发牌，冬季后回到 Card Draw。
- Home 牌在 `availableFromTurn` 到达时进入手牌；春季部署秘密保留 1 张，其余面向下放势力卡（苏莱曼在位时奥斯曼可保留两张）；`"variable"` Home 牌（`#111`）等待其事件。
- HRE 宗教倾向按 23.5、25.2–25.3：三个特殊 VP 列取自 VASSAL 4.6 模块 `images/protspaces.jpg`（新教 `[0,0,0,0,1,3,5,7]`、平衡 `[0,0,2,4,4,2,0,0]`、天主教 `[7,5,3,1,0,0,0,0]`，对应轨道 10–14 至 45–49）。首次春季选择保密，直到冬季胜利检查需要才公开；未公开 VP 不计入公共分数与历史平手裁定；双人与教学跳过该规则。

## 其他数据表

- `royals.ts`：婚姻表、印刷评级与场景可用性。
- `patrons.ts`：赞助人评级与艺术家类别（取自模块计数片 SVG），含场景起始与后续入场者。
- `patronage.ts`：19 个各别 VP 奖励标记及数值/类别。Campaign 有 13 个艺术标记（六 1 VP、四 2 VP、三 3 VP）与 6 个科学标记（四 1 VP、两 2 VP）；Tournament 移除 +2 VP 画家 *Fight between Carnival and Lent* 与 +1 VP 艺术家 *Elegy for Suleiman*，剩 11 艺术与 6 科学标记。
- `seaCaptains.ts`：海船长表与各场景可用性。
- `scienceBonuses.ts`：9 项科学奖励。
- `leaders.ts`：设置与 Leader Entry Table 引用的将领。
- `world.ts`：粗粒度世界地图骨架（海域与定居点名称）；未提供实体世界地图，运行时支持基本远征出发/移动与殖民地放置，连接仍近似；境外战争在运行时状态记录而非该表。

## 运行时覆盖与限制

运行时使用场景地区、初始 VP 轨道、Protestant Spaces 轨道偏移、官方卡池与回合可用性、场景王室、赞助/科学目录与场景船长分配；当前数据含赞助人评级与完整 VP 奖励标记池。

教学之外的大多数复杂卡牌文本仍为手动结算；大维齐尔增募、苏伊士运河尝试与事件取消窗口在 `../cardEvents.ts` 为正式局与教学实现，含印刷人数限制；教学处理器在 `../tutorialEvents.ts`。引擎覆盖与简化见 `../../../VIRGIN_QUEEN.md` §二、§四。

## 离线地理底图

- `land-background.json`：来自 [Natural Earth 1:10m land](https://www.naturalearthdata.com/downloads/10m-physical-vectors/10m-land/)（公有领域）的裁剪预投影 SVG 路径，仅提供海岸线；地区、归属与连接仍来自场景目录，运行时不发外部请求。
- `hydro-background.json`：Natural Earth 1:10m 主要河流湖泊（`rivers_lake_centerlines`、`lakes`），按主/次河流权重区分。
- `relief-background.json`：Natural Earth 1:10m 山脉区域（`geography_regions_polys`），以细排线渲染并在棋盘视图中裁剪到海岸线。
- 重新生成：

```sh
python3 scripts/generate-vq-land.py /path/to/ne_10m_land.geojson
python3 scripts/generate-vq-hydro.py \
    /path/to/ne_10m_rivers_lake_centerlines.geojson \
    /path/to/ne_10m_lakes.geojson
python3 scripts/generate-vq-relief.py /path/to/ne_10m_geography_regions_polys.geojson
```

生成文件记录源 SHA-256、地理范围与 Douglas-Peucker 容差；`components/map-geometry.ts` 的范围与投影须与生成器一致。

世界地图小窗使用 `world-background.json`（更高精度 `ne_50m_land.geojson`）：`python3 scripts/generate-vq-world.py /path/to/ne_50m_land.geojson`。`data/world-map.ts` 提供印刷三角定居点名称、真实经纬度与家乡色；`components/world-map.tsx` 叠加当前控制/殖民地状态。

底图以原始地理投影存储；运行时 `warpSvgPath` 应用与城市/海域层相同的分区放大（低地、莱茵兰与北意大利略放大以便阅读，其余接近真实比例）；`mapData.ts` 再做确定性松弛消除标记重叠。印刷棋盘仅作视觉参考，经纬度与游戏邻接不变。

## 测试命令

```sh
./node_modules/.bin/jest src/virginQueen/data
./node_modules/.bin/tsc --noEmit
./node_modules/.bin/jest src/virginQueen
```

`data.test.ts` 检查 112 个唯一卡号、12 张家族牌、CP/回合覆盖、官方类别、牌堆划分、地图/将领/船长/赞助引用、SCM 数、VP 总计、Protestant Spaces 总计、战争/同盟对称、场景长度与设置顺序。
