import {Ctx} from "boardgame.io";
import {reviewDefault, snapshotBoard} from "./settlement";
import {eventsOf} from "../../pluginApi";
import {isBotPower} from "../configuration";
import {AllianceBox, CardId, ImperialElegyState, PendingDecision, Power, POWERS, SpaceId} from "../types";
import {POWER_DEFS, POWER_NAMES_ZH} from "../constant/powers";
import {minorLabel} from "./minorLabel";
import {SPACES, connectionsOf, neighboursOf, spaceLabel} from "../constant/spaces";
import {MINOR_POWER_HOMES} from "../constant/setup";
import type {ScenarioDef} from "../constant/scenarios/types";
import type {Effect} from "../constant/cards";
import {discardCard, discardCpChainsAtActionEnd, removeCard, shuffle} from "./deck";
import {GOALS_BY_ID} from "../constant/goals";
import {
  allianceOf,
  allied,
  controlCountsForScoring,
  EUROPEAN_WATERS,
  die,
  changeStability,
  isArmyKind,
  isMinorPowerOwner,
  isNavalKind,
  isPower,
  minorController,
  italianNavalDeploySpace,
  log,
  ownsKey,
  ITALIAN_EXTRA_NAVAL_MAX,
  ITALIAN_MINOR_POWERS,
  ITALIAN_REBELS_MINOR,
  ITALIAN_RESERVE_ARMY_MAX,
  resolveWoiIndependenceMinor,
  setSpaceControl,
  displacementTargetForLoc,
  keyTypeForPower,
  OT_AUTONOMY_KEYS,
  flashpointController,
} from "./rules";
import {closeDecision, decision, openDecision, option} from "./pending";
import {counterRemaining, hasCounterFor, ukArmyCounterRemaining} from "./counters";
import {colonialKeysVp, finishScenario, gameOutcome, goalCapFor, grantImperialGermanyManpower, scoreGame, scoreGoals, stabilityVp} from "./victory";
import {drawBotGoals} from "./botGoals";
import {grantRapidDeployment, placeNonPlayerCounter, placeUnit, removeUnit} from "./effects";
import {maxIndustryOf, resolveGwNeutralOption, resolveGwWinter, resolveItalyAtOutbreak, redeployItaly} from "./greatWarFlow";
import {altGwVictoryOnly, isNoGwScenario} from "./scenario";
import {usNorthAtlanticCheck} from "./gwMajors";
import {minorTruceRivals, recordWarKnockoutCapture} from "./limitedWar";
import {addItalyMpit, isItalyUnified, italyAllianceBox, italyAllianceSide, italyMpitOf, setItalyAllianceBox, shiftItalyToward} from "./italyEntry";
import {
  BALKAN_MINORS,
  CRISIS_ROWS,
  CrisisResultKind,
  CrisisRowId,
  crisisIncitingFor,
  crisisLabel,
  drawBalkanState,
  resolveCrisisRoll,
  type BalkanMinor,
} from "./crisisTable";
import {crisisOdds, crisisOddsLine} from "./crisisOdds";

const sideOf = (G: ImperialElegyState, p: Power): "te" | "ta" | null => {
  const box = G.powers[p].alliance;
  if (box === "teAligned" || box === "teCommitted") return "te";
  if (box === "taAligned" || box === "taCommitted") return "ta";
  return null;
};

/** 22.1.3: the two Italian minors the Internal Italian War can choose. */
export const ITALIAN_INTERNAL_WAR_POWERS = ["Sardinia-Piedmont", "Two Sicilies"] as const;
export type ItalianInternalWarPower = (typeof ITALIAN_INTERNAL_WAR_POWERS)[number];

/**
 * 22.1.3: the one neighbouring Italian key no player controls is Tuscany on the
 * printed map; a player-controlled key is never taken.
 */
export const italianInternalWarKey = (
  G: ImperialElegyState,
  power: ItalianInternalWarPower,
): SpaceId | null => {
  const home = MINOR_POWER_HOMES[power];
  if (!home) return null;
  return (
    neighboursOf(home)
      .filter((id) => {
        const def = SPACES[id];
        if (!def || def.type !== "key" || !def.flashpoints?.includes("italy")) return false;
        return !isPower(G.spaces[id]?.control);
      })
      .sort()[0] ?? null
  );
};

const isItalianInternalWarPower = (value: string | null | undefined): value is ItalianInternalWarPower =>
  value === "Sardinia-Piedmont" || value === "Two Sicilies";

/**
 * 22.1.3: the live card has no chooser, so the default is deterministic — the
 * requested power if it still borders a free Italian key, else printed order.
 */
export const chooseItalianInternalWarPower = (
  G: ImperialElegyState,
  preferred?: string | null,
): ItalianInternalWarPower => {
  if (isItalianInternalWarPower(preferred) && italianInternalWarKey(G, preferred) !== null) return preferred;
  for (const power of ITALIAN_INTERNAL_WAR_POWERS) {
    if (italianInternalWarKey(G, power) !== null) return power;
  }
  return isItalianInternalWarPower(preferred) ? preferred : ITALIAN_INTERNAL_WAR_POWERS[0];
};

/**
 * 22.1.3 Internal Italian War: the chosen minor gains 1 army + 1 squadron (4.2
 * counter row) and takes the one free neighbouring Italian key (Tuscany).
 */
export const applyInternalItalianWar = (
  G: ImperialElegyState,
  preferred?: string | null,
): {power: ItalianInternalWarPower; key: SpaceId | null; armyId: string | null; squadronId: string | null} => {
  const power = chooseItalianInternalWarPower(G, preferred);
  const key = italianInternalWarKey(G, power);
  // The chosen minor's controlling player (15.4) keeps command of the
  // conquered key: its ally marker follows the control marker.
  const controller = minorController(G, power);
  if (key !== null) {
    // "Eliminate all minor power armies in the conquered space."
    for (const unitId of [...(G.spaces[key]?.units ?? [])]) {
      const unit = G.units[unitId];
      if (unit && isArmyKind(unit.kind) && isMinorPowerOwner(unit.owner)) removeUnit(G, unitId);
    }
    const state = G.spaces[key];
    setSpaceControl(G, key, power, {clearInfluence: true, clearDiplomacy: true});
    // The old minor's player ally marker goes with the lost key; the chosen
    // minor's controller replaces it, so the space is friendly to that player.
    state.ally = controller;
  }
  const army = key !== null
    ? placeNonPlayerCounter(G, power, "minorArmy", key, 2)
    : placeNonPlayerCounter(G, power, "minorArmy", MINOR_POWER_HOMES[power] ?? null, 2);
  const squadron = placeNonPlayerCounter(G, power, "squadron", MINOR_POWER_HOMES[power] ?? null, 2);
  return {power, key, armyId: army?.id ?? null, squadronId: squadron?.id ?? null};
};

/** The legal Internal Italian War choices: both minors border the same free key. */
export const italianInternalWarChoices = (G: ImperialElegyState): ItalianInternalWarPower[] =>
  ITALIAN_INTERNAL_WAR_POWERS.filter((power) => italianInternalWarKey(G, power) !== null);

/** 22.1: the card itself.  "A Lost Dream" removes this card from the game. */
export const ITALY_TABLE_CARD: CardId = "IE-A030";

const italianUnificationSpaceDefs = () =>
  Object.values(SPACES).filter((space) => space.flashpoints?.includes("italy") === true);

const italianPlayerControlledSpaces = (G: ImperialElegyState, player?: Power): SpaceId[] =>
  italianUnificationSpaceDefs()
    .filter((space) => {
      const control = G.spaces[space.id]?.control;
      return isPower(control) && (player === undefined || control === player);
    })
    .map((space) => space.id);

/**
 * 22.1.4: "Italian keys that are not controlled by a player". The selected
 * minor already controls some keys; taking those again would waste the wave.
 */
export const italianUncontrolledKeys = (G: ImperialElegyState, minor: ItalianInternalWarPower): SpaceId[] =>
  italianUnificationSpaceDefs()
    .filter((space) => {
      const control = G.spaces[space.id]?.control;
      return control !== minor && !isPower(control);
    })
    .map((space) => space.id);

/** 22.1.2: one allied Italian minor whose controlling player holds an Italian space. */
export interface ItalianPetitionChoice {
  minor: ItalianInternalWarPower;
  player: Power;
}

export const italianPetitionChoices = (G: ImperialElegyState): ItalianPetitionChoice[] =>
  ITALIAN_INTERNAL_WAR_POWERS.flatMap((minor) => {
    const player = minorController(G, minor);
    if (player === null) return [];
    if (italianPlayerControlledSpaces(G, player).length === 0) return [];
    return [{minor, player}];
  });

/**
 * 22.1.2: remove the ally marker from the chosen Italian minor and place the one
 * +1 card marker in the unification box, read by `italianUnificationRoll`.
 */
const placeItalianUnificationCardMarker = (G: ImperialElegyState, actor: Power): void => {
  if (G.flags.italyPetition === true) return;
  G.flags.italyPetition = true;
  log(G, actor, "italyUnificationCardMarker", {marker: "+1"});
};

export const applyItalianPetition = (G: ImperialElegyState, choice: ItalianPetitionChoice): boolean => {
  const spaces = Object.values(G.spaces).filter(
    (state) => state.control === choice.minor && state.ally === choice.player,
  );
  if (spaces.length === 0) return false;
  for (const state of spaces) state.ally = null;
  log(G, choice.player, "italyPetition", {minor: choice.minor, removed: spaces.length});
  placeItalianUnificationCardMarker(G, choice.player);
  return true;
};

/** Field of a two-stage 22.1.4 decision holding the minor selected in stage one. */
const NATIONAL_WAVE_MINOR_FIELD = "__minor";

const applyItalianNationalistWave = (
  G: ImperialElegyState,
  ctx: Ctx,
  actor: Power,
  minor: ItalianInternalWarPower,
  keys: readonly SpaceId[],
): void => {
  const eligible = new Set(italianUncontrolledKeys(G, minor));
  for (const key of keys) {
    if (eligible.has(key)) setSpaceControl(G, key, minor);
  }
  log(G, actor, "italyNationalistWave", {minor, keys: keys.filter((key) => eligible.has(key)).join(",")});
  G.pending = null;
  italianUnificationRoll(G, ctx, actor);
};

const nationalistWaveKeyPairs = (keys: readonly SpaceId[]): [SpaceId, SpaceId][] => {
  const pairs: [SpaceId, SpaceId][] = [];
  for (let first = 0; first < keys.length; first += 1) {
    for (let second = first + 1; second < keys.length; second += 1) {
      pairs.push([keys[first], keys[second]]);
    }
  }
  return pairs;
};

/**
 * 22.1.4: choose the minor, then its two Italian keys, then roll. The active
 * minor is bound to this decision, not stored in the game: resolving it once
 * closes it, and a later play of the Italy card starts a new wave.
 */
export const resolveItalianNationalistWaveChoice = (
  G: ImperialElegyState,
  ctx: Ctx,
  pending: PendingDecision,
  choice: string,
): boolean => {
  const stage = pending.context?.stage;
  if (stage === "minor") {
    if (!isItalianInternalWarPower(choice)) return false;
    const keys = italianUncontrolledKeys(G, choice);
    if (keys.length < 2) {
      // Fewer than the printed two keys: the wave takes what is left, so the
      // decision can never open a pair choice it cannot satisfy.
      G.pending = null;
      applyItalianNationalistWave(G, ctx, pending.power, choice, keys);
      return true;
    }
    if (keys.length > 2) {
      openDecision(
        G,
        ctx,
        decision(
          "italianNationalistWave",
          pending.power,
          `${POWER_DEFS[pending.power].name}: choose the two Italian keys ${choice} gains`,
          nationalistWaveKeyPairs(keys).map(([first, second]) => option(
            `${first}|${second}`,
            `${spaceLabel(first, "en")} + ${spaceLabel(second, "en")}`,
            undefined,
            false,
            `${spaceLabel(first, "zh_CN")} + ${spaceLabel(second, "zh_CN")}`,
          )),
          {stage: "keys", [NATIONAL_WAVE_MINOR_FIELD]: choice},
          undefined,
          `${POWER_DEFS[pending.power].nameZh}：选择${minorLabel(choice, "zh_CN")}获得的两个意大利关键区`,
        ),
      );
      return true;
    }
    G.pending = null;
    applyItalianNationalistWave(G, ctx, pending.power, choice, keys.slice(0, 2));
    return true;
  }
  if (stage === "keys") {
    if (pending.kind !== "italianNationalistWave") return false;
    const minor = pending.context?.[NATIONAL_WAVE_MINOR_FIELD];
    if (typeof minor !== "string" || !isItalianInternalWarPower(minor)) return false;
    const chosen = choice.split("|").filter((id) => id.length > 0);
    const uncontrolled = new Set(italianUncontrolledKeys(G, minor));
    if (chosen.length === 0 || chosen.length > 2) return false;
    if (chosen.length === 2 && chosen[0] === chosen[1]) return false;
    if (!chosen.every((id) => uncontrolled.has(id as SpaceId))) return false;
    G.pending = null;
    applyItalianNationalistWave(G, ctx, pending.power, minor, chosen as SpaceId[]);
    return true;
  }
  return false;
};

const uncontrolledNavalBases = (G: ImperialElegyState): SpaceId[] =>
  Object.values(SPACES)
    .filter((space) => space.type === "navalBase" && G.spaces[space.id]?.control === null)
    .map((space) => space.id);

/** 22.3.1 result 3–4: place Italy's control marker in the chosen free base. */
export const resolveItalyNavalBase = (
  G: ImperialElegyState,
  pending: PendingDecision,
  choice: string,
): boolean => {
  if (!uncontrolledNavalBases(G).includes(choice as SpaceId)) return false;
  setSpaceControl(G, choice as SpaceId, "IT");
  log(G, pending.power, "italyNavalBase", {space: choice});
  return true;
};

/** 22.3.1 result 7+: the Ottoman Eastern Mediterranean naval bases Italy may take. */
export const ottomanEasternMedNavalBases = (G: ImperialElegyState): SpaceId[] =>
  Object.values(SPACES)
    .filter((space) =>
      space.type === "navalBase" &&
      (space.ports ?? []).includes("eastern-mediterranean") &&
      G.spaces[space.id]?.control === "OT")
    .map((space) => space.id);

const LIBYA_SPACES: readonly SpaceId[] = ["tripoli", "benghazi"];

/** The alliance a player fights for: the live GW roster first, the track second. */
const powerSide = (G: ImperialElegyState, power: Power): "te" | "ta" | null => {
  if (G.gw?.active) {
    if (G.gw.te.includes(power)) return "te";
    if (G.gw.ta.includes(power)) return "ta";
  }
  return sideOf(G, power);
};

/**
 * 22.3.1: "If Italy and OT are allied, shift Italy into the neutral box and end
 * this procedure." Pre-GW it reads the track; during it the GW rosters decide OT.
 */
const italyAlliedToOttomans = (G: ImperialElegyState): boolean => {
  const italy = italyAllianceSide(G);
  if (italy === null) return false;
  return powerSide(G, "OT") === italy;
};

const hasOttomanItalianTruce = (G: ImperialElegyState): boolean => minorTruceRivals(G, "OT").includes("Italy");

const applyItalyOttomanTerritory = (
  G: ImperialElegyState,
  actor: Power,
  base: SpaceId,
  territory: "tunisia" | "libya",
  roll: number,
  drm: number,
): void => {
  setSpaceControl(G, base, "IT");
  if (territory === "tunisia") {
    if (G.spaces.tunisia?.control === "OT") setSpaceControl(G, "tunisia", "IT");
  } else {
    for (const space of LIBYA_SPACES) {
      if (G.spaces[space]?.control === "OT") setSpaceControl(G, space, "IT");
    }
  }
  log(G, actor, "italyOttomanWar", {result: "won", roll, drm, base, territory});
};

