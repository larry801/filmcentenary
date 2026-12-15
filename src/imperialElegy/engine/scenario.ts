/**
 * Scenario rules — the engine side of `IE_playbook.pdf`'s scenarios.
 * `constant/scenarios/` owns the data; this module owns the rules that differ
 * (campaign window, NG draws, 20.11 opening draw, 1880's extra OT card, Scenario
 * 4, the GW tutorial and the alternate-GW setup), so no `if (scenario === …)`
 * branch is scattered through the moves.  Pure, so each rule is unit-testable.
 */

import {Ctx} from "boardgame.io";
import {BuildPointState, ImperialElegyState, Power, POWERS, PowerOrMinor, SpaceId, Unit, UnitKind} from "../types";
import {scenarioById, scenarioOf} from "../constant/scenarios";
import type {ScenarioDef} from "../constant/scenarios/types";
import type {ScenarioId} from "../constant/scenarios/ids";
import {neighboursOf, SPACES} from "../constant/spaces";
import {MINOR_POWER_HOMES} from "../constant/setup";
import {placeUnit} from "./effects";
import {isHomeSpace} from "./rules";
import {
  capitalOf,
  isArmyKind,
  isPort,
  isPower,
  italianArmyDeploySpaces,
  italianNavalDeploySpace,
  landStackingLimit,
  landUnitsIn,
  log,
  navalUnitsIn,
  PORT_NAVAL_LIMIT,
  setSpaceControl,
} from "./rules";

// ---------------------------------------------------------------------------
// The campaign window
// ---------------------------------------------------------------------------

/** The scenario's printed first/last campaign turn. */
export const campaignWindow = (G: ImperialElegyState): {first: number; last: number} => {
  const def = scenarioOf(G);
  return {first: def.firstTurn, last: def.lastTurn};
};

/** The scenario's printed first campaign turn. */
export const scenarioFirstTurn = (G: ImperialElegyState): number => scenarioOf(G).firstTurn;

/** True during the scenario's opening turn (campaign 1, 1870 3, 1880 4). */
export const isScenarioFirstTurn = (G: ImperialElegyState, turn: number = G.turn): boolean =>
  turn === scenarioFirstTurn(G);

/** True on the scenario's final turn, replacing the hard-coded `>= 7` in `moves.ts#endPhaseTurn`/`endTurn`. */
export const isFinalTurn = (G: ImperialElegyState, turn: number = G.turn): boolean =>
  turn >= campaignWindow(G).last;

/** Number of campaign turns the scenario plays. */
export const scenarioLength = (G: ImperialElegyState): number => {
  const {first, last} = campaignWindow(G);
  return Math.max(0, last - first + 1);
};

// ---------------------------------------------------------------------------
// National Goal draws
// ---------------------------------------------------------------------------

/** The turns whose end phase draws NGs in this scenario (20.11). */
export const ngDrawTurns = (G: ImperialElegyState): number[] => scenarioOf(G).special.ngDrawTurns;

/** True when this end phase draws National Goals. */
export const drawsNgsThisTurn = (G: ImperialElegyState): boolean =>
  ngDrawTurns(G).includes(G.turn);

/** 20.11: NGs drawn in a window ("draw three, keep one"); the 1870/1880 "GE draws 2" comes from `special.startingGoalDraw`. */
export const ngDrawCount = (G: ImperialElegyState, power: Power): number => {
  const special = scenarioOf(G).special;
  return special.ngDrawCount?.[power] ?? special.startingGoalDraw?.[power] ?? 3;
};

/** 20.11 Play Note: no NGs in the campaign, 1 in 1870/1880 (the opening "draw 3, pick one"; GE draws 2).  The stored value is cards drawn. */
export const openingGoalDraw = (G: ImperialElegyState, power: Power): number =>
  scenarioOf(G).special.startingGoalDraw?.[power] ?? 0;

/** True when the scenario scores VPs at its end (the 1850 tutorial does not). */
export const countsVp = (G: ImperialElegyState): boolean => scenarioOf(G).special.countVp;

