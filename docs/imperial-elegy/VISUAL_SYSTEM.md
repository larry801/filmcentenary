# Imperial Elegy — Diplomatic Archive 视觉规范

玩法与规则见 [`README.md`](README.md)；界面验收见 [`UI_CHECKLIST.md`](UI_CHECKLIST.md)。

## 色彩与字体

- 棋面配色：深绿毡面 `--ie-felt`（`#142F29`）、象牙纸 `#F3EBD8`、墨色 `#29271F`、黄铜装饰 `--ie-gilt`（`#B99A5C`）、朱红决策印 `--ie-overprint`（`#99392E`）。
- 标题用衬线/宋体（`--ie-font-display`）；控件用系统无衬线字体与等宽数字。
- `--ie-brass` 是旧命名，现为纸面上的深绿色主操作色，以保证对比度。
- 所有色值只存在于 `src/imperialElegy/design/tokens.json`；其他文件不得手写十六进制色值。生成 / 校验：

```sh
yarn ie:tokens        # 由 tokens.json 生成样式
yarn ie:tokens:check  # 检查生成文件未漂移
yarn ie:contrast      # 校验全部文本/边框对比度
```

Three.js（3D 牌桌）读取同一组 CSS 自定义属性。

## 版面

- `70-archive.css` 定义共享棋盘与桌面档案栏；`90-phone.css` 在 768 px 以下接管手机布局。
- 顶部时间线高 56 px；席位行高 48 px。手机（≤767 px）时间线条为 44 px；下一步栏标题与摘要上下排列、保持 49 px；地图取景栏只留「视图」与查找两个控件，全屏与地名图层在视图菜单内；☰ 菜单中的席位条每席 44 px、两列三行并显示国家名。
- 手机上的弹窗（`Modal` 的 `ie-choice-modal`）是贴底全宽抽屉：顶栏、底栏按钮至少 44 px，必选提示视觉隐藏但保留无障碍文本，正文是唯一滚动区。参考抽屉关闭按钮与页签、图表灯箱顶栏控件同为 44 px；印刷图表按 1× / 2× / 3× 缩放，放大后由灯箱正文原生滚动平移。
- 桌面档案栏宽度为 `clamp(320px, 27vw, 420px)`，可折叠收起。
- 页面切换由共享的 `mobileTab` 状态驱动；地图保持挂载，各页面保留自己的滚动容器。
- 隐藏的热座客户端继续驱动机器人，但不渲染私有页面。
- 最小字号、圆角、阴影、动效与焦点样式以 `tokens.json` 及其检查脚本为准；`prefers-reduced-motion` 下禁用动效。

界面行为与验收步骤见 [`UI_CHECKLIST.md`](UI_CHECKLIST.md)。
