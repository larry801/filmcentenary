/**
 * The remaining response windows, through the real boardgame.io transport.
 *
 * `responseDispatch.test.ts` pins the action-phase impulse that A54 exposed;
 * this file checks the other openings the engine calls response windows are
 * dispatchable for the seats that own them, since boardgame.io dispatches moves
 * only for `ctx.activePlayers`:
 *
 * - the action-phase impulse and its handover (A98 held by a power that is not
 *   acting),
 * - the limited-war alliance step (A064 printed for every belligerent),
 * - a limited-war maneuver impulse and the handover to the next one (A023),
 * - A105's immediate trigger mid-impulse (the WTT rise is its own window),
 * - the Great War maneuver impulse (A41 is printed "no effect during the Great
 *   War", so that case pins the gate rather than a play).
 *
 * Only the action-phase cases failed before the dispatch fix; the war and GW
 * windows were already wide.  They are kept as regression coverage either way.
 */
import {Ctx} from "boardgame.io";
import {Client} from "boardgame.io/client";
import {Local} from "boardgame.io/multiplayer";
import {ImperialElegyGameDef} from "./game";
import {ImperialElegyState, Power, POWERS} from "./types";
import {createWarState} from "./engine/limitedWar";

const seatOf = (power: Power): string => String(POWERS.indexOf(power));

type TestClient = Client<ImperialElegyState>;

/**
 * Build a game whose `setup` shapes the state and whose phase `onBegin` hooks are
 * bypassed, so only `setup` decides where play starts.
 */
const gameFrom = (
  seed: string,
  prepare: (G: ImperialElegyState) => void,
  startPhase: "action" | "wartime" | "gwManeuver",
) => ({
  ...ImperialElegyGameDef,
  seed,
  setup: (ctx: Ctx): ImperialElegyState => {
    const G = ImperialElegyGameDef.setup!(ctx) as ImperialElegyState;
    for (const power of POWERS) G.powers[power].hand = [];
    G.deck = ["IE-A099"];
    prepare(G);
    return G;
  },
  phases: {
    ...ImperialElegyGameDef.phases!,
    prep: {...ImperialElegyGameDef.phases!.prep, start: false, onBegin: () => undefined},
    diplomacy: {...ImperialElegyGameDef.phases!.diplomacy, start: false},
    action: {...ImperialElegyGameDef.phases!.action, start: startPhase === "action"},
    wartime: {...ImperialElegyGameDef.phases!.wartime, start: startPhase === "wartime", onBegin: () => undefined},
    gwManeuver: {...ImperialElegyGameDef.phases!.gwManeuver, start: startPhase === "gwManeuver", onBegin: () => undefined},
  },
});

const mount = (game: object): TestClient[] => {
  const clients = ["0", "1", "2", "3", "4", "5"].map((playerID) =>
    Client({game: game as typeof ImperialElegyGameDef, multiplayer: Local(), numPlayers: 6, playerID, debug: false}));
  clients.forEach((client) => client.start());
  return clients;
};

const stateIdOf = (client: {getState: () => unknown}): number =>
  Number((client.getState() as {_stateID?: number} | null)?._stateID ?? -1);

/** Wait for every seat's view to settle on one state before dispatching. */
const syncAll = async (clients: TestClient[]): Promise<void> => {
  for (let tick = 0; tick < 1000; tick += 1) {
    const first = clients[0].getState() as {G?: unknown} | null;
    if (first?.G !== undefined) {
      const ids = clients.map(stateIdOf);
      if (ids.every((id) => id === ids[0])) return;
    }
    await new Promise((resolve) => setImmediate(resolve));
  }
};

const send = async (
  clients: TestClient[],
  power: Power,
  move: string,
  ...args: unknown[]
): Promise<boolean> => {
  await syncAll(clients);
  const before = stateIdOf(clients[0]);
  (clients[Number(seatOf(power))].moves as Record<string, (...a: unknown[]) => void>)[move](...args);
  for (let tick = 0; tick < 1000; tick += 1) {
    if (stateIdOf(clients[0]) !== before) {
      await syncAll(clients);
      return true;
    }
    await new Promise((resolve) => setImmediate(resolve));
  }
  return false;
};

