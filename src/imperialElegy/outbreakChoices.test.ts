/**
 * 25.5 / 25.6 / 25.6.1 — the Outbreak Step's printed player choices.
 *
 * The step runs through the live crisis path (`crisisRoll` from a card), which
 * now suspends on each printed choice instead of taking the old deterministic
 * fallback:
 *
 *  - 25.5: a player with fewer than 3 NGs draws 3 and "choose one to keep";
 *  - 25.6: "players can boost any track but cannot boost the same track twice";
 *  - 25.6.1: "A UK EC gained during the national will step is attached to an on
 *    map army of their choice."
 *
 * Bots and direct `outbreakGreatWar` callers keep the deterministic pick; this
 * suite drives human seats.
 */
import type {Ctx} from "boardgame.io";
import type {AllianceBox, ImperialElegyState, Power} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {crisisRoll} from "./engine/greatWar";
import {resolvePending} from "./moves";

const makeCtx = (playerID: string | null = "0"): Ctx => ({
  playerID,
  random: {Die: () => 1},
  events: {
    setPhase: () => undefined,
    setActivePlayers: () => undefined,
    endGame: () => undefined,
    endTurn: () => undefined,
  },
  turn: 1,
  phase: "action",
} as unknown as Ctx);

const seat = (power: Power): string => String(POWERS.indexOf(power));

const fresh = (): ImperialElegyState => {
  const G = setupImperialElegy(makeCtx());
  // A clean two-by-two war so 25.2 needs no die roll.
  const boxes: Partial<Record<Power, AllianceBox>> = {
    GE: "taCommitted",
    AU: "taCommitted",
    UK: "teCommitted",
    FR: "teCommitted",
  };
  for (const power of POWERS) G.powers[power].alliance = boxes[power] ?? "neutral";
  // Empty NG decks everywhere by default: 25.5 only tops up a seat whose deck
  // has cards, so unrelated seats open no decision.
  for (const power of POWERS) {
    G.powers[power].goalDeck = [];
    G.powers[power].goals = [];
  }
  return G;
};

/** Roll the fallback crisis row (1-4 narrative) so the Great War breaks out. */
const outbreak = (G: ImperialElegyState): void => {
  expect(crisisRoll(G, makeCtx(), "GE", "test")).toBe("outbreak");
  expect(G.gw?.active).toBe(true);
};

const answer = (G: ImperialElegyState, optionId: string): void => {
  expect(G.pending).not.toBeNull();
  expect(resolvePending(G, makeCtx(seat(G.pending!.power)), optionId)).toBeUndefined();
};

const OUTBREAK_KINDS = ["outbreakGoal", "nationalWillBoost", "nationalWillEcHost"];

const drain = (G: ImperialElegyState): void => {
  let guard = 0;
  while (G.pending !== null && OUTBREAK_KINDS.includes(G.pending.kind)) {
    const first = G.pending.options[0];
    expect(first).toBeDefined();
    answer(G, first.id);
    if ((guard += 1) > 200) throw new Error("the outbreak step did not finish");
  }
};

describe("25.5 — the NG top-up is the player's choice", () => {
  test("draw 3, keep the one the player picks, return the other two", () => {
    const G = fresh();
    G.powers.GE.goalDeck = ["NG-26", "NG-27", "NG-28"];
    outbreak(G);

    expect(G.pending?.kind).toBe("outbreakGoal");
    expect(G.pending?.power).toBe("GE");
    const drawn = G.pending!.options.map((o) => o.id);
    expect(drawn).toHaveLength(3);
    expect(drawn.sort()).toEqual(["NG-26", "NG-27", "NG-28"]);

    // Keep the second drawn goal, not the highest-VP fallback.
    const keep = drawn[1];
    answer(G, keep);
    expect(G.log.some((entry) => entry.key === "outbreakGoalTopUp" && entry.power === "GE"
      && entry.args?.goal === keep)).toBe(true);

    drain(G);
    // 25.5 repeats the draw until the seat holds three NGs, so the small deck
    // is fully consumed; the picks were scored and the hand was cleared.
    expect(G.powers.GE.goals).toEqual([]);
    expect(G.powers.GE.outbreakGoalScores).toHaveLength(3);
  });

  test("a single drawn goal auto-keeps without a decision", () => {
    const G = fresh();
    G.powers.GE.goalDeck = ["NG-26"];
    G.powers.GE.goals = ["NG-27", "NG-28"];
    outbreak(G);
    // Only GE had a card; it was applied directly, so no breakout decision is
    // open for GE.
    expect(G.pending?.kind ?? "").not.toBe("outbreakGoal");
    drain(G);
    expect(G.powers.GE.outbreakGoalScores?.some((line) => line.goal === "NG-26")).toBe(true);
  });
});

