# 多实例与共用 Redis 的取舍

记录一次部署评估的结论：两套线上实例各自独立运行，共用一套 Redis、让玩家在任一入口续玩同一局要付出什么成本，以及当时为什么不这么做；地址、域名与主机名一律省略。

## 现状

- **主实例**：标准 Docker 守护进程，bridge 与 compose 网络可用；Caddy 反代到 `web:3000`，对外只暴露 80/443。
- **边缘实例**：Docker 关闭 bridge、iptables 与 IP forwarding，所有容器 `network_mode: host`；Caddy 反代到 `127.0.0.1:3000`，外部 3000 由 iptables 丢弃。
- 两套都用 FlatFile（`DB_DIR=/data`），未启用 Redis 或 Postgres；`server.ts` 的存储选取顺序：`REDIS_URL` → `POSTGRES_URL` → `DB_DIR` → 纯内存；部署文件见 `deploy/` 与 `deploy/host/`。

## 共用一套 Redis 的断点

共用一台 Redis 实例本身没有问题；出问题的是**共用同一批对局数据**：boardgame.io 的广播、写队列、bot 调度与本地备份都在进程内存里，Redis 只共享了状态。

| 断点 | 位置与现象 |
| --- | --- |
| 广播与写队列只在进程内 | `SocketIO` 默认 `new InMemoryPubSub()`（`MATCH-<id>` 频道）不把写入推给另一台的连接；`SocketIO.getMatchQueue` 的 `perMatchQueue` 只能靠 `_stateID` 挡陈旧写入，并发窗口内可能各自写成功 |
| 状态与日志非原子 | `ioredis-stroage.ts` 的 `setState` 在同一 pipeline 写 `state` 又 `rpush` 到 `log`，输掉竞争的一方可能留下 log、但 state 被覆盖，两条数据分叉 |
| bot、备份、统计与读接口各在本机 | bot 每进程一份（`createIEBotDriver` 的 `schedule` 用本地 Map 与定时器，`attachBotDriverToStorage` 包在进程内 storage）会重复落子；`createMatchDataStorageWrapper` 内存缓存 → 本机 `data/film-match/matches-N.jsonl` 与 `data/film-match-stats.jsonl`，跨实例记录缺 initial state 与部分 log；`/api/match-data`、`/api/player-matches`、`/api/match-stats` 只读本机 |
| 大厅变全局、版本偏差 | `RedisStorage.listMatches` 扫 `match:*:metadata`，一个 Redis 就是一个大厅；两台各自 watchtower 升级可能跑在不同 commit，且凭据与全部隐藏信息都在 Redis，共享意味着要跨网暴露它 |

## 方案与结论

- **A. 边缘只做代理，应用只留一份（推荐起步）**：零代码改动、唯一权威实例，立刻满足续玩同一局。Caddy 按 Host 匹配站点，须显式传 `header_up Host <主实例的域名>`；边缘域名的 ACME 验证只能在边缘完成、证书留在边缘，代理走 HTTPS 即可；主实例 `origins` 允许任意来源，浏览器直连其 WebSocket 不受影响；Caddy 自动处理 WebSocket 升级。
- **B. 真正的多实例共享（工作量大）**：需同时完成 Redis pub/sub 适配 `GenericPubSub` 并传给 `new SocketIO`、每局分布式锁包住 `Master.onUpdate`、bot 单主选举、备份与统计及三个读接口改共享存储、Redis 6379 只走私网或隧道；状态读写还会跨地域往返（实测两地约 200 ms 以上），每步移动都吃这份延迟。
- **结论：暂不打通**，两套部署各自独立运行；数据上也无迁移需求（边缘实例对局目录为空，主实例只有少量小文件）。将来若要做，从 A 起步，只有确实需要多实例水平扩展时才考虑 B。
