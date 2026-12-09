/**
 * The City of Light's after-roll report.
 *
 * H-FR-5 reads "Roll a die; if the result is less than or equal to the current
 * turn gain 1 City of Light point."  The roll used to end with only a log line,
 * so the table could miss the raw die, the CP the seat forgone, the modified
 * result and why it did or did not score.  The engine now keeps
 * `G.cityOfLightReport`; this dialog reads it from shared state, so every seat
 * raises the same report, and it is dismissible like the battle result.
 */
import React from "react";
import type {CityOfLightReport} from "../types";
import {Modal} from "./Modal";
import {bi} from "./boardHelpers";
import {ieT} from "./i18n";

export interface CityOfLightResultModalProps {
  report: CityOfLightReport | null;
  open: boolean;
  locale: "en" | "zh_CN";
  t: ReturnType<typeof ieT>;
  onClose: () => void;
}

const signed = (value: number): string => (value > 0 ? `-${value}` : "0");

export const CityOfLightResultModal = ({report, open, locale, t, onClose}: CityOfLightResultModalProps) => (
  <Modal
    open={open && report !== null}
    // A roll is a report, not a required choice: it can be dismissed.
    dismissible
    locale={locale}
    title={bi(locale, "The City of Light", "光之城")}
    onClose={onClose}
    testId="ie-city-of-light-modal"
    backdropTestId="ie-city-of-light-backdrop"
    closeTestId="ie-city-of-light-close"
    className="ie-city-of-light-modal"
    footer={(
      <button type="button" className="ie-btn primary" data-testid="ie-city-of-light-dismiss" onClick={onClose}>
        {bi(locale, "Got it", "知道了")}
      </button>
    )}
  >
    {report !== null && <CityOfLightResultBody report={report} locale={locale} t={t}/>}
  </Modal>
);

const CityOfLightResultBody = ({report, locale, t}: {
  report: CityOfLightReport;
  locale: "en" | "zh_CN";
  t: ReturnType<typeof ieT>;
}) => {
  const seatName = (t.seats as Record<string, string>)[report.power] ?? report.power;
  // The point cannot exceed the printed six, so a true `gained` may not have
  // moved the counter.  Say so instead of claiming a point that was not added.
  const atCap = report.gained && report.points === report.pointsBefore;
  const verdict = atCap
    ? bi(locale, "Already at the printed cap: no point added", "已达牌面上限：未增加点数")
    : report.gained
      ? bi(locale, "Gained 1 City of Light point", "获得 1 点“光之城”")
      : bi(locale, "No point gained", "未获得点数");
  return (
    <div className="ie-city-of-light" data-testid="ie-city-of-light">
      <header className="ie-city-of-light-head">
        <div className="ie-city-of-light-seat">{seatName}</div>
        <div
          className={`ie-city-of-light-verdict${report.gained && !atCap ? " is-hit" : ""}`}
          data-testid="ie-city-of-light-result"
        >
          {verdict}
        </div>
      </header>

      <dl className="ie-city-of-light-facts">
        <div>
          <dt>{bi(locale, "Die roll", "掷骰")}</dt>
          <dd data-testid="ie-city-of-light-roll">{report.roll}</dd>
        </div>
        <div>
          <dt>{bi(locale, "CP forgone", "放弃 CP")}</dt>
          <dd data-testid="ie-city-of-light-drm">
            {report.drm === 0 ? bi(locale, "none", "无") : signed(report.drm)}
          </dd>
        </div>
        <div>
          <dt>{bi(locale, "Modified result", "修正后")}</dt>
          <dd data-testid="ie-city-of-light-total">{report.total}</dd>
        </div>
        <div>
          <dt>{bi(locale, "Turn", "回合")}</dt>
          <dd data-testid="ie-city-of-light-turn">T{report.turn}</dd>
        </div>
        <div>
          <dt>{bi(locale, "Points", "点数")}</dt>
          <dd data-testid="ie-city-of-light-points">{report.points} / 6</dd>
        </div>
      </dl>

      {/* The comparison the card prints, stated literally: this is the line the
          table needs to see why the point was or was not gained. */}
      <p className="ie-city-of-light-compare" data-testid="ie-city-of-light-compare">
        {bi(
          locale,
          `${report.total} ≤ T${report.turn}: ${report.gained ? "point gained" : "no point"}`,
          `${report.total} ≤ T${report.turn}：${report.gained ? "得分" : "不得分"}`,
        )}
      </p>
      {atCap && (
        <p className="ie-city-of-light-cap" data-testid="ie-city-of-light-cap">
          {bi(locale, "The counter is already at 6.", "计数已为 6。")}
        </p>
      )}
    </div>
  );
};
