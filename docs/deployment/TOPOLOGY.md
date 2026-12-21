# 多实例与共用 Redis 的取舍

本文记录一次评估的结论：两个部署实例共用一套 Redis、并让玩家在任一入口都续玩同一局，会付出什么成本，以及当时为什么不这么做。地址、域名与主机名一律省略，只保留与代码行为有关的部分。

## 现状

项目有两套独立的线上部署：

- **主实例**：标准 Docker 守护进程，bridge 网络与 compose 网络可用；Caddy 反代到 `web:3000`，对外只暴露 80/443。
- **边缘实例**：Docker 关闭了 bridge、iptables 与 IP forwarding，所有容器 `network_mode: host`，Caddy 反代到 `127.0.0.1:3000`，外部 3000 由 iptables 丢弃。

两套都用 FlatFile（`DB_DIR=/data`），没有启用 Redis 或 Postgres。存储的选取顺序在 `server.ts`：`REDIS_URL` → `POSTGRES_URL` → `DB_DIR` → 纯内存。两份部署文件见 `deploy/` 与 `deploy/host/`。

## 共用一套 Redis 会发生什么

共用一台 Redis 实例本身没有问题；出问题的是**共用同一批对局数据**。boardgame.io 的广播、写队列、bot 调度与本地备份都在进程内存里，Redis 只共享了状态。

| 断点 | 位置 | 现象 |
| --- | --- | --- |
| 广播只在进程内 | `SocketIO` 默认 `new InMemoryPubSub()`，`MATCH-<id>` 频道 | 一台的写入不会推送到另一台的连接；对手在另一实例走子，本地客户端不刷新就看不到，聊天同理 |
| 每局写队列只在进程内 | `SocketIO.getMatchQueue` 的 `perMatchQueue` | 两次提交只能靠 `_stateID` 挡陈旧写入；并发窗口内可能各自写成功 |
| 状态与日志非原子 | `ioredis-stroage.ts` 的 `setState` 在同一个 pipeline 里写 `state` 又 `rpush` 到 `log` | 输掉竞争的那次可能留下 log、但 state 被覆盖，两条数据分叉 |
| bot 每进程一份 | `createIEBotDriver` 的 `schedule` 用本地 Map 与定时器，`attachBotDriverToStorage` 包在进程内 storage 上 | 两台都会给同一局下 bot 决策，重复落子或触发 escape 兜底，把对局推错方向 |
| 备份与统计落本机 | `createMatchDataStorageWrapper` 内存缓存 → 游戏结束写本机 `data/film-match/matches-N.jsonl`；统计写 `data/film-match-stats.jsonl` | 跨实例打完的记录会缺 initial state 与部分 log；两台各有一份不完整的文件 |
| 读接口只读本机文件 | `server.ts` 的 `/api/match-data`、`/api/player-matches`、`/api/match-stats` | 在另一实例打开的对局查不到记录，统计页只显示本机那份 |
| 大厅变全局 | `RedisStorage.listMatches` 扫 `match:*:metadata` | 一个 Redis 就是一个大厅；一台建的对局出现在另一台的列表里，玩家可能加入后换到另一台 |
| 版本偏差 | 两台各自 watchtower 自动升级 | 可能跑在不同 commit，旧实例解析新状态容易出错；同时凭据与全部隐藏信息都在 Redis，共享意味着要跨网暴露它 |

## 若确实要「任一入口续玩同一局」

两条路径，成本差别很大。

**A. 边缘只做代理，应用只留一份（推荐起步）**

边缘实例保留 Caddy，把两个域名都反代到主实例，应用只部署在主实例。零代码改动，唯一权威实例，立刻满足续玩同一局。要点：

- Caddy 按 Host 匹配站点，所以要显式传 `header_up Host <主实例的域名>`，否则主实例的 Caddy 不会路由。
- 边缘域名的 ACME 验证只能在边缘完成（DNS 指向边缘），证书留在边缘；主实例 Caddy 只接受其自身域名，因此代理走 HTTPS 即可。
- 主实例的 `origins` 允许任意来源，浏览器直连主实例的 WebSocket 不受影响。
- Caddy 自动处理 WebSocket 升级，无需额外配置。

**B. 真正的多实例共享（工作量大）**

需要同时完成：Redis pub/sub 适配 `GenericPubSub` 并传给 `new SocketIO`；每局分布式锁包住 `Master.onUpdate`；bot 单主选举；备份、统计与三个读接口改共享存储；Redis 6379 只走私网或隧道。且状态读写会跨地域往返，实测两地往返约 200 ms 以上，每一步移动都要吃这份延迟。

## 结论

**暂不打通。** 两套部署各自独立运行。数据方面也没有迁移需求：边缘实例的对局目录为空，主实例只有少量小文件。将来若要做，从 A 起步；只有确实需要多实例水平扩展时才考虑 B。
