/**
 * B2 wartime Priority 2 — "Attack/defend war goals".
 *
 * The printed bot used to attack only an adjacent enemy capital, then pass as
 * soon as its budget allowed; a bot-vs-bot limited war therefore almost always
 * settled as a white peace at the all-passed boundary (16.1.5).  These tests pin
 * the missing row: a bot walks toward the unheld aims of its side, fights beside
 * them within 34.4.1's army-step guard, and a defending bot answers beside its
 * own held aims or a capital under threat.
 */
import type {Ctx} from "boardgame.io";
import {ImperialElegyState, POWERS, Power, SpaceId} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {placeUnit} from "./engine/effects";
import {canPassWarImpulse, createWarState, spaceHeldBySide} from "./engine/limitedWar";
import {botDecision, botPendingMove, wartimePriorityTwo} from "./engine/bot";
import {ImperialElegyGameDef} from "./game";
import * as M from "./moves";

const makeCtx = (dice: number[] = [], playerID: string | null = null): Ctx => {
  let index = 0;
  return {
    playerID,
    random: {
      Die: (sides: number) => {
        const value = dice[Math.min(index++, dice.length - 1)];
        // Keep the roll inside the die's range; `Die(2)` is used by choice helpers.
        return value === undefined ? Math.max(1, Math.ceil(sides / 2)) : Math.min(value, sides);
      },
      Number: () => 0.5,
      Shuffle: (items: unknown[]) => items,
    },
    events: {
      setPhase: () => undefined,
      setActivePlayers: () => undefined,
      endGame: () => undefined,
      endTurn: () => undefined,
    },
    turn: 3,
    phase: "wartime",
  } as unknown as Ctx;
};

const seat = (power: Power): string => String(POWERS.indexOf(power));
const fresh = (): ImperialElegyState => setupImperialElegy(makeCtx());

/** No units anywhere: each test places exactly the pieces its battle needs. */
const clearBoard = (G: ImperialElegyState): void => {
  G.units = {};
  for (const state of Object.values(G.spaces)) state.units = [];
  // No reserve armies in the holding boxes: `wartimePriorityOne` would name a
  // deploy the cleared board cannot hold, and the row under test owns combat.
  for (const power of POWERS) G.powers[power].reserves = [];
};

/** A GE-vs-FR conquest over `objectives`, in maneuver with both armies at full budget. */
const maneuver = (G: ImperialElegyState, objectives: SpaceId[]): void => {
  G.phase = "wartime";
  G.activePower = "GE";
  G.pending = null;
  G.battle = null;
  clearBoard(G);
  const war = createWarState(G, "GE", "FR", "conquest", objectives, 2);
  war.status = "maneuver";
  war.defenderSetupDone = true;
  war.initiative = ["GE", "FR"];
  // 15.0: budget ≤ 2 lets either side pass; the goal row supplies the one action GE needs.
  war.budgets.GE = 2;
  war.budgets.FR = 2;
  G.war = war;
};

/** The production move table: the game definition first, then `moves.ts`. */
const moveTable = (): Record<string, (...args: unknown[]) => unknown> => ({
  ...((ImperialElegyGameDef as unknown as {moves?: Record<string, (...a: unknown[]) => unknown>}).moves ?? {}),
  ...(M as unknown as Record<string, (...a: unknown[]) => unknown>),
});

