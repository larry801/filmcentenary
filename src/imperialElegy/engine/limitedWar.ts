/**
 * Limited-war helpers (Imperial Elegy rules 13.0–17.0).  Free of boardgame.io move
 * plumbing: helpers read/mutate the existing `ImperialElegyState` / `WarState`,
 * leaving card spending, events and pending decisions to `moves.ts` / `game.ts`.
 * `validate*`/`classify*` are pure; `apply*`/`join*`/`demobilize*` mutate.
 */

import {Ctx} from "boardgame.io";
import {eventsOf} from "../../pluginApi";
import {
  AllianceBox,
  CardId,
  GamePhase,
  ImperialElegyState,
  Power,
  PowerOrMinor,
  POWERS,
  SpaceId,
  Unit,
  WarKnockoutRecord,
  WarState,
} from "../types";
import {SPACES, isNavalBox, neighboursOf} from "../constant/spaces";
import {POWER_DEFS} from "../constant/powers";
import {MINOR_POWER_HOMES} from "../constant/setup";
import {cardById, discardCard, isCardId} from "./deck";
import {cpPlayability} from "./playability";
import {
  POWER_ORDER,
  allianceOf,
  capitalOf,
  changeStability,
  controlledBy,
  die,
  hasControlledLandPathToCapital,
  displaceAlliedUnitsInTerritory,
  hasLoc,
  isPower,
  hasLiveRebelArmy,
  isHomeSpace,
  isKeySpace,
  isArmyKind,
  landStackingLimit,
  landUnitsIn,
  limitedWarSide,
  log,
  minorAlliesOf,
  minorController,
  setSpaceControl,
  subcapitalOf,
  warDeclarationGrantsWinStability,
} from "./rules";
import {AU_NATIONALITIES, governmentBenefits, settleCulturalSymbolLoss} from "./characteristics";
import {ITALY_WARTIME_INDUSTRY, italyInvolvedInWar} from "./italyMilitary";
import {blockadedAt} from "./blockade";
import {deployableReserveIds, displaceUnitToFriendlyLoc, displaceUnitsNotFriendlyTo, MINOR_ALLY_CAP, registerPolishIndependence} from "./effects";
import {liberatedPowerFor, liberationNationalities} from "./nationality";
import {initialNonPlayerBuildBox} from "./endPhase";
import {POLAND, isPolandIndependent, polishController} from "./poland";
import {
  allyAidShift,
  canJoinAlliance,
  declarationShiftDirection,
  italyDeclarationShift,
  shiftAlliance,
  type AllianceSide,
} from "./alliance";
import {isItalyUnified, italyAllianceBox, shiftItalyToward} from "./italyEntry";

// --- Shared vocabulary ---

export type WarAim = NonNullable<WarState["warAim"]>;
export type WarSideName = "attacker" | "defender";
export type WarPhaseStatus = WarState["status"];

export interface WarAimIssue {
  code: WarAimIssueCode;
  message: string;
  space?: SpaceId;
}

export type WarAimIssueCode =
  | "invalid-attacker"
  | "invalid-defender"
  | "same-power"
  | "unknown-aim"
  | "no-objectives"
  | "too-many-objectives"
  | "duplicate-objective"
  | "unknown-space"
  | "objective-not-controlled"
  | "liberation-home-and-rebellion"
  | "liberation-not-home-or-rebellion"
  | "liberation-dual-home"
  | "unification-wrong-power"
  | "unification-not-german"
  | "unification-not-citizenship"
  | "unification-no-marker"
  | "unification-after-unified"
  | "unification-bad-beneficiary"
  | "unification-beneficiary-allied"
  | "unification-not-italian"
  | "unification-not-adjacent"
  | "conquest-capital"
  | "conquest-subcapital"
  | "conquest-too-many-keys";

export interface WarAimValidation {
  ok: boolean;
  aim: WarAim;
  attacker: Power;
  /** The defending player, or the non-player power for a 13.4 minor war. */
  defender: PowerOrMinor;
  objectives: SpaceId[];
  issues: WarAimIssue[];
}

export interface WarAimRules {
  /**
   * Rule 13.1.2: RU may only liberate non-rebellious Balkan spaces after
   * playing the Russo-Turkish Wars home card.  Defaults to false.
   */
  ruRussoTurkishWars?: boolean;
  /**
   * Nationality lookup for unification.  Defaults to the printed
   * `SpaceDef.nationalities` when present, then to the fallback map below.
   */
  nationalitiesOf?: (space: SpaceId) => readonly string[];
  /** Rule 13.1 dual-home exception.  Defaults to `homeOverride` differing. */
  isDualHome?: (G: ImperialElegyState, space: SpaceId) => boolean;
  /**
   * Rule 13.2.1: the Italian state the attacker named to receive any land won
   * in an Italian war of unification.  Presence switches the `unification` aim
   * from the GE/AU branches to the Italian one; the value must be
   * `Sardinia-Piedmont` or `Two Sicilies`.
   */
  italianBeneficiary?: string;
  /**
   * Rule 13.3's conquest key limit.  Defaults to one; Aux Armes prints "may
   * target up to two keys" and passes 2.
   */
  conquestKeyLimit?: number;
  /**
   * Rule 14.1: a home-card declaration may name two different player powers.
   * Every listed defender is then a legal controller of the objectives; the
   * `defender` argument remains the primary defender.
   */
  defenders?: readonly PowerOrMinor[];
}

/**
 * Printed nationalities used by wars of unification; the fallback for
 * `validateWarAim` when `SpaceDef.nationalities` is empty.  Callers may override
 * through `WarAimRules.nationalitiesOf`.
 */
export const DEFAULT_SPACE_NATIONALITIES: Readonly<Record<SpaceId, readonly string[]>> = {
  // German unification spaces (printed Germany flashpoint / Prussian homes).
  berlin: ["Germans"],
  westphalia: ["Germans"],
  pomerania: ["Germans"],
  prussia: ["Germans"],
  silesia: ["Germans"],
  hanover: ["Germans"],
  saxony: ["Germans"],
  bavaria: ["Germans"],
  // Italian nationalities.
  piedmont: ["Italians"],
  lombardy: ["Italians"],
  tyrol: ["Italians"],
  tuscany: ["Italians"],
  naples: ["Italians"],
  // The eight AU nationalities from rule 33.4.1.
  bohemia: ["Czechs"],
  hungary: ["Hungarians"],
  transylvania: ["Hungarians", "Romanians"],
  banat: ["Hungarians", "Serbians", "Romanians"],
  croatia: ["Croats"],
  "bosnia-herzegovina": ["Serbians", "Croats"],
  serbia: ["Serbians"],
  galicia: ["Poles"],
  poland: ["Poles"],
  romania: ["Romanians"],
};

const nationalityOf = (G: ImperialElegyState, space: SpaceId, rules: WarAimRules): readonly string[] => {
  if (rules.nationalitiesOf) return rules.nationalitiesOf(space);
  const printed = SPACES[space]?.nationalities;
  if (printed && printed.length > 0) return printed;
  return DEFAULT_SPACE_NATIONALITIES[space] ?? [];
};

const isRebellious = (G: ImperialElegyState, space: SpaceId): boolean => {
  if (!G.spaces[space]) return false;
  // Read the live units: a stale rebellion id must not keep a freed space
  // rebellious, matching 21.1 / recomputeTracks.
  return hasLiveRebelArmy(G, space);
};

/** 3.2.5.2 dual home spaces: errata makes Egypt one, so 13.1 liberation cannot target it; `homeOverride` catches the dynamic cases. */
const STARTING_DUAL_HOME_SPACES: ReadonlySet<SpaceId> = new Set<SpaceId>(["egypt"]);

const defaultDualHome = (G: ImperialElegyState, space: SpaceId): boolean => {
  if (STARTING_DUAL_HOME_SPACES.has(space)) return true;
  const printedHome = SPACES[space]?.home ?? null;
  const override = G.spaces[space]?.homeOverride ?? null;
  return printedHome !== null && override !== null && printedHome !== override;
};

const isWarAim = (value: unknown): value is WarAim =>
  value === "liberation" || value === "unification" || value === "conquest";

/** Rule 13.2.1: only Sardinia-Piedmont or the Two Sicilies can receive land won in an Italian unification war. */
export const ITALIAN_UNIFICATION_STATES: readonly string[] = ["Sardinia-Piedmont", "Two Sicilies"];

/** True when `attacker` holds a diplomacy or ally marker with `minor`. */
export const hasMarkerWithMinor = (G: ImperialElegyState, attacker: Power, minor: string): boolean =>
  Object.values(SPACES).some((def) => {
    const state = G.spaces[def.id];
    if (!state) return false;
    if (def.minorHome !== minor && state.control !== minor) return false;
    return state.ally === attacker || state.diplomacy === attacker;
  });

/** The non-player home(s) of an Italian unification state, in map order. */
export const italianMinorSpacesOf = (minor: string): SpaceId[] =>
  Object.values(SPACES)
    .filter((def) => def.minorHome === minor)
    .map((def) => def.id);


// --- War aim validation (rule 13.0) ---

/** Validate a war aim and its objectives without touching state (13.0): one or two defender-held objectives, plus the aim's printed checks; a non-player defender is allowed (13.4). */
export const validateWarAim = (
  G: ImperialElegyState,
  attacker: Power,
  defender: PowerOrMinor,
  aim: WarAim,
  objectives: readonly SpaceId[],
  rules: WarAimRules = {},
): WarAimValidation => {
  const issues: WarAimIssue[] = [];
  const add = (code: WarAimIssueCode, message: string, space?: SpaceId) =>
    issues.push(space === undefined ? {code, message} : {code, message, space});
  const defenderList: readonly PowerOrMinor[] =
    rules.defenders !== undefined && rules.defenders.length > 0 ? rules.defenders : [defender];
  const defenderLabel = defenderList.map(String).join(" / ");

  if (!POWERS.includes(attacker)) add("invalid-attacker", `${String(attacker)} is not a player power`);
  for (const candidate of defenderList) {
    if (isPower(candidate) ? !POWERS.includes(candidate) : String(candidate).length === 0) {
      add("invalid-defender", `${String(candidate)} is not a player power or non-player power`);
    }
    if (attacker === candidate) add("same-power", "a power cannot declare war on itself");
  }
  if (!isWarAim(aim)) add("unknown-aim", `unknown war aim ${String(aim)}`);

  if (objectives.length === 0) add("no-objectives", "a war must target at least one objective");
  if (objectives.length > 2) add("too-many-objectives", "a war may target at most two objectives");

  const holdsObjective = (space: SpaceId): boolean =>
    defenderList.some((candidate) =>
      isPower(candidate) ? controlledBy(G, space, candidate) : G.spaces[space]?.control === candidate,
    );

  const seen = new Set<SpaceId>();
  for (const space of objectives) {
    if (seen.has(space)) {
      add("duplicate-objective", `objective ${space} is listed more than once`, space);
      continue;
    }
    seen.add(space);
    if (!SPACES[space]) {
      add("unknown-space", `unknown space ${space}`, space);
      continue;
    }
    if (!holdsObjective(space)) {
      add("objective-not-controlled", `${space} is not controlled by ${defenderLabel}`, space);
    }
  }

  if (aim === "liberation") {
    for (const space of objectives) {
      const def = SPACES[space];
      if (!def) continue;
      const home = def.home === attacker;
      const rebel = isRebellious(G, space);
      // 33.4 Arbiter of Italy: until Italy unifies, AU may liberate Italian
      // nationalities not in rebellion (keyed on nationality, not the flashpoint).
      const italianSpecial =
        attacker === "AU" &&
        nationalityOf(G, space, rules).includes("Italians") &&
        !isItalyUnified(G);
      const balkanSpecial =
        attacker === "RU" &&
        def.flashpoints?.includes("balkans") === true &&
        rules.ruRussoTurkishWars === true;
      const special = italianSpecial || balkanSpecial;
      const dual = (rules.isDualHome ?? defaultDualHome)(G, space);

      if (home && dual) {
        add("liberation-dual-home", `${space} is a dual home space and cannot be liberated`, space);
      } else if (home && rebel) {
        add("liberation-home-and-rebellion", `${space} is both a home space and in rebellion`, space);
      } else if (!home && !rebel && !special) {
        add(
          "liberation-not-home-or-rebellion",
          `${space} is neither an original ${attacker} home space nor in rebellion`,
          space,
        );
      }
    }
  } else if (aim === "unification") {
    // Rule 13.2.1: an Italian unification names the receiving state; others use the GE/AU branches.
    if (rules.italianBeneficiary !== undefined) {
      const italian = rules.italianBeneficiary;
      if (!ITALIAN_UNIFICATION_STATES.includes(italian)) {
        add(
          "unification-bad-beneficiary",
          `${italian} is not Sardinia-Piedmont or the Kingdom of the Two Sicilies`,
        );
      }
      if (isItalyUnified(G)) {
        add("unification-after-unified", "Italy is already unified");
      }
      // 13.2.1: a player with a diplomacy or ally marker with either state may
      // declare a war for Italian unification.
      if (
        !hasMarkerWithMinor(G, attacker, "Sardinia-Piedmont") &&
        !hasMarkerWithMinor(G, attacker, "Two Sicilies")
      ) {
        add(
          "unification-no-marker",
          `${attacker} has no diplomacy or ally marker with Sardinia-Piedmont or the Two Sicilies`,
        );
      }
      // "then the attacking player gains an alliance with that power if they do
      // not already have one": taking an already-allied minor is not printed.
      const existingAlly = minorWarAlly(G, italian);
      if (existingAlly !== null && existingAlly !== attacker) {
        add(
          "unification-beneficiary-allied",
          `${italian} is already allied to ${existingAlly}`,
        );
      }
      for (const space of objectives) {
        if (!SPACES[space]) continue;
        if (!nationalityOf(G, space, rules).includes("Italians")) {
          add("unification-not-italian", `${space} does not contain Italian nationality`, space);
        }
      }
      // "Players target up to two adjacent spaces that contain Italian nationality."
      if (objectives.length === 2 && SPACES[objectives[0]] && SPACES[objectives[1]]) {
        if (!neighboursOf(objectives[0]).includes(objectives[1])) {
          add(
            "unification-not-adjacent",
            `${objectives[0]} and ${objectives[1]} are not adjacent`,
            objectives[1],
          );
        }
      }
    } else if (attacker !== "GE" && attacker !== "AU") {
      add("unification-wrong-power", "only GE or AU may declare a war of unification");
    } else {
      for (const space of objectives) {
        const def = SPACES[space];
        if (!def) continue;
        const nationalities = nationalityOf(G, space, rules);
        if (attacker === "GE") {
          if (!nationalities.includes("Germans")) {
            add("unification-not-german", `${space} does not contain German nationality`, space);
          }
        } else {
          // 33.4 Incorporate: AU may target spaces holding a nationality with
          // full citizenship — only the eight printed nationalities (33.4.1).
          const citizenship = G.powers.AU.citizenship;
          const eligible = nationalities.some(
            (nationality) =>
              (AU_NATIONALITIES as readonly string[]).includes(nationality) &&
              citizenship.includes(nationality),
          );
          if (!eligible) {
            add(
              "unification-not-citizenship",
              `${space} does not contain a nationality with AU citizenship`,
              space,
            );
          }
        }
      }
    }
  } else if (aim === "conquest") {
    let keys = 0;
    for (const space of objectives) {
      const def = SPACES[space];
      if (!def) continue;
      if (def.type === "capital") {
        add("conquest-capital", `${space} is a capital and cannot be a conquest objective`, space);
      } else if (def.type === "subcapital") {
        add("conquest-subcapital", `${space} is a subcapital and cannot be a conquest objective`, space);
      }
      // 13.3.1 names the rank, not the space type: a power's declared subcapital
      // (AU's Hungary, RU's Moscow, OT's Ankara) is barred even as a plain key.
      const subcapitalOwner = (Object.keys(POWER_DEFS) as Power[]).find(
        (p) => subcapitalOf(p) === space,
      );
      if (subcapitalOwner !== undefined) {
        add(
          "conquest-subcapital",
          `${space} is ${subcapitalOwner}'s subcapital and cannot be a conquest objective`,
          space,
        );
      }
      if (isKeySpace(G, space)) keys += 1;
    }
    const keyLimit = Math.max(1, rules.conquestKeyLimit ?? 1);
    if (keys > keyLimit) {
      add(
        "conquest-too-many-keys",
        keyLimit === 1
          ? "a war of conquest may target only one key"
          : `this declaration may target at most ${keyLimit} keys`,
      );
    }
  }

  return {
    ok: issues.length === 0,
    aim,
    attacker,
    defender,
    objectives: [...objectives],
    issues,
  };
};

// --- War declaration support (rules 12.17 / 13.3) ---

/** Build a fresh limited-war `WarState`; the caller validates, spends CP and sets the wartime phase. */
export const createWarState = (
  G: ImperialElegyState,
  attacker: Power,
  defender: PowerOrMinor,
  aim: WarAim,
  objectives: readonly SpaceId[],
  cp: number,
  options: {
    minor?: {minor: string; ally: Power | null};
    /** Rule 14.1: other non-player powers the same declaration named, recorded in `coDefenderMinors`. */
    coDefenderMinors?: readonly string[];
    /** Rule 13.2.1: the Italian state receiving land won in this war. */
    italianBeneficiary?: string;
    /**
     * The printed step the war opens at. A home card that fixes the aim (Bismarck:
     * unification only) has already answered the 13.2 aim step in the declaration,
     * so it opens at "alliance"; ordinary and open-aim declarations start at "warAim".
     */
    status?: "warAim" | "alliance";
  } = {},
): WarState => ({
  attacker,
  // Rule 15.4.2: an unaided non-player defender has no seat.  Its control id is
  // stored so `war.defender` stays one key; only `minorTarget` is typed.
  defender: defender as Power,
  attackerAllies: [],
  defenderAllies: [],
  attackerMinors: [],
  defenderMinors: [
    ...(options.minor ? [options.minor.minor] : []),
    ...(options.coDefenderMinors ?? []).filter((minor) => minor !== options.minor?.minor),
  ],
  warAim: aim,
  objectives: [...objectives],
  status: options.status ?? "warAim",
  // Rule 14.3: budget = card CP + industry; a player defender has played no card (13.7) and a lone non-player has none.
  budgets: isPower(defender)
    ? {[attacker]: warBudgetFor(G, attacker, cp), [defender]: warBudgetFor(G, defender, 0)}
    : {[attacker]: warBudgetFor(G, attacker, cp)},
  initiative: [],
  treaties: [],
  victor: null,
  truceTurns: 2,
  passed: [],
  startedTurn: G.turn,
  defenderSetupDone: false,
  ...(options.minor
    ? {minorTarget: {minor: options.minor.minor, ally: options.minor.ally}}
    : {}),
  ...(options.coDefenderMinors && options.coDefenderMinors.length > 0
    ? {coDefenderMinors: [...options.coDefenderMinors]}
    : {}),
  ...(options.italianBeneficiary !== undefined
    ? {italianBeneficiary: options.italianBeneficiary}
    : {}),
});