// ---------------------------------------------------------------------------
// Prep-phase extras
// ---------------------------------------------------------------------------

/** Extra cards a power is dealt in every prep phase (`1880`: OT one more). */
export const extraPrepCards = (G: ImperialElegyState, power: Power): number =>
  scenarioOf(G).special.extraPrepCards?.[power] ?? 0;

/** True when 33.1 Blood and Iron! applies (campaign only). */
export const hasBloodAndIron = (G: ImperialElegyState): boolean =>
  scenarioOf(G).special.bloodAndIron === true;

// ---------------------------------------------------------------------------
// Scenario 4 — No GW
// ---------------------------------------------------------------------------

/** Scenario 4 (playbook p. 7): if the GW starts, the alliance with more VPs wins; a tie loses for all, and a top neutral above the margin wins. */
export const isNoGwScenario = (G: ImperialElegyState): boolean => G.noGw === true;

export interface NoGwVictory {
  /** The winning powers. */
  winners: Power[];
  /** Why they won, for the log and the `G.result.reason`. */
  reason: "noGw:allianceVp" | "noGw:neutralVp" | "noGw:tie" | "noGw:single";
  /** The alliance totals that decided it. */
  te: number;
  ta: number;
  /** Margin between the two alliances. */
  margin: number;
  /** The best neutral total, when one was compared. */
  neutralBest: number | null;
}

/** Scenario 4's alliance victory; alliances come from the GW rosters once formed, otherwise the Alliance Track. */
export const noGwVictory = (
  G: ImperialElegyState,
  scores: Record<Power, number>,
  sideOf: (G: ImperialElegyState, power: Power) => "te" | "ta" | null,
): NoGwVictory => {
  const sides = POWERS.map((power) => ({power, side: sideOf(G, power)}));
  const te = sides.filter((entry) => entry.side === "te");
  const ta = sides.filter((entry) => entry.side === "ta");
  const neutrals = sides.filter((entry) => entry.side === null);
  const sum = (entries: {power: Power}[]): number =>
    entries.reduce((total, entry) => total + (scores[entry.power] ?? 0), 0);
  const teTotal = sum(te);
  const taTotal = sum(ta);
  const margin = Math.abs(teTotal - taTotal);
  const bestSide = teTotal > taTotal ? te : taTotal > teTotal ? ta : [];
  const neutralBest =
    neutrals.length === 0 ? null : Math.max(...neutrals.map((entry) => scores[entry.power] ?? 0));
  // "In the case of a tie all players lose": an equal alliance total is nobody's win, so `winners` is empty (boardgame.io reports no winner).
  if (bestSide.length === 0) {
    return {winners: [], reason: "noGw:tie", te: teTotal, ta: taTotal, margin, neutralBest};
  }
  if (neutralBest !== null && neutralBest >= margin) {
    // "If the neutral player(s) with the highest VP total has more VPs than the
    // margin of victory, they win the game ... In the case of a tie the neutral player(s) wins."  An equal total is therefore a neutral win too.
    const winners = neutrals.filter((entry) => (scores[entry.power] ?? 0) === neutralBest).map((entry) => entry.power);
    return {winners, reason: "noGw:neutralVp", te: teTotal, ta: taTotal, margin, neutralBest};
  }
  const winners = bestSide.map((entry) => entry.power);
  return {
    winners,
    reason: "noGw:allianceVp",
    te: teTotal,
    ta: taTotal,
    margin,
    neutralBest,
  };
};

// ---------------------------------------------------------------------------
// Great War entrances
// ---------------------------------------------------------------------------

/** True when the scenario replaces 31.0's neutral-VP check: the alternate GW pages give the game to the GW winner only. */
export const altGwVictoryOnly = (G: ImperialElegyState): boolean =>
  scenarioOf(G).special.altGw !== undefined;

/** True when the scenario starts with the Great War already in progress. */
export const startsInGreatWar = (G: ImperialElegyState): boolean =>
  scenarioOf(G).special.gwTutorial !== undefined || scenarioOf(G).special.altGw !== undefined;

