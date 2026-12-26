/**
 * The hand's data model: whether a card may be played for CP / its event / as a
 * response, industrialize, chain or be saved, and why not.  The fixture is a real
 * campaign setup; `CARDS` is the `{actions, home, greatWar}` bag, and home cards
 * (`kind: "home"`) are what the save rule keys on.
 */
import type {Ctx} from "boardgame.io";

import {cardAvailability, type CardAvailabilityInput} from "./cardAvailability";
import {ALL_CARDS, cardById} from "../engine/deck";
import {CARDS} from "../constant/cards.data";
import type {CardType} from "../constant/cards";
import {setupImperialElegy} from "../engine/setup";
import {placeUnit} from "../engine/effects";
import {openCrisisDecision} from "../engine/greatWar";
import type {ImperialElegyState} from "../types";

const testCtx = {
  random: {Die: () => 1, Number: () => 1, Shuffle: (a: unknown[]) => a},
  events: {setActivePlayers: () => {}, setPhase: () => {}, endGame: () => {}, endTurn: () => {}},
  turn: 1,
  phase: "action",
} as unknown as Ctx;

/** A fresh campaign with Germany on the clock; `cpRemaining` is the impulse's. */
const game = (cpRemaining = 0): ImperialElegyState => {
  const G = setupImperialElegy(testCtx);
  G.phase = "action";
  G.activePower = "GE";
  G.cpRemaining = cpRemaining;
  return G;
};

const withCp = (G: ImperialElegyState, cpRemaining: number): ImperialElegyState => ({...G, cpRemaining});

const bi = (en: string, _zh: string): string => en;

const input = (
  G: ImperialElegyState,
  cardId: string,
  over: Partial<CardAvailabilityInput> = {},
): CardAvailabilityInput => ({
  G,
  power: "GE",
  cardId,
  phase: "action",
  isActive: true,
  isBelligerent: false,
  war: null,
  canActionCard: true,
  saveList: [],
  forcedCardIds: [],
  industryCard: null,
  cpChainLength: 0,
  homeCards: [],
  playBlock: {},
  responseBlock: {},
  bi,
  ...over,
});

const actionCardsOfType = (type: CardType): string[] =>
  CARDS.actions.filter((card) => card.type === type).map((card) => card.id);

const normalActionCard = (): string => actionCardsOfType("event")[0];
const mandatoryCard = (): string => [...actionCardsOfType("mandatory"), ...actionCardsOfType("mandatoryResponse")][0];

/** A41 ("Prussian Military Tradition") is the response printed for Germany. */
const germanResponseCard = (): string => {
  const id = "IE-A041";
  expect(cardById(id).type).toBe("response");
  return id;
};

/** The first printed event whose own gates are open in the fresh setup. */
const eventOpenNow = (): string => {
  const G = game(0);
  const id = actionCardsOfType("event").find((candidate) => cardAvailability(input(G, candidate)).eventBlockKey === undefined);
  expect(id).toBeDefined();
  return id as string;
};

