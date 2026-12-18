# 性能测试工具

用于测量大后期状态下的渲染成本与等价性，不参与 `yarn test`（`jest.config.js` 忽略 `perf/`），使用独立配置。只陈述结构事实和实测数字，不编造 FPS。

## 运行

```shell
npx jest --config perf/jest.config.js                 # 全部
npx jest --config perf/jest.config.js perf/count.test.tsx
NODE_ENV=production npx jest --config perf/jest.config.js perf/client-render.test.tsx
```

DOM 基准（`client-render`、`html-dump`、`app-profiler`、`ie-hook-vs-layout`、`final-score-render`、`react-render-count`）需要 jsdom，它不是项目依赖：

```shell
npm i --no-save jsdom@24.1.3
```

缺少 jsdom 时 `html-dump` 会跳过自身，`client-render` 导入失败。

## 文件说明

| 文件 | 测量内容 |
| --- | --- |
| `bench.test.ts` | 用真实引擎跑种子 400 步对局并输出终局 SHA1，证明改动不改变游戏逻辑；digest 会剔除 `*Ms` 字段 |
| `player-view.test.ts` | `playerView` 及热点辅助函数与参考实现对比 + 耗时 |
| `count.test.tsx` | 棋盘每次渲染（服务端渲染）各辅助函数调用次数；可用 `COUNTS_JSON` / `CALLERS_JSON` 导出 |
| `render.test.tsx` | 早/后期状态的棋盘 `renderToString` 成本 |
| `client-render.test.tsx` | jsdom 持久根：挂载 + 更新耗时 + DOM 变动量 |
| `html-dump.test.tsx` | 把棋盘/对话框 HTML 写到 `HTML_OUT`，用于两个版本逐字节 `cmp` |
| `react-render-count.test.tsx` | 通过组件内 spy 统计提交渲染次数，比较不同更新形态 |
| `app-profiler.test.tsx` | 用 `React.Profiler` 包住真实 IE 与电影棋盘，按更新形态统计提交次数与实际工作量 |
| `ie-hook-vs-layout.test.tsx` | 将 IE 一次更新拆成仅 `useBoardModel` 与 hook + `BoardLayout` |
| `ie-render.test.tsx` | IE `redactForView` 成本、`reuseStable` 恒等稳定性、`IEMap` `renderToString` 冒烟 |
| `final-score-render.test.tsx` | `FinalScoreTable` 服务端渲染成本 + 各更新形态提交次数 |
| `ie-region-cost.test.tsx` | 一次 IE 棋盘更新中各区域提交成本；用 `NODE_ENV=production`（此时 Profiler 为空操作，测的是 `flushSync` 提交） |
| `ie-map-cost.test.tsx` | 拆解一次 IE 地图更新：标记循环、`shrinkMarkers`、`placeLabels`；仅生产 React |
| `ie-map-pan.test.tsx` | IE 地图拖动：按下到抬起之间每次 `pointermove` 的提交渲染次数（当前为 0）、每次移动仍直写 `transform`、按下期间 `pointerenter` 不开卡、松手不弹回 |
| `slice-stability.test.tsx` | 同一状态两次渲染间哪些 board-model 成员身份变化（`sliceModel` 记忆化目标） |
| `table3d-browser.test.ts` | 真实 Chromium（SwiftShader）下的结构 `data-*` 与环绕时的 rAF 帧间隔；需 `TABLE3D_BROWSER=1`，缺 Vite 服务会自行启动 |
| `table3d-shot.mjs` | 确定性毛毡桌面截图 + SHA-256，用于前后像素对比 |
| `table3d-shot-paper.mjs` | 纸张材质的同类截图（无阴影 pass） |
| `late-state.ts` | 从真实新开局构造合理的第三时代「大后期」状态 |
| `profile-summary.js` | 汇总 V8 `--cpu-prof` 结果 |

## 对比两个版本

```shell
HTML_OUT=/tmp/before.html npx jest --config perf/jest.config.js perf/html-dump.test.tsx
git stash push -- src/
HTML_OUT=/tmp/after.html  npx jest --config perf/jest.config.js perf/html-dump.test.tsx
git stash pop
cmp /tmp/before.html /tmp/after.html
```

```shell
NODE_OPTIONS="--cpu-prof --cpu-prof-dir=/tmp/prof" NODE_ENV=production \
  npx jest --config perf/jest.config.js perf/client-render.test.tsx --runInBand
node perf/profile-summary.js /tmp/prof/*.cpuprofile src/
```

调试日志默认关闭（`src/game/logger.ts`），node 侧用 `FILM_DEBUG=1`，浏览器用 `localStorage.filmDebug = '1'`。

## 测量注意事项

