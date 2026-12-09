import {INVALID_MOVE} from "boardgame.io/core";
import {ACTION_CARDS} from "./constant/cards.data";
import {placeUnit} from "./engine/effects";
import {setupImperialElegy} from "./engine/setup";
import {pacify, playCard, playResponseCard, resolvePending, responseCardEligibility} from "./moves";
import {eventPlayability} from "./engine/playability";
import {openCrisisDecision} from "./engine/greatWar";
import {POWERS} from "./types";

const makeCtx = (playerID: string | null = "0") => ({
  playerID,
  random: {Die: (n: number) => 3},
  events: {setPhase: () => {}, setActivePlayers: () => {}, endGame: () => {}, endTurn: () => {}},
  turn: 1,
  phase: "action",
}) as any;

const fresh = () => setupImperialElegy(makeCtx());

const makeCtxWith = (dice: number[]) => ({
  ...makeCtx("0"),
  random: {Die: () => dice.shift() ?? 3},
}) as any;

const clearHands = (G: ReturnType<typeof fresh>) => {
  for (const p of POWERS) G.powers[p].hand = [];
};

/** Put a response card in GE's hand and play it, stopping on its option choice. */
const startResponse = (cardId: string) => {
  const G = fresh();
  G.phase = "action";
  G.activePower = "GE";
  G.cpRemaining = 0;
  clearHands(G);
  G.powers.GE.hand = [cardId];
  const ctx = makeCtx("0");

  expect(playResponseCard(G, ctx, cardId)).toBeUndefined();
  expect(G.pending?.kind).toBe("eventChoice");
  expect(G.pending?.power).toBe("GE");
  expect(G.flags.pendingResponse).toBe(true);
  return {G, ctx};
};

test("International Conference prints two distinct, non-empty options", () => {
  const card = ACTION_CARDS.find((c) => c.id === "IE-A067")!;
  expect(card.type).toBe("response");
  expect(card.options).toHaveLength(2);

  const [crisis, reduceWtt] = card.options!;
  for (const option of card.options!) {
    expect(option.label.length).toBeGreaterThan(0);
    expect(option.labelZh.length).toBeGreaterThan(0);
    expect(option.text.length).toBeGreaterThan(0);
    expect(option.textZh.length).toBeGreaterThan(0);
    expect(option.effects.length).toBeGreaterThan(0);
    expect(option.effects.some((e) => e.type !== "note")).toBe(true);
  }
  expect(crisis.effects).not.toEqual(reduceWtt.effects);
  expect(JSON.stringify(crisis.effects)).toContain("internationalConference");
  expect(JSON.stringify(reduceWtt.effects)).toContain('"wtt"');
});

/** A67's printed response window is the open crisis decision itself. */
const startCrisisResponse = (inciting: string | null = null) => {
  const G = fresh();
  G.phase = "action";
  G.activePower = "GE";
  G.cpRemaining = 0;
  clearHands(G);
  G.powers.GE.hand = ["IE-A067"];
  G.wtt = 5;
  G.resolvingCard = inciting;
  const ctx = makeCtx("0");
  openCrisisDecision(G, ctx, "GE", []);
  expect(G.pending?.kind).toBe("crisis");
  return {G, ctx};
};

test("International Conference is not a generic impulse response", () => {
  const G = fresh();
  G.phase = "action";
  G.activePower = "GE";
  G.cpRemaining = 0;
  G.powers.GE.hand = ["IE-A067"];

  expect(responseCardEligibility(G, "GE", "IE-A067")).toMatchObject({
    ok: false,
    reason: "crisis-window",
  });
  expect(playResponseCard(G, makeCtx("0"), "IE-A067")).toBe(INVALID_MOVE);
  expect(G.powers.GE.hand).toContain("IE-A067");
});

test("International Conference adds its +2 DRM and keeps the crisis roll open", () => {
  const {G, ctx} = startCrisisResponse();

  expect(G.flags.crisisDrm).toBeUndefined();
  expect(playResponseCard(G, ctx, "IE-A067")).toBeUndefined();

  expect(G.flags.crisisDrm).toBe(2);
  expect(G.pending?.kind).toBe("crisis");
  expect(G.pending?.options.map((o) => o.id)).toEqual(["roll"]);
  expect(G.flags.pendingResponse).toBeUndefined();
  expect(G.powers.GE.hand).not.toContain("IE-A067");
  expect(G.discard.filter((id) => id === "IE-A067")).toHaveLength(1);
});

test("International Conference cannot answer Impulsive Ruler's crisis", () => {
  const {G} = startCrisisResponse("IE-A105");

  expect(responseCardEligibility(G, "GE", "IE-A067")).toMatchObject({
    ok: false,
    reason: "impulsive-ruler",
  });
});

