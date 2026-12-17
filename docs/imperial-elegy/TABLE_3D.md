# Imperial Elegy — 3D 牌桌

桌面端默认打开 3D 牌桌；手机与不支持 WebGL 的浏览器默认使用平面图；已保存的视图偏好在受支持时优先。相关文档：[`VISUAL_SYSTEM.md`](VISUAL_SYSTEM.md)、[`README.md`](README.md)、[`ASSETS.md`](ASSETS.md)。

## 1. 定位

同一棋盘的第二种呈现：印刷地图铺在桌面上，实时控制板位于其上，单位计数片以纸板立牌站立。它与平面图共享同一 `G`、选择、合法目标与 `onSelect`，不是第二套实现。

| 材质 | 外观 |
| --- | --- |
| `felt`（默认） | 深绿布面、木质边框、暖色主光、柔和阴影 |
| `paper` | 纸面底色、中性光、无边框 |

通过地图的 `平面图 / 3D` 开关或 Display → Map 切换；选择存入 `ie_map_view`、`ie_table_art`。计数片有两种显示方式：**立牌 / Standees**（默认）与 **平放 / Flat**（将印刷面平铺如真实计数片），位于地图视图菜单 Presentation 区（`ie-table-counters-standee` / `ie-table-counters-flat`），保存于 `ie_table_tokens`，只改变呈现不改变数据。

## 2. 控制

| 手势 | 效果 |
| --- | --- |
| 左键拖动桌面 | 平移 |
| 右键拖动 / 单指拖动 | 环绕（偏航与俯仰，俯仰下限 29°） |
| 滚轮 / 双指 | 围绕指针缩放 / 朝注视点缩放 |
| 右键点击 / 长按 | 打开局部动作菜单 |
| 点击 / 拖动可选计数片 | 选中整组 / 移动超过 6 px 后抬起并在合法目的地释放 |
| 双击 / Space | 聚焦空间 / 恢复俯视 |
| 悬停时按 Alt | 放大堆叠或手牌预览 |
| Escape | 取消拖动，或关闭当前选择/图层 |
| `W A S D` | 按屏幕方向移动注视点（上/左/下/右） |
| 角落摇杆（触屏） | 同样移动，偏转量即速度 |
| 点击空间标记 | 选中空间（`onSelect`，与平面图一致） |
| 点击影响力图表 | 打开该强国的 TE/TA/中立卡（行动阶段可放置标记） |
| `⌂` | 框选整张桌面（含玩家面板） |
| 方向键 / Home / End | 循环合法目标 |
| Enter | 选择聚焦目标 |
| `+ / − / ⟲ / ◎ / ⌃` | 缩放、重置、适配目标、俯视 65° |

直接选取默认开启并跟随 `ie_direct_move`。在 Orders 中点击计数片可切换单个单位。两种地图都用 `legalStackTargets` 计算整个选择；蓝色圆环表示移动，红色战斗，金色铁路，双圈表示多个选项；大战陆军机动要求单个单位。释放前预览仅在本地；棋面快照变化或行动席位丢失会取消未完成的拖动。

行走是按住持续移动而非每次按键一步：每帧按 `WALK_PIXELS_PER_SECOND`（舞台 620 px/s，任意缩放速度感一致）移动相机，注视点限制在纸面内，持续按键不会走出视野。拖动则故意不设限，直到指针抬起。行走算术在 `table3d/walk.ts`，`camera.ts#walkCamera` 将其转为与拖动相同的平移。

俯仰下限 `MIN_PITCH = 0.5 rad ≈ 29°` 写在相机中而非设置中，避免纸面被压成一条线、地名被前方计数片遮挡、平坦图层挤进同一深度桶。所有相机控制都有键盘等价，舞台只占一个焦点停留点；合法目标同时以屏外按钮（`ie-space-*`）暴露给读屏器，避免 145 个 Tab 停留点。

### 手动验收清单

- 1440×900 与 1366×768 下，扇形手牌、右栏、日志、阶段操作与地图控件同屏，页面不滚动。
- 390×844 下选择计数片、通过检视器出牌并结束行动轮；检查双指缩放与长按。
- 带选择切换视图；检查光标缩放与旋转不提交；在地图外、Escape、断线、新决策时取消移动；核对 CP 与所有单位位置。
- 尝试已满目的地、耗尽铁路额度、混合堆叠与新部署单位；检查单单位拆分与战斗确认偏好。
- 尝试 CP、事件、响应与大战出牌；检查禁用模式、卡牌回手、热座切换、观战隐私与减弱动效。