// --- War on a non-player power (rules 13.4 / 13.5 / 14.2 / 8.2) ---

/** Rule 15.4.2: true when the defending side has no player belligerent, so `war.defender` is not a seat. */
export const isLoneMinorWar = (war: WarState | null | undefined): boolean =>
  war?.minorTarget !== undefined && war.minorTarget.ally === null;

/** True when unified Italy is a belligerent of `war` (14.0 / 15.4.1). */
export {italyInvolvedInWar as italyBelligerentIn};

/** 15.6: Italy can be knocked out by the fall of Rome (minor powers never are); the captor's 16.1.6 option is chosen at settlement. */
export const recordItalyKnockout = (
  G: ImperialElegyState,
  war: WarState,
  by: WarSideName,
  captor: Power,
): boolean => {
  if (war.italyKnockedOut !== undefined) return false;
  const italySide = limitedWarSide(war, "IT");
  if (italySide === null || italySide === by) return false;
  displaceAlliedUnitsInTerritory(G, "IT");
  war.italyKnockedOut = {by, captor, capital: "rome", turn: G.turn};
  war.attackerMinors = war.attackerMinors.filter((minor) => minor !== "Italy");
  war.defenderMinors = war.defenderMinors.filter((minor) => minor !== "Italy");
  log(G, captor, "italyKnockedOut", {capital: "rome", by});
  return true;
};

/** Rule 15.6 / 16.1.6: the recorded Italian knockout as a treaty target. */
export const italyKnockoutFor = (war: WarState | null | undefined): ItalyKnockout | null => {
  const record = war?.italyKnockedOut;
  if (!record || !war) return null;
  return {
    power: "Italy",
    by: record.by,
    occupier: record.by === "attacker" ? war.attacker : war.defender,
    captor: record.captor,
    capital: record.capital,
    treatyOptions: 1,
  };
};

/** Rule 15.4.2: the non-player power defending alone, or null. */
export const loneMinorDefender = (war: WarState | null | undefined): string | null =>
  war?.minorTarget !== undefined && war.minorTarget.ally === null ? war.minorTarget.minor : null;

/** The `declareWar` target shape for a non-player power. */
export interface MinorWarTargetArg {
  minor: string;
}

/** A limited-war declaration target: a player power or a non-player power. */
export type WarTarget = Power | MinorWarTargetArg;

/** True when `target` is the typed non-player declaration target. */
export const isMinorWarTargetArg = (target: unknown): target is MinorWarTargetArg =>
  typeof target === "object" &&
  target !== null &&
  typeof (target as {minor?: unknown}).minor === "string" &&
  (target as {minor: string}).minor.length > 0;

/** Stable string identity for a declaration target (power id or `minor:<name>`), used for flags, keys and de-duplication. */
export const warTargetKey = (target: WarTarget): string =>
  typeof target === "string" ? target : `minor:${target.minor}`;

/** The inverse of {@link warTargetKey}; `null` for anything malformed. */
export const warTargetFromKey = (key: string): WarTarget | null => {
  if (key.startsWith("minor:")) {
    const minor = key.slice("minor:".length);
    return minor.length > 0 ? {minor} : null;
  }
  return isPower(key) ? key : null;
};

/** Rule 13.4: the home/key space identifying a non-player power; unified Italy is Rome (15.6/30.2), and Poland/Ireland list once independent (22.5). */
export const NON_PLAYER_HOMES: Readonly<Record<string, SpaceId>> = {
  Italy: "rome",
  Poland: "poland",
  Ireland: "ireland",
};

/** The space that identifies `minor` (a minor power name or "Italy"). */
export const nonPlayerHome = (minor: string, G?: ImperialElegyState): SpaceId | null => {
  const printed = MINOR_POWER_HOMES[minor] ?? NON_PLAYER_HOMES[minor];
  const liberated = G && Object.entries(G.spaces).find(([, state]) =>
    state.independentHome?.power === minor && state.control === minor)?.[0];
  return (printed && (!G || G.spaces[printed]?.control === nonPlayerControlId(minor)) ? printed : liberated) ?? printed ?? null;
};

/** The control-marker value a non-player power writes into `SpaceState.control`. */
export const nonPlayerControlId = (minor: string): string => (minor === "Italy" ? "IT" : minor);

export type MinorWarBlockReason =
  | "unknown-minor"
  | "minor-not-present"
  | "allied-to-attacker"
  | "diplomacy-with-attacker"
  | "attacker-alliance"
  | "truce"
  | "eliminated-ally";

export interface MinorWarInfo {
  ok: boolean;
  minor: string;
  /** The space that identifies the non-player power, when known. */
  home: SpaceId | null;
  /** Rule 13.4: the player ally that becomes the defending primary, or null when it defends alone (15.4.2). */
  ally: Power | null;
  reason?: MinorWarBlockReason;
}

/** Rule 13.4: declaring on a non-player with a player ally is declaring on that player (8.2); 13.4.1/8.1.2/13.5 refused for own markers, attacker-alliance members and truces. */
export const minorWarInfo = (
  G: ImperialElegyState,
  attacker: Power,
  minor: string,
): MinorWarInfo => {
  const home = nonPlayerHome(minor, G);
  if (home === null) return {ok: false, minor, home, ally: null, reason: "unknown-minor"};
  const controlId = nonPlayerControlId(minor);
  const homeState = G.spaces[home];
  if (!homeState) return {ok: false, minor, home, ally: null, reason: "unknown-minor"};
  const holds = (space: SpaceId): boolean => G.spaces[space]?.control === controlId;
  // "Minor present" means the non-player still controls its home.  Rule 22.5:
  // Poland is independent once it controls any Polish space (and has no home entry).
  const present = minor === POLAND ? isPolandIndependent(G) : holds(home);
  if (!present) return {ok: false, minor, home, ally: null, reason: "minor-not-present"};
  const ally = minorWarAlly(G, minor, controlId);
  const attackerAlliance = allianceOf(G.powers[attacker].alliance);
  const inAttackerAlliance = (power: Power): boolean =>
    power === attacker || (attackerAlliance !== null && attackerAlliance === allianceOf(G.powers[power].alliance));
  // 8.1.2/12.5.3: markers anywhere on spaces controlled by the minor count,
  // not only its home space (a diplomacy marker may sit on another minor space).
  const controlledSpaces = Object.values(G.spaces).filter((state) => state.control === controlId);
  if (controlledSpaces.some((state) => state.ally === attacker)) {
    return {ok: false, minor, home, ally, reason: "allied-to-attacker"};
  }
  if (controlledSpaces.some((state) => state.diplomacy === attacker)) {
    return {ok: false, minor, home, ally, reason: "diplomacy-with-attacker"};
  }
  // 13.4/8.1.2: a marker belonging to a member of the attacker's alliance also
  // protects the non-player power.
  if (controlledSpaces.some((state) => state.ally !== null && state.ally !== undefined && isPower(state.ally) && inAttackerAlliance(state.ally))) {
    return {ok: false, minor, home, ally, reason: "attacker-alliance"};
  }
  if (controlledSpaces.some((state) => state.diplomacy !== null && state.diplomacy !== undefined && isPower(state.diplomacy) && inAttackerAlliance(state.diplomacy))) {
    return {ok: false, minor, home, ally, reason: "attacker-alliance"};
  }
  // 16.3: the settled war's truce with the non-player itself (unified Italy)
  // blocks a fresh declaration like a player truce (13.5).
  if (minorTruceRivals(G, attacker).includes(minor)) {
    return {ok: false, minor, home, ally, reason: "truce"};
  }
  if (ally === null) return {ok: true, minor, home, ally: null};
  if (ally === attacker) return {ok: false, minor, home, ally, reason: "allied-to-attacker"};
  if (G.powers[ally].eliminated) return {ok: false, minor, home, ally, reason: "eliminated-ally"};
  if (attackerAlliance !== null && attackerAlliance === allianceOf(G.powers[ally].alliance)) {
    return {ok: false, minor, home, ally, reason: "attacker-alliance"};
  }
  if (hasTruce(G, attacker, ally)) return {ok: false, minor, home, ally, reason: "truce"};
  return {ok: true, minor, home, ally};
};

/** The player the non-player power is allied to, from its control markers. */
export const minorWarAlly = (G: ImperialElegyState, minor: string, controlId = nonPlayerControlId(minor)): Power | null => {
  const home = nonPlayerHome(minor, G);
  if (home !== null) {
    const direct = G.spaces[home]?.ally;
    if (isPower(direct)) return direct;
  }
  for (const state of Object.values(G.spaces)) {
    if (state.control === controlId && isPower(state.ally)) return state.ally;
  }
  return null;
};

/** Rule 4.7.1 / 16.2: a minor is "independent" while it controls its homeland; eliminated minors never benefit. */
export const isIndependentMinor = (G: ImperialElegyState, minor: string): boolean => {
  if (minor === "Italy" || minor === "United States" || minor === "US" || minor === "IT") return false;
  if (G.eliminatedMinors?.includes(minor) === true) return false;
  if (Object.values(G.spaces).some((state) => state.control === minor && state.independentHome?.power === minor)) return true;
  const home = MINOR_POWER_HOMES[minor] ?? NON_PLAYER_HOMES[minor] ?? null;
  if (home === null) return false;
  return G.spaces[home]?.control === nonPlayerControlId(minor);
};

/** Rule 16.2: independent minors allied to any player on `side`, in name order; they may receive spaces and reparations. */
export const independentMinorBeneficiaries = (
  G: ImperialElegyState,
  war: WarState,
  side: WarSideName,
): string[] => {
  const out = new Set<string>();
  for (const power of sidePowers(war, side)) {
    for (const minor of minorAlliesOf(G, power)) {
      if (isIndependentMinor(G, minor)) out.add(minor);
    }
  }
  return [...out].sort((a, b) => a.localeCompare(b));
};

/** The defender war aims validate against (13.4): the player ally, else the non-player's control id ("IT" for Italy). */
export const minorWarDefender = (info: MinorWarInfo): PowerOrMinor =>
  info.ally ?? nonPlayerControlId(info.minor);

export interface MinorDeclarationShiftResult {
  /** The player ally that shifted, when one defended (14.2). */
  ally: Power | null;
  allyShift: ReturnType<typeof allyAidShift> | null;
  /** The printed 8.2 random Italy shift, when it applied. */
  italyShift: ReturnType<typeof italyDeclarationShift> | null;
  /** Rule 14.2 special: when a player aids a neutral unified Italy, Italy's chit shifts away too. */
  italyAidShift: ItalyAidShiftResult | null;
}

/** The result of rule 14.2's special "both Italy and the aiding player shift". */
export interface ItalyAidShiftResult {
  applied: boolean;
  from: AllianceBox;
  to: AllianceBox;
  side: AllianceSide | null;
  steps: number;
}

/** Rule 14.2 special: aiding a neutral unified Italy shifts both Italy (`shiftItalyToward`, no 8.4 cap) and the aider away from the attacker. */
export const applyItalyAidShift = (
  G: ImperialElegyState,
  side: AllianceSide,
): ItalyAidShiftResult => {
  const from = italyAllianceBox(G);
  const unified = isItalyUnified(G);
  if (!unified || from !== "neutral") {
    return {applied: false, from, to: from, side: null, steps: 0};
  }
  const to = shiftItalyToward(G, side);
  log(G, undefined, "allianceShifted", {
    from,
    to,
    steps: to === from ? 0 : 1,
    italy: true,
    aidMinor: "Italy",
    aidingPlayer: true,
    side,
  });
  return {applied: true, from, to, side, steps: to === from ? 0 : 1};
};

/** Rule 14.2 / 8.2: an aided defender shifts away from the attacker, an unaided unified Italy shifts randomly, and 14.2 also shifts Italy's chit. */
export const applyMinorDeclarationShift = (
  G: ImperialElegyState,
  ctx: Ctx,
  attacker: Power,
  info: MinorWarInfo,
): MinorDeclarationShiftResult => {
  if (info.ally !== null) {
    // 8.1.2 / 8.4: the aid shift respects the three-player cap; 8.2 lets `declareWar` record a both-neutral direction choice.
    const shift = allyAidShift(G, attacker, info.ally, {deferChoice: true});
    if (shift.needsChoice) {
      log(G, info.ally, "allianceShiftChoice", {attacker, from: shift.from});
      return {ally: info.ally, allyShift: shift, italyShift: null, italyAidShift: null};
    }
    log(G, info.ally, "allianceShifted", {
      from: shift.from,
      to: shift.to,
      steps: shift.steps,
      attacker,
      aidMinor: info.minor,
      blocked: shift.blocked,
      fallback: shift.defaultDirection,
    });
    // 14.2 special: a neutral unified Italy shifts with its new player ally.
    const direction = shift.direction;
    const italyAidShift =
      info.minor === "Italy" && direction !== null ? applyItalyAidShift(G, direction) : null;
    return {ally: info.ally, allyShift: shift, italyShift: null, italyAidShift};
  }
  // Rule 8.2's random clause is Italy's alone; a minor power has no chit.
  if (info.minor !== "Italy") {
    return {ally: null, allyShift: null, italyShift: null, italyAidShift: null};
  }
  const italy = italyDeclarationShift(G, attacker, die(ctx, 6), false);
  if (!italy.applied) return {ally: null, allyShift: null, italyShift: italy, italyAidShift: null};
  log(G, undefined, "allianceShifted", {
    from: italy.from,
    to: italy.to,
    steps: italy.steps,
    attacker,
    italy: true,
    roll: italy.roll,
    random: italy.random,
  });
  return {ally: null, allyShift: null, italyShift: italy, italyAidShift: null};
};

// --- Rule 13.4.2 Seeking Aid / 13.4.3 Non-Player Alliance Table ---

/** One 13.4.3 choice column: two players in one cell roll off (reroll ties); `null` is the printed "-". */
export interface NonPlayerAllianceChoice {
  candidates: readonly Power[];
  /** Printed `*`: the two players roll off for the first chance to aid. */
  rollOff: boolean;
}

export interface NonPlayerAllianceRow {
  /** Printed Nation column. */
  nation: string;
  /** The non-player powers this row covers. */
  nations: readonly string[];
  /** The 1st / 2nd / 3rd Choice columns in order. */
  choices: readonly (NonPlayerAllianceChoice | null)[];
}

/** Rule 13.4.3 — the printed Non-Player Alliance Table in column order ("German State", "Balkan State", "Italy/IT Minor"; Poland/Ireland once independent, 22.5). */
export const NON_PLAYER_ALLIANCE_TABLE: readonly NonPlayerAllianceRow[] = [
  {
    nation: "Netherlands/Bel.",
    nations: ["Belgium", "Netherlands"],
    choices: [
      {candidates: ["UK", "GE"], rollOff: true},
      {candidates: ["FR"], rollOff: false},
      null,
    ],
  },
  {
    nation: "Denmark",
    nations: ["Denmark"],
    choices: [
      {candidates: ["UK", "FR"], rollOff: true},
      {candidates: ["GE", "RU"], rollOff: true},
      // Errata (March 2026): "Denmark's 3rd choice is Austria."
      {candidates: ["AU"], rollOff: false},
    ],
  },
  {
    nation: "German State",
    nations: ["Hanover", "Saxony", "Bavaria"],
    choices: [
      {candidates: ["AU", "GE"], rollOff: true},
      {candidates: ["RU"], rollOff: false},
      {candidates: ["FR"], rollOff: false},
    ],
  },
  {
    nation: "Balkan State",
    nations: ["Romania", "Serbia", "Bosnia", "Bulgaria"],
    choices: [
      {candidates: ["RU", "AU"], rollOff: true},
      {candidates: ["FR"], rollOff: false},
      {candidates: ["UK"], rollOff: false},
    ],
  },
  {
    nation: "Greece",
    nations: ["Greece"],
    choices: [
      {candidates: ["UK", "RU"], rollOff: true},
      {candidates: ["FR", "AU"], rollOff: true},
      null,
    ],
  },
  {
    nation: "Italy/IT Minor",
    nations: ["Italy", "Sardinia-Piedmont", "Two Sicilies", "Tuscany", "Papal States"],
    choices: [
      {candidates: ["FR", "AU"], rollOff: true},
      {candidates: ["GE"], rollOff: false},
      {candidates: ["UK"], rollOff: false},
    ],
  },
  {
    nation: "Egypt",
    nations: ["Egypt"],
    choices: [
      {candidates: ["UK", "FR"], rollOff: true},
      {candidates: ["OT"], rollOff: false},
      null,
    ],
  },
  {
    nation: "Persia",
    nations: ["Persia"],
    choices: [
      {candidates: ["UK", "RU"], rollOff: true},
      {candidates: ["FR"], rollOff: false},
      {candidates: ["OT"], rollOff: false},
    ],
  },
  {
    nation: "Japan",
    nations: ["Japan"],
    choices: [
      {candidates: ["UK", "FR"], rollOff: true},
      {candidates: ["RU"], rollOff: false},
      null,
    ],
  },
  {
    nation: "Qing China",
    nations: ["Qing China"],
    choices: [
      {candidates: ["UK", "FR"], rollOff: true},
      {candidates: ["RU"], rollOff: false},
      null,
    ],
  },
  {
    nation: "Poland",
    nations: ["Poland"],
    choices: [
      {candidates: ["FR"], rollOff: false},
      {candidates: ["AU", "GE"], rollOff: true},
      null,
    ],
  },
  {
    nation: "Ireland",
    nations: ["Ireland"],
    choices: [
      {candidates: ["FR"], rollOff: false},
      {candidates: ["GE"], rollOff: false},
      null,
    ],
  },
];

