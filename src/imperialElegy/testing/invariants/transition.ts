/**
 * C group — transition (before/after).
 *
 * Every check compares the state an action *produced* against the state it ran on
 * (`CheckContext.before`); a direct `checkAll(G)` call passes none, so each is a silent
 * no-op unless a before state is present, which keeps `invariants.test.ts` and the card
 * sweeps working unchanged.
 *
 * All are `cheap` (two states read, nothing else), so the harness pays for them after
 * every dispatched action.  `C01`'s deep comparison runs only for a refused action, and
 * even then a shallow identity/length/signature pass decides before serialization.
 *
 * The group starts as `warn`: a fresh check's false-positive rate is unknown until a full
 * census.  Promote to `error` (the baseline ratchets it) once the census shows only real
 * breaks; `E01`–`E06` are terminal and ship as `error`.
 */
import type {ImperialElegyState, Power} from "../../types";
import {POWERS} from "../../types";
import {campaignWindow} from "../../engine/scenario";
import {violationAt} from "./types";
import type {CheckContext, Invariant, Violation} from "./types";

const at = violationAt;

/**
 * A cheap "is this the same state" test: `JSON.stringify` of a 200 KB state per step
 * would defeat a cheap check, so the fast fields are compared first and the deep
 * comparison is only paid when they all agree — the refused-move case.
 */
const sameState = (before: ImperialElegyState, after: ImperialElegyState): boolean => {
  if (after === before) return true;
  if (before.nextLogId !== after.nextLogId) return false;
  if (before.cpRemaining !== after.cpRemaining) return false;
  if (before.turn !== after.turn) return false;
  if (before.phase !== after.phase) return false;
  if (before.activePower !== after.activePower) return false;
  if ((before.pending?.id ?? null) !== (after.pending?.id ?? null)) return false;
  if ((before.log?.length ?? 0) !== (after.log?.length ?? 0)) return false;
  return JSON.stringify(before) === JSON.stringify(after);
};

/**
 * `sameState` minus the decision stack.  C11 asks whether the action touched
 * *anything else*: if the cheap fields and the deep body agree once `pending` and
 * `pendingStack` are blanked, any id difference is churn.  `sameState` cannot answer
 * that — it returns false the moment a decision id changes, which made C11 unreachable.
 */
const sameExceptDecisions = (before: ImperialElegyState, after: ImperialElegyState): boolean => {
  if (after === before) return true;
  if (before.nextLogId !== after.nextLogId) return false;
  if (before.cpRemaining !== after.cpRemaining) return false;
  if (before.turn !== after.turn) return false;
  if (before.phase !== after.phase) return false;
  if (before.activePower !== after.activePower) return false;
  if ((before.log?.length ?? 0) !== (after.log?.length ?? 0)) return false;
  const was = JSON.stringify({...before, pending: null, pendingStack: []});
  const now = JSON.stringify({...after, pending: null, pendingStack: []});
  return was === now;
};

// ---------------------------------------------------------------------------
// C01 — a refused action leaves the state byte-identical
// ---------------------------------------------------------------------------

/**
 * `INVALID_MOVE` and an unchanged-state dispatch both mean the engine declined the
 * action, whose contract is "nothing happened": no card moved, no CP spent, no decision
 * opened.  boardgame.io guarantees it only for `INVALID_MOVE` (the reducer discards the
 * Immer draft); a move that mutates `G` before bailing out is *not* rolled back, so this
 * check catches a partial write on a refusal path.
 *
 * Population: three engine refusal paths (`resolvePending`, `playCard`, `recruit`)
 * dispatched through the real reducer leave `G` byte-identical, so the contract is
 * measured; the census bots never propose an illegal move, so the in-game count is 0.
 */
export const C01: Invariant = {
  code: "C01",
  rule: "move dispatch",
  level: "cheap",
  severity: "error",
  title: "a refused action leaves the state byte-identical",
  check: (G, ctx: CheckContext) => {
    if (ctx.before === undefined || ctx.refused !== true) return [];
    if (sameState(ctx.before, G)) return [];
    return [at(C01)(
      "G",
      {before: {cpRemaining: ctx.before.cpRemaining, log: ctx.before.log?.length ?? 0, pending: ctx.before.pending?.id ?? null},
        after: {cpRemaining: G.cpRemaining, log: G.log?.length ?? 0, pending: G.pending?.id ?? null}},
      "a refused action changes nothing",
      "the engine refused the action but still wrote to the state",
    )];
  },
};

// ---------------------------------------------------------------------------
// C02 — a card's zone changes at most once per action
// ---------------------------------------------------------------------------

