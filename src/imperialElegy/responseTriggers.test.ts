/**
 * 9.1.3: "Response card events all have specific conditions which must be met
 * in order to be played."
 *
 * A44/A89/A109 only print a trigger (France lost a war / French or Russian
 * stability decreased); A67 prints a fixed WTT window with one exception.  The
 * impulse window alone used to be enough, which left those clauses cosmetic.
 */
import {INVALID_MOVE} from "boardgame.io/core";
import type {Ctx} from "boardgame.io";
import type {ImperialElegyState, Power, WarState} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {changeStability} from "./engine/rules";
import {declinePending, playResponseCard, resolveWar, responseCardEligibility, applyWarEndCharacteristics} from "./moves";

const makeCtx = (dice: number[] = [], playerID: string | null = "0"): Ctx => {
  let index = 0;
  return {
    playerID,
    random: {Die: (sides: number) => Math.min(sides, dice[Math.min(index++, dice.length - 1)] ?? 3)},
    events: {
      setPhase: () => undefined,
      setActivePlayers: () => undefined,
      endGame: () => undefined,
      endTurn: () => undefined,
    },
    turn: 1,
    phase: "action",
  } as unknown as Ctx;
};

const seat = (power: Power): string => String(POWERS.indexOf(power));
const fresh = (): ImperialElegyState => setupImperialElegy(makeCtx());

/** Put the power at the start of its own action impulse with the card in hand. */
const atImpulseStart = (G: ImperialElegyState, power: Power, cardId: string): void => {
  G.phase = "action";
  G.activePower = power;
  G.cpRemaining = 0;
  G.pending = null;
  G.battle = null;
  for (const p of POWERS) G.powers[p].hand = [];
  G.powers[power].hand = [cardId];
};

describe("A89 / A109 — Russian stability triggers", () => {
  test("both are closed until Russian stability has actually decreased", () => {
    const G = fresh();
    atImpulseStart(G, "RU", "IE-A089");
    G.powers.RU.hand.push("IE-A109");
    expect(responseCardEligibility(G, "RU", "IE-A089")).toMatchObject({ok: false, reason: "russia-trigger"});
    expect(responseCardEligibility(G, "RU", "IE-A109")).toMatchObject({ok: false, reason: "russia-trigger"});
    expect(playResponseCard(G, makeCtx([], seat("RU")), "IE-A089")).toBe(INVALID_MOVE);
    expect(G.powers.RU.hand).toContain("IE-A089");
  });

  test("a live stability loss opens A89 for good and A109 for that turn", () => {
    const G = fresh();
    changeStability(G, "RU", -1, makeCtx());
    expect(G.powers.RU.flags.stabilityDecreased).toBe(true);
    expect(G.powers.RU.flags.stabilityDecreasedTurn).toBe(G.turn);

    atImpulseStart(G, "RU", "IE-A089");
    G.powers.RU.hand.push("IE-A109");
    expect(responseCardEligibility(G, "RU", "IE-A089")).toEqual({ok: true});
    expect(responseCardEligibility(G, "RU", "IE-A109")).toEqual({ok: true});
  });

  test("A109's present-tense trigger spans the turn boundary, then expires; A89 keeps the past loss", () => {
    const G = fresh();
    changeStability(G, "RU", -1, makeCtx());
    G.turn += 1;
    atImpulseStart(G, "RU", "IE-A089");
    G.powers.RU.hand.push("IE-A109");
    // The response window opens at an impulse start, which can be the next turn.
    expect(responseCardEligibility(G, "RU", "IE-A089")).toEqual({ok: true});
    expect(responseCardEligibility(G, "RU", "IE-A109")).toEqual({ok: true});
    G.turn += 1;
    expect(responseCardEligibility(G, "RU", "IE-A089")).toEqual({ok: true});
    expect(responseCardEligibility(G, "RU", "IE-A109")).toMatchObject({ok: false, reason: "russia-trigger"});
  });

  test("the move layer accepts the card once the trigger is live", () => {
    const G = fresh();
    changeStability(G, "RU", -1, makeCtx());
    atImpulseStart(G, "RU", "IE-A089");
    expect(playResponseCard(G, makeCtx([], seat("RU")), "IE-A089")).toBeUndefined();
    expect(G.powers.RU.hand).not.toContain("IE-A089");
    expect(G.discard).toContain("IE-A089");
  });
});

