/**
 * The roll that decided something, as a dismissible dialog.
 *
 * AU's Expand Citizenship, God Save the Tsar's railroad, the Italy–Ottoman
 * war and GW #2's Italy entry all cost CP or permanent position, so a toast
 * would be easy to miss mid-turn.  Same shell as the battle and City of Light
 * reports: `Modal` gives the backdrop, Esc, focus trap and the ✕ a report
 * deserves, while the sentence comes from the entry itself
 * (`logText`) and `rollNoticeDetails` adds the die and what it had to beat.
 */
import React from "react";
import type {RollLogEntry} from "./rollNotice";
import {rollNoticeDetails, rollNoticeTitle} from "./rollNotice";
import {logText} from "./logText";
import {bi} from "./boardHelpers";
import {Modal} from "./Modal";

export interface RollNoticeModalProps {
  entry: RollLogEntry;
  locale: "en" | "zh_CN";
  onClose: () => void;
}

export const RollNoticeModal = ({entry, locale, onClose}: RollNoticeModalProps) => {
  const details = rollNoticeDetails(entry, locale);
  return (
    <Modal
      open
      dismissible
      locale={locale}
      title={rollNoticeTitle(entry, locale)}
      onClose={onClose}
      testId="ie-roll-modal"
      backdropTestId="ie-roll-backdrop"
      closeTestId="ie-roll-close"
      className="ie-roll-modal"
      footer={(
        <button type="button" className="ie-btn primary" data-testid="ie-roll-dismiss" onClick={onClose}>
          {bi(locale, "Got it", "知道了")}
        </button>
      )}
    >
      <section className="ie-roll-result" data-testid={`ie-roll-${entry.key}`}>
        <p className="ie-roll-sentence">{logText(entry, locale)}</p>
        {details.length > 0 && (
          <dl className="ie-roll-facts">
            {details.map(({label, value}) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>
    </Modal>
  );
};
