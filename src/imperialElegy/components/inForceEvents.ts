/**
 * "Rules still in force": the permanent event cards whose effect is live right
 * now, derived from the public `G.persistent` bag.
 *
 * The bag is the authority — a key the engine deletes simply stops appearing
 * (`goe`/`boers` once pacified, A092's raised limits are not re-read as a play).
 * Each entry maps a key (or a pair of keys from one card) to its card and to the
 * rule text in both languages, so the block never has to be kept in step with
 * the engine's own wording by a second implementation.
 *
 * Provenance is three-way and never guessed from a missing log line:
 *  - `played`: a public play line names the card (`cardPlayed` as an event, or a
 *    response / Great War play), with its turn and power;
 *  - `scenario`: the scenario's own definition explains the key (1870/1880 seed
 *    the Dual Monarchy and Meiji, the printed canals, the GW tutorial's
 *    permanent events);
 *  - `active`: everything else — a 9.1.4 mandatory-discard trigger or a tabletop
 *    edit writes `persistent` without a `cardPlayed` line, so no turn is claimed.
 *
 * Read-only display: playability gates keep reading `persistent` directly.
 */
import type {ImperialElegyState, Power} from "../types";
import {POWERS} from "../types";
import {POWER_DEFS} from "../constant/powers";
import {scenarioDefOf} from "../engine/scenario";
import {CARD_BY_ID} from "../engine/deck";
import {cardDisplayName} from "./cardDisplay";

export type IELocale = "en" | "zh_CN";
export type InForceProvenance = "played" | "scenario" | "active";

export interface InForceEvent {
  /** Stable id for `data-testid`, and the first key the entry reads. */
  key: string;
  cardId: string;
  /** The card's printed title, marked 【M】/【C】 as the log prints it. */
  title: string;
  /** What the rule does to the game right now, in the reader's language. */
  effect: string;
  provenance: InForceProvenance;
  /** The public play line's turn, when `provenance === "played"`. */
  turn?: number;
  gwTurn?: number;
  /** Who played it, when `provenance === "played"`. */
  power?: Power;
}

const bi = (locale: IELocale, en: string, zh: string): string => (locale === "zh_CN" ? zh : en);

const powerName = (power: string, locale: IELocale): string =>
  (POWERS as readonly string[]).includes(power)
    ? (locale === "zh_CN" ? POWER_DEFS[power as Power].nameZh : POWER_DEFS[power as Power].name)
    : power;

/** A comma-separated power list, or null when the key holds nothing. */
const powerList = (value: unknown, locale: IELocale): string | null => {
  if (typeof value !== "string") return null;
  const powers = value.split(",").map((part) => part.trim()).filter(Boolean);
  return powers.length === 0 ? null : powers.map((p) => powerName(p, locale)).join(locale === "zh_CN" ? "、" : ", ");
};

/** The last public line that played `cardId`, whichever window it came through. */
const playedLine = (G: ImperialElegyState, cardId: string) => {
  const log = G.log ?? [];
  for (let i = log.length - 1; i >= 0; i -= 1) {
    const entry = log[i];
    if (entry.args?.card !== cardId) continue;
    if (entry.key === "cardPlayed" && entry.args?.mode === "event") return entry;
    if (entry.key === "responsePlayed" || entry.key === "gwCardPlayed") return entry;
  }
  return null;
};

/**
 * Whether the scenario's own setup explains this key, so the block can say
 * "set up by the scenario" instead of the neutral "in force".
 */
const seededByScenario = (G: ImperialElegyState, key: string): boolean => {
  const def = scenarioDefOf(G);
  const tutorial = def.special?.gwTutorial;
  switch (key) {
    case "suezCanal":
      return def.suezComplete === true || tutorial?.canals?.suez === true;
    case "meiji":
      return def.historicalEvents?.meiji === true;
    case "dualMonarchy":
      return def.historicalEvents?.dualMonarchy === true;
    case "machineGuns":
      return tutorial?.permanentEvents?.machineGuns === true;
    case "hydraulicRecoil":
      return tutorial?.permanentEvents?.hydraulicRecoil === true;
    default:
      return false;
    }
};

const isTrue = (value: unknown): boolean => value === true;

const titleOf = (cardId: string, locale: IELocale): string => {
  const card = CARD_BY_ID[cardId];
  return card === undefined ? cardId : cardDisplayName(card, locale);
};

