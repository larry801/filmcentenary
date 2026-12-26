/**
 * Imperial Elegy — legacy-save defaults and state migration.
 *
 * `ensureStateDefaults` is the one place that knows each documented default on
 * an old save, a hand-built test state or a partial fixture — the engine and
 * the board read many of those fields without a fallback. It is additive (only
 * fills `undefined`/`null` where the default is not `null`), idempotent,
 * recursive (powers, spaces, war/wars and gw, including legacy `persistent`
 * markers folded into their typed homes) and JSON-safe.
 *
 * Called from `engine/setup.ts#setupImperialElegy`, `game.ts#prepBegin` (the
 * earliest live hook) and `moves.ts#resolveEnd`; deliberately **not** from
 * `playerView`, which must stay read-only (`engine/privacy.ts` tolerates
 * missing fields).
 *
 * Left alone on purpose: `endPhase` (a live cursor; absent = none in progress),
 * `scores` (absent = not scored yet, `{}` is a different state), `BattleState`
 * optionals whose `undefined` is semantic, per-power characteristic markers
 * (printed per power, read with `?? 0` / `=== true`), `Persistent` presence
 * keys, and `keyTypeOverride`/`trenchLine`/`occupiedBy`/`global.Unit.flags`.
 */

import {
  AllianceBox,
  GreatWarState,
  ImperialElegyState,
  ItalyMpit,
  Power,
  POWERS,
  PowerState,
  SpaceId,
  SpaceState,
  WarState,
} from "../types";
import {POWER_DEFS} from "../constant/powers";
import {SPACES, createSpaceStates} from "../constant/spaces";
import {createEmptyPowerState} from "../constant/setup";
import {initialNonPlayerBuildBox} from "./endPhase";
import {printedMaxIndustry} from "./greatWarFlow";
import {botDifficultyOf, botProfileOf} from "../configuration";

/** Schema version written by the migration into `ImperialElegyState.version`. */
export const CURRENT_STATE_VERSION = 2;

const ALLIANCE_BOXES: readonly AllianceBox[] = [
  "neutral",
  "teAligned",
  "teCommitted",
  "taAligned",
  "taCommitted",
];

/** `undefined` / non-numeric counters read as 0 (the `italyMpitOf` fallback). */
const counter = (value: unknown): number => {
  const parsed = typeof value === "number" ? value : Number(value ?? 0);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
};

/** A valid printed Alliance Track box, else null. */
const allianceBoxOf = (raw: unknown): AllianceBox | null =>
  typeof raw === "string" && (ALLIANCE_BOXES as readonly string[]).includes(raw)
    ? (raw as AllianceBox)
    : null;

/**
 * 8.5: an old save kept Italy's MPIT column in the `persistent` bag with string
 * keys. Return the typed column when at least one legacy marker is present, else
 * null so a state that never had one keeps the lazy default (`unifyItaly` seeds
 * the printed 1 neutral influence).
 */
const legacyItalyMpit = (G: ImperialElegyState): ItalyMpit | null => {
  const bag = G.persistent;
  if (bag === undefined || bag === null) return null;
  const keys = ["italy_mpit_te", "italy_mpit_ta", "italy_mpit_neutral"] as const;
  if (!keys.some((key) => bag[key] !== undefined)) return null;
  return {
    te: counter(bag.italy_mpit_te),
    ta: counter(bag.italy_mpit_ta),
    neutral: counter(bag.italy_mpit_neutral),
  };
};

// ---------------------------------------------------------------------------
// 20.3 — End Phase Build Box
// ---------------------------------------------------------------------------

/**
 * Fill the build box recursively. The printed campaign roster and the empty
 * Italy counter row are the defaults (`initialNonPlayerBuildBox`); the 22.5
 * Polish reserve box defaults to empty. Missing pieces are filled, never
 * overwritten.
 */
const ensureNonPlayerBuildBox = (G: ImperialElegyState): void => {
  if (G.nonPlayerBuildBox === undefined || G.nonPlayerBuildBox === null) {
    G.nonPlayerBuildBox = initialNonPlayerBuildBox();
  }
  const box = G.nonPlayerBuildBox;
  if (!Array.isArray(box.minors)) box.minors = [...initialNonPlayerBuildBox().minors];
  if (box.italy === undefined || box.italy === null) {
    box.italy = {italianArmy: 0, squadron: 0, dreadnought: 0};
  } else {
    box.italy.italianArmy = counter(box.italy.italianArmy);
    box.italy.squadron = counter(box.italy.squadron);
    box.italy.dreadnought = counter(box.italy.dreadnought);
  }
  if (box.poland === undefined || box.poland === null) {
    box.poland = {reserveArmies: []};
  } else if (!Array.isArray(box.poland.reserveArmies)) {
    box.poland.reserveArmies = [];
  }
};

