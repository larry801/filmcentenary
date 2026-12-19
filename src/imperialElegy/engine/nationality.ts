/**
 * Imperial Elegy — core and minority nationalities.  The map prints a flag for every
 * space with a distinct nationality (rule 3.2.6); a nationality is *minority* only
 * relative to the power controlling the space ("Germans" in Berlin are core, "Poles"
 * in Russian Poland a minority).  Centralising that comparison keeps card handlers
 * from treating any printed flag as a minority.
 *
 * Everything here is pure: helpers read `SPACES` / `G.spaces`; the caller applies
 * the effects.
 */

import {ImperialElegyState, Power, PowerOrMinor, POWERS, SpaceId} from "../types";
import {SPACES, isNavalBox} from "../constant/spaces";
import {AU_NATIONALITIES} from "./characteristics";
import {isItalyUnified} from "./italyEntry";

/**
 * The nationalities each player power treats as its own people: flags that do *not*
 * make a space a minority target for it.  The UK is deliberately the British /
 * English / Scots core (Irish and Welsh are minorities for Nationalist Uprising);
 * AU counts Austrians and Hungarians (the Dual Monarchy), the other rule-33.4.1
 * nationalities staying minorities.
 */
export const CORE_NATIONALITIES: Record<Power, string[]> = {
  GE: ["Germans"],
  UK: ["British", "English", "Scots"],
  FR: ["French"],
  AU: ["Austrians", "Hungarians"],
  RU: ["Russians"],
  OT: ["Turks", "Arabs"],
};

const isPlayerPower = (value: unknown): value is Power =>
  typeof value === "string" && (POWERS as readonly string[]).includes(value);

const printedNationalities = (spaceId: SpaceId): readonly string[] =>
  SPACES[spaceId]?.nationalities ?? [];

/** Core nationalities of a player power (a copy, so callers cannot mutate the table). */
export const coreNationalitiesOf = (power: Power): string[] => [
  ...(CORE_NATIONALITIES[power] ?? []),
];

/** True when `nationality` is one of `power`'s core nationalities. */
export const isCoreNationality = (power: Power, nationality: string): boolean =>
  CORE_NATIONALITIES[power]?.includes(nationality) ?? false;

/**
 * Nationalities printed in `spaceId` that are not core to `controller`.  A minor, an
 * independent space (`null`) or an unknown controller has no core nationalities, so
 * every printed one is returned; no printed flag means an empty array.
 */
export const minorityNationalities = (
  spaceId: SpaceId,
  controller: PowerOrMinor | null | undefined,
): string[] => {
  const printed = printedNationalities(spaceId);
  if (!isPlayerPower(controller)) return [...printed];
  const core = CORE_NATIONALITIES[controller];
  return printed.filter((nationality) => !core.includes(nationality));
};

/** True when the space contains at least one minority nationality for the controller. */
export const isMinorityNationalitySpace = (
  spaceId: SpaceId,
  controller: PowerOrMinor | null | undefined,
): boolean => minorityNationalities(spaceId, controller).length > 0;

/**
 * 33.4.1 / 3.2.6: a nationality with full citizenship "is no longer considered a
 * minority nationality to the AU player", and cards do not affect an AU-controlled
 * space whose minority nationality has citizenship.  Protection needs every printed
 * minority to be an AU citizen; one remaining flag keeps it a minority space.
 */
export const auCitizenshipProtectsSpace = (G: ImperialElegyState, spaceId: SpaceId): boolean => {
  if (G.spaces[spaceId]?.control !== "AU") return false;
  const minorities = minorityNationalities(spaceId, "AU");
  if (minorities.length === 0) return false;
  return minorities.every((nationality) => G.powers.AU.citizenship.includes(nationality));
};

/**
 * Minority nationalities of `controller` after the AU full-citizenship exemption —
 * the list card targeting must use.  `minorityNationalities` stays controller-only.
 */
export const minorityNationalitiesFor = (
  G: ImperialElegyState,
  spaceId: SpaceId,
  controller: PowerOrMinor | null | undefined,
): string[] => {
  const minorities = minorityNationalities(spaceId, controller);
  if (controller !== "AU") return minorities;
  return minorities.filter((nationality) => !G.powers.AU.citizenship.includes(nationality));
};

/** Match the printed flags to existing non-player identities; other minorities
 * keep their printed nationality as the independent power's name. */
const MINORITY_POWER_NAMES: Readonly<Record<string, string>> = {
  Poles: "Poland", Irish: "Ireland", Serbians: "Serbia", Bosnians: "Bosnia",
  Bulgarians: "Bulgaria", Romanians: "Romania", Greeks: "Greece", Danes: "Denmark",
  Egyptians: "Egypt", Czechs: "Bohemia", Croats: "Croatia", Hungarians: "Hungary",
  Finns: "Finland", Scots: "Scotland", Welsh: "Wales", Armenians: "Armenia",
};