const resolveItalyOttomanWar = (
  G: ImperialElegyState,
  ctx: Ctx,
  actor: Power,
  interactive: boolean,
): boolean => {
  // 22.3.1: the allied clause is checked before the war and ends the procedure.
  if (italyAlliedToOttomans(G)) {
    const from = italyAllianceBox(G);
    setItalyAllianceBox(G, "neutral");
    log(G, actor, "italyOttomanWar", {result: "alliedNeutral", from, to: "neutral"});
    return true;
  }
  const bases = ottomanEasternMedNavalBases(G);
  const territories: ("tunisia" | "libya")[] = [];
  if (G.spaces.tunisia?.control === "OT") territories.push("tunisia");
  if (LIBYA_SPACES.some((space) => G.spaces[space]?.control === "OT")) territories.push("libya");
  if (bases.length === 0 || territories.length === 0 || hasOttomanItalianTruce(G)) {
    // "Treat this as a 5 result": the Kingdom table's 5–6 grant.
    grantItalianReinforcement(G);
    log(G, actor, "italyOttomanWar", {
      result: "treatedAs5",
      reason: bases.length === 0 ? "noBase" : territories.length === 0 ? "noTerritory" : "truce",
    });
    return true;
  }
  // 22.3.1: only ships on the main map (in port or in its naval boxes) modify the roll.
  const mainMapShips = Object.values(G.units).filter((unit) =>
    unit.space && unit.steps > 0 && isNavalKind(unit.kind) &&
    (SPACES[unit.space]?.submap === "main" || EUROPEAN_WATERS.has(unit.space)),
  );
  const italianNaval = mainMapShips.filter((unit) => unit.owner === "IT").length;
  const ottomanNaval = mainMapShips.filter((unit) => unit.owner === "OT").length;
  const ottomanAfricanArmy = Object.values(G.units).some((unit) =>
    unit.owner === "OT" && unit.space && unit.steps > 0 && isArmyKind(unit.kind) && SPACES[unit.space]?.region === "africa",
  );
  const drm = italianNaval - ottomanNaval + (ottomanAfricanArmy ? -2 : 0);
  const roll = die(ctx, 6) + drm;
  if (roll < 4) {
    log(G, actor, "italyOttomanWar", {result: "lost", roll, drm});
    return true;
  }
  const base = bases[0];
  if (interactive && territories.length > 1) {
    openDecision(
      G,
      ctx,
      decision(
        "italyOttomanWar",
        actor,
        `${POWER_DEFS[actor].name}: Italy won the Ottoman war; choose Tunisia or Libya`,
        territories.map((territory) => option(
          territory,
          territory === "tunisia" ? "Tunisia" : "Libya (Tripoli and Benghazi)",
          {stage: "territory", base, roll, drm},
          false,
          territory === "tunisia" ? "突尼斯" : "利比亚（的黎波里与班加西）",
        )),
        {stage: "territory", base, roll, drm},
        undefined,
        `${POWER_DEFS[actor].nameZh}：意大利赢得了对奥斯曼的战争；选择突尼斯或利比亚`,
      ),
    );
    return false;
  }
  applyItalyOttomanTerritory(G, actor, base, territories[0], roll, drm);
  return true;
};

/** Resolve the 7+ "Tunisia or Libya" choice opened after a won Ottoman war. */
export const resolveItalyOttomanTerritoryChoice = (
  G: ImperialElegyState,
  pending: PendingDecision,
  choice: string,
): boolean => {
  if (pending.context?.stage !== "territory") return false;
  if (choice !== "tunisia" && choice !== "libya") return false;
  const base = pending.context?.base;
  if (typeof base !== "string" || !ottomanEasternMedNavalBases(G).includes(base as SpaceId)) return false;
  if (choice === "tunisia" && G.spaces.tunisia?.control !== "OT") return false;
  if (choice === "libya" && !LIBYA_SPACES.some((space) => G.spaces[space]?.control === "OT")) return false;
  const roll = Number(pending.context?.roll ?? 0);
  const drm = Number(pending.context?.drm ?? 0);
  applyItalyOttomanTerritory(G, pending.power, base as SpaceId, choice, roll, drm);
  return true;
};

/**
 * 22.1.3: with both minors legal the live card asks the player (`italyTable`
 * returns false); a one-shot call keeps the printed-order auto-pick.
 */
export interface ItalyTableOptions {
  interactive?: boolean;
  /**
   * 22.1: the Italy Flashpoint dominator's optional -2 DRM for this roll. In the
   * live interactive path the dominator is asked ("apply" or "decline"); the
   * answer is passed back here so the table resolves with that choice.
   */
  dominatorDrm?: "apply" | "decline";
}

/** Keep the 22.1/22.3.1 roll for the public result dialog (every narrative row included). */
const recordItalyTableRoll = (
  G: ImperialElegyState,
  power: Power,
  table: "minor" | "kingdom",
  roll: number,
  drm: number,
  resultEn: string,
  resultZh: string,
  engineDefault = false,
): void => {
  G.italyTableReport = {
    id: `${table}:${G.turn}:${G.nextLogId}:${G.log.length}`,
    power,
    table,
    roll,
    drm,
    total: roll + drm,
    resultEn,
    resultZh,
    turn: G.turn,
    engineDefault,
  };
};

const grantItalianReinforcement = (G: ImperialElegyState): void => {
  const grants = (G.italyReinforcements ??= {armies: 0, squadrons: 0});
  // 22.3.1: "Italy permanently gains an additional reserve army", kept in the
  // Italian reserve holding box (`space: null`), never as a standing army.
  if (grants.armies < ITALIAN_RESERVE_ARMY_MAX) {
    grants.armies += 1;
    placeNonPlayerCounter(G, "IT", "italianArmy", null, 2);
  }
  // ... "and an additional naval unit": the printed row has room for two beyond
  // the single 22.2 squadron; an available port receives it.
  if (grants.squadrons < ITALIAN_EXTRA_NAVAL_MAX) {
    grants.squadrons += 1;
    placeNonPlayerCounter(G, "IT", "squadron", italianNavalDeploySpace(G), 2);
  }
};

/** The Italian Minor Power Table (22.1).  Returns false when a decision is open. */
export const italyTable = (
  G: ImperialElegyState,
  ctx: Ctx,
  actor: Power,
  options: ItalyTableOptions = {},
): boolean => {
  // 22.3.1: a unified Italy rolls the Kingdom of Italy table.  `unifyItaly`, the
  // scenario setups and the tabletop correction write both the persistent flag and
  // `flags.italyUnified`, so one reader must accept either; a save carrying only
  // one of them still gets the right table.
  if (isItalyUnified(G)) {
    const raw = die(ctx, 6);
    const drm = G.turn >= 5 ? 1 : 0;
    const roll = raw + drm;
    if (roll <= 2) {
      // Italy gains 2 neutral influence on the MPIT.
      recordItalyTableRoll(G, actor, "kingdom", raw, drm,
        "The King Vacillates — Italy gains 2 neutral influence on the MPIT",
        "国王犹豫不决 —— 意大利在 MPIT 上获得 2 点中立影响力");
      addItalyMpit(G, "neutral", 2);
    } else if (roll <= 4) {
      recordItalyTableRoll(G, actor, "kingdom", raw, drm,
        "Place an Italian control marker in an uncontrolled naval base",
        "在一个无控制的海军基地放置意大利控制标记");
      const bases = uncontrolledNavalBases(G);
      if (options.interactive === true && bases.length > 0) {
        openDecision(
          G,
          ctx,
          decision(
            "italyNavalBase",
            actor,
            `${POWER_DEFS[actor].name}: choose an uncontrolled naval base for Italy`,
            bases.map((space) => option(
              space,
              spaceLabel(space, "en"),
              undefined,
              false,
              spaceLabel(space, "zh_CN"),
            )),
            undefined,
            undefined,
            `${POWER_DEFS[actor].nameZh}：为意大利选择一个未控制的海军基地`,
          ),
        );
        return false;
      }
      if (bases.length > 0) setSpaceControl(G, bases[0], "IT");
    } else if (roll <= 6) {
      recordItalyTableRoll(G, actor, "kingdom", raw, drm,
        "Italy permanently gains an additional reserve army and an additional naval unit",
        "意大利永久获得 1 个额外预备军和 1 个额外海军单位");
      grantItalianReinforcement(G);
    } else {
      recordItalyTableRoll(G, actor, "kingdom", raw, drm,
        "Italy declares war on the Ottomans for an Eastern Mediterranean naval base and Tunisia or Libya",
        "意大利对奥斯曼宣战，以夺取一个东地中海海军基地以及突尼斯或利比亚");
      // 22.3.1: Italy declares war on the Ottomans for an Eastern Mediterranean
      // base and Tunisia or Libya; a missing target or truce is "treat as 5".
      return resolveItalyOttomanWar(G, ctx, actor, options.interactive === true);
    }
    return true;
  }
  // 22.1: "DRMs: The player who dominates the Italy Flashpoint may apply a -2
  // DRM" — the dominator is whoever lives controls the Flashpoint, not
  // necessarily the active roller. In the live interactive path that player is
  // asked whether to apply it; a deterministic call applies it when dominated.
  const italyDominator = flashpointController(G, "italy")[0] ?? null;
  if (
    options.interactive === true && italyDominator !== null &&
    options.dominatorDrm !== "apply" && options.dominatorDrm !== "decline"
  ) {
    openDecision(
      G,
      ctx,
      decision(
        "italyDominatorDrm",
        italyDominator,
        `${POWER_DEFS[italyDominator].name} dominates the Italy Flashpoint: apply a −2 DRM to ${POWER_DEFS[actor].name}'s roll on the Italian Minor Power Table?`,
        [
          option("apply", "Apply the −2 DRM", undefined, false, "应用 −2 DRM"),
          option("decline", "Do not apply it", undefined, false, "不应用修正"),
        ],
        {actor, required: true},
        undefined,
        `${POWER_DEFS[italyDominator].nameZh}支配意大利热点：是否对${POWER_DEFS[actor].nameZh}的意大利小国表掷骰应用 −2 DRM？`,
      ),
    );
    return false;
  }
  const drm = options.dominatorDrm === "apply" || (options.dominatorDrm === undefined && italyDominator !== null) ? -2 : 0;
  // The report marks the −2 as an engine default only when nobody was asked: a
  // dominator who answered "apply" chose it, and the dialog must not claim otherwise.
  const engineDefault = options.dominatorDrm === undefined && drm === -2;
  const raw = die(ctx, 6);
  if (engineDefault) reviewDefault(G, italyDominator ?? actor, "22.1", "italy-drm", `${raw} − 2 = ${raw + drm}`);
  const roll = raw + drm;
  if (roll <= 0) {
    // 22.1: "A Lost Dream" — remove the Italy card from the game.
    recordItalyTableRoll(G, actor, "minor", raw, drm,
      "A Lost Dream — remove the Italy card from the game",
      "失落的梦想 —— 将意大利牌移出游戏", engineDefault);
    removeCard(G, ITALY_TABLE_CARD);
    log(G, actor, "italyLostDream", {card: ITALY_TABLE_CARD});
    return true;
  }
  if (roll === 1) {
    recordItalyTableRoll(G, actor, "minor", raw, drm,
      "Uprising — Italian Rebels rise, or Italy unifies when no player holds an Italian space",
      "起义 —— 意大利叛军起事；若没有玩家控制意大利空间则意大利统一", engineDefault);
    // 22.1.1: with no player-controlled Italian space, Uprising unifies Italy
    // immediately; otherwise the Italian Rebels rise in an Italian space.
    if (italianPlayerControlledSpaces(G).length === 0) {
      unifyItaly(G, ctx, actor);
      return true;
    }
    // 22.1.1: "a player controlled space in Italy" — any player's space.
    const playerSpaces = italianPlayerControlledSpaces(G);
    const target = playerSpaces.length > 0 ? playerSpaces[0] : "piedmont";
    G.spaces[target].rebellion = {minor: ITALIAN_REBELS_MINOR, step: 0, rebels: []};
    const rebel = placeUnit(G, "REBEL:Italian", "rebelArmy", target, 2);
    G.spaces[target].rebellion.rebels.push(rebel.id);
    return true;
  }
  if (roll <= 3) {
    recordItalyTableRoll(G, actor, "minor", raw, drm,
      "Italian state petitions a foreign power for aid",
      "意大利国家向外国求援", engineDefault);
    // 22.1.2 Petition for aid: eligible only for a Sardinia-Piedmont / Two
    // Sicilies ally whose controller holds an Italian unification space; the +1
    // box marker applies even when no ally marker can be removed.
    placeItalianUnificationCardMarker(G, actor);
    const candidates = italianPetitionChoices(G);
    if (candidates.length > 1 && options.interactive === true) {
      openDecision(
        G,
        ctx,
        decision(
          "italianPetition",
          actor,
          `${POWER_DEFS[actor].name}: remove one allied Italian minor's marker`,
          candidates.map((candidate) => option(
            candidate.minor,
            `${candidate.minor} (${POWER_DEFS[candidate.player].name})`,
            {minor: candidate.minor, player: candidate.player},
            false,
            `${candidate.minor === "Sardinia-Piedmont" ? "撒丁-皮埃蒙特" : "两西西里王国"}（${POWER_NAMES_ZH[candidate.player]}）`,
          )),
          {minor: candidates[0]?.minor, player: candidates[0]?.player},
          undefined,
          `${POWER_DEFS[actor].nameZh}：移除一个盟友意大利小国的标记`,
        ),
      );
      return false;
    }
    if (candidates.length > 0) applyItalianPetition(G, candidates[0]);
    return true;
  }
  if (roll <= 5) {
    recordItalyTableRoll(G, actor, "minor", raw, drm,
      "Internal Italian War — the chosen Italian state gains 1 army, 1 squadron and a free neighbouring key",
      "意大利内战 —— 被选中的意大利国家获得 1 个军团、1 个分舰队及一个自由邻接关键区", engineDefault);
    // 22.1.3 Internal Italian War: when both minors border a free key the active
    // player chooses; the printed-order fallback stays for the one-shot path.
    const choices = italianInternalWarChoices(G);
    if (options.interactive === true && choices.length > 1) {
      openDecision(
        G,
        ctx,
        decision(
          "italianInternalWar",
          actor,
          `${POWER_DEFS[actor].name}: choose Sardinia-Piedmont or the Kingdom of the Two Sicilies`,
          choices.map((power) => option(
            power,
            power,
            undefined,
            false,
            power === "Sardinia-Piedmont" ? "撒丁-皮埃蒙特" : "两西西里王国",
          )),
          undefined,
          undefined,
          `${POWER_DEFS[actor].nameZh}：选择撒丁-皮埃蒙特或两西西里王国`,
        ),
      );
      return false;
    }
    applyInternalItalianWar(G);
    // 22.1.3: after the Internal Italian War gain, roll if a minor now holds 3+ Italian keys.
    checkItalianUnification(G, ctx, actor);
    return true;
  }
  recordItalyTableRoll(G, actor, "minor", raw, drm,
    "Nationalist Wave! — the chosen Italian state takes 2 uncontrolled Italian keys, then roll for unification",
    "民族主义浪潮！—— 被选中的意大利国家取得 2 个无玩家控制的意大利关键区，随后进行统一掷骰", engineDefault);
  // 22.1.4 Nationalist Wave: every table roll of 6 starts a fresh decision;
  // its minor and key stages are tracked by that decision, not a permanent flag.
  if (options.interactive === true) {
    openDecision(
      G,
      ctx,
      decision(
        "italianNationalistWave",
        actor,
        `${POWER_DEFS[actor].name}: choose the Italian minor for the Nationalist Wave`,
        ITALIAN_INTERNAL_WAR_POWERS.map((power) => option(
          power,
          power,
          {stage: "minor"},
          false,
          power === "Sardinia-Piedmont" ? "撒丁-皮埃蒙特" : "两西西里王国",
        )),
        {stage: "minor"},
        undefined,
        `${POWER_DEFS[actor].nameZh}：选择民族主义浪潮的意大利小国`,
      ),
    );
    return false;
  }
  const minor = ITALIAN_INTERNAL_WAR_POWERS[0];
  applyItalianNationalistWave(G, ctx, actor, minor, italianUncontrolledKeys(G, minor).slice(0, 2));
  return true;
};

/**
 * 22.1: answer the Italy Flashpoint dominator's optional -2 DRM decision and
 * resume the Minor Power Table roll with the chosen DRM.
 */
export const resolveItalyDominatorDrmChoice = (
  G: ImperialElegyState,
  ctx: Ctx,
  pending: PendingDecision,
  choice: string,
): boolean => {
  if (pending.kind !== "italyDominatorDrm") return false;
  if (choice !== "apply" && choice !== "decline") return false;
  const actor = pending.context?.actor;
  if (!isPower(actor)) return false;
  G.pending = null;
  italyTable(G, ctx, actor, {interactive: true, dominatorDrm: choice});
  return true;
};

export const italianUnificationRoll = (G: ImperialElegyState, ctx: Ctx, actor: Power): boolean => {
  if (isItalyUnified(G)) return false;
  const italian = Object.values(SPACES).filter((s) => s.flashpoints?.includes("italy"));
  const playerControlled = italian.filter((s) => isPower(G.spaces[s.id].control)).length;
  const minorControls = new Map<string, number>();
  for (const s of italian) {
    const c = G.spaces[s.id].control;
    if (c !== null && !isPower(c)) minorControls.set(c, (minorControls.get(c) ?? 0) + 1);
  }
  const maxMinor = Math.max(0, ...minorControls.values());
  // 22.1.2: the one +1 card marker in the Italian unification box; 22.1.5's
  // example prints the marker as the winner's card, never a roll DRM.
  const petitionMarker = 0;
  let roll = die(ctx, 6) + (playerControlled === 0 ? 2 : 0) + maxMinor + petitionMarker;
  if (roll >= 7) {
    unifyItaly(G, ctx, actor);
    return true;
  }
  return false;
};

/**
 * 22.1.3 only: after an Internal Italian War the chosen minor takes its free
 * key, and "If Sardinia-Piedmont or the Kingdom of the Two Sicilies now
 * controls 3 or more Italian keys, roll for Italian Unification."  This is the
 * only printed trigger besides 22.1.4's wave and 13.2.1's war victory; it is
 * not repeated at action-impulse ends.
 */
