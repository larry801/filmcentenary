/**
 * Imperial Elegy — national characteristics: the single typed home for the
 * power-display rules. Every helper is a *pure decision function* that reads `G` and
 * returns what to apply; nothing here mutates state. `delta`/`drm` are amounts to add,
 * consumption comes back as a flag (`jihad.consume`, …), and `cardDrawModifier()`
 * replaces the India / City of Light / TSRR cases in `rules.cardsToDraw`.
 */

import {
  BattleState,
  ImperialElegyState,
  Power,
  PowerState,
  POWERS,
  RapidDeploymentGrant,
  SpaceId,
  Unit,
  UnitKind,
  WarState,
} from "../types";
import {POWER_DEFS, PowerDef} from "../constant/powers";
import {MINOR_POWER_HOMES} from "../constant/setup";
import {SPACES, TSRR_ROUTE, connectionBetween, isNavalBox, neighboursOf} from "../constant/spaces";
import {isMetternichTurn} from "./scenario";
import {hasOttomanArmyCounterFor, hasUkArmyCounterFor, nonPlayerHasCounterFor} from "./counters";
import {ottomanArmyVariantOf} from "./ottomanArmy";
import {isCwArmySpace, isIndianArmySpace} from "./ukArmy";
import {landDisplacementTarget, navalDisplacementTarget} from "./displacement";
import {
  ARAB_KEY_SPACES,
  EGYPTIAN_SPACES,
  PORT_NAVAL_LIMIT,
  allied,
  armyEndProblem,
  friendlySpace,
  hasLoc,
  hostileOwner,
  isArmyKind,
  minorHasLoc,
  isHomeSpace,
  isTerritorialKeyForPower,
  isPower,
  industrializationModifier,
  landStackingLimit,
  landUnitsIn,
  minorController,
  movementEndProblem,
  navalUnitsIn,
  ownsKey,
  unitsIn,
} from "./rules";

// ---- Shared definitions ----

/** The eight nationalities AU may grant rights / full citizenship (33.4.1). */
export const AU_NATIONALITIES = [
  "Italians",
  "Czechs",
  "Hungarians",
  "Serbians",
  "Poles",
  "Romanians",
  "Slovaks",
  "Croats",
] as const;

export type AuNationality = (typeof AU_NATIONALITIES)[number];

/** The Dual Monarchy card (A Compromise Needed, 33.4). */
export const DUAL_MONARCHY_CARD = "IE-A047";

/**
 * A85 Hungarian Obstinacy: "Austria-Hungary cannot grant citizenship or rights for
 * the rest of the turn." The card writes the single public `G.flags` slot
 * (`scope: "global"` in `cards.data.ts`), so every reader must use this helper
 * rather than a per-power bag; cleared by `clearTurnDurationFlags`.
 */
export const auCitizenshipBlocked = (G: ImperialElegyState): boolean =>
  G.flags.auNoCitizenship === true;

const DEFAULT_MINIMUM_DRAW = 3;

const clampStability = (value: number): number => Math.max(0, Math.min(6, value));

const isRuHomeSpace = (G: ImperialElegyState, space: SpaceId): boolean =>
  SPACES[space]?.home === "RU" || G.spaces[space]?.homeOverride === "RU";

const isOtHomeSpace = (G: ImperialElegyState, space: SpaceId): boolean =>
  SPACES[space]?.home === "OT" || G.spaces[space]?.homeOverride === "OT";

const isArabKey = (space: SpaceId): boolean =>
  ARAB_KEY_SPACES.has(space) || space === "egypt" || EGYPTIAN_SPACES.has(space);

/**
 * The army type a build in `space` implies for the Ottomans (33.6): Arab armies
 * from Arab/Egyptian keys, Turkish from the rest; used by `moves.recruit` so the
 * existing build buttons pick the right manpower pool without a UI toggle.
 */
export const ottomanArmyTypeFor = (space: SpaceId): OttomanArmyType =>
  isArabKey(space) || spaceNationalities(space).some((n) => ["Arab", "Arabs", "Egyptian", "Egyptians"].includes(n))
    ? "arab"
    : "turkish";

const spaceNationalities = (space: SpaceId): readonly string[] =>
  SPACES[space]?.nationalities ?? [];

const unitsOf = (G: ImperialElegyState, ids: SpaceId[] | string[]): Unit[] =>
  ids.map((id) => G.units[id]).filter((u): u is Unit => u !== undefined);

const hasUnitFlag = (units: Unit[], flag: string): boolean =>
  units.some((u) => Boolean(u.flags?.[flag]));

const isStandingArmy = (u: Unit): boolean => u.kind === "army";

// ---- 33.4 / 33.3 / 33.5 — stability loss ----

export type StabilityCause = "keyLoss" | "battle" | "war" | "card" | "other";

export interface StabilityLossContext {
  /** Why stability is being lost; Scorched Earth only triggers on a key loss. */
  cause?: StabilityCause;
  /** Override `G.gw?.active` (useful for unit tests and for hypothetical losses). */
  gw?: boolean;
  space?: SpaceId;
  /** Pre-rolled d6 for AU's Unstable Situation.  Omit to leave the outcome pending. */
  dieRoll?: number;
  /** FR loses a war: Second Empire becomes Third Republic. */
  lostWar?: boolean;
}

export interface ScorchedEarthDecision {
  /** Scorched Earth is still unused and the GW is active. */
  available: boolean;
  applies: boolean;
  /** Caller must set `RU.scorchedEarth = false` when true. */
  consumes: boolean;
  keyLoss: boolean;
}

export interface UnstableSituationDecision {
  /** The roll applies: AU, actual stability loss, and not during the GW. */
  applies: boolean;
  rights: number;
  dieRoll: number | null;
  /** die roll + 1 per nationality with rights; null while awaiting a roll. */
  total: number | null;
  passes: boolean | null;
  effect: "none" | "discardCardOrMinusOneMarker" | "pending";
  reason: string | null;
}

export interface GovernmentTransition {
  from: PowerState["government"] | undefined;
  to: PowerState["government"] | undefined;
  changed: boolean;
  reason: "stability" | "lostWar" | null;
}

export interface StabilityLossResult {
  power: Power;
  requestedDelta: number;
  /** The delta that should actually be applied (after prevention/clamping). */
  delta: number;
  stabilityBefore: number;
  stabilityAfter: number;
  prevented: boolean;
  scorchedEarth: ScorchedEarthDecision;
  unstableSituation: UnstableSituationDecision;
  government: GovernmentTransition;
  reasons: string[];
}

/**
 * Resolve a stability change against the characteristics: RU Scorched Earth (33.5),
 * AU Unstable Situation (33.4, roll 6+ after rights DRMs), FR Second Empire ->
 * Third Republic (33.3, at stability 1 or after a lost war).
 *
 * Only the FR switch prints a Great War exemption ("This switch cannot happen
 * during the GW"). The AU display's Unstable Situation paragraph prints no such
 * clause — unlike 33.3 — so it keeps rolling through the war.
 */
export const stabilityLoss = (
  G: ImperialElegyState,
  power: Power,
  requestedDelta: number,
  ctx: StabilityLossContext = {},
): StabilityLossResult => {
  const p = G.powers[power];
  const gw = ctx.gw ?? Boolean(G.gw?.active);
  const keyLoss = ctx.cause === "keyLoss";
  const reasons: string[] = [];

  let delta = requestedDelta;

  // RU Scorched Earth (33.5).
  const scorchedAvailable = power === "RU" && gw && p.scorchedEarth === true;
  const scorchedApplies = scorchedAvailable && keyLoss && delta < 0;
  if (scorchedApplies) {
    delta = 0;
    reasons.push("scorchedEarth");
  }
  const scorchedEarth: ScorchedEarthDecision = {
    available: scorchedAvailable,
    applies: scorchedApplies,
    consumes: scorchedApplies,
    keyLoss,
  };

  // Clamp exactly like changeStability so Unstable Situation sees a real drop.
  const stabilityBefore = p.stability;
  const stabilityAfter = clampStability(stabilityBefore + delta);
  const appliedDelta = stabilityAfter - stabilityBefore;
  const prevented = appliedDelta > requestedDelta;

  // AU Unstable Situation (33.4): only on a real stability loss. The printed
  // paragraph carries no GW exemption (the one on the FR display is 33.3's
  // government switch), so the roll keeps applying during the Great War.
  const unstableApplies = power === "AU" && appliedDelta < 0;
  // 33.4.1: a citizen "retains the benefits of having rights". The +1 per rights
  // nationality stays; full citizenship only removes minority targeting/exemptions.
  const rights = p.rights.length;
  const dieRoll = typeof ctx.dieRoll === "number" ? ctx.dieRoll : null;
  const total = dieRoll === null ? null : dieRoll + rights;
  const passes = total === null ? null : total >= 6;
  const unstableSituation: UnstableSituationDecision = {
    applies: unstableApplies,
    rights,
    dieRoll,
    total,
    passes,
    effect: !unstableApplies
      ? "none"
      : passes === null
        ? "pending"
        : passes
          ? "none"
          : "discardCardOrMinusOneMarker",
    reason: !unstableApplies
      ? appliedDelta >= 0
        ? "no actual stability loss"
        : "not Austria-Hungary"
      : null,
  };
  if (unstableApplies) reasons.push("unstableSituation");

  // FR government switch (33.3): stability reaches 1, or FR loses a war.
  // A stability *gain* never triggers the republic.
  const transitionReason: GovernmentTransition["reason"] =
    power === "FR" && p.government === "secondEmpire" && !gw
      ? ctx.lostWar
        ? "lostWar"
        : requestedDelta < 0 && stabilityAfter <= 1
          ? "stability"
          : null
      : null;
  const government: GovernmentTransition = {
    from: p.government,
    to: transitionReason === null ? p.government : "thirdRepublic",
    changed: transitionReason !== null,
    reason: transitionReason,
  };
  if (government.changed) reasons.push("frThirdRepublic");

  return {
    power,
    requestedDelta,
    delta: appliedDelta,
    stabilityBefore,
    stabilityAfter,
    prevented,
    scorchedEarth,
    unstableSituation,
    government,
    reasons,
  };
};

// ---- 10.2 / 33.2 / 33.3 / 33.5 — card draw and card economy ----

export type CardDrawSourceId =
  | "tsaristRepression"
  | "indiaStable"
  | "indiaUnstable"
  | "cityOfLight"
  | "tsrr"
  | "britishBanking"
  | "colonialKeys";

export interface CardDrawSource {
  id: CardDrawSourceId;
  delta: number;
  note: string;
}

export interface CardDrawModifier {
  power: Power;
  /** Additional cards on the base draw; replaces the UK/FR/RU cases in `rules.cardsToDraw`. */
  delta: number;
  sources: CardDrawSource[];
  tsaristRepression: {
    activeAtStability5: boolean;
    /** Stability 6: the printed card is already in the table. */
    atStability6: boolean;
    printedBonus: number;
    /** Always 0: the RU stability table already contains this card. */
    netAdditional: number;
    nonCumulative: true;
  };
  india: {
    controlled: boolean;
    stable: boolean;
    /** Cards contributed by the India marker: +1 stable/controlled, 0 otherwise. */
    delta: number;
      relativeToStable: number;
  };
  cityOfLight: {points: number; threshold: number; delta: number};
  tsrr: {completed: boolean; delta: number};
  banking: {
    saveLimit: number;
    passLimit: number;
    minimumDraw: number;
    note: string;
  };
}

