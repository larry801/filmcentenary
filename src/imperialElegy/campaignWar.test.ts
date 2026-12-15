/**
 * Campaign-level limited-war integration: a whole sequence through the real moves
 * (declare, manoeuvre, pass every belligerent, `treatyOption` / `treatySpace`,
 * demobilisation). White peace and surrender run the same pipeline and an illegal
 * declaration never spends CP; only production moves are called.
 */

import {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import {ImperialElegyState, POWERS, Power, SpaceId} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {
  declareWar,
  declinePending,
  chooseWarAim,
  passWarMove,
  resolvePending,
  startWarManeuver,
  surrender,
} from "./moves";
import {ImperialElegyGameDef} from "./game";

const makeCtx = (playerID: string | null = "0", phaseCalls?: string[]): Ctx =>
  ({
    playerID,
    random: {Die: (_sides: number) => 3},
    events: {
      setPhase: (phase: string) => {
        phaseCalls?.push(phase);
      },
      setActivePlayers: () => undefined,
      endGame: () => undefined,
      endTurn: () => undefined,
    },
    turn: 1,
    phase: "action",
  }) as unknown as Ctx;

const fresh = (): ImperialElegyState => setupImperialElegy(makeCtx());

/** Put a power into a clean action impulse with the given CP. */
const beginAction = (G: ImperialElegyState, active: Power = "GE", cp = 4): void => {
  G.spaces.aden.control = "FR";
  G.phase = "action";
  G.activePower = active;
  G.cpRemaining = cp;
  G.pending = null;
  G.war = null;
};

type PhaseOnBegin = (G: ImperialElegyState, ctx: Ctx) => void;
const actionBegin = (): PhaseOnBegin =>
  (ImperialElegyGameDef.phases as unknown as Record<string, {onBegin: PhaseOnBegin}>).action.onBegin;

const seat = (power: Power): string => String(POWERS.indexOf(power));

/** Two legal conquest objectives for GE vs FR, one key and one territory. */
const OBJECTIVES: SpaceId[] = ["alsace-lorraine", "aden"];

/** Move the off-map reserve army onto a friendly space, so demobilisation has one. */
const putReserveOnMap = (G: ImperialElegyState, power: Power, space: SpaceId): string => {
  const reserveId = G.powers[power].reserves[0];
  expect(reserveId).toBeDefined();
  G.powers[power].reserves = G.powers[power].reserves.filter((id) => id !== reserveId);
  G.units[reserveId].space = space;
  G.spaces[space].units.push(reserveId);
  return reserveId;
};

const declareCampaignWar = (G: ImperialElegyState, ctx: Ctx): void => {
  expect(declareWar(G, ctx, "FR", "conquest", OBJECTIVES, 2)).toBeUndefined();
};

const closeDefenderSetup = (G: ImperialElegyState, ctx: Ctx): void => {
  expect(chooseWarAim(G, ctx, "conquest")).toBeUndefined();
  if (!G.war) throw new Error("Expected an active war");
  G.war.defenderSetupDone = true;
};

/**
 * Pass through every belligerent in initiative order. 15.0 settles the war at the
 * all-passed boundary, so the last pass itself can open the 16.2 chooser; a war
 * already recorded as won by a 15.5 surrender settles on the first pass.
 */
const passAllBelligerents = (G: ImperialElegyState): void => {
  const war = G.war;
  expect(war).not.toBeNull();
  // 15.0: a 15.5 surrender already ended the maneuver, so the same move routes
  // straight to the victory step.
  if (war!.status === "victory") {
    expect(passWarMove(G, makeCtx(seat(war!.attacker)))).toBeUndefined();
    return;
  }
  const belligerents = [
    ...new Set([war!.attacker, war!.defender, ...war!.attackerAllies, ...war!.defenderAllies]),
  ];
  for (const power of belligerents) {
    if (G.war === null || G.war.status !== "maneuver" || G.pending !== null) break;
    G.war.budgets[power] = Math.min(G.war.budgets[power] ?? 0, 2);
    expect(passWarMove(G, makeCtx(seat(power)))).toBeUndefined();
  }
  expect(G.war === null || G.war.status === "victory" || G.pending !== null).toBe(true);
};

const optionIds = (G: ImperialElegyState): string[] =>
  (G.pending?.options ?? []).map((option) => option.id);

// Attacker victory with an interactive cession

describe("campaign limited war", () => {
  test("declaration spends CP once, manoeuvre uses initiative, and a two-objective victory settles interactively", () => {
    const G = fresh();
    beginAction(G);
    const ctx = makeCtx("0");
    const reserveId = putReserveOnMap(G, "GE", "berlin");

    declareCampaignWar(G, ctx);

    // The 2 CP are charged once and fund the attacker's war budget (card CP +
    // industry); the defender's base budget is industry alone (14.3) until 13.7.
    expect(G.cpRemaining).toBe(2);
    expect(G.phase).toBe("wartime");
    expect(G.war).toMatchObject({
      attacker: "GE",
      defender: "FR",
      warAim: "conquest",
      objectives: OBJECTIVES,
      status: "warAim",
      truceTurns: 2,
      victor: null,
      startedTurn: G.turn,
    });
    expect(G.war!.budgets.GE).toBe(2 + G.powers.GE.industry);
    expect(G.war!.budgets.FR).toBe(G.powers.FR.industry + 1); // 14.3 + Second Empire
    expect(G.war!.initiative).toEqual([]);

    // Rule 16.1.2 snapshot: spaces GE controlled before the war, not the objectives.
    const snapshot = String(G.flags.limitedWarAttackerStart).split(",").filter(Boolean);
    expect(snapshot).toEqual(expect.arrayContaining(["berlin", "silesia"]));
    expect(snapshot).not.toContain("alsace-lorraine");
    expect(snapshot).not.toContain("aden");

    // Rule 14.3: the card CP decides initiative (GE 2 vs FR 0); starting the
    // maneuver must not charge the declaration CP again.
    closeDefenderSetup(G, ctx);
    expect(startWarManeuver(G, ctx)).toBeUndefined();
    expect(G.war!.status).toBe("maneuver");
    expect(G.war!.initiative).toEqual(["GE", "FR"]);
    expect(G.activePower).toBe("GE");
    expect(G.cpRemaining).toBe(2);

    // Both objectives held by occupation (control stays French so cession stays
    // legal), and Paris has fallen: major victory, two treaty picks.
    G.spaces["alsace-lorraine"].occupiedBy = "GE";
    G.spaces.aden.occupiedBy = "GE";
    G.spaces.paris.occupiedBy = "GE";

    // 15.5: Paris fell, so there is no further French maneuver impulse.
    expect(passWarMove(G, makeCtx(seat("GE")))).toBeUndefined();
    expect(G.war!.passed).toEqual([]);
    expect(passWarMove(G, makeCtx(seat("FR")))).toBe(INVALID_MOVE);

    expect(G.pending?.kind).toBe("treatyOption");
    expect(G.pending?.power).toBe("GE");
    expect(G.pending?.context?.winner).toBe("GE");
    expect(optionIds(G)).toEqual(
      expect.arrayContaining(["territorialCession", "done"]),
    );
    expect(G.war).not.toBeNull();
    expect(G.war!.status).toBe("victory");
    expect(G.war!.victor).toBe("attacker");
    expect(G.war!.truceTurns).toBe(2);

    // Territorial cession with two objectives is ambiguous, so it opens a
    // follow-up `treatySpace` decision.
    expect(resolvePending(G, ctx, "territorialCession")).toBeUndefined();
    expect(G.pending?.kind).toBe("treatySpace");
    expect(optionIds(G)).toEqual(
      expect.arrayContaining(OBJECTIVES),
    );

    expect(resolvePending(G, ctx, "alsace-lorraine")).toBeUndefined();
    expect(G.spaces["alsace-lorraine"].control).toBe("GE");
    expect(G.spaces["alsace-lorraine"].occupiedBy).toBeNull();
    expect(G.war!.treaties).toContain("territorialCession");

    expect(G.pending?.kind).toBe("treatyOption");
    expect(optionIds(G)).toContain("done");
    expect(G.pendingStack).toEqual([]);
    expect(resolvePending(G, ctx, "done")).toBeUndefined();

    // Demobilisation archives the war and offers the 17.0 free-action prompt.
    expect(G.pending?.kind).toBe("demobilizationFreeAction");
    expect(declinePending(G, ctx)).toBeUndefined();
    expect(G.pending).toBeNull();
    expect(G.pendingStack).toEqual([]);
    expect(G.war).toBeNull();
    expect(G.wars).toHaveLength(1);
    expect(G.wars[0]).toMatchObject({
      attacker: "GE",
      defender: "FR",
      victor: "attacker",
      status: "done",
      truceTurns: 2,
    });
    expect(G.wars[0].treaties).toContain("territorialCession");
    expect(G.wars[0].objectives).toEqual(OBJECTIVES);
    expect(G.phase).toBe("action");
    expect(G.cpRemaining).toBe(0);
    // 17.0 / 4.3: GE paid for the declaration in its own impulse, so a war GE won
    // resumes with the next seat (UK) rather than a second GE impulse.
    expect(G.activePower).toBe("UK");
    expect(G.flags.postWarWinner).toBe("UK");
    expect(G.flags.limitedWarAttackerStart).toBeUndefined();

    expect(G.units[reserveId].space).toBeNull();
    expect(G.powers.GE.reserves).toContain(reserveId);
    expect(G.spaces.berlin.units).not.toContain(reserveId);

    // boardgame.io runs actionBegin after the move; the resume seat must survive.
    actionBegin()(G, ctx);
    expect(G.phase).toBe("action");
    expect(G.activePower).toBe("UK");
    expect(G.flags.postWarWinner).toBeUndefined();
  });

  // Normal victory: objectives only

  test("objectives alone win a normal war, and its single cession pick settles after the space", () => {
    const G = fresh();
    beginAction(G);
    const ctx = makeCtx("0");

    declareCampaignWar(G, ctx);
    closeDefenderSetup(G, ctx);
    expect(startWarManeuver(G, ctx)).toBeUndefined();

    // Every objective holds, but the French capital is untouched: 16.1.2 gives
    // the attacker a normal victory with one treaty pick.
    G.spaces["alsace-lorraine"].occupiedBy = "GE";
    G.spaces.aden.occupiedBy = "GE";
    passAllBelligerents(G);

    expect(G.pending?.kind).toBe("treatyOption");
    expect(G.pending?.power).toBe("GE");
    expect(G.war!.status).toBe("victory");
    expect(G.war!.victor).toBe("attacker");
    expect(G.war!.truceTurns).toBe(2);

    expect(resolvePending(G, ctx, "territorialCession")).toBeUndefined();
    expect(G.pending?.kind).toBe("treatySpace");
    expect(resolvePending(G, ctx, "aden")).toBeUndefined();

    // With one pick there is no follow-up chooser: the space decision finishes
    // the settlement and the free-action prompt follows.
    expect(G.pending?.kind).toBe("demobilizationFreeAction");
    expect(declinePending(G, ctx)).toBeUndefined();
    expect(G.pending).toBeNull();
    expect(G.pendingStack).toEqual([]);
    expect(G.war).toBeNull();
    expect(G.wars).toHaveLength(1);
    expect(G.wars[0]).toMatchObject({victor: "attacker", status: "done", truceTurns: 2});
    expect(G.wars[0].treaties).toEqual(["territorialCession"]);
    expect(G.spaces.aden.control).toBe("GE");
    expect(G.spaces.aden.occupiedBy).toBeNull();
    expect(G.phase).toBe("action");
    // 17.0 / 4.3: an attacker victory hands the action phase to the next seat.
    expect(G.activePower).toBe("UK");
    expect(G.flags.postWarWinner).toBe("UK");
  });

  // White peace

  test("a white peace settles immediately with no phantom treaty pending and a one-turn truce", () => {
    const G = fresh();
    beginAction(G);
    const ctx = makeCtx("0");

    declareCampaignWar(G, ctx);
    closeDefenderSetup(G, ctx);
    expect(startWarManeuver(G, ctx)).toBeUndefined();

    // No objective held, no capital taken: a white peace.
    expect(G.spaces["alsace-lorraine"].occupiedBy ?? null).toBeNull();
    expect(G.spaces.aden.occupiedBy ?? null).toBeNull();
    passAllBelligerents(G);

    expect(G.pending?.kind).toBe("demobilizationFreeAction");
    expect(declinePending(G, ctx)).toBeUndefined();
    expect(G.pending).toBeNull();
    expect(G.pendingStack).toEqual([]);
    expect(G.war).toBeNull();
    expect(G.wars).toHaveLength(1);
    expect(G.wars[0]).toMatchObject({
      attacker: "GE",
      defender: "FR",
      victor: null,
      status: "done",
      truceTurns: 1,
    });
    expect(G.wars[0].treaties).toEqual([]);
    expect(G.phase).toBe("action");
    expect(G.cpRemaining).toBe(0);
    // 16.1.5: no winning side, so the phase resumes with the next seat (UK).
    expect(G.activePower).toBe("UK");
    expect(G.flags.postWarWinner).toBe("UK");
    expect(G.flags.limitedWarAttackerStart).toBeUndefined();

    actionBegin()(G, ctx);
    expect(G.activePower).toBe("UK");
    expect(G.flags.postWarWinner).toBeUndefined();
  });

  // Surrender

  test("an attacker surrender gives the defender the war, a two-turn truce and no phantom treaty", () => {
    const G = fresh();
    beginAction(G);
    const ctx = makeCtx("0");

    declareCampaignWar(G, ctx);
    closeDefenderSetup(G, ctx);
    expect(startWarManeuver(G, ctx)).toBeUndefined();

    // Rule 16.1.1: the attacker concedes; the defender is the victor.
    expect(surrender(G, ctx)).toBeUndefined();
    expect(G.pending?.power).toBe("FR");
    expect(resolvePending(G, makeCtx(seat("FR")), "accept")).toBeUndefined();
    expect(G.war!.status).toBe("victory");
    expect(G.war!.victor).toBe("defender");

    // Passing the belligerents routes the surrender through shared settlement.
    passAllBelligerents(G);

    // 16.2.4: surrender grants a major defensive victory, so FR can take an
    // unoccupied GE key with a LoC. Decline the optional treaty explicitly.
    expect(G.pending?.kind).toBe("treatyOption");
    expect(G.pending?.options.some((entry) => entry.id === "righteousDefense")).toBe(true);
    expect(declinePending(G, makeCtx(seat("FR")))).toBeUndefined();
    expect(G.pending?.kind).toBe("demobilizationFreeAction");
    expect(declinePending(G, makeCtx(seat("FR")))).toBeUndefined();
    expect(G.pending).toBeNull();
    expect(G.pendingStack).toEqual([]);
    expect(G.war).toBeNull();
    expect(G.wars).toHaveLength(1);
    expect(G.wars[0]).toMatchObject({
      attacker: "GE",
      defender: "FR",
      victor: "defender",
      status: "done",
      truceTurns: 2,
    });
    expect(G.wars[0].treaties).toEqual([]);
    expect(G.phase).toBe("action");
    expect(G.cpRemaining).toBe(0);
    expect(G.activePower).toBe("FR");
    expect(G.flags.postWarWinner).toBe("FR");
    expect(G.flags.limitedWarAttackerStart).toBeUndefined();

    actionBegin()(G, ctx);
    expect(G.activePower).toBe("FR");
    expect(G.flags.postWarWinner).toBeUndefined();
  });

  // Illegal declarations

  test("an illegal declaration never spends CP or creates a war", () => {
    const G = fresh();
    beginAction(G);
    const ctx = makeCtx("0");
    const stabilityBefore = G.powers.GE.stability;

    expect(declareWar(G, ctx, "FR", "conquest", ["paris"], 2)).toBe(INVALID_MOVE);
    expect(G.cpRemaining).toBe(4);
    expect(G.war).toBeNull();
    expect(G.phase).toBe("action");
    expect(G.wtt).toBe(0);
    expect(G.flags.limitedWarAttackerStart).toBeUndefined();

    expect(
      declareWar(G, ctx, "FR", "conquest", ["alsace-lorraine", "brittany"], 2),
    ).toBe(INVALID_MOVE);
    expect(G.cpRemaining).toBe(4);
    expect(G.war).toBeNull();
    expect(G.flags.limitedWarAttackerStart).toBeUndefined();
    expect(G.powers.GE.stability).toBe(stabilityBefore);

    expect(declareWar(G, ctx, "FR", "conquest", ["alsace-lorraine", "algeria"], 2)).toBe(INVALID_MOVE);
    expect(declareWar(G, makeCtx(seat("AU")), "FR", "conquest", OBJECTIVES, 2)).toBe(INVALID_MOVE);
    expect(G.cpRemaining).toBe(4);
    expect(G.war).toBeNull();
  });
});
