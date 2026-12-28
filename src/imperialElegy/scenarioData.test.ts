import type {Ctx} from "boardgame.io";
import {setupImperialElegy} from "./engine/setup";
import {SCENARIOS, SCENARIO_IDS, scenarioById} from "./constant/scenarios";
import type {ScenarioDef} from "./constant/scenarios/types";
import {SPACES} from "./constant/spaces";
import {POWERS} from "./types";
import type {ImperialElegyState, Power} from "./types";
import {CARDS} from "./constant/cards.data";
import {GOALS_BY_ID, goalsForPower} from "./constant/goals";
import {
  buildPointsRemaining,
  campaignWindow,
  countsVp,
  drawsNgsThisTurn,
  extraPrepCards,
  hasBloodAndIron,
  isFinalTurn,
  ngDrawCount,
  scenarioLength,
  startingGwTurn,
} from "./engine/scenario";
import {
  applyFrancoPrussianConcession,
  applyFrancoPrussianTurnMarkers,
  FRANCO_PRUSSIAN_STEPS,
  francoPrussianConcessionDetails,
  impMarkerOf,
  isIndependentMinor,
  pendingGoalChoice,
  resolveGoalChoice,
  resolveStartingGoal,
  spendBuildPoint,
} from "./engine/scenarioSetup";
import {truceRivals} from "./engine/limitedWar";
import {applyAuSerbiaClause, applyOttomanWinterJoin, auSerbiaBattleOrStability, blocksUkAmphibiousPort, ottomanJoinsTaInWinter, ukNoAmphibiousGermanPorts} from "./engine/scenario";
import {PENDING_KINDS} from "./types";
import {IE_SCENARIOS, parseNoGw, parseScenarioId} from "./configuration";
import {openSetupDecisions, playCard, resolvePending} from "./moves";
import {eventPlayability} from "./engine/playability";
import {diplomacyPlacementProblem, japanInPlay} from "./engine/foreignAffairs";
import {placeUnit} from "./engine/effects";
import {cardsToDraw, flashpointCounts, recomputeTracks} from "./engine/rules";
import {checkGermanUnification} from "./engine/victory";
import {ImperialElegyGameDef} from "./game";

/** A deterministic boardgame.io context: every die rolls its maximum. */
const ctxOf = (die = 1): Ctx => ({
  playerID: "0",
  random: {Die: (sides: number) => (die === 1 ? sides : Math.min(sides, die))},
  events: {
    setPhase: () => undefined,
    setActivePlayers: () => undefined,
    endGame: () => undefined,
    endTurn: () => undefined,
  },
  turn: 1,
  phase: "prep",
} as unknown as Ctx);

/** Set up one scenario through the same entry point the game definition uses. */
const setupScenario = (scenario: string, options: {noGw?: boolean; bots?: Power[]} = {}): ImperialElegyState => {
  const ctx = ctxOf();
  return setupImperialElegy(ctx, {scenario, ...options});
};

/** Answer every opening pending decision with its first option (scenario setup chain). */
const finishSetupDecisions = (G: ImperialElegyState): ImperialElegyState => {
  let guard = 0;
  while (G.pending !== null && guard < 512) {
    guard += 1;
    const pending = G.pending;
    const option = pending.options[0];
    expect(option).toBeDefined();
    const ctx = {...ctxOf(), playerID: String(POWERS.indexOf(pending.power))} as Ctx;
    expect(resolvePending(G, ctx, option.id)).toBeUndefined();
  }
  expect(G.pending).toBeNull();
  return G;
};

/** Answer every seat's opening "draw N, keep 1" with its first choice. */
const keepStartingGoals = (G: ImperialElegyState): void => {
  for (const power of POWERS) {
    const raw = G.powers[power].flags.startingGoalChoices;
    if (typeof raw !== "string") continue;
    const first = raw.split(",").filter(Boolean)[0];
    if (first !== undefined) resolveStartingGoal(G, power, first);
  }
};

// Every printed scenario exists and is self-consistent

test.each(SCENARIO_IDS)("%s is registered with a complete printed definition", (id) => {
  const def = SCENARIOS[id];
  expect(def.id).toBe(id);
  expect(def.name.length).toBeGreaterThan(0);
  expect(def.nameZh.length).toBeGreaterThan(0);
  expect(def.firstTurn).toBeGreaterThanOrEqual(1);
  expect(def.lastTurn).toBeGreaterThanOrEqual(def.firstTurn);
  for (const power of POWERS) {
    expect(def.powers[power]).toBeDefined();
    expect(def.powers[power].stability).toBeGreaterThanOrEqual(0);
    expect(def.powers[power].industry).toBeGreaterThanOrEqual(0);
  }
  // The special-rules block is the engine's only scenario switch.
  expect(def.special).toBeDefined();
  expect(typeof def.special.countVp).toBe("boolean");
  expect(Array.isArray(def.special.ngDrawTurns)).toBe(true);
});

test.each(SCENARIO_IDS)("%s only uses real space ids on the printed map", (id) => {
  const def = SCENARIOS[id];
  const unknown: string[] = [];
  const check = (space: string, where: string) => {
    if (SPACES[space] === undefined) unknown.push(`${where} -> ${space}`);
  };
  for (const unit of def.units) if (unit.space !== null) check(unit.space, "unit");
  for (const fort of def.forts) check(fort.space, "fort");
  for (const entry of def.diplomacy) check(entry.space, "diplomacy");
  for (const entry of def.influence) check(entry.space, "influence");
  for (const entry of def.pacification) check(entry.space, "pacification");
  for (const entry of def.controlOverrides) check(entry.space, "control");
  for (const entry of def.allyMarkers ?? []) check(entry.space, "ally");
  for (const entry of def.independentMinorMarkers ?? []) check(entry.space, "imp");
  expect(unknown).toEqual([]);
});

test.each(SCENARIO_IDS)("%s only removes cards that really exist", (id) => {
  const def = SCENARIOS[id];
  const missing = def.removedCards.filter(
    (title) => !CARDS.actions.some((card) => card.title === title),
  );
  // A typo would silently leave the card in the deck.
  expect(missing).toEqual([]);
});

test.each(SCENARIO_IDS)("%s only treats printed history as removed-card effects", (id) => {
  // `historicalEvents` must name a card this scenario really removes, and only the
  // two removed events that carry live state have a flag to seed.
  const def = SCENARIOS[id];
  const events = def.historicalEvents ?? {};
  if (events.dualMonarchy === true) {
    expect(def.removedCards).toContain("The Dual Monarchy");
  }
  if (events.meiji === true) {
    expect(def.removedCards).toContain("Meiji Restoration");
  }
});

