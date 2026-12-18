/**
 * Rule 34.4.5 — Free Bot Redeployment (March 2026 errata): at the start of a war's
 * or the GW's maneuver step, bots redeploy 1 army (Easy), 1/2 of all armies
 * (Normal) or all armies (Hard), moving as in peacetime through spaces they
 * control.  34.2 says "roll a die" for what the PAC leaves open; the engine stays
 * deterministic by moving each army to the controlled space nearest an enemy,
 * only on a strict improvement.
 */

import {Ctx} from "boardgame.io";
import {ImperialElegyState, Power, POWERS, SpaceId} from "../types";
import {connectionBetween, isNavalBox, neighboursOf} from "../constant/spaces";
import {botDifficultyOf, botProfileOf, isBotPower} from "../configuration";
import {
  hostileOwner,
  isArmyKind,
  isPower,
  landUnitsIn,
  log,
  movementEndProblem,
} from "./rules";

/** Human names for the printed levels, used in the log line. */
const DIFFICULTY_LABEL: Record<"easy" | "normal" | "hard", string> = {
  easy: "Easy",
  normal: "Normal",
  hard: "Hard",
};

/** 34.1/34.4.5: how many of `armies` the difficulty lets the bot redeploy. */
export const botRedeployCount = (
  difficulty: "easy" | "normal" | "hard",
  armies: number,
): number => {
  if (armies <= 0) return 0;
  if (difficulty === "easy") return 1;
  // "1/2 of all their armies", rounded up like the other "half" quantities (15.2.3's reserve deployment).
  if (difficulty === "normal") return Math.ceil(armies / 2);
  return armies;
};

/** True when the seat is driven by rule 34 in either match mode. */
const isBotSeat = (G: ImperialElegyState, power: Power): boolean =>
  isBotPower(G, power) || G.powers[power]?.flags?.isBot === true;

/** The power's own armies (never an ally's contingent sharing the space). */
const botArmies = (G: ImperialElegyState, power: Power) =>
  Object.values(G.units).filter(
    (unit) =>
      unit.owner === power &&
      unit.steps > 0 &&
      !unit.naval &&
      isArmyKind(unit.kind) &&
      unit.space !== undefined &&
      unit.space !== null,
  );

/** The errata's path rule: every hop and the destination must be controlled land — stricter than 12.15. */
const controlledLandPath = (
  G: ImperialElegyState,
  power: Power,
  from: SpaceId,
  to: SpaceId,
): boolean => {
  if (from === to) return false;
  if (isNavalBox(from) || isNavalBox(to)) return false;
  const controlled = (id: SpaceId): boolean => G.spaces[id]?.control === power;
  const passable = (id: SpaceId): boolean =>
    controlled(id) &&
    !landUnitsIn(G, id).some((unit) => hostileOwner(G, power, unit.owner));
  if (!passable(to)) return false;
  const seen = new Set<SpaceId>([from]);
  const queue: SpaceId[] = [from];
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const next of neighboursOf(current)) {
      if (seen.has(next)) continue;
      const connection = connectionBetween(current, next);
      if (!connection || connection.type === "sea") continue;
      seen.add(next);
      if (next === to) return true;
      if (!passable(next)) continue;
      queue.push(next);
    }
  }
  return false;
};

/** Land distance to the nearest enemy via land BFS; naval boxes are never part of the walk. */
const distanceToEnemy = (G: ImperialElegyState, power: Power): Map<SpaceId, number> => {
  const distance = new Map<SpaceId, number>();
  const queue: SpaceId[] = [];
  for (const space of Object.keys(G.spaces)) {
    if (isNavalBox(space)) continue;
    const hostile = landUnitsIn(G, space).some((unit) => hostileOwner(G, power, unit.owner));
    if (hostile) {
      distance.set(space, 0);
      queue.push(space);
    }
  }
  while (queue.length > 0) {
    const current = queue.shift()!;
    const from = distance.get(current) ?? 0;
    for (const next of neighboursOf(current)) {
      if (isNavalBox(next) || distance.has(next)) continue;
      const connection = connectionBetween(current, next);
      if (!connection || connection.type === "sea") continue;
      distance.set(next, from + 1);
      queue.push(next);
    }
  }
  return distance;
};

