/**
 * D01 — validator agreement: a gate and its move give the same answer.
 *
 * Every disabled button is backed by a pure predicate (`eventPlayability`,
 * `cpPlayability`, `responseCardEligibility`, `gwCardProblem`,
 * `phaseActionProblem`) that the board and the bot query, and each one is also
 * the move's own precondition. That is the only reason a button can be trusted:
 * a gate that says "allowed" while the move refuses offers the seat an action it
 * cannot take, and a "blocked" gate that still moves hides a legal move. The
 * check is exhaustive for the card gates — every action, home and Great War card,
 * in every mode, for every seat — and a representative table for the phase gate,
 * dispatched on a deep clone so nothing leaks between cases.
 *
 * Deliberately not claimed: the predicates are not audited here (D01 proves the
 * gate and move agree, not that the printed rule is modelled correctly);
 * `playCard`'s outer guards (active seat, card in hand, unused impulse, no open
 * decision) are set up by the test; and a refusal writes a `card*NotPlayable` log
 * line, so "unchanged" excludes it (C01 covers the real reducer's rollback).
 */
import type {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import type {CardId, ImperialElegyState, Power} from "./types";
import {POWERS} from "./types";
import {ACTION_CARDS, GREAT_WAR_CARDS, HOME_CARDS} from "./constant/cards.data";
import {setupImperialElegy} from "./engine/setup";
import {cardById} from "./engine/deck";
import {cpPlayability, eventPlayability} from "./engine/playability";
import {phaseActionProblem, type ActionFamily} from "./engine/phaseActions";
import {gwCardProblem} from "./engine/gwImpulse";
import {
  buildFort,
  constructFleet,
  minorAlliance,
  placeDiplomacy,
  placeInfluence,
  placeMpit,
  playCard,
  playGwCardMove,
  playResponseCard,
  recruit,
  responseCardEligibility,
} from "./moves";

const makeCtx = (seat = "0", die = 3): Ctx =>
  ({
    playerID: seat,
    random: {
      Die: (sides = 6) => Math.min(die, sides),
      Number: () => 0.5,
      Shuffle: (a: unknown[]) => a,
    },
    events: {
      setPhase: () => undefined,
      setActivePlayers: () => undefined,
      endGame: () => undefined,
      endTurn: () => undefined,
    },
    turn: 1,
    phase: "action",
  }) as unknown as Ctx;

const seatOf = (power: Power): string => String(POWERS.indexOf(power));

const fresh = (): ImperialElegyState => setupImperialElegy(makeCtx());

const clone = (G: ImperialElegyState): ImperialElegyState => JSON.parse(JSON.stringify(G)) as ImperialElegyState;

/** The state with its log removed, for a "nothing else changed" comparison. */
const withoutLog = (G: ImperialElegyState): string => {
  const copy = {...G, log: [], nextLogId: 0} as ImperialElegyState;
  return JSON.stringify(copy);
};

const readySeat = (G: ImperialElegyState, power: Power, cardId: CardId): void => {
  G.phase = "action";
  G.activePower = power;
  G.turnIndex = POWERS.indexOf(power);
  G.cpRemaining = 0;
  G.pending = null;
  G.pendingStack = [];
  G.battle = null;
  G.passed = G.passed.filter((id) => id !== power);
  G.powers[power].flags.passed = false;
  G.powers[power].flags.actionCpSpentThisImpulse = false;
  G.impulseCard = null;
  G.resolvingCard = null;
  for (const zone of [G.deck, G.discard, G.removed] as CardId[][]) {
    for (let index = zone.indexOf(cardId); index >= 0; index = zone.indexOf(cardId)) zone.splice(index, 1);
  }
  for (const holder of POWERS) {
    G.powers[holder].hand = G.powers[holder].hand.filter((id) => id !== cardId);
    if (G.powers[holder].industryCard === cardId) G.powers[holder].industryCard = null;
    G.powers[holder].cpChain = G.powers[holder].cpChain.filter((id) => id !== cardId);
  }
  G.powers[power].hand.push(cardId);
};

type Outcome = "ok" | "refused" | "threw";

const attempt = (run: () => string | void): Outcome => {
  try {
    return run() === INVALID_MOVE ? "refused" : "ok";
  } catch {
    return "threw";
  }
};

/** The `playCard` gate: a mandatory event's CP play *is* its event (12.0). */
const playGate = (G: ImperialElegyState, power: Power, cardId: CardId, mode: "cp" | "event") => {
  const card = cardById(cardId);
  const resolvesEvent = mode === "event" || card.type === "mandatory";
  return resolvesEvent ? eventPlayability(G, power, cardId) : cpPlayability(G, power, cardId);
};

interface Divergence {
  card: string;
  power: Power;
  mode: string;
  gate: string;
  move: Outcome;
}

/**
 * One card, one mode, one seat: the gate's answer against the move's. A "threw"
 * outcome is always reported — a legal gate over a crashing move is the worst bug.
 */
const cardCase = (
  template: ImperialElegyState,
  power: Power,
  cardId: CardId,
  mode: "cp" | "event",
  dispatch: (G: ImperialElegyState) => string | void,
  gateOf: (G: ImperialElegyState) => {ok: boolean; reason?: string},
): Divergence | null => {
  const G = clone(template);
  readySeat(G, power, cardId);
  const gate = gateOf(G);
  const before = withoutLog(G);
  const move = attempt(() => dispatch(G));
  const label = gate.ok ? "allowed" : (gate.reason ?? "blocked");
  if (move === "threw") return {card: cardId, power, mode, gate: label, move};
  if (gate.ok && move !== "ok") return {card: cardId, power, mode, gate: label, move};
  if (!gate.ok && move !== "refused") return {card: cardId, power, mode, gate: label, move};
  if (!gate.ok && withoutLog(G) !== before) return {card: cardId, power, mode, gate: `${label}+wrote`, move};
  return null;
};

const report = (rows: Divergence[]): string =>
  rows
    .map((row) => `${row.card} ${row.power} ${row.mode}: gate ${row.gate}, move ${row.move}`)
    .join("\n");

const ALL_ACTION_IDS = ACTION_CARDS.map((card) => card.id);
const ALL_HOME_IDS = HOME_CARDS.map((card) => card.id);
const ALL_GW_IDS = GREAT_WAR_CARDS.map((card) => card.id);

describe("D01 — a card's printed gate agrees with its move", () => {
  test("every card, both modes, every seat", () => {
    const template = fresh();
    const rows: Divergence[] = [];
    for (const cardId of [...ALL_ACTION_IDS, ...ALL_HOME_IDS]) {
      for (const power of POWERS) {
        for (const mode of ["event", "cp"] as const) {
          const row = cardCase(
            template, power, cardId, mode,
            (G) => playCard(G, makeCtx(seatOf(power)), cardId, mode),
            (G) => playGate(G, power, cardId, mode),
          );
          if (row) rows.push(row);
        }
      }
    }
    expect(report(rows)).toBe("");
  });

  test("a response card's window agrees with playResponseCard", () => {
    const template = fresh();
    const rows: Divergence[] = [];
    const responseIds = ACTION_CARDS.filter((card) => card.type === "response").map((card) => card.id);
    expect(responseIds.length).toBeGreaterThan(0);
    for (const cardId of responseIds) {
      for (const power of POWERS) {
        const row = cardCase(
          template, power, cardId, "response",
          (G) => playResponseCard(G, makeCtx(seatOf(power)), cardId),
          (G) => responseCardEligibility(G, power, cardId),
        );
        if (row) rows.push(row);
      }
    }
    expect(report(rows)).toBe("");
  });

  test("the response window is also the move's answer from a spent impulse", () => {
    // The one outer guard the predicate does own: a spent impulse closes the window.
    const G = fresh();
    const cardId = ACTION_CARDS.find((card) => card.type === "response" && card.id !== "IE-A067")?.id as CardId;
    const power: Power = "GE";
    readySeat(G, power, cardId);
    G.cpRemaining = 2;
    const gate = responseCardEligibility(G, power, cardId);
    expect(gate.ok).toBe(false);
    expect(playResponseCard(G, makeCtx(seatOf(power)), cardId)).toBe(INVALID_MOVE);
  });
});

describe("D01 — a Great War card's gate agrees with playGwCardMove", () => {
  /**
   * A GW scenario gives a real `gw` container; with no live impulse ledger the
   * move takes the pre-27.1 path `gwCardProblem` documents. Both modes are swept.
   */
  const gwTemplate = (turn: number): ImperialElegyState => {
    const G = setupImperialElegy(makeCtx(), {scenario: "gwTutorial"});
    if (G.gw) {
      G.gw.turn = turn;
      delete G.gw.impulse;
      delete G.gw.neutralImpulses;
      G.gw.battle = undefined as never;
    }
    G.phase = "gwManeuver";
    return G;
  };

  test("every Great War card, both modes, every seat, at GW turn 0 and 1", () => {
    const rows: Divergence[] = [];
    for (const turn of [0, 1]) {
      const template = gwTemplate(turn);
      expect(template.gw?.active).toBe(true);
      for (const cardId of ALL_GW_IDS) {
        for (const power of POWERS) {
          for (const mode of ["event", "cp"] as const) {
            const G = clone(template);
            readySeat(G, power, cardId);
            G.phase = "gwManeuver";
            G.powers[power].gwCard = cardId;
            G.powers[power].hand = G.powers[power].hand.filter((id) => id !== cardId);
            const gate = {ok: gwCardProblem(G, power, mode) === null, reason: gwCardProblem(G, power, mode) ?? undefined};
            const before = withoutLog(G);
            const move = attempt(() => playGwCardMove(G, makeCtx(seatOf(power)), mode));
            const label = gate.ok ? "allowed" : (gate.reason ?? "blocked");
            if (move === "threw") rows.push({card: cardId, power, mode: `turn${turn} ${label}`, move});
            else if (gate.ok && move !== "ok") rows.push({card: cardId, power, mode: `turn${turn} ${label}`, move});
            else if (!gate.ok && move !== "refused") rows.push({card: cardId, power, mode: `turn${turn} ${label}`, move});
            else if (!gate.ok && withoutLog(G) !== before) rows.push({card: cardId, power, mode: `turn${turn} ${label}+wrote`, move});
          }
        }
      }
    }
    expect(report(rows)).toBe("");
  });
});

describe("D01 — the phase gate agrees with the moves it guards", () => {
  /**
   * Each row is a positive control proving the move is legal in the action phase,
   * so a refusal after the phase change is attributable to the phase gate.
   */
  interface PhaseCase {
    family: ActionFamily;
    /** Prepare a fresh action-phase board on which this action is legal. */
    prepare: (G: ImperialElegyState) => void;
    /** Dispatch in the action phase; must return undefined. */
    act: (G: ImperialElegyState, power: Power) => string | void;
  }

  const CASES: PhaseCase[] = [
    {
      family: "recruit",
      prepare: (G) => {
        G.powers.GE.manpower = 10;
        G.powers.GE.industry = 10;
      },
      act: (G, power) => recruit(G, makeCtx(seatOf(power)), "berlin", "army", 1),
    },
    {
      family: "constructFleet",
      prepare: (G) => {
        G.activePower = "UK";
      },
      act: (G, power) => constructFleet(G, makeCtx(seatOf(power)), "london", "squadron"),
    },
    {
      family: "placeInfluence",
      prepare: () => undefined,
      act: (G, power) => placeInfluence(G, makeCtx(seatOf(power)), "kuwait"),
    },
    {
      family: "placeDiplomacy",
      prepare: () => undefined,
      act: (G, power) => placeDiplomacy(G, makeCtx(seatOf(power)), "mexico"),
    },
    {
      family: "minorAlliance",
      prepare: (G) => {
        G.spaces.mexico.diplomacy = "GE";
      },
      act: (G, power) => minorAlliance(G, makeCtx(seatOf(power)), "mexico"),
    },
    {
      family: "buildFort",
      prepare: () => undefined,
      act: (G, power) => buildFort(G, makeCtx(seatOf(power)), "berlin", 1),
    },
    {
      family: "placeMpit",
      prepare: () => undefined,
      act: (G, power) => placeMpit(G, makeCtx(seatOf(power)), "GE", "te"),
    },
  ];

  test("each family is legal in the action phase, then refused wherever the gate blocks", () => {
    const failures: string[] = [];
    for (const row of CASES) {
      // Positive control: a fresh action-phase board.
      const control = fresh();
      const power = control.activePower;
      control.phase = "action";
      control.pending = null;
      control.battle = null;
      control.passed = [];
      control.cpRemaining = 9;
      control.powers[power].flags.actionCpSpentThisImpulse = false;
      control.powers[power].flags.alreadyInfluenced = false;
      row.prepare(control);
      const controlPower = control.activePower;
      const controlResult = attempt(() => row.act(control, controlPower));
      if (controlResult !== "ok") {
        failures.push(`${row.family} control: move ${controlResult} in the action phase`);
        continue;
      }
      for (const phase of ["wartime", "gwManeuver"] as const) {
      // Negative: the same board, in a phase the printed list excludes.
        const G = clone(control);
        G.phase = phase;
        if (phase === "wartime") {
          G.war = {
            attacker: "GE", defender: "FR", attackerAllies: [], defenderAllies: [],
            attackerMinors: [], defenderMinors: [], warAim: "conquest", objectives: [],
            status: "maneuver", budgets: {}, treaties: [], initiative: [], victor: null,
            truceTurns: 2, passed: [], startedTurn: 1,
          } as never;
        } else {
          G.gw = {active: true, turn: 1, order: [], belligerents: ["GE", "FR"], neutrals: [], te: ["FR"], ta: ["GE"],
            usIn: false, italyIn: false, usStability: 3, usManpower: 3, usBudget: 4,
            italyStability: 3, italyManpower: 3, italyBudget: 2, trenches: {}, lastColonialWar: null,
            victor: null, outbreakDone: true, nationalWillDone: true, bonusImpulses: []} as never;
        }
        if (phaseActionProblem(G, row.family) === null) continue;
        const result = attempt(() => row.act(G, controlPower));
        if (result !== "refused") failures.push(`${row.family} in ${phase}: gate blocks but move ${result}`);
      }
    }
    expect(failures.join("\n")).toBe("");
  });
});
