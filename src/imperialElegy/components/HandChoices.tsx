import React from "react";
import {ImperialElegyState, Power} from "../types";
import {GOALS_BY_ID} from "../constant/goals";
import {cardById} from "../engine/deck";
import {ieT} from "./i18n";
import {bi} from "./boardHelpers";
import {cardDisplayName, pinHomeCards} from "./cardDisplay";
import {CardChoice} from "./CardChoice";

/**
 * Card choices the rules require right now: the diplomacy home card, the
 * end-phase National Goal pick, the prep-phase stability discard and the
 * diplomacy card transfer, rendered in the pinned decision dock (`board.tsx`).
 * The home card and Goal pick show printed faces; the prep discard and the
 * diplomacy gift are draws, not picks, so they offer no per-card choice. The
 * optional stability discards still list the hand, marking which cards the
 * random draw may discard, so the player can judge the risk before acting.
 */
export interface HandChoicesProps {
  viewer: Power | null;
  me: ImperialElegyState["powers"][Power] | null;
  locale: "en" | "zh_CN";
  t: ReturnType<typeof ieT>;
  phase: string;
  canPhaseAct: boolean;
  /**
   * 9.1: the negotiation segment comes first, so home-card faces are not
   * offered until the table has finished negotiating.  Optional/defaults to
   * true so a direct caller rendering one choice keeps working.
   */
  homeReady?: boolean;
  hand: string[];
  ngChoices: string[];
  /**
   * Per-candidate progress strings keyed by goal id, computed from the
   * live game state; shown below each Goal card face to help the player decide.
   */
  ngChoiceMetrics?: Record<string, string>;
  /** Already-held goals with their current progress detail (no title). */
  heldGoalProgress?: Array<{id: string; progressLabel: string}>;
  doAction: (fn: () => void, describe?: {label: string; reason?: string}) => void;
  moves: Record<string, (...args: any[]) => void>;
}

/** Which kinds of card choice the rules put on screen right now. */
export interface HandChoiceAvailability {
  /** A rules-mandated choice is waiting (home card, National Goal). */
  required: boolean;
  /** An action the player may take but may also skip (stability discard). */
  optional: boolean;
}

/**
 * Split the card choices into mandatory and optional.  The distinction matters
 * for the dock: a required choice blocks it, an optional one must not read as
 * "you cannot continue until you pick".
 */
export const handChoiceAvailability = ({
  phase, canPhaseAct, me, ngChoices, viewer, hand, homeReady = true,
}: Pick<HandChoicesProps, "phase" | "canPhaseAct" | "me" | "ngChoices" | "viewer" | "hand" | "homeReady">): HandChoiceAvailability => {
  if (viewer === null || me === null) return {required: false, optional: false};
  const home = homeReady && phase === "diplomacy" && me.homeCards.length > 0 && me.selectedHomeCard === null;
  const goals = phase === "end" && ngChoices.length > 0;
  // The discard needs a legal card in hand, otherwise the dock announces an empty choice.
  const discard = phase === "prep" && canPhaseAct && !me.flags.prepStability &&
    hand.some((id) => isDiscardableForStability(id));
  // 10.4's separate UK action: discard a random card to flip India stable.
  const india = phase === "prep" && canPhaseAct && viewer === "UK" && me.indiaStable === false &&
    !me.flags.prepIndiaStability && hand.some((id) => isDiscardableForStability(id));
  return {required: home || goals, optional: discard || india};
};

/** Cards the prep stability discard may spend (not mandatory, not a home card). */
export const isDiscardableForStability = (id: string): boolean => {
  const card = cardById(id);
  return card.type !== "mandatory" && card.type !== "mandatoryResponse" && card.kind !== "home";
};

/** True when at least one card choice is on screen for this viewer. */
export const hasHandChoices = (props: Parameters<typeof handChoiceAvailability>[0]): boolean => {
  const {required, optional} = handChoiceAvailability(props);
  return required || optional;
};

/**
 * The hand as the optional stability discard sees it: every card is listed in
 * the tray's order, with the ones the random draw may discard kept apart from
 * the protected mandatory events and home cards. Read-only — the discard is
 * still a single random draw, never a per-card pick.
 */
