import {Ctx} from "boardgame.io";
import {GreatWarState, ImperialElegyState, Power} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {applyGwKeyCapture, applyKeyLoss, outbreakGreatWar, unifyItaly, winter} from "./engine/greatWar";
import * as rules from "./engine/rules";

const makeCtx = (dieValue = 3, onRoll?: () => void): Ctx =>
  ({
    playerID: "0",
    random: {
      Die: (_sides: number) => {
        onRoll?.();
        return dieValue;
      },
    },
    events: {
      setPhase: () => undefined,
      setActivePlayers: () => undefined,
      endGame: () => undefined,
      endTurn: () => undefined,
    },
    turn: 1,
    phase: "action",
  }) as unknown as Ctx;

const fresh = (): ImperialElegyState => setupImperialElegy(makeCtx());

const activateGw = (G: ImperialElegyState, overrides: Partial<GreatWarState> = {}): void => {
  G.gw = {
    active: true,
    turn: 1,
    order: [],
    belligerents: [],
    neutrals: [],
    te: [],
    ta: [],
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
};

afterEach(() => {
  jest.restoreAllMocks();
});

describe("applyKeyLoss", () => {
  test("RU Scorched Earth absorbs the first key loss and not the second", () => {
    const G = fresh();
    activateGw(G);
    G.powers.RU.stability = 4;
    G.powers.RU.scorchedEarth = true;
    G.spaces["st-petersburg"].control = "GE";
    const ctx = makeCtx(3);
    const spy = jest.spyOn(rules, "changeStability");

    // First key loss: Scorched Earth sees cause "keyLoss" and is consumed.
    expect(applyKeyLoss(G, "RU", "st-petersburg", ctx)).toBe(0);
    expect(G.powers.RU.stability).toBe(4);
    expect(G.powers.RU.scorchedEarth).toBe(false);
    expect(spy).toHaveBeenCalledWith(G, "RU", -1, ctx, {
      cause: "keyLoss",
      space: "st-petersburg",
    });

    // Second key loss: the characteristic is spent, so the point is real.
    expect(applyKeyLoss(G, "RU", "st-petersburg", ctx)).toBe(-1);
    expect(G.powers.RU.stability).toBe(3);
    expect(G.powers.RU.scorchedEarth).toBe(false);
  });

  test("AU Unstable Situation still rolls on a GW key loss", () => {
    // 33.4's paragraph prints no Great War exemption, so a key loss costs AU
    // the point and opens the check; the FR display's switch exemption is 33.3's.
    const G = fresh();
    activateGw(G);
    G.powers.AU.stability = 3;
    G.powers.AU.rights = ["Hungarians", "Czechs"];
    G.powers.AU.hand = [];
    G.spaces.vienna.control = "GE";
    const ctx = makeCtx(1);

    expect(applyKeyLoss(G, "AU", "vienna", ctx)).toBe(-1);
    expect(G.powers.AU.stability).toBe(2);
    // Die 1 + two rights = 3 < 6: with no card to discard AU takes the -1 marker.
    const unstable = G.log.find((entry) => entry.key === "auUnstable");
    expect(unstable?.args).toMatchObject({roll: 1, rights: 2, discarded: null, marker: true});
  });

  test("FR's government switch stays inert during the Great War", () => {
    // "This switch cannot happen during the GW" is printed on the FR display.
    const G = fresh();
    activateGw(G);
    G.powers.FR.stability = 2;
    G.spaces.paris.control = "GE";
    let rolls = 0;
    const ctx = makeCtx(1, () => {
      rolls += 1;
    });

    expect(applyKeyLoss(G, "FR", "paris", ctx)).toBe(-1);
    expect(G.powers.FR.stability).toBe(1);
    expect(G.powers.FR.government).toBe("secondEmpire");
    expect(G.log.some((entry) => entry.key === "frThirdRepublic")).toBe(false);
    // The blocked switch consumes no die.
    expect(rolls).toBe(0);
  });

  test("rejects an unknown power, an unknown/non-key space, and a still-held key", () => {
    const G = fresh();
    activateGw(G);
    G.powers.RU.stability = 4;
    const ctx = makeCtx(3);

    expect(applyKeyLoss(G, "XX" as Power, "st-petersburg", ctx)).toBe(0);
    expect(applyKeyLoss(G, "RU", "does-not-exist", ctx)).toBe(0);
    expect(applyKeyLoss(G, "RU", "aden", ctx)).toBe(0);

    // The key was retaken (still controlled by RU), so there is no loss.
    G.spaces["st-petersburg"].control = "RU";
    expect(applyKeyLoss(G, "RU", "st-petersburg", ctx)).toBe(0);

    expect(G.powers.RU.stability).toBe(4);
    expect(G.powers.RU.scorchedEarth).toBe(true);
  });
});

describe("33.6 Local Autonomy during the Great War", () => {
  test("losing Tunisia or Tripoli costs the Ottomans no stability; another key still does", () => {
    const G = fresh();
    activateGw(G, {belligerents: ["OT", "AU"]});
    G.powers.OT.stability = 3;

    // AU takes Tunisia: the board has already moved, the previous controller pays.
    G.spaces.tunisia.control = "AU";
    expect(applyGwKeyCapture(G, "tunisia", "OT", "AU", makeCtx(), "OT")).toEqual({loser: 0, captor: 0});
    expect(G.powers.OT.stability).toBe(3);
    expect(G.log.some((entry) => entry.key === "gwKeyLossExempt" && entry.args?.space === "tunisia")).toBe(true);
    expect(G.log.some((entry) => entry.key === "gwKeyLost")).toBe(false);

    // Tripoli is the other autonomy key.
    G.spaces.tripoli.control = "AU";
    expect(applyGwKeyCapture(G, "tripoli", "OT", "AU", makeCtx(), "OT")).toEqual({loser: 0, captor: 0});
    expect(G.powers.OT.stability).toBe(3);

    // Mecca is an ordinary OT key: the 30.0 loss still applies (and, because
    // 3.2.1 counts every AU key as territorial, AU still collects the capture).
    G.spaces.mecca.control = "AU";
    expect(applyGwKeyCapture(G, "mecca", "OT", "AU", makeCtx(), "OT")).toEqual({loser: -1, captor: 1});
    expect(G.powers.OT.stability).toBe(2);
    expect(G.log.some((entry) => entry.key === "gwKeyLost" && entry.args?.space === "mecca")).toBe(true);
  });

  test("the exemption covers the loss only: taking a 30.0 key still grants the captor +1", () => {
    const G = fresh();
    activateGw(G, {belligerents: ["OT", "AU"]});
    G.powers.OT.stability = 2;

    // AU held Tunisia before (30.0 key for AU), and OT now takes it back.
    G.spaces.tunisia.control = "OT";
    expect(applyGwKeyCapture(G, "tunisia", "AU", "OT", makeCtx(), "AU")).toEqual({loser: 0, captor: 1});
    expect(G.powers.AU.stability).toBe(3);
    expect(G.powers.OT.stability).toBe(3);
  });
});

describe("Great War stability routing", () => {
  test("the legacy winter helper runs the live 29.2 colonial war and routes stability through changeStability", () => {
    const G = fresh();
    activateGw(G, {
      turn: 0,
      order: ["FR", "RU"],
      belligerents: ["FR", "RU"],
      neutrals: [],
      te: ["FR"],
      ta: ["RU"],
    });
    G.powers.FR.alliance = "teCommitted";
    G.powers.RU.alliance = "taCommitted";
    G.powers.FR.stability = 5;
    G.powers.RU.stability = 4;
    G.powers.RU.scorchedEarth = true;
    const spy = jest.spyOn(rules, "changeStability");

    winter(G, makeCtx(3));

    // The deprecated helper delegates to `resolveGwWinter`, so the printed
    // 29.2 result is recorded and the turn advances.
    expect(G.gw!.lastColonialWar).toBeTruthy();
    expect(G.gw!.lastColonialWar).toHaveProperty("africa");
    expect(G.gw!.lastColonialWar).toHaveProperty("asia");
    expect(G.gw!.turn).toBe(1);
    expect(G.powers.RU.scorchedEarth).toBe(true);

    // Any colonial-war stability change still goes through the routed helper
    // with a single -1 and cause "war".
    const warCalls = spy.mock.calls.filter((call) => call[4]?.cause === "war");
    for (const call of warCalls) expect(call[2]).toBe(-1);
  });

  test("national-will stability boosts go through changeStability", () => {
    const G = fresh();
    G.powers.GE.vp = 5;
    G.powers.GE.stability = 3;
    const ctx = makeCtx(3);
    const spy = jest.spyOn(rules, "changeStability");

    outbreakGreatWar(G, ctx, "GE", "test");

    // 25.5 tops the powers up to 3 NGs before 25.6 scores them, so the
    // national-will band (and the number of boosts) depends on the goals the
    // top-up draws; the routing is the invariant under test here.
    expect(G.powers.GE.stability).toBeGreaterThanOrEqual(4);
    expect(spy).toHaveBeenCalledWith(G, "GE", 1, ctx);
  });

  test("Italy unification no longer mutates AU stability as a no-op", () => {
    const G = fresh();
    G.powers.AU.stability = 3;
    const ctx = makeCtx(3);
    const spy = jest.spyOn(rules, "changeStability");

    unifyItaly(G, ctx, "GE");

    expect(G.persistent.italyUnified).toBe(true);
    expect(G.powers.AU.stability).toBe(3);
    expect(spy).not.toHaveBeenCalled();
    // Static guard: the old direct assignment cannot come back unnoticed.
    expect(unifyItaly.toString()).not.toContain("powers.AU.stability");
  });
});
