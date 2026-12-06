/**
 * The local shells' one-step undo through the real client transport.
 *
 * `undo.test.ts` drives the reducer; this suite mounts six React `Client`s on
 * one embedded `Local()` master — the same wiring `/localIE` uses — so it pins
 * the two things only the client path can show:
 *
 *  - the plugin's filtered view is exactly `{available}` for every seat, so no
 *    snapshot ever reaches a client (the privacy guarantee);
 *  - a seat demoted by an impulse handover is still allowed to dispatch its own
 *    undo (the master's `isPlayerActive` gate, reopened by the plugin's flush).
 */
import {Client} from "boardgame.io/client";
import {Local} from "boardgame.io/multiplayer";
import {ImperialElegyGameDef} from "./game";
import {withUndo} from "./engine/undo";
import {cardById} from "./engine/deck";
import {POWERS} from "./types";

const game = withUndo(ImperialElegyGameDef);

/** The shared match counter every seat's client exposes. */
const stateIdOf = (client: {getState: () => any}) => Number(client.getState()?._stateID ?? -1);

const tick = () => new Promise(resolve => setImmediate(resolve));

/** Wait until the shared `Local` master has applied an action. */
const settled = async (client: {getState: () => any}, before: number) => {
  for (let attempt = 0; attempt < 500; attempt += 1) {
    if (stateIdOf(client) !== before) return;
    await tick();
  }
};

const startAll = async (clients: Array<{getState: () => any}>) => {
  for (let attempt = 0; attempt < 500 && clients.some(c => c.getState()?.G === undefined); attempt += 1) {
    await tick();
  }
};

/**
 * Six seats on one embedded master.
 *
 * Each case gets its own match id, like the `/localIE` shell does: `Local()`
 * keeps its matches in one in-memory store, so a shared id would let one case
 * resume the previous case's match.
 */
let matchSerial = 0;
const mount = () => {
  matchSerial += 1;
  const matchID = `undo-client-${matchSerial}`;
  const clients = ["0", "1", "2", "3", "4", "5"].map(playerID =>
    Client({game, numPlayers: 6, multiplayer: Local(), matchID, playerID, debug: false}));
  clients.forEach(c => c.start());
  return clients;
};

const send = async (clients: any[], from: number, name: string, ...args: unknown[]) => {
  const before = stateIdOf(clients[0]);
  clients[from].moves[name](...args);
  await settled(clients[0], before);
};

/** The plugin data each client received: exactly the availability flag. */
const undoData = (client: {getState: () => any}) => client.getState()?.plugins?.ieUndo?.data;

/** Answer any Metternich's Legacy decision that is still open. */
const resolveMetternich = async (clients: any[]) => {
  const au = clients[POWERS.indexOf("AU")];
  for (let pick = 0; pick < 4; pick += 1) {
    const pending = au.getState()?.G?.pending;
    if (pending?.kind !== "metternich") return;
    await send(clients, POWERS.indexOf("AU"), "resolvePending", pending.options[0].id);
  }
};

/** Six readies close prep; negotiation, home cards and Metternich open action. */
const reachActionPhase = async (clients: any[]) => {
  await startAll(clients);
  for (const seat of clients) await send(clients, Number(seat.playerID), "finishPrep");
  for (const seat of clients) await send(clients, Number(seat.playerID), "finishNegotiation");
  for (const seat of clients) {
    const power = POWERS[Number(seat.playerID)];
    const card = seat.getState().G.powers[power].homeCards[0];
    await send(clients, Number(seat.playerID), "chooseHomeCard", card);
  }
  await resolveMetternich(clients);
};

describe("single-step undo over the local client", () => {
  jest.setTimeout(60_000);

  test("the plugin publishes only the availability flag", async () => {
    const clients = mount();
    await startAll(clients);
    await send(clients, 0, "finishPrep");

    for (const seat of clients) {
      const data = undoData(seat) as Record<string, unknown>;
      expect(Object.keys(data)).toEqual(["available"]);
    }
    // Only the seat that made the point may dispatch it.
    expect(undoData(clients[0])).toEqual({available: true});
    for (let seat = 1; seat < clients.length; seat += 1) {
      expect(undoData(clients[seat])).toEqual({available: false});
    }
    // The snapshot itself is never published, not even to its owner.
    expect(JSON.stringify(clients[0].getState().plugins.ieUndo)).not.toContain("prepDone");
  });

  test("a phase handover is undone and re-sent", async () => {
    const clients = mount();
    await startAll(clients);
    for (const seat of clients) await send(clients, Number(seat.playerID), "finishPrep");
    expect(clients[0].getState().G.phase).toBe("diplomacy");
    expect(undoData(clients[5])).toEqual({available: true});

    await send(clients, 5, "undoLast");
    expect(clients[0].getState().G.phase).toBe("prep");
    expect(clients[0].getState().G.powers.OT.flags.prepDone).not.toBe(true);
    // The point is cleared: one step, no redo.
    expect(undoData(clients[5])).toEqual({available: false});

    await send(clients, 5, "finishPrep");
    expect(clients[0].getState().G.phase).toBe("diplomacy");
  });

  test("a seat demoted by the impulse handover can still undo it", async () => {
    const clients = mount();
    await reachActionPhase(clients);
    expect(clients[0].getState().G.phase).toBe("action");
    expect(clients[0].getState().G.activePower).toBe("GE");

    // GE spends its card, then hands the impulse over.
    const hand: string[] = clients[0].getState().G.powers.GE.hand;
    const card = hand.find(id => {
      const def = cardById(id as never);
      return def.type !== "mandatory" && def.type !== "mandatoryResponse";
    });
    expect(card).toBeDefined();
    await send(clients, 0, "playCard", card, "cp");
    const cp = clients[0].getState().G.cpRemaining;
    expect(cp).toBeGreaterThan(0);

    await send(clients, 0, "pass");
    expect(clients[0].getState().G.activePower).not.toBe("GE");
    // GE is no longer the active power, but it keeps the point and the master
    // still accepts its undo.
    expect(undoData(clients[0])).toEqual({available: true});

    await send(clients, 0, "undoLast");
    expect(clients[0].getState().G.activePower).toBe("GE");
    expect(clients[0].getState().G.cpRemaining).toBe(cp);
    expect(clients[0].getState().G.phase).toBe("action");
  });
});
