/**
 * Limited-war rules helpers (Imperial Elegy rules 13.0–17.0).
 *
 * This module is deliberately free of boardgame.io move plumbing: every
 * helper reads and/or mutates the existing `ImperialElegyState` / `WarState`
 * shapes from `types.ts` and leaves card spending, phase events and pending
 * decisions to the caller (`moves.ts` / `game.ts`).
 *
 * The `validate*` / `classify*` helpers are pure; `apply*`, `join*` and
 * `demobilize*` mutate the state they are given and are safe to unit-test
 * without a boardgame.io client.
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
import {SPACES, connectionsOf, isNavalBox, neighboursOf} from "../constant/spaces";
import {POWER_DEFS} from "../constant/powers";
import {MINOR_POWER_HOMES} from "../constant/setup";
import {cardById, isCardId} from "./deck";
import {
  POWER_ORDER,
  allianceOf,
  capitalOf,
  changeStability,
  controlledBy,
  die,
  effectiveKeyType,
  displaceAlliedUnitsInTerritory,
  hasLoc,
  isPower,
  isHomeSpace,
  isKeySpace,
  landUnitsIn,
  log,
  minorAlliesOf,
  minorController,
  setSpaceControl,
  subcapitalOf,
  warDeclarationGrantsWinStability,
} from "./rules";
import {AU_NATIONALITIES, governmentBenefits} from "./characteristics";
import {ITALY_WARTIME_INDUSTRY} from "./italyMilitary";
import {blockadedAt} from "./blockade";
import {displaceUnitToFriendlyLoc, displaceUnitsNotFriendlyTo, registerPolishIndependence} from "./effects";
import {liberatedPowerFor, liberationNationalities} from "./nationality";
import {initialNonPlayerBuildBox} from "./endPhase";
import {POLAND, isPolandIndependent} from "./poland";
import {
  allyAidShift,
  canJoinAlliance,
  declarationShiftDirection,
  italyDeclarationShift,
  shiftAlliance,
  type AllianceSide,
} from "./alliance";
import {italyAllianceBox, shiftItalyToward} from "./italyEntry";

// ---------------------------------------------------------------------------
// Shared vocabulary
// ---------------------------------------------------------------------------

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
 * Printed nationalities used by wars of unification.  `SpaceDef.nationalities`
 * is optional and the current campaign data leaves it empty, so this map is
 * the fallback used by `validateWarAim`.  Callers may override it through
 * `WarAimRules.nationalitiesOf`.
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
  const state = G.spaces[space];
  if (!state) return false;
  if ((state.rebellion?.rebels.length ?? 0) > 0) return true;
  // A rebel counter is enough even if the Rebellion marker bookkeeping is
  // incomplete (e.g. a scenario that only placed counters).
  return Object.values(G.units).some(
    (unit) => unit.space === space && typeof unit.owner === "string" && unit.owner.startsWith("REBEL:"),
  );
};

/**
 * 3.2.5.2's dual home spaces: a space that is a home space both for the player
 * it once belonged to and for the non-player power that gained it.
 *
 * Errata 3.2.5.2 changes the design note: "Egypt starts the campaign game as a
 * dual home space."  The printed note said there were none at the start, and
 * `defaultDualHome`'s override test only catches the dynamic cases (GE taking
 * Alsace-Lorraine, Italy unifying, a minor gaining independence).  Egypt is a
 * printed OT home space and also the Egyptian home space from setup, so a war
 * of liberation can never target it (13.1's exception: it must be conquered).
 */
const STARTING_DUAL_HOME_SPACES: ReadonlySet<SpaceId> = new Set<SpaceId>(["egypt"]);

const defaultDualHome = (G: ImperialElegyState, space: SpaceId): boolean => {
  if (STARTING_DUAL_HOME_SPACES.has(space)) return true;
  const printedHome = SPACES[space]?.home ?? null;
  const override = G.spaces[space]?.homeOverride ?? null;
  return printedHome !== null && override !== null && printedHome !== override;
};

const isWarAim = (value: unknown): value is WarAim =>
  value === "liberation" || value === "unification" || value === "conquest";

/**
 * Rule 13.2.1: "this must be either Sardinia-Piedmont or the Kingdom of the Two
 * Sicilies" — the only two states that can receive land won in an Italian war
 * of unification.
 */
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


// ---------------------------------------------------------------------------
// War aim validation (rule 13.0)
// ---------------------------------------------------------------------------