/**
 * Card-draw modifiers: the three numeric sources (India stable, City of Light >= 4,
 * completed TSRR) are additive; Tsarist Repression adds no delta (already in RU's
 * stability 5 row).
 */
export const cardDrawModifier = (G: ImperialElegyState, power: Power): CardDrawModifier => {
  const p = G.powers[power];
  const sources: CardDrawSource[] = [];
  let delta = 0;

  const controlsIndia = G.spaces.india?.control === "UK";
  const indiaStable = controlsIndia && p.indiaStable !== false;
  const indiaDelta = indiaStable ? 1 : 0;
  if (power === "UK") {
    delta += indiaDelta;
    sources.push({
      id: indiaStable ? "indiaStable" : "indiaUnstable",
      delta: indiaDelta,
      note: indiaStable
        ? "India stable and controlled: +1 card"
        : "India unstable/not controlled: no +1 card (one fewer than stable)",
    });
  }

  const cityPoints = p.cityOfLight ?? 0;
  const cityDelta = power === "FR" && cityPoints >= 4 ? 1 : 0;
  if (power === "FR") {
    delta += cityDelta;
    if (cityDelta > 0) {
      sources.push({id: "cityOfLight", delta: 1, note: `City of Light ${cityPoints} >= 4: +1 card`});
    }
  }

  const tsrrDelta = power === "RU" && p.tsrr === true ? 1 : 0;
  if (power === "RU") {
    delta += tsrrDelta;
    if (tsrrDelta > 0) sources.push({id: "tsrr", delta: 1, note: "Trans-Siberian Railroad complete: +1 card"});
  }

  const tsaristAt5 = power === "RU" && p.stability === 5;
  const tsaristAt6 = power === "RU" && p.stability === 6;
  if (tsaristAt5) {
    sources.push({
      id: "tsaristRepression",
      delta: 0,
      note: "Tsarist Repression: +1 card already encoded in the RU stability table at 5 (non-cumulative with 6)",
    });
  }

  const isUK = power === "UK";
  const banking = {
    saveLimit: isUK ? 2 : 1,
    passLimit: isUK ? 2 : 1,
    minimumDraw: DEFAULT_MINIMUM_DRAW,
    note: isUK
      ? "British Banking: pass with two cards and save two cards"
      : "Standard hand limits",
  };
  if (isUK) {
    sources.push({id: "britishBanking", delta: 0, note: banking.note});
  }

  // Printed Colonial Keys track rewards (player displays): GE 4+ and FR 4+ each
  // print +1 card; UK 14+ prints +1 card. The other powers have no card reward.
  const colonialThreshold =
    power === "GE" || power === "FR" ? 4 : power === "UK" ? 14 : Number.POSITIVE_INFINITY;
  const colonialCardDelta = p.colonialKeys >= colonialThreshold ? 1 : 0;
  if (colonialCardDelta > 0) {
    delta += colonialCardDelta;
    sources.push({
      id: "colonialKeys",
      delta: colonialCardDelta,
      note: `Colonial Keys ${p.colonialKeys} >= ${colonialThreshold}: +1 card`,
    });
  }

  return {
    power,
    delta,
    sources,
    tsaristRepression: {
      activeAtStability5: tsaristAt5,
      atStability6: tsaristAt6,
      printedBonus: tsaristAt5 ? 1 : 0,
      netAdditional: 0,
      nonCumulative: true,
    },
    india: {
      controlled: controlsIndia,
      stable: indiaStable,
      delta: power === "UK" ? indiaDelta : 0,
      relativeToStable: indiaStable ? 0 : -1,
    },
    cityOfLight: {points: cityPoints, threshold: 4, delta: cityDelta},
    tsrr: {completed: power === "RU" && p.tsrr === true, delta: tsrrDelta},
    banking,
  };
};

// ---- 18.2 / 33.2 / 33.3 / 33.5 / 33.6 — land battles ----

export type BattleSide = "attacker" | "defender";

export interface LandBattleSource {
  id:
    | "britishFirstArmy"
    | "indianArmy"
    | "bewegungskrieg"
    | "prussianMilitaryTradition"
    | "dreyfusAffair"
    | "endlessSpace"
    | "jihad";
  drm: number;
  side: BattleSide | null;
  origin: "national" | "event";
  note: string;
}

export interface EndlessSpaceDecision {
  /** Any battle/support space is a Russian home space. */
  halvesSupport: boolean;
  russianHomeSpaces: SpaceId[];
  note: string;
}

export interface JihadDecision {
  markers: number;
  available: boolean;
  /** Jihad gives the *opponent* -1; this power's own DRM does not change. */
  opponentDrm: number;
  /** Caller must decrement `OT.jihad` when true. */
  consume: boolean;
  qualifyingSpaces: SpaceId[];
  note: string;
}

export interface LandBattleModifier {
  power: Power;
  side: BattleSide | null;
  /** Net DRM for this power in this battle. */
  drm: number;
  sources: LandBattleSource[];
  endlessSpace: EndlessSpaceDecision;
  jihad: JihadDecision;
  /** GE wins initiative ties (Bewegungskrieg). */
  initiativeTieBreak: boolean;
  notes: string[];
}

const conflictSide = (power: Power, battle: BattleState): BattleSide | null => {
  if (battle.attacker === power) return "attacker";
  if (battle.defender === power) return "defender";
  return null;
};

const sideUnits = (G: ImperialElegyState, battle: BattleState, side: BattleSide): Unit[] =>
  unitsOf(G, side === "attacker" ? battle.mainAttack : battle.mainDefense);

const jihadQualifies = (G: ImperialElegyState, space: SpaceId): boolean =>
  isOtHomeSpace(G, space) ||
  // "a Caucasus space" is the flashpoint region, parallel to the Great Game clause
  // in the same sentence, so the Russian-side Caucasus members qualify too.
  SPACES[space]?.flashpoints?.includes("caucasus") === true ||
  SPACES[space]?.flashpoints?.includes("greatGame") === true;

/** RU Endless Space support check, usable before support is recorded. */
export const endlessSpaceSupport = (
  G: ImperialElegyState,
  spaces: SpaceId[],
): EndlessSpaceDecision => {
  const russianHomeSpaces = [...new Set(spaces.filter((s) => isRuHomeSpace(G, s)))];
  const halvesSupport = russianHomeSpaces.length > 0;
  return {
    halvesSupport,
    russianHomeSpaces,
    note: halvesSupport
      ? "Endless Space: supporting armies into or from a Russian home space contribute half FP"
      : "No Russian home space involved",
  };
};

/**
 * Land-battle DRMs: UK 1st Army +1 / Indian armies -1 while India is unstable;
 * FR's Dreyfus Affair (A98) -1 (`flags.frLandDrm`); GE Bewegungskrieg's tie-break
 * and Prussian Military Tradition (`flags.landDrm`, attacker, outside GW); RU
 * Endless Space halves support; OT Jihad gives the opponent -1.
 *
 * The Zouaves'/elite colonial EF's printed +1 is *optional* ("may provide a +1
 * modifier to land battles", 5.1.6), so it is not intrinsic: `engine/eliteBonus.ts`
 * models the commitment and auto-destruction, and `combat.ts` adds its DRM when
 * the owner commits. Adding it here as well would double-count it.
 */
export const landBattleModifier = (
  G: ImperialElegyState,
  power: Power,
  battle: BattleState,
): LandBattleModifier => {
  const p = G.powers[power];
  const side = conflictSide(power, battle);
  const sources: LandBattleSource[] = [];
  const notes: string[] = [];
  let drm = 0;

  if (side !== null) {
    const units = sideUnits(G, battle, side);

    if (power === "UK") {
      // 33.2: "Prior to the GW, the British 1st Army has an innate +1 DRM" —
      // the bonus ends when the Great War begins.
      if (!G.gw?.active && hasUnitFlag(units, "firstArmy")) {
        drm += 1;
        sources.push({
          id: "britishFirstArmy",
          drm: 1,
          side,
          origin: "national",
          note: "British 1st Army: innate +1 DRM in the main force (pre-GW only)",
        });
      }
      if (p.indiaStable === false && hasUnitFlag(units, "indian")) {
        drm -= 1;
        sources.push({
          id: "indianArmy",
          drm: -1,
          side,
          origin: "national",
          note: "India unstable: Indian armies in the main force suffer -1 DRM",
        });
      }
    }

    // A98 Dreyfus Affair: -1 on every French land battle this turn, either side, "no
    // effect during the Great War"; cleared at the turn boundary.
    if (power === "FR" && !G.gw?.active) {
      const eventDrm = Number(p.flags.frLandDrm ?? 0);
      if (eventDrm !== 0) {
        drm += eventDrm;
        sources.push({
          id: "dreyfusAffair",
          drm: eventDrm,
          side,
          origin: "event",
          note: "Dreyfus Affair: -1 land battle DRM for the rest of the turn",
        });
      }
    }

    if (power === "GE") {
      sources.push({
        id: "bewegungskrieg",
        drm: 0,
        side,
        origin: "national",
        note: "Bewegungskrieg wins initiative ties; no intrinsic land-battle DRM",
      });
      const eventDrm = Number(p.flags.landDrm ?? 0);
      if (eventDrm !== 0 && side === "attacker" && !G.gw?.active) {
        drm += eventDrm;
        sources.push({
          id: "prussianMilitaryTradition",
          drm: eventDrm,
          side,
          origin: "event",
          note: "Prussian Military Tradition event: attacker-only +1 (not during the GW)",
        });
      }
    }
  }

  // RU Endless Space (33.5) halves support FP into (`to`) or from (`from`) a Russian
  // home space, not the main-force DRM; an army merely standing there is unaffected.
  const endlessSpace = endlessSpaceSupport(G, [battle.from, battle.to]);
  if (endlessSpace.halvesSupport) {
    sources.push({
      id: "endlessSpace",
      drm: 0,
      side,
      origin: "national",
      note: endlessSpace.note,
    });
  }

  // OT Jihad (33.6). The marker modifies "a battle in an OT home space, a Caucasus
  // space, or a Great Game space" — the battle space, which is `to` (`from === to`
  // in a same-space trench battle). Merely attacking out of such a space does not
  // qualify.
  const markers = p.jihad ?? 0;
  const qualifyingSpaces = jihadQualifies(G, battle.to) ? [battle.to] : [];
  const jihadAvailable = power === "OT" && markers > 0 && qualifyingSpaces.length > 0;
  const jihad: JihadDecision = {
    markers,
    available: jihadAvailable,
    opponentDrm: jihadAvailable ? -1 : 0,
    consume: jihadAvailable,
    qualifyingSpaces,
    note: jihadAvailable
      ? "Jihad available: discard one marker to give the opponent -1 in this battle"
      : power === "OT"
        ? "No Jihad marker or battle is not in an OT home / Caucasus / Great Game space"
        : "Only the Ottoman player uses Jihad markers",
  };
  if (jihadAvailable) {
    sources.push({
      id: "jihad",
      drm: 0,
      side,
      origin: "national",
      note: jihad.note,
    });
  }

  if (sources.length === 0 && side !== null) {
    notes.push("No national-characteristic land-battle modifier applies");
  }

  return {
    power,
    side,
    drm,
    sources,
    endlessSpace,
    jihad,
    initiativeTieBreak: power === "GE",
    notes,
  };
};

// ---- 7.3 / 12.2 / 33.2 / 33.5 / 33.6 — recruitment limits ----

