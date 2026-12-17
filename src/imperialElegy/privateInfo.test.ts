import {Client} from "boardgame.io/client";
import {Local} from "boardgame.io/multiplayer";
import {ImperialElegyGameDef} from "./game";
import {setupImperialElegy} from "./engine/setup";
import {drawCards} from "./engine/deck";
import {playCard, resolveEnd} from "./moves";
import {ImperialElegyState, Power, POWERS} from "./types";

type Counts = {
  handCounts: Record<Power, number>;
  goalCounts: Record<Power, number>;
  deckCount: number;
  discardCount: number;
  removedCount: number;
};

type PrivateView = ImperialElegyState & Counts;

/** The shared match counter every seat's client exposes. */
const stateIdOf = (c: {getState: () => any}) => Number(c.getState()?._stateID ?? -1);

/**
 * Wait until the shared `Local` master has applied a move: both clients sit on
 * one embedded promise-based `onUpdate` chain, so `_stateID` is the observable
 * "the move landed" signal. A fixed sleep races it on a loaded CI runner. Falls
 * through after the bound so a genuinely rejected move is reported by the
 * assertions rather than hanging.
 */
const settled = async (client: {getState: () => any}, before: number) => {
  for (let tick = 0; tick < 500; tick += 1) {
    if (stateIdOf(client) !== before) return;
    await new Promise(resolve => setImmediate(resolve));
  }
};

/**
 * Poll until `probe` is truthy. The budget is event-loop turns, not wall-clock
 * milliseconds: a loaded CI runner slows the machine under the test, not the
 * number of turns a `Local()` update needs (microtasks, plus the driver's
 * zero-delay timers), and reading `Date.now()` here only added a way to fail
 * for being slow. Jest's own per-test timeout stays the outer bound.
 */
const eventually = async <T>(
  probe: () => T | undefined | null | false,
  what = "the expected game state",
  turns = 20_000,
): Promise<T> => {
  for (let tick = 0; tick < turns; tick += 1) {
    const value = probe();
    if (value) return value as T;
    await new Promise(resolve => setImmediate(resolve));
  }
  throw new Error(`probe never became true: ${what}`);
};

const makeCtx = (playerID: string | null = "0") => ({
  playerID,
  random: {Die: (n: number) => 3},
  events: {
    setPhase: () => {},
    setActivePlayers: () => {},
    endGame: () => {},
    endTurn: () => {},
  },
  turn: 1,
  phase: "action",
}) as any;

const fresh = () => setupImperialElegy(makeCtx());

const asView = (G: ImperialElegyState, playerID: string | null): PrivateView =>
  ImperialElegyGameDef.playerView!(G, makeCtx(playerID), playerID) as unknown as PrivateView;

const SEATS = ["0", "1", "2", "3", "4", "5"] as const;

/** Give every power distinguishable private-looking values. */
const plantPrivateData = (G: ImperialElegyState): void => {
  for (const p of POWERS) {
    G.powers[p].goals = [`GOAL-${p}`];
    G.powers[p].gwCard = `GW-${p}`;
    G.powers[p].flags = {...G.powers[p].flags, privateFlag: `FLAG-${p}`};
  }
};

const openAssassinationDecision = (): ImperialElegyState => {
  const G = fresh();
  G.phase = "action";
  G.activePower = "GE";
  G.powers.GE.hand.push("IE-A017");
  playCard(G, makeCtx("0"), "IE-A017", "event");
  return G;
};

