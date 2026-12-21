/**
 * Seeded self-play harness: the real boardgame.io reducer (seeded random plugin,
 * phase/turn flow, move validation, playerView) driven by `botDecision` for every
 * seat, so a failure is an engine or rules bug.
 */
import {Ctx} from "boardgame.io";
import {CreateGameReducer, InitializeGame, ProcessGameConfig} from "boardgame.io/internal";
import {ImperialElegyGameDef} from "../../src/imperialElegy/game";
import {redactForView} from "../../src/imperialElegy/engine/privacy";
import {setupImperialElegy} from "../../src/imperialElegy/engine/setup";
import type {ScenarioId} from "../../src/imperialElegy/constant/scenarios";
import {botDecision, phaseExitMove, type PacificationPolicy} from "../../src/imperialElegy/engine/bot";
import {ImperialElegyState, POWERS, Power} from "../../src/imperialElegy/types";
import {ensureStateDefaults} from "../../src/imperialElegy/engine/migrations";
import {SPACES, isNavalBox, neighboursOf, portBoxes} from "../../src/imperialElegy/constant/spaces";
import {planNavalMove} from "../../src/imperialElegy/engine/navalMovement";
import {amphibiousAssaultCheck, navalInterceptCheck} from "../../src/imperialElegy/moves";
import {isArmyKind, landUnitsIn, allied, movementEndProblem, warDeclarationEntitlement} from "../../src/imperialElegy/engine/rules";
import {hasCounterFor, hasOttomanArmyCounterFor, hasUkArmyCounterFor} from "../../src/imperialElegy/engine/counters";
import {placeUnit} from "../../src/imperialElegy/engine/effects";
import {atWar, commandsAlliedMinor, controlledBy, maneuverDestinationProblem, friendlySpace, hostileOwner, navalUnitsIn, ownsKey, PORT_NAVAL_LIMIT} from "../../src/imperialElegy/engine/rules";
import {performGwManeuver} from "../../src/imperialElegy/engine/greatWarFlow";
import {gwActionAllowance, gwCardProblem, hasLiveGwImpulse} from "../../src/imperialElegy/engine/gwImpulse";
import {facedownGwCombatCards} from "../../src/imperialElegy/engine/combatCards";
import {hasTruce, validateWarAim} from "../../src/imperialElegy/engine/limitedWar";
import {outbreakGreatWar} from "../../src/imperialElegy/engine/greatWar";
import {ukBalanceOfPowerOwed} from "../../src/imperialElegy/engine/botHomeCards";
import {checkAll, formatViolation, formatViolations, type CheckLevel} from "../../src/imperialElegy/testing/invariants";

export interface SimOptions {
  seed: string | number;
  /** Play a printed scenario (`IE_playbook.pdf` pp. 3-10) instead of the 1850 setup. */
  scenario?: ScenarioId;
  /** Start the match in the Great War (25.x) instead of 1850. */
  greatWar?: boolean;
  /** Advance a unit toward the nearest enemy when the bot would otherwise pass, driving contact/battles/retreats. */
  aggressive?: boolean;
  declineColonialTransfers?: boolean;
  shouldPacify?: PacificationPolicy;
  /** Declare a legal limited war in the action phase; the Rule 34 bot never does, so `wartime` would be skipped. */
  war?: boolean;
  /** Build fleets, sail them and fight naval battles (19.1–19.9, 19.0 contact). */
  navy?: boolean;
  /** Stage two armies plus an escort next to an enemy port each action phase so 19.10 runs. */
  amphibious?: boolean;
  /** Hard cap on dispatched actions. */
  maxSteps?: number;
  /** Stop before the game ends once this holds (the GW scenarios prove only the first war turn). */
  stop?: (G: ImperialElegyState) => boolean;
  /** Randomised pending choices instead of the first option; `rng` picks them. */
  chaos?: number;
  rng?: () => number;
  trace?: (step: number, event: SimEvent) => void;
  /** Called after every action with the post-state and event (invariant census, replay tooling). */
  observe?: (step: number, G: ImperialElegyState, event: SimEvent) => void;
}

export interface SimEvent {
  step: number;
  phase: string;
  turn: number;
  power: Power | null;
  move: string;
  args: unknown[];
  status: "ok" | "invalid" | "no-such-move" | "threw";
  error?: string;
}

export interface SimIssue {
  kind: "illegal" | "stall" | "invariant" | "exception" | "unfinished";
  step: number;
  turn: number;
  phase: string;
  power: Power | null;
  move?: string;
  args?: unknown[];
  detail: string;
  /** Catalog ids this issue reports (A/B/C group), when it is an invariant break. */
  codes?: string[];
}

export interface SimResult {
  seed: string | number;
  steps: number;
  phase: string;
  turn: number;
  finished: boolean;
  result: ImperialElegyState["result"];
  issues: SimIssue[];
  gw: boolean;
  events: SimEvent[];
  /** How often each catalog id broke, across every check this run performed. */
  invariantCounts: Record<string, number>;
  /** The first reported break of each catalog id, for the census report. */
  invariantSamples: Record<string, string>;
  /** Full-tier passes: phase boundaries plus the step cadence. */
  fullChecks: number;
  /** Phase changes in this run (each one is a full-tier pass). */
  phaseBoundaries: number;
  /** The authoritative end state (for milestone assertions and reports). */
  finalState: ImperialElegyState;
}

const cloneCtx = (ctx: Ctx): Ctx => JSON.parse(JSON.stringify(ctx)) as Ctx;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The seat the board (or the hotseat driver) would click for right now. */
export function actingSeatFor(G: ImperialElegyState, ctx: Ctx, states: Map<string, ImperialElegyState>): string | null {
  if (G.pending) {
    const owner = G.pending.power;
    return String(POWERS.indexOf(owner));
  }
  if (G.phase === "wartime" && ukBalanceOfPowerOwed(G, "UK")) {
    return String(POWERS.indexOf("UK"));
  }
  if (G.phase === "end" || G.phase === "gwPlanning" || G.phase === "gwWinter") {
    // Sequential per-player turns: pick the first power that has not acted yet.
    const undone = POWERS.find((p) => {
      const own = states.get(String(POWERS.indexOf(p))) ?? G;
      return !own.powers[p].flags.endDone;
    });
    if (G.phase === "end" && undone) return String(POWERS.indexOf(undone));
    return ctx.currentPlayer ?? null;
  }
  if (G.phase === "prep" || G.phase === "diplomacy") {
    // The home-card step follows the engine's cursor, not boardgame.io's: a
    // scenario can settle a seat's obligation without advancing
    // `ctx.currentPlayer` (1870 skips GE's home card on turn 1).
    if (G.phase === "diplomacy" && G.powers[G.activePower].flags.homeChosen !== true) {
      return String(POWERS.indexOf(G.activePower));
    }
    return ctx.currentPlayer ?? null;
  }
  if (
    G.phase === "wartime" && G.war?.status === "alliance" &&
    G.war.defenderSetupDone === false && POWERS.includes(G.war.defender as Power)
  ) {
    // The defender has a separate setup decision before the attacker starts
    // maneuver. It does not change the impulse cursor, so schedule that seat
    // explicitly just as the live bot driver does.
    return String(POWERS.indexOf(G.war.defender as Power));
  }
  return String(POWERS.indexOf(G.activePower));
}

