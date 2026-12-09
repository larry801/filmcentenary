/**
 * The content signature of the 3D table's unit layer (pure, no three.js).
 *
 * `TableScene.syncTokens` rebuilds the standee batches only when the drawn
 * stacks change.  The signature has to cover **every** field that decides what
 * a standee looks like: two units with the same id/space/steps still paint
 * differently if one is an army and the other a squadron, or if one changed
 * owner (a captured counter), or if its step loss flips the printed face.
 *
 * Keeping it pure is what lets a suite pin that list without a WebGL context.
 */
import type {Unit} from "../../types";

/** One unit's contribution to the signature, in a fixed field order. */
const unitKey = (unit: Unit): string => [
  unit.id,
  unit.space ?? "-",
  unit.kind,
  unit.owner,
  unit.steps,
  // Sea/land is not part of the printed face, but it is part of how a counter
  // stands; `stackSummary` also derives `reduced` from `steps`, so carrying the
  // flag here keeps this in step with what the layer actually draws.
  unit.naval === true ? "n" : "l",
  // The printed army face changes with the family, even when id, space,
  // owner and steps stay the same (a captured/relabelled counter).
  unit.flags?.indian === true ? "i" : unit.flags?.cw === true ? "c" : unit.flags?.firstArmy === true ? "f" : "-",
  // The Ottoman Turkish/Arab split is a separate field so an Indian flag on a
  // captured counter cannot mask the Arab face.
  unit.flags?.arab === true ? "a" : "-",
].join(":");

/**
 * A stable, order-independent signature for the whole unit map.
 *
 * `sort` is on the strings, so two states with the same units in a different
 * insertion order produce the same signature and the layer is not rebuilt.
 */
export const unitsSignature = (units: Iterable<Unit>): string =>
  [...units].map(unitKey).sort().join(",");