const quiet = async (run: () => Promise<void>): Promise<void> => {
  const error = jest.spyOn(console, "error").mockImplementation(() => undefined);
  try {
    await run();
  } finally {
    error.mockRestore();
  }
};

const viewOf = (clients: TestClient[], power: Power): {G: ImperialElegyState; ctx: Ctx} =>
  clients[Number(seatOf(power))].getState() as {G: ImperialElegyState; ctx: Ctx};

describe("the action phase impulse", () => {
  jest.setTimeout(30_000);

  test("A98 held by a non-acting power answers at the start of the French impulse", async () => {
    const clients = mount(gameFrom("ie-window-first", (G) => {
      G.phase = "action";
      G.activePower = "GE";
      G.cpRemaining = 0;
      G.powers.GE.hand = ["IE-A018"];
      G.powers.UK.hand = ["IE-A098"];
      G.powers.FR.hand = ["IE-A020"];
      G.powers.AU.hand = ["IE-A021"];
      G.powers.RU.hand = ["IE-A022"];
      G.powers.OT.hand = ["IE-A023"];
    }, "action"));

    await quiet(async () => {
      await syncAll(clients);
      expect(viewOf(clients, "UK").ctx.activePlayers).toEqual(
        Object.fromEntries(POWERS.map((power) => [seatOf(power), "play"])),
      );
      for (const power of ["GE", "UK"] as const) expect(await send(clients, power, "pass")).toBe(true);
      expect(viewOf(clients, "UK").G.activePower).toBe("FR");

      expect(await send(clients, "UK", "playResponseCard", "IE-A098")).toBe(true);
      // A98's -1 applies to France whichever seat played it.
      expect(viewOf(clients, "UK").G.powers.UK.hand).not.toContain("IE-A098");
      expect(viewOf(clients, "FR").G.powers.FR.flags.frLandDrm).toBe(-1);
      // A response interrupts the impulse; it does not hand the turn on.
      expect(viewOf(clients, "FR").G.activePower).toBe("FR");
    });
  });
});

describe("the limited-war alliance step", () => {
  jest.setTimeout(30_000);

  test("an ally that is not the acting power plays A064", async () => {
    // GE attacks AU; RU joins as an attacker ally.  The alliance step belongs to
    // the whole war, so every belligerent may answer it.
    const clients = mount(gameFrom("ie-window-alliance", (G) => {
      G.phase = "wartime";
      G.activePower = "GE";
      G.war = createWarState(G, "GE", "AU", "conquest", ["bohemia"], 2);
      G.war.status = "alliance";
      G.war.attackerAllies = ["RU"];
      G.spaces.hanover.ally = "AU";
      G.powers.RU.hand = ["IE-A064"];
    }, "wartime"));

    await quiet(async () => {
      await syncAll(clients);
      expect(viewOf(clients, "RU").ctx.activePlayers).toEqual(
        Object.fromEntries(POWERS.map((power) => [seatOf(power), "play"])),
      );
      // Eligibility agrees with the window before dispatch is even attempted.
      expect(viewOf(clients, "RU").G.war?.status).toBe("alliance");

      expect(await send(clients, "RU", "playResponseCard", "IE-A064")).toBe(true);
      const after = viewOf(clients, "RU").G;
      expect(after.powers.RU.hand).not.toContain("IE-A064");
      // The printed choice is pending for the seat that played it.
      expect(after.pending?.power).toBe("RU");
    });
  });
});