/** Structural invariants from `src/imperialElegy/testing/invariants/`; `level: "full"` adds
 * board and serialization checks, so the loop asks only at phase boundaries. */
export function checkInvariants(G: ImperialElegyState, level: CheckLevel = "cheap"): string[] {
  return checkAll(G, {level})
    .filter((violation) => violation.severity === "error")
    .map(formatViolation);
}

/** Harness-only move that opens the Great War inside a real move, so it has `ctx.random`. */
const simOutbreak = (G: ImperialElegyState, ctx: Ctx): void => {
  for (const p of POWERS) {
    G.powers[p].alliance = p === "GE" || p === "AU" || p === "OT" ? "taCommitted" : "teCommitted";
  }
  G.wtt = 5;
  outbreakGreatWar(G, ctx, "GE", "sim" as any, undefined);
  G.phase = "gwPlanning";
};

/** Harness-only setup move: two armies and a squadron in a naval box so 19.10 can launch. */
const simStageAmphibious = (G: ImperialElegyState, ctx: Ctx): void => {
  if (G.phase !== "action" || G.pending !== null) return;
  const power = G.activePower;
  const stageKey = `${G.turn}:${power}`;
  if (G.flags.simAmphibStageTurn === stageKey) return;
  G.flags.simAmphibStageTurn = stageKey;
  // Find a friendly home port whose adjacent box touches an enemy port.
  for (const [port, def] of Object.entries(SPACES)) {
    if (def.home !== power || !portBoxes(port).length) continue;
    if (!friendlySpace(G, port, power)) continue;
    for (const box of portBoxes(port)) {
      const enemies = Object.keys(SPACES).filter((id) =>
        portBoxes(id).includes(box) && G.spaces[id]?.control !== null && !friendlySpace(G, id, power));
      if (enemies.length === 0) continue;
      const target = enemies[0];
      // 19.10 needs the armies *and* an escort in the box (12.3 transport).
      const present = landUnitsIn(G, box).filter((unit) => unit.owner === power && isArmyKind(unit.kind)).length;
      // Staging must respect 4.2 like a real build, or the census reports an
      // unreachable state.
      for (let count = present; count < 2 && hasCounterFor(G, power, "army"); count += 1) {
        if (power === "OT" && !hasOttomanArmyCounterFor(G, "turkish")) break;
        if (power === "UK" && !hasUkArmyCounterFor(G, "british")) break;
        placeUnit(G, power, "army", box, 2);
      }
      if (navalUnitsIn(G, box).filter((unit) => unit.owner === power).length === 0 && hasCounterFor(G, power, "squadron")) {
        placeUnit(G, power, "squadron", box, 2);
      }
      G.flags.simAmphibTarget = target;
      return;
    }
  }
  void ctx;
};

const simMarkAmphibious = (G: ImperialElegyState, _ctx: Ctx, key: string): void => {
  G.flags.simAmphibLastKey = key;
};

const withSimMoves = (def: typeof ImperialElegyGameDef): typeof ImperialElegyGameDef => {
  const phases: Record<string, any> = {};
  for (const [name, phase] of Object.entries(def.phases ?? {})) {
    phases[name] = {
      ...phase,
      turn: {
        ...phase.turn,
        stages: {play: {moves: {...(phase.turn as any)?.stages?.play?.moves, simOutbreak, simStageAmphibious, simMarkAmphibious}}},
      },
    };
  }
  return {...def, moves: {...def.moves, simOutbreak, simStageAmphibious, simMarkAmphibious}, phases: phases as any};
};

/** Opposing alliance of `power`, from the GW boxes. */
const gwEnemiesOf = (G: ImperialElegyState, power: Power): Power[] => {
  if (!G.gw) return [];
  const side = G.gw.te.includes(power) ? "te" : G.gw.ta.includes(power) ? "ta" : null;
  if (side === null) return [];
  const rivals = side === "te" ? G.gw.ta : G.gw.te;
  return rivals.filter((p) => !G.powers[p].eliminated);
};

/** A legal declaration of war, built through `validateWarAim` so a refusal is genuine. */
const aggressiveWarDeclaration = (
  G: ImperialElegyState,
  power: Power,
): {move: string; args: unknown[]} | null => {
  if (G.phase !== "action" || G.war !== null || G.wtt >= 3) return null;
  // Never stack a declaration on an open decision (Napoleon's Legacy, minor aid).
  if (G.pending !== null) return null;
  // A declaration needs a real budget to spend; `declareWar` charges CP.
  if (G.cpRemaining < 1) return null;
  // `actionCpSpentThisImpulse` is NOT a gate: the bot sets it when it banks CP.
  if (G.powers[power].eliminated) return null;
  // Errata 12.17: an impulse card must be committed whole with nothing spent;
  // otherwise banked/chain CP is legal, so 2 stays the default.
  const cp = G.impulseCardCp ?? 2;
  if (G.cpRemaining < cp) return null;
  if (G.impulseCardCp !== null && G.cpRemaining !== G.impulseCardCp) return null;

  for (const defender of POWERS) {
    if (defender === power || G.powers[defender].eliminated) continue;
    // 13.4: a declaration on an allied power is refused outright.
    if (allied(G, power, defender)) continue;
    // 13.5: a truce blocks a declaration (a just-settled war leaves a 1-turn one).
    if (hasTruce(G, power, defender)) continue;
    // `controlledBy` (not raw `control`) is what `validateWarAim` uses.
    const objectives = Object.keys(SPACES).filter(
      (id) => SPACES[id].type === "key" && controlledBy(G, id, defender),
    );
    for (const objective of objectives) {
      const validation = validateWarAim(G, power, defender, "conquest", [objective]);
      if (!validation.ok) continue;
      return {move: "declareWar", args: [defender, "conquest", [objective], cp]};
    }
  }
  return null;
};