const NATIONALITY_LABELS_ZH: Readonly<Record<string, string>> = {
  Arabs: "阿拉伯", Armenians: "亚美尼亚", Austrians: "奥地利", Belarusians: "白俄罗斯",
  Bosnians: "波斯尼亚", British: "不列颠", Bulgarians: "保加利亚", Croats: "克罗地亚",
  Czechs: "捷克", Danes: "丹麦", Egyptians: "埃及", English: "英格兰",
  Estonians: "爱沙尼亚", Finns: "芬兰", French: "法兰西", Germans: "德意志",
  Greeks: "希腊", Hungarians: "匈牙利", Irish: "爱尔兰", Italians: "意大利",
  Latvians: "拉脱维亚", Lithuanians: "立陶宛", Macedonians: "马其顿",
  Palestinians: "巴勒斯坦", Poles: "波兰", Romanians: "罗马尼亚", Russians: "俄罗斯",
  Scots: "苏格兰", Serbians: "塞尔维亚", Slovaks: "斯洛伐克", Slovenes: "斯洛文尼亚",
  Syrians: "叙利亚", Turks: "土耳其", Ukrainians: "乌克兰", Welsh: "威尔士",
};

export const nationalityLabel = (nationality: string, locale: "en" | "zh_CN"): string =>
  locale === "zh_CN" ? NATIONALITY_LABELS_ZH[nationality] ?? nationality : nationality;

export const liberatedPowerFor = (space: SpaceId, nationality: string): string => {
  // German/Italian regional flags name the printed minor where one exists.
  const home = SPACES[space]?.minorHome;
  if (home && ["Germans", "Italians"].includes(nationality)) return home;
  return MINORITY_POWER_NAMES[nationality] ?? nationality;
};

/** v1.1 16.2.4: the explicit nationality choices available in an enemy space. */
export const liberationNationalities = (G: ImperialElegyState, space: SpaceId, target: Power): string[] =>
  minorityNationalitiesFor(G, space, target).filter((nationality) => {
    const minor = liberatedPowerFor(space, nationality);
    // 3.2.5.1: unification permanently removes the regional Italian/German minors.
    if (G.eliminatedMinors?.includes(minor)) return false;
    if (isItalyUnified(G) && ["Sardinia-Piedmont", "Two Sicilies", "Tuscany", "Papal States"].includes(minor)) return false;
    return true;
  });

/**
 * Spaces Nationalist Uprising may target: land spaces directly controlled by a player
 * power with a minority nationality of that controller.  Naval boxes are never
 * eligible; minor-power allies are excluded on purpose (the card requires a space
 * "controlled by a player").  AU spaces whose minorities all hold citizenship are
 * protected by 3.2.6 / 33.4.1.
 */
export const eligibleNationalistUprisingSpaces = (G: ImperialElegyState): SpaceId[] =>
  Object.values(SPACES)
    .filter((space) => {
      if (isNavalBox(space.id)) return false;
      const state = G.spaces[space.id];
      if (!state || !isPlayerPower(state.control)) return false;
      return minorityNationalitiesFor(G, space.id, state.control).length > 0;
    })
    .map((space) => space.id);

/**
 * Whether `spaceId` can support `nationality` for a power's citizenship achievements
 * (AU "Bind Them Together" and "A New Way Forward").  The space must print it, and it
 * must be naturalisable: a core nationality, or — for AU — one of rule 33.4.1's eight.
 * Control of the space is the caller's job.
 */
export const citizenshipMatchesSpace = (
  power: Power,
  nationality: string,
  spaceId: SpaceId,
): boolean => {
  if (!printedNationalities(spaceId).includes(nationality)) return false;
  if (isCoreNationality(power, nationality)) return true;
  return power === "AU" && (AU_NATIONALITIES as readonly string[]).includes(nationality);
};

/**
 * Unique AU citizenships backed by at least one AU-controlled space: an entry alone is
 * not enough (rule 33.4.1 / Bind Them Together and "A New Way Forward").
 */
export const matchedAuCitizenshipCount = (G: ImperialElegyState): number =>
  new Set(
    G.powers.AU.citizenship.filter((nationality) =>
      Object.values(SPACES).some(
        (space) =>
          G.spaces[space.id]?.control === "AU" &&
          citizenshipMatchesSpace("AU", nationality, space.id),
      ),
    ),
  ).size;

/** 33.4.1 — the AU persistent marker that latches "A New Way Forward" once. */
export const AU_NEW_WAY_FORWARD = "auNewWayForward";

/**
 * 33.4 "A New Way Forward": "+1 manpower when 4 nationalities have citizenship ...
 * AU gains this manpower during the end phase, this is a one time bonus."  The grant
 * latches at the first end phase seeing four matched citizenships and is kept even if
 * AU later loses a nationality or its space.
 */
export const grantAuNewWayForward = (G: ImperialElegyState): boolean => {
  if (G.persistent[AU_NEW_WAY_FORWARD] === "granted") return false;
  if (matchedAuCitizenshipCount(G) < 4) return false;
  G.persistent[AU_NEW_WAY_FORWARD] = "granted";
  return true;
};

/** True when the latched A New Way Forward bonus applies. */
export const auNewWayForwardGranted = (G: ImperialElegyState): boolean =>
  G.persistent[AU_NEW_WAY_FORWARD] === "granted";