describe("a limited-war maneuver impulse and its handover", () => {
  jest.setTimeout(30_000);

  test("the acting belligerent plays A023, and the next impulse keeps dispatch wide", async () => {
    const clients = mount(gameFrom("ie-window-maneuver", (G) => {
      G.phase = "wartime";
      G.activePower = "GE";
      G.war = createWarState(G, "GE", "AU", "conquest", ["bohemia"], 2);
      G.war.status = "maneuver";
      G.war.initiative = ["GE", "AU"];
      // 15.0: a power may pass only while its war budget is 2 or less.
      G.war.budgets = {GE: 2, AU: 2};
      G.powers.GE.hand = ["IE-A023"];
      G.powers.AU.hand = ["IE-A018"];
    }, "wartime"));

    await quiet(async () => {
      await syncAll(clients);
      expect(viewOf(clients, "GE").G.war?.status).toBe("maneuver");
      expect(await send(clients, "GE", "playResponseCard", "IE-A023")).toBe(true);
      expect(viewOf(clients, "GE").G.flags.warLandDrm).toBe(1);

      // Pass the impulse to AU and confirm the widened dispatch survives it.
      expect(await send(clients, "GE", "passWarMove")).toBe(true);
      expect(viewOf(clients, "AU").G.activePower).toBe("AU");
      expect(viewOf(clients, "AU").ctx.activePlayers).toEqual(
        Object.fromEntries(POWERS.map((power) => [seatOf(power), "play"])),
      );
    });
  });
});

describe("the Great War maneuver impulse", () => {
  jest.setTimeout(30_000);

  test("every seat is dispatchable, though A41 is refused by its printed GW clause", async () => {
    const clients = mount(gameFrom("ie-window-gw", (G) => {
      G.phase = "gwManeuver";
      G.activePower = "GE";
      G.gw = {
        active: true,
        turn: 1,
        order: ["GE", "FR"],
        belligerents: ["GE", "FR"],
        neutrals: ["UK", "AU", "RU", "OT"],
        te: ["FR"], ta: ["GE"],
        usIn: false, italyIn: false,
        usStability: 3, usManpower: 3, usBudget: 4,
        italyStability: 3, italyManpower: 3, italyBudget: 2,
        trenches: {}, lastColonialWar: null, victor: null, outbreakDone: true,
      } as ImperialElegyState["gw"];
      G.powers.GE.hand = ["IE-A041"];
    }, "gwManeuver"));

    await quiet(async () => {
      await syncAll(clients);
      expect(viewOf(clients, "GE").ctx.activePlayers).toEqual(
        Object.fromEntries(POWERS.map((power) => [seatOf(power), "play"])),
      );
      // A41 prints "no effect during the Great War", so the engine refuses it even
      // though the transport would now carry it — that is the gate, not the width.
      expect(await send(clients, "GE", "playResponseCard", "IE-A041")).toBe(false);
      expect(viewOf(clients, "GE").G.powers.GE.hand).toContain("IE-A041");
    });
  });
});

describe("A105's immediate trigger during another seat's impulse", () => {
  jest.setTimeout(30_000);

  test("a holder answers a WTT increase raised mid-impulse", async () => {
    // 9.1.5: A105 is the mandatory response whose window is the WTT rise itself,
    // not an impulse start, so a holder must be able to send it while GE acts.
    const clients = mount(gameFrom("ie-window-trigger", (G) => {
      G.phase = "action";
      G.activePower = "GE";
      // Start below the five-WTT cap and stamp the rise for this turn; `changeWtt`
      // is only run by a move, so the fixture writes the same flag it would.
      G.wtt = 2;
      G.flags.wttIncreasedTurn = G.turn;
      G.powers.GE.hand = ["IE-A018"];
      G.powers.OT.hand = ["IE-A105"];
    }, "action"));

    await quiet(async () => {
      await syncAll(clients);
      expect(viewOf(clients, "OT").G.flags.wttIncreasedTurn).toBe(1);

      expect(await send(clients, "OT", "playResponseCard", "IE-A105")).toBe(true);
      const after = viewOf(clients, "OT").G;
      expect(after.powers.OT.hand).not.toContain("IE-A105");
      expect(after.wtt).toBe(3);
      // A response play must not spend (or clear) the active seat's CP.
      expect(after.cpRemaining).toBe(0);
      expect(after.activePower).toBe("GE");
    });
  });
});
