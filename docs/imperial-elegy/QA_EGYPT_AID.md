# 奥斯曼单人：埃及被法/奥「火星结盟」排查报告

日期：2026-12-18
反馈：奥斯曼 solo、1850 战役，开局常看到埃及被法国或奥地利结盟。
结论：**能发生的是 13.4.2 求援**，触发者只可能是奥斯曼玩家本人；法国/奥地利都无法在埃及凭空放外交标记。另有 4.2.1 上限与盟友标记显示两处实现问题一并修复。

## 1. 结论

| 现象 | 机制 | 是否 bug |
| --- | --- | --- |
| 奥斯曼对埃及宣战后，法国（或英国）立即获得埃及结盟 | 13.4.2 求援：埃及无玩家盟友时按 13.4.3 表求援，埃及行第一选择是 UK/FR 掷骰；机器人按 PAC「Bots will aid minor powers」无条件接受 | 规则正确，但此前①绕过 4.2.1 五盟友上限，②面板未写明接受者会成为防守主方 |
| 第 1 回合外交阶段结束时奥地利获得两个小国 | 33.4 梅特涅遗产；候选限欧洲小国，埃及不在其中 | 规则正确 |
| 埃及三格各画一个法/英盟友标记 | 13.4.2 在埃及控制的每个空间写 `ally`，地图逐格画 | 显示问题：12.8 是一枚标记，画在同名空间 |
| 法国/奥地利「自己」在埃及放外交标记 | BDIT 的 africa 子地图按 `submap === "africa"` 取空间，埃及三格是主地图；卡牌事件无 `placeDiplomacy` 效果 | 不会发生 |

奥地利在第一回合无法与埃及结盟：梅特涅（`metternichAllies`）与哈布斯堡王朝（`habsburgDynasty`）都过滤 `region === "europe"`，BDIT 的 AU 列没有非洲，13.4.3 埃及行也只有 UK/FR 与 OT。AU 只能在日后通过 16.2.2 realignment（须是败方盟友）或 A64 秘密条约从英/法手中转走埃及。另外，AU 的外交标记贴图文件名为 `AU-Ally-B.png`，图面文字其实是 DIPLOMACY——把外交标记误读成盟友标记是这个反馈的可能来源。

另一条「像法国弄掉埃及」的路径是 A71 阿拉比起义：BOT BOX 含 UK/FR/OT，机器人有牌就打；暗拍最高者取得埃及三格**控制权**（英/法获胜还转为殖民本土）。这是控制易手，不是结盟。

## 2. 已排除的路径

- 12.5.3 外交放置：`placeDiplomacy` 需行动轮、1 CP、每轮一次；机器人 `diplomacyTarget` 只在 BDIT 区域内找，埃及不在任何区域。
- 12.8 同盟：需自己的外交标记；机器人 `minorAllianceTarget` 只结已放标记的小国。
- 33.4 梅特涅、H-AU-7 哈布斯堡王朝：限欧洲小国。
- A52 东正教、A64 秘密条约、A70 教宗影响、H-RU-9 俄土战争：目标限巴尔干/意大利/战时敌盟。
- GW-01 小国参战：仅大战期间。

## 3. 修复

1. `engine/limitedWar.ts#canAidMinor`：已达 4.2.1 五小国盟友的玩家不再作为 13.4.2 求援候选；勘误 13.4.5 的 Bismarck 越限结盟不经求援，不受影响。测试：`seekingAid.test.ts`。
2. `engine/foreignAffairs.ts#allyMarkerHere` + `components/spaceCounters.ts` 的 `allyMarker` 选项：一枚盟约只画一个标记（同名空间；小国失去同名空间时取首个仍受控者）。调用方 `components/map.tsx`、`components/table3d/mapTokens.ts`。测试：`components/table3d/mapTokens.test.ts`。
3. `components/WarDeclarationPanel.tsx`：求援提示补一句「第一个接受援助的玩家立即获得该小国结盟，并作为防守主方与你作战（13.4.2 / 13.4）」。测试：`components/warDeclarationPanel.test.tsx`。
4. 机器人 PAC B2 脚注「OT will always diplomacy/ally Egypt if able」已在 `engine/bot.ts` 落地（roll 2 时优先在埃及放外交/结盟），由 `botBdit.test.ts` 覆盖——本次核对确认，无改动。

## 4. 给玩家的说明

奥斯曼单人局里，对埃及宣战会触发 13.4.2：埃及先找有外交标记的玩家，再按印刷表找英国/法国（掷骰定先后），最后才是奥斯曼自己放弃的格子。六个席位里除你之外的五个都是机器人，而机器人规则（PAC）明文说「会援助小国」，所以英/法必然接下埃及。换句话说：**埃及的盟友是你宣战那一刻挑出来的**，不是电脑凭空外交。如果只是想拿埃及的关键区，先看面板上新加的提示，或先等/制造一个对你有利的时点再宣战。

## 5. 验证

- `yarn tsc --noEmit`：通过。
- `yarn test --ci src/imperialElegy/seekingAid.test.ts`（23）、`minorWar.test.ts`/`italyAidShift.test.ts`/`pacificationAndDecline.test.ts`/`allyConsent.test.ts`（45）、`declarationTargets.test.ts`/`homeWarDeclarations.test.ts`/`foreignAffairs.test.ts`/`botBdit.test.ts`（122）、`components/table3d/mapTokens.test.ts`（10）、`components/warDeclarationPanel.test.tsx`（18）、`components/board.test.tsx`+`printedBoard.test.tsx`（76）、`invariants.test.ts`（195）：本地通过。
- `yarn ie:tokens:check` / `yarn ie:contrast` / `yarn ie:table:check`：通过。
- 完整测试以 GitHub Actions 为准，见分支 `fix/ie-egypt-aid-alliance` 的 CI 运行。

## 6. 未覆盖

- 未在浏览器里重放一局单人 1850 直到对埃及宣战；13.4.2 链路由引擎用例覆盖。
- 机器人「是否值得为了埃及和奥斯曼开战」的策略评估不在本次范围：PAC 只规定「会援助」，不评估后果。