const StabilityHandPreview = ({hand, locale, testIdPrefix}: {
  hand: string[];
  locale: "en" | "zh_CN";
  testIdPrefix: string;
}) => {
  const ordered = pinHomeCards(hand);
  const discardableCount = ordered.filter((id) => isDiscardableForStability(id)).length;
  return (
    <div className="ie-stability-hand" data-testid={testIdPrefix}>
      <div className="ie-section-title ie-stability-hand-title">
        {bi(locale,
          `Current hand · ${discardableCount} card(s) in the random discard pool`,
          `当前手牌 · 可随机弃 ${discardableCount} 张`)}
      </div>
      <ul className="ie-stability-hand-list">
        {ordered.map((id) => {
          const card = cardById(id);
          const discardable = isDiscardableForStability(id);
          const tag = discardable
            ? bi(locale, "May be discarded", "可能被弃")
            : card.kind === "home"
              ? bi(locale, "Kept · home", "保留 · 本土牌")
              : card.type === "mandatoryResponse"
                ? bi(locale, "Kept · mandatory response", "保留 · 强制响应")
                : bi(locale, "Kept · mandatory", "保留 · 强制牌");
          return (
            <li
              key={id}
              className={`ie-stability-hand-card${discardable ? " is-discardable" : " is-protected"}`}
              data-testid={`${testIdPrefix}-card-${id}`}
              data-card-id={id}
              data-discardable={discardable ? "true" : "false"}
            >
              <span className="ie-stability-hand-cp">{card.cp}</span>
              <span className="ie-stability-hand-name">{cardDisplayName(card, locale)}</span>
              <span className="ie-stability-hand-tag">{tag}</span>
            </li>
          );
        })}
      </ul>
      <div className="ie-hint">
        {bi(locale,
          "One card is drawn at random from the discardable cards; mandatory events and home cards stay.",
          "从可弃牌中随机抽 1 张弃掉；强制事件与本土牌不会被弃。")}
      </div>
    </div>
  );
};