export type RecruitKind = "army" | "reserveArmy" | "eliteCorps";
export type OttomanArmyType = "turkish" | "arab";

export interface BritishRecruitment {
  preGw: boolean;
  britishArmyLimit: number | null;
  currentBritishArmies: number;
  canBuildAnotherBritishArmy: boolean;
  indianArmyLimit: number;
  currentIndianArmies: number;
  /** 33.2.1: colonial-manpower ceiling shared with the Indian Army. */
  cwArmyLimit: number;
  currentCwArmies: number;
  /** True during the Great War, the only window a CW army may be built in. */
  cwArmyAvailable: boolean;
}

/** 33.2.1's CW build spaces live in `ukArmy.ts`; re-exported for existing callers. */
export {CW_ARMY_SPACES, isCwArmySpace} from "./ukArmy";

export interface OttomanRecruitment {
  separateManpower: true;
  turkishManpower: number;
  arabManpower: number;
  arabKeySpaces: SpaceId[];
  turkishRule: "keysWithoutMinorityNationality";
  arabRule: "arabNationalityKeysOnly";
  localAutonomy: {
    arabKeysOnly: true;
    tunisiaTripoliRequireLandLoc: true;
  };
}

export interface RecruitmentLimits {
  power: Power;
  /** Standing-army ceiling from the manpower track. */
  armyLimit: number;
  currentArmies: number;
  armyRemaining: number;
  reserveAllowed: boolean;
  reserveLimit: number;
  currentReserves: number;
  reserveRemaining: number;
  reserveFormula: PowerDef["reserveFormula"];
  british: BritishRecruitment | null;
  ottoman: OttomanRecruitment | null;
  reasons: string[];
}

const reserveLimitFor = (G: ImperialElegyState, power: Power): number => {
  const p = G.powers[power];
  const formula = POWER_DEFS[power].reserveFormula;
  if (formula === "none") return 0;
  const lower = Math.min(p.manpower, p.industry);
  // A110 Extreme Militarism: +1 reserve box limit until the end of the game.
  // Matches `economy.ts#reserveAllowance`, which the recruit move reads.
  const bonus = Number(p.flags.reserveLimitBonus ?? 0);
  const extra = Number.isFinite(bonus) ? bonus : 0;
  return Math.max(0, (formula === "manpowerPlusOne" ? lower + 1 : lower) + extra);
};

const currentStandingArmies = (G: ImperialElegyState, power: Power): number =>
  Object.values(G.units).filter(
    (u) => u.owner === power && isStandingArmy(u) && u.space !== null && u.space !== undefined,
  ).length;

const currentBritishArmies = (G: ImperialElegyState): number =>
  Object.values(G.units).filter(
    (u) => u.owner === "UK" && isStandingArmy(u) && !u.flags?.indian && !u.flags?.cw,
  ).length;

const currentIndianArmies = (G: ImperialElegyState): number =>
  Object.values(G.units).filter((u) => u.owner === "UK" && Boolean(u.flags?.indian)).length;

/** 33.2.1: CW (Commonwealth) armies are UK armies flagged `cw`. */
const currentCwArmies = (G: ImperialElegyState): number =>
  Object.values(G.units).filter((u) => u.owner === "UK" && Boolean(u.flags?.cw)).length;

/** 33.2.1: Indian and CW armies share the colonial-manpower ceiling. */
const currentColonialArmies = (G: ImperialElegyState): number =>
  currentIndianArmies(G) + currentCwArmies(G);

const currentOttomanArmies = (G: ImperialElegyState, type: OttomanArmyType): number =>
  Object.values(G.units).filter(
    (u) => isStandingArmy(u) && ottomanArmyVariantOf(u) === type,
  ).length;

const currentArmiesFor = (G: ImperialElegyState, power: Power): number => {
  if (power === "UK") return currentBritishArmies(G);
  if (power === "OT") return currentOttomanArmies(G, "turkish");
  return currentStandingArmies(G, power);
};

/**
 * Recruitment ceilings: UK Professional Army, RU Russian Steamroller (lower of
 * manpower/industry, +1), the base reserve rule, OT separate Turkish/Arab manpower.
 */
export const recruitmentLimits = (G: ImperialElegyState, power: Power): RecruitmentLimits => {
  const p = G.powers[power];
  const reasons: string[] = [];
  const reserveAllowed = POWER_DEFS[power].reserveFormula !== "none";
  const reserveLimit = reserveLimitFor(G, power);
  const currentReserves = p.reserves.length;
  const currentArmies = currentArmiesFor(G, power);

  let british: BritishRecruitment | null = null;
  let armyLimit = p.manpower;
  if (power === "UK") {
    const preGw = G.gw === null || !G.gw.active;
    const britishLimit = preGw ? 1 : null;
    const britishArmies = currentBritishArmies(G);
    british = {
      preGw,
      britishArmyLimit: britishLimit,
      currentBritishArmies: britishArmies,
      canBuildAnotherBritishArmy: britishLimit === null || britishArmies < britishLimit,
      indianArmyLimit: indianArmyCap(G),
      currentIndianArmies: currentIndianArmies(G),
      cwArmyLimit: Math.max(0, p.secondaryManpower ?? 0),
      currentCwArmies: currentCwArmies(G),
      cwArmyAvailable: G.gw !== null && G.gw.active === true,
    };
    armyLimit = preGw ? 1 : p.manpower;
    reasons.push(
      preGw
        ? "Professional Army: no reserves and only the 1st British Army before the GW"
        : "Professional Army: no reserve armies; during the GW British armies are built by draft",
    );
  } else if (power === "RU") {
    reasons.push("Russian Steamroller: reserve limit is the lower of manpower or industry, +1");
  } else if (reserveAllowed) {
    reasons.push("Reserve limit is the lower of manpower or industry");
  }

  let ottoman: OttomanRecruitment | null = null;
  if (power === "OT") {
    const arabKeySpaces = [...new Set([...ARAB_KEY_SPACES, "egypt"])];
    ottoman = {
      separateManpower: true,
      turkishManpower: p.manpower,
      arabManpower: p.secondaryManpower ?? 0,
      arabKeySpaces,
      turkishRule: "keysWithoutMinorityNationality",
      arabRule: "arabNationalityKeysOnly",
      localAutonomy: {arabKeysOnly: true, tunisiaTripoliRequireLandLoc: true},
    };
    reasons.push("Ottoman Manpower: Turkish and Arab manpower are tracked separately");
    reasons.push("Local Autonomy: Arab/Egyptian keys count as Arab keys; Tunisia/Tripoli need a land LoC");
  }

  return {
    power,
    armyLimit,
    currentArmies,
    armyRemaining: Math.max(0, armyLimit - currentArmies),
    reserveAllowed,
    reserveLimit,
    currentReserves,
    reserveRemaining: Math.max(0, reserveLimit - currentReserves),
    reserveFormula: POWER_DEFS[power].reserveFormula,
    british,
    ottoman,
    reasons,
  };
};

/**
 * Errata 33.6: "OT is limited to building one EC until the play of the Young Turks"
 * (A106 then allows 2); every other power is limited only by the 4.2 counter chart,
 * so `null` means the pool applies. Shared by `recruit` and the 27.5.3 GW draft.
 */
export const eliteCorpsCap = (G: ImperialElegyState, power: Power): number | null =>
  power === "OT" ? (G.persistent.otTwoElite === true ? 2 : 1) : null;

export interface RecruitDecision {
  power: Power;
  space: SpaceId | null;
  kind: RecruitKind;
  allowed: boolean;
  reasons: string[];
}

export interface RecruitContext {
  /** OT only: Turkish or Arab (defaults to Turkish). */
  ottoman?: OttomanArmyType;
  /** UK only: an Indian army (colonial manpower) rather than a British one. */
  indian?: boolean;
  /** UK only, 33.2.1: the CW army (colonial manpower, GW only, ANZ/Canada). */
  cw?: boolean;
}

/** The standing-army family a build in `space` pays for (12.2 / 33.2 / 33.6). */
export interface ArmyFamily {
  cw: boolean;
  indian: boolean;
  ottoman: OttomanArmyType | null;
}

/**
 * UK families never flip each other's counters and a Turkish step never flips an
 * Arab one, so the move, `canRecruitIn` and the panel must derive the family once.
 */
export const armyFamilyFor = (
  power: Power,
  space: SpaceId,
  ctx: RecruitContext = {},
): ArmyFamily => {
  const cw = power === "UK" && ctx.cw === true;
  const indian = power === "UK" && !cw && (ctx.indian ?? isIndianArmySpace(space));
  const ottoman = power === "OT" ? (ctx.ottoman ?? ottomanArmyTypeFor(space)) : null;
  return {cw, indian, ottoman};
};

/**
 * 12.2: the reduced counters a step would flip in `space` — same owner, same
 * nationality family. One list for `recruit`'s in-place flip and the panel's
 * per-unit refill button, so the two cannot pick different counters.
 */
export const refitCandidates = (
  G: ImperialElegyState,
  power: Power,
  space: SpaceId,
  ctx: RecruitContext = {},
): Unit[] => {
  const family = armyFamilyFor(power, space, ctx);
  return landUnitsIn(G, space).filter(
    (unit) =>
      unit.owner === power &&
      unit.kind === "army" &&
      unit.steps < 2 &&
      (unit.flags?.cw === true) === family.cw &&
      (unit.flags?.indian === true) === family.indian &&
      (unit.flags?.arab === true) === (family.ottoman === "arab"),
  );
};