export const checkItalianUnification = (G: ImperialElegyState, ctx: Ctx, actor?: Power): boolean => {
  if (isItalyUnified(G)) return false;
  const italian = Object.values(SPACES).filter((s) => s.flashpoints?.includes("italy"));
  // 22.1.3: "If Sardinia-Piedmont or the Kingdom of the Two Sicilies now
  // controls 3 or more Italian keys" — one minor alone must hold the three, as
  // 22.1.5's per-minor roll bonus reads it.
  const perMinor = new Map<string, number>();
  for (const s of italian) {
    const c = G.spaces[s.id].control;
    if (c === "Sardinia-Piedmont" || c === "Two Sicilies") {
      perMinor.set(c, (perMinor.get(c) ?? 0) + 1);
    }
  }
  const bestMinor = Math.max(0, ...perMinor.values());
  if (bestMinor < 3) return false;
  return italianUnificationRoll(G, ctx, actor ?? G.activePower);
};

export const unifyItaly = (G: ImperialElegyState, ctx: Ctx, actor: Power): void => {
  if (isItalyUnified(G)) return;
  G.persistent.italyUnified = true;
  G.flags.italyUnified = true;
  G.persistent.italyUnifiedAt = G.turn;
  // 8.5: a unified Italy gets its own MPIT column at the printed 1 neutral
  // (legacy saves keep their persistent markers through `italyMpitOf`).
  if (G.italyMpit === undefined) {
    const existing = italyMpitOf(G);
    G.italyMpit = existing.te + existing.ta + existing.neutral > 0 ? existing : {te: 0, ta: 0, neutral: 1};
  }
  const italian = Object.values(SPACES).filter((s) => s.flashpoints?.includes("italy"));
  for (const s of italian) {
    // 22.2: every unification space not controlled by a player joins Italy
    // (Rome, the Papal capital, included).
    const control = G.spaces[s.id].control;
    if (control === null || control === undefined || !isPower(control)) {
      // 15.3: an enemy occupation survives the political unification and still
      // keeps redeployment out of that space.
      setSpaceControl(G, s.id, "IT", {preserveOccupation: true});
    }
    G.spaces[s.id].influence = null;
    G.spaces[s.id].diplomacy = null;
    G.spaces[s.id].diplomacyExtra = undefined;
    G.spaces[s.id].ally = null;
  }
  for (const id of Object.keys(G.units)) {
    const u = G.units[id];
    if (ITALIAN_MINOR_POWERS.has(String(u.owner))) removeUnit(G, id);
  }
  // 22.2: "All Italian minor powers cease to exist" — permanently eliminated.
  const eliminated = new Set(G.eliminatedMinors ?? []);
  for (const minor of ITALIAN_MINOR_POWERS) eliminated.add(minor);
  G.eliminatedMinors = [...eliminated];
  if (G.nonPlayerBuildBox) {
    G.nonPlayerBuildBox.minors = G.nonPlayerBuildBox.minors.filter((entry) => !ITALIAN_MINOR_POWERS.has(entry));
  }
  // 22.2: "Place the Italian alliance marker in the neutral box of the alliance track".
  setItalyAllianceBox(G, "neutral");
  // 22.2/22.4: three standing armies and one naval squadron, placed by the
  // printed Italian redeployment (Rome plus the frontier spaces).
  redeployItaly(G, ctx);
  log(G, actor, "italyUnified", {});
};

/**
 * Apply the loss for a lost key (33.2/33.5) through `changeStability`, so RU's
 * Scorched Earth absorbs the first GW loss and AU/FR's changes stay inert; a
 * retaken or still-controlled key, unknown space or eliminated power loses nothing.
 */
export const applyKeyLoss = (
  G: ImperialElegyState,
  power: Power,
  spaceId: SpaceId,
  ctx?: Ctx,
): number => {
  if (!isPower(power) || !G.powers[power] || G.powers[power].eliminated) return 0;
  const def = SPACES[spaceId];
  const state = G.spaces[spaceId];
  if (!def || !state) return 0;
  if (!isKeySpace(spaceId)) return 0;
  // Already retaken/held: no loss to apply. An enemy occupation (GW advance)
  // leaves `control` unchanged, so it still counts as a loss.
  if (ownsKey(G, spaceId, power) && (!isPower(state.occupiedBy) || state.occupiedBy === power)) return 0;
  return changeStability(G, power, -1, ctx, {cause: "keyLoss", space: spaceId});
};

const isKeySpace = (spaceId: SpaceId): boolean => {
  const type = SPACES[spaceId]?.type;
  return type === "key" || type === "capital" || type === "subcapital";
};

/**
 * Rule 30.0: the keys whose loss moves GW stability — a main-map territorial key
 * or a power's own home key on the Asia/Africa submaps.
 */
export const gwStabilityKey = (G: ImperialElegyState, spaceId: SpaceId, power: Power): boolean => {
  const def = SPACES[spaceId];
  if (!def || !isKeySpace(spaceId)) return false;
  // A71 can turn the printed Egyptian territorial key into a colonial home key,
  // so the live classification decides 30.0 rather than a static read.
  if (def.submap === "main") return keyTypeForPower(G, spaceId, power) === "territorial";
  if (def.submap === "africa" || def.submap === "asia") {
    // Events can add a home space on a submap (A81 makes Central Asia a Russian
    // home), so 30.0's "own home key" clause follows `homeOverride` too.
    return def.home === power || G.spaces[spaceId]?.homeOverride === power;
  }
  return false;
};

/** Who currently holds a space for 30.0: an occupier, otherwise the controller. */
export const keyHolder = (G: ImperialElegyState, spaceId: SpaceId): Power | null => {
  const state = G.spaces[spaceId];
  if (!state) return null;
  if (isPower(state.occupiedBy)) return state.occupiedBy;
  return isPower(state.control) ? state.control : null;
};

/**
 * Rule 30.0 for a land capture: the previous holder loses 1 for a 30.0 key
 * (through `applyKeyLoss`) and the captor gains 1 on recapturing one it controls.
 */
export const applyGwKeyCapture = (
  G: ImperialElegyState,
  spaceId: SpaceId,
  previousHolder: Power | null,
  captor: Power,
  ctx?: Ctx,
  previousControl = G.spaces[spaceId]?.control,
): {loser: number; captor: number} => {
  const result = {loser: 0, captor: 0};
  if (!G.gw?.active) {
    // 15.6: outside the GW a capture can knock a player ally out of a limited
    // war; record it now so a later recapture cannot erase the 16.1.6 option.
    recordWarKnockoutCapture(G, spaceId, captor);
    return result;
  }
  if (previousHolder === null || previousHolder === captor) return result;
  // Only the controller loses the key: an occupier driven out of an enemy key
  // loses nothing (the owner's recapture is handled below).
  if (
    previousControl === previousHolder &&
    gwStabilityKey(G, spaceId, previousHolder) &&
    G.gw.belligerents.includes(previousHolder)
  ) {
    // 33.6 Local Autonomy: "during the GW, OT does not lose stability for losing
    // Tunisia or Tripoli." The clause exempts the loss only — the captor's +1 for
    // recapturing a key it once held still follows 30.0 below.
    if (previousHolder === "OT" && OT_AUTONOMY_KEYS.has(spaceId)) {
      log(G, "OT", "gwKeyLossExempt", {space: spaceId, by: captor});
    } else {
      result.loser = applyKeyLoss(G, previousHolder, spaceId, ctx);
      log(G, previousHolder, "gwKeyLost", {space: spaceId, by: captor, stability: result.loser});
    }
  }
  if (G.spaces[spaceId]?.control === captor && gwStabilityKey(G, spaceId, captor) && !G.powers[captor]?.eliminated) {
    result.captor = changeStability(G, captor, 1, ctx);
    log(G, captor, "gwKeyRecaptured", {space: spaceId});
  }
  return result;
};

/**
 * 25.6/25.6.1 host lookup for a National Will EC: the first army the rule names —
 * a reserve army in the holding box, else a standing army on the map.
 */
const firstOwnArmy = (
  G: ImperialElegyState,
  power: Power,
  where: {inBox?: boolean; onMap?: boolean},
): {id: string; space: SpaceId | null} | null => {
  if (where.inBox === true) {
    for (const id of G.powers[power].reserves) {
      const unit = G.units[id];
      // A reserve army is the holding box's printed resident; the `army` clause
      // stays for saves written before 25.6's bonus counter was typed.
      if (unit && unit.owner === power && (unit.kind === "reserveArmy" || unit.kind === "army")) {
        return {id, space: unit.space ?? null};
      }
    }
  }
  if (where.onMap === true) {
    for (const [id, unit] of Object.entries(G.units)) {
      if (unit.owner === power && isArmyKind(unit.kind) && unit.kind !== "rebelArmy"
        && unit.space !== null && unit.space !== undefined) {
        return {id, space: unit.space};
      }
    }
  }
  return null;
};

/** 25.4: "If a player enters the GW at 0 stability that player immediately gains 1 stability." */
export const grantOutbreakStability = (G: ImperialElegyState, power: Power): void => {
  if (G.gw?.active !== true) return;
  if (!G.gw.belligerents.includes(power)) return;
  if (G.powers[power].eliminated) return;
  if (G.powers[power].stability <= 0) {
    changeStability(G, power, 1, undefined as never);
    log(G, power, "outbreakStabilityGrant", {});
  }
};

/** 25.2.2: the choice an interactive outbreak still owes the alliance that has players. */
interface AllianceTargetPlan {
  side: "te" | "ta";
  candidates: Power[];
}

/** 25.2.2: "Shift the chosen player into the opposing alliance committed boxes". */
const commitAllianceTarget = (G: ImperialElegyState, target: Power, side: "te" | "ta"): void => {
  G.powers[target].alliance = side === "te" ? "teCommitted" : "taCommitted";
  log(G, undefined, "gwAllianceTarget", {target, side});
};

const formAlliances = (
  G: ImperialElegyState,
  ctx: Ctx,
  options: {interactive?: boolean} = {},
): AllianceTargetPlan | null => {
  const te = POWERS.filter((p) => G.powers[p].alliance === "teAligned" || G.powers[p].alliance === "teCommitted");
  const ta = POWERS.filter((p) => G.powers[p].alliance === "taAligned" || G.powers[p].alliance === "taCommitted");
  if (te.length === 0 && ta.length === 0) {
    // 25.2.2: neither alliance has a player - roll a die for a pair of enemies.
    // The roll must be a real die: keying it on the constant setup seed made
    // the pair always GE vs FR.
    const roll = die(ctx, 6);
    const pairs: [Power, Power][] = [["GE", "FR"], ["FR", "UK"], ["UK", "RU"], ["RU", "OT"], ["OT", "AU"], ["AU", "GE"]];
    const [a, b] = pairs[(roll - 1) % pairs.length];
    // 25.2.2: "Shift the two powers into opposing alliance committed boxes" —
    // the second power goes to the opposite box of the first, not to the same
    // GE-keyed box that left rolls 2-5 with an empty Triple Alliance.
    const aBox = a === "GE" ? "taCommitted" : "teCommitted";
    G.powers[a].alliance = aBox;
    G.powers[b].alliance = aBox === "taCommitted" ? "teCommitted" : "taCommitted";
    G.powers[a].mpit = {te: 0, ta: 1, neutral: 0};
    G.powers[b].mpit = {te: 1, ta: 0, neutral: 0};
    log(G, undefined, "gwAllianceRoll", {roll, first: a, second: b});
  } else if (te.length === 0 || ta.length === 0) {
    // 25.2.2: "the alliance with players declares war on a player of their choice
    // (roll a die to break a dispute)".  The choice belongs to that alliance's
    // players, so an interactive table is asked (the run opens the decision and
    // only rolls when nobody answers); bots and direct callers let the die decide.
    const neutrals = POWERS.filter((p) => G.powers[p].alliance === "neutral");
    if (neutrals.length > 0) {
      const side: "te" | "ta" = te.length === 0 ? "te" : "ta";
      if (options.interactive === true && neutrals.length > 1) return {side, candidates: neutrals};
      const start = snapshotBoard(G, neutrals, []);
      const target = neutrals[die(ctx, neutrals.length) - 1];
      commitAllianceTarget(G, target, side);
      if (neutrals.length > 1) reviewDefault(G, undefined, "25.2.2", "outbreak-target", target, start);
    }
  }
  return null;
};

/**
 * Crisis Table context for the Outbreak Step: 25.3 blames Italy only "based on the
 * Crisis Table Result", so the real blamed power travels with the outbreak.
 */
export interface CrisisOutbreakInfo {
  /** Printed "Event — Incident — Result" label, for the log. */
  label?: string;
  /** The power blamed by the table; "IT" means a unified Italy is blamed. */
  blame?: Power | "IT" | null;
  /** Set when a minor power (not a player) was named as the bordering nation. */
  blameMinor?: string | null;
  /**
   * 23.3: the alliance opposing the targeted player.  A blamed Italy shifts into
   * and joins this alliance, so it travels with the blame.
   */
  alliance?: "te" | "ta" | null;
}

/**
 * 32.5: player units displace out of rebel spaces at the GW start — land to the
 * closest friendly space with a LoC (5.7), naval to an adjacent box, else removed.
 */
export const displaceUnitsFromRebelSpaces = (G: ImperialElegyState): number => {
  let moved = 0;
  for (const [space, state] of Object.entries(G.spaces)) {
    if (!state.rebellion) continue;
    for (const unitId of [...(state.units ?? [])]) {
      const unit = G.units[unitId];
      if (!unit) continue;
      if (unit.owner.startsWith("REBEL:")) continue;
      const power = isPower(unit.owner) ? unit.owner : minorController(G, unit.owner);
      let target: SpaceId | null = null;
      if (unit.naval === true) {
        target = neighboursOf(space).find((id) => SPACES[id]?.type === "navalBox") ?? null;
      } else if (power !== null) {
        target = displacementTargetForLoc(G, power, space);
      }
      if (target === null) {
        removeUnit(G, unitId);
        continue;
      }
      state.units = (state.units ?? []).filter((id) => id !== unitId);
      G.spaces[target].units.push(unitId);
      unit.space = target;
      moved += 1;
    }
  }
  return moved;
};

export interface OutbreakOptions {
  /**
   * Run the 25.5/25.6/25.6.1 choices as decisions rather than deterministic
   * fallbacks (`completeCrisis` passes true; bots and direct callers do not).
   */
  interactive?: boolean;
}

