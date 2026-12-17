/**
 * `onMySide` — the battle panels' "is that counter mine?" question, branch by
 * branch.  It is deliberately *not* `hostileOwner`'s question: a peacetime
 * neutral is foreign here even though the map may show it as attackable, and a
 * liberation-war rebel is friendly while every other rebel is not.  The engine
 * helpers defer:
 *
 *   - players: the Great War side (`gwSideOfPower`), the limited war's sides, `allied`;
 *   - rebels: `hostileOwner` (21.2 liberation-war rebels are friendly);
 *   - US / Italy: the 26.3 ally impulse, then `gwMajorSide` / `gwNonPlayerSide`;
 *   - minors: the 32.4 ledger, the war's minor lists, then the controlling seat.
 */
import type {Ctx} from "boardgame.io";
import type {GreatWarState, ImperialElegyState, WarState} from "../types";
import {setupImperialElegy} from "../engine/setup";
import {onMySide} from "./battleSides";

const makeCtx = (): Ctx => ({
  playerID: "0",
  random: {Die: () => 3, Number: () => 1, Shuffle: (a: unknown[]) => a},
  events: {setPhase: () => undefined, setActivePlayers: () => undefined, endGame: () => undefined, endTurn: () => undefined},
  turn: 1,
  phase: "action",
} as unknown as Ctx);

/** A quiet peacetime board: no war, no battle, every seat neutral. */
const fresh = (): ImperialElegyState => {
  const G = setupImperialElegy(makeCtx());
  G.phase = "action";
  G.activePower = "GE";
  G.pending = null;
  G.battle = null;
  G.war = null;
  for (const power of ["GE", "UK", "FR", "AU", "RU", "OT"] as const) G.powers[power].alliance = "neutral";
  return G;
};

const warState = (overrides: Partial<WarState> = {}): WarState => ({
  attacker: "GE", defender: "FR", attackerAllies: [], defenderAllies: [], attackerMinors: [], defenderMinors: [],
  warAim: "conquest", objectives: [], status: "maneuver", budgets: {GE: 6, FR: 6}, initiative: ["GE", "FR"],
  treaties: [], victor: null, truceTurns: 2, passed: [], startedTurn: 1,
  ...overrides,
} as unknown as WarState);

const greatWar = (overrides: Partial<GreatWarState> = {}): GreatWarState => ({
  active: true, turn: 1, order: ["GE", "FR"], belligerents: ["GE", "FR"], neutrals: ["UK", "AU", "RU", "OT"],
  te: ["FR"], ta: ["GE"], usIn: false, italyIn: false, usStability: 3, usManpower: 3, usBudget: 4,
  italyStability: 3, italyManpower: 3, italyBudget: 2, trenches: {},
  lastColonialWar: null, victor: null, outbreakDone: true, nationalWillDone: true, bonusImpulses: [],
  ...overrides,
} as unknown as GreatWarState);

const clear = (G: ImperialElegyState): void => {
  for (const state of Object.values(G.spaces)) {
    if (typeof state.ally === "string") delete state.ally;
  }
};

describe("onMySide — the seat's own counter", () => {
  test("the seat's own counter is always its own", () => {
    const G = fresh();
    expect(onMySide(G, "GE", "GE")).toBe(true);
    G.war = warState();
    expect(onMySide(G, "FR", "FR")).toBe(true);
  });
});

describe("onMySide — player powers", () => {
  test("peacetime neutrals read as foreign, even in the same alliance box", () => {
    const G = fresh();
    expect(onMySide(G, "GE", "FR")).toBe(false);
    // `allied` maps `neutral` to null: two neutral powers are never allies.
    expect(onMySide(G, "GE", "AU")).toBe(false);
  });

  test("an alliance box on the same side reads as mine", () => {
    const G = fresh();
    G.powers.GE.alliance = "taCommitted";
    G.powers.AU.alliance = "taAligned";
    G.powers.FR.alliance = "teCommitted";
    expect(onMySide(G, "GE", "AU")).toBe(true);
    expect(onMySide(G, "GE", "FR")).toBe(false);
  });

  test("a limited war's sides decide, allies included (15.4)", () => {
    const G = fresh();
    G.war = warState({attackerAllies: ["AU"], defenderAllies: ["UK"]});
    expect(onMySide(G, "GE", "AU")).toBe(true);
    expect(onMySide(G, "GE", "FR")).toBe(false);
    expect(onMySide(G, "FR", "UK")).toBe(true);
    expect(onMySide(G, "FR", "AU")).toBe(false);
  });

  test("the Great War's alliance partition supersedes the limited-war sides", () => {
    const G = fresh();
    G.gw = greatWar();
    G.powers.GE.alliance = "taCommitted";
    G.powers.FR.alliance = "teCommitted";
    expect(onMySide(G, "GE", "UK")).toBe(false); // a GW neutral
    expect(onMySide(G, "FR", "UK")).toBe(false);
    G.gw = greatWar({te: ["FR", "UK"]});
    expect(onMySide(G, "FR", "UK")).toBe(true);
    expect(onMySide(G, "GE", "UK")).toBe(false);
  });
});