interface Spec {
  key: string;
  cardId: string;
  /** The key(s) that make the entry live. */
  live: (bag: Record<string, unknown>) => boolean;
  /** The effect in the reader's language; may read other keys for its wording. */
  effect: (G: ImperialElegyState, locale: IELocale) => string;
}

const at = "IE-A";

const SPECS: readonly Spec[] = [
  {
    key: "berlinConference",
    cardId: `${at}074`,
    live: (bag) => isTrue(bag.berlinConference),
    effect: (_G, locale) => bi(locale,
      "The one-influence-marker limit in Africa is lifted, and influence markers can no longer be removed there (12.5.2 / 12.6).",
      "非洲每名玩家 1 个影响标记的限制已解除；非洲的影响标记不能再移除（12.5.2 / 12.6）。"),
  },
  {
    key: "machineGuns",
    cardId: `${at}080`,
    live: (bag) => isTrue(bag.machineGuns),
    effect: (_G, locale) => bi(locale,
      "In land battles a non-rebel unit rolls a minimum of 3; an elite bonus used against a non-rebel army destroys the elite unit.",
      "陆战中非叛军单位骰点最低为 3；精英单位对非叛军使用战斗加值后自动消灭。"),
  },
  {
    key: "hydraulicRecoil",
    cardId: `${at}091`,
    live: (bag) => isTrue(bag.hydraulicRecoil),
    effect: (_G, locale) => bi(locale,
      "The asterisk and double-asterisk combat results apply, with the same elite-elimination clause as Machine Guns.",
      "战斗中的星号与双星号结果生效；精英单位的消灭条款与「机枪」相同。"),
  },
  {
    key: "nicholasII",
    cardId: `${at}093`,
    live: (bag) => isTrue(bag.nicholasII),
    effect: (_G, locale) => bi(locale,
      "God Save the Tsar grants Russia stability only on a roll of 3 or more.",
      "「天佑沙皇」只有掷出 3 或以上才给俄国稳定。"),
  },
  {
    key: "dreadnoughts",
    cardId: `${at}099`,
    live: (bag) => isTrue(bag.dreadnoughts),
    effect: (_G, locale) => bi(locale,
      "Powers may now build dreadnoughts; Ironclads (A061) is removed from the game.",
      "各强国现在可以建造无畏舰；「铁甲舰」(A061) 移出游戏。"),
  },
  {
    key: "suezCanal",
    cardId: `${at}055`,
    live: (bag) => isTrue(bag.suezCanal),
    effect: (G, locale) => {
      const base = bi(locale, "The Suez Canal is open.", "苏伊士运河已通航。");
      const blocked = G.persistent?.suezBlockedBy;
      if (typeof blocked !== "string" || blocked.length === 0) return base;
      return base + bi(locale,
        ` The canal is currently blocked by ${powerName(blocked, locale)}.`,
        ` 目前由${powerName(blocked, locale)}封锁。`);
    },
  },
  {
    key: "meiji",
    cardId: `${at}072`,
    live: (bag) => isTrue(bag.meiji),
    effect: (_G, locale) => bi(locale,
      "Japan is in play: diplomacy and ally markers may be placed there, and Empire of the Sun (A096) is playable.",
      "日本已入场：可在日本放置外交与联盟标记，「太阳帝国」(A096) 可打出。"),
  },
  {
    key: "dualMonarchy",
    cardId: `${at}047`,
    live: (bag) => isTrue(bag.dualMonarchy) || isTrue(bag.dualMonarchyPlayed),
    effect: (_G, locale) => bi(locale,
      "Hungarians hold full citizenship; Kaiserreich (AU-8) and Multicultural Empire (A048) are playable.",
      "匈牙利人拥有完整公民权；「德意志帝国」(AU-8) 与「多元帝国」(A048) 可以打出。"),
  },
  {
    key: "acw",
    cardId: `${at}032`,
    live: (bag) => isTrue(bag.acw) || isTrue(bag.csaIndependent) || typeof bag.csaColonialWinner === "string",
    effect: (G, locale) => {
      const independent = G.persistent?.csaIndependent === true;
      const lines = [
        independent
          ? bi(locale, "The Confederacy is independent; the US alliance chit stays off the track.",
            "南方邦联已独立；美国同盟片不再在轨道上。")
          : bi(locale, "The American Civil War is in effect: the US alliance chit is off the track and The United States cannot be played as an event.",
            "美国内战生效：美国同盟片不在轨道上，「美国」不能作为事件打出。"),
      ];
      const winner = G.persistent?.csaColonialWinner;
      if (typeof winner === "string" && winner.length > 0) {
        lines.push(bi(locale,
          `${powerName(winner, locale)} holds a permanent alliance with the CSA and +1 colonial key.`,
          `${powerName(winner, locale)}与南方邦联结为永久盟友，并获得 +1 殖民地关键区。`));
      }
      return lines.join(" ");
    },
  },
  {
    key: "egyptColonialHome",
    cardId: `${at}071`,
    live: (bag) => typeof bag.egyptColonialHome === "string",
    effect: (G, locale) => {
      const power = String(G.persistent?.egyptColonialHome ?? "");
      return power === ""
        ? bi(locale, "Egypt's spaces are colonial home spaces.", "埃及各空间已成为殖民地本土。")
        : bi(locale,
          `Egypt's spaces are colonial home spaces of ${powerName(power, locale)}.`,
          `埃及各空间已成为${powerName(power, locale)}的殖民地本土。`);
    },
  },
  {
    key: "russianAsiaReserve",
    cardId: `${at}081`,
    live: (bag) => isTrue(bag.russianAsiaReserve),
    effect: (_G, locale) => bi(locale,
      "In peacetime Russia may keep one reserve army in Asia without counting it against manpower.",
      "和平时期俄国可在亚洲保留 1 个预备军，不计入人力。"),
  },
  {
    key: "otTwoElite",
    cardId: `${at}106`,
    live: (bag) => isTrue(bag.otTwoElite) || isTrue(bag.otManpowerBonus),
    effect: (_G, locale) => bi(locale,
      "Ottoman manpower +1, and the Ottomans may hold two elite corps.",
      "奥斯曼人力 +1，并可拥有 2 个精英军。"),
  },
  {
    key: "navalLimitRaised",
    cardId: `${at}092`,
    live: (bag) => typeof bag.navalLimitRaised === "string",
    effect: (G, locale) => {
      const raised = powerList(G.persistent?.navalLimitRaised, locale);
      return raised === null
        ? bi(locale, "Naval limits raised to four squadrons and four dreadnoughts.",
          "海军上限提升至 4 个分舰队与 4 艘无畏舰。")
        : bi(locale,
          `Naval limits raised to four squadrons and four dreadnoughts for: ${raised}.`,
          `${raised}的海军上限提升至 4 个分舰队与 4 艘无畏舰。`);
    },
  },
];