export const outbreakGreatWar = (
  G: ImperialElegyState,
  ctx: Ctx,
  actor: Power,
  incident: string,
  crisis?: CrisisOutbreakInfo,
  opts: OutbreakOptions = {},
): void => {
  if (G.gw?.active) return;
  // A110 Extreme Militarism: "If the Great War does not occur you receive -1 VP
  // for playing this event" — the GW is occurring, so refund every provisional
  // charge recorded before the outbreak.
  for (const power of POWERS) {
    const charges = Number(G.flags[`extremeMilitarism_${power}`] ?? 0);
    if (charges > 0) {
      G.powers[power].vp += charges;
      delete G.flags[`extremeMilitarism_${power}`];
      log(G, power, "extremeMilitarismRefund", {count: charges});
    }
  }
  // 25.3: a unified Italy's Alliance Track chit outlives the pre-war state and
  // `G.gw` is replaced below, so read it as a plain value first.
  const italyChit = italyAllianceBox(G);
  G.wtt = 5;
  // 25.1 discard all action cards (including home cards).
  discardCpChainsAtActionEnd(G);
  for (const p of POWERS) {
    for (const card of [...G.powers[p].hand]) discardCard(G, p, card, "gwOutbreakDiscard");
    G.powers[p].homeCards.forEach((id) => {
      if (!G.removed.includes(id) && !G.discard.includes(id)) G.discard.push(id);
    });
    G.powers[p].homeCards = [];
    G.powers[p].selectedHomeCard = null;
    delete G.powers[p].flags.homeCardThisTurn;
  }
  const allianceTarget = formAlliances(G, ctx, {interactive: opts.interactive === true});
  const te = POWERS.filter((p) => sideOf(G, p) === "te");
  const ta = POWERS.filter((p) => sideOf(G, p) === "ta");
  const neutrals = POWERS.filter((p) => sideOf(G, p) === null);
  // GW-01's "pre-GW player ally" clause: preserve each minor's pre-war ally marker
  // before the GW can replace it.  The empty string still marks the snapshot as taken.
  const preMinorAllies: string[] = [];
  for (const [minor, home] of Object.entries(MINOR_POWER_HOMES)) {
    const homeAlly = G.spaces[home]?.ally;
    const alt = Object.values(G.spaces).find((state) => state.control === minor && isPower(state.ally));
    const ally = isPower(homeAlly) ? homeAlly : alt?.ally;
    if (isPower(ally)) preMinorAllies.push(`${home}:${ally}`);
  }
  G.flags.preGwMinorAllies = preMinorAllies.join(",");
  G.gw = {
    active: true,
    turn: 0,
    order: [],
    belligerents: [...te, ...ta],
    neutrals,
    te,
    ta,
    usIn: false,
    italyIn: false,
    usStability: 3,
    usManpower: 3,
    usBudget: 4,
    italyStability: 3,
    italyManpower: 3,
    italyBudget: 2,
    italyAlliance: italyChit,
    trenches: {},
    lastColonialWar: null,
    victor: null,
    outbreakDone: false,
    nationalWillDone: false,
    bonusImpulses: [],
  };
  // 33.1 Imperial Germany: the outbreak skips the end phase, so pay any pending
  // one-time +1 now; the GW's frozen manpower must not silently drop it.
  grantImperialGermanyManpower(G);
  // 25.4: "If a player enters the GW at 0 stability that player immediately gains
  // 1 stability."  The grant reads `G.gw.belligerents`, so it runs after the roster
  // above is built; before this move it was called while `G.gw` was still undefined
  // and silently did nothing at the outbreak (only 29.3's join path was live).
  for (const power of POWERS) grantOutbreakStability(G, power);
  // 33.2 Rapid Deployment: the UK entered the GW as a belligerent. 33.1 Superior
  // Staff Work: a fresh GW re-arms GE's one free first-impulse deploy.
  if (G.gw.belligerents.includes("UK")) grantRapidDeployment(G, "gw");
  delete G.powers.GE.flags.superiorStaffWorkGwUsed;
  delete G.powers.GE.flags.superiorStaffWorkGwFirst;
  // 33.6 Jihad: the Ottomans gain 3 Jihad markers at the start of the GW;
  // markers already gained from OT's Jihad home card are kept.
  G.powers.OT.jihad = (G.powers.OT.jihad ?? 0) + 3;
  log(G, "OT", "jihadMarkersGained", {markers: 3, total: G.powers.OT.jihad});
  // 25.3: Italy's own chit decides whether a unified Italy joins at the outbreak;
  // it runs after 25.2's alliances and before the turn order (26.3), so its slot
  // lands after the player slots.
  resolveItalyAtOutbreak(G, ctx, incident, actor, crisis);
  // 32.5: any player units sharing a rebel space displace at the outbreak.
  const displacedFromRebels = displaceUnitsFromRebelSpaces(G);
  if (displacedFromRebels > 0) log(G, undefined, "rebelDisplacement", {count: displacedFromRebels});
  G.persistent.italyAlliance = G.gw.italyAlliance ?? "neutral";
  G.flags.gwOutbreakItalyResolved = true;
  // 33.5 The Second Rome: "Controlling Istanbul at the end of the game and/or
  // the start of the GW gives Russia 2 VPs." The end-of-game half is scored by
  // `victory.scoreGame`; this start-of-GW checkpoint runs before 25.5/25.6.
  if (G.spaces.istanbul?.control === "RU" && controlCountsForScoring(G, "istanbul")) {
    G.powers.RU.vp += 2;
    G.powers.RU.outbreakSecondRomeVp = 2;
    log(G, "RU", "secondRomeVp", {vp: 2});
  }
  // 25.5–25.6.1: the printed outbreak choices, driven by a serializable
  // `OutbreakRun` that `advanceOutbreak` walks one decision at a time; a bot (or
  // a direct caller) lets the run take the printed deterministic pick.
  const run: OutbreakRun = {
    actor,
    incident,
    crisis: crisis ?? null,
    interactive: opts.interactive === true,
    // 25.2.2: the alliance with players still has to name its enemy.
    stage: allianceTarget === null ? "topup" : "target",
    ...(allianceTarget === null ? {} : {targetSide: allianceTarget.side, targetCandidates: allianceTarget.candidates}),
    topUpIndex: 0,
    ecDone: false,
    bandsLeft: 0,
    willPhase: "ec",
    willIndex: 0,
    usedTracks: [],
    ukOutbreakArmies: 0,
    te,
    ta,
    neutrals,
  };
  advanceOutbreak(G, ctx, run);
};

/** 25.6's three display tracks, in the printed panel order. */
type BoostTrack = "stability" | "industry" | "manpower";

/**
 * The serializable Outbreak Step run (25.5, 25.6, 25.6.1): interactive seats get
 * one pending decision per printed choice, resumed from the same stage; the
 * irreversible first half (25.1–25.4, 32.5, 33.5) has already run.
 */
export interface OutbreakRun {
  actor: Power;
  incident: string;
  crisis: CrisisOutbreakInfo | null;
  /** A human seat may answer the printed choices; bots and direct calls may not. */
  interactive: boolean;
  /** Which part of 25.2.2/25.5/25.6 the run is in. */
  stage: "target" | "topup" | "score" | "will" | "ukArmies" | "done";
  /** 25.2.2: the alliance with players names the neutral it declares on. */
  targetSide?: "te" | "ta";
  /** 25.2.2: the neutrals the open `gwOutbreakTarget` decision offers. */
  targetCandidates?: Power[];
  /** 25.5: seat index into POWERS for the top-up loop. */
  topUpIndex: number;
  /** 25.5: round number within the current seat's top-up (1-based). */
  topUpRound?: number;
  /** The goals just drawn by the open `outbreakGoal` decision. */
  pendingDrawn?: string[];
  /** 25.5: round metadata carried with the open top-up decision. */
  pendingRound?: number;
  pendingShort?: boolean;
  /** 25.6: whether the current power's EC has already been placed. */
  ecDone: boolean;
  /** 25.6: track boosts still owed to the current power. */
  bandsLeft: number;
  /** 25.6: `ec` places the EC (and reads the bands), `boost` spends them. */
  willPhase: "ec" | "boost";
  /** 25.6: seat index into POWERS for the National Will loop. */
  willIndex: number;
  /** 25.6: tracks already boosted this step ("cannot boost the same track twice"). */
  usedTracks: BoostTrack[];
  /** 25.6.1: bonus UK armies earned from maxed boosts (placed at GW turn 1). */
  ukOutbreakArmies: number;
  te: Power[];
  ta: Power[];
  neutrals: Power[];
}

/** Read the Outbreak run off an open decision; null for a legacy or unrelated pending. */
export const outbreakRunOf = (pending: PendingDecision): OutbreakRun | null => {
  const raw = pending.context?.outbreak;
  if (raw === null || typeof raw !== "object") return null;
  const run = raw as unknown as OutbreakRun;
  return typeof run.stage === "string" && Array.isArray(run.usedTracks) ? run : null;
};

export const refreshOutbreakAlliances = (G: ImperialElegyState): void => {
  const gw = G.gw;
  if (!gw?.active || gw.turn !== 0) return;
  const living = POWERS.filter(power => !G.powers[power].eliminated);
  gw.te = living.filter(power => allianceOf(G.powers[power].alliance) === "te");
  gw.ta = living.filter(power => allianceOf(G.powers[power].alliance) === "ta");
  gw.neutrals = living.filter(power => G.powers[power].alliance === "neutral");
  gw.belligerents = [...gw.te, ...gw.ta];
  const run = G.pending && outbreakRunOf(G.pending);
  if (run) Object.assign(run, {te: [...gw.te], ta: [...gw.ta], neutrals: [...gw.neutrals]});
  if (gw.outbreakDone && G.phase === "gwPlanning") {
    rebuildGwOrder(G);
    const index = gw.order.findIndex(isPower);
    const first = gw.order[index];
    if (isPower(first)) {
      G.activePower = first;
      G.turnIndex = index;
    }
  }
};

/** 25.5's deterministic pick for an unattended seat: the highest printed VP. */
const highestVpGoal = (drawn: readonly string[]): string =>
  drawn.reduce(
    (best, id) => ((GOALS_BY_ID[id]?.vp ?? 0) > (GOALS_BY_ID[best]?.vp ?? 0) ? id : best),
    drawn[0],
  );

/** 25.5: a drawn goal's option label with its printed VP (partial VP included). */
const topUpGoalLabel = (id: string, locale: "en" | "zh_CN"): string => {
  const goal = GOALS_BY_ID[id];
  if (!goal) return id;
  const vp = goal.partialVp !== undefined ? `${goal.vp} VP / ${goal.partialVp} VP` : `${goal.vp} VP`;
  return locale === "zh_CN" ? `${goal.titleZh}（${vp}）` : `${goal.title} (${vp})`;
};

/** 25.5: the held goals and rounds still needed, shown in the top-up prompt. */
const topUpPrompt = (held: number, actual: number, short: boolean): {en: string; zh: string} => {
  const needed = Math.max(0, 3 - held);
  const shortEn = short ? ` (NG deck has only ${actual})` : "";
  const shortZh = short ? `（牌堆仅有 ${actual} 张）` : "";
  return {
    en: `Draw ${actual} National Goal${actual === 1 ? "" : "s"} and keep one — you hold ${held}/3; ${needed} more to score${shortEn} (25.5).`,
    zh: `抽 ${actual} 张国家目标并保留 1 张——当前持有 ${held}/3 张，还需补 ${needed} 张${shortZh}（25.5）。`,
  };
};

/**
 * 25.5: keep one of the drawn goals, return the rest to the NG deck after the
 * choice, and log the round. The drawn cards were held out of the deck while
 * the decision was open; only the unkept ones return here.
 */
const applyGoalKeep = (
  G: ImperialElegyState,
  power: Power,
  drawn: readonly string[],
  keep: string,
  round = 1,
  short = false,
): void => {
  const p = G.powers[power];
  const returned = drawn.filter((id) => id !== keep);
  p.goals.push(keep);
  p.goalDeck.push(...returned);
  log(G, power, "outbreakGoalTopUp", {
    goal: keep,
    drawn: drawn.length,
    drawnGoals: drawn.join(","),
    returnedGoals: returned.join(","),
    goals: p.goals.length,
    round,
    short,
  });
};

/** 25.5/25.6: the VP total read at the outbreak; 25.5 snapshots stability once scored. */
const outbreakAdjustedVp = (G: ImperialElegyState, power: Power): number => {
  const p = G.powers[power];
  return p.vp + (p.outbreakStabilityVp ?? stabilityVp(G, power)) + colonialKeysVp(G, power);
};

/** 25.6: one display track boost; returns the bonus UK army it granted (0 or 1). */
const applyBoost = (G: ImperialElegyState, power: Power, track: BoostTrack, ctx: Ctx): number => {
  const p = G.powers[power];
  if (track === "stability") {
    // A stability gain goes through changeStability so a future characteristic
    // that reacts to gains (or the elimination check) is not bypassed.
    if (p.stability < stabilityMaxOf(power)) changeStability(G, power, 1, ctx);
    else return grantBoostReserveArmy(G, power);
  } else if (track === "industry") {
    // Each display stops at its own printed industry box (GE's is 7).
    if (p.industry < maxIndustryOf(G, power)) p.industry += 1;
    else return grantBoostReserveArmy(G, power);
  } else if (p.manpower < manpowerCeilingOf(power)) {
    p.manpower += 1;
  } else {
    return grantBoostReserveArmy(G, power);
  }
  return 0;
};

/** Every on-map army of `power` (25.6.1's "an on map army of their choice"). */
const onMapArmiesOf = (G: ImperialElegyState, power: Power): {id: string; space: SpaceId}[] => {
  const out: {id: string; space: SpaceId}[] = [];
  for (const [id, unit] of Object.entries(G.units)) {
    if (unit.owner === power && isArmyKind(unit.kind) && unit.kind !== "rebelArmy"
      && unit.space !== null && unit.space !== undefined) {
      out.push({id, space: unit.space});
    }
  }
  return out;
};

/** Whether a display track is already at its printed top box. */
const trackMaxed = (G: ImperialElegyState, power: Power, track: BoostTrack): boolean => {
  const p = G.powers[power];
  if (track === "stability") return p.stability >= stabilityMaxOf(power);
  if (track === "industry") return p.industry >= maxIndustryOf(G, power);
  return p.manpower >= manpowerCeilingOf(power);
};

/** 25.6's bands: an EC at 3, plus one track boost per 5/7/9 threshold. */
const willBandsOf = (G: ImperialElegyState, power: Power): number => {
  const vp = outbreakAdjustedVp(G, power);
  return (vp >= 5 ? 1 : 0) + (vp >= 7 ? 1 : 0) + (vp >= 9 ? 1 : 0);
};

const boostTrackLabel = (track: BoostTrack, maxed: boolean): string => {
  const base = track === "stability" ? "Stability" : track === "industry" ? "Industry" : "Manpower";
  return maxed ? `${base} (maxed: bonus reserve army)` : base;
};

const boostTrackLabelZh = (track: BoostTrack, maxed: boolean): string => {
  const base = track === "stability" ? "稳定" : track === "industry" ? "工业" : "人力";
  return maxed ? `${base}（已满：奖励预备军）` : base;
};

/**
 * 25.6/25.6.1: place the National Will EC for one power, or open the UK's
 * on-map-host choice ("pending"), resumed through `resolveOutbreakPending`.
 */
const placeNationalWillEc = (
  G: ImperialElegyState,
  ctx: Ctx,
  power: Power,
  run: OutbreakRun,
): "pending" | "placed" => {
  // 4.2: the gain is still a physical EC counter; a player already holding its
  // whole pool gains nothing and is told so.
  const room = counterRemaining(G, power, "eliteCorps");
  if (room !== null && room <= 0) {
    log(G, power, "nationalWillEcLimited", {});
    return "placed";
  }
  if (power === "UK") {
    // 25.6.1: a UK EC "is attached to an on map army of their choice" — ask when
    // more than one army could host it.
    const armies = onMapArmiesOf(G, "UK");
    if (run.interactive && !isBotPower(G, "UK") && armies.length > 1) {
      openDecision(G, ctx, decision(
        "nationalWillEcHost",
        power,
        "Choose the on-map army for the National Will Elite Corps",
        // The option id names the unit (the board's `unit:<id>` prefix keeps
        // the generic unit label from hiding which space each army sits in).
        armies.map((army) => {
          const full = (G.units[army.id]?.steps ?? 1) > 1;
          const where = SPACES[army.space]?.name ?? army.space;
          const whereZh = SPACES[army.space]?.nameZh ?? army.space;
          return option(
            `unit:${army.id}`,
            `${where} — ${full ? "full" : "reduced"}`,
            {space: army.space, unit: army.id},
            false,
            `${whereZh} — ${full ? "满编" : "减员"}`,
          );
        }),
        {outbreak: run},
        undefined,
        "选择全国意志精锐军附着的场上军团",
      ));
      return "pending";
    }
    if (armies.length === 0) {
      log(G, power, "nationalWillEcUnhosted", {});
      return "placed";
    }
    const host = armies[0];
    placeNationalWillEcAt(G, power, host);
    return "placed";
  }
  // 25.6: "ECs gained during this step are attached to ... reserve armies in
  // players' reserve armies holding box": the box resident is the printed host,
  // a standing army the fallback when it is empty.
  const host = firstOwnArmy(G, power, {inBox: true}) ?? firstOwnArmy(G, power, {onMap: true});
  if (host === null) {
    // Nothing printed can host the EC, so no counter is created (a host-less one
    // would sit invisible in the box forever).
    log(G, power, "nationalWillEcUnhosted", {});
    return "placed";
  }
  placeNationalWillEcAt(G, power, host);
  return "placed";
};

/** Place an EC attached to `host` and log it (25.6 / 25.6.1). */
const placeNationalWillEcAt = (
  G: ImperialElegyState,
  power: Power,
  host: {id: string; space: SpaceId | null},
): void => {
  const ec = placeUnit(G, power, "eliteCorps", host.space, 1, {attachedTo: host.id});
  log(G, power, "nationalWillEc", {space: ec.space ?? null});
};

/**
 * 25.5–25.6.1: advance the Outbreak run; "done" once the tail (25.6.2, 25.7, log,
 * gwPlanning) runs. Re-entry at the same stage never double-applies.
 */
/** 25.2.2: after the target joins, the gw rosters (and the run's copies) follow. */
const syncOutbreakAlliances = (G: ImperialElegyState, run: OutbreakRun): void => {
  refreshOutbreakAlliances(G);
  run.te = [...(G.gw?.te ?? [])];
  run.ta = [...(G.gw?.ta ?? [])];
  run.neutrals = [...(G.gw?.neutrals ?? [])];
};

