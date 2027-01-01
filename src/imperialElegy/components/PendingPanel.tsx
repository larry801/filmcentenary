import React from "react";
import {ImperialElegyState, PendingOption, Power, SpaceId} from "../types";
import {spaceLabel} from "../constant/spaces";
import {IEBadge, IEPanel} from "./theme";
import {decidingText, ieT} from "./i18n";
import {BATTLE_STAGE, battleNoteText, bi, isPowerKey, minorPowerName} from "./boardHelpers";
import {CardChoice, CardChoiceFace} from "./CardChoice";
import {ConfirmButton} from "./ConfirmButton";
import {ScorePanel} from "./ScorePanel";
import {LogExport} from "./LogExport";
import {pendingOptionSafety} from "./pendingSafety";
import {BattleDrmList} from "./BattleDrmList";
import {BattleOddsTable} from "./BattleOddsTable";
import {pendingSituation} from "./cardSituation";
import {goalProgressLabel} from "./goalProgress";
import {SituationBlock} from "./SituationBlock";
import {battleDrmBreakdown, battleDrmTotals} from "../engine/combat";

/**
 * A decision that prints its own decline option (13.4.2's aid search, the treaty
 * and war windows) must not also get the generic one: two identical 拒绝 buttons.
 * `declinePending` resolves to a printed option for these ids too — pass/done/skip/
 * stay/stop (printed no-ops), fight/draw/continue/join (navalAvoid, bloodAndIron,
 * mineRetreat, minorAbandon) and decline/refuse (warPeace, minorAid, combatElite,
 * hydraulicRecoil, …). For combatElite/hydraulicRecoil the fallback picks the *first*
 * option, committing the elite or inflicting the loss.
 */
export const DECLINE_EQUIVALENT_OPTION_IDS: ReadonlySet<string> = new Set([
  "pass", "done", "skip", "stay", "stop", "fight", "draw", "continue", "join",
  "decline", "refuse",
]);

export const pendingDeclinesItself = (
  pending: {options?: readonly {id: string}[]} | null | undefined,
): boolean => (pending?.options ?? []).some((option) => DECLINE_EQUIVALENT_OPTION_IDS.has(option.id));

export interface PendingPanelProps {
  G: ImperialElegyState;
  pending: ImperialElegyState["pending"];
  canDecide: boolean;
  pendingKind: string | null;
  pendingPrompt: string;
  optionLabel: (o: PendingOption) => string;
  /** Printed face for a card or Goal option; null for the rest (spaces, powers, units, "continue", hidden bids). */
  optionFace?: (o: PendingOption) => CardChoiceFace | null;
  /** Button text for a card/Goal option, shown under its face. */
  optionAction?: (o: PendingOption) => string;
  canDecline: boolean;
  pendingSpaceTargets: SpaceId[];
  viewer: Power | null;
  locale: "en" | "zh_CN";
  t: ReturnType<typeof ieT>;
  jihadDecision: {allowed: boolean; markers: number} | null;
  jihadReason: string | undefined;
  /** Public goal counts, forwarded to the final score breakdown. */
  goalCounts?: Partial<Record<Power, number>>;
  /** Server match id for the full-log download filenames (undefined locally). */
  matchID?: string;
  doAction: (fn: () => void, describe?: {label: string; reason?: string}) => void;
  /** The live `confirmActions` preference; a disabled preference keeps one-click choices. */
  confirmActions?: boolean;
  moves: Record<string, (...args: any[]) => void>;
  /** Docked above the board: the panel is pinned in place while the board scrolls. */
  dock?: boolean;
  /** Raised as a dialog: its backdrop covers the map, so the option buttons are the answer rather than a highlighted space. */
  inModal?: boolean;
  /** Re-raise the decision dialog after 收起 folded it while the decision is owed; only the inline host passes it. */
  onExpand?: () => void;
}

/** Pinned instruction strip for a map-targeting step (battle, naval battle, move). */
export const TargetDock = ({title, body, cancelLabel, onCancel}: {
  title: string;
  body: string;
  cancelLabel: string;
  onCancel: () => void;
}) => (
  <div className="ie-dock-target" data-testid="ie-dock-target" role="status">
    <strong>{title}</strong>
    <span>{body}</span>
    <button type="button" className="ie-dock-toggle" data-testid="ie-dock-target-cancel" onClick={onCancel}>
      {cancelLabel}
    </button>
  </div>
);