describe("A44 — Paris Commune triggers", () => {
  test("closed until France loses stability or a war", () => {
    const G = fresh();
    atImpulseStart(G, "GE", "IE-A044");
    expect(responseCardEligibility(G, "GE", "IE-A044")).toMatchObject({ok: false, reason: "france-trigger"});
    expect(playResponseCard(G, makeCtx([], seat("GE")), "IE-A044")).toBe(INVALID_MOVE);
    expect(G.powers.GE.hand).toContain("IE-A044");
  });

  test("a French stability decrease opens it for the rest of that turn", () => {
    const G = fresh();
    changeStability(G, "FR", -1, makeCtx());
    atImpulseStart(G, "GE", "IE-A044");
    expect(responseCardEligibility(G, "GE", "IE-A044")).toEqual({ok: true});
    G.turn += 1;
    expect(responseCardEligibility(G, "GE", "IE-A044")).toEqual({ok: true});
    G.turn += 1;
    expect(responseCardEligibility(G, "GE", "IE-A044")).toMatchObject({ok: false, reason: "france-trigger"});
  });

  test("a war France lost stamps the victory-step trigger", () => {
    const G = fresh();
    const war = {
      attacker: "FR",
      defender: "GE",
      attackerAllies: [],
      defenderAllies: [],
      attackerMinors: [],
      defenderMinors: [],
      warAim: "conquest",
      objectives: [],
      status: "victory",
      budgets: {},
      initiative: [],
      treaties: [],
      victor: "defender",
      truceTurns: 0,
      passed: [],
      startedTurn: G.turn,
    } as WarState;
    G.war = war;
    applyWarEndCharacteristics(G, makeCtx());
    expect(G.flags.frLostWarTurn).toBe(G.turn);

    atImpulseStart(G, "GE", "IE-A044");
    expect(responseCardEligibility(G, "GE", "IE-A044")).toEqual({ok: true});
  });

  test("a war France lost through the classified settlement stamps the trigger (not only a pre-written victor)", () => {
    // The settlement writes `war.victor` inside `settleLimitedWar`, after
    // `applyWarEndCharacteristics` had already run — so a loss settled for real
    // skipped the A44 stamp and the Second Empire switch entirely. This drives
    // `resolveWar` (no surrender, victor classified from the board) rather than
    // hand-writing `war.victor`.
    const G = fresh();
    G.phase = "wartime";
    G.activePower = "GE";
    G.pending = null;
    G.powers.FR.government = "secondEmpire";
    G.powers.FR.stability = 5;
    // The attacker (FR) held this space at the start and GE took it: a defensive
    // win for GE, i.e. France lost.
    G.flags.limitedWarAttackerStart = "alsace-lorraine";
    G.spaces["alsace-lorraine"].control = "GE";
    G.war = {
      attacker: "FR",
      defender: "GE",
      attackerAllies: [],
      defenderAllies: [],
      attackerMinors: [],
      defenderMinors: [],
      warAim: "conquest",
      objectives: [],
      status: "victory",
      budgets: {},
      initiative: [],
      treaties: [],
      victor: null,
      truceTurns: 0,
      passed: [],
      startedTurn: G.turn,
    } as WarState;
    expect(resolveWar(G, makeCtx([], seat("GE")), [])).toBeUndefined();
    // Answer the demobilization free-action prompts as each owning seat.
    for (let guard = 0; guard < 8 && G.pending !== null; guard += 1) {
      if (declinePending(G, makeCtx([], seat(G.pending.power))) === INVALID_MOVE) break;
    }
    expect(G.powers.FR.government).toBe("thirdRepublic");
    expect(G.flags.frLostWarTurn).toBe(G.turn);

    G.war = null;
    atImpulseStart(G, "GE", "IE-A044");
    expect(responseCardEligibility(G, "GE", "IE-A044")).toEqual({ok: true});
  });
});

// 9.1.3's printed moments, not only the holder's impulse start.

describe("9.1.3 — a satisfied trigger opens its own window", () => {
  const otherImpulse = (G: ImperialElegyState, active: Power, holder: Power, cardId: string): void => {
    G.phase = "action";
    G.activePower = active;
    G.cpRemaining = 2;
    G.pending = null;
    G.battle = null;
    G.powers[active].flags.actionCpSpentThisImpulse = true;
    for (const p of POWERS) G.powers[p].hand = [];
    G.powers[holder].hand = [cardId];
  };

  test("A44 may be played during another power's impulse after French stability falls", () => {
    const G = fresh();
    changeStability(G, "FR", -1, makeCtx());
    otherImpulse(G, "GE", "FR", "IE-A044");
    expect(responseCardEligibility(G, "FR", "IE-A044")).toEqual({ok: true});
    expect(playResponseCard(G, makeCtx([], seat("FR")), "IE-A044")).toBeUndefined();
  });

  test("A89 and A109 are playable at the Russian trigger, not only at a Russian impulse", () => {
    const G = fresh();
    changeStability(G, "RU", -1, makeCtx());
    otherImpulse(G, "GE", "RU", "IE-A089");
    G.powers.RU.hand.push("IE-A109");
    expect(responseCardEligibility(G, "RU", "IE-A089")).toEqual({ok: true});
    expect(responseCardEligibility(G, "RU", "IE-A109")).toEqual({ok: true});
  });

  test("A105 is playable when the WTT rises, even after the active power spent CP", () => {
    const G = fresh();
    G.flags.wttIncreasedTurn = G.turn;
    otherImpulse(G, "GE", "OT", "IE-A105");
    expect(responseCardEligibility(G, "OT", "IE-A105")).toEqual({ok: true});
  });

  test("without its trigger a response is still tied to the impulse window", () => {
    const G = fresh();
    otherImpulse(G, "GE", "FR", "IE-A044");
    expect(responseCardEligibility(G, "FR", "IE-A044")).toMatchObject({ok: false, reason: "france-trigger"});
    otherImpulse(G, "FR", "GE", "IE-A041");
    expect(responseCardEligibility(G, "GE", "IE-A041")).toMatchObject({ok: false, reason: "not-active"});
  });
});