const advanceOutbreak = (G: ImperialElegyState, ctx: Ctx, run: OutbreakRun): "pending" | "done" => {
  for (;;) {
    if (run.stage === "target") {
      // 25.2.2: "the alliance with players declares war on a player of their choice
      // (roll a die to break a dispute)" — an interactive table chooses; the die
      // is only the tie-breaker (and the bots/unattended fallback).
      const side = run.targetSide;
      const candidates = (run.targetCandidates ?? []).filter(
        (power) => isPower(power) && G.powers[power].alliance === "neutral" && !G.powers[power].eliminated,
      );
      if ((side !== "te" && side !== "ta") || candidates.length === 0) {
        delete run.targetSide;
        delete run.targetCandidates;
        run.stage = "topup";
        continue;
      }
      // `side` is where the target JOINS (the empty alliance); the seat that answers
      // belongs to the alliance that has players — the opposite one.
      const choosers = side === "te" ? G.gw?.ta ?? [] : G.gw?.te ?? [];
      const owner = seatOrderOf(choosers)[0];
      if (run.interactive && owner !== undefined && !isBotPower(G, owner)) {
        openDecision(
          G,
          ctx,
          decision(
            "gwOutbreakTarget",
            owner,
            "25.2.2: your alliance declares war on a player of your choice — choose the target.",
            candidates.map((power) =>
              option(power, POWER_DEFS[power].name, undefined, false, POWER_NAMES_ZH[power]),
            ),
            {outbreak: run},
            undefined,
            "25.2.2：你所在同盟向一名自行选择的玩家宣战——请选择目标。",
          ),
        );
        return "pending";
      }
      const target = candidates[die(ctx, candidates.length) - 1];
      commitAllianceTarget(G, target, side);
      reviewDefault(G, owner, "25.2.2", "outbreak-target", target, snapshotBoard(G, candidates, []));
      delete run.targetSide;
      delete run.targetCandidates;
      syncOutbreakAlliances(G, run);
      run.stage = "topup";
      continue;
    }
    if (run.stage === "topup") {
      if (run.topUpIndex >= POWERS.length) {
        run.stage = "score";
        continue;
      }
      const power = POWERS[run.topUpIndex];
      // 34.1: bots draw all their NGs at the GW start (handled in "score"), so
      // they never top up here.
      if (isBotPower(G, power) || G.powers[power].goals.length >= 3) {
        run.topUpIndex += 1;
        run.topUpRound = 0;
        continue;
      }
      const p = G.powers[power];
      // Each 25.5 round is its own draw-3-keep-1: shuffle once, hold the draw
      // out of the deck while the choice is answered, and return the unkept
      // cards only after the choice (the next round shuffles again).
      p.goalDeck = shuffle(ctx, p.goalDeck);
      const drawn = p.goalDeck.splice(0, Math.min(3, p.goalDeck.length));
      if (drawn.length === 0) {
        log(G, power, "outbreakGoalDeckEmpty", {});
        run.topUpIndex += 1;
        run.topUpRound = 0;
        continue;
      }
      const short = drawn.length < 3;
      if (short) log(G, power, "outbreakGoalShortDeck", {requested: 3, available: drawn.length});
      const round = (run.topUpRound ?? 0) + 1;
      run.topUpRound = round;
      const held = p.goals.length;
      if (run.interactive && !isBotPower(G, power)) {
        const prompt = topUpPrompt(held, drawn.length, short);
        run.pendingDrawn = drawn;
        run.pendingRound = round;
        run.pendingShort = short;
        openDecision(G, ctx, decision(
          "outbreakGoal",
          power,
          prompt.en,
          drawn.map((id) => option(
            id,
            topUpGoalLabel(id, "en"),
            undefined,
            false,
            topUpGoalLabel(id, "zh_CN"),
          )),
          {outbreak: run},
          undefined,
          prompt.zh,
        ));
        return "pending";
      }
      if (drawn.length > 1) reviewDefault(G, power, "25.5", "outbreak-goal", undefined, snapshotBoard(G, [], []));
      applyGoalKeep(G, power, drawn, highestVpGoal(drawn), round, short);
      continue;
    }
    if (run.stage === "score") {
      // 34.1: "bots draw all their NGs … at the start of the GW", so the
      // difficulty count is dealt before 25.5 scores them.
      drawBotGoals(G, ctx);
      // Score NGs at the outbreak (25.5): reveal and score every seat's held
      // goals, snapshotting the current stability modifier for 25.6 and the
      // final table.  Keep the lines so the score panel explains the VP.
      const scores = scoreGoals(G);
      for (const p of POWERS) {
        const state = G.powers[p];
        state.outbreakStabilityVp = stabilityVp(G, p);
        // The Victoria bot's 10 VP NG cap (v2, p. 1) applies at the outbreak too:
        // the lines keep their order, and the last one is truncated at the cap.
        const cap = goalCapFor(G, p);
        let kept = 0;
        const lines = scores[p].flatMap(({goal, vp}) => {
          if (cap === null) return [{goal, vp}];
          const room = Math.max(0, cap - kept);
          if (room <= 0) return [];
          kept += Math.min(vp, room);
          return [{goal, vp: Math.min(vp, room)}];
        });
        if (lines.length > 0) state.outbreakGoalScores = lines;
        const goalsVp = lines.reduce((sum, entry) => sum + entry.vp, 0);
        if (lines.length > 0) {
          log(G, p, "outbreakGoalsScored", {
            goals: lines.map((entry) => entry.goal).join(","),
            vps: lines.map((entry) => entry.vp).join(","),
            goalsVp,
            stability: state.outbreakStabilityVp,
            total: goalsVp + state.outbreakStabilityVp,
          });
        }
        state.vp += goalsVp;
        state.goals = [];
      }
      run.stage = "will";
      run.willIndex = 0;
      run.willPhase = "ec";
      run.ecDone = false;
      run.bandsLeft = 0;
      run.usedTracks = [];
      continue;
    }
    if (run.stage === "will") {
      if (run.willIndex >= POWERS.length) {
        run.stage = "ukArmies";
        continue;
      }
      const power = POWERS[run.willIndex];
      if (run.willPhase === "ec") {
        // 25.6: the EC and the boosts key on the stability-adjusted VP total
        // (25.5 says an NG score "can be modified by their current stability").
        // 25.5 snapshots that modifier once scored; legacy saves fall back live.
        const vp = outbreakAdjustedVp(G, power);
        if (!run.ecDone) {
          // Mark it before placing: a UK on-map choice can suspend here, and the
          // resume must not place a second EC.
          run.ecDone = true;
          if (vp >= 3) {
            const placed = placeNationalWillEc(G, ctx, power, run);
            if (placed === "pending") return "pending";
          }
        }
        run.bandsLeft = willBandsOf(G, power);
        run.usedTracks = [];
        run.willPhase = "boost";
        continue;
      }
      // 25.6 "boost" phase: spend the remaining bands for this power.
      if (run.bandsLeft <= 0) {
        run.willIndex += 1;
        run.willPhase = "ec";
        run.ecDone = false;
        run.bandsLeft = 0;
        run.usedTracks = [];
        continue;
      }
      const available = (["stability", "industry", "manpower"] as const)
        .filter((track) => !run.usedTracks.includes(track));
      if (available.length === 0) {
        // Defensive: the printed cap is at most three boosts, one per track.
        run.bandsLeft = 0;
        continue;
      }
      if (run.interactive && !isBotPower(G, power) && available.length > 1) {
        openDecision(G, ctx, decision(
          "nationalWillBoost",
          power,
          "National Will: choose a display track to boost",
          available.map((track) => option(
            track,
            boostTrackLabel(track, trackMaxed(G, power, track)),
            undefined,
            false,
            boostTrackLabelZh(track, trackMaxed(G, power, track)),
          )),
          {outbreak: run},
          undefined,
          "全国意志：选择要提升的显示轨道",
        ));
        return "pending";
      }
      // The last remaining track (and every unattended seat) applies directly.
      const start = snapshotBoard(G, [power], []);
      run.ukOutbreakArmies += applyBoost(G, power, available[0], ctx);
      if (available.length > 1) reviewDefault(G, power, "25.6", "outbreak-boost", available[0], start);
      run.usedTracks.push(available[0]);
      run.bandsLeft -= 1;
      continue;
    }
    if (run.stage === "ukArmies") {
      // 25.6.1 / 33.2 "Join Your Country's Army!": the UK has no reserve box, so
      // the bonus armies wait in its holding box and are placed in London during
      // the Planning Step of GW turn 1.
      if (run.ukOutbreakArmies > 0) {
        // 4.2 / 33.2: the free outbreak armies are British standing-army counters
        // (5 British, not the aggregate 10 with Indian/CW), so cap the gain at
        // the British counters the UK still owns.
        const room = ukArmyCounterRemaining(G, "british");
        const placeable = Math.min(run.ukOutbreakArmies, Math.max(0, room));
        if (placeable > 0) G.powers.UK.flags.joinYourCountrysArmyPending = placeable;
        if (placeable < run.ukOutbreakArmies) {
          log(G, "UK", "joinYourCountrysArmyLimited", {gained: run.ukOutbreakArmies, placeable});
        }
      }
      run.stage = "done";
      continue;
    }
    // 25.3/25.4: Italy enters at the outbreak before 25.4 — a major entering at
    // 0 stability gains 1.
    if (G.gw && G.gw.italyIn && G.gw.italyStability <= 0) G.gw.italyStability = 1;
    // 25.6.2: "At the end of the National Will Step players remove all
    // pacification markers from the board."
    for (const space of Object.values(G.spaces)) {
      space.pacification = 0;
      space.pacificationMarker = false;
    }
    delete G.persistent.goe;
    delete G.persistent.boers;
    log(G, undefined, "pacificationRemoved", {});
    // 25.7: GE's alliance goes first, but each alliance sets its own impulse
    // order by the maneuver step (secretly); the default is 4.3 seat order.
    if (G.gw) {
      G.gw.orderChoice = {te: null, ta: null};
      rebuildGwOrder(G);
      G.gw.outbreakDone = true;
      G.gw.nationalWillDone = true;
    }
    G.phase = "gwPlanning";
    G.wtt = 4;
    log(G, run.actor, "greatWarOutbreak", {
      incident: run.incident,
      te: run.te.join(","),
      ta: run.ta.join(","),
      neutrals: run.neutrals.join(","),
      crisis: run.crisis?.label ?? "",
      blame: run.crisis?.blame ?? "",
      blameMinor: run.crisis?.blameMinor ?? "",
    });
    if (isNoGwScenario(G)) {
      finishScenario(G, ctx);
      if (G.result !== null) {
        G.phase = "gameOver";
        eventsOf(ctx).endGame(gameOutcome(G));
        eventsOf(ctx).setPhase("gameOver");
        return "done";
      }
    }
    eventsOf(ctx).setPhase("gwPlanning");
    return "done";
  }
};

/**
 * 25.5/25.6/25.6.1: apply one answer and continue the run; `G.pending` is cleared
 * here and the caller finalizes the suspended card when the run reports "done".
 */
export const resolveOutbreakPending = (
  G: ImperialElegyState,
  ctx: Ctx,
  pending: PendingDecision,
  optionId: string,
): "pending" | "done" | "invalid" => {
  const run = outbreakRunOf(pending);
  if (run === null) return "invalid";
  const power = pending.power;
  G.pending = null;
  if (pending.kind === "gwOutbreakTarget") {
    // 25.2.2: the alliance's choice stands; then the run continues into 25.5.
    const side = run.targetSide;
    const candidates = run.targetCandidates ?? [];
    if ((side !== "te" && side !== "ta") || !candidates.includes(optionId as Power)) return "invalid";
    commitAllianceTarget(G, optionId as Power, side);
    delete run.targetSide;
    delete run.targetCandidates;
    syncOutbreakAlliances(G, run);
    run.stage = "topup";
    return advanceOutbreak(G, ctx, run);
  }
  if (pending.kind === "outbreakGoal") {
    const drawn = run.pendingDrawn ?? [];
    if (!drawn.includes(optionId)) return "invalid";
    applyGoalKeep(G, power, drawn, optionId, run.pendingRound ?? 1, run.pendingShort === true);
    delete run.pendingDrawn;
    delete run.pendingRound;
    delete run.pendingShort;
    return advanceOutbreak(G, ctx, run);
  }
  if (pending.kind === "nationalWillBoost") {
    if (optionId !== "stability" && optionId !== "industry" && optionId !== "manpower") return "invalid";
    if (run.usedTracks.includes(optionId) || run.bandsLeft <= 0) return "invalid";
    run.ukOutbreakArmies += applyBoost(G, power, optionId, ctx);
    run.usedTracks.push(optionId);
    run.bandsLeft -= 1;
    return advanceOutbreak(G, ctx, run);
  }
  if (pending.kind === "nationalWillEcHost") {
    const unitId = optionId.startsWith("unit:") ? optionId.slice("unit:".length) : optionId;
    const unit = G.units[unitId];
    const chosen = pending.options.find((entry) => entry.id === optionId);
    if (!unit || unit.owner !== "UK" || unit.space === null || unit.space === undefined || !chosen) {
      return "invalid";
    }
    placeNationalWillEcAt(G, power, {id: unitId, space: unit.space});
    return advanceOutbreak(G, ctx, run);
  }
  return "invalid";
};

/** 4.3 seat order within one alliance. */
const seatOrderOf = (powers: readonly Power[]): Power[] =>
  [...powers].sort((a, b) => POWERS.indexOf(a) - POWERS.indexOf(b));

/** The alliance GE belongs to (25.7: "the alliance with the GE player always goes first"). */
const geSideOf = (G: ImperialElegyState): "te" | "ta" => {
  for (const power of POWERS) {
    const side = sideOf(G, power);
    if (side !== null) return side;
  }
  return "ta";
};

/**
 * 25.7: rebuild the alternating order from the chosen alliance orders — GE's
 * alliance first, unchosen alliances in 4.3 seat order, US/Italy last (26.3).
 */
/**
 * 25.7: "If players cannot decide, use a die roll to determine the order."  One die per
 * member, highest first, a tied group re-rolling among itself; constant dice (a fixed
 * test random) keep the printed seat order instead of looping.
 */
export const orderGwAllianceByDie = (ctx: Ctx, members: readonly Power[]): Power[] => {
  const orderGroup = (group: Power[]): Power[] => {
    if (group.length <= 1) return [...group];
    const out: Power[] = [];
    let remaining = [...group];
    let guard = 0;
    while (remaining.length > 0 && guard < 64) {
      guard += 1;
      if (remaining.length === 1) {
        out.push(remaining[0]);
        break;
      }
      const faces = new Map<Power, number>();
      for (const power of remaining) faces.set(power, die(ctx, 6));
      const best = Math.max(...[...faces.values()]);
      const winners = remaining.filter((power) => faces.get(power) === best);
      if (winners.length === remaining.length) {
        // Constant/again-equal dice: keep the seat order and stop.
        out.push(...remaining);
        break;
      }
      if (winners.length === 1) {
        out.push(winners[0]);
        remaining = remaining.filter((power) => power !== winners[0]);
        continue;
      }
      // The winners still tie for the top: they rank above the rest.
      out.push(...orderGroup(winners));
      remaining = remaining.filter((power) => !winners.includes(power));
    }
    for (const power of remaining) if (!out.includes(power)) out.push(power);
    return out;
  };
  // Start from the printed 4.3 seat order, so the constant-dice fallback inside
  // `orderGroup` still yields the seat order rather than the raw roster order.
  return orderGroup(seatOrderOf([...members]));
};

/**
 * 25.7: an alliance that was asked for its order and submitted none rolls it off; the
 * roll decides, so the result is stored as that alliance's choice and every later
 * `rebuildGwOrder` (planning steps, 30.1 eliminations) keeps it.
 */
export const rollGwAllianceOrder = (
  G: ImperialElegyState,
  ctx: Ctx,
  side: "te" | "ta",
): Power[] | null => {
  if (!G.gw) return null;
  const members = side === "te" ? G.gw.te : G.gw.ta;
  if (members.length < 2) return null;
  const order = orderGwAllianceByDie(ctx, members);
  G.gw.orderChoice ??= {te: null, ta: null};
  G.gw.orderChoice[side] = [...order];
  return order;
};

export const rebuildGwOrder = (G: ImperialElegyState): void => {
  if (!G.gw) return;
  const firstSide = geSideOf(G);
  const secondSide = firstSide === "te" ? "ta" : "te";
  const firstPowers = firstSide === "te" ? G.gw.te : G.gw.ta;
  const secondPowers = secondSide === "te" ? G.gw.te : G.gw.ta;
  const chosen = (side: "te" | "ta", members: readonly Power[]): Power[] | null => {
    const candidate = G.gw?.orderChoice?.[side] ?? null;
    if (candidate === null || candidate.length !== members.length) return null;
    if (new Set(candidate).size !== members.length || !members.every((power) => candidate.includes(power))) {
      return null;
    }
    return [...candidate];
  };
  const first = chosen(firstSide, firstPowers) ?? seatOrderOf(firstPowers);
  const second = chosen(secondSide, secondPowers) ?? seatOrderOf(secondPowers);
  const order: (Power | "bonus" | "IT" | "US")[] = [];
  const max = Math.max(first.length, second.length);
  for (let i = 0; i < max; i += 1) {
    // 25.7.1: fill the missing alliance's alternating slot with a bonus marker.
    order.push(first[i] ?? "bonus");
    order.push(second[i] ?? "bonus");
  }
  if (G.gw.usIn) order.push("US");
  if (G.gw.italyIn) order.push("IT");
  G.gw.order = order;
  G.gw.bonusImpulseSide =
    firstPowers.length === secondPowers.length
      ? null
      : firstPowers.length < secondPowers.length
        ? firstSide
        : secondSide;
};

/**
 * 25.7: record one alliance's chosen order during GW turn 0 planning — a member
 * only, once per alliance, a permutation of its living players.
 */
