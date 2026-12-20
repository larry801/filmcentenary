/**
 * Privacy tests for `redactForView`: each leak-reproduction first checks the
 * authoritative state still holds the secret, then that the owner's view sees it
 * and every other seat/spectator view does not.
 */

import {setupImperialElegy} from "./engine/setup";
import {playCard, resolvePending} from "./moves";
import {outbreakGreatWar} from "./engine/greatWar";
import {cardById, drawCards} from "./engine/deck";
import {HIDDEN_CARD, redactForView, RedactedView} from "./engine/privacy";
import {logText} from "./components/logText";
import {ImperialElegyState, PendingDecision, Power, POWERS} from "./types";

const makeCtx = (playerID: string | null = "0") => ({
  playerID,
  random: {Die: (n: number) => 3},
  events: {
    setPhase: () => {},
    setActivePlayers: () => {},
    endGame: () => {},
    endTurn: () => {},
  },
  turn: 1,
  phase: "action",
}) as any;

const fresh = (): ImperialElegyState => setupImperialElegy(makeCtx());

const asView = (G: ImperialElegyState, seat: string | null): RedactedView =>
  redactForView(G, seat);

const SEATS = ["0", "1", "2", "3", "4", "5"] as const;
const NON_GE = [...SEATS.slice(1), null];
const seatOfPower = (power: Power): string => String(POWERS.indexOf(power));

/** Give every power distinguishable private-looking values. */
const plantPrivateData = (G: ImperialElegyState): void => {
  for (const p of POWERS) {
    G.powers[p].goals = [`GOAL-${p}`];
    G.powers[p].gwCard = `GW-${p}`;
    G.powers[p].flags = {...G.powers[p].flags, privateFlag: `FLAG-${p}`};
  }
};

const openAssassinationDecision = (): ImperialElegyState => {
  const G = fresh();
  G.phase = "action";
  G.activePower = "GE";
  G.powers.GE.hand.push("IE-A017");
  playCard(G, makeCtx("0"), "IE-A017", "event");
  return G;
};

test("redactForView is pure and returns a JSON-serializable state", () => {
  const G = fresh();
  plantPrivateData(G);
  G.discard = ["IE-A017"];
  G.removed = ["IE-A018"];
  const before = JSON.parse(JSON.stringify(G)) as ImperialElegyState;

  const view = redactForView(G, "1");

  // Input untouched, including nested objects.
  expect(G).toEqual(before);
  expect(view).not.toBe(G);
  expect(view.powers.GE).not.toBe(G.powers.GE);
  expect(view.log).not.toBe(G.log);

  expect(JSON.parse(JSON.stringify(view))).toEqual(view);
});

test("each seat sees only its own hand, goals, GW card and private flags", () => {
  const G = fresh();
  plantPrivateData(G);

  for (let i = 0; i < POWERS.length; i += 1) {
    const own = POWERS[i];
    const view = asView(G, String(i));

    expect(view.powers[own].hand).toEqual(G.powers[own].hand);
    expect(view.powers[own].goalDeck).toEqual(G.powers[own].goalDeck);
    expect(view.powers[own].goals).toEqual([`GOAL-${own}`]);
    expect(view.powers[own].gwCard).toBe(`GW-${own}`);
    expect(view.powers[own].flags).toEqual(G.powers[own].flags);
    expect(view.handCounts[own]).toBe(G.powers[own].hand.length);
    expect(view.goalCounts[own]).toBe(1);

    for (let j = 0; j < POWERS.length; j += 1) {
      if (j === i) continue;
      const other = POWERS[j];
      expect(view.powers[other].hand).toEqual([]);
      expect(view.powers[other].goalDeck).toEqual([]);
      expect(view.powers[other].goals).toEqual([]);
      expect(view.powers[other].gwCard).toBeNull();
      // Public per-power flags (the printed power-projection track) stay
      // visible; the planted private flag does not (rule 12.4 / privacy split).
      expect(view.powers[other].flags).toEqual({powerProjection: G.powers[other].flags.powerProjection});
      expect(view.powers[other].flags.privateFlag).toBeUndefined();
      expect(view.handCounts[other]).toBe(G.powers[other].hand.length);
      expect(view.goalCounts[other]).toBe(1);
    }

    const serialized = JSON.stringify(view);
    for (let j = 0; j < POWERS.length; j += 1) {
      if (j === i) continue;
      const other = POWERS[j];
      for (const id of G.powers[other].hand) expect(serialized).not.toContain(id);
      expect(serialized).not.toContain(`GOAL-${other}`);
      expect(serialized).not.toContain(`GW-${other}`);
      expect(serialized).not.toContain(`FLAG-${other}`);
    }
  }
});

