# 矢量地图

地图由矢量绘制，而不是单张烘焙位图：

- **地形**（海岸线、地区底色、海域）从扫描图描摹到 `src/imperialElegy/data/map-background.json`（约 120 KB SVG 路径，与 `constant/spaces.ts` 共用 7706×5462 坐标系）。
- **空间标记、连接线、名称、单位数与控制色**随实时棋面更新。
- **空间计数片**同时显示在平面图与 3D 牌桌的单位堆上方：控制、战时占领、影响力、外交、同盟与严格中立各有独立计数片；要塞与绥靖显示当前数值（包括放置的 0）。平面图在点状缩放级别只对选中空间与目标显示计数片。点击计数片选中其空间，悬停查看详情。两种视图共用 `components/spaceCounters.ts` 与已发布计数片美术；无印刷牌面的小国使用国家缩写。
- **大战棋盘**（`maps/greatWar.jpg`）仍为图片：约 1.6 MB 的参考图，无交互空间，仅在其页签打开时加载。

## 两张图集

交互棋盘提供两张可玩地图（欧美按钮已删除，欧洲与美洲在 **整幅地图** 中查看）：

- **亚洲（Asia）**：亚洲棋盘与太平洋框；
- **非洲（Africa）**：非洲插图（北非空间在主地图上，用 **整幅地图** 查看）。

切换位于地图的 **视图 / View** 菜单（`ie-map-menu`；`ie-map-section-asia`、`ie-map-section-africa`），手机上也是菜单内的普通行。选择后 `components/map.tsx` 将 SVG viewBox 裁剪到该区域并限制平移/缩放，3D 牌桌则把相机框到同一子地图并使其充满视口；**整幅地图** 恢复完整印刷图。空间查找会自动切到目标所在图集，主地图上的空间回到整幅地图。

## 重新生成地形

描摹路径由脚本生成，不手绘。替换扫描图后运行：

```sh
python3 -m pip install --user numpy pillow
python3 scripts/generate-ie-map.py --preview /tmp/board.png
```

脚本步骤：抹掉运行时重绘的印刷覆盖物（空间计数片、邻接线、海军框底板、图表板）；将纸面分类为陆地（暖色羊皮纸）或水域（冷色）；用有界广度优先填充从周围修补被抹掉的计数片，避免海岸线上的计数片挖缺口或海面上的图表封口；描摹陆地、简化并平滑，按棋盘区域（主地图、非洲与北美插图）输出偶奇填充路径。

`src/imperialElegy/map-background.test.ts` 校验提交的 JSON 与扫描图一致（SHA-256）、每条子路径闭合、插图在主地图内、每个空间都落在印刷纸面内。

## 印刷连接线

相邻空间之间绘制连线，线型含义：

| 线型 | 含义 |
| --- | --- |
| 深色实线 | 普通陆地边界 |
| 深色虚线 | 困难边界（阿尔卑斯、喀尔巴阡、高加索） |
| 粗虚线 | 严酷边界 |
| 点划线 | 西伯利亚大铁路 |
| 水上红色实线 | 海上航线 |

全部来自 `constant/spaces.ts` 的 `CONNECTIONS`，样式在 `components/connectionStyle.ts`。每条线两端裁剪到标记边缘，海路遮罩到描摹水域；选中空间的连线会高亮重绘。港口额外印有锚标；全部 120 条海路同时绘制会造成海面蛛网，因此静止时由锚标表达，选中空间时显示航线。

## 交互

交互规则在 `components/map-geometry.ts`，无 DOM 测试在 `components/map-geometry.test.ts`：

- 空间点击半径按屏幕像素计算（鼠标 14 px、触摸 22 px）并钳制，适配缩放时可点、放大时不会误触邻近目标。
- 距离指针最近的标记获胜，合法目标有少量优先权重。
- 滚轮与双指缩放围绕指针，平移被限制以保证棋盘始终覆盖视口。
- 双指缩放会保持结果：抬起一指后另一指的少量漂移执行 `panBy`，不会弹回手势开始时的视图；地图元素尺寸变化（手机浏览器栏收起、底部 dock 打开）也不会重新构图，视图以棋盘单位保存，仅首次测量时取景。
- 地名按重要性贪心放置（选中、合法目标、有驻军、首都、其余），互不重叠且不压住相邻标记的计数片；放大后显示更多地名。

### 查看空间

悬停空间（平面图或 3D 牌桌）打开同一张卡（`components/StackPopover.tsx`），展示空间完整记录：

