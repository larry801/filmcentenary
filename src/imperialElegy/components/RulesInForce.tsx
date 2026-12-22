/**
 * The "Rules still in force" block at the head of the Log tab: one row per
 * permanent event whose key is live, with the card as a chip that opens the same
 * read-only inspector the log uses. The block is a `<details>` fold, open by
 * default (the summary names the block and its count); the inspector sits outside
 * the fold so collapsing never unmounts an open card.
 *
 * The list itself is derived by `inForceEvents.ts`; this file only decides the
 * markup. `data-testid`s differ from `LogList`'s (`ie-inforce-card-<id>`) so the
 * two lists can share a page without duplicate ids.
 */
import React from "react";
import {CARD_BY_ID} from "../engine/deck";
import {bi} from "./boardHelpers";
import {CardInspector} from "./CardInspector";
import {inForceEvents, provenanceLabel} from "./inForceEvents";
import type {CardFaceMode} from "./preferences";
import type {ImperialElegyState} from "../types";
import type {IELocale} from "./inForceEvents";

export interface RulesInForceProps {
  G: ImperialElegyState;
  locale: IELocale;
  mode?: CardFaceMode;
}

export const RulesInForce = ({G, locale, mode = "svg"}: RulesInForceProps) => {
  const [inspecting, setInspecting] = React.useState<string | null>(null);
  // `LogRegion` re-renders on every state change and the log is never trimmed, so
  // the scan is keyed to the bag and the log's identity rather than re-run blind.
  const events = React.useMemo(
    () => inForceEvents(G, locale),
    [G.persistent, G.log, locale],
  );
  if (events.length === 0) return null;

  const card = inspecting === null ? undefined : CARD_BY_ID[inspecting];

  return (
    <>
      <details className="ie-inforce-events" data-testid="ie-inforce-events" open>
        <summary className="ie-inforce-summary" data-testid="ie-inforce-summary">
          <h4>{bi(locale, "Rules still in force", "仍生效的永久事件")}</h4>
          <span className="ie-inforce-count">
            {bi(locale,
              `${events.length} ${events.length === 1 ? "rule" : "rules"}`,
              `${events.length} 条`)}
          </span>
        </summary>
        <ul>
          {events.map((event) => (
            <li key={event.key} data-testid={`ie-inforce-event-${event.key}`} data-provenance={event.provenance}>
              <button
                type="button"
                className="ie-inforce-card"
                data-testid={`ie-inforce-card-${event.cardId}`}
                data-card-id={event.cardId}
                aria-haspopup="dialog"
                aria-label={bi(locale, `Open ${event.title}`, `查看 ${event.title}`)}
                title={bi(locale, `Open ${event.title}`, `查看 ${event.title}`)}
                onClick={() => setInspecting(event.cardId)}
              >
                {event.title}
              </button>
              <span className="ie-inforce-provenance">{provenanceLabel(event, locale)}</span>
              <p className="ie-inforce-effect">{event.effect}</p>
            </li>
          ))}
        </ul>
      </details>
      {card !== undefined && (
        <CardInspector
          open
          onClose={() => setInspecting(null)}
          locale={locale}
          face={{card}}
          mode={mode}
          actions={
            <p className="ie-muted ie-log-card-note" data-testid="ie-inforce-card-note">
              {bi(locale,
                "Read-only card from the log. Its operations are in your hand while the card is yours to play.",
                "这是记录中的卡牌，仅供查看。卡牌在你手中时，操作按钮才会出现在手牌里。")}
            </p>
          }
        />
      )}
    </>
  );
};
