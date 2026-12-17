# Imperial Elegy 外交阶段谈判：界面与规则引擎

实现外交阶段（11.0 / 11.1）的谈判桌：出示手牌 → 提议随机抽牌交易（可附许诺）→ 确认 / 拒绝 / 还价 / 撤回 → 阶段结束时统一结算 → 再选本土牌。支持在线异步对局与机器人席位，不依赖聊天口头约定。

## 范围与原则

- **11.0 外交阶段**：可向其他玩家出示行动牌。除 11.1 外所有协议不具约束力，也不影响同盟轨道。
- **11.1 转交行动牌**：唯一有约束力、必须兑现的条款——须双方正式同意；在外交阶段结束时执行；不能指定具体牌（随机抽取），本土牌永不参与；协商结束后按回合顺序宣布，须对方确认；抽牌结果对全桌公开。
- **许诺**是纯文本，引擎永不执行、不进公开日志、阶段结束清空，用于承载 11.0 的自由谈判。
- 未确认提议在阶段结束时自动失效（等同于从未宣布）；一次交易只在两名玩家之间。多人条件协议与同时多桌不在本版范围；地区、停战、同盟等让步走战争/条约系统，不经过谈判桌。

## 代码结构

| 文件 | 职责 |
| --- | --- |
| `src/imperialElegy/engine/negotiation.ts` | 规则层：`dealProblem`、`readPromises`、`settleDeals`、`expireOffers`、`shownCardsFor`、条款文案 |
| `src/imperialElegy/moves.ts` | `showCard` / `hideCard` / `proposeDeal` / `respondDeal` / `counterDeal` / `withdrawDeal`；`beginActionPhaseAfterDiplomacy` 进入行动阶段前结算 |
| `src/imperialElegy/game.ts` | 注册六个 move（均 `redact: true`）；`diplomacyBegin` 清空明牌与上一轮提议 |
| `src/imperialElegy/engine/privacy.ts` | 未确认提议只给双方；已结算交易与全桌展示对所有人生效 |
| `src/imperialElegy/components/OrdersPanel.tsx` | 第五个页面 `deals`（仅外交阶段），有待确认提议时置 `urgent` |
| `src/imperialElegy/components/DiplomacyPanel.tsx` | 谈判桌界面：明牌、提议表单、收件箱（确认/拒绝/还价/撤回）、结算记录 |
| `src/imperialElegy/components/HandTray.tsx` | 手牌行“展示”按钮，以及已展示/他人向你展示列表 |
| `src/imperialElegy/components/logText.ts` | `cardShownPublic`、`cardShownPrivate`、`dealProposed` 等双语文案 |

## 数据模型

```ts
interface DiplomacyDeals { offers: DealOffer[]; history: DealSettlement[]; shown: ShownCard[]; nextId: number; settledTurn?: number }
interface DealOffer {
  id: string; from: Power; to: Power;        // deal-<n>；from 是提议方/宣布方
  give: number; take: number;                 // from → to / to → from 的随机抽牌数
  promises: {from: Power; text: string}[];
  status: "proposed" | "accepted" | "refused" | "withdrawn" | "countered";
  counterOf?: string; turn: number; seq: number;
}
interface DealSettlement { id: string; turn: number; from: Power; to: Power; given: CardId[]; taken: CardId[]; shortfall: boolean }
interface ShownCard { card: CardId; from: Power; to: Power | null; turn: number } // null = 全桌
```

`ImperialElegyState.negotiation` 是可选字段：`engine/migrations.ts#ensureStateDefaults` 仅在字段存在时补齐子记录，旧存档按空谈判桌读取。`give`/`take` 只是数字，不含牌 id；随机抽取只发生在 `settleDeals`。

## 状态机

```text
(无桌) --proposeDeal--> 提议待确认
      ├── respondDeal(accept) --> 已同意
      ├── refuse --> 移除
      ├── counterDeal --> 反向的新提议（旧提议 countered）
      └── withdrawDeal（原提议方）--> 移除
外交阶段结束：已同意 --settleDeals（按座位顺序）--> 历史；未确认提议 --expireOffers--> 丢弃
```