## 3. 几何与拾取

棋盘单位与 SVG 地图一致（`x` 向右、`y` 向下，7706×5462）；世界单位为棋盘单位 / 1000 且 `y` 向上，桌面即 `y = 0` 平面。`components/table3d/camera.ts` 以纯算术持有相机与投影，`scene.ts` 用这些数值构造 `THREE.PerspectiveCamera`，避免 CSS 倾斜导致点击错位。指针通过同一基反投影，射线与桌面平面求交，再经过地图的 `nearestCandidate`（`MOUSE_HIT_PX` / `TOUCH_HIT_PX`，钳制在 `MIN_HIT_UNITS`..`MAX_HIT_UNITS`）。`camera.test.ts` 固定往返精度与地平线以上无桌面点。

## 4. 绘制内容

| 图层 | 来源 |
| --- | --- |
| 桌面 | 毛毡平面+木框或纸面，尺寸 `TABLE_BOUNDS` |
| 纸面 | 已发布地图扫描 `maps/world-table.jpg`，与空间坐标 1:1 |
| 纸边厚度 | 严格位于纸面下方 |
| 玩家面板 | 六张面板扫描 `panels/{POWER}.jpg`，三上三下，实时轨道标记覆盖印刷框 |
| 影响力图表 | `panels/influence-track.jpg`，带各强国 TE/TA/中立标记 |
| 地图指示物 | 印刷战役回合、大战回合、世界紧张与同盟指示物 |
| 控制板 | `G.spaces[id].control`，按空间类型绘制形状，墨色边缘 |
| 目标环 | `MapTarget.style` 的印刷符号（点/准星/铁路/双环） |
| 选择环 | 灯光色环加外侧细环 |
| 计数片 | `stackSummary` → 每个（强国、兵种、减员）一个立牌，最多显示前三加 `+N`，使用模块印刷计数片面；平放模式为平铺在同一纸面上的面 |
| 名称与空间 | 悬停卡（`spaceFacts`），与平面图相同 |

纸面与纸边是两个平行平面，在高度（`SHEET_EDGE_TOP`）与深度（`SHEET_DEPTH_OFFSET` 常量 `polygonOffsetUnits`）上分开，避免共面深度冲突导致拖动时纸面闪烁；常量偏移保证任意相机距离纸面都在前。

立牌使用模块计数片：`unitArt.ts` 将（强国、兵种、减员）映射到 `units/` 下已发布面，绘制到 canvas 纹理（`counterFace.ts`），后备军叠加后备军徽标。UK 第 1、印度、英联邦陆军保留独立面（`UK-armyFirst`、`UK-armyIndian`、`UK-armyCw`），OT 阿拉伯陆军用 `OT-armyArab`；这四种模块无减员背面，故保留正面并叠加印刷移除带。中队保持 200×120 印刷比例，立牌更宽更矮。

纹理解码前先用绘制的占位立牌（强国颜色的兵种轮廓、后备军显示 “R”、减员带）；解码失败则保留占位，`data-faces` 报告来自模块的纹理数。颜色不写字面量：`palette.ts` 读取 `--ie-*` 自定义属性，包括毛毡环色（`felt-move` … `felt-selection`），由 `scripts/check-ie-contrast.mjs` 检查在布面上达到 3:1。

### 玩家面板与影响力图表

`table3d/panelLayout.ts` 给六张面板各 1700×2181 棋盘单位（扫描 2470×3169 比例）：纸面上方 y = −2481 三张、下方 y = 5762 三张；影响力图表（1620×2400）位于 x = 8026、y = 1531；`TABLE_BOUNDS` 为其并集。面板图使用已发布扫描；实时标记画在同一 canvas 的印刷框中心，每条轨道用 `panelLayout.ts` 中的梯子（原点、150 px 间距，UK 较窄梯子 147.5 px，关键区梯子两行折返），原点由 `panelLayout.test.ts` 对照 `data/generated/campaign-setup.json` 固定。数值 v 的标记位置为 `x0 + (v mod perRow)·pitch`，`y0 + floor(v / perRow)·162`。固定框显示战争预算、CP 链、后备军及停战倒计时，并带小型 `WB`/`CP`/`R` 标签。

`table3d/influenceChart.ts` 保存图表网格：7 列（215/448/684/916/1151/1389/1630 px），11 行（从 y = 613 起每行 170 px）。行动阶段点击列打开 TE/TA/中立 DOM 卡，接同一 `placeMpit`、`canSpend(1)` 与 `confirmActions` 偏好；阶段外或意大利引擎列只读。命中检测将指针反投影并换算棋盘单位到图表像素（`chartHitFromBoard`），不使用 `Raycaster`。