/** Rule 12.17.1: "Players can never declare war on the US or the CSA" (a non-player major and a permanent UK/FR ally). */
export const WAR_IMMUNE_NON_PLAYERS: readonly string[] = ["United States", "CSA"];

export const isWarImmuneNonPlayer = (minor: string): boolean => WAR_IMMUNE_NON_PLAYERS.includes(minor);

/** The 13.4.3 table row for a non-player power, or null when it has none. */
export const nonPlayerAllianceRow = (minor: string): NonPlayerAllianceRow | null =>
  NON_PLAYER_ALLIANCE_TABLE.find((row) => row.nations.includes(minor)) ?? null;

/**
 * Rule 13.4.2: the attacker, its alliance members (8.1.2), eliminated powers, truce
 * partners (13.5) and a power already at 4.2.1's five minor allies may not be asked to
 * aid.  The cap is the one printed rule every alliance path obeys; errata 13.4.5
 * lifts it only for Bismarck's unaligned second minor, which never runs an aid search.
 */
export const canAidMinor = (
  G: ImperialElegyState,
  attacker: Power,
  _minor: string,
  power: Power,
): boolean => {
  if (!isPower(power) || power === attacker) return false;
  if (G.powers[power]?.eliminated) return false;
  if (hasTruce(G, attacker, power)) return false;
  if (minorAlliesOf(G, power).length >= MINOR_ALLY_CAP) return false;
  const attackerAlliance = allianceOf(G.powers[attacker].alliance);
  if (attackerAlliance !== null && attackerAlliance === allianceOf(G.powers[power].alliance)) return false;
  return true;
};

export interface SeekingAidSlot {
  /** 1 is the diplomacy-marker step, 2-4 are the table's choice columns. */
  step: number;
  /** True for the printed "player who has a diplomacy marker with it" step. */
  diplomacy: boolean;
  /** Eligible candidates, in printed order (roll-off cells keep printed order). */
  candidates: Power[];
  /** True when this cell's two players must roll off for the first chance. */
  rollOff: boolean;
}

/** Rule 13.4.2 — aid order: the diplomacy-marker holder first, then the table's 1st/2nd/3rd Choices, ineligible players filtered. */
export const seekingAidSlots = (
  G: ImperialElegyState,
  attacker: Power,
  minor: string,
): SeekingAidSlot[] => {
  const slots: SeekingAidSlot[] = [];
  const home = nonPlayerHome(minor, G);
  // A player "has a diplomacy marker with it" when the marker sits on the home or
  // any space the power controls; several holders are asked in seat order.
  const controlId = nonPlayerControlId(minor);
  const holders = new Set<Power>();
  for (const [space, state] of Object.entries(G.spaces)) {
    if (space !== home && state.control !== controlId) continue;
    if (isPower(state.diplomacy)) holders.add(state.diplomacy);
  }
  for (const holder of [...holders].sort((a, b) => POWER_ORDER[a] - POWER_ORDER[b])) {
    if (!canAidMinor(G, attacker, minor, holder)) continue;
    slots.push({step: 1, diplomacy: true, candidates: [holder], rollOff: false});
  }
  const row = nonPlayerAllianceRow(minor);
  if (row === null) return slots;
  row.choices.forEach((choice, index) => {
    if (choice === null) return;
    const candidates = choice.candidates.filter((power) => canAidMinor(G, attacker, minor, power));
    if (candidates.length === 0) return;
    slots.push({step: index + 2, diplomacy: false, candidates, rollOff: choice.rollOff && candidates.length > 1});
  });
  return slots;
};

export interface AidRollOff {
  /** Candidates in first-chance order (highest roll first). */
  order: Power[];
  /** Every die rolled, in the order rolled (public, like 14.3's roll-off). */
  rolls: {power: Power; roll: number}[];
}

/** Rule 13.4.3 `*`: "Both players roll a d6 … reroll ties"; the injected die keeps it deterministic and replay-safe. */
export const rollOffAidOrder = (
  candidates: readonly Power[],
  rollDie: () => number,
): AidRollOff => {
  const rolls: {power: Power; roll: number}[] = [];
  let contenders = [...candidates];
  for (let attempt = 0; attempt < 20 && contenders.length > 1; attempt++) {
    const values = new Map<Power, number>();
    for (const power of contenders) values.set(power, rollDie());
    for (const power of contenders) rolls.push({power, roll: values.get(power) ?? 0});
    const sorted = [...contenders].sort(
      (a, b) => (values.get(b) ?? 0) - (values.get(a) ?? 0) || POWER_ORDER[a] - POWER_ORDER[b],
    );
    const best = values.get(sorted[0]) ?? 0;
    const tied = sorted.filter((power) => values.get(power) === best);
    if (tied.length === 1) {
      return {order: [...tied, ...sorted.filter((power) => !tied.includes(power))], rolls};
    }
    contenders = tied;
  }
  return {order: [...contenders].sort((a, b) => POWER_ORDER[a] - POWER_ORDER[b]), rolls};
};

/** Rule 13.4.2: aiding a non-player immediately allies it to that player, written on its home space. */
export const applyMinorAidAlliance = (
  G: ImperialElegyState,
  minor: string,
  ally: Power,
): SpaceId | null => {
  const home = nonPlayerHome(minor, G);
  if (home === null || !G.spaces[home]) return null;
  // The alliance belongs to the power, so every space it controls carries the new
  // ally marker (a multi-space non-player such as unified Italy).
  const controlId = nonPlayerControlId(minor);
  for (const [space, state] of Object.entries(G.spaces)) {
    if (space !== home && state.control !== controlId) continue;
    state.ally = ally;
    state.diplomacy = null;
  }
  return home;
};

/** Rule 14.3: budget = card CP + industry; 33.3 adds FR's +1 (the GW half is in `greatWarFlow.ts#beginGwTurn`). */
export const warBudgetFor = (G: ImperialElegyState, power: Power, cardCp: number): number =>
  Math.max(0, cardCp) +
  (G.powers[power]?.industry ?? 0) +
  governmentBenefits(G, power).warBudgetBonus;

/** Rule 13.3: conquest raises the WTT by one, then costs that WTT in stability. */
export const conquestDeclarationPenalty = (
  G: ImperialElegyState,
  stabilityDiscount = 0,
): {wttDelta: number; stabilityDelta: number} => {
  const nextWtt = Math.min(5, G.wtt + 1);
  return {
    wttDelta: nextWtt - G.wtt,
    stabilityDelta: -Math.max(0, nextWtt - Math.max(0, stabilityDiscount)),
  };
};

// --- Alliance calls (rules 14.0 / 14.1) ---

export type AllyBlockReason =
  | "no-war"
  | "wrong-step"
  | "not-primary"
  | "not-allied"
  | "already-belligerent"
  | "refused"
  | "no-valid-card"
  | "eliminated"
  | "truce"
  /** Bismarck: a declared war may forbid player joins on both sides; minor allies may still join (`joinWarAsMinor`). */
  | "forbid-join"
  /** 8.4: the alliance the joining neutral would enter already has three players. */
  | "alliance-full";

export interface AllyRefusalPenalty {
  stability: number;
  neutralInfluence: number;
  exemptForTruce: boolean;
}

/** Options for {@link applyAllyRefusal}. */
export interface AllyRefusalOptions {
  /** Rule 14.0 exception: a truce-forced refusal carries no penalty. */
  exemptForTruce?: boolean;
  /** Legacy escape hatch for callers that already charged this loss; 13.4.1's -1 and the 14.0 committed-box -1 are separate. */
  skipStability?: boolean;
}

export interface AllyCallOptions {
  /** Explicit card to play for the ally's war budget. */
  cardId?: CardId;
  /** Powers the would-be ally currently holds a truce with. */
  truceWith?: readonly Power[];
  /** 33.2 Maintaining the Status Quo: a UK primary defender may ask allied and neutral players to join during the alliance step. */
  statusQuo?: boolean;
  /** The box an invited neutral enters when 8.2's direction is undetermined; direct callers get the Triple-Entente-first default. */
  allianceSide?: AllianceSide;
}

export interface AllyCallValidation {
  ok: boolean;
  caller: Power;
  ally: Power;
  side: WarSideName | null;
  cardId: CardId | null;
  budget: number;
  reason?: AllyBlockReason;
  refusal: AllyRefusalPenalty;
  /** True when the join is the 33.2 Status Quo neutral invitation. */
  statusQuo: boolean;
  /** The alliance box side a Status Quo neutral enters; null for a normal call. */
  allianceSide: AllianceSide | null;
}

/** Rule 14.0 refusal penalties, by the refusing player's alliance box. */
export const allyRefusalPenalty = (
  G: ImperialElegyState,
  ally: Power,
  exemptForTruce = false,
): AllyRefusalPenalty => {
  if (exemptForTruce) return {stability: 0, neutralInfluence: 0, exemptForTruce: true};
  const box = G.powers[ally]?.alliance;
  if (box === "teCommitted" || box === "taCommitted") {
    return {stability: -1, neutralInfluence: 10, exemptForTruce: false};
  }
  if (box === "teAligned" || box === "taAligned") {
    return {stability: 0, neutralInfluence: 5, exemptForTruce: false};
  }
  return {stability: 0, neutralInfluence: 0, exemptForTruce: false};
};

export interface AllyRefusalResult extends AllyRefusalPenalty {
  applied: boolean;
  caller: Power | null;
  ally: Power;
  /** Side the ally was asked to join, when known. */
  side: WarSideName | null;
}

/** Rule 14.0 refusal penalties: aligned box +5 neutral influence, committed box -1 stability and +10; truce-forced refusals are exempt. Pure mutation. */
export const applyAllyRefusal = (
  G: ImperialElegyState,
  war: WarState | null,
  caller: Power,
  ally: Power,
  options: AllyRefusalOptions = {},
  ctx?: Ctx,
): AllyRefusalResult => {
  if (!G.powers[ally]) {
    return {applied: false, caller, ally, side: null, stability: 0, neutralInfluence: 0, exemptForTruce: false};
  }
  const side = war ? limitedWarSide(war, caller) : null;
  const penalty = allyRefusalPenalty(G, ally, options.exemptForTruce === true);
  const stability = options.skipStability === true ? 0 : penalty.stability;
  if (stability !== 0) {
    changeStability(G, ally, stability, ctx, {cause: "war"});
  }
  if (penalty.neutralInfluence > 0) {
    G.powers[ally].mpit.neutral += penalty.neutralInfluence;
  }
  log(G, ally, "allyRefusedWar", {
    caller,
    side: side ?? "unknown",
    stability,
    neutralInfluence: penalty.neutralInfluence,
    exemptForTruce: penalty.exemptForTruce,
  });
  return {applied: true, caller, ally, side, ...penalty, stability};
};

/** 13.7/14.0: any hand card except a mandatory event may fund a war budget (responses, combat cards and a legally playable A105 included). */
const warBudgetCard = (G: ImperialElegyState, power: Power, cardId: CardId) => {
  if (!G.powers[power]?.hand.includes(cardId) || !isCardId(cardId)) return null;
  const locked = String(G.powers[power].flags.cannotPlayThisImpulse ?? "").split(",").filter(Boolean);
  if (locked.includes(cardId)) return null;
  const card = cardById(cardId);
  if (card.type === "mandatory") return null;
  return cpPlayability(G, power, cardId).ok ? card : null;
};

/** Cards that may legally be played into a CP war budget, in hand order. */
export const warBudgetCardIds = (G: ImperialElegyState, power: Power): CardId[] => {
  const hand = G.powers[power]?.hand ?? [];
  return hand.filter((cardId) => warBudgetCard(G, power, cardId) !== null);
};

/** First legal budget card, retained for bot and fallback callers. */
export const warBudgetCardId = (G: ImperialElegyState, power: Power): CardId | null =>
  warBudgetCardIds(G, power)[0] ?? null;

export const joinBreaksTruce = (G: ImperialElegyState, war: WarState, power: Power, side: WarSideName): boolean => {
  const enemy = side === "attacker" ? "defender" : "attacker";
  const italy = enemy === "attacker" ? war.attackerMinors.includes("Italy")
    : war.defenderMinors.includes("Italy") || war.minorTarget?.minor === "Italy";
  return sidePowers(war, enemy).some((rival) => hasTruce(G, power, rival)) ||
    (italy && minorTruceRivals(G, power).includes("Italy"));
};

/** Rule 14.0: starting with the attacker, a primary belligerent may call player allies. */
export const allyCallEligibility = (
  G: ImperialElegyState,
  war: WarState | null,
  caller: Power,
  ally: Power,
  options: AllyCallOptions = {},
): AllyCallValidation => {
  const side = war ? limitedWarSide(war, caller) : null;
  const callerIsPrimary = war !== null && (caller === war.attacker || caller === war.defender);
  // Rule 13.5: an ally may not join a war against any power it holds a truce
  // with.  Live callers pass `truceRivals(G, ally)`; direct callers pass one power.
  const opposing = war !== null && side !== null
    ? sidePowers(war, side === "attacker" ? "defender" : "attacker")
    : [];
  const truce = (war !== null && side !== null && joinBreaksTruce(G, war, ally, side)) ||
    opposing.some((power) => options.truceWith?.includes(power) === true);
  const penalty = allyRefusalPenalty(G, ally, truce);
  const block = (reason: AllyBlockReason, cardId: CardId | null = null, budget = 0): AllyCallValidation => ({
    ok: false,
    caller,
    ally,
    side,
    cardId,
    budget,
    reason,
    refusal: penalty,
    statusQuo: false,
    allianceSide: null,
  });

  if (!war) return block("no-war");
  if (war.forbidPlayerJoins === true) return block("forbid-join");
  if (
    G.phase !== "wartime" || war.status !== "alliance" || G.battle || G.gw?.active ||
    (side === "defender" && war.defenderSetupDone === true)
  ) return block("wrong-step");
  if (!callerIsPrimary || side === null) return block("not-primary");
  if (ally === caller) return block("not-allied");
  if (G.powers[ally]?.eliminated) return block("eliminated");
  if (limitedWarSide(war, ally) !== null) return block("already-belligerent");
  if ((war.refusedAllies ?? []).includes(ally)) return block("refused");
  if (truce) return block("truce");

  // 33.2 Maintaining the Status Quo: only the UK, only as primary defender
  // (originally or after Balance of Power), and only during the alliance step.
  const statusQuoEligible =
    options.statusQuo === true && caller === "UK" && war.defender === "UK" && war.status === "alliance";

  const callerAlliance = allianceOf(G.powers[caller].alliance);
  const allyAlliance = allianceOf(G.powers[ally]?.alliance ?? "neutral");
  // Rule 8.2 / 14.2: a Status Quo neutral joins away from the attacker; the
  // both-neutral case lets the defending power choose (offered by the decision).
  let allianceSide: AllianceSide | null = null;
  if (callerAlliance === null || callerAlliance !== allyAlliance) {
    if (!statusQuoEligible || allyAlliance !== null) return block("not-allied");
    const derived = declarationShiftDirection(
      G.powers[war.attacker].alliance,
      G.powers[ally].alliance,
    );
    const preferred =
      derived ??
      options.allianceSide ??
      (canJoinAlliance(G, ally, "te") ? "te" : "ta");
    if (!canJoinAlliance(G, ally, preferred)) return block("alliance-full");
    allianceSide = preferred;
  }

  const cardId = options.cardId ?? warBudgetCardId(G, ally);
  if (cardId === null) return block("no-valid-card");
  const card = warBudgetCard(G, ally, cardId);
  if (card === null) return block("no-valid-card");

  return {
    ok: true,
    caller,
    ally,
    side,
    cardId,
    budget: warBudgetFor(G, ally, card.cp),
    refusal: penalty,
    statusQuo: allianceSide !== null,
    allianceSide,
  };
};

export interface AllyJoinResult extends AllyCallValidation {
  applied: boolean;
}

/** Apply a successful player-ally call (discard the card, add the side/budget). */
export const joinWarAsAlly = (
  G: ImperialElegyState,
  war: WarState | null,
  caller: Power,
  ally: Power,
  options: AllyCallOptions = {},
): AllyJoinResult => {
  const call = allyCallEligibility(G, war, caller, ally, options);
  if (!call.ok || !war || !call.cardId || call.side === null) return {...call, applied: false};

  // 14.0: the joining card is played to the table for a public budget, so the
  // `allyJoinedWar` line names it; the discard adds no second line of its own.
  discardCard(G, ally, call.cardId, "discard", {log: false});
  if (call.side === "attacker") war.attackerAllies.push(ally);
  else {
    war.defenderAllies.push(ally);
    war.defenderBudgetCards = [...(war.defenderBudgetCards ?? []), {power: ally, card: call.cardId}];
  }
  war.budgets[ally] = call.budget;
  log(G, caller, "allyJoinedWar", {ally, card: call.cardId, side: call.side});
  // 33.2 Status Quo / 8.2: the joining neutral takes a legal alliance box on the
  // defender's side; the cap was enforced above.
  if (call.allianceSide !== null) {
    const shift = shiftAlliance(G, ally, call.allianceSide, 1);
    log(G, ally, "allianceShifted", {
      from: shift.from,
      to: shift.to,
      steps: shift.steps,
      statusQuo: true,
      attacker: war.attacker,
    });
  } else if (call.side === "defender" && war.minorTarget !== undefined) {
    // Rule 14.2: "This includes a player ally that just agreed to aid a minor
    // power."  8.4's three-player maximum still applies.
    const shift = allyAidShift(G, war.attacker, ally);
    log(G, ally, "allianceShifted", {
      from: shift.from,
      to: shift.to,
      steps: shift.steps,
      attacker: war.attacker,
      aidMinor: war.minorTarget.minor,
      blocked: shift.blocked,
      fallback: shift.defaultDirection,
    });
  }
  return {...call, applied: true};
};

