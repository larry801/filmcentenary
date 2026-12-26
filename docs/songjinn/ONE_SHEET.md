# 宋金战争：「一页纸」界面

引擎文件（`game.ts`、`moves.ts`、`util.ts`、`constant/*`）的 move 名称与参数形状保持不变。

## 信息架构

- **状态栏（44px）**：回合/轮次季节、当前阶段或待办、当前方、行动点、双方国力、齐；右侧 指令 / 手牌 / 信息 / 记录；热座时座位标签（`本地玩家面板`）也在这一行。
- **地图常驻**：`components/geo.tsx` 用 visx 的投影、缩放、地形与部队叠加；点击地区选中，地区卡显示地形、城市、控制方与双方部队；地图铺满状态栏与手牌托盘之间的舞台。
- **指令抽屉（左）**：`行动`（结束阶段、空过、对方操作、征募、发展、额外摸牌、发展牌回手、横置将领、征募伪军、顶端计划、派遣将领、掷骰）、`军团`（双方部队与进军/移动/攻城/突围、补充空城市）、`更多`（计划与部队、城市与路权的裁定入口）；**信息/记录抽屉（右）**：全量公共信息（默认关闭）与记录/聊天（保留复制记录与复制着法，无 `modifyGameState` 调试入口）。
- **手牌托盘（底）**：44px 预览常驻；展开后每张牌一行（卡名 + OP），选中后显示卡牌正文与征募/事件/派遣/外交/发展/和议（金：贴军）动作。
- **决策区**：规则要求回答时固定在舞台底部中央，可折叠但不可关闭；战斗数据（双方军力、战斗牌、骰子、耐久）也在这里；手机（<768px）把指令/信息/记录放进底部 sheet，手牌托盘与决策区仍在舞台上，地图不被遮挡。

## 决策来源与多步操作

- `ui/decision.ts` 的 `decisionFor(G, ctx, playerID, moves)` 是「这一方现在必须回答什么」的唯一答案；优先级：战斗 stage（受创、战斗牌、亮牌、战斗响应）→ `ctx.activePlayers[playerID]` 的 stage（拥立、确认、大齐、检索、弃牌、移出国家/将领/部队/计划、调整外交、免费和议、岳飞两步）→ `G.pending.generals` 的发展牌救援（只给当前行动方）→ 阶段（选先手、选计划、亮计划、外交）。
- 直接读 `ctx.activePlayers[playerID]`，不用 `actualStage()`：两人同时处于 stage 时后者可能返回另一个玩家，旧界面会把对手的待办显示给己方。
- 所有 stage/phase 弹窗都映射到同一决策区；唯一的自动结算在 `ui/useCombatAuto.ts`（亮战斗牌 `showCC` 与手牌无战斗牌时的空 `combatCard`），每组 stage+回合只触发一次。
- `ui/flow.ts` + `components/shell/FlowPanel.tsx` 收拢分散对话框：进军（部队→将领→目标）、移动（部队→将领→路→区域）、派遣、贴军、和议、外交、补充、征募、派遣将领、丢失城市/路权；每步只改纯状态，最后一步才调用原 move。

## 已实现的规则行为