describe("25.6 — the track boost is the player's choice", () => {
  test("the same track cannot be boosted twice, and the last track auto-applies", () => {
    const G = fresh();
    // 12 VP is 3 boosts whatever the stability modifier.
    G.powers.GE.vp = 12;
    G.powers.GE.stability = 3;
    const industry = G.powers.GE.industry;
    const manpower = G.powers.GE.manpower;
    outbreak(G);

    // GE is first in seat order, so its first boost decision is the first one.
    expect(G.pending?.kind).toBe("nationalWillBoost");
    expect(G.pending?.power).toBe("GE");
    expect(G.pending!.options.map((o) => o.id).sort()).toEqual(["industry", "manpower", "stability"]);

    answer(G, "industry");
    expect(G.powers.GE.industry).toBe(industry + 1);

    // Industry is spent; the second boost offers the other two.
    expect(G.pending?.kind).toBe("nationalWillBoost");
    expect(G.pending!.options.map((o) => o.id).sort()).toEqual(["manpower", "stability"]);

    answer(G, "manpower");
    expect(G.powers.GE.manpower).toBe(manpower + 1);

    // Only stability is left, so the third boost applies with no decision; the
    // next decision (if any) belongs to a later seat.
    if (G.pending !== null) {
      expect(G.pending.kind === "nationalWillBoost" && G.pending.power === "GE").toBe(false);
    }
    drain(G);
  });

  test("a maxed track is a legal boost that grants a bonus reserve army", () => {
    const G = fresh();
    G.powers.GE.vp = 12;
    G.powers.GE.stability = 3;
    // Max GE's industry so boosting it is the printed "already maxed out" case.
    G.powers.GE.industry = 7;
    const reserves = G.powers.GE.reserves.length;
    outbreak(G);

    expect(G.pending?.kind).toBe("nationalWillBoost");
    answer(G, "industry");
    expect(G.powers.GE.reserves.length).toBe(reserves + 1);
    expect(G.log.some((entry) => entry.key === "boostReserveArmy" && entry.power === "GE")).toBe(true);
    // 4.2: the counter is a reserve army, so it is charged against the
    // reserve-army row and never against GE's five standing-army counters.
    const gained = G.units[G.powers.GE.reserves[G.powers.GE.reserves.length - 1]];
    expect(gained.kind).toBe("reserveArmy");
    drain(G);
  });
});

describe("25.6.1 — the UK picks the on-map army for its EC", () => {
  /** The UK's on-map armies in the campaign setup (London and India). */
  const ukArmies = (G: ImperialElegyState): string[] =>
    Object.values(G.units)
      .filter((unit) => unit.owner === "UK" && unit.kind === "army" && unit.space)
      .map((unit) => unit.id);

  test("the UK chooses between its on-map armies", () => {
    const G = fresh();
    G.powers.UK.vp = 12;
    G.powers.UK.stability = 3;
    const armies = ukArmies(G);
    expect(armies.length).toBeGreaterThan(1);
    outbreak(G);

    // GE is silent (0 VP); the UK's EC host choice is the first decision.
    expect(G.pending?.kind).toBe("nationalWillEcHost");
    expect(G.pending?.power).toBe("UK");
    expect(G.pending!.options.map((o) => o.id))
      .toEqual(expect.arrayContaining(armies.map((id) => `unit:${id}`)));

    const chosenId = G.pending!.options[1].id;
    const chosen = chosenId.slice("unit:".length);
    const chosenSpace = G.units[chosen].space;
    answer(G, chosenId);

    const ec = Object.values(G.units).find((unit) => unit.owner === "UK" && unit.kind === "eliteCorps");
    expect(ec).toBeTruthy();
    expect(ec!.attachedTo).toBe(chosen);
    expect(ec!.space).toBe(chosenSpace);
    drain(G);
  });
});