export type NeutralJoinBlockReason =
  | "no-war"
  | "not-allowed"
  | "not-neutral"
  | "already-belligerent"
  | "eliminated"
  | "truce"
  | "no-valid-card"
  | "alliance-full";

export interface NeutralJoinValidation {
  ok: boolean;
  power: Power;
  side: "defender" | null;
  cardId: CardId | null;
  budget: number;
  reason?: NeutralJoinBlockReason;
  /** The 8.2 alliance box the joiner takes, when the direction is undetermined. */
  allianceSide: AllianceSide | null;
}

/** Aux Armes: when the attacker took two keys or two powers, a neutral may volunteer for the defender, spending an event card and taking 8.2's shift (8.4 cap). */
export const neutralJoinEligibility = (
  G: ImperialElegyState,
  war: WarState | null,
  power: Power,
  options: {cardId?: CardId} = {},
): NeutralJoinValidation => {
  const block = (reason: NeutralJoinBlockReason, cardId: CardId | null = null): NeutralJoinValidation => ({
    ok: false,
    power,
    side: null,
    cardId,
    budget: 0,
    reason,
    allianceSide: null,
  });
  if (war === null) return block("no-war");
  if (war.allowNeutralJoin !== true) return block("not-allowed");
  if (war.defenderSetupDone === true) return block("not-allowed");
  if (G.powers[power]?.eliminated) return block("eliminated");
  if (limitedWarSide(war, power) !== null) return block("already-belligerent");
  if (allianceOf(G.powers[power]?.alliance ?? "neutral") !== null) return block("not-neutral");
  if (joinBreaksTruce(G, war, power, "defender")) return block("truce");
  const cardId = options.cardId ?? warBudgetCardId(G, power);
  if (cardId === null) return block("no-valid-card", cardId);
  const card = warBudgetCard(G, power, cardId);
  if (card === null) return block("no-valid-card", cardId);
  const derived = declarationShiftDirection(G.powers[war.attacker].alliance, G.powers[power].alliance);
  const allianceSide = derived ?? (canJoinAlliance(G, power, "te") ? "te" : "ta");
  if (!canJoinAlliance(G, power, allianceSide)) return block("alliance-full", cardId);
  return {
    ok: true,
    power,
    side: "defender",
    cardId,
    budget: warBudgetFor(G, power, card.cp),
    allianceSide,
  };
};

export interface NeutralJoinResult extends NeutralJoinValidation {
  applied: boolean;
}

/** Apply a voluntary Aux Armes neutral join (discard the card, add the side). */
export const joinWarAsNeutral = (
  G: ImperialElegyState,
  war: WarState | null,
  power: Power,
  options: {cardId?: CardId} = {},
): NeutralJoinResult => {
  const join = neutralJoinEligibility(G, war, power, options);
  if (!join.ok || war === null || join.cardId === null || join.allianceSide === null) {
    return {...join, applied: false};
  }
  // As `joinWarAsAlly`: the volunteer's card funds a public budget and is named
  // by the `allyJoinedWar` line, so the discard is silent.
  discardCard(G, power, join.cardId, "discard", {log: false});
  if (isLoneMinorWar(war) && war.minorTarget !== undefined) {
    // Rules 13.4/13.4.2: the first player to defend an attacked non-player becomes
    // its defending primary, so the volunteer moves the war out of the lone shape.
    war.minorTarget = {minor: war.minorTarget.minor, ally: power};
    war.defender = power;
  } else {
    war.defenderAllies.push(power);
  }
  war.defenderBudgetCards = [...(war.defenderBudgetCards ?? []), {power, card: join.cardId}];
  war.budgets[power] = join.budget;
  const shift = shiftAlliance(G, power, join.allianceSide, 1);
  log(G, power, "allyJoinedWar", {ally: power, card: join.cardId, side: "defender", neutralVolunteer: true});
  log(G, power, "allianceShifted", {
    from: shift.from,
    to: shift.to,
    steps: shift.steps,
    attacker: war.attacker,
    neutralVolunteer: true,
  });
  return {...join, applied: true};
};

export interface MinorJoinResult {
  ok: boolean;
  caller: Power;
  minor: string;
  side: WarSideName | null;
  reason?: "no-war" | "wrong-step" | "truce" | "not-primary" | "unknown-minor" | "not-allied" | "already-belligerent";
  applied: boolean;
}

/** Rule 14.0: minor allies (and unified Italy) join at the primary's discretion, for free. */
export const joinWarAsMinor = (
  G: ImperialElegyState,
  war: WarState | null,
  caller: Power,
  minor: string,
): MinorJoinResult => {
  const side = war ? limitedWarSide(war, caller) : null;
  if (!war) return {ok: false, caller, minor, side, reason: "no-war", applied: false};
  if (
    G.phase !== "wartime" || war.status !== "alliance" || G.pending || G.battle || G.gw?.active ||
    (side === "defender" && war.defenderSetupDone === true)
  ) {
    return {ok: false, caller, minor, side, reason: "wrong-step", applied: false};
  }
  if (side === null || (caller !== war.attacker && caller !== war.defender)) {
    return {ok: false, caller, minor, side, reason: "not-primary", applied: false};
  }
  // 14.0: minor allies and unified Italy join at the primary's discretion; Italy resolves through Rome.
  const isItaly = minor === "Italy";
  if (isItaly && sidePowers(war, side === "attacker" ? "defender" : "attacker")
    .some((enemy) => minorTruceRivals(G, enemy).includes("Italy"))) {
    return {ok: false, caller, minor, side, reason: "truce", applied: false};
  }
  if (isItaly && !isItalyUnified(G)) {
    return {ok: false, caller, minor, side, reason: "unknown-minor", applied: false};
  }
  const home = isItaly ? "rome" : MINOR_POWER_HOMES[minor];
  if (!home) return {ok: false, caller, minor, side, reason: "unknown-minor", applied: false};
  const allied = minorWarAlly(G, minor) === caller;
  if (!allied) return {ok: false, caller, minor, side, reason: "not-allied", applied: false};
  if (war.attackerMinors.includes(minor) || war.defenderMinors.includes(minor)) {
    return {ok: false, caller, minor, side, reason: "already-belligerent", applied: false};
  }
  if (side === "attacker") war.attackerMinors.push(minor);
  else war.defenderMinors.push(minor);
  log(G, caller, "minorJoinedWar", {minor, side});
  return {ok: true, caller, minor, side, applied: true};
};

// --- Initiative (rules 14.3 / 33.1) ---

export interface InitiativeOptions {
  /** Override each belligerent's card CP (defaults to budget minus industry). */
  cardCp?: Partial<Record<Power, number>>;
  /** Bewegungskrieg: Germany wins all initiative ties (rule 33.1). */
  bewegungskrieg?: boolean;
  /** Final tie-break after CP, GE and industry; defaults to seat order. */
  tieBreak?: (a: Power, b: Power) => number;
}

const truceSide = (war: WarState, side: WarSideName): Power[] => [
  ...sidePowers(war, side),
  ...(war.knockedOut ?? []).filter((record) => record.by !== side).map((record) => record.power),
];

/** Rules 13.5 / 16.3: powers `power` holds a truce with in a settled war; no attacking or joining against them. */
/** 16.3: non-player truce rows (Italy), keyed by the name `minorWarInfo` matches; `truceRivals` covers player truces, `truceTurns` drives both. */
export const minorTruceRivals = (G: ImperialElegyState, power: Power): string[] => {
  const rivals = new Set<string>();
  for (const war of G.wars ?? []) {
    if (war === G.war || !(war.truceTurns > 0)) continue;
    const italyOnAttackerSide = war.attackerMinors.includes("Italy") || String(war.attacker) === "IT" || war.italyKnockedOut?.by === "defender";
    const italyOnDefenderSide = war.minorTarget?.minor === "Italy" || war.defenderMinors.includes("Italy") ||
      String(war.defender) === "IT" || war.italyKnockedOut?.by === "attacker";
    if (italyOnAttackerSide && truceSide(war, "defender").includes(power)) rivals.add("Italy");
    if (italyOnDefenderSide && truceSide(war, "attacker").includes(power)) rivals.add("Italy");
  }
  return [...rivals];
};

export const truceRivals = (G: ImperialElegyState, power: Power): Power[] => {
  const rivals = new Set<Power>();
  for (const war of G.wars ?? []) {
    if (war === G.war || !(war.truceTurns > 0)) continue;
    const attackers = truceSide(war, "attacker");
    const defenders = truceSide(war, "defender");
    if (attackers.includes(power)) defenders.forEach((rival) => rivals.add(rival));
    if (defenders.includes(power)) attackers.forEach((rival) => rivals.add(rival));
  }
  // A scenario-printed truce (1880: "1 turn FR Truce") is `persistent["scenarioTruce:A:B"]`, counted down by 20.7.
  for (const other of POWERS) {
    if (other === power) continue;
    if (scenarioTruceTurns(G, power, other) > 0) rivals.add(other);
  }
  rivals.delete(power);
  return [...rivals];
};

/** Remaining turns of a scenario truce between two powers; the printed lists are symmetric, so both key orders are tried. */
export const scenarioTruceTurns = (G: ImperialElegyState, a: Power, b: Power): number => {
  const direct = Number(G.persistent?.[`scenarioTruce:${a}:${b}`] ?? 0);
  if (Number.isFinite(direct) && direct > 0) return direct;
  const reverse = Number(G.persistent?.[`scenarioTruce:${b}:${a}`] ?? 0);
  return Number.isFinite(reverse) && reverse > 0 ? reverse : 0;
};

/** Rule 13.5: whether `a` and `b` hold an active truce with each other. */
export const hasTruce = (G: ImperialElegyState, a: Power, b: Power): boolean =>
  truceRivals(G, a).includes(b);

/** Rule 15.4.2: only players take impulses; a lone non-player defender never moves or attacks but still defends (18.0). */
export const belligerentsOf = (war: WarState): Power[] => {
  const order: PowerOrMinor[] = [war.attacker, war.defender, ...war.attackerAllies, ...war.defenderAllies];
  return [...new Set(order)].filter(isPower);
};

export const sidePowers = (war: WarState, side: WarSideName): Power[] =>
  (side === "attacker" ? [war.attacker, ...war.attackerAllies] : [war.defender, ...war.defenderAllies]).filter(
    isPower,
  );

/** 4.4/4.5 — whether `power` holds the war's maneuver impulse (one impulse wide); a belligerent that passed no longer holds it. */
export const holdsWarImpulse = (
  G: ImperialElegyState,
  power: Power,
  war: WarState | null = G.war,
): boolean => {
  if (war === null) return false;
  if (war.status !== "maneuver") return false;
  // 15.6: "They can no longer act during the maneuver phase" — a knocked-out
  // belligerent is out of the war (the rosters already dropped it).
  if ((war.knockedOut ?? []).some((entry) => entry.power === power)) return false;
  if (G.activePower !== power || !belligerentsOf(war).includes(power)) return false;
  return G.flags.italyImpulse === true ? !war.italyPassed : !war.passed.includes(power);
};

/** 15.0: only further stacks of the current movement can follow a paid action. */
export const warActionCost = (
  G: ImperialElegyState,
  power: Power,
  movement?: "land" | "naval",
): 0 | 1 | null => {
  if (!holdsWarImpulse(G, power) || G.battle !== null || G.pending !== null) return null;
  if (G.powers[power].flags.warCpSpentThisImpulse !== true) return 1;
  const current = G.war?.movement;
  if (!current || !movement) return null;
  return (current.kind === "naval") === (movement === "naval") ? 0 : null;
};

/** 15.0 — every belligerent has passed, the boundary at which a maneuver settles; the panel may offer manual settlement here. */
export const warAllPassed = (war: WarState | null = null): boolean => {
  if (war === null) return false;
  if (italyInvolvedInWar(war) && !isLoneMinorWar(war) && !war.italyPassed) return false;
  const belligerents = belligerentsOf(war);
  return belligerents.length > 0 && belligerents.every((power) => war.passed.includes(power));
};

/** 15.0: "Players can only pass if their war budget is ≤ 2."  Ending a paid action hands over the impulse even with more than 2 CP left; a power that has not acted keeps its duty to act at budget > 2, whether it holds land or only naval units. */
export const warPassBudgetBlocked = (G: ImperialElegyState, power: Power): boolean =>
  G.powers[power].flags.warCpSpentThisImpulse !== true && G.flags.italyImpulse !== true &&
  (G.war?.budgets[power] ?? 0) > 2;

/** 15.0 — only the holder may end its impulse during the maneuver; after a 15.5 surrender any belligerent may settle. */
export const canPassWarImpulse = (
  G: ImperialElegyState,
  power: Power,
  war: WarState | null = G.war,
): boolean => {
  if (war === null) return false;
  if (war.status === "victory") return belligerentsOf(war).includes(power);
  return holdsWarImpulse(G, power, war) && !warPassBudgetBlocked(G, power);
};

/** The powers a declaration named, primary first (then a double declaration's second player and non-player powers); 13.4 maps a minor to its ally. */
export const warDeclaredDefenders = (war: WarState | null): PowerOrMinor[] => {
  if (war === null) return [];
  const out: PowerOrMinor[] = [];
  if (isLoneMinorWar(war)) {
    const lone = loneMinorDefender(war);
    if (lone !== null) out.push(nonPlayerControlId(lone));
  } else if (isPower(war.defender)) {
    out.push(war.defender);
  }
  for (const power of war.coDefenders ?? []) if (isPower(power)) out.push(power);
  for (const minor of war.coDefenderMinors ?? []) out.push(nonPlayerControlId(minor));
  return [...new Set(out)];
};

/** 15.2.3 Deploy Reserves: half industry rounded up, min 1, max 3; A063 adds one extra, still capped at 3. */
export const deployReserveLimit = (
  G: ImperialElegyState,
  power: Power | "IT",
  war: WarState | null = G.war,
): number => {
  // 22.4: Italy is treated as though it has 1 industry for deploy reserves.
  const industry = power === "IT" ? ITALY_WARTIME_INDUSTRY : (G.powers[power]?.industry ?? 0);
  const base = Math.min(3, Math.max(1, Math.ceil(industry / 2)));
  const rapid = Boolean(
    power !== "IT" &&
    war &&
    war.status === "maneuver" &&
    !G.gw?.active &&
    G.powers[power]?.flags.rapidMobilization === true,
  );
  return rapid ? Math.min(3, base + 1) : base;
};

export interface DeployReservePlan {
  /** Box residents the move may place, in box order (`deployableReserveIds`). */
  available: string[];
  /** Land-army room left in the target space. */
  room: number;
  /** The requested allowance this plan was built for. */
  limit: number;
  /** The exact slice a deploy auto-places: box order, clamped by limit and room. */
  chosen: string[];
}

/**
 * 15.2.3 / 27.5: the counters an automatic deploy will place.  `moves.deployReserves`
 * and the Great War `deploy` maneuver both take their slice from here, and the UI
 * hints read the same plan so they cannot name a different batch than the move.
 */
export const planDeployReserves = (
  G: ImperialElegyState,
  power: Power,
  space: SpaceId,
  limit: number = deployReserveLimit(G, power),
): DeployReservePlan => {
  const available = deployableReserveIds(G, power);
  const room = Math.max(
    0,
    landStackingLimit(space) - landUnitsIn(G, space).filter((unit) => isArmyKind(unit.kind)).length,
  );
  const taking = Math.max(0, Math.min(Math.floor(limit), available.length, room));
  return {available, room, limit, chosen: available.slice(0, taking)};
};

/** A063: one free deploy reserves action in the belligerent's first maneuver impulse (`rapidFreeDeployUsed`), before it first passes. */
export const rapidMobilizationFreeDeploy = (
  G: ImperialElegyState,
  power: Power,
  war: WarState | null = G.war,
): boolean => {
  const p = G.powers[power];
  if (!p || !war) return false;
  if (war.status !== "maneuver" || G.gw?.active) return false;
  if (p.flags.rapidMobilization !== true) return false;
  if (p.flags.rapidFreeDeployUsed === true) return false;
  return !war.passed.includes(power);
};

/** Card CP inferred from the war budget (budget = card CP + industry). */
export const warCardCp = (G: ImperialElegyState, war: WarState, power: Power): number =>
  Math.max(
    0,
    (war.budgets[power] ?? 0) -
      (G.powers[power]?.industry ?? 0) -
      governmentBenefits(G, power).warBudgetBonus,
  );

/** Rule 14.3 order: higher CP card, GE wins ties, higher industry, then the supplied roll-off (seat order when no `tieBreak`); `startWarManeuver` passes `initiativeRollOff`. */
/** Rule 14.3's final tie-break: "players roll off"; rolls are lazy and memoised, ties reroll, seat order after `maxRolls`. */
export const initiativeRollOff = (
  rollDie: () => number,
  maxRolls = 20,
): ((a: Power, b: Power) => number) => {
  const rolls = new Map<Power, number[]>();
  const rollAt = (power: Power, index: number): number => {
    const seq = rolls.get(power) ?? [];
    while (seq.length <= index) seq.push(rollDie());
    rolls.set(power, seq);
    return seq[index];
  };
  return (a, b) => {
    if (a === b) return 0;
    for (let i = 0; i < maxRolls; i += 1) {
      const diff = rollAt(b, i) - rollAt(a, i);
      if (diff !== 0) return diff;
    }
    return POWER_ORDER[a] - POWER_ORDER[b];
  };
};

export const initiativeOrder = (
  G: ImperialElegyState,
  war: WarState,
  options: InitiativeOptions = {},
): Power[] => {
  const useBewegungskrieg = options.bewegungskrieg ?? true;
  const fallback = options.tieBreak ?? ((a, b) => POWER_ORDER[a] - POWER_ORDER[b]);
  const cp = (power: Power): number => options.cardCp?.[power] ?? warCardCp(G, war, power);
  const industry = (power: Power): number => G.powers[power]?.industry ?? 0;

  return [...belligerentsOf(war)].sort((a, b) => {
    const cpDiff = cp(b) - cp(a);
    if (cpDiff !== 0) return cpDiff;
    if (useBewegungskrieg && (a === "GE" || b === "GE") && a !== b) return a === "GE" ? -1 : 1;
    const industryDiff = industry(b) - industry(a);
    if (industryDiff !== 0) return industryDiff;
    return fallback(a, b);
  });
};