/** One naval action (`constructFleet`, `navalMove`, `navalBattle`), driving 19.1–19.9. */
const navalAction = (
  G: ImperialElegyState,
  power: Power,
): {move: string; args: unknown[]} | null => {
  const me = G.powers[power];
  if (me.eliminated) return null;
  // Only a *live* GW uses the GW budget; a finished war keeps `active` false.
  const gwManeuver = G.phase === "gwManeuver" && G.gw?.active === true;
  // 27.1's ledger refuses a second maneuver once the budget action is spent.
  if (gwManeuver && hasLiveGwImpulse(G) && !gwActionAllowance(G, power, "naval").ok) return null;
  // The live budget is impulse CP in the action phase, the war/GW budget otherwise.
  const budget = gwManeuver
    ? me.gwBudget ?? 0
    : G.phase === "wartime" && G.war
      ? G.war.budgets[power] ?? 0
      : G.cpRemaining;
  if (budget < 1) return null;

  // The bot may have spent the budget between calls, so re-check.
  if (budget < 1) return null;

  // 1. 19.10 amphibious assault, probed with the move's own check; once per
  // impulse, since the staging move refills the box.
  const amphibKey = `${G.turn}:${power}:${G.cpRemaining}`;
  if ((G.phase === "action" || G.phase === "wartime") && G.flags.simAmphibLastKey !== amphibKey) {
    for (const box of Object.keys(G.spaces)) {
      if (!isNavalBox(box)) continue;
      const armies = landUnitsIn(G, box).filter((unit) => unit.owner === power && isArmyKind(unit.kind));
      if (armies.length === 0) continue;
      const fleet = navalUnitsIn(G, box).filter((unit) => unit.owner === power);
      if (fleet.length === 0) continue;
      const targets = Object.keys(SPACES).filter((id) => portBoxes(id).includes(box));
      for (const port of targets) {
        const ids = armies.slice(0, 2).map((unit) => unit.id);
        if (amphibiousAssaultCheck(G, power, box, port, ids).ok) {
          return {move: "amphibiousAssault", args: [box, port, ids]};
        }
      }
    }
  }


  // 19.1 only exists at war: a peaceful sea move never opens an interception window.
  const hostile = POWERS.some((other) => other !== power && atWar(G, power, other));

  // 2. Attack with a fleet that already has a legal target (19.0); a battle needs
  // an *enemy*, so the check is `hostileOwner`.
  for (const unit of Object.values(G.units)) {
    if (unit.owner !== power || !unit.naval || !unit.space) continue;
    const from = unit.space;
    for (const to of neighboursOf(from)) {
      if (!G.spaces[to]) continue;
      const plan = planNavalMove(G, power, from, to, {allowEnemyDestination: true});
      if (!plan.ok) continue;
      const contact = navalUnitsIn(G, to).some((other) => hostileOwner(G, power, other.owner));
      if (!contact) continue;
      return {move: "navalBattle", args: [from, to]};
    }
  }

  // 3. Move toward the nearest enemy fleet; a move into the enemy's box is still
  // `navalMove` (19.0).
  const enemyBoxes = new Set<string>();
  for (const [id, space] of Object.entries(G.spaces)) {
    if (!space.units.some((uid) => {
      const other = G.units[uid];
      return other && other.naval && hostileOwner(G, power, other.owner);
    })) continue;
    enemyBoxes.add(id);
  }
  void hostile;
  for (const unit of Object.values(G.units)) {
    if (unit.owner !== power || !unit.naval || !unit.space) continue;
    const from = unit.space;
    const step = enemyBoxes.size > 0 ? nextHopToward(G, from, enemyBoxes) : null;
    // Prefer an EMPTY box: a move into enemy ships resolves as a contact battle,
    // closing the 19.1 window (an empty box next to an enemy port).
    const interceptable = neighboursOf(from).filter((id) => {
      if (!isNavalBox(id) || navalUnitsIn(G, id).length > 0) return false;
      return Object.keys(SPACES).some((port) =>
        portBoxes(port).includes(id) && G.spaces[port]?.control !== null
        && !friendlySpace(G, port, power));
    });
    const rest = neighboursOf(from).filter((id) => !navalUnitsIn(G, id).length);
    const candidates = [...interceptable, ...(step !== null ? [step] : []), ...rest, ...neighboursOf(from)]
      .filter((id, i, arr) => arr.indexOf(id) === i);
    for (const to of candidates) {
      if (!G.spaces[to]) continue;
      const contact = navalUnitsIn(G, to).some((other) => hostileOwner(G, power, other.owner));
      // 26.x is stricter than 12.3: a GW naval move must end in a naval box or
      // friendly port.
      if (gwManeuver && !isNavalBox(to) && !friendlySpace(G, to, power)) continue;
      // 5.5.4: a port holds at most four naval units, so skip a full port.
      if (!isNavalBox(to) && !contact && navalUnitsIn(G, to).length >= PORT_NAVAL_LIMIT) continue;
      if (budget < 1) return null;
      // 32.5: rebels and non-rebels cannot coexist, so ask the flow's gate.
      if (gwManeuver && maneuverDestinationProblem(G, power, {kind: "naval", to, unitIds: [unit.id]}) !== null) continue;
      // Let the planner decide: it refuses an empty enemy/neutral port and allows
      // one holding enemy ships (19.0).
      const plan = planNavalMove(G, power, from, to, contact ? {allowEnemyDestination: true} : {});
      if (!plan.ok || plan.cost < 1) continue;
      return {move: "navalMove", args: [[unit.id], to]};
    }
  }

  // 4. 19.1 interception: a random answer may decline the board's button.
  for (const port of Object.keys(G.spaces)) {
    if (isNavalBox(port) || !portBoxes(port).length) continue;
    if (!friendlySpace(G, port, power)) continue;
    for (const box of portBoxes(port)) {
      if (navalInterceptCheck(G, power, port, box).ok) {
        return {move: "navalIntercept", args: [port, box]};
      }
    }
  }

  // 5. Build a squadron in a home port with room and a free counter.
  if (G.phase === "action" && budget >= 2) {
    for (const [id, def] of Object.entries(SPACES)) {
      if (def.home !== power) continue;
      if (!portBoxes(id).length) continue;
      if (!ownsKey(G, id, power)) continue;
      if (navalUnitsIn(G, id).length >= PORT_NAVAL_LIMIT) continue;
      if (!hasCounterFor(G, power, "squadron")) continue;
      return {move: "constructFleet", args: [id, "squadron"]};
    }
  }
  return null;
};