test("spectator view hides every private zone and exposes only public counts", () => {
  const G = fresh();
  plantPrivateData(G);

  const view = asView(G, null);
  const serialized = JSON.stringify(view);

  for (const p of POWERS) {
    expect(view.powers[p].hand).toEqual([]);
    expect(view.powers[p].goalDeck).toEqual([]);
    expect(view.powers[p].goals).toEqual([]);
    expect(view.powers[p].gwCard).toBeNull();
    expect(view.powers[p].flags).toEqual({powerProjection: G.powers[p].flags.powerProjection});
    expect(view.powers[p].flags.privateFlag).toBeUndefined();
    expect(view.handCounts[p]).toBe(G.powers[p].hand.length);
    expect(view.goalCounts[p]).toBe(G.powers[p].goals.length);

    for (const id of G.powers[p].hand) expect(serialized).not.toContain(id);
    expect(serialized).not.toContain(`GOAL-${p}`);
    expect(serialized).not.toContain(`GW-${p}`);
    expect(serialized).not.toContain(`FLAG-${p}`);
  }

  expect(view.handCounts).toEqual(
    Object.fromEntries(POWERS.map((p) => [p, G.powers[p].hand.length])),
  );
  expect(view.goalCounts).toEqual(Object.fromEntries(POWERS.map((p) => [p, 1])));
});

test("deck, discard and removed order cannot be reconstructed from any view", () => {
  const G = fresh();
  expect(G.deck.length).toBeGreaterThan(0);
  G.discard = ["IE-A017", "IE-A018"];
  G.removed = ["IE-A019", "IE-A020"];

  const reordered = JSON.parse(JSON.stringify(G)) as ImperialElegyState;
  reordered.deck = [...G.deck].reverse();
  reordered.discard = [...G.discard].reverse();
  reordered.removed = [...G.removed].reverse();

  for (const playerID of [...SEATS, null]) {
    const view = asView(G, playerID);
    expect(view.deck).toEqual([]);
    expect(view.discard).toEqual([]);
    expect(view.removed).toEqual([]);
    expect(view.deckCount).toBe(G.deck.length);
    expect(view.discardCount).toBe(G.discard.length);
    expect(view.removedCount).toBe(G.removed.length);
  }

  expect(asView(G, "0")).toEqual(asView(reordered, "0"));
  expect(asView(G, null)).toEqual(asView(reordered, null));
});

test("10.1 delayed-card bands expose only their sizes, to every viewer", () => {
  const G = fresh();
  G.deck = ["IE-A061"];
  // A band holds cards that enter on a later decade, so it is future draw material:
  // its size is public, its ids are not (even for a seat owning one elsewhere).
  G.delayedCards = {"1880s": ["IE-A017", "IE-A018"], "1890s": ["IE-A019"]};

  for (const playerID of [...SEATS, null]) {
    const view = asView(G, playerID);
    expect(view.delayedCards).toEqual({});
    expect(view.delayedCardCounts).toEqual({"1880s": 2, "1890s": 1});
    const serialized = JSON.stringify({...view, log: []});
    for (const id of ["IE-A017", "IE-A018", "IE-A019"]) expect(serialized).not.toContain(id);
  }

  // A save from before the container existed stays a no-op, not a crash.
  delete (G as Partial<ImperialElegyState>).delayedCards;
  expect(asView(G, "0").delayedCardCounts).toEqual({});
});

test("public counters and faceup combat cards survive redaction", () => {
  const G = fresh();
  G.flags.gwFaceupCombat = "GE:IE-GW-03,FR:IE-GW-04";

  for (const playerID of [...SEATS, null]) {
    const view = asView(G, playerID);
    expect(view.handCounts).toEqual(
      Object.fromEntries(POWERS.map((p) => [p, G.powers[p].hand.length])),
    );
    expect(view.goalCounts).toEqual(
      Object.fromEntries(POWERS.map((p) => [p, G.powers[p].goals.length])),
    );
    expect(view.deckCount).toBe(G.deck.length);
    expect(view.faceupCombat).toEqual({GE: "IE-GW-03", FR: "IE-GW-04"});
  }
});