test("International Conference is not a response to a crisis below WTT 5", () => {
  // "Play when the WTT reaches 5": a crisis a card's own effect incites at a
  // lower tension is not the roll this card amends.
  const {G} = startCrisisResponse();
  G.wtt = 4;

  expect(responseCardEligibility(G, "GE", "IE-A067")).toMatchObject({
    ok: false,
    reason: "crisis-window",
  });
  expect(playResponseCard(G, makeCtx("0"), "IE-A067")).toBe(INVALID_MOVE);
  expect(G.powers.GE.hand).toContain("IE-A067");
});

test("International Conference's event mode needs the WTT at 5", () => {
  const G = fresh();
  G.phase = "action";
  G.activePower = "GE";
  G.cpRemaining = 0;
  clearHands(G);
  G.powers.GE.hand = ["IE-A067"];
  const ctx = makeCtx("0");

  // Printed "Play when the WTT reaches 5": below the top of the track the
  // normal-event mode is shut, so the card cannot bank a free WTT decrease.
  G.wtt = 4;
  expect(eventPlayability(G, "GE", "IE-A067")).toMatchObject({ok: false, reason: "wtt-max"});
  expect(playCard(G, ctx, "IE-A067", "event")).toBe(INVALID_MOVE);
  expect(G.powers.GE.hand).toContain("IE-A067");
  expect(G.wtt).toBe(4);

  // At 5 the printed normal-event mode is the WTT decrease; the +2 DRM stays
  // exclusive to the open crisis window.
  G.wtt = 5;
  expect(playCard(G, ctx, "IE-A067", "event")).toBeUndefined();
  expect(G.wtt).toBe(4);
  expect(G.flags.crisisDrm ?? 0).toBe(0);
  expect(G.pending).toBeNull();
  expect(G.discard).toContain("IE-A067");
});

test("International Conference's normal event waits for a pending decision", () => {
  // The normal-event mode is a standard impulse play, so it cannot pre-empt the
  // crisis decision whose roll it would otherwise amend as a response.
  const {G} = startCrisisResponse();
  expect(eventPlayability(G, "GE", "IE-A067")).toMatchObject({ok: false, reason: "pending"});
  expect(playCard(G, makeCtx("0"), "IE-A067", "event")).toBe(INVALID_MOVE);
  expect(G.pending?.kind).toBe("crisis");
  expect(G.wtt).toBe(5);
});

test("Indian Ocean Arms Trade prints two distinct, non-empty options", () => {
  const card = ACTION_CARDS.find((c) => c.id === "IE-A065")!;
  expect(card.type).toBe("response");
  expect(card.options).toHaveLength(2);

  const [armsTrade, flipRebel] = card.options!;
  for (const option of card.options!) {
    expect(option.label.length).toBeGreaterThan(0);
    expect(option.labelZh.length).toBeGreaterThan(0);
    expect(option.text.length).toBeGreaterThan(0);
    expect(option.textZh.length).toBeGreaterThan(0);
    expect(option.effects.length).toBeGreaterThan(0);
    expect(option.effects.some((e) => e.type !== "note")).toBe(true);
  }
  expect(armsTrade.effects).not.toEqual(flipRebel.effects);
  expect(JSON.stringify(armsTrade.effects)).toContain("indianOceanArms");
  expect(JSON.stringify(flipRebel.effects)).toContain("flipReducedRebelToFull");
});

/**
 * A65's white box is printed "Play prior to a pacification roll", so it is
 * offered by `pacify`'s printed `a065` argument at the roll itself.  Its grey
 * box ("play as a normal event to flip a rebel army") is the ordinary impulse
 * event and is exercised separately below.
 */
const startPacifyWithArmsTrade = (dice: number[] = [3, 3]) => {
  const G = fresh();
  G.phase = "action";
  G.activePower = "GE";
  G.cpRemaining = 5;
  clearHands(G);
  G.powers.GE.hand = ["IE-A065"];
  for (const space of Object.values(G.spaces)) space.pacification = 0;
  G.spaces.dagestan.control = null;
  G.spaces.dagestan.influence = "GE";
  G.spaces.dagestan.pacification = 3;
  // 12.11 requires a land unit in the space to pacify it.
  placeUnit(G, "GE", "army", "dagestan", 2);
  const ctx = makeCtxWith(dice);

  expect(pacify(G, ctx, "dagestan", "marker")).toBeUndefined();
  return {G, ctx};
};

test("the response face is only offered in the pacification window", () => {
  const G = fresh();
  G.phase = "action";
  G.activePower = "GE";
  G.cpRemaining = 0;
  G.powers.GE.hand = ["IE-A065"];
  expect(responseCardEligibility(G, "GE", "IE-A065")).toMatchObject({
    ok: false,
    reason: "pacification-window",
  });
  expect(playResponseCard(G, makeCtx("0"), "IE-A065")).toBe(INVALID_MOVE);
  expect(G.powers.GE.hand).toContain("IE-A065");
});

