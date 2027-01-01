# Imperial Elegy — 卡牌事件与数据修正

122 张印刷卡牌（100 行动牌 + 12 本土牌 + 10 大战牌）的处理器路径、关键裁定与 VASSAL 模块勘误。
权威数据在 `constant/cards.data.ts`，行为在 `engine/effects.ts`、`engine/playability.ts`、`engine/combatCards.ts`；按规则的覆盖见 [`RULES.md`](RULES.md)。

## 1. 概览
- 122 张牌全部有实现，每张都能打出并答完所有 pending；`fuzz.test.ts` 是「逐张打出不崩溃」的安全网。
- 95 处 `special`，涉及 89 个处理器；声明式效果 15 种（`special` 95、`flag` 19、`wtt` 7、`stability` 7、`industry` 3、`drawReplacement` 3、`allianceResolution` 2，其余 `mpitChoice`/`targetSpace`/`fort`/`removeCard`/`removeThisCard`/`cityOfLight`/`reserve`/`jihad` 各 1）。
- `doSpecial` 有 92 个 case，其中 3 个未引用（`deathOfFranzJoseph`、`nationalism`、`southGermanConfederationHome`）；其余 31 个 `choice` 打开 pending，58 个 `auto` 自行结算，另有 3 个 `mixed`（A015、A111 等）。
- 3 月 2026 勘误：A023/A024 的修正为「总计 +1，不是每支陆军 +1」，只给打出该响应牌的玩家一方；A096 仅在明治维新之后且日本未被其他玩家控制时可打出（`japan-controlled`）。
- 23 与 28 号牌的依赖项是响应牌的玩家记录字段（战斗开始时给该方一次 +1）；A053 的第二次 WTT 由事件分支处理；A100 的后续文本挂在 `balkanWarsAward` 的危机续跑上。

## 2. 处理器架构
- **声明式**：`cards.data.ts` 的 `Effect` 数组由 `effects.ts#performEffect` 执行。
- **命令式**：`Effect.type === "special"` 带 `handler`，由 `effects.ts#doSpecial` 分发。`choice` 处理器调用 `openDecision`/`openSpecialSpace` 让玩家回答；`auto` 直接改状态。缺失处理器会在 `default` 分支静默记录，但所有 89 个被引用处理器都存在。