/** Every real card zone, as a map from card id to the zone holding it. */
const cardZoneIndex = (G: ImperialElegyState): Map<string, string> => {
  const index = new Map<string, string>();
  const add = (where: string, cards: readonly string[] | undefined): void => {
    for (const card of cards ?? []) index.set(card, where);
  };
  add("deck", G.deck);
  add("discard", G.discard);
  add("removed", G.removed);
  for (const [decade, cards] of Object.entries(G.delayedCards ?? {})) add(`delayedCards.${decade}`, cards);
  for (const power of POWERS) {
    const state = G.powers[power];
    add(`powers.${power}.hand`, state?.hand);
    add(`powers.${power}.cpChain`, state?.cpChain);
    if (state?.industryCard) add(`powers.${power}.industryCard`, [state.industryCard]);
    if (state?.gwCard) add(`powers.${power}.gwCard`, [state.gwCard]);
    add(`powers.${power}.reminders`, state?.reminders);
  }
  return index;
};

/**
 * 9.x: a removed card is out of the game for good.  Population: A027 Foreign
 * Investment is the one engine path that takes a card out of `removed` (it splices
 * every pile before installing the card as the recipient's industrialization card);
 * that action now logs `industrializeCard` naming the card, and the fixture drives it.
 * The census bots never return a removed card, so the in-game count is 0.
 */
export const C02: Invariant = {
  code: "C02",
  rule: "9.x / 10.x",
  level: "cheap",
  severity: "error",
  title: "a card leaves the removed pile only when the action says so",
  check: (G, ctx: CheckContext) => {
    const before = ctx.before;
    if (before === undefined) return [];
    const was = cardZoneIndex(before);
    const now = cardZoneIndex(G);
    const bad = at(C02);
    const out: Violation[] = [];
    const entries = (G.log ?? []).slice(before.log?.length ?? 0);
    for (const [card, zone] of now) {
      if (was.get(card) !== "removed" || zone === "removed") continue;
      // 9.x: a removed card is out of the game for good.  The printed exceptions
      // (A027 Foreign Investment into an industry slot, 33.4 re-dealing A047) name the
      // card in their own log line, so a return with *no* line naming it is the anomaly.
      const explained = entries.some((entry) => entry.args?.card === card);
      if (explained) continue;
      out.push(bad(`removed.${card}`, zone, "stays in `removed`", `removed card ${card} reappeared in ${zone} with no log entry naming it`));
    }
    return out;
  },
};

// ---------------------------------------------------------------------------
// C03 — the CP wallet grows only by a printed grant
// ---------------------------------------------------------------------------

/**
 * 12.0/14.3: the wallet grows from the played card's CP, an event's printed bonus, or
 * the CP chain's banked card — each a move or decision this check sees.  Card effects
 * that add CP log their card's key (`cardPlayed`, `…Home`, `…NoOffer`), so a bare
 * `cpRemaining += N` with no line is the leak this names.
 */
export const C03: Invariant = {
  code: "C03",
  rule: "12.0 / 14.3",
  level: "cheap",
  severity: "error",
  title: "the CP wallet grows only by a played card, an event or a chain",
  check: (G, ctx: CheckContext) => {
    const before = ctx.before;
    if (before === undefined) return [];
    if (before.phase !== G.phase) return [];
    if (G.cpRemaining <= before.cpRemaining) return [];
    const entries = (G.log ?? []).slice(before.log?.length ?? 0);
    // A played card, a chained card or any effect's own log line explains a grant, as
    // does a change in the open decision (the grant happens inside a resolution the caller
    // cannot see).  The list is deliberately broad: it is a `warn`.
    const explained = entries.some((entry) =>
      entry.args?.cp !== undefined
      || entry.key === "cardPlayed"
      || entry.key === "cpChained"
      || entry.key === "cpChainUsed");
    const decisionChanged = (before.pending?.id ?? null) !== (G.pending?.id ?? null);
    if (explained || decisionChanged) return [];
    return [at(C03)(
      "cpRemaining",
      {before: before.cpRemaining, after: G.cpRemaining, phase: G.phase},
      "growth only alongside a card, an event or a resolving decision",
      `CP grew ${before.cpRemaining} -> ${G.cpRemaining} with no logged grant or decision`,
    )];
  },
};

// ---------------------------------------------------------------------------
// C04 — a battle's losses are accounted against the counters it names
// ---------------------------------------------------------------------------

/**
 * 18.4/18.6: a battle's step losses fall on the counters it committed, and every one
 * removed is recorded — in the live battle's `casualties` while it runs, and in
 * `G.battleReport.attackerUnits`/`defenderUnits` once it ends.  An army or ship that
 * disappears during a battle, in neither record, is an unaccounted loss.
 *
 * Two removals are legal and excluded: an attached EC/EF destroyed *with* an eliminated
 * army (18.6.2 — the counter is destroyed, not a step taken) and anything removed outside
 * the battle's own forces.  Only the committed main force and support are judged.
 */
const STEP_LOSS_KINDS = new Set(["army", "squadron", "dreadnought"]);