describe("wartimePriorityTwo: attacker", () => {
  test("attacks an enemy army standing on the aim", () => {
    const G = fresh();
    maneuver(G, ["alsace-lorraine"]);
    // B2's "*Bot attacks — Bots will only attack with a +1 DRM or greater": the
    // attacker's force-point edge is its BDRM, so an even fight is refused.
    placeUnit(G, "GE", "army", "champagne", 2);
    placeUnit(G, "GE", "army", "champagne", 2);
    placeUnit(G, "FR", "army", "alsace-lorraine", 2);

    expect(wartimePriorityTwo(G, "GE")).toEqual({move: "landBattle", args: ["champagne", "alsace-lorraine"]});
    // The engine accepts the printed row's answer.
    expect(M.landBattle(G, makeCtx([], seat("GE")), "champagne", "alsace-lorraine")).toBeUndefined();
  });

  test("an even-matched attack has no +1 DRM, so the bot marches instead", () => {
    const G = fresh();
    maneuver(G, ["alsace-lorraine"]);
    placeUnit(G, "GE", "army", "champagne", 2);
    placeUnit(G, "FR", "army", "alsace-lorraine", 2);

    expect(wartimePriorityTwo(G, "GE")?.move).not.toBe("landBattle");
  });

  test("marches toward an empty aim instead of passing", () => {
    const G = fresh();
    maneuver(G, ["alsace-lorraine"]);
    const ge = placeUnit(G, "GE", "army", "champagne", 2);

    const move = wartimePriorityTwo(G, "GE");
    expect(move).toEqual({move: "redeploy", args: [ge.id, "alsace-lorraine"]});
    expect(M.redeploy(G, makeCtx([], seat("GE")), ge.id, "alsace-lorraine")).toBeUndefined();
    // 15.3: walking in with the strongest presence makes the aim held by the attacker.
    expect(G.spaces["alsace-lorraine"].occupiedBy).toBe("GE");
    expect(spaceHeldBySide(G, G.war!, "alsace-lorraine", "attacker")).toBe(true);
  });

  test("a step from three hops away still heads for the aim", () => {
    const G = fresh();
    maneuver(G, ["alsace-lorraine"]);
    // Brittany is three hops out (brittany → paris → champagne → alsace-lorraine), so
    // the whole move is one march step, not an adjacent battle or a two-space march.
    placeUnit(G, "GE", "army", "brittany", 2);

    const move = wartimePriorityTwo(G, "GE");
    expect(move).toEqual({move: "redeploy", args: [Object.keys(G.units)[0], "paris"]});
  });

  test("refuses an enemy with ≥4 more army steps (34.4.1)", () => {
    const G = fresh();
    maneuver(G, ["alsace-lorraine"]);
    placeUnit(G, "GE", "army", "champagne", 2);
    // FR 2 + three 2-step armies = 8 steps on the defended side against GE's 2.
    for (let i = 0; i < 3; i += 1) placeUnit(G, "FR", "army", "alsace-lorraine", 2);

    expect(wartimePriorityTwo(G, "GE")?.move).not.toBe("landBattle");
    expect(botDecision(G, makeCtx([], seat("GE")), "GE").move).not.toBe("landBattle");
  });

  test("does not fire for the non-acting seat or once this impulse has spent CP", () => {
    const G = fresh();
    maneuver(G, ["alsace-lorraine"]);
    placeUnit(G, "GE", "army", "champagne", 2);

    expect(wartimePriorityTwo(G, "FR")).toBeNull();
    G.powers.GE.flags.warCpSpentThisImpulse = true;
    expect(wartimePriorityTwo(G, "GE")).toBeNull();
  });
});

describe("B2's priority 1 pass waits for a viable attack", () => {
  /**
   * The printed pass needs (1) budget ≤ 2, (2) an opponent with a bigger budget
   * AND (3) no viable attack.  The old bot read only (1)-(2), so a bot at budget 2
   * next to an enemy army on its war aim parked instead of fighting.
   */
  test("a war-goal battle outranks the pass at budget 2", () => {
    const G = fresh();
    maneuver(G, ["alsace-lorraine"]);
    // Two army steps to the defender's one: the +2 force-point BDRM clears B2's
    // "+1 DRM or greater" line.
    placeUnit(G, "GE", "army", "champagne", 2);
    placeUnit(G, "GE", "army", "champagne", 2);
    placeUnit(G, "FR", "army", "alsace-lorraine", 2);
    G.war!.budgets.GE = 2;
    G.war!.budgets.FR = 6;
    expect(canPassWarImpulse(G, "GE")).toBe(true);

    const decision = botDecision(G, makeCtx([], seat("GE")), "GE");
    expect(decision).toEqual({move: "landBattle", args: ["champagne", "alsace-lorraine"]});
    expect(M.landBattle(G, makeCtx([], seat("GE")), "champagne", "alsace-lorraine")).toBeUndefined();
  });

  test("with no attack and no aim left the pass still lands", () => {
    const G = fresh();
    maneuver(G, ["alsace-lorraine"]);
    placeUnit(G, "GE", "army", "champagne", 2);
    G.war!.budgets.GE = 2;
    G.war!.budgets.FR = 6;
    // No aim owes the attacker anything, no adjacent enemy stands next to the army,
    // and no fleet exists: every row above the pass is empty, so 15.0's pass is
    // still the printed answer (the row only outranks the pass when it has work).
    G.war!.objectives = [];
    expect(botDecision(G, makeCtx([], seat("GE")), "GE").move).toBe("passWarMove");
  });
});