test("pending decision exposes options and context only to its owner", () => {
  const G = openAssassinationDecision();
  expect(G.pending).not.toBeNull();
  expect(G.pending!.power).toBe("GE");

  const ownerView = asView(G, "0");
  expect(ownerView.pending).not.toBeNull();
  expect(ownerView.pending!.options).toEqual(G.pending!.options);
  expect(ownerView.pending!.options.length).toBeGreaterThan(0);
  expect(ownerView.pending!.context).toEqual(G.pending!.context);
  expect(ownerView.pending!.promptArgs).toEqual(G.pending!.promptArgs);

  for (const playerID of NON_GE) {
    const view = asView(G, playerID);
    expect(view.pending).not.toBeNull();
    expect(view.pending!.options).toEqual([]);
    expect(view.pending!.context).toEqual({});
    expect(view.pending!.promptArgs).toEqual({});
    // Non-secret metadata is deliberately public.
    expect(view.pending!.kind).toBe(G.pending!.kind);
    expect(view.pending!.power).toBe("GE");
    expect(view.pending!.prompt).toBe(G.pending!.prompt);
  }

  expect(G.pending!.options.length).toBeGreaterThan(0);
});

test("KNOWN LEAK FIXED: an open decision hides resolvingCard, impulseCard and pendingCard flags", () => {
  const G = openAssassinationDecision();
  expect(G.resolvingCard).toBe("IE-A017");
  expect(G.impulseCard).toBe("IE-A017");
  expect(G.flags.pendingCard).toBe("IE-A017");
  expect(G.flags.pendingMandatory).toBe(true);

  const ownerView = asView(G, "0");
  expect(ownerView.resolvingCard).toBe("IE-A017");
  expect(ownerView.impulseCard).toBe("IE-A017");
  expect(ownerView.flags.pendingCard).toBe("IE-A017");
  expect(ownerView.flags.pendingMandatory).toBe(true);

  // Everybody else sees neither the fields nor the card id in the decision
  // bookkeeping (the faceup play's own `cardPlayed` line stays public, below).
  for (const playerID of NON_GE) {
    const view = asView(G, playerID);
    expect(view.resolvingCard).toBeNull();
    expect(view.impulseCard).toBeNull();
    expect(view.flags.pendingCard).toBeUndefined();
    expect(view.flags.pendingMandatory).toBeUndefined();
    expect(view.flags.pendingResponse).toBeUndefined();
    expect(JSON.stringify(view.flags)).not.toContain("IE-A017");
  }

  expect(G.flags.pendingCard).toBe("IE-A017");
});

test("KNOWN LEAK FIXED: pendingStack decisions are redacted for non-owners", () => {
  const G = openAssassinationDecision();
  const suspended: PendingDecision = {
    id: "suspended-1",
    kind: "warAllyConsent",
    power: "FR",
    prompt: "Answer the ally call",
    promptArgs: {card: "FR-SECRET-CARD"},
    options: [{id: "FR-SECRET", label: "FR-SECRET-OPTION", data: {card: "FR-SECRET-CARD"}}],
    context: {card: "FR-SECRET-CARD"},
    createdAt: 99,
  };
  G.pendingStack.push(suspended);

  // GE owns the active decision, but not the suspended FR decision.
  const geView = asView(G, "0");
  expect(geView.pending!.options).toEqual(G.pending!.options);
  expect(geView.pendingStack[0].options).toEqual([]);
  expect(geView.pendingStack[0].context).toEqual({});
  expect(geView.pendingStack[0].promptArgs).toEqual({});
  expect(JSON.stringify(geView)).not.toContain("FR-SECRET");

  // FR owns the suspended decision, but not the active GE decision.
  const frView = asView(G, "2");
  expect(frView.pending!.options).toEqual([]);
  expect(frView.pending!.context).toEqual({});
  expect(frView.pending!.promptArgs).toEqual({});
  expect(frView.pendingStack[0].options).toEqual(suspended.options);
  expect(frView.pendingStack[0].context).toEqual(suspended.context);
  expect(frView.pendingStack[0].promptArgs).toEqual(suspended.promptArgs);

  const spectatorView = asView(G, null);
  expect(spectatorView.pending!.options).toEqual([]);
  expect(spectatorView.pendingStack[0].options).toEqual([]);
  expect(spectatorView.pendingStack[0].context).toEqual({});
  expect(spectatorView.pendingStack[0].promptArgs).toEqual({});
  expect(JSON.stringify(spectatorView)).not.toContain("FR-SECRET");

  expect(spectatorView.pendingStack[0].kind).toBe("warAllyConsent");
  expect(spectatorView.pendingStack[0].power).toBe("FR");
  expect(G.pendingStack[0]).toEqual(suspended);
});