test("each seat sees only its own hand, goals, GW card and private flags", () => {
  const G = fresh();
  plantPrivateData(G);

  for (let i = 0; i < POWERS.length; i += 1) {
    const own = POWERS[i];
    const view = asView(G, String(i));

    expect(view.powers[own].hand).toEqual(G.powers[own].hand);
    expect(view.powers[own].goalDeck).toEqual(G.powers[own].goalDeck);
    expect(view.powers[own].goals).toEqual([`GOAL-${own}`]);
    expect(view.powers[own].gwCard).toBe(`GW-${own}`);
    expect(view.powers[own].flags).toEqual(G.powers[own].flags);
    expect(view.handCounts[own]).toBe(G.powers[own].hand.length);
    expect(view.goalCounts[own]).toBe(1);

    // Every other seat is fully redacted, while counts stay public.
    for (let j = 0; j < POWERS.length; j += 1) {
      if (j === i) continue;
      const other = POWERS[j];
      expect(view.powers[other].hand).toEqual([]);
      expect(view.powers[other].goalDeck).toEqual([]);
      expect(view.powers[other].goals).toEqual([]);
      expect(view.powers[other].gwCard).toBeNull();
      // Public per-power flags (the printed power-projection track) stay
      // visible; the planted private flag does not (rule 12.4 / privacy split).
      expect(view.powers[other].flags).toEqual({powerProjection: G.powers[other].flags.powerProjection});
      expect(view.powers[other].flags.privateFlag).toBeUndefined();
      expect(view.handCounts[other]).toBe(G.powers[other].hand.length);
      expect(view.goalCounts[other]).toBe(1);
    }

    // No other seat's private identifiers survive anywhere in the payload.
    const serialized = JSON.stringify(view);
    for (let j = 0; j < POWERS.length; j += 1) {
      if (j === i) continue;
      const other = POWERS[j];
      for (const id of G.powers[other].hand) expect(serialized).not.toContain(id);
      expect(serialized).not.toContain(`GOAL-${other}`);
      expect(serialized).not.toContain(`GW-${other}`);
      expect(serialized).not.toContain(`FLAG-${other}`);
    }
  }
});

test("spectator view hides every private zone and exposes only public counts", () => {
  const G = fresh();
  plantPrivateData(G);

  const view = asView(G, null);
  const serialized = JSON.stringify(view);

  for (const p of POWERS) {
    expect(view.powers[p].hand).toEqual([]);
    expect(view.powers[p].goalDeck).toEqual([]);
    expect(view.powers[p].goals).toEqual([]);
    expect(view.powers[p].gwCard).toBeNull();
    expect(view.powers[p].flags).toEqual({powerProjection: G.powers[p].flags.powerProjection});
    expect(view.powers[p].flags.privateFlag).toBeUndefined();
    expect(view.handCounts[p]).toBe(G.powers[p].hand.length);
    expect(view.goalCounts[p]).toBe(G.powers[p].goals.length);

    for (const id of G.powers[p].hand) expect(serialized).not.toContain(id);
    expect(serialized).not.toContain(`GOAL-${p}`);
    expect(serialized).not.toContain(`GW-${p}`);
    expect(serialized).not.toContain(`FLAG-${p}`);
  }

  expect(view.handCounts).toEqual(
    Object.fromEntries(POWERS.map((p) => [p, G.powers[p].hand.length])),
  );
  expect(view.goalCounts).toEqual(Object.fromEntries(POWERS.map((p) => [p, 1])));
});

test("pending decision exposes options and context only to its owner", () => {
  const G = openAssassinationDecision();
  expect(G.pending).not.toBeNull();
  expect(G.pending!.power).toBe("GE");

  const ownerView = asView(G, "0");
  expect(ownerView.pending).not.toBeNull();
  expect(ownerView.pending!.options).toEqual(G.pending!.options);
  expect(ownerView.pending!.options.length).toBeGreaterThan(0);
  expect(ownerView.pending!.context).toEqual(G.pending!.context);
  expect(ownerView.pending!.promptArgs).toEqual(G.pending!.promptArgs);

  for (const playerID of [...SEATS.slice(1), null]) {
    const view = asView(G, playerID);
    expect(view.pending).not.toBeNull();
    expect(view.pending!.options).toEqual([]);
    expect(view.pending!.context).toEqual({});
    expect(view.pending!.promptArgs).toEqual({});
    expect(view.pending!.kind).toBe(G.pending!.kind);
    expect(view.pending!.power).toBe("GE");
    expect(view.pending!.prompt).toBe(G.pending!.prompt);
  }

  // Redaction must not mutate the authoritative state.
  expect(G.pending!.options.length).toBeGreaterThan(0);
});

test("pending decision does not expose the inciting card to non-owners", () => {
  const G = openAssassinationDecision();

  for (const playerID of [...SEATS.slice(1), null]) {
    const view = asView(G, playerID);
    expect(view.resolvingCard).toBeNull();
    expect(view.impulseCard).toBeNull();
    expect((view.flags as Record<string, unknown>).pendingCard).toBeUndefined();
  }
});

