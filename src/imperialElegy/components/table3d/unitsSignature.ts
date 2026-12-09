/**
 * The content signature of the 3D table's unit layer (pure, no three.js). `TableScene.syncTokens`
 * rebuilds batches only when the drawn stacks change, so every field that shapes a standee (kind,
 * owner, step loss, family) is included; purity lets a suite pin it without WebGL.
 */
import type {Unit} from "../../types";

/** One unit's contribution to the signature, in a fixed field order. */
const unitKey = (unit: Unit): string => [
  unit.id,
  unit.space ?? "-",
  unit.kind,
  unit.owner,
  unit.steps,
  // Sea/land shapes how a counter stands; `stackSummary` derives `reduced` from `steps` too.
  unit.naval === true ? "n" : "l",
  // The printed army face changes with the family even when id/space/owner/steps do not.
  unit.flags?.indian === true ? "i" : unit.flags?.cw === true ? "c" : unit.flags?.firstArmy === true ? "f" : "-",
  // A separate field, so an Indian flag on a captured counter cannot mask the Arab face.
  unit.flags?.arab === true ? "a" : "-",
].join(":");

/**
 * A stable, order-independent signature for the whole unit map. The `sort` is on
 * the strings, so a different insertion order yields the same signature.
 */
export const unitsSignature = (units: Iterable<Unit>): string =>
  [...units].map(unitKey).sort().join(",");