test("a card removed without a faceup play stays hidden from non-owners", () => {
  const G = fresh();
  // Ironclads is removed by the draw itself once Dreadnoughts is in play: it was
  // never revealed, so its identity must stay private.
  G.persistent.dreadnoughts = true;
  G.deck = ["IE-A061"];
  G.discard = [];
  const drawn = drawCards(G, makeCtx("0"), "GE", 1);
  expect(drawn).toEqual([]);
  expect(G.removed).toContain("IE-A061");

  const removals = G.log.filter((entry) => entry.key === "cardRemoved" && entry.args?.card === "IE-A061");
  expect(removals.length).toBeGreaterThan(0);
  // These entries carry no power attribution, so the fallback owner applies.
  expect(removals.every((entry) => entry.power === undefined)).toBe(true);

  // GE's own view keeps it; every other seat's log masks it (own hands stay visible).
  expect(
    asView(G, "0").log.filter((entry) => entry.key === "cardRemoved").map((entry) => entry.args?.card),
  ).toContain("IE-A061");
  for (const playerID of NON_GE) {
    const cards = asView(G, playerID).log
      .filter((entry) => entry.key === "cardRemoved")
      .map((entry) => entry.args?.card);
    expect(cards).not.toContain("IE-A061");
    expect(cards.every((card) => card === HIDDEN_CARD)).toBe(true);
  }
});

test("a faceup event play names its card to every seat", () => {
  const G = fresh();
  G.phase = "action";
  G.activePower = "GE";
  G.wtt = 4;
  // Assassination! is played as an event and raises the WTT to its maximum, so a
  // `wttMax` note naming the inciting card follows the public play line.
  G.powers.GE.hand.push("IE-A017");
  playCard(G, makeCtx("0"), "IE-A017", "event");

  const played = G.log.find((entry) => entry.key === "cardPlayed")!;
  expect(played.args).toMatchObject({card: "IE-A017", mode: "event"});

  // The event is faceup on the table, so every seat and the spectator read its title.
  for (const playerID of [...SEATS, null]) {
    const view = asView(G, playerID);
    const entry = view.log.find((e) => e.id === played.id)!;
    expect(entry.args?.card).toBe("IE-A017");
    expect(logText({key: entry.key, power: entry.power, args: entry.args}, "zh_CN")).toContain(
      cardById("IE-A017").titleZh,
    );
  }

});

test("a card spent for CP is announced to every seat", () => {
  const G = fresh();
  G.phase = "action";
  G.activePower = "GE";
  G.powers.GE.hand.push("IE-A021");
  playCard(G, makeCtx("0"), "IE-A021", "cp");

  const played = G.log.find((entry) => entry.key === "cardPlayed")!;
  expect(played.args).toMatchObject({card: "IE-A021", mode: "cp"});
  expect(asView(G, "0").log.find((e) => e.id === played.id)!.args?.card).toBe("IE-A021");

  // 12.0: the CP play is open, so the log names the card for opponents and
  // spectators; only the hidden zones (hand, deck, discard order) stay redacted.
  for (const playerID of [...NON_GE, null]) {
    const view = asView(G, playerID);
    expect(view.log.find((e) => e.id === played.id)!.args?.card).toBe("IE-A021");
    expect(view.discard).toEqual([]);
    expect(view.discardCount).toBe(1);
    expect(view.powers.GE.hand).toEqual([]);
  }
});

test("a mid-turn reshuffle re-masks private entries about an already played card", () => {
  const G = fresh();
  G.phase = "action";
  G.activePower = "GE";
  G.powers.GE.hand.push("IE-A021");
  playCard(G, makeCtx("0"), "IE-A021", "cp");

  // The CP play is public, but a reshuffle returns the card to the deck and it can
  // reach another hand; a later private entry naming it must not inherit that.
  G.log.push({id: 9000, turn: G.turn, phase: G.phase, key: "deckReshuffled", args: {deck: 20}});
  G.log.push({id: 9001, turn: G.turn, phase: G.phase, power: "FR", key: "eventDiscard", args: {card: "IE-A021"}});

  expect(asView(G, "1").log.find((e) => e.id === 9001)!.args?.card).toBe(HIDDEN_CARD);
  expect(asView(G, null).log.find((e) => e.id === 9001)!.args?.card).toBe(HIDDEN_CARD);
  // The announcement itself stays public.
  const played = G.log.find((entry) => entry.key === "cardPlayed")!;
  expect(asView(G, "1").log.find((e) => e.id === played.id)!.args?.card).toBe("IE-A021");
});

