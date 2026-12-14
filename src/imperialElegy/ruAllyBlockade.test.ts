/**
 * 17.1 / 29.1 Blockade — the printed Pacific gates differ:
 *   17.1: "the RU player (and RU allies) can only trace a LOC to the Pacific
 *          Ocean if the TSRR is completed."
 *   29.1: "the RU player can only trace a LOC to the Pacific Ocean if the TSRR
 *          is completed."
 * 17.1 (limited war end) gates RU and its allies in that war; 29.1 (GW winter)
 * gates RU only, so an RU ally keeps its ordinary Pacific sea route. 15.2.5 /
 * 33.5 still let RU and its wartime allies use a completed TSRR.
 */
import type {Ctx} from "boardgame.io";
import type {GreatWarState, ImperialElegyState, Power, WarState} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {placeUnit} from "./engine/effects";
import {blockadePlan, blockadeTrace, tsrrConnectionUsable} from "./engine/greatWarFlow";

const makeCtx = (dieValue = 3): Ctx =>
  ({
    playerID: "0",
    random: {Die: (_sides: number) => dieValue},
    events: {
      setPhase: () => undefined,
      setActivePlayers: () => undefined,
      endGame: () => undefined,
      endTurn: () => undefined,
    },
    turn: 1,
    phase: "action",
  }) as unknown as Ctx;

const baseGw = (overrides: Partial<GreatWarState> = {}): ImperialElegyState => {
  const G = setupImperialElegy(makeCtx());
  G.gw = {
    active: true,
    turn: 2,
    order: ["FR", "GE", "RU"],
    belligerents: ["FR", "GE", "RU"],
    neutrals: ["UK", "AU", "OT"],
    te: ["FR", "RU"],
    ta: ["GE"],
    usIn: false,
    italyIn: false,
    usStability: 3,
    usManpower: 3,
    usBudget: 4,
    italyStability: 3,
    italyManpower: 3,
    italyBudget: 2,
    trenches: {},
    lastColonialWar: null,
    victor: null,
    outbreakDone: true,
    nationalWillDone: true,
    bonusImpulses: [],
    ...overrides,
  };
  G.powers.FR.alliance = "teCommitted";
  G.powers.RU.alliance = "teCommitted";
  G.powers.GE.alliance = "taCommitted";
  G.phase = "gwWinter";
  return G;
};

const makeWar = (attacker: Power, defender: Power, overrides: Partial<WarState> = {}): WarState => ({
  attacker,
  defender,
  attackerAllies: [],
  defenderAllies: [],
  attackerMinors: [],
  defenderMinors: [],
  warAim: "conquest",
  objectives: [],
  status: "maneuver",
  budgets: {},
  initiative: [],
  treaties: [],
  victor: "defender",
  truceTurns: 0,
  passed: [],
  startedTurn: 1,
  ...overrides,
});

/** A limited war at war's end, where 17.1 applies. */
const baseWar = (overrides: Partial<WarState> = {}): ImperialElegyState => {
  const G = setupImperialElegy(makeCtx());
  G.phase = "wartime";
  G.war = makeWar("RU", "OT", {attackerAllies: ["FR"], ...overrides});
  return G;
};

/** Cut every sea box so the only route to the Pacific is the TSRR. */
const cutTheSeas = (G: ImperialElegyState): void => {
  for (const box of [
    "north-atlantic",
    "south-atlantic",
    "western-mediterranean",
    "eastern-mediterranean",
    "indian-ocean",
    "baltic-sea",
    "black-sea",
  ]) {
    placeUnit(G, "GE", "squadron", box, 2);
  }
};

/** A friendly land corridor from Paris to Moscow, so FR can reach the TSRR. */
const openFrToMoscow = (G: ImperialElegyState): void => {
  for (const space of ["picardy", "belgium", "westphalia", "saxony", "silesia", "poland", "belorussia", "smolensk"]) {
    G.spaces[space].control = "FR";
  }
};

const pacificBoxes = (G: ImperialElegyState, power: Power, rule: "17.1" | "29.1"): string[] =>
  blockadeTrace(G, power, rule).filter((box) => box === "pacific-ocean" || box === "south-central-pacific");