describe("onMySide — rebels", () => {
  test("an ordinary rebel is hostile (21.2)", () => {
    const G = fresh();
    expect(onMySide(G, "GE", "REBEL:Saxony")).toBe(false);
  });

  test("13.1.1/21.2: a liberation-war rebel in a target space is friendly", () => {
    const G = fresh();
    G.war = warState({warAim: "liberation", objectives: ["saxony"]});
    expect(onMySide(G, "GE", "REBEL:Saxony", "saxony")).toBe(true);
    expect(onMySide(G, "GE", "REBEL:Saxony", "berlin")).toBe(false);
    // Only the attacker's side gets the friendly reading.
    expect(onMySide(G, "FR", "REBEL:Saxony", "saxony")).toBe(false);
  });
});

describe("onMySide — the US and Italy (26.3)", () => {
  test("outside a live ally impulse a major's counter is foreign", () => {
    const G = fresh();
    expect(onMySide(G, "GE", "US")).toBe(false);
    expect(onMySide(G, "GE", "IT")).toBe(false);
  });

  test("14.0/15.4.1: a unified Italy in a limited war is on its player ally's side", () => {
    // Italy is the attacker's minor ally here, so the attacker's seats read it as
    // theirs and the defender's as foreign — the same answer `hostileOwner` gives.
    const G = fresh();
    G.war = warState({attackerAllies: ["AU"], attackerMinors: ["Italy"]});
    expect(onMySide(G, "GE", "IT")).toBe(true);
    expect(onMySide(G, "AU", "IT")).toBe(true);
    expect(onMySide(G, "FR", "IT")).toBe(false);

    // 13.4: attacking Italy herself makes it the defender, and that side's seats
    // read it as theirs.
    const target = fresh();
    target.war = warState({minorTarget: {minor: "Italy", ally: null}});
    expect(onMySide(target, "FR", "IT")).toBe(true);
    expect(onMySide(target, "GE", "IT")).toBe(false);
  });

  test("once the Great War supersedes the limited war, the alliance ledger decides", () => {
    // `hostileOwner` stops reading the limited war under `G.gw.active`; so does
    // this, or the two questions would disagree about the same counter.
    const G = fresh();
    G.war = warState({attackerMinors: ["Italy"]});
    G.gw = greatWar();
    G.powers.FR.alliance = "teCommitted";
    G.powers.GE.alliance = "taCommitted";
    expect(onMySide(G, "GE", "IT")).toBe(false);
    // A neutral seat has no GW side, and the limited war no longer counts.
    expect(onMySide(G, "UK", "IT")).toBe(false);
  });

  test("during the ally's own impulse the controller commands it", () => {
    const G = fresh();
    G.gw = greatWar();
    G.activePower = "GE";
    G.flags.gwAllyImpulse = "US";
    expect(onMySide(G, "GE", "US")).toBe(true);
    expect(onMySide(G, "GE", "IT")).toBe(false);
    // Another seat's impulse is not the ally's: `gwAllyImpulseFor` is null.
    expect(onMySide(G, "FR", "US")).toBe(false);
  });

  test("an allied major fighting on my side reads as mine without an impulse", () => {
    const G = fresh();
    G.gw = greatWar({usIn: true, te: ["FR", "US"], ta: ["GE"]});
    G.flags.usSide = "te";
    expect(onMySide(G, "FR", "US")).toBe(true);
    expect(onMySide(G, "GE", "US")).toBe(false);
  });
});

describe("onMySide — minor powers", () => {
  test("a minor controlled by my seat is mine; an independent one is not", () => {
    const G = fresh();
    G.spaces.belgium.ally = "GE";
    expect(onMySide(G, "GE", "Belgium")).toBe(true);
    expect(onMySide(G, "FR", "Belgium")).toBe(false);
    expect(onMySide(G, "GE", "Saxony")).toBe(false);
  });

  test("a minor on my war's side reads as mine even while independent", () => {
    const G = fresh();
    clear(G);
    G.war = warState({attackerMinors: ["Saxony"], defenderMinors: ["Belgium"]});
    expect(onMySide(G, "GE", "Saxony")).toBe(true);
    expect(onMySide(G, "FR", "Belgium")).toBe(true);
    expect(onMySide(G, "FR", "Saxony")).toBe(false);
    expect(onMySide(G, "GE", "Belgium")).toBe(false);
  });

  test("32.4: a declared non-player fights for the alliance that declared it", () => {
    const G = fresh();
    clear(G);
    G.gw = greatWar();
    G.gw.nonPlayerBelligerents = [
      {power: "Belgium", side: "te", ally: "FR", declaredBy: "FR", turn: 1, spaces: ["belgium"]},
    ];
    expect(onMySide(G, "FR", "Belgium")).toBe(true);
    expect(onMySide(G, "GE", "Belgium")).toBe(false);
    // A neutral seat has no GW side, so a declaration is not "their side" either.
    expect(onMySide(G, "UK", "Belgium")).toBe(false);
  });

  test("a minor outside `isMinorPowerOwner` still follows its controller", () => {
    // `"United States"` is not a `isMinorPowerOwner` minor (it is a 26.3 major
    // name), so the last branch defers to `commandsAlliedMinor`.
    const G = fresh();
    clear(G);
    G.spaces["the-south"].ally = "FR";
    expect(onMySide(G, "FR", "United States")).toBe(true);
    expect(onMySide(G, "GE", "United States")).toBe(false);
  });
});