- `renderToString` 中 `useMemo` 不会在全新树间保留，也不是 React 客户端重渲染的 memo；仍需减少实际计算量。
- `client-render.test.tsx` 的合成 `tweak` 深拷贝且 `log` 引用稳定，可能低估真实 boardgame.io 的更新成本。
- boardgame.io 的 `WrappedBoard` 在 `subscribe` 时 `forceUpdate`、展开 `{...state}` 并携带 `_stateID`；除非 `playerView`/`redactForView` 使用 `reuseStable` 且 `G` 的 JSON 相等，`G` 的引用并不稳定。memo 是否生效必须实测。
- `React.memo` 不阻止组件自身的 `useReducer`/`useState` 派发（如 `useBoardModel` 中的 `useInteraction`）、React context 更新或 `WrappedBoard.forceUpdate`。被拒绝的 move 不会改变 `_stateID`，但 `WrappedBoard` 重渲染仍会调用 `getState()`。
- `React.memo` 组件是 `{$$typeof,type,compare}` 而非函数，测试辅助 `walk`/`shallowRender` 需解开 `React.memo`（`navalTransport.test.ts` 的 `walk` 已处理）。
- 3D 的 `renderer.info` 需设 `autoReset = false`，并在 `renderer.render(...)` 后的 `onRendered` 回调中读取；在 React effect 里提前读会得到重置后的 0。`data-*` 是结构指标，不是 FPS；截图像素不可靠，用 `renderer.info` 和字节 `cmp`。
- `perf/html-dump` 的 `dialogs.html` 不能做字节对照：jsdom 没有 `matchMedia`，`FinalScoreTable` 会抛错，ErrorBoundary 堆栈随行号变化。`board.html` 可用。
- 3D 测量：同一剧本、同一设备、干净刷新，两次版本用相同方式测量。FPS 只能来自真实帧轨迹，不能由 JS CPU 推断。`e2e-table3d` 断言 `data-markers=145`、`data-draw-calls>0`、`data-triangles>0` 以及 `data-draw-calls < 80`，不测画面。

## 当前结构与基线

- 3D 桌面按需 `requestRender` 单帧 rAF，按层内容签名差分、缓存材质/纹理并 `dispose*`；`PCFSoftShadowMap` 在 three@0.187 已移除，改用 `PCFShadowMap`。控制标记与 standee、目标环用 `InstancedMesh` 批处理；拾取按 `SPACE_IDS`/`SPACES` 而非网格结构。共享几何/材质不跨重建缓存（`disposeLayer` 会释放）。重建会释放旧批次，HMR + `forceContextLoss` 偶尔会短暂出现 WebGL 上下文为 null（`null precision`），干净刷新即可。
- 实测基线（同一机器、同剧本、干净刷新，结构指标而非 FPS）：毛毡桌面 draw calls 242→36，纸张材质 132→32，三角形 7348→5032；标记/计数片/牌面 145/34/16 不变。阴影缓存可单独关闭：批处理后强制 `autoUpdate=true` 为 59 draw calls / 7800 triangles（阴影 pass 每帧多 23 calls、2768 triangles），画面 SHA-256 相同。固定相机 SwiftShader 像素对照：毛毡 11/2,165,856 通道有差值（最大 43），纸张 5 通道（最大 44），都在计数片边缘，来自 Float32 实例矩阵舍入；同版本对照为 0。
- IE 棋盘一次真实更新（生产 React）：整个 `BoardLayout` 约 2.9 ms；`MapPanel` 单独挂载约 7.9 ms；`PlayerMat`/`OrdersRegion`/`TrackStrip` 0.5–1.2 ms；`TurnPanel`、`War`、`Hand`、`Reference`、`LogList` ≤0.7 ms。开发 React 的数字会高 5–10 倍。
- `FinalScoreTable` 的时钟每状态捕获一次（`src/components/boards/finalClock.ts`），不再在渲染中读 `Date.now()`；`renderToString` 约 5 ms，提交更新约 5.5 ms，棋盘/对话框 HTML 对照逐字节一致（时钟快照来自其他回合时会被忽略）。
- `shrinkMarkers` 按距离平方排序并对胜者只调用一次 `hypot`，单次 10.0 ms→0.22 ms，输出逐位一致，并按空间成员签名而非 `G.spaces` 引用记忆化；`sliceModel` 每次渲染只构建一次，`choicesProps`/`choiceKinds` 已记忆化。`MemoBoardClient` 是死代码，已删除。
- IE 平面地图的拖动/缩放不再逐帧提交：手势把视图写进 `viewRef`，按帧（rAF 合并）直写根组 `transform` 与 `data-k`；平移不改 `view.k`，按下到抬起之间 0 次渲染（`ie-map-pan` 实测每步 0，改前每步 1），滚轮/双指每 100 ms 至多一次。浏览器实测对照（Chromium、开发 React、1440×900、50 次 `pointermove`、各两轮）：拖动总时长约 3.9–4.2 s→2.7–2.8 s，长任务（>50 ms）16–17 个 / 1.8–2.1 s→8 个 / 1.0–1.1 s，单个最长任务 0.35–0.36 s→0.35 s（末段提交仍在）；滚轮连续 20 格帧中位数约 52–58 ms→19–21 ms，`data-k` 与 `transform` 终态一致，SSR 输出与改前逐字节相同。
- `src/reuseStable.ts` 提供 `reuseStable(prev,next)` 与 `StableProjectionCache`（顺序敏感的深相等比较，`JSON.stringify(out)===JSON.stringify(next)`），用于电影 `playerView` 与 IE `redactForView`；增加服务端 CPU，换取下游 React memo 稳定。
- 电影 `G` 中的 `*Ms` 实际耗时字段（`settlementTimeline.*Ms`、`timeTracking.*Ms`、`serverNowMs`、`currentTurnStartedAtMs` 等）每次 move 都变，导致 `G` 不满足 JSON 相等；`bench` digest 会剔除它们。IE 的 `G` 中没有墙钟字段。
- 尚未做的优化（收益小于改造成本）：`FinalScoreTable` 与 `BoardLayout`/区域 `React.memo`、`deltaState`/PATCH、`useSyncExternalStoreWithSelector`，以及把 `*Ms` 移出电影 `G`（会改变同步状态与快照/可见性契约，需单独设计）。