/** Where/which, the companion to `recruitmentLimits`'s how-many. */
export const canRecruitIn = (
  G: ImperialElegyState,
  power: Power,
  space: SpaceId | null,
  kind: RecruitKind,
  ctx: RecruitContext = {},
): RecruitDecision => {
  const reasons: string[] = [];
  const limits = recruitmentLimits(G, power);

  // A83 Liberal Reforms: "no armies may be built this impulse." A build gate, so it
  // lives here — the move enforced it alone, so the Rule 34 bot re-sent a rejected
  // build forever. Elite corps are unaffected: the rule speaks about armies.
  if (kind !== "eliteCorps" && G.powers[power].flags.noBuildArmiesThisImpulse === true) {
    return {power, space, kind, allowed: false, reasons: ["Armies may not be built this impulse"]};
  }

  if (kind === "reserveArmy") {
    if (!limits.reserveAllowed) {
      return {power, space, kind, allowed: false, reasons: [`${power} may not build reserve armies`]};
    }
    if (limits.currentReserves >= limits.reserveLimit) {
      return {
        power,
        space,
        kind,
        allowed: false,
        reasons: [`Reserve limit ${limits.reserveLimit} reached`],
      };
    }
    return {power, space, kind, allowed: true, reasons: ["Reserve army available"]};
  }

  if (space === null) {
    return {power, space, kind, allowed: false, reasons: ["An army needs a space"]};
  }

  if (kind === "eliteCorps") {
    // Errata 33.6 / A106: only the Ottomans have a printed EC ceiling, and this helper
    // is what the Orders panel and the bot read.
    const cap = eliteCorpsCap(G, power);
    if (cap !== null && Object.values(G.units).filter((u) => u.owner === power && u.kind === "eliteCorps").length >= cap) {
      return {
        power,
        space,
        kind,
        allowed: false,
        reasons: [power === "OT" && G.persistent.otTwoElite !== true
          ? "The Ottomans may field one elite corps until The Young Turks (33.6)"
          : `The elite corps limit ${cap} is reached`],
      };
    }
    const army = Object.values(G.units).find(
      (u) =>
        u.space === space &&
        isArmyKind(u.kind) &&
        (u.owner === power || G.spaces[space].ally === power),
    );
    // 12.2: "Newly built ECs are placed with an army that has LoC."
    const supply = army !== undefined && hasLoc(G, power, space);
    return {
      power,
      space,
      kind,
      allowed: Boolean(army) && supply,
      reasons: army === undefined
        ? ["An elite corps needs a friendly army to attach to"]
        : supply
          ? ["Elite corps can attach to a friendly army with a LoC"]
          : ["That army has no line of communication"],
    };
  }

  if (!isHomeSpace(G, space, power)) reasons.push("Not a home space");
  if (!ownsKey(G, space, power)) reasons.push("Does not own the key");
  if (reasons.length > 0) return {power, space, kind, allowed: false, reasons};

  if (kind === "army") {
    // 5.5: a space may never hold more armies than its stacking limit. The gate lives
    // here so UI, bot and `recruit` agree (the move alone enforced it, deadlocking the
    // bot), but is *reported* last: a power-specific limit is the better reason. A
    // reduced same-nationality army still flips, and UK army families never flip each
    // other's counters.
    const {cw, indian, ottoman} = armyFamilyFor(power, space, ctx);
    // A reduced army of the same nationality adds no counter, so no ceiling may block
    // its flip — otherwise no starting reduced army could ever be refit.
    const upgrade = refitCandidates(G, power, space, ctx).length > 0;
    const armies = landUnitsIn(G, space).filter((unit) => isArmyKind(unit.kind)).length;
    const stacked = !upgrade && armies >= landStackingLimit(space);
    const reject = (reasons: string[]): RecruitDecision =>
      stacked
        ? {power, space, kind, allowed: false, reasons: [...reasons.filter((r) => r !== "Recruitment legal"), "Stacking limit reached"]}
        : {power, space, kind, allowed: false, reasons};
    if (power === "UK") {
      // 33.2.1 CW army: colonial manpower, GW only, ANZ/Canada only.
      if (cw) {
        if (limits.british?.cwArmyAvailable !== true) {
          return reject(["The CW army can only be built during the GW"]);
        }
        if (!isCwArmySpace(space)) {
          return reject(["The CW army must be built in Australia/New Zealand or Canada"]);
        }
        if (!upgrade) {
          const colonial = Math.max(0, G.powers.UK.secondaryManpower ?? 0);
          if (colonial <= 0) {
            return reject(["No colonial manpower available"]);
          }
          if (!G.gw?.active && currentColonialArmies(G) >= colonial) {
            return reject([`Colonial manpower limit ${colonial} reached for Indian and CW armies`]);
          }
          if (!hasUkArmyCounterFor(G, "cw")) {
            return reject(["No Commonwealth army counter remains"]);
          }
        }
        return stacked ? reject(["CW army within colonial manpower"]) : {power, space, kind, allowed: true, reasons: ["CW army within colonial manpower"]};
      }
      // 33.2: Indian armies draw on colonial manpower, never British manpower.
      if (indian === true) {
        if (!isIndianArmySpace(space)) {
          return reject(["Indian armies must be built in India or Bengal"]);
        }
        if (!upgrade) {
          const independent = G.powers.UK.indiaIndependent === true;
          // 33.2.2: after independence the UK keeps at most one Indian army;
          // if it has none, it may rebuild that one (Bengal is the only legal
          // home key, since India itself can no longer be controlled).
          if (independent && indianArmies(G).length >= INDIAN_ARMY_INDEPENDENCE_CAP) {
            return reject(["India is independent: the UK is limited to one Indian army"]);
          }
          const colonial = G.powers.UK.secondaryManpower ?? 0;
          if (colonial <= 0) {
            return reject(["No colonial manpower available"]);
          }
          // 27.6 / 33.2.1: manpower is the GW draft budget; it caps standing
          // Indian/CW armies only during peacetime.
          if (!independent && !G.gw?.active && currentColonialArmies(G) >= indianArmyCap(G)) {
            return reject([`Colonial manpower limit ${indianArmyCap(G)} reached for Indian and CW armies`]);
          }
          if (!hasUkArmyCounterFor(G, "indian")) {
            return reject(["No Indian army counter remains"]);
          }
        }
        return stacked ? reject(["Indian army within colonial manpower"]) : {power, space, kind, allowed: true, reasons: ["Indian army within colonial manpower"]};
      }
      // 12.2: a British army needs a home *territorial* key; the colonial home keys
      // (Canada, India, South Africa, …) accept only Indian or CW builds.
      if (!isTerritorialKeyForPower(G, space, "UK")) {
        return reject([`British armies must be built in a home territorial key`]);
      }
      if (!upgrade && limits.british?.preGw && !limits.british.canBuildAnotherBritishArmy) {
        return reject(["Professional Army: only the 1st British Army may be built before the GW"]);
      }
      if (!upgrade && !hasUkArmyCounterFor(G, "british")) {
        return reject(["No British army counter remains"]);
      }
    } else if (power === "OT") {
      const type = ctx.ottoman ?? ottomanArmyTypeFor(space);
      if (type === "arab") {
        if (
          !isArabKey(space) &&
          !spaceNationalities(space).some((n) => ["Arab", "Arabs", "Egyptian", "Egyptians"].includes(n))
        ) {
          return reject(["Arab armies may only be built in Arab/Egyptian keys"]);
        }
        if (!upgrade) {
          const arabManpower = G.powers.OT.secondaryManpower ?? 0;
          if (arabManpower <= 0) {
            return reject(["No Arab manpower available"]);
          }
          if (currentOttomanArmies(G, "arab") >= arabManpower) {
            return reject([`Arab manpower limit ${arabManpower} reached`]);
          }
          if (!hasOttomanArmyCounterFor(G, "arab")) {
            return reject(["No Arab army counter remains"]);
          }
        }
      } else {
        if (isArabKey(space)) {
          return reject(["Local Autonomy: Turkish armies may not be built in Arab/Egyptian keys"]);
        }
        const minority = spaceNationalities(space).some((n) => !["Turkish", "Turks"].includes(n));
        if (minority) {
          return reject(["Ottoman Manpower: Turkish armies need a key without a minority nationality"]);
        }
        if (!upgrade && currentOttomanArmies(G, "turkish") >= G.powers.OT.manpower) {
          return reject([`Turkish manpower limit ${G.powers.OT.manpower} reached`]);
        }
        if (!upgrade && !hasOttomanArmyCounterFor(G, "turkish")) {
          return reject(["No Turkish army counter remains"]);
        }
      }
    } else {
      // 12.2: standing armies are placed in a home *territorial* key (the UK
      // colonial/Indian/CW and Ottoman Turkish/Arab exceptions are handled above).
      if (!isTerritorialKeyForPower(G, space, power)) {
        return reject([`${power} standing armies must be built in a home territorial key`]);
      }
      if (!upgrade && limits.currentArmies >= limits.armyLimit) {
        return reject([`Manpower/army limit ${limits.armyLimit} reached`]);
      }
    }
    // Nothing else forbids the build, so the stacking cap is the only reason.
    if (stacked) return reject([]);
  }

  return {power, space, kind, allowed: true, reasons: ["Recruitment legal", ...limits.reasons]};
};

// ---- 12.2 / 12.4 (March 2026 errata) — building for an allied minor power ----

export type MinorBuildKind = "army" | "squadron" | "dreadnought" | "eliteCorps";

export interface MinorBuildDecision {
  power: Power | null;
  minor: string | null;
  kind: MinorBuildKind;
  space: SpaceId | null;
  allowed: boolean;
  cost: number;
  reasons: string[];
}

/** The printed 12.4 fleet chart, without a national discount. */
const minorFleetCost = (kind: "squadron" | "dreadnought"): number =>
  kind === "dreadnought" ? 3 : 2;

/**
 * 12.2 / 12.4 as amended by the March 2026 errata: a player may build for a minor ally
 * "in a home space of the respective minor power" (a port for fleets) — 12.8's
 * counter-mix benefit. Separate from `canRecruitIn`, which is keyed on a player
 * `Power`; the cost is the player chart, capped by the 4.2 non-player row.
 */
export const minorBuildDecision = (
  G: ImperialElegyState,
  power: Power | null,
  minor: string,
  kind: MinorBuildKind,
  space: SpaceId | null,
  steps: 1 | 2 = 1,
): MinorBuildDecision => {
  const reasons: string[] = [];
  // A reduced minor army flips for one CP; a new one is one or two steps (12.2).
  const reducedExisting = kind === "army" && space !== null
    ? landUnitsIn(G, space).find((unit) => unit.owner === minor && unit.kind === "minorArmy" && unit.steps < 2)
    : undefined;
  const cost = kind === "eliteCorps" ? 2 : kind === "army" ? (reducedExisting ? 1 : steps) : minorFleetCost(kind);
  const decision: MinorBuildDecision = {
    power, minor, kind, space, allowed: false, cost, reasons,
  };
  if (power === null) {
    reasons.push("No player controls this minor power");
    return decision;
  }
  // A16 Liberal Reforms: "The CP from this card cannot be used to build new armies."
  // The minor-ally path needs the same gate as `recruitmentLimits`.
  if (kind === "army" && G.powers[power].flags.noBuildArmiesThisImpulse === true) {
    reasons.push("Armies may not be built this impulse (Liberal Reforms)");
    return decision;
  }
  if (G.phase !== "action") {
    reasons.push("Recruitment and construction are action-phase actions (12.2/12.4)");
    return decision;
  }
  if (minorController(G, minor) !== power) {
    reasons.push("Only the player allied to this minor power may build its units (12.8)");
    return decision;
  }
  if (space === null) {
    reasons.push("A build needs a space");
    return decision;
  }
  const state = G.spaces[space];
  const def = SPACES[space];
  if (!state || !def || isNavalBox(space)) {
    reasons.push("That is not a land space on the map");
    return decision;
  }
  // 12.8: minor allies may field generic ECs, but "minor powers can only have 1 EC";
  // 12.2: a new EC goes with an army that has a LoC — the minor's or its controller's.
  if (kind === "eliteCorps") {
    const army = landUnitsIn(G, space).find(
      (unit) => isArmyKind(unit.kind) && (unit.owner === minor || unit.owner === power),
    );
    if (army === undefined) {
      reasons.push("An elite corps needs a friendly army to attach to");
    } else if (!minorHasLoc(G, minor, space)) {
      reasons.push("That army has no line of communication");
    }
    if (Object.values(G.units).some((unit) => unit.owner === minor && unit.kind === "eliteCorps")) {
      reasons.push(`${minor} can only have 1 EC (12.8)`);
    }
    decision.allowed = reasons.length === 0;
    return decision;
  }
  // 12.2 / 12.4: the build goes in a home space of the minor itself.
  if (def.minorHome !== minor && MINOR_POWER_HOMES[minor] !== space) {
    reasons.push(`The unit must be built in a home space of ${minor}`);
    return decision;
  }
  if (state.control !== minor && state.ally !== power) {
    reasons.push(`${minor} must control that home space`);
    return decision;
  }
  const poolKind = kind === "army" ? "army" : kind;
  if (!nonPlayerHasCounterFor(G, minor, poolKind)) {
    reasons.push(`${minor} has no ${kind} counter left (4.2)`);
    return decision;
  }
  if (kind === "army") {
    if (steps !== 1 && steps !== 2) {
      reasons.push("An army build is one or two steps");
      return decision;
    }
    // A reduced minor army flips in place; a new counter must respect stacking.
    if (!reducedExisting && armyEndProblem(G, space, 1) !== null) {
      reasons.push("Stacking limit reached");
      return decision;
    }
  } else {
    if ((def.ports?.length ?? 0) === 0) {
      reasons.push("Fleets need a home space with a port");
      return decision;
    }
    if (kind === "dreadnought" && G.persistent.dreadnoughts !== true) {
      reasons.push("Dreadnoughts must be enabled by the Dreadnought event");
      return decision;
    }
    if (navalUnitsIn(G, space).length >= PORT_NAVAL_LIMIT) {
      reasons.push("Port capacity reached");
      return decision;
    }
  }
  decision.allowed = reasons.length === 0;
  return decision;
};

