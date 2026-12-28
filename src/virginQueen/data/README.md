# Virgin Queen 官方场景与卡牌数据

存放正式局（Campaign / Tournament）及教学的场景、卡牌、地图与人物数据，由 `../scenario.ts`、`../game.ts`、`../util.ts` 适配到运行时（规则覆盖与限制见 `../../../VIRGIN_QUEEN.md`）。

## 数据来源

| 数据 | 来源 |
| --- | --- |
| 场景设置、VP、外交、王室、科学奖励、海船长、将领入场 | [`docs/reference/virgin-queen/scenario-book.pdf`](../../../docs/reference/virgin-queen/scenario-book.pdf)（文本层） |
| 欧洲印刷地图 155 地区/249 邻接、赞助人评级与 VP 标记、HRE 宗教 VP 列 | `Virgin_Queen_4.6.0.vmod`（`images/*`、`buildFile.xml`） |
| 112 张卡 CP、入场回合与印刷类别 | `中文規則.pdf` 第 42–56 页 |
| 112 张卡中文名与效果 | `public/vq-cards/` 扫描 OCR + 人工核对；扫描原图见 [`docs/reference/virgin-queen/card-scans.zip`](../../../docs/reference/virgin-queen/card-scans.zip) |
| 欧洲与世界离线地理底图 | Natural Earth 1:10m（欧洲）与 1:50m（世界），公有领域 |

## 文件说明

- `cards.ts` / `deck.ts`：112 张官方牌（12 张家族牌：`#1/#2`、`#3/#99`、`#32/#111`、`#33/#80`、`#34/#35`、`#36/#81`；`#111/#112` 为 `"variable"`）、牌堆划分与移除列表。复杂效果记为 `{kind: "manual", handler}`，不伪装成简化结构化效果；`power` 为关联势力而非通用可打限制。
- `print-map.ts` / `official-map.ts`：以 VASSAL 4.6.0 印刷地图为准的 155 个欧洲地区与 249 条陆地邻接（17 条 pass；`seville`=Seville/Cadiz，`tripoli`=Djerba/Tripoli，`sienna` 沿用 VASSAL 拼写）；参考坐标由 `python3 scripts/generate-vq-map-reference.py /path/to/Virgin_Queen_4.6.0.vmod` 生成。
- `scenarios.ts`：Campaign（1–7 回合）与 Tournament（3–6 回合）开局配置、HRE 宗教倾向 VP 列；2–5 人组件移除在 `../scenario.ts`，教学在 `../tutorial.ts`。
- `royals.ts` / `patrons.ts` / `patronage.ts` / `seaCaptains.ts` / `scienceBonuses.ts` / `leaders.ts`：王室、赞助人、19 枚赞助 VP 标记（Tournament 移 2 枚）、船长、9 项科学奖励与将领表。
- `world.ts` / `world-map.ts`：世界地图海域/定居点近似骨架与真实经纬度。

## 离线地理底图重新生成

运行时不发外部请求；底图以原始投影存储，由 `warpSvgPath` 分区微调、`mapData.ts` 消除标记重叠。生成文件记录源 SHA-256，修改地理范围/投影须与 `components/map-geometry.ts` 保持一致。

```sh
python3 scripts/generate-vq-land.py /path/to/ne_10m_land.geojson
python3 scripts/generate-vq-hydro.py /path/to/ne_10m_rivers_lake_centerlines.geojson /path/to/ne_10m_lakes.geojson
python3 scripts/generate-vq-relief.py /path/to/ne_10m_geography_regions_polys.geojson
python3 scripts/generate-vq-world.py /path/to/ne_50m_land.geojson
```

## 验证

```sh
./node_modules/.bin/jest src/virginQueen/data
```

`data.test.ts` 校验 112 唯一卡号、12 家族牌、牌堆划分、引用完整性、SCM/VP/Protestant Spaces 总计与外交对称性。