/** The GW turn the scenario opens at (the tutorial prints turn 0's Maneuver Step; alternate setups start at 0), or null. */
export const startingGwTurn = (G: ImperialElegyState): number | null => {
  const def = scenarioOf(G);
  if (def.special.gwTutorial) return def.special.gwTutorial.turn;
  if (def.special.altGw) return 0;
  return null;
};

// ---------------------------------------------------------------------------
// Alternate GW build points
// ---------------------------------------------------------------------------

/** One way a build point may be spent (playbook p. 8, step 2). */
export type BuildPointSpend = BuildPointState["spends"][number]["field"];

/** Build points each power receives from the scenario's printed list. */
export const buildPointsFor = (def: ScenarioDef, power: Power): number =>
  def.special.altGw?.buildPoints?.[power] ?? 0;

/** Seed the build-point ledger for a scenario (empty for a non-alt setup). */
export const initialBuildPoints = (def: ScenarioDef): BuildPointState | undefined => {
  if (!def.special.altGw) return undefined;
  const remaining: Partial<Record<Power, number>> = {};
  const granted: Partial<Record<Power, number>> = {};
  for (const power of POWERS) {
    const points = buildPointsFor(def, power);
    if (points <= 0) continue;
    remaining[power] = points;
    granted[power] = points;
  }
  return {remaining, granted, spends: []};
};

/** True while a power still has build points to spend. */
export const buildPointsRemaining = (G: ImperialElegyState, power: Power): number =>
  G.buildPoints?.remaining?.[power] ?? 0;

// ---------------------------------------------------------------------------
// The GW tutorial's printed special rules (playbook p. 7)
// ---------------------------------------------------------------------------

/** True when the scenario prints "The UK cannot amphibiously assault GE home
 * spaces containing a GE naval unit(s)." */
export const ukNoAmphibiousGermanPorts = (G: ImperialElegyState): boolean =>
  scenarioOf(G).special.gwSpecial?.ukNoAmphibiousGermanPorts === true;

/** The UK amphibious restriction: the target must be a German home space holding a German naval unit (19.10's port, or the box it opens onto). */
export const blocksUkAmphibiousPort = (
  G: ImperialElegyState,
  power: Power,
  port: SpaceId,
): boolean => {
  if (power !== "UK") return false;
  const space = G.spaces[port];
  if (!space) return false;
  if (!isHomeSpace(G, port, "GE")) return false;
  return (space.units ?? []).some((id) => {
    const unit = G.units[id];
    return unit !== undefined && unit.owner === "GE" && unit.naval === true;
  });
};

/** True when the scenario prints "OT will join the Triple Alliance during the
 * winter step of GW turn 0." */
export const ottomanJoinsTaInWinter = (G: ImperialElegyState): boolean =>
  scenarioOf(G).special.gwSpecial?.ottomanJoinsTaInWinter === true;

/** True when the scenario prints "If AU does not launch a land battle against
 * Serbia on GW turn 0 they lose one stability." */
export const auSerbiaBattleOrStability = (G: ImperialElegyState): boolean =>
  scenarioOf(G).special.gwSpecial?.auSerbiaBattleOrStability === true;

/** The GW tutorial's AU/Serbia clause at the end of GW turn 0, once, from `G.gw.turnZeroBattles`. */
export const applyAuSerbiaClause = (
  G: ImperialElegyState,
  sawAustrianSerbianBattle: boolean,
  changeStability: (G: ImperialElegyState, power: Power, delta: number) => void,
): boolean => {
  if (!auSerbiaBattleOrStability(G)) return false;
  if (G.gw?.turn !== 0) return false;
  if (G.persistent.auSerbiaClauseApplied === true) return false;
  G.persistent.auSerbiaClauseApplied = true;
  if (sawAustrianSerbianBattle) return false;
  changeStability(G, "AU", -1);
  return true;
};