/**
 * The decision itself, without the panel chrome. Two hosts render it — the Orders
 * panel (reports) and `DecisionModal` (this seat's decision) — so the buttons, test
 * ids and confirm wiring cannot drift.
 */
export const DecisionBody = ({
  G, pending, canDecide, pendingKind, pendingPrompt, optionLabel, optionFace, optionAction, canDecline,
  pendingSpaceTargets, viewer, locale, t, jihadDecision, jihadReason, goalCounts, matchID, doAction, moves,
  confirmActions = true, inModal = false,
}: Omit<PendingPanelProps, "dock">) => {
  // Card and Goal options show their printed face; a card offered in several modes
  // (A061/A066, the UK's two auction sides) keeps one face and one button per mode.
  const groups: {face: CardChoiceFace; options: PendingOption[]}[] = [];
  const rest: PendingOption[] = [];
  for (const o of pending?.options ?? []) {
    const face = optionFace ? optionFace(o) : null;
    if (face === null) {
      rest.push(o);
      continue;
    }
    const key = face.goal ? face.goal.id : face.card.id;
    const group = groups.find((entry) => (entry.face.goal ? entry.face.goal.id : entry.face.card.id) === key);
    if (group) group.options.push(o);
    else groups.push({face, options: [o]});
  }

  // Rule 18.2.1/19.5: the live battle's named modifiers and totals, computed once
  // for both side panels. A hand-written state may leave `battle` undefined, so the check is truthiness, not `=== null`.
  const liveBattle = G.battle ?? null;
  const battleDefender = liveBattle === null ? null : liveBattle.defenderNonPlayer ?? liveBattle.defender;
  const battleBreakdown = liveBattle === null ? null : battleDrmBreakdown(G, liveBattle);
  const battleTotals = liveBattle === null ? null : battleDrmTotals(G, liveBattle);

  // A decision that changes the setup lists what each choice does, e.g. the
  // six printed Franco-Prussian adjustments; the lines are public, so every
  // viewer of the panel reads them, not only the decider.
  const pendingDetails: readonly string[] = pending === null
    ? []
    : (locale === "zh_CN"
      ? pending.detailsZh ?? pending.details
      : pending.details) ?? [];

  // The options' own current situation: the same block the card inspector printed
  // before the play, now over the options the engine actually offered. Only the
  // deciding seat reads it — another seat's options are both redacted and not
  // this reader's question.
  const situation = pendingSituation(G, pending, viewer, locale);

  // National Goal picks show the deciding seat's live standing under each face,
  // the same sentence the end-phase Goal pick uses.  The 1870/1880 deck edit
  // (`scenarioGoalChoice`) removes a Goal from the deck, not keeps one, so it
  // carries no standing hint.
  const goalPick = pending !== null && (
    pending.kind === "startingGoal" || pending.kind === "goalChoice" || pending.kind === "outbreakGoal"
  );
  const goalProgress = (goalId: string): string =>
    goalPick && canDecide && pending !== null
      ? goalProgressLabel(G, pending.power, goalId, locale)
      : "";

  return (
    <>
      {!pending ? <div className="ie-muted">{t.noPending}</div> : (
        <div className={`ie-pending${canDecide ? " urgent" : ""}`} data-testid="ie-pending">
          <h4>{canDecide ? t.yourDecision : decidingText(t.seats[pending.power], locale)}</h4>
          <div className="ie-pending-kind" data-testid="ie-pending-kind">{pendingKind} · {t.pendingFor}: {t.seats[pending.power]}</div>
          <div className="ie-pending-prompt">{pendingPrompt}</div>
          {pendingDetails.length > 0 && (
            <ul className="ie-pending-details" data-testid="ie-pending-details">
              {pendingDetails.map((line, index) => (
                <li key={`${pending.id}-detail-${index}`}>{line}</li>
              ))}
            </ul>
          )}
          {situation !== null && (
            <SituationBlock
              situation={situation}
              locale={locale}
              title={bi(locale, "The board now", "当前局面")}
              testId="ie-pending-situation"
            />
          )}
          {canDecide ? (
            <>
              <div className="ie-section-title">{t.pendingOptions}</div>
              {groups.length > 0 && (
                <div className="ie-choice-grid" data-testid="ie-pending-cards">
                  {groups.map(({face, options}) => {
                    const id = face.goal ? face.goal.id : face.card.id;
                    const progress = face.goal ? goalProgress(face.goal.id) : "";
                    return (
                      <div key={id} className="ie-ng-choice-wrap">
                        <CardChoice
                          locale={locale}
                          face={face}
                          testId={`ie-pending-card-${id}`}
                          actions={options.map((o) => {
                            const safety = pendingOptionSafety(pending, o, locale);
                            // Several printed modes need the mode named on each button; a
                            // single use keeps a short verb under the face.
                            const label = options.length > 1 || optionAction === undefined || safety.confirm ? optionLabel(o) : optionAction(o);
                            return {
                              label,
                              testId: `ie-pending-option-${o.id}`,
                              title: safety.reason ?? optionLabel(o),
                              confirm: confirmActions && safety.confirm,
                              confirmLabel: bi(locale, `Confirm: ${label}`, `确认：${label}`),
                              onChoose: () => doAction(() => moves.resolvePending(o.id), {label: optionLabel(o)}),
                            };
                          })}
                        />
                        {progress && (
                          <div className="ie-ng-progress ie-muted" data-testid={`ie-pending-goal-progress-${id}`}>{progress}</div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
              {(rest.length > 0 || canDecline) && (
                <div className="ie-pending-options">
                  {rest.map((o) => {
                    const safety = pendingOptionSafety(pending, o, locale);
                    const label = optionLabel(o);
                    if (confirmActions && safety.confirm) {
                      return (
                        <ConfirmButton
                          key={o.id}
                          data-testid={`ie-pending-option-${o.id}`}
                          title={safety.reason}
                          confirm
                          confirmLabel={bi(locale, `Confirm: ${label}`, `确认：${label}`)}
                          onConfirm={() => doAction(() => moves.resolvePending(o.id), {label})}
                        >
                          {label}{safety.reason && <small className="ie-option-warning">{safety.reason}</small>}
                        </ConfirmButton>
                      );
                    }
                    return <button key={o.id} data-testid={`ie-pending-option-${o.id}`} onClick={() => doAction(() => moves.resolvePending(o.id), {label})}>
                      {label}{safety.reason && <small className="ie-option-warning">{safety.reason}</small>}
                    </button>;
                  })}
                  {canDecline && (() => {
                    const safety = pendingOptionSafety(pending, {id: "decline", label: t.decline}, locale);
                    if (confirmActions && safety.confirm) {
                      return (
                        <ConfirmButton
                          className="ie-btn secondary"
                          data-testid="ie-decline-generic"
                          title={safety.reason}
                          confirm
                          confirmLabel={bi(locale, `Confirm: ${t.decline}`, `确认：${t.decline}`)}
                          onConfirm={() => doAction(() => moves.declinePending(), {label: t.decline})}
                        >
                          {t.decline}
                        </ConfirmButton>
                      );
                    }
                    return <button className="ie-btn secondary" data-testid="ie-decline-generic" onClick={() => doAction(() => moves.declinePending(), {label: t.decline})}>{t.decline}</button>;
                  })()}
                </div>
              )}
            </>
          ) : <div className="ie-muted ie-mt-6">{t.waitingOther}</div>}
          {canDecide && pendingSpaceTargets.length > 0 && (
            <div className="ie-hint">
              {inModal
                // The dialog's backdrop covers the map: a highlighted space is
                // not clickable through it, so the hint names the buttons.
                ? bi(locale, "Choose one of the options above to answer.", "请在上方选项中选择以完成决策。")
                : bi(locale, "Click a highlighted space on the map to answer (click again to confirm if asked).",
                  "点击地图上的高亮空间作答（需要确认时再点一次）。")}
            </div>
          )}
        </div>
      )}
      {G.battle && (
        <div className="ie-battle" data-testid="ie-battle">
          <h4>{bi(locale, G.battle.kind === "naval" ? "Naval battle" : "Land battle", G.battle.kind === "naval" ? "海战" : "陆战")} · {spaceLabel(G.battle.from, locale)} → {spaceLabel(G.battle.to, locale)}</h4>
          <div>{t.seats[G.battle.attacker]} → {battleDefender === null ? "—" : isPowerKey(battleDefender) ? t.seats[battleDefender] : minorPowerName(locale, battleDefender)} · {bi(locale, "Step", "阶段")}: {BATTLE_STAGE[G.battle.stage] ? bi(locale, BATTLE_STAGE[G.battle.stage].en, BATTLE_STAGE[G.battle.stage].zh) : G.battle.stage}</div>
          {(G.battle.attackerRoll !== undefined || G.battle.defenderRoll !== undefined) && <div>{bi(locale, "Rolls", "掷骰")}: {G.battle.attackerRoll ?? "—"} / {G.battle.defenderRoll ?? "—"} · {bi(locale, "Diff", "差")} {G.battle.diff ?? "—"}</div>}
          <div>{bi(locale, "Losses", "损失")}: {G.battle.attackerLosses} / {G.battle.defenderLosses}</div>
          {/* The totals alone hid which printed clause produced them, so the
              live panel lists every named modifier for both sides. */}
          <div className="ie-battle-drms">
            <BattleDrmList
              side="attacker"
              breakdown={battleBreakdown ?? undefined}
              total={battleTotals?.attacker ?? G.battle.attackerDrm}
              locale={locale}
              live
              testId="ie-battle-drm-attacker"
            />
            <BattleDrmList
              side="defender"
              breakdown={battleBreakdown ?? undefined}
              total={battleTotals?.defender ?? G.battle.defenderDrm}
              locale={locale}
              live
              testId="ie-battle-drm-defender"
            />
          </div>
          {/* The DRM totals alone say nothing about what the dice can produce;
              the preview prices every printed CRT row until the dice are thrown. */}
          {G.battle.attackerRoll === undefined && <BattleOddsTable G={G} locale={locale}/>}
          {G.battle.notes.length > 0 && <div className="ie-muted" data-testid="ie-battle-notes">{G.battle.notes.map((note) => battleNoteText(locale, note)).join(", ")}</div>}
          {viewer === "OT" && jihadDecision !== null && (
            <div className="ie-inline" data-testid="ie-jihad-actions">
              <button className="ie-btn" data-testid="ie-use-jihad" disabled={jihadDecision.allowed !== true} title={jihadReason} onClick={() => doAction(() => moves.useJihad(), {label: t.useJihad, reason: jihadReason})}>
                {t.useJihad} ({jihadDecision.markers})
              </button>
            </div>
          )}
        </div>
      )}
      {G.result && (
        <div className="ie-mt-8" data-testid="ie-final-score">
          <IEBadge tone="warn">{t.gameOver}: {G.result.winners.map((p) => t.seats[p]).join(", ")}</IEBadge>
          <ScorePanel G={G} locale={locale} viewer={viewer} goalCounts={goalCounts}/>
          <LogExport G={G} locale={locale} matchID={matchID}/>
        </div>
      )}
    </>
  );
};

export const PendingPanel = (props: PendingPanelProps) => {
  const {canDecide, pendingKind, locale, t, dock = false, onExpand} = props;

  return (
    <IEPanel
      className={dock ? "ie-dock-panel" : ""}
      title={t.pending}
      // Folding this panel must not hide a decision the player owes: the
      // folded bar says so, and the badge names the kind of decision.
      collapsedHint={canDecide
        ? bi(locale, "A decision is waiting here — expand to answer it.", "这里有待决事项，展开以继续。")
        : undefined}
      actions={(
        <div className="ie-panel-actions">
          {pendingKind !== null && <IEBadge tone="warn">{pendingKind}</IEBadge>}
          {onExpand !== undefined && canDecide && (
            <button
              type="button"
              className="ie-btn secondary ie-mini"
              data-testid="ie-decision-expand"
              title={bi(locale, "Re-raise the decision dialog", "重新展开决策对话框")}
              onClick={onExpand}
            >
              {bi(locale, "Expand", "展开")}
            </button>
          )}
        </div>
      )}
    >
      <DecisionBody {...props} onExpand={undefined}/>
    </IEPanel>
  );
};