/** Every minor power whose units `power` may build (its 12.8 allies). */
export const buildableMinorAllies = (G: ImperialElegyState, power: Power): string[] => {
  const minors = new Set<string>(Object.keys(MINOR_POWER_HOMES));
  for (const state of Object.values(G.spaces)) {
    if (state.ally === power && state.control !== null && !isPower(state.control)) {
      minors.add(String(state.control));
    }
  }
  return [...minors].filter((minor) => minor !== "IT" && minor !== "US" && minorController(G, minor) === power).sort();
};

// ---- 33.2 — India, the Indian Army and Rapid Deployment ----

/** The UK's Indian armies (33.2): colonial manpower, auto-displace to Bengal/India. */
export const indianArmies = (G: ImperialElegyState): Unit[] =>
  Object.values(G.units).filter((unit) => unit.owner === "UK" && Boolean(unit.flags?.indian));

/** 33.2.2: after independence the UK is limited to one Indian army. */
export const INDIAN_ARMY_INDEPENDENCE_CAP = 1;

/** Indian-army ceiling: colonial manpower, or 33.2.2's one-army cap after independence. */
export const indianArmyCap = (G: ImperialElegyState): number =>
  G.powers.UK.indiaIndependent === true
    ? INDIAN_ARMY_INDEPENDENCE_CAP
    : Math.max(0, G.powers.UK.secondaryManpower ?? 0);

/** True when `space` is India after it gained independence (33.2.2). */
export const isIndependentIndia = (G: ImperialElegyState, space: SpaceId): boolean =>
  space === "india" && G.powers.UK.indiaIndependent === true;

/** A space holds units hostile to `power` (a displacement may not end there). */
export const spaceHasHostileUnits = (
  G: ImperialElegyState,
  power: Power,
  space: SpaceId,
): boolean => unitsIn(G, space).some((unit) => hostileOwner(G, power, unit.owner));

/** Identity order, so every deterministic auto-pick is stable across saves. */
const byUnitId = (a: Unit, b: Unit): number => a.id.localeCompare(b.id, "en", {numeric: true});

/**
 * 5.7 / 33.2: where an Indian army auto-displaces — Bengal or India, else the general
 * rule (closest friendly controlled space with a LoC and no enemy units).
 */
export const indianArmyDestination = (
  G: ImperialElegyState,
  from: SpaceId,
  power: Power = "UK",
): SpaceId | null => {
  // Only the UK's Indian armies have the printed Bengal/India destination.
  if (power === "UK") {
    for (const candidate of ["bengal", "india"] as SpaceId[]) {
      if (candidate === from) continue;
      if (G.spaces[candidate]?.control !== "UK") continue;
      if (spaceHasHostileUnits(G, "UK", candidate)) continue;
      if (!hasLoc(G, "UK", candidate)) continue;
      return candidate;
    }
  }
  // General fallback: deterministic BFS for the closest friendly, LoC-connected,
  // enemy-free space.
  const seen = new Set<SpaceId>([from]);
  const queue: SpaceId[] = [from];
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const next of neighboursOf(current)) {
      if (seen.has(next) || isNavalBox(next)) continue;
      seen.add(next);
      if (
        friendlySpace(G, next, power) &&
        !spaceHasHostileUnits(G, power, next) &&
        hasLoc(G, power, next)
      ) {
        return next;
      }
      queue.push(next);
    }
  }
  return null;
};

export interface IndianArmyDisplacement {
  unitId: string;
  from: SpaceId;
  /** Null when no legal destination exists and the army stays on the map. */
  to: SpaceId | null;
}

/** 33.2: Indian armies auto-displace to Bengal or India at the end of a turn or war. */
export const planIndianArmyDisplacement = (G: ImperialElegyState): IndianArmyDisplacement[] =>
  indianArmies(G)
    .sort(byUnitId)
    .filter((unit) => Boolean(unit.space) && unit.space !== "india" && unit.space !== "bengal")
    .map((unit) => {
      const from = unit.space as SpaceId;
      return {unitId: unit.id, from, to: indianArmyDestination(G, from)};
    });

export interface UnitDisplacement {
  unitId: string;
  to: SpaceId;
}

export interface IndiaIndependencePlan {
  /** 33.2.2: displacement is skipped when India gains independence during the GW. */
  displace: boolean;
  landDisplacements: UnitDisplacement[];
  navalDisplacements: UnitDisplacement[];
  eliminatedUnitIds: string[];
  /** The one Indian army the UK keeps (null when it has none). */
  keepIndianArmyId: string | null;
  /** Every other Indian army, eliminated by the printed one-army limit. */
  eliminateIndianArmyIds: string[];
  /** The Indian Fort marker in India, removed by the sequence. */
  removeFort: boolean;
}

/**
 * 33.2.2: the independence sequence as a pure plan — displace all units in India (skip
 * during the GW), eliminate the Indian Fort and all but one Indian army. The caller
 * (`effects.ts#applyIndiaIndependence`) applies it; nothing here mutates G.
 */
export const planIndiaIndependence = (
  G: ImperialElegyState,
  options: {gw?: boolean} = {},
): IndiaIndependencePlan => {
  const gwActive = options.gw ?? G.gw?.active === true;
  const displace = !gwActive;
  const landDisplacements: UnitDisplacement[] = [];
  const navalDisplacements: UnitDisplacement[] = [];
  const eliminatedUnitIds: string[] = [];

  if (!displace) {
    const indian = indianArmies(G).sort(byUnitId);
    return {
      displace,
      landDisplacements,
      navalDisplacements,
      eliminatedUnitIds,
      keepIndianArmyId: indian[0]?.id ?? null,
      eliminateIndianArmyIds: indian.slice(1).map((unit) => unit.id),
      removeFort: Boolean(G.spaces.india?.fort),
    };
  }

  // 5.7: every land unit (Power, minor or rebel) uses the closest friendly LoC
  // space, and every naval unit the adjacent naval box; no target means eliminated.
  for (const unit of unitsIn(G, "india").sort(byUnitId)) {
    const to = unit.naval === true
      ? navalDisplacementTarget(G, unit.owner, "india")
      : landDisplacementTarget(G, unit.owner, "india");
    if (to === null) eliminatedUnitIds.push(unit.id);
    else if (unit.naval === true) navalDisplacements.push({unitId: unit.id, to});
    else landDisplacements.push({unitId: unit.id, to});
  }

  const indian = indianArmies(G).sort(byUnitId);
  return {
    displace,
    landDisplacements,
    navalDisplacements,
    eliminatedUnitIds,
    keepIndianArmyId: indian[0]?.id ?? null,
    eliminateIndianArmyIds: indian.slice(1).map((unit) => unit.id),
    removeFort: Boolean(G.spaces.india?.fort),
  };
};

/** 33.2 Rapid Deployment: the UK's unspent free naval action, if any. */
export const rapidDeploymentGrant = (G: ImperialElegyState): RapidDeploymentGrant | null =>
  G.powers.UK.rapidDeployment ?? null;

export const canUseRapidDeployment = (G: ImperialElegyState, power: Power): boolean => {
  if (power !== "UK") return false;
  const grant = rapidDeploymentGrant(G);
  return grant !== null && grant.spent === false;
};

// ---- 12.13 / 33.5 / 33.6 — industrialization ----

export interface IndustryRollOptions {
  /** If known, whose card is being played as the industrialization card. */
  cardOwner?: Power;
  cardId?: string;
}

export interface IndustryRollDecision {
  power: Power;
  cp: number;
  /** 5 normally; 6 for Agrarian Russia and Europeanization Ottomans. */
  target: 5 | 6;
  drm: number;
  /** Minimum natural die roll: target - CP - DRM. */
  rollNeeded: number;
  guaranteed: boolean;
  impossible: boolean;
  /** False when OT attempts to use one of their own cards. */
  allowed: boolean;
  allowsOwnCard: boolean;
  autoSuccess: boolean;
  source: "agrarian" | "europeanization" | "standard";
  reasons: string[];
}

/**
 * Industrialization: succeeds on `d6 + cp + industryDrm >= target`; RU (Agrarian)
 * and OT (Europeanization) need a 6 after DRMs, and OT may not use its own card.
 */
export const industryRoll = (
  G: ImperialElegyState,
  power: Power,
  cp: number,
  options: IndustryRollOptions = {},
): IndustryRollDecision => {
  const p = G.powers[power];
  const target: 5 | 6 = power === "RU" || power === "OT" ? 6 : 5;
  const source: IndustryRollDecision["source"] =
    power === "RU" ? "agrarian" : power === "OT" ? "europeanization" : "standard";
  const drm = industrializationModifier(G, power);
  const autoSuccess = p.autoIndustry === true;
  const reasons: string[] = [];
  if (power === "RU") reasons.push("Agrarian: needs a 6 after DRMs");
  if (power === "OT") reasons.push("Europeanization: needs a 6 after DRMs and may not use an OT card");
  const allowsOwnCard = power !== "OT";
  const allowed = !(power === "OT" && options.cardOwner === "OT");
  if (!allowed) reasons.push("Ottoman own card cannot be used for industrialization");

  const rollNeeded = target - cp - drm;
  return {
    power,
    cp,
    target,
    drm,
    rollNeeded,
    guaranteed: autoSuccess || rollNeeded <= 1,
    impossible: !autoSuccess && rollNeeded > 6,
    allowed,
    allowsOwnCard,
    autoSuccess,
    source,
    reasons,
  };
};

// ---- 33.4.1 — AU rights and full citizenship ----

export interface CitizenshipOptions {
  /** Spend 1 stability before rolling for +2 DRM. */
  sacrificeStability?: boolean;
  /**
   * H-AU-8 Kaiserreich instead forfeits its own +1 stability for the +2 DRM,
   * so the option is available even when AU is already at 0 stability.
   */
  forgoStability?: boolean;
  extraDifficulty?: number;
}

export interface CitizenshipDecision {
  power: Power;
  nationality: string;
  allowed: boolean;
  reasons: string[];
  hasRights: boolean;
  alreadyCitizen: boolean;
  existingCitizenships: number;
  baseDifficulty: 3;
  difficulty: number;
  stabilitySacrificeAvailable: boolean;
  stabilityDrm: number;
  requiresStabilityLoss: boolean;
  /** Natural die roll needed (3+ by default, +1 per existing citizen, -2 for sacrifice). */
  rollNeeded: number;
  guaranteed: boolean;
  impossible: boolean;
}

/**
 * AU Expand Citizenship (33.4.1): one of the eight nationalities, already with
 * rights, not yet a citizen, AU not blocked this turn. Roll 3+, +1 per existing
 * citizen; 1 stability buys +2 DRM.
 */
