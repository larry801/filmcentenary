/**
 * A79 Loose Grip: "Take control of the two spaces in Libya (Tripoli and Benghazi)
 * if they are Ottoman controlled. Take control of Tunisia if it is Ottoman
 * controlled. Remove from the game if Tunisia and Libya are no longer Ottoman
 * controlled." The event applies every still-Ottoman named space
 * deterministically (it is not a choice) and removes itself once nothing is left.
 */
import type {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import type {ImperialElegyState, Power} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {playCard, resolvePending} from "./moves";
import {eventPlayability} from "./engine/playability";

const makeCtx = (playerID: string | null = "0"): Ctx =>
  ({
    playerID,
    random: {Die: (n: number) => Math.min(n, 3)},
    events: {
      setPhase: () => undefined,
      setActivePlayers: () => undefined,
      endGame: () => undefined,
      endTurn: () => undefined,
    },
    turn: 1,
    phase: "action",
  }) as unknown as Ctx;

const seat = (power: Power): string => String(POWERS.indexOf(power));
const fresh = (): ImperialElegyState => setupImperialElegy(makeCtx());

const clearHands = (G: ImperialElegyState): void => {
  for (const power of POWERS) G.powers[power].hand = [];
};

const playLooseGrip = (G: ImperialElegyState, power: Power): Ctx => {
  G.phase = "action";
  G.activePower = power;
  G.cpRemaining = 0;
  clearHands(G);
  G.powers[power].hand = ["IE-A079"];
  const ctx = makeCtx(seat(power));
  expect(playCard(G, ctx, "IE-A079", "event")).toBeUndefined();
  return ctx;
};

const NAMED = ["tripoli", "benghazi", "tunisia"] as const;

const resolveGrip = (G: ImperialElegyState, ctx: Ctx, choice: "0" | "1"): void => {
  expect(G.pending?.kind).toBe("eventChoice");
  expect(resolvePending(G, ctx, `opt${choice}`)).toBeUndefined();
  expect(G.pending).toBeNull();
};

describe("A79 Loose Grip offers one of the two printed event options", () => {
  test("choosing Libya takes Tripoli and Benghazi, never Tunisia", () => {
    const G = fresh();
    G.powers.GE.unified = true;
    for (const id of NAMED) G.spaces[id].control = "OT";

    const ctx = playLooseGrip(G, "GE");
    resolveGrip(G, ctx, "0");

    expect(G.spaces.tripoli.control).toBe("GE");
    expect(G.spaces.benghazi.control).toBe("GE");
    expect(G.spaces.tunisia.control).toBe("OT");
    const entries = G.log.filter((entry) => entry.key === "looseGrip");
    expect(entries.map((entry) => entry.args?.space)).toEqual(["tripoli", "benghazi"]);
    expect(G.discard).toContain("IE-A079");
    expect(G.removed).not.toContain("IE-A079");
  });

  test("choosing Tunisia takes only Tunisia", () => {
    const G = fresh();
    G.powers.GE.unified = true;
    for (const id of NAMED) G.spaces[id].control = "OT";

    const ctx = playLooseGrip(G, "GE");
    resolveGrip(G, ctx, "1");

    expect(G.spaces.tunisia.control).toBe("GE");
    expect(G.spaces.tripoli.control).toBe("OT");
    expect(G.spaces.benghazi.control).toBe("OT");
    const entries = G.log.filter((entry) => entry.key === "looseGrip");
    expect(entries.map((entry) => entry.args?.space)).toEqual(["tunisia"]);
  });

  test("Libya only takes its still-Ottoman spaces", () => {
    const G = fresh();
    G.powers.GE.unified = true;
    G.spaces.tripoli.control = "OT";
    G.spaces.benghazi.control = "FR";
    G.spaces.tunisia.control = "OT";

    const ctx = playLooseGrip(G, "GE");
    resolveGrip(G, ctx, "0");

    expect(G.spaces.tripoli.control).toBe("GE");
    // 3.4.4: the Tripoli holder always controls Benghazi.
    expect(G.spaces.benghazi.control).toBe("GE");
    expect(G.spaces.tunisia.control).toBe("OT");
    const entries = G.log.filter((entry) => entry.key === "looseGrip");
    expect(entries.map((entry) => entry.args?.space)).toEqual(["tripoli"]);
  });

  test("a UK play takes the chosen spaces for the UK", () => {
    const G = fresh();
    for (const id of NAMED) G.spaces[id].control = "OT";

    const ctx = playLooseGrip(G, "UK");
    resolveGrip(G, ctx, "1");

    expect(G.spaces.tunisia.control).toBe("UK");
    expect(G.spaces.tripoli.control).toBe("OT");
  });

  test("nothing Ottoman left removes the card from the game", () => {
    const G = fresh();
    for (const id of NAMED) G.spaces[id].control = "FR";

    const ctx = playLooseGrip(G, "UK");
    resolveGrip(G, ctx, "0");

    expect(G.removed).toContain("IE-A079");
    expect(G.discard).not.toContain("IE-A079");
    for (const id of NAMED) expect(G.spaces[id].control).toBe("FR");
    expect(G.log.some((entry) => entry.key === "looseGripRemoved")).toBe(true);
  });

  test("Tunisia alone can be taken on its option; the card goes to the discard", () => {
    const G = fresh();
    G.spaces.tripoli.control = "FR";
    G.spaces.benghazi.control = "FR";
    G.spaces.tunisia.control = "OT";

    const ctx = playLooseGrip(G, "UK");
    resolveGrip(G, ctx, "1");

    expect(G.spaces.tunisia.control).toBe("UK");
    expect(G.removed).not.toContain("IE-A079");
    expect(G.discard).toContain("IE-A079");
  });

  test("Libya alone can be taken on its option; Tunisia stays French", () => {
    const G = fresh();
    G.spaces.tripoli.control = "OT";
    G.spaces.benghazi.control = "OT";
    G.spaces.tunisia.control = "FR";

    const ctx = playLooseGrip(G, "UK");
    resolveGrip(G, ctx, "0");

    expect(G.spaces.tripoli.control).toBe("UK");
    expect(G.spaces.benghazi.control).toBe("UK");
    expect(G.spaces.tunisia.control).toBe("FR");
    expect(G.removed).not.toContain("IE-A079");
    expect(G.discard).toContain("IE-A079");
  });
});

describe("A79 printed power list", () => {
  test("the Ottomans cannot play it", () => {
    const G = fresh();
    G.phase = "action";
    G.activePower = "OT";
    G.cpRemaining = 0;
    clearHands(G);
    G.powers.OT.hand = ["IE-A079"];
    const before = JSON.stringify(G);

    expect(eventPlayability(G, "OT", "IE-A079")).toEqual({ok: false, reason: "power-list"});
    expect(playCard(G, makeCtx(seat("OT")), "IE-A079", "event")).toBe(INVALID_MOVE);
    expect(G.spaces.tripoli.control).toBe("OT");
    expect(JSON.stringify(G)).not.toBe(before); // the rejection is logged
  });

  test("Germany needs unification", () => {
    const G = fresh();
    G.powers.GE.unified = false;
    G.phase = "action";
    G.activePower = "GE";
    G.cpRemaining = 0;
    clearHands(G);
    G.powers.GE.hand = ["IE-A079"];

    expect(eventPlayability(G, "GE", "IE-A079")).toEqual({ok: false, reason: "germany-unified"});
    expect(playCard(G, makeCtx(seat("GE")), "IE-A079", "event")).toBe(INVALID_MOVE);
    expect(G.spaces.tripoli.control).toBe("OT");

    G.powers.GE.unified = true;
    expect(eventPlayability(G, "GE", "IE-A079")).toEqual({ok: true});
  });
});