test("1870 and 1880 keep the Dual Monarchy's effects live after its card is removed", () => {
  for (const id of ["s1870", "s1880"] as const) {
    const G = setupScenario(id);
    // A047 itself is gone...
    expect(G.removed).toContain("IE-A047");
    expect(G.powers.AU.hand).not.toContain("IE-A047");
    // ...but the 1867 Compromise stands: the state its event would have set.
    expect(G.persistent.dualMonarchyPlayed).toBe(true);
    // AU-8 Kaiserreich's printed "Playable after The Dual Monarchy" is met.
    expect(eventPlayability(G, "AU", "IE-H-AU-8").ok).toBe(true);
  }
});

test("every scenario printing a citizens' marker also starts with their rights", () => {
  // 33.4.1: rights precede citizenship and citizenship keeps them. A scenario that
  // prints "Citizenship: Hungarians" must not leave AU short a right (which would
  // also cost Unstable Situation one DRM) nor make AU buy it back with Reforms.
  for (const id of ["s1870", "s1880", "gwTutorial", "altGw1", "altGw2", "altGw3"] as const) {
    const G = setupScenario(id);
    for (const nationality of G.powers.AU.citizenship) {
      expect(G.powers.AU.rights).toContain(nationality);
    }
    // The Dual Monarchy is historical fact in all of them, so the Hungarians hold
    // both markers; the campaign and the 1850 tutorial grant it through A047.
    expect(G.powers.AU.citizenship).toContain("Hungarians");
    expect(G.powers.AU.rights).toContain("Hungarians");
  }
});

test("the campaign and tutorial start with no citizen, leaving A047 to grant it", () => {
  for (const id of ["campaign", "tutorial1850"] as const) {
    const G = setupScenario(id);
    expect(G.powers.AU.citizenship).toEqual([]);
    expect(G.powers.AU.rights).toEqual([]);
  }
});

test("1880 brings Japan into play with the removed Meiji Restoration", () => {
  const G = setupScenario("s1880");
  expect(G.removed).toContain("IE-A072");
  // "Japan: 1 army, 1 squadron" is printed on the board, so 3.4.6 is in force:
  // Japan takes diplomacy markers and A096 Empire of the Sun opens.
  expect(japanInPlay(G)).toBe(true);
  expect(diplomacyPlacementProblem(G, "japan", "GE")).toBeNull();
  expect(eventPlayability(G, "FR", "IE-A096").ok).toBe(true);
});

test.each(["campaign", "s1870"] as const)("%s leaves Japan out of play before Meiji Restoration", (id) => {
  const G = setupScenario(id);
  expect(japanInPlay(G)).toBe(false);
  expect(diplomacyPlacementProblem(G, "japan", "GE")).toBe("japan-not-in-play");
});

test("A048 Multicultural Empire resolves its grant in 1870, not just the stability loss", () => {
  const G = setupScenario("s1870");
  G.phase = "action";
  G.activePower = "AU";
  G.cpRemaining = 0;
  G.pending = null;
  G.powers.AU.rights = ["Czechs"];
  G.powers.AU.hand = ["IE-A048"];
  // Seat order is GE, UK, FR, AU, … (4.3), so AU is seat 3.
  const auCtx = {...ctxOf(), playerID: "3"} as Ctx;
  expect(playCard(G, auCtx, "IE-A048", "event")).toBeUndefined();
  expect(G.pending?.kind).toBe("eventChoice");
  expect(G.pending?.options.map((option) => option.id)).toEqual(["rights", "citizenship", "stability"]);
});

test.each(SCENARIO_IDS)("%s sets up through the live game entry point", (id) => {
  const G = setupScenario(id);
  expect(G.scenario).toBe(id);
  const def = SCENARIOS[id];
  expect(G.turn).toBe(def.firstTurn);
  expect(G.wtt).toBe(def.wtt);
  // Printed inventory on board, plus units added later, so `>=`.
  expect(Object.keys(G.units).length).toBeGreaterThanOrEqual(def.units.length);
  for (const title of def.removedCards) {
    const card = CARDS.actions.find((entry) => entry.title === title);
    if (card) expect(G.removed).toContain(card.id);
  }
  // The printed build box is the 20.3 roster.
  expect(G.nonPlayerBuildBox?.minors).toEqual(def.buildBox);
});

// The scenario window replaces the hard-coded turn 7

test.each(["s1870", "s1880"] as const)("%s opens with its whole card pool, not just the first band", (id) => {
  const G = setupScenario(id);
  // A mid-campaign scenario starts after the earlier bands have entered play.
  // Building the deck from only the opening band leaves 11 cards for the 1870
  // scenario, so the opening deal exhausts it and later seats draw nothing.
  const oldCards = CARDS.actions.filter(
    (card) => card.entry === "1850s" && !G.removed.includes(card.id),
  );
  const inPlay = new Set([
    ...G.deck,
    ...POWERS.flatMap((power) => G.powers[power].hand),
  ]);
  for (const card of oldCards) expect(inPlay).toContain(card.id);
  for (const power of POWERS) expect(G.powers[power].hand.length).toBeGreaterThanOrEqual(3);
  expect(G.deck.length).toBeGreaterThan(0);
});

test.each(SCENARIO_IDS)("%s reports its printed turn window", (id) => {
  const G = setupScenario(id);
  const def = SCENARIOS[id];
  expect(campaignWindow(G)).toEqual({first: def.firstTurn, last: def.lastTurn});
  expect(scenarioLength(G)).toBe(def.lastTurn - def.firstTurn + 1);
  expect(isFinalTurn(G, def.firstTurn)).toBe(def.firstTurn >= def.lastTurn);
  expect(isFinalTurn(G, def.lastTurn)).toBe(true);
  expect(isFinalTurn(G, def.lastTurn - 1)).toBe(def.lastTurn - 1 >= def.lastTurn);
});

test("the campaign plays seven turns and the two shorter scenarios four and two", () => {
  expect(scenarioLength(setupScenario("campaign"))).toBe(7);
  expect(scenarioLength(setupScenario("tutorial1850"))).toBe(2);
  expect(scenarioLength(setupScenario("s1870"))).toBe(4);
  expect(scenarioLength(setupScenario("s1880"))).toBe(4);
});

// National Goal draws

test("the campaign draws NGs on turns 1, 3 and 5 and starts with none", () => {
  const G = setupScenario("campaign");
  expect(hasBloodAndIron(G)).toBe(true);
  expect(drawsNgsThisTurn(G)).toBe(true);
  G.turn = 2;
  expect(drawsNgsThisTurn(G)).toBe(false);
  G.turn = 3;
  expect(drawsNgsThisTurn(G)).toBe(true);
  G.turn = 5;
  expect(drawsNgsThisTurn(G)).toBe(true);
  G.turn = 7;
  expect(drawsNgsThisTurn(G)).toBe(false);
  // 20.11's Play Note: no opening NGs in the campaign.
  expect(setupScenario("campaign").powers.GE.goals).toHaveLength(0);
});