export const canGrantCitizenship = (
  G: ImperialElegyState,
  power: Power,
  nationality: string,
  options: CitizenshipOptions = {},
): CitizenshipDecision => {
  const p = G.powers[power];
  const reasons: string[] = [];
  const known = (AU_NATIONALITIES as readonly string[]).includes(nationality);
  const hasRights = p?.rights.includes(nationality) === true;
  const alreadyCitizen = p?.citizenship.includes(nationality) === true;
  const existingCitizenships = p?.citizenship.length ?? 0;

  if (power !== "AU") reasons.push("Only Austria-Hungary grants rights and citizenship");
  if (!known) reasons.push(`${nationality} is not one of the eight AU nationalities`);
  if (!hasRights) reasons.push(`${nationality} does not have rights yet`);
  if (alreadyCitizen) reasons.push(`${nationality} already has full citizenship`);
  if (auCitizenshipBlocked(G)) reasons.push("AU cannot grant citizenship or rights this turn");

  const sacrificeAvailable = Boolean(p) && (options.forgoStability === true || p.stability > 0);
  const wantsSacrifice = options.sacrificeStability === true;
  const stabilityDrm = wantsSacrifice && sacrificeAvailable ? 2 : 0;
  if (wantsSacrifice && !sacrificeAvailable) reasons.push("AU has no stability to spend for the +2 DRM");

  const baseDifficulty = 3 as const;
  const difficulty = baseDifficulty + existingCitizenships + (options.extraDifficulty ?? 0);
  const rollNeeded = Math.max(1, difficulty - stabilityDrm);
  const allowed = reasons.length === 0;

  return {
    power,
    nationality,
    allowed,
    reasons,
    hasRights,
    alreadyCitizen,
    existingCitizenships,
    baseDifficulty,
    difficulty,
    stabilitySacrificeAvailable: sacrificeAvailable,
    stabilityDrm,
    requiresStabilityLoss: stabilityDrm > 0,
    rollNeeded,
    guaranteed: allowed && rollNeeded <= 1,
    impossible: allowed && rollNeeded > 6,
  };
};

/**
 * 33.4.1: rights precede citizenship and citizenship keeps their benefits, so every
 * grant records rights too (even A47's direct grant); repeats are ignored.
 */
export const grantAuCitizenship = (G: ImperialElegyState, nationality: string): boolean => {
  if (!(AU_NATIONALITIES as readonly string[]).includes(nationality)) return false;
  const p = G.powers.AU;
  let changed = false;
  if (!p.rights.includes(nationality)) {
    p.rights.push(nationality);
    changed = true;
  }
  if (!p.citizenship.includes(nationality)) {
    p.citizenship.push(nationality);
    changed = true;
  }
  return changed;
};

// ---- 33.4 — Metternich's Legacy / A Compromise Needed ----

export interface MetternichDecision {
  power: "AU";
  applies: boolean;
  consumed: boolean;
  candidates: SpaceId[];
  /** First two candidates; the caller applies them (no mutation here). */
  chosen: SpaceId[];
  remaining: SpaceId[];
  reasons: string[];
}

/** End of turn 1's diplomacy phase: two eligible minors — independent European, no rival marker, no ally. */
export const metternichAllies = (G: ImperialElegyState): MetternichDecision => {
  const consumed = Boolean(G.persistent.metternich);
  const reasons: string[] = [];
  const turnOne = isMetternichTurn(G);
  const applies =
    !consumed &&
    !G.powers.AU.eliminated &&
    turnOne &&
    G.phase === "diplomacy";
  if (consumed) reasons.push("Metternich's Legacy already resolved");
  if (!turnOne) reasons.push("Only applies on turn 1");
  if (G.phase !== "diplomacy") reasons.push("Only applies at the end of the diplomacy phase");

  const candidates = Object.values(SPACES)
    .filter((def) => {
      if (!def.minorHome) return false;
      if (def.region !== "europe") return false;
      if (def.minorHome === "United States" || def.minorHome === "Qing China") return false;
      const state = G.spaces[def.id];
      if (!state) return false;
      if (state.control !== def.minorHome) return false;
      if (state.ally !== null && state.ally !== undefined) return false;
      // "no opponent's diplomacy marker" — AU's own marker is fine.
      if (state.diplomacy !== null && state.diplomacy !== undefined && state.diplomacy !== "AU") return false;
      return true;
    })
    .map((def) => def.id);

  return {
    power: "AU",
    applies,
    consumed,
    candidates,
    chosen: candidates.slice(0, 2),
    remaining: candidates.slice(2),
    reasons,
  };
};

/**
 * 33.4 Metternich's Legacy: the two minors are *the AU player's choice*, opened as a
 * `metternich` decision when more than two qualify; this list is the fallback.
 */
export const metternichChoiceCandidates = (G: ImperialElegyState): SpaceId[] =>
  metternichAllies(G).candidates;

export interface DualMonarchyDecision {
  power: "AU";
  active: boolean;
  turn: number;
  played: boolean;
  inHand: boolean;
  /** During turn 2 prep: add the card if it was not played on turn 1. */
  shouldAddToHand: boolean;
  windowOpen: boolean;
  event: {
    card: string;
    stability: 1;
    citizenship: "Hungarians";
    persistentFlag: "dualMonarchy";
  };
  reasons: string[];
}

/**
 * Whether the Austrian seat is the Dual Monarchy yet (A047 / post-1867); seat name,
 * log and labels read this predicate. Hungarian citizenship is *not* evidence.
 */
export const auDualMonarchyFormed = (G: ImperialElegyState): boolean => {
  if (G.persistent.dualMonarchyPlayed === true || G.persistent.dualMonarchy === true) return true;
  if (G.gw !== undefined && G.gw !== null) return true;
  // 1850s/1860s precede the 1867 Compromise; every later printed decade follows it.
  return typeof G.decade === "string" && G.decade >= "1870s";
};

/** A Compromise Needed (33.4): add The Dual Monarchy to AU's hand in the turn-2 prep. */
export const dualMonarchy = (G: ImperialElegyState): DualMonarchyDecision => {
  const p = G.powers.AU;
  const played = Boolean(G.persistent.dualMonarchyPlayed || G.persistent.dualMonarchy);
  const inHand = p.hand.includes(DUAL_MONARCHY_CARD);
  const windowOpen = G.turn === 2 && G.phase === "prep";
  const shouldAddToHand = windowOpen && !played && !inHand && !p.eliminated;
  const reasons: string[] = [];
  if (G.turn !== 2) reasons.push("The compromise window is the turn-2 prep phase");
  if (played) reasons.push("The Dual Monarchy was already played");
  if (inHand) reasons.push("The Dual Monarchy is already in hand");
  if (windowOpen) reasons.push("Turn-2 prep: add the card only if it was not played on turn 1");
  return {
    power: "AU",
    active: !p.eliminated,
    turn: G.turn,
    played,
    inHand,
    shouldAddToHand,
    windowOpen,
    event: {
      card: DUAL_MONARCHY_CARD,
      stability: 1,
      citizenship: "Hungarians",
      persistentFlag: "dualMonarchy",
    },
    reasons,
  };
};

// ---- 12.0 — a card that forbids passing must never softlock the impulse ----

/** GW #10 Exhaustion (27.3): the holder may not pass until it is played. */
export const EXHAUSTION_CARD = "IE-GW-10";

/** Cards whose printed special forbids passing while they are held. */
export const PASS_FORBIDDING_CARDS: readonly string[] = [DUAL_MONARCHY_CARD, EXHAUSTION_CARD];

export interface PassRestrictionCard {
  card: string;
  /** Rule text that makes the card unpassable. */
  rule: "A047" | "GW-10";
}

export interface PassRestriction {
  power: Power;
  /** True when the hand holds a card whose special forbids passing. */
  forced: boolean;
  cards: PassRestrictionCard[];
  /**
   * 12.0 also caps the hand a player may pass with ("zero or one card, two for the
   * UK"); with a forced card that is the only way out of an unwinnable impulse —
   * play it for its CP, which the engine requires before `pass`.
   */
  cpRequired: boolean;
  reasons: string[];
}

const forcedCard = (id: string): PassRestrictionCard | null => {
  if (id === DUAL_MONARCHY_CARD) return {card: id, rule: "A047"};
  if (id === EXHAUSTION_CARD) return {card: id, rule: "GW-10"};
  return null;
};

/**
 * Why a power may or may not pass now: `forced` is the A047 / GW-10 prohibition,
 * `cpRequired` the matching engine requirement that keeps the impulse escapable.
 */
export const passRestriction = (G: ImperialElegyState, power: Power, hand?: readonly string[]): PassRestriction => {
  const cards = (hand ?? G.powers[power].hand)
    .map(forcedCard)
    .filter((c): c is PassRestrictionCard => c !== null);
  const reasons: string[] = [];
  if (cards.some((c) => c.rule === "A047")) reasons.push("The Dual Monarchy (A047) cannot be passed");
  if (cards.some((c) => c.rule === "GW-10")) reasons.push("Exhaustion (GW-10) cannot be passed");
  return {
    power,
    forced: cards.length > 0,
    cards,
    cpRequired: cards.length > 0,
    reasons,
  };
};

// ---- 33.3 — French government benefits ----

export interface GovernmentBenefits {
  power: Power;
  government: PowerState["government"] | null;
  /** Second Empire: +1 CP added after the war/GW budget is calculated. */
  warBudgetBonus: number;
  /** Third Republic: 2 free CP at the start of the alliance resolution step. */
  allianceTrackCp: number;
  /** The Republic switch is legal (not during the GW). */
  canSwitchToRepublic: boolean;
}

/** FR government abilities, kept separate from the stability-loss decision. */
export const governmentBenefits = (G: ImperialElegyState, power: Power): GovernmentBenefits => {
  const p = G.powers[power];
  const isFR = power === "FR";
  const government = isFR ? p.government ?? null : null;
  return {
    power,
    government,
    warBudgetBonus: isFR && government === "secondEmpire" ? 1 : 0,
    allianceTrackCp: isFR && government === "thirdRepublic" ? 2 : 0,
    canSwitchToRepublic: isFR && government === "secondEmpire" && !G.gw?.active,
  };
};

// ---- 33.1 / 33.4 — pacification action cost ----

export type PacificationCostSource = "continentalPower" | "continentalFocus";

export interface PacificationCostDecision {
  power: Power;
  cost: number;
  sources: PacificationCostSource[];
  reasons: string[];
}

/** Printed pacification cost: AU 2 CP, GE 2 CP until unified, everyone else 1 CP. */
export const pacificationCost = (G: ImperialElegyState, power: Power): PacificationCostDecision => {
  const sources: PacificationCostSource[] = [];
  const reasons: string[] = [];
  if (power === "AU") {
    sources.push("continentalPower");
    reasons.push("Continental Power: pacification actions cost 2 CP");
  }
  if (power === "GE" && G.powers.GE.unified !== true) {
    sources.push("continentalFocus");
    reasons.push("Continental Focus: pacification costs 2 CP until Germany unifies");
  }
  return {power, cost: sources.length > 0 ? 2 : 1, sources, reasons};
};

export type PacificationModifierSource = "zouaves" | "eliteColonialEf";

export interface PacificationModifier {
  power: Power;
  space: SpaceId;
  drm: number;
  sources: PacificationModifierSource[];
  reasons: string[];
}

