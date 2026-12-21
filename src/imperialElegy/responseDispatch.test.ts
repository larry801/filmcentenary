/**
 * Response cards across seats, through the real boardgame.io transport.
 *
 * 9.1.3 makes a response card playable "at the start of [the printed power]'s
 * impulse", and the shared action deck can put it in any hand (A54 is printed
 * for the Ottoman impulse). The engine's `responseCardEligibility` has always
 * allowed any holder, and the board draws the button — but boardgame.io only
 * dispatches moves for `ctx.activePlayers`, so while the action-phase impulse
 * named the acting seat alone every other holder's play was refused with
 * "player not active" before the engine saw it.
 *
 * These cases pin the dispatch width: the acting seat still holds every impulse
 * action, while any seat holding a response card may answer the window.
 */
import {Ctx} from "boardgame.io";
import {Client} from "boardgame.io/client";
import {Local} from "boardgame.io/multiplayer";
import {ImperialElegyGameDef} from "./game";
import {ImperialElegyState, Power, POWERS} from "./types";

const seatOf = (power: Power): string => String(POWERS.indexOf(power));

/**
 * A campaign whose action phase opens on the printed first impulse (GE), with a
 * named hand for every seat and one spare card in the deck for A54's printed
 * "draw an additional card".  The phase `onBegin` is bypassed so `setup` alone
 * decides where play starts.
 */
const actionGame = (hands: Partial<Record<Power, string[]>>) => ({
  ...ImperialElegyGameDef,
  seed: "ie-response-dispatch",
  setup: (ctx: Ctx): ImperialElegyState => {
    const G = ImperialElegyGameDef.setup!(ctx) as ImperialElegyState;
    G.phase = "action";
    G.activePower = "GE";
    G.cpRemaining = 0;
    for (const power of POWERS) G.powers[power].hand = [];
    for (const [power, cards] of Object.entries(hands)) G.powers[power as Power].hand = [...(cards ?? [])];
    G.deck = ["IE-A099"];
    return G;
  },
  phases: {
    ...ImperialElegyGameDef.phases!,
    prep: {...ImperialElegyGameDef.phases!.prep, start: false},
    action: {...ImperialElegyGameDef.phases!.action, start: true, onBegin: () => undefined},
  },
});

type TestClient = Client<ImperialElegyState>;

const mount = (game: ReturnType<typeof actionGame>): TestClient[] => {
  const clients = ["0", "1", "2", "3", "4", "5"].map((playerID) =>
    Client({game, multiplayer: Local(), numPlayers: 6, playerID, debug: false}));
  clients.forEach((client) => client.start());
  return clients;
};

const stateIdOf = (client: {getState: () => unknown}): number =>
  Number((client.getState() as {_stateID?: number} | null)?._stateID ?? -1);

/** Wait for every seat's client to hold the same state, not just the submitter's. */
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

/** Dispatch a move from one seat and report whether the shared master applied it. */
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

/** Run a body with boardgame.io's refused-dispatch console noise silenced. */
const quiet = async (run: () => Promise<void>): Promise<void> => {
  const error = jest.spyOn(console, "error").mockImplementation(() => undefined);
  try {
    await run();
  } finally {
    error.mockRestore();
  }
};

/** Pass the impulse round GE, UK, FR, AU, RU so the Ottoman seat holds it. */
const handImpulseToOttomans = async (clients: TestClient[]): Promise<void> => {
  for (const power of ["GE", "UK", "FR", "AU", "RU"] as const) {
    expect(await send(clients, power, "pass")).toBe(true);
  }
  expect((clients[0].getState() as {G: ImperialElegyState}).G.activePower).toBe("OT");
};

describe("A54 Failed Reforms from a seat that does not hold the impulse", () => {
  jest.setTimeout(30_000);

  test("another holder answers at the start of the Ottoman impulse", async () => {
    const clients = mount(actionGame({
      GE: ["IE-A018"], UK: ["IE-A054"], FR: ["IE-A020"], AU: ["IE-A021"], RU: ["IE-A022"], OT: ["IE-A023"],
    }));

    await quiet(async () => {
      await syncAll(clients);
      await handImpulseToOttomans(clients);

      // Every seat stays dispatchable for the response window; the engine gate
      // (`responseCardEligibility`) is what decides who may answer.
      const beforePlay = clients[1].getState() as {G: ImperialElegyState; ctx: Ctx};
      expect(beforePlay.ctx.activePlayers).toEqual(
        Object.fromEntries(POWERS.map((power) => [seatOf(power), "play"])),
      );

      expect(await send(clients, "UK", "playResponseCard", "IE-A054")).toBe(true);
      const after = clients[1].getState() as {G: ImperialElegyState};
      // The card resolved and drew its printed replacement instead of being held.
      expect(after.G.powers.UK.hand).not.toContain("IE-A054");
      expect(after.G.powers.UK.hand).toEqual(["IE-A099"]);
      // A response interrupts the impulse; it does not hand the turn on.
      expect(after.G.activePower).toBe("OT");
    });
  });

  test("the acting seat alone may still open the impulse with a card", async () => {
    const clients = mount(actionGame({
      UK: ["IE-A054"], OT: ["IE-A018"], GE: ["IE-A020"], FR: ["IE-A021"], AU: ["IE-A022"], RU: ["IE-A023"],
    }));

    await quiet(async () => {
      await syncAll(clients);
      await handImpulseToOttomans(clients);

      // Widened dispatch does not widen the one-card rule: only OT holds the impulse.
      expect(await send(clients, "UK", "playCard", "IE-A054", "cp")).toBe(false);
      expect(await send(clients, "OT", "playCard", "IE-A018", "cp")).toBe(true);
      expect((clients[0].getState() as {G: ImperialElegyState}).G.cpRemaining).toBe(1);
    });
  });
});