// --- Victory classification (rules 15.5 / 16.1) ---

export type PrimaryVictoryKind = "major" | "normal" | "defensive" | "negotiated" | "whitePeace";
export type WarVictoryKind = PrimaryVictoryKind | "allyKnockout";

export interface AllyKnockout {
  power: Power;
  by: WarSideName;
  /** Primary belligerent on the occupying side. */
  occupier: Power;
  /** Rule 16.1.6: the power that took the capital (possibly an ally); it chooses the losing side's treaty option. */
  captor: Power;
  capital: SpaceId;
  treatyOptions: 1;
}

/** Rule 15.6: Italy is not a seat, so not an `AllyKnockout`; the captor keeps 16.1.6's `treatyOption` with `target: "Italy"`. */
export interface ItalyKnockout {
  power: "Italy";
  by: WarSideName;
  /** Primary belligerent on the occupying side. */
  occupier: Power;
  /** Power that actually occupied Rome (16.1.6 chooser for its own side). */
  captor: Power;
  capital: SpaceId;
  treatyOptions: 1;
}

export interface VictoryClassification {
  /** Primary outcome, plus `allyKnockout` when that is the only result. */
  kind: WarVictoryKind;
  /** The underlying primary outcome (white peace when only an ally fell). */
  primary: PrimaryVictoryKind;
  victor: WarSideName | null;
  /** Rule 16.1.6: a both-sides-knockout white peace has no printed order; the settlement negotiates and records it here (absent = initiative fallback). */
  firstSide?: WarSideName;
  winner: Power | null;
  loser: Power | null;
  /** Treaty options from the primary outcome. */
  treatyOptions: number;
  /** Rule 16.1.6: the winner's extra options, each only against an ally of the loser it knocked out. */
  allyKnockoutTreatyOptions: number;
  /** The winner's total picks (primary outcome + its ally-knockout options). */
  totalTreatyOptions: number;
  /** Rule 16.1.6: the loser's option, chosen after the winner, one per ally it knocked out. */
  loserTreatyOptions: number;
  /** Stability hooks (major victory only). */
  stability: {winner: number; loser: number};
  truceTurns: 1 | 2;
  allyKnockouts: AllyKnockout[];
  /** Rule 15.6: a knocked-out unified Italy, apart from `allyKnockouts` (not a seat); the captor still owes 16.1.6's option. */
  italyKnockout?: ItalyKnockout | null;
  notes: string[];
}

export interface VictoryOptions {
  /** Explicit negotiated peace (16.1.4): the side conceding one option; the other side wins. */
  negotiatedPeace?: WarSideName | null;
  /** Explicit white-peace agreement (rule 16.1.5). */
  whitePeace?: boolean;
  /** Spaces the attacker controlled at the start of the war (defensive victory). */
  attackerControlledAtStart?: readonly SpaceId[];
  /** True when the defender has the attacker blockaded (16.1.3). */
  defenderBlockading?: boolean;
}

/** Printed nationality of a space, for the 13.2.1 Italian-unification test. */
const printedNationalitiesOf = (space: SpaceId): readonly string[] => {
  const printed = SPACES[space]?.nationalities;
  if (printed && printed.length > 0) return printed;
  return DEFAULT_SPACE_NATIONALITIES[space] ?? [];
};

/**
 * Rule 13.2.1: an Italian war of unification is declared by a player holding a
 * diplomacy/ally marker with Sardinia-Piedmont or the Two Sicilies, and the
 * declaration names the state that receives the conquered land.  A
 * unification-aim war without that beneficiary is a 33.4 AU citizenship war
 * (or a GE unification war), not 13.2.1 — 22.1.2's clarification excludes the
 * AU's Incorporate wars from the Italian marker for exactly that reason.
 */
export const isItalianUnificationWar = (war: WarState): boolean =>
  war.warAim === "unification" &&
  war.italianBeneficiary !== undefined &&
  war.objectives.some((space) => printedNationalitiesOf(space).includes("Italians"));

export const warRequiresMandatoryCession = (war: WarState): boolean =>
  war.warAim === "liberation" || isItalianUnificationWar(war);

/** Rule 16.2.1: whether a victorious attacker still owes the mandatory cession (never on a defensive/white-peace result). */
export const mandatoryCessionPending = (
  war: WarState,
  victory: VictoryClassification,
  choices: readonly TreatyChoice[] = [],
): boolean =>
  victory.victor === "attacker" &&
  warRequiresMandatoryCession(war) &&
  !war.treaties.includes("territorialCession") &&
  !choices.some(
    (choice) =>
      choice.option === "territorialCession" &&
      (choice.target === undefined || choice.target === victory.loser),
  );

/** Rule 16.1.6: the side answering first — the victor, else a negotiated `firstSide`, else the initiative order (14.1/14.3). */
export const firstTreatySide = (victory: VictoryClassification): WarSideName | null =>
  victory.victor ?? victory.firstSide ?? (victory.kind === "allyKnockout" ? "attacker" : null);

/** Rule 16.1.6: a both-sides-knockout white peace needs the order chosen; one-sided knockouts need none. */
export const needsWhitePeaceOrderChoice = (victory: VictoryClassification): boolean => {
  if (victory.victor !== null || victory.primary !== "whitePeace" || victory.kind !== "allyKnockout") {
    return false;
  }
  const sides = new Set<WarSideName>([
    ...victory.allyKnockouts.map((knockout) => knockout.by),
    ...(victory.italyKnockout ? [victory.italyKnockout.by] : []),
  ]);
  return sides.has("attacker") && sides.has("defender");
};

/**
 * 15.3/16.1: does `side` hold `space` right now — by occupation, control, or a
 * minor's controlling ally?  The bot's wartime priorities read the same answer
 * the victory classification will, so the two cannot disagree.
 */
export const spaceHeldBySide = (G: ImperialElegyState, war: WarState, space: SpaceId, side: WarSideName): boolean => {
  const state = G.spaces[space];
  if (!state) return false;
  // 21.2: "In a war of liberation … rebel units are considered to occupy spaces
  // for the attacker if that space solely contains rebel units."
  if (side === "attacker" && war.warAim === "liberation" && war.objectives.includes(space)) {
    const land = landUnitsIn(G, space);
    if (land.length > 0 && land.every((unit) => String(unit.owner).startsWith("REBEL:"))) return true;
  }
  const powers = sidePowers(war, side);
  if (isPower(state.occupiedBy) && powers.includes(state.occupiedBy)) return true;
  if (isPower(state.control) && powers.includes(state.control)) return true;
  if (state.control !== null && state.control !== undefined && !isPower(state.control)) {
    return powers.some((power) => state.ally === power);
  }
  return false;
};

const capitalHeldBySide = (G: ImperialElegyState, war: WarState, power: Power, side: WarSideName): boolean =>
  // 15.5/16.1.1/33.5: the capital is live, so a post-Ankara OT war uses Ankara.
  spaceHeldBySide(G, war, capitalOf(G, power), side);

/** Rule 16.1.6: the power holding the occupied capital (possibly an ally), falling back to the side primary for old states. */
const knockoutCaptorOf = (
  G: ImperialElegyState,
  war: WarState,
  by: WarSideName,
  capital: SpaceId,
): Power => {
  const primary = by === "attacker" ? war.attacker : war.defender;
  const state = G.spaces[capital];
  if (!state) return primary;
  const side = sidePowers(war, by);
  for (const holder of [state.occupiedBy, state.control]) {
    if (isPower(holder) && side.includes(holder)) return holder;
  }
  return primary;
};

/** 15.6: record one knocked-out ally, idempotently; `captor` (16.1.6) defaults to the live board's occupier. */
const recordWarKnockout = (
  G: ImperialElegyState,
  war: WarState,
  power: Power,
  by: WarSideName,
  capital: SpaceId,
  captor?: Power,
): AllyKnockout | null => {
  const list = war.knockedOut ?? (war.knockedOut = []);
  if (list.some((entry) => entry.power === power)) return null;
  // Rule 15.6 knockouts are player-vs-player events; a lone non-player
  // defender never occupies a capital, so it can never be the occupier.
  if (by === "defender" && !isPower(war.defender)) return null;
  const occupier = by === "attacker" ? war.attacker : war.defender;
  const bySide = sidePowers(war, by);
  const actual = captor !== undefined && bySide.includes(captor) ? captor : knockoutCaptorOf(G, war, by, capital);
  const record: WarKnockoutRecord = {power, by, occupier, captor: actual, capital, turn: G.turn};
  log(G, occupier, "warAllyKnockout", {power, by, capital, captor: actual});
  // 15.6: "When a player ally (or Italy) is knocked out, displace any allied units
  // in their territory."  Recorded once, so the displacement runs once.
  displaceAlliedUnitsInTerritory(G, power);
  list.push(record);
  // 15.6: a knocked-out player is out of the war; the rosters drop it while `knockoutsFor` keeps the 16.1.6 record.
  war.attackerAllies = war.attackerAllies.filter((ally) => ally !== power);
  war.defenderAllies = war.defenderAllies.filter((ally) => ally !== power);
  displaceKnockedOutArmies(G, record);
  return {power, by, occupier, captor: actual, capital, treatyOptions: 1};
};

/** 15.6: displace once to a home space, or to the captor's choice when none is available. */
export const displaceKnockedOutArmies = (G: ImperialElegyState, record: WarKnockoutRecord, choice?: SpaceId): void => {
  const {power, captor = record.occupier} = record;
  const homes = Object.values(SPACES)
    .filter((def) => isHomeSpace(G, def.id, power) && G.spaces[def.id]?.control === power && !G.spaces[def.id].occupiedBy)
    .map((def) => def.id)
    .sort();
  const target = choice ?? homes.find((id) => G.spaces[id].units.length === 0) ?? homes[0];
  const armies = Object.values(G.units).filter(
    (unit) => unit.owner === power && unit.naval !== true && unit.space !== null && unit.space !== undefined,
  );
  delete record.needsDisplacement;
  if (armies.length === 0) return;
  if (target === undefined) {
    record.needsDisplacement = true;
    log(G, captor, "warKnockoutDisplacementBlocked", {power, homes: homes.join(",")});
    return;
  }
  for (const unit of armies) {
    const from = unit.space as SpaceId;
    if (G.spaces[from]) G.spaces[from].units = G.spaces[from].units.filter((id) => id !== unit.id);
    G.spaces[target].units.push(unit.id);
    unit.space = target;
  }
  log(G, captor, "warKnockoutDisplacement", {power, to: target, count: armies.length});
};

/** 15.6: taking the capital of a non-primary immediately knocks it out; called from `applyGwKeyCapture` and the amphibious path, so a recapture cannot undo 16.1.6.  Only `*Allies` can fall this way. */
export const recordWarKnockoutCapture = (
  G: ImperialElegyState,
  space: SpaceId,
  captor: Power,
): AllyKnockout | null => {
  const war = G.war;
  if (!war || G.gw?.active || !isPower(captor)) return null;
  const onAttacker = war.attacker === captor || war.attackerAllies.includes(captor);
  const onDefender = war.defender === captor || war.defenderAllies.includes(captor);
  if (onAttacker === onDefender) return null;
  const by: WarSideName = onAttacker ? "attacker" : "defender";
  // 15.6: Rome is Italy's capital, and Italy is a non-player major rather than a
  // player ally, so this is a separate record from `AllyKnockout`.
  if (space === "rome") recordItalyKnockout(G, war, by, captor);
  const victims = by === "attacker" ? war.defenderAllies : war.attackerAllies;
  const power = victims.find((ally) => capitalOf(G, ally) === space);
  if (power === undefined) return null;
  return recordWarKnockout(G, war, power, by, capitalOf(G, power), captor);
};

/** 15.6 safety net: record every player ally whose capital the enemy holds before settlement; returns the new records. */
export const recordWarKnockouts = (G: ImperialElegyState): AllyKnockout[] => {
  const war = G.war;
  if (!war || G.gw?.active) return [];
  const out: AllyKnockout[] = [];
  // 15.6 safety net for Rome: a capture path without the hook still records it.
  if (italyInvolvedInWar(war) && war.italyKnockedOut === undefined) {
    if (spaceHeldBySide(G, war, "rome", "attacker") && war.defenderMinors.includes("Italy")) {
      const captor = knockoutCaptorOf(G, war, "attacker", "rome");
      recordItalyKnockout(G, war, "attacker", captor);
    } else if (spaceHeldBySide(G, war, "rome", "defender") && war.attackerMinors.includes("Italy")) {
      const captor = knockoutCaptorOf(G, war, "defender", "rome");
      recordItalyKnockout(G, war, "defender", captor);
    }
  }
  for (const power of [...war.attackerAllies].sort((a, b) => POWER_ORDER[a] - POWER_ORDER[b])) {
    if (!capitalHeldBySide(G, war, power, "defender")) continue;
    const recorded = recordWarKnockout(G, war, power, "defender", capitalOf(G, power));
    if (recorded) out.push(recorded);
  }
  // Rule 15.4.2: a lone non-player defender has no player allies to knock out.
  if (isPower(war.defender)) {
    for (const power of [...war.defenderAllies].sort((a, b) => POWER_ORDER[a] - POWER_ORDER[b])) {
      if (!capitalHeldBySide(G, war, power, "attacker")) continue;
      const recorded = recordWarKnockout(G, war, power, "attacker", capitalOf(G, power));
      if (recorded) out.push(recorded);
    }
  }
  return out;
};

/** 15.6 / 16.1.6: every knocked-out player ally, record first, live capital check as fallback for old saves. */
const knockoutsFor = (G: ImperialElegyState, war: WarState): AllyKnockout[] => {
  const recorded = (power: Power): WarKnockoutRecord | undefined =>
    (war.knockedOut ?? []).find((entry) => entry.power === power);
  /** Use the recorded captor, else recover it from the live board (old saves); the record is trusted because rosters drop knocked-out powers. */
  const captorOf = (record: WarKnockoutRecord, capital: SpaceId): Power => {
    if (record.captor !== undefined) return record.captor;
    return knockoutCaptorOf(G, war, record.by, capital);
  };
  const out: AllyKnockout[] = [];
  for (const power of [...war.attackerAllies].sort((a, b) => POWER_ORDER[a] - POWER_ORDER[b])) {
    const record = recorded(power);
    if (record) {
      out.push({
        power,
        by: record.by,
        occupier: record.occupier,
        captor: captorOf(record, record.capital),
        capital: record.capital,
        treatyOptions: 1,
      });
    } else if (capitalHeldBySide(G, war, power, "defender")) {
      const capital = capitalOf(G, power);
      out.push({
        power,
        by: "defender",
        occupier: war.defender,
        captor: knockoutCaptorOf(G, war, "defender", capital),
        capital,
        treatyOptions: 1,
      });
    }
  }
  // Rule 15.4.2: a lone non-player defender has no player allies to knock out.
  const defenderAllies = isPower(war.defender)
    ? [...war.defenderAllies].sort((a, b) => POWER_ORDER[a] - POWER_ORDER[b])
    : [];
  for (const power of defenderAllies) {
    const record = recorded(power);
    if (record) {
      out.push({
        power,
        by: record.by,
        occupier: record.occupier,
        captor: captorOf(record, record.capital),
        capital: record.capital,
        treatyOptions: 1,
      });
    } else if (capitalHeldBySide(G, war, power, "attacker")) {
      const capital = capitalOf(G, power);
      out.push({
        power,
        by: "attacker",
        occupier: war.attacker,
        captor: knockoutCaptorOf(G, war, "attacker", capital),
        capital,
        treatyOptions: 1,
      });
    }
  }
  // A recorded knockout whose ally no longer appears on a side roster still
  // counts ("Regardless of the war's outcome, an ally knockout still occurs").
  for (const record of war.knockedOut ?? []) {
    if (out.some((entry) => entry.power === record.power)) continue;
    out.push({
      power: record.power,
      by: record.by,
      occupier: record.occupier,
      captor: captorOf(record, record.capital),
      capital: record.capital,
      treatyOptions: 1,
    });
  }
  return out;
};

/** Classify a war: agreements first, then a fallen capital/surrender (major), all objectives (normal), defensive conditions, else white peace; knockouts are reported separately and win a white peace. */
/** Rule 15.5: the maneuver ends when a primary's capital falls [16.1.1]; a lone non-player defender has no capital. */
export const warCapitalFallen = (G: ImperialElegyState, war: WarState): boolean => {
  if (capitalHeldBySide(G, war, war.attacker, "defender")) return true;
  return !isLoneMinorWar(war) && capitalHeldBySide(G, war, war.defender, "attacker");
};