地图自身轨道是 y = 0.009 的平面印刷计数片：战役回合 `5915 + 180·(turn−1)`、大战回合 `5917 + 180·gw.turn`、世界紧张 `5921 + 180·wtt`，同盟指示物位于同盟轨 `2227 + 366·box`；同一格内的多枚指示物不再叠放：独占一格者居中，同格 2 枚左右并排、3 枚以上分两列最多三行（列距 150、行距 122）居中铺开，均不越出格内印刷框（`table3d/mapTokens.ts`，与 `PrintedBoard.tsx` 误差数个棋盘单位）。

## 5. 资产与性能

`scripts/generate-ie-table-textures.py` 生成派生纹理并将校验和写入 `data/generated/table-textures.json`；`yarn ie:table:check` 在 CI 中防止漂移。派生纹理不在 VASSAL 清单中（`maps/world.jpg` 已覆盖源图）。

| 纹理 | 尺寸 | 大小 | 使用条件 |
| --- | --- | --- | --- |
| `maps/world-table.jpg` | 4096×2903 | 2.9 MB | `maxTextureSize >= 4096` |
| `maps/world-table-small.jpg` | 1024×726 | 0.2 MB | 小 GPU、手机 |
| `panels/{POWER}.jpg` | 1000×1282–1283 | 各约 0.2 MB | 六张面板，大纹理 |
| `panels/{POWER}-small.jpg` | 560×718 | 各约 0.06 MB | 小 GPU、手机 |
| `panels/influence-track.jpg` | 900×1333 | 0.24 MB | MPIT 图表（手机 480×711） |
| `units/*` | 141×141（陆军/精锐/EF）或 200×120（中队/无畏舰） | 各约 10–30 KB | 每个立牌一面，解码一次共享 |

纸面分两步加载：先解码 1024 px 预览（桌面下载 4096 px 全图时显示），全图解码后替换；`maxTextureSize` 不足 4096 的渲染器只请求小图。两者到达前显示绘制的纸面与标题占位。`data-sheet-texture` 报告 `pending` / `preview` / `loaded` / `failed`，`data-sheet-resolution` 报告实际宽度（0/1024/4096）。地图面板在用户触及 3D 开关时预热预览与懒加载代码块；服务器缓存 `/imperial-elegy/` 资产。

预算（1440×900 桌面目标）：热缓存下首帧 < 1.5 s，初始桌面约 145 个标记、约 34 个立牌、16 个不同面；面板与图表增加 7 个绘制，地图印刷指示物约 9 个，共约 16 个 draw call，低于 e2e 上限 80。面板仅在其数值变化（或标记计数解码）时重绘，复用 canvas，一次移动不会重新上传扫描图。渲染器使用 `powerPreference: "high-performance"`，`pixelRatio` 上限 2，仅毛毡材质启用软阴影。降级顺序：关阴影 → 像素比降到 1 → 使用小纹理；均不改变棋盘信息。

## 6. 失败与生命周期

- **无 WebGL 或上下文丢失**：宿主渲染平面图并提示（`ie-table-3d-fallback`），渲染问题不阻塞回合。
- **纸面扫描加载失败**：保留预览或绘制的占位，报告 `data-sheet-texture="failed"`，仍可玩。
- **懒加载**：three.js 仅由 `TableMap` 引入，`MapPanel` 通过 `React.lazy` 加载；平面图路径、SSR 与单元测试不加载它，且有源码级测试保证。触及 3D 开关只预热代码块与预览，不挂载。
- **热座**：只有当前席位挂载棋盘，同时只有一个上下文；`dispose()` 显式释放。

## 7. 验证

- `components/table3d/*.test.ts`：相机往返与钳制（含俯仰下限）、行走（方向、屏幕相对、距离缩放、纸面钳制）、适配取景、拾取半径与平局规则、每个强国×兵种的计数片覆盖；`unitArt.test.ts` 检查每个面存在、两步计数片翻到印刷背面、仅后备军带徽标、海军面保持 200×120；`walk.test.ts`、`panelLayout.test.ts`、`influenceChart.test.ts`、`mapTokens.test.ts` 固定各自契约。
- `components/MapPanel.test.tsx`：开关、懒加载边界、回退。
- 浏览器与 WebGL 覆盖不在当前 CI workflow 中；评审牌桌交互时使用上面的手动清单。
- `yarn ie:table:check`、`yarn ie:tokens:check`、`yarn ie:contrast`。