## 3. 关键卡牌行为与裁定
- **3.1 稳定性不重复结算**：A047、H-GE-1、H-UK-3、H-FR-5 只在声明式 `stability` 效果中 +1（A047 带 `target: "AU"`）。
- **3.2 A083 Quagmire**：对任意有绥靖标记的空间 `applyPacification(-2)`（下限 0），控制者（否则影响者）`cardMarkers -= 1`；不扣稳定度，不限非洲或敌方空间。
- **3.3 A080 机枪**：只把非叛军陆战的骰点下限抬到 3。
- **3.4 A091 液压后坐**：`*` 结果开 `hydraulicRecoil` pending 由胜者选择，`**` 强制双方 +1 损失，仅 `persistent.hydraulicRecoil` 生效时触发；GW-05 重骰会重新判定。
- **3.5 A069 Concert of Europe**：仅在第 5 回合及以后打出时移出游戏（`CardDef.removeFromTurn = 5`，由 `playability.ts#removesAfterPlay` 判定）。
- **3.6 A039 爱尔兰起义**：英国可立即弃一张 3/4 CP 牌抵消事件；无合法弃牌则立即结算。
- **3.7 A072 明治维新**：同时放置 `minorArmy` 与 `squadron`。
- **3.8 A099/A096**：A099 通过 `G.flags.firstCardThisTurn` 在本回合首张牌时多建一艘无畏舰；A096 写 `japanAlliancePending`，战争结束时由 `demobilizeWar` 让日本成为行动方盟友。
- **3.9 A032 American Civil War**：每个结束阶段掷 1d6（UK/FR 在南方的外交标记与中队 +1 DRM），≥6 使 CSA 独立；南方计数片最多者（并列按卡面掷骰）成为永久盟友并 +1 殖民关键区，仅当 CSA 成功独立时，每个支持者 −1 `cardMarkers`（牌面「Then, if the CSA gained independence…」）。
- **3.10 印刷 OR 分支**：A053 的小国 OR 分支按 2026-03-20 勘误废除、卡面不画；A100 的灰条保留（见 §5.10）。
- **精锐战斗加值**（A078/A080/A091，`engine/eliteBonus.ts`）：战斗牌窗口之后、掷骰之前由玩家选择是否 +1 BDRM；对非叛军陆战，使用加值后该单位战后销毁；大战中不询问。
- **宣战本国牌**（H-GE-1、H-FR-6、H-RU-9、H-OT-12）：只有结算**事件**时才授予「用本牌 CP 宣战」（`grantWarDeclarationEntitlement`）；当普通 CP 牌打出（含经 CP 链供 CP）不授权，也不带印刷限制——Bismarck 的统一限定/双目标/禁止参战、俄土与圣战的目标清单、征服免罚与胜利 +1 稳定都不适用，宣战只按 13.0 的一般规则发起。12.17 的「本牌 CP 全部用于宣战」由 `declareWar` 以 `impulseCardCp` 校验；`useCpChain` 会把该值改成「本牌 + 链牌」的 4 CP 封顶合计。已持授权时本行动轮的出牌机会已被事件用掉，授权与链不能叠加。
- **H-FR-5 The City of Light**：先获得 CP，再开 `eventChoice` 选择是否在掷骰前放弃 X CP 换 −X DRM（上限 3 且不超过钱包）；结果写入公开 `G.cityOfLightReport`，由 `CityOfLightResultModal.tsx` 显示。
- **GW-01 小国参战**：按印刷牌面（规则书 6.0「严格中立标记功能见放置它的卡牌」）为掷骰 **3+** 加入（旧版误写为 5+，牌面与 6x 放大像素核对为 `roll≥3`）；GW-01 与 GW-02 作为事件打出后按牌面文字放在当前玩家面前作提醒（`powers[power].reminders` 公开区，`gw.gwReminderDue` 记录到期大战回合），在下一回合结束的下次计划阶段重洗前回到 `gw.discard`，持有期间不参与发牌与 GW-02 替代抽牌。
- **事件后移出标记展示**：37 张带印刷 Remove 图标的行动牌使用 `removeAfterEvent: true`（由 `removesAfterEvent` 在事件/响应/战斗结算后移出），卡表「标记」列与 `CardFace` 底部标记均须同时检查 `card.removeAfterEvent`，不能只读几乎不用的 `card.remove`。
- **检查器预览**（`components/cardSituation.ts#probeCardTargets`）：`cards.data.ts` 没有声明式 `targetSpace`/`targetPower`，122 张牌的目标全部由 `special` 在打牌时计算，静态推导不出候选，因此改为**试算**：在去掉 `log`、清空 `pending` 的副本上调用 `resolveCard`，读它打开的第一个 `eventTargetSpace`/`eventTargetPower`；首个待决是 `eventChoice` 且选项 ≤4 时逐分支再并联出目标。标的只读真实 `G`；`response`/`combat`/`mandatoryResponse`、`greatWar`、门控未通过的牌不预览。
- **空候选统一记账**：`openSpecialSpace` 候选为空及 A013/A014 手写的空分支都记录 `noLegalTarget`，因此 A020、A026、A034、A036、A046、A057、A084、A087 等不再无声空转；决策框同款提示由 `pendingSituation` 打印 `ie-pending-situation`（只在该决策属于查看者时显示）。
- **自动结算牌的变化块**（`cardEffectPreview`，手写描述器 `EFFECT_DESCRIBERS`）：`auto` 处理器不开待决、读不到目标，故单独维护描述器输出 `ie-card-effect`。覆盖声明式差值（A029/A042/A075/A090/A101/A104/A069）、永久规则（A080/A091/A093/A085/A082）与简单处理器（A016/A019/A021/A027/A028/A031/A032/A033/A035/A040/A047/A049/A050/A055/A068/A072/A076/A077/A081/A086/A088/A094/A106/A110）及六张本土牌；A022/A030/A048/A095/A112/H-GE-2/H-AU-8 等由掷骰或私有信息决定的牌刻意不出块，理由写在代码注释里。门控与目标块相同。

## 4. 已确认正确的约束
- **可打出门控**：`engine/playability.ts` 的 24 个卡牌门控与 10 个 `POWER_LIST_GATES`；`eventPlayability` 与 `cardAvailability` 共用同一谓词；`cpPlayability` 统一 12.0 的「任意牌可当 CP」与 A105「手牌 ≤3」；每行动轮一张牌由 `impulseAlreadyUsed` 判定。
- **回应触发**：A44/A89/A109 通过 `responseTriggerBlock` 检查 `stabilityDecreased(Turn)`/`frLostWarTurn`；A67 只在 WTT 5；A65 只在 `pacify` 掷骰前。`responseCardEligibility` 强制 A023/A024 仅机动、A063 同盟→机动与机动、A064 仅同盟步、A041/A098 `no-effect-gw`。**触发窗口口径是有意不同的**：A44/A109 用 `recentTurn`（当回合或下一回合），A105 用 `currentTurn`（仅 WTT 上升的这一回合），A89「Play if Russian stability **has been** decreased」取过去时=**永久合法**（`stabilityDecreased` 一旦置位即在余下对局有效），响应不消耗本轮出牌，故降稳后可多次使用直到洗回。三者差异是印刷时态的读法，不是遗漏。
- **A105 的「MUST be played as a response card」**：`responseOnlySlotBlock` 让 WTT 上升回合内 CP 模式、CP 链、工业化槽位、战争预算四路都不再结算其事件（否则会绕开 MUST 再抬 WTT）；`hand ≤3` 只约束 CP 模式。A105 是 `mandatoryResponse`，不进 `RESERVABLE_RESPONSE_CARDS`，只能即时/手动响应，不参与预约。`eventPlayability` 对其先回答 WTT 触发（`impulsive-ruler-response`）再回落到 `response-only`。
- **响应牌不影响行动席记账**：`settleResponseCard` 只清 `resolvingCard`，绝不改写 `G.impulseCard`/`G.impulseCardCp`——那是行动席本轮那张牌的记录，勘误 12.17「整张牌全部用于宣战」依赖它，他席打响应不得把它抹掉。
- **持续标记清理**：`TURN_DURATION_FLAG_DEFAULTS` 覆盖 12 个回合标记（含 A41 的 `landDrm`），`WAR_DURATION_FLAG_DEFAULTS` 覆盖 2 个战争标记；所有 31 个 `choice` 处理器都打开 pending；CP 链的 4 CP 上限与强制事件即时结算生效。

