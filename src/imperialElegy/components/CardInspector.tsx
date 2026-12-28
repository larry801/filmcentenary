/**
 * Modal card inspector: the zoomed view of a card or a National Goal.
 *
 * Free of MUI so it server-renders via `renderToStaticMarkup`. Shows the
 * locale's vector CardFace (never both languages), the card's operations and
 * one aggregated "cannot play" line; a footer toggle swaps in the printed scan
 * without pushing the operations or close control off screen.
 * A real dialog: `useFocusTrap`, Esc closes, focus returns to the opener.
 */
import {useCallback, useEffect, useRef, useState} from "react";
import type {MouseEvent, ReactNode} from "react";
import {CardDef} from "../constant/cards";
import {GoalDef} from "../constant/goals";
import {bi} from "./boardHelpers";
import {CardFace} from "./CardFace";
import {Icon} from "./Icon";
import {cardImageSrc} from "./preferences";
import type {CardFaceMode} from "./preferences";
import {ieStringsFor} from "./i18n";
import {cardDisplayName} from "./cardDisplay";
import type {CardSituation} from "./cardSituation";
import {SituationBlock} from "./SituationBlock";
import {useFocusTrap} from "./useFocusTrap";

export interface CardInspectorProps {
  open: boolean;
  onClose: () => void;
  locale: "en" | "zh_CN";
  face: {card: CardDef} | {goal: GoalDef};
  mode: CardFaceMode;
  /** All six operations for this card, rendered inside the inspector. */
  actions: ReactNode;
  /** Aggregated reasons the card cannot be played right now (may be empty). */
  unavailable?: string[];
  /**
   * The event's targets and their current situation, dry-run by the caller
   * (`cardSituation.ts`); null/absent for a card that asks nothing.
   */
  situation?: CardSituation | null;
  /**
   * What an autoplay event would do to the board right now (`cardSituation.ts#cardEffectPreview`):
   * a card that asks nothing but still changes state. Absent for every other card.
   */
  effect?: CardSituation | null;
  /** Live standing for a National Goal (ranked place or achievement status). */
  goalProgress?: string;
  /** Focus target restored on close; defaults to the element that opened the inspector. */
  returnFocus?: HTMLElement | null;
}