/** One aggressive GW maneuver for a seat: deploy/refit/march into contact. */
const aggressiveGwMove = (
  G: ImperialElegyState,
  power: Power,
  phase: "gwPlanning" | "gwManeuver",
): {move: string; args: unknown[]} | null => {
  if (!G.gw) return null;
  const me = G.powers[power];
  if (me.eliminated) return null;
  const enemies = gwEnemiesOf(G, power);
  if (enemies.length === 0) return null;
  // Both GW steps spend the same budget.
  if ((me.gwBudget ?? 0) < 1) return null;
  // 27.1's ledger refuses a second maneuver once the budget action is spent.
  if (phase === "gwManeuver" && G.gw?.active === true && hasLiveGwImpulse(G)
    && !gwActionAllowance(G, power, "march").ok) return null;

  // 26.x planning: draft onto a home key so there is something to march with.
  if (phase === "gwPlanning") {
    if (me.manpower < 1) return null;
    const home = Object.keys(G.spaces).find((id) => G.spaces[id].control === power
      && G.spaces[id].units.length === 0
      && G.spaces[id].trench);
    if (home === undefined) return null;
    return {move: "gwDraft", args: [home]};
  }

  // Maneuver: attack when already adjacent, otherwise march toward contact.
  const enemySpaces = new Set<string>();
  for (const [id, space] of Object.entries(G.spaces)) {
    if (space.units.some((uid) => {
      const unit = G.units[uid];
      if (!unit || unit.naval) return false;
      return hostileOwner(G, power, unit.owner);
    })) enemySpaces.add(id);
  }
  // 26.x: a land battle starts from an adjacent friendly space.
  for (const [id, space] of Object.entries(G.spaces)) {
    // A naval box is never a land-battle origin (26.x).
    if (isNavalBox(id)) continue;
    for (const uid of space.units) {
      const unit = G.units[uid];
      if (!unit || unit.naval || unit.owner !== power) continue;
      for (const to of neighboursOf(id)) {
        if (isNavalBox(to)) continue;
        if (enemySpaces.has(to)) return {move: "landBattle", args: [id, to]};
      }
    }
  }
  // Otherwise march one hop toward the nearest enemy, into a friendly empty space.
  for (const [id, space] of Object.entries(G.spaces)) {
    for (const uid of space.units) {
      const unit = G.units[uid];
      if (!unit || unit.naval || unit.owner !== power) continue;
      if (isNavalBox(id) || !friendlySpace(G, id, power)) continue;
      const step = nextHopToward(G, id, enemySpaces);
      if (step === null || enemySpaces.has(step)) continue;
      const target = G.spaces[step];
      if (!target || isNavalBox(step) || !friendlySpace(G, step, power)) continue;
      if (target.units.some((other) => {
        const candidate = G.units[other];
        return candidate && !candidate.naval && hostileOwner(G, power, candidate.owner);
      })) continue;
      return {move: "gwMarch", args: [unit.id, step]};
    }
  }
  // Refit a reduced unit.
  const reduced = Object.values(G.units).find(
    (unit) => unit.owner === power && !unit.naval && unit.steps < 2,
  );
  if (reduced) return {move: "gwRefit", args: [reduced.id]};
  return null;
};

/** One BFS step from `from` toward any space in `targets`. */
const nextHopToward = (G: ImperialElegyState, from: string, targets: Set<string>): string | null => {
  if (targets.has(from)) return null;
  const prev = new Map<string, string>();
  const queue = [from];
  const seen = new Set([from]);
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const next of neighboursOf(current)) {
      if (!G.spaces[next] || seen.has(next)) continue;
      seen.add(next);
      prev.set(next, current);
      if (targets.has(next)) {
        // Walk back to the first hop off `from`.
        let hop = next;
        while (prev.get(hop) !== undefined && prev.get(hop) !== from) hop = prev.get(hop)!;
        return hop;
      }
      queue.push(next);
    }
  }
  return null;
};

/** Probe a GW maneuver on a deep clone, so the driver never names a refused move. */
const probeGwManeuver = (
  G: ImperialElegyState,
  power: Power,
  move: string,
  args: unknown[],
): boolean => {
  const clone = JSON.parse(JSON.stringify(G)) as ImperialElegyState;
  const ctx = {
    playerID: String(POWERS.indexOf(power)),
    random: {Die: () => 3, Number: () => 0, Shuffle: (a: unknown[]) => a},
    events: {setPhase: () => undefined, setActivePlayers: () => undefined, endGame: () => undefined, endTurn: () => undefined},
    phase: clone.phase,
  } as unknown as Ctx;
  let request: Parameters<typeof performGwManeuver>[2];
  if (move === "gwMarch") request = {kind: "march", power, unitId: String(args[0]), to: String(args[1])};
  else if (move === "gwRail") request = {kind: "rail", power, unitId: String(args[0]), to: String(args[1])};
  else if (move === "gwRefit") request = {kind: "refit", power, unitId: String(args[0])};
  else if (move === "gwDraft") request = {kind: "draft", power, space: String(args[0])};
  else if (move === "landBattle") request = {kind: "landBattle", power, from: String(args[0]), to: String(args[1])};
  else return false;
  try {
    return performGwManeuver(clone, ctx, request).ok;
  } catch {
    return false;
  }
};

