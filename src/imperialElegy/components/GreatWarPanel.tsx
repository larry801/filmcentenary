import React from "react";
import {ImperialElegyState, Power, SpaceId} from "../types";
import {spaceLabel} from "../constant/spaces";
import {MINOR_POWER_HOMES} from "../constant/setup";
import {POWERS} from "../types";
import {cardById} from "../engine/deck";
import {IEBadge, IEPanel} from "./theme";
import {ieT} from "./i18n";
import {PHASE_LABEL, bi, gwImpulseReasonText} from "./boardHelpers";
import {cardDisplayName} from "./cardDisplay";
import {gwFinishImpulseProblem} from "../engine/gwImpulse";
import {RuleLink} from "./RuleRef";
import {ConfirmButton} from "./ConfirmButton";
import {gwNonPlayerWarTargets, type GwNonPlayerTargetInfo} from "../engine/gwNonPlayerWar";
import {offMapControlMarkers} from "../engine/scenario";
import {deployReserveLimit} from "../engine/limitedWar";
import {deployReserveHint} from "./reserveSummary";

export interface GreatWarPanelProps {
  gw: NonNullable<ImperialElegyState["gw"]>;
  G: ImperialElegyState;
  viewer: Power | null;
  me: ImperialElegyState["powers"][Power] | null;
  active: Power;
  phase: string;
  locale: "en" | "zh_CN";
  t: ReturnType<typeof ieT>;
  eliminated: boolean;
  pending: ImperialElegyState["pending"];
  isActive: boolean;
  selected: SpaceId | null;
  gwBudgetOrder: Power[];
  gwSlotLabel: (slot: Power | "bonus" | "IT" | "US" | null) => string;
  italyShowing: boolean;
  italyBox: string;
  italyBoxLabel: string;
  italyHow: string;
  gwTransferToValue: string;
  setGwTransferTo: (s: string) => void;
  gwTransferAmountValue: number;
  setGwTransferAmount: (n: number) => void;
  canGwTransfer: boolean;
  gwOrderSide: "te" | "ta" | null;
  gwOrderDraftValue: Power[];
  setGwOrderDraft: (order: Power[]) => void;
  canGwOrder: boolean;
  gwUsTransferTargets: Power[];
  gwUsTransferToValue: string;
  setGwUsTransferTo: (s: string) => void;
  canGwUsTransfer: boolean;
  gwSideAllies: Power[];
  canGwReveal: boolean;
  canGwDraft: boolean;
  canGwDeployHere: boolean;
  forcedGwCard: boolean;
  /** Whether irreversible controls arm before firing (preferences). */
  confirmActions: boolean;
  /** A bot seat, spectator or inactive hotseat seat sees the report only. */
  readOnly?: boolean;
  doAction: (fn: () => void, describe?: {label: string; reason?: string}) => void;
  moves: Record<string, (...args: any[]) => void>;
  onOpenReference?: (anchor: string) => void;
}

