# 电影百年 / 宋金战争 / Virgin Queen / Imperial Elegy 网页版

用 [boardgame.io](https://boardgame.io) 实现的桌游网页版。

## 启动
要求 Node 20.19 以上（Vite 8 需要 ^20.19 或 >=22.12，Docker 镜像使用 Node 22）。

```shell
yarn install
yarn start    # 本地版，远程多人不可用；/local4p、/local、/localVQ、/localIE 可测试
yarn serve    # 远程多人可用
```

## CI 与镜像
- `.github/workflows/ci.yml`：在 `feature/**`、`fix/**`、`refactor/**`、`test/**`、`perf/**` 的 push 与指向 `master` 的 PR 上跑类型检查、单测、生产构建与 Playwright E2E；`master` 的 push 不跑。
- 各 job：`types` 跑 `yarn tsc --noEmit` 加 `yarn ie:tokens:check`、`yarn ie:contrast`、`yarn ie:table:check`；`test` 分片跑完整 Jest；`build` 打单文件服务端后复制到无 `node_modules` 的临时目录，用 `node` 启动并请求 `/` 与 `/api/match-stats`；`ie-sim-*`、`vq-sim-*` 跑 `tools/` 下的种子自走棋与属性测试。
- E2E 两个 job 都跑 Vite dev server（`playwright.config.ts` 的 `webServer`），不依赖 `build` 产物也不使用容器镜像，各自 `yarn playwright install --with-deps chromium`：`vq-browser` 跑 `e2e/vq-playthrough.spec.ts`、`e2e/diplomacy.spec.ts`；`ie-mobile-browser` 跑 `e2e/ie-mobile-dock.spec.ts`、`e2e/ie-contrast.spec.ts`、`e2e/ie-map-actions.spec.ts`，再以 `playwright.table3d.config.ts` 跑 3D 档案检查（`--grep 'the diplomatic archive'`）。
- `e2e/` 下其余 spec（`lobby`、`card-tables`、`hotseat`、`local-smoke`、`map`、`songjinn`、`strip-menu`、`tutorial`）**不在 CI 中运行**；改动这些区域时需本地 `yarn test:e2e <spec>` 自行验证。
- worker 数 CI 为 3：`ubuntu-24.04` runner 报 4 vCPU，实际只有 2 个物理核，第 4 个 worker 会让整套变慢；可用 `E2E_WORKERS` 覆盖。
- 本地复现 CI 浏览器环境：`yarn install --frozen-lockfile` → `yarn playwright install --with-deps chromium` → `yarn test:e2e e2e/vq-playthrough.spec.ts`（或 `yarn test:e2e` 跑全部 spec）。
- `.github/workflows/release.yml`：`master` 上只做 Docker 构建与推送，不跑测试；推三个镜像到 `ghcr.io/larry801/`（同步到 Docker Hub 的 `larry801/`）：`film-centenary`（应用镜像，`docker-compose.yml` 使用）、`film-centenary-base`（运行时依赖层）、`film-centenary-builder`（构建层）。推送前会本机启动应用镜像并请求 `/` 确认可运行。运行时镜像只装生产依赖，服务端代码不能引用 devDependencies。GHCR 包目前公开、可匿名 `docker pull`；若改为私有，部署机拉取前需 `echo "$GHCR_TOKEN" | docker login ghcr.io -u <你的用户名> --password-stdin`。

## 部署（VPS）
VPS 上只跑镜像，不在主机编译。按宿主机的 Docker 网络配置二选一：

- `deploy/docker-compose.yml` + `deploy/Caddyfile`：标准 Docker 守护进程（bridge 网络可用）。Caddy 对外入口，自动申请并续期 Let's Encrypt 证书，把 HTTPS 反代到 compose 网络内 `web:3000`、HTTP 自动重定向 HTTPS；`web` 不向宿主机发布 3000，只经 Caddy 暴露 80/443。
- `deploy/host/docker-compose.yml` + `deploy/host/Caddyfile`：Docker 关闭 bridge/iptables/forward（hkvps 的 `/etc/docker/daemon.json` 如此）。所有服务 `network_mode: host`，Caddy 反代 `127.0.0.1:3000`；配套的 `deploy/host/guard-3000.sh` 用 iptables 丢弃非 loopback 的 3000 流量，防绕过 TLS。

两份都每 2 分钟由 `watchtower` 检查并升级带 label 的 `web`（Caddy 不加 label、不自动更新）；对局数据挂 `./data`（boardgame.io FlatFile，不走数据库）。

首次部署（标准 compose）：

```shell
mkdir -p /opt/filmcentenary/data
cp deploy/docker-compose.yml deploy/Caddyfile /opt/filmcentenary/
cd /opt/filmcentenary
cat > .env <<'EOF'
DOMAIN=103-43-75-61.sslip.io
GAME_DOMAIN=game.672b4b3d.sslip.io
EOF
docker compose pull && docker compose up -d
```

首次部署（hkvps，host 网络）：换用 `deploy/host/` 两份文件，建 `data`、`caddy-data`、`caddy-config`，把 `deploy/host/guard-3000.sh` 装成 `/etc/local.d/guard-3000.start`（OpenRC 启动钩子）并执行；`.env` 写 `DOMAIN=2-27-173-96.sslip.io`、`GAME_DOMAIN=game.021bad60.sslip.io`（公网地址 `2.27.173.96`，八位十六进制 `0x021bad60`）。

访问地址（sslip.io 从域名提取 IP，无需操作 DNS；Caddy 为两域名分别完成 ACME 验证并自动续期，证书与配置数据存 `./caddy-data`、`./caddy-config`，重启后不丢）：

- 标准部署：<https://103-43-75-61.sslip.io>、<https://game.672b4b3d.sslip.io>（`672b4b3d` = `103.43.75.61` 的八位十六进制写法）
- hkvps：<https://2-27-173-96.sslip.io>、<https://game.021bad60.sslip.io>

防火墙只放行 Caddy 入口（ufw）：

```shell
ufw allow 80/tcp && ufw allow 443/tcp && ufw allow 443/udp
ufw delete allow 3000/tcp
```

hkvps 是 iptables + OpenRC 的 Alpine，启动钩子会自动恢复 3000 端口屏蔽规则，无需 ufw。发新版本：`release.yml` 推 `latest` 后 watchtower 在一个轮询周期内自动拉取重建 `web`。两套部署各自独立、不共享对局数据；合并入口与共用 Redis 的代价见 [`docs/deployment/TOPOLOGY.md`](docs/deployment/TOPOLOGY.md)。

## 部署（Nodaroo）
Pterodactyl 类面板，没有 Dockerfile：面板先跑 `npm install`，再用 `node` 启动 `MAIN_FILE`。产物是零依赖的单文件服务端 `build/server.js`（`server.ts` 连同引用的 TS/JS 代码与全部 npm 包内联）。

```shell
yarn install
yarn build         # 前端 → build/
yarn build:single  # 服务端 → build/server.js（约 9 MB）
```

| 变量 | 值 |
| --- | --- |
| `MAIN_FILE` | `server.js` |
| `PORT` | 可选。面板分配的 `25664` 已打进包里，设置后覆盖它 |
| `DB_DIR` | 可选。不设则纯内存，重启丢对局；填 `/home/container/data` 才落盘 |
| `PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD` | `1`，避免面板的 `npm install` 下载 Chromium |

放置：`build/server.js` 传到 `/home/container/server.js`；`build/` 其余内容（`index.html`、`assets/`、`img/`、`vq-cards/`、`imperial-elegy/`）传到 `/home/container/build/`，服务端按相对路径直接服务。默认端口写在 `vite.server.config.mts` 的 `define`（当前 `25664`），`PORT` / `SERVER_PORT` 环境变量优先。

边界：服务端不依赖 `node_modules`（koa-static、boardgame.io、ioredis、pg 等全部内联；`pg-native` 是唯一外置项，`pg` 只可选加载，FlatFile 不会走到）；前端产物不在 js 里，`build/` 需单独上传，改代码后要重新 `yarn build` + `yarn build:single`；`package-lock.json` 与 `package.json` 保持同步，锁文件被面板改写会让工作区变脏、导致 `git pull` 被拒。

## 代码结构
- 规则/场景参考资料：官方规则书、场景书、勘误、参考卡、教学与卡表按游戏归档在 [`docs/reference/`](docs/reference/README.md)
- 电影百年：`src/game/`（主要逻辑在 `src/game/util.ts`）
- 宋金战争：`src/songJinn/`（界面规范见 [`docs/songjinn/ONE_SHEET.md`](docs/songjinn/ONE_SHEET.md)）
- Virgin Queen：`src/virginQueen/`（主文档 [`VIRGIN_QUEEN.md`](VIRGIN_QUEEN.md)，界面契约见 [`docs/virgin-queen/BOARD_UI.md`](docs/virgin-queen/BOARD_UI.md)）
- Imperial Elegy：`src/imperialElegy/`（说明见 [`docs/imperial-elegy/README.md`](docs/imperial-elegy/README.md)）

## 调试与测试
- 游戏日志默认全部关闭（大后期状态生成这些字符串会明显拖慢界面），排查时再开：浏览器控制台 `localStorage.setItem('filmDebug', '1')` 后刷新，或执行 `window.__FILM_DEBUG__ = true`（无需刷新）；服务端 `FILM_DEBUG=1 yarn serve`。
- `perf/` 是性能基准与等价性检查，不参与 `yarn test`，见 [`perf/README.md`](perf/README.md)。`yarn test` 跑完整 Jest 套件；另有两条需本地显式运行：`tools/ie-sim`（帝国挽歌种子自走棋，战役、模式矩阵、全部印刷剧本，见 [`tools/ie-sim/README.md`](tools/ie-sim/README.md)）与 `tools/vq-sim`（处女女王规则不变量与属性测试，见 [`docs/vq-invariant-property-tests.md`](docs/vq-invariant-property-tests.md)）。
- Jest 每个 worker 进程都会重新加载模块，模块顶层计算按进程重复：import 期不能跑重计算（`relaxMapPoints` 用网格只比较可能重叠的标记，`map.test.tsx` 用 `data/decluttered-space-points.json` 锁定布局）；同进程内重复使用的派生数据要缓存（如 `cachedBoardWarpPath`）。需要跑几百步真实 reducer 的整局用例应写成 `tools/` 下的种子自走棋交给 CI 对应 job。
