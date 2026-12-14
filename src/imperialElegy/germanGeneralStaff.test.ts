/**
 * H-GE-2 German General Staff: +1 stability and any response/combat card from
 * the discard (unplayable this impulse), OR +1 stability and two elite corps.
 */
import type {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import type {ImperialElegyState, Power} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {ALL_CARDS} from "./engine/deck";
import {placeUnit} from "./engine/effects";
import {playCard, resolvePending} from "./moves";

const makeCtx = (playerID = "0"): Ctx => ({
  playerID,
  random: {Die: () => 3},
  events: {setPhase: () => undefined, setActivePlayers: () => undefined, endGame: () => undefined, endTurn: () => undefined},
  turn: 3,
  phase: "action",
} as unknown as Ctx);

const seat = (power: Power): string => String(POWERS.indexOf(power));

const begin = (): ImperialElegyState => {
  const G = setupImperialElegy(makeCtx());
  G.phase = "action";
  G.activePower = "GE";
  G.cpRemaining = 0;
  G.pending = null;
  G.battle = null;
  G.war = null;
  G.powers.GE.flags.homeChosen = true;
  G.powers.GE.hand = ["IE-H-GE-2"];
  return G;
};

const options = (G: ImperialElegyState): string[] => G.pending?.options.map((o) => o.id) ?? [];

describe("H-GE-2 German General Staff", () => {
  test("offers the printed OR instead of taking the first discard card", () => {
    const G = begin();
    const response = ALL_CARDS.find((c) => c.type === "response")!;
    G.discard.push(response.id);
    const ctx = makeCtx(seat("GE"));

    playCard(G, ctx, "IE-H-GE-2", "event");
    expect(G.pending?.kind).toBe("eventChoice");
    expect(options(G)).toEqual(expect.arrayContaining(["card", "ec"]));
    expect(G.powers.GE.hand).not.toContain(response.id);
    expect(G.powers.GE.stability).toBe(4);
  });

  test("the card option lets the player pick which discard card to take", () => {
    const G = begin();
    const a = ALL_CARDS.find((c) => c.type === "response")!;
    const b = ALL_CARDS.find((c) => c.type === "combat")!;
    G.discard.push(a.id, b.id);
    const ctx = makeCtx(seat("GE"));

    playCard(G, ctx, "IE-H-GE-2", "event");
    expect(resolvePending(G, ctx, "card")).toBeUndefined();
    expect(G.pending?.kind).toBe("eventChoice");
    expect(options(G)).toEqual(expect.arrayContaining([a.id, b.id]));
    expect(resolvePending(G, ctx, b.id)).toBeUndefined();

    expect(G.powers.GE.hand).toContain(b.id);
    expect(G.discard).not.toContain(b.id);
    expect(G.powers.GE.stability).toBe(4);
  });

  test("the retrieved card is locked for the rest of the impulse, and no longer afterwards", () => {
    const G = begin();
    const b = ALL_CARDS.find((c) => c.type === "response" && c.id !== "IE-A105")!;
    G.discard.push(b.id);
    const ctx = makeCtx(seat("GE"));

    playCard(G, ctx, "IE-H-GE-2", "event");
    // Keep the impulse open so the lock is observable after the decision closes.
    G.powers.GE.flags.auxArmesFreePlay = "IE-A046";
    expect(resolvePending(G, ctx, "card")).toBeUndefined();
    expect(resolvePending(G, ctx, b.id)).toBeUndefined();
    expect(G.pending).toBeNull();
    expect(G.activePower).toBe("GE");
    expect(String(G.powers.GE.flags.cannotPlayThisImpulse ?? "").split(",")).toContain(b.id);

    // Remove the ordinary one-card-per-impulse blocker so only the lock refuses the play.
    delete G.powers.GE.flags.actionCpSpentThisImpulse;
    delete G.powers.GE.flags.auxArmesFreePlay;
    expect(playCard(G, ctx, b.id, "cp")).toBe(INVALID_MOVE);
    expect(G.powers.GE.hand).toContain(b.id);

    delete G.powers.GE.flags.cannotPlayThisImpulse;
    expect(playCard(G, ctx, b.id, "cp")).toBeUndefined();
    expect(G.cpRemaining).toBe(b.cp);
  });

  test("the EC option places two elite corps with an army", () => {
    const G = begin();
    G.spaces.berlin.control = "GE";
    placeUnit(G, "GE", "army", "berlin", 2);
    const before = Object.values(G.units).filter((u) => u.owner === "GE" && u.kind === "eliteCorps" && u.space === "berlin").length;
    const response = ALL_CARDS.find((c) => c.type === "response")!;
    G.discard.push(response.id);
    const ctx = makeCtx(seat("GE"));

    playCard(G, ctx, "IE-H-GE-2", "event");
    expect(resolvePending(G, ctx, "ec")).toBeUndefined();
    expect(Object.values(G.units).filter((u) => u.owner === "GE" && u.kind === "eliteCorps" && u.space === "berlin")).toHaveLength(before + 2);
    expect(G.powers.GE.stability).toBe(4);
  });
});