test("an incitingCard note follows the public play of that card but nothing else leaks", () => {
  const G = fresh();
  G.phase = "action";
  G.activePower = "GE";
  G.wtt = 4;
  G.powers.GE.hand.push("IE-A017");
  playCard(G, makeCtx("0"), "IE-A017", "event");

  // `wttMax` is logged without a power, but names the inciting card.
  const wttMax = G.log.find((entry) => entry.key === "wttMax")!;
  expect(wttMax.power).toBeUndefined();
  expect(wttMax.args?.incitingCard).toBe("IE-A017");

  const ownerEntry = asView(G, "0").log.find((entry) => entry.id === wttMax.id)!;
  expect(ownerEntry.args?.incitingCard).toBe("IE-A017");

  // The inciting card was played faceup this turn, so the note is readable.
  for (const playerID of [...SEATS, null]) {
    const entry = asView(G, playerID).log.find((e) => e.id === wttMax.id)!;
    expect(entry.args?.incitingCard).toBe("IE-A017");
    expect(entry.key).toBe("wttMax");
  }

  // A random discard's `card` was never revealed, so only `incitingCard` is exempt.
  const randomDiscard = JSON.parse(JSON.stringify(G)) as ImperialElegyState;
  randomDiscard.log = [
    {id: 900, turn: randomDiscard.turn, phase: randomDiscard.phase, power: "FR", key: "eventDiscard", args: {card: "IE-A098"}},
  ];
  for (const playerID of [...SEATS.slice(1), null]) {
    if (playerID === "2") continue; // FR owns the entry and keeps its own log.
    expect(asView(randomDiscard, playerID).log[0].args?.card).toBe(HIDDEN_CARD);
  }

  // A genuinely public entry is byte-for-byte unchanged for every viewer.
  const publicEntry = G.log.find((entry) => entry.key === "campaignStarted")!;
  expect(publicEntry.power).toBeUndefined();
  for (const playerID of [...SEATS, null]) {
    const entry = asView(G, playerID).log.find((e) => e.id === publicEntry.id)!;
    expect(entry).toEqual(publicEntry);
    expect(entry.args).toEqual({});
  }
});

test("12.13.1 an accepted Modernization gift is faceup; the offer itself names only its CP", () => {
  const G = fresh();
  G.phase = "action";
  G.activePower = "OT";
  G.powers.OT.hand.push("IE-H-OT-11");
  G.powers.OT.selectedHomeCard = "IE-H-OT-11";
  // Only the UK can offer, so the round is offer -> accept.
  G.powers.UK.hand.push("IE-A029");
  for (const power of ["GE", "FR", "AU", "RU"] as Power[]) G.powers[power].hand = [];

  playCard(G, makeCtx("5"), "IE-H-OT-11", "event");
  const offer = G.pending!;
  expect(offer.power).toBe("UK");
  expect(offer.options.map((o) => o.id)).toContain("offer:IE-A029");

  resolvePending(G, makeCtx("1") as never, "offer:IE-A029");
  resolvePending(G, makeCtx("5") as never, "accept:IE-A029");

  const offered = G.log.find((entry) => entry.key === "modernizationOffered")!;
  const accepted = G.log.find((entry) => entry.key === "modernizationAccepted")!;
  expect(accepted.args).toMatchObject({card: "IE-A029", from: "UK"});

  for (const playerID of [...SEATS, null]) {
    const view = asView(G, playerID);
    // The card sits faceup in the Ottoman industrialization slot, so all may read it.
    expect(view.log.find((e) => e.id === accepted.id)!.args?.card).toBe("IE-A029");
    // "They tell the OT player the CP value" — the CP is public, the card the
    // UK was still holding is not.
    const offeredInView = view.log.find((e) => e.id === offered.id)!;
    expect(offeredInView.args?.cp).toBe(cardById("IE-A029").cp);
    if (playerID !== "1") expect(offeredInView.args?.card).toBe(HIDDEN_CARD);
  }
});