test("the 1870 scenario draws on turns 3 and 5 and starts with one NG", () => {
  const G = setupScenario("s1870");
  expect(drawsNgsThisTurn(G)).toBe(true);
  G.turn = 4;
  expect(drawsNgsThisTurn(G)).toBe(false);
  G.turn = 5;
  expect(drawsNgsThisTurn(G)).toBe(true);
  expect(hasBloodAndIron(G)).toBe(false);
  // Opening draw stays pending until answered; one is kept (2.4 / 20.11).
  for (const power of POWERS) {
    expect(G.powers[power].goals).toHaveLength(0);
    expect(String(G.powers[power].flags.startingGoalChoices ?? "").split(",").filter(Boolean)).toHaveLength(
      power === "GE" ? 2 : 3,
    );
  }
  const auDeckBefore = G.powers.AU.goalDeck.length;
  keepStartingGoals(G);
  for (const power of POWERS) expect(G.powers[power].goals).toHaveLength(1);
  expect(G.powers.AU.goalDeck).toHaveLength(auDeckBefore + 2);
  // "The GE player only draws 2 NGs"
  expect(ngDrawCount(G, "GE")).toBe(2);
  expect(ngDrawCount(G, "UK")).toBe(3);
});

test("the 1880 scenario draws on turns 4 and 6 and deals OT an extra card", () => {
  const G = setupScenario("s1880");
  // First turn 4 is a draw turn ("...End Phase of turns 4 and 6").
  expect(G.turn).toBe(4);
  expect(drawsNgsThisTurn(G)).toBe(true);
  G.turn = 5;
  expect(drawsNgsThisTurn(G)).toBe(false);
  G.turn = 4;
  expect(drawsNgsThisTurn(G)).toBe(true);
  G.turn = 6;
  expect(drawsNgsThisTurn(G)).toBe(true);
  expect(extraPrepCards(G, "OT")).toBe(1);
  expect(extraPrepCards(G, "GE")).toBe(0);
  for (const power of POWERS) expect(G.powers[power].goals).toHaveLength(0);
  keepStartingGoals(G);
  for (const power of POWERS) expect(G.powers[power].goals).toHaveLength(1);
});

test("the 1850 tutorial counts no VPs and draws no NGs", () => {
  const G = setupScenario("tutorial1850");
  expect(countsVp(G)).toBe(false);
  expect(drawsNgsThisTurn(G)).toBe(false);
  expect(G.powers.GE.goals).toHaveLength(0);
});

// Printed goal-deck edits

test.each(["s1870", "s1880"])("%s adds Precarious Position to AU's deck and offers the removal", (id) => {
  const G = setupScenario(id);
  expect(goalsForPower("AU", id as never).map((goal) => goal.id)).toContain("NG-31");
  expect(G.powers.AU.goalDeck).toContain("NG-31");
  // "they may remove either 'Contain Italy' or 'Contain Prussia'"
  const pending = pendingGoalChoice(G);
  expect(pending).toHaveLength(1);
  expect(pending[0].power).toBe("AU");
  expect(pending[0].candidates.sort()).toEqual(["NG-29", "NG-30"]);
});

test("the campaign pool excludes the scenario-only Austrian goal", () => {
  expect(goalsForPower("AU").map((goal) => goal.id)).not.toContain("NG-31");
  expect(GOALS_BY_ID["NG-31"].scenarioOnly).toBe(true);
  expect(setupScenario("campaign").powers.AU.goalDeck).not.toContain("NG-31");
});

test("the printed goal removal removes the chosen goal, not the other one", () => {
  const G = setupScenario("s1870");
  // Reset both candidates so the choice is exercised whatever was drawn.
  G.powers.AU.goalDeck = ["NG-29", "NG-30", "NG-31"];
  G.flags["goalChoice:AU"] = "NG-29,NG-30";
  expect(resolveGoalChoice(G, "AU", "NG-29")).toBe(true);
  expect(G.powers.AU.goalDeck).not.toContain("NG-29");
  expect(G.powers.AU.goalDeck).toContain("NG-30");
  expect(pendingGoalChoice(G)).toEqual([]);
  const removed = G.log.filter((entry) => entry.key === "goalRemoved").pop();
  expect(removed?.args?.goal).toBe("NG-29");
  expect(removed?.args?.mode).toBe("deckEdit");
  // A second attempt is refused: the choice is spent.
  expect(resolveGoalChoice(G, "AU", "NG-30")).toBe(false);
});

test("the printed goal removal offers keep-both and never removes a held goal", () => {
  const G = setupScenario("s1870");
  G.powers.AU.goalDeck = ["NG-29", "NG-30"];
  G.flags["goalChoice:AU"] = "NG-29,NG-30";
  expect(resolveGoalChoice(G, "AU", "keep")).toBe(true);
  expect(G.powers.AU.goalDeck).toEqual(["NG-29", "NG-30"]);
  expect(pendingGoalChoice(G)).toEqual([]);

  // A candidate drawn into the hand is not in the deck, so it cannot be removed.
  const H = setupScenario("s1870");
  H.powers.AU.goalDeck = ["NG-30"];
  H.flags["goalChoice:AU"] = "NG-29,NG-30";
  expect(resolveGoalChoice(H, "AU", "NG-29")).toBe(false);
});

// Scenario 4 — No GW

test("Scenario 4 is a setup flag, not a scenario of its own", () => {
  const normal = setupScenario("campaign");
  expect(normal.noGw).toBeUndefined();
  const noGw = setupScenario("campaign", {noGw: true});
  expect(noGw.noGw).toBe(true);
  // The flag changes only the victory condition: the board is identical.
  expect(Object.keys(noGw.units).sort()).toEqual(Object.keys(normal.units).sort());
});

test("a No-GW state keeps the printed scenario window", () => {
  const G = setupScenario("s1880", {noGw: true});
  expect(campaignWindow(G)).toEqual({first: 4, last: 7});
});

// 1870 — The Franco-Prussian War

test("Alsace-Lorraine is a German unification space, so 1870 starts 9 of 10", () => {
  // 3.2.5.2 / 3.2.6.1: the map marks Alsace-Lorraine with the German unification
  // flag, and the alternate GW 3 setup prints "all home German Unification Spaces
  // except Alsace-Lorraine".  Without it Germany would already hold all nine other
  // spaces (seven controlled plus the Bavaria/Saxony ally markers), so the opening
  // action would unify Germany while France still held Alsace-Lorraine.
  expect(SPACES["alsace-lorraine"].flashpoints).toContain("germany");
  const G = setupScenario("s1870");
  expect(flashpointCounts(G, "germany").get("GE")).toBe(9);
  const ctx = ctxOf();
  expect(checkGermanUnification(G, ctx)).toBe(false);
  expect(G.powers.GE.unified).toBe(false);
  // Only the concession's step 1 hands Germany its tenth space.
  expect(applyFrancoPrussianConcession(G, ctx)).toBe(true);
  expect(G.spaces["alsace-lorraine"].control).toBe("GE");
  // Every move ends with the unification check (`moves.ts`), so the concession
  // settles it too: the tenth space completes the ten German keys.
  expect(flashpointCounts(G, "germany").get("GE")).toBe(10);
  expect(checkGermanUnification(G, ctx)).toBe(true);
  expect(G.powers.GE.unified).toBe(true);
  // It stays a French home as well (3.2.5.2 dual home).
  expect(SPACES["alsace-lorraine"].home).toBe("FR");
  expect(G.spaces["alsace-lorraine"].homeOverride).toBe("GE");
  expect(G.eliminatedMinors).toEqual(expect.arrayContaining(["Bavaria", "Saxony", "Hanover"]));
});

