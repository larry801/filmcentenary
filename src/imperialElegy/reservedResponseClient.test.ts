/**
 * Reserved responses through the real boardgame.io transport.
 *
 * 9.1.3 makes a response card playable "at the start of [the printed power]'s
 * impulse", but the holder may be another seat.  The UK reserves A54 during its
 * own impulse; when the impulse hands over to the Ottoman seat, the engine fires
 * the reservation with no click from anyone — the exact race the reservation
 * exists to remove.  The reservation is private, so the UK's own client reads it
 * and the Ottoman's never does.
 *
 * The harness mirrors `responseDispatch.test.ts`; a shared helper would couple
 * two suites, so the handful of lines are repeated here.
 */
import {Ctx} from "boardgame.io";
import {Client} from "boardgame.io/client";
import {Local} from "boardgame.io/multiplayer";
import {ImperialElegyGameDef} from "./game";
import {ImperialElegyState, Power, POWERS} from "./types";
import {redactForView} from "./engine/privacy";

const seatOf = (power: Power): string => String(POWERS.indexOf(power));

type TestClient = Client<ImperialElegyState>;

/**
 * An action phase on GE's printed first impulse, a named hand per seat, and A54's
 * "draw an additional card" served from a two-card deck.
 */
const actionGame = (hands: Partial<Record<Power, string[]>>) => ({
  ...ImperialElegyGameDef,
  seed: "ie-reserved-response",
  setup: (ctx: Ctx): ImperialElegyState => {
    const G = ImperialElegyGameDef.setup!(ctx) as ImperialElegyState;
    G.phase = "action";
    G.activePower = "GE";
    G.cpRemaining = 0;
    for (const power of POWERS) G.powers[power].hand = [];
    for (const [power, cards] of Object.entries(hands)) G.powers[power as Power].hand = [...(cards ?? [])];
    G.deck = ["IE-A099", "IE-A099"];
    return G;
  },
  phases: {
    ...ImperialElegyGameDef.phases!,
    prep: {...ImperialElegyGameDef.phases!.prep, start: false},
    action: {...ImperialElegyGameDef.phases!.action, start: true, onBegin: () => undefined},
  },
});

const mount = (game: ReturnType<typeof actionGame>): TestClient[] => {
  const clients = ["0", "1", "2", "3", "4", "5"].map((playerID) =>
    Client({game, multiplayer: Local(), numPlayers: 6, playerID, debug: false}));
  clients.forEach((client) => client.start());
  return clients;
};

const stateIdOf = (client: {getState: () => unknown}): number =>
  Number((client.getState() as {_stateID?: number} | null)?._stateID ?? -1);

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

const handImpulseToOttomans = async (clients: TestClient[]): Promise<void> => {
  for (const power of ["GE", "UK", "FR", "AU", "RU"] as const) {
    expect(await send(clients, power, "pass")).toBe(true);
  }
  expect((clients[0].getState() as {G: ImperialElegyState}).G.activePower).toBe("OT");
};

describe("A54 reserved during the UK's impulse fires at the Ottoman impulse", () => {
  jest.setTimeout(30_000);

  test("the UK reserves, then the handover settles it with no click", async () => {
    const clients = mount(actionGame({
      GE: ["IE-A018"], UK: ["IE-A054"], FR: ["IE-A020"], AU: ["IE-A021"], RU: ["IE-A022"], OT: ["IE-A023"],
    }));

    await quiet(async () => {
      await syncAll(clients);
      // UK holds the impulse: pass GE, then reserve from the UK's own client.
      expect(await send(clients, "GE", "pass")).toBe(true);
      expect((clients[0].getState() as {G: ImperialElegyState}).G.activePower).toBe("UK");
      expect(await send(clients, "UK", "reserveResponse", "IE-A054")).toBe(true);

      // The UK's own client carries the reservation; the Ottoman's never sees it.
      // (Each client's `G` is already its seat's redacted view.)
      const ukOwn = (clients[Number(seatOf("UK"))].getState() as {G: ImperialElegyState}).G;
      expect(ukOwn.powers.UK.flags.reservedResponses).toBe("IE-A054");
      const otView = (clients[Number(seatOf("OT"))].getState() as {G: ImperialElegyState}).G;
      expect(otView.powers.UK.flags.reservedResponses).toBeUndefined();

      // From UK's impulse the seats up to OT pass; the handover fires the reservation.
      for (const power of ["UK", "FR", "AU", "RU"] as const) {
        expect(await send(clients, power, "pass")).toBe(true);
      }
      const ukAfter = (clients[Number(seatOf("UK"))].getState() as {G: ImperialElegyState}).G;
      expect((clients[0].getState() as {G: ImperialElegyState}).G.activePower).toBe("OT");
      // A54 resolved on the way: the UK drew its printed card and no longer holds the response.
      expect(ukAfter.powers.UK.hand).not.toContain("IE-A054");
      expect(ukAfter.powers.UK.hand).toEqual(["IE-A099"]);
      expect((clients[0].getState() as {G: ImperialElegyState}).G.log
        .some((entry) => entry.key === "responsePlayed" && entry.args?.card === "IE-A054")).toBe(true);
    });
  });

  test("an unreserved A54 stays in the UK hand through the handover", async () => {
    const clients = mount(actionGame({
      GE: ["IE-A018"], UK: ["IE-A054"], FR: ["IE-A020"], AU: ["IE-A021"], RU: ["IE-A022"], OT: ["IE-A023"],
    }));

    await quiet(async () => {
      await syncAll(clients);
      await handImpulseToOttomans(clients);
      const ukOwn = (clients[Number(seatOf("UK"))].getState() as {G: ImperialElegyState}).G;
      expect(ukOwn.powers.UK.hand).toEqual(["IE-A054"]);
    });
  });
});
