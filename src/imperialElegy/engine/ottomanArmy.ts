/**
 * The two kinds of Ottoman standing army, in one place.
 *
 * 33.6 Ottoman Manpower: "OT has two different types of armies: Turkish and
 * Arab.  Turkish armies must be built in keys that do not contain a minority
 * nationality, while Arab armies can only be built in keys with Arab
 * nationality (this includes Egypt).  OT tracks Arab and Turkish manpower
 * separately."
 *
 * The printed counter chart gives the Ottomans four Turkish standing armies
 * and two Arab standing armies (plus one Turkish and two Arab reserve
 * counters).  The engine stores the distinction as `flags.arab`; this module
 * names it once so the recruit gate, the counter pool and the display layers
 * cannot disagree about which army a counter is.
 */
import type {Unit} from "../types";

/** The two standing-army families of the Ottoman Empire. */
export type OttomanArmyFlavor = "turkish" | "arab";

/** The display/counter flavour of an OT army or reserve army, or null. */
export const ottomanArmyVariantOf = (unit: Unit): OttomanArmyFlavor | null => {
  if (unit.owner !== "OT") return null;
  if (unit.kind !== "army" && unit.kind !== "reserveArmy") return null;
  return unit.flags?.arab === true ? "arab" : "turkish";
};