export const setGwOrderChoice = (
  G: ImperialElegyState,
  side: "te" | "ta",
  order: readonly Power[],
): boolean => {
  if (!G.gw?.active) return false;
  const members = side === "te" ? G.gw.te : G.gw.ta;
  if (members.length < 2) return false;
  if (order.length !== members.length || new Set(order).size !== members.length) return false;
  if (![...order].every((power) => members.includes(power))) return false;
  G.gw.orderChoice ??= {te: null, ta: null};
  if (G.gw.orderChoice[side] !== null) return false;
  G.gw.orderChoice[side] = [...order];
  return true;
};

/** The top box of a seated power's stability track (printed 6). */
const stabilityMaxOf = (_power: Power): number => 6;

/** The top box of a display's manpower track (33.2 for the UK). */
const manpowerCeilingOf = (power: Power): number => {
  const track = POWER_DEFS[power].keyManpower;
  return track[track.length - 1] ?? 0;
};

/**
 * 25.6: a boost on a maxed track places a bonus reserve army in the holding box
 * (print allows exceeding its limit); the UK has no box, so it waits in
 * `joinYourCountrysArmyPending`. The counter is a reserve army (4.2), so the
 * component limit still binds.
 */
const grantBoostReserveArmy = (G: ImperialElegyState, power: Power): number => {
  if (power === "UK") return 1;
  if (!hasCounterFor(G, power, "reserveArmy")) {
    log(G, power, "reserveArmyLimited", {});
    return 0;
  }
  const unit = placeUnit(G, power, "reserveArmy", null, 1);
  G.powers[power].reserves.push(unit.id);
  log(G, power, "boostReserveArmy", {});
  return 0;
};

/* -------------------------------------------------------------------------- */
/* 23.0–23.5 The Crisis Table                                                 */
/* -------------------------------------------------------------------------- */

/** How one crisis roll ended. */
export type CrisisOutcome =
  /** International Conference*: no Great War, the inciting card resumes. */
  | "conference"
  /** The Great War broke out (the Outbreak Step already ran, §25.0). */
  | "outbreak"
  /** The table still needs a player choice; a pending decision is open. */
  | "pending";

/** Bounded so a constant die can never loop forever (see conference reroll). */
const CRISIS_MAX_CONFERENCE_REROLLS = 12;
/** Bounded Balkan draw retries for the same reason. */
const BALKAN_MAX_DRAWS = 24;

/** A bordering nation the active player may select (§23.3). */
interface BorderChoice {
  kind: "power" | "minor" | "italy";
  power?: Power;
  minor?: string;
  space?: string;
}

/** The serializable continuation stored in the pending decision's context. */
interface CrisisRun {
  inciting: string | null;
  rowId: CrisisRowId;
  roll: number;
  kind: CrisisResultKind;
  /** Printed "Event — Incident — Result" label. */
  label: string;
  special: boolean;
  /** `Balkan Table (Roll twice)` = 2. */
  rolls: 1 | 2;
  respondentFallback: Power | null;
  /** The player the inciting event affected (bordering nation / blame). */
  targetPower: Power | null;
  threatened: BalkanMinor | null;
  losingSpace: string | null;
  balkanDraws: string[];
  rollsLeft: number;
  respondent: Power | null;
  /** The player of the inciting card. */
  actor: Power | null;
  /** Players explicitly involved in the inciting event card (§23.5). */
  eventInvolved: Power[];
  border: BorderChoice | null;
  blame: Power | "IT" | null;
  blameMinor: string | null;
  drawn: Power[];
  joinsDone: boolean;
  effectsDone: boolean;
  /** 23.0/23.1: the inciting card's effects suspended while the crisis runs. */
  resumeEffects?: Effect[];
  stage: "target" | "bordering" | "threatened" | "balkan" | "joins" | "done";
}

const crisisRunOf = (pending: PendingDecision): CrisisRun | null => {
  const raw = pending.context?.crisis;
  if (raw === null || typeof raw !== "object") return null;
  const run = raw as unknown as CrisisRun;
  return typeof run.rowId === "string" ? run : null;
};

/**
 * Open the "Roll on the Crisis Table" decision, shared by the `wtt` and `crisis`
 * effects and the post-event WTT check (Powder Keg, Naval Arms Race, Balkan Wars,
 * Bosnian Crisis). `incitingCard` defaults to the resolved card; a player-action
 * increase (13.3, 4.9.3) passes `null` so the printed fallback row answers.
 */
export const openCrisisDecision = (
  G: ImperialElegyState,
  ctx: Ctx,
  actor: Power,
  resume: Effect[] = [],
  incitingCard: string | null = G.resolvingCard ?? null,
): void => {
  // A67's "cannot be played in response to Impulsive Ruler" exception must be
  // visible to every holder, even one who receives a redacted `pending.context`.
  G.flags.crisisIncitingCard = incitingCard ?? "";
  // The row and its six cells are printed, so the decision prints what each face
  // does before the die is thrown. A105's crisis roll ignores the +2 DRM
  // (`crisisRoll`), and the preview reads the same exception rather than a
  // different number from the move.
  const drm = incitingCard === "IE-A105" ? 0 : Number(G.flags.crisisDrm ?? 0);
  const odds = crisisOdds(incitingCard ?? null, drm, {
    conferenceUsed: G.persistent.conferenceUsed === true,
    alliedToAU: POWERS.filter((power) => allied(G, power, "AU")),
  });
  openDecision(
    G,
    ctx,
    {
      ...decision("crisis", actor, "Roll on the Crisis Table", [option("roll", "Roll")], {
        resume,
        inciting: incitingCard ?? undefined,
      }),
      details: odds.cells.map((cell) => crisisOddsLine(cell, "en")),
      detailsZh: odds.cells.map((cell) => crisisOddsLine(cell, "zh_CN")),
    },
  );
};

/** Read the suspended tail off whichever crisis pending is open. */
export const crisisResumeEffects = (pending: PendingDecision): Effect[] => {
  const direct = (pending.context?.resume as Effect[] | undefined) ?? [];
  if (direct.length > 0) return direct;
  const run = crisisRunOf(pending);
  return run?.resumeEffects ?? [];
};

const isAlliedToAU = (G: ImperialElegyState, power: Power | null): boolean =>
  power !== null && allied(G, power, "AU");

const opposingSideOf = (G: ImperialElegyState, power: Power): "te" | "ta" | null => {
  const side = allianceOf(G.powers[power].alliance);
  if (side === "te") return "ta";
  if (side === "ta") return "te";
  return null;
};

const playersOnSide = (G: ImperialElegyState, side: "te" | "ta"): Power[] =>
  POWERS.filter((p) => !G.powers[p].eliminated && allianceOf(G.powers[p].alliance) === side);

const balkanHome = (minor: string): SpaceId | null => MINOR_POWER_HOMES[minor] ?? null;

const isBalkanIndependent = (G: ImperialElegyState, minor: BalkanMinor): boolean => {
  const home = balkanHome(minor);
  return home !== null && G.spaces[home]?.control === minor;
};

const independentBalkanStates = (G: ImperialElegyState): BalkanMinor[] =>
  BALKAN_MINORS.filter((minor) => isBalkanIndependent(G, minor));

/** §23.2: draw a Balkan state, rerolling until the state is independent. */
const drawLiveBalkan = (G: ImperialElegyState, ctx: Ctx): {minor: BalkanMinor | null; choice: boolean} => {
  for (let attempt = 0; attempt < BALKAN_MAX_DRAWS; attempt += 1) {
    const draw = drawBalkanState([die(ctx, 6)], (minor) => isBalkanIndependent(G, minor));
    if (draw.choice) return {minor: null, choice: true};
    if (draw.drawn !== null) return {minor: draw.drawn, choice: false};
  }
  const fallback = independentBalkanStates(G)[0] ?? null;
  log(G, undefined, "noLegalTarget", {card: G.resolvingCard ?? ""});
  reviewDefault(G, undefined, "23.2", "crisis-balkan", fallback ?? "—");
  return {minor: fallback, choice: false};
};

/** The player allied to a minor power (its ally marker's owner), if any. */
const minorAlly = (G: ImperialElegyState, minor: string): Power | null => {
  const home = balkanHome(minor);
  if (home === null) return null;
  const ally = G.spaces[home]?.ally ?? null;
  return isPower(ally) ? ally : null;
};

/**
 * Record a minor power as a GW belligerent (23.3/25.2.1): a pre-GW ally marker
 * does not bring it in, but a `**` result or GW-01 draws it. The home space is
 * stamped `gwMinorBelligerent`, which tells the two apart.
 */
export const markMinorGwBelligerent = (G: ImperialElegyState, home: SpaceId): void => {
  const existing = String(G.flags.gwMinorBelligerents ?? "");
  const stamps = existing ? existing.split(",") : [];
  if (!stamps.includes(home)) stamps.push(home);
  G.flags.gwMinorBelligerents = stamps.join(",");
};

/** The minor powers drawn into the GW by a `**` result or GW-01, by home space. */
export const gwMinorBelligerents = (G: ImperialElegyState): SpaceId[] => {
  const existing = String(G.flags.gwMinorBelligerents ?? "");
  return existing ? (existing.split(",").filter((id) => id.length > 0) as SpaceId[]) : [];
};

const setMinorAlly = (G: ImperialElegyState, actor: Power, minor: string, ally: Power): void => {
  const home = balkanHome(minor);
  if (home === null || !G.spaces[home]) return;
  G.spaces[home].ally = ally;
  // The drawing paths all reach this one setter; the stamp tells a drawn
  // belligerent apart from a leftover pre-GW ally marker (25.2.1).
  markMinorGwBelligerent(G, home);
  log(G, actor, "minorAlliance", {space: home});
};

/** §23.3: a drawn state's marker is replaced only when its alliance differs. */
const setDrawnMinorAlly = (G: ImperialElegyState, actor: Power, minor: string, ally: Power): void => {
  const home = balkanHome(minor);
  if (home === null || !G.spaces[home]) return;
  markMinorGwBelligerent(G, home);
  const existing = G.spaces[home].ally ?? null;
  if (isPower(existing) && allianceOf(G.powers[existing].alliance) === allianceOf(G.powers[ally].alliance)) return;
  G.spaces[home].ally = ally;
  log(G, actor, "minorAlliance", {space: home});
};

/** The Black Hand step 1 row: roll the target (1 GE … 6 OT) for step 2 (§23.2). */
const blackHandTargetRoll = (G: ImperialElegyState, ctx: Ctx): Power | null => {
  const roll = die(ctx, 6);
  const res = resolveCrisisRoll({rowId: "blackHandStep1", roll});
  const target = res.kind === "outbreak" ? res.result.target ?? null : null;
  log(G, undefined, "crisisRoll", {roll, inciting: G.resolvingCard ?? "", step: 1, target: target ?? "", result: "Target"});
  return target;
};

/** Home spaces of a player power (its printed home keys). */
const homeSpacesOf = (power: Power): SpaceId[] =>
  Object.values(SPACES)
    .filter((def) => def.home === power)
    .map((def) => def.id);

const landAdjacent = (a: SpaceId, b: SpaceId): boolean =>
  connectionsOf(a).some((conn) => {
    const other = conn.a === a ? conn.b : conn.a;
    return other === b && conn.type !== "sea";
  });

/** Powers (major or minor) that share a land border with the targeted player. */
const borderingCandidates = (G: ImperialElegyState, target: Power): BorderChoice[] => {
  const targetHomes = new Set(homeSpacesOf(target));
  const touchesTarget = (home: SpaceId): boolean =>
    [...targetHomes].some((other) => landAdjacent(home, other));
  const out: BorderChoice[] = [];
  let italy: BorderChoice | null = null;
  for (const power of POWERS) {
    if (power === target || G.powers[power].eliminated) continue;
    if (allied(G, power, target)) continue;
    if (homeSpacesOf(power).some(touchesTarget)) out.push({kind: "power", power});
  }
  for (const [minor, home] of Object.entries(MINOR_POWER_HOMES)) {
    if (!G.spaces[home] || G.spaces[home].control === null) continue;
    const ally = G.spaces[home].ally ?? null;
    if (isPower(ally) && (ally === target || allied(G, ally, target))) continue;
    if (touchesTarget(home)) out.push({kind: "minor", minor, space: home});
  }
  // "A unified Italy can only be chosen if there are no other options (but
  // Italy can't be chosen if it is allied to the targeted power)."
  if (isItalyUnified(G)) {
    const italySide = italyAllianceSide(G);
    const italyAlliedToTarget = italySide !== null && allianceOf(G.powers[target].alliance) === italySide;
    const italyHomes = Object.values(SPACES)
      .filter((def) => def.flashpoints?.includes("italy"))
      .map((def) => def.id);
    if (!italyAlliedToTarget && italyHomes.some(touchesTarget)) italy = {kind: "italy"};
  }
  return out.length > 0 ? out : italy !== null ? [italy] : [];
};

const crisisOptionLabel = (choice: BorderChoice): string =>
  choice.kind === "italy"
    ? "Italy"
    : choice.kind === "power" && choice.power !== undefined
      ? POWER_DEFS[choice.power].name
      : choice.minor ?? "";

const borderOptionId = (choice: BorderChoice): string =>
  choice.kind === "italy"
    ? "italy"
    : choice.kind === "power"
      ? `power:${choice.power}`
      : `minor:${choice.minor}`;

const borderChoiceFromOption = (id: string): BorderChoice | null => {
  if (id === "italy") return {kind: "italy"};
  if (id.startsWith("power:")) {
    const power = id.slice("power:".length);
    return isPower(power) ? {kind: "power", power} : null;
  }
  if (id.startsWith("minor:")) {
    const minor = id.slice("minor:".length);
    const home = MINOR_POWER_HOMES[minor];
    return home ? {kind: "minor", minor, space: home} : null;
  }
  return null;
};

/** Chinese text for a crisis incident option id (23.3/23.5 choices). */
const crisisOptionLabelZh = (id: string): string => {
  if (id === "italy") return "意大利";
  if (id.startsWith("power:")) {
    const power = id.slice("power:".length);
    return isPower(power) ? POWER_DEFS[power].nameZh : power;
  }
  if (id.startsWith("minor:")) {
    const minor = id.slice("minor:".length);
    if (minor === "German minors") return "德意志诸小国";
    const home = MINOR_POWER_HOMES[minor];
    return home !== undefined && SPACES[home] !== undefined ? spaceLabel(home, "zh_CN") : minor;
  }
  return id;
};

/** Open one of the table's "the active player chooses" decisions. */
const openCrisisIncident = (
  G: ImperialElegyState,
  ctx: Ctx,
  actor: Power,
  run: CrisisRun,
  stage: CrisisRun["stage"],
  options: {id: string; label: string}[],
  prompt: string,
  promptZh: string,
): void => {
  run.stage = stage;
  openDecision(
    G,
    ctx,
    decision(
      "crisisIncident",
      actor,
      prompt,
      options.map((entry) => option(entry.id, entry.label, undefined, false, crisisOptionLabelZh(entry.id))),
      {crisis: run},
      undefined,
      promptZh,
    ),
  );
};

const blameOf = (run: CrisisRun): void => {
  if (run.blame !== null) return;
  if (run.targetPower !== null) run.blame = run.targetPower;
};

/**
 * §23.5: the neutrals a crisis draws in, following the printed list only:
 * assassination/Black Hand/bordering target, Balkan threatening states' allies
 * and the respondent, blame, players involved in the Bosnian Crisis / Moroccan
 * Crisis / 'Urabi Revolt events, and the Impulsive Leader result.
 */
const collectDrawnNeutrals = (G: ImperialElegyState, run: CrisisRun): Power[] => {
  const out: Power[] = [];
  const add = (power: Power | null | undefined): void => {
    if (power === null || power === undefined) return;
    if (!isPower(power) || G.powers[power].eliminated) return;
    if (G.powers[power].alliance !== "neutral") return;
    if (!out.includes(power)) out.push(power);
  };
  // Assassination target, Black Hand target, bordering target, losing power,
  // and Impulsive Leader's named result power all arrive as `targetPower`.
  add(run.targetPower);
  // Balkan Wars / Powder Keg respondent.
  add(run.respondent);
  // Neutral players allied to the threatening Balkan states (and threatened state).
  for (const minor of run.balkanDraws) add(minorAlly(G, minor));
  if (run.threatened !== null) add(minorAlly(G, run.threatened));
  // Border nation/blame chosen on the Crisis Table result.
  blameOf(run);
  if (run.blame !== null && run.blame !== "IT") add(run.blame);
  // Explicit "involved in the event" cards: the card player and the event's
  // named/participating powers.
  if (run.inciting === "IE-A103" || run.inciting === "IE-A102" || run.inciting === "IE-A071") {
    add(run.actor);
  }
  if (run.inciting === "IE-A103") add("AU");
  for (const power of run.eventInvolved) add(power);
  return out;
};

/** §23.5: a single neutral freely chooses; neither alliance may have 3+, nor
 *  more players than the opposing alliance. */
const legalAllianceSides = (G: ImperialElegyState): ("te" | "ta")[] => {
  const te = playersOnSide(G, "te").length;
  const ta = playersOnSide(G, "ta").length;
  const counts = {te, ta};
  return (["te", "ta"] as const).filter((side) => {
    const other = side === "te" ? "ta" : "te";
    return counts[side] < 3 && counts[side] <= counts[other];
  });
};