export const C04: Invariant = {
  code: "C04",
  rule: "18.4 / 18.6",
  level: "cheap",
  severity: "error",
  title: "a main-force counter removed during a battle is in its casualty record",
  check: (G, ctx: CheckContext) => {
    const before = ctx.before;
    if (before === undefined) return [];
    const battle = before.battle;
    if (battle === null || battle === undefined) return [];
    const committed = new Set<string>([
      ...(battle.mainAttack ?? []),
      ...(battle.mainDefense ?? []),
      ...(battle.supportAttack ?? []).flatMap((entry) => entry.units ?? []),
      ...(battle.supportDefense ?? []).flatMap((entry) => entry.units ?? []),
    ]);
    if (committed.size === 0) return [];
    // 30.1: a power eliminated in the same action loses every counter on the
    // board, battle or not.  Its remaining units are not casualties.
    const eliminatedNow = new Set<string>(
      POWERS.filter((power) => before.powers[power]?.eliminated !== true && G.powers[power]?.eliminated === true),
    );
    const removed = [...committed].filter((id) => {
      const unit = before.units[id];
      return unit !== undefined
        && STEP_LOSS_KINDS.has(unit.kind)
        && G.units[id] === undefined
        && !eliminatedNow.has(String(unit.owner));
    });
    if (removed.length === 0) return [];
    const listed = new Set<string>();
    for (const state of [before, G]) {
      for (const side of ["attacker", "defender"] as const) {
        for (const record of state.battle?.casualties?.[side] ?? []) listed.add(record.unitId);
      }
      for (const record of state.battleReport?.attackerUnits ?? []) listed.add(record.unitId);
      for (const record of state.battleReport?.defenderUnits ?? []) listed.add(record.unitId);
    }
    const bad = at(C04);
    return removed
      .filter((id) => !listed.has(id))
      .map((id) => bad(
        `units.${id}`,
        id,
        "a counter named in the battle's casualties",
        `committed unit ${id} vanished during a battle (${before.battle?.stage} -> ${G.battle?.stage ?? "ended"}) without a casualty record`,
      ));
  },
};

// ---------------------------------------------------------------------------
// C05 / C06 / C07 — the shared "something explains this write" test
// ---------------------------------------------------------------------------

/**
 * True when the action that produced `G` says why it wrote: a new log entry, a decision
 * opened/closed/answered, or (end phase only) a 20.x step advancing — which is what makes
 * 20.10's silent WTT decrease provable.
 *
 * Deliberately not a per-effect whitelist: the census showed a rule-level attribution
 * table would have to name every effect key, and a miss is a false report.
 */
const writeExplained = (G: ImperialElegyState, before: ImperialElegyState): boolean => {
  const entries = (G.log ?? []).slice(before.log?.length ?? 0);
  if (entries.length > 0) return true;
  const decisionChanged = (before.pending?.id ?? null) !== (G.pending?.id ?? null)
    || JSON.stringify(before.pendingStack ?? []) !== JSON.stringify(G.pendingStack ?? []);
  if (decisionChanged) return true;
  const wasStep = before.endPhase?.step ?? null;
  const nowStep = G.endPhase?.step ?? null;
  return wasStep !== nowStep;
};

// ---------------------------------------------------------------------------
// C05 — a power's own tracks move only when something says why
// ---------------------------------------------------------------------------

/**
 * 7.x: stability, manpower, industry and the two secondary manpower/key counts are
 * printed tracks on a player display; they move from a played event, a placed unit or
 * marker, a war resolution or a prep step — every one of which logs.  A track that
 * changes with *no* new log entry is a silent write (a stray `stability -= 1`).
 *
 * Not asserted: which line explains a change — the census (26 silent deltas, all inside
 * an open crisis decision) showed attribution would need a per-effect table.  The key
 * counts are excluded entirely: `recomputeTracks` derives them from the board, and A07
 * checks them against it.  A change with no entry is legal when a decision opens, closes
 * or is answered in the same action: an unseen resolution is writing.
 */
const DIRECT_TRACKS = ["stability", "manpower", "secondaryManpower", "industry"] as const;

export const C05: Invariant = {
  code: "C05",
  rule: "7.x",
  level: "cheap",
  severity: "error",
  title: "a display track changes only alongside a log entry or a decision",
  check: (G, ctx: CheckContext) => {
    const before = ctx.before;
    if (before === undefined) return [];
    if (ctx.refused === true) return []; // C01 owns a refusal's writes
    if (writeExplained(G, before)) return [];
    const bad = at(C05);
    const out: Violation[] = [];
    for (const power of POWERS) {
      for (const track of DIRECT_TRACKS) {
        const was = before.powers[power]?.[track] ?? 0;
        const now = G.powers[power]?.[track] ?? 0;
        if (was === now) continue;
        out.push(bad(
          `powers.${power}.${track}`,
          {before: was, after: now},
          "unchanged, or changed with a log entry or a decision",
          `${power}.${track} moved ${was} -> ${now} with no log entry and no decision change`,
        ));
      }
    }
    return out;
  },
};

