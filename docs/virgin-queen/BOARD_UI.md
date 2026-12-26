# Virgin Queen 棋盘界面契约

手机优先、无组件库、全宽度单一 DOM 树，通过媒体查询与 `data-open` 适配抽屉/面板；本文件是面板代码、Jest 与 Playwright 共同依赖的契约。

## 令牌与基础组件

- `src/virginQueen/ui/tokens.css`：`:where(.vq-surface)` 上的 `--vq-*` 羊皮纸配色、字号、间距、圆角与壳层高度；样式表禁止裸颜色。
- `src/virginQueen/ui/ui.css`：`.vq-btn`、`.vq-chip`、`.vq-field`、`.vq-select`、`.vq-input`、`.vq-stack`/`.vq-row`、`.vq-card`、`.vq-notice`、`.vq-disclosure`、`.vq-table`、`.vq-segment`、`.vq-backdrop`/`.vq-dialog`、`.vq-drawer`、`.vq-sheet`、`.vq-toast`、`.vq-icon-btn`。
- `src/virginQueen/ui/index.tsx`：`Vq*` 原生组件与兼容旧形状的 `FormControl`/`InputLabel`/`Select`/`MenuItem`/`TextField`/`Tooltip`；`sx` 仅支持 `ui/sx.ts` 子集，新代码用 `.vq-*` 类；`src/virginQueen/components/theme.tsx` 的 `VQSurface` 按令牌 → 基础 → 棋盘顺序引入样式，`uiKit.test.ts` 禁止 `@mui/` 导入、`.Mui*` 钩子及棋盘渐变/动画。

## 布局

- **手机（主目标 390×844）**：从上到下 `skip link` → 44px `status row` → `response banner`（仅待决时）→ `map panel` + 常规文档流 `space card`（唯一副本，不盖地图）→ 44px `bottom dock`（Map · Orders · Hand · Intel）；点 dock 打开对应面板（`.vq-actions`/`.vq-hand`/`.vq-intel`），面板按内容自适应高度、最高 52 dvh（短面板不再用空 sheet 盖住半张地图），地图保持挂载；待决/战斗/教学步骤自动切到 Orders。状态行收起时只有一行（回合·阶段·当前势力）；展开后首行是回合·阶段·当前势力·本方 CP（手机省略场景名以保住当前势力），次行是各国 VP 分数。
- **桌面（≥1024px）**：常驻单滚动列侧栏（360px，1440px 起 400px，Orders 在上、Intel/Log 在下，标题吸顶）与可折叠手牌托盘，隐藏 dock；地图与侧栏间有可拖拽 `role="separator"`（320–560px，方向键微调，双击/回车复位，宽度存 `localStorage`）。手牌托盘展开时是单行 136px 卡片（卡面 ≤112px，名称在上、类型与 CP 在下），1440px 下七张整行放下，避免把地图压到半屏；`收起手牌` 仍只留标题行。
- **地图交互**：渲染宽度 ≥640px 显示全部城市与海域标签；鼠标命中半径 ≥14px（触控 22px）；选中视野外地区自动居中；`+`/`-` 缩放、`0` 复位；选中地区卡片按行展示控制/宗教/状态/兵种/将领，Intel 折叠区记住展开状态。

## 交互与选择器契约

- 面板始终挂载：手机隐藏用 `hidden`；`VqDrawer`/`VqSheet` 在 `data-open="false"` 时设 `visibility: hidden` 与 `inert`（供 Playwright `:visible` 判断）。
- Escape 依次关闭最上层弹层/抽屉 → 取消起点 → 退出行动模式；skip link 聚焦并打开 Orders；`.vq-response` 位于 sheet 外，错误提示留在 `.vq-actions` 内带 `role="alert"`。
- **核心类名与 ARIA**：`.vq-board--my-turn`/`.vq-board--waiting`、`.vq-status`、`.vq-map-panel`、`.vq-sidebar`、`.vq-actions`、`.vq-hand`、`.vq-intel`、`.vq-space-detail`（`选中地区详情`/`选中海域详情`）、`.vq-action-picker`、`.vq-waiting`、`.vq-response`、`.vq-naval-orders`、`.vq-battle-results`、`.vq-guide`、`.vq-log-list`/`.vq-log-mine`/`.vq-log-space`、`.vq-vp-history`/`.vq-vp-leader`、`.vq-disclosure`/`.vq-disclosure-badge`/`.vq-disclosure--available`、`.vq-hit`、`.vq-map-controls`、`.vq-card`。
- **结束面板**：胜者行与原因行不变；其下 `VictoryReport`（`data-testid="vq-victory"`）先给最终积分表（`.vq-victory`/`.vq-victory-row`，胜者加 `.vq-victory-row--winner`，行含名次、势力色、控制席位与总分），再逐条给出本局实际达成的门槛：标准 25 VP、支配领先第二名分差、军事关键城市、新教/天主教地区计数与法国-苏格兰合计。已激活且被控制的强国另列“不参与军事胜利”；同一行动达成多个即时胜利时并排列出全部条件并按 25.1 说明由最高 VP 获胜。教学剧本只显示积分表，不套用通用门槛文案。
- 选择控件：`labelId`（`vq-diplo`、`vq-event-target-*`、`vq-menendez-target` 等）落在原生 `<select>` 与同 id 的 label span 上，Playwright 用 `selectOption` 驱动；热座座位条 `role="tablist"`（名称 `本地玩家面板`）含 `P{n} {power}`、`aria-selected` 与 `1–6`/`[`/`]` 快捷键。

## 测试映射

- `boardUsability.test.tsx`（状态壳层、回合框定、`vq-waiting`、ActionGroup 徽标、具名侧栏与 Intel 标题）、`board.test.tsx`/`boardPanels.test.tsx`（面板、VP 表、事件目标、卡牌文本、教学标题、日志筛选与地区链接）、`board.i18n.test.tsx`/`board-map.test.tsx`（英文界面禁 CJK；`viewBox`、唯一 `vq-board-*` id 与地图类名）、`uiKit.test.ts`（禁 `@mui/`、`.Mui*` 与渐变/动画）、`victoryReport.test.tsx`（最终积分顺序、标准/支配门槛、宗教计数、已激活强国与同行动多胜利、英文无 CJK）。
- `e2e/vq-playthrough.spec.ts`/`e2e/diplomacy.spec.ts`（编队、海军指令、完整教学、390px 无横向溢出 `scrollWidth === 390`、`vq-diplo` 门控）；浏览器默认 1440×900，手机用例显式指定 390×844。
