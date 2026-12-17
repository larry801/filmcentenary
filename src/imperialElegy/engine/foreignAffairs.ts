/**
 * 4.8 / 12.5.3 / 12.8 / 12.9 foreign-affairs markers.  The printed legality lives
 * here once as a reason code read by both the move and the Orders panel; a code
 * the panel does not translate is a compile error, so the two cannot drift.
 * 12.5.3: minor spaces only, one player per space, the minor's namesake space
 * while it holds it, no Qing, the South only in the ACW; Italy takes no marker
 * once unified.  5.6 requires a LoC for influence, not diplomacy.  12.8 needs the
 * player's own diplomacy marker and one ally per minor.  12.9 flips an ally
 * marker to its diplomacy side, keeping its owner.  4.6.2 makes the US and a
 * unified Italy non-minors; 3.4.6 keeps Japan out until Meiji.
 */
import type {ImperialElegyState, Power, SpaceId, SpaceState} from "../types";
import {SPACES, isNavalBox} from "../constant/spaces";
import {MINOR_POWER_HOMES} from "../constant/setup";
import {isIndependentIndia} from "./characteristics";
import {hasLoc, isMinorPowerOwner, isPower, minorAlliesOf, minorController} from "./rules";

/** Why a diplomacy marker cannot be placed in a space, or null when it can. */
export type DiplomacyProblem =
  | "unknown-space"
  /** 33.2.2: India cannot be controlled or marked by anyone once independent. */
  | "independent-india"
  /** 12.5.3: "Only one player can have a diplomacy marker in a given space." */
  | "already-marked"
  /** 12.5.3 + 4.6.2: players, the US and unified Italy are not minor powers. */
  | "not-minor-power"
  /** 12.5.3: "Players cannot place diplomacy markers in Qing spaces." */
  | "qing-china"
  /** 12.5.3: the South is only in play during the American Civil War. */
  | "the-south"
  /** 3.4.6: Japan enters play through Meiji Restoration. */
  | "japan-not-in-play"
  /** 12.5.3: when the minor holds its namesake space, the marker goes there. */
  | "minor-home-space";

/** True once Meiji Restoration has been played (3.4.6). */
export const japanInPlay = (G: ImperialElegyState): boolean =>
  G.persistent.meiji === true || G.flags.meiji === true;

/** Why influence cannot be placed, or null.  12.5.1: uncontrolled spaces, a LoC required, one player per space; 12.5.2 caps Africa at one marker until Berlin. */
export type InfluenceProblem =
  | "unknown-space"
  | "independent-india"
  /** 12.5.1 / 4.7.2: influence lives in an uncontrolled *space*, not a sea box. */
  | "naval-box"
  | "already-controlled"
  | "already-influenced"
  | "africa-limit"
  | "no-loc";

export const influencePlacementProblem = (
  G: ImperialElegyState,
  power: Power,
  space: SpaceId,
): InfluenceProblem | null => {
  if (SPACES[space] === undefined || G.spaces[space] === undefined) return "unknown-space";
  if (isIndependentIndia(G, space)) return "independent-india";
  // 4.7.2 defines "uncontrolled spaces" as the purple flagless land spaces; a naval box is never controlled and never takes a control marker.
  if (isNavalBox(space)) return "naval-box";
  const state = G.spaces[space];
  if (state.control !== null) return "already-controlled";
  if ((state.influence ?? null) !== null) return "already-influenced";
  // 12.5.2: "each player can only have 1 influence marker on the Africa submap"
  // until Berlin.  The note exempts North Africa, i.e. the main-map Egyptian and Tripolitanian spaces; `submap === "africa"` excludes exactly those.
  if (G.persistent.berlinConference !== true && SPACES[space].submap === "africa") {
    const african = Object.values(SPACES).filter(
      (def) => def.submap === "africa" && G.spaces[def.id]?.influence === power,
    ).length;
    if (african >= 1) return "africa-limit";
  }
  // 5.6/12.5.1: a LoC is required for influence, and only this action may trace it through allied minor power spaces; supply and other checks stay strict.
  if (!hasLoc(G, power, space, {throughAlliedMinorSpaces: true})) return "no-loc";
  return null;
};

/** True while the American Civil War event is in effect (#32 / 12.5.3). */
export const americanCivilWarInEffect = (G: ImperialElegyState): boolean =>
  G.persistent.acw === true;

/**
 * Every power with a diplomacy marker in `state`.  A032 lets the UK and France
 * each keep one marker in The South during the American Civil War; all other
 * spaces stay single-marker and read the primary `diplomacy` slot.
 */
export const diplomacyHolders = (state: SpaceState): Power[] => {
  const holders: Power[] = [];
  if (isPower(state.diplomacy)) holders.push(state.diplomacy);
  for (const power of state.diplomacyExtra ?? []) {
    if (isPower(power) && !holders.includes(power)) holders.push(power);
  }
  return holders;
};

