import React from "react";
import {Icon} from "./Icon";
import {ImperialElegyState, Power, POWERS} from "../types";
import {CardDef} from "../constant/cards";
import {GoalDef} from "../constant/goals";
import {GOALS_BY_ID} from "../constant/goals";
import {cardById} from "../engine/deck";
import {CP_CHAIN_MAX_CARDS, cpChainLastCard} from "../engine/economy";
import {industryRoll} from "../engine/characteristics";
import {d6AtLeast, needText} from "../engine/diceOdds";
import {IEChip} from "./theme";
import {ieT} from "./i18n";
import {RESPONSE_REASON_TEXT, bi, gwImpulseReasonText} from "./boardHelpers";
import {gwCardProblem} from "../engine/gwImpulse";
import {CardFace} from "./CardFace";
import {CardInspector} from "./CardInspector";
import {Modal} from "./Modal";
import {CardChoiceFace} from "./CardChoice";
import {cardEffectPreview, cardSituation} from "./cardSituation";
import {CardFaceMode, cardImageSrc, readConfirmActions} from "./preferences";
import {RuleLink} from "./RuleRef";
import {ConfirmButton} from "./ConfirmButton";
import {cardAvailability, cardTypeIcon, type CardAvailability} from "./cardAvailability";
import {cardDisplayName, pinHomeCards} from "./cardDisplay";
import {goalProgressDetail} from "./goalProgress";
import {stepCyclic, swipeDirection} from "./sheetGesture";

export interface HandTrayProps {
  connected?: boolean;
  /** Live `confirmActions` preference (the Display menu writes it). */
  confirmActions?: boolean;
  /**
   * The desktop card strip: one line per card, its two printed plays in place,
   * everything else in the inspector. Off for the static suites, which want the
   * whole operation list on the row.
   */
  compact?: boolean;
  /**
   * The desktop bottom bar draws the hand as a fan of card faces: the printed
   * face, its CP and name on a plate, and the two printed plays floating over
   * the card's lower edge while hovered or focused. A tap pins the card open
   * to its full body (face, enlarge, every operation). The phone dock keeps
   * the ledger rows, so this is only passed by the board's desktop bar.
   */
  fan?: boolean;
  G: ImperialElegyState;
  viewer: Power | null;
  me: ImperialElegyState["powers"][Power] | null;
  locale: "en" | "zh_CN";
  t: ReturnType<typeof ieT>;
  phase: string;
  isActive: boolean;
  eliminated: boolean;
  pending: ImperialElegyState["pending"];
  canActionCard: boolean;
  isBelligerent: boolean;
  war: ImperialElegyState["war"];
  forcedCardIds: string[];
  hand: string[];
  saveList: string[];
  /** 9.1.3: the response cards this seat has reserved for their printed windows (optional so older embeds/tests compile). */
  reservedList?: string[];
  /** 11.0: the cards this seat has shown to the table (or to one power). */
  shownCards: string[];
  /** 11.0: the private shows addressed to this seat, for the read-only list. */
  cardsShownToMe: {card: string; from: Power}[];
  responseInHand: boolean;
  responseWindow: boolean;
  chainNonEmpty: boolean;
  chainSpendable: number;
  chainCap: number;
  chainReady: boolean;
  chainDisabledReason: string | undefined;
  cpBudget: () => number;
  doAction: (fn: () => void, describe?: {label: string; reason?: string}) => void;
  moves: Record<string, (...args: any[]) => void>;
  handChoicesHint: string | null;
  cardFaceMode: CardFaceMode;
  open: boolean;
  onToggleOpen: () => void;
  /**
   * True below 768 px: the row stays one line and its operations stay in the
   * CardInspector; a desktop row draws them inline.
   */
  isPhone?: boolean;
  /**
   * A seat the bot drives: its board is read-only, so its rows never offer an
   * operation (Save in particular is legal outside the seat's own impulse).
   */
  isBotViewer?: boolean;
  /**
   * A decision is owed (phone redesign): the sheet shows a compact peek line
   * instead of the hand so the map target it asks about stays visible.
   */
  decisionPeek?: boolean;
  /**
   * The peek line's text: the board names the deciding seat while another
   * player's decision is open; the default asks the reader to answer it.
   */
  decisionPeekLabel?: string;
  /**
   * Draw every card's operations inline. The board never sets this: a tap on a
   * row opens the CardInspector. It exists for embeds and rules-level suites.
   */
  expandAll?: boolean;
  /** Mobile third drawer position: peek (closed), half (open), full (expanded). */
  expanded?: boolean;
  onToggleExpanded?: () => void;
  onOpenReference?: (anchor: string) => void;
  /**
   * Desktop closed drawer: hidden and off-canvas, so take it out of the tab
   * order and the accessibility tree too. A phone's dock is always live.
   */
  inert?: boolean;
  /**
   * The desktop floating strip draws the cards alone: no tray header, so the
   * fan rises straight from the map's bottom edge. The host owns the way in
   * and out (a stack chip when folded, a close chip when open), and the card
   * panel itself stays mounted, so a folded hand keeps the card it had open.
   */
  bare?: boolean;
}

/**
 * The hand tray: on desktop the second left drawer, on a phone the dock's Hand
 * body.  A card is one row: CP value, name, type and whether it can be played
 * now; a desktop row also draws every operation inline (play for CP, event,
 * response, industrialization, CP chain, Save) while a phone row keeps them in
 * the inspector one tap away. `expandAll` (embeds, rules-level suites) draws the
 * operations inline everywhere.
 */