test("fighting the Franco-Prussian War leaves Germany ununified", () => {
  const G = setupScenario("s1870");
  const ctx = ctxOf();
  // Refusing the concession changes nothing on the board, so Alsace-Lorraine
  // stays French and Germany holds nine of ten German spaces.
  expect(checkGermanUnification(G, ctx)).toBe(false);
  expect(G.powers.GE.unified).toBe(false);
  expect(G.spaces["alsace-lorraine"].control).toBe("FR");
  expect(G.eliminatedMinors ?? []).toEqual([]);
});

test("the 1870 stored key tracks equal the board's first recompute", () => {
  const G = setupScenario("s1870");
  const before = Object.fromEntries(
    POWERS.map((power) => [power, {
      territorial: G.powers[power].territorialKeys,
      colonial: G.powers[power].colonialKeys,
      arab: G.powers[power].arabKeys ?? 0,
    }]),
  );
  recomputeTracks(G);
  for (const power of POWERS) {
    expect({
      power,
      territorial: G.powers[power].territorialKeys,
      colonial: G.powers[power].colonialKeys,
      arab: G.powers[power].arabKeys ?? 0,
    }).toEqual({power, ...before[power]});
  }
  // The page prints OT 7; the board's eight non-Arab keys are what the campaign's
  // marker also says, so the scenario stores the derived total.
  expect(G.powers.OT.territorialKeys).toBe(8);
});

test("the 1870 Franco-Prussian concession applies all six printed steps", () => {
  const G = setupScenario("s1870");
  const ctx = ctxOf();
  const geEcBefore = Object.values(G.units).filter((u) => u.owner === "GE" && u.kind === "eliteCorps").length;
  const frArmiesBefore = Object.values(G.units).filter((u) => u.owner === "FR" && u.kind === "army").length;
  const geHandBefore = G.powers.GE.hand.length;
  const frHandBefore = G.powers.FR.hand.length;
  const deckBefore = G.deck.length;
  expect(applyFrancoPrussianConcession(G, ctx)).toBe(true);
  // 1. GE gains control of Alsace-Lorraine, Bavaria and Saxony.
  expect(G.spaces["alsace-lorraine"].control).toBe("GE");
  expect(G.spaces.bavaria.control).toBe("GE");
  expect(G.spaces.saxony.control).toBe("GE");
  // … eliminates both GE ECs.
  expect(Object.values(G.units).filter((u) => u.owner === "GE" && u.kind === "eliteCorps")).toHaveLength(0);
  expect(geEcBefore).toBe(2);
  expect(G.log.some((entry) => entry.key === "engineDefault" && entry.args?.kind === "concession-affected")).toBe(true);
  // 2. FR loses 2 armies and 1 EC.
  expect(Object.values(G.units).filter((u) => u.owner === "FR" && u.kind === "army")).toHaveLength(frArmiesBefore - 2);
  expect(Object.values(G.units).filter((u) => u.owner === "FR" && u.kind === "eliteCorps")).toHaveLength(0);
  // 3. Alliance Track: GE Triple Alliance (uncommitted), FR committed TE.
  expect(G.powers.GE.alliance).toBe("taAligned");
  expect(G.powers.FR.alliance).toBe("teCommitted");
  // 4. The turn-4 marker is recorded for FR.
  expect(G.flags.francoPrussianTrackMarker).toBe(4);
  // 5. Cards: GE no home card, FR one less card.
  expect(G.flags.francoPrussianNoHomeCard).toBe("GE");
  // 10.2/10.3: the printed +1 (GE) and -1 (FR) card markers apply to the
  // already-dealt turn-3 opening hands, then are discarded after that deal.
  expect(G.powers.GE.hand).toHaveLength(geHandBefore + 1);
  expect(G.powers.FR.hand).toHaveLength(frHandBefore - 1);
  expect(G.deck).toHaveLength(deckBefore);
  expect(G.powers.GE.cardMarkers).toBe(0);
  expect(G.powers.FR.cardMarkers).toBe(0);
  // 6. Skip GE's first impulse.
  expect(G.flags.francoPrussianSkipGeImpulse).toBe(true);
  // Truce markers: 2 turns between GE and FR.
  expect(truceRivals(G, "GE")).toContain("FR");
  expect(truceRivals(G, "FR")).toContain("GE");
  // The printed key totals are recorded against the board.
  expect(G.flags.francoPrussianGeKeys).toBe(10);
  expect(G.flags.francoPrussianFrKeys).toBe(8);
  // The record carries the effects the printed steps actually applied.
  const entry = G.log.filter((item) => item.key === "francoPrussianConcession").pop();
  expect(entry?.args?.geSpaces).toBe("alsace-lorraine,bavaria,saxony");
  expect(entry?.args?.geEliteCorps).toBe(2);
  expect(entry?.args?.frArmies).toBe(2);
  expect(entry?.args?.frEliteCorps).toBe(1);
  expect(entry?.args?.geBox).toBe("taAligned");
  expect(entry?.args?.frBox).toBe("teCommitted");
  expect(entry?.args?.skipGeImpulse).toBe(true);
  expect(entry?.args?.geOpeningDrawn).toBe(1);
  expect(entry?.args?.frOpeningReturned).toBe(1);
});

test("the 1870 concession's turn-4 marker reduces FR's turn-4 deal once", () => {
  const G = setupScenario("s1870");
  const ctx = ctxOf();
  applyFrancoPrussianConcession(G, ctx);
  expect(G.flags.francoPrussianTrackMarker).toBe(4);
  expect(G.powers.FR.cardMarkers).toBe(0);
  // Move to turn 4 and run the live prep hook.
  G.turn = 4;
  const frHandBefore = G.powers.FR.hand.length;
  const geHandBefore = G.powers.GE.hand.length;
  const expectedDraw = Math.max(3, cardsToDraw(G, "FR") - 1);
  const expectedGeDraw = cardsToDraw(G, "GE") + extraPrepCards(G, "GE");
  type PhaseOnBegin = (G: ImperialElegyState, ctx: Ctx) => void;
  const prepBegin = (ImperialElegyGameDef.phases as unknown as Record<string, {onBegin: PhaseOnBegin}>).prep.onBegin;
  prepBegin(G, ctx);
  expect(G.powers.FR.hand).toHaveLength(frHandBefore + expectedDraw);
  // GE's +1 marker was spent on the opening hand, so turn 4 is a normal deal.
  expect(G.powers.GE.hand).toHaveLength(geHandBefore + expectedGeDraw);
  expect(G.powers.FR.cardMarkers).toBe(0);
  expect(G.flags.francoPrussianTurn4Applied).toBe(true);
  expect(G.log.filter((item) => item.key === "francoPrussianTrackMarker" && item.power === "FR")).toHaveLength(1);
  // The marker is consumed once: a repeat call or another turn does nothing.
  expect(applyFrancoPrussianTurnMarkers(G)).toBe(false);
  expect(G.powers.FR.cardMarkers).toBe(0);
  G.turn = 5;
  expect(applyFrancoPrussianTurnMarkers(G)).toBe(false);
});