describe("29.1 gates only RU, not its allies", () => {
  test("the TSRR eligibility is RU / RU-allied only and requires a complete railroad", () => {
    const G = baseGw();
    expect(tsrrConnectionUsable(G, "RU")).toBe(false);
    expect(tsrrConnectionUsable(G, "FR")).toBe(false);
    G.powers.RU.tsrr = true;
    expect(tsrrConnectionUsable(G, "RU")).toBe(true);
    expect(tsrrConnectionUsable(G, "FR")).toBe(true);
    expect(tsrrConnectionUsable(G, "GE")).toBe(false);
  });

  test("an RU ally with no other route reaches the Pacific only when the railroad is complete", () => {
    const G = baseGw();
    cutTheSeas(G);
    openFrToMoscow(G);

    // Incomplete: the TSRR links are closed and the seas cut, so only the
    // exempt Baltic/Black Seas remain.
    expect(pacificBoxes(G, "FR", "29.1")).toEqual([]);
    expect(blockadePlan(G)).toContain("FR");

    // Complete: FR may use the railroad's land links to the Pacific.
    G.powers.RU.tsrr = true;
    expect(pacificBoxes(G, "FR", "29.1")).toContain("pacific-ocean");
    expect(blockadePlan(G)).not.toContain("FR");
  });

  test("29.1 leaves an RU ally's own Pacific sea route open without the TSRR", () => {
    const G = baseGw({te: ["UK", "RU"], ta: ["GE"], belligerents: ["UK", "RU", "GE"]});
    G.powers.UK.alliance = "teCommitted";
    expect(blockadeTrace(G, "UK", "29.1")).toContain("indian-ocean");
    expect(blockadeTrace(G, "UK", "29.1")).toContain("pacific-ocean");
    // The printed contrast: 17.1 would gate the same ally.
    expect(pacificBoxes(G, "UK", "17.1")).toEqual([]);

    G.powers.RU.tsrr = true;
    expect(blockadeTrace(G, "UK", "29.1")).toContain("pacific-ocean");
  });

  test("a power not allied to RU keeps its ordinary Pacific sea route", () => {
    const G = baseGw({te: ["RU"], ta: ["UK", "GE"], belligerents: ["RU", "UK", "GE"]});
    G.powers.UK.alliance = "taCommitted";
    G.powers.RU.tsrr = false;
    expect(blockadeTrace(G, "UK", "29.1")).toContain("pacific-ocean");
  });

  test("RU itself still cannot use the Pacific while the railroad is incomplete", () => {
    const G = baseGw({te: ["RU"], ta: ["GE"], order: ["RU", "GE"], belligerents: ["RU", "GE"]});
    cutTheSeas(G);
    expect(pacificBoxes(G, "RU", "29.1")).toEqual([]);
    expect(blockadePlan(G)).toContain("RU");
    G.powers.RU.tsrr = true;
    expect(pacificBoxes(G, "RU", "29.1")).toContain("pacific-ocean");
    expect(blockadePlan(G)).not.toContain("RU");
  });
});

describe("17.1 gates RU and its allies in that war", () => {
  test("a same-side war ally cannot reach the Pacific without the completed TSRR", () => {
    const G = baseWar();
    expect(pacificBoxes(G, "FR", "17.1")).toEqual([]);

    G.powers.RU.tsrr = true;
    expect(pacificBoxes(G, "FR", "17.1")).toContain("pacific-ocean");
  });

  test("a power outside the war keeps its own Pacific route", () => {
    const G = baseWar();
    // Same 8.x alliance box as RU, but not a participant in this war (4.9.4).
    G.powers.UK.alliance = "teCommitted";
    expect(blockadeTrace(G, "UK", "17.1")).toContain("pacific-ocean");
  });

  test("RU itself is gated in a limited war too", () => {
    const G = baseWar();
    const before = pacificBoxes(G, "RU", "17.1");
    G.powers.RU.tsrr = true;
    expect(pacificBoxes(G, "RU", "17.1")).toContain("pacific-ocean");
    // Without the railroad RU has no Pacific route.
    G.powers.RU.tsrr = false;
    expect(pacificBoxes(G, "RU", "17.1")).toEqual(before);
    expect(before).toEqual([]);
  });
});