- 接受不会立刻动牌（11.1：阶段结束时执行）；接受时按当前手牌重新校验，手牌缩水的提议被拒绝并留在桌上。
- 还价方向反转：表单的 `give`/`take` 始终是操作者自己交出/收到的张数；界面用「给出 / 获取」开关一次只表达一个方向。
- 9.1 的谈判段由每个席位的 `flags.negotiationDone` 收尾；所有未淘汰席位都结束后，`chooseHomeCard` 才接受选择。旧存档缺少该标记时视为已完成。
- 单人对局（唯一存活真人对全部机器人）：`diplomacyBegin` 打开外交阶段时由 `closeLoneHumanNegotiation` 自动把该真人席位的 `negotiationDone` 置为 `true`，并写一条 `negotiationFinished`（`args.auto`，日志显示“自动结束谈判”）。机器人本来就秒拒提议、立即结束自己的谈判段，玩家无需再点一次「结束谈判」；结束后出示手牌与提出交易仍然合法。纯机器人桌与有 2 名及以上真人的桌不受影响。
- `settleDeals` 通过 `settledTurn` 幂等，重复进入行动阶段不会重复抽牌。

## 结算

取 `status === "accepted"` 的提议，按印序座位（GE→UK→FR→AU→RU→OT）排序，同座位按 `seq`；每份先抽 `give`（from→to）再抽 `take`（to→from）。每次用 `randomIndex(ctx, pool.length)`，牌池来自 `dealableCards`（排除 `kind === "home"`）；手牌不足则抽到多少算多少并记 `shortfall: true`。写公开日志 `dealCardDrawn`（含牌面）、`dealSettled`，必要时 `dealShortfall`；写入 `history` 并移出 `offers`。随后 `expireOffers(G)` 清空未确认提议并写一条汇总 `dealsExpired`，再清空 `shown`。

## 隐私

- 未确认 `offers`：只有 `from` / `to` 可见；第三方与观战者读到空数组（含条款与许诺）。
- `history` 对所有人公开；`shown` 中 `to === null` 公开，指定 `to` 时只有双方可见。
- `playerView` 只裁剪不写入；`redactLog` 把 `cardShownPublic`、`dealCardDrawn` 视为公开牌面参数，私密展示日志不含牌 id。

## 界面流程

外交阶段 Orders 面板出现「谈判 / Deals」页；有提议发给该席位时显示徽标 `!` 并置顶。

1. **明牌**：列出本阶段桌面明牌（全桌/私下）。
2. **提议**：对象排除自己与已淘汰势力；「给出 / 获取」开关一次选一个方向，数量上限为该方向实际可交易手牌数（不含本土牌），默认单向交易；最多 3 条许诺并标注“引擎不强制执行”；实时预览双语条款；非法条件禁用发送并说明原因（仅外交阶段 / 不能与自己交易 / 至少移动 1 张 / 手牌不足）。
3. **收件箱**：发给我的提议可确认、拒绝、还价；我发出的可撤回。已同意显示“已同意 · 阶段末结算”。
4. **已结算**：本回合公开的抽牌结果按方向列出牌名，短交标注“人手不足”。
5. **手牌行**：外交阶段每张牌有「向他人展示」按钮，可选全桌公开或向某一强国私下展示；已展示的牌在托盘下方按收件人列出并可「收回」，同一张牌可分别展示给不同对象。
6. **先结束谈判，再选本土牌**：外交阶段开始时不开放本土牌选择。每个席位通过谈判桌（`ie-deals-negotiation-step` / `ie-finish-negotiation-from-deals`）或指令区（`ie-finish-negotiation`）点击「结束谈判」；全桌结束后才出现 `ie-open-home-card` 与 `ie-deals-home-step`。对话框可关闭稍后再选；谈判桌列出仍在谈判的席位。

## 机器人（规则 34）

机器人收到发给自己的提议时直接 `respondDeal(id, false)`，随后 `finishNegotiation`；全桌谈判结束后照常选本土牌并 `endDiplomacy`。机器人不还价：双方都不确认的提议在阶段结束时自动失效。驱动会挑选仍在谈判的 bot 席位，人类未结束时 bot 停等。单人对局中唯一的真人席位在外交阶段开始时已自动结束谈判，因此不会再见到「结束谈判」按钮。

## 验证

```sh
./node_modules/.bin/jest src/imperialElegy/negotiation.test.ts src/imperialElegy/negotiationSettlement.test.ts \
  src/imperialElegy/negotiationPrivacy.test.ts src/imperialElegy/negotiationStage.test.ts \
  src/imperialElegy/components/diplomacyPanel.test.tsx --runInBand
```

覆盖提议校验、确认/拒绝/撤回/还价、结算顺序、随机抽取与短交、幂等、失效与隐私边界、跨座位回应与阶段切换、界面渲染。
