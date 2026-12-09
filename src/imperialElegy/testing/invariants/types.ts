/**
 * Invariant vocabulary: a *violation* is one observed break of one numbered constraint,
 * following `docs/imperial-elegy/INVARIANTS.md` (`A` structural, `B` printed-rule state,
 * `C` transition, `D` protocol, `E` terminal).
 *
 * `level` `cheap` runs after every action, `full` at phase boundaries. `severity` `error`
 * fails the strict gate; `warn` is a state the rules permit transiently (5.5.3) or an
 * incomplete check, reported but never gating.
 */
import type {ImperialElegyState} from "../../types";

export type CheckLevel = "cheap" | "full";

export type Severity = "error" | "warn";

export interface Violation {
  /** Catalog id, e.g. `A01`. */
  code: string;
  /** Printed rule citation, e.g. `9.x / 10.x`. */
  rule: string;
  severity: Severity;
  /** Where in `G` the break is visible, e.g. `powers.GE.hand[2]`. */
  path: string;
  /** The offending value. */
  observed: unknown;
  /** What the printed constraint requires. */
  expected: string;
  /** One sentence for a report line. */
  msg: string;
}

export interface CheckContext {
  level: CheckLevel;
  /** The state before the action; the `C` checks compare the two and no-op without it. */
  before?: ImperialElegyState;
  /**
   * The action was refused, so the state must be byte-identical; only `C01` reads it.
   * Absent means "not known to be refused", never "accepted".
   */
  refused?: boolean;
  /** `G` follows a phase change, where whole-state work (A16's JSON round trip) is worth it. */
  phaseBoundary: boolean;
}

export interface Invariant {
  code: string;
  rule: string;
  level: CheckLevel;
  severity: Severity;
  title: string;
  check(G: ImperialElegyState, ctx: CheckContext): Violation[];
}

/** Bind a violation factory to one catalog entry. */
export const violationAt = (inv: Invariant) =>
  (path: string, observed: unknown, expected: string, msg: string): Violation => ({
    code: inv.code,
    rule: inv.rule,
    severity: inv.severity,
    path,
    observed,
    expected,
    msg,
  });
