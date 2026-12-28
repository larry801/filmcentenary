import {Ctx} from "boardgame.io";
import {randomOf} from "../../pluginApi";
import {
  ImperialElegyState,
  LogEntry,
  Power,
  POWERS,
  PowerOrMinor,
  SpaceState,
  Unit,
} from "../types";
import {SPACES, createSpaceStates} from "../constant/spaces";
import {CAMPAIGN_SETUP, createEmptyPowerState, MINOR_POWER_HOMES} from "../constant/setup";
import {scenarioById} from "../constant/scenarios";
import type {ScenarioDef} from "../constant/scenarios/types";
import type {Decade} from "../constant/cards";
import {goalsForPower} from "../constant/goals";
import {CARDS} from "../constant/cards.data";
import {CARD_BY_ID} from "./deck";
import {shuffle, drawCards, cardsThroughDecade} from "./deck";
import {
  log,
  cardsToDraw,
  isAloneSensitiveKind,
  recomputeTracks,
  setSpaceControl,
  SETUP_PLACEMENT_FLAG,
} from "./rules";
import {ensureStateDefaults} from "./migrations";
import {italyMpitOf} from "./italyEntry";
import {
  botPowersOf,
  declaresBotDifficulty,
  declaresBotProfile,
  parseBotDifficulty,
  parseBotPowers,
  parseBotProfile,
  parseNoGw,
  parseScenarioId,
} from "../configuration";
import {initialNonPlayerBuildBox} from "./endPhase";
import {
  buildPointsFor,
  extraPrepCards,
  initialBuildPoints,
} from "./scenario";
import {
  applyGoalDeckEdits,
  applyIndependentMinorMarkers,
  openAltGwSetupDecision,
  openGwBuildPointDecision,
} from "./scenarioSetup";
import {beginScenarioGw} from "./greatWar";
import {markFirstArmyIfMissing} from "./ukArmy";

const newUnit = (
  G: ImperialElegyState,
  owner: PowerOrMinor,
  kind: Unit["kind"],
  steps: 1 | 2,
  space: string | null,
  extra: Partial<Unit> = {},
): Unit => {
  const id = `u${G.nextUnitId++}`;
  const unit: Unit = {
    id,
    kind,
    owner,
    steps,
    space,
    naval: ["squadron", "dreadnought"].includes(kind),
    ...extra,
  };
  G.units[id] = unit;
  if (space !== null && G.spaces[space]) G.spaces[space].units.push(id);
  return unit;
};

/**
 * Build the initial state for one printed scenario.  `setupData` carries the match
 * configuration (`configuration.ts#IESetupData`): `scenario` (absent => campaign),
 * `noGw` (Scenario 4's victory-condition modifier), and `bots`/`botDifficulty`
 * (Rule 34 seats of an online match).
 */