const joinAlliance = (G: ImperialElegyState, power: Power, side: "te" | "ta"): void => {
  G.powers[power].alliance = side === "te" ? "teAligned" : "taAligned";
  log(G, power, "gwNeutralEntry", {side});
  // 25.4 applies when a crisis-drawn neutral joins at 0 stability too.
  grantOutbreakStability(G, power);
};

/** §23.5: multiple neutrals are allocated randomly. */
const assignRandomSides = (G: ImperialElegyState, ctx: Ctx, drawn: Power[]): void => {
  const start = snapshotBoard(G, drawn, []);
  for (const power of [...drawn].sort((a, b) => POWERS.indexOf(a) - POWERS.indexOf(b))) {
    const legal = legalAllianceSides(G);
    if (legal.length === 0) {
      log(G, power, "crisisRoll", {roll: 0, inciting: "", impossible: true, power});
      continue;
    }
    const side = legal.length === 1 ? legal[0] : legal[Math.max(0, Math.min(legal.length - 1, die(ctx, legal.length) - 1))];
    joinAlliance(G, power, side);
  }
  if (drawn.length > 1) reviewDefault(G, undefined, "23.5", "crisis-neutrals", undefined, start);
};

const openAllianceChoice = (G: ImperialElegyState, ctx: Ctx, power: Power, run: CrisisRun): void => {
  const legal = legalAllianceSides(G);
  run.stage = "joins";
  openDecision(
    G,
    ctx,
    decision(
      "crisisAlliance",
      power,
      "Choose the alliance your neutral player joins",
      legal.map((side) => option(
        side,
        side === "te" ? "Triple Entente" : "Triple Alliance",
        undefined,
        false,
        side === "te" ? "协约国" : "同盟国",
      )),
      {crisis: run},
    ),
  );
};

/** §23.3/§23.4: place the bordering nation's ally marker / shift Italy. */
const applyBorderingChoice = (G: ImperialElegyState, actor: Power, run: CrisisRun): void => {
  const choice = run.border;
  const target = run.targetPower;
  const opposing = target !== null ? opposingSideOf(G, target) : null;
  if (choice === null) return;
  if (choice.kind === "italy") {
    if (opposing === null) return;
    run.blame = "IT";
    shiftItalyToward(G, opposing);
    return;
  }
  if (choice.kind === "minor" && choice.minor !== undefined) {
    run.blame = null;
    run.blameMinor = choice.minor;
    const home = balkanHome(choice.minor);
    if (home === null || opposing === null) return;
    const existing = G.spaces[home]?.ally ?? null;
    const alreadyOpposing = isPower(existing) && allianceOf(G.powers[existing].alliance) === opposing;
    if (alreadyOpposing) return;
    const placer = playersOnSide(G, opposing)[0];
    if (placer === undefined) return;
    setMinorAlly(G, actor, choice.minor, placer);
    return;
  }
  if (choice.kind === "power" && choice.power !== undefined) run.blame = choice.power;
};

/**
 * §23.3.1–23.3.3: Bosnian Crisis draws states against AU; Balkan Wars / Powder Keg
 * put the threatened state with the respondent and the rest against it.
 */
const applyBalkanTable = (G: ImperialElegyState, actor: Power, run: CrisisRun): void => {
  if (run.rowId === "bosnianCrisis") {
    const opposing = opposingSideOf(G, "AU");
    if (opposing === null) {
      log(G, actor, "noLegalTarget", {card: G.resolvingCard ?? ""});
      return;
    }
    const placer = playersOnSide(G, opposing)[0];
    if (placer === undefined) return;
    for (const minor of run.balkanDraws) setDrawnMinorAlly(G, actor, minor, placer);
    return;
  }
  const respondent = run.respondent;
  const side = respondent !== null ? allianceOf(G.powers[respondent].alliance) : null;
  if (respondent === null || side === null) {
    // §23.4: the respondent is impossible (e.g. no alliance to join).
    log(G, actor, "noLegalTarget", {card: G.resolvingCard ?? ""});
    return;
  }
  if (run.threatened !== null) setDrawnMinorAlly(G, actor, run.threatened, respondent);
  const opposing = side === "te" ? "ta" : "te";
  const placer = playersOnSide(G, opposing)[0];
  for (const minor of run.balkanDraws) {
    if (placer !== undefined) setDrawnMinorAlly(G, actor, minor, placer);
  }
};

/** Finish the crisis: neutral joins (§23.5), special effects, then the Outbreak
 *  Step (§23.2/§25.0). */
const completeCrisis = (G: ImperialElegyState, ctx: Ctx, actor: Power, run: CrisisRun): CrisisOutcome => {
  if (!run.joinsDone) {
    const drawn = collectDrawnNeutrals(G, run);
    run.drawn = drawn;
    if (drawn.length === 1) {
      // "If only one neutral player is drawn into the GW, the player freely
      // chooses which alliance they shift into"; with no legal alliance (§23.5's
      // 3-player cap) the player stays neutral.
      if (legalAllianceSides(G).length > 0) {
        openAllianceChoice(G, ctx, drawn[0], run);
        return "pending";
      }
      log(G, drawn[0], "crisisRoll", {roll: 0, inciting: "", impossible: true, power: drawn[0]});
    }
    if (drawn.length > 1) assignRandomSides(G, ctx, drawn);
    run.joinsDone = true;
  }
  if (!run.effectsDone) {
    if (run.kind === "borderingNation") applyBorderingChoice(G, actor, run);
    else if (run.kind === "balkanTable") applyBalkanTable(G, actor, run);
    run.effectsDone = true;
  }
  run.stage = "done";
  // 23.3: when Italy was the bordering nation chosen against the target, the
  // alliance it joins is the one opposing the target (not the card player's).
  const blamedAlliance =
    run.border?.kind === "italy" && run.targetPower !== null ? opposingSideOf(G, run.targetPower) : null;
  outbreakGreatWar(G, ctx, actor, run.inciting ?? "", {
    label: run.label,
    blame: run.blame,
    blameMinor: run.blameMinor,
    alliance: blamedAlliance,
  }, {interactive: true});
  return "outbreak";
};

/** Roll the Powder Keg/Balkan Wars step 2 row (§23.3.3). An International
 *  Conference here still aborts the outbreak (§23.0, table footnote `*`). */
const rollRespondent = (
  G: ImperialElegyState,
  ctx: Ctx,
  run: CrisisRun,
): "outbreak" | "conference" => {
  if (run.threatened === null) return "outbreak";
  let rerolls = 0;
  for (;;) {
    const roll = die(ctx, 6);
    const res = resolveCrisisRoll({
      rowId: "powderKegStep2",
      roll,
      alliedToAU: POWERS.filter((p) => isAlliedToAU(G, p)),
      conferenceUsed: G.persistent.conferenceUsed === true,
    });
    if (res.kind === "conference") {
      if (!res.reroll) {
        log(G, run.actor ?? undefined, "crisisRoll", {roll, inciting: G.resolvingCard ?? "", step: 2, result: "International Conference"});
        // "The Great War does not start, reset the WTT to 4. Can only happen
        // once per game. If it happens a second time reroll the die."
        G.persistent.conferenceUsed = true;
        G.wtt = 4;
        log(G, run.actor ?? undefined, "internationalConference", {});
        return "conference";
      }
      if (rerolls >= CRISIS_MAX_CONFERENCE_REROLLS) {
        // Safety valve for a constant die: the war is unavoidable (§23.5).
        reviewDefault(G, run.actor ?? undefined, "23.0", "crisis-reroll");
        run.respondentFallback = null;
        run.respondent = minorAlly(G, run.threatened);
        log(G, undefined, "crisisRoll", {
          roll,
          inciting: G.resolvingCard ?? "",
          step: 2,
          result: "Narrative result",
          respondent: run.respondent ?? "",
        });
        return "outbreak";
      }
      rerolls += 1;
      log(G, run.actor ?? undefined, "crisisRoll", {roll, inciting: G.resolvingCard ?? "", step: 2, result: "International Conference (reroll)"});
      continue;
    }
    run.respondentFallback = res.result.fallback ?? null;
    const alliedToThreatened = minorAlly(G, run.threatened);
    run.respondent = alliedToThreatened ?? run.respondentFallback;
    log(G, undefined, "crisisRoll", {
      roll,
      inciting: G.resolvingCard ?? "",
      step: 2,
      result: res.result.label,
      respondent: run.respondent ?? "",
    });
    if (alliedToThreatened === null && run.respondent !== null) {
      reviewDefault(G, undefined, "23.3", "crisis-respondent", run.respondent);
    }
    return "outbreak";
  }
};

/** §23.3: roll the Balkan Table once/twice, then the step 2 respondent. */
const advanceBalkan = (G: ImperialElegyState, ctx: Ctx, actor: Power, run: CrisisRun): CrisisOutcome => {
  // Only the Powder Keg / Balkan Wars incident ("random Balkan state") has a
  // threatened state; the Bosnian Crisis row draws states directly into the
  // alliance opposing AU.
  if (run.rowId === "powderKegStep1" && run.threatened === null) {
    const draw = drawLiveBalkan(G, ctx);
    if (draw.choice) {
      const options = independentBalkanStates(G).map((minor) => ({id: `minor:${minor}`, label: minor}));
      if (options.length === 0) return completeCrisis(G, ctx, actor, run);
      openCrisisIncident(G, ctx, actor, run, "threatened", options, "Choose the threatened Balkan state", "选择受到威胁的巴尔干国家");
      return "pending";
    }
    run.threatened = draw.minor;
    if (run.threatened === null) return completeCrisis(G, ctx, actor, run);
  }
  while (run.rollsLeft > 0) {
    const draw = drawLiveBalkan(G, ctx);
    if (draw.choice) {
      const options = independentBalkanStates(G).map((minor) => ({id: `minor:${minor}`, label: minor}));
      if (options.length === 0) break;
      openCrisisIncident(G, ctx, actor, run, "balkan", options, "Choose a Balkan state", "选择一个巴尔干国家");
      return "pending";
    }
    if (draw.minor === null) break;
    run.balkanDraws.push(draw.minor);
    run.rollsLeft -= 1;
  }
  if (run.rowId === "powderKegStep1" && run.respondent === null) {
    if (rollRespondent(G, ctx, run) === "conference") return "conference";
  }
  return completeCrisis(G, ctx, actor, run);
};

/** §23.3: the bordering-nation selection, or §23.4 when nothing can be chosen. */
const chooseBorderingNation = (G: ImperialElegyState, ctx: Ctx, actor: Power, run: CrisisRun): CrisisOutcome => {
  const target = run.targetPower;
  if (target === null) return completeCrisis(G, ctx, actor, run);
  const candidates = borderingCandidates(G, target);
  if (candidates.length === 0) {
    // §23.4: "a member of the opposing alliance is blamed and the GW still
    // occurs. Such results are purely narrative and do not affect the state."
    const opposing = opposingSideOf(G, target);
    run.blame = opposing !== null ? playersOnSide(G, opposing)[0] ?? null : null;
    log(G, actor, "noLegalTarget", {card: G.resolvingCard ?? ""});
    reviewDefault(G, actor, "23.4", "crisis-blame", run.blame ?? "—");
    return completeCrisis(G, ctx, actor, run);
  }
  if (candidates.length === 1 && candidates[0].kind === "italy") {
    // "A unified Italy can only be chosen if there are no other options."
    run.border = candidates[0];
    reviewDefault(G, actor, "23.3", "crisis-italy");
    return completeCrisis(G, ctx, actor, run);
  }
  openCrisisIncident(
    G,
    ctx,
    actor,
    run,
    "bordering",
    candidates.map((choice) => ({id: borderOptionId(choice), label: crisisOptionLabel(choice)})),
    "Choose the power blamed for the incident",
    "选择该事件的责任国",
  );
  return "pending";
};

/** Continue a rolled crisis: incident answers, then the special result. */
const continueCrisis = (G: ImperialElegyState, ctx: Ctx, actor: Power, run: CrisisRun): CrisisOutcome => {
  // The Assassination row's incident ("Blame") needs the player the event
  // affected; the card text is skipped on an outbreak (§23.1), so the crisis asks.
  if (run.rowId === "assassination" && run.targetPower === null) {
    openCrisisIncident(
      G,
      ctx,
      actor,
      run,
      "target",
      POWERS.map((power) => ({id: `power:${power}`, label: POWER_DEFS[power].name})),
      "Choose the player the assassination targeted",
      "选择暗杀针对的玩家",
    );
    return "pending";
  }
  if (run.kind === "borderingNation") return chooseBorderingNation(G, ctx, actor, run);
  if (run.kind === "balkanTable") return advanceBalkan(G, ctx, actor, run);
  blameOf(run);
  return completeCrisis(G, ctx, actor, run);
};

/**
 * 23.0–23.5: roll once on the Crisis Table for the inciting event, returning how
 * it ended so the move layer knows whether to resume the card's remaining text.
 */
export const crisisRoll = (
  G: ImperialElegyState,
  ctx: Ctx,
  actor: Power,
  inciting: string,
  targetPower: Power | null = null,
): CrisisOutcome => {
  if (G.gw?.active) return "outbreak";
  const def = crisisIncitingFor(inciting === "" ? null : inciting);
  // Playbook #105: "if world tension reaches 5 through the play of this card,
  // the GW will occur no matter the crisis roll."  So a leftover A067 +2 DRM
  // (or any other crisis DRM) does not apply to Impulsive Ruler's crisis roll.
  const drm = inciting === "IE-A105" ? 0 : Number(G.flags.crisisDrm ?? 0);
  G.flags.crisisDrm = 0;
  // For the two-roll rows the *last* printed row carries the result: the Black
  // Hand's step 1 rolls the target (the incident), step 2 the terrorism result;
  // Powder Keg's step 1 is the result row and step 2 the respondent.
  const primaryRow = def.incident === "blackHandTarget" ? def.rows[1] ?? def.rows[0] : def.rows[0];
  let target = targetPower;
  if (def.incident === "blackHandTarget") target = blackHandTargetRoll(G, ctx);
  let losingSpace: string | null = null;
  if (def.incident === "annexation") {
    losingSpace = def.losingSpace ?? null;
    const controller = losingSpace !== null ? G.spaces[losingSpace]?.control ?? null : null;
    target = isPower(controller) ? controller : null;
  }
  const alliedToAU = POWERS.filter((p) => isAlliedToAU(G, p));
  const printedRow = CRISIS_ROWS[primaryRow];
  let resolution = resolveCrisisRoll({rowId: primaryRow, roll: 1});
  let rerolls = 0;
  for (;;) {
    const roll = die(ctx, 6);
    resolution = resolveCrisisRoll({
      rowId: primaryRow,
      roll,
      drm,
      conferenceUsed: G.persistent.conferenceUsed === true,
      alliedToAU,
      targetPower: target,
      losingSpace,
    });
    if (resolution.kind === "outbreak") break;
    if (!resolution.reroll) break;
    if (rerolls >= CRISIS_MAX_CONFERENCE_REROLLS) {
      // Safety valve: a constant die would reroll forever. 23.5 says the war is
      // unavoidable, so fall through to a narrative outbreak.
      resolution = resolveCrisisRoll({rowId: "fallback", roll: 4});
      reviewDefault(G, actor, "23.0", "crisis-reroll");
      break;
    }
    rerolls += 1;
    // Footnote `*`: the conference already happened once, so reroll the die.
    log(G, actor, "crisisRoll", {roll, inciting, result: "International Conference (reroll)"});
  }
  if (resolution.kind === "conference") {
    log(G, actor, "crisisRoll", {
      roll: resolution.roll,
      inciting,
      event: printedRow.event,
      incident: printedRow.incident,
      result: "International Conference",
    });
    if (!resolution.reroll) {
      // "The Great War does not start, reset the WTT to 4. Can only happen
      // once per game."
      G.persistent.conferenceUsed = true;
      G.wtt = 4;
      log(G, actor, "internationalConference", {});
    }
    return "conference";
  }
  const involvedRaw = typeof G.flags.crisisInvolved === "string" ? G.flags.crisisInvolved : "";
  delete G.flags.crisisInvolved;
  const eventInvolved = inciting !== "" && involvedRaw.startsWith(`${inciting}:`)
    ? (involvedRaw.slice(inciting.length + 1).split(",").filter((power): power is Power => isPower(power)))
    : [];
  const run: CrisisRun = {
    inciting: inciting === "" ? null : inciting,
    rowId: resolution.rowId,
    roll: resolution.roll,
    kind: resolution.result.kind,
    label: crisisLabel(resolution.incident, resolution.result),
    special: resolution.special,
    rolls: resolution.result.rolls ?? 1,
    respondentFallback: resolution.result.fallback ?? null,
    targetPower: target,
    threatened: null,
    losingSpace,
    balkanDraws: [],
    rollsLeft: resolution.result.rolls ?? 1,
    respondent: null,
    actor,
    eventInvolved,
    border: null,
    blame: null,
    blameMinor: null,
    drawn: [],
    joinsDone: false,
    effectsDone: false,
    stage: "target",
  };
  // The Black Hand's step 1 target and the Impulsive Leader result name the player
  // involved; the annexation rows name the losing power.
  if (resolution.result.kind === "targetPower" && resolution.result.target !== undefined) {
    run.targetPower = resolution.result.target;
  }
  if (resolution.result.kind === "losingPower") {
    const controller = losingSpace !== null ? G.spaces[losingSpace]?.control ?? null : null;
    run.targetPower = isPower(controller) ? controller : null;
  }
  log(G, actor, "crisisRoll", {
    roll: run.roll,
    inciting,
    event: printedRow.event,
    incident: resolution.incident.incident,
    result: resolution.result.label,
    special: resolution.special,
    rollDrm: drm,
    target: run.targetPower ?? "",
    // Defensive fallback (§23.2): an inciting card with no printed row.
    fallback: def.cardId === null,
  });
  if (def.cardId === null) reviewDefault(G, actor, "23.2", "crisis-fallback-row", resolution.result.label);
  return continueCrisis(G, ctx, actor, run);
};