/** The GW tutorial's "OT joins the TA in GW turn 0's winter" clause.  Idempotent. */
export const applyOttomanWinterJoin = (G: ImperialElegyState): boolean => {
  if (!ottomanJoinsTaInWinter(G)) return false;
  if (G.gw?.turn !== 0) return false;
  if (G.persistent.ottomanWinterJoinApplied === true) return false;
  G.persistent.ottomanWinterJoinApplied = true;
  if (!G.gw) return false;
  if (G.gw.belligerents.includes("OT")) return false;
  G.powers.OT.alliance = "taCommitted";
  G.gw.ta.push("OT");
  G.gw.neutrals = G.gw.neutrals.filter((power) => power !== "OT");
  G.gw.belligerents.push("OT");
  return true;
};

// ---------------------------------------------------------------------------
// Setup helpers shared with engine/setup.ts
// ---------------------------------------------------------------------------

/** The printed space of a minor power (falls back to the map's `minorHome`). */
export const minorHomeSpace = (minor: string): SpaceId | undefined => MINOR_POWER_HOMES[minor];

/** Units an alternate-GW scenario still has to place; the data holds them by kind and the game places them legally. */
export const altGwInventory = (
  def: ScenarioDef,
  power: Power | "Italy",
): {kind: UnitKind; count: number; flags?: {indian?: true; arab?: true; cw?: true}}[] =>
  def.special.altGw?.units?.[power] ?? [];

/** Reserved stack limit during the alternate setup: two armies per space. */
export const ALT_GW_SETUP_STACK_LIMIT = 2;

/** Printed setup cap: "A maximum of 2 naval units for each player can begin the
 * game deployed on a submap." */
export const ALT_GW_SETUP_NAVAL_PER_SUBMAP = 2;

/** Army counters that occupy a printed "2 armies per space" setup slot. */
const isSetupArmy = (kind: UnitKind): boolean =>
  kind === "army" || kind === "minorArmy" || kind === "italianArmy" || kind === "usArmy";

/** The land spaces an alternate setup may place `owner`'s printed units in. */
const altGwLandPool = (G: ImperialElegyState, owner: PowerOrMinor): SpaceId[] => {
  if (owner === "IT") {
    // 22.4 puts the Italian standing armies in Rome, then the frontier spaces,
    // then any other Italian-held unification space; a scenario that prints an Italian inventory therefore uses the same printed order.
    const italian = italianArmyDeploySpaces(G);
    const controlled = Object.values(SPACES)
      .filter((space) => space.type !== "navalBox" && G.spaces[space.id]?.control === "IT")
      .map((space) => space.id)
      .sort();
    return [...new Set([...italian, ...controlled])];
  }
  const land = Object.values(SPACES).filter((space) => space.type !== "navalBox");
  if (!isPlayerOwned(owner)) {
    // A printed minor-power inventory (none is used today) stands in the minor's own controlled spaces.
    return land
      .filter((space) => G.spaces[space.id]?.control === owner)
      .map((space) => space.id)
      .sort();
  }
  const capital = capitalOf(G, owner);
  const homes = land
    .filter((space) => space.home === owner && G.spaces[space.id]?.control === owner)
    .map((space) => space.id)
    .sort();
  const controlled = land
    .filter((space) => G.spaces[space.id]?.control === owner)
    .map((space) => space.id)
    .sort();
  return [...new Set([capital, ...homes, ...controlled])];
};

/** The ports an alternate setup may place `owner`'s printed naval units in. */
const altGwNavalPool = (G: ImperialElegyState, owner: PowerOrMinor): SpaceId[] => {
  if (owner === "IT") {
    // 22.4: "Italian naval units are always placed in Naples or Piedmont if Naples is not Italian controlled."
    const naval = italianNavalDeploySpace(G);
    const ports = Object.values(SPACES)
      .filter((space) => isPort(space.id) && G.spaces[space.id]?.control === "IT")
      .map((space) => space.id)
      .sort();
    return [...new Set([...(naval === null ? [] : [naval]), ...ports])];
  }
  const ports = Object.values(SPACES)
    .filter((space) => isPort(space.id) && G.spaces[space.id]?.control === owner)
    .map((space) => space.id)
    .sort();
  if (!isPlayerOwned(owner)) return ports;
  const capital = capitalOf(G, owner);
  // The capital's own port first (London, Paris via Provence is not the capital, so the fallback is the first friendly port in name order).
  return isPort(capital) ? [...new Set([capital, ...ports])] : ports;
};