// ---------------------------------------------------------------------------
// Powers
// ---------------------------------------------------------------------------

/** Fill every per-power container/optional field with its documented default. */
const ensurePowers = (G: ImperialElegyState): void => {
  const powers = G.powers as Record<Power, PowerState | undefined>;
  for (const power of POWERS) {
    let p = powers[power];
    if (p === undefined || p === null) {
      // A partial fixture without the seat: rebuild the printed starting
      // display rather than leave a hole every `for (const power of POWERS)`
      // loop would trip over.
      p = createEmptyPowerState(power);
      powers[power] = p;
    }
    p.citizenship ??= [];
    p.rights ??= [];
    p.hand ??= [];
    p.homeCards ??= [];
    p.goals ??= [];
    p.goalDeck ??= [];
    p.reserves ??= [];
    p.cpChain ??= [];
    if (p.selectedHomeCard === undefined) p.selectedHomeCard = null;
    if (p.industryCard === undefined) p.industryCard = null;
    p.autoIndustry ??= false;
    p.reminders ??= [];
    p.alliance ??= "neutral";
    p.mpit ??= {te: 0, ta: 0, neutral: 1};
    p.cardMarkers ??= 0;
    p.persistentCardMarkers ??= 0;
    p.vp ??= 0;
    p.warBudget ??= 0;
    p.gwBudget ??= 0;
    if (p.gwCard === undefined) p.gwCard = null;
    p.gwHandLimit ??= 1;
    p.eliminated ??= false;
    // 29.1: the blockade cap defaults to the printed display maximum.
    p.maxIndustry ??= printedMaxIndustry(power);
    // 33.2 Rapid Deployment: no grant until the UK enters a war.
    if (p.rapidDeployment === undefined) p.rapidDeployment = null;
    // Secondary (colonial / Arab) manpower and Arab keys are read with `?? 0`.
    p.secondaryManpower ??= 0;
    p.arabKeys ??= 0;
    p.flags ??= {};
  }
};

// ---------------------------------------------------------------------------
// Spaces
// ---------------------------------------------------------------------------

/**
 * Restore the canonical fresh-space shape (`constant/spaces#createSpaceStates`)
 * on partial saves and re-create missing printed spaces. Only fields whose
 * absent value differs from the canonical `null`/`0`/`[]` are touched; the
 * genuinely dynamic fields (`occupiedBy`, `keyTypeOverride`, `homeOverride`,
 * `trenchLine`) keep their absent encoding.
 */
const ensureSpaces = (G: ImperialElegyState): void => {
  const spaces = G.spaces as Record<SpaceId, SpaceState | undefined>;
  if (spaces === undefined || spaces === null) {
    G.spaces = createSpaceStates();
    return;
  }
  let factory: Record<SpaceId, SpaceState> | null = null;
  for (const id of Object.keys(SPACES)) {
    if (spaces[id] === undefined || spaces[id] === null) {
      factory ??= createSpaceStates();
      spaces[id] = factory[id];
    }
  }
  for (const state of Object.values(spaces)) {
    if (state === undefined || state === null) continue;
    if (state.control === undefined) state.control = null;
    if (state.influence === undefined) state.influence = null;
    if (state.diplomacy === undefined) state.diplomacy = null;
    if (state.ally === undefined) state.ally = null;
    if (state.fort === undefined) state.fort = null;
    if (state.pacification === undefined) state.pacification = 0;
    if (state.rebellion === undefined) state.rebellion = null;
    if (state.trench === undefined) state.trench = null;
    if (!Array.isArray(state.units)) state.units = [];
  }
  // A71 Urabi Revolt: older saves recorded only the Egyptian `homeOverride`;
  // backfill the colonial key classification so every `effectiveKeyType` reader
  // agrees without a replay of the event.
  const egypt = spaces["egypt"];
  if (
    egypt !== undefined &&
    egypt !== null &&
    egypt.keyTypeOverride === undefined &&
    (egypt.control === "UK" || egypt.control === "FR") &&
    egypt.homeOverride === egypt.control
  ) {
    egypt.keyTypeOverride = "colonial";
  }
};

// ---------------------------------------------------------------------------
// Wars
// ---------------------------------------------------------------------------

/**
 * Fill the optional `WarState` bookkeeping. Every reader uses `?? []` / `?? null`
 * for these, so materialising the default is behaviour-neutral and makes the
 * `wars` archive easier to inspect. `minorTarget` is deliberately left absent:
 * it is the typed marker of a 13.4/15.4.2 non-player war.
 */
