import React from "react";
import type {LogEntry} from "../types";
import {bi} from "./boardHelpers";
import {industrializationText, type LogLocale} from "./logText";
import {Modal, STAY_IN_ARCHIVE} from "./Modal";

interface IndustrializationResultModalProps {
  entries: readonly LogEntry[];
  locale: LogLocale;
  onClose: () => void;
  /** Report pane in the archive, without modal focus behavior. */
  inline?: boolean;
}

export const IndustrializationResultModal = ({entries, locale, onClose, inline = false}: IndustrializationResultModalProps) => (
  <Modal
    open
    dismissible
    presentation={inline ? "report" : "dialog"}
    locale={locale}
    title={bi(locale, `Turn ${entries[0].turn} · Industrialization`, `第 ${entries[0].turn} 回合 · 工业化结算`)}
    onClose={inline ? STAY_IN_ARCHIVE : onClose}
    testId="ie-industrialization-modal"
    closeTestId="ie-industrialization-close"
    className="ie-industrialization-modal"
    footer={(
      <button type="button" className="ie-btn primary" data-testid="ie-industrialization-dismiss" onClick={onClose}>
        {bi(locale, "Got it", "知道了")}
      </button>
    )}
  >
    {entries.map(entry => {
      const {power, card, outcome, change, calculation, note} = industrializationText(entry, locale);
      return (
        <section className="ie-industry-result" key={entry.id} data-testid={`ie-industrialization-${entry.power}`}>
          <header>
            <strong>{power}</strong>
            <strong className={entry.args?.success ? "is-hit" : "is-miss"}>{outcome}</strong>
            <span>{change}</span>
          </header>
          <div>{card} · {calculation}</div>
          {note && <div className="ie-industry-note">{note}</div>}
        </section>
      );
    })}
  </Modal>
);