/** Resolve a follow-up crisis decision (`moves.ts` clears `G.pending` first). */
export const resolveCrisisPending = (
  G: ImperialElegyState,
  ctx: Ctx,
  pending: PendingDecision,
  optionId: string,
): CrisisOutcome => {
  const run = crisisRunOf(pending);
  if (run === null) return "outbreak";
  const actor = pending.power;
  if (pending.kind === "crisisAlliance") {
    if (!run.drawn.includes(actor)) return "outbreak";
    const side = optionId === "te" ? "te" : optionId === "ta" ? "ta" : null;
    if (side !== null && legalAllianceSides(G).includes(side) && G.powers[actor].alliance === "neutral") {
      joinAlliance(G, actor, side);
    } else {
      log(G, actor, "crisisRoll", {roll: 0, inciting: "", refused: side ?? ""});
    }
    run.joinsDone = true;
    return completeCrisis(G, ctx, actor, run);
  }
  if (pending.kind !== "crisisIncident") return "outbreak";
  switch (run.stage) {
    case "target": {
      const choice = borderChoiceFromOption(optionId);
      if (choice === null || choice.kind !== "power" || choice.power === undefined) return "outbreak";
      run.targetPower = choice.power;
      run.blame = choice.power;
      return run.kind === "borderingNation"
        ? chooseBorderingNation(G, ctx, actor, run)
        : completeCrisis(G, ctx, actor, run);
    }
    case "bordering": {
      const choice = borderChoiceFromOption(optionId);
      if (choice === null) return "outbreak";
      run.border = choice;
      // The blamed power is known before §23.5 collects the neutrals it draws in,
      // so a neutral major chosen as the bordering nation joins.
      if (choice.kind === "power" && choice.power !== undefined) run.blame = choice.power;
      if (choice.kind === "italy") run.blame = "IT";
      return completeCrisis(G, ctx, actor, run);
    }
    case "threatened":
    case "balkan": {
      if (!optionId.startsWith("minor:")) return "outbreak";
      const minor = optionId.slice("minor:".length);
      if (!(BALKAN_MINORS as readonly string[]).includes(minor)) return "outbreak";
      if (run.stage === "threatened") {
        run.threatened = minor as BalkanMinor;
        return advanceBalkan(G, ctx, actor, run);
      }
      run.balkanDraws.push(minor);
      run.rollsLeft = Math.max(0, run.rollsLeft - 1);
      return advanceBalkan(G, ctx, actor, run);
    }
    default:
      return completeCrisis(G, ctx, actor, run);
  }
};

/**
 * Start a scenario that opens mid-GW: the Historical GW tutorial (p. 7, whose
 * setup already includes the Outbreak Step) or Alternate GW Scenarios 1-3
 * (pp. 8-10). It rolls no crisis, discards no hands and scores no NGs — the setup
 * encodes those — and writes `G.gw` directly from `engine/setup.ts`.
 */
export const beginScenarioGw = (G: ImperialElegyState, def: ScenarioDef): void => {
  const tutorial = def.special.gwTutorial;
  const alt = def.special.altGw;
  if (!tutorial && !alt) return;
  // Alliances: the tutorial prints them explicitly; an alternate setup prints
  // them in `altGw.te` / `altGw.ta`.
  const te: Power[] = tutorial ? [...tutorial.te] : alt ? [...(alt.te ?? [])] : [];
  const ta: Power[] = tutorial ? [...tutorial.ta] : alt ? [...(alt.ta ?? [])] : [];
  const neutrals: Power[] = tutorial ? [...tutorial.neutrals] : alt ? [...(alt.neutrals ?? [])] : [];
  // Write the Alliance Track boxes so every pre-war rule (8.2, 12.x, 20.9) sees
  // the war state.
  for (const power of POWERS) {
    if (te.includes(power)) G.powers[power].alliance = "teCommitted";
    else if (ta.includes(power)) G.powers[power].alliance = "taCommitted";
    else G.powers[power].alliance = "neutral";
  }
  // 22.2 / 30.2 / 32.2: a scenario printing "Italy: Unified" has the Kingdom on
  // the map with its own tracks; only the campaign's `unifyItaly` wrote the
  // runtime flag, which every reader needs.
  if (def.italy?.unified === true) {
    G.persistent.italyUnified = true;
    G.flags.italyUnified = true;
  }
  const italyChit = italyAllianceBox(G);
  G.gw = {
    active: true,
    // "Start this scenario with the Maneuver Step of GW turn 0."
    turn: tutorial?.turn ?? 0,
    order: tutorial ? [...tutorial.order] : [],
    belligerents: [...te, ...ta],
    neutrals,
    te,
    ta,
    usIn: false,
    italyIn: (italyChit !== "neutral" || def.italy?.alliance !== undefined) && def.italy?.unified === true,
    usStability: 3,
    usManpower: 3,
    usBudget: 4,
    italyStability: 3,
    italyManpower: 3,
    italyBudget: 2,
    italyAlliance: italyChit,
    trenches: {},
    lastColonialWar: null,
    victor: null,
    // The scenario's setup *is* the continuous Outbreak Step (p. 7), so both
    // one-off steps are marked done.
    outbreakDone: true,
    nationalWillDone: true,
    bonusImpulses: [...(tutorial?.bonusFor ?? [])],
  };
  // 28.1: "At the start of GW turn 1 all keys automatically contain trenches", so
  // a scenario opening at GW turn 1+ already has them; the tutorial's turn 0 not.
  if ((G.gw.turn ?? 0) >= 1) {
    for (const space of Object.values(SPACES)) {
      if (space.type !== "key" && space.type !== "capital" && space.type !== "subcapital") continue;
      if (!G.spaces[space.id]) continue;
      G.spaces[space.id].trenchLine = true;
      // 28.1 terrain only: a 28.1.1 battle marker is written by
      // `setTrenchBattleMarker` when a trench battle happens.
    }
  }
  // "In Effect: Suez Canal, Kiel Canal. Permanent Events in Effect: Machine guns
  // and Hydraulic Recoil."
  if (tutorial?.canals?.suez) G.persistent.suezCanal = true;
  if (tutorial?.canals?.kiel) G.persistent.kielCanal = true;
  if (tutorial?.permanentEvents?.machineGuns) G.persistent.machineGuns = true;
  if (tutorial?.permanentEvents?.hydraulicRecoil) G.persistent.hydraulicRecoil = true;
  // 33.2 "I Want You": the tutorial's National Will Step granted the UK two bonus
  // armies, placed in London during the GW turn 1 planning step.
  const ukBonusArmies = tutorial?.ukBonusArmies ?? 0;
  if (ukBonusArmies > 0) {
    G.powers.UK.flags.joinYourCountrysArmyPending = ukBonusArmies;
  }
  // The GW's own bookkeeping that `outbreakGreatWar` normally performs.
  G.wtt = 4;
  G.phase = "gwPlanning";
  G.persistent.italyAlliance = G.gw.italyAlliance ?? "neutral";
  G.flags.gwOutbreakItalyResolved = true;
  // 33.6 Jihad: the Ottomans gain 3 Jihad markers at the start of the GW. The
  // scenario setup *is* the Outbreak Step, so it logs the grant like
  // `outbreakGreatWar` does.
  G.powers.OT.jihad = (G.powers.OT.jihad ?? 0) + 3;
  log(G, "OT", "jihadMarkersGained", {markers: 3, total: G.powers.OT.jihad});
  // 25.7: an alternate setup prints no order, so build one: "the alliance with the
  // GE player always goes first" (or, if GE is neutral, the UK's, then FR, AU,
  // RU). The alliances alternate and 25.7.1 puts the outnumbered alliance's bonus
  // chit in the slot before the larger alliance's last entry.
  if (G.gw.order.length === 0) {
    const sideOf = (power: Power): "te" | "ta" | null =>
      te.includes(power) ? "te" : ta.includes(power) ? "ta" : null;
    const firstSide = sideOf("GE") ?? sideOf("UK") ?? sideOf("FR") ?? sideOf("AU") ?? sideOf("RU") ?? "te";
    const first = firstSide === "te" ? te : ta;
    const second = firstSide === "te" ? ta : te;
    const order: (Power | "bonus")[] = [];
    const max = Math.max(first.length, second.length);
    const bonusSide: "te" | "ta" | null =
      first.length === second.length ? null : first.length < second.length ? firstSide : (firstSide === "te" ? "ta" : "te");
    for (let i = 0; i < max; i += 1) {
      // Only the longer alliance still has an entry in the last slot; the
      // outnumbered alliance's bonus chit goes just before it.
      if (i === max - 1 && bonusSide !== null) order.push("bonus");
      if (first[i] !== undefined) order.push(first[i]);
      if (second[i] !== undefined) order.push(second[i]);
    }
    G.gw.order = order;
    G.gw.bonusImpulseSide = bonusSide;
  }
  // 33.2 Rapid Deployment: the UK entered the GW as a belligerent. The tutorial's
  // setup already "takes into account ... the UK Rapid Deployment national
  // characteristic", so its grant is recorded as spent; the alternate pages are
  // silent, so their UK keeps the printed free action.
  if (G.gw.belligerents.includes("UK")) {
    grantRapidDeployment(G, "gw");
    const grant = G.powers.UK.rapidDeployment;
    if (tutorial !== undefined && grant !== null && grant !== undefined) {
      G.powers.UK.rapidDeployment = {...grant, spent: true};
    }
  }
  // The setup *is* the printed Outbreak Step, so no card incited it; the line's
  // neutral list also names a unified Italy the print puts in the neutral box
  // (25.3 handles its chit separately, and `G.gw.neutrals` stays the winter list).
  log(G, undefined, "greatWarOutbreak", {
    incident: "",
    te: te.join(","),
    ta: ta.join(","),
    neutrals: neutrals.join(","),
    italy: def.italy?.unified === true && !G.gw.italyIn ? "neutral" : "",
    crisis: "",
    blame: "",
    blameMinor: "",
  });
};

/**
 * @deprecated Legacy one-shot winter for two older suites (`game.test.ts`,
 * `gwMajors.test.ts`). The live game runs `greatWarFlow.ts#resolveGwWinter` from
 * the winter `onBegin`; this delegates so 29.1–29.3 cannot diverge, answering every
 * neutral entry "stay" and free action "done".
 */
export const winter = (G: ImperialElegyState, ctx: Ctx): void => {
  if (!G.gw?.active) return;
  G.phase = "gwWinter";
  G.pending = null;
  const first = resolveGwWinter(G, ctx);
  if (!first.ok) return;
  // 29.3: auto-answer the neutral-entry decisions so this one-shot call still
  // finishes synchronously. Read `G.pending` through a function so the compiler
  // does not narrow it to the `null` assigned above.
  const currentPending = (): PendingDecision | null => G.pending;
  for (let guard = 0; guard < 64; guard += 1) {
    const pending = currentPending();
    if (pending === null) break;
    const choice = pending.kind === "gwNeutralEntry" ? "stay" : "done";
    if (!pending.options.some((entry) => entry.id === choice)) break;
    if (!resolveGwNeutralOption(G, ctx, pending, choice)) break;
  }
};

export const endGreatWar = (
  G: ImperialElegyState,
  ctx: Ctx,
  reason: "elimination" | "turnLimit" | "onePower",
): void => {
  if (!G.gw) return;
  if (reason === "elimination") {
    const teAlive = G.gw.te.filter((p) => !G.powers[p].eliminated);
    const taAlive = G.gw.ta.filter((p) => !G.powers[p].eliminated);
    G.gw.victor = teAlive.length > 0 && taAlive.length === 0 ? "te" : taAlive.length > 0 && teAlive.length === 0 ? "ta" : null;
  } else if (reason === "onePower") {
    // 31.0: the alliance reduced to one living power while the opposing alliance
    // still has more than one is defeated; a 1v1 endgame is not a defeat.
    const teAlive = G.gw.te.filter((p) => !G.powers[p].eliminated);
    const taAlive = G.gw.ta.filter((p) => !G.powers[p].eliminated);
    const teOne = teAlive.length === 1;
    const taOne = taAlive.length === 1;
    G.gw.victor = teOne && !taOne ? "ta" : taOne && !teOne ? "te" : null;
  }
  if (G.gw.victor !== null) {
    const winners = G.gw[G.gw.victor].filter((power) => !G.powers[power].eliminated);
    const {scores, breakdown} = scoreGame(G);
    // If there are neutral players compare the best victor with the best neutral.
    const neutrals = G.gw.neutrals.filter((p) => !G.powers[p].eliminated);
    let finalWinners = winners;
    // The alternate GW pages print "the team that wins the GW wins the game, all
    // other players lose", so their neutrals never take the game from the winning
    // alliance (2.2.2's/31.0's neutral comparison is the campaign rule).
    if (neutrals.length > 0 && !altGwVictoryOnly(G)) {
      // 2.2.2: "the team that wins the GW scores bonus VPs equal to 4 minus the
      // current GW turn (yes it is possible to get zero or negative VPs for
      // winning the GW)" — every winner scores it before the neutral comparison.
      const bonus = breakdown[winners[0]]?.gwVictoryBonus ?? 0;
      if (bonus !== 0) {
        log(G, undefined, "gwBonusVps", {turn: G.gw.turn, bonus, powers: winners.join(",")});
      }
      const bestVictor = Math.max(...winners.map((p) => scores[p] ?? 0));
      const bestNeutral = Math.max(...neutrals.map((p) => scores[p] ?? 0));
      if (bestNeutral >= bestVictor) {
        const leaders = neutrals.filter((power) => scores[power] === bestNeutral);
        finalWinners = bestNeutral === bestVictor ? [...winners, ...leaders] : leaders;
      }
    }
    G.scores = scores;
    G.result = {winners: finalWinners, reason: `greatWar:${G.gw.victor}`, scores, breakdown};
    log(G, undefined, "greatWarEnded", {victor: G.gw.victor, winners: finalWinners.join(",")});
    G.phase = "gameOver";
    return;
  }
  // Turn limit: neutral with highest VP wins, else highest stability.
  const {scores, breakdown} = scoreGame(G);
  const neutrals = G.gw.neutrals.filter((p) => !G.powers[p].eliminated);
  let winners: Power[];
  if (neutrals.length > 0) {
    const max = Math.max(...neutrals.map((p) => scores[p] ?? 0));
    winners = neutrals.filter((p) => scores[p] === max);
    G.result = {winners, reason: "gwTurnLimit:neutralVp", scores, breakdown};
  } else {
    const max = Math.max(...POWERS.filter((p) => !G.powers[p].eliminated).map((p) => G.powers[p].stability));
    winners = POWERS.filter((p) => !G.powers[p].eliminated && G.powers[p].stability === max);
    G.result = {winners, reason: "gwTurnLimit:stability", scores, breakdown};
  }
  G.scores = scores;
  G.phase = "gameOver";
  log(G, undefined, "greatWarEnded", {reason: "turnLimit", winners: winners.join(",")});
};

export const checkGwVictory = (G: ImperialElegyState, ctx: Ctx): void => {
  // Idempotent: the battle-end and winter checkpoints can both run after the war
  // has been decided.
  if (!G.gw || G.result) return;
  const teAlive = G.gw.te.filter((p) => !G.powers[p].eliminated);
  const taAlive = G.gw.ta.filter((p) => !G.powers[p].eliminated);
  if (teAlive.length === 0 || taAlive.length === 0) {
    endGreatWar(G, ctx, "elimination");
    return;
  }
  // 31.0 second bullet: "There is only one power remaining in an alliance and
  // there are no neutral players". A neutral *player* is a living power outside
  // both alliances (US/Italy are non-player majors), and while one remains it
  // could join, so the war goes on. Both alliances down to one (1v1) is no win, so
  // the war runs to the turn-5 limit as the printed "if neither alliance has won"
  // rule provides.
  const neutralPlayers = G.gw.neutrals.filter((p) => G.powers[p] && !G.powers[p].eliminated);
  if (neutralPlayers.length > 0) return;
  const teOutnumbered = teAlive.length === 1 && taAlive.length > 1;
  const taOutnumbered = taAlive.length === 1 && teAlive.length > 1;
  if (!teOutnumbered && !taOutnumbered) return;
  endGreatWar(G, ctx, "onePower");
};
