# Virgin Queen 棋盘界面契约

棋盘手机优先，不使用组件库，各宽度渲染同一 DOM 树，由媒体查询与 `data-open` 属性适配抽屉/面板。本文件是面板代码、Jest 与 Playwright 共同依赖的契约。

## 令牌与基础组件

- `src/virginQueen/ui/tokens.css`：羊皮纸配色、字号、间距、圆角、点击目标与壳层高度，均为 `:where(.vq-surface)` 上的 `--vq-*` 自定义属性；样式表不得写裸颜色。
- `src/virginQueen/ui/ui.css`：`.vq-btn`、`.vq-chip`、`.vq-field`、`.vq-select`、`.vq-input`、`.vq-stack`/`.vq-row`、`.vq-card`、`.vq-notice`、`.vq-disclosure`、`.vq-table`、`.vq-segment`、`.vq-backdrop`/`.vq-dialog`、`.vq-drawer`、`.vq-sheet`、`.vq-toast`、`.vq-icon-btn`。
- `src/virginQueen/ui/index.tsx`：`VqButton`、`VqChip`、`VqStack`、`VqText`、`VqGroup`、`VqDialog`、`VqDrawer`、`VqSheet`、`VqToast`、`VqIcon`/`VqIconButton`、`useVQMediaQuery`，以及兼容 MUI 形状的 `FormControl`、`InputLabel`、`Select`、`MenuItem`、`TextField`、`Tooltip`。
- `src/virginQueen/components/theme.tsx`：`VQSurface` 为普通 div，按令牌 → 基础 → 棋盘顺序引入三份样式。

`VqButton` 支持旧 MUI 变体别名（`contained`/`outlined`/`text`），`VqText` 支持 MUI 颜色名；`sx` 仅支持 `ui/sx.ts` 子集，新代码应使用 `.vq-*` 类。`src/virginQueen/uiKit.test.ts` 会在出现 `@mui/` 导入、`.Mui*` 类钩子或棋盘样式表重新引入渐变/动画时失败。

## 布局

手机（主目标 390×844）：

```
skip link
status row            44px：场景 · 回合 · 阶段 · 当前势力 · 分数
response banner       仅在有待决时显示
map panel             填满剩余空间
  space card          选中城市/海域，常规文档流，不盖住目标
space card actions    “detail ops” 打开 Orders
bottom dock           Map · Orders · Hand · Intel，44px 点击目标
```

点击 dock 标签把对应面板以覆盖地图的固定 sheet 打开（`.vq-actions`、`.vq-hand`、`.vq-intel`，高 52 dvh，顶部圆角）；地图保持挂载并在后方可见。待决决定、战斗步骤或教学当前步骤会自动把 dock 切到 Orders，阻塞项不会被遮住。选择地区不再打开 sheet，地图下方的卡片是唯一副本，也保证 Playwright 区域查询无歧义。

桌面（≥1024 px）：

```
status row
map panel             | sidebar（Orders，其次 Intel/Log）
space card            |
hand tray             |
```

桌面常驻侧栏与手牌托盘，隐藏 dock。侧栏为单滚动列（360px，1440px 起 400px），Orders 与 Intel 共用一个滚动条，各面板标题吸顶，Intel 折叠区不产生内部滚动条。

桌面补充：
- 状态条在地图上方独立成行，区分当前行动方、我方与领先者比分。
- 地图与侧栏之间有可拖拽分隔条（`role="separator"`，320–560px，方向键微调，双击/回车复位，宽度存入 `localStorage`）。
- 手牌托盘可折叠为单行标题（展开/收起按钮与 CP/宝藏操作保留）。
- 地图面板渲染宽度 ≥ 640px 时显示全部城市与海域名称并放大标签字号；窄屏保持按单位/关键区/缩放过滤。
- 鼠标最小命中半径 14px（触控 22px）；选中的地区若在视野外会自动平移到视野中央；悬停显示外圈与读条；`+`/`-` 缩放、`0` 复位。
- 选中地区卡片按行展示控制方、宗教、状态、兵种与将领，合法目标带提示标签；Intel 折叠区记住展开状态。

## 交互契约

- 所有面板保持挂载；手机面板用 `hidden` 隐藏，地图在 sheet 下方保持可见。
- `VqDrawer`/`VqSheet` 保持挂载，`data-open="false"` 时 `visibility: hidden` 且 `inert`，保留内部状态并让 Playwright `:visible` 匹配屏幕。
- Escape 先关闭最上层界面（对话框、卡牌抽屉、编队面板），再取消已选起点，再退出行动模式。
- skip link 将焦点移至 Orders 面板并在手机打开它。
- `.vq-response` 横幅位于所有 sheet 之外，被拒操作不会被隐藏；操作错误提示留在 `.vq-actions` 内并带 `role="alert"`。

## 测试读取的选择器与 ARIA

`.vq-board--my-turn` / `.vq-board--waiting`、`.vq-status`、`.vq-map-panel`、`.vq-sidebar`、`.vq-actions`、`.vq-hand`、`.vq-intel`、`.vq-space-detail`（区域标签 `选中地区详情` / `选中海域详情`）、`.vq-action-picker`（仅本席位回合）、`.vq-waiting`、`.vq-response`、`.vq-naval-orders`、`.vq-battle-results`、`.vq-guide`、`.vq-log-list`、`.vq-log-mine`、`.vq-log-space`、`.vq-vp-history`、`.vq-vp-leader`、`.vq-disclosure`/`.vq-disclosure-badge`/`.vq-disclosure--available`、`.vq-hit`、`.vq-map-controls`、`.vq-card`。

选择控件契约不变：`labelId`（`vq-diplo`、`vq-event-target-*`、`vq-menendez-target` 等）落在原生 `<select>` 与同 id 的 label span 上，`[aria-labelledby="vq-diplo"]` 仍可匹配；Playwright 用 `selectOption` 驱动。

热座座位条为 `role="tablist"`，名称 `本地玩家面板`，含 `P{n} {power}` 标签与 `aria-selected`，以及 1–6 / `[` / `]` 快捷键。

## 测试映射

| 套件 | 锁定内容 |
|---|---|
| `boardUsability.test.tsx` | 状态优先壳层、回合框定、非回合 `vq-waiting`、ActionGroup 徽标、具名侧栏与 Intel 标题 |
| `board.test.tsx` | 面板、VP 表、事件目标、卡牌文本、教学标题 |
| `boardPanels.test.tsx` | 日志筛选与地区链接 |
| `board.i18n.test.tsx` | 英文界面含 CJK 时失败 |
| `board-map.test.tsx` | `viewBox`、唯一 `vq-board-*` 绘制 id、地图类名 |
| `uiKit.test.ts` | 无 MUI 导入/类钩子、无渐变或动画 |
| `e2e/vq-playthrough.spec.ts` | 编队编辑、海军指令、完整教学对局、390px 宽度 |
| `e2e/diplomacy.spec.ts` | `vq-diplo` 原生 select、宣战/议和/结盟门控 |

浏览器默认 1440×900，除非测试指定 390×844；390px 用例断言 `document.documentElement.scrollWidth === 390`。