/**
 * The permanent rules in force right now, in a stable printed order. Empty for
 * a fresh game before any permanent event resolves.
 */
export const inForceEvents = (G: ImperialElegyState, locale: IELocale): InForceEvent[] => {
  const bag: Record<string, unknown> = G.persistent ?? {};
  const out: InForceEvent[] = [];
  for (const spec of SPECS) {
    if (!spec.live(bag)) continue;
    const played = playedLine(G, spec.cardId);
    out.push({
      key: spec.key,
      cardId: spec.cardId,
      title: titleOf(spec.cardId, locale),
      effect: spec.effect(G, locale),
      provenance: played !== null ? "played" : seededByScenario(G, spec.key) ? "scenario" : "active",
      ...(played !== null ? {turn: played.turn, gwTurn: played.gwTurn, power: played.power} : {}),
    });
  }
  return out;
};

/** "Played by Germany on turn 4" / "Set up by the scenario" / "In force". */
export const provenanceLabel = (event: InForceEvent, locale: IELocale): string => {
  if (event.provenance === "played") {
    const who = event.power === undefined ? null : powerName(event.power, locale);
    if (event.gwTurn !== undefined) {
      return bi(locale,
        `Played by ${who ?? "a power"} in GW turn ${event.gwTurn}`,
        `由${who ?? "某强国"}在大战第 ${event.gwTurn} 回合打出`);
    }
    const turn = event.turn === undefined ? "" : event.turn;
    return who === null
      ? bi(locale, `Played on turn ${turn}`, `第 ${turn} 回合打出`)
      : bi(locale, `Played by ${who} on turn ${turn}`, `第 ${turn} 回合由${who}打出`);
  }
  if (event.provenance === "scenario") {
    return bi(locale, "Set up by the scenario", "剧本开局即生效");
  }
  return bi(locale, "In force", "已生效");
};