export const CardInspector = ({
  open,
  onClose,
  locale,
  face,
  mode,
  actions,
  unavailable,
  situation,
  effect,
  goalProgress,
  returnFocus,
}: CardInspectorProps) => {
  // `useFocusTrap` traps Tab, focuses the close button on open and restores the
  // opener. A stable handler reading `onClose` through a ref keeps frequent
  // parent re-renders from re-taking focus mid-dialog.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const handleEscape = useCallback(() => onCloseRef.current(), []);
  const dialogRef = useFocusTrap<HTMLElement>({active: open, onEscape: handleEscape});

  // A caller-named `returnFocus` wins: this effect is declared after the trap,
  // so its cleanup runs last.
  const returnFocusRef = useRef(returnFocus);
  returnFocusRef.current = returnFocus;
  // The scan replaces only the body; header, operations and close stay put.
  const [showingScan, setShowingScan] = useState(false);
  const faceId = "card" in face ? face.card.id : face.goal.id;
  // A different card (or a reopened panel) starts from the localized face.
  useEffect(() => {
    setShowingScan(false);
  }, [faceId, open]);
  useEffect(() => {
    if (!open || returnFocusRef.current === undefined) return;
    return () => {
      const target = returnFocusRef.current;
      if (!target || typeof target.focus !== "function") return;
      try {
        target.focus();
      } catch {
        // The node may have been detached while the dialog was open.
      }
    };
  }, [open]);

  if (!open) return null;

  const card = "card" in face ? face.card : undefined;
  const goal = "goal" in face ? face.goal : undefined;
  const data = goal ?? card!;
  const title = cardDisplayName(data, locale);
  const subtitle = goal
    ? `${goal.number} · ${goal.vp} VP`
    : `${card!.number === undefined ? "" : `${card!.number} · `}${card!.cp} CP`;
  const closeLabel = ieStringsFor(locale).close;
  // The aggregated line joins every reason, and the model can nest one inside
  // another: "Finish this impulse first" is the tail of "One card per
  // impulse; finish this impulse first", so both wordings printed the same
  // instruction twice.  A reason that another reason already contains adds
  // nothing to the one line and leaves it; the model's own array keeps every
  // entry, which the controls' titles read.
  const allReasons = [...new Set(unavailable ?? [])];
  const reasons = allReasons.filter((reason) =>
    !allReasons.some((other) => other !== reason && other.includes(reason)));
  const originalImage = card ? cardImageSrc(card.image) : null;
  const stopPropagation = (event: MouseEvent<HTMLElement>) => event.stopPropagation();

  return (
    <div
      className="ie-inspector-backdrop"
      data-testid="ie-card-inspector-backdrop"
      data-face-mode={mode}
      onClick={onClose}
    >
      <aside
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="ie-inspector"
        data-testid="ie-card-inspector"
        data-face-mode={mode}
        onClick={stopPropagation}
      >
        <header className="ie-inspector-header">
          <div className="ie-inspector-heading">
            <h2 className="ie-inspector-title">{title}</h2>
            <div className="ie-inspector-subtitle">{subtitle}</div>
          </div>
          <button
            type="button"
            className="ie-inspector-close"
            data-testid="ie-card-inspector-close"
            aria-label={closeLabel}
            title={bi(locale, "Close (Esc)", "关闭（Esc）")}
            onClick={onClose}
          >
            <Icon name="close" size={20}/>
          </button>
        </header>

        <div className="ie-card-inspector-body">
          {showingScan && originalImage !== null ? (
            <img
              className="ie-card-inspector-print"
              src={originalImage}
              alt={bi(locale, `Original printed card: ${title}`, `原版卡牌：${title}`)}
              data-testid="ie-card-inspector-image"
            />
          ) : goal ? (
            <CardFace locale={locale} goal={goal} showTranslation={false}/>
          ) : (
            <CardFace locale={locale} card={card!} showTranslation={false}/>
          )}
        </div>

        {goalProgress ? (
          <div className="ie-card-inspector-goal-progress" data-testid="ie-card-inspector-goal-progress">
            {goalProgress}
          </div>
        ) : null}

        <div className="ie-card-inspector-actions" data-testid="ie-card-inspector-actions">
          {actions}
        </div>

        {/* What the event would ask about, with the board's current state: the
            card's targets are computed at play time, so the caller dry-runs the
            handler and passes the lines. Absent when the card asks nothing. */}
        {situation !== undefined && situation !== null && (
          <SituationBlock
            situation={situation}
            locale={locale}
            title={bi(locale, "This card will ask about", "这张牌将涉及")}
            testId="ie-card-situation"
          />
        )}

        {/* An event that resolves itself still depends on the board: the caller
            describes the change from live state (`cardEffectPreview`). */}
        {effect !== undefined && effect !== null && (
          <SituationBlock
            situation={effect}
            locale={locale}
            title={bi(locale, "What this card would do now", "这张牌现在会带来的变化")}
            testId="ie-card-effect"
            emptyText={bi(locale,
              "Played now, this event would have no effect.",
              "现在打出此事件没有任何效果。")}
          />
        )}

        {originalImage !== null && (
          // One toggle naming what a tap gives you; the scan is only mounted
          // (and fetched) while shown.
          <button
            type="button"
            className="ie-btn secondary ie-card-inspector-original"
            data-testid="ie-card-inspector-original"
            aria-pressed={showingScan}
            title={showingScan
              ? bi(locale, "Back to the localized card face", "返回中文卡面")
              : bi(locale, "The printed card is in English", "印刷卡牌为英文原图")}
            onClick={() => setShowingScan((shown) => !shown)}
          >
            {showingScan
              ? bi(locale, "Localized face", "中文卡面")
              : bi(locale, "Original card image", "英文原图")}
          </button>
        )}

        {reasons.length > 0 ? (
          <div className="ie-card-inspector-unavailable" data-testid="ie-card-inspector-unavailable">
            {reasons.join(" · ")}
          </div>
        ) : null}
      </aside>
    </div>
  );
};