test("an event play and a CP play are both public; the CP card is still not in a visible zone", () => {
  const G = openAssassinationDecision();
  const cardPlayed = G.log.find((entry) => entry.key === "cardPlayed")!;
  expect(cardPlayed.power).toBe("GE");
  expect(cardPlayed.args?.card).toBe("IE-A017");
  expect(cardPlayed.args?.mode).toBe("event");

  for (const playerID of [...SEATS, null]) {
    const entry = asView(G, playerID).log.find((e) => e.id === cardPlayed.id)!;
    expect(entry.args?.card).toBe("IE-A017");
    expect(entry.key).toBe("cardPlayed");
    expect(entry.power).toBe("GE");
  }

  const cp = fresh();
  cp.phase = "action";
  cp.activePower = "GE";
  cp.powers.GE.hand.push("IE-A021");
  playCard(cp, makeCtx("0"), "IE-A021", "cp");
  const cpPlayed = cp.log.find((entry) => entry.key === "cardPlayed")!;
  expect(cpPlayed.args).toMatchObject({card: "IE-A021", mode: "cp"});
  expect(asView(cp, "0").log.find((e) => e.id === cpPlayed.id)!.args?.card).toBe("IE-A021");
  for (const playerID of [...SEATS.slice(1), null]) {
    const entry = asView(cp, playerID).log.find((e) => e.id === cpPlayed.id)!;
    expect(entry.args?.card).toBe("IE-A021");
    expect(entry.key).toBe("cardPlayed");
    expect(entry.args?.mode).toBe("cp");
  }
  expect(asView(cp, "2").discard).toEqual([]);
  expect(asView(cp, "2").discardCount).toBe(1);

  const publicEntry = G.log.find((entry) => entry.key === "campaignStarted")!;
  expect(publicEntry.power).toBeUndefined();
  for (const playerID of [...SEATS, null]) {
    const entry = asView(G, playerID).log.find((e) => e.id === publicEntry.id)!;
    expect(entry).toEqual(publicEntry);
    expect(entry.args).toEqual({});
  }
});

test("removal of a card that was played faceup is public; a hidden removal is not", () => {
  // Wilhelm II's reminder is public, and its end-of-turn Bismarck removal is a
  // public consequence of the faceup event rather than a hidden card operation.
  const G = fresh();
  G.phase = "action";
  G.activePower = "GE";
  G.powers.GE.hand.push("IE-A082");
  playCard(G, makeCtx("0"), "IE-A082", "event");
  for (const playerID of [...SEATS, null]) {
    const view = asView(G, playerID);
    expect(view.powers.GE.reminders ?? []).toContain("IE-A082");
    expect(view.log.find((entry) => entry.key === "reminderCardPlaced")?.args?.card).toBe("IE-A082");
  }
  expect(G.removed).not.toContain("IE-A082");

  resolveEnd(G, makeCtx("0"));
  expect(G.removed).toContain("IE-H-GE-1");
  expect(G.removed).not.toContain("IE-A082");
  for (const playerID of [...SEATS, null]) {
    const view = asView(G, playerID);
    expect(view.log.find((entry) => entry.key === "bismarckRemoved")?.args?.card).toBe("IE-H-GE-1");
    expect(view.powers.GE.reminders ?? []).toContain("IE-A082");
  }

  // A card removed without ever being revealed (Ironclads after Dreadnoughts) is
  // still private to the power whose draw removed it.
  const hidden = fresh();
  hidden.persistent.dreadnoughts = true;
  hidden.deck = ["IE-A061"];
  hidden.discard = [];
  drawCards(hidden, makeCtx("0"), "GE", 1);
  expect(hidden.removed).toContain("IE-A061");
  for (const playerID of [...SEATS.slice(1), null]) {
    const removedCards = asView(hidden, playerID).log
      .filter((entry) => entry.key === "cardRemoved")
      .map((entry) => String(entry.args?.card));
    expect(removedCards).not.toContain("IE-A061");
  }
});

test("deck, discard and removed order cannot be reconstructed from any view", () => {
  const G = fresh();
  expect(G.deck.length).toBeGreaterThan(0);
  G.discard = ["IE-A017", "IE-A018"];
  G.removed = ["IE-A019", "IE-A020"];

  const reordered = JSON.parse(JSON.stringify(G)) as ImperialElegyState;
  reordered.deck = [...G.deck].reverse();
  reordered.discard = [...G.discard].reverse();
  reordered.removed = [...G.removed].reverse();

  for (const playerID of [...SEATS, null]) {
    const view = asView(G, playerID);
    expect(view.deck).toEqual([]);
    expect(view.discard).toEqual([]);
    expect(view.removed).toEqual([]);
    expect(view.deckCount).toBe(G.deck.length);
    expect(view.discardCount).toBe(G.discard.length);
    expect(view.removedCount).toBe(G.removed.length);
  }

  // Two states that differ only in the hidden ordering produce identical views.
  expect(asView(G, "0")).toEqual(asView(reordered, "0"));
  expect(asView(G, null)).toEqual(asView(reordered, null));
});