// ---------------------------------------------------------------------------
// C06 — world tension moves only when something says why, and never far
// ---------------------------------------------------------------------------

/**
 * 3.7 / 13.3 / 20.10: the World Tension Track moves from a played event (+1, or −1 for
 * the cards that calm Europe), 13.3's war of conquest (+1) and the end phase's 20.10 step
 * (−1); A067 / World's Fair print the one −2.
 *
 * The four *assignments* are out of scope: `outbreakGreatWar` pins 5 and the International
 * Conference and GW setup paths set 4.  A06 bounds the value and E05 owns the terminal
 * shape.  The bound is two because a card whose effect list prints `wtt` twice (Balkan
 * Wars) resolves both, and World's Fair removes two.
 */
const WTT_MAX_STEP = 2;

export const C06: Invariant = {
  code: "C06",
  rule: "3.7 / 13.3 / 20.10",
  level: "cheap",
  severity: "error",
  title: "world tension moves only alongside a log entry, a decision or an end-phase step",
  check: (G, ctx: CheckContext) => {
    const before = ctx.before;
    if (before === undefined) return [];
    if (ctx.refused === true) return []; // C01 owns a refusal's writes
    const was = before.wtt ?? 0;
    const now = G.wtt ?? 0;
    if (was === now) return [];
    // The outbreak's pin to 5 and the conference's reset to 4 are assignments.
    if (G.gw?.active === true && before.gw?.active !== true) return [];
    if (writeExplained(G, before)) {
      // Even an explained move stays inside the printed step sizes.
      if (Math.abs(now - was) <= WTT_MAX_STEP) return [];
      return [at(C06)(
        "wtt",
        {before: was, after: now},
        `at most ${WTT_MAX_STEP} per action`,
        `world tension moved ${was} -> ${now} (${Math.abs(now - was)} steps) in one action`,
      )];
    }
    return [at(C06)(
      "wtt",
      {before: was, after: now},
      "unchanged, or changed with a log entry, a decision or an end-phase step",
      `world tension moved ${was} -> ${now} with no log entry, no decision change and no end-phase step`,
    )];
  },
};

// ---------------------------------------------------------------------------
// C07 — a space's control changes only when something says why
// ---------------------------------------------------------------------------

/**
 * 4.7 / 12.11 / 12.12 / 13.x / 15.3 / 30.x: control moves from pacification, a treaty, an
 * area bid, a colonial transfer, a war's resolution or an elimination — all log.  The
 * only silent writes the census found are inside an open crisis decision, which the
 * shared test accepts.
 *
 * Not asserted: that the new controller holds the space.  Treaty transfers, area bids and
 * `gwColonialTransfer` write control with no unit present, so that rule would fire on
 * legal play.  Cascade writes (tripoli↔benghazi, the Egypt trio) are reported per space.
 */
export const C07: Invariant = {
  code: "C07",
  rule: "4.7 / 12.11 / 12.12 / 13.x / 15.3 / 30.x",
  level: "cheap",
  severity: "error",
  title: "a space changes hands only alongside a log entry or a decision",
  check: (G, ctx: CheckContext) => {
    const before = ctx.before;
    if (before === undefined) return [];
    if (ctx.refused === true) return []; // C01 owns a refusal's writes
    if (writeExplained(G, before)) return [];
    const bad = at(C07);
    const out: Violation[] = [];
    for (const [space, state] of Object.entries(G.spaces ?? {})) {
      const was = before.spaces?.[space]?.control ?? null;
      const now = state.control ?? null;
      if (was === now) continue;
      out.push(bad(
        `spaces.${space}.control`,
        {before: was, after: now},
        "unchanged, or changed with a log entry or a decision",
        `${space} went ${String(was)} -> ${String(now)} with no log entry and no decision change`,
      ));
    }
    return out;
  },
};

// ---------------------------------------------------------------------------
// C08 — an alliance chit moves at most two boxes per action
// ---------------------------------------------------------------------------

/**
 * Rule 8.0: "Moving an alliance chit to an adjacent box on the Alliance Track is called a
 * shift."  The printed sources are 8.2 (one box away from an attacker), 8.3 (both chits
 * one box) and 8.6 (one box, or two on a 10+ differential), so two is the largest move the
 * rules allow in one action.
 *
 * Three engines *place* a chit instead: 25.2.2 puts two powers in opposing committed
 * boxes, 29.3/23.x send a joining neutral straight to a committed box, and 30.1 takes an
 * eliminated power's chit off — each exactly two boxes, so the bound holds for placements
 * too and no per-effect whitelist is needed.
 *
 * What it cannot see: whether the boxes were walked legally (8.4's cap, 8.1.3's committed
 * barrier, a blocked step) — the shift helper's and A12's jobs.
 */
const ALLIANCE_TRACK_ORDER = ["taCommitted", "taAligned", "neutral", "teAligned", "teCommitted"] as const;