describe("cardAvailability", () => {
  test("the fixture draws from the three printed card arrays", () => {
    expect(Array.isArray(CARDS)).toBe(false);
    expect(ALL_CARDS).toHaveLength(CARDS.actions.length + CARDS.home.length + CARDS.greatWar.length);
    for (const id of [normalActionCard(), mandatoryCard(), germanResponseCard()]) {
      expect(cardById(id).id).toBe(id);
      expect(actionCardsOfType(cardById(id).type)).toContain(id);
    }
  });

  test("a normal action card may be played for CP exactly when the impulse can pay", () => {
    const G = game(0);
    const id = normalActionCard();

    const free = cardAvailability(input(G, id));
    expect(free.cpAllowed).toBe(true);
    expect(free.cpModeOk).toBe(true);
    expect(free.showCp).toBe(true);
    expect(free.isMandatory).toBe(false);

    // 11.x: a card is a CP substitute only on an impulse that has no CP left.
    const midImpulse = cardAvailability(input(G, id, {G: withCp(G, 3)}));
    expect(midImpulse.cpAllowed).toBe(true);
    expect(midImpulse.cpModeOk).toBe(false);
    expect(midImpulse.reasons).toContain("Finish the current impulse first");
    expect(midImpulse.firstReason).toBe(midImpulse.reasons[0]);
    expect(new Set(midImpulse.reasons).size).toBe(midImpulse.reasons.length);

    const eventCard = eventOpenNow();
    expect(cardAvailability(input(G, eventCard)).eventModeOk).toBe(true);
    const lateEvent = cardAvailability(input(G, eventCard, {G: withCp(G, 3)}));
    expect(lateEvent.eventModeOk).toBe(false);
    expect(lateEvent.reasons).toContain("Events are played before spending CP");
  });

  test("every card may be spent for CP, mandatory events included", () => {
    // 12.0: "All cards except Mandatory Event cards can be played for CP."  A
    // mandatory card has no plain CP mode — its CP play resolves the event.
    const G = game(0);
    const id = mandatoryCard();
    const a = cardAvailability(input(G, id));
    expect(a.isMandatory).toBe(true);
    expect(a.cpAllowed).toBe(true);
    expect(a.cpModeOk).toBe(true);
    // The tray folds the CP/event pair into one control (no CP-only play exists).
    expect(a.showCp).toBe(false);

    expect(cardAvailability(input(game(3), id)).cpModeOk).toBe(false);

    // `forcedCardIds` grants no extra slot: a used impulse can be handed over.
    const forced = cardAvailability(input(G, id, {forcedCardIds: [id]}));
    expect(forced.cpModeOk).toBe(true);

    // Spending the impulse shuts it too: its 2 CP are that impulse's budget.
    const spent = { ...G, cpRemaining: 0 } as typeof G;
    spent.powers.GE.flags.actionCpSpentThisImpulse = true;
    const after = cardAvailability(input(spent, id));
    expect(after.cpModeOk).toBe(false);
    expect(after.reasons).toContain("One card per impulse; finish this impulse first");

    // A105 Impulsive Ruler is the one printed CP clause: 3 or fewer cards.
    const crowded = game(0);
    crowded.powers.GE.hand = ["IE-A105", "IE-A018", "IE-A019", "IE-A020"];
    const impulsive = cardAvailability(input(crowded, "IE-A105"));
    expect(impulsive.cpAllowed).toBe(false);
    expect(impulsive.cpModeOk).toBe(false);
    // A105 is a mandatory *response*, not a mandatory event: "If played for CP
    // the event does not trigger", so the tray keeps its separate CP control.
    expect(impulsive.showCp).toBe(true);
  });

  test("response and combat cards are CP cards outside their window", () => {
    // 12.0: a response or combat card played for CP is a normal discard play.
    const G = game(0);
    const id = germanResponseCard();
    const open = cardAvailability(input(G, id));
    expect(open.cpAllowed).toBe(true);
    expect(open.cpModeOk).toBe(true);
    expect(open.showResponse).toBe(true);
    expect(open.responseOk).toBe(true);

    // A41, A65 and A67 are the printed responses with a standard-event mode
    // ("during your impulse" / "as a normal event"); the others have none.
    expect(open.eventAllowed).toBe(true);
    expect(open.eventModeOk).toBe(true);
    const battleOnly = actionCardsOfType("response")
      .find((candidate) => candidate !== id && candidate !== "IE-A065" && candidate !== "IE-A067") as string;
    const plain = cardAvailability(input(G, battleOnly));
    expect(plain.cpAllowed).toBe(true);
    expect(plain.eventAllowed).toBe(false);
    expect(plain.eventModeOk).toBe(false);
    expect(plain.reasons).toContain("This card has no printed event");

    const combatId = actionCardsOfType("combat")[0];
    const combat = cardAvailability(input(G, combatId));
    expect(combat.cpAllowed).toBe(true);
    expect(combat.cpModeOk).toBe(true);
    expect(combat.eventAllowed).toBe(false);
    expect(combat.showResponse).toBe(false);

    // Spent CP shuts the window but not the tray's slot.
    const spent = cardAvailability(input(G, id, {G: withCp(G, 3)}));
    expect(spent.showResponse).toBe(true);
    expect(spent.responseOk).toBe(false);

    const idle = cardAvailability(input(G, id, {isActive: false}));
    expect(idle.showResponse).toBe(false);

    expect(cardAvailability(input(G, id, {phase: "wartime", isBelligerent: false})).showResponse).toBe(false);
    expect(cardAvailability(input(G, id, {phase: "wartime", isBelligerent: true})).showResponse).toBe(true);
  });

  test("International Conference's printed event rides the WTT-5 trigger", () => {
    // A67 is printed "Play when the WTT reaches 5": show the standard-event
    // control and state that condition rather than hiding it as window-only.
    const G = game(0);
    const conference = "IE-A067";
    G.powers.GE.hand = [conference];
    const playBlock = {"wtt-max": "Play when the WTT reaches 5."};

    G.wtt = 4;
    const low = cardAvailability(input(G, conference, {playBlock}));
    expect(low.eventAllowed).toBe(true);
    expect(low.eventModeOk).toBe(false);
    expect(low.eventBlockKey).toBe("wtt-max");
    expect(low.eventBlockReason).toBe("Play when the WTT reaches 5.");
    expect(low.reasons).toContain("Play when the WTT reaches 5.");
    expect(low.responseOk).toBe(false);

    G.wtt = 5;
    const top = cardAvailability(input(G, conference, {playBlock}));
    expect(top.eventAllowed).toBe(true);
    expect(top.eventModeOk).toBe(true);
    expect(top.eventBlockKey).toBeUndefined();
  });

  test("International Conference answers the open crisis roll from any seat", () => {
    // A67's response window is the crisis decision itself, so an off-the-clock
    // holder still gets the control while the roll waits; its event face stays shut.
    const G = game(0);
    G.resolvingCard = null;
    G.powers.GE.hand = ["IE-A067"];
    G.wtt = 5;
    openCrisisDecision(G, testCtx, "FR");
    expect(G.pending?.kind).toBe("crisis");

    const a = cardAvailability(input(G, "IE-A067", {
      isActive: false,
      playBlock: {"pending": "Resolve the pending decision first."},
    }));
    expect(a.showResponse).toBe(true);
    expect(a.responseOk).toBe(true);
    expect(a.eventModeOk).toBe(false);
    expect(a.eventBlockKey).toBe("pending");
    expect(a.reasons).toContain("Resolve the pending decision first.");
  });

  test("Impulsive Ruler only shows its response control when the WTT trigger is live, and its reasons name that trigger", () => {
    const G = game(0);
    // "3 or fewer cards in hand": with A105 alone the card's own trigger is what
    // decides the reason, not the hand-size clause.
    G.powers.GE.hand = ["IE-A105"];
    G.flags.wttIncreasedTurn = G.turn;

    const responseBlock = {"wtt-trigger": "The WTT must have increased this turn."};
    const triggered = cardAvailability(input(G, "IE-A105", {responseBlock}));
    expect(triggered.responseOk).toBe(true);
    expect(triggered.showResponse).toBe(true);
    // 9.1.5: A105 has no impulse event, so the tray draws no event control
    // (`eventAllowed` false) rather than a permanently disabled "forced response"
    // button whose reason would be an event refusal.
    expect(triggered.eventAllowed).toBe(false);
    expect(triggered.eventModeOk).toBe(false);
    // The card's own reason never names a printed event it does not have.
    expect(triggered.reasons).toContain("This card is a mandatory response, not an event");

    delete G.flags.wttIncreasedTurn;
    const quiet = cardAvailability(input(G, "IE-A105", {responseBlock}));
    expect(quiet.responseOk).toBe(false);
    expect(quiet.showResponse).toBe(false);
    expect(quiet.reasons).toContain("The WTT must have increased this turn.");
  });

  test("Indian Ocean Arms Trade's normal event needs a reduced rebel", () => {
    // A65's grey box is a standard impulse event; with no reduced rebel it states why.
    const G = game(0);
    const card = "IE-A065";
    G.powers.GE.hand = [card];
    const playBlock = {"no-reduced-rebel": "No reduced rebel army to flip."};

    const blocked = cardAvailability(input(G, card, {playBlock}));
    expect(blocked.eventAllowed).toBe(true);
    expect(blocked.eventModeOk).toBe(false);
    expect(blocked.eventBlockKey).toBe("no-reduced-rebel");
    expect(blocked.eventBlockReason).toBe("No reduced rebel army to flip.");
    expect(blocked.reasons).toContain("No reduced rebel army to flip.");

    placeUnit(G, "REBEL:Poland", "rebelArmy", "poland", 1);
    const open = cardAvailability(input(G, card, {playBlock}));
    expect(open.eventAllowed).toBe(true);
    expect(open.eventModeOk).toBe(true);
    expect(open.eventBlockKey).toBeUndefined();
  });

  test("a closed card window blocks every mode", () => {
    const G = game(0);
    const id = normalActionCard();
    const shut = cardAvailability(input(G, id, {canActionCard: false}));
    expect(shut.cpModeOk).toBe(false);
    expect(shut.eventModeOk).toBe(false);
    expect(shut.industOk).toBe(false);
    expect(shut.chainOk).toBe(false);
    expect(shut.firstReason).toBeDefined();
    expect(shut.reasons).toContain("Only during your Action-phase impulse");
    expect(shut.reasons.every((reason) => reason.length > 0)).toBe(true);
    expect(new Set(shut.reasons).size).toBe(shut.reasons.length);
  });

  test("save state is reported to the tray and only legal in the Action or End phase", () => {
    const G = game(0);
    const id = normalActionCard();

    const unsaved = cardAvailability(input(G, id));
    expect(unsaved.saved).toBe(false);
    expect(unsaved.saveOk).toBe(true);

    const saved = cardAvailability(input(G, id, {saveList: [id]}));
    expect(saved.saved).toBe(true);
    expect(saved.saveOk).toBe(true);
    expect(saved.reasons).not.toContain("Save only in the Action or End phase");

    const outsideAction = cardAvailability(input(G, id, {phase: "prep"}));
    expect(outsideAction.saveOk).toBe(false);
    expect(outsideAction.reasons).toContain("Save only in the Action or End phase");
    expect(cardAvailability(input(G, id, {phase: "end"})).saveOk).toBe(true);

    const homeId = CARDS.home[0].id;
    expect(cardById(homeId).kind).toBe("home");
    const home = cardAvailability(input(G, homeId, {saveList: [homeId]}));
    expect(home.saved).toBe(true);
    expect(home.saveOk).toBe(false);

    const mandatoryId = mandatoryCard();
    expect(cardAvailability(input(G, mandatoryId, {saveList: [mandatoryId]})).saveOk).toBe(false);
  });

  test("the Industry Card slot decides what may industrialize", () => {
    const G = game(0);
    const id = normalActionCard();

    const open = cardAvailability(input(G, id));
    expect(open.industOk).toBe(true);

    const used = cardAvailability(input(G, id, {industryCard: "IE-A002"}));
    expect(used.industOk).toBe(false);
    expect(used.reasons).toContain("A card is already industrializing");

    const closed = cardAvailability(input(G, id, {canActionCard: false}));
    expect(closed.industOk).toBe(false);
    expect(closed.reasons).toContain("Industrialize only during your Action impulse");

    for (const type of ["mandatory", "mandatoryResponse"] as const) {
      const id = actionCardsOfType(type)[0];
      expect(cardAvailability(input(G, id)).industOk).toBe(true);
    }
    const mandatoryId = mandatoryCard();
    const mandatory = cardAvailability(input(G, mandatoryId));
    expect(mandatory.industOk).toBe(true);
    expect(mandatory.reasons).not.toContain("Industrialize only during your Action impulse");
    expect(mandatory.reasons).not.toContain("A card is already industrializing");

    // 12.13: the home card selected in Diplomacy may industrialize; an unselected
    // one is not in play and keeps the home-card reason.
    const homeId = CARDS.home[0].id;
    const selectedHome = cardAvailability(input(G, homeId, {homeCards: [homeId]}));
    expect(selectedHome.industOk).toBe(true);
    expect(selectedHome.reasons).not.toContain("Industrialize only during your Action impulse");

    const unselectedHome = cardAvailability(input(G, homeId));
    expect(unselectedHome.industOk).toBe(false);
    expect(unselectedHome.reasons).toContain("Set it as your home card during Diplomacy first");

    const homeAlreadyIndustrializing = cardAvailability(input(G, homeId, {
      homeCards: [homeId],
      industryCard: "IE-A002",
    }));
    expect(homeAlreadyIndustrializing.industOk).toBe(false);
    expect(homeAlreadyIndustrializing.reasons).toContain("A card is already industrializing");
  });

  test("33.6 Europeanization closes the Ottoman industry slot on every card", () => {
    const G = game(0);
    const id = normalActionCard();
    // The move refuses it (`industryRoll.allowed === false`), so the control is
    // not drawn at all (`showIndustry`), even on a fresh impulse where every
    // other gate is open.
    const ot = cardAvailability(input(G, id, {power: "OT"}));
    expect(ot.showIndustry).toBe(false);
    expect(ot.industOk).toBe(false);
    expect(ot.firstReason).toBe("Europeanization: the Ottomans industrialize only through Modernization");

    // A mandatory event hides its generic reasons, but the prohibition is told.
    const otMandatory = cardAvailability(input(G, mandatoryCard(), {power: "OT"}));
    expect(otMandatory.showIndustry).toBe(false);
    expect(otMandatory.industOk).toBe(false);
    expect(otMandatory.reasons).toContain("Europeanization: the Ottomans industrialize only through Modernization");

    // The hide is structural (the power), not a transient refusal: a taken slot
    // or a spent impulse keeps the control drawn and disabled.
    for (const power of ["GE", "UK", "FR", "AU", "RU"] as const) {
      expect(cardAvailability(input(G, id, {power})).showIndustry).toBe(true);
      expect(cardAvailability(input(G, id, {power, industryCard: "IE-A002"})).showIndustry).toBe(true);
      expect(cardAvailability(input(G, id, {power, canActionCard: false})).showIndustry).toBe(true);
    }
  });

  test("the CP chain accepts two cards and refuses a third", () => {
    const G = game(0);
    const id = normalActionCard();
    expect(cardAvailability(input(G, id, {cpChainLength: 1})).chainOk).toBe(true);
    const full = cardAvailability(input(G, id, {cpChainLength: 2}));
    expect(full.chainOk).toBe(false);
    // A full chain draws no add button at all, so there is no reason to print.
    expect(full.reasons).not.toContain("CP chain is full");
  });

  test("12.14 a fundable card offers the chain operation; only a mandatory card never does", () => {
    const G = game(0);
    G.powers.GE.cpChain = [normalActionCard()];
    const id = normalActionCard();
    expect(cardAvailability(input(G, id, {cpChainLength: 1})).chainFundOk).toBe(true);
    expect(cardAvailability(input(G, id, {cpChainLength: 1})).showChainFund).toBe(true);

    // 9.1.1: a home card is an ordinary CP card, so the chain operation is offered.
    const homeId = CARDS.home[0].id;
    const home = cardAvailability(input(G, homeId, {cpChainLength: 1, homeCards: [homeId]}));
    expect(home.showChainFund).toBe(true);
    expect(home.chainFundOk).toBe(true);

    // A mandatory event always plays its event with its CP, so it never funds the chain.
    const mandatory = cardAvailability(input(G, mandatoryCard(), {cpChainLength: 1}));
    expect(mandatory.showChainFund).toBe(false);
    expect(mandatory.chainFundOk).toBe(false);

    // Empty, spent or half-spent impressions shut the operation; its control is
    // not drawn at all then, so no reason is pushed — the chain bar carries the
    // chain-wide explanation.
    const empty = cardAvailability(input(G, id, {cpChainLength: 0}));
    expect(empty.chainFundOk).toBe(false);
    expect(empty.reasons).not.toContain("No chained cards to spend");

    G.powers.GE.flags.cpChainSpent = true;
    const spent = cardAvailability(input(G, id, {cpChainLength: 1}));
    expect(spent.chainFundOk).toBe(false);
    expect(spent.reasons).not.toContain("Already used this action phase");

    delete G.powers.GE.flags.cpChainSpent;
    const midImpulse = cardAvailability(input(G, id, {G: withCp(G, 2), cpChainLength: 1}));
    expect(midImpulse.chainFundOk).toBe(false);
    expect(midImpulse.reasons).not.toContain("Finish this impulse first; the chain starts a fresh one");
  });
});