const ensureWar = (war: WarState | null | undefined): void => {
  if (war === undefined || war === null) return;
  // Saves from before the defender setup step are already past that step unless
  // they were saved before the attacker chose the war aim.
  if (war.defenderSetupDone === undefined) war.defenderSetupDone = war.status !== "warAim";
  // 14.0: player allies that refused the call in this war.
  war.refusedAllies ??= [];
  // 17.0: free-action entitlements / records on the archived war.
  war.freeActionEntitlements ??= [];
  war.freeActions ??= [];
  // 8.2/14.2: the defender's declaration shift (absent = not a live declaration).
  if (war.defenderShift === undefined) war.defenderShift = null;
  // The card behind the declaration (Balance of Power reads it).
  if (war.declarationCard === undefined) war.declarationCard = null;
  // 14.2.1 / Balance of Power: powers that draw when the war ends.
  war.postWarDraws ??= [];
  // 15.6: player allies knocked out of this war.
  war.knockedOut ??= [];
};

// ---------------------------------------------------------------------------
// Great War
// ---------------------------------------------------------------------------

/** Fill the optional `GreatWarState` lifecycle records (rounds 4–6). */
const ensureGreatWar = (G: ImperialElegyState, gw: GreatWarState): void => {
  gw.order ??= [];
  gw.belligerents ??= [];
  gw.neutrals ??= [];
  gw.te ??= [];
  gw.ta ??= [];
  gw.bonusImpulses ??= [];
  gw.trenches ??= {};
  if (gw.lastColonialWar === undefined) gw.lastColonialWar = null;
  if (gw.victor === undefined) gw.victor = null;
  gw.outbreakDone ??= false;
  gw.nationalWillDone ??= false;
  // 30.1: the alliance that owns the bonus-impulse marker.  Absent = derive it
  // from the living alliance sizes (the documented pre-round-6 fallback).
  if (gw.bonusImpulseSide === undefined) gw.bonusImpulseSide = null;
  // 29.1: blockade sets for the current / previous GW turn.
  gw.blockaded ??= [];
  gw.blockadedLastTurn ??= [];
  // 32.4: the non-player war ledger (absent = no declarations yet).
  gw.nonPlayerBelligerents ??= [];
  // 30.2: a surrendered major is out for good.
  gw.usSurrendered ??= false;
  gw.italySurrendered ??= false;
  // 32.2: Italian home keys already charged to stability.
  gw.italyLostKeys ??= [];
  // 25.3: Italy's Alliance Track chit.  Old saves kept it in `persistent`;
  // fold that value in before falling back to the neutral box.
  if (gw.italyAlliance === undefined) {
    gw.italyAlliance = allianceBoxOf(G.persistent.italyAlliance) ?? "neutral";
  }
  // 29.3: the interactive neutral-entry sequence (absent = not running).
  if (gw.neutralEntry === undefined) gw.neutralEntry = null;
  // 29.1/29.2: the winter bookkeeping (absent = winter not started).
  if (gw.winter === undefined) gw.winter = null;
  if (gw.winter !== null) {
    gw.winter.colonialTransfers ??= [];
    gw.winter.colonialBonus ??= [];
    gw.winter.colonialBonusPlanned ??= false;
  }
  // GW-10 Exhaustion: the queued mode for the current impulse.
  if (gw.exhaustionPending === undefined) gw.exhaustionPending = null;
  // 29.2/29.3: bonus CP promised for the next planning step.
  gw.bonusCp ??= {};
  // The GW turn whose budgets were already set; -1 means "never".
  gw.budgetTurn ??= -1;
  // 26.1: GW combat cards in front of a player (faceup or facedown).
  gw.combatCardsInFront ??= [];
  // The GW discard pile (never reshuffled into the action deck).
  gw.discard ??= [];
  gw.gwReminderDue ??= {};
};

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

/**
 * Fill every documented default on `G` in place and return it. Safe on a fresh
 * `setupImperialElegy` state (a no-op apart from the version stamp), on a save
 * loaded by boardgame.io and on hand-built partial states; it never overwrites a
 * value and never mutates `playerView` (call it before the view is built).
 */