export const classifyVictory = (
  G: ImperialElegyState,
  war: WarState,
  options: VictoryOptions = {},
): VictoryClassification => {
  const knockouts = knockoutsFor(G, war);
  const italyKnockout = italyKnockoutFor(war);
  const notes: string[] = [];
  let primary: PrimaryVictoryKind;
  let victor: WarSideName | null = null;

  if (options.whitePeace) {
    primary = "whitePeace";
    notes.push("whitePeace:agreement");
  } else if (options.negotiatedPeace) {
    const conceding = options.negotiatedPeace;
    victor = conceding === "attacker" ? "defender" : "attacker";
    primary = "negotiated";
    notes.push(`negotiated:${conceding}Concedes`);
  } else {
    // Rule 15.4.2 / 16.1.1: a lone non-player defender has no capital and "major
    // victories cannot be achieved against non-player powers".
    const loneDefender = isLoneMinorWar(war);
    const attackerCapital = capitalHeldBySide(G, war, war.attacker, "defender");
    const defenderCapital = !loneDefender && capitalHeldBySide(G, war, war.defender, "attacker");
    const surrendered = war.victor;
    if (defenderCapital || surrendered === "attacker") {
      primary = "major";
      victor = "attacker";
      notes.push(defenderCapital ? "major:defenderCapital" : "major:defenderSurrendered");
    } else if (attackerCapital || surrendered === "defender") {
      if (loneDefender) {
        // 13.6: a lone minor "will never surrender", so this is the attacker conceding; it ends defensive with no terms (16.1).
        primary = "defensive";
        victor = "defender";
        notes.push(attackerCapital ? "defensive:attackerCapital" : "loneDefender:attackerSurrendered");
      } else {
        primary = "major";
        victor = "defender";
        notes.push(attackerCapital ? "major:attackerCapital" : "major:attackerSurrendered");
      }
    } else {
      const objectivesHeld =
        war.objectives.length > 0 &&
        war.objectives.every((space) => spaceHeldBySide(G, war, space, "attacker"));
      if (objectivesHeld) {
        primary = "normal";
        victor = "attacker";
        notes.push("normal:allObjectives");
      } else {
        const attackerStart = options.attackerControlledAtStart ?? [];
        const defenderHoldsStart = attackerStart.some((space) => {
          const state = G.spaces[space];
          if (!state) return false;
          const defenders = sidePowers(war, "defender");
          return defenders.some((power) => state.control === power || state.occupiedBy === power);
        });
        if (defenderHoldsStart || options.defenderBlockading) {
          primary = "defensive";
          victor = "defender";
          notes.push(defenderHoldsStart ? "defensive:attackerSpaceHeld" : "defensive:blockade");
        } else {
          primary = "whitePeace";
          notes.push("whitePeace:noConditionMet");
        }
      }
    }
  }

  const winner = victor === null ? null : victor === "attacker" ? war.attacker : war.defender;
  const loser = victor === null ? null : victor === "attacker" ? war.defender : war.attacker;
  const stability = primary === "major" ? {winner: 1, loser: -1} : {winner: 0, loser: 0};
  // Rule 16.1: the victor imposes options; a winning non-player defender imposes nothing (16.1.1).
  const victorCanImpose = victor === "attacker" || (victor === "defender" && isPower(war.defender));
  const baseTreatyOptions =
    primary === "major" ? 2 : primary === "normal" || primary === "defensive" || primary === "negotiated" ? 1 : 0;
  const treatyOptions = victorCanImpose ? baseTreatyOptions : 0;
  const kind: WarVictoryKind =
    primary === "whitePeace" && (knockouts.length > 0 || italyKnockout !== null) ? "allyKnockout" : primary;

  // Rule 16.1.6: "Regardless of the war's outcome, an ally knockout still occurs"; one-sided knockout names a practical victor while `primary` stays whitePeace.
  let classifiedVictor = victor;
  let classifiedWinner = winner;
  let classifiedLoser = loser;
  if (kind === "allyKnockout") {
    for (const knockout of knockouts) notes.push(`allyKnockout:${knockout.power}:${knockout.by}`);
    if (italyKnockout !== null) notes.push(`allyKnockout:Italy:${italyKnockout.by}`);
    const knockoutSides = new Set<WarSideName>([
      ...knockouts.map((knockout) => knockout.by),
      ...(italyKnockout === null ? [] : [italyKnockout.by]),
    ]);
    if (victor === null && knockoutSides.size === 1) {
      const only = [...knockoutSides][0];
      classifiedVictor = only;
      classifiedWinner = only === "attacker" ? war.attacker : war.defender;
      // The knocked-out ally is the only target; Italy keeps `loser` null and is found via `italyKnockout`.
      classifiedLoser = knockouts.length === 1 ? knockouts[0].power : null;
    } else if (victor === null) {
      // Both sides knocked out an ally: no winner, both impose options; the initiative order's first primary is the fallback.
      notes.push("allyKnockout:bothSides:initiativeFirst");
    }
  }
  // Rule 16.1.6: each side's knockout options belong to the side that knocked out.
  // The first side's picks come first, then the second side's against its allies.
  const firstSide = classifiedVictor ?? (kind === "allyKnockout" ? "attacker" : null);
  const secondSide = firstSide === null ? null : firstSide === "attacker" ? "defender" : "attacker";
  const italyFirst = italyKnockout !== null && italyKnockout.by === firstSide ? 1 : 0;
  const italySecond = italyKnockout !== null && italyKnockout.by === secondSide ? 1 : 0;
  const allyKnockoutTreatyOptions =
    firstSide === null ? 0 : knockouts.filter((knockout) => knockout.by === firstSide).length + italyFirst;
  const loserTreatyOptions =
    secondSide === null ? 0 : knockouts.filter((knockout) => knockout.by === secondSide).length + italySecond;

  return {
    kind,
    primary,
    victor: classifiedVictor,
    winner: classifiedWinner,
    loser: classifiedLoser,
    treatyOptions,
    allyKnockoutTreatyOptions,
    totalTreatyOptions: treatyOptions + allyKnockoutTreatyOptions,
    loserTreatyOptions,
    stability,
    truceTurns: primary === "whitePeace" ? 1 : 2,
    allyKnockouts: knockouts,
    italyKnockout,
    notes,
  };
};

/** 13.6 / 15.5: primary surrender at a war impulse boundary, never mid-battle.
 * The original defender can also concede immediately after hearing the aim. */
export const canSurrender = (G: ImperialElegyState, power: Power): boolean => {
  const war = G.war;
  if (!war || G.phase !== "wartime" || G.gw?.active || G.pending !== null || G.battle !== null) return false;
  if (G.powers[power].eliminated || war.victor !== null) return false;
  if (power !== war.attacker && power !== war.defender) return false;
  if (war.status !== "maneuver" && war.defenderSetupDone === true) return false;
  return war.status === "maneuver" ||
    (power === war.defender && (war.status === "warAim" || war.status === "alliance"));
};

export interface OutcomeApplication {
  applied: boolean;
  kind: WarVictoryKind;
  victor: WarSideName | null;
  truceTurns: number;
  stability: {power: Power; delta: number}[];
  /** Actual harsh terms imposed (8.3), not the entitlement to choose two. */
  harshTerms: boolean;
}

/** Apply the primary outcome: war.victor, truce length and major-victory stability. */
export const applyVictoryOutcome = (
  G: ImperialElegyState,
  war: WarState,
  victory: VictoryClassification,
  ctx?: Ctx,
): OutcomeApplication => {
  war.victor = victory.victor;
  war.victoryPrimary = victory.primary;
  war.truceTurns = victory.truceTurns;
  war.status = "victory";

  const stability: {power: Power; delta: number}[] = [];
  if (
    victory.primary === "major" &&
    victory.winner !== null &&
    victory.loser !== null &&
    isPower(victory.winner) &&
    isPower(victory.loser)
  ) {
    changeStability(G, victory.winner, victory.stability.winner, ctx);
    changeStability(G, victory.loser, victory.stability.loser, ctx);
    stability.push({power: victory.winner, delta: victory.stability.winner});
    stability.push({power: victory.loser, delta: victory.stability.loser});
  }

  // Aux Armes, Russo-Turkish Wars and Jihad: +1 stability on a win, to the declaring side; a white peace is not a win, and it stacks on 16.1.
  const declarationCard = isCardId(war.declarationCard) ? war.declarationCard : null;
  if (
    declarationCard !== null &&
    warDeclarationGrantsWinStability(declarationCard) &&
    victory.victor === "attacker" &&
    victory.primary !== "whitePeace"
  ) {
    changeStability(G, war.attacker, 1, ctx);
    stability.push({power: war.attacker, delta: 1});
    log(G, war.attacker, "warWinStability", {card: declarationCard});
  }

  log(G, victory.winner !== null && isPower(victory.winner) ? victory.winner : undefined, "warVictory", {
    kind: victory.kind,
    primary: victory.primary,
    victor: victory.victor ?? "whitePeace",
    treaties: victory.totalTreatyOptions + victory.loserTreatyOptions,
  });

  return {
    applied: true,
    kind: victory.kind,
    victor: victory.victor,
    truceTurns: victory.truceTurns,
    stability,
    harshTerms: war.harshTermsApplied === true,
  };
};

// --- Treaty options (rule 16.2) ---

export type TreatyOption =
  | "territorialCession"
  | "realignment"
  | "warReparations"
  | "righteousDefense"
  | "colonialCession";

export interface TreatyChoice {
  option: TreatyOption;
  /** Territorial cession targets; defaults to the war objectives. */
  spaces?: SpaceId[];
  /** Minor power for a realignment. */
  minor?: string;
  /** Space for righteous defense or a colonial cession. */
  space?: SpaceId;
  /** Victorious ally receiving the concession, defaulting to the winner; 16.2 also allows an independent minor power. */
  beneficiary?: PowerOrMinor;
  /** Treaty target when imposing an ally-knockout option. */
  target?: PowerOrMinor;
  /** v1.1 16.2.4. Omitted in older saves: infer home return, otherwise take. */
  righteousMode?: "take" | "returnHome" | "liberate";
  /** The printed minority flag selected for the liberation option. */
  nationality?: string;
}

/** 8.3 / 16.2: two distinct imposed options against the losing PRIMARY are harsh terms (ally knockouts and unused entitlement do not count).  Both directions resolve from the originals; both-neutral primaries roll independently (8.2: 1–3 TE, 4–6 TA).  No 8.4 exception. */
export const applyHarshTerms = (
  G: ImperialElegyState,
  war: WarState,
  applied: readonly TreatyChoice[],
  ctx?: Ctx,
): boolean => {
  if (war.harshTermsApplied) return true;
  if (G.war !== war || war.status === "done" || war.victor === null ||
      !isPower(war.attacker) || !isPower(war.defender)) return false;
  const loser = war.victor === "attacker" ? war.defender : war.attacker;
  const primaryOptions = new Set(applied
    .filter((choice) => (choice.target ?? loser) === loser && war.treaties.includes(choice.option))
    .map((choice) => choice.option));
  if (primaryOptions.size < 2) return false;

  const attackerBox = G.powers[war.attacker].alliance;
  const defenderBox = G.powers[war.defender].alliance;
  const bothNeutral = attackerBox === "neutral" && defenderBox === "neutral";
  const shifts = [
    {power: war.attacker, opponent: war.defender, direction: declarationShiftDirection(defenderBox, attackerBox)},
    {power: war.defender, opponent: war.attacker, direction: declarationShiftDirection(attackerBox, defenderBox)},
  ].map((entry) => {
    // Live settlements supply ctx; context-free rule helpers use the same
    // deterministic first-face fallback as the other optional-ctx rules.
    const roll = bothNeutral ? (ctx ? die(ctx, 6) : 1) : null;
    const direction = roll === null ? entry.direction : roll <= 3 ? "te" as const : "ta" as const;
    return {...entry, roll, direction};
  });
  // Mark even a capped/track-end no-op, so resuming settlement never rerolls.
  war.harshTermsApplied = true;
  for (const {power, opponent, direction, roll} of shifts) {
    const from = G.powers[power].alliance;
    const shift = direction === null
      ? {from, to: from, steps: 0, blocked: false}
      : shiftAlliance(G, power, direction);
    log(G, power, "harshTermsShift", {...shift, opponent, roll});
  }
  return true;
};

export interface TreatyIssue {
  code: string;
  message: string;
}

export interface TreatyValidation {
  ok: boolean;
  option: TreatyOption;
  imposingSide: WarSideName | null;
  beneficiary: PowerOrMinor | null;
  target: PowerOrMinor | null;
  treatySpaces: SpaceId[];
  issues: TreatyIssue[];
}

const treatyAlreadyUsed = (war: WarState, option: TreatyOption): boolean => war.treaties.includes(option);

const heldByAny = (G: ImperialElegyState, space: SpaceId, powers: readonly Power[]): boolean => {
  const state = G.spaces[space];
  if (!state) return false;
  return powers.some((power) => state.control === power || state.occupiedBy === power);
};

const treatyTargetFor = (war: WarState, victory: VictoryClassification, choice: TreatyChoice): PowerOrMinor | null => {
  if (choice.target) return choice.target;
  if (victory.kind === "allyKnockout" && victory.allyKnockouts.length === 1) {
    return victory.allyKnockouts[0].power;
  }
  if (victory.loser === null && victory.italyKnockout !== undefined && victory.italyKnockout !== null) {
    return "Italy";
  }
  return victory.loser;
};

/** 3.2.1–3.2.2: every square/star is a key, including keys without a track type. */
export const isTreatyKey = (G: ImperialElegyState, space: SpaceId): boolean => isKeySpace(G, space);

/** Printed and event-granted homes, including a minor ally's original home. */
export const treatyHomeOf = (G: ImperialElegyState, space: SpaceId, power: PowerOrMinor): boolean => {
  const def = SPACES[space];
  if (!def) return false;
  return isPower(power)
    ? def.home === power || G.spaces[space]?.homeOverride === power
    : def.minorHome === power || MINOR_POWER_HOMES[power] === space || G.spaces[space]?.independentHome?.power === power;
};

/** v1.1 16.2.4(1): the acquisition must stay supplied in peacetime, tested on a post-cession view with wartime occupation and allies removed. */
export const hasPeacetimeTreatyLoc = (G: ImperialElegyState, power: Power, space: SpaceId): boolean => {
  const state = G.spaces[space];
  if (!state) return false;
  const peaceful: ImperialElegyState = {
    ...G, phase: "action", war: null, gw: null,
    spaces: {...G.spaces, [space]: {...state, control: power, occupiedBy: null}},
  };
  return hasLoc(peaceful, power, space, {respectNavalGates: true});
};

/** 16.2.5 / 3.2.1: colonial means no contiguous controlled land link to the loser's capital; trace formal control (15.3), never via an ally, neutral space, naval box or sea link. */
export const isColonialTreatyKey = (G: ImperialElegyState, space: SpaceId, power: Power): boolean => {
  if (!isTreatyKey(G, space) || G.spaces[space]?.control !== power) return false;
  return !hasControlledLandPathToCapital(G, space, power);
};

/** 15.6 / 16.2.1: spaces a knockout option may take from Italy — its capital and war objectives it controls, each already held by the imposing side (15.3). */
export const italyKnockoutCessionSpaces = (
  G: ImperialElegyState,
  war: WarState,
  side: WarSideName,
): SpaceId[] => {
  const powers = sidePowers(war, side);
  const held = (space: SpaceId): boolean => {
    const state = G.spaces[space];
    if (!state) return false;
    return powers.some((power) => state.occupiedBy === power || state.control === power);
  };
  const italian = (space: SpaceId): boolean => {
    const state = G.spaces[space];
    const def = SPACES[space];
    if (!state || !def || isNavalBox(space)) return false;
    if (state.control !== "IT") return false;
    return isTreatyKey(G, space) || def.type === "territory";
  };
  const candidates = new Set<SpaceId>([war.italyKnockedOut?.capital ?? "rome", ...war.objectives]);
  return [...candidates].filter((space) => italian(space) && held(space)).sort();
};