/** Place an alternate-GW inventory deterministically: reserves to the box, land in the capital and home keys (two armies per space), naval in the capital's port then others (four per port, two per submap), Italy via 22.4.  Unplaceable counters are counted in `G.flags` and never dropped. */
export const placeAltGwInventory = (
  G: ImperialElegyState,
  owner: PowerOrMinor,
  inventory: {kind: UnitKind; count: number; flags?: {indian?: true; arab?: true; cw?: true}}[],
): Unit[] => {
  const placed: Unit[] = [];
  const landPool = altGwLandPool(G, owner);
  const navalPool = altGwNavalPool(G, owner);
  const landTarget = (kind: UnitKind): SpaceId | null => {
    for (const space of landPool) {
      if (landUnitsIn(G, space).length >= landStackingLimit(space)) continue;
      if (isSetupArmy(kind) && landUnitsIn(G, space).filter((unit) => isSetupArmy(unit.kind)).length >= ALT_GW_SETUP_STACK_LIMIT) {
        continue;
      }
      return space;
    }
    return null;
  };
  const navalOnSubmap = (submap: string): number =>
    Object.values(G.units).filter(
      (unit) =>
        unit.owner === owner &&
        unit.naval === true &&
        unit.space !== null &&
        unit.space !== undefined &&
        SPACES[unit.space]?.submap === submap,
    ).length;
  const navalTarget = (): SpaceId | null => {
    for (const port of navalPool) {
      if (navalUnitsIn(G, port).length >= PORT_NAVAL_LIMIT) continue;
      const submap = SPACES[port]?.submap ?? "main";
      if (submap !== "main" && navalOnSubmap(submap) >= ALT_GW_SETUP_NAVAL_PER_SUBMAP) continue;
      return port;
    }
    return null;
  };
  for (const entry of inventory) {
    for (let i = 0; i < entry.count; i += 1) {
      const extra: Partial<Unit> = entry.flags === undefined ? {} : {flags: {...entry.flags}};
      if (entry.kind === "reserveArmy") {
        // The reserve-army holding box is a per-power record; Italy has no
        // player seat, so its printed reserve counter stays a space-less non-player counter (the same shape the historical GW setup uses).
        const unit = placeUnit(G, owner, entry.kind, null, 2, extra);
        if (isPlayerOwned(owner)) G.powers[owner].reserves.push(unit.id);
        placed.push(unit);
        continue;
      }
      const naval = entry.kind === "squadron" || entry.kind === "dreadnought";
      const steps: 1 | 2 =
        entry.kind === "eliteCorps" || entry.kind === "expeditionary" || entry.kind === "zouave" || entry.kind === "eliteColonialEf"
          ? 1
          : 2;
      if (naval) {
        const target = navalTarget();
        const port = target ?? navalPool[0];
        if (port === undefined) continue;
        if (target === null) G.flags.altGwNavalOverstacked = Number(G.flags.altGwNavalOverstacked ?? 0) + 1;
        placed.push(placeUnit(G, owner, entry.kind, port, steps, extra));
        continue;
      }
      const target = landTarget(entry.kind);
      const space = target ?? landPool[0];
      if (space === undefined) continue;
      if (target === null) G.flags.altGwOverstacked = Number(G.flags.altGwOverstacked ?? 0) + 1;
      placed.push(placeUnit(G, owner, entry.kind, space, steps, extra));
    }
  }
  return placed;
};