const allianceIndex = (box: string | undefined): number =>
  ALLIANCE_TRACK_ORDER.indexOf(box as (typeof ALLIANCE_TRACK_ORDER)[number]);

export const C08: Invariant = {
  code: "C08",
  rule: "8.0 / 8.2 / 8.6",
  level: "cheap",
  severity: "error",
  title: "an alliance chit moves at most two boxes in one action",
  check: (G, ctx: CheckContext) => {
    const before = ctx.before;
    if (before === undefined) return [];
    if (ctx.refused === true) return []; // C01 owns a refusal's writes
      // 25.2.2 places chits as the Great War opens: setup, and the largest legitimate
      // re-arrangement of the match.
    if (G.gw?.active === true && before.gw?.active !== true) return [];
    const bad = at(C08);
    const out: Violation[] = [];
    for (const power of POWERS) {
      const from = before.powers[power]?.alliance;
      const to = G.powers[power]?.alliance;
      if (from === to || from === undefined || to === undefined) continue;
      const was = allianceIndex(from);
      const now = allianceIndex(to);
      if (was < 0 || now < 0) continue;
      const distance = Math.abs(now - was);
      if (distance <= 2) continue;
      out.push(bad(
        `powers.${power}.alliance`,
        {before: from, after: to},
        "at most two boxes",
        `${power} moved ${from} -> ${to} (${distance} boxes) in one action`,
      ));
    }
    return out;
  },
};

// ---------------------------------------------------------------------------
// C09 — a decision's owner may need the pending stage, but the stack grows
//        only by suspending an open decision
// ---------------------------------------------------------------------------

/**
 * An action answers at most one question.  A resolution may legitimately open an
 * intermediate decision and then the next in the same action (a card chain stepping
 * through stages), so *opening* several is normal; *closing* several is not — an action
 * that loses two has resolved or discarded one nobody answered.  The structural checks
 * only prove each remaining decision is well-formed, not that a chain dropped one.
 *
 * Population: 5438 actions closed one decision across 24 runs (six seeds × four
 * modes, 21 201 actions) and none closed two.
 */
const decisionIds = (state: ImperialElegyState): Set<string> => {
  const ids = new Set<string>();
  if (state.pending) ids.add(state.pending.id);
  for (const decision of state.pendingStack ?? []) ids.add(decision.id);
  return ids;
};

export const C09: Invariant = {
  code: "C09",
  rule: "pending",
  level: "cheap",
  severity: "error",
  title: "one action closes at most one decision",
  check: (G, ctx: CheckContext) => {
    const before = ctx.before;
    if (before === undefined) return [];
    const was = decisionIds(before);
    const now = decisionIds(G);
    const closed: string[] = [];
    for (const id of was) if (!now.has(id)) closed.push(id);
    if (closed.length <= 1) return [];
    return [at(C09)(
      "pending",
      {closed, before: [...was], after: [...now]},
      "at most one decision closed per action",
      `a single action closed ${closed.length} decisions (${closed.join(", ")})`,
    )];
  },
};

// ---------------------------------------------------------------------------
// C11 — an unchanged state keeps every decision id
// ---------------------------------------------------------------------------

/**
 * The converse of C01: if the state really did not change (a legal no-op such as a
 * declined redundant choice), the decision stack is part of "did not change".  A move
 * that rewrites a decision id without touching anything else is state churn the
 * structural checks would not see.  `sameExceptDecisions` blanks `pending` and
 * `pendingStack` before the deep compare: `sameState` returns false the moment an id
 * changes, which would skip the one case this check exists for.
 */
export const C11: Invariant = {
  code: "C11",
  rule: "pending",
  level: "cheap",
  severity: "warn",
  title: "an unchanged state keeps every decision id",
  check: (G, ctx: CheckContext) => {
    const before = ctx.before;
    if (before === undefined) return [];
    if (!sameExceptDecisions(before, G)) return [];
    const ids = (state: ImperialElegyState): string[] => [
      state.pending?.id ?? "-",
      ...(state.pendingStack ?? []).map((decision) => decision.id),
    ];
    const was = ids(before);
    const now = ids(G);
    if (was.length === now.length && was.every((id, index) => id === now[index])) return [];
    return [at(C11)(
      "pending",
      {before: was, after: now},
      "identical decision ids",
      "the state did not change but its decision stack did",
    )];
  },
};

// ---------------------------------------------------------------------------
// E01 — a finished game's result names real powers and a reason
// ---------------------------------------------------------------------------

export const E01: Invariant = {
  code: "E01",
  rule: "2.2 / 2.3",
  level: "cheap",
  severity: "error",
  title: "a finished game names real powers and a reason",
  check: (G) => {
    const result = G.result;
    if (result === null || result === undefined) return [];
    const bad = at(E01);
    const out: Violation[] = [];
    const winners: unknown[] = Array.isArray(result.winners) ? result.winners : [];
    for (const [index, winner] of winners.entries()) {
      if (!POWERS.includes(winner as never)) {
        out.push(bad(`result.winners[${index}]`, winner, "a player power", `result names ${String(winner)}, not a player power`));
      }
    }
    if (typeof result.reason !== "string" || result.reason.length === 0) {
      out.push(bad("result.reason", result.reason, "a non-empty reason", "the result has no reason string"));
    }
    return out;
  },
};