/** Rule 16.2 validation, including the once-per-option restriction. */
export const canApplyTreaty = (
  G: ImperialElegyState,
  war: WarState,
  victory: VictoryClassification,
  choice: TreatyChoice,
  consent?: Power,
): TreatyValidation => {
  const issues: TreatyIssue[] = [];
  const add = (code: string, message: string) => issues.push({code, message});
  let imposingSide = victory.victor;
  const target = treatyTargetFor(war, victory, choice);
  const targetKnockout = target === null ? undefined : victory.allyKnockouts.find((entry) => entry.power === target);
  const italyKnockout =
    target === "Italy" && victory.italyKnockout !== undefined && victory.italyKnockout !== null
      ? victory.italyKnockout
      : undefined;
  // 33.2.2: only the UK may control India (and after independence nobody may).
  // No treaty may name it, whichever option would write that control marker —
  // including an omitted `spaces` list that defaults to every war objective.
  const treatySpaces = choice.option === "territorialCession"
    ? choice.spaces ?? (italyKnockout !== undefined
      ? italyKnockoutCessionSpaces(G, war, imposingSide ?? "attacker")
      : war.objectives)
    : choice.space === undefined ? [] : [choice.space];
  if (treatySpaces.includes("india")) {
    add("india-uk-only", "only the UK may control India (33.2.2)");
  }
  /** Whether the treaty target controls (or is allied to) `space`. */
  const targetControls = (space: SpaceId): boolean => {
    if (target === null) return false;
    if (isPower(target)) return controlledBy(G, space, target);
    const state = G.spaces[space];
    return state !== undefined && (state.control === target || state.ally === target);
  };

  if (treatyAlreadyUsed(war, choice.option)) {
    add("already-used", `${choice.option} has already been chosen in this war`);
  }
  if (target === null && choice.option !== "righteousDefense") {
    add("no-target", "no losing power is available for this treaty option");
  }

  if (target !== null && target !== victory.loser && targetKnockout === undefined && italyKnockout === undefined) {
    const enemy = victory.victor === "attacker" ? "defender" : "attacker";
    if (!victory.victor || !isPower(target) || !sidePowers(war, enemy).includes(target)) {
      add("not-a-target", `${target} is not an enemy player`);
    } else if (victory.primary === "negotiated" && consent !== target) {
      add("consent-required", `${target} must consent to this negotiated treaty`);
    }
  }
  if (!targetKnockout && !italyKnockout) {
    const spent = (war.treatyTargets ?? []).filter((entry) =>
      !victory.allyKnockouts.some((knockout) => knockout.power === entry.target) && entry.target !== "Italy");
    if (spent.length >= victory.treatyOptions) add("no-primary-picks", "no ordinary treaty options remain");
  }
  // 16.2 (errata): "the victorious player cannot impose more than one treaty
  // option on a player who is not a primary belligerent."  Primaries are exempt.
  // 14.1: a two-power cession's co-defender appears in `targets`, so one option
  // that took its land already counts as its one option.
  if (target !== null && isPower(target) && target !== war.attacker && target !== war.defender
    && (war.treatyTargets ?? []).some((entry) => entry.target === target ||
      (entry.targets ?? []).includes(target as Power))) {
    add("non-primary-cap", `${target} is not a primary belligerent and already received a treaty option`);
  }
  if (targetKnockout !== undefined) {
    // Rule 16.1.6: only the side that knocked the ally out may impose the option;
    // it may be the winner (first) or the loser ("… after the winner").
    imposingSide = targetKnockout.by;
  } else if (italyKnockout !== undefined) {
    imposingSide = italyKnockout.by;
  }
  if (victory.kind === "allyKnockout" && target) {
    const knockout = victory.allyKnockouts.find((entry) => entry.power === target);
    if (knockout) imposingSide = knockout.by;
    else if (italyKnockout !== undefined) imposingSide = italyKnockout.by;
    else add("not-knocked-out", `${target} was not knocked out of this war`);
  }
  if (imposingSide === null) add("no-victor", "no side may impose a treaty option");
  // Rule 16.1: "The victorious player imposes treaty options"; a lone
  // non-player defender (15.4.2) has no player to choose or receive one.
  if (imposingSide === "defender" && !isPower(war.defender)) {
    add("non-player-defender", "a non-player defender cannot impose or receive treaty options");
  }

  // 15.6: a knocked-out ally is out of the war, but its physical occupation still
  // counts for 16.2 — the imposing side includes every member it had.
  const victoriousPowers = imposingSide === null ? [] : [
    ...sidePowers(war, imposingSide),
    ...(war.knockedOut ?? []).filter((record) => record.by !== imposingSide).map((record) => record.power),
  ];
  const primary = imposingSide === null ? null : imposingSide === "attacker" ? war.attacker : war.defender;
  const returnsHome = choice.option === "righteousDefense" && choice.righteousMode !== "liberate" &&
    choice.righteousMode !== "take" && choice.space !== undefined && choice.beneficiary !== undefined &&
    treatyHomeOf(G, choice.space, choice.beneficiary);
  // v1.1's separate home-return option can restore the rightful owner even
  // when that owner did not participate in this war.
  if (choice.beneficiary !== undefined && imposingSide !== null && !returnsHome) {
    if (isPower(choice.beneficiary)) {
      if (!victoriousPowers.includes(choice.beneficiary)) {
        add("beneficiary-not-victorious", `${choice.beneficiary} is not on the victorious side`);
      }
    } else if (!independentMinorBeneficiaries(G, war, imposingSide).includes(choice.beneficiary)) {
      // Rule 16.2: only an *independent* minor power allied to the victorious side
      // may be a beneficiary; an eliminated or player-controlled minor cannot.
      add(
        isIndependentMinor(G, choice.beneficiary) ? "beneficiary-minor-not-ally" : "beneficiary-minor-not-independent",
        `${choice.beneficiary} is not an independent minor ally of the victorious side`,
      );
    }
  }
  const beneficiary = choice.beneficiary ?? primary;
  const allyBeneficiary = beneficiary !== null && primary !== null && beneficiary !== primary;

  // Rule 16.2: spaces and reparations may go to any victorious ally (or independent minor); only realignment stays with the imposing primary.
  if (allyBeneficiary && choice.option === "realignment") {
    add("beneficiary-must-be-primary", `${choice.option} may only be imposed by the primary belligerent`);
  }
  if (allyBeneficiary && choice.option === "righteousDefense" && imposingSide !== "defender") {
    add("beneficiary-not-defender", "righteous defense returns a home space to the defender or their allies");
  }

  if (choice.option === "territorialCession") {
    // 16.1.6: "Regardless of the war's outcome, an ally knockout still occurs", so
    // a knockout target keeps its cession option even in a white peace.
    if ((victory.primary === "whitePeace" && targetKnockout === undefined && italyKnockout === undefined) ||
        imposingSide === null) {
      add("no-primary-victory", "territorial cession requires a primary victory");
    }
    const spaces = choice.spaces ?? (italyKnockout !== undefined
      ? italyKnockoutCessionSpaces(G, war, imposingSide ?? "attacker")
      : war.objectives);
    if (spaces.length === 0) add("no-objectives", "territorial cession needs at least one target space");
    // 16.2.1 cedes *the* targeted spaces: in a 14.1 two-power declaration the
    // spaces of both named defenders belong to the one option, so a primary
    // cession may take a space either defender controls.
    const declaredDefenderHolds = (space: SpaceId): boolean => {
      const state = G.spaces[space];
      if (!state) return false;
      return warDeclaredDefenders(war).some((defender) =>
        isPower(defender) ? controlledBy(G, space, defender)
          : state.control === defender || state.ally === defender,
      );
    };
    // Only a victorious attacker's primary cession spans the declaration's
    // targets: a defender victory ends with no cession, and a knockout pick
    // stays confined to the ally it was imposed on.
    const multiDefenderCession =
      targetKnockout === undefined && italyKnockout === undefined && imposingSide === "attacker";
    for (const space of spaces) {
      if (italyKnockout !== undefined) {
        if (!italyKnockoutCessionSpaces(G, war, imposingSide ?? "attacker").includes(space)) {
          add("not-an-objective", `${space} is not an occupied Italian key or territory`);
        }
      } else if (!war.objectives.includes(space)) {
        add("not-an-objective", `${space} was not a war objective`);
      } else if (target && !targetControls(space) && !(multiDefenderCession && declaredDefenderHolds(space))) {
        add("not-controlled-by-loser", `${space} is not controlled by ${target}`);
      }
    }
  } else if (choice.option === "realignment") {
    const minor = choice.minor;
    const germanUnification = war.warAim === "unification" && beneficiary === "GE";
    if (minor) {
      const home = nonPlayerHome(minor, G);
      if (!home) add("unknown-minor", `unknown minor power ${minor}`);
      else if (target && G.spaces[home]?.ally !== target && !Object.values(G.spaces).some((state) => state.control === minor && state.ally === target)) {
        add("minor-not-allied-to-loser", `${minor} is not allied with ${target}`);
      }
    } else if (germanUnification) {
      const germanAllies = Object.values(SPACES).filter(
        (def) => def.flashpoints?.includes("germany") === true && G.spaces[def.id]?.ally === target,
      );
      if (germanAllies.length === 0) add("no-german-minor-allies", `${target} has no German minor allies to realign`);
    } else {
      add("minor-required", "realignment requires a minor power");
    }
  } else if (choice.option === "warReparations") {
    if (!target || !isPower(target)) add("not-a-player", "war reparations can only be imposed on a player");
    if (target) {
      // 16.2.3: the winner must OCCUPY a home the loser controls — not one already held before the war or gained earlier; unification homes (33.1) count.
      const occupiedHome = Object.values(SPACES).some((def) => {
        const state = G.spaces[def.id];
        if (!state) return false;
        const loserHome = def.home === target || state.homeOverride === target;
        return loserHome &&
          state.control === target &&
          victoriousPowers.some((power) => state.occupiedBy === power);
      });
      if (!occupiedHome) add("no-occupied-home", `the winning side does not occupy a home space controlled by ${target}`);
    }
  } else if (choice.option === "righteousDefense") {
    if (imposingSide !== "defender") add("defender-only", "righteous defense is only available to the defender");
    const space = choice.space;
    if (!space) {
      add("space-required", "righteous defense requires a target space");
    } else {
      const def = SPACES[space];
      const state = G.spaces[space];
      if (!def || !state) add("unknown-space", `unknown space ${space}`);
      else if (
        isNavalBox(space) ||
        (!isTreatyKey(G, space) && def.type !== "territory" && def.type !== "navalBase")
      ) {
        add("not-key-or-territory", `${space} is not a key, territory or naval base`);
      } else {
        const defenderPowers = sidePowers(war, "defender");
        // 16.1.6: a knockout option can only take from its named target, never
        // another member of the attacking side.
        const enemyControlled = target !== null &&
          (targetControls(space) || state.occupiedBy === target);
        const returnedHome = beneficiary !== null && treatyHomeOf(G, space, beneficiary) && enemyControlled;
        const occupiedByDefender = state.occupiedBy !== null && state.occupiedBy !== undefined && defenderPowers.includes(state.occupiedBy as Power);
        const majorDefense = victory.primary === "major" && victory.victor === "defender" && !targetKnockout && !italyKnockout;
        const mode = choice.righteousMode ?? (returnedHome ? "returnHome" : "take");
        if (mode === "liberate") {
          if (allyBeneficiary) add("beneficiary-must-be-primary", "the defender gains the liberated power's alliance");
          if (target === null || state.control !== target || !occupiedByDefender) add("liberation-not-occupied", "liberation requires occupation of a space controlled by the treaty target");
          const nationality = choice.nationality;
          if (!isPower(target) || !nationality || !liberationNationalities(G, space, target).includes(nationality)) {
            add("not-minority-nationality", "select a surviving printed minority nationality of the treaty target");
          } else {
            const minor = liberatedPowerFor(space, nationality);
            const allies = minorAlliesOf(G, war.defender);
            if (!allies.includes(minor) && allies.length >= 5) add("minor-ally-limit", "the defender already has five minor allies (4.2.1)");
          }
        } else if (mode === "returnHome") {
          if (!returnedHome || beneficiary === target) add("not-beneficiary-home", `${space} is not a lost home belonging to ${beneficiary}`);
          if (beneficiary !== null && !isPower(beneficiary) &&
              (G.eliminatedMinors?.includes(beneficiary) ||
               (isItalyUnified(G) && ["Sardinia-Piedmont", "Two Sicilies", "Tuscany", "Papal States"].includes(beneficiary)))) {
            add("permanently-eliminated-minor", "unification permanently removed this minor power");
          }
          // No occupation or LoC requirement is printed for this separate option.
        } else if (mode === "take") {
          if (allyBeneficiary) add("not-beneficiary-home", "an ally must receive its own home through the home-return option");
          const eligible = enemyControlled && def.type !== "navalBase" && (occupiedByDefender || majorDefense);
          if (!eligible) {
            add("not-eligible-space", `${space} is not an eligible enemy key/territory`);
          }
          if (eligible && !allyBeneficiary && isPower(war.defender) && !hasPeacetimeTreatyLoc(G, war.defender, space)) {
            add("no-loc", `${war.defender} cannot trace a peacetime LoC to ${space}`);
          }
        } else {
          add("unknown-righteous-mode", "unknown righteous-defense option");
        }
      }
    }
  } else if (choice.option === "colonialCession") {
    // Rule 16.2.5: the space must be "controlled by the losing player", so a
    // non-player defender (15.4.2) is never a colonial cession target.
    if (target !== null && !isPower(target)) add("not-a-player", "colonial cession targets a losing player");
    const space = choice.space;
    if (!space) {
      add("space-required", "colonial cession requires a target space");
    } else {
      const def = SPACES[space];
      const state = G.spaces[space];
      if (!def || !state) add("unknown-space", `unknown space ${space}`);
      else {
        const isColonial = target !== null && isPower(target) && isColonialTreatyKey(G, space, target);
        const isBase = def.type === "navalBase";
        if (!isColonial && !isBase) add("not-colonial", `${space} is not a colonial key or naval base`);
        if (target && state.control !== target) add("not-controlled-by-loser", `${space} is not controlled by ${target}`);
        // A colonial home space is only ceded when the winner occupies it.
        if (target && treatyHomeOf(G, space, target) && !heldByAny(G, space, victoriousPowers)) {
          add("colonial-home-not-occupied", `${space} is a colonial home and must be occupied`);
        }
      }
    }
  }

  return {
    ok: issues.length === 0,
    option: choice.option,
    imposingSide,
    beneficiary,
    target,
    treatySpaces: choice.option === "territorialCession" ? [...(choice.spaces ?? war.objectives)] : choice.space ? [choice.space] : [],
    issues,
  };
};

const setControl = (
  G: ImperialElegyState,
  space: SpaceId,
  control: PowerOrMinor,
  options: {ally?: Power | null; homeOverride?: Power | null} = {},
): void => {
  const state = G.spaces[space];
  if (!state) return;
  setSpaceControl(G, space, control);
  if (options.ally !== undefined) state.ally = options.ally;
  if (options.homeOverride !== undefined) state.homeOverride = options.homeOverride;
};

const realignMinor = (G: ImperialElegyState, minor: string, from: PowerOrMinor | null, to: Power): SpaceId[] => {
  const affected: SpaceId[] = [];
  const home = nonPlayerHome(minor, G);
  if (home && G.spaces[home]) {
    if (from === null || G.spaces[home].ally === from) {
      G.spaces[home].ally = to;
      affected.push(home);
    }
  }
  for (const def of Object.values(SPACES)) {
    const state = G.spaces[def.id];
    if (!state) continue;
    if (state.control !== minor && def.minorHome !== minor) continue;
    if (from !== null && state.ally !== from) continue;
    state.ally = to;
    if (!affected.includes(def.id)) affected.push(def.id);
  }
  return affected;
};

export interface TreatyResult extends TreatyValidation {
  applied: boolean;
  affectedSpaces: SpaceId[];
  affectedMinor?: string;
  notes: string[];
}

/** Apply one treaty option; the caller runs `applyVictoryOutcome` first and must not exceed `victory.totalTreatyOptions`. */
export const applyTreaty = (
  G: ImperialElegyState,
  war: WarState,
  victory: VictoryClassification,
  choice: TreatyChoice,
  consent?: Power,
): TreatyResult => {
  const validation = canApplyTreaty(G, war, victory, choice, consent);
  if (!validation.ok) return {...validation, applied: false, affectedSpaces: [], notes: validation.issues.map((issue) => issue.message)};

  const primary = validation.imposingSide === "defender" ? war.defender : war.attacker;
  const beneficiary = validation.beneficiary ?? primary;
  const target = validation.target;
  const targetKnockedOut =
    target !== null &&
    (victory.allyKnockouts.some((entry) => entry.power === target) ||
      (target === "Italy" && victory.italyKnockout !== undefined && victory.italyKnockout !== null));
  const affectedSpaces: SpaceId[] = [];
  const notes: string[] = [];
  let affectedMinor: string | undefined;
  /** 14.1: non-primary players whose space this one option took (the errata cap reads it). */
  let cessionReceivers: Power[] = [];

  if (choice.option === "territorialCession") {
    const spaces = choice.spaces ?? (target === "Italy" && validation.imposingSide !== null
      ? italyKnockoutCessionSpaces(G, war, validation.imposingSide)
      : war.objectives);
    // 13.2.1: an Italian unification war's cessions go to the named Italian state,
    // not the victorious player; it stays allied to the winning attacker.  If
    // Italy already unified, its minor powers ceased to exist (22.2) and the
    // ceded space is Italian-controlled.
    const italianRecipient = isItalianUnificationWar(war)
      ? (isItalyUnified(G) ? "IT" : war.italianBeneficiary)
      : undefined;
    for (const space of spaces) {
      const original = SPACES[space]?.control ?? null;
      // 14.1: the space may belong to a co-defender, not the primary loser; that
      // co-defender has now received a treaty option under the errata cap.  Read
      // the live control (the printed one is only the setup value).
      const holder = G.spaces[space]?.control ?? null;
      if (holder !== target && isPower(holder) && holder !== war.attacker && holder !== war.defender &&
        warDeclaredDefenders(war).includes(holder) && !cessionReceivers.includes(holder)) {
        cessionReceivers.push(holder);
      }
      if (italianRecipient !== undefined) {
        setControl(G, space, italianRecipient, {ally: italianRecipient === "IT" ? null : war.attacker});
        affectedSpaces.push(space);
        continue;
      }
      if (war.warAim === "liberation" && original !== null && !isPower(original) &&
          original !== "IT" && isPower(beneficiary)) {
        // A liberated minor immediately becomes allied to the liberator (13.1.1).
        setControl(G, space, original, {ally: beneficiary});
      } else {
        // A player or an independent minor beneficiary takes control directly.
        setControl(G, space, beneficiary, {ally: null});
      }
      affectedSpaces.push(space);
      if (target === "Italy") log(G, isPower(beneficiary) ? beneficiary : undefined, "italyKnockoutCession", {space});
    }
    notes.push(`territorialCession:${affectedSpaces.join(",")}`);
  } else if (choice.option === "realignment") {
    // 16.2.2: realignment belongs to the imposing primary; `canApplyTreaty` rejects
    // a minor-power beneficiary.
    const realignTo = isPower(beneficiary) ? beneficiary : primary;
    if (choice.minor) {
      affectedMinor = choice.minor;
      affectedSpaces.push(...realignMinor(G, choice.minor, target, realignTo));
      notes.push(`realignment:${choice.minor}->${realignTo}`);
    } else if (war.warAim === "unification" && realignTo === "GE" && target) {
      // GE unification special: all German minor allies of the loser join GE.
      for (const def of Object.values(SPACES)) {
        if (def.flashpoints?.includes("germany") !== true) continue;
        if (G.spaces[def.id]?.ally !== target) continue;
        G.spaces[def.id].ally = "GE";
        affectedSpaces.push(def.id);
      }
      affectedMinor = affectedSpaces.length > 0 ? "German minors" : undefined;
      notes.push(`realignment:germanMinors->GE:${affectedSpaces.join(",")}`);
    }
  } else if (choice.option === "warReparations") {
    if (target !== null && isPower(target)) {
      if (isPower(beneficiary)) {
        G.powers[beneficiary].cardMarkers += 1;
      } else {
        // 16.2 lets an independent minor power receive the +1 marker; minors never
        // hold a hand, so the awarded marker is public bookkeeping.
        const markers = G.minorCardMarkers ?? (G.minorCardMarkers = {});
        markers[beneficiary] = (markers[beneficiary] ?? 0) + 1;
      }
      G.powers[target].cardMarkers -= 1;
      notes.push(`warReparations:${beneficiary}+1,${target}-1`);
    }
  } else if (choice.option === "righteousDefense" || choice.option === "colonialCession") {
    if (choice.space) {
      if (choice.option === "righteousDefense" && choice.righteousMode === "liberate" && choice.nationality) {
        const minor = liberatedPowerFor(choice.space, choice.nationality);
        const state = G.spaces[choice.space];
        state.independentHome = {power: minor, nationality: choice.nationality};
        setControl(G, choice.space, minor, {ally: war.defender});
        state.diplomacy = null;
        state.influence = null;
        state.rebellion = null;
        // An existing independent polity has one ally, even across several spaces.
        for (const other of Object.values(G.spaces)) {
          if (other.control === minor) { other.ally = war.defender; other.diplomacy = null; }
        }
        if (minor === POLAND) registerPolishIndependence(G);
        displaceUnitsNotFriendlyTo(G, choice.space, war.defender);
        affectedMinor = minor;
      } else {
        // Returning an occupied minor home restores its existing alliance too.
        const ally = choice.option === "righteousDefense" && !isPower(beneficiary)
          ? G.spaces[choice.space].ally
          : null;
        setControl(G, choice.space, beneficiary, {ally});
      }
      affectedSpaces.push(choice.space);
      notes.push(`${choice.option}:${choice.space}->${affectedMinor ?? beneficiary}`);
    }
  }

  war.treaties.push(choice.option);
  // 14.1 / 16.2.1: one cession reaches both named defenders, so record every
  // non-primary power it took land from; the errata cap ("no more than one
  // treaty option on a player who is not a primary belligerent") reads them.
  war.treatyTargets = [...(war.treatyTargets ?? []), {
    option: choice.option,
    target,
    ...(cessionReceivers.length > 0 ? {targets: cessionReceivers} : {}),
  }];
  log(G, isPower(beneficiary) ? beneficiary : undefined, "treatyApplied", {
    option: choice.option,
    target,
    targetKnockedOut,
    beneficiary,
    allocatedTo: beneficiary === primary ? "primary" : "ally",
    spaces: affectedSpaces.join(","),
    minor: affectedMinor,
    righteousMode: choice.righteousMode,
    nationality: choice.nationality,
  });
  return {...validation, applied: true, affectedSpaces, affectedMinor, notes};
};