/** Alternate-GW step 3, "Taking Control of Uncontrolled Spaces": each power takes its printed Africa/Asia keys in turn order, one per round (UK two). */
export const applyAltGwUncontrolledSpaces = (G: ImperialElegyState, def: ScenarioDef): number => {
  const alt = def.special.altGw;
  if (!alt || !G.gw) return 0;
  const order: Power[] = [
    ...G.gw.order.filter((slot): slot is Power => isPower(slot)),
  ];
  // 25.7 lists the belligerents first; the remaining powers follow in seat order.
  for (const power of POWERS) if (!order.includes(power)) order.push(power);
  /** Keys reachable from a space the power already controls, by land or sea. */
  const reachable = (power: Power): Set<SpaceId> => {
    const seen = new Set<SpaceId>();
    const queue: SpaceId[] = [];
    for (const [id, state] of Object.entries(G.spaces)) {
      if (state.control === power || state.ally === power) {
        seen.add(id);
        queue.push(id);
      }
    }
    while (queue.length > 0) {
      const current = queue.shift()!;
      for (const next of neighboursOf(current)) {
        if (seen.has(next)) continue;
        if (!G.spaces[next]) continue;
        const def2 = SPACES[next];
        // A LoC may pass through friendly controlled spaces only; an
        // uncontrolled key is a valid *target*, not a stepping stone, so it is recorded as reachable without being expanded.
        const passable = G.spaces[next].control === power
          || G.spaces[next].ally === power
          || (def2 !== undefined && def2.type === "navalBox");
        seen.add(next);
        if (passable) queue.push(next);
      }
    }
    return seen;
  };
  const continentOf = (space: SpaceId): string => SPACES[space]?.region ?? "";
  const candidates = (power: Power, region: "africa" | "asia"): SpaceId[] => {
    const reach = reachable(power);
    return Object.values(SPACES)
      .filter((space) => {
        if (space.type !== "key" && space.type !== "capital" && space.type !== "subcapital") return false;
        const state = G.spaces[space.id];
        if (!state || state.control !== null) return false;
        if (continentOf(space.id) !== region) return false;
        return reach.has(space.id);
      })
      .map((space) => space.id)
      .sort();
  };
  let applied = 0;
  const remaining = new Map<Power, {africa: number; asia: number}>();
  for (const power of order) {
    const counts = alt.uncontrolledKeys[power];
    if (counts !== undefined) remaining.set(power, {africa: counts.africa, asia: counts.asia});
  }
  let progressed = true;
  while (progressed) {
    progressed = false;
    for (const power of order) {
      const counts = remaining.get(power);
      if (counts === undefined) continue;
      let picksLeft = power === "UK" ? 2 : 1;
      for (const region of ["africa", "asia"] as const) {
        while (picksLeft > 0 && counts[region] > 0) {
          const space = candidates(power, region)[0];
          if (space === undefined) break;
          setSpaceControl(G, space, power);
          log(G, power, "gwSetupControl", {space, region});
          counts[region] -= 1;
          picksLeft -= 1;
          applied += 1;
          progressed = true;
        }
      }
    }
  }
  for (const [power, counts] of remaining) {
    for (const region of ["africa", "asia"] as const) {
      if (counts[region] > 0) {
        log(G, power, "gwSetupControlShortfall", {region, missing: counts[region]});
      }
    }
  }
  return applied;
};

// ---------------------------------------------------------------------------
// Convenience
// ---------------------------------------------------------------------------

/** The definition a live state is playing. */
export const scenarioDefOf = (G: ImperialElegyState): ScenarioDef => scenarioOf(G);

/** Look up a scenario by id (setup paths, tests, the lobby). */
export const scenarioDef = (id: ScenarioId): ScenarioDef => scenarioById(id);

/** Owner-agnostic label for a scenario, for logs. */
export const scenarioName = (G: ImperialElegyState): string => scenarioOf(G).name;

/** Every scenario id the engine can start. */
export type {ScenarioId};

/** The power a minor's units belong to for control purposes, or null. */
export const isPlayerOwned = (owner: PowerOrMinor): owner is Power =>
  (POWERS as readonly PowerOrMinor[]).includes(owner);

/** A freshly-dealt `ctx` for a scenario helper that needs dice. */
export type ScenarioCtx = Ctx;
