/**
 * The pre-roll previews are exact arithmetic, not a simulation: these suites pin
 * the face distributions, the battle's CRT walk (including A080's Machine Guns
 * floor and 18.8's naval doubling), and the crisis row's six faces.
 */
import type {Ctx} from "boardgame.io";
import type {BattleState, ImperialElegyState, Power} from "../types";
import {POWERS} from "../types";
import {setupImperialElegy} from "./setup";
import {placeUnit} from "./effects";
import {
  battleOdds,
} from "./battleOdds";
import {crisisOdds} from "./crisisOdds";
import {
  dieFaces,
  d6AtLeast,
  twoDiceAtLeast,
  needText,
  twoDiceNeedText,
  diffRangeText,
} from "./diceOdds";

const makeCtx = (): Ctx => ({
  playerID: "0",
  random: {Die: () => 3, Number: () => 1, Shuffle: (a: unknown[]) => a},
  events: {setPhase: () => undefined, setActivePlayers: () => undefined, endGame: () => undefined, endTurn: () => undefined},
  turn: 1,
  phase: "action",
} as unknown as Ctx);

const seat = (power: Power): string => String(POWERS.indexOf(power));

const fresh = (): ImperialElegyState => setupImperialElegy(makeCtx());

const landBattle = (over: Partial<BattleState> = {}): BattleState => ({
  kind: "land",
  attacker: "GE",
  defender: "FR",
  from: "berlin",
  to: "saxony",
  mainAttack: [],
  mainDefense: [],
  supportAttack: [],
  supportDefense: [],
  stage: "roll",
  supportSide: "attacker",
  attackerDrm: 0,
  defenderDrm: 0,
  attackerLosses: 0,
  defenderLosses: 0,
  decisive: false,
  notes: [],
  ...over,
});

describe("d6 arithmetic", () => {
  test("a plain d6 hits 4+ half the time and never below 1", () => {
    expect(d6AtLeast(4)).toBeCloseTo(0.5);
    expect(d6AtLeast(1)).toBe(1);
    expect(d6AtLeast(7)).toBe(0);
    expect([2, 3, 4, 5, 6].map((n) => Math.round(d6AtLeast(n) * 100))).toEqual([83, 67, 50, 33, 17]);
  });

  test("A080's floor moves the 1 and 2 faces onto 3", () => {
    const faces = dieFaces(3);
    expect(faces).toEqual([
      {value: 3, weight: 3},
      {value: 4, weight: 1},
      {value: 5, weight: 1},
      {value: 6, weight: 1},
    ]);
    // A floored die always clears 3+, and 4+ is still 3/6.
    expect(d6AtLeast(3, 3)).toBeCloseTo(1, 10);
    expect(d6AtLeast(4, 3)).toBeCloseTo(0.5);
    expect(d6AtLeast(1, 3)).toBe(1);
  });

  test("2d6 10+ is the pacification target's exact share", () => {
    expect(Math.round(twoDiceAtLeast(10) * 100)).toBe(17);
    expect(twoDiceAtLeast(2)).toBe(1);
    expect(twoDiceAtLeast(13)).toBe(0);
    expect(Math.round(twoDiceAtLeast(9) * 100)).toBe(28);
  });

  test("the wording helpers say impossible and guaranteed rather than 7+ / 0", () => {
    expect(needText(1, 1, "en")).toBe("always succeeds");
    expect(needText(7, 0, "zh_CN")).toBe("无法成功");
    expect(needText(4, 0.5, "zh_CN")).toBe("需 4+（约 50%）");
    expect(twoDiceNeedText(13, 0, "en")).toBe("cannot succeed");
    expect(twoDiceNeedText(9, 0.2777, "en")).toBe("2d6 9+ (~28%)");
    expect(diffRangeText(4, Infinity, "en")).toBe("4+");
    expect(diffRangeText(0, 1, "en")).toBe("0–1");
    expect(diffRangeText(-4, -Infinity, "zh_CN")).toBe("−4 或更低");
    expect(diffRangeText(-3, -3, "en")).toBe("−3");
  });
});

