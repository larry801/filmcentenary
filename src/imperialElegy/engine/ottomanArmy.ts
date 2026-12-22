/**
 * The two kinds of Ottoman standing army.  33.6 Ottoman Manpower: Turkish armies
 * are built only in keys without a minority nationality, Arab armies only in
 * Arab keys (including Egypt), and the manpower tracks are separate.  The engine
 * stores the distinction as `flags.arab`; this module names it so the recruit
 * gate, counter pool and display layers agree.
 */
import type {UnitIdentity} from "../types";

/** The two standing-army families of the Ottoman Empire. */
export type OttomanArmyFlavor = "turkish" | "arab";

/** The display/counter flavour of an OT army or reserve army, or null. */
export const ottomanArmyVariantOf = (unit: UnitIdentity): OttomanArmyFlavor | null => {
  if (unit.owner !== "OT") return null;
  if (unit.kind !== "army" && unit.kind !== "reserveArmy") return null;
  return unit.flags?.arab === true ? "arab" : "turkish";
};