test("the marker mode decreases the marker before the roll and draws a card", () => {
  // 5 + 5 + the reduced marker (2) = 12: the roll only reaches 10+ if the
  // card's -1 was applied before it.
  const {G} = startPacifyWithArmsTrade([5, 5]);

  expect(G.powers.GE.hand).not.toContain("IE-A065");
  expect(G.powers.GE.hand).toHaveLength(1);
  expect(G.discard.filter((id) => id === "IE-A065")).toHaveLength(1);
  expect(G.spaces.dagestan.control).toBe("GE");
  expect(G.spaces.dagestan.pacification).toBe(0);
  expect(G.log.some((entry) => entry.key === "pacified" && entry.args?.space === "dagestan" && entry.args?.roll === 12)).toBe(true);
  expect(G.pending).toBeNull();
});

/**
 * A65's grey box: "Play as a normal event to flip a rebel army from reduced to
 * full strength. Draw an additional card."  The normal-event play resolves only
 * this half — never the pre-roll marker decrease.
 */
const startArmsTradeEvent = (spaces: {owner: string; space: string}[]) => {
  const G = fresh();
  G.phase = "action";
  G.activePower = "GE";
  G.cpRemaining = 0;
  clearHands(G);
  G.powers.GE.hand = ["IE-A065"];
  const rebels = spaces.map(({owner, space}) => placeUnit(G, owner, "rebelArmy", space, 1));
  return {G, rebels, ctx: makeCtx("0")};
};

test("the normal event flips the chosen reduced rebel and draws a card", () => {
  const {G, rebels, ctx} = startArmsTradeEvent([
    {owner: "REBEL:Poland", space: "poland"},
    {owner: "REBEL:Ireland", space: "ireland"},
  ]);
  // A pacification marker in the flipped space must not be touched: that is
  // the white box's effect, not this one.
  G.spaces.ireland.pacification = 2;
  const handBefore = G.powers.GE.hand.length;

  expect(eventPlayability(G, "GE", "IE-A065")).toEqual({ok: true});
  expect(playCard(G, ctx, "IE-A065", "event")).toBeUndefined();
  // The printed OR chooser must not open; instead the player chooses which
  // reduced rebel army to flip.
  expect(G.pending?.kind).toBe("eventTargetSpace");
  expect(G.pending?.options.map((option) => option.id).sort()).toEqual(["ireland", "poland"]);

  expect(resolvePending(G, ctx, "ireland")).toBeUndefined();

  expect(G.units[rebels[1].id].steps).toBe(2);
  expect(G.units[rebels[0].id].steps).toBe(1);
  expect(G.spaces.ireland.pacification).toBe(2);
  expect(G.powers.GE.hand).toHaveLength(handBefore);
  expect(G.discard.filter((id) => id === "IE-A065")).toHaveLength(1);
  expect(G.pending).toBeNull();
});

test("the normal event is refused with a printed reason when no rebel is reduced", () => {
  const G = fresh();
  G.phase = "action";
  G.activePower = "GE";
  G.cpRemaining = 0;
  clearHands(G);
  G.powers.GE.hand = ["IE-A065"];

  expect(eventPlayability(G, "GE", "IE-A065")).toEqual({ok: false, reason: "no-reduced-rebel"});
  expect(playCard(G, makeCtx("0"), "IE-A065", "event")).toBe(INVALID_MOVE);
  expect(G.powers.GE.hand).toContain("IE-A065");
});

test("declining the card rolls the pacification as printed", () => {
  const G = fresh();
  G.phase = "action";
  G.activePower = "GE";
  G.cpRemaining = 5;
  clearHands(G);
  G.powers.GE.hand = ["IE-A065"];
  for (const space of Object.values(G.spaces)) space.pacification = 0;
  G.spaces.dagestan.control = null;
  G.spaces.dagestan.influence = "GE";
  G.spaces.dagestan.pacification = 0;
  // 12.11 requires a land unit in the space to pacify it.
  placeUnit(G, "GE", "army", "dagestan", 2);

  expect(pacify(G, makeCtxWith([6, 6]), "dagestan")).toBeUndefined();

  expect(G.powers.GE.hand).toContain("IE-A065");
  expect(G.spaces.dagestan.control).toBe("GE");
});

test("asking for the card without holding it is refused before any CP is spent", () => {
  const G = fresh();
  G.phase = "action";
  G.activePower = "GE";
  G.cpRemaining = 5;
  clearHands(G);
  G.spaces.dagestan.influence = "GE";
  const before = G.cpRemaining;

  expect(pacify(G, makeCtx("0"), "dagestan", "marker")).toBe(INVALID_MOVE);
  expect(G.cpRemaining).toBe(before);
  expect(G.pending ?? null).toBeNull();
});
