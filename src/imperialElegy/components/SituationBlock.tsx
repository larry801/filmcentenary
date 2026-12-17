/**
 * The "what is on the board" block shared by the card inspector and the decision
 * body. Both print the same lines for the same space or power, so the card that
 * is about to be played and the decision it opened cannot describe the board
 * differently. Free of MUI, so it server-renders.
 */
import React from "react";
import {ieStringsFor, type IELocale} from "./i18n";
import {bi} from "./boardHelpers";
import type {CardSituation, SituationGroup} from "./cardSituation";

export interface SituationBlockProps {
  situation: CardSituation;
  locale: IELocale;
  /** `title` heads the block; the card inspector and the decision body read differently. */
  title: string;
  /** Test id prefix: `ie-card-situation` or `ie-pending-situation`. */
  testId: string;
  /** Replaces the default "nothing qualifies" line (the effect preview's own wording). */
  emptyText?: string;
}

/** One decision's targets and their current situation, or a "nothing qualifies" line. */
export const SituationBlock = ({situation, locale, title, testId, emptyText}: SituationBlockProps) => (
  <section className="ie-card-situation" data-testid={testId}>
    <h3 className="ie-card-situation-title">{title}</h3>
    {situation.noTarget ? (
      <p className="ie-card-situation-empty" data-testid={`${testId}-none`}>
        {emptyText ?? bi(locale, "No space or power qualifies right now — the event has no effect.", "当前没有符合条件的地点或势力——事件无效果。")}
      </p>
    ) : situation.groups.map((group: SituationGroup) => (
      <div className="ie-card-situation-group" data-testid={`${testId}-${group.key}`} key={group.key}>
        {group.label !== null && <h4 className="ie-card-situation-branch">{group.label}</h4>}
        {group.decider !== null && (
          <p className="ie-card-situation-decider" data-testid={`${testId}-decider-${group.key}`}>
            {bi(locale, `${ieStringsFor(locale).seats[group.decider]} answers this one.`,
              `这一项由${ieStringsFor(locale).seats[group.decider]}作答。`)}
          </p>
        )}
        <ul className="ie-card-situation-lines">
          {group.lines.map((line) => <li key={`${group.key}-${line.key}`}>{line.text}</li>)}
        </ul>
      </div>
    ))}
  </section>
);