// ---------------------------------------------------------------------------
// E02 — no eliminated power is still acting or being asked to act
// ---------------------------------------------------------------------------

export const E02: Invariant = {
  code: "E02",
  rule: "30.1",
  level: "cheap",
  severity: "error",
  title: "an eliminated power is never the active power or the deciding seat",
  check: (G) => {
    const bad = at(E02);
    const out: Violation[] = [];
    for (const power of POWERS) {
      if (G.powers[power]?.eliminated !== true) continue;
      if (G.pending?.power === power) {
        out.push(bad("pending.power", power, "a surviving power", `${power} is eliminated but must still answer ${G.pending.kind}`));
      }
      // 30.1 permits the eliminated power to keep the seat in a *finished* game (the GW
      // winner's tally still names it); only a live phase that would hand it an impulse
      // is a break.
      //
      // 30.0/30.1 also print one live exception: a seat eliminated while its GW impulse
      // was open stays `G.activePower` so it can wind the impulse down with its pass (its
      // position then becomes its alliance's bonus marker).  It is no longer a
      // belligerent and `requireManeuver` refuses it every real action, so the pass is its
      // only move.  The exemption is narrow: GW maneuver, no open decision, already off
      // the belligerents.
      const windingDown =
        G.phase === "gwManeuver" &&
        G.pending === null &&
        G.gw?.active === true &&
        G.gw.belligerents?.includes(power) !== true;
      if ((G.result === null || G.result === undefined) && !windingDown) {
        if (G.activePower === power) {
          out.push(bad("activePower", power, "a surviving power", `${power} is eliminated but is the active power in ${G.phase}`));
        }
      }
    }
    return out;
  },
};

// ---------------------------------------------------------------------------
// E03 — every recorded winner holds the highest recorded score
// ---------------------------------------------------------------------------

/**
 * The campaign and GW paths both record `result.scores` beside `result.winners`.  Two
 * printed exceptions mean the winner is not always the top score: 2.2.2's GW win scores
 * bonus VPs and may leave the victor below a neutral, and the alternate GW pages make the
 * winning alliance win regardless.  So this only asserts what every path shares: a
 * recorded winner has a recorded score, and a victory-type result names someone.
 */
export const E03: Invariant = {
  code: "E03",
  rule: "2.2.1 / 2.2.2",
  level: "cheap",
  severity: "error",
  title: "a finished game records a score for every winner it names",
  check: (G) => {
    const result = G.result;
    if (result === null || result === undefined) return [];
    const scores = (result.scores ?? {}) as Partial<Record<string, number>>;
    const values = POWERS.map((power) => scores[power]).filter((value): value is number => typeof value === "number");
    // The tutorial result records a score line with no winner on purpose
    // (`tutorialNoVp`), so an empty winner list there is not a break.
    if (result.reason === "tutorialNoVp") return [];
    if (values.length === 0) return [];
    const bad = at(E03);
    const out: Violation[] = [];
    const winners: unknown[] = Array.isArray(result.winners) ? result.winners : [];
    if (winners.length === 0) {
      out.push(bad("result.winners", winners, "at least one winner", `result reason ${String(result.reason)} records scores but names no winner`));
    }
    for (const winner of winners) {
      if (typeof scores[winner as string] !== "number") {
        out.push(bad(`result.scores.${String(winner)}`, null, "a recorded score", `winner ${String(winner)} has no score in the result`));
      }
    }
    return out;
  },
};

// ---------------------------------------------------------------------------
// E04 — a finished match leaves no live machinery behind
// ---------------------------------------------------------------------------

/**
 * Once `G.result` is written the match is over; nothing may still be waiting on a seat or
 * a die.  The four writing paths all let the live fields settle first (`finishGame`,
 * `endGreatWar`, `finishScenario`), and a result with an open decision would ask a
 * question the match can no longer answer.
 *
 * Not asserted: Great War cards staying in `powers[].gwCard` — the census keeps them at
 * `gameOver`, they are hidden from non-owners in `playerView`, and 2.2 does not require
 * returning them.
 */
