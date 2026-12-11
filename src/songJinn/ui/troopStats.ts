import {ActiveEvents, Country, SongJinnGame, Troop} from "../constant/general";
import {
  getCityDefByTroop,
  getDefendCiyMelee,
  getDefendCityRangeStr,
  getGeneralCCMelee,
  getGeneralCCRange,
  getMeleeStr,
  getPolicy,
  getRangeStrength,
  getSiegeMeleeStr,
  getSiegeRangeStr,
  hasOpponentTroop,
  hasSupply,
  troopCanSiege,
  troopIsWeiKun,
  troopMelee,
  troopRange,
  troopSiegeMelee,
  troopSiegeRange,
} from "../util";

const policyText = (G: SongJinnGame, troop: Troop): string =>
  troop.g === Country.JINN ? "" : `+ (${getPolicy(G)})`;
const genCCRange = (G: SongJinnGame, troop: Troop): string => {
  const bonus = getGeneralCCRange(G, troop);
  return bonus === 0 ? "" : `+ ${bonus}`;
};
const genCCMelee = (G: SongJinnGame, troop: Troop): string => {
  const bonus = getGeneralCCMelee(G, troop);
  return bonus === 0 ? "" : `+ ${bonus}`;
};
const siegeText = (G: SongJinnGame, troop: Troop): string => {
  const defence = getCityDefByTroop(G, troop);
  return G.events.includes(ActiveEvents.LiuJiaShenBing) ? `+${defence}` : ` -${defence}`;
};
const defText = (G: SongJinnGame, troop: Troop): string => {
  const defence = getCityDefByTroop(G, troop);
  return G.events.includes(ActiveEvents.LiuJiaShenBing) ? `-${defence}` : ` +${defence}`;
};

export const fieldRangeText = (G: SongJinnGame, troop: Troop): string => {
  const fromUnits = troopRange(G, troop);
  const final = getRangeStrength(G, troop);
  return fromUnits === final ? `${final}` : `${fromUnits}${genCCRange(G, troop)}${policyText(G, troop)} = ${final}`;
};

export const fieldMeleeText = (G: SongJinnGame, troop: Troop): string => {
  const fromUnits = troopMelee(G, troop);
  const final = getMeleeStr(G, troop);
  return fromUnits === final ? `${final}` : `${fromUnits}${genCCMelee(G, troop)}${policyText(G, troop)} = ${final}`;
};

export const siegeRangeText = (G: SongJinnGame, troop: Troop): string =>
  `${troopSiegeRange(G, troop)}${genCCRange(G, troop)}${policyText(G, troop)}${siegeText(G, troop)} => ${getSiegeRangeStr(G, troop)}`;

export const siegeMeleeText = (G: SongJinnGame, troop: Troop): string =>
  `${troopSiegeMelee(G, troop)}${genCCMelee(G, troop)}${policyText(G, troop)}${siegeText(G, troop)} => ${getSiegeMeleeStr(G, troop)}`;

export const defendRangeText = (G: SongJinnGame, troop: Troop): string =>
  `${troopRange(G, troop)}${genCCRange(G, troop)}${defText(G, troop)} => ${getDefendCityRangeStr(G, troop)}`;

export const defendMeleeText = (G: SongJinnGame, troop: Troop): string =>
  `${troopMelee(G, troop)}${genCCMelee(G, troop)}${defText(G, troop)} => ${getDefendCiyMelee(G, troop)}`;

export const troopFlags = (G: SongJinnGame, troop: Troop): string[] => {
  const flags: string[] = [];
  const noSupply = G.events.includes(ActiveEvents.LueDuo) && troop.g === Country.JINN
    ? false
    : !hasSupply(G, troop);
  if (noSupply) flags.push("断补");
  if (hasOpponentTroop(G, troop)) flags.push("对峙");
  if (troopIsWeiKun(G, troop)) flags.push("被围困");
  if (troopCanSiege(G, troop)) flags.push("围城");
  return flags;
};
