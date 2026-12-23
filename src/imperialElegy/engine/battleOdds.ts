/**
 * The battle's outcome distribution, before the dice are rolled.
 *
 * Reads the same numbers `rollBattleDice` will use — `battleDrmTotals` (which
 * already folds in the committed elite bonus and the force-point edge) and
 * `crt` — and walks every attacker/defender face pair instead of guessing.  The
 * CRT is a step function of the difference, so the 36 (or fewer, once A080's
 * Machine Guns floor merges faces) pairs collapse into the printed rows.
 *
 * Never rolls and never mutates: a preview is a read of the live battle.  What it
 * cannot know until the dice happen is called out rather than guessed: the 19.4
 * mine dice are rolled per turn inside `resolveBattleRoll`, so an unrolled
 * minefield is flagged and not priced; 18.8's naval doubling and the trench +1
 * are applied because they are already fixed facts of this battle.
 */
import type {BattleState, ImperialElegyState} from "../types";
import {battleDrmTotals, crt, machineGunsApplies} from "./combat";
import {dieFaces} from "./diceOdds";

/** One printed result, keyed by the difference span that reaches it. */
export interface BattleOddsRow {
  /** The lowest/highest difference this row covers (already clamped to ±4). */
  min: number;
  max: number;
  attackerLosses: number;
  defenderLosses: number;
  victor: "attacker" | "defender";
  decisive: boolean;
  /** 0..1 share of the 36 face pairs. */
  probability: number;
}

export interface BattleOdds {
  /** The crop of face pairs the live battle can produce, in printed order. */
  rows: BattleOddsRow[];
  /** Share the attacker wins (difference 0 or better). */
  attackerWin: number;
  /** Share of either side's decisive result. */
  decisive: number;
  /** Step losses weighted by how likely the face pair is. */
  expectedAttackerLosses: number;
  expectedDefenderLosses: number;
  /** The attacker DRM total the preview used (same value the dice will add). */
  attackerDrm: number;
  defenderDrm: number;
  /** A080 turned on for a side: its faces below 3 count as 3. */
  machineGuns: {attacker: boolean; defender: boolean};
  /**
   * 19.4 mine hits already known to the loss total (rolled or recorded), and
   * whether the mine dice are still to come (the table cannot price them).
   */
  mines: number;
  minesPending: boolean;
}

/** The printed CRT spans, best for the attacker first; ±4 is the table's edge. */
const SPANS: readonly {min: number; max: number}[] = [
  {min: 4, max: Infinity},
  {min: 3, max: 3},
  {min: 2, max: 2},
  {min: 0, max: 1},
  {min: -1, max: -1},
  {min: -2, max: -2},
  {min: -3, max: -3},
  {min: -Infinity, max: -4},
];

/** The span a difference falls in. */
const spanOf = (difference: number): {min: number; max: number} => {
  const clamped = Math.max(-4, Math.min(4, difference));
  return SPANS.find((span) => clamped >= span.min && clamped <= span.max) ?? SPANS[SPANS.length - 1];
};

/**
 * The row's loss numbers for a span, with the same post-CRT adjustments
 * `rollBattleDice` applies: 18.8's naval doubling of the loser, the trench +1,
 * and the mine hits already rolled.
 */
const rowFor = (
  span: {min: number; max: number},
  battle: BattleState,
  mines: number,
): Pick<BattleOddsRow, "attackerLosses" | "defenderLosses" | "victor" | "decisive"> => {
  const difference = span.min === -Infinity ? -4 : span.min === 4 ? 4 : span.max;
  const result = crt(difference);
  let attackerLosses = result.attackerLosses;
  let defenderLosses = result.defenderLosses;
  if (result.decisive && battle.kind === "naval") {
    if (result.victor === "attacker") defenderLosses *= 2;
    else attackerLosses *= 2;
  }
  if (battle.trench) attackerLosses += 1;
  attackerLosses += mines;
  return {attackerLosses, defenderLosses, victor: result.victor, decisive: result.decisive};
};

/**
 * The full distribution for a live battle.  A battle that has already rolled
 * keeps its recorded dice; the preview is for the seat that still has to choose
 * (so callers hide it once `attackerRoll` is set), but the function itself stays
 * honest and would describe the same 36 pairs.
 */
export const battleOdds = (G: ImperialElegyState, battle: BattleState): BattleOdds => {
  const totals = battleDrmTotals(G, battle);
  // A hand-built fixture may omit `persistent`; A080 is a persistent flag, so a
  // missing one means "no Machine Guns" rather than a crash in `machineGunsApplies`.
  const attackerFloor = G.persistent?.machineGuns === true && machineGunsApplies(G, battle, "attacker") ? 3 : 1;
  const defenderFloor = G.persistent?.machineGuns === true && machineGunsApplies(G, battle, "defender") ? 3 : 1;
  // 19.4: the mine dice are rolled by `resolveBattleRoll` before the battle dice.
  // Until they are known, the table prices only the CRT and says so.
  const minefield = battle.notes.includes("minefield") && !battle.notes.includes("noMines");
  // `beginNavalBattle` seeds `mines: 0` on a key port, so "not yet rolled" is
  // tracked by `minesRolled`, not by the field being absent.
  const mines = Math.max(0, battle.mines ?? 0);
  const minesPending = minefield && battle.minesRolled !== true;

  const bySpan = new Map<string, {span: {min: number; max: number}; weight: number}>();
  let totalWeight = 0;
  for (const a of dieFaces(attackerFloor)) {
    for (const d of dieFaces(defenderFloor)) {
      const difference = a.value + totals.attacker - (d.value + totals.defender);
      const span = spanOf(difference);
      const key = `${span.min}:${span.max}`;
      const weight = a.weight * d.weight;
      const entry = bySpan.get(key);
      if (entry) entry.weight += weight;
      else bySpan.set(key, {span, weight});
      totalWeight += weight;
    }
  }

  const rows: BattleOddsRow[] = SPANS.filter((span) => bySpan.has(`${span.min}:${span.max}`))
    .map((span) => {
      const weight = bySpan.get(`${span.min}:${span.max}`)!.weight;
      return {
        min: span.min,
        max: span.max,
        ...rowFor(span, battle, mines),
        probability: totalWeight === 0 ? 0 : weight / totalWeight,
      };
    });

  return {
    rows,
    attackerWin: rows.reduce((sum, row) => sum + (row.victor === "attacker" ? row.probability : 0), 0),
    decisive: rows.reduce((sum, row) => sum + (row.decisive ? row.probability : 0), 0),
    expectedAttackerLosses: rows.reduce((sum, row) => sum + row.probability * row.attackerLosses, 0),
    expectedDefenderLosses: rows.reduce((sum, row) => sum + row.probability * row.defenderLosses, 0),
    attackerDrm: totals.attacker,
    defenderDrm: totals.defender,
    machineGuns: {
      attacker: attackerFloor === 3,
      defender: defenderFloor === 3,
    },
    mines,
    minesPending,
  };
};
