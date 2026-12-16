/**
 * Printed Bot Player Aid B2 — `public/imperial-elegy/charts/bot-pac-2.png`
 * (`Chart Bot 2.png` in the VASSAL module).  The sheet is authoritative; this
 * bilingual transcription follows its panels and wording.
 */
import {bullets, prose, same, sub, sublist, t, table, type ChartText} from "./types";

export const BOT_PLAYER_AID_2: ChartText = {
  id: "bot-pac-2",
  title: t("Bot Player Aid B2", "机器人玩家辅助表 B2"),
  sections: [
    {
      title: t("Bot Wars", "机器人战争"),
      blocks: [
        bullets(
          t("Bots will only ever declare war using their home cards.", "机器人只会用本土牌宣战。"),
          t("Bots will never declare punitive wars.", "机器人绝不会发动惩罚性战争。"),
          t(
            "Bots will never attack an enemy that has ≥ 4 army steps more than them.",
            "机器人绝不会攻击军团步骤比自己多 ≥ 4 的敌人。",
          ),
        ),
      ],
    },
    {
      title: t("Bot War Aims", "机器人战争目标"),
      blocks: [
        bullets(
          t(
            "Bots will always target the closest spaces. If a bot has 0 industry they will only target a single space.",
            "机器人总是以最近的空间为目标。若机器人工业为 0，则只以单一空间为目标。",
          ),
          t(
            "GE — war of unification: always target minor powers first then player-controlled spaces; attack minor powers without player allies first; always attack two minors without allies if able.",
            "GE——统一战争：总是先以中小国为目标，再以玩家控制的空间为目标；先攻击没有玩家盟友的小国；若可行，总是同时攻击两个无盟友小国。",
          ),
          t("UK — will not declare an offensive war.", "UK——不会发动进攻性战争。"),
          t(
            "FR — war of conquest: randomly select one adjacent power to attack; roll a die; on 1-3 FR targets 2 keys. Use the BDIT to choose war aim(s).",
            "FR——征服战争：随机选择一个相邻强国攻击；掷一颗骰；1-3 时 FR 以 2 个关键区为目标。用 BDIT 选择战争目标。",
          ),
          t(
            "AU — after the special home card condition occurs, war of unification targeting a neighboring space that contains a nationality that AU granted citizenship. Use the BDIT to choose war aim(s).",
            "AU——特殊本土牌条件触发后，发动统一战争，目标为包含 AU 已授予公民权的民族的相邻空间。用 BDIT 选择战争目标。",
          ),
          t(
            "RU — roll a die: (1-3) war of conquest, (4-6) liberation.",
            "RU——掷一颗骰：(1-3) 征服战争，(4-6) 解放战争。",
          ),
          t("OT — war of liberation, or use the card for CP.", "OT——解放战争，或将此牌当 CP 使用。"),
        ),
      ],
    },
    {
      title: t("Bot War Budget", "机器人战争预算"),
      blocks: [
        prose(
          "Defending bots play their top card for their war budget. If their top card is their home card or a mandatory event, draw the next card and return the other to the deck.",
          "防御方机器人打出牌堆顶的牌作为战争预算。若顶牌是本土牌或强制事件，则抽下一张牌，并将另一张放回牌堆。",
        ),
      ],
    },
    {
      title: t("Bot Alliances", "机器人同盟"),
      blocks: [
        prose(
          "Bots will always call allies. Committed bots will always join their allies if called; aligned bots will join on a roll of 3+. One bot asked to join via Balance of Power will join on a roll of 3+ if they get the card draw. Bots will use their top non-home card to join a war. Bots will aid minor powers.",
          "机器人总是召唤盟友。已承诺的机器人被召唤时总是加入盟友；已对齐的机器人掷出 3+ 时加入。经“势力均衡”邀请参战的机器人若获得抽牌，则掷出 3+ 时加入。机器人会用牌堆顶的非本土牌加入战争。机器人会援助小国。",
        ),
      ],
    },
    {
      title: t("Free Bot Redeployment", "机器人免费再部署"),
      blocks: [
        prose(
          "At the beginning of the maneuver step bots receive a free redeployment action based on their difficulty:",
          "机动步骤开始时，机器人按难度获得一次免费再部署行动：",
        ),
        sublist(
          t("Easy: redeploy 1 army", "简单：再部署 1 个军团"),
          t("Normal: redeploy 1/2 armies", "普通：再部署 1/2 的军团"),
          t("Hard: redeploy all armies", "困难：再部署全部军团"),
        ),
      ],
    },
    {
      title: t("Bots in Wartime", "战时机器人"),
      blocks: [
        prose(
          "Bots are controlled by a player ally. If the bot is in the neutral box, use the Bot Wartime Action Priorities below (Ideally, any player with interests contrary to the opposing player should control a bot).",
          "机器人由一名玩家盟友控制。若机器人在中立框，则使用下方的机器人生效行动优先级（理想情况下，应由利益与对手相悖的玩家控制机器人）。",
        ),
      ],
    },
    {
      title: t("Bot Wartime Action Priorities", "机器人战时行动优先级"),
      blocks: [
        bullets(
          t("Conduct priority 1 actions", "执行优先级 1 行动"),
          t(
            "Conduct the wartime priority 2 action or, during the GW, roll a die to conduct a GW Priority 2 action",
            "执行战时优先级 2 行动；若在大战中，则掷一颗骰执行大战优先级 2 行动",
          ),
        ),
        sub("Priority 1 Actions", "优先级 1 行动"),
        bullets(
          t("Attack*/enter enemy capital", "攻击*／进入敌方首都"),
          t("Protect threatened capital", "保护受威胁的首都"),
          t("Deploy reserves if undeployed reserves armies > 1", "若未部署的预备军 > 1，则部署预备军"),
          t(
            "Bot Pass if: (1) they have a budget ≤ 2, (2) at least one opponent has more CP in their budget, and (3) they have no viable attacks*.",
            "机器人在以下情况跳过：(1) 其预算 ≤ 2，(2) 至少一个对手的预算 CP 更多，且 (3) 没有可行的攻击*。",
          ),
        ),
        bullets(t("Wartime Priority 2 action: Attack*/defend war goals", "战时优先级 2 行动：攻击*／防守战争目标")),
        sub("GW Priority 2 Actions", "大战优先级 2 行动"),
        bullets(
          t("1-3 — Attack*/move to defend stability spaces**", "1-3——攻击*／移动以防守稳定度空间**"),
          t("4-5 — Refit, convert to a 6 if all armies are full strength", "4-5——整补；若所有军团均为满编则视为 6"),
          t("6 — Draft, unless this would exhaust manpower", "6——征召，除非这会使人力耗尽"),
        ),
        bullets(
          t("GW Priority 2 modifier: +1 DRM per reduced army", "大战优先级 2 修正：每个减员军团 +1 DRM"),
          t("*Bot attacks — Bots will only attack with a +1 DRM or greater", "*机器人攻击——机器人只在 +1 DRM 或更高时才攻击"),
        ),
      ],
    },
    {
      title: t("Bot Diplomatic Interest Table (BDIT)", "机器人外交利益表（BDIT）"),
      blocks: [
        sub("Main Map", "主地图"),
        table(
          [t("Region", "区域"), same("GE"), same("UK"), same("FR"), same("AU"), same("RU"), same("OT")],
          [
            [t("Germany", "德国"), same("1-4"), same("-"), same("-"), same("1-2"), same("-"), same("-")],
            [t("Italy", "意大利"), same("-"), same("-"), same("1-3"), same("3-4"), same("-"), same("-")],
            [t("Low Countries", "低地国家"), same("5-6"), same("1-6"), same("4-6"), same("-"), same("-"), same("-")],
            [t("Balkans", "巴尔干"), same("-"), same("-"), same("-"), same("5-6"), same("1-6"), same("1-6*")],
          ],
        ),
        sub("Submaps", "子地图"),
        table(
          [t("Region", "区域"), same("GE"), same("UK"), same("FR"), same("AU"), same("RU"), same("OT")],
          [
            [t("Africa", "非洲"), same("1-4"), same("1-3"), same("1-4"), same("-"), same("-"), same("1-3")],
            [t("Great G.", "大博弈"), same("-"), same("4-5"), same("-"), same("-"), same("1-6"), same("4-6")],
            [t("Jpn, + Pac", "日本＋太平洋"), same("-"), same("-"), same("-"), same("-"), same("-"), same("-")],
            [t("Jpn, + Pac", "日本＋太平洋"), same("5-6"), same("6"), same("5-6"), same("-"), same("-"), same("-")],
          ],
        ),
        prose(
          "* OT will always diplomacy/ally Egypt if able.",
          "* 若可行，OT 总是会与埃及建交／结盟。",
        ),
      ],
    },
  ],
};