export function runSeededGame(opts: SimOptions): SimResult {
  const needsSimMoves = Boolean(opts.greatWar || opts.amphibious);
  const def = needsSimMoves ? withSimMoves(ImperialElegyGameDef) : ImperialElegyGameDef;
  const scenario = opts.scenario;
  // `IE_BOT_PROFILE=victoria` runs the whole harness under the Victoria bot: every
  // seat is a bot, so the profile travels in the setup even for the campaign.
  const victoria = process.env.IE_BOT_PROFILE === "victoria";
  const game = ProcessGameConfig({
    ...def,
    seed: opts.seed,
    ...(scenario === undefined && !victoria
      ? {}
      : {setup: (ctx: Parameters<typeof setupImperialElegy>[0]) =>
        setupImperialElegy(ctx, victoria
          ? {scenario: scenario ?? "campaign", bots: ["GE", "UK", "FR", "AU", "RU", "OT"], botProfile: "victoria" as const}
          : {scenario: scenario as string})}),
  } as any);
  const reducer = CreateGameReducer({game, isClient: false});
  const rng = opts.rng ?? mulberry32(0x51ed);
  const maxSteps = opts.maxSteps ?? 20000;

  // One authoritative server state; per-seat views come from `playerView`.
  let state: any = InitializeGame({game, numPlayers: 6});
  if (opts.greatWar) {
    state = reducer(state, {type: "MAKE_MOVE", payload: {type: "simOutbreak", args: [], playerID: state.ctx.currentPlayer}});
    if (!(state.G as ImperialElegyState).gw?.active) {
      throw new Error("harness: simOutbreak did not start the Great War");
    }
  }
  const views = new Map<string, ImperialElegyState>();

  const viewFor = (seat: string | null): ImperialElegyState => {
    const cached = seat === null ? undefined : views.get(seat);
    if (cached !== undefined) return cached;
    // `redactForView` deep-copies, so don't clone again: a JSON round-trip per
    // step is the largest cost.
    const G = redactForView(state.G as ImperialElegyState, seat, state.ctx) as ImperialElegyState;
    ensureStateDefaults(G);
    if (seat !== null) views.set(seat, G);
    return G;
  };

  const events: SimEvent[] = [];
  const issues: SimIssue[] = [];
  /** Per-catalog-id break counts: the census reads this, not the issue list. */
  const invariantCounts: Record<string, number> = {};
  const invariantSamples: Record<string, string> = {};
  let invariantIssues = 0;
  let fullChecks = 0;
  let phaseBoundaries = 0;
  let steps = 0;

  let repeat = {key: "", count: 0};
  /** (power|target|objective) declarations the engine refused — never retried. */
  let warRefused = false;

  let stagedThisStep = false;
  let navalOverrideBlocked = false;
  const refusedNaval = new Set<string>();
  /** Recruit attempts the engine refused (4.2 ceilings) — never re-proposed. */
  const refusedRecruit = new Set<string>();
  // A refused GW card move is not retried for that power/card/mode, and the
  // marker must not leak to other seats (it would turn their plays into `gwPass`).
  const refusedGwCards = new Set<string>();

  for (; steps < maxSteps; steps += 1) {
    const G = state.G as ImperialElegyState;
    const review = G.settlementReviews?.[0];
    if (review) {
      const power = review.required.find(candidate => !review.confirmed.includes(candidate))!;
      state = reducer(state, {type: "MAKE_MOVE", payload: {type: "confirmSettlement", args: [review.id, review.revision], playerID: String(POWERS.indexOf(power))}});
      if (state.transients?.error) throw new Error(`Review refused: ${review.id} (${power})`);
      views.clear();
      continue;
    }
    if (G.result) break;
    if (state.ctx.gameover !== undefined) break;
    if (opts.stop?.(G)) break;

    let seat = actingSeatFor(G, state.ctx, views);
    if (seat === null) {
      issues.push({kind: "stall", step: steps, turn: G.turn, phase: G.phase, power: null, detail: "no acting seat"});
      break;
    }
    // 9.1: every surviving seat must close its negotiation segment before any seat
    // may pile its home card, so sweep the strip like the hotseat driver.
    let forcedNegotiation = false;
    if (!G.pending && G.phase === "diplomacy") {
      const owing = POWERS.find((candidate) =>
        G.powers[candidate].eliminated !== true && G.powers[candidate].flags.negotiationDone === false);
      if (owing !== undefined) {
        seat = String(POWERS.indexOf(owing));
        forcedNegotiation = true;
      }
    }
    // Ask the seat that still owes an action; the pending owner wins.
    const view = viewFor(seat);
    const power = POWERS[Number(seat)] ?? (G.pending?.power as Power) ?? null;

    // Amphibious mode: fast-forward the transport step so 19.10 has units.
    if (opts.amphibious && !G.pending && G.phase === "action" && power === G.activePower
      && G.flags.simAmphibStageTurn !== `${G.turn}:${G.activePower}`) {
      const staged = reducer(state, {type: "MAKE_MOVE", payload: {type: "simStageAmphibious", args: [], playerID: seat}});
      if (!staged.transients?.error) {
        state = staged;
        views.clear();
      }
      // Restart with the staged state: `G`/`seat` predate the staging move.
      if (!stagedThisStep) {
        stagedThisStep = true;
        // Re-enter the loop without consuming a step (the `for` increments after
        // the body, so compensate once).
        steps -= 1;
        continue;
      }
    }
    stagedThisStep = false;
    const decision = (() => {
      try {
        if (forcedNegotiation) return {move: "finishNegotiation", args: []};
        if (G.pending) {
          const pendingView = view.pending ?? G.pending;
          if (opts.declineColonialTransfers && pendingView.kind === "gwColonialTransfer" &&
            pendingView.options.some((option) => option.id === "skip")) {
            return {move: "resolvePending", args: ["skip"]};
          }
          if (opts.chaos && opts.chaos > 0 && rng() < opts.chaos && pendingView.options.length > 1) {
            const pick = pendingView.options[Math.floor(rng() * pendingView.options.length)];
            return {move: "resolvePending", args: [pick.id]};
          }
          if (!pendingView.options || pendingView.options.length === 0) return {move: "declinePending", args: []};
          return {move: "resolvePending", args: [pendingView.options[0].id]};
        }
        const botMove = botDecision(view, state.ctx, power as Power, opts.shouldPacify);
        // Only replace a genuine pass. A paid impulse must hand over to the next seat.
        if (opts.navy && state.ctx.phase === "wartime" && botMove.move === "passWarMove" &&
            !view.powers[power as Power].flags.warCpSpentThisImpulse && !view.flags.italyImpulse) {
          const naval = navalAction(view, power as Power);
          if (naval !== null && (naval.move === "navalMove" || naval.move === "navalBattle" || naval.move === "amphibiousAssault")) {
            return naval;
          }
        }
        return botMove;
      } catch (err) {
        issues.push({
          kind: "exception", step: steps, turn: G.turn, phase: G.phase, power,
          detail: `botDecision threw: ${(err as Error)?.stack ?? String(err)}`,
        });
        return {move: "__none__", args: []};
      }
    })();
    // The staging move may have replaced `state`, so `G` is stale; read the live one.
    const liveG = state.G as ImperialElegyState;
    // A refused move is never named again; repeating it only re-stalls the sweep.
    if (decision.move === "playGwCardMove") {
      const card = liveG.powers[power as Power]?.gwCard ?? "";
      const mode = String((decision.args ?? [])[0] ?? "");
      if (refusedGwCards.has(`${power}:${card}:${mode}`)) {
        const exit = phaseExitMove(liveG);
        decision.move = exit.move;
        decision.args = exit.args ?? [];
      }
    }
    if (decision.move === "recruit") {
      const [space, kind] = (decision.args ?? []) as [string, string];
      if (refusedRecruit.has(`${space}|${kind}`)) {
        const exit = phaseExitMove(liveG);
        decision.move = exit.move;
        decision.args = exit.args ?? [];
      }
    }
    // Aggressive mode: declare a legal war when the action phase would otherwise
    // just bank CP, so `wartime` runs. It belongs to the *active* power.
    if ((opts.war || opts.navy) && !liveG.pending && liveG.phase === "action"
      && power === liveG.activePower && !warRefused
      && (decision.move === "playCard" || decision.move === "pass" || decision.move === "placeMpit" || decision.move === "buildFort")) {
      const declaration = aggressiveWarDeclaration(liveG, liveG.activePower);
      if (declaration !== null) {
        decision.move = declaration.move;
        decision.args = declaration.args;
      }
    }

    if (opts.navy && !liveG.pending && (liveG.phase === "action" || liveG.phase === "gwManeuver" || liveG.phase === "wartime")
      && power === liveG.activePower
      && (decision.move === "pass" || decision.move === "placeMpit"
        || decision.move === "buildFort" || decision.move === "gwPass" || decision.move === "playCard")) {
      // Decide affordability before the refusal ledger, so it records only real refusals.
      const naval = navalAction(liveG, liveG.activePower);
      const liveBudgetEarly = liveG.phase === "gwManeuver" && liveG.gw?.active === true
        ? liveG.powers[liveG.activePower].gwBudget ?? 0
        : liveG.phase === "wartime" && liveG.war
          ? liveG.war.budgets[liveG.activePower] ?? 0
          : liveG.cpRemaining;
      const belligerentEarly = liveG.phase !== "gwManeuver"
        || liveG.gw?.belligerents.includes(liveG.activePower) === true;
      const proposable = naval !== null && belligerentEarly
        && (naval.move === "navalIntercept" || liveBudgetEarly >= 1);
      // A refused battle is remembered like a refused move.
      if (proposable && naval !== null && naval.move === "navalBattle") {
        const [from, to] = naval.args as [string, string];
        if (refusedNaval.has(`${from}|${to}`)) {
          const exit = phaseExitMove(liveG);
          decision.move = exit.move;
          decision.args = exit.args ?? [];
          navalOverrideBlocked = true;
        }
      }
      if (proposable && naval !== null && naval.move === "navalMove") {
        const [ids, dest] = naval.args as [string[], string];
        if (refusedNaval.has(`${ids[0]}|${dest}`)) {
          // Skip a move this sweep already saw refused, falling back to the phase's
          // own exit (a hard-coded 12.0 `pass` is refused outside the action phase).
          const exit = phaseExitMove(liveG);
          decision.move = exit.move;
          decision.args = exit.args ?? [];
          navalOverrideBlocked = true;
        }
      }
      // Re-check affordability: CP may have been spent since `navalAction`'s snapshot.
      const liveBudget = liveG.phase === "gwManeuver" && liveG.gw?.active === true
        ? liveG.powers[liveG.activePower].gwBudget ?? 0
        : liveG.phase === "wartime" && liveG.war
          ? liveG.war.budgets[liveG.activePower] ?? 0
          : liveG.cpRemaining;
      // A sortie the engine would refuse is not proposed; keep the bot's own decision.
      const belligerent = liveG.phase !== "gwManeuver"
        || liveG.gw?.belligerents.includes(liveG.activePower) === true
        || liveG.gw?.neutralImpulses !== undefined;
      const affordable = proposable && belligerent
        && (naval!.move === "navalIntercept" || liveBudget >= 1);
      if (naval !== null && affordable && !navalOverrideBlocked) {
        decision.move = naval.move;
        decision.args = naval.args;
      }
      navalOverrideBlocked = false;
    }
    // Aggressive mode: override a passive decision with a maneuver, probed first.
    if (opts.aggressive && !G.pending && (G.phase === "gwManeuver" || G.phase === "gwPlanning")) {
      const attacking = aggressiveGwMove(view, power as Power, G.phase as "gwPlanning" | "gwManeuver");
      const probed = attacking !== null && probeGwManeuver(G, power as Power, attacking.move, attacking.args);
      if (
        attacking !== null &&
        probed &&
        (decision.move === "gwPass" || decision.move === "endGwPlanningMove")
      ) {
        decision.move = attacking.move;
        decision.args = attacking.args;
      }
    }

    const before = state.G as ImperialElegyState;
    const beforePhase = before.phase;
    const beforeStepSignature = `${before.phase}|${before.turn}|${before.cpRemaining}|${before.log.length}|${before.pending?.id ?? "-"}`;
    const action = {type: "MAKE_MOVE", payload: {type: decision.move, args: decision.args ?? [], playerID: seat}};
    let next: any;
    try {
      next = reducer(state, action);
    } catch (err) {
      issues.push({
        kind: "exception", step: steps, turn: before.turn, phase: before.phase, power,
        move: decision.move, args: decision.args ?? [],
        detail: String((err as Error)?.stack ?? err),
      });
      break;
    }
    const transient = next.transients;
    const changed = next.G !== before || next.ctx !== state.ctx;
    const event: SimEvent = {
      step: steps, phase: beforePhase, turn: before.turn, power,
      move: decision.move, args: (decision.args ?? []) as unknown[],
      status: "ok",
    };
    if (transient?.error) {
      const err = transient.error;
      event.status = err.type === "InactivePlayer" ? "invalid" : "invalid";
      event.error = `${err.type}: ${JSON.stringify(err.payload ?? null)}`;
      let reason = "";
      // Ask the flow why a GW maneuver was refused; the reducer only says
      // "invalid_move".
      if (decision.move === "declareWar") warRefused = true;
      if (decision.move === "navalMove") {
        const [ids, dest] = (decision.args ?? []) as [string[], string];
        if (ids?.[0]) refusedNaval.add(`${ids[0]}|${dest}`);
      }
      if (decision.move === "playGwCardMove") {
        // A GW card the engine refuses is not proposed again for this seat.
        const card = before.powers[power as Power]?.gwCard ?? "";
        const mode = String((decision.args ?? [])[0] ?? "");
        refusedGwCards.add(`${power}:${card}:${mode}`);
        // `gwCardProblem` is the move's gate, so name the impulse state that closed it.
        reason = ` [playGwCardMove power=${String(power)} card=${card} mode=${mode}`
          + ` problem=${String(gwCardProblem(before, power as Power, mode as "event" | "cp"))}`
          + ` neutral=${String(before.gw?.neutralImpulses)} active=${String(before.activePower)}`
          + ` phase=${before.phase} facedown=${facedownGwCombatCards(before).length}]`;
      }
      if (decision.move === "recruit") {
        // 4.2's British/Indian counter and manpower ceilings refuse this build.
        const [space, kind] = (decision.args ?? []) as [string, string];
        if (space && kind) refusedRecruit.add(`${space}|${kind}`);
      }
      if (decision.move === "navalBattle") {
        // A battle the engine refused is not proposed again.
        const [from, to] = (decision.args ?? []) as [string, string];
        if (from && to) refusedNaval.add(`${from}|${to}`);
      }
      if (err.type === "action/invalid_move" && decision.move === "declareWar") {
        const args = decision.args ?? [];
        const [defender] = args as [string, ...unknown[]];
        const entitlement = warDeclarationEntitlement(before, power as Power);
        reason = ` [declareWar power=${String(power)} active=${before.activePower} war=${before.war ? "yes" : "no"} wtt=${before.wtt} cp=${before.cpRemaining}`
          + ` allied=${String(power !== null && typeof defender === "string" && allied(before, power as Power, defender as Power))}`
          + ` truce=${String(power !== null && typeof defender === "string" && hasTruce(before, power as Power, defender as Power))}`
          + ` entitlement=${entitlement ? `${entitlement.card}/${entitlement.cp}` : "none"}`
          + ` args=${JSON.stringify(args)}]`;
      }
      if (err.type === "action/invalid_move" && decision.move === "navalBattle" && power !== null) {
        const [from, to] = (decision.args ?? []) as [string, string];
        const clone = JSON.parse(JSON.stringify(before)) as ImperialElegyState;
        const attackers = navalUnitsIn(clone, String(from)).filter(
          (unit) => unit.owner === power || commandsAlliedMinor(clone, power as Power, unit.owner),
        );
        const defenders = navalUnitsIn(clone, String(to)).filter(
          (unit) => hostileOwner(clone, power as Power, unit.owner),
        );
        reason = ` [navalBattle active=${String(before.activePower)} phase=${before.phase} battle=${before.battle === null ? "none" : "open"}`
          + ` attackers=${attackers.length} defenders=${defenders.length} pending=${before.pending !== null}`
          + ` cpChain=${String(before.flags.cpChainActive === true)}/${String(before.flags.cpChainActionUsed === true)}]`;
        void clone;
      }
      if (err.type === "action/invalid_move" && decision.move === "navalMove" && power !== null) {
        const [ids, dest] = (decision.args ?? []) as [string[], string];
        const unit = before.units[ids?.[0]];
        const from = String(unit?.space);
        const plan = planNavalMove(before, power as Power, from, String(dest), {allowEnemyDestination: true});
        const arrivals = ids?.map((id) => before.units[id]).filter((u) => Boolean(u) && u.naval === true) ?? [];
        const endProblem = movementEndProblem(before, String(dest), arrivals);
        reason = ` [navalMove active=${String(before.activePower)} cp=${before.cpRemaining}`
          + ` from=${from} to=${String(dest)}`
          + ` plan=${plan.ok ? `ok cost=${plan.cost}` : plan.reason}`
          + ` endProblem=${String(endProblem ?? "none")}`
          + ` destNaval=${navalUnitsIn(before, String(dest)).length}`
          + ` destControl=${String(before.spaces[String(dest)]?.control)}]`;
      }
      if (err.type === "action/invalid_move" && decision.move === "amphibiousAssault" && power !== null) {
        const [box, port] = (decision.args ?? []) as [string, string];
        const ids = (decision.args ?? [])[2] as string[];
        const probe = amphibiousAssaultCheck(JSON.parse(JSON.stringify(before)) as ImperialElegyState, power as Power, String(box), String(port), ids ?? []);
        reason = ` [amphibiousAssault power=${String(power)} box=${box} port=${port} ids=${JSON.stringify(ids)} probe=${probe.ok ? "accepted" : probe.reason}]`;
      }
      if (err.type === "action/invalid_move" && decision.move === "navalMove" && power !== null
        && before.phase === "gwManeuver" && before.gw?.active === true) {
        const args = decision.args ?? [];
        const clone = JSON.parse(JSON.stringify(before)) as ImperialElegyState;
        const ctxProbe = {
          playerID: String(POWERS.indexOf(power)),
          random: {Die: () => 3, Number: () => 0, Shuffle: (a: unknown[]) => a},
          events: {setPhase: () => undefined, setActivePlayers: () => undefined, endGame: () => undefined, endTurn: () => undefined},
          phase: clone.phase,
        } as unknown as Ctx;
        const res = performGwManeuver(clone, ctxProbe, {kind: "naval", power, unitIds: args[0] as string[], to: String(args[1])});
        reason += ` [gwNaval ${res.ok ? "probe accepted" : `${res.error}: ${res.message ?? ""}`}]`;
      }
      if (err.type === "action/invalid_move" && before.phase === "gwManeuver" && power !== null) {
        const probeArgs = decision.args ?? [];
        const request =
          decision.move === "landBattle" ? {kind: "landBattle" as const, power, from: String(probeArgs[0]), to: String(probeArgs[1])} :
          decision.move === "gwMarch" ? {kind: "march" as const, power, unitId: String(probeArgs[0]), to: String(probeArgs[1])} :
          decision.move === "gwRail" ? {kind: "rail" as const, power, unitId: String(probeArgs[0]), to: String(probeArgs[1])} :
          decision.move === "gwRefit" ? {kind: "refit" as const, power, unitId: String(probeArgs[0])} :
          decision.move === "gwDraft" ? {kind: "draft" as const, power, space: String(probeArgs[0])} :
          null;
        if (request !== null) {
          try {
            const res = performGwManeuver(JSON.parse(JSON.stringify(before)), state.ctx, request);
            reason = res.ok ? " (probe accepted — sees a stale/different state)" : ` ${res.error}: ${res.message ?? ""}`;
          } catch (probeError) {
            reason = ` probe threw ${String(probeError)}`;
          }
        }
      }
      issues.push({
        kind: err.type === "InactivePlayer" ? "illegal" : "illegal",
        step: steps, turn: before.turn, phase: before.phase, power,
        move: decision.move, args: decision.args ?? [],
        detail: `${err.type} ${JSON.stringify(err.payload ?? null)}${reason}`,
      });
    } else if (!changed) {
      issues.push({
        kind: "illegal", step: steps, turn: before.turn, phase: before.phase, power,
        move: decision.move, args: decision.args ?? [],
        detail: "reducer returned an unchanged state (move rejected)",
      });
      event.status = "invalid";
    }
    events.push(event);
    opts.trace?.(steps, event);
    state = next;
    if (opts.navy && decision.move === "amphibiousAssault" && event.status === "ok") {
      // Mark this impulse as landed so the staging refill cannot re-attack.
      const marked = reducer(state, {type: "MAKE_MOVE", payload: {type: "simMarkAmphibious", args: [`${(state.G as ImperialElegyState).turn}:${String(power)}:${(state.G as ImperialElegyState).cpRemaining}`], playerID: seat}});
      if (!marked.transients?.error) state = marked;
      views.clear();
    }
    views.clear();
    const after = state.G as ImperialElegyState;
    // Cheap checks run after every action; the full set recomputes the board (A07)
    // and walks the whole state (A16), so it runs only at a phase boundary and on
    // a fixed cadence.
    const phaseBoundary = after.phase !== beforePhase;
    const invariantLevel: CheckLevel = phaseBoundary || steps % 25 === 0 ? "full" : "cheap";
    if (invariantLevel === "full") fullChecks += 1;
    if (phaseBoundary) phaseBoundaries += 1;
    // `C01` only speaks when the reducer refused the action (a rejected
    // `INVALID_MOVE` or an unchanged state), and must be true byte for byte.
    const refused = event.status === "invalid" || !changed;
    const violations = checkAll(after, {level: invariantLevel, before, phaseBoundary, refused});
    for (const violation of violations) {
      invariantCounts[violation.code] = (invariantCounts[violation.code] ?? 0) + 1;
      // A warn is reported in the census's warn table, so keep its first sample;
      // only errors gate.
      if (invariantSamples[violation.code] === undefined) {
        invariantSamples[violation.code] = violation.path + ": " + violation.msg;
      }
    }
    opts.observe?.(steps, after, event);
    const errors = violations.filter((violation) => violation.severity === "error");
    if (errors.length > 0) {
      // Counts stay complete; the issue list is capped so a state that breaks one
      // rule every step cannot grow the report unboundedly.
      if (invariantIssues < 50) {
        invariantIssues += 1;
        issues.push({
          kind: "invariant", step: steps, turn: after.turn, phase: after.phase, power,
          move: decision.move, args: decision.args ?? [],
          detail: formatViolations(errors, 8),
          codes: [...new Set(errors.map((violation) => violation.code))],
        });
      }
    }
    // A rejected move leaves the state untouched, so an identical decision means
    // the bot is stuck: report it once and escape with a legal move.
    if (event.status === "invalid" || !changed) {
      const decisionKey = `${decision.move}|${JSON.stringify(decision.args ?? [])}|${beforeStepSignature}`;
      repeat = repeat.key === decisionKey ? {key: decisionKey, count: repeat.count + 1} : {key: decisionKey, count: 1};
      if (repeat.count >= 3) {
        issues.push({
          kind: "stall", step: steps, turn: after.turn, phase: after.phase, power,
          move: decision.move, args: decision.args ?? [],
          detail: "bot repeated a rejected decision three times (deadlock)",
        });
        const escape: Record<string, {move: string; args: unknown[]}> = {
          action: {move: "pass", args: []},
          wartime: {move: "passWarMove", args: []},
          prep: {move: "finishPrep", args: []},
          diplomacy: {move: "endDiplomacy", args: []},
          end: {move: "endPhaseTurn", args: []},
          gwPlanning: {move: "endGwPlanningMove", args: []},
          gwManeuver: {move: "gwPass", args: []},
          gwWinter: {move: "gwResolveWinter", args: []},
        };
        const fallback = escape[after.phase];
        if (fallback) {
          const escaped = reducer(state, {type: "MAKE_MOVE", payload: {type: fallback.move, args: fallback.args, playerID: seat}});
          views.clear();
          if (escaped.transients?.error) {
            issues.push({
              kind: "exception", step: steps, turn: after.turn, phase: after.phase, power,
              move: fallback.move, args: fallback.args,
              detail: `escape move also rejected: ${escaped.transients.error.type}`,
            });
            break;
          }
          state = escaped;
          repeat = {key: "", count: 0};
          steps += 1;
          if (steps >= maxSteps) break;
          continue;
        }
        break;
      }
    } else {
      repeat = {key: "", count: 0};
    }

    // Let the game finish naturally, but keep the loop bounded.
    if (steps > 0 && steps % 500 === 0) {

      if (after.turn === 1 && after.log.length < 10) {
        issues.push({kind: "stall", step: steps, turn: after.turn, phase: after.phase, power, detail: "no progress in 500 steps"});
        break;
      }
    }
  }

  const finalG = state.G as ImperialElegyState;
  return {
    seed: opts.seed,
    steps,
    phase: finalG.phase,
    turn: finalG.turn,
    finished: Boolean(finalG.result) || state.ctx.gameover !== undefined,
    result: finalG.result ?? null,
    issues,
    invariantCounts,
    invariantSamples,
    fullChecks,
    phaseBoundaries,
    gw: Boolean(finalG.gw?.outbreakDone),
    events,
    finalState: finalG,
  };
}

export const ALL_POWER_SEATS = ["0", "1", "2", "3", "4", "5"];
export {SPACES, cloneCtx};