| 行 | 来源 |
| --- | --- |
| 名称、空间类型、关键区类别 | `SPACES[id]`、`effectiveKeyType` |
| 控制、战时占领、影响力/外交/同盟 | `G.spaces[id]`、`controlLabel` |
| 要塞、绥靖、叛乱 | `G.spaces[id]` |
| 壕沟态势或壕沟线 | `state.trench?.status`、`state.trenchLine` |
| 燃点战区 | `spaceFlashpointNames` |
| 港口 | `SPACES[id].ports` |
| 相邻空间（先 6 个，再显示数量） | `neighboursOf` |
| 该席位的补给线 | `hasLoc`（5.6）；观战者省略 |
| 各兵力组（按强国、兵种、步数） | `spaceFacts` |

`spaceFacts` 与 `stackSummary` 共用分组和减员规则。玩家按先六强国、再小国名称排序；小国计数片用中性色加简短归属标记（如 `BEL`）。空间卡列出完整堆叠，包括叛军、美国和意大利计数片。

悬停打开的卡不抢焦点，点击棋盘关闭。触屏用地图的 **i** 按钮（`ie-map-space-info`）为选中空间打开同一张卡，`+N` 计数也打开它。卡片底部显示地图提示 `mapHint`，标题 `heading` 说明点击后的行为（当该空间是当前合法目标时）。

### 从地图执行空间操作

不打开指令抽屉也可操作空间。弹出层（`components/SpaceActionPopover.tsx`）出现方式：

- 平面图或 3D 牌桌上 **右键**（右键拖动仍用于平移；只有未拖动的右键才打开）；
- **长按** 500 ms（`LONG_PRESS_MS`），移动超过 6 px（`DRAG_THRESHOLD_PX`）、第二指或合成 `contextmenu` 会取消；
- 选中空间卡上的 **Actions / 动作** 按钮（桌面与手机均有）。

弹出层与指令列表共用 `spaceActions`（`spaceActionModel.ts#spaceActionRowsForSpace`），标签、费用、可用性与印刷拒绝原因一致。弹出层标题取其所打开的空间，不改变地图当前选择（打开它不能取消软瞄准模式；依赖选择的行只在所选单位实际所在空间出现）。只有 `submitTargeting` 在地图点击时消耗 CP；弹出层各行通过 `doAction` 执行。观战者、机器人席位或处于 pending 决策/战斗/结算的棋盘不显示弹出层；本行动轮不能行动的席位仍得到只读卡。Esc（捕获阶段处理，避免棋盘自身 Esc 同时取消选择）或外部点击关闭。

所有棋盘面板都可从标题栏折叠（`components/theme.tsx#IEPanel`）；标题栏控件保持原行为，折叠按钮带 `aria-expanded`。折叠后的地图面板显示当前合法空间数，决策面板显示有决策等待。

空间选择器（`components/SpacePicker.tsx`）支持两种印刷语言搜索（“柏林”与 “berlin” 均可）、按地区过滤、只显示当前决策可用空间、将地图居中到空间而不选中；过滤逻辑在 `components/spaceFilter.ts`。

## 印刷版图

`/board/imperialElegy` 是单一的静态矢量版图：保留扫描图 6693×4382 纸面框，依据 `constant/spaces.ts` 绘制全部空间、边界、海军框底板、计数旗、名牌、图表与轨道。运行时零请求：无 `<image>`、无外部字体、导出时不依赖样式表。

- 路由组件：`src/imperialElegy/components/PrintedBoardPage.tsx`，地图视图菜单中的 **印刷版图 / Printed board** 入口。
- 版图组件：`src/imperialElegy/components/PrintedBoard.tsx`，使用与游戏地图相同的描摹地形。
- 导出：页面 **Download SVG** 按钮按原生尺寸序列化内联 SVG；提交的快照为 `public/imperial-elegy/maps/imperial-elegy-board.svg`，由 `/imperial-elegy/maps/imperial-elegy-board.svg` 提供。页面支持 100–400% 查看缩放；打印时隐藏工具栏与顶栏。
- 测试：`printedBoard.test.tsx` 检查全部陆地空间、海军框底板、十一张印刷图表、四种边界线型，以及不含位图或网络引用。

## 实时地图沿用印刷视觉语言

- 每个受控计数片在控制色下带米色纸边和印刷国旗；少数民族国旗优先于控制者国旗。
- 首都为八角星，海军基地三角形，领土圆形；海军框为带蓝色标题带与锚标的米色底板。
- 地名印在米色名牌上，选中/高亮名牌染金。
- 海域、纸面、海岸线与经纬网使用独立版图的配色。

共享基础件（`Flag`、`capitalStar`、`PrintedNameplate`、`markerRadius`、旗帜选择）在 `components/printedStyle.tsx`，防止参考版图与实时棋盘漂移；`printedMap.test.tsx` 固定旗帜、名牌与海军框底板层。