export const E04: Invariant = {
  code: "E04",
  rule: "2.2 / 2.3 / 12.0",
  level: "cheap",
  severity: "error",
  title: "a finished match has no open decision, battle or CP left",
  check: (G) => {
    const result = G.result;
    if (result === null || result === undefined) return [];
    const bad = at(E04);
    const out: Violation[] = [];
    if (G.pending !== null && G.pending !== undefined) {
      out.push(bad("pending", G.pending.kind, "no open decision", `the match has a result but still asks ${G.pending.kind}`));
    }
    if ((G.pendingStack ?? []).length > 0) {
      out.push(bad("pendingStack", G.pendingStack.length, "an empty stack", `the match has a result but keeps ${G.pendingStack.length} suspended decision(s)`));
    }
    if (G.battle !== null && G.battle !== undefined) {
      out.push(bad("battle", G.battle.kind, "no open battle", `the match has a result but a ${G.battle.kind} battle is still open`));
    }
    if (G.cpRemaining !== 0) {
      out.push(bad("cpRemaining", G.cpRemaining, "0", `the match has a result but ${G.cpRemaining} CP are still unspent`));
    }
    return out;
  },
};

// ---------------------------------------------------------------------------
// E05 — the printed end the reason names is the phase the match is in
// ---------------------------------------------------------------------------

/**
 * 2.2 lists the four ways a match ends and the engine names each in `result.reason`.
 * Three are terminal phases: the campaign's last turn ends in `end` (2.2.1, shared with
 * the tutorial and Scenario 4) and the Great War ends in `gameOver` (2.2.2/2.2.3).  A
 * reason disagreeing with the phase means the result was written from a path that does
 * not own it.
 *
 * 2.2.4's auto-victory is the exception: `finishImpulse` writes it while the phase is
 * still `action`.  An unknown reason family is not judged here (E01 still requires it to
 * be non-empty).
 */
export const E05: Invariant = {
  code: "E05",
  rule: "2.2.1 / 2.2.2 / 2.2.3 / 2.2.4",
  level: "cheap",
  severity: "error",
  title: "the end a result names agrees with the phase the match is in",
  check: (G) => {
    const result = G.result;
    if (result === null || result === undefined) return [];
    const reason = typeof result.reason === "string" ? result.reason : "";
    const bad = at(E05);
    const out: Violation[] = [];
    const endOfTurn = /^endOfTurn(\d+)$/.exec(reason);
    if (endOfTurn !== null) {
      if (G.phase !== "end") {
        out.push(bad("phase", G.phase, "end", `result ${reason} was written in the ${G.phase} phase`));
      }
      const last = campaignWindow(G).last;
      if (Number(endOfTurn[1]) !== last) {
        out.push(bad("result.reason", reason, `endOfTurn${last}`, `the result names turn ${endOfTurn[1]}, but this scenario ends on turn ${last}`));
      }
      return out;
    }
    if (reason === "tutorialNoVp") {
      if (G.phase !== "end") {
        out.push(bad("phase", G.phase, "end", "the tutorial's no-VP ending was written outside the end phase"));
      }
      if ((result.winners ?? []).length > 0) {
        out.push(bad("result.winners", result.winners, "no winner", "the tutorial does not count VPs, so it cannot name a winner"));
      }
      return out;
    }
    if (reason.startsWith("noGw:")) {
      if (G.phase !== "end") {
        out.push(bad("phase", G.phase, "end", `result ${reason} was written in the ${G.phase} phase`));
      }
      return out;
    }
    if (reason.startsWith("greatWar:") || reason.startsWith("gwTurnLimit:")) {
      if (G.phase !== "gameOver") {
        out.push(bad("phase", G.phase, "gameOver", `result ${reason} was written in the ${G.phase} phase`));
      }
      return out;
    }
    // 2.2.4 auto-victory (and any reason this catalog does not classify yet)
    // carries no phase claim.
    return out;
  },
};

// ---------------------------------------------------------------------------
// E06 — the public scoreboard is the result's own score line
// ---------------------------------------------------------------------------

/**
 * `G.scores` is the scoreboard every panel reads; `G.result.scores` is the frozen record
 * of the same scoring.  Both are written together (`scoreGame` once), so a disagreement
 * means one was rewritten afterwards — drift E03 cannot see, since it only checks that a
 * winner has *some* number.
 */
export const E06: Invariant = {
  code: "E06",
  rule: "2.2.1",
  level: "cheap",
  severity: "error",
  title: "the scoreboard equals the score line the result recorded",
  check: (G) => {
    const result = G.result;
    if (result === null || result === undefined) return [];
    const recorded = result.scores;
    if (recorded === null || recorded === undefined) return [];
    const recordedValues = POWERS.map((power) => (recorded as Partial<Record<Power, number>>)[power])
      .filter((value): value is number => typeof value === "number");
    // A result saved before the score line existed records no numbers at all;
    // there is nothing to compare then (E03 already exempts the same case).
    if (recordedValues.length === 0) return [];
    if (G.scores === null || G.scores === undefined) return [];
    const bad = at(E06);
    const out: Violation[] = [];
    for (const power of POWERS) {
      const live = G.scores[power];
      const frozen = (recorded as Partial<Record<Power, number>>)[power];
      if (live !== frozen) {
        out.push(bad(`scores.${power}`, {live, frozen}, "the same score", `the scoreboard says ${String(live)} for ${power}, the result says ${String(frozen)}`));
      }
    }
    return out;
  },
};

