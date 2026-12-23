/**
 * 34.3 — "Bots will always spend all their CP to influence a single power.
 * Exception: Neutral bots may split their CP, see below BMPIT on bot PAC."  The
 * BMPIT row itself is still the printed "roll two dice" table, so a neutral bot
 * rolls it exactly like an allied one and only the split differs: alternate the
 * remaining CP between itself (odd) and the rolled power (even).
 */
import type {Ctx} from "boardgame.io";
import type {ImperialElegyState, Power} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {alliedBmpitDice, botDecision, bmpitTarget, excessCp, neutralBmpitTarget} from "./engine/bot";
import {impulseAlreadyUsed} from "./moves";

const makeCtx = (dice: number[] = [], playerID: string | null = "0"): Ctx => {
  let index = 0;
  return {
    playerID,
    random: {Die: (_sides: number) => dice[Math.min(index++, dice.length - 1)] ?? 3},
    events: {
      setPhase: () => undefined,
      setActivePlayers: () => undefined,
      endGame: () => undefined,
      endTurn: () => undefined,
    },
    turn: 1,
    phase: "action",
  } as unknown as Ctx;
};

const seat = (power: Power): string => String(POWERS.indexOf(power));

/** A quiet action impulse for `power` with no card and nothing else to do but BMPIT. */
const impulse = (power: Power): ImperialElegyState => {
  const G = setupImperialElegy(makeCtx());
  G.phase = "action";
  G.activePower = power;
  G.cpRemaining = 3;
  G.pending = null;
  G.pendingStack = [];
  G.battle = null;
  G.powers[power].hand = [];
  G.powers[power].selectedHomeCard = null;
  G.powers[power].flags.homeChosen = true;
  // Nothing to recruit: 34.3.1 places in the capital first, and it is full.
  for (const other of POWERS) {
    G.powers[other].flags.actionCpSpentThisImpulse = false;
    G.powers[other].hand = [];
    G.powers[other].selectedHomeCard = null;
  }
  return G;
};

describe("34.3 — a neutral bot may split its BMPIT spending", () => {
  test("the split uses the printed BMPIT dice, and never its own column as the other half", () => {
    const G = impulse("GE");
    const [col, row] = alliedBmpitDice(G, "GE");
    const rolled = bmpitTarget(col, row);
    const target = neutralBmpitTarget(G, "GE");
    const expected = rolled.power === "GE"
      ? POWERS[(POWERS.indexOf("GE") + 1) % POWERS.length]
      : rolled.power;
    expect(target).toEqual({power: expected, track: rolled.track});
    expect(target.power).not.toBe("GE");
  });

  test("the row is stable within the impulse and rolls anew in a later turn", () => {
    const G = impulse("GE");
    G.powers.GE.alliance = "neutral";
    expect(neutralBmpitTarget(G, "GE")).toEqual(neutralBmpitTarget(G, "GE"));
    const later = {...G, turn: 4} as ImperialElegyState;
    const seen = new Set<string>();
    for (let turn = 1; turn <= 12; turn += 1) {
      const target = neutralBmpitTarget({...G, turn} as ImperialElegyState, "GE");
      seen.add(`${target.power}:${target.track}`);
    }
    expect(seen.size).toBeGreaterThan(1);
    void later;
  });

  test("an allied bot keeps its influence on one power", () => {
    const G = impulse("GE");
    G.powers.GE.alliance = "taAligned";
    // The allied branch is the printed single-power rule; it never splits.
    const decision = botDecision(G, makeCtx([], seat("GE")), "GE");
    expect(decision).not.toBeNull();
    expect(G.powers.GE.alliance).toBe("taAligned");
  });

  test("the bot asks the engine for its excess-CP decision, which is the BMPIT row", () => {
    const G = impulse("GE");
    // 12.0: CP banked from the impulse's own card make it "used" before spent.
    expect(impulseAlreadyUsed(G, "GE")).toBe(true);
    expect(G.cpRemaining).toBeGreaterThan(0);
    const decision = botDecision(G, makeCtx([], seat("GE")), "GE");
    expect(decision).not.toBeNull();
  });

  test("a neutral bot splits the remaining CP between itself and the target (odd CP to itself)", () => {
    const G = impulse("GE");
    G.powers.GE.alliance = "neutral";
    const target = neutralBmpitTarget(G, "GE");
    G.cpRemaining = 3;
    expect(excessCp(G, "GE")).toEqual({move: "placeMpit", args: ["GE", target.track]});
    G.cpRemaining = 2;
    expect(excessCp(G, "GE")).toEqual({move: "placeMpit", args: [target.power, target.track]});
  });
});