/** Add a diplomacy marker, filling the primary slot first and then A032's extra slots. */
export const addDiplomacyMarker = (state: SpaceState, power: Power): void => {
  if (!isPower(state.diplomacy)) {
    state.diplomacy = power;
    return;
  }
  if (state.diplomacy === power) return;
  const extra = (state.diplomacyExtra ?? []).filter((holder) => holder !== power);
  extra.push(power);
  state.diplomacyExtra = extra;
};

/** Remove one diplomacy marker, promoting a remaining extra holder to the primary slot. */
export const removeDiplomacyMarker = (state: SpaceState, power: Power): boolean => {
  if (state.diplomacy === power) {
    const remaining = (state.diplomacyExtra ?? []).filter((holder) => holder !== power);
    state.diplomacy = remaining[0] ?? null;
    state.diplomacyExtra = remaining.length > 1 ? remaining.slice(1) : undefined;
    return true;
  }
  const extra = state.diplomacyExtra ?? [];
  if (!extra.includes(power)) return false;
  const remaining = extra.filter((holder) => holder !== power);
  state.diplomacyExtra = remaining.length > 0 ? remaining : undefined;
  return true;
};

/** Remove every diplomacy marker from a space (alliance, control, events). */
export const clearDiplomacyMarkers = (state: SpaceState): void => {
  state.diplomacy = null;
  state.diplomacyExtra = undefined;
};

/** 12.5.3: the space a minor's marker must sit on while it holds the space sharing its name. */
export const minorNamesakeSpace = (G: ImperialElegyState, minor: string): SpaceId | null => {
  const mapped = MINOR_POWER_HOMES[minor];
  if (mapped !== undefined && G.spaces[mapped]?.control === minor) return mapped;
  // A minor that gained independence during play (Poland, Ireland) carries an `independentHome` stamp instead of a `MINOR_POWER_HOMES` row.
  for (const [id, state] of Object.entries(G.spaces)) {
    if (state.control === minor && state.independentHome?.power === minor) return id;
  }
  // Otherwise fall back to the space that prints the minority's own flag.
  for (const [id, def] of Object.entries(SPACES)) {
    if (def.minorHome === minor && G.spaces[id]?.control === minor) return id;
  }
  return null;
};

/**
 * 4.8 / 12.8: one alliance is one physical ally marker, printed on the space that
 * shares the minor's name while the minor holds that space ("otherwise, it is the
 * player's choice").  The engine writes `ally` on every space the minor controls
 * (`applyMinorAidAlliance`, `realignMinor`) so the alliance reads from any of them;
 * the map must still draw the counter once.
 */
export const allyMarkerHere = (G: ImperialElegyState, space: SpaceId): boolean => {
  const state = G.spaces[space];
  if (!state || state.ally === null || state.ally === undefined) return false;
  const control = state.control;
  if (control === null || control === undefined || isPower(control)) return true;
  if (!isMinorPowerOwner(control)) return true;
  // A minor that lost its namesake space has no printed home to put the marker on;
  // 12.8 leaves the space to the player, and the map picks the first it still holds.
  const namesake = minorNamesakeSpace(G, control);
  if (namesake !== null) return namesake === space;
  const first = Object.keys(SPACES).find((id) => G.spaces[id]?.control === control && G.spaces[id]?.ally === state.ally);
  return first === undefined || first === space;
};

/** 4.6.2 + 12.5.3: does a *minor* power control this space right now? */
export const isMinorPowerSpace = (G: ImperialElegyState, space: SpaceId): boolean => {
  const control = G.spaces[space]?.control;
  return control !== null && control !== undefined && isMinorPowerOwner(control);
};

export const diplomacyPlacementProblem = (
  G: ImperialElegyState,
  space: SpaceId,
  power?: Power,
): DiplomacyProblem | null => {
  if (SPACES[space] === undefined || G.spaces[space] === undefined) return "unknown-space";
  if (isIndependentIndia(G, space)) return "independent-india";
  const state = G.spaces[space];
  const holders = diplomacyHolders(state);
  // 12.5.3: one marker per space, whoever it belongs to.  A032's exception
  // lets the UK and France each keep one in The South while the ACW is in
  // effect, so one of those two does not block the other (nor itself twice).
  if (holders.length > 0) {
    const sharedSouth = space === "the-south" && americanCivilWarInEffect(G)
      && power !== undefined && (power === "UK" || power === "FR")
      && !holders.includes(power)
      && holders.every((holder) => holder === "UK" || holder === "FR");
    if (!sharedSouth) return "already-marked";
  }
  // 12.5.3's special cases come before the general minor-power test: the South is a US space, and Japan is a minor power not yet in play.
  if (space === "the-south") return americanCivilWarInEffect(G) ? null : "the-south";
  if (space === "japan" && !japanInPlay(G)) return "japan-not-in-play";
  // Qing China is "all spaces containing the Qing flag".
  if (SPACES[space].minorHome === "Qing China") return "qing-china";
  if (!isMinorPowerSpace(G, space)) return "not-minor-power";
  const minor = state.control as string;
  const namesake = minorNamesakeSpace(G, minor);
  if (namesake !== null && namesake !== space) return "minor-home-space";
  return null;
};

