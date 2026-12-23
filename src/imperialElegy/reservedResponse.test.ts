/**
 * 9.1.3 — reserved responses: a holder commits a response card privately to its
 * printed window, and the engine settles it at the impulse boundary instead of
 * making the seat race the acting player's first click.
 *
 * These cases pin the engine path (no transport): the reserve/cancel gate, the
 * fire points at `finishImpulse` and the handover of the action impulse, the
 * "card left the hand" cleanup, the 4.3 seat order, a decision blocking the
 * drain and resuming after `resolvePending`, A54's Young Turks gate, and the
 * privacy of the flag.
 */
import type {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import type {ImperialElegyState, Power} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {placeUnit} from "./engine/effects";
import {
  cancelReservedResponse,
  pass,
  reserveResponse,
  resolvePending,
} from "./moves";
import {discardCard} from "./engine/deck";
import {createWarState} from "./engine/limitedWar";
import {startWarManeuver} from "./moves";
import {reservedResponseList} from "./engine/reservedResponse";
import {redactForView} from "./engine/privacy";

const makeCtx = (playerID: string | null = "0"): Ctx =>
  ({
    playerID,
    random: {Die: () => 3, Number: () => 0.5, Shuffle: (a: unknown[]) => a},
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
const ctxFor = (power: Power): Ctx => ({...makeCtx(seat(power))} as Ctx);

const fresh = (): ImperialElegyState => {
  const G = setupImperialElegy(makeCtx());
  for (const power of POWERS) G.powers[power].hand = [];
  G.phase = "action";
  G.activePower = "GE";
  G.cpRemaining = 0;
  delete G.powers.GE.flags.actionCpSpentThisImpulse;
  return G;
};

/** Every non-OT seat holds a card it can pass with, so the impulse rotates past them. */
const givePassCards = (G: ImperialElegyState): void => {
  for (const power of POWERS) if (power !== "OT") G.powers[power].hand = ["IE-A018"];
};

/** Rotate the action impulse from its current holder on to OT by passing each seat's impulse in turn. */
const handImpulseToOttomans = (G: ImperialElegyState): void => {
  for (let guard = 0; G.activePower !== "OT" && guard < POWERS.length * 2; guard += 1) {
    const power = G.activePower;
    expect(pass(G, ctxFor(power))).toBeUndefined();
  }
  expect(G.activePower).toBe("OT");
};

describe("reserveResponse gate", () => {
  test("only the seat in its own action impulse may reserve", () => {
    const G = fresh();
    givePassCards(G);
    G.powers.UK.hand = ["IE-A054"];
    // UK does not hold the impulse yet.
    expect(reserveResponse(G, ctxFor("UK"), "IE-A054")).toBe(INVALID_MOVE);
    G.activePower = "UK";
    expect(reserveResponse(G, ctxFor("UK"), "IE-A054")).toBeUndefined();
    expect(reservedResponseList(G.powers.UK.flags)).toEqual(["IE-A054"]);
  });

  test("the gate does not apply the printed window, so A54 reserves during the UK's own impulse", () => {
    const G = fresh();
    G.powers.UK.hand = ["IE-A054"];
    G.activePower = "UK";
    // `responseCardEligibility` refuses A54 for the UK now (the window is Ottoman);
    // reserving it is exactly the point.
    expect(reserveResponse(G, ctxFor("UK"), "IE-A054")).toBeUndefined();
  });

  test("a battle-window card, a combat card, A65 and A67 are not reservable", () => {
    const G = fresh();
    G.activePower = "UK";
    for (const id of ["IE-A043", "IE-A058", "IE-A065", "IE-A067"]) {
      G.powers.UK.hand = [id];
      expect(reserveResponse(G, ctxFor("UK"), id)).toBe(INVALID_MOVE);
    }
  });

  test("A064 (alliance step, no fire point) is not reservable; A023 is", () => {
    const G = fresh();
    G.activePower = "UK";
    G.powers.UK.hand = ["IE-A064"];
    expect(reserveResponse(G, ctxFor("UK"), "IE-A064")).toBe(INVALID_MOVE);
    G.powers.UK.hand = ["IE-A023"];
    expect(reserveResponse(G, ctxFor("UK"), "IE-A023")).toBeUndefined();
  });

  test("a reserved card cannot be reserved twice, and cancel clears it", () => {
    const G = fresh();
    G.activePower = "UK";
    G.powers.UK.hand = ["IE-A054"];
    expect(reserveResponse(G, ctxFor("UK"), "IE-A054")).toBeUndefined();
    expect(reserveResponse(G, ctxFor("UK"), "IE-A054")).toBe(INVALID_MOVE);
    expect(cancelReservedResponse(G, ctxFor("UK"), "IE-A054")).toBeUndefined();
    expect(reservedResponseList(G.powers.UK.flags)).toEqual([]);
  });
});

describe("firing at the impulse boundary", () => {
  test("UK reserves A54, OT's impulse opens, and it settles with no click", () => {
    const G = fresh();
    givePassCards(G);
    // OT must keep a card to open its impulse with; spare draws stay in the deck for A54.
    G.powers.OT.hand = ["IE-A023"];
    G.powers.UK.hand = ["IE-A054"];
    G.deck = ["IE-A099", "IE-A099"];
    // Pass GE so UK holds the impulse, then reserve inside it.
    expect(pass(G, ctxFor("GE"))).toBeUndefined();
    expect(G.activePower).toBe("UK");
    expect(reserveResponse(G, ctxFor("UK"), "IE-A054")).toBeUndefined();

    handImpulseToOttomans(G);

    // A54 resolved at the window: it left the UK hand and drew its printed card.
    expect(G.powers.UK.hand).toEqual(["IE-A099"]);
    expect(reservedResponseList(G.powers.UK.flags)).toEqual([]);
    // A response does not end the OT impulse, and OT's CP are untouched.
    expect(G.activePower).toBe("OT");
    expect(G.powers.OT.flags.actionCpSpentThisImpulse).not.toBe(true);
    // The printed "flip two Ottoman armies" ran (A54 is autonomous with ≤2 full armies).
    expect(G.log.some((entry) => entry.key === "responsePlayed" && entry.args?.card === "IE-A054")).toBe(true);
  });

  test("an unreserved card does not fire", () => {
    const G = fresh();
    givePassCards(G);
    G.powers.OT.hand = ["IE-A023"];
    G.powers.UK.hand = ["IE-A054"];
    handImpulseToOttomans(G);
    expect(G.powers.UK.hand).toEqual(["IE-A054"]);
  });

  test("a card that leaves the hand by discard drops its reservation", () => {
    const G = fresh();
    G.powers.UK.hand = ["IE-A054", "IE-A018"];
    G.activePower = "UK";
    expect(reserveResponse(G, ctxFor("UK"), "IE-A054")).toBeUndefined();
    // A reserved response leaves its printed window when the card leaves the hand.
    discardCard(G, "UK", "IE-A054");
    expect(reservedResponseList(G.powers.UK.flags)).toEqual([]);
  });

  test("a card already off the hand does not fire (silent, not an error)", () => {
    const G = fresh();
    givePassCards(G);
    G.powers.UK.hand = [];
    G.powers.UK.flags.reservedResponses = "IE-A054";
    G.powers.OT.hand = ["IE-A023"];
    handImpulseToOttomans(G);
    // The stale reservation cannot fire; it stays only until the next discard sweep.
    expect(G.powers.UK.hand).toEqual([]);
  });
});

describe("seat order and decisions", () => {
  test("two holders both reserving A54 settle in seat order", () => {
    const G = fresh();
    G.powers.UK.hand = ["IE-A054"];
    G.powers.FR.hand = ["IE-A054"];
    // Reserve each in its own impulse would be two impulses; set the flags directly
    // (the reserve gate is pinned above) and let the OT handover fire both.
    G.powers.UK.flags.reservedResponses = "IE-A054";
    G.powers.FR.flags.reservedResponses = "IE-A054";
    for (const power of POWERS) if (power !== "OT" && power !== "UK" && power !== "FR") G.powers[power].hand = ["IE-A018"];
    G.powers.OT.hand = ["IE-A023"];
    G.activePower = "RU";
    expect(pass(G, ctxFor("RU"))).toBeUndefined();
    expect(G.activePower).toBe("OT");
    // UK (seat 1) fired before FR (seat 2): the first responsePlayed with A54 is UK's.
    const a54 = G.log.filter((entry) => entry.key === "responsePlayed" && entry.args?.card === "IE-A054");
    expect(a54.map((entry) => entry.power)).toEqual(["UK", "FR"]);
  });

  test("A54 does not fire when The Young Turks has been played", () => {
    const G = fresh();
    givePassCards(G);
    G.persistent.youngTurks = true;
    G.powers.UK.hand = ["IE-A054"];
    G.powers.UK.flags.reservedResponses = "IE-A054";
    G.powers.OT.hand = ["IE-A023"];
    handImpulseToOttomans(G);
    // The gate refuses it at fire time, so the card stays in hand.
    expect(G.powers.UK.hand).toContain("IE-A054");
  });

  test("a decision opened by the auto-fired card holds the drain until resolvePending", () => {
    const G = fresh();
    // Three or more full-strength OT armies open A54's "choose which to flip" decision.
    placeUnit(G, "OT", "army", "istanbul", 2);
    placeUnit(G, "OT", "army", "ankara", 2);
    placeUnit(G, "OT", "army", "izmir", 2);
    givePassCards(G);
    G.powers.UK.hand = ["IE-A054"];
    G.powers.UK.flags.reservedResponses = "IE-A054";
    G.powers.OT.hand = ["IE-A023"];
    handImpulseToOttomans(G);
    expect(G.pending).not.toBeNull();
    expect(G.pending?.power).toBe("OT");
    // Resolving the flip closes the decision; the drain runs out cleanly.
    const optionId = G.pending!.options[0].id;
    expect(resolvePending(G, ctxFor("OT"), optionId)).toBeUndefined();
  });
});

describe("the wartime maneuver path", () => {
  test("A023 reserved during the action phase fires when the war's maneuver step opens", () => {
    const G = fresh();
    // GE holds the action impulse and reserves A023 for the forthcoming war.
    givePassCards(G);
    G.powers.GE.hand = ["IE-A023", "IE-A018"];
    expect(reserveResponse(G, ctxFor("GE"), "IE-A023")).toBeUndefined();
    expect(reservedResponseList(G.powers.GE.flags)).toEqual(["IE-A023"]);

    // GE declares on AU; the war opens in its alliance step.
    G.powers.AU.industry = 1;
    G.powers.GE.industry = 1;
    G.phase = "wartime";
    G.activePower = "GE";
    G.pending = null;
    G.war = createWarState(G, "GE", "AU", "conquest", ["bohemia"], 2);
    G.war.status = "alliance";
    G.war.defenderSetupDone = true;
    G.deck = ["IE-A099"];

    expect(startWarManeuver(G, ctxFor("GE"))).toBeUndefined();
    expect(G.war?.status).toBe("maneuver");
    // The reservation fired before the maneuver impulse: A023 left the hand and
    // stamped the war-long land DRM on GE.
    expect(G.powers.GE.hand).not.toContain("IE-A023");
    expect(G.powers.GE.flags.warLandDrm).toBe(true);
    expect(G.log.some((entry) => entry.key === "responsePlayed" && entry.args?.card === "IE-A023")).toBe(true);
  });
});

describe("privacy", () => {
  test("reservedResponses is private bookkeeping, never an opponent's view", () => {
    const G = fresh();
    G.powers.UK.flags.reservedResponses = "IE-A054";
    const ukView = redactForView(G, seat("UK"), undefined);
    expect((ukView.powers.UK.flags as Record<string, unknown>).reservedResponses).toBe("IE-A054");
    const frView = redactForView(G, seat("FR"), undefined);
    expect((frView.powers.UK.flags as Record<string, unknown>).reservedResponses).toBeUndefined();
    // The reservation's own log line is not shown to another seat at all.
    const G2 = fresh();
    G2.powers.UK.hand = ["IE-A054"];
    G2.activePower = "UK";
    reserveResponse(G2, ctxFor("UK"), "IE-A054");
    const frLog = redactForView(G2, seat("FR"), undefined).log;
    expect(frLog.some((entry) => entry.key === "reservedResponse")).toBe(false);
    const ukLog = redactForView(G2, seat("UK"), undefined).log;
    expect(ukLog.some((entry) => entry.key === "reservedResponse")).toBe(true);
  });
});