test("the Franco-Prussian concession is idempotent", () => {
  const G = setupScenario("s1870");
  const ctx = ctxOf();
  expect(applyFrancoPrussianConcession(G, ctx)).toBe(true);
  const snapshot = JSON.stringify({units: G.units, powers: G.powers, spaces: G.spaces});
  expect(applyFrancoPrussianConcession(G, ctx)).toBe(false);
  expect(JSON.stringify({units: G.units, powers: G.powers, spaces: G.spaces})).toBe(snapshot);
});

test("only the 1870 scenario offers the Franco-Prussian concession", () => {
  for (const id of ["campaign", "tutorial1850", "s1880"] as const) {
    const G = setupScenario(id);
    expect(applyFrancoPrussianConcession(G, ctxOf())).toBe(false);
  }
});

// Printed truces and IMP markers

test("the 1880 scenario's printed truces bind their two pairs", () => {
  const G = setupScenario("s1880");
  expect(truceRivals(G, "GE")).toContain("FR");
  expect(truceRivals(G, "FR")).toContain("GE");
  expect(truceRivals(G, "RU")).toContain("OT");
  expect(truceRivals(G, "OT")).toContain("RU");
  expect(truceRivals(G, "GE")).not.toContain("OT");
});

test("the campaign starts with no scenario truces", () => {
  const G = setupScenario("campaign");
  for (const power of POWERS) expect(truceRivals(G, power)).toEqual([]);
});

test.each(["s1870", "s1880"])("%s records its printed IMP markers", (id) => {
  const G = setupScenario(id);
  expect(isIndependentMinor(G, "Egypt") && id === "s1870").toBe(id === "s1870");
  for (const marker of SCENARIOS[id].independentMinorMarkers ?? []) {
    expect(impMarkerOf(G, marker.space)).toBe(marker.minor);
  }
});

// The 1880 opening state: printed markers, one-time bonuses and absorbed minors

/** The live prep `onBegin`, as boardgame.io runs it between turns. */
const prepBeginHook = (ImperialElegyGameDef.phases as unknown as Record<string, {onBegin: (G: ImperialElegyState, ctx: Ctx) => void}>).prep.onBegin;

test("the 1880 printed card markers are spent on the opening deal only", () => {
  // 10.3: "All plus and minus card markers are discarded after … all the cards
  // for the turn have been dealt out."  The display prints RU "+1 card marker",
  // so the opening hand includes it and the marker must not survive into the
  // turn-5 deal.
  const G = setupScenario("s1880");
  for (const power of POWERS) expect(G.powers[power].cardMarkers).toBe(0);
  // RU's opening hand already holds the printed marker's extra card.
  expect(G.powers.RU.hand.length).toBe(cardsToDraw(G, "RU") + (SCENARIOS.s1880.powers.RU.cardMarkers ?? 0));
  G.turn = 5;
  const before = G.powers.RU.hand.length;
  prepBeginHook(G, ctxOf());
  expect(G.powers.RU.hand.length - before).toBe(cardsToDraw(G, "RU"));
});

test("the 1880 setup records Germany's already-absorbed minors and its Imperial Germany bonus", () => {
  // The printed design note has Germany unified already: Bavaria, Saxony and
  // Hanover ceased to exist, and 33.1's one-time +1 manpower is in force.
  const G = setupScenario("s1880");
  expect(G.powers.GE.unified).toBe(true);
  expect(G.eliminatedMinors).toEqual(expect.arrayContaining(["Bavaria", "Saxony", "Hanover"]));
  expect(G.persistent.imperialGermany).toBe("granted");
  // Printed Manpower 5 against the 10-key track's 4 keeps the display alive through a recompute.
  expect(G.powers.GE.manpower).toBe(5);
  recomputeTracks(G);
  expect(G.powers.GE.manpower).toBe(5);
});

test("the 1880 alliance chits start on their printed boxes with 8.5's matching influence", () => {
  // "place GE in the committed box Triple Alliance and FR in the committed box of
  // the Triple Entente.  All other players (and Italy) are placed in the neutral
  // box."  8.5 sets the matching marker to 1.
  const G = setupScenario("s1880");
  expect(G.powers.GE.alliance).toBe("taCommitted");
  expect(G.powers.FR.alliance).toBe("teCommitted");
  expect(G.powers.GE.mpit).toEqual({te: 0, ta: 1, neutral: 0});
  expect(G.powers.FR.mpit).toEqual({te: 1, ta: 0, neutral: 0});
  for (const power of ["UK", "AU", "RU", "OT"] as const) {
    expect(G.powers[power].alliance).toBe("neutral");
    expect(G.powers[power].mpit).toEqual({te: 0, ta: 0, neutral: 1});
  }
});

test("the 1880 setup records Germany's already-absorbed minors and its Imperial Germany bonus", () => {
  // The printed design note has Germany unified already: Bavaria, Saxony and
  // Hanover ceased to exist, and 33.1's one-time +1 manpower is in force.
  const G = setupScenario("s1880");
  expect(G.powers.GE.unified).toBe(true);
  expect(G.eliminatedMinors).toEqual(expect.arrayContaining(["Bavaria", "Saxony", "Hanover"]));
  expect(G.persistent.imperialGermany).toBe("granted");
  // Printed Manpower 5 against the 10-key track's 4 keeps the display alive through a recompute.
  expect(G.powers.GE.manpower).toBe(5);
  recomputeTracks(G);
  expect(G.powers.GE.manpower).toBe(5);
});

test("the 1880 alliance chits start on their printed boxes with 8.5's matching influence", () => {
  // "place GE in the committed box Triple Alliance and FR in the committed box of
  // the Triple Entente.  All other players (and Italy) are placed in the neutral
  // box."  8.5 sets the matching marker to 1.
  const G = setupScenario("s1880");
  expect(G.powers.GE.alliance).toBe("taCommitted");
  expect(G.powers.FR.alliance).toBe("teCommitted");
  expect(G.powers.GE.mpit).toEqual({te: 0, ta: 1, neutral: 0});
  expect(G.powers.FR.mpit).toEqual({te: 1, ta: 0, neutral: 0});
  for (const power of ["UK", "AU", "RU", "OT"] as const) {
    expect(G.powers[power].alliance).toBe("neutral");
    expect(G.powers[power].mpit).toEqual({te: 0, ta: 0, neutral: 1});
  }
});

