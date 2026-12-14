/**
 * 25.5 / 25.6 / 25.6.1 — the Outbreak Step's printed choices, via the live crisis
 * path (`crisisRoll`), which suspends on each instead of taking the deterministic
 * fallback:
 *
 * - 25.5: fewer than 3 NGs draws 3 and "choose one to keep";
 * - 25.6: "players can boost any track but cannot boost the same track twice";
 * - 25.6.1: a UK EC gained at the national will step attaches to an on-map army.
 *
 * Bots and direct `outbreakGreatWar` callers keep the deterministic pick.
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
  // Empty NG decks by default: 25.5 only tops up a seat whose deck has cards.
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

    const keep = drawn[1];
    answer(G, keep);
    expect(G.log.some((entry) => entry.key === "outbreakGoalTopUp" && entry.power === "GE"
      && entry.args?.goal === keep)).toBe(true);

    drain(G);
    // 25.5 repeats until the seat holds three NGs, so the small deck is consumed.
    expect(G.powers.GE.goals).toEqual([]);
    expect(G.powers.GE.outbreakGoalScores).toHaveLength(3);
  });

  test("a single drawn goal is still a visible, mandatory decision", () => {
    const G = fresh();
    G.powers.GE.goalDeck = ["NG-26"];
    G.powers.GE.goals = ["NG-27", "NG-28"];
    outbreak(G);
    expect(G.pending?.kind).toBe("outbreakGoal");
    expect(G.pending?.power).toBe("GE");
    expect(G.pending!.options.map((o) => o.id)).toEqual(["NG-26"]);
    expect(G.pending!.options[0].label).toContain("VP");
    expect(G.pending!.prompt).toContain("2/3");
    expect(G.pending!.prompt).toContain("Draw 1 National Goal");
    expect(G.pending!.promptZh).toContain("2/3");
    expect(G.pending!.promptZh).toContain("抽 1 张");
    expect(G.log.some((entry) => entry.key === "outbreakGoalShortDeck" && entry.power === "GE"
      && entry.args?.requested === 3 && entry.args?.available === 1)).toBe(true);

    answer(G, "NG-26");
    drain(G);
    expect(G.powers.GE.outbreakGoalScores?.some((line) => line.goal === "NG-26")).toBe(true);
    expect(G.log.some((entry) => entry.key === "outbreakGoalTopUp" && entry.power === "GE"
      && entry.args?.round === 1 && entry.args?.short === true)).toBe(true);
  });

  test("option labels include printed and partial VP in both languages", () => {
    const G = fresh();
    G.powers.GE.goalDeck = ["NG-08"];
    G.powers.GE.goals = ["NG-27", "NG-28"];
    outbreak(G);
    expect(G.pending?.kind).toBe("outbreakGoal");
    const option = G.pending!.options[0];
    expect(option.label).toBe("Unification (4 VP / 2 VP)");
    expect(option.labelZh).toBe("统一（4 VP / 2 VP）");
  });

  test("an empty NG deck is logged and scoring proceeds with the held goals", () => {
    const G = fresh();
    G.powers.GE.goalDeck = [];
    G.powers.GE.goals = ["NG-27", "NG-28"];
    outbreak(G);
    expect(G.pending?.kind ?? "").not.toBe("outbreakGoal");
    drain(G);
    expect(G.log.some((entry) => entry.key === "outbreakGoalDeckEmpty" && entry.power === "GE")).toBe(true);
    expect(G.log.some((entry) => entry.key === "outbreakGoalTopUp" && entry.power === "GE")).toBe(false);
    expect(G.powers.GE.outbreakGoalScores).toHaveLength(2);
  });

  test("each round shuffles, holds the draw out of the deck, and returns only unkept cards", () => {
    const G = fresh();
    const initialDeck = ["NG-26", "NG-27", "NG-28", "NG-29", "NG-30"];
    G.powers.GE.goalDeck = [...initialDeck];
    G.powers.GE.goals = ["NG-08"];
    outbreak(G);

    expect(G.pending?.kind).toBe("outbreakGoal");
    expect(G.powers.GE.goalDeck).toHaveLength(2);
    expect(G.powers.GE.goals).toEqual(["NG-08"]);
    expect(G.pending!.prompt).toContain("1/3");
    expect(G.pending!.prompt).toContain("2 more");
    expect(G.pending!.promptZh).toContain("还需补 2 张");
    expect(G.pending!.options.every((o) => /VP/.test(o.label) && /VP/.test(o.labelZh ?? ""))).toBe(true);
    expect(G.powers.GE.goals.length + G.powers.GE.goalDeck.length + G.pending!.options.length).toBe(6);

    const firstKeep = G.pending!.options[0].id;
    answer(G, firstKeep);
    expect(G.pending?.kind).toBe("outbreakGoal");
    expect(G.pending?.power).toBe("GE");
    expect(G.powers.GE.goals).toEqual(["NG-08", firstKeep]);
    expect(G.pending!.prompt).toContain("2/3");
    expect(G.pending!.prompt).toContain("1 more");
    expect(G.pending!.promptZh).toContain("还需补 1 张");
    expect(G.powers.GE.goals.length + G.powers.GE.goalDeck.length + G.pending!.options.length).toBe(6);

    const roundLogs = G.log.filter((entry) => entry.key === "outbreakGoalTopUp" && entry.power === "GE");
    expect(roundLogs).toHaveLength(1);
    expect(roundLogs[0].args?.round).toBe(1);
    expect(roundLogs[0].args?.drawn).toBe(3);
    const firstReturned = String(roundLogs[0].args?.returnedGoals ?? "").split(",").filter(Boolean);
    expect(firstReturned).toHaveLength(2);
    expect(firstReturned).not.toContain(firstKeep);
    expect(firstReturned).not.toContain("NG-08");

    const secondKeep = G.pending!.options[1].id;
    answer(G, secondKeep);
    drain(G);
    const scored = (G.powers.GE.outbreakGoalScores ?? []).map((line) => line.goal);
    expect(scored).toHaveLength(3);
    expect(scored).toEqual(expect.arrayContaining(["NG-08", firstKeep, secondKeep]));
    for (const kept of scored) expect(G.powers.GE.goalDeck).not.toContain(kept);
    const accounted = [...scored, ...G.powers.GE.goalDeck];
    expect(accounted.sort()).toEqual([...initialDeck, "NG-08"].sort());
    expect(G.log.filter((entry) => entry.key === "outbreakGoalTopUp" && entry.power === "GE")
      .map((entry) => entry.args?.round)).toEqual([1, 2]);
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

    expect(G.pending?.kind).toBe("nationalWillBoost");
    expect(G.pending?.power).toBe("GE");
    expect(G.pending!.options.map((o) => o.id).sort()).toEqual(["industry", "manpower", "stability"]);

    answer(G, "industry");
    expect(G.powers.GE.industry).toBe(industry + 1);

    expect(G.pending?.kind).toBe("nationalWillBoost");
    expect(G.pending!.options.map((o) => o.id).sort()).toEqual(["manpower", "stability"]);

    answer(G, "manpower");
    expect(G.powers.GE.manpower).toBe(manpower + 1);

    // Only stability is left, so the third boost applies with no decision.
    if (G.pending !== null) {
      expect(G.pending.kind === "nationalWillBoost" && G.pending.power === "GE").toBe(false);
    }
    drain(G);
  });

  test("a maxed track is a legal boost that grants a bonus reserve army", () => {
    const G = fresh();
    G.powers.GE.vp = 12;
    G.powers.GE.stability = 3;
    // Max GE's industry: the printed "already maxed out" case.
    G.powers.GE.industry = 7;
    const reserves = G.powers.GE.reserves.length;
    outbreak(G);

    expect(G.pending?.kind).toBe("nationalWillBoost");
    answer(G, "industry");
    expect(G.powers.GE.reserves.length).toBe(reserves + 1);
    expect(G.log.some((entry) => entry.key === "boostReserveArmy" && entry.power === "GE")).toBe(true);
    // 4.2: the counter is a reserve army, never one of GE's five standing armies.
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