## 5. 模块勘误与数据修正
所用压缩包为 `Imperial Elegy 1.1.0-beta.4.vmod`（VASSAL 3.7.26），卡槽存在制作错误，以现行 playbook 与印刷牌面为准；以下修正均已写入代码（数据中的 `source` / `correction` 字段），避免静默回归。
1. **Wilhelm II 是 82 号牌，不是 81 号**：模块 `CardSlot` 指向 `Action Card 81_result.jpg`（与 *Conquest of Central Asia* 重复），无该牌面。补充扫描 `scripts/imperial-elegy-supplements/action-082.jpg` 确认：82 号、2 CP、mandatory、1880s。实现为回合结束时把 `IE-H-GE-1` 移出游戏，Wilhelm II 留在德国玩家面前作提醒（`powers.GE.reminders`，公开），不进弃牌堆也不移出游戏。
2. **法国国家目标 22 缺失**（模块只有 17–21 与 23–24）：补充扫描 `goal-FR-22.png` 确认为 **Peace in Our Time**，3 VP，「The GW does not occur.」，已在 `constant/goals.ts` 补回并计入 49 张总表。
3. **21 号牌的槽位图像错误**（`Action Card 21_result.jpg` 重复了 27 号）：补充扫描 `action-021.jpg` 确认 *National Railroad*，3 CP 事件，投入工业化时结束阶段自动工业 +1，OT 事件不可打（`POWER_LIST_GATES`），BOT BOX 的 GE/UK/FR/AU/RU 五格亮起。
4. 三张补充扫描均由提取脚本逐字节发布，`manifest.json` 记录来源、尺寸与校验和；模块压缩包仍缺这些图像，源文件保存在 `scripts/imperial-elegy-supplements/`，不再有文字重建卡面。
5. **英国面板**：压缩包同时含 `Playerboard UK.jpg` 与 `.png`，模块选用 PNG，提取脚本只发布 PNG。
6. **年代入场**：按印刷牌号与牌面（13–70 / 71–81 / 82–91 / 92–99 / 100–112），不使用模块按图像槽位记录的存档位置（21 号槽位标错）；存档位置在 `data/generated/deck-entry.json` 仅作交叉核对。战役牌堆初始 58 张，1870s/1880s/1890s/1900s 回合开始各加入 11、10、8、13 张。
7. **牌面文字**：牌面在模块中为 247×385；OCR 在 5 倍放大下定位并交叉核对，但每张牌正文均对照原图人工复核。95 与 112 号确实共用印刷的权利/公民权模板，不是转录错误。
8. **国家目标牌池**：奥匈有九张国家目标；#31 *Precarious Position* 仅用于 1870 与 1880（规则 2.4 与 playbook），保留在 `GOALS` 但不进入 `CAMPAIGN_GOALS`（48 张）与战役抽牌池。
9. **21 与 82 号的机器人框**：`BOT_BOX` 共 33 张，**21** 的五格亮起、OT 空白，**82** 没有 BOT BOX；机器人按 34.3.4 处理 21 号牌时直接投入工业化。
10. **卡面灰条与底部条件条**：矢量卡面按 `CardDef.clauses`（`shade: "grey"`）与 `CardDef.playNote` 复现，内容按 2026-03-20 勘误——**A053 Powder Keg** 的灰色小国 OR 分支已废除、卡面不画；**A100 The Balkan Wars** 的灰条引擎仍结算、照画；**A096 Empire of the Sun** 的条件条含「日本未被其他玩家控制」；A065/A067 的灰条与 `options` 一一对应。`text` / `textZh` 不变，卡牌表与检查器理由继续读完整转录。

## 6. 逐卡清单
- 逐卡记录已移出：权威数据在 `constant/cards.data.ts`（122 张的 `Effect`、`handler`、类型与 CP），历次核对与卡号变更见 git 历史。
