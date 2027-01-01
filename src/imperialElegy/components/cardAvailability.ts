/**
 * Card playability, as data: may this card be played for CP / its event / as a
 * response, industrialize, chain or be saved, and why not — computed once here
 * without React for the hand face, the tray and the inspector.
 */
import type {ImperialElegyState, Power} from "../types";
import {cardById} from "../engine/deck";
import {cpChainResolution, cpChainSpent} from "../engine/economy";
import {RESPONSE_CARDS_WITH_NORMAL_EVENT, cpPlayability, eventPlayability, responseOnlySlotBlock} from "../engine/playability";
import {RESERVABLE_RESPONSE_CARDS} from "../engine/responseWindows";
import {impulseAlreadyUsed, printedResponsePower, responseCardEligibility} from "../moves";

export interface CardAvailability {
  cpAllowed: boolean;
  cpModeOk: boolean;
  /**
   * Whether the hand draws a CP control. A mandatory event has no CP-only mode
   * (12.0's CP play *is* its event), so the tray folds both into one button;
   * A105 (mandatory *response*) keeps its CP control.
   */
  showCp: boolean;
  eventAllowed: boolean;
  eventModeOk: boolean;
  eventBlockReason: string | undefined;
  eventBlockKey: string | undefined;
  responseOk: boolean;
  showResponse: boolean;
  /**
   * 9.1.3's private reservation: the card may be committed now (the seat's own
   * action impulse) and is a reservable response card.  The printed gate is
   * deliberately *not* applied — A54 is reserved during the UK's impulse for the
   * Ottoman window, when `responseCardEligibility` already refuses it.
   */
  reserveOk: boolean;
  /** The card is already reserved. */
  reserved: boolean;
  /** Whether the reservation control is drawn at all (a reservable response card in hand). */
  showReserve: boolean;
  /**
   * Whether the Industry Card control is drawn at all.  33.6 Europeanization /
   * 12.13.1: the Ottomans industrialize only through their Modernization home
   * card, so the move refuses every OT card and the control would be a
   * guaranteed refusal; it is not drawn for them.  Their reason still reaches
   * the reader through the inspector's `reasons` list, which the tray always
   * renders as `unavailable`.  Transient refusals (a spent impulse, a taken slot)
   * keep the disabled button and its title.
   */
  showIndustry: boolean;
  industOk: boolean;
  chainOk: boolean;
  /**
   * Whether this card may ever draw the 12.14 "Use CP chain" control: any card
   * played for CP qualifies, a home card included (9.1.1); only a mandatory
   * event never does, since its CP always comes with its event. The tray draws
   * the control only while `chainFundOk` holds, so a shut state shows nothing
   * rather than a greyed button.
   */
  showChainFund: boolean;
  /** Whether the chain may be converted into CP by playing *this* card now. */
  chainFundOk: boolean;
  saveOk: boolean;
  saved: boolean;
  homeOk: boolean;
  isMandatory: boolean;
  /** Every reason a mode is unavailable, de-duplicated, in printed order. */
  reasons: string[];
  /** The first reason, for the face's one-line "why not". */
  firstReason: string | undefined;
}

export interface CardAvailabilityInput {
  G: ImperialElegyState;
  power: Power;
  cardId: string;
  phase: string;
  isActive: boolean;
  isBelligerent: boolean;
  war: ImperialElegyState["war"];
  canActionCard: boolean;
  saveList: string[];
  /** 9.1.3: the cards this seat has reserved for their printed windows (optional so older callers/tests compile). */
  reservedList?: string[];
  /**
   * The printed no-pass cards in hand (A047 / GW-10): the tray unfolds their
   * row, but they grant no extra play because 12.0's one-card-per-impulse rule
   * still holds — a used impulse can be handed over instead.
   */
  forcedCardIds: string[];
  industryCard: string | null;
  cpChainLength: number;
  homeCards: string[];
  /** Localized text for the engine's playability keys. */
  playBlock: Record<string, string>;
  /** Localized text for the seat/window reasons a response card can have. */
  responseBlock: Record<string, string>;
  bi: (en: string, zh: string) => string;
}