// --- Demobilization (rule 17.0) ---

export interface DemobilizationFreeAction {
  power: Power;
  side: WarSideName;
  /** 1 = winning side (or attacker on a white peace), 2 = losing side. */
  order: 1 | 2;
  redeploy: true;
  navalMove: true;
}

export interface DemobilizationResult {
  ok: boolean;
  war: WarState | null;
  reservesReturned: {power: PowerOrMinor; unitIds: string[]}[];
  historyRecorded: boolean;
  phase: GamePhase;
  activePower: Power;
  freeActions: DemobilizationFreeAction[];
  notes: string[];
}

/** Return every reserve army to its owner's reserve box; 22.5's Polish reserves go to the Polish holding box (3.8). */
export const returnReserveArmies = (G: ImperialElegyState): {power: PowerOrMinor; unitIds: string[]}[] => {
  const byPower = new Map<PowerOrMinor, string[]>();
  let russianAsiaReserveKept = false;
  for (const unit of Object.values(G.units)) {
    if (unit.kind !== "reserveArmy") continue;
    if (unit.owner === POLAND) {
      const wasOnMap = Boolean(unit.space);
      if (wasOnMap) {
        const state = G.spaces[unit.space!];
        if (state) state.units = state.units.filter((id) => id !== unit.id);
        unit.space = null;
      }
      const box = (G.nonPlayerBuildBox ??= initialNonPlayerBuildBox());
      const polish = (box.poland ??= {reserveArmies: []});
      if (!polish.reserveArmies.includes(unit.id)) polish.reserveArmies.push(unit.id);
      if (!wasOnMap) continue;
      const polishList = byPower.get(POLAND) ?? [];
      if (!polishList.includes(unit.id)) polishList.push(unit.id);
      byPower.set(POLAND, polishList);
      continue;
    }
    if (!isPower(unit.owner)) continue;
    const power = unit.owner;
    // A81: during demobilization Russia may leave one reserve army on the map;
    // at most one Asia reserve stays deployed and off the report, the rest return.
    if (power === "RU" && G.persistent.russianAsiaReserve === true
      && !russianAsiaReserveKept
      && unit.space !== null && unit.space !== undefined
      && SPACES[unit.space]?.region === "asia") {
      russianAsiaReserveKept = true;
      log(G, "RU", "russianAsiaRetained", {space: unit.space});
      continue;
    }
    const wasOnMap = Boolean(unit.space);
    if (wasOnMap) {
      const state = G.spaces[unit.space!];
      if (state) state.units = state.units.filter((id) => id !== unit.id);
      unit.space = null;
    }
    const reserves = G.powers[power].reserves;
    if (!reserves.includes(unit.id)) reserves.push(unit.id);
    if (!wasOnMap) continue;
    const list = byPower.get(power) ?? [];
    if (!list.includes(unit.id)) list.push(unit.id);
    byPower.set(power, list);
  }
  return [...byPower.entries()].map(([power, unitIds]) => ({power, unitIds}));
};

/**
 * The next seat in printed turn order after `power` that can still act.  Used when
 * a war ends without a defending winner: the attacker's impulse paid for the
 * declaration, so the action phase resumes with the next seat (4.3).  A seat with no
 * card is still returned when it is the only candidate, so its pass closes the phase.
 */
const nextActionPowerAfter = (G: ImperialElegyState, power: Power): Power => {
  const start = POWERS.indexOf(power);
  for (let i = 1; i <= POWERS.length; i += 1) {
    const candidate = POWERS[(start + i) % POWERS.length];
    if (candidate === power) break;
    if (G.powers[candidate].eliminated) continue;
    if (G.powers[candidate].hand.length > 0) return candidate;
  }
  return power;
};

/**
 * Rule 17.0 / 4.3: the seat that takes the action phase once the war is over.  The
 * declaration was paid by the attacker's own impulse, so a war it wins — and a white
 * peace with no victor — resume with the next seat in impulse order; a defending
 * winner never spent an impulse and opens the phase as before.
 */
export const postWarActionPower = (
  G: ImperialElegyState,
  war: WarState,
  victor: WarSideName | null,
): Power => {
  const winner = victor === "attacker" ? war.attacker : victor === "defender" ? war.defender : null;
  if (winner !== null && isPower(winner) && winner !== war.attacker) return winner;
  return nextActionPowerAfter(G, war.attacker);
};

/**
 * Rule 17.0: return reserves, clear the active war, record its history and hand the
 * game back to the action phase.  Free redeploy/naval actions are returned for the
 * caller to prompt (winner first, loser second).
 */
export const demobilizeWar = (
  G: ImperialElegyState,
  war: WarState | null = G.war,
  ctx?: Ctx,
): DemobilizationResult => {
  if (!war) {
    return {
      ok: false,
      war: null,
      reservesReturned: [],
      historyRecorded: false,
      phase: G.phase,
      activePower: G.activePower,
      freeActions: [],
      notes: ["no-active-war"],
    };
  }
  if (war.status === "done" || G.war !== war) {
    return {
      ok: false,
      war,
      reservesReturned: [],
      historyRecorded: false,
      phase: G.phase,
      activePower: G.activePower,
      freeActions: [],
      notes: ["war-not-active"],
    };
  }

  // 15.2.2: "At the end of a war ... all joint naval operations markers
  // remaining on the map are removed and the 1 CP is lost."
  if (war.jointNavalMarkers !== undefined) war.jointNavalMarkers = [];
  const reservesReturned = returnReserveArmies(G);
  // Rule 17.0's first step: "Check for blockade [17.1]."  A blockaded player gains a
  // -1 card marker, except a side that won a major victory ("… can never be
  // blockaded").  The printed rule makes blockading optional; the engine enforces it
  // deterministically because its only effect is the opponent's marker.
  const majorVictorySide =
    war.victoryPrimary === "major" && war.victor !== null ? war.victor : null;
  // 15.6: a knocked-out ally is out of the war, so it is not one of the "players
  // involved in the war" that 17.0 demobilises (nor a 17.1 blockade check).
  const knockedOut = new Set(knockoutsFor(G, war).map((knockout) => knockout.power));
  const blockaded = belligerentsOf(war).filter(
    (power) =>
      !knockedOut.has(power) &&
      !(majorVictorySide !== null && sidePowers(war, majorVictorySide).includes(power)) &&
      blockadedAt(G, power, "17.1"),
  );
  for (const power of blockaded) {
    G.powers[power].cardMarkers -= 1;
    log(G, power, "warBlockade", {penalty: -1, cardMarkers: G.powers[power].cardMarkers});
  }
  // Rule 17.0: "Displace any units in enemy controlled territory [5.7]."  The 5.7
  // helper moves each such land unit to the closest friendly space with a LoC (or
  // eliminates it) and sends naval units to an adjacent box.
  const belligerents = new Set(belligerentsOf(war));
  const sideOfUnit = (unit: Unit): WarSideName | null => {
    if (isPower(unit.owner)) return limitedWarSide(war, unit.owner);
    const controller = unit.owner === POLAND ? polishController(G) : minorController(G, unit.owner);
    return controller === null ? null : limitedWarSide(war, controller);
  };
  // 17.0 (errata) relocates every unit except those in the power's own
  // controlled home space. Navy in a box is at sea, not in a home space;
  // navy in a port, including a friendly ally's port, must displace via 5.7.
  // An involved allied minor may have no player controller with its own turn,
  // so relocate its port fleet with this war as well.
  const sideMinors = (side: WarSideName): string[] =>
    side === "attacker" ? war.attackerMinors : war.defenderMinors;
  const involvedMinorFleet = (unit: Unit, side: WarSideName | null): boolean =>
    unit.naval === true && !isPower(unit.owner) && side !== null &&
    (unit.owner === (war.defender as string) || sideMinors(side).includes(unit.owner));
  for (const [id, unit] of Object.entries(G.units)) {
    const side = sideOfUnit(unit);
    const primaryPowerSide = isPower(unit.owner) ? limitedWarSide(war, unit.owner as Power) : side;
    if (primaryPowerSide === null && !involvedMinorFleet(unit, side)) continue;
    const space = unit.space ?? null;
    if (space === null) continue;
    // 5.7 relocates land units in ports; sea boxes only hold naval units.
    if (unit.naval === true && isNavalBox(space)) continue;
    const state = G.spaces[space];
    if (!state) continue;
    const ownerPower = isPower(unit.owner) ? unit.owner : unit.owner === POLAND ? polishController(G) : minorController(G, unit.owner);
    // 17.0 passes over the navy at sea. Ports follow 5.7 to the nearest friendly
    // LoC, except a power's own or an ally-minor's own controlled home port.
    const inUnknownPort = !isPower(unit.owner) && minorController(G, unit.owner) === null;
    const controlsHome = ownerPower !== null && state.control === ownerPower;
    const minorHome = !isPower(unit.owner)
      && (SPACES[space]?.minorHome === unit.owner || MINOR_POWER_HOMES[unit.owner] === space)
      && state.control === unit.owner;
    // Keep a power's own land force in an ally-minor home it controls; its
    // fleet follows 5.7. A minor's own fleet is safe only in its own home.
    const inAllyHomePort = !minorHome && controlsHome && ownerPower !== null && isHomeSpace(G, space, ownerPower);
    const inOwnHome = isPower(unit.owner)
      ? controlsHome && (isHomeSpace(G, space, unit.owner) || (unit.naval !== true && inAllyHomePort))
      : minorHome || (inUnknownPort && ownerPower !== null && isHomeSpace(G, space, ownerPower) && controlsHome);
    if (inOwnHome) continue;
    displaceUnitToFriendlyLoc(G, id);
  }
  war.status = "done";
  // 15.3: occupation is a wartime status.  Once the war is settled every occupation
  // marker leaves play; without this, persistence would leak a wartime occupation
  // into peacetime LoC traces (5.6 traces only through controlled spaces at peace).
  for (const state of Object.values(G.spaces)) state.occupiedBy = null;
  // 33.3 Cultural Symbol: a wartime occupation ends with the war, so the Paris
  // episode closes and a later war's occupation can cost a point again.
  settleCulturalSymbolLoss(G);
  const historyRecorded = !G.wars.includes(war);
  if (historyRecorded) G.wars.push(war);
  // A096 Empire of the Sun: "At the end of the war the active player becomes the
  // ally of Japan."  The claim is recorded when the event resolves, applied here.
  const japanClaim = G.flags.japanAlliancePending;
  if (typeof japanClaim === "string" && G.spaces.japan) {
    G.spaces.japan.ally = japanClaim as Power;
    G.spaces.japan.diplomacy = null;
    log(G, japanClaim as Power, "minorAlliance", {space: "japan"});
  }
  delete G.flags.japanAlliancePending;
  G.war = null;

  const winnerSide: WarSideName = war.victor ?? "attacker";
  const loserSide: WarSideName = winnerSide === "attacker" ? "defender" : "attacker";
  const freeActions: DemobilizationFreeAction[] = [
    ...sidePowers(war, winnerSide).map((power) => ({power, side: winnerSide, order: 1 as const, redeploy: true as const, navalMove: true as const})),
    ...sidePowers(war, loserSide).map((power) => ({power, side: loserSide, order: 2 as const, redeploy: true as const, navalMove: true as const})),
  ];
  // Rule 17.0 pre-war-history: record who was entitled to the free redeployment /
  // naval movement action, winner then loser.
  war.freeActionEntitlements = freeActions.map(({power, side, order}) => ({power, side, order}));

  const winner = winnerSide === "attacker" ? war.attacker : war.defender;
  // Rule 15.4.2: a lone non-player defender can win the war but takes no impulse;
  // the attacker remains active for 17.0's free actions (the non-player has none).
  //
  // The attacker's impulse paid for the declaration, so a war it wins — and a white
  // peace (16.1.5) — resume with the next seat in impulse order (4.3): handing the
  // attacker the phase back let it play a second card.
  const actingWinner: Power = postWarActionPower(G, war, war.victor);
  G.phase = "action";
  G.activePower = actingWinner;
  G.passed = [];
  G.cpRemaining = 0;
  G.impulseCard = null;
  eventsOf(ctx).setPhase("action");

  log(G, isPower(winner) ? winner : war.attacker, "warEnded", {
    victor: war.victor ?? "whitePeace",
    truceTurns: war.truceTurns,
    reserves: reservesReturned.reduce((total, entry) => total + entry.unitIds.length, 0),
  });
  // 22.5(1) / 5.1.2(3): Polish reserve armies always return to their holding box at
  // demobilisation; a deployed one must not stay on the map at peace.
  const polishReturned = reservesReturned.find((entry) => entry.power === POLAND)?.unitIds.length ?? 0;
  if (polishReturned > 0) {
    log(G, actingWinner, "polishReserveReturned", {count: polishReturned});
  }

  return {
    ok: true,
    war,
    reservesReturned,
    historyRecorded,
    phase: G.phase,
    activePower: G.activePower,
    freeActions,
    notes: [`winnerGoesFirst:${winnerSide}`, `truceTurns:${war.truceTurns}`],
  };
};

// --- Convenience settlement pipeline ---

export interface SettlementResult {
  ok: boolean;
  victory: VictoryClassification;
  outcome: OutcomeApplication | null;
  treaties: TreatyResult[];
  demobilization: DemobilizationResult | null;
  issues: string[];
}

export interface SettleLimitedWarOptions {
  /** When false the caller runs the 17.0 demobilization after interleaving 33.x war-end characteristics and post-war draws. */
  demobilize?: boolean;
}

/** Order explicit treaty choices: the first side's picks come first, each side keeping its submitted order. */
export const orderTreatyChoices = (
  victory: VictoryClassification,
  choices: readonly TreatyChoice[],
): TreatyChoice[] => {
  const firstSide: WarSideName = victory.victor ?? "attacker";
  const imposingSideOf = (choice: TreatyChoice): WarSideName | null => {
    const target = choice.target ?? null;
    if (target !== null) {
      const knockout = victory.allyKnockouts.find((entry) => entry.power === target);
      if (knockout !== undefined) return knockout.by;
      if (target === "Italy" && victory.italyKnockout !== undefined && victory.italyKnockout !== null) {
        return victory.italyKnockout.by;
      }
    }
    return victory.victor;
  };
  return choices
    .map((choice, index) => ({choice, index, side: imposingSideOf(choice)}))
    .sort((a, b) => {
      const rankFor = (side: WarSideName | null): number => (side !== null && side === firstSide ? 0 : 1);
      return rankFor(a.side) - rankFor(b.side) || a.index - b.index;
    })
    .map((entry) => entry.choice);
};

/**
 * Apply an already-classified victory, its treaty choices and demobilization in rule
 * order.  Invalid treaty choices are reported, not thrown, so the UI can re-prompt.
 */
export const settleLimitedWar = (
  G: ImperialElegyState,
  victory: VictoryClassification,
  choices: readonly TreatyChoice[] = [],
  ctx?: Ctx,
  options: SettleLimitedWarOptions = {},
): SettlementResult => {
  const war = G.war;
  if (!war) {
    return {ok: false, victory, outcome: null, treaties: [], demobilization: null, issues: ["no-active-war"]};
  }
  const totalOptions = victory.totalTreatyOptions + victory.loserTreatyOptions;
  if (choices.length > totalOptions) {
    return {
      ok: false,
      victory,
      outcome: null,
      treaties: [],
      demobilization: null,
      issues: [`too-many-treaties:${choices.length}>${totalOptions}`],
    };
  }
  // 16.2.1: a victorious attacker must select territorial cession before settlement;
  // rejecting here keeps the state untouched so the caller can re-prompt.
  if (mandatoryCessionPending(war, victory, choices)) {
    return {
      ok: false,
      victory,
      outcome: null,
      treaties: [],
      demobilization: null,
      issues: ["mandatory-cession-missing"],
    };
  }

  const outcome = applyVictoryOutcome(G, war, victory, ctx);
  // Rule 16.1.6: the first side's options come first, then the second side's knockout
  // options — order matters because each option can be chosen only once per war.  A
  // white peace has no victor; the attacker is the deterministic first side.
  const orderedChoices = orderTreatyChoices(victory, choices);
  const treaties = orderedChoices.map((choice) => applyTreaty(G, war, victory, choice));
  const invalid = treaties.filter((treaty) => !treaty.applied).map((treaty) => treaty.option);
  outcome.harshTerms = applyHarshTerms(G, war, orderedChoices.filter((_, index) => treaties[index].applied), ctx);
  // 15.6 / 16.1.6: a knocked-out Italy is a treaty target like a player ally; with no
  // pick against Italy (or no legal option) Rome simply stays occupied.
  const demobilization = options.demobilize === false ? null : demobilizeWar(G, war, ctx);
  return {
    ok: invalid.length === 0,
    victory,
    outcome,
    treaties,
    demobilization,
    issues: invalid.map((option) => `treaty-not-applied:${option}`),
  };
};