export const GreatWarPanel = (props: GreatWarPanelProps) => {
  const {
    gw, G, viewer, me, active, phase, locale, t,
    eliminated, pending, isActive, selected,
    gwBudgetOrder, gwSlotLabel,
    italyShowing, italyBox, italyBoxLabel, italyHow,
    gwTransferToValue, setGwTransferTo, gwTransferAmountValue, setGwTransferAmount,
    canGwTransfer, gwSideAllies, canGwReveal, canGwDraft, canGwDeployHere, forcedGwCard,
    gwOrderSide, gwOrderDraftValue, setGwOrderDraft, canGwOrder,
    gwUsTransferTargets, gwUsTransferToValue, setGwUsTransferTo, canGwUsTransfer,
    confirmActions, doAction, moves, onOpenReference, readOnly = false,
  } = props;
  // 26.1: after GW combat cards are flipped faceup, players may give them to
  // an alliance member.  The panel offers one gift; the engine owns legality.
  const [giftCard, setGiftCard] = React.useState("");
  const [giftTo, setGiftTo] = React.useState("");
  const [gwWarTarget, setGwWarTarget] = React.useState("");
  const myFaceupCombat = (gw.combatCardsInFront ?? [])
    .filter((entry) => entry.holder === viewer && entry.faceup)
    .map((entry) => entry.cardId);
  const canGwGift = Boolean(
    viewer !== null && !eliminated && pending === null && phase === "gwPlanning" && !readOnly &&
    myFaceupCombat.length > 0 && gwSideAllies.length > 0,
  );
  const giftCardValue = myFaceupCombat.includes(giftCard as never) ? giftCard : myFaceupCombat[0] ?? "";
  const giftToValue = gwSideAllies.includes(giftTo as Power) ? giftTo : gwSideAllies[0] ?? "";
  const offMapMarkers = offMapControlMarkers(G);
  // 32.4: the declaration list is derived from the engine's own gate, so the
  // dropdown can never offer a target the move refuses.
  /**
   * Why the seat cannot close its impulse yet (27.1–27.3): budget action owed, card
   * bonus pending or Exhaustion in hand.  It drives the inline hint — a grey button
   * with the reason only in a tooltip reads as a dead board.
   */
  const impulseProblem = viewer === null ? null : gwFinishImpulseProblem(G, viewer);
  const gwTargets = viewer !== null && phase === "gwManeuver" && isActive && !eliminated && pending === null && !readOnly
    ? gwNonPlayerWarTargets(G, viewer)
    : [];
  const gwWarTargetValue = gwTargets.some((target) => target.power === gwWarTarget)
    ? gwWarTarget
    : gwTargets[0]?.power ?? "";
  const selectedGwTarget = gwTargets.find((target) => target.power === gwWarTargetValue) ?? gwTargets[0];
  const gwDeployHint = viewer !== null && selected !== null
    ? deployReserveHint(G, viewer, selected, deployReserveLimit(G, viewer), locale)
    : undefined;
  const gwTargetLabel = (target: GwNonPlayerTargetInfo): string => {
    if (target.power === "IT") return bi(locale, "Italy", "意大利");
    const home = MINOR_POWER_HOMES[target.power];
    return home !== undefined ? spaceLabel(home, locale) : target.power;
  };

  return (
    <IEPanel title={`${t.greatWarMap} · GW ${gw.turn}`} actions={<IEBadge tone="warn">{PHASE_LABEL(t, phase)}</IEBadge>}>
      <div className="ie-gw" data-testid="ie-gw">
        <div className="ie-rule-ref-row">
          <RuleLink anchor="chart:colonial-great-wars" locale={locale} onOpenReference={onOpenReference}/>
        </div>
        <div className="ie-gw-stage-actions" data-testid="ie-gw-stage-actions">
        {phase === "gwPlanning" && viewer !== null && !eliminated && !readOnly && (
          <div className="ie-hint">
            {bi(locale, "All powers pick their GW card in planning; the table then starts maneuver.", "所有国家在计划阶段选择大战卡，然后进入机动。")}
            {canGwTransfer && (
              <span className="ie-inline" data-testid="ie-gw-transfer">
                <select className="ie-select" data-testid="ie-gw-transfer-to" value={gwTransferToValue} onChange={(e) => setGwTransferTo(e.target.value)} title={bi(locale, "Allied recipient", "受援盟友")}>
                  {gwSideAllies.map((power) => <option key={power} value={power}>{t.seats[power]}</option>)}
                </select>
                <input className="ie-select" data-testid="ie-gw-transfer-amount" type="number" min={1} max={1}
                  value={gwTransferAmountValue} onChange={(e) => setGwTransferAmount(Number(e.target.value))} title={bi(locale, "CP to transfer", "转交的 CP")}/>
                <button className="ie-btn" data-testid="ie-gw-transfer-submit" disabled={!canGwTransfer || gwTransferToValue === ""}
                  onClick={() => doAction(() => moves.gwTransferBudget(gwTransferToValue as Power, gwTransferAmountValue), {label: t.gwTransfer})}>{t.gwTransfer}</button>
              </span>
            )}
            {canGwOrder && gwOrderSide !== null && (
              // 25.7: each alliance sets its own impulse order at GW turn 0; the
              // draft starts in seat order and one submit sends the permutation.
              <span className="ie-inline" data-testid="ie-gw-order">
                <span className="ie-muted">{t.gwOrder}</span>
                {gwOrderDraftValue.map((power, index) => (
                  <span key={power} className="ie-inline" data-testid={`ie-gw-order-${power}`} data-index={index}>
                    <span>{t.seats[power]}</span>
                    <button type="button" className="ie-btn secondary ie-btn-xs" disabled={index === 0}
                      data-testid={`ie-gw-order-up-${power}`}
                      onClick={() => {
                        if (index === 0) return;
                        const next = [...gwOrderDraftValue];
                        [next[index - 1], next[index]] = [next[index], next[index - 1]];
                        setGwOrderDraft(next);
                      }}>↑</button>
                    <button type="button" className="ie-btn secondary ie-btn-xs" disabled={index === gwOrderDraftValue.length - 1}
                      data-testid={`ie-gw-order-down-${power}`}
                      onClick={() => {
                        if (index >= gwOrderDraftValue.length - 1) return;
                        const next = [...gwOrderDraftValue];
                        [next[index], next[index + 1]] = [next[index + 1], next[index]];
                        setGwOrderDraft(next);
                      }}>↓</button>
                  </span>
                ))}
                <button className="ie-btn" data-testid="ie-gw-order-submit"
                  onClick={() => doAction(() => moves.chooseGwOrder(gwOrderSide, gwOrderDraftValue), {label: t.gwOrderNow})}>{t.gwOrderNow}</button>
              </span>
            )}
            {canGwUsTransfer && (
              // 26.2: when the US is in the war it transfers one CP to an ally;
              // it has no seat, so a player on its side performs it.
              <span className="ie-inline" data-testid="ie-gw-us-transfer">
                <span className="ie-muted">{t.gwUsTransfer}</span>
                <select className="ie-select" data-testid="ie-gw-us-transfer-to" value={gwUsTransferToValue}
                  onChange={(e) => setGwUsTransferTo(e.target.value)} title={bi(locale, "Allied recipient", "受援盟友")}>
                  {gwUsTransferTargets.map((power) => <option key={power} value={power}>{t.seats[power]}</option>)}
                </select>
                <button className="ie-btn" data-testid="ie-gw-us-transfer-submit" disabled={gwUsTransferToValue === ""}
                  onClick={() => doAction(() => moves.gwUsTransferBudget(gwUsTransferToValue as Power, 1), {label: t.gwUsTransfer})}>{t.gwUsTransfer}</button>
              </span>
            )}
            {canGwReveal && (
              <button className="ie-btn secondary" data-testid="ie-gw-reveal" onClick={() => doAction(() => moves.gwRevealCombat(), {label: t.gwReveal})}>{t.gwReveal}</button>
            )}
          </div>
        )}
        {phase === "gwManeuver" && isActive && !eliminated && pending === null && !readOnly && gwTargets.length > 0 && (
          <div className="ie-inline" data-testid="ie-gw-declare-nonplayer">
            <span className="ie-muted">{bi(locale, "Rule 32.4: declare war on a neutral non-player power", "规则 32.4：向中立非玩家势力宣战")}</span>
            <select className="ie-select" data-testid="ie-gw-declare-nonplayer-target"
              value={gwWarTargetValue} onChange={(e) => setGwWarTarget(e.target.value)}>
              {gwTargets.map((target) => <option key={target.power} value={target.power}>{gwTargetLabel(target)}</option>)}
            </select>
            <ConfirmButton className="ie-btn" data-testid="ie-gw-declare-nonplayer-submit"
              confirm={confirmActions}
              confirmLabel={bi(locale, "Confirm: declare war (32.4)", "确认：宣战（32.4）")}
              disabled={gwWarTargetValue === ""}
              onConfirm={() => {
                if (gwWarTargetValue === "") return;
                doAction(() => moves.gwDeclareWarOnNonPlayer(gwWarTargetValue),
                  {label: bi(locale,
                    `Declare war on ${selectedGwTarget !== undefined ? gwTargetLabel(selectedGwTarget) : gwWarTargetValue}`,
                    `向${selectedGwTarget !== undefined ? gwTargetLabel(selectedGwTarget) : gwWarTargetValue}宣战`)});
              }}>
              {t.declareWar}
            </ConfirmButton>
          </div>
        )}
        {phase === "gwManeuver" && isActive && !eliminated && pending === null && !readOnly && (
          <div className="ie-inline">
            <button className="ie-btn" data-testid="ie-gw-draft" title={t.draftArmies} disabled={!canGwDraft}
              onClick={() => doAction(() => moves.gwDraft(selected!), {label: `${t.gwDraft}${selected ? ` · ${spaceLabel(selected, locale)}` : ""}`})}>{t.gwDraft}{selected ? ` · ${spaceLabel(selected, locale)}` : ""}</button>
            <button className="ie-btn" data-testid="ie-gw-deploy" title={bi(locale, "Deploy reserves here for 1 CP: up to half your industry, three at most (15.2.3/27.5).", "在此部署预备军（1 CP）：最多为工业值的一半，上限 3 支（15.2.3/27.5）。")} disabled={!canGwDeployHere}
              onClick={() => doAction(() => moves.gwDeploy(selected!), {label: t.gwDeploy})}>{t.gwDeploy}</button>
            {gwDeployHint !== undefined && <span className="ie-hint" data-testid="ie-gw-deploy-hint">{gwDeployHint}</span>}
            {canGwReveal && (
              <button className="ie-btn secondary" data-testid="ie-gw-reveal" onClick={() => doAction(() => moves.gwRevealCombat(), {label: t.gwReveal})}>{t.gwReveal}</button>
            )}
            {G.gw?.impulse?.bonusPending && <span className="ie-hint">{bi(locale, "Immediate card bonus: choose a different non-land-battle action.", "即时卡牌奖励：选择另一种非陆战行动。")}</span>}
            {!G.gw?.impulse?.bonusPending && impulseProblem !== null && (
              <span className="ie-hint" data-testid="ie-gw-impulse-hint">{gwImpulseReasonText(locale, impulseProblem)}</span>
            )}
          </div>
        )}
        {phase === "gwManeuver" && isActive && !selected && <div className="ie-hint">{bi(locale, "Select a space on the map, then draft there.", "先在地图上选择空间，然后在此征召。")}</div>}
        {phase === "gwManeuver" && !isActive && viewer !== null && <div className="ie-muted">{t.waitingOther}</div>}
        </div>
        <details className="ie-war-fold" data-testid="ie-gw-report">
          <summary className="ie-war-fold-summary">
            {bi(locale, "Sides, budgets & order", "阵营、预算与顺序")}
            <span className="ie-war-fold-hint">
              {" · "}{bi(locale, "GW", "大战")} {gw.turn} · {gw.order.map((slot) => gwSlotLabel(slot)).join(" → ")}
            </span>
          </summary>
          <h3>{bi(locale, "Belligerents", "参战阵营")}</h3>
          <div className="ie-gw-sides">
            <div><strong>{bi(locale, "Triple Entente", "协约国")}:</strong> {gw.te.map((p) => t.seats[p]).join(", ") || "—"}</div>
            <div><strong>{bi(locale, "Triple Alliance", "同盟国")}:</strong> {gw.ta.map((p) => t.seats[p]).join(", ") || "—"}</div>
            <div><strong>{t.neutral}:</strong> {gw.neutrals.map((p) => t.seats[p]).join(", ") || "—"}</div>
          </div>
          {offMapMarkers.length > 0 && (
            <div className="ie-gw-offmap" data-testid="ie-gw-offmap-markers">
              <strong>{bi(locale, "Off-map control markers", "离图控制标记")}:</strong>{" "}
              {offMapMarkers.map((marker) => (
                <span key={marker.key} data-testid={`ie-gw-offmap-marker-${marker.key}`} data-power={marker.power}>
                  {locale === "zh_CN" ? marker.nameZh : marker.name} ({t.seats[marker.power]})
                </span>
              ))}
            </div>
          )}
          <div className="ie-gw-order">
            <strong>{bi(locale, "Maneuver order", "机动顺序")}</strong>
            {gw.order.map((slot, index) => (
              <span key={`${index}-${String(slot)}`} className={`ie-gw-slot${slot === active ? " active" : ""}${slot === "bonus" ? " bonus" : ""}`}>{gwSlotLabel(slot)}</span>
            ))}
          </div>
          <h3>{bi(locale, "War budgets · CP", "战争预算 · CP")}</h3>
          <div className="ie-budget-grid">
            {gwBudgetOrder.map((p) => (
              <div key={p} className={`ie-budget${p === viewer ? " mine" : ""}${p === active ? " active" : ""}`}>
                <span>{t.seats[p]}</span>
                <b>{G.powers[p].gwBudget ?? 0}</b>
              </div>
            ))}
          </div>
          {(gw.usIn || gw.italyIn || gw.usSurrendered || gw.italySurrendered) && (
            <div className="ie-muted" data-testid="ie-gw-majors">
              {(["US", "IT"] as const)
                .filter((major) => (major === "US" ? gw.usIn || gw.usSurrendered : gw.italyIn || gw.italySurrendered))
                .map((major) => {
                  const label = major === "US" ? bi(locale, "US", "美国") : bi(locale, "Italy", "意大利");
                  const surrendered = major === "US" ? gw.usSurrendered : gw.italySurrendered;
                  const stability = major === "US" ? gw.usStability : gw.italyStability;
                  const budget = major === "US" ? gw.usBudget : gw.italyBudget;
                  return (
                    <span key={major} data-testid={`ie-gw-major-${major}`} data-surrendered={String(Boolean(surrendered))}>
                      {surrendered
                        ? `${label}: ${bi(locale, "surrendered", "已投降")}`
                        : `${label}: ${bi(locale, "stability", "稳定度")} ${stability}/3 · CP ${budget}${major === "IT" ? ` · ${bi(locale, "alliance track", "联盟轨道")} ${italyBoxLabel}` : ""}`}
                    </span>
                  );
                })
                .reduce<React.ReactNode[]>((acc, node, index) => (index === 0 ? [node] : [...acc, " · ", node]), [])}
            </div>
          )}
        </details>
        <details className="ie-war-fold" data-testid="ie-gw-front-fold" open={(gw.combatCardsInFront ?? []).length > 0 || canGwGift}>
          <summary className="ie-war-fold-summary">
            {bi(locale, "GW combat cards in front", "阵前大战战斗牌")}
            <span className="ie-war-fold-hint"> · {(gw.combatCardsInFront ?? []).length}</span>
          </summary>
          {italyShowing && !gw.italyIn && !gw.italySurrendered && (
            <div className="ie-muted" data-testid="ie-gw-italy-track" data-box={italyBox}>
              {bi(locale, "Italy", "意大利")}: {italyBoxLabel} · {italyHow}
            </div>
          )}
          <div className="ie-gw-front" data-testid="ie-gw-combat-cards-in-front">
          {(gw.combatCardsInFront ?? []).length === 0 ? (
            <div className="ie-muted" data-testid="ie-gw-combat-cards-in-front-empty">{bi(locale, "None", "无")}</div>
          ) : (
            <div className="ie-gw-front-list">
              {(gw.combatCardsInFront ?? []).map((entry, index) => {
                const card = cardById(entry.cardId);
                const title = cardDisplayName(card, locale);
                const stateLabel = entry.faceup ? bi(locale, "Face up", "明置") : bi(locale, "Face down", "暗置");
                return (
                  <div key={`${entry.cardId}-${index}`} className={`ie-gw-front-card ${entry.faceup ? "faceup" : "facedown"}`}
                    data-testid={`ie-gw-in-front-${entry.cardId}`} data-holder={entry.holder} data-faceup={String(entry.faceup)}>
                    <span className="ie-gw-front-title">{title}</span>
                    <span className="ie-gw-front-holder">{t.seats[entry.holder]}</span>
                    <span className={`ie-gw-front-state${entry.faceup ? " faceup" : " facedown"}`}>{stateLabel}</span>
                  </div>
                );
              })}
            </div>
          )}
          {canGwGift && (
            <span className="ie-inline" data-testid="ie-gw-gift">
              <select className="ie-select" data-testid="ie-gw-gift-card" value={giftCardValue}
                onChange={(e) => setGiftCard(e.target.value)} title={bi(locale, "Faceup combat card to give", "要赠予的明置战斗牌")}>
                {myFaceupCombat.map((cardId) => <option key={cardId} value={cardId}>{cardDisplayName(cardById(cardId), locale)}</option>)}
              </select>
              <select className="ie-select" data-testid="ie-gw-gift-to" value={giftToValue}
                onChange={(e) => setGiftTo(e.target.value)} title={bi(locale, "Allied recipient", "受赠盟友")}>
                {gwSideAllies.map((power) => <option key={power} value={power}>{t.seats[power]}</option>)}
              </select>
              <button className="ie-btn" data-testid="ie-gw-gift-submit" disabled={giftCardValue === "" || giftToValue === ""}
                onClick={() => doAction(() => moves.gwGiftCombatCard(giftToValue as Power, giftCardValue), {label: t.gwGift})}>{t.gwGift}</button>
            </span>
          )}
          </div>
        </details>
        {gw.lastColonialWar && (
          <div data-testid="ie-gw-winter"><strong>{t.gwWinterStep}:</strong> {bi(locale, "Africa", "非洲")} {gw.lastColonialWar.africa ?? "—"} · {bi(locale, "Asia", "亚洲")} {gw.lastColonialWar.asia ?? "—"}</div>
        )}
        {phase === "gwWinter" && <div className="ie-hint">{bi(locale, "Winter resolves automatically: blockade, colonial war, then the next GW turn.", "冬季自动结算：封锁、殖民战争，然后进入下一个大战回合。")}</div>}

      </div>
    </IEPanel>
  );
};