/**
 * Validate a war aim and its objectives without touching the game state.
 *
 * All aims use one or two objectives controlled by the defender.  Liberation
 * additionally requires an original attacker home space or a rebellion (with
 * the AU/RU special cases), unification requires the relevant nationality,
 * and conquest allows at most one key and forbids capitals/subcapitals.
 *
 * `defender` may also be a non-player power (rule 13.4): its objectives are
 * the spaces that non-player controls, and the aim clauses otherwise work the
 * same way.
 */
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
      // 33.4 Arbiter of Italy: "Until Italy unifies, when AU declares a war of
      // liberation they can target spaces with Italian nationalities that are
      // not currently in rebellion."  Keyed on the printed nationality, not the
      // Italy flashpoint, so it does not widen the aim for any other power.
      const italianSpecial =
        attacker === "AU" &&
        nationalityOf(G, space, rules).includes("Italians") &&
        G.persistent.italyUnified !== true &&
        G.flags.italyUnified !== true;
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
    // Rule 13.2.1: an Italian war of unification is the one that names the
    // Italian state receiving the conquered land.  Every other unification
    // stays with the printed GE (German nationality) and AU (citizenship)
    // branches.
    if (rules.italianBeneficiary !== undefined) {
      const italian = rules.italianBeneficiary;
      if (!ITALIAN_UNIFICATION_STATES.includes(italian)) {
        add(
          "unification-bad-beneficiary",
          `${italian} is not Sardinia-Piedmont or the Kingdom of the Two Sicilies`,
        );
      }
      if (G.persistent.italyUnified === true || G.flags.italyUnified === true) {
        add("unification-after-unified", "Italy is already unified");
      }
      // 13.2.1: "Any player with a diplomacy or ally marker with either
      // Sardinia-Piedmont or the Kingdom of the Two Sicilies … may declare a
      // war for Italian unification."
      if (
        !hasMarkerWithMinor(G, attacker, "Sardinia-Piedmont") &&
        !hasMarkerWithMinor(G, attacker, "Two Sicilies")
      ) {
        add(
          "unification-no-marker",
          `${attacker} has no diplomacy or ally marker with Sardinia-Piedmont or the Two Sicilies`,
        );
      }
      // "then the attacking player gains an alliance with that power if they
      // do not already have one": taking an already-allied minor from another
      // player is not printed, so the declaration is refused instead.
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
      // "Players target up to two adjacent spaces that contain Italian
      // nationality."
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
          // 33.4 Incorporate: "AU can launch wars of unification targeting
          // spaces that contain nationalities with full citizenship."  Only
          // the eight printed nationalities (33.4.1) can hold AU citizenship,
          // so a stray non-grantable entry in state cannot open a target.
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
      // 13.3.1 names the rank, not the space type: a power's declared
      // subcapital (AU's Hungary, RU's Moscow, OT's Ankara) is barred even
      // where the map types the space as a plain key.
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
      if (effectiveKeyType(G, space) !== undefined) keys += 1;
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

// ---------------------------------------------------------------------------
// War declaration support (rules 12.17 / 13.3)
// ---------------------------------------------------------------------------

/**
 * Build the `WarState` for a fresh limited war.  The caller is responsible for
 * validation, spending CP and setting the wartime phase.
 */
export const createWarState = (
  G: ImperialElegyState,
  attacker: Power,
  defender: PowerOrMinor,
  aim: WarAim,
  objectives: readonly SpaceId[],
  cp: number,
  options: {
    minor?: {minor: string; ally: Power | null};
    /**
     * Rule 14.1: the other non-player powers the same declaration named.  They
     * join `defenderMinors` beside `minor` and are recorded in
     * `coDefenderMinors`, so every side/validation helper sees them.
     */
    coDefenderMinors?: readonly string[];
    /** Rule 13.2.1: the Italian state receiving land won in this war. */
    italianBeneficiary?: string;
  } = {},
): WarState => ({
  attacker,
  // Rule 15.4.2: an unaided non-player defender has no seat.  Its control id
  // is stored here so `war.defender` stays a single key, but only `minorTarget`
  // is the typed record; player-only paths test `isPower(war.defender)`.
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
  status: "warAim",
  // Rule 14.3: a player's CP war budget is the card's CP plus their industry.
  // A player defender has not played a card for the budget yet (13.7 is
  // optional), so their base budget is industry alone; a lone non-player
  // defender has no player budget at all ("Minor powers defending alone ...
  // receive no war budget", 13.7).
  budgets: isPower(defender)
    ? {[attacker]: warBudgetFor(G, attacker, cp), [defender]: warBudgetFor(G, defender, 0)}
    : {[attacker]: warBudgetFor(G, attacker, cp)},
  initiative: [],
  treaties: [],
  victor: null,
  truceTurns: 2,
  passed: [],
  startedTurn: G.turn,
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

// ---------------------------------------------------------------------------
// War on a non-player power (rules 13.4 / 13.5 / 14.2 / 8.2)
// ---------------------------------------------------------------------------

/**
 * Rule 15.4.2: true when the war's defending side has no player belligerent.
 * The non-player is the sole defender; player-only helpers must not treat
 * `war.defender` as a seat for such a war.
 */
export const isLoneMinorWar = (war: WarState | null | undefined): boolean =>
  war?.minorTarget !== undefined && war.minorTarget.ally === null;

/** True when unified Italy is a belligerent of `war` (14.0 / 15.4.1). */
export const italyBelligerentIn = (war: WarState | null | undefined): boolean =>
  war !== null &&
  war !== undefined &&
  (war.minorTarget?.minor === "Italy" ||
    war.attackerMinors.includes("Italy") ||
    war.defenderMinors.includes("Italy"));

/**
 * 15.6: "Italy can be knocked out of a war if Rome is occupied, but minor
 * powers are never knocked out."  Recorded once; Italy leaves the war's
 * rosters so it can no longer act.  The captor's 16.1.6 option is chosen at
 * settlement like every other knockout treaty pick.
 */
export const recordItalyKnockout = (
  G: ImperialElegyState,
  war: WarState,
  by: WarSideName,
  captor: Power,
): boolean => {
  if (war.italyKnockedOut !== undefined) return false;
  if (!italyBelligerentIn(war)) return false;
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

/**
 * A stable string identity for a declaration target: the power id itself, or
 * `minor:<name>` for a non-player power.  Used for flags (which only hold
 * strings), React keys and de-duplication, so a value crossing a pending
 * decision and the live one compare equal.
 */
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

/**
 * Rule 13.4: the home/key space that identifies a non-player power.  Unified
 * Italy's capital is Rome (15.6 / 30.2), and it is not in
 * `MINOR_POWER_HOMES` because Italy is a non-player major, not a minor.
 * Poland and Ireland are listed by the 13.4.3 Non-Player Alliance Table as
 * powers that do not start independent but can become independent (22.5);
 * their rows only become live once they control their homeland, which
 * `minorWarInfo` enforces through the `minor-not-present` check.
 */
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
  /**
   * Rule 13.4: the player ally that becomes the defending primary, or null
   * when the non-player has no player ally (it would defend alone, 15.4.2).
   */
  ally: Power | null;
  reason?: MinorWarBlockReason;
}

/**
 * Rule 13.4 — resolve the player side of a declaration on a non-player power.
 *
 * "Declaring war against a non-player power that has a player ally is treated
 * as declaring war against that player.  Meaning, all normal alliance rules
 * apply, and the defending player will shift away from the attacker on the
 * alliance track [8.2]."  The printed prohibitions are enforced: a player
 * cannot attack a non-player it is allied with or has a diplomacy marker with
 * (13.4.1), nor one allied to a member of its own alliance (8.1.2 / 13.4),
 * and a truce with the defending player blocks the declaration (13.5).
 */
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
  // "Minor present" means the non-player still controls at least its home.
  // Rule 22.5: Poland is independent once it controls any Polish space, and it
  // has no `MINOR_POWER_HOMES` entry, so presence is the independence test.
  const present = minor === POLAND ? isPolandIndependent(G) : holds(home);
  if (!present) return {ok: false, minor, home, ally: null, reason: "minor-not-present"};
  const ally = minorWarAlly(G, minor, controlId);
  const attackerAlliance = allianceOf(G.powers[attacker].alliance);
  const inAttackerAlliance = (power: Power): boolean =>
    power === attacker || (attackerAlliance !== null && attackerAlliance === allianceOf(G.powers[power].alliance));
  if (homeState.ally === attacker || homeState.diplomacy === attacker) {
    return {
      ok: false,
      minor,
      home,
      ally,
      reason: homeState.ally === attacker ? "allied-to-attacker" : "diplomacy-with-attacker",
    };
  }
  // 13.4/8.1.2: a marker belonging to a member of the attacker's alliance also
  // protects the non-player power.
  if (homeState.ally !== null && homeState.ally !== undefined && isPower(homeState.ally) && inAttackerAlliance(homeState.ally)) {
    return {ok: false, minor, home, ally, reason: "attacker-alliance"};
  }
  if (homeState.diplomacy !== null && homeState.diplomacy !== undefined && isPower(homeState.diplomacy) && inAttackerAlliance(homeState.diplomacy)) {
    return {ok: false, minor, home, ally, reason: "attacker-alliance"};
  }
  // 16.3: the settled war's truce with the non-player itself (a unified Italy)
  // blocks a fresh declaration exactly like a player truce (13.5).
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

/**
 * Rule 4.7.1 / 16.2: a minor power is "independent" while it controls its own
 * homeland with its own marker (Rome's `IT` for Italy, but Italy is a
 * non-player major and not a minor-power beneficiary).  Eliminated minors are
 * never beneficiaries.
 */
export const isIndependentMinor = (G: ImperialElegyState, minor: string): boolean => {
  if (minor === "Italy" || minor === "United States" || minor === "US" || minor === "IT") return false;
  if (G.eliminatedMinors?.includes(minor) === true) return false;
  if (Object.values(G.spaces).some((state) => state.control === minor && state.independentHome?.power === minor)) return true;
  const home = MINOR_POWER_HOMES[minor] ?? NON_PLAYER_HOMES[minor] ?? null;
  if (home === null) return false;
  return G.spaces[home]?.control === nonPlayerControlId(minor);
};

/**
 * Rule 16.2: "Spaces and war reparations may be awarded to any of the
 * victorious player's allies, including independent minor powers."  Returns
 * the independent minors allied to any player on `side`, in stable name order.
 */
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

/**
 * The defender war aims are validated against (13.4): the player ally when
 * one defends, otherwise the non-player's own control-marker id ("IT" for a
 * unified Italy).
 */
export const minorWarDefender = (info: MinorWarInfo): PowerOrMinor =>
  info.ally ?? nonPlayerControlId(info.minor);

export interface MinorDeclarationShiftResult {
  /** The player ally that shifted, when one defended (14.2). */
  ally: Power | null;
  allyShift: ReturnType<typeof allyAidShift> | null;
  /** The printed 8.2 random Italy shift, when it applied. */
  italyShift: ReturnType<typeof italyDeclarationShift> | null;
  /**
   * Rule 14.2 special: when a player aids a neutral unified Italy, Italy's own
   * chit shifts away from the attacker as well.
   */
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

/**
 * Rule 14.2 special: "After unification, if a neutral Italy is attacked and a
 * player chooses to aid Italy [13.4.2], both Italy and the aiding player will
 * shift away from the attacker on the alliance track."  Italy's chit moves
 * through `shiftItalyToward` (it is not a player power, so the 8.4 cap does
 * not apply).  The direction is the aiding player's printed direction, which
 * is "away from the attacker" whenever the attacker's chit determines one and
 * the deterministic Triple-Entente-first fallback otherwise.
 */
export const applyItalyAidShift = (
  G: ImperialElegyState,
  side: AllianceSide,
): ItalyAidShiftResult => {
  const from = italyAllianceBox(G);
  const unified = G.persistent.italyUnified === true || G.flags.italyUnified === true;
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

/**
 * Rule 14.2 / 8.2 — apply the declaration-driven shift for a war on a
 * non-player power.  An aided non-player's defending player shifts away from
 * the attacker (14.2); an unaided unified Italy attacked by a neutral player
 * shifts in the randomly determined direction (8.2).  The 14.2 special also
 * shifts a neutral unified Italy's own chit away from the attacker.
 */
export const applyMinorDeclarationShift = (
  G: ImperialElegyState,
  ctx: Ctx,
  attacker: Power,
  info: MinorWarInfo,
): MinorDeclarationShiftResult => {
  if (info.ally !== null) {
    // 8.1.2 / 8.4: the ally-aiding shift respects the three-player cap.
    // 8.2 gives the both-neutral direction to the defending power, so leave the
    // choice open here; `declareWar` records it on `war.defenderShift`.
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

// ---------------------------------------------------------------------------
// Rule 13.4.2 Seeking Aid / 13.4.3 Non-Player Alliance Table
// ---------------------------------------------------------------------------

/**
 * One printed choice column of the 13.4.3 Non-Player Alliance Table.  Two
 * players in one cell roll off (re-rolling ties) for the first chance to ally;
 * `null` is the printed "-" (no player for that choice).
 */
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

/**
 * Rule 13.4.3 — the printed Non-Player Alliance Table, transcribed in column
 * order.  "German State" covers the German minor powers and "Balkan State" the
 * Balkan minor powers; "Italy/IT Minor" covers unified Italy and the Italian
 * minor powers.  Poland and Ireland only become independent nations later
 * (22.5), and the rows still apply once they do.
 */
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

/**
 * Rule 12.17.1: "Players can never declare war on the US or the CSA."  The US
 * is a non-player major, not a minor power; it appears in the minor-home map
 * only because it owns The South.  The CSA is not a minor-power row while it
 * is a permanent UK/FR ally.
 */
export const WAR_IMMUNE_NON_PLAYERS: readonly string[] = ["United States", "CSA"];

export const isWarImmuneNonPlayer = (minor: string): boolean => WAR_IMMUNE_NON_PLAYERS.includes(minor);

/** The 13.4.3 table row for a non-player power, or null when it has none. */
export const nonPlayerAllianceRow = (minor: string): NonPlayerAllianceRow | null =>
  NON_PLAYER_ALLIANCE_TABLE.find((row) => row.nations.includes(minor)) ?? null;

/**
 * Rule 13.4.2: who may be asked to aid the attacked non-player power.  The
 * attacker cannot ally with it, a player allied to the attacker cannot choose
 * it, an eliminated power cannot act, and a player holding a truce with the
 * attacker cannot join a war against them (13.5).  A player already at war
 * with the power on the other side is not possible here: the declaration is
 * only legal while no limited war is running.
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

/**
 * Rule 13.4.2 — the printed order in which the attacked non-player power
 * seeks aid: first the player holding a diplomacy marker with it, then the
 * Non-Player Alliance Table's 1st, 2nd and 3rd Choices.  Ineligible players
 * (the attacker, its allies, truce partners, eliminated powers) are filtered
 * out, and a printed "-" cell contributes nothing.
 */
export const seekingAidSlots = (
  G: ImperialElegyState,
  attacker: Power,
  minor: string,
): SeekingAidSlot[] => {
  const slots: SeekingAidSlot[] = [];
  const home = nonPlayerHome(minor, G);
  // A player "has a diplomacy marker with it" when the marker sits on the
  // power's home or on any other space the power controls.  The printed rule
  // assumes one such player; when more than one exists they are asked in seat
  // order before the table is consulted.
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

/**
 * Rule 13.4.3's `*`: "Both players roll a d6 to see who the minor power turns
 * to first for aid, the higher roll wins, reroll ties."  The die source is
 * injected (`ctx.random.Die(6)` live), so the helper is deterministic and
 * replay-safe.
 */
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

/**
 * Rule 13.4.2: "If a player chooses to aid the attacked non-player power that
 * player immediately gains an alliance with it."  Writes the alliance marker
 * on the power's home space (clearing the diplomacy marker it replaces).
 */
export const applyMinorAidAlliance = (
  G: ImperialElegyState,
  minor: string,
  ally: Power,
): SpaceId | null => {
  const home = nonPlayerHome(minor, G);
  if (home === null || !G.spaces[home]) return null;
  // The alliance belongs to the power, so every space it controls carries the
  // new ally marker (a multi-space non-player such as unified Italy).  The
  // diplomacy marker the aid replaces is cleared.
  const controlId = nonPlayerControlId(minor);
  for (const [space, state] of Object.entries(G.spaces)) {
    if (space !== home && state.control !== controlId) continue;
    state.ally = ally;
    state.diplomacy = null;
  }
  return home;
};

/**
 * Rule 14.3: a player's CP war budget is the card's CP plus industry.
 *
 * 33.3 Second French Empire: "After FR calculates their CP war budget
 * (including during the GW) they automatically increase it by 1."  The GW half
 * is added in `greatWarFlow.ts#beginGwTurn`; the limited-war half is here, so
 * every war budget calculated through this helper (attacker and called ally)
 * includes it.
 */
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

// ---------------------------------------------------------------------------
// Alliance calls (rules 14.0 / 14.1)
// ---------------------------------------------------------------------------

export type AllyBlockReason =
  | "no-war"
  | "not-primary"
  | "not-allied"
  | "already-belligerent"
  | "no-valid-card"
  | "eliminated"
  | "truce"
  /**
   * Bismarck: "After declaring war you may choose to forbid other players from
   * joining the war.  Minor power allies may join the war as normal."  Player
   * allies are refused on both sides; `joinWarAsMinor` stays available.
   */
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
  /**
   * Legacy escape hatch for callers that have already applied a stability loss
   * for the same refusal.  The live 13.4.1 abandonment path no longer uses it:
   * its printed -1 and the 14.0 committed-box -1 are separate penalties.
   */
  skipStability?: boolean;
}

export interface AllyCallOptions {
  /** Explicit card to play for the ally's war budget. */
  cardId?: CardId;
  /** Powers the would-be ally currently holds a truce with. */
  truceWith?: readonly Power[];
  /**
   * 33.2 Maintaining the Status Quo: "If the UK is the primary belligerent and
   * the defender in a war (including after playing Balance of Power), it can
   * ask allied players **and neutral players** to join the war during the
   * alliance step."  Only `moves.ts#callWarAlly`/`joinWarAsAlly` set this, and
   * only for a UK that is the war's primary defender in the alliance step.
   */
  statusQuo?: boolean;
  /**
   * The alliance box the invited neutral enters when rule 8.2's direction is
   * undetermined (both chits neutral).  The 14.0 consent decision offers the
   * invited neutral the printed choice; direct callers get the deterministic
   * Triple-Entente-first default.
   */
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

/**
 * Rule 14.0: apply the printed consequences of a player ally refusing a call
 * to war.  An aligned box takes 5 neutral influence on the MPIT; a committed
 * box loses 1 stability and takes 10.  A refusal forced by an existing truce
 * (rule 14.0 exception) carries no penalty at all.
 *
 * Rule 13.4.1/13.4.2 refusals call this too.  Rule 13.4.1's own -1 stability is
 * a separate penalty and is not suppressed here; only an explicit caller that
 * has already charged the same loss should pass `skipStability`.
 *
 * The helper is pure state mutation: no CP, cards or phase events are touched,
 * so the `callWarAlly` consent decision can use it directly.
 */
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
  const side = war ? sideOf(war, caller) : null;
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

/** First hand card that may legally be played into a CP war budget. */
export const warBudgetCardId = (G: ImperialElegyState, power: Power): CardId | null => {
  const hand = G.powers[power]?.hand ?? [];
  for (const cardId of hand) {
    if (!isCardId(cardId)) continue;
    const card = cardById(cardId);
    // An ally joins by spending an ordinary event card's CP, so only that type
    // qualifies: a mandatory event would resolve its printed event first, and a
    // response/combat card belongs to its own window.  This is narrower than
    // 12.0's "every card is a CP card" on purpose — the joining card is chosen
    // by the rules, not by the player.
    if (card.type === "event") return cardId;
  }
  return null;
};

const sideOf = (war: WarState, power: Power): WarSideName | null => {
  if (war.attacker === power) return "attacker";
  if (war.defender === power) return "defender";
  if (war.attackerAllies.includes(power)) return "attacker";
  if (war.defenderAllies.includes(power)) return "defender";
  return null;
};

const opposingPrimary = (war: WarState, side: WarSideName): Power =>
  side === "attacker" ? war.defender : war.attacker;

/** Rule 14.0: starting with the attacker, a primary belligerent may call player allies. */
export const allyCallEligibility = (
  G: ImperialElegyState,
  war: WarState | null,
  caller: Power,
  ally: Power,
  options: AllyCallOptions = {},
): AllyCallValidation => {
  const side = war ? sideOf(war, caller) : null;
  const callerIsPrimary = war !== null && (caller === war.attacker || caller === war.defender);
  // Rule 13.5: an ally may not join a war against any power it holds a truce
  // with.  Live callers pass `truceRivals(G, ally)`; the caller itself and the
  // opposing primary are kept for direct callers that pass a single power.
  const opposing = war !== null && side !== null
    ? sidePowers(war, side === "attacker" ? "defender" : "attacker")
    : [];
  const truce = options.truceWith?.includes(caller) === true ||
    (war !== null && side !== null && options.truceWith?.includes(opposingPrimary(war, side)) === true) ||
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
  if (!callerIsPrimary || side === null) return block("not-primary");
  if (ally === caller) return block("not-allied");
  if (G.powers[ally]?.eliminated) return block("eliminated");
  if (sideOf(war, ally) !== null) return block("already-belligerent");
  if (truce) return block("truce");

  // 33.2 Maintaining the Status Quo: only the UK, only as the primary defender
  // (originally or after Balance of Power), and only during the alliance step.
  const statusQuoEligible =
    options.statusQuo === true && caller === "UK" && war.defender === "UK" && war.status === "alliance";

  const callerAlliance = allianceOf(G.powers[caller].alliance);
  const allyAlliance = allianceOf(G.powers[ally]?.alliance ?? "neutral");
  // Rule 8.2 / 14.2: a Status Quo neutral joins away from the attacker.  The
  // both-neutral case is the printed "the defending power chooses which
  // alliance box to shift into"; the consent decision offers that choice.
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
  if (cardId === null || !G.powers[ally].hand.includes(cardId)) return block("no-valid-card");
  if (!isCardId(cardId)) return block("no-valid-card");
  const card = cardById(cardId);
  if (card.type !== "event") return block("no-valid-card");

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

  G.powers[ally].hand = G.powers[ally].hand.filter((id) => id !== call.cardId);
  G.discard.push(call.cardId);
  if (call.side === "attacker") war.attackerAllies.push(ally);
  else war.defenderAllies.push(ally);
  war.budgets[ally] = call.budget;
  log(G, caller, "allyJoinedWar", {ally, card: call.cardId, side: call.side});
  // 33.2 Status Quo / 8.2: the joining neutral takes a legal alliance box on
  // the defender's side.  The cap was enforced by the eligibility check above;
  // this is the printed "shift away from the attacker" step.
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
    // power."  The joining defender shifts away from the attacker, with rule
    // 8.4's three-player maximum enforced.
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

/**
 * Aux Armes, Citoyens!: "if you do either [two keys or two powers], neutral
 * powers can join the war against you."
 *
 * A neutral player may volunteer for the defending side without an invitation
 * (the ordinary 14.0 / 33.2 routes need a primary belligerent to ask).  The
 * join spends an event card for the war budget and takes the ordinary 8.2
 * shift away from the attacker, so the 8.4 three-player cap still applies.
 */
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
  if (G.powers[power]?.eliminated) return block("eliminated");
  if (sideOf(war, power) !== null) return block("already-belligerent");
  if (allianceOf(G.powers[power]?.alliance ?? "neutral") !== null) return block("not-neutral");
  const attackers = sidePowers(war, "attacker");
  if (attackers.some((attacker) => hasTruce(G, power, attacker))) return block("truce");
  const cardId = options.cardId ?? warBudgetCardId(G, power);
  if (cardId === null || !G.powers[power].hand.includes(cardId)) return block("no-valid-card", cardId);
  if (!isCardId(cardId)) return block("no-valid-card");
  const card = cardById(cardId);
  if (card.type !== "event") return block("no-valid-card", cardId);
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
  G.powers[power].hand = G.powers[power].hand.filter((id) => id !== join.cardId);
  G.discard.push(join.cardId);
  if (isLoneMinorWar(war) && war.minorTarget !== undefined) {
    // Rules 13.4/13.4.2: the first player to defend an attacked non-player
    // becomes its defending primary.  The volunteer therefore moves the war
    // out of the lone-defender shape instead of joining as a secondary ally.
    war.minorTarget = {minor: war.minorTarget.minor, ally: power};
    war.defender = power;
  } else {
    war.defenderAllies.push(power);
  }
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
  reason?: "no-war" | "not-primary" | "unknown-minor" | "not-allied" | "already-belligerent";
  applied: boolean;
}

/** Rule 14.0: minor allies (and unified Italy) join at the primary's discretion, for free. */
export const joinWarAsMinor = (
  G: ImperialElegyState,
  war: WarState | null,
  caller: Power,
  minor: string,
): MinorJoinResult => {
  const side = war ? sideOf(war, caller) : null;
  if (!war) return {ok: false, caller, minor, side, reason: "no-war", applied: false};
  if (side === null || (caller !== war.attacker && caller !== war.defender)) {
    return {ok: false, caller, minor, side, reason: "not-primary", applied: false};
  }
  // 14.0: "all minor power allies, and a unified Italy, join the war at the
  // primary belligerent's discretion."  A unified Italy is a non-player major
  // with no `MINOR_POWER_HOMES` row, so it is resolved through Rome instead.
  const isItaly = minor === "Italy";
  if (isItaly && G.persistent.italyUnified !== true) {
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

// ---------------------------------------------------------------------------
// Initiative (rules 14.3 / 33.1)
// ---------------------------------------------------------------------------

export interface InitiativeOptions {
  /** Override each belligerent's card CP (defaults to budget minus industry). */
  cardCp?: Partial<Record<Power, number>>;
  /** Bewegungskrieg: Germany wins all initiative ties (rule 33.1). */
  bewegungskrieg?: boolean;
  /** Final tie-break after CP, GE and industry; defaults to seat order. */
  tieBreak?: (a: Power, b: Power) => number;
}

/** Player belligerents in side order: attacker, defender, then allies. */
/**
 * Rules 13.5 / 16.3: the powers `power` currently holds a truce with — every
 * belligerent on the other side of a settled war whose truce has not yet
 * counted down to 0.  Players cannot attack, or join a war against, them.
 */
/** 16.3: "all players (and a unified Italy) involved in the war exchange
 *  truces" — the non-player truce rows, keyed by the non-player power name the
 *  `minorWarInfo` declaration check matches.  Player-to-player truces live in
 *  `truceRivals`; the shared `truceTurns` counter drives both. */
export const minorTruceRivals = (G: ImperialElegyState, power: Power): string[] => {
  const rivals = new Set<string>();
  for (const war of G.wars ?? []) {
    if (war === G.war || !(war.truceTurns > 0)) continue;
    const italyOnAttackerSide = war.attackerMinors.includes("Italy");
    const italyOnDefenderSide = war.minorTarget?.minor === "Italy" || war.defenderMinors.includes("Italy");
    if (italyOnAttackerSide && sidePowers(war, "defender").includes(power)) rivals.add("Italy");
    if (italyOnDefenderSide && sidePowers(war, "attacker").includes(power)) rivals.add("Italy");
  }
  return [...rivals];
};

export const truceRivals = (G: ImperialElegyState, power: Power): Power[] => {
  const rivals = new Set<Power>();
  for (const war of G.wars ?? []) {
    if (war === G.war || !(war.truceTurns > 0)) continue;
    const attackers = sidePowers(war, "attacker");
    const defenders = sidePowers(war, "defender");
    if (attackers.includes(power)) defenders.forEach((rival) => rivals.add(rival));
    if (defenders.includes(power)) attackers.forEach((rival) => rivals.add(rival));
  }
  // A scenario may print a truce in its own setup (1880: "1 turn FR Truce",
  // "1 turn OT Truce").  `engine/setup.ts` records each as
  // `persistent["scenarioTruce:A:B"]` and 20.7 counts it down.
  for (const other of POWERS) {
    if (other === power) continue;
    if (scenarioTruceTurns(G, power, other) > 0) rivals.add(other);
  }
  rivals.delete(power);
  return [...rivals];
};

/**
 * Remaining turns of a scenario-printed truce between two powers.
 *
 * The printed lists are symmetric ("1 turn FR Truce" on GE's display and
 * "1 turn GE Truce" on FR's), so the lookup tries both orders.
 */
export const scenarioTruceTurns = (G: ImperialElegyState, a: Power, b: Power): number => {
  const direct = Number(G.persistent?.[`scenarioTruce:${a}:${b}`] ?? 0);
  if (Number.isFinite(direct) && direct > 0) return direct;
  const reverse = Number(G.persistent?.[`scenarioTruce:${b}:${a}`] ?? 0);
  return Number.isFinite(reverse) && reverse > 0 ? reverse : 0;
};

/** Rule 13.5: whether `a` and `b` hold an active truce with each other. */
export const hasTruce = (G: ImperialElegyState, a: Power, b: Power): boolean =>
  truceRivals(G, a).includes(b);

/**
 * Rule 15.4.2: only players take wartime impulses.  A lone non-player defender
 * never moves or attacks, so it is deliberately absent from the belligerent
 * and initiative lists; its units still defend (18.0).
 */
export const belligerentsOf = (war: WarState): Power[] => {
  const order: PowerOrMinor[] = [war.attacker, war.defender, ...war.attackerAllies, ...war.defenderAllies];
  return [...new Set(order)].filter(isPower);
};

export const sidePowers = (war: WarState, side: WarSideName): Power[] =>
  (side === "attacker" ? [war.attacker, ...war.attackerAllies] : [war.defender, ...war.defenderAllies]).filter(
    isPower,
  );

/**
 * 4.4/4.5 — whether `power` holds this war's open maneuver impulse.
 *
 * `G.activePower` names the belligerent whose impulse is open, and the whole
 * maneuver step is one impulse wide: the holder may take as many 15.2 actions
 * as its budget allows, everyone else waits.  A belligerent that has already
 * passed has left the maneuver, so it no longer holds anything.
 *
 * The engine and the War panel both read this, so a button that is hidden and
 * a move that is refused cannot drift apart.
 */
export const holdsWarImpulse = (
  G: ImperialElegyState,
  power: Power,
  war: WarState | null = G.war,
): boolean => {
  if (war === null) return false;
  if (war.status !== "maneuver") return false;
  // 15.6: "They can no longer act during the maneuver phase" — a knocked-out
  // belligerent is out of the war (its rosters already dropped it).
  if ((war.knockedOut ?? []).some((entry) => entry.power === power)) return false;
  // 15.4.1: the commander takes the last Italian impulse after every player
  // has passed, so the ordinary "already passed" bar does not apply to it.
  const italianImpulse = G.flags.italyImpulse === true && G.activePower === power;
  if (war.passed.includes(power) && !italianImpulse) return false;
  return G.activePower === power;
};

/**
 * 15.0 — every belligerent has passed, which is the only boundary at which a
 * maneuver settles.  Exposed so the panel can offer the manual settlement when
 * a settlement step returned without opening a decision (a refused mandatory
 * cession, say): at that point no impulse is open and no pass is owed, so the
 * all-passed state itself is the player's next move.
 */
export const warAllPassed = (war: WarState | null = null): boolean => {
  if (war === null) return false;
  const belligerents = belligerentsOf(war);
  return belligerents.length > 0 && belligerents.every((power) => war.passed.includes(power));
};

/**
 * 15.0 — may `power` end its war impulse now?  During the maneuver only the
 * impulse holder may, because passing hands the impulse on.  Once a 15.5
 * surrender has recorded the result the maneuver is over and any belligerent
 * may send the recorded war on to its victory step.
 */
export const canPassWarImpulse = (
  G: ImperialElegyState,
  power: Power,
  war: WarState | null = G.war,
): boolean => {
  if (war === null) return false;
  if (war.status === "victory") return belligerentsOf(war).includes(power);
  return holdsWarImpulse(G, power, war);
};

/**
 * The powers a declaration named, in primary-first order: the defending
 * primary, then the second player power of a home-card double declaration,
 * then any non-player powers it named.  Rule 13.4 resolves a non-player target
 * to its player ally, so an allied minor's defender is its ally here.
 */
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

/**
 * 15.2.3 Deploy Reserves: reserve armies equal to half the power's industry,
 * rounded up, with a minimum of 1 and a maximum of 3.
 *
 * A063 Rapid Mobilization's second clause deploys one extra reserve army
 * during that war, still capped at the printed maximum of three.
 */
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

/**
 * A063's first clause: during the playing belligerent's first maneuver
 * impulse they may conduct one free deploy reserves action.  The engine
 * tracks the free use with `rapidFreeDeployUsed`; "first impulse" is any
 * action before that belligerent first passes.
 */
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
  Math.max(0, (war.budgets[power] ?? 0) - (G.powers[power]?.industry ?? 0));

/**
 * Rule 14.3 order: higher CP card, then GE wins ties, then higher industry,
 * then the supplied roll-off.  Without `tieBreak` the final tie falls back to
 * seat order (pure callers/tests); `startWarManeuver` passes
 * `initiativeRollOff` so live wars roll off as printed.
 */
/**
 * Rule 14.3's final tie-break: "players roll off to break further ties".
 * Returns a comparator for `InitiativeOptions.tieBreak`.  Each power's rolls
 * are drawn lazily and memoised, and a tied roll is rerolled by extending both
 * sequences, so the comparator is a consistent total order and no die is used
 * unless two powers are genuinely tied.  Seat order is the last resort after
 * `maxRolls` tied rolls.
 */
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

// ---------------------------------------------------------------------------
// Victory classification (rules 15.5 / 16.1)
// ---------------------------------------------------------------------------

export type PrimaryVictoryKind = "major" | "normal" | "defensive" | "negotiated" | "whitePeace";
export type WarVictoryKind = PrimaryVictoryKind | "allyKnockout";

export interface AllyKnockout {
  power: Power;
  by: WarSideName;
  /** Primary belligerent on the occupying side. */
  occupier: Power;
  /**
   * Rule 16.1.6: the power that actually took the capital (may be an ally of
   * the side primary).  That power chooses the losing side's treaty option.
   */
  captor: Power;
  capital: SpaceId;
  treatyOptions: 1;
}

/**
 * Rule 15.6: Italy is a non-player major, so it is not a player ally and does
 * not belong in `AllyKnockout` (whose `power` is a seat).  The occupying captor
 * nevertheless keeps 16.1.6's special treaty option, which is chosen through
 * the ordinary `treatyOption` decision with `target: "Italy"`.
 */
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
  /**
   * Rule 16.1.6: in a white peace with knockouts on both sides there is no
   * victor, so no printed order says which side answers its (mandatory)
   * knockout option first.  The live settlement negotiates it between the two
   * primaries (proposal, response, counter) and records the agreed order here;
   * absent means the initiative-order fallback.
   */
  firstSide?: WarSideName;
  winner: Power | null;
  loser: Power | null;
  /** Treaty options from the primary outcome. */
  treatyOptions: number;
  /**
   * Rule 16.1.6: the winner's extra options, each usable only against an ally
   * of the loser that the winner knocked out.
   */
  allyKnockoutTreatyOptions: number;
  /** The winner's total picks (primary outcome + its ally-knockout options). */
  totalTreatyOptions: number;
  /**
   * Rule 16.1.6: "If a player lost a war but knocked out the winner's ally
   * before the war ended, the loser chooses their treaty option after the
   * winner."  One mandatory option per ally of the winning side that the
   * losing side knocked out, chosen by the losing primary after the winner.
   */
  loserTreatyOptions: number;
  /** Stability hooks (major victory only). */
  stability: {winner: number; loser: number};
  truceTurns: 1 | 2;
  allyKnockouts: AllyKnockout[];
  /**
   * Rule 15.6: a knocked-out unified Italy.  Kept apart from
   * `allyKnockouts` because Italy is a non-player major (not a seat), but the
   * captor still owes 16.1.6's special treaty option against it.
   */
  italyKnockout?: ItalyKnockout | null;
  notes: string[];
}

export interface VictoryOptions {
  /**
   * Explicit negotiated peace (rule 16.1.4): the side conceding one treaty
   * option.  The other side is the victor.
   */
  negotiatedPeace?: WarSideName | null;
  /** Explicit white-peace agreement (rule 16.1.5). */
  whitePeace?: boolean;
  /** Spaces the attacker controlled at the start of the war (defensive victory). */
  attackerControlledAtStart?: readonly SpaceId[];
  /** True when the defender has the attacker blockaded (rule 16.1.3). */
  defenderBlockading?: boolean;
}

/** Printed nationality of a space, for the 13.2.1 Italian-unification test. */
const printedNationalitiesOf = (space: SpaceId): readonly string[] => {
  const printed = SPACES[space]?.nationalities;
  if (printed && printed.length > 0) return printed;
  return DEFAULT_SPACE_NATIONALITIES[space] ?? [];
};

/**
 * Rule 16.2.1: "During an Italian war of unification or during a war of
 * liberation this option [territorial cession] must be selected by a victorious
 * attacker."  A unification war counts as Italian when its objectives contain
 * Italian nationality (13.2.1), which distinguishes it from GE's German
 * unification and AU's citizenship unification.
 */
export const isItalianUnificationWar = (war: WarState): boolean =>
  war.warAim === "unification" &&
  war.objectives.some((space) => printedNationalitiesOf(space).includes("Italians"));

export const warRequiresMandatoryCession = (war: WarState): boolean =>
  war.warAim === "liberation" || isItalianUnificationWar(war);

/**
 * Rule 16.2.1: whether a victorious attacker still owes the mandatory
 * territorial cession.  A defensive/white-peace outcome has no victorious
 * attacker and therefore no mandatory cession.
 */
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

/**
 * Rule 16.1.6: the side whose treaty picks are answered first.  A classified
 * victory names the victor; a white peace with knockouts has no printed order,
 * so the negotiated `firstSide` wins and the fallback follows the war's
 * initiative order (the first primary belligerent to act; 14.1/14.3).
 */
export const firstTreatySide = (victory: VictoryClassification): WarSideName | null =>
  victory.victor ?? victory.firstSide ?? (victory.kind === "allyKnockout" ? "attacker" : null);

/**
 * Rule 16.1.6: a white peace where both sides knocked out an ally has no
 * classified victor, so the live settlement asks which side chooses first.
 * One-sided knockouts keep the single captor's group (the other side has no
 * mandatory pick), so they need no order choice.
 */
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

const spaceHeldBySide = (G: ImperialElegyState, war: WarState, space: SpaceId, side: WarSideName): boolean => {
  const state = G.spaces[space];
  if (!state) return false;
  // 21.2: "In a war of liberation, if the attacking player is trying to
  // liberate them, rebel units are considered to occupy spaces for the
  // attacker if that space solely contains rebel units."  A rebel-held
  // objective therefore already counts as held by the attacking side.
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

/**
 * Rule 16.1.6: who made the knockout?  The power that actually holds the
 * occupied capital (an ally of the side primary is possible), falling back to
 * the side primary for hand-written states and old saves.
 */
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

/**
 * 15.6: record one knocked-out ally on the war.  Idempotent — an ally is
 * recorded once, even if later battles move the capital back and forth.
 *
 * `captor` is the power that took the capital (16.1.6); when omitted the live
 * board decides, so a knockout recorded by the safety net still names the
 * ally that actually occupied the capital rather than the side primary.
 */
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
  list.push(record);
  log(G, occupier, "warAllyKnockout", {power, by, capital, captor: actual});
  // 15.6: "When a player ally (or Italy) is knocked out, displace any allied
  // units in their territory."  Recorded once, so the displacement also runs
  // once per knockout.
  displaceAlliedUnitsInTerritory(G, power);
  // 15.6: "When a player is knocked out they are, effectively, out of the
  // war."  The rosters drop them at once, so they take no further impulse, and
  // their unoccupied spaces stop counting for either side (the settlement's
  // `knockoutsFor` keeps reading the historical record for the 16.1.6 option).
  war.attackerAllies = war.attackerAllies.filter((ally) => ally !== power);
  war.defenderAllies = war.defenderAllies.filter((ally) => ally !== power);
  displaceKnockedOutArmies(G, war, power, actual);
  return {power, by, occupier, captor: actual, capital, treatyOptions: 1};
};

/**
 * 15.6: "their armies immediately displace to an unoccupied home space and are
 * allowed to overstack in that space with no penalty until the end of the war."
 * All of the knocked-out power's armies move to one unoccupied home space and
 * stack past the limit there.  "If there is no such space, the player who
 * occupied their capital chooses a space…" — a resumable choice is not wired
 * for this rare case, so the armies hold and the captor's prompt is logged
 * (the settlement's 5.7 displacement still covers them).
 */
const displaceKnockedOutArmies = (G: ImperialElegyState, war: WarState, power: Power, captor: Power): void => {
  const homes = Object.values(SPACES)
    .filter((def) => def.home === power || G.spaces[def.id]?.homeOverride === power)
    .map((def) => def.id)
    .sort();
  const target = homes.find((id) => G.spaces[id] !== undefined && G.spaces[id].units.length === 0);
  const armies = Object.values(G.units).filter(
    (unit) => unit.owner === power && unit.naval !== true && unit.space !== null && unit.space !== undefined,
  );
  if (target === undefined) {
    log(G, captor, "warKnockoutDisplacementBlocked", {power, homes: homes.join(",")});
    return;
  }
  for (const unit of armies) {
    const from = unit.space as SpaceId;
    if (G.spaces[from]) G.spaces[from].units = G.spaces[from].units.filter((id) => id !== unit.id);
    G.spaces[target].units.push(unit.id);
    unit.space = target;
  }
  if (armies.length > 0) {
    log(G, captor, "warKnockoutDisplacement", {power, to: target, count: armies.length});
  }
};

/**
 * 15.6 "Occupying the capital of a player who is not a primary belligerent
 * immediately knocks that player out of the war."  Called from the live capture
 * resolver (`applyGwKeyCapture`) and the amphibious landing path, so the
 * knockout exists in `war.knockedOut` long before the victory step: retaking
 * the capital cannot retroactively avoid the 16.1.6 treaty option.  Minor
 * powers are never knocked out of a war, and a primary belligerent's capital is
 * a victory condition rather than a knockout, so only `*Allies` are considered.
 */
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
  // 15.6: Rome is Italy's capital, and Italy is a non-player major rather than
  // a player ally, so this is a separate record from `AllyKnockout`.
  if (space === "rome") recordItalyKnockout(G, war, by, captor);
  const victims = by === "attacker" ? war.defenderAllies : war.attackerAllies;
  const power = victims.find((ally) => capitalOf(G, ally) === space);
  if (power === undefined) return null;
  return recordWarKnockout(G, war, power, by, capitalOf(G, power), captor);
};

/**
 * 15.6 safety net: record every player ally whose capital is currently held by
 * the opposing side.  Used before the settlement classifies the war so a
 * knockout that happened through a path without a capture hook is still
 * historical (and a later recapture cannot undo it).  Returns only the new
 * records.
 */
export const recordWarKnockouts = (G: ImperialElegyState): AllyKnockout[] => {
  const war = G.war;
  if (!war || G.gw?.active) return [];
  const out: AllyKnockout[] = [];
  // 15.6 safety net for Rome: a capture path without the hook still records it.
  if (italyBelligerentIn(war) && war.italyKnockedOut === undefined) {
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

/**
 * 15.6 / 16.1.6: every knocked-out player ally, from the historical record
 * first.  The live capital check remains as the fallback for hand-written
 * states and saves created before `war.knockedOut` existed.
 */
const knockoutsFor = (G: ImperialElegyState, war: WarState): AllyKnockout[] => {
  const recorded = (power: Power): WarKnockoutRecord | undefined =>
    (war.knockedOut ?? []).find((entry) => entry.power === power);
  /** Use the recorded captor, or recover it from the live board (old saves).
   *  The record is historical and trusted as written: after 15.6 drops the
   *  knocked-out powers from the rosters, a live `sidePowers` membership test
   *  would misread a captor that was itself knocked out later. */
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

/**
 * Classify a war's result.  Explicit agreements take precedence; otherwise a
 * capital (or a recorded surrender in `war.victor`) is a major victory, all
 * attacker objectives is a normal victory, the defensive conditions are next,
 * and no condition met is a white peace.  Ally knockouts are always reported
 * separately and also become the classification when the primary is a white
 * peace.
 */
/**
 * Rule 15.5: the maneuver step ends when "a primary belligerent's capital is
 * occupied by enemy units, which triggers a major victory" [16.1.1].  A lone
 * non-player defender has no capital, so only the attacker's capital can fall
 * in such a war (the defensive result classifyVictory assigns there).
 */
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
    // Rule 15.4.2 / 16.1.1: a lone non-player defender has no capital and
    // "major victories cannot be achieved against non-player powers", so the
    // defender-capital condition never applies to such a war.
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
        // 13.6: "Minor powers defending alone without the aid of a player will
        // never surrender", so `surrendered === "defender"` is the attacker
        // conceding.  The lone defender cannot collect a major victory or a
        // treaty option (16.1.1 / 16.1: only a victorious player imposes), so
        // the war ends as a defensive result with no terms.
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
  // Rule 16.1: "The victorious player imposes treaty options on the loser."
  // A non-player defender that wins can impose nothing (the player-side
  // implementation has no non-player chooser); 16.1.1 already bars a major
  // victory against a non-player power.
  const victorCanImpose = victor === "attacker" || (victor === "defender" && isPower(war.defender));
  const baseTreatyOptions =
    primary === "major" ? 2 : primary === "normal" || primary === "defensive" || primary === "negotiated" ? 1 : 0;
  const treatyOptions = victorCanImpose ? baseTreatyOptions : 0;
  const kind: WarVictoryKind =
    primary === "whitePeace" && (knockouts.length > 0 || italyKnockout !== null) ? "allyKnockout" : primary;

  // Rule 16.1.6: "Regardless of the war's outcome, an ally knockout still
  // occurs."  When no primary outcome was won, a knockout by a single side
  // names that side as the practical victor, while `primary` stays whitePeace.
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
      // The knocked-out ally is the only target; a single player ally names the
      // loser.  Italy is a non-player major, so `loser` stays null and the
      // Italy pick is found through `italyKnockout` instead.
      classifiedLoser = knockouts.length === 1 ? knockouts[0].power : null;
    } else if (victor === null) {
      // Both sides knocked out an ally (or Italy) in a war with no primary
      // victor.  There is no winner and no primary loser, but both sides still
      // impose their knockout option(s).  The initiative order's first primary
      // is the deterministic fallback when no negotiated order is present.
      notes.push("allyKnockout:bothSides:initiativeFirst");
    }
  }
  // Rule 16.1.6: each side's knockout options belong to the side that did the
  // knocking out.  The first side's picks come first; the second side then
  // chooses its own option(s) against the first side's knocked-out allies.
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

  // Aux Armes, Russo-Turkish Wars and Jihad print "if you win the war gain 1
  // stability".  The clause belongs to the side that declared with the card:
  // a white peace (including a white peace decided by an ally knockout) is not
  // a win, and the bonus is paid on top of 16.1's major-victory swing.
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

// ---------------------------------------------------------------------------
// Treaty options (rule 16.2)
// ---------------------------------------------------------------------------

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
  /**
   * Victorious ally that receives the concession; defaults to the winner.
   * Rule 16.2 also allows an independent minor power ("Spaces and war
   * reparations may be awarded to any of the victorious player's allies,
   * including independent minor powers").
   */
  beneficiary?: PowerOrMinor;
  /** Treaty target when imposing an ally-knockout option. */
  target?: PowerOrMinor;
  /** v1.1 16.2.4. Omitted in older saves: infer home return, otherwise take. */
  righteousMode?: "take" | "returnHome" | "liberate";
  /** The printed minority flag selected for the liberation option. */
  nationality?: string;
}

/**
 * 8.3 / 16.2: two distinct, successfully imposed options against the losing
 * PRIMARY are harsh terms. Knockout picks against allies, declined picks and
 * a major victory's unused entitlement do not count. `applied` is the existing
 * settlement ledger (also saved in interactive treaty pending contexts).
 *
 * Resolve both directions from the original positions before moving either
 * chit. When both primaries are neutral, roll independently for each (the
 * 8.2 convention: 1–3 TE, 4–6 TA). The 8.4 declaration exception does not
 * apply: a harsh-terms shift cannot put a fourth player into an alliance.
 */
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

/** v1.1 16.2.4(1): the acquisition must remain supplied during peacetime.
 * Evaluate a read-only post-cession view: the selected space becomes ours and
 * wartime occupations/participating allies can no longer bridge the trace. */
export const hasPeacetimeTreatyLoc = (G: ImperialElegyState, power: Power, space: SpaceId): boolean => {
  const state = G.spaces[space];
  if (!state) return false;
  const peaceful: ImperialElegyState = {
    ...G, phase: "action", war: null, gw: null,
    spaces: {...G.spaces, [space]: {...state, control: power, occupiedBy: null}},
  };
  return hasLoc(peaceful, power, space, {respectNavalGates: true});
};

/**
 * 16.2.5 / 3.2.1: colonial for a treaty means no contiguous controlled land
 * connection to the losing player's capital. AU/RU/OT's display convention
 * (count all keys as territorial) does not exempt their overseas keys.
 * Trace formal control, not occupation (15.3), and never bridge the route
 * with an ally, neutral space, naval box, or a port-to-port sea connection.
 */
export const isColonialTreatyKey = (G: ImperialElegyState, space: SpaceId, power: Power): boolean => {
  if (!isTreatyKey(G, space) || G.spaces[space]?.control !== power) return false;
  const capital = capitalOf(G, power);
  const visited = new Set<SpaceId>([space]);
  const queue = [space];
  while (queue.length > 0) {
    const current = queue.shift()!;
    if (current === capital) return false;
    for (const connection of connectionsOf(current)) {
      if (connection.type === "sea") continue;
      const next = connection.a === current ? connection.b : connection.a;
      if (visited.has(next) || isNavalBox(next) || G.spaces[next]?.control !== power) continue;
      visited.add(next);
      queue.push(next);
    }
  }
  return true;
};

/**
 * 15.6 / 16.2.1: the spaces a knockout option may take from Italy.  Italy is a
 * non-player major, so its capital (we hold it, which is what knocked Italy
 * out) and any war objective it controls are the "targeted spaces"; every one
 * must already be held by the imposing side because occupied spaces remain
 * occupied until the war ends (15.3).
 */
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

  // A treaty option may target the primary loser, a player ally that was
  // knocked out of the war (rule 16.1.6), or a unified Italy knocked out when
  // Rome fell (rule 15.6).  Anything else is not a legal target.
  if (target !== null && target !== victory.loser && targetKnockout === undefined && italyKnockout === undefined) {
    add("not-a-target", `${target} is neither the losing primary nor a knocked-out ally`);
  }
  // 16.2 (errata): "the victorious player cannot impose more than one treaty
  // option on a player who is not a primary belligerent."  Primary belligerents
  // are the only targets exempt from the cap.
  if (target !== null && isPower(target) && target !== war.attacker && target !== war.defender
    && (war.treatyTargets ?? []).some((entry) => entry.target === target)) {
    add("non-primary-cap", `${target} is not a primary belligerent and already received a treaty option`);
  }
  if (targetKnockout !== undefined) {
    // Rule 16.1.6: only the side that knocked the ally out may impose the
    // option on them.  That side may be the winner (its pick comes first) or
    // the loser ("the loser chooses their treaty option after the winner").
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

  // 15.6: a knocked-out ally is out of the war, but its physical occupation
  // still counts for 16.2's tests — the side that imposes on a knockout target
  // includes every member it had, knocked-out members included.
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
      // Rule 16.2: only an *independent* minor power allied to the victorious
      // side may be a beneficiary; an eliminated or player-controlled minor
      // is not a free agent and cannot receive the concession.
      add(
        isIndependentMinor(G, choice.beneficiary) ? "beneficiary-minor-not-ally" : "beneficiary-minor-not-independent",
        `${choice.beneficiary} is not an independent minor ally of the victorious side`,
      );
    }
  }
  const beneficiary = choice.beneficiary ?? primary;
  const allyBeneficiary = beneficiary !== null && primary !== null && beneficiary !== primary;

  // Rule 16.2: "Spaces and war reparations may be awarded to any of the
  // victorious player's allies".  A colonial cession is a space, so an ally or
  // an independent minor ally may receive it; only realignment must stay with
  // the imposing primary ("replace it with your own").
  if (allyBeneficiary && choice.option === "realignment") {
    add("beneficiary-must-be-primary", `${choice.option} may only be imposed by the primary belligerent`);
  }
  if (allyBeneficiary && choice.option === "righteousDefense" && imposingSide !== "defender") {
    add("beneficiary-not-defender", "righteous defense returns a home space to the defender or their allies");
  }

  if (choice.option === "territorialCession") {
    // 16.1.6: "Regardless of the war's outcome, an ally knockout still occurs",
    // so a knockout target keeps its cession option even in a white peace.
    if ((victory.primary === "whitePeace" && targetKnockout === undefined && italyKnockout === undefined) ||
        imposingSide === null) {
      add("no-primary-victory", "territorial cession requires a primary victory");
    }
    const spaces = choice.spaces ?? (italyKnockout !== undefined
      ? italyKnockoutCessionSpaces(G, war, imposingSide ?? "attacker")
      : war.objectives);
    if (spaces.length === 0) add("no-objectives", "territorial cession needs at least one target space");
    for (const space of spaces) {
      if (italyKnockout !== undefined) {
        if (!italyKnockoutCessionSpaces(G, war, imposingSide ?? "attacker").includes(space)) {
          add("not-an-objective", `${space} is not an occupied Italian key or territory`);
        }
      } else if (!war.objectives.includes(space)) {
        add("not-an-objective", `${space} was not a war objective`);
      } else if (target && !targetControls(space)) {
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
      // Rule 16.2.3: the winning side must occupy at least one home controlled
      // by the losing power; the marker itself may be awarded to any ally.
      // 16.2.3: the winner must OCCUPY a home the losing power controls —
      // a home the winner already controlled before the war (Egypt for a UK
      // attacker) does not count, and neither does a home the winner gained
      // through an earlier treaty pick — and unification homes (33.1's home
      // override) are the loser's homes too.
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
        // 16.1.6: a knockout option can only take from its named target,
        // never another member of the attacking side.
        const enemyControlled = target !== null &&
          (targetControls(space) || state.occupiedBy === target);
        const returnedHome = beneficiary !== null && treatyHomeOf(G, space, beneficiary) && enemyControlled;
        const occupiedByDefender = state.occupiedBy !== null && state.occupiedBy !== undefined && defenderPowers.includes(state.occupiedBy as Power);
        const majorDefense = victory.primary === "major" && victory.victor === "defender" && target === war.attacker;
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
               (G.persistent.italyUnified && ["Sardinia-Piedmont", "Two Sicilies", "Tuscany", "Papal States"].includes(beneficiary)))) {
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
    // Rule 16.2.5: the space is "controlled by the losing player", so a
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

/**
 * Apply one treaty option.  The caller should run `applyVictoryOutcome` first
 * and must not apply more options than `victory.totalTreatyOptions`.
 */
export const applyTreaty = (
  G: ImperialElegyState,
  war: WarState,
  victory: VictoryClassification,
  choice: TreatyChoice,
): TreatyResult => {
  const validation = canApplyTreaty(G, war, victory, choice);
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

  if (choice.option === "territorialCession") {
    const spaces = choice.spaces ?? (target === "Italy" && validation.imposingSide !== null
      ? italyKnockoutCessionSpaces(G, war, validation.imposingSide)
      : war.objectives);
    // 13.2.1: an Italian unification war's cessions go to the named Italian
    // state, not to the victorious player.  The state stays allied to the
    // winning attacker so it remains controllable.
    const italianRecipient = isItalianUnificationWar(war) ? war.italianBeneficiary : undefined;
    for (const space of spaces) {
      const original = SPACES[space]?.control ?? null;
      if (italianRecipient !== undefined) {
        setControl(G, space, italianRecipient, {ally: war.attacker});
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
    // 16.2.2: realignment belongs to the imposing primary; `canApplyTreaty`
    // rejects a minor-power beneficiary, so this narrows to the primary.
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
        // 16.2 lets an independent minor power receive the +1 marker; minors
        // never hold a hand, so the awarded marker is public bookkeeping.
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
  war.treatyTargets = [...(war.treatyTargets ?? []), {option: choice.option, target}];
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

// ---------------------------------------------------------------------------
// Demobilization (rule 17.0)
// ---------------------------------------------------------------------------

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

/**
 * Return every reserve army on the map to its owner's reserve box.  The player
 * powers use `PowerState.reserves`; rule 22.5's two Polish reserve armies go
 * back to the Polish reserve armies holding box (3.8) instead.
 */
export const returnReserveArmies = (G: ImperialElegyState): {power: PowerOrMinor; unitIds: string[]}[] => {
  const byPower = new Map<PowerOrMinor, string[]>();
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
    // A81 Conquest of Central Asia: "During the demobilization step of a war
    // Russia may leave one reserve army on the map."  A reserve army standing
    // in Asia (the card's own placement is Central Asia, a main-map space, so
    // "the Asia submap" reads as the Asian part of the map) stays deployed;
    // the peacetime rules then keep it there.  It is not a returned reserve,
    // so it stays off the report.
    if (power === "RU" && G.persistent.russianAsiaReserve === true
      && unit.space !== null && unit.space !== undefined
      && SPACES[unit.space]?.region === "asia") {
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
 * The next seat in printed turn order after `power` that can still act.
 *
 * Used when a war ends without a defending winner: the attacker's impulse is
 * already spent on the declaration, so the action phase resumes with the next
 * seat (4.3) rather than replaying the attacker.  A seat with no card left is
 * still returned when it is the only candidate so its pass can close the phase.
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
 * Rule 17.0 / 4.3: the seat that takes the action phase once the war is over.
 *
 * The declaration was paid for by the attacker's own action-phase impulse (a
 * card for CP, or a home card's printed event such as Bismarck's), so a war the
 * attacker wins, and a white peace with no winning side at all, both resume
 * with the next seat in impulse order: the attacker may not open a second card
 * in the action phase it already acted in.  A defending winner never spent an
 * impulse on the declaration, so it opens the resumed action phase as before.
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
 * Rule 17.0: return reserves, clear the active war, record its history and
 * hand the game back to the action phase.  Free redeploy/naval actions are
 * returned for the caller to prompt (winner first, loser second).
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
  // Rule 17.0's first step: "Check for blockade [17.1]."  A blockaded player
  // gains a -1 card marker, except a player on the side that won a major
  // victory ("a player (or players belonging to an alliance) that won a major
  // victory can never be blockaded").  Blockading is optional in the printed
  // rule; the engine enforces it deterministically because the only effect is
  // the opponent's card marker and the live game has no blockader prompt.
  const majorVictorySide =
    war.victoryPrimary === "major" && war.victor !== null ? war.victor : null;
  // 15.6: a knocked-out ally is out of the war, so it is no longer one of the
  // "players involved in the war" that 17.0 demobilises (and its occupied
  // capital is not a 17.1 blockade check).
  const knockedOut = new Set(knockoutsFor(G, war).map((knockout) => knockout.power));
  const blockaded = belligerentsOf(war).filter(
    (power) =>
      !knockedOut.has(power) &&
      !(majorVictorySide !== null && sidePowers(war, majorVictorySide).includes(power)) &&
      blockadedAt(G, power),
  );
  for (const power of blockaded) {
    G.powers[power].cardMarkers -= 1;
    log(G, power, "warBlockade", {penalty: -1, cardMarkers: G.powers[power].cardMarkers});
  }
  // Rule 17.0: "Displace any units in enemy controlled territory [5.7]."
  // A space is enemy territory for a unit when its control marker (or the
  // minor controlling it) belongs to the other side of this war; neutrals and
  // same-side allies stay.  The reusable 5.7 helper moves each such land unit
  // to the closest friendly controlled space with a LoC (or eliminates it) and
  // sends naval units to an adjacent box.
  const belligerents = new Set(belligerentsOf(war));
  const sideOfUnit = (unit: Unit): WarSideName | null => {
    if (isPower(unit.owner)) return sideOf(war, unit.owner);
    const controller = minorController(G, unit.owner);
    return controller === null ? null : sideOf(war, controller);
  };
  // Rule 17.0 (errata): "Displace any units that are not in friendly controlled
  // home spaces [5.7].  For the purposes of this rule, also displace units in
  // ally controlled or occupied spaces."  The earlier code displaced only from
  // enemy territory, which left allied and own non-home spaces exempt; the
  // errata makes the unit's own **controlled home space** the only place it may
  // stay at the war's end.
  for (const [id, unit] of Object.entries(G.units)) {
    // Naval units are not "in" a home space; their return to port is 20.4's
    // step (and the free naval movement action), so 17.0's territory
    // displacement is read as the land-unit clause it replaces.
    if (unit.naval === true) continue;
    if (sideOfUnit(unit) === null) continue;
    const space = unit.space ?? null;
    if (space === null) continue;
    const state = G.spaces[space];
    if (!state) continue;
    const ownerPower = isPower(unit.owner) ? unit.owner : minorController(G, unit.owner);
    if (ownerPower === null) continue;
    const homes = [ownerPower, ...(typeof unit.owner === "string" && !isPower(unit.owner) ? [unit.owner] : [])];
    const stays = homes.some((home) => isPower(home)
      ? isHomeSpace(G, space, home) && state.control === home
      : isHomeSpace(G, space, ownerPower) && state.control === home);
    if (stays) continue;
    displaceUnitToFriendlyLoc(G, id);
  }
  war.status = "done";
  // 15.3: occupation is a wartime status.  Once the war is settled every
  // occupation marker leaves play — the treaty already moved the formal control
  // of any ceded space, and a space that was merely occupied reverts to its
  // untouched control marker.  Without this, persistence would leak a wartime
  // occupation into peacetime LoC traces (5.6 traces only through controlled
  // spaces at peace).
  for (const state of Object.values(G.spaces)) state.occupiedBy = null;
  const historyRecorded = !G.wars.includes(war);
  if (historyRecorded) G.wars.push(war);
  // A096 Empire of the Sun: "At the end of the war the active player becomes the
  // ally of Japan."  The claim is recorded when the event resolves (the war may
  // end turns later), so it is applied here, at the war's actual end.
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
  // Rule 17.0 pre-war-history: record which powers were entitled to the free
  // redeployment / naval movement action, in winner-then-loser order.
  war.freeActionEntitlements = freeActions.map(({power, side, order}) => ({power, side, order}));

  const winner = winnerSide === "attacker" ? war.attacker : war.defender;
  // Rule 15.4.2: a lone non-player defender can win the war but takes no
  // impulse; the attacker remains the active player for the rule 17.0 free
  // actions (the non-player has none).
  //
  // The attacker's action-phase impulse is already spent on the declaration, so
  // a war it wins — and a white peace, which has no winning side at all
  // (16.1.5) — resumes with the next seat in impulse order (4.3) instead of
  // replaying the attacker.  Handing the attacker the action phase back is what
  // let the German bot play a second card after Bismarck's war ended, in a
  // white peace and, before this, in a won war too.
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
  // 22.5(1) / 5.1.2(3): Polish reserve armies always return to their holding
  // box at demobilisation; a deployed one must not stay on the map at peace.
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

// ---------------------------------------------------------------------------
// Convenience settlement pipeline
// ---------------------------------------------------------------------------

export interface SettlementResult {
  ok: boolean;
  victory: VictoryClassification;
  outcome: OutcomeApplication | null;
  treaties: TreatyResult[];
  demobilization: DemobilizationResult | null;
  issues: string[];
}

/**
 * Apply an already-classified victory, its treaty choices and demobilization
 * in rule order.  Invalid treaty choices are reported, not thrown, so the UI
 * can re-prompt.
 */
export const settleLimitedWar = (
  G: ImperialElegyState,
  victory: VictoryClassification,
  choices: readonly TreatyChoice[] = [],
  ctx?: Ctx,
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
  // 16.2.1: a victorious attacker must select territorial cession before the
  // settlement can be applied.  Rejecting here keeps the state untouched so the
  // caller can re-prompt or supply the missing option.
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
  // Rule 16.1.6: the first side's options come first, then the second side's
  // knockout options.  Applying them in printed order matters because each
  // treaty option can only be chosen once per war.  A white peace has no
  // classified victor; the attacker is the deterministic first side.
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
  const orderedChoices = choices
    .map((choice, index) => ({choice, index, side: imposingSideOf(choice)}))
    .sort((a, b) => {
      const rankFor = (side: WarSideName | null): number => (side !== null && side === firstSide ? 0 : 1);
      return rankFor(a.side) - rankFor(b.side) || a.index - b.index;
    })
    .map((entry) => entry.choice);
  const treaties = orderedChoices.map((choice) => applyTreaty(G, war, victory, choice));
  const invalid = treaties.filter((treaty) => !treaty.applied).map((treaty) => treaty.option);
  outcome.harshTerms = applyHarshTerms(G, war, orderedChoices.filter((_, index) => treaties[index].applied), ctx);
  // 15.6 / 16.1.6: a knocked-out Italy is a treaty target like a player ally;
  // the captor's special option is applied above like every other pick.  With
  // no pick against Italy (or no legal option) Rome simply stays occupied.
  const demobilization = demobilizeWar(G, war, ctx);
  return {
    ok: invalid.length === 0,
    victory,
    outcome,
    treaties,
    demobilization,
    issues: invalid.map((option) => `treaty-not-applied:${option}`),
  };
};