export const HandTray = (props: HandTrayProps) => {
  const {
    G, viewer, me, locale, t, phase, isActive, eliminated, pending, canActionCard, isBelligerent, war,
    forcedCardIds, hand, saveList, reservedList = [], cardsShownToMe,
    responseInHand, responseWindow, chainNonEmpty, chainSpendable, chainCap,
    chainReady, chainDisabledReason, cpBudget, doAction, moves, handChoicesHint,
    cardFaceMode, open, onToggleOpen, expanded = false, onToggleExpanded, decisionPeek = false,
    decisionPeekLabel,
    onOpenReference, expandAll = false, isPhone = false, isBotViewer = false, compact = false,
    fan = false, inert = false, bare = false,
  } = props;
  const [inspector, setInspector] = React.useState<{face: CardChoiceFace; key: string} | null>(null);
  const [openedCard, setOpenedCard] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!open || pending || decisionPeek || G.result || G.battle) setInspector(null);
    if (openedCard && !hand.includes(openedCard)) setOpenedCard(null);
  }, [open, pending, decisionPeek, G.result, G.battle, openedCard, hand]);
  /** 11.0: the card whose "show to others" target picker is open (table or one power). */
  const [showPickerFor, setShowPickerFor] = React.useState<string | null>(null);
  // Reads the saved preference on mount; the board passes the live one so the
  // Display menu can flip it, and a lone tray still gets the stored value.
  const storedConfirm = React.useMemo(() => readConfirmActions(), []);
  const confirmActions = props.confirmActions ?? storedConfirm;
  /**
   * 25.1 discards every action and home card at the outbreak, so from the Great
   * War on there is no hand to count and no 12.14 chain (the action phase never
   * returns); the tray still carries the seat's Great War card and its goals.
   */
  const gwActive = G.gw?.active === true;
  /**
   * 26.0/27.2: the Great War card is played from its own slot (`me.gwCard`),
   * never the hand, so the hand's ordinary operations would refuse it; the tray
   * block and the inspector share this test and draw the GW controls instead.
   */
  const isGwSlotCard = (id: string): boolean =>
    G.gw?.active === true &&
    (phase === "gwPlanning" || phase === "gwManeuver") &&
    me?.gwCard === id;
  // An inspector is a read view of a face still on screen: a hand card lives in
  // `hand`, the Great War card in `me.gwCard`, a National Goal on the mat. Hand
  // membership alone would close the GW dialog in the commit that opened it.
  React.useEffect(() => {
    if (inspector === null || !("card" in inspector.face)) return;
    if (!hand.includes(inspector.key) && !isGwSlotCard(inspector.key)) setInspector(null);
  }, [G.gw?.active, hand, inspector, me, phase]);
  // A shown card, a phase change or a seat handover invalidates an open picker.
  React.useEffect(() => {
    if (showPickerFor !== null && (phase !== "diplomacy" || !hand.includes(showPickerFor))) {
      setShowPickerFor(null);
    }
  }, [hand, phase, showPickerFor]);

  // The hand as the fan draws it (home cards first): arrow keys and the
  // horizontal swipe walk this same order, so the next card is the one the fan
  // would show next. The displayed order is a ring: the ends wrap around.
  const orderedHand = React.useMemo(() => pinHomeCards(hand), [hand]);
  const trayRef = React.useRef<HTMLElement | null>(null);
  const refocusPinned = React.useRef(false);
  const stepCard = React.useCallback((direction: -1 | 1) => {
    if (openedCard === null) return;
    const next = stepCyclic(orderedHand, openedCard, direction);
    if (next === openedCard) return;
    refocusPinned.current = true;
    setOpenedCard(next);
  }, [openedCard, orderedHand]);
  React.useEffect(() => {
    if (!refocusPinned.current) return;
    refocusPinned.current = false;
    const head = trayRef.current?.querySelector<HTMLElement>(".ie-card.expanded .ie-card-open");
    head?.focus({preventScroll: true});
  }, [openedCard]);

  // Only the desktop fan's pinned card is a browsable view: a folded strip, an
  // `expandAll` embed or another host's ledger body keeps its own controls.
  const pinnedCard = fan && !expandAll && open && !decisionPeek && openedCard !== null;
  const stepBlocked = Boolean(pending) || Boolean(G.result) || Boolean(G.battle) ||
    showPickerFor !== null || inspector !== null;

  // Left/right arrows step the pinned card. The map's own arrow roving and the
  // tablists `preventDefault` first, so `defaultPrevented` leaves those alone;
  // a dialog behind which a card may be pinned also owns the keys.
  React.useEffect(() => {
    if (!pinnedCard || stepBlocked) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      const target = event.target as HTMLElement | null;
      if (target !== null && typeof target.closest === "function" && target.closest(
        "input, textarea, select, [contenteditable]:not([contenteditable='false']), [role='combobox'], [role='listbox']",
      ) !== null) return;
      if (document.querySelector('[aria-modal="true"]') !== null) return;
      event.preventDefault();
      stepCard(event.key === "ArrowRight" ? 1 : -1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pinnedCard, stepBlocked, stepCard]);

  // A horizontal pointer drag across the pinned card steps it too: the same
  // arithmetic as the phone dock's swipe (`swipeDirection`), in either direction.
  const swipeStart = React.useRef<{pointerId: number; x: number; y: number} | null>(null);
  const onCardPointerDown = (event: React.PointerEvent<HTMLElement>) => {
    if (!pinnedCard || stepBlocked || event.button !== 0) return;
    const target = event.target as Element | null;
    if (target !== null && typeof target.closest === "function" && target.closest(
      "button, input, select, textarea, a, label, summary, .ie-card-actions, [contenteditable]:not([contenteditable='false'])",
    ) !== null) return;
    swipeStart.current = {pointerId: event.pointerId, x: event.clientX, y: event.clientY};
  };
  React.useEffect(() => {
    if (!pinnedCard || stepBlocked) {
      swipeStart.current = null;
      return;
    }
    const onUp = (event: PointerEvent) => {
      const start = swipeStart.current;
      if (start === null || start.pointerId !== event.pointerId) return;
      swipeStart.current = null;
      const direction = swipeDirection(event.clientX - start.x, event.clientY - start.y);
      if (direction !== 0) stepCard(direction);
    };
    const onCancel = (event: PointerEvent) => {
      if (swipeStart.current?.pointerId === event.pointerId) swipeStart.current = null;
    };
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    return () => {
      swipeStart.current = null;
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
    };
  }, [pinnedCard, stepBlocked, stepCard]);

  if (!viewer || !me) return null;

  // 11.0: every show this seat made this phase, one row per card listing every
  // recipient — the same card may go to several seats, so keys must group them.
  const ownShows = (G.negotiation?.shown ?? []).filter((entry) => entry.from === viewer);
  const shownGroups: {card: string; targets: (Power | null)[]}[] = [];
  for (const entry of ownShows) {
    let group = shownGroups.find((candidate) => candidate.card === entry.card);
    if (group === undefined) {
      group = {card: entry.card, targets: []};
      shownGroups.push(group);
    }
    group.targets.push(entry.to);
  }
  const shownPublicly = (id: string): boolean =>
    ownShows.some((entry) => entry.card === id && entry.to === null);
  const alreadyShownTo = (id: string, to: Power): boolean =>
    ownShows.some((entry) => entry.card === id && entry.to === to);
  const showTargets = POWERS.filter((power) => power !== viewer && G.powers[power]?.eliminated !== true);
  const showCard = (id: string, to: Power | null): void => {
    const target = to === null ? null : to;
    doAction(() => moves.showCard(id, target), {
      label: target === null
        ? bi(locale, "Show this card to the table", "向全桌展示此牌")
        : bi(locale, `Show this card to ${t.seats[target]}`, `向${t.seats[target]}展示此牌`),
    });
    setShowPickerFor(null);
  };

  const homeCardTitle = (id: string): string => {
    const card = cardById(id);
    return card ? cardDisplayName(card, locale) : id;
  };

  const availability = (id: string): CardAvailability => cardAvailability({
    G,
    power: viewer,
    cardId: id,
    phase,
    isActive,
    isBelligerent,
    war,
    canActionCard,
    saveList,
    reservedList,
    forcedCardIds,
    industryCard: me.industryCard,
    cpChainLength: me.cpChain.length,
    homeCards: me.selectedHomeCard === null ? [] : [me.selectedHomeCard],
    playBlock: t.playBlock as unknown as Record<string, string>,
    // The reason table lives beside the bilingual helper that owns those
    // strings, not in the i18n bundle.
    responseBlock: Object.fromEntries(Object.entries(RESPONSE_REASON_TEXT)
      .map(([key, text]) => [key, bi(locale, text.en, text.zh_CN)])),
    bi: (en, zh) => bi(locale, en, zh),
  });
  // 12.14: each fundable hand card offers "Use CP chain" itself (the funding
  // card is that impulse's card play), so the tray bar only sums the chain. A
  // chain that no card can fund still needs its reason visible: nothing else
  // says why the chained CP is stuck.
  const anyChainFund = hand.some((id) => availability(id).chainFundOk);
  const chainBarReason = chainNonEmpty && !anyChainFund ? chainDisabledReason : undefined;
  // 12.14: warn before the last hand card is spent without the chain, or the
  // chained CP can no longer be funded and is discarded at action-phase end.
  const lastCardChainReminder = phase === "action" && viewer !== null && chainReady && cpChainLastCard(G, viewer) !== null;

  /**
   * Whether a card has any operation to offer — legal now or merely blocked. A
   * disabled button carrying its reason is how a player learns why a card is
   * stuck, so it is still drawn; only a card with no such dimension (a combat
   * card outside a battle) has nothing to say.
   */
  const hasOperation = (id: string): boolean => {
    const a = availability(id);
    return (a.showCp && a.cpAllowed) || a.eventAllowed || a.showResponse;
  };

  // A desktop row draws every operation in place; a phone row keeps them behind
  // the tap, and a bot seat's read-only board never offers a row operation
  // (Save is legal outside the seat's own impulse).
  const showRowActions = !compact && !fan && (!isPhone || expandAll) && !isBotViewer;
  // The desktop fan draws each bare card's two printed plays over the card's
  // lower edge, hovered or focused, so the tile itself stays a face.
  const showFanActions = fan && !expandAll && !isBotViewer;

  const actionButtons = (id: string, where: "row" | "inline" | "inspector"): React.ReactNode => {
    const a = availability(id);
    // The inspector is the full list; a strip row keeps the two printed plays
    // (CP and event) in place and sends the rest to the inspector.
    const all = where === "inspector" || (where === "inline" && !isBotViewer);
    const mandatoryTitle = a.isMandatory ? bi(locale, "Mandatory card: play its event", "强制牌：需打出其事件") : undefined;
    const cpDisabled = !a.cpModeOk;
    // 12.0's one-card rule and the printed gates both land in `reasons`, so a
    // disabled event button always has a title.
    const eventDisabledTitle = a.eventBlockReason ?? a.reasons[0];
    // A mandatory event is never "an event" on the table: the button says its
    // printed type, or the player reads 打出事件 for a 强制事件. 9.1.5: A105 is a
    // mandatory *response*, whose event has no impulse mode (`eventAllowed` is
    // false), so it never reaches this button; its play lives on the CP control
    // and the response window.
    // One accent per surface (UI.md §5): a card's play is filled only when
    // the rules leave no choice — a mandatory card's event, or the CP play of a
    // card an event forces (`forcedCardIds`, A047 / GW-10). A105 is the one
    // mandatory card with a real CP mode, so it is never forced.
    const mandatoryEvent = a.isMandatory;
    const forcedCp = forcedCardIds.includes(id);
    const eventLabel = a.isMandatory
      ? bi(locale, "Play mandatory event", "打出强制事件")
      : t.eventMode;
    const eventConfirmLabel = !a.isMandatory
      ? bi(locale, "Confirm: play the event", "确认：打出事件")
      : bi(locale, "Confirm: play the mandatory event", "确认：打出强制事件");
    return (
      <>
        {a.showCp && (all || a.cpAllowed) && (
          // Playing a card for CP commits the impulse's CP, so a second click
          // confirms it unless confirmations are off. A mandatory event has no
          // CP-only mode, so the event button below is the one control.
          <ConfirmButton
            key="cp"
            className={forcedCp ? "ie-card-primary" : undefined}
            data-testid={`ie-play-cp-${id}`}
            disabled={cpDisabled}
            title={cpDisabled ? a.reasons[0] ?? mandatoryTitle : undefined}
            confirm={confirmActions}
            confirmLabel={bi(locale, `Confirm: play for ${cardById(id).cp} CP`, `确认：作 ${cardById(id).cp} CP 打出`)}
            onConfirm={() => doAction(() => moves.playCard(id, "cp"), {
              label: bi(locale,
                `Play ${cardDisplayName(cardById(id), "en")} for ${cardById(id).cp} CP`,
                `打出 ${cardDisplayName(cardById(id), "zh_CN")}：${cardById(id).cp} CP`),
              reason: cpDisabled ? a.reasons[0] ?? mandatoryTitle : undefined,
            })}
          >
            {t.cpMode}
          </ConfirmButton>
        )}
        {/* 12.14: the chain is spent by playing *this* card for CP plus the chain's
            share, one action capped at 4 CP; so the operation sits on the card,
            not on the tray's chain bar. It spends the impulse's card play, hence
            the same confirmation the CP play asks for. The control appears only
            while that play is actually legal — `chainFundOk` holds every gate
            (chain non-empty, active seat, fresh impulse, unspent chain, chained
            CP, card's own CP clause), so a disabled twin would be a button nobody
            can ever press; the chain-wide reason stays on the bar
            (`ie-cp-chain-reason`). */}
        {a.chainFundOk && !gwActive && (
          <ConfirmButton
            key="chain-fund"
            data-testid={`ie-use-cp-chain-${id}`}
            confirm={confirmActions}
            confirmLabel={bi(locale, `Confirm: fund this impulse with the CP chain`, `确认：用 CP 链支付本次行动`)}
            onConfirm={() => doAction(() => moves.useCpChain(id), {
              label: bi(locale,
                `Use the CP chain with ${cardDisplayName(cardById(id), "en")}`,
                `用 ${cardDisplayName(cardById(id), "zh_CN")} 使用 CP 链`),
            })}
          >
            {bi(locale, "Use CP chain", "使用 CP 链")}
          </ConfirmButton>
        )}
        {/* A card with no event mode at all has no operation to show here, not
            even a disabled one: 9.1.5's A105 is a mandatory *response*, so its
            only plays are the CP control and the response window. Blocked
            events (`eventAllowed` true, `eventModeOk` false) keep their
            disabled button and reason, as 12.0's lesson requires. */}
        {(all || a.eventAllowed) && cardById(id).type !== "mandatoryResponse" && (
          <ConfirmButton
            key="event"
            className={mandatoryEvent ? "ie-card-primary" : undefined}
            data-testid={`ie-play-event-${id}`}
            disabled={!a.eventModeOk}
            data-blocked={a.eventBlockKey}
            title={!a.eventModeOk ? eventDisabledTitle : undefined}
            confirm={confirmActions}
            confirmLabel={eventConfirmLabel}
            onConfirm={() => doAction(() => moves.playCard(id, "event"), {
              label: bi(locale, `Play ${cardDisplayName(cardById(id), "en")}'s event`, `打出 ${cardDisplayName(cardById(id), "zh_CN")} 事件`),
              reason: !a.eventModeOk ? eventDisabledTitle : undefined,
            })}
          >
            {eventLabel}
          </ConfirmButton>
        )}
        {(all || a.showResponse) && a.showResponse && (
          <button
            key="response"
            data-testid={`ie-response-${id}`}
            disabled={!a.responseOk}
            title={!a.responseOk ? a.reasons.join(" · ") : undefined}
            onClick={() => doAction(() => moves.playResponseCard(id), {
              label: t.playResponse,
              reason: !a.responseOk ? a.reasons.join(" · ") : undefined,
            })}
          >
            {t.playResponse}
          </button>
        )}
        {/* 33.6 / 12.13.1: the Ottomans industrialize only through Modernization,
            so the move refuses every OT card and this control is not drawn for
            them (`showIndustry`); the inspector lists the Europeanization reason.
            The other refusals (a spent impulse, a taken slot) keep the disabled
            button and its title. 12.13: the end-phase die is fixed once this card
            is committed, so the face it needs is printed on the control itself —
            the commitment and its odds are one target — even while the slot is
            shut, so the player can read the price before clearing the refusal. */}
        {all && a.showIndustry && (() => {
          const card = cardById(id);
          const roll = industryRoll(G, viewer, card.cp, {cardOwner: viewer, cardId: id});
          const odds = roll.autoSuccess
            ? bi(locale, "Automatic success", "自动成功")
            : needText(roll.rollNeeded, d6AtLeast(roll.rollNeeded), locale);
          return (
            <button
              key="industry"
              data-testid={`ie-industrialize-${id}`}
              disabled={!a.industOk}
              title={!a.industOk ? a.firstReason : undefined}
              onClick={() => doAction(() => moves.industrialize(id), {label: t.industrialize, reason: a.firstReason})}
            >
              {t.industrialize}
              <span className="ie-card-odds" data-testid={`ie-industry-odds-${id}`}>{odds}</span>
            </button>
          );
        })()}
        {/* 9.1.3: reserve the card for its printed window, so the holder does
            not race the acting seat's first click; the reservation is private. */}
        {all && a.showReserve && !a.reserved && (
          <button
            key="reserve"
            data-testid={`ie-reserve-${id}`}
            disabled={!a.reserveOk}
            title={!a.reserveOk ? bi(locale, "Reserve only during your own action impulse", "仅可在自己的行动阶段行动轮预约") : undefined}
            onClick={() => doAction(() => moves.reserveResponse(id), {
              label: t.reserveResponse,
              reason: !a.reserveOk ? bi(locale, "Reserve only during your own action impulse", "仅可在自己的行动阶段行动轮预约") : undefined,
            })}
          >
            {t.reserveResponse}
          </button>
        )}
        {all && a.reserved && (
          <button
            key="unreserve"
            data-testid={`ie-unreserve-${id}`}
            aria-pressed={true}
            onClick={() => doAction(() => moves.cancelReservedResponse(id), {label: t.cancelReserve})}
          >
            {t.cancelReserve}
          </button>
        )}
        {/* 11.0: "Players are allowed to show other players their action cards."
            The button asks whom: the whole table or one power. */}
        {all && phase === "diplomacy" && !shownPublicly(id) && (
          <button
            key="show"
            data-testid={`ie-show-card-${id}`}
            onClick={() => {
              setInspector(null);
              setShowPickerFor(id);
            }}
          >
            {bi(locale, "Show to others", "向他人展示")}
          </button>
        )}
        {/* 12.14: a full chain cannot take a third card, so the control is not
            drawn at all then; the other refusals (a spent impulse, another seat's
            turn) keep the disabled button and its reason — that is 12.0's lesson
            (HandTray.test.tsx). */}
        {all && !gwActive && me.cpChain.length < CP_CHAIN_MAX_CARDS && <button key="chain" data-testid={`ie-cp-chain-add-${id}`} disabled={!a.chainOk} title={!a.chainOk ? a.firstReason : undefined} onClick={() => doAction(() => moves.cpChain(id), {label: t.cpChain, reason: a.firstReason})}>{t.cpChain}</button>}
        {all && <button key="save" data-testid={`ie-save-${id}`} aria-pressed={a.saved} disabled={!a.saveOk} title={!a.saveOk ? a.firstReason : undefined} onClick={() => doAction(() => moves.saveCard(id), {label: a.saved ? t.unsave : t.saveCard, reason: a.firstReason})}>{a.saved ? t.unsave : t.saveCard}</button>}
      </>
    );
  };

  /**
   * 27.2/27.3: the Great War card's bonus action (`playGwCardMove("cp")`) and
   * its event are gated by `gwCardProblem`, not by the action phase's
   * `cardAvailability`; tray block and inspector share this list so a tap on the
   * card face cannot show hand controls the moves behind them refuse.
   */
  const gwActionButtons = (id: string, where: "tray" | "inspector"): React.ReactNode => {
    const card = cardById(id);
    const mandatory = card.type === "mandatory" || card.type === "mandatoryResponse";
    // 27.3's Exhaustion is the GW deck's mandatory event: its CP play *is* its
    // event, so the tray offers one control, not two that do the same thing.
    const showBonus = card.type !== "mandatory";
    const eventLabel = mandatory
      ? bi(locale,
        card.type === "mandatoryResponse" ? "Play mandatory response" : "Play mandatory event",
        card.type === "mandatoryResponse" ? "打出强制响应" : "打出强制事件")
      : t.eventMode;
    const cpProblem = gwCardProblem(G, viewer, "cp");
    const eventProblem = gwCardProblem(G, viewer, "event");
    const canCard = !eliminated && isActive && pending === null;
    // 27.2: the bonus tooltip names both printed restrictions (no repeat of the
    // impulse's budget action, no land battle this impulse), with a refusal first
    // when there is one.
    const bonusRule = bi(locale,
      "Bonus action: skip the event and take one extra action now, paid by this card; it cannot repeat this impulse's budget action, and no land battle may be fought this impulse.",
      "奖励行动：不结算事件，立刻用本牌额外执行一次行动；不能重复本轮预算行动，本轮不能发动陆战。");
    const bonusTitle = [gwImpulseReasonText(locale, cpProblem), bonusRule]
      .filter((text): text is string => text !== undefined).join(" ");
    const testId = (name: string): string => `ie-gw-${name}-${where === "inspector" ? "inspector-" : ""}${id}`;
    return (
      <>
        {showBonus && <button
          key="gw-cp"
          data-testid={testId("bonus")}
          disabled={!canCard || cpProblem !== null}
          title={bonusTitle}
          onClick={() => doAction(() => moves.playGwCardMove("cp"), {label: bi(locale, "Bonus action", "奖励行动"), reason: gwImpulseReasonText(locale, cpProblem) ?? undefined})}
        >
          {bi(locale, "Bonus action", "奖励行动")}
        </button>}
        <button
          key="gw-event"
          data-testid={testId("event")}
          disabled={!canCard || eventProblem !== null}
          title={gwImpulseReasonText(locale, eventProblem) ?? undefined}
          onClick={() => doAction(() => moves.playGwCardMove("event"), {label: eventLabel, reason: gwImpulseReasonText(locale, eventProblem) ?? undefined})}
        >
          {eventLabel}
        </button>
      </>
    );
  };

  const cardFace = (card: CardDef) => {
    const src = cardImageSrc(card.image);
    if (cardFaceMode === "print" && src) {
      return <img className="ie-card-face ie-card-print" src={src} alt={cardDisplayName(card, locale)} data-card-id={card.id} loading="lazy"/>;
    }
    return <CardFace card={card} locale={locale} showTranslation={false} t={t}/>;
  };

  const openInspector = (face: CardChoiceFace, key: string) => setInspector({face, key});
  /**
   * 27.2/27.3: the Great War card is not an action card, so the action phase's
   * reasons are wrong for it. The footer names the reason for each printed mode
   * that is shut, giving a touch reader the line a mouse reader sees in a
   * tooltip.
   */
  const gwInspectorReasons = (id: string): string[] | null => {
    if (!isGwSlotCard(id)) return null;
    const reasons = [gwCardProblem(G, viewer, "cp"), gwCardProblem(G, viewer, "event")]
      .map((problem) => gwImpulseReasonText(locale, problem))
      .filter((text): text is string => text !== undefined);
    return [...new Set(reasons)];
  };
  const inspectorCard = inspector?.face.card;
  // The event's targets are computed when the card is played, so the inspector's
  // preview is a dry run (`cardSituation.ts`) memoized on the open card; a Great
  // War card and a National Goal ask nothing and skip it.
  const situation = React.useMemo(() => {
    if (inspectorCard === undefined || inspectorCard.kind === "greatWar") return null;
    return cardSituation(G, inspectorCard, viewer, locale);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inspectorCard?.id, G, viewer, locale]);
  // The companion block for an event that resolves itself (A016, A028, …): the
  // change it would make now, from live state, memoized on the open card.
  const effect = React.useMemo(() => {
    if (inspectorCard === undefined || inspectorCard.kind === "greatWar") return null;
    return cardEffectPreview(G, inspectorCard, viewer, locale);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inspectorCard?.id, G, viewer, locale]);
  // While a decision is owed the sheet starts folded so it cannot cover the map
  // target; the toggle stays live, so a reader can still open the hand.
  const shownOpen = open && !decisionPeek;
  // The floating strip's quiet row keeps only the seat's own saved, reserved
  // and industry cards.
  const bareMeta = saveList.length > 0 || reservedList.length > 0 || Boolean(me.industryCard);

  return (
    <section
      id="ie-hand-tray"
      ref={trayRef}
      tabIndex={-1}
      className={`ie-hand-tray${decisionPeek ? " ie-hand-tray-decision" : ""}${bare ? " ie-hand-tray-bare" : ""}`}
      data-testid="ie-hand-tray"
      data-open={shownOpen ? "true" : "false"}
      data-expanded={expanded ? "true" : "false"}
      data-decision-peek={decisionPeek ? "true" : "false"}
      data-bare={bare ? "true" : "false"}
      inert={inert === true ? true : undefined}
    >
      {/* The floating strip has no head: the cards alone, and the host owns the
          way in and out. The rest of the tray keeps its header below. */}
      {!bare && <header className="ie-tray-head">
        <button
          type="button"
          className="ie-tray-toggle"
          data-testid="ie-tray-toggle"
          aria-expanded={shownOpen ? "true" : "false"}
          aria-controls="ie-tray-body"
          title={shownOpen ? bi(locale, "Collapse hand", "收起手牌") : bi(locale, "Expand hand", "展开手牌")}
          onClick={onToggleOpen}
        >
          <span aria-hidden="true">{shownOpen ? <Icon name="chevron-down" size={14}/> : <Icon name="chevron-right" size={14}/>}</span>
        </button>
        <h3 className="ie-tray-title">{t.hand}{viewer ? ` · ${t.seats[viewer]}` : ""}</h3>
        <RuleLink anchor="chart:influence-track" locale={locale} onOpenReference={onOpenReference}/>
        {shownOpen && onToggleExpanded !== undefined && (
          <button
            type="button"
            className="ie-tray-expand"
            data-testid="ie-tray-expand"
            aria-pressed={expanded ? "true" : "false"}
            title={expanded ? bi(locale, "Half-height hand", "半屏手牌") : bi(locale, "Full-height hand", "全屏手牌")}
            onClick={onToggleExpanded}
          >
            <span aria-hidden="true">{expanded ? <Icon name="chevron-down" size={14}/> : <Icon name="chevron-up" size={14}/>}</span>
          </button>
        )}
        {!gwActive && <span className="ie-tray-count" data-testid="ie-hand-count">{hand.length} {t.cards}</span>}
        <div className="ie-hand-meta">
          {!gwActive && <IEChip>{t.cpChain}: {me.cpChain.length}/2</IEChip>}
          {saveList.length > 0 && <IEChip>{t.savedCards}: {saveList.map(homeCardTitle).join(", ")}</IEChip>}
          {reservedList.length > 0 && <IEChip>{t.reservedChip}: {reservedList.map(homeCardTitle).join(", ")}</IEChip>}
          {responseInHand && <IEChip>{t.responseCard}: {hand.filter((id) => ["response", "mandatoryResponse"].includes(cardById(id).type)).length}</IEChip>}
          {me.industryCard && <IEChip>{t.industryCard}: {homeCardTitle(me.industryCard)}</IEChip>}
        </div>
        {decisionPeek && (
          <span className="ie-tray-decision-line" data-testid="ie-tray-decision-peek" role="status">
            {decisionPeekLabel ?? bi(locale, "A decision is waiting — answer it in the panel", "有决策待处理——请在面板中作答")}
          </span>
        )}
        {/* A phone ellipsizes this to one line; the title keeps the whole
            sentence reachable without opening anything. */}
        {handChoicesHint !== null && (
          <span className="ie-hand-hint" data-testid="ie-hand-choices-hint" title={handChoicesHint}>{handChoicesHint}</span>
        )}
      </header>}

      {shownOpen && (
        <div className="ie-tray-body" id="ie-tray-body">
          {bare && (bareMeta || handChoicesHint !== null) && (
            // No head on the floating strip, so the seat's private meta that
            // still has something to say — saved and reserved cards, the
            // industry card — and the guidance line read in one quiet row
            // above the fan instead of a title bar. The hand count and the CP
            // chain stay off this row: the fan shows the cards themselves.
            <div className="ie-hand-bare-strip">
              {bareMeta && (
                <div className="ie-hand-meta">
                  {saveList.length > 0 && <IEChip>{t.savedCards}: {saveList.map(homeCardTitle).join(", ")}</IEChip>}
                  {reservedList.length > 0 && <IEChip>{t.reservedChip}: {reservedList.map(homeCardTitle).join(", ")}</IEChip>}
                  {me.industryCard && <IEChip>{t.industryCard}: {homeCardTitle(me.industryCard)}</IEChip>}
                </div>
              )}
              {handChoicesHint !== null && (
                <div className="ie-hand-hint" data-testid="ie-hand-choices-hint" title={handChoicesHint}>{handChoicesHint}</div>
              )}
            </div>
          )}
          <div className="ie-tray-scroll" data-fan={fan && !expandAll ? "true" : "false"}>
            {/* 27.1/27.2: the Great War card is the one card not in the hand,
                drawn as a ledger row (CP, title, printed line) with its two
                plays at the end; the face itself is one tap away. */}
            {G.gw?.active && me.gwCard && (phase === "gwPlanning" || phase === "gwManeuver") && (() => {
              const gwId = me.gwCard!;
              const gwCard = cardById(gwId);
              const gwTitle = cardDisplayName(gwCard, locale);
              return (
                <section className="ie-tray-gw" data-testid={`ie-gw-card-${gwId}`} data-card-id={gwId}>
                  <div className="ie-section-title">
                    {bi(locale, "Great War card", "大战卡")} · {bi(locale, "war budget", "战争预算")} {me.gwBudget ?? 0}
                  </div>
                  <article className="ie-card ie-gw-card">
                    <button type="button" className="ie-card-open" data-testid={`ie-open-gw-card-${gwId}`}
                      aria-haspopup="dialog"
                      aria-label={`${bi(locale, "Great War card", "大战卡")}: ${gwTitle}`}
                      title={bi(locale, `Read ${gwTitle}`, `查看 ${gwTitle}`)}
                      onClick={() => openInspector({card: gwCard}, gwId)}>
                      <span className="ie-gw-head">
                        <span className="ie-card-cp">{gwCard.cp}</span>
                        <span className="ie-card-name">{gwTitle}</span>
                      </span>
                      <span className="ie-gw-text" data-testid={`ie-gw-text-${gwId}`}>
                        {locale === "zh_CN" ? gwCard.textZh : gwCard.text}
                      </span>
                    </button>
                    <div className="ie-card-actions">{gwActionButtons(gwId, "tray")}</div>
                  </article>
                </section>
              );
            })()}

            {!gwActive && (
              <>
                {/* The floating strip reads the chain in its quiet row, so it
                    draws no second bar over the map; every other host (the
                    phone dock, the archive page) keeps the bar. */}
                {!bare && (
                  <div className="ie-cp-chain" data-testid="ie-cp-chain">
                    <span className="ie-tray-chain-title">{t.cpChain}</span>
                    <span className="ie-cp-chain-total" data-testid="ie-cp-chain-total">{chainSpendable}/{chainCap}</span>
                    <span className="ie-tray-chain-cards">
                      {chainNonEmpty
                        ? me.cpChain.map((id) => <IEChip key={id}>{homeCardTitle(id)}</IEChip>)
                        : <span className="ie-muted">{bi(locale, "No chained cards.", "CP 链中没有牌。")}</span>}
                    </span>
                    {chainBarReason && <span className="ie-muted ie-tray-chain-reason" data-testid="ie-cp-chain-reason">{chainBarReason}</span>}
                  </div>
                )}
                {lastCardChainReminder && (
                  <div className="ie-hint ie-warn ie-cp-chain-last-card" data-testid="ie-cp-chain-last-card-hint">
                    {bi(locale,
                      "Last card in hand: play it with the CP chain, or the chained CP is discarded at the end of the action phase.",
                      "手牌只剩最后一张：请用「使用 CP 链」打出它，否则 CP 链上的牌会在行动阶段结束时弃掉。")}
                  </div>
                )}
              </>
            )}

            <div className="ie-hand" data-fan={fan && !expandAll ? "true" : "false"}
              data-pinned={fan && openedCard !== null ? "true" : "false"}>
              {orderedHand.map((id, index, all) => {
                const card = cardById(id);
                const a = availability(id);
                const playable = a.cpModeOk || a.eventModeOk || a.responseOk;
                const rowOpen = expandAll || openedCard === id;
                // A fan tile leans by its place in the row: the ends lean outward
                // and the middle stays square, so the strip reads as one fan.
                const middle = (all.length - 1) / 2;
                const tilt = fan && !expandAll && all.length > 1
                  ? Math.round(((index - middle) / Math.max(middle, 1)) * 30) / 10
                  : 0;
                return (
                  <article
                    key={id}
                    className={`ie-card${playable ? " playable" : ""}${a.saved ? " saved" : ""}${rowOpen ? " expanded" : ""}${fan && !expandAll && !rowOpen ? " ie-card-fan" : ""}`}
                    data-expanded={rowOpen ? "true" : "false"}
                    data-testid={`ie-card-${id}`}
                    data-card-kind={card.kind}
                    data-playable={playable ? "true" : "false"}
                    data-card-type={cardTypeIcon(card.kind, card.type)}
                    data-row-actions={showRowActions && !rowOpen ? "true" : "false"}
                    onPointerDown={fan && !expandAll && rowOpen ? onCardPointerDown : undefined}
                    style={fan && !expandAll && !rowOpen
                      ? {"--fan-tilt": `${tilt}deg`, "--fan-z": index} as React.CSSProperties
                      : undefined}
                  >
                    <button
                      type="button"
                      className="ie-card-open"
                      data-testid={`ie-open-card-${id}`}
                      aria-expanded={rowOpen}
                      aria-controls={rowOpen ? `ie-card-body-${id}` : undefined}
                      onClick={() => expandAll ? openInspector({card}, id) : setOpenedCard(rowOpen ? null : id)}
                    >
                      {fan && !expandAll && !rowOpen && (
                        <span className="ie-card-fan-face" aria-hidden="true">{cardFace(card)}</span>
                      )}
                      <span className={`ie-card-plate${fan && !expandAll && !rowOpen ? " ie-card-fan-plate" : ""}`}>
                        <span className="ie-card-cp" data-testid={`ie-card-cp-${id}`}>{card.cp}</span>
                        <span className="ie-card-name">{cardDisplayName(card, locale)}</span>
                        {/* Every card may be played for CP (12.0), so a playable
                            row carries no badge; only a stuck card says why. */}
                        {!playable && a.firstReason !== undefined && (
                          <span className="ie-card-status" data-testid={`ie-card-status-${id}`} data-playable="false">
                            {a.firstReason}
                          </span>
                        )}
                      </span>
                    </button>
                    {showRowActions && !rowOpen && (
                      // The operations sit on the row itself so a desktop play is
                      // one click rather than a tap, a dialog and another click;
                      // blocked buttons carry their reason as a title.
                      <div className="ie-card-actions ie-card-row-actions" data-testid={`ie-card-row-actions-${id}`}>
                        {actionButtons(id, compact ? "row" : "inline")}
                      </div>
                    )}
                    {showFanActions && !rowOpen && (
                      // The fan's two printed plays hang over the card's lower
                      // edge while the tile is hovered or focused, so the strip
                      // stays a row of faces and a play is still one click.
                      <div className="ie-card-actions ie-card-fan-actions" data-testid={`ie-card-fan-actions-${id}`}>
                        {actionButtons(id, "row")}
                      </div>
                    )}
                    {rowOpen && (
                      <div className="ie-card-body" id={`ie-card-body-${id}`}>
                        <div className="ie-card-face-holder" data-testid={`ie-card-face-${id}`}>
                          {/* The desktop fan's pinned card *is* the readable card: the
                              strip grows to the whole map and scales the face by that
                              height, so a second tap into the inspector would only
                              repeat what is already on screen. Every other host — the
                              phone dock, the archive/embeds (`expandAll`), a fan whose
                              body came from `expandAll` rather than a pin — keeps the
                              enlarge control, because its body is a ledger row. */}
                          {fan && !expandAll ? cardFace(card) : (
                            <button type="button" className="ie-card-zoom" aria-haspopup="dialog"
                              aria-label={bi(locale, "Enlarge card", "放大卡牌")} onClick={() => openInspector({card}, id)}>
                              {cardFace(card)}
                            </button>
                          )}
                        </div>
                        <div className="ie-card-body-actions">
                          {hasOperation(id) || (!isBotViewer && (phase === "diplomacy" || a.saveOk || a.industOk || a.chainOk)) ? (
                            <div className="ie-card-actions">{actionButtons(id, "inline")}</div>
                          ) : (
                            <div className="ie-card-why" data-testid={`ie-card-why-${id}`}>
                              <span>{bi(locale, "No operation available right now.", "当前没有可执行的操作。")}</span>
                              {a.reasons.slice(0, 2).map((reason) => (
                                <span key={reason} className="ie-card-why-line">{reason}</span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
              {hand.length === 0 && !gwActive && <div className="ie-muted">{t.hand}: 0 {t.cards}</div>}
            </div>

            <div className="ie-tray-extras">
              {responseWindow && <div className="ie-hint ie-response-hint">{bi(locale, "Response window: you may play a response card instead of an impulse.", "响应窗口：你可以打出响应牌代替本次行动。")}</div>}

              {me.goals.length > 0 && (
                <div className="ie-tray-goals">
                  <div className="ie-section-title">{t.goals} · {me.goals.length}</div>
                  <div className="ie-goal-hand">
                    {me.goals.map((id) => {
                      const goal = GOALS_BY_ID[id];
                      if (!goal) return null;
                      const title = locale === "zh_CN" ? goal.titleZh : goal.title;
                      const progress = goalProgressDetail(G, viewer, id, locale);
                      return (
                        <button
                          key={id}
                          type="button"
                          className="ie-goal-open"
                          data-testid={`ie-goal-${id}`}
                          onClick={() => openInspector({goal}, id)}
                          title={progress ? `${bi(locale, "Open National Goal", "查看国家目标")} — ${title} — ${progress}` : bi(locale, "Open National Goal", "查看国家目标")}
                        >
                          <span className="ie-goal-open-title">{title}</span>
                          {progress && <span className="ie-goal-open-progress">{progress}</span>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {phase === "diplomacy" && shownGroups.length > 0 && (
                <div className="ie-tray-shown" data-testid="ie-shown-cards">
                  {/* 11.0: a card shown this phase stays faceup until the phase
                      closes; one row per card lists every recipient. */}
                  <div className="ie-section-title">
                    {bi(locale, "Shown this phase", "本阶段已展示")}
                  </div>
                  <div className="ie-inline">
                    {shownGroups.map((group) => (
                      <span key={group.card} className="ie-inline">
                        <span data-testid={`ie-shown-card-${group.card}`}>
                          {cardDisplayName(cardById(group.card), locale)}
                          {" → "}
                          {group.targets.map((target) => target === null ? bi(locale, "table", "全桌") : t.seats[target]).join(locale === "zh_CN" ? "、" : ", ")}
                        </span>
                        <button
                          type="button"
                          className="ie-btn secondary ie-mini"
                          data-testid={`ie-hide-card-${group.card}`}
                          onClick={() => doAction(() => moves.hideCard(group.card), {label: bi(locale, "Turn face down again", "收回展示")})}
                        >
                          {bi(locale, "Hide", "收回")}
                        </button>
                      </span>
                    ))}
                  </div>
                  <div className="ie-hint">
                    {bi(locale, "A shown card stays faceup only until the diplomacy phase ends.", "展示的手牌仅在本外交阶段内保持明置。")}
                  </div>
                </div>
              )}

              {phase === "diplomacy" && cardsShownToMe.length > 0 && (
                <div className="ie-tray-shown" data-testid="ie-shown-to-me">
                  {/* 11.0: what the table (or one power) showed this seat. */}
                  <div className="ie-section-title">
                    {bi(locale, "Shown to you", "他人向你展示")}
                  </div>
                  <div className="ie-inline">
                    {cardsShownToMe.map((entry) => (
                      <span key={`${entry.from}-${entry.card}`} data-testid={`ie-shown-to-me-${entry.card}`}>
                        {t.seats[entry.from]}: {cardDisplayName(cardById(entry.card), locale)}
                      </span>
                    ))}
                  </div>
                </div>
              )}

            </div>
          </div>
        </div>
      )}

      {inspector !== null && (
        <CardInspector
          open
          onClose={() => setInspector(null)}
          locale={locale}
          face={inspector.face}
          mode={cardFaceMode}
          goalProgress={inspector.face.goal && viewer
            ? goalProgressDetail(G, viewer, inspector.face.goal.id, locale)
            : undefined}
          actions={inspectorCard
            ? (isGwSlotCard(inspectorCard.id)
              ? gwActionButtons(inspectorCard.id, "inspector")
              : actionButtons(inspectorCard.id, "inspector"))
            : null}
          unavailable={inspectorCard
            ? gwInspectorReasons(inspectorCard.id) ?? availability(inspectorCard.id).reasons
            : [bi(locale, "National Goals have no card operation - they score at game end.", "国家目标没有卡牌操作——在游戏结束时计分。")]}
          situation={situation}
          effect={effect}
        />
      )}

      {/* 11.0: the table or exactly one power; a target already holding this
          show is disabled, so the reader sees whom they have told. */}
      {showPickerFor !== null && hand.includes(showPickerFor) && (
        <Modal
          open
          dismissible
          locale={locale}
          title={bi(locale,
            `Show ${cardDisplayName(cardById(showPickerFor), locale)} to…`,
            `向谁展示 ${cardDisplayName(cardById(showPickerFor), locale)}？`)}
          onClose={() => setShowPickerFor(null)}
          testId="ie-show-target-picker"
          backdropTestId="ie-show-target-backdrop"
          closeTestId="ie-show-target-close"
          footer={(
            <button type="button" className="ie-btn" data-testid="ie-show-target-cancel" onClick={() => setShowPickerFor(null)}>
              {bi(locale, "Cancel", "取消")}
            </button>
          )}
        >
          <div className="ie-inline" data-testid="ie-show-target-options">
            <button
              type="button"
              className="ie-btn primary"
              data-testid="ie-show-target-table"
              disabled={shownPublicly(showPickerFor)}
              onClick={() => showCard(showPickerFor, null)}
            >
              {bi(locale, "The table (public)", "全桌（公开）")}
            </button>
            {showTargets.map((power) => (
              <button
                key={power}
                type="button"
                data-testid={`ie-show-target-${power}`}
                disabled={alreadyShownTo(showPickerFor, power)}
                onClick={() => showCard(showPickerFor, power)}
              >
                {bi(locale, `Privately to ${t.seats[power]}`, `私下向${t.seats[power]}展示`)}
              </button>
            ))}
          </div>
        </Modal>
      )}
    </section>
  );
};