test("25.5 top-up logs hide private drawn/kept NG ids from opponents until scoring", () => {
  const G = fresh();
  for (const power of POWERS) {
    G.powers[power].goals = [];
    G.powers[power].goalDeck = [];
  }
  for (const power of POWERS) {
    if (power !== "GE") G.powers[power].goals = ["NG-26", "NG-27", "NG-28"];
  }
  G.powers.GE.goals = ["NG-08"];
  G.powers.GE.goalDeck = ["NG-26", "NG-27", "NG-28", "NG-29", "NG-30"];
  outbreakGreatWar(G, makeCtx(), "GE", "test", undefined, {interactive: true});
  expect(G.pending?.kind).toBe("outbreakGoal");
  resolvePending(G, makeCtx("0") as never, G.pending!.options[0].id);
  expect(G.pending?.kind).toBe("outbreakGoal");

  const entry = G.log.reduce((last, item) => item.key === "outbreakGoalTopUp" ? item : last, G.log[0]);
  expect(entry.key).toBe("outbreakGoalTopUp");
  expect(typeof entry.args?.goal).toBe("string");
  expect(typeof entry.args?.drawnGoals).toBe("string");

  const owner = asView(G, "0");
  const ownerEntry = owner.log.find((item) => item.id === entry.id)!;
  expect(ownerEntry.args?.goal).toBe(entry.args?.goal);
  expect(ownerEntry.args?.drawnGoals).toBe(entry.args?.drawnGoals);
  expect(ownerEntry.args?.returnedGoals).toBe(entry.args?.returnedGoals);

  const otherSeat = String(POWERS.indexOf("FR"));
  for (const seat of [otherSeat, null]) {
    const view = asView(G, seat);
    const masked = view.log.find((item) => item.id === entry.id)!;
    expect(masked.args?.goal).toBeUndefined();
    expect(masked.args?.drawnGoals).toBeUndefined();
    expect(masked.args?.returnedGoals).toBeUndefined();
    expect(masked.args?.drawn).toBe(entry.args?.drawn);
    expect(logText(masked, "en")).not.toContain("NG-");
    expect(view.powers.GE.goals).toEqual([]);
    expect(view.powers.GE.goalDeck).toEqual([]);
    expect(view.powers.GE.outbreakGoalScores).toBeUndefined();
  }

  let guard = 0;
  while (G.pending !== null && ["outbreakGoal", "nationalWillBoost", "nationalWillEcHost"].includes(G.pending.kind)) {
    const pending = G.pending;
    resolvePending(G, makeCtx(seatOfPower(pending.power)) as never, pending.options[0].id);
    if ((guard += 1) > 100) throw new Error("outbreak did not finish");
  }

  expect(G.powers.GE.outbreakGoalScores).toHaveLength(3);
  for (const seat of [otherSeat, null]) {
    const view = asView(G, seat);
    expect(view.powers.GE.outbreakGoalScores).toEqual(G.powers.GE.outbreakGoalScores);
    const scoredLog = view.log.find((item) => item.key === "outbreakGoalsScored" && item.power === "GE");
    expect(scoredLog).toBeDefined();
    expect(scoredLog!.args?.goals).toBe(G.powers.GE.outbreakGoalScores!.map((line) => line.goal).join(","));
  }
});

test("playerView never writes into a frozen master state (26.1 faceup combat cards)", () => {
  const G = fresh();
  G.gw = {
    active: true,
    turn: 0,
    order: [],
    belligerents: ["GE", "FR"],
    neutrals: [],
    te: ["FR"],
    ta: ["GE"],
    usIn: false,
    italyIn: false,
    usStability: 3,
    usManpower: 3,
    usBudget: 4,
    italyStability: 3,
    italyManpower: 3,
    italyBudget: 2,
    italyAlliance: "neutral",
    trenches: {},
    lastColonialWar: null,
    victor: null,
    outbreakDone: true,
    nationalWillDone: true,
    bonusImpulses: [],
    combatCardsInFront: [{holder: "GE", cardId: "IE-GW-03"}],
  } as never;
  // boardgame.io hands `playerView` a frozen master state in a local match; the
  // old faceup-combat sync wrote into `G.flags` and threw.
  const frozen = JSON.parse(JSON.stringify(G));
  const deepFreeze = (value: unknown): void => {
    if (value === null || typeof value !== "object") return;
    for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child);
    Object.freeze(value);
  };
  deepFreeze(frozen);
  expect(() => redactForView(frozen as ImperialElegyState, "0")).not.toThrow();
});
