/**
 * The three kinds of UK standing army, in one place.
 *
 * The printed counter chart gives the UK five British armies (one of them the
 * 1st Army), four Indian armies and one Commonwealth army.  The rules treat
 * them differently at every step:
 *
 *   - British armies are built in a home *territorial* key and spend British
 *     manpower;
 *   - Indian armies are built in India or Bengal and spend colonial manpower;
 *   - the Commonwealth army is built in Australia/New Zealand or Canada during
 *     the Great War only, and also spends colonial manpower.
 *
 * The engine stores the distinction on the unit as `flags.indian`, `flags.cw`
 * and `flags.firstArmy` (the 1st Army is a British counter).  This module names
 * the distinction once so the recruit gate, the counter pool and the display
 * layers cannot disagree about which army a counter is.
 */
import type {SpaceId, Unit} from "../types";

/** The counter families a UK standing army can belong to. */
export type UkArmyFlavor = "british" | "indian" | "cw";

/** The display flavour: the 1st Army is a British counter with its own face. */
export type UkArmyVariant = UkArmyFlavor | "first";

/** 12.2: "Indian armies must be built in either India or Bengal." */
export const INDIAN_ARMY_SPACES: readonly SpaceId[] = ["india", "bengal"] as const;

/** 33.2.1: the CW army is built in Australia/New Zealand or Canada, during the GW. */
export const CW_ARMY_SPACES: readonly SpaceId[] = ["australia-new-zealand", "canada"] as const;

export const isIndianArmySpace = (space: SpaceId | null | undefined): boolean =>
  space !== null && space !== undefined && INDIAN_ARMY_SPACES.includes(space);

export const isCwArmySpace = (space: SpaceId | null | undefined): boolean =>
  space !== null && space !== undefined && CW_ARMY_SPACES.includes(space);

/** The counter flavour of an existing unit, or null for a non-UK army. */
export const ukArmyFlavorOf = (unit: Unit): UkArmyFlavor | null => {
  const variant = ukArmyVariantOf(unit);
  if (variant === null) return null;
  return variant === "first" ? "british" : variant;
};

/** The display variant of an existing unit, or null for a non-UK army. */
export const ukArmyVariantOf = (unit: Unit): UkArmyVariant | null => {
  if (unit.owner !== "UK" || unit.kind !== "army") return null;
  if (unit.flags?.indian === true) return "indian";
  if (unit.flags?.cw === true) return "cw";
  if (unit.flags?.firstArmy === true) return "first";
  return "british";
};