export const cardAvailability = (input: CardAvailabilityInput): CardAvailability => {
  const {
    G, power, cardId, phase, isActive, isBelligerent, war, canActionCard, saveList,
    reservedList = [],
    industryCard, cpChainLength, homeCards, playBlock, responseBlock, bi,
  } = input;
  const card = cardById(cardId);
  const isMandatory = card.type === "mandatory" || card.type === "mandatoryResponse";
  const saved = saveList.includes(cardId);
  // Only the response/combat cards with a printed standard-event mode
  // (`RESPONSE_CARDS_WITH_NORMAL_EVENT`) offer an event; the rest are
  // window-only and have no event to play in an impulse.
  // 9.1.5: A105 is a mandatory *response*, so its event is never an impulse
  // play (the only choices are its CP mode and the response window). Naming it
  // here keeps the tray from drawing an event button that can never be pressed
  // and from reporting it as an event refusal.
  const eventAllowed = card.type !== "mandatoryResponse" && ((card.type !== "response" && card.type !== "combat")
    || RESPONSE_CARDS_WITH_NORMAL_EVENT.has(card.id));
  const eventGate = eventAllowed ? eventPlayability(G, power, cardId) : null;
  const eventBlockKey = eventGate !== null && !eventGate.ok ? eventGate.reason : undefined;
  const eventBlockReason = eventBlockKey !== undefined ? playBlock[eventBlockKey] : undefined;
  // 12.0: every card may be spent for CP, response and combat cards included;
  // only its own printed CP clause can refuse it (A105's hand-size gate). A
  // mandatory event played for CP *is* its event, so `playCard` also applies
  // that event's printed gate.
  const cpGate = cpPlayability(G, power, cardId);
  const cpAllowed = cpGate.ok && (card.type !== "mandatory" || eventBlockKey === undefined);
  // 12.0: a mandatory event played for CP resolves its printed event, so the
  // tray must not offer two buttons that do the same thing. Only a mandatory
  // *response* (A105) keeps a separate CP mode.
  const showCp = card.type !== "mandatory";
  const cpBlockKey = cpGate.ok ? eventBlockKey : cpGate.reason;
  const cpBlockReason = cpBlockKey !== undefined ? playBlock[cpBlockKey] : undefined;
  // 6.1/12.0: a home card is playable while **in hand** — normally the one
  // chosen in Diplomacy, but A040 British Trade adds the other, so hand
  // membership decides play and the selection only decides 12.13's slot.
  const homeIndustryOk = card.kind !== "home" || homeCards.includes(cardId);
  // 12.0: a card opens an impulse; once its card is played (or its CP spent)
  // the next card waits for a fresh impulse, so event mode shuts as well as CP
  // mode. `forcedCardIds` grant no exception — a used impulse can be handed
  // over. H-FR-6 Aux Armes: the card taken from the discard may be played
  // immediately, once, even though the impulse's home card is already played.
  const auxFreePlay = G.powers[power].flags.auxArmesFreePlay === cardId;
  const impulseSpent = impulseAlreadyUsed(G, power);
  const impulseUsed = impulseSpent && !auxFreePlay;
  const cpModeOk = canActionCard && cpAllowed && !impulseUsed;
  const eventModeOk = canActionCard && eventAllowed && !impulseUsed && (eventGate === null || eventGate.ok);
  const responseCapable = card.type === "response" || card.type === "mandatoryResponse";
  const responseEligible = responseCapable ? responseCardEligibility(G, power, cardId) : null;
  const responseOk = responseEligible?.ok === true;
  const printedPower = printedResponsePower(card.id);
  const triggeredForAnyHolder = ["IE-A044", "IE-A089", "IE-A109"].includes(card.id);
  const responseForAnotherSeat = responseOk && (
    (printedPower !== undefined && printedPower !== power) || triggeredForAnyHolder
  );
  // A67's printed response window is the open crisis decision itself, not the
  // start of an impulse, so every holder gets the control there (9.1.3).
  const crisisWindow = card.id === "IE-A067" && G.pending?.kind === "crisis";
  const showResponse = card.type === "mandatoryResponse"
    ? responseOk
    : card.type === "response" && (crisisWindow || responseForAnotherSeat || (
        phase === "action" ? isActive
          : phase === "wartime" ? isBelligerent && (isActive || war?.status === "alliance")
            : phase === "gwManeuver" ? isActive
              : false
      ));
  // 12.13: unselected home cards never reach the hand except through A040
  // British Trade, which grants the card for play, not for industrialization;
  // mandatory cards may industrialize, since `isMandatory` does not govern
  // this slot. 33.6 Europeanization / 12.13.1: the Ottomans industrialize only
  // through their Modernization home card, so the tray must not offer the slot
  // either — the move refuses every OT card.  The refusal is structural, so the
  // control is not drawn for them at all (`showIndustry`); its reason still
  // reaches the reader through `reasons`, which the inspector always lists.
  const otIndustryBlocked = power === "OT";
  const showIndustry = !otIndustryBlocked;
  // 12.0 / 12.13 / 12.14: the industry slot and the CP chain are each "1 Card",
  // so neither is offered once the impulse's card is on the table; the Aux
  // Armes exception covers only the discarded card, never these two.
  // H-GE-2's retrieved-card lock and A105's WTT-rise MUST clause bind the move
  // layer (`industrialize`/`cpChain`); mirror them so the buttons do not light up
  // only to be refused on click.
  const lockList = String(G.powers[power]?.flags.cannotPlayThisImpulse ?? "").split(",").filter(Boolean);
  const lockedThisImpulse = lockList.includes(cardId);
  const responseOnlyBlocked = responseOnlySlotBlock(G, card.id) !== null;
  const industOk = canActionCard && industryCard === null && homeIndustryOk && !otIndustryBlocked && !impulseSpent && !lockedThisImpulse && !responseOnlyBlocked;
  const chainOk = canActionCard && cpChainLength < 2 && !impulseSpent && !lockedThisImpulse && !responseOnlyBlocked;
  // 12.14: the chain is spent by playing one card for CP (its own printed CP is
  // part of the same action, capped with the chain's share at 4 CP). `useCpChain`
  // refuses mandatory events (their CP always comes with the event, 9.0/9.1.4),
  // an already-spent chain, a half-spent impulse, and a card its own printed
  // clause keeps from CP play.  A home card is an ordinary CP card (9.1.1).
  const showChainFund = !isMandatory;
  const chainFundOk = showChainFund && canActionCard && cpChainLength > 0 &&
    G.cpRemaining === 0 && !impulseSpent && !lockedThisImpulse && !cpChainSpent(G, power) &&
    cpChainResolution(G, power).cpSpendable > 0 && cpGate.ok;
  const saveOk = (phase === "action" || phase === "end") && card.kind !== "home" && !isMandatory;
  // 9.1.3: reserving a response for its printed window is committed inside the
  // seat's own action impulse; the printed gate is asked at fire time, not here.
  // Like the engine move, reservation is private bookkeeping, not the impulse's
  // card play, so a spent impulse may still reserve (for the next window).
  const showReserve = RESERVABLE_RESPONSE_CARDS(cardId);
  // Read the reservation list the caller passes (same source as `saveList`), so
  // the button and the tray chip cannot disagree about one card.
  const reserved = showReserve && reservedList.includes(cardId);
  // Same windows as `moves.ts#reserveResponse`; the banner's `isActive` is the
  // action phase's active seat, so wartime/GW need the war status alongside it.
  const reserveWindowOpen = isActive && (
    (phase === "action" && canActionCard) ||
    (phase === "wartime" && war?.status === "maneuver") ||
    phase === "gwManeuver"
  );
  const reserveOk = showReserve && !reserved && reserveWindowOpen;

  // A response card is gated by its printed text first (the right seat, or "no
  // effect during the Great War"), then by whether a window is open, and the
  // card's own reason leads the title.
  const responseReason = responseEligible !== null && !responseEligible.ok && responseEligible.reason !== undefined
    ? responseBlock[responseEligible.reason]
    : undefined;
  const responseWindowReason = responseEligible?.window !== undefined
    ? responseBlock[responseEligible.window]
    : undefined;
  const noWindowReason = responseCapable && !responseOk && responseReason === undefined
    ? bi("No response window now", "当前没有响应窗口")
    : undefined;
  // The card's own gates come before the generic lines: "cannot be played for
  // CP" describes the card, not why it is unusable at this moment. A105 is a
  // mandatory *response*, so its own reasons are the response gate's (the WTT
  // trigger, the three-card CP clause), never an event refusal.
  const ownReasons: string[] = (responseCapable
    ? [responseReason, responseWindowReason ?? noWindowReason]
    : [cpBlockReason, eventBlockReason]).filter((reason): reason is string => reason !== undefined);
  const reasons: string[] = [];
  // 12.0: the impulse's card play comes before its CP. Two wordings keep the
  // familiar reason while CP are banked and name the one-card rule once the
  // budget is gone and the impulse is only being closed.  The short wording is
  // the tail of the long one in both languages, so the inspector's aggregate
  // line can print the instruction once (see `CardInspector`).
  const oneCardReason = bi("One card per impulse; finish this impulse first", "每次行动轮只能打出 1 张牌；请先结束本次行动");
  if (!cpModeOk) {
    if (!cpAllowed) reasons.push(cpBlockReason ?? bi("Cannot be played for CP", "不能作为 CP 打出"));
    else if (!canActionCard) reasons.push(bi("Only during your Action-phase impulse", "仅限你的行动阶段行动轮"));
    else if (impulseUsed) reasons.push(G.cpRemaining > 0 ? bi("Finish this impulse first", "请先结束本次行动") : oneCardReason);
  }
  if (!eventModeOk) {
    // A mandatory response has no impulse event at all; its plays are the CP
    // control and its response window, so "no printed event" would misname why
    // it cannot be played as one.
    if (!eventAllowed) reasons.push(card.type === "mandatoryResponse"
      ? bi("This card is a mandatory response, not an event", "此牌是强制响应，没有可打出的事件")
      : bi("This card has no printed event", "此牌没有可打出的事件"));
    else if (eventBlockReason !== undefined) reasons.push(eventBlockReason);
    else if (!canActionCard) reasons.push(bi("Events are played at the start of an Action impulse", "事件需在行动轮开始时打出"));
    else if (impulseUsed) reasons.push(G.cpRemaining > 0 ? bi("Events are played before spending CP", "事件需在花费 CP 前打出") : oneCardReason);
  }
  if (!industOk && (!isMandatory || otIndustryBlocked)) {
    reasons.push(otIndustryBlocked
      ? bi("Europeanization: the Ottomans industrialize only through Modernization", "欧洲化：奥斯曼只能通过“现代化”实现工业化")
      : card.kind === "home" && !homeIndustryOk
        ? bi("Set it as your home card during Diplomacy first", "需先在外交阶段选为本国牌")
        : industryCard !== null
          ? bi("A card is already industrializing", "已有牌在工业化")
          : impulseSpent
            ? oneCardReason
            : lockedThisImpulse
              ? bi("A card retrieved from the discard cannot be played this impulse", "本行动轮刚从弃牌堆取回的牌不能打出")
              : responseOnlyBlocked
                ? bi("Impulsive Ruler must be played as a response when the WTT increases", "世界紧张上升时“冲动的统治者”必须作为响应打出")
                : bi("Industrialize only during your Action impulse", "工业化仅限你的行动阶段行动轮"));
  }
  // A full chain draws no add control at all, so it needs no reason here; a spent
  // impulse still keeps its disabled button and names 12.0's one-card rule (and
  // the same line already serves the CP and industry buttons).
  if (!chainOk && impulseSpent) reasons.push(oneCardReason);
  else if (!chainOk && lockedThisImpulse) {
    reasons.push(bi("A card retrieved from the discard cannot be played this impulse", "本行动轮刚从弃牌堆取回的牌不能打出"));
  } else if (!chainOk && responseOnlyBlocked) {
    reasons.push(bi("Impulsive Ruler must be played as a response when the WTT increases", "世界紧张上升时“冲动的统治者”必须作为响应打出"));
  }
  // No "Use CP chain" reason: that control is drawn only while `chainFundOk`
  // holds, so a reason for its shut state would be text without a control. The
  // chain-wide refusals (phase used, finish the impulse, chained cards have no
  // CP) are the tray bar's `chainDisabledReason`. `showChainFund`/`chainFundOk`
  // stay computed for the callers that decide whether to draw it.
  if (!saveOk) reasons.push(bi("Save only in the Action or End phase", "仅可在行动或结束阶段保留"));
  const unique = [...new Set([...ownReasons, ...reasons])];
  return {
    cpAllowed, cpModeOk, showCp, eventAllowed, eventModeOk, eventBlockReason, eventBlockKey,
    responseOk, showResponse, reserveOk, reserved, showReserve, showIndustry, industOk, chainOk, showChainFund, chainFundOk, saveOk, saved, homeOk: homeIndustryOk, isMandatory,
    reasons: unique,
    firstReason: unique[0],
  };
};

/** Card-type icon keys, following the printed key on the cards and charts. */
export type CardTypeIcon = "event" | "response" | "combat" | "mandatory" | "mandatoryResponse" | "home" | "greatWar";

export const cardTypeIcon = (kind: string, type: string): CardTypeIcon => {
  if (kind === "home") return "home";
  if (kind === "greatWar") return "greatWar";
  return (type as CardTypeIcon) ?? "event";
};