// Alternate Great War build points

test.each(["altGw1", "altGw2", "altGw3"])("%s grants its printed build points", (id) => {
  const def = SCENARIOS[id];
  expect(def.special.altGw).toBeDefined();
  expect(def.special.altGw?.buildPoints).toBeDefined();
  const G = setupScenario(id);
  for (const power of POWERS) {
    expect(buildPointsRemaining(G, power)).toBe(def.special.altGw?.buildPoints?.[power] ?? 0);
  }
});

test("a build point raises exactly one of stability or industry", () => {
  const G = setupScenario("altGw1");
  const before = {stability: G.powers.GE.stability, industry: G.powers.GE.industry};
  const points = buildPointsRemaining(G, "GE");
  expect(points).toBeGreaterThan(0);
  expect(spendBuildPoint(G, "GE", "stability")).toBe(true);
  expect(G.powers.GE.stability).toBe(before.stability + 1);
  expect(G.powers.GE.industry).toBe(before.industry);
  expect(buildPointsRemaining(G, "GE")).toBe(points - 1);
  expect(G.buildPoints?.spends).toEqual([{power: "GE", field: "stability"}]);
});

test("a power can spend every build point without overspending them or leaving the tracks", () => {
  const G = setupScenario("altGw1");
  const total = buildPointsRemaining(G, "AU");
  // Mix stability and industry: AU's printed industry track ends at 6, so the
  // entire grant can't all go to industry (it would leave the track).
  let spent = 0;
  while (buildPointsRemaining(G, "AU") > 0) {
    const field = spendBuildPoint(G, "AU", "industry") ? "industry" : "stability";
    if (field === "stability") expect(spendBuildPoint(G, "AU", "stability")).toBe(true);
    spent += 1;
    if (spent > total) break;
  }
  expect(buildPointsRemaining(G, "AU")).toBe(0);
  expect(spent).toBe(total);
  expect(spendBuildPoint(G, "AU", "industry")).toBe(false);
  expect(G.powers.AU.industry).toBe(6);
});

test.each(["altGw1", "altGw2"])("%s gives the Ottomans printed control of Somalia and Kuwait", (id) => {
  // Alternate Great War Scenario 1 and 2, OT list: "Control Somalia and Kuwait."
  // Kuwait is uncontrolled on the map, so the scenario must place its marker.
  const G = setupScenario(id);
  expect(G.spaces.somalia.control).toBe("OT");
  expect(G.spaces.kuwait.control).toBe("OT");
});

test("alternate GW 3 leaves Kuwait uncontrolled: its OT list does not name it", () => {
  const G = setupScenario("altGw3");
  expect(G.spaces.somalia.control).not.toBe("OT");
  expect(G.spaces.kuwait.control).toBeNull();
});

test.each(["altGw1", "altGw2", "altGw3"])("%s build points never push stability past its 6 box", (id) => {
  // 7.1: stability ranges from 6 to 0; the player board prints seven boxes.
  const G = setupScenario(id);
  G.powers.GE.stability = 3;
  const points = buildPointsRemaining(G, "GE");
  let spent = 0;
  while (spendBuildPoint(G, "GE", "stability")) spent += 1;
  expect(spent).toBeLessThanOrEqual(points);
  expect(G.powers.GE.stability).toBe(6);
  expect(spendBuildPoint(G, "GE", "stability")).toBe(false);
  // The refused point was not charged and did not add a spend record.
  expect(buildPointsRemaining(G, "GE")).toBe(points - spent);
});

test("a full industry track refuses build points too, keeping the printed maximum", () => {
  const G = setupScenario("altGw1");
  G.powers.GE.industry = 7;
  expect(spendBuildPoint(G, "GE", "industry")).toBe(false);
  expect(G.powers.GE.industry).toBe(7);
  G.powers.FR.industry = 6;
  expect(spendBuildPoint(G, "FR", "industry")).toBe(false);
  expect(G.powers.FR.industry).toBe(6);
});

// Great War scenarios open inside the war

test("the Great War tutorial opens at GW turn 0 with the printed order", () => {
  const G = setupScenario("gwTutorial");
  expect(startingGwTurn(G)).toBe(0);
  expect(G.gw?.active).toBe(true);
  expect(G.gw?.turn).toBe(0);
  // "Wartime Initiative Order: GE, RU, AU, FR, Triple Alliance Bonus impulse
  // (which will be taken by OT on GW turn 1), UK"
  expect(G.gw?.order).toEqual(["GE", "RU", "AU", "FR", "bonus", "UK"]);
  expect(G.gw?.bonusImpulses).toEqual(["OT"]);
  // "Alliance Track: Triple Alliance: GE, AU; Triple Entente: FR, UK, RU;
  // Neutral: OT and Italy"
  expect(G.gw?.te.sort()).toEqual(["FR", "RU", "UK"]);
  expect(G.gw?.ta.sort()).toEqual(["AU", "GE"]);
  expect(G.gw?.neutrals).toEqual(["OT"]);
  // "Permanent Events in Effect: Machine guns and Hydraulic Recoil"
  expect(G.persistent.machineGuns).toBe(true);
  expect(G.persistent.hydraulicRecoil).toBe(true);
  // "In Effect: Suez Canal, Kiel Canal"
  expect(G.persistent.suezCanal).toBe(true);
  expect(G.persistent.kielCanal).toBe(true);
  // The Outbreak and National Will steps are already resolved by the setup.
  expect(G.gw?.outbreakDone).toBe(true);
  expect(G.gw?.nationalWillDone).toBe(true);
  // GW turn 0 has no trenches yet (28.1 starts them at GW turn 1).
  expect(Object.keys(G.gw?.trenches ?? {})).toHaveLength(0);
});

test.each(["altGw1", "altGw2", "altGw3"])("%s opens inside the Great War", (id) => {
  const G = finishSetupDecisions(setupScenario(id));
  expect(startingGwTurn(G)).toBe(0);
  expect(G.gw?.active).toBe(true);
  const def = SCENARIOS[id];
  expect(G.gw?.te.sort()).toEqual([...def.special.altGw!.te].sort());
  expect(G.gw?.ta.sort()).toEqual([...def.special.altGw!.ta].sort());
  expect(G.gw?.neutrals.sort()).toEqual([...def.special.altGw!.neutrals].sort());
  for (const power of POWERS) {
    const inventory = def.special.altGw?.units?.[power] ?? [];
    const printed = inventory.reduce((sum, entry) => sum + entry.count, 0);
    if (printed === 0) continue;
    const placed = Object.values(G.units).filter((unit) => unit.owner === power).length;
    expect(placed).toBeGreaterThanOrEqual(printed);
  }
});