export const HandChoices = (props: HandChoicesProps) => {
  const {
    viewer, me, locale, t, phase, canPhaseAct, homeReady = true, hand, ngChoices,
    ngChoiceMetrics, heldGoalProgress,
    doAction, moves,
  } = props;
  if (viewer === null || me === null) return null;

  // Once chosen the faces stay as the selection marker, but the dock no longer treats the step as open; 9.1 hides them entirely while negotiating.
  const showHome = homeReady && phase === "diplomacy" && me.homeCards.length > 0;
  const showGoals = phase === "end" && ngChoices.length > 0;
  const showDiscard = phase === "prep" && canPhaseAct && !me.flags.prepStability &&
    hand.some((id) => isDiscardableForStability(id));
  const showIndia = phase === "prep" && canPhaseAct && viewer === "UK" && me.indiaStable === false &&
    !me.flags.prepIndiaStability && hand.some((id) => isDiscardableForStability(id));
  if (!showHome && !showGoals && !showDiscard && !showIndia) return null;

  const chooseLabel = bi(locale, "Choose", "选择");
  // Only the prep discard may be skipped; the home card and the National Goal are mandatory, so their sections carry no "optional" wording.
  const optionalTag = bi(locale, "Optional", "可选");

  return (
    <div className="ie-dock-choices" data-testid="ie-hand-choices">
      {showHome && (
        <div className="ie-dock-choice" data-testid="ie-home-card-choice">
          <div className="ie-section-title">{t.chooseHome}:</div>
          <div className="ie-choice-grid">
            {me.homeCards.map((id) => {
              const chosen = me.selectedHomeCard === id;
              return (
                <CardChoice
                  key={id}
                  locale={locale}
                  face={{card: cardById(id)}}
                  testId={`ie-home-card-${id}`}
                  actions={[{
                    label: chosen ? bi(locale, "Chosen", "已选择") : chooseLabel,
                    testId: `ie-choose-home-${id}`,
                    selected: chosen,
                    disabled: !canPhaseAct || me.selectedHomeCard !== null,
                    onChoose: () => doAction(() => moves.chooseHomeCard(id), {label: `${t.chooseHome}: ${cardDisplayName(cardById(id), locale)}`}),
                  }]}
                />
              );
            })}
          </div>
        </div>
      )}

      {showGoals && (
        <div className="ie-dock-choice" data-testid="ie-goal-choice">
          <div className="ie-section-title">{bi(locale, "Draw three National Goals and keep one", "抽三张国家目标并保留一张")}</div>
          {heldGoalProgress && heldGoalProgress.length > 0 && (
            <details className="ie-held-goals" data-testid="ie-held-goals" open>
              <summary className="ie-muted ie-held-goals-summary">
                {bi(locale,
                  `Already held: ${heldGoalProgress.length} Goal${heldGoalProgress.length > 1 ? "s" : ""}`,
                  `已持有 ${heldGoalProgress.length} 张目标`)}
              </summary>
              <ul className="ie-held-goals-list">
                {heldGoalProgress.map(({id, progressLabel}) => {
                  const heldGoal = GOALS_BY_ID[id];
                  return (
                    <li key={id} className="ie-held-goals-item" data-testid={`ie-held-goal-${id}`}>
                      <span className="ie-held-goal-id">{id}</span>
                      {" "}
                      <span className="ie-held-goal-title">
                        {heldGoal ? (locale === "zh_CN" ? heldGoal.titleZh : heldGoal.title) : id}
                      </span>
                      {progressLabel && (
                        <>
                          {" — "}
                          <span className="ie-ng-progress ie-muted">{progressLabel}</span>
                        </>
                      )}
                    </li>
                  );
                })}
              </ul>
            </details>
          )}
          <div className="ie-choice-grid">
            {ngChoices.map((id) => {
              const goal = GOALS_BY_ID[id];
              const progressLabel = ngChoiceMetrics?.[id];
              return goal ? (
                <div key={id} className="ie-ng-choice-wrap">
                  <CardChoice
                    locale={locale}
                    face={{goal}}
                    testId={`ie-ng-card-${id}`}
                    actions={[{
                      label: bi(locale, "Keep this Goal", "保留此目标"),
                      testId: `ie-choose-goal-${id}`,
                      onChoose: () => doAction(() => moves.chooseGoal(id), {label: `${bi(locale, "Keep this Goal", "保留此目标")}: ${locale === "zh_CN" ? goal.titleZh : goal.title}`}),
                    }]}
                  />
                  {progressLabel && (
                    <div className="ie-ng-progress ie-muted" data-testid={`ie-ng-progress-${id}`}>{progressLabel}</div>
                  )}
                </div>
              ) : (
                <button key={id} className="ie-btn secondary" onClick={() => doAction(() => moves.chooseGoal(id), {label: `${bi(locale, "Keep this Goal", "保留此目标")}: ${id}`})}>
                  {id}
                </button>
              );
            })}
          </div>
          <div className="ie-hint">{bi(locale, "Continuing without a choice keeps the first Goal.", "未选择即继续时自动保留第一张目标。")}</div>
        </div>
      )}

      {showDiscard && (
        <div className="ie-dock-choice ie-dock-choice-optional" data-testid="ie-stability-discard">
          <div className="ie-section-title">
            {t.discardForStability}
            <span className="ie-choice-tag" data-testid="ie-stability-discard-optional">{optionalTag}</span>
          </div>
          <div className="ie-choice-grid">
            {/* The card is drawn at random, so there is one button and no
                per-card pick: choosing the card would contradict the rule.
                The preview only shows the hand and which cards are exposed. */}
            <button
              className="ie-btn"
              data-testid="ie-discard-random"
              onClick={() => doAction(
                () => moves.discardForStability(),
                {label: bi(locale, "Discard a random card for +1 stability", "随机弃 1 张牌换取 +1 稳定")},
              )}
            >
              {bi(locale, "Discard a random card", "随机弃 1 张牌")}
            </button>
          </div>
          <StabilityHandPreview hand={hand} locale={locale} testIdPrefix="ie-stability-discard-hand"/>
          {/* Skipping is a legal choice: the player can keep the card and
              simply press Ready / continue. */}
          <div className="ie-hint" data-testid="ie-stability-discard-hint">
            {bi(locale,
              "Mandatory events and home cards stay in your hand. To skip the discard and keep every card, press Ready.",
              "可选：从手牌中随机弃 1 张（强制事件与本土牌不会被弃）。也可跳过并保留全部手牌——直接点“准备完毕”继续即可。")}
          </div>
        </div>
      )}

      {showIndia && (
        <div className="ie-dock-choice ie-dock-choice-optional" data-testid="ie-india-stability-discard">
          <div className="ie-section-title">
            {t.discardForIndiaStability}
            <span className="ie-choice-tag" data-testid="ie-india-stability-discard-optional">{optionalTag}</span>
          </div>
          <div className="ie-choice-grid">
            <button
              className="ie-btn"
              data-testid="ie-india-discard-random"
              onClick={() => doAction(
                () => moves.discardForIndianStability(),
                {label: bi(locale, "Discard a random card to stabilise India", "随机弃 1 张牌使印度恢复稳定")},
              )}
            >
              {bi(locale, "Discard a random card", "随机弃 1 张牌")}
            </button>
          </div>
          <StabilityHandPreview hand={hand} locale={locale} testIdPrefix="ie-india-stability-discard-hand"/>
          <div className="ie-hint">
            {bi(locale,
              "Optional (10.4): flips the Indian Stability marker to its stable side. The card is drawn at random; mandatory events and home cards stay.",
              "可选（10.4）：把印度稳定标记翻到稳定面。随机弃 1 张牌；强制事件与本土牌不会被弃。")}
          </div>
        </div>
      )}
    </div>
  );
};