// ---------------------------------------------------------------------------
// C10 — a unit changes space only when something says why
// ---------------------------------------------------------------------------

/**
 * 5.x / 12.3 / 12.15 / 15.2 / 27.x: a unit leaves or enters a space from a redeployment, a
 * naval move, a march or rail, a GW maneuver, a displacement, a demobilization or a battle
 * result — all log, so a space change with no entry, decision change or end-phase step is a
 * stray write.
 *
 * Not asserted: distance, network or LoC.  12.15 moves an army unlimited distance, 12.3
 * spends an NMP budget, 15.2's rail is industry-limited and 27.x's GW march is
 * adjacent-only; the census found 33 legal non-adjacent land moves.  A03/A08 hold the
 * placement shape.  A reserve entering (`null -> space`) counts: the action logs
 * (`deployedReserves`, `demobilizationFreeAction`).
 */
export const C10: Invariant = {
  code: "C10",
  rule: "5.x / 12.3 / 12.15 / 15.2 / 27.x",
  level: "cheap",
  severity: "error",
  title: "a unit changes space only alongside a log entry or a decision",
  check: (G, ctx: CheckContext) => {
    const before = ctx.before;
    if (before === undefined) return [];
    if (ctx.refused === true) return []; // C01 owns a refusal's writes
    // A unit that did not exist before is a placement, not a move; only units present in
    // both states are compared.
    const bad = at(C10);
    const out: Violation[] = [];
    let explained: boolean | null = null;
    for (const [id, unit] of Object.entries(G.units ?? {})) {
      const prior = before.units?.[id];
      if (prior === undefined) continue;
      const was = prior.space ?? null;
      const now = unit.space ?? null;
      if (was === now) continue;
      if (explained === null) explained = writeExplained(G, before);
      if (explained) break;
      out.push(bad(
        `units.${id}.space`,
        {before: was, after: now},
        "unchanged, or changed with a log entry or a decision",
        `${id} moved ${String(was)} -> ${String(now)} with no log entry and no decision change`,
      ));
    }
    return out;
  },
};

// ---------------------------------------------------------------------------
// C12 — a victory point moves only when something says why
// ---------------------------------------------------------------------------

/**
 * 2.2 / 25.5 / 33.5: a power's `vp` moves from an event's `vp` effect, A110's provisional
 * −1 and outbreak refund, 33.5's Second Rome +2 and 25.5's outbreak goal score — each
 * inside a resolution that logs or opens a decision.  `G.scores` is written only by
 * `finishGame`/`finishScenario`/the GW end, which log `gameOver` or `greatWarEnded`.
 *
 * Population: the game sweep measured 25.5's outbreak score (34 in-loop changes
 * plus 41 in a replay of the setup action, six seats at once, 0 silent) and card
 * writes.  The writers the bots never reach — A110's provisional −1/refund, 33.5's
 * +2 and GW-10's exhaustion vp mode — are exercised directly in
 * `invariants.test.ts`; no card uses the generic `vp` effect, so that path cannot
 * write in a real game today.
 *
 * Not asserted: the arithmetic of `scoreGame` (goal ranks, stability VP) — E06's fixture
 * and the score panel's job.
 */
export const C12: Invariant = {
  code: "C12",
  rule: "2.2 / 25.5 / 33.5",
  level: "cheap",
  severity: "error",
  title: "a victory point and the score line move only alongside a log entry or a decision",
  check: (G, ctx: CheckContext) => {
    const before = ctx.before;
    if (before === undefined) return [];
    if (ctx.refused === true) return []; // C01 owns a refusal's writes
    const bad = at(C12);
    const out: Violation[] = [];
    const scoresChanged = G.scores !== undefined && before.scores === undefined;
    let explained: boolean | null = null;
    const check = (): boolean => {
      if (explained === null) explained = writeExplained(G, before);
      return explained;
    };
    for (const power of POWERS) {
      const was = before.powers[power]?.vp ?? 0;
      const now = G.powers[power]?.vp ?? 0;
      if (was === now) continue;
      if (check()) break;
      out.push(bad(
        `powers.${power}.vp`,
        {before: was, after: now},
        "unchanged, or changed with a log entry or a decision",
        `${power}.vp moved ${was} -> ${now} with no log entry and no decision change`,
      ));
    }
    if (scoresChanged && !check()) {
      out.push(bad(
        "scores",
        G.scores,
        "written alongside a gameOver or greatWarEnded entry",
        "the score line appeared with no log entry and no decision change",
      ));
    }
    return out;
  },
};

export const TRANSITION: readonly Invariant[] = [C01, C02, C03, C04, C05, C06, C07, C08, C09, C10, C11, C12];
export const TERMINAL: readonly Invariant[] = [E01, E02, E03, E04, E05, E06];