export const setupImperialElegy = (ctx: Ctx, setupData?: unknown): ImperialElegyState => {
  const bots = botPowersOf({bots: parseBotPowers(setupData) ?? []});
  const botDifficulty = bots.length > 0 || declaresBotDifficulty(setupData)
    ? parseBotDifficulty(setupData)
    : undefined;
  const botProfile = bots.length > 0 || declaresBotProfile(setupData)
    ? parseBotProfile(setupData)
    : undefined;
  const scenarioId = parseScenarioId(setupData);
  const def: ScenarioDef = scenarioById(scenarioId);
  const noGw = parseNoGw(setupData);
  const buildPoints = initialBuildPoints(def);
  const G: ImperialElegyState = {
    scenario: scenarioId,
    ...(noGw ? {noGw: true} : {}),
    ...(buildPoints === undefined ? {} : {buildPoints}),
    turn: def.firstTurn,
    decade: decadeForScenarioTurn(def.firstTurn),
    phase: "prep",
    activePower: "GE",
    turnIndex: 0,
    powers: {
      GE: createEmptyPowerState("GE", def),
      UK: createEmptyPowerState("UK", def),
      FR: createEmptyPowerState("FR", def),
      AU: createEmptyPowerState("AU", def),
      RU: createEmptyPowerState("RU", def),
      OT: createEmptyPowerState("OT", def),
    },
    bots,
    ...(botDifficulty === undefined ? {} : {botDifficulty}),
    ...(botProfile === undefined ? {} : {botProfile}),
    spaces: createSpaceStates(),
    units: {},
    nextUnitId: 1,
    deck: [],
    discard: [],
    removed: [],
    delayedCards: {},
    wtt: def.wtt,
    worldTensionMax: 5,
    passed: [],
    cpRemaining: 0,
    impulseCard: null,
    resolvingCard: null,
    war: null,
    wars: [],
    battle: null,
    gw: null,
    pending: null,
    pendingStack: [],
    seed: 0,
    log: [],
    nextLogId: 1,
    flags: {},
    result: null,
    persistent: {},
    decisionSeq: 1,
    version: 1,
  };

  // ---------------------------------------------------------------- control
  // The printed "control markers": scenario data lists only the overrides, since the
  // map's own `control` field carries the campaign defaults.
  for (const override of def.controlOverrides) {
    const state = G.spaces[override.space];
    if (!state) continue;
    state.control = override.control;
    // The A71-style halves print with their control marker: home override plus key type.
    if (override.home !== undefined) state.homeOverride = override.home;
    if (override.keyType !== undefined) state.keyTypeOverride = override.keyType;
  }

  // ---------------------------------------------------------------- markers
  for (const entry of def.diplomacy) G.spaces[entry.space].diplomacy = entry.power;
  for (const entry of def.influence) G.spaces[entry.space].influence = entry.power;
  // Printed control markers for places this map does not draw (the GW tutorial's
  // Fiji): recorded as public persistent state, never invented as a map space.  The
  // log line is written after `beginScenarioGw` below, so a Great-War marker carries
  // the GW turn (`GW 0`) instead of the frozen campaign turn.
  for (const marker of def.offMapControlMarkers ?? []) {
    G.persistent[`offMapControl:${marker.key}`] = marker.power;
  }
  for (const entry of def.pacification) {
    G.spaces[entry.space].pacification = entry.value;
    // Scenarios print "Pac 0" as a real marker, not an unset value.
    G.spaces[entry.space].pacificationMarker = true;
  }

  // Printed "Ally marker" entries: a minor already allied at the scenario's start
  // (4.8 / 12.5.3).  The ally marker clears any diplomacy marker in the space.
  for (const entry of def.allyMarkers ?? []) {
    const state = G.spaces[entry.space];
    if (!state) continue;
    state.control = entry.minor;
    state.diplomacy = null;
    state.diplomacyExtra = undefined;
    state.influence = null;
    state.ally = entry.power;
  }

  // ---------------------------------------------------------------- forts
  for (const fort of def.forts) {
    G.spaces[fort.space].fort = {
      power: fort.power as Power,
      level: fort.level,
      ...(fort.indian === true ? {indian: true} : {}),
    };
  }

  // ---------------------------------------------------------------- units
  for (const setup of def.units) {
    const extra: Partial<Unit> = {};
    if (setup.special === "indian") extra.elite = false;
    const unit = newUnit(G, setup.owner, setup.kind, setup.steps, setup.space, extra);
    if (setup.special === "indian") unit.flags = {...(unit.flags ?? {}), indian: true};
    if (setup.special === "arab") unit.flags = {...(unit.flags ?? {}), arab: true};
    if (setup.special === "eliteColonialEf") {
      unit.kind = "eliteColonialEf";
      unit.elite = true;
    }
    // 33.2: the printed first British standing army is the 1st Army (London in the
    // campaign/1870/1880, Picardy in the GW tutorial); only one may carry the flag.
    markFirstArmyIfMissing(G, unit);
    // 5.1.3 / 5.1.5 / 5.1.6: a counter the printed setup places on its own (the FR
    // Zouave in Algeria, the UK elite colonial EF at Suez) is exempt from the
    // end-of-movement alone clause until the game has moved on.
    if (isAloneSensitiveKind(unit.kind)) {
      unit.flags = {...(unit.flags ?? {}), [SETUP_PLACEMENT_FLAG]: G.turn};
    }
    if (setup.space === null) {
      const power = setup.owner as Power;
      if (G.powers[power]) G.powers[power].reserves.push(unit.id);
    }
  }

  // The Suez and Kiel canals are printed complete by the 1870/1880/GW scenarios; A055 builds Suez.
  if (def.suezComplete === true) G.persistent.suezCanal = true;
  if (def.kielComplete === true) G.persistent.kielCanal = true;
  // Removed cards whose printed effects the scenario treats as already in force
  // (`historicalEvents`): seed the same flags their events would have set, so the
  // live predicates that gate AU-8/A048/Japan read history rather than "unplayed".
  if (def.historicalEvents?.dualMonarchy === true) {
    G.persistent.dualMonarchy = true;
    G.persistent.dualMonarchyPlayed = true;
  }
  if (def.historicalEvents?.meiji === true) {
    G.persistent.meiji = true;
    G.flags.meiji = true;
  }
  // Independently printing minor powers ("IMP marker") start independent;
  // `applyIndependentMinorMarkers` records it on the spaces as well as the minor.
  for (const minor of def.independentMinors ?? []) {
    G.persistent[`independentMinor:${minor}`] = true;
  }
  applyIndependentMinorMarkers(G, def);
  // 33.1 / 33.1.1: a printed "already unified" major power absorbed its German
  // unification spaces' minors before this scenario began.  They are permanent
  // removals, so 4.2's counters, 4.8's minor diplomacy and 16.2's nationality
  // options all read them as gone rather than as unclaimed minors.
  if ((def.absorbedMinors ?? []).length > 0) {
    const eliminated = G.eliminatedMinors ?? (G.eliminatedMinors = []);
    for (const minor of def.absorbedMinors ?? []) {
      if (!eliminated.includes(minor)) eliminated.push(minor);
    }
  }
  // 33.1 Imperial Germany: "+1 manpower during the end phase" is a one-time
  // bonus; a scenario that opens after unification has already had it, and the
  // "granted" latch is what keeps `recomputeTracks` from dropping it again.
  if (def.powers.GE.imperialGermanyGranted === true) {
    G.persistent.imperialGermany = "granted";
  }
  // Printed truces, each recorded under a stable key and counted down by 20.7.
  for (const truce of def.truces ?? []) {
    G.persistent[`scenarioTruce:${truce.a}:${truce.b}`] = truce.turns;
  }
  // A completed Trans-Siberian RR is printed by the GW setups.
  if (def.powers.RU.tsrr === true) G.powers.RU.tsrr = true;

  // 22.2 / 22.3: "Italy Status: Unified" starts with the Kingdom of Italy on the map.
  // The scenario's unit list carries the printed Italian units, so only the flag, the
  // MPIT column and the control half are applied — every Italian space joins Italy.
  if (def.italy?.unified === true && !def.special.gwTutorial && !def.special.altGw) {
    G.persistent.italyUnified = true;
    G.flags.italyUnified = true;
    if (G.persistent.italyUnifiedAt === undefined) G.persistent.italyUnifiedAt = def.firstTurn;
    if (G.italyMpit === undefined) {
      const existing = italyMpitOf(G);
      G.italyMpit = existing.te + existing.ta + existing.neutral > 0 ? existing : {te: 0, ta: 0, neutral: 1};
    }
    for (const space of Object.values(SPACES).filter((s) => s.flashpoints?.includes("italy"))) {
      setSpaceControl(G, space.id, "IT", {preserveOccupation: true});
      G.spaces[space.id].influence = null;
      G.spaces[space.id].diplomacy = null;
      G.spaces[space.id].diplomacyExtra = undefined;
      G.spaces[space.id].ally = null;
    }
  }

  // ---------------------------------------------------------------- GW scenarios
  if (def.special.gwTutorial || def.special.altGw) {
    // Great-War scenarios open with the war in progress: `beginScenarioGw` builds the
    // GW state from scenario data.  The import is static on purpose — this module is
    // served to the browser (hotseat/solo run `setup` client-side), where `require` is
    // not defined.
    beginScenarioGw(G, def);
  }

  // ---------------------------------------------------------------- build box
  G.nonPlayerBuildBox = initialNonPlayerBuildBox();
  G.nonPlayerBuildBox.minors = [...def.buildBox];
  // 22.5(1) / 3.8: an independent Poland's 4th/5th armies are *reserve* counters and
  // belong in the Polish holding box; a space-less non-player reserve has no box.
  for (const unit of Object.values(G.units)) {
    if (unit.space !== null && unit.space !== undefined) continue;
    if (unit.owner !== "Poland" || unit.kind !== "reserveArmy") continue;
    const polish = (G.nonPlayerBuildBox.poland ??= {reserveArmies: []});
    if (!polish.reserveArmies.includes(unit.id)) polish.reserveArmies.push(unit.id);
  }

  // ---------------------------------------------------------------- decks
  for (const card of CARDS.home) {
    if (card.power) G.powers[card.power].homeCards.push(card.id);
  }
  for (const power of POWERS) {
    G.powers[power].goalDeck = shuffle(ctx, goalsForPower(power, scenarioId).map((g) => g.id));
  }
  // The four-turn scenarios print AU National Goal deck edits: "adds the 'Precarious
  // Position' NG … and they may remove either 'Contain Italy' or 'Contain Prussia'".
  // The add happens here; the removal is offered as a setup decision.
  applyGoalDeckEdits(G, def, ctx);
  // 10.1: the deck holds every band up to the scenario's opening decade; printed "Removed Cards" never enter.
  G.deck = shuffle(ctx, [...cardsThroughDecade(decadeForScenarioTurn(def.firstTurn))]);
  // A mid-campaign scenario also carries earlier bands; drop the duplicates the data may repeat.
  G.deck = [...new Set(G.deck)];
  // Printed removals leave the game entirely: `removed`, not the deck or discard pile.
  for (const title of def.removedCards) {
    const card = CARDS.actions.find((entry) => entry.title === title);
    if (!card) {
      log(G, undefined, "scenarioCardMissing", {card: title});
      continue;
    }
    G.deck = G.deck.filter((id) => id !== card.id);
    if (!G.removed.includes(card.id)) G.removed.push(card.id);
  }
  // 1880 Berlin Conference: "set aside five random action cards and the Berlin
  // Conference mandatory event.  Shuffle the six cards and place them on the top".
  if (def.special.berlinConference === true) {
    const berlin = CARDS.actions.find((card) => card.title === "Berlin Conference");
    if (berlin) {
      const extras: string[] = [];
      const pool = G.deck.filter((id) => id !== berlin.id);
      for (let i = 0; i < 5 && pool.length > 0; i += 1) {
        const pick = pool.splice(dieIndex(ctx, pool.length), 1)[0];
        extras.push(pick);
      }
      G.deck = G.deck.filter((id) => !extras.includes(id) && id !== berlin.id);
      const top = shuffle(ctx, [berlin.id, ...extras]);
      G.deck.push(...top);
    }
  }

  // ---------------------------------------------------------------- opening deal
  // Turn 1 prep: no new deck cards, deal by the printed 10.2 formula (industry,
  // flashpoint domination, card markers, stability, India), minimum 3.  A mid-campaign
  // scenario adds its printed extras; a Great War opening deals no action cards.
  if (!def.special.gwTutorial && !def.special.altGw) {
    for (const power of POWERS) {
      drawCards(G, ctx, power, cardsToDraw(G, power) + extraPrepCards(G, power));
    }
    // 10.3: "All plus and minus card markers are discarded after … all the cards
    // for the turn have been dealt out."  A scenario prints a card marker on its
    // display (1880 RU "+1 card marker"); it applies to this opening deal only, so
    // leaving it in `cardMarkers` would carry it into every later prep phase.
    for (const p of POWERS) G.powers[p].cardMarkers = 0;
  }

  // ---------------------------------------------------------------- national goals
  // 20.11 Play Note: "Players do not start the campaign game with any NGs (players
  // start with 1 NG in the 1870 and 1880 scenarios)."  The printed opening is "draw 3
  // NGs and pick one" (GE draws 2); 2.4 / 20.11 require the other two *returned to the
  // NG deck*, so they wait in `startingGoalChoices` until the seat answers.  34.1: a
  // bot draws no NGs here (they come at the end of the game or the GW).
  for (const power of POWERS) {
    const draw = def.special.startingGoalDraw?.[power] ?? 0;
    if (draw <= 0) continue;
    if (bots.includes(power)) continue;
    const p = G.powers[power];
    p.goalDeck = shuffle(ctx, p.goalDeck);
    const drawn = p.goalDeck.splice(0, draw);
    if (drawn.length === 0) continue;
    p.flags.startingGoalChoices = drawn.join(",");
    log(G, power, "goalDrawn", {count: drawn.length});
  }

  // ---------------------------------------------------------------- alt-GW setup
  // Playbook p. 8: step 1's explicit control markers were applied above.  Step 2
  // (build points), step 3 (uncontrolled keys in turn order), step 4 (manpower
  // from the final keys) and step 5 (secret unit placement) are the player
  // decisions opened by `openAltGwSetupDecision`; nothing is pre-placed here.
  if (def.special.altGw) {
    G.altGwSetup = {};
    // "Poland begins the scenario at war and allied with AU."  In the Great War, being
    // on AU's side against RU already makes Poland a belligerent, so the printed war goes
    // on the ledger rather than becoming a separate limited war.
    for (const war of def.special.altGw.startingWars ?? []) {
      G.persistent[`startingWar:${war.attacker}:${war.defender}`] = true;
      log(G, undefined, "scenarioStartingWar", {
        attacker: war.attacker,
        defender: war.defender,
        minor: war.minorTarget?.minor ?? "",
        ally: war.minorTarget?.ally ?? "",
      });
    }
    for (const power of POWERS) {
      const points = buildPointsFor(def, power);
      if (points > 0) log(G, power, "buildPointsGranted", {points});
    }
    // A Great-War scenario has no prep phase, so its first opening decision is
    // also the step that keeps `gwPlanningBegin` from starting the turn early.
    if (openGwBuildPointDecision(G) || openAltGwSetupDecision(G)) {
      G.flags.gwSetupPending = true;
    } else {
      G.flags.setupDecisionsDone = true;
    }
  }

  // A Great-War scenario opens with the war in progress (playbook p. 7) and does not
  // begin the 1850 campaign; `beginScenarioGw` already logged its own start.
  if (!def.special.gwTutorial && !def.special.altGw) {
    G.log.push({id: G.nextLogId++, turn: G.turn, phase: "prep", key: "campaignStarted", args: {}});
  }
  if (def.id !== "campaign") {
    // A separate line names the scenario, leaving the campaign's log entry (and its empty `args`) untouched.
    log(G, undefined, "scenarioStarted", {
      scenario: def.id,
      name: def.name,
      firstTurn: def.firstTurn,
      lastTurn: def.lastTurn,
    });
  }
  // The off-map control markers (Fiji) are named here so a Great-War setup's line
  // carries `gwTurn`; the state itself was written with the other printed markers.
  for (const marker of def.offMapControlMarkers ?? []) {
    log(G, marker.power, "offMapControlMarker", {key: marker.key, name: marker.name, nameZh: marker.nameZh});
  }
  log(G, undefined, "seatOrder", {order: POWERS.join(", ")});
  G.phase = "prep";
  // Power Projection is derived from the board (3.3.1).  A scenario's stored value is
  // the printed marker where print and formula agree (the campaign's UK 8 / FR 3 / RU 3
  // agree because the Algeria naval-base station is modelled; 1870/1880 store UK 8 /
  // FR 4 / RU 3, with AU at the derived 1 because the printed 0 contradicts its map).
  // `ensureStateDefaults` then fills every typed record this function omits.
  return ensureStateDefaults(G);
};

