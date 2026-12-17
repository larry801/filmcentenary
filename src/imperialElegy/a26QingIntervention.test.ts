/**
 * A026 Chinese Intervention deadline (card 26 / 13.4.4 errata): at the top of
 * 20.12 a surviving Qing army and the intervention's control marker are removed
 * and the controller loses 1 stability or takes a -1 card marker. Pins the
 * pending choice, the decline/nobody-answers stability default and no penalty
 * once the Qing army is gone.
 */

import type {Ctx} from "boardgame.io";
import {ImperialElegyState, Power, POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {placeNonPlayerCounter, placeUnit, removeUnit} from "./engine/effects";
import {beginEndPhase, declinePending, playCard, resolveEnd, resolvePending} from "./moves";
import {checkAll} from "./testing/invariants";

const makeCtx = (playerID: string | null = "0"): Ctx =>
  ({
    playerID,
    random: {Die: () => 3},
    events: {
      setPhase: () => undefined,
      setActivePlayers: () => undefined,
      endGame: () => undefined,
      endTurn: () => undefined,
    },
    turn: 1,
    phase: "end",
  } as unknown as Ctx);

const seat = (power: Power): string => String(POWERS.indexOf(power));

const fresh = (): ImperialElegyState => setupImperialElegy(makeCtx());

/** Card 26's aftermath: the reduced Qing army, the control marker, the flag. */
const stageIntervention = (G: ImperialElegyState, owner: Power): void => {
  G.spaces.shanghai.rebellion = {minor: "Qing", step: 0, rebels: []};
  const rebel = placeNonPlayerCounter(G, "REBEL:Qing", "rebelArmy", "shanghai", 1);
  if (!rebel) throw new Error("the REBEL pool is exhausted");
  G.spaces.shanghai.rebellion!.rebels.push(rebel.id);
  G.spaces.shanghai.control = owner;
  G.flags["qingIntervention_shanghai"] = G.turn;
};

/** Answer every earlier 20.x decision with its printed default. */
const answerDefaults = (G: ImperialElegyState, kind: string): void => {
  for (let index = 0; index < 50 && G.pending && G.pending.kind !== kind; index += 1) {
    expect(declinePending(G, makeCtx(seat(G.pending.power)))).toBeUndefined();
  }
};

test("20.12: a surviving Qing army suspends the end phase on the owner's choice", () => {
  const G = fresh();
  stageIntervention(G, "RU");
  const stabilityBefore = G.powers.RU.stability;
  const markersBefore = G.powers.RU.cardMarkers;

  beginEndPhase(G, makeCtx(seat("RU")));
  answerDefaults(G, "qingPenalty");
  expect(G.pending?.kind).toBe("qingPenalty");
  expect(G.pending?.power).toBe("RU");
  expect(G.pending?.options.map((option) => option.id)).toEqual(["stability", "cardMarker"]);

  expect(G.spaces.shanghai.control).toBeNull();
  expect(G.spaces.shanghai.rebellion).toBeNull();
  expect(
    Object.values(G.units).some((unit) => unit.space === "shanghai" && unit.owner === "REBEL:Qing"),
  ).toBe(false);
  expect(
    G.log.some(
      (entry) =>
        entry.key === "qingInterventionExpired" &&
        entry.power === "RU" &&
        entry.args?.space === "shanghai",
    ),
  ).toBe(true);
  expect(G.turn).toBe(1);

  resolvePending(G, makeCtx(seat("RU")), "cardMarker");
  expect(G.pending).toBeNull();
  expect(G.powers.RU.cardMarkers).toBe(markersBefore - 1);
  expect(G.powers.RU.stability).toBe(stabilityBefore);
  expect(G.turn).toBe(2);
});

test("20.12: declining the choice takes the printed stability loss", () => {
  const G = fresh();
  stageIntervention(G, "RU");
  const stabilityBefore = G.powers.RU.stability;

  beginEndPhase(G, makeCtx(seat("RU")));
  answerDefaults(G, "qingPenalty");
  expect(G.pending?.kind).toBe("qingPenalty");
  declinePending(G, makeCtx(seat("RU")));

  expect(G.pending).toBeNull();
  expect(G.powers.RU.stability).toBe(stabilityBefore - 1);
  expect(G.turn).toBe(2);
});

test("20.12: the printed stability default applies when nobody answers", () => {
  const G = fresh();
  stageIntervention(G, "RU");
  const stabilityBefore = G.powers.RU.stability;
  const trace: string[] = [];

  resolveEnd(G, makeCtx(), trace);

  expect(G.pending).toBeNull();
  expect(G.powers.RU.stability).toBe(stabilityBefore - 1);
  expect(G.turn).toBe(2);
  expect(trace[trace.length - 1]).toBe("advanceTurn");
  expect(G.log.some((entry) => entry.key === "qingInterventionExpired")).toBe(true);
});

test("20.12: eliminating the Qing army before the deadline avoids the penalty", () => {
  const G = fresh();
  stageIntervention(G, "RU");
  const stabilityBefore = G.powers.RU.stability;
  const markersBefore = G.powers.RU.cardMarkers;
  for (const id of G.spaces.shanghai.rebellion!.rebels) removeUnit(G, id);
  G.spaces.shanghai.rebellion = null;

  resolveEnd(G, makeCtx());

  expect(G.pending).toBeNull();
  expect(G.flags["qingIntervention_shanghai"]).toBeUndefined();
  expect(G.spaces.shanghai.control).toBe("RU");
  expect(G.powers.RU.stability).toBe(stabilityBefore);
  expect(G.powers.RU.cardMarkers).toBe(markersBefore);
  expect(G.log.some((entry) => entry.key === "qingInterventionExpired")).toBe(false);
});

/** Play A026 as GE's event and take the offered space, in the action phase. */
const playIntervention = (G: ImperialElegyState, space: string): void => {
  G.phase = "action";
  G.activePower = "GE";
  if (!G.powers.GE.hand.includes("IE-A026")) G.powers.GE.hand.push("IE-A026");
  const ctx = makeCtx(seat("GE"));
  expect(playCard(G, ctx, "IE-A026", "event")).toBeUndefined();
  expect(G.pending?.kind).toBe("eventTargetSpace");
  expect(resolvePending(G, ctx, space)).toBeUndefined();
};

/** The Boxers as A094 leaves them: a reduced counter plus its own record. */
const stageBoxers = (G: ImperialElegyState, space: "shanghai"): void => {
  const boxer = placeNonPlayerCounter(G, "REBEL:Boxer", "rebelArmy", space, 1);
  if (!boxer) throw new Error("the Boxer pool is exhausted");
  G.spaces[space].rebellion = {minor: "Boxer", step: 0, rebels: [boxer.id], noWoi: true};
};

test("A026 merges into an existing rebel record instead of replacing it", () => {
  const G = fresh();
  G.spaces.shanghai.control = "RU";
  stageBoxers(G, "shanghai");

  playIntervention(G, "shanghai");

  // One record, both armies: the Boxer is not orphaned, and the Qing army is
  // not written over the Boxers' entry.
  expect(G.spaces.shanghai.rebellion?.minor).toBe("Boxer");
  expect(G.spaces.shanghai.rebellion?.rebels).toHaveLength(2);
  expect(
    Object.values(G.units).filter((unit) => unit.space === "shanghai" && unit.kind === "rebelArmy"),
  ).toHaveLength(2);
  expect(G.flags["qingIntervention_shanghai"]).toBe(G.turn);
  const violations = checkAll(G, {level: "cheap"}).filter(
    (violation) => violation.code === "B30" || violation.code === "B31",
  );
  expect(violations).toEqual([]);
});

test("20.12: the deadline removes only the Qing army and keeps the Boxers", () => {
  const G = fresh();
  G.spaces.shanghai.control = "RU";
  stageBoxers(G, "shanghai");
  playIntervention(G, "shanghai");
  const stabilityBefore = G.powers.RU.stability;

  beginEndPhase(G, makeCtx(seat("RU")));
  answerDefaults(G, "qingPenalty");

  // The card's own army and the control marker go; the Boxer and its record stay.
  expect(G.pending?.kind).toBe("qingPenalty");
  expect(G.spaces.shanghai.control).toBeNull();
  expect(
    G.spaces.shanghai.units.map((id) => G.units[id]).filter((unit) => unit.kind === "rebelArmy"),
  ).toHaveLength(1);
  expect(G.spaces.shanghai.rebellion?.minor).toBe("Boxer");
  expect(G.spaces.shanghai.rebellion?.rebels).toHaveLength(1);
  expect(
    G.log.some((entry) => entry.key === "qingInterventionExpired" && entry.power === "RU"),
  ).toBe(true);
  expect(checkAll(G, {level: "cheap"}).filter((v) => v.code === "B30" || v.code === "B31")).toEqual([]);

  declinePending(G, makeCtx(seat("RU")));
  expect(G.powers.RU.stability).toBe(stabilityBefore - 1);
  expect(G.turn).toBe(2);
});

test("20.12: an eliminated Qing army with the Boxers still there costs nothing", () => {
  const G = fresh();
  G.spaces.shanghai.control = "RU";
  stageBoxers(G, "shanghai");
  playIntervention(G, "shanghai");
  const stabilityBefore = G.powers.RU.stability;
  const markersBefore = G.powers.RU.cardMarkers;
  for (const unit of Object.values(G.units)) {
    if (unit.owner === "REBEL:Qing") removeUnit(G, unit.id);
  }

  resolveEnd(G, makeCtx());

  expect(G.pending).toBeNull();
  expect(G.flags["qingIntervention_shanghai"]).toBeUndefined();
  expect(G.spaces.shanghai.control).toBe("RU");
  expect(G.spaces.shanghai.rebellion?.minor).toBe("Boxer");
  expect(G.spaces.shanghai.rebellion?.rebels).toHaveLength(1);
  expect(G.powers.RU.stability).toBe(stabilityBefore);
  expect(G.powers.RU.cardMarkers).toBe(markersBefore);
  expect(G.log.some((entry) => entry.key === "qingInterventionExpired")).toBe(false);
});

test("the Qing army counter pool is separate from the shared Qing China army", () => {
  // 13.4.4 may already hold Qing China's one printed army; the intervention
  // draws its own `REBEL:Qing` counter, which is not on that chart row.
  const G = fresh();
  placeUnit(G, "Qing China", "minorArmy", "manchuria", 2);
  const qing = placeNonPlayerCounter(G, "REBEL:Qing", "rebelArmy", "shanghai", 1);
  expect(qing).not.toBeNull();
  expect(G.log.some((entry) => entry.key === "nonPlayerCounterExhausted")).toBe(false);
});
