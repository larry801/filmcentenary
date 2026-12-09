import React from "react";
import {Icon} from "./Icon";
import {CardDef} from "../constant/cards";
import {GoalDef} from "../constant/goals";
import {CardFace} from "./CardFace";
import {ConfirmButton} from "./ConfirmButton";
import {IELocale} from "./i18n";

/** Which printed face a choice draws. */
export type CardChoiceFace =
  | {card: CardDef; goal?: never}
  | {goal: GoalDef; card?: never};

export interface CardChoiceAction {
  /** Button text; the face already prints the card title. */
  label: string;
  /** Stable test id for the button. */
  testId: string;
  disabled?: boolean;
  selected?: boolean;
  title?: string;
  /** Arm this choice first: it is one-way (a discard, a loss, a final pick). */
  confirm?: boolean;
  /** Armed label; defaults to "Confirm: <label>" inside ConfirmButton. */
  confirmLabel?: string;
  onChoose: () => void;
}

export interface CardChoiceProps {
  locale: IELocale;
  /** The card or National Goal this choice is about. */
  face: CardChoiceFace;
  /** Stable test id for the wrapper, so the face itself is selectable. */
  testId: string;
  /** One button per legal way to use the card; printed alternatives get one button per mode. */
  actions: CardChoiceAction[];
}

/**
 * A required card/Goal choice: the printed face plus one button per way to use it.
 * A one-way choice (discard, loss, final pick) uses `ConfirmButton`, else a plain `<button>`.
 */
export const CardChoice = ({locale, face, testId, actions}: CardChoiceProps) => {
  const selected = actions.some((action) => action.selected === true);
  return (
    <article className={`ie-card ie-choice-card${selected ? " selected" : ""}`} data-testid={testId} data-card-id={face.goal ? face.goal.id : face.card.id}>
      {/* The face already prints the reader's language; the extra "English
          text" disclosure belongs to the inspector, not to a choice. */}
      {face.goal
        ? <CardFace goal={face.goal} locale={locale} showTranslation={false}/>
        : <CardFace card={face.card} locale={locale} showTranslation={false}/>}
      <div className="ie-card-actions">
        {actions.map((action) => action.confirm === true ? (
          <ConfirmButton
            key={action.testId}
            data-testid={action.testId}
            aria-pressed={action.selected}
            disabled={action.disabled}
            title={action.title}
            confirm
            confirmLabel={action.confirmLabel}
            onConfirm={action.onChoose}
          >
            {action.selected ? <Icon name="check" size={14}/> : null}{action.label}
          </ConfirmButton>
        ) : (
          <button
            key={action.testId}
            type="button"
            data-testid={action.testId}
            aria-pressed={action.selected}
            disabled={action.disabled}
            title={action.title}
            onClick={action.onChoose}
          >
            {action.selected ? <Icon name="check" size={14}/> : null}{action.label}
          </button>
        ))}
      </div>
    </article>
  );
};