describe("wartimePriorityTwo: defender", () => {
  test("answers beside the aim it still holds", () => {
    const G = fresh();
    maneuver(G, ["alsace-lorraine"]);
    G.activePower = "FR";
    // GE's army sits next to the FR-held aim; FR must answer there, with the
    // force-point BDRM that clears B2's "+1 DRM" line.
    placeUnit(G, "FR", "army", "alsace-lorraine", 2);
    placeUnit(G, "FR", "army", "alsace-lorraine", 2);
    placeUnit(G, "GE", "army", "champagne", 2);

    expect(wartimePriorityTwo(G, "FR")).toEqual({move: "landBattle", args: ["alsace-lorraine", "champagne"]});
  });

  test("protects its capital when enemy land is adjacent", () => {
    const G = fresh();
    maneuver(G, ["alsace-lorraine"]);
    G.activePower = "FR";
    placeUnit(G, "FR", "army", "paris", 2);
    placeUnit(G, "FR", "army", "paris", 2);
    placeUnit(G, "GE", "army", "champagne", 2);

    expect(wartimePriorityTwo(G, "FR")).toEqual({move: "landBattle", args: ["paris", "champagne"]});
  });

  test("holds still once the attacker has taken every aim", () => {
    const G = fresh();
    maneuver(G, ["alsace-lorraine"]);
    G.activePower = "FR";
    G.spaces["alsace-lorraine"].occupiedBy = "GE";
    // Westphalia is not adjacent to Paris, so no threatened capital either.
    placeUnit(G, "FR", "army", "burgundy", 2);
    placeUnit(G, "GE", "army", "westphalia", 2);

    expect(wartimePriorityTwo(G, "FR")).toBeNull();
  });
});

/**
 * The point of the row: a war the bot started reaches the victory step instead
 * of the all-passed boundary.  The aim is left undefended and no FR unit can
 * fight, so the whole path is deterministic — no dice decide the outcome.
 */
describe("a bot-fought war is settled, not white-peaced", () => {
  test("GE walks onto its objective and the victory log records a normal victory", () => {
    const G = fresh();
    maneuver(G, ["alsace-lorraine"]);
    placeUnit(G, "GE", "army", "champagne", 2);
    const moves = moveTable();

    let steps = 0;
    while (G.war !== null && steps < 80) {
      steps += 1;
      const gameCtx = makeCtx([3], null);
      if (G.pending !== null) {
        const pendingPower = G.pending.power;
        const answer = botPendingMove(G, pendingPower, makeCtx([3], seat(pendingPower)));
        if (answer === null) break;
        const fn = moves[answer.move];
        const result = fn?.(G, makeCtx([3], seat(pendingPower)), ...(answer.args ?? []));
        if (result === "INVALID_MOVE" || result === undefined) continue;
        throw new Error(`pending ${answer.move} refused for ${pendingPower}`);
      }
      const actor = G.activePower;
      const decision = botDecision(G, gameCtx, actor);
      const fn = moves[decision.move];
      if (typeof fn !== "function") throw new Error(`no move ${decision.move}`);
      const result = fn(G, makeCtx([3], seat(actor)), ...(decision.args ?? []));
      if (result === "INVALID_MOVE") {
        throw new Error(`${actor} ${decision.move} ${JSON.stringify(decision.args ?? [])} was refused`);
      }
    }

    expect(G.war).toBeNull();
    const victory = G.log.find((entry) => entry.key === "warVictory");
    expect((victory?.args as {primary?: string} | undefined)?.primary).toBe("normal");
    // 15.3/17.0: the war records its own outcome; the board returns to the action phase.
    const settled = G.wars.find((war) => war.attacker === "GE" && war.defender === "FR");
    expect(settled?.victoryPrimary).toBe("normal");
    expect(settled?.objectives).toEqual(["alsace-lorraine"]);
    expect(G.phase).toBe("action");
    // Every decision along the way was a real move: the loop above threw on refusal.
    expect(steps).toBeGreaterThan(1);
    expect(steps).toBeLessThan(80);
  });
});