- **计划奖励**（`grantReward` / `finishReward`）：J04/J13 调整他国外交进入 `adjustNation` stage；J06 消灭至多 2 基础耐久部队进入 `removeUnit`（按 `baseUnitEndurance` 累计，超预算 `INVALID_MOVE`）；J16 移出在场己方将领 `removeGeneral`；J17 移出自己的已完成计划 `removeCompletedPlan`；J18 移出未移出的国家 `removeNation`；不选即直接生效的仍自动结算。
- **S19 岳飞登场**：`chooseProvince`（淮南两路 / 荆湖两路）→ `chooseCity`（该路 capital / other）两步进入 `pending.province`，再由 `moveGeneralByPid` 放置。
- **贴军（7.7）**：打出事件牌等价支付征募行动力，从预备兵区补充上场；不得放入被围困城市（`cityIsBesieged`），不受殖民能力限制，无征募许可的兵种不能贴军（`canRecruitUnitType`），城市换算成所在区域放置；手牌按钮走 选城市 → 选预备部队 两步流程。
- **派遣（7.5）**：`paiQian` 校验手牌与可派遣将领（在场且军团未被围困），弃牌并置 `G.pending.dispatch`；`moveGeneral` 仅在派遣状态允许目标为本方军团所在区域或关隘边界且未被围困（`getDispatchableGenerals`、`generalIsBesieged`、`getDispatchDsts`、`placeIsBesieged`）。
- **补充阶段（5.2.8）**：开始时自动结算缺乏补给、围困城市损耗、银术可额外损耗和腐败预备部队；`deploy` 只允许在本方控制且未被围困/未邻接交战区的城市放置，并校验城市补给等级、编制上限与金国殖民状态；`deployGeneral` 只向合法补充城市放置预备将领。
- **编制上限（7.1.2 / 7.4.4）**：`doMoveTroopAll` / `doMoveTroopPart` 合并军团后调用 `checkOverflow`，超过 10 个部队时把超出数写入 `G.pending.trim` 并把拥有方切到 `trim` stage（`trimUnits` 校验「合计正好等于超出数」后消灭，沿用 `removeUnitByCountryPlace`）；交战区域内的合并不插入裁剪。
- **撤退与追击（8.4.6）**：鸣金阶段选择撤退不再就地 `endCombat`，而是写入 `G.pending.retreat` 并把撤退方切到 `retreat` stage（`getRetreatDsts` 只给相邻、无对方军团的地点，优先本方控制，没有本方控制时才允许不受控制的地点；没有合法地时不提供撤退选项）。`retreat` move 校验 stage / 出发地 / 合法撤退地后整军团撤退；被追击时写入 `pending.trim`（1 个部队）再转 `trim` stage，裁剪后才结束战斗并把回合外行动交给撤退方。城市区域（攻城）中的守军没有合法撤退地。
- **远程战斗力与受创（8.4.3 c/d/j、8.4.4 a/d）**：宋军作为进攻方时 `getRangeStrength` 追加当前政策，随后才做「至少 1 点」的下限修正；军事等级 7 的减伤只在远程 / 交锋 / 驻队矢交锋等按战斗力掷骰的阶段生效（吴璘阶段不减伤）；受创结算要求被消灭的部队承担至少一半伤害，伤害超出军团总耐久时超出部分不计（只分配总耐久），鹅车特例与「先消灭、再击溃」的单位步进文案已同步到决策区。
- **征募许可与内政上限（7.4 / 7.7）**：签军（5）走基础征募许可 `INITIAL_RECRUIT_PERMISSION[1][5]`，齐军（6）仍需要【建立大齐】；金国只征募签军/齐军时跳过内政等级上限（`recruitUnit`），混合其他兵种时照旧受限。高丽外交改成「宋国控制吴县（平江府）或平江府 R73 上有宋国军团」。
- **胜负、受创与其它**：【建炎南渡】后金控制两浙路触发【国破家亡】胜利；绍兴和议计分含盟国，平分按宋国政策倾向判胜；特殊作战计划不可被夺取并按阵营控制城市计分；`takeDamage` 校验玩家、阶段、数组、部队数量和待结算伤害，拒绝零受创绕过结算；`modifyGameState` 就地深合并（`deepMergeInto`）；`diplomaticVictory === Country.SONG` 归 P1；计划牌堆回收用 `push(...)` 并修正空数组判断；`client: false` move 仍可从客户端派发（跳过乐观执行），决策区提交后禁用重复提交等待回包。

## 未完成 / 需要数据

- **驻队矢的「岳飞」「减损」**（`PendingEvents.YueFeiZhuDuiShi` / `JianSunZhuDuiShi`）：仓库内规则书只有通则，无将领卡/技能文本；8.4.6「防守方军团有岳飞时可在进攻方选择前声明继续作战」已实现（`canForceRoundTwo()` + `mingJin()`）；缺岳飞将领卡技能文本与「减损」出处（将领卡或 5.1.9 军事等级 7 的伤害减 1），拿到文本后在 `moves.ts` 的 `ZhuDuiShiY` / `JiaoFeng` 分支写入并结算 `pending.events`。
- **8.4.3/8.4.5 的受创后征募效果**：受创结算后立刻结算岳飞、战斗牌【劝降】和【岳家军】的征募效果；`SongBaseCardID.S36`（岳家军）的 `pre` 恒为 false、`event` 为空实现；另有 `util.ts` 的 `getSupplyAdj` 递归补给检查、`getMarchDst` 的周行特例、`getTerrainTypeByPlace` 对外国地形的耐久待补，`constant/{setup,combat,plan}.ts` 为无引用空文件可删。

## 视觉 token 与测试

- `styles/sj-tokens.css` 作用域 `.sj-surface`：纸白底、1px 细线、无阴影渐变；宋橙 `#B96420` 与金青 `#2C4A52` 只作阵营标记；小字用更深的 `--sj-song-ink #8F4A14`，同时是唯一交互强调色；`ui/tokens.test.ts` 按 WCAG 公式实时计算 token 对比度（正文 ≥4.5:1，边界与标记 ≥3:1）。
- 测试：纯函数 `ui/decision.test.ts`（双座位 stage、待办归属、阶段决策）、`ui/flow.test.ts`、`ui/troopStats.test.ts`、`ui/tokens.test.ts`；组件 `components/shell/shell.test.tsx`（`renderToStaticMarkup`）；规则/引擎 `reward.test.ts`、`action.test.ts`、`replenish.test.ts`；E2E `e2e/songjinn.spec.ts`（挂载、开局决策、抽屉、地图选点、热座切换、手牌托盘）。
