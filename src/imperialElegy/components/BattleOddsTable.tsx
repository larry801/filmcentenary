/**
 * The pre-roll battle table: what each die difference does to both sides.
 *
 * The live battle panel already lists the two DRM totals; this block answers
 * the question the totals do not — what the dice can produce.  It reads
 * `engine/battleOdds.ts` (the same `crt` and DRM totals `rollBattleDice` uses)
 * and disappears once the dice are recorded, so it is a preview, never a
 * second copy of the result.
 */
import React from "react";
import type {ImperialElegyState} from "../types";
import {battleOdds} from "../engine/battleOdds";
import {diffRangeText, oddsPercent} from "../engine/diceOdds";
import {bi} from "./boardHelpers";

type Locale = "en" | "zh_CN";

const lossText = (attacker: number, defender: number): string => `${attacker} / ${defender}`;

const expected = (value: number): string => (Math.round(value * 10) / 10).toFixed(1);

export interface BattleOddsTableProps {
  G: ImperialElegyState;
  locale: Locale;
}

/** The CRT's expected results under the live DRMs, one printed row each. */
export const BattleOddsTable = ({G, locale}: BattleOddsTableProps) => {
  const battle = G.battle;
  if (battle === null) return null;
  const odds = battleOdds(G, battle);
  const decisiveTag = (decisive: boolean): string =>
    decisive ? bi(locale, " (dec.)", "（决）") : "";
  const victorText = (victor: "attacker" | "defender"): string =>
    victor === "attacker" ? bi(locale, "Attacker", "攻方") : bi(locale, "Defender", "守方");
  return (
    <section className="ie-battle-odds" data-testid="ie-battle-odds">
      <div className="ie-battle-odds-head">
        <span>{bi(locale, "Before the dice", "掷骰前")}</span>
        <span className="ie-battle-odds-totals">
          {bi(locale, "DRM", "修正")} {odds.attackerDrm} / {odds.defenderDrm}
        </span>
      </div>
      <table>
        <thead>
          <tr>
            <th scope="col">{bi(locale, "Diff", "差值")}</th>
            <th scope="col">{bi(locale, "Att / Def losses", "攻损／守损")}</th>
            <th scope="col">{bi(locale, "Winner", "胜方")}</th>
            <th scope="col">{bi(locale, "Chance", "概率")}</th>
          </tr>
        </thead>
        <tbody>
          {odds.rows.map((row) => (
            <tr key={`${row.min}:${row.max}`} data-testid={`ie-battle-odds-row-${row.min}`} data-decisive={row.decisive ? "true" : "false"}>
              <td className="ie-battle-odds-diff">{diffRangeText(row.min, row.max, locale)}</td>
              <td className="ie-battle-odds-losses">{lossText(row.attackerLosses, row.defenderLosses)}</td>
              <td>{victorText(row.victor)}{decisiveTag(row.decisive)}</td>
              <td className="ie-battle-odds-chance">{oddsPercent(row.probability)}%</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="ie-battle-odds-summary" data-testid="ie-battle-odds-summary">
        <span>{bi(locale, "Attacker wins", "攻方胜率")} {oddsPercent(odds.attackerWin)}%</span>
        <span>{bi(locale, "Decisive", "决定性")} {oddsPercent(odds.decisive)}%</span>
        <span>{bi(locale, "Expected losses att/def", "期望损失 攻／守")} {expected(odds.expectedAttackerLosses)} / {expected(odds.expectedDefenderLosses)}</span>
      </div>
      {(odds.minesPending || odds.mines > 0) && (
        <div className="ie-battle-odds-note" data-testid="ie-battle-odds-mines">
          {odds.minesPending
            ? bi(locale, "19.4 mines roll before the dice: each hit adds one attacker loss, so attacker losses are at least these plus the mine hits.",
              "19.4 的水雷在骰子之前掷：每次命中给攻方加 1 步损失，表中攻方损失不含尚未已知的水雷。")
            : bi(locale, `19.4 mine hits already rolled: ${odds.mines}, included in the attacker column.`,
              `19.4 已掷出的水雷命中：${odds.mines}，已计入攻方一列。`)}
        </div>
      )}
      <div className="ie-battle-odds-note">
        {bi(locale, "Support and combat cards still to play change these DRMs; the dice decide the rest.",
          "仍未宣布的支援与战斗牌会改变这些修正；其余由骰子决定。")}
      </div>
    </section>
  );
};
