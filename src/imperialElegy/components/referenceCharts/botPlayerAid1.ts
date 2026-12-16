/**
 * Printed Bot Player Aid B1 — `public/imperial-elegy/charts/bot-pac-1.png`
 * (`Chart Bot 1.png` in the VASSAL module).  The sheet is authoritative; this
 * bilingual transcription follows its panels and wording.
 */
import {bullets, prose, same, sublist, t, table, type ChartText} from "./types";

export const BOT_PLAYER_AID_1: ChartText = {
  id: "bot-pac-1",
  title: t("Bot Player Aid B1", "机器人玩家辅助表 B1"),
  sections: [
    {
      title: t("Sequence Reminders", "流程提醒"),
      blocks: [
        prose(
          "Prep Phase: Shuffle each bot's cards into a pile. Bots will take the optional stability increase if their stability is ≤ 2.",
          "准备阶段：将每个机器人的卡牌洗成一个牌堆。稳定度 ≤ 2 时，机器人会采取可选稳定度提升。",
        ),
        prose(
          "Diplomacy Phase: Bots do not participate in the diplomacy phase. Do not choose a home card for bots, instead each bot adds a random home card to their pile. When a bot home card is revealed, use the “Home Card Revealed” section in the PAC to determine which home card is played. Add home cards to the piles as follows:",
          "外交阶段：机器人不参与外交阶段。不要为机器人选择本土牌，而是每个机器人将一张随机本土牌加入其牌堆。机器人本土牌翻开时，按 PAC 的“本土牌翻开”部分决定打出哪张本土牌。本土牌加入牌堆的位置如下：",
        ),
        sublist(
          t("GE and OT on top of their pile", "GE 与 OT：放在牌堆顶"),
          t("FR, AU, and RU shuffled in", "FR、AU、RU：洗入牌堆"),
          t("UK on bottom of their pile", "UK：放在牌堆底"),
        ),
        prose(
          "Action Phase: Reveal the top card of their pile.",
          "行动阶段：翻开牌堆顶的牌。",
        ),
        bullets(
          t("Conduct priority 1 actions.", "执行优先级 1 行动。"),
          t("Roll a die to conduct priority 2 actions.", "掷一颗骰，按结果执行优先级 2 行动。"),
        ),
        prose(
          "End Phase: Bots will always build an army step instead of maintaining a fort (unless they cannot build an army step).",
          "结束阶段：机器人始终选择建造一个军团步骤，而不维护要塞（除非无法建造军团步骤）。",
        ),
      ],
    },
    {
      title: t("Priority 1 Actions", "优先级 1 行动"),
      blocks: [
        bullets(
          t("Play home card for its event† (see “Home Card Revealed”)", "打出本土牌以结算事件†（见“本土牌翻开”）"),
          t("Attack rebels/build/move units to attack rebels", "攻击叛军／建造／移动单位以攻击叛军"),
          t("Event that the bot will always play (check bot box)", "机器人总会打出的事件（查看机器人框）"),
          t(
            "Industrialize — Bots with an auto-industry marker will only industrialize with a 1 or 2 CP card",
            "工业化——带自动工业化标记的机器人只会用 1 或 2 CP 的牌进行工业化",
          ),
          t("GE Bot special: build armies if able", "GE 机器人特殊：若可行则建造军团"),
          t("UK Bot special: build dreadnoughts if able", "UK 机器人特殊：若可行则建造无畏舰"),
          t("All Bots special: build armies if WTT ≥ 3", "所有机器人特殊：WTT ≥ 3 时建造军团"),
        ),
      ],
    },
    {
      title: t("Priority 2 Actions", "优先级 2 行动"),
      blocks: [
        prose(
          "Automatic priority 2 action - unless the bot plays a card for its event, they will automatically spend 1 CP to attempt to pacify a space if able. Special: bots that attempt to pacify a space with a pacification value ≥ 1 always succeeds.",
          "自动优先级 2 行动——除非机器人打出一张牌结算其事件，否则若可行，它会自动花 1 CP 尝试绥靖一个空间。特殊：机器人尝试绥靖绥靖值 ≥ 1 的空间时总是成功。",
        ),
        bullets(
          t(
            "1 - Step 1: Place influence in Asia or Africa based on BDIT (next page) if able; Step 2: build or move an EF to a space and then attempt to pacify (build instead of moving if able to do so and still pacify)",
            "1——步骤 1：若可行，按 BDIT（下一页）在亚洲或非洲放置影响力；步骤 2：在一个空间建造或移动 1 个远征军，然后尝试绥靖（若既能建造又能继续绥靖，则建造而非移动）",
          ),
          t(
            "2 - Gain an alliance with a minor power if able, bots only need to spend 2 CP to ally with a minor power; then place and remove (in that order) diplomacy on the main map based on BDIT (next page)",
            "2——若可行，与一个小国结盟，机器人只需花 2 CP 即可与小国结盟；然后按 BDIT（下一页）在主地图上放置并移除（按此顺序）外交标记",
          ),
          t(
            "3-4 - Build armies (standing before reserves), THEN roll a die: (1-3) a naval unit, (4-5) a fort, (6) an EC; the UK bot treats this result as a 1 if they have max armies",
            "3-4——建造军团（常备军优先于预备军），然后掷一颗骰：(1-3) 一个海军单位，(4-5) 一个要塞，(6) 一个精英军；若英国机器人已有最大军团数，则将此结果视为 1",
          ),
          t(
            "5-6 - Play card for its event unless (1) it hurts the bot, (2) hurts one of the bot's allies, or (3) helps one of the bot's enemies; bots will never play a 3 CP event that doesn't help them",
            "5-6——打出一张牌结算其事件，除非该事件 (1) 伤害机器人本身，(2) 伤害机器人的盟友，或 (3) 帮助机器人的敌人；机器人绝不会打出无益于自己的 3 CP 事件",
          ),
          t(
            "Modifiers: AU bot; GE bot before unification: +1 DRM. UK bot; FR bots not currently pacifying a space: -1 DRM.",
            "修正：AU 机器人；统一前的 GE 机器人：+1 DRM。UK 机器人；当前未在绥靖空间的 FR 机器人：-1 DRM。",
          ),
        ),
      ],
    },
    {
      title: t("Excess CP", "多余 CP"),
      blocks: [
        prose(
          "If a bot cannot play an event or has excess CP they will build armies, THEN spend any additional excess CP on the Major Power Influence Track using the BMPIT. Bots will spend all their CP to influence a single power (Exception: Neutral bots may split their CP, see below BMPIT).",
          "若机器人无法打出事件或有多余 CP，它们会建造军团，然后将任何剩余 CP 按 BMPIT 花在大国影响力轨道上。机器人会花掉全部 CP 影响单一强国（例外：中立机器人可以拆分其 CP，见下方 BMPIT）。",
        ),
      ],
    },
    {
      title: t("Home Card Revealed", "本土牌翻开"),
      blocks: [
        prose(
          "†Home Card Revealed: do not play for event if stability is at 6 and the event gives player < 3 CP value:",
          "†本土牌翻开：若稳定度为 6 且事件给玩家的价值低于 3 CP，则不要为事件打出：",
        ),
        bullets(
          t(
            "GE — Play Bismarck to declare war or play the next GE card. GE will only declare war if they have armies equal to their peacetime manpower limit and at least 1 reserve army. If GE does not declare war, place the GE home card on top of their card pile after playing the next GE card. Play German General Staff if (1) this is GE's last card and they won't declare war, (2) Bismarck is removed, or (3) Germany is unified.",
            "GE——打出俾斯麦以宣战，或打出下一张 GE 牌。只有在军团数等于其和平时期人力上限且至少有 1 个预备军时，GE 才会宣战。若 GE 不宣战，则在打出下一张 GE 牌后，将该 GE 本土牌放回牌堆顶。若满足以下条件则打出“德国总参谋部”：(1) 这是 GE 的最后一张牌且不会宣战，(2) 俾斯麦已移出游戏，或 (3) 德国已统一。",
          ),
          t(
            "UK — Always play Sun Never Sets. However, every time a war is declared roll a die; on a 1-2 play Balance of Power if the UK home card is unplayed.",
            "UK——总是打出“日不落”。不过每次有战争被宣告时掷一颗骰；若结果为 1-2 且 UK 的本土牌未打出，则打出“势力均衡”。",
          ),
          t(
            "FR — Roll a die; on 1 play Aux Armes, Citoyens!, otherwise play City of Lights.",
            "FR——掷一颗骰；结果为 1 时打出“公民们，拿起武器！”，否则打出“光之城”。",
          ),
          t(
            "AU — Play Habsburg Dynasty on turn 1 using BDIT (next page) to choose a target. On later turns roll a die, play Habsburg Dynasty on a roll of 1-2, otherwise play Kaiserreich. If AU plays Habsburg Dynasty roll a die; on 1-2 they declare a war of unification targeting a neighboring space that contains a nationality that AU granted citizenship.",
            "AU——第 1 回合按 BDIT（下一页）选择目标并打出“哈布斯堡王朝”。之后的回合掷一颗骰，1-2 时打出“哈布斯堡王朝”，否则打出“帝国”。若 AU 打出“哈布斯堡王朝”，再掷一颗骰；1-2 时发动统一战争，目标为包含 AU 已授予公民权的民族的相邻空间。",
          ),
          t(
            "RU — Roll a die; on 1-3 play Russo-Turkish Wars (unless RU has an OT truce), otherwise play God Save the Tsar.",
            "RU——掷一颗骰；1-3 时打出“俄土战争”（除非 RU 与 OT 有休战），否则打出“天佑沙皇”。",
          ),
          t(
            "OT — Always play Modernization unless industry is 3+, in which case a die is rolled. OT will play Jihad on a roll of 1-2. Bots will not give OT a 3 CP card.",
            "OT——总是打出“现代化”，除非工业为 3+，此时改为掷一颗骰。结果为 1-2 时 OT 打出“圣战”。机器人不会给 OT 3 CP 的牌。",
          ),
        ),
      ],
    },
    {
      title: t("Bot Major Power Influence Table (BMPIT) — roll two dice", "机器人大国影响力表（BMPIT）——掷两颗骰"),
      blocks: [
        table(
          [
            t("2nd die ▼ / 1st die ➤", "第二颗骰 ▼／第一颗骰 ➤"),
            t("GE (1)", "GE（1）"),
            t("UK (2)", "UK（2）"),
            t("FR (3)", "FR（3）"),
            t("AU (4)", "AU（4）"),
            t("RU (5)", "RU（5）"),
            t("OT (6)", "OT（6）"),
          ],
          [
            [same("1-2"), same("TA"), same("TA"), same("TA"), same("TA"), same("TA"), same("TA")],
            [same("3-4"), same("Neu"), same("Neu"), same("Neu"), same("Neu"), same("Neu"), same("Neu")],
            [same("5-6"), same("TE"), same("TE"), same("TE"), same("TE"), same("TE"), same("TE")],
          ],
        ),
        bullets(
          t(
            "Allied bots will not (1) influence another power to leave their alliance or (2) influence an enemy bot to stay in their alliance.",
            "同盟机器人不会：(1) 影响另一个强国使其离开自己的同盟，或 (2) 影响敌方机器人使其留在其同盟。",
          ),
          t(
            "Neutral bots that influence another player to join an alliance split the influence between themselves and the other player.",
            "中立机器人若影响另一名玩家加入同盟，会将影响力在自己与该玩家之间分摊。",
          ),
          t(
            "Italy — if doubles are rolled the bot will influence Italy if able.",
            "意大利——若掷出双骰，机器人在可行时会改为影响意大利。",
          ),
          t(
            "Important Reminder — If a bot ever has to make a decision that isn't explicitly laid out on the PAC roll a die to determine the result.",
            "重要提醒——若机器人必须作出 PAC 未明确列出的决定，掷一颗骰决定结果。",
          ),
        ),
      ],
    },
  ],
};