describe("battle odds", () => {
  test("equal DRMs price every printed CRT row and add up to 100%", () => {
    const G = fresh();
    const odds = battleOdds(G, landBattle());
    expect(odds.attackerDrm).toBe(0);
    expect(odds.defenderDrm).toBe(0);
    const total = odds.rows.reduce((sum, row) => sum + row.probability, 0);
    expect(total).toBeCloseTo(1, 10);
    // Differences from −5 to +5 in equal steps: 21/36 win, 15/36 lose.
    expect(Math.round(odds.attackerWin * 100)).toBe(58);
    // The rows carry the CRT's own losses.
    const plus4 = odds.rows.find((row) => row.min === 4)!;
    expect(plus4).toMatchObject({attackerLosses: 0, defenderLosses: 2, victor: "attacker", decisive: true});
    const minus4 = odds.rows.find((row) => row.min === -Infinity)!;
    expect(minus4).toMatchObject({attackerLosses: 2, defenderLosses: 0, victor: "defender", decisive: true});
    // A difference of 4 or more needs 5/1, 6/1 or 6/2: 3 of 36 pairs.
    expect(plus4.probability).toBeCloseTo(3 / 36, 6);
    expect(minus4.probability).toBeCloseTo(3 / 36, 6);
  });

  test("an attacker DRM edge shifts the distribution without recomputing the CRT", () => {
    const G = fresh();
    const dry = battleOdds(G, landBattle());
    const sharp = battleOdds(G, landBattle({attackerDrm: 2}));
    expect(sharp.attackerWin).toBeGreaterThan(dry.attackerWin);
    expect(sharp.attackerWin).toBeCloseTo(30 / 36, 6);
  });

  test("18.8 doubles the loser's losses in a decisive naval battle", () => {
    const G = fresh();
    const naval = battleOdds(G, landBattle({kind: "naval", attackerDrm: 4}));
    const plus4 = naval.rows.find((row) => row.min === 4)!;
    expect(plus4.defenderLosses).toBe(4);
    // A +4 edge leaves 21 of 36 pairs at difference 4 or better.
    expect(plus4.probability).toBeCloseTo(21 / 36, 6);
  });

  test("A080's floor is priced per side, and the summary says so", () => {
    const G = fresh();
    G.persistent.machineGuns = true;
    const equal = battleOdds(G, landBattle());
    expect(equal.machineGuns).toEqual({attacker: true, defender: true});
    // Both floored: 4 faces per side, so the 3 always ties and differences run
    // −3…+3; the attacker wins 24 of 36 weighted pairs (the merged 3 face carries
    // three times the weight of the others).
    expect(Math.round(equal.attackerWin * 100)).toBe(67);
    const total = equal.rows.reduce((sum, row) => sum + row.probability, 0);
    expect(total).toBeCloseTo(1, 10);
  });

  test("the trench adds one attacker loss to every row", () => {
    const G = fresh();
    const plain = battleOdds(G, landBattle());
    const trench = battleOdds(G, landBattle({trench: true}));
    for (const row of trench.rows) {
      const match = plain.rows.find((entry) => entry.min === row.min)!;
      expect(row.attackerLosses).toBe(match.attackerLosses + 1);
    }
  });

  test("mine dice still to come are flagged, rolled hits are priced in", () => {
    const G = fresh();
    const pending = battleOdds(G, landBattle({notes: ["minefield"], kind: "naval"}));
    expect(pending.minesPending).toBe(true);
    const rolled = battleOdds(G, landBattle({notes: ["minefield"], mines: 2, minesRolled: true, kind: "naval"}));
    expect(rolled.minesPending).toBe(false);
    expect(rolled.rows[0].attackerLosses).toBeGreaterThanOrEqual(2);
    const cancelled = battleOdds(G, landBattle({notes: ["minefield", "noMines"], minesRolled: true}));
    expect(cancelled.minesPending).toBe(false);
  });

  test("units on the board keep the preview honest about force points", () => {
    const G = fresh();
    const full = placeUnit(G, "GE", "army", "berlin", 2);
    const reduced = placeUnit(G, "FR", "army", "saxony", 1);
    const battle = landBattle();
    battle.mainAttack = [full.id];
    battle.mainDefense = [reduced.id];
    const odds = battleOdds(G, battle);
    // 2 FP vs 1 FP: the force-point edge lands in the attacker's total.
    expect(odds.attackerDrm).toBe(1);
    expect(odds.attackerWin).toBeGreaterThan(0.5);
  });
});

describe("crisis odds", () => {
  test("Impulsive Ruler's row names all six targets, one face each", () => {
    const odds = crisisOdds("IE-A105", 0);
    expect(odds.rowId).toBe("impulsiveLeader");
    expect(odds.cells).toHaveLength(6);
    for (const cell of odds.cells) expect(cell.probability).toBeCloseTo(1 / 6, 6);
    expect(odds.conferenceChance).toBe(0);
    expect(odds.warChance).toBe(1);
  });

  test("a +2 DRM on an Assassination row turns the low faces into conferences", () => {
    // 1–2 minority, 3–4 bordering, 5–6 conference; +2 → faces 3–6 are 5+.
    const odds = crisisOdds("IE-A017", 2);
    const conference = odds.cells.find((cell) => cell.outcome === "conference")!;
    expect(conference.faces).toEqual([3, 4, 5, 6]);
    expect(odds.warChance).toBeCloseTo(2 / 6, 6);
  });

  test("a spent conference rerolls, so the reachable faces renormalise", () => {
    const unused = crisisOdds("IE-A017", 0, {conferenceUsed: false});
    const used = crisisOdds("IE-A017", 0, {conferenceUsed: true});
    expect(used.cells.every((cell) => cell.outcome !== "conference")).toBe(true);
    expect(used.warChance).toBe(1);
    // Without the conference the two faces spread over the four outbreak faces.
    const minority = used.cells.find((cell) => cell.kind === "minorityNationality")!;
    expect(minority.probability).toBeCloseTo(2 / 4, 6);
    expect(unused.warChance).toBeCloseTo(4 / 6, 6);
  });

  test("the Balkan state's shuffled step-1 row keeps its conference faces", () => {
    const odds = crisisOdds("IE-A053", 0);
    expect(odds.rowId).toBe("powderKegStep1");
    expect(odds.conferenceChance).toBeCloseTo(2 / 6, 6);
  });
});

// keep the seat helper referenced for the fixtures that build wars later
void seat;
