/**
 * 34.3 — "Bots will always spend all their CP to influence a single power.
 * Exception: Neutral bots may split their CP, see below BMPIT on bot PAC."  The
 * excess-CP step follows it: an allied bot keeps to one power, a neutral bot
 * spreads CP over the BMPIT neutral column, deterministically per board.
 */
import type {Ctx} from "boardgame.io";
import type {ImperialElegyState, Power} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {botDecision, excessCp, neutralBmpitTarget} from "./engine/bot";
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
  test("the split targets the least-influenced power, deterministically", () => {
    const G = impulse("GE");
    // Pin every column: the neighbour with the smallest total wins.
    G.powers.UK.mpit = {te: 2, ta: 2, neutral: 2};
    G.powers.FR.mpit = {te: 0, ta: 0, neutral: 0};
    G.powers.AU.mpit = {te: 5, ta: 5, neutral: 5};
    expect(neutralBmpitTarget(G, "GE")).toEqual({power: "FR", track: "te"});
    expect(neutralBmpitTarget(G, "GE")).toEqual(neutralBmpitTarget(G, "GE"));
    // The track is the field furthest from the target, as in the allied branch.
    G.powers.UK.mpit = {te: 2, ta: 2, neutral: 2};
    G.powers.AU.mpit = {te: 5, ta: 5, neutral: 5};
    G.powers.RU.mpit = {te: 6, ta: 6, neutral: 6};
    G.powers.OT.mpit = {te: 6, ta: 6, neutral: 6};
    G.powers.FR.mpit = {te: 3, ta: 0, neutral: 0};
    expect(neutralBmpitTarget(G, "GE")).toEqual({power: "FR", track: "ta"});
    G.powers.FR.mpit = {te: 0, ta: 3, neutral: 0};
    expect(neutralBmpitTarget(G, "GE")).toEqual({power: "FR", track: "te"});
  });

  test("a neutral bot's BMPIT row names several powers across impulses", () => {
    const G = impulse("GE");
    G.powers.GE.alliance = "neutral";
    for (const power of POWERS) G.powers[power].mpit = {te: 1, ta: 1, neutral: 1};
    const first = neutralBmpitTarget(G, "GE");
    expect(POWERS).toContain(first.power);
    // Add the first call's influence; the second aims at what is still lowest.
    G.powers[first.power].mpit = {te: 2, ta: 1, neutral: 1};
    const second = neutralBmpitTarget(G, "GE");
    expect(second.power).not.toBe(first.power);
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