/** 33.3 Zouaves / A78: an elite colonial unit here adds +1 to its owner's pacification. */
export const pacificationModifier = (
  G: ImperialElegyState,
  power: Power,
  space: SpaceId,
): PacificationModifier => {
  const own = landUnitsIn(G, space).filter((unit) => unit.owner === power);
  const sources: PacificationModifierSource[] = [];
  const reasons: string[] = [];
  if (own.some((unit) => unit.kind === "zouave")) {
    sources.push("zouaves");
    reasons.push("Zouaves: +1 pacification DRM");
  }
  if (own.some((unit) => unit.kind === "eliteColonialEf")) {
    sources.push("eliteColonialEf");
    reasons.push("Elite colonial EF: +1 pacification DRM");
  }
  return {power, space, drm: sources.length, sources, reasons};
};

// ---- 33.1 — German characteristics ----

/** The NG card 33.1 Blood and Iron! searches for (playbook: GE Unification #8). */
export const GE_UNIFICATION_GOAL = "NG-08";

/** 33.1 German Confederation: the only minor powers GE may annex. */
export const GERMAN_CONFEDERATION_MINORS = ["Bavaria", "Saxony", "Hanover"] as const;

export interface GermanConfederationCandidate {
  minor: string;
  space: SpaceId;
}

/**
 * 33.1 German Confederation: after a won war of unification GE may take control of a
 * German minor ally still holding its home space.
 */
export const germanConfederationCandidates = (
  G: ImperialElegyState,
): GermanConfederationCandidate[] => {
  const candidates: GermanConfederationCandidate[] = [];
  for (const minor of GERMAN_CONFEDERATION_MINORS) {
    const space = minor.toLowerCase();
    const state = G.spaces[space];
    if (!state || state.control !== minor) continue;
    if (state.ally !== "GE") continue;
    if (G.eliminatedMinors?.includes(minor) === true) continue;
    candidates.push({minor, space});
  }
  return candidates;
};

/**
 * 33.1 German Confederation: a German unification space (one flashing for Germany,
 * 33.1.1) under GE control becomes a permanent home. One-way, idempotent.
 */
export const applyGermanConfederationHomeOverrides = (G: ImperialElegyState): SpaceId[] => {
  const stamped: SpaceId[] = [];
  if (G.powers.GE.eliminated) return stamped;
  for (const def of Object.values(SPACES)) {
    if (def.flashpoints?.includes("germany") !== true) continue;
    if (def.home === "GE") continue;
    const state = G.spaces[def.id];
    if (!state) continue;
    if (state.control !== "GE") continue;
    if (state.homeOverride === "GE") continue;
    state.homeOverride = "GE";
    stamped.push(def.id);
  }
  return stamped;
};

/**
 * 33.1 Superior Staff Work: one free deploy reserves in GE's first impulse of a war
 * (this half) or of the GW; forfeited when that impulse ends.
 */
export const superiorStaffWorkFreeDeploy = (
  G: ImperialElegyState,
  power: Power,
  war: WarState | null = G.war,
): boolean => {
  if (power !== "GE" || war === null || G.gw?.active) return false;
  if (war.status !== "maneuver") return false;
  const p = G.powers.GE;
  if (!p || p.eliminated) return false;
  if (p.flags.superiorStaffWorkUsed === true) return false;
  if (war.passed.includes("GE")) return false;
  return (
    war.attacker === "GE" ||
    war.defender === "GE" ||
    war.attackerAllies.includes("GE") ||
    war.defenderAllies.includes("GE")
  );
};

/**
 * 33.1 Superior Staff Work, Great War half: only GE's first maneuver impulse of GW
 * turn 0, latched by `markSuperiorStaffWorkGwImpulse` as `gwImpulseKey`; a GE entering
 * the war later gets nothing.
 */
export const gwImpulseKey = (G: ImperialElegyState): string =>
  G.gw?.impulseSeq === undefined
    ? `${G.gw?.turn ?? 0}:${G.turnIndex}:${G.activePower}`
    : `${G.gw.turn}:impulse${G.gw.impulseSeq}:${G.activePower}`;

/** Latch GE's first GW maneuver impulse, before `superiorStaffWorkGwFreeDeploy` reads it. */
export const markSuperiorStaffWorkGwImpulse = (G: ImperialElegyState): void => {
  if (!G.gw?.active || G.gw.turn !== 0) return;
  if (G.gw.neutralImpulses || !G.gw.belligerents.includes("GE") || G.flags.gwAllyImpulse) return;
  if (G.activePower !== "GE") return;
  const p = G.powers.GE;
  if (!p || p.eliminated) return;
  if (typeof p.flags.superiorStaffWorkGwFirst === "string") return;
  p.flags.superiorStaffWorkGwFirst = gwImpulseKey(G);
};

export const superiorStaffWorkGwFreeDeploy = (G: ImperialElegyState): boolean => {
  if (!G.gw?.active || G.gw.turn !== 0) return false;
  if (G.gw.neutralImpulses || G.flags.gwAllyImpulse) return false;
  if (G.activePower !== "GE") return false;
  const p = G.powers.GE;
  if (!p || p.eliminated) return false;
  if (!G.gw.belligerents.includes("GE")) return false;
  if (p.flags.superiorStaffWorkGwUsed === true) return false;
  // Only the latched first impulse of GW turn 0 grants it, possibly as that impulse's
  // second action (15.2 allows a characteristic's free action on top of the paid one).
  return p.flags.superiorStaffWorkGwFirst === gwImpulseKey(G);
};

// ---- 33.3 — Cultural Symbol (City of Light) ----

/** FR private flag: this Paris-occupied episode already cost its point. */
export const CULTURAL_SYMBOL_EPISODE = "culturalSymbolEpisode";

/** Rule 5.5 / 15.3: Paris is occupied by a power at war with France. */
export const parisEnemyOccupied = (G: ImperialElegyState): boolean => {
  const occupant = G.spaces.paris?.occupiedBy ?? null;
  if (occupant === null || occupant === undefined) return false;
  return hostileOwner(G, "FR", occupant);
};

/** Paris can only be occupied "in wartime" (15.3 only stamps the marker then). */
export const parisOccupationWartime = (G: ImperialElegyState): boolean =>
  G.war !== null || G.gw?.active === true;

export interface CulturalSymbolLoss {
  power: "FR";
  applies: boolean;
  /** The episode already cost a point (one loss per occupation). */
  alreadyLost: boolean;
  wartime: boolean;
  /** City of Light points before / after the loss. */
  points: number;
  next: number;
  lost: number;
  reasons: string[];
}

/**
 * 33.3 Cultural Symbol: -1 City of Light when Paris is occupied in wartime, once per
 * occupation episode (`culturalSymbolEpisode` clears on liberation).
 */
export const culturalSymbolLoss = (G: ImperialElegyState): CulturalSymbolLoss => {
  const p = G.powers.FR;
  const reasons: string[] = [];
  const points = p.cityOfLight ?? 0;
  const occupied = parisEnemyOccupied(G);
  const wartime = parisOccupationWartime(G);
  const alreadyLost = p.flags[CULTURAL_SYMBOL_EPISODE] === true;
  if (p.eliminated) reasons.push("France is eliminated");
  if (!occupied) reasons.push("Paris is not occupied by an enemy power");
  if (occupied && !wartime) reasons.push("Paris is only counted during wartime");
  if (alreadyLost) reasons.push("This occupation already reduced City of Light");
  const applies = !p.eliminated && occupied && wartime && !alreadyLost;
  const lost = applies ? Math.min(1, Math.max(0, points)) : 0;
  return {
    power: "FR",
    applies,
    alreadyLost,
    wartime,
    points,
    next: Math.max(0, points - lost),
    lost,
    reasons,
  };
};

/** Apply the 33.3 Cultural Symbol loss (idempotent per episode); returns points lost. */
export const settleCulturalSymbolLoss = (G: ImperialElegyState): number => {
  const p = G.powers.FR;
  if (!p) return 0;
  if (!parisEnemyOccupied(G)) {
    // A liberation (or the end of the occupation) closes the episode.
    delete p.flags[CULTURAL_SYMBOL_EPISODE];
    return 0;
  }
  const decision = culturalSymbolLoss(G);
  if (!decision.applies) return 0;
  p.flags[CULTURAL_SYMBOL_EPISODE] = true;
  if (decision.points <= 0) return 0;
  p.cityOfLight = decision.next;
  return decision.lost;
};

// ---- 33.3 — FR Napoleon's Legacy ----

/** The revealable FR National Goal. */
export const NAPOLEONS_LEGACY_GOAL = "NG-24";

export interface NapoleonsLegacyDecision {
  power: "FR";
  /** FR holds the goal in its (private) goal hand. */
  held: boolean;
  revealed: boolean;
  /** This declaration is a war of conquest by FR. */
  applies: boolean;
  /** Offer the reveal choice now (held, not yet revealed, launching a conquest). */
  offerReveal: boolean;
  /** Stability-loss reduction for the declaration. */
  discount: number;
  reasons: string[];
}

/** 33.3 Napoleon's Legacy: reveal on a war of conquest for -2 declaration stability loss. */
export const napoleonsLegacyDecision = (
  G: ImperialElegyState,
  power: Power,
  aim: string,
): NapoleonsLegacyDecision => {
  const held = G.powers.FR.goals.includes(NAPOLEONS_LEGACY_GOAL);
  const revealed = G.revealedGoals?.includes(NAPOLEONS_LEGACY_GOAL) === true;
  const applies = power === "FR" && aim === "conquest";
  const reasons: string[] = [];
  if (power !== "FR") reasons.push("Only France can reveal Napoleon's Legacy");
  if (aim !== "conquest") reasons.push("The goal is revealed only when launching a war of conquest");
  if (!held) reasons.push("France does not hold Napoleon's Legacy");
  if (revealed) reasons.push("Napoleon's Legacy is already revealed");
  return {
    power: "FR",
    held,
    revealed,
    applies,
    offerReveal: applies && held && !revealed,
    discount: applies && revealed ? 2 : 0,
    reasons,
  };
};

// ---- 33.4.1 — AU Reforms / Incorporate ----

export interface AuRightsDecision {
  power: "AU";
  nationality: string;
  allowed: boolean;
  alreadyRights: boolean;
  alreadyCitizen: boolean;
  reasons: string[];
}

/** AU Reforms (3 CP): grant one eligible nationality its rights (33.4.1). */
export const auRightsDecision = (G: ImperialElegyState, nationality: string): AuRightsDecision => {
  const p = G.powers.AU;
  const known = (AU_NATIONALITIES as readonly string[]).includes(nationality);
  const hasRights = p.rights.includes(nationality);
  const alreadyCitizen = p.citizenship.includes(nationality);
  const reasons: string[] = [];
  if (!known) reasons.push(`${nationality} is not one of the eight AU nationalities`);
  if (hasRights) reasons.push(`${nationality} already has rights`);
  if (alreadyCitizen) reasons.push(`${nationality} already has full citizenship`);
  if (auCitizenshipBlocked(G)) reasons.push("AU cannot grant citizenship or rights this turn");
  return {
    power: "AU",
    nationality,
    allowed: reasons.length === 0,
    alreadyRights: hasRights,
    alreadyCitizen,
    reasons,
  };
};

export interface AuIncorporateDecision {
  power: "AU";
  space: SpaceId;
  allowed: boolean;
  minor: string | null;
  nationality: string | null;
  reasons: string[];
}

/**
 * AU Incorporate (3 CP, 33.4): an allied minor whose nationality has full citizenship;
 * the caller applies the transfer.
 */
