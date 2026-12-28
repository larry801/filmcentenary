/**
 * The three kinds of UK standing army, in one place.
 *
 * The printed chart gives the UK five British armies (one the 1st Army), four Indian
 * armies and one Commonwealth army, and the rules treat them differently at every
 * step: British armies are built in a home *territorial* key and spend British
 * manpower; Indian armies in India or Bengal (12.2) spend colonial manpower; the
 * Commonwealth army is built in Australia/New Zealand or Canada during the Great
 * War only (33.2.1) and also spends colonial manpower.
 *
 * The engine stores the distinction as `flags.indian`, `flags.cw` and
 * `flags.firstArmy` (the 1st Army is a British counter); naming it once here keeps
 * the recruit gate, counter pool and display layers in agreement.
 */
import type {ImperialElegyState, SpaceId, Unit, UnitIdentity} from "../types";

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
export const ukArmyFlavorOf = (unit: UnitIdentity): UkArmyFlavor | null => {
  const variant = ukArmyVariantOf(unit);
  if (variant === null) return null;
  return variant === "first" ? "british" : variant;
};

/** The display variant of an existing unit, or null for a non-UK army. */
export const ukArmyVariantOf = (unit: UnitIdentity): UkArmyVariant | null => {
  if (unit.owner !== "UK" || unit.kind !== "army") return null;
  if (unit.flags?.indian === true) return "indian";
  if (unit.flags?.cw === true) return "cw";
  if (unit.flags?.firstArmy === true) return "first";
  return "british";
};

/**
 * 33.2: the UK has exactly one 1st British Army counter.  Scan every unit,
 * including off-map/reserve entries, so a rebuilt 1st Army is never duplicated.
 */
export const hasFirstArmy = (G: Pick<ImperialElegyState, "units">): boolean =>
  Object.values(G.units).some(
    (unit) =>
      unit.owner === "UK" &&
      unit.kind === "army" &&
      unit.flags?.firstArmy === true &&
      unit.flags?.indian !== true &&
      unit.flags?.cw !== true,
  );

/**
 * When the 1st British Army is absent (never eliminated-and-replaced, or a
 * scenario setup without it), the next new British standing army takes that
 * identity.  Indian and Commonwealth armies are separate families.
 */
export const markFirstArmyIfMissing = (G: Pick<ImperialElegyState, "units">, unit: Unit): void => {
  if (unit.owner !== "UK" || unit.kind !== "army") return;
  if (unit.flags?.indian === true || unit.flags?.cw === true) return;
  if (hasFirstArmy(G)) return;
  unit.flags = {...(unit.flags ?? {}), firstArmy: true};
};
