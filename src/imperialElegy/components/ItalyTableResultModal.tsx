/**
 * 22.1 / 22.3.1 — the public Italy-table result dialog.  Some results are
 * narrative (A Lost Dream, Uprising, the King's vacillation) and used to leave
 * only a log line; this reads `G.italyTableReport` so every seat sees the same
 * roll, DRM and printed result.
 */
import React from "react";
import type {ItalyTableReport} from "../types";
import {Modal, STAY_IN_ARCHIVE} from "./Modal";
import {bi} from "./boardHelpers";
import {ieT} from "./i18n";

export interface ItalyTableResultModalProps {
  report: ItalyTableReport | null;
  open: boolean;
  locale: "en" | "zh_CN";
  t: ReturnType<typeof ieT>;
  onClose: () => void;
  /** Report pane in the archive, without modal focus behavior. */
  inline?: boolean;
}

const signed = (value: number): string => (value > 0 ? `+${value}` : `${value}`);

export const ItalyTableResultModal = ({report, open, locale, t, onClose, inline = false}: ItalyTableResultModalProps) => (
  <Modal
    open={open && report !== null}
    dismissible
    presentation={inline ? "report" : "dialog"}
    locale={locale}
    title={report?.table === "kingdom"
      ? bi(locale, "Kingdom of Italy Table", "意大利王国表")
      : bi(locale, "Italian Minor Power Table", "意大利小国表")}
    onClose={inline ? STAY_IN_ARCHIVE : onClose}
    testId="ie-italy-table-modal"
    backdropTestId="ie-italy-table-backdrop"
    closeTestId="ie-italy-table-close"
    className="ie-italy-table-modal"
    footer={(
      <button type="button" className="ie-btn primary" data-testid="ie-italy-table-dismiss" onClick={onClose}>
        {bi(locale, "Got it", "知道了")}
      </button>
    )}
  >
    {report !== null && (
      <div className="ie-italy-table" data-testid="ie-italy-table">
        <header className="ie-italy-table-head">
          <div className="ie-italy-table-seat">{(t.seats as Record<string, string>)[report.power] ?? report.power}</div>
          <div className="ie-italy-table-result" data-testid="ie-italy-table-result">
            {locale === "zh_CN" ? report.resultZh : report.resultEn}
          </div>
        </header>
        <dl className="ie-italy-table-facts">
          <div>
            <dt>{bi(locale, "Die roll", "掷骰")}</dt>
            <dd data-testid="ie-italy-table-roll">{report.roll}</dd>
          </div>
          <div>
            <dt>{bi(locale, "DRM", "修正")}</dt>
            <dd data-testid="ie-italy-table-drm">{report.drm === 0 ? bi(locale, "none", "无") : signed(report.drm)}</dd>
          </div>
          <div>
            <dt>{bi(locale, "Modified result", "修正后")}</dt>
            <dd data-testid="ie-italy-table-total">{report.total}</dd>
          </div>
          <div>
            <dt>{bi(locale, "Turn", "回合")}</dt>
            <dd data-testid="ie-italy-table-turn">T{report.turn}</dd>
          </div>
        </dl>
        {report.drm === -2 && (
          <p className="ie-hint ie-warn ie-italy-table-note" data-testid="ie-italy-table-engine-default">
            {bi(locale,
              "Engine default: the Italy Flashpoint dominator's −2 DRM was applied automatically (22.1); the printed rule lets that player choose.",
              "引擎默认：意大利热点支配方的 −2 DRM 已自动应用（规则 22.1）；印刷规则原本由该玩家决定是否使用。")}
          </p>
        )}
      </div>
    )}
  </Modal>
);