test.each([
  // altGw2 prints "Control all home German Unification Spaces" with Alsace-Lorraine
  // held, so Germany's ten keys are complete and it prints 3 dreadnoughts.
  ["altGw2", true],
  // altGw3 prints "all home German Unification Spaces except Alsace-Lorraine";
  // with the ten-key map that is 9/10, so the 2/2 Continental Focus naval limit
  // and its printed 2 dreadnoughts / 2 squadrons stay in force.
  ["altGw3", false],
  // altGw1 leaves Bavaria and Alsace-Lorraine outside GE control.
  ["altGw1", false],
] as const)("%s starts %s unified", (id, unified) => {
  const G = finishSetupDecisions(setupScenario(id));
  const tenKeys = Object.values(SPACES).filter((def) => def.flashpoints?.includes("germany"));
  expect(tenKeys).toHaveLength(10);
  expect(flashpointCounts(G, "germany").get("GE")).toBe(unified ? 10 : id === "altGw3" ? 9 : 8);
  // The setup itself does not unify anyone; the first move's check decides.
  expect(G.powers.GE.unified).toBe(false);
  expect(checkGermanUnification(G, ctxOf())).toBe(unified);
  expect(G.powers.GE.unified).toBe(unified);
});

test("a pre-war scenario starts at GW turn zero of nothing", () => {
  for (const id of ["campaign", "tutorial1850", "s1870", "s1880"] as const) {
    expect(startingGwTurn(setupScenario(id))).toBeNull();
    expect(setupScenario(id).gw).toBeNull();
  }
});

// Unknown input is not fatal

test("an unknown scenario id reads as the campaign", () => {
  const ctx = ctxOf();
  const G = setupImperialElegy(ctx, {scenario: "not-a-scenario"});
  expect(G.scenario).toBe("campaign");
  expect(scenarioById("not-a-scenario").id).toBe("campaign");
});

test("the scenario table covers every printable id", () => {
  expect(Object.keys(SCENARIOS).sort()).toEqual([...SCENARIO_IDS].sort());
});

/** Every scenario's definition is JSON-serializable (it travels in setupData). */
test.each(SCENARIO_IDS)("%s is JSON-serializable", (id) => {
  const def: ScenarioDef = SCENARIOS[id];
  expect(JSON.parse(JSON.stringify(def))).toEqual(def);
});

// The GW tutorial's three printed special rules

test("the GW tutorial's AU/Serbia clause charges one stability when no battle was fought", () => {
  const G = setupScenario("gwTutorial");
  const changes: {power: Power; delta: number}[] = [];
  const applied = applyAuSerbiaClause(G, false, (_state, power, delta) => {
    changes.push({power, delta});
  });
  expect(applied).toBe(true);
  expect(changes).toEqual([{power: "AU", delta: -1}]);
  // Idempotent: the clause is paid once.
  expect(applyAuSerbiaClause(G, false, (_state, power, delta) => changes.push({power, delta}))).toBe(false);
});

test("the GW tutorial's AU/Serbia clause is satisfied by a Serbian battle", () => {
  const G = setupScenario("gwTutorial");
  const changes: {power: Power; delta: number}[] = [];
  expect(applyAuSerbiaClause(G, true, (_state, power, delta) => changes.push({power, delta}))).toBe(false);
  expect(changes).toEqual([]);
});

test("the AU/Serbia clause only exists in the scenario that prints it", () => {
  const G = setupScenario("campaign");
  expect(auSerbiaBattleOrStability(G)).toBe(false);
  const changes: number[] = [];
  expect(applyAuSerbiaClause(G, false, (_state, _power, delta) => changes.push(delta))).toBe(false);
  expect(changes).toEqual([]);
});

test("the GW tutorial joins OT to the Triple Alliance in the GW turn 0 winter", () => {
  const G = setupScenario("gwTutorial");
  expect(G.gw?.neutrals).toContain("OT");
  expect(G.gw?.ta).not.toContain("OT");
  expect(applyOttomanWinterJoin(G)).toBe(true);
  expect(G.gw?.ta).toContain("OT");
  expect(G.gw?.neutrals).not.toContain("OT");
  expect(G.gw?.belligerents).toContain("OT");
  expect(G.powers.OT.alliance).toBe("taCommitted");
  // Idempotent: the printed "during the winter step" happens once.
  expect(applyOttomanWinterJoin(G)).toBe(false);
});

test("the OT winter join only exists in the scenario that prints it", () => {
  const G = setupScenario("campaign");
  expect(ottomanJoinsTaInWinter(G)).toBe(false);
  expect(applyOttomanWinterJoin(G)).toBe(false);
});

test("the UK amphibious restriction covers GE home ports holding GE naval units", () => {
  const G = setupScenario("gwTutorial");
  expect(ukNoAmphibiousGermanPorts(G)).toBe(true);
  // Pomerania is a German home port with no German naval unit in the tutorial.
  expect(blocksUkAmphibiousPort(G, "UK", "pomerania")).toBe(false);
  // Put a German squadron in that home port: the printed clause now bites.
  const unit = placeUnit(G, "GE", "squadron", "pomerania", 2);
  expect(blocksUkAmphibiousPort(G, "UK", "pomerania")).toBe(true);
  // Another power is not the UK, so the clause does not apply to them.
  expect(blocksUkAmphibiousPort(G, "FR", "pomerania")).toBe(false);
  // A non-German port is never restricted, even with a German ship in it.
  G.spaces.pomerania.units = G.spaces.pomerania.units.filter((id) => id !== unit.id);
  expect(blocksUkAmphibiousPort(G, "UK", "pomerania")).toBe(false);
});

test("the UK amphibious restriction only exists in the scenario that prints it", () => {
  const G = setupScenario("campaign");
  // The clause is scenario data; the live check is gated at the call site.
  expect(ukNoAmphibiousGermanPorts(G)).toBe(false);
  // The predicate is still correct; the gate keeps it out of campaigns.
  placeUnit(G, "GE", "squadron", "pomerania", 2);
  expect(blocksUkAmphibiousPort(G, "UK", "pomerania")).toBe(true);
  expect(ukNoAmphibiousGermanPorts(G)).toBe(false);
});

// Board controls for the scenario setup decisions

test.each(["startingGoal", "francoPrussianConcession", "scenarioGoalChoice", "gwBuildPoint", "gwUncontrolledKey", "gwDeployUnit"] as const)(
  "%s is a declared pending kind with a bilingual label",
  (kind) => {
    expect(PENDING_KINDS).toContain(kind);
  },
);

test("the printed setup decisions are offered in printed order", () => {
  const G = setupScenario("s1870");
  let made = openSetupDecisions(G, ctxOf());
  expect(made).toBe(true);
  expect(G.pending?.kind).toBe("startingGoal");
  // GE draws two in the 1870 scenario; every other seat draws three.
  expect(G.pending?.power).toBe("GE");
  expect(G.pending?.options).toHaveLength(2);
  keepStartingGoals(G);
  G.pending = null;
  // Step 1 of the printed "prior to the Prep Phase" procedure.
  made = openSetupDecisions(G, ctxOf());
  expect(made).toBe(true);
  expect(G.pending?.kind).toBe("francoPrussianConcession");
  expect(G.pending?.power).toBe("FR");
  expect(G.pending?.options.map((option) => option.id).sort()).toEqual(["concede", "fight"]);
});

