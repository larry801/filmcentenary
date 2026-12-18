/**
 * Rule 8.6 — the public MPIT / Alliance Resolution result dialog.  Both the
 * 20.9 end-phase step and an action-phase Alliance System / Shifting Alliances
 * event publish `G.allianceReport`; this renders every power's influence, the
 * raw dice, the shift and any 8.4 / tie note, and is dismissed per client by id.
 */
import React from "react";
import type {AllianceBox, AllianceResolutionReport, ItalyMpit} from "../types";
import {Modal} from "./Modal";
import {allianceBoxLabel, bi} from "./boardHelpers";
import type {IELocale, IEStrings} from "./i18n";
import {seatPowerName} from "./seatNames";

type Track = "te" | "ta" | "neutral";
type Direction = Track;

const TRACKS: readonly Track[] = ["te", "ta", "neutral"];

export interface AllianceResolutionResultModalProps {
  report: AllianceResolutionReport | null;
  open: boolean;
  locale: IELocale;
  t: IEStrings;
  auFormed: boolean;
  onClose: () => void;
}

const trackLabel = (locale: IELocale, track: Track): string =>
  track === "te"
    ? bi(locale, "Triple Entente", "协约国")
    : track === "ta"
      ? bi(locale, "Triple Alliance", "同盟国")
      : bi(locale, "Neutral", "中立");

const stepWord = (locale: IELocale, steps: number): string =>
  locale === "zh_CN" ? `${steps} 格` : `${steps} ${steps === 1 ? "box" : "boxes"}`;

/** One power (or unified Italy) row: influence, dice, direction and the box movement. */
const EntryBlock = ({
  locale,
  testId,
  name,
  influence,
  dice,
  totals,
  direction,
  plannedSteps,
  steps,
  blocked,
  from,
  to,
  tied,
  orderTotal,
}: {
  locale: IELocale;
  testId: string;
  name: string;
  influence: ItalyMpit;
  dice: ItalyMpit | null;
  totals: ItalyMpit;
  direction: Direction;
  plannedSteps: number;
  steps: number;
  blocked: boolean;
  from: AllianceBox;
  to: AllianceBox;
  tied: boolean;
  orderTotal?: number;
}) => {
  const present = TRACKS.filter((track) => influence[track] >= 1);
  return (
    <section className="ie-alliance-entry" data-testid={testId}>
      <header>
        <strong>{name}</strong>
        <strong>
          {trackLabel(locale, direction)} · {stepWord(locale, steps)}
        </strong>
      </header>
      <div>
        {bi(locale, "MPIT influence", "MPIT 影响力")}:
        {" "}
        {present.map((track) => `${trackLabel(locale, track)} ${influence[track]}`).join(" · ")}
        {orderTotal !== undefined && (
          <span className="ie-alliance-order"> ({bi(locale, "order total", "结算顺序合计")} {orderTotal})</span>
        )}
      </div>
      {dice === null ? (
        <div>
          {present.map((track) => `${trackLabel(locale, track)} ${totals[track]}`).join(" · ")}
          {" "}
          ({bi(locale, "automatic — no die", "自动偏移，无需掷骰")})
        </div>
      ) : (
        <div>
          {bi(locale, "Dice", "掷骰")}:
          {" "}
          {present
            .map((track) => `${trackLabel(locale, track)} ${dice[track]} + ${influence[track]} = ${totals[track]}`)
            .join(" · ")}
        </div>
      )}
      <div>
        {allianceBoxLabel(locale, from)} → {allianceBoxLabel(locale, to)}
        {blocked && (
          <> · {bi(locale, "Blocked (8.4 cap or track end)", "被 8.4 上限或轨道端点阻挡")}</>
        )}
      </div>
      {tied && (
        <div className="ie-alliance-note">
          {bi(locale, "Tie — the player chose the direction", "平局——由玩家选择偏移方向")}
        </div>
      )}
      {plannedSteps > steps && !blocked && (
        <div className="ie-alliance-note">
          {bi(locale, `The printed ${stepWord(locale, plannedSteps)} shift was shortened`, `按 8.6.1 应移 ${stepWord(locale, plannedSteps)}，实际只移了 ${stepWord(locale, steps)}`)}
        </div>
      )}
    </section>
  );
};

export const AllianceResolutionResultModal = ({
  report,
  open,
  locale,
  t,
  auFormed,
  onClose,
}: AllianceResolutionResultModalProps) => (
  <Modal
    open={open && report !== null}
    dismissible
    locale={locale}
    title={report === null
      ? ""
      : bi(locale, `Turn ${report.turn} · Alliance resolution`, `第 ${report.turn} 回合 · 同盟结算`)}
    onClose={onClose}
    testId="ie-alliance-resolution-modal"
    backdropTestId="ie-alliance-resolution-backdrop"
    closeTestId="ie-alliance-resolution-close"
    className="ie-alliance-resolution-modal"
    footer={(
      <button type="button" className="ie-btn primary" data-testid="ie-alliance-resolution-dismiss" onClick={onClose}>
        {bi(locale, "Got it", "知道了")}
      </button>
    )}
  >
    {report !== null && (
      <div className="ie-alliance-resolution" data-testid="ie-alliance-resolution">
        <p className="ie-alliance-source ie-muted">
          {report.source === "card"
            ? bi(locale, "Card event · rule 8.6", "卡牌事件 · 规则 8.6")
            : bi(locale, "End phase 20.9 · rule 8.6", "结束阶段 20.9 · 规则 8.6")}
        </p>
        {report.entries.map((entry) => (
          <EntryBlock
            key={entry.power}
            locale={locale}
            testId={`ie-alliance-resolution-${entry.power}`}
            name={seatPowerName(t, entry.power, locale, auFormed)}
            influence={entry.influence}
            dice={entry.dice}
            totals={entry.totals}
            direction={entry.direction}
            plannedSteps={entry.plannedSteps}
            steps={entry.steps}
            blocked={entry.blocked}
            from={entry.from}
            to={entry.to}
            tied={entry.tied}
            orderTotal={entry.orderTotal}
          />
        ))}
        {report.italy !== null && (
          <EntryBlock
            locale={locale}
            testId="ie-alliance-resolution-IT"
            name={bi(locale, "Italy", "意大利")}
            influence={report.italy.influence}
            dice={report.italy.dice}
            totals={report.italy.totals}
            direction={report.italy.direction}
            plannedSteps={report.italy.plannedSteps}
            steps={report.italy.steps}
            blocked={report.italy.blocked}
            from={report.italy.from}
            to={report.italy.to}
            tied={false}
          />
        )}
      </div>
    )}
  </Modal>
);
