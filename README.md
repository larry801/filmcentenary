# 电影百年 / 宋金战争 / Virgin Queen / Imperial Elegy 网页版

用 [boardgame.io](https://boardgame.io) 实现的桌游网页版。

## 启动

要求 Node 20.19 以上（Vite 8 需要 ^20.19 或 >=22.12，Docker 镜像使用 Node 22）。

```shell
yarn install
```

本地版（远程多人不可用；`/local4p`、`/local`、`/localVQ`、`/localIE` 可用于测试）：

```shell
yarn start
```

远程多人可用版：

```shell
yarn serve
```

## CI 与镜像

CI 有两个 workflow：

- `.github/workflows/ci.yml`：类型检查、单元测试、生产构建和 Playwright E2E，跑在 `feature/**`、`fix/**`、`refactor/**`、`test/**`、`perf/**` 分支以及指向 `master` 的 pull request 上。`master` 上的 push 不跑这套测试。
  - E2E 分两个 job，都跑在 Vite dev server 上（`playwright.config.ts` 的 `webServer`），不依赖 `build` 产物，也不使用容器镜像；每个 job 自己 `yarn playwright install --with-deps chromium` 装浏览器。`vq-browser` 跑 `e2e/vq-playthrough.spec.ts` 与 `e2e/diplomacy.spec.ts`；`ie-mobile-browser` 跑 `e2e/ie-mobile-dock.spec.ts`、`e2e/ie-contrast.spec.ts`、`e2e/ie-map-actions.spec.ts`，再以 `playwright.table3d.config.ts` 跑 3D 档案检查（`--grep 'the diplomatic archive'`）。帝国挽歌的旧版专用套件已随极简界面改版删除，见 `docs/imperial-elegy/UI.md`。
  - `e2e/` 下的其他 spec（`lobby`、`card-tables`、`hotseat`、`local-smoke`、`map`、`songjinn`、`strip-menu`、`tutorial`）目前**不在 CI 中运行**；改动这些区域时需本地 `yarn test:e2e <spec>` 自行验证。
  - worker 数在 CI 为 3：`ubuntu-24.04` runner 虽报 4 vCPU，实际只有 2 个物理核，第 4 个 worker 会让整套变慢。可用 `E2E_WORKERS` 覆盖。
  - 本地复现 CI 浏览器环境：

    ```shell
    yarn install --frozen-lockfile
    yarn playwright install --with-deps chromium
    yarn test:e2e e2e/vq-playthrough.spec.ts   # 或直接 yarn test:e2e 跑全部 spec
    ```
  - `Dockerfile.playwright` 仍留在仓库里，但已无 workflow 引用（旧的 `e2e-app` / `playwright-image` job 已删除），仅供手动搭建浏览器环境。`types` job 的门禁除类型检查外还包括 `yarn ie:tokens:check`、`yarn ie:contrast`、`yarn ie:table:check`。
- `.github/workflows/release.yml`：`master` 上只做 Docker 构建与推送，不跑测试。推送三个镜像到 `ghcr.io/larry801/`（同时同步到 Docker Hub 的 `larry801/`）：
  - `film-centenary`：应用镜像（`docker-compose.yml` 使用）
  - `film-centenary-base`：运行时依赖层
  - `film-centenary-builder`：构建层

  推送前 CI 会在本机启动应用镜像并请求 `/` 确认可运行。运行时镜像只装生产依赖，服务端代码不能引用 devDependencies。GHCR 包目前公开，可直接匿名 `docker pull`；若改为私有，部署机器拉取前需：

  ```shell
  echo "$GHCR_TOKEN" | docker login ghcr.io -u <你的用户名> --password-stdin
  ```

## 部署（VPS）

VPS 上只跑镜像，不在主机编译。共有两份部署文件，按宿主机的 Docker 网络配置选择：

- `deploy/docker-compose.yml` + `deploy/Caddyfile`：标准 Docker 守护进程（bridge 网络可用）。Caddy 作为对外入口，自动申请并续期 Let's Encrypt 证书，把 HTTPS 请求反向代理到 compose 网络内的 `web:3000`，并把 HTTP 自动重定向到 HTTPS。`web` 不向宿主机发布 3000 端口，只通过 Caddy 暴露 80/443。
- `deploy/host/docker-compose.yml` + `deploy/host/Caddyfile`：Docker 关闭了 bridge/iptables/forward（hkvps 的 `/etc/docker/daemon.json` 即如此）。所有服务 `network_mode: host`，Caddy 反向代理到 `127.0.0.1:3000`；配套的 `deploy/host/guard-3000.sh` 用 iptables 丢弃来自非 loopback 的 3000 端口流量，防止绕过 TLS。

两份文件里 `watchtower` 都每 2 分钟检查并升级带 label 的 `web` 镜像（Caddy 不加 label、不自动更新），对局数据通过 `./data` 挂载（boardgame.io FlatFile，不走数据库）。

首次部署（标准 compose）：

```shell
mkdir -p /opt/filmcentenary/data      # 首次部署，放入已有对局数据
cp deploy/docker-compose.yml deploy/Caddyfile /opt/filmcentenary/
cd /opt/filmcentenary
cat > .env <<'EOF'
DOMAIN=103-43-75-61.sslip.io
GAME_DOMAIN=game.672b4b3d.sslip.io
EOF
docker compose pull && docker compose up -d
```

首次部署（hkvps，host 网络）：

```shell
mkdir -p /opt/filmcentenary/{data,caddy-data,caddy-config}
cp deploy/host/docker-compose.yml deploy/host/Caddyfile /opt/filmcentenary/
cp deploy/host/guard-3000.sh /etc/local.d/guard-3000.start   # OpenRC 启动钩子
chmod +x /etc/local.d/guard-3000.start
sh /etc/local.d/guard-3000.start
cd /opt/filmcentenary
cat > .env <<'EOF'
DOMAIN=2-27-173-96.sslip.io
GAME_DOMAIN=game.021bad60.sslip.io
EOF
docker compose pull && docker compose up -d
```

hkvps 的域名与标准部署不同：它的公网地址是 `2.27.173.96`，sslip.io 的域名写作 `2-27-173-96.sslip.io`（点换成横线），八位十六进制写法是 `021bad60.sslip.io`（`0x021bad60` = `2.27.173.96`）。

访问地址（标准部署）：

- <https://103-43-75-61.sslip.io>
- <https://game.672b4b3d.sslip.io>（`672b4b3d` 是 `103.43.75.61` 的八位十六进制写法，sslip.io 同样解析到 `103.43.75.61`）

访问地址（hkvps）：

- <https://2-27-173-96.sslip.io>
- <https://game.021bad60.sslip.io>

sslip.io 会从域名中提取 IP，无需操作 DNS。Caddy 会为两个域名分别完成 ACME 验证并自动申请、续期 Let's Encrypt 证书。Caddy 的证书数据保存在 `./caddy-data`，配置数据保存在 `./caddy-config`，重启后自动续期的证书不会丢失。

防火墙只放行 Caddy 的入口（以 ufw 为例）：

```shell
ufw allow 80/tcp && ufw allow 443/tcp && ufw allow 443/udp
ufw delete allow 3000/tcp
```

hkvps 用的是 iptables + OpenRC 的 Alpine，启动钩子在 `/etc/local.d/` 里执行（`guard-3000.sh` 已经装成 `guard-3000.start`），所以重启后 3000 端口的屏蔽规则会自动恢复，无需 ufw。

发布新版本：`release.yml` 推送 `latest` 后，watchtower 会在一个轮询周期内自动拉取新镜像并重建 `web`，无需手工操作。Caddy 未加 watchtower label，不会被自动更新。

两套部署目前各自独立，不共享对局数据。让两个入口续玩同一局需要哪些改动、共用一套 Redis 会出什么问题，见 [`docs/deployment/TOPOLOGY.md`](docs/deployment/TOPOLOGY.md)。

## 部署（Nodaroo）

Nodaroo 使用 Pterodactyl 类面板，没有 Dockerfile：面板先跑 `npm install`，再用 `node` 启动 `MAIN_FILE`。部署产物是零依赖的单文件服务端 `build/server.js`（`server.ts` 连同引用的 TS/JS 代码和全部 npm 包打包内联）。

```shell
yarn install
yarn build         # 前端 → build/
yarn build:single  # 服务端 → build/server.js（约 9 MB）
```

面板设置：

| 变量 | 值 |
| --- | --- |
| `MAIN_FILE` | `server.js` |
| `PORT` | 可选。面板分配的 `25664` 已打进包里，设置后覆盖它 |
| `DB_DIR` | 可选。不设则纯内存，重启丢对局；填 `/home/container/data` 才落盘 |
| `PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD` | `1`，避免面板的 `npm install` 下载 Chromium |

放置文件：`build/server.js` 传到 `/home/container/server.js`；`build/` 下其余内容（`index.html`、`assets/`、`img/`、`vq-cards/`、`imperial-elegy/`）传到 `/home/container/build/`，服务端按相对路径直接服务。

端口默认值写在 `vite.server.config.mts` 的 `define` 里（当前 `25664`），面板换端口就改该行后重新 `yarn build:single`；`PORT` / `SERVER_PORT` 环境变量优先。

边界说明：

- 服务端不依赖 `node_modules`：koa-static、boardgame.io、ioredis、pg 等运行时依赖全部内联；`pg-native` 是唯一外置项，`pg` 只可选加载它，FlatFile 存储不会走到。
- 前端产物不在 js 里，`build/` 需单独上传；改代码后要重新 `yarn build` + `yarn build:single` 覆盖。
- `package-lock.json` 与 `package.json` 保持同步（npm 生成）。面板每次启动都会 `npm install`，锁文件被改写会让工作区变脏，导致后续 `git pull` 被拒绝。
- `ci.yml` 的 `build` job 打好单文件后，会把 `build/` 复制到没有 `node_modules` 的临时目录，用 `node` 启动并请求 `/` 和 `/api/match-stats`，提前暴露漏内联依赖或产物无法运行的问题。

## 代码结构

- 电影百年：`src/game/`（主要逻辑在 `src/game/util.ts`）
- 宋金战争：`src/songJinn/`（界面规范见 `docs/songjinn/ONE_SHEET.md`）
- Virgin Queen：`src/virginQueen/`（状态与规则主文档是 `VIRGIN_QUEEN.md`，界面契约见 `docs/virgin-queen/BOARD_UI.md`）
- Imperial Elegy：`src/imperialElegy/`（说明见 `docs/imperial-elegy/README.md`）

## 调试日志

游戏日志默认全部关闭（大后期状态生成这些字符串会明显拖慢界面）。排查对局时再打开：

- 浏览器：控制台执行 `localStorage.setItem('filmDebug', '1')` 后刷新，或临时执行 `window.__FILM_DEBUG__ = true`（无需刷新）
- 服务端：`FILM_DEBUG=1 yarn serve`

## 性能与测试

`perf/` 是性能基准与等价性检查（不参与 `yarn test`），见 `perf/README.md`。

`yarn test` 跑完整 Jest 套件。另有两条不在该路径上的自走棋/属性测试，本地需显式运行：

- `tools/ie-sim`：帝国挽歌种子自走棋（战役、模式矩阵、全部印刷剧本），见 `tools/ie-sim/README.md`。
- `tools/vq-sim`：处女女王规则不变量与属性测试，见 `docs/vq-invariant-property-tests.md`。

Jest 每个 worker 进程都会重新加载模块，模块顶层的计算按进程重复。修改地图/布局等 import 期数据时注意：

- import 期不能跑重计算。`relaxMapPoints` 用网格只比较可能重叠的标记，结果与原全比较实现一致（`map.test.tsx` 用 `data/decluttered-space-points.json` 锁定布局）。
- 同一进程内重复使用的派生数据要缓存，例如 `cachedBoardWarpPath` 缓存棋盘海岸线形变结果。

需要跑几百步真实 reducer 的整局用例不应放在 `yarn test`，写成 `tools/` 下的种子自走棋交给 CI 对应 job。

## 作者的话

新增作者自制，有开关，可自选添加。