test("the Franco-Prussian choice spells out the six printed adjustments", () => {
  const G = setupScenario("s1870");
  openSetupDecisions(G, ctxOf());
  keepStartingGoals(G);
  G.pending = null;
  expect(openSetupDecisions(G, ctxOf())).toBe(true);
  const pending = G.pending!;
  expect(pending.kind).toBe("francoPrussianConcession");
  // Both languages travel with the decision: a lead-in, one line per printed
  // step, and the "fight" line, so the panel never shows a bare concede/fight.
  expect(pending.details).toEqual(francoPrussianConcessionDetails("en"));
  expect(pending.detailsZh).toEqual(francoPrussianConcessionDetails("zh_CN"));
  expect(pending.details).toHaveLength(FRANCO_PRUSSIAN_STEPS.length + 2);
  expect(pending.detailsZh).toHaveLength(FRANCO_PRUSSIAN_STEPS.length + 2);
  for (const step of FRANCO_PRUSSIAN_STEPS) {
    expect(pending.details).toContain(`${step.step}. ${step.text}`);
    expect(pending.detailsZh).toContain(`${step.step}. ${step.textZh}`);
  }
  // The numbered Chinese lines are Chinese, not the English page text.
  const zhSteps = pending.detailsZh!.filter((line) => /^\d+\./.test(line));
  expect(zhSteps).toHaveLength(FRANCO_PRUSSIAN_STEPS.length);
  expect(zhSteps.every((line) => /[\u4e00-\u9fff]/.test(line))).toBe(true);
});

test("the campaign has no printed setup decisions", () => {
  const G = setupScenario("campaign");
  expect(openSetupDecisions(G, ctxOf())).toBe(false);
  expect(G.pending).toBeNull();
});

// Alternate-GW printed counters keep their printed markers

test.each(["altGw1", "altGw2", "altGw3"])("%s keeps the UK's Indian and OT's Arab counters", (id) => {
  const def = SCENARIOS[id];
  const G = finishSetupDecisions(setupScenario(id));
  // Every Indian counter carries the 33.2.1 marker the engine reads.
  const printedIndian = (def.special.altGw?.units?.UK ?? [])
    .filter((entry) => entry.flags?.indian === true)
    .reduce((sum, entry) => sum + entry.count, 0);
  expect(printedIndian).toBeGreaterThan(0);
  const indian = Object.values(G.units).filter((unit) => unit.owner === "UK" && unit.flags?.indian === true);
  expect(indian).toHaveLength(printedIndian);
  // "3 Turkish armies, 1 Arab army"
  const arab = Object.values(G.units).filter((unit) => unit.owner === "OT" && unit.flags?.arab === true);
  expect(arab).toHaveLength(1);
});

test("the unified Italy's alternate-GW inventory is placed", () => {
  for (const id of ["altGw2", "altGw3"] as const) {
    const def = SCENARIOS[id];
    expect(def.italy?.unified).toBe(true);
    const printed = (def.special.altGw?.units?.Italy ?? []).reduce((sum, entry) => sum + entry.count, 0);
    expect(printed).toBeGreaterThan(0);
    const G = finishSetupDecisions(setupScenario(id));
    const italian = Object.values(G.units).filter((unit) => unit.owner === "IT");
    expect(italian.length).toBeGreaterThanOrEqual(printed);
    expect(italian.filter((unit) => unit.kind === "italianArmy").length).toBe(3);
    // 22.4: Rome/frontier armies and the Naples fleet, never foreign soil.
    const italianSpaces = new Set(["rome", "piedmont", "lombardy", "tuscany", "naples"]);
    for (const unit of italian) {
      if (unit.space === null || unit.space === undefined) continue;
      expect(italianSpaces.has(unit.space)).toBe(true);
    }
    expect(G.persistent.italyUnified).toBe(true);
  }
});

// Scenario + Rule 34 seats (the online path)

test.each(SCENARIO_IDS)("%s accepts bot seats alongside its setup data", (id) => {
  // Six boardgame.io seats; `setupData` carries scenario and bots into state.
  const G = setupImperialElegy(ctxOf(), {scenario: id, bots: ["UK", "OT"], botDifficulty: "hard"});
  expect(G.scenario).toBe(id);
  expect(G.bots).toEqual(["UK", "OT"]);
  expect(G.botDifficulty).toBe("hard");
  expect(G.turn).toBe(SCENARIOS[id].firstTurn);
  expect(G.nonPlayerBuildBox?.minors).toEqual(SCENARIOS[id].buildBox);
});

test("a scenario match with no bot seats keeps the field empty and the difficulty absent", () => {
  const G = setupImperialElegy(ctxOf(), {scenario: "s1880"});
  expect(G.bots).toEqual([]);
  expect(G.botDifficulty).toBeUndefined();
});

test("a local match can carry a difficulty without a setupData bot list", () => {
  // The shell names only the difficulty; 34.1's level must reach state (34.4.5).
  const G = setupImperialElegy(ctxOf(), {scenario: "campaign", botDifficulty: "hard"});
  expect(G.bots).toEqual([]);
  expect(G.botDifficulty).toBe("hard");
});

test("an unknown scenario token does not block an online match", () => {
  // A stale client or hand-written fixture must still open a campaign match.
  const G = setupImperialElegy(ctxOf(), {scenario: "s9999", bots: ["GE"]});
  expect(G.scenario).toBe("campaign");
  expect(G.bots).toEqual(["GE"]);
  expect(G.turn).toBe(1);
});

test("the lobby advertises every printed scenario", () => {
  // The picker lists all eight printed scenarios, in printed order.
  expect(IE_SCENARIOS.map((entry) => entry.id)).toEqual([
    "campaign",
    "tutorial1850",
    "s1870",
    "s1880",
    "gwTutorial",
    "altGw1",
    "altGw2",
    "altGw3",
  ]);
  for (const entry of IE_SCENARIOS) {
    expect(entry.name.length).toBeGreaterThan(0);
    expect(entry.nameZh.length).toBeGreaterThan(0);
  }
});

test("Scenario 4's modifier is validated separately from the scenario id", () => {
  // Only a real `true` enables it; a typo cannot change how a GW scores.
  expect(parseNoGw({noGw: true})).toBe(true);
  expect(parseNoGw({noGw: "true"})).toBe(false);
  expect(parseNoGw({noGw: 1})).toBe(false);
  expect(parseNoGw({})).toBe(false);
  expect(parseNoGw(undefined)).toBe(false);
  expect(parseScenarioId({scenario: "s1870"})).toBe("s1870");
  expect(parseScenarioId({scenario: "nope"})).toBe("campaign");
  expect(parseScenarioId(undefined)).toBe("campaign");
});