export const auIncorporateDecision = (G: ImperialElegyState, space: SpaceId): AuIncorporateDecision => {
  const p = G.powers.AU;
  const state = G.spaces[space];
  const reasons: string[] = [];
  const control = state?.control ?? null;
  const isMinor = control !== null && typeof control === "string" && !(POWERS as readonly string[]).includes(control);
  const minor = isMinor ? (control as string) : null;
  if (!state) reasons.push("Unknown space");
  else if (!isMinor) reasons.push("Incorporate targets an allied minor power, not a player-controlled space");
  if (state && state.ally !== "AU") reasons.push("The minor power must be allied to Austria-Hungary");
  const nationalities = spaceNationalities(space);
  const nationality = nationalities.find((n) => p.citizenship.includes(n)) ?? null;
  if (minor !== null && nationality === null) {
    reasons.push("The minor power needs a nationality with full AU citizenship");
  }
  return {
    power: "AU",
    space,
    allowed: state !== undefined && reasons.length === 0,
    minor,
    nationality,
    reasons,
  };
};

// ---- 33.3 — FR Second Empire becomes the Third Republic after a lost war ----

export interface FrLostWarDecision {
  power: "FR";
  /** FR was a belligerent on the losing side of the settled war. */
  applies: boolean;
  side: BattleSide | null;
  victor: "attacker" | "defender" | null;
  government: PowerState["government"] | null;
  reasons: string[];
}

const warSideOf = (war: WarState, power: Power): BattleSide | null => {
  if (war.attacker === power || war.attackerAllies.includes(power)) return "attacker";
  if (war.defender === power || war.defenderAllies.includes(power)) return "defender";
  return null;
};

/**
 * FR lost a war (33.3): outside the GW the Second Empire becomes the Third Republic,
 * routed through `changeStability` with `{lostWar: true}`.
 */
export const frLostWar = (G: ImperialElegyState, war: WarState | null): FrLostWarDecision => {
  const government = G.powers.FR.government ?? null;
  const side = war === null ? null : warSideOf(war, "FR");
  const victor = war?.victor ?? null;
  const reasons: string[] = [];
  const lost = side !== null && victor !== null && victor !== side;
  if (G.gw?.active) reasons.push("The government switch cannot happen during the Great War");
  if (government !== "secondEmpire") reasons.push("France is not the Second Empire");
  if (war === null) reasons.push("No war was settled");
  else if (side === null) reasons.push("France was not a belligerent");
  else if (victor === null) reasons.push("The war ended in a white peace");
  else if (!lost) reasons.push("France was on the winning side");
  return {
    power: "FR",
    applies: lost && !G.gw?.active && government === "secondEmpire",
    side,
    victor,
    government,
    reasons,
  };
};

// ---- 33.3 — Third Republic alliance-track CP ----

export interface ThirdRepublicCpDecision {
  power: "FR";
  applies: boolean;
  cp: number;
  grantedTurn: number | null;
  reasons: string[];
}

/** Third Republic: 2 free CP at the alliance resolution step, once per turn (33.3). */
export const thirdRepublicCp = (G: ImperialElegyState): ThirdRepublicCpDecision => {
  const grantedTurn = typeof G.flags.frAllianceCpTurn === "number" ? G.flags.frAllianceCpTurn : null;
  const applies =
    G.powers.FR.government === "thirdRepublic" &&
    !G.powers.FR.eliminated &&
    grantedTurn !== G.turn;
  const reasons: string[] = [];
  if (G.powers.FR.government !== "thirdRepublic") reasons.push("France is not the Third Republic");
  if (grantedTurn === G.turn) reasons.push("The Third Republic bonus was already granted this turn");
  return {power: "FR", applies, cp: applies ? 2 : 0, grantedTurn, reasons};
};

// ---- 33.5 — Trans-Siberian Railroad rail move ----

export interface TsrrRailDecision {
  power: Power;
  unitId: string;
  from: SpaceId | null;
  to: SpaceId;
  allowed: boolean;
  route: readonly SpaceId[];
  reasons: string[];
}

/** A stable id for the current impulse, used to gate the once-per-impulse rail. */
export const tsrrImpulseKey = (G: ImperialElegyState): string =>
  `${G.turn}:${G.phase}:${G.gw?.turn ?? "-"}:${G.activePower}`;

/** True when `power` is a belligerent on the same side as RU in the live war. */
const ruAllyAtWar = (G: ImperialElegyState, power: Power): boolean => {
  const war = G.war;
  if (!war) return false;
  const ruSide = warSideOf(war, "RU");
  if (ruSide === null) return false;
  return warSideOf(war, power) === ruSide;
};

/**
 * 33.5 rails an **existing** army — no "railroad army" is printed; the 4.2 RU
 * "Special" counter is the completion marker. Reserve armies ride too (5.1.2).
 */
export const TSRR_RAIL_ARMY_KINDS: readonly UnitKind[] = ["army", "reserveArmy"];

/**
 * Trans-Siberian Railroad (33.5): RU (and its wartime allies) may rail one army per
 * impulse along `constant/spaces.ts#TSRR_ROUTE`. A *movement allowance*, not a unit
 * type; it clears at each impulse boundary (4.5), and the GW rail action
 * [27.5 + 15.2.5] lives in `engine/greatWarFlow.ts`.
 */
export const tsrrRail = (
  G: ImperialElegyState,
  power: Power,
  unitId: string,
  to: SpaceId,
): TsrrRailDecision => {
  const unit = G.units[unitId];
  const from = unit?.space ?? null;
  const reasons: string[] = [];
  if (G.powers.RU.tsrr !== true) reasons.push("The Trans-Siberian Railroad is not complete");
  if (power !== "RU" && !(G.phase === "wartime" && ruAllyAtWar(G, power))) {
    reasons.push("Only Russia (and its allies during wartime) may use the railroad");
  }
  if (G.phase !== "action" && G.phase !== "wartime") {
    reasons.push("The TSRR army allowance applies to action-phase and wartime impulses");
  }
  if (!unit || unit.owner !== power) reasons.push("The unit is not owned by this power");
  else if (!TSRR_RAIL_ARMY_KINDS.includes(unit.kind)) reasons.push("Only one army may be railed");
  if (G.powers[power].flags.tsrrRailImpulse === tsrrImpulseKey(G)) {
    reasons.push("The railroad move was already used this impulse");
  }
  const friendlyRailSpace = (space: SpaceId): boolean =>
    friendlySpace(G, space, power) ||
    (G.phase === "wartime" &&
      ruAllyAtWar(G, power) &&
      (G.spaces[space]?.control === "RU" || G.spaces[space]?.occupiedBy === "RU"));
  const fromIndex = from === null ? -1 : TSRR_ROUTE.indexOf(from);
  const toIndex = TSRR_ROUTE.indexOf(to);
  if (from === null) reasons.push("The army is not on the map");
  else if (fromIndex < 0 || toIndex < 0) {
    reasons.push("Both ends of the rail move must be on the Trans-Siberian Railroad");
  }
  if (from === to) reasons.push("The army must move to a different railroad space");
  if (fromIndex >= 0 && toIndex >= 0 && fromIndex !== toIndex) {
    const step = fromIndex < toIndex ? 1 : -1;
    // 15.2.5: the route is a chain of printed TSRR links, and the army may not
    // pass through enemy or neutral spaces on its way to the destination.
    for (let i = fromIndex; i !== toIndex; i += step) {
      if (connectionBetween(TSRR_ROUTE[i], TSRR_ROUTE[i + step])?.type !== "tsrr") {
        reasons.push("The railroad route is not a continuous Trans-Siberian Railroad");
        break;
      }
    }
    for (let i = fromIndex + step; i !== toIndex; i += step) {
      if (!friendlyRailSpace(TSRR_ROUTE[i])) {
        reasons.push("The railroad route must pass through friendly spaces");
        break;
      }
    }
  }
  if (G.spaces[to] && !friendlyRailSpace(to)) reasons.push("The railroad destination must be friendly");
  // 5.5.3: a free TSRR rail move still cannot end overstacked.
  if (unit && from !== null && from !== to && movementEndProblem(G, to, [unit]) !== null) {
    reasons.push("The railroad move would end overstacked (5.5.3)");
  }
  return {
    power,
    unitId,
    from,
    to,
    allowed: reasons.length === 0,
    route: TSRR_ROUTE,
    reasons,
  };
};

// ---- 33.6 — Jihad markers in battle ----

export interface JihadUseDecision {
  power: "OT";
  allowed: boolean;
  markers: number;
  /** The side that suffers the -1 DRM. */
  opponent: Power | null;
  opponentSide: BattleSide | null;
  reasons: string[];
}

/** OT Jihad (33.6): discard one marker in an OT home / Caucasus / Great Game battle for -1. */
export const jihadUse = (
  G: ImperialElegyState,
  power: Power,
  battle: BattleState | null,
): JihadUseDecision => {
  const reasons: string[] = [];
  if (power !== "OT") reasons.push("Only the Ottoman player uses Jihad markers");
  if (battle === null) reasons.push("No battle is in progress");
  else if (battle.kind !== "land") reasons.push("Jihad markers only modify land battles");
  if (battle !== null && (battle.attacker !== power && battle.defender !== power)) {
    reasons.push("The Ottomans are not a belligerent in this battle");
  }
  if (battle !== null && battle.attackerRoll !== undefined) reasons.push("The dice have already been rolled");
  if (battle !== null && battle.jihadUsed === true) reasons.push("Jihad was already used in this battle");
  let opponent: Power | null = null;
  let opponentSide: BattleSide | null = null;
  if (battle !== null && !reasons.includes("The Ottomans are not a belligerent in this battle")) {
    opponent = battle.attacker === power ? battle.defender : battle.attacker;
    opponentSide = battle.attacker === power ? "defender" : "attacker";
  }
  const decision = battle === null ? null : landBattleModifier(G, power, battle).jihad;
  if (decision !== null && !decision.available) {
    reasons.push("No Jihad marker is available for this battle");
  }
  return {
    power: "OT",
    allowed: reasons.length === 0,
    markers: G.powers.OT.jihad ?? 0,
    opponent,
    opponentSide,
    reasons,
  };
};

// ---- 33.5 — The Second Rome ----

export interface SecondRomeDecision {
  power: "RU";
  applies: boolean;
  side: BattleSide | null;
  victor: "attacker" | "defender" | null;
  istanbulHeld: boolean;
  reasons: string[];
}

/** The Second Rome (33.5): RU occupying Istanbul after a won war takes control of it. */
export const secondRome = (G: ImperialElegyState, war: WarState | null): SecondRomeDecision => {
  const state = G.spaces.istanbul;
  const istanbulHeld = state !== undefined && (state.occupiedBy === "RU" || state.control === "RU");
  const side = war === null ? null : warSideOf(war, "RU");
  const victor = war?.victor ?? null;
  const reasons: string[] = [];
  const won = side !== null && victor !== null && victor === side;
  if (war === null) reasons.push("No war was settled");
  else if (side === null) reasons.push("Russia was not a belligerent");
  else if (victor === null) reasons.push("The war ended in a white peace");
  else if (!won) reasons.push("Russia was on the losing side");
  if (!istanbulHeld) reasons.push("Russia does not occupy Istanbul");
  return {
    power: "RU",
    applies: won && istanbulHeld,
    side,
    victor,
    istanbulHeld,
    reasons,
  };
};