test("reconnecting the GE client preserves its private hand and keeps other views blind", async () => {
  // Pin the seed: without one, boardgame.io derives it from the clock, so each
  // run deals a different opening hand. `discardForStability` picks a random
  // non-mandatory card and returns INVALID_MOVE when the hand has none — a real
  // deal this test hit about once in 40 runs, which read as a move that never
  // landed. This seed gives GE three eligible cards, so the move always lands.
  const seededGame = {...ImperialElegyGameDef, seed: "ie-private-info"};
  const ge = Client({
    game: seededGame,
    numPlayers: 6,
    multiplayer: Local(),
    playerID: "0",
    debug: false,
  });
  const observer = Client({
    game: seededGame,
    numPlayers: 6,
    multiplayer: Local(),
    playerID: "1",
    debug: false,
  });

  ge.start();
  observer.start();
  for (let tick = 0; tick < 500 && (!ge.getState()?.G || !observer.getState()?.G); tick += 1) {
    await new Promise(resolve => setImmediate(resolve));
  }

  const initial = ge.getState()!.G as PrivateView;
  expect(initial.phase).toBe("prep");
  const handBefore = [...initial.powers.GE.hand];
  expect(handBefore.length).toBeGreaterThan(0);
  expect(initial.pending).toBeNull();

  // Reaching the action phase needs moves from all six seats, so this uses a
  // prep-phase private action; pending-decision redaction is covered above.
  // A prep-phase private action: discard a card from the GE hand for stability.
  const stateBefore = handBefore.length;
  expect(stateBefore).toBeGreaterThan(0);

  // The discard is random, so wait for the master to apply the move (a new
  const beforeDiscard = stateIdOf(ge);
  ge.moves.discardForStability();
  await settled(ge, beforeDiscard);
  const discardLog = await eventually(
    () => (ge.getState()!.G as PrivateView).log.find((entry) => entry.key === "prepStabilityDiscard"),
    "the GE client's prepStabilityDiscard log entry",
  );
  await eventually(
    () => observer.getState()!.G.log.some((entry) => entry.id === discardLog.id),
    "the observer's copy of the same log entry",
  );

  const afterAction = ge.getState()!.G as PrivateView;
  expect(afterAction.powers.GE.hand.length).toBe(stateBefore - 1);
  expect(afterAction.pending).toBeNull();

  const observerAfter = observer.getState()!.G as PrivateView;
  expect(observerAfter.powers.GE.hand).toEqual([]);
  expect(observerAfter.handCounts.GE).toBe(afterAction.powers.GE.hand.length);
  expect(observerAfter.pending).toBeNull();

  const discarded = handBefore.find((id) => !afterAction.powers.GE.hand.includes(id))!;
  expect(discarded).toBeDefined();
  expect(discardLog.args?.card).toBe(discarded);
  expect(observerAfter.log.find((entry) => entry.id === discardLog.id)!.args?.card).toBe("hidden");

  ge.stop();
  ge.start();
  // A restart re-syncs from scratch: wait until the client has a state again.
  for (let tick = 0; tick < 500 && !ge.getState()?.G; tick += 1) {
    await new Promise(resolve => setImmediate(resolve));
  }

  const reconnected = ge.getState()!.G as PrivateView;
  expect(reconnected.powers.GE.hand).toEqual(afterAction.powers.GE.hand);
  expect(reconnected.powers.GE.hand).not.toContain(discarded);
  expect(reconnected.pending).toBeNull();

  const observerAgain = observer.getState()!.G as PrivateView;
  expect(observerAgain.powers.GE.hand).toEqual([]);
  expect(observerAgain.handCounts.GE).toBe(reconnected.powers.GE.hand.length);
  expect(observerAgain.pending).toBeNull();

  ge.stop();
  observer.stop();
// Two `Local()` clients, a shared master, a discard that round-trips through both
// views and a stop/restart. Both waits poll event-loop turns and none reads a
// clock; this bound only relaxes Jest's own timeout for a loaded runner.
}, 20_000);