/** Deterministic index for a deck pick (keeps `shuffle`'s single dice source). */
const dieIndex = (ctx: Ctx, length: number): number =>
  length <= 0 ? 0 : Math.min(length - 1, Math.max(0, (randomOf(ctx)?.Die(length) ?? 1) - 1));

/**
 * The decade a scenario turn belongs to, without importing `economy` (which imports
 * this module's siblings); the mapping is the campaign's, as the printed headers say.
 */
const SCENARIO_TURN_DECADES = ["1850s", "1860s", "1870s", "1880s", "1890s", "1900s", "1910s"] as const;
const decadeForScenarioTurn = (turn: number): Decade => {
  const index = Math.min(Math.max(Math.floor(Number.isFinite(turn) ? turn : 1), 1), SCENARIO_TURN_DECADES.length) - 1;
  return SCENARIO_TURN_DECADES[index];
};

export const initialSpaceState = (id: string): SpaceState => G_SPACE_FACTORY[id];

const G_SPACE_FACTORY: Record<string, SpaceState> = createSpaceStates();

/** A deterministic summary used by tests and the setup validation screen. */
export const setupSummary = (scenarioId: unknown = "campaign"): {
  scenario: string;
  spaces: number;
  units: number;
  forts: number;
  diplomacy: number;
  influence: number;
  actionCards: number;
  homeCards: number;
  goals: number;
} => {
  const def = scenarioById(scenarioId);
  return {
    scenario: def.id,
    spaces: Object.keys(SPACES).length,
    units: def.units.length,
    forts: def.forts.length,
    diplomacy: def.diplomacy.length,
    influence: def.influence.length,
    actionCards: CARDS.actions.length,
    homeCards: CARDS.home.length,
    goals: Object.values(SPACES).length,
  };
};

export const minorHome = (minor: string): string | undefined => MINOR_POWER_HOMES[minor];

/** The campaign setup, re-exported so older imports keep working. */
export {CAMPAIGN_SETUP};