/** The best controlled destination for one army: strictly closer to an enemy, reachable, and not overstacked; ids break ties for reproducibility. */
const botRedeployDestination = (
  G: ImperialElegyState,
  power: Power,
  distance: ReadonlyMap<SpaceId, number>,
  unitId: string,
): SpaceId | null => {
  const unit = G.units[unitId];
  if (!unit?.space) return null;
  const from = unit.space;
  const current = distance.get(from);
  if (current === undefined) return null;
  let best: {space: SpaceId; distance: number} | null = null;
  for (const space of Object.keys(G.spaces).sort()) {
    if (space === from || isNavalBox(space)) continue;
    const to = distance.get(space);
    if (to === undefined || to >= current) continue;
    if (!controlledLandPath(G, power, from, space)) continue;
    if (movementEndProblem(G, space, [unit]) !== null) continue;
    if (best === null || to < best.distance) best = {space, distance: to};
  }
  return best?.space ?? null;
};

/** Run 34.4.5 for one maneuver step; `stamp` (war or GW turn) guards `G.flags` against a repeated phase hook. */
export const botFreeRedeployment = (
  G: ImperialElegyState,
  ctx: Ctx | undefined,
  powers: readonly Power[],
  stamp: string,
): number => {
  const flag = `botRedeploy:${stamp}`;
  if (G.flags[`${flag}Done`] === true) return 0;
  G.flags[`${flag}Done`] = true;
  let moved = 0;
  const difficulty = botDifficultyOf(G);
  const victoria = botProfileOf(G) === "victoria";
  for (const power of POWERS) {
    if (!powers.includes(power) || G.powers[power]?.eliminated) continue;
    if (!isBotSeat(G, power)) continue;
    const armies = botArmies(G, power);
    // The Victoria bot (v2) redeploys exactly 1 army at every maneuver step, with
    // no difficulty split; Rule 34.4.5's counts stand for the printed bot.
    const count = victoria ? botRedeployCount("easy", armies.length) : botRedeployCount(difficulty, armies.length);
    if (count <= 0) continue;
    const distance = distanceToEnemy(G, power);
    // Closest-first: the armies already nearest the front are the ones a redeployment helps most, and the order keeps the result deterministic.
    const ordered = [...armies].sort((a, b) => {
      const da = distance.get(a.space as SpaceId) ?? Number.MAX_SAFE_INTEGER;
      const db = distance.get(b.space as SpaceId) ?? Number.MAX_SAFE_INTEGER;
      return da - db || a.id.localeCompare(b.id);
    });
    let used = 0;
    for (const unit of ordered) {
      if (used >= count) break;
      const from = unit.space as SpaceId;
      const to = botRedeployDestination(G, power, distance, unit.id);
      if (to === null) continue;
      // Move through the engine's own space bookkeeping so occupation and the space `units` lists stay in step.
      G.spaces[from].units = G.spaces[from].units.filter((id) => id !== unit.id);
      G.spaces[to].units.push(unit.id);
      unit.space = to;
      used += 1;
      moved += 1;
    }
    if (used > 0) {
      log(G, power, "botFreeRedeploy", {
        difficulty: DIFFICULTY_LABEL[difficulty],
        armies: armies.length,
        count: used,
      });
    } else if (count > 0) {
      // Nothing improved: record that the entitlement was used and had no legal move, so the status document can tell "no move" from "not run".
      log(G, power, "botFreeRedeploy", {
        difficulty: DIFFICULTY_LABEL[difficulty],
        armies: armies.length,
        count: 0,
      });
    }
  }
  return moved;
};

/**
 * The Victoria bot (v2, p. 1) end-phase entitlement: "all bots redeploy 1 army for
 * free, in turn order."  The sheet prints it as a step of the End Phase, not the
 * maneuver steps 34.4.5 covers, so this runs once per turn from the end phase and
 * stamps itself the same way.
 */
export const botEndPhaseRedeployment = (G: ImperialElegyState): number => {
  if (botProfileOf(G) !== "victoria") return 0;
  const living = POWERS.filter((power) => G.powers[power] && !G.powers[power].eliminated && isBotSeat(G, power));
  return botFreeRedeployment(G, undefined, living, `end:${G.turn}`);
};

/** Rule 34.4.5's bot participants in a limited war. */
export const warBotPowers = (G: ImperialElegyState): Power[] => {
  const war = G.war;
  if (!war) return [];
  const out: Power[] = [];
  const all = [
    war.attacker,
    ...war.attackerAllies,
    war.defender,
    ...war.defenderAllies,
  ];
  for (const power of all) {
    if (isPower(power) && !out.includes(power)) out.push(power);
  }
  return out;
};

/** Rule 34.4.5's bot participants in the Great War. */
export const gwBotPowers = (G: ImperialElegyState): Power[] => {
  if (!G.gw) return [];
  return [...new Set([...G.gw.te, ...G.gw.ta])].filter((power) => isPower(power));
};