export const ensureStateDefaults = (G: ImperialElegyState): ImperialElegyState => {
  // ---------------------------------------------------------------- containers
  G.powers ??= {} as Record<Power, PowerState>;
  G.spaces ??= {} as Record<SpaceId, SpaceState>;
  G.units ??= {};
  G.deck ??= [];
  G.discard ??= [];
  G.removed ??= [];
  G.delayedCards ??= {};
  G.passed ??= [];
  G.wars ??= [];
  G.pendingStack ??= [];
  G.log ??= [];
  G.flags ??= {};
  G.persistent ??= {};
  if (G.gw === undefined) G.gw = null;
  if (G.battle === undefined) G.battle = null;
  if (G.pending === undefined) G.pending = null;
  if (G.war === undefined) G.war = null;
  if (G.result === undefined) G.result = null;
  if (!Number.isFinite(G.nextLogId) || G.nextLogId < 1) G.nextLogId = 1;
  if (!Number.isFinite(G.decisionSeq) || G.decisionSeq < 1) G.decisionSeq = 1;

  // ------------------------------------------------ top-level optional records
  // Online bot seats. A save from before this field (or a hotseat match, which
  // has no bot list) reads as "no bots"; the absent case stays absent because
  // every reader goes through `botPowersOf`, which tolerates it.
  if (G.bots !== undefined && !Array.isArray(G.bots)) G.bots = [];
  // 34.1: a save from before the difficulty field plays at the default. Written
  // only when present but unusable, so hotseat states stay absent and
  // `botDifficultyOf` defaults it.
  if (G.botDifficulty !== undefined && botDifficultyOf(G) !== G.botDifficulty) {
    G.botDifficulty = botDifficultyOf(G);
  }
  // The bot policy: a save from before the field plays the printed Rule 34 bot.
  // Same shape as the difficulty — normalize a present but unusable value, and
  // leave absent reads to `botProfileOf`.
  if (G.botProfile !== undefined && botProfileOf(G) !== G.botProfile) {
    G.botProfile = botProfileOf(G);
  }
  Reflect.deleteProperty(G, "tabletop");
  Reflect.deleteProperty(G, "tabletopHost");
  // 13.4/8.2: the live declaration ledger for non-player powers.
  G.minorDeclarations ??= [];
  // 16.2: card markers awarded to independent minor powers.
  G.minorCardMarkers ??= {};
  // 33.1/33.3: National Goals revealed faceup during play.
  G.revealedGoals ??= [];
  // 33.1 German Confederation: permanently eliminated minor powers.
  G.eliminatedMinors ??= [];
  // 22.3.1: permanent Italian reserve-army / naval grants.
  G.italyReinforcements ??= {armies: 0, squadrons: 0};
  G.italyReinforcements.armies = counter(G.italyReinforcements.armies);
  G.italyReinforcements.squadrons = counter(G.italyReinforcements.squadrons);
  // 8.5: fold legacy `persistent.italy_mpit_*` into the typed column when those
  // markers exist; a state that never had one keeps the lazy default (all
  // zeroes), which `unifyItaly` seeds with the printed 1 neutral influence.
  if (G.italyMpit === undefined || G.italyMpit === null) {
    const legacy = legacyItalyMpit(G);
    if (legacy !== null) G.italyMpit = legacy;
    // A `null` column (hand-edited save) must not stay null: `italyMpitOf` reads
    // an absent column as zeroes, so restore that encoding.
    else delete G.italyMpit;
  }
  // 22.2: the table and the war rules read unification through `isItalyUnified`,
  // which ORs the persistent marker and `flags.italyUnified`.  Mirror a save that
  // carries only one of them; the pass stays additive, so an un-unified state
  // (both absent or false) is left exactly as written.
  if (G.persistent.italyUnified === true) G.flags.italyUnified = true;
  else if (G.flags.italyUnified === true) G.persistent.italyUnified = true;
  // 3.4.1: Dardanelles permissions for this turn.
  if (G.dardanellesPassage === undefined) G.dardanellesPassage = null;
  if (G.dardanellesPassages === undefined) G.dardanellesPassages = null;
  if (G.denmarkPassages === undefined) G.denmarkPassages = null;
  // 19.1: interrupted naval moves.
  if (G.navalContinuation === undefined) G.navalContinuation = null;
  if (G.navalTransit === undefined) G.navalTransit = null;
  // 11.0/11.1: the diplomacy negotiation table. A save from before it reads as
  // an empty table; the record itself is only created on first use so a hotseat
  // state that never negotiated keeps the field absent.
  if (G.negotiation !== undefined && G.negotiation !== null) {
    G.negotiation.offers ??= [];
    G.negotiation.history ??= [];
    G.negotiation.shown ??= [];
    if (!Number.isFinite(G.negotiation.nextId) || G.negotiation.nextId < 1) G.negotiation.nextId = 1;
  }

  // ------------------------------------------------------------ nested records
  ensureNonPlayerBuildBox(G);
  ensurePowers(G);
  if (G.flags.cpChainSpent === true) {
    const owner = POWERS.find((power) => power === (G.flags.cpChainPower ?? G.activePower));
    if (owner) {
      G.powers[owner].flags.cpChainSpent = true;
      delete G.flags.cpChainSpent;
      delete G.flags.cpChainPower;
    }
  }
  ensureSpaces(G);
  ensureWar(G.war);
  for (const war of G.wars) ensureWar(war);
  if (G.gw !== null) ensureGreatWar(G, G.gw);

  // ---------------------------------------------------------------- schema stamp
  const version = typeof G.version === "number" && Number.isFinite(G.version) ? G.version : 0;
  G.version = Math.max(version, CURRENT_STATE_VERSION);
  return G;
};

export default ensureStateDefaults;