/** Why a minor alliance cannot be placed, or null when it can. */
export type MinorAllianceProblem =
  | "unknown-space"
  | "independent-india"
  | "not-minor-power"
  | "needs-diplomacy"
  | "allied-elsewhere"
  | "already-allied"
  | "ally-limit";

export const minorAllianceProblem = (
  G: ImperialElegyState,
  power: Power,
  space: SpaceId,
): MinorAllianceProblem | null => {
  if (SPACES[space] === undefined || G.spaces[space] === undefined) return "unknown-space";
  if (isIndependentIndia(G, space)) return "independent-india";
  const state = G.spaces[space];
  // 12.8: the alliance grows out of this player's own diplomacy marker.
  if (!diplomacyHolders(state).includes(power)) return "needs-diplomacy";
  if (!isMinorPowerSpace(G, space)) return "not-minor-power";
  const minor = state.control as string;
  // 12.8: "Each minor power can only be allied with one player."  A marker in another space of the same minor is the same alliance.
  const controller = minorController(G, minor);
  if (controller !== null && controller !== power) return "allied-elsewhere";
  if ((state.ally ?? null) !== null) return "already-allied";
  if (minorAlliesOf(G, power).length >= 5) return "ally-limit";
  return null;
};

/** Why an ally marker cannot be flipped back, or null when it can. */
export type RemoveAllianceProblem = "unknown-space" | "no-ally";

export const removeMinorAllianceProblem = (
  G: ImperialElegyState,
  space: SpaceId,
): RemoveAllianceProblem | null => {
  if (SPACES[space] === undefined || G.spaces[space] === undefined) return "unknown-space";
  return (G.spaces[space].ally ?? null) === null ? "no-ally" : null;
};

/** 12.9.1: remove-alliance costs 3 CP in a port adjacent to a box where the mover has more ships than the minor's ally; a landlocked minor pays 4. */
export const navalSupremacyPort = (G: ImperialElegyState, power: Power, space: SpaceId): SpaceId | null => {
  const state = G.spaces[space];
  if (state === undefined) return null;
  const boxes = SPACES[space]?.ports ?? [];
  if (boxes.length === 0) return null;
  const ally = state.ally;
  if (!isPower(ally)) return null;
  for (const box of boxes) {
    const naval = G.spaces[box]?.units ?? [];
    let mine = 0;
    let theirs = 0;
    for (const id of naval) {
      const owner = G.units[id]?.owner;
      if (owner === power) mine += 1;
      else if (owner === ally) theirs += 1;
    }
    if (mine > theirs) return box;
  }
  return null;
};

/** The remove-alliance cost: 3 CP under 12.9.1's naval supremacy, otherwise 12.9's 4 CP. */
export const removeAllianceCost = (G: ImperialElegyState, power: Power, space: SpaceId): number =>
  navalSupremacyPort(G, power, space) === null ? 4 : 3;

/** Why an influence/diplomacy marker cannot be removed, or null. */
export type RemoveMarkerProblem =
  | "unknown-space"
  | "no-own-marker"
  | "africa-after-berlin"
  | "foreign-unit-present";

/** 12.6: a player may remove its own markers; influence cannot be removed over another player's unit or (after Berlin) in Africa.  Diplomacy markers have neither limit. */
export const removeMarkerProblem = (
  G: ImperialElegyState,
  power: Power,
  space: SpaceId,
): RemoveMarkerProblem | null => {
  if (SPACES[space] === undefined || G.spaces[space] === undefined) return "unknown-space";
  const state = G.spaces[space];
  const removingInfluence = state.influence === power;
  const removingDiplomacy = diplomacyHolders(state).includes(power);
  if (!removingInfluence && !removingDiplomacy) return "no-own-marker";
  if (!removingInfluence) return null;
  if (G.persistent.berlinConference === true && SPACES[space].submap === "africa") {
    return "africa-after-berlin";
  }
  // "a unit belonging to another player": the acting power's own units are fine.
  const foreignUnit = state.units.some((id) => {
    const owner = G.units[id]?.owner;
    return owner !== undefined && isPower(owner) && owner !== power;
  });
  return foreignUnit ? "foreign-unit-present" : null;
};
