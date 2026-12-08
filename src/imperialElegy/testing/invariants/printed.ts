/**
 * B group — printed-rule state.
 *
 * These are the printed rules that a *single state* can adjudicate: a pool it
 * names, a budget it holds, a war it describes, a marker only one power may
 * carry.  Anything that needs the previous state (a deal, a transfer, a
 * resolution) belongs to the `C` group, and anything a card effect may legally
 * override is documented as a known limit in `docs/imperial-elegy/INVARIANTS.md`
 * rather than shipped as an error.
 */
import type {ImperialElegyState, Power, SpaceId, WarState} from "../../types";
import {POWERS} from "../../types";
import {endPhaseOrder} from "../../engine/economy";
import {maxIndustryOf, printedMaxIndustry} from "../../engine/greatWarFlow";
import {isCombatCardId} from "../../engine/combatCards";
import {isTreatyOption} from "../../engine/treatyChoice";
import {violationAt} from "./types";
import type {Invariant, Violation} from "./types";

const at = violationAt;

// ---------------------------------------------------------------------------
// B02 — home-card pools
// ---------------------------------------------------------------------------

export const B02: Invariant = {
  code: "B02",
  rule: "10.4 / 11.1 / 11.2",
  level: "cheap",
  severity: "error",
  title: "a selected home card belongs to its own seat's home-card pool",
  check: (G) => {
    const bad = at(B02);
    const out: Violation[] = [];
    const owner = new Map<string, Power>();
    for (const p of POWERS) {
      const pool: string[] = G.powers[p].homeCards ?? [];
      const seen = new Set<string>();
      pool.forEach((card, index) => {
        if (seen.has(card)) {
          out.push(bad(`powers.${p}.homeCards[${index}]`, card, "each home card once", `${p} lists home card ${card} twice`));
        }
        seen.add(card);
        const previous = owner.get(card);
        if (previous !== undefined && previous !== p) {
          out.push(bad(`powers.${p}.homeCards[${index}]`, card, "one seat's pool", `home card ${card} is in both ${previous} and ${p}`));
        } else {
          owner.set(card, p);
        }
      });
      const selected: string | null = G.powers[p].selectedHomeCard ?? null;
      if (selected !== null && !pool.includes(selected)) {
        out.push(bad(`powers.${p}.selectedHomeCard`, selected, `one of ${p}'s home cards`, `${p} selected home card ${selected}, which is not in its pool`));
      }
    }
    return out;
  },
};

// ---------------------------------------------------------------------------
// B04 — war and Great War budgets
// ---------------------------------------------------------------------------

export const B04: Invariant = {
  code: "B04",
  rule: "12.1 / 14.3 / 26.2",
  level: "cheap",
  severity: "error",
  title: "war and Great War budgets are non-negative whole CP",
  check: (G) => {
    const bad = at(B04);
    const out: Violation[] = [];
    const check = (value: number | undefined, path: string) => {
      if (value === undefined) return;
      if (!Number.isInteger(value) || value < 0) out.push(bad(path, value, "a whole number >= 0", `${path} is ${String(value)}`));
    };
    for (const p of POWERS) {
      check(G.powers[p].warBudget, `powers.${p}.warBudget`);
      check(G.powers[p].gwBudget, `powers.${p}.gwBudget`);
    }
    const budgets = (war: WarState | null | undefined, path: string) => {
      for (const [power, value] of Object.entries(war?.budgets ?? {})) check(value, `${path}.budgets.${power}`);
    };
    budgets(G.war, "war");
    (G.wars ?? []).forEach((war, index) => budgets(war, `wars[${index}]`));
    return out;
  },
};

// ---------------------------------------------------------------------------
// B07 — a war describes two legal, disjoint sides
// ---------------------------------------------------------------------------

const warViolations = (G: ImperialElegyState, war: WarState, path: string, out: Violation[]): void => {
  const bad = at(B07);
  const isPower = (value: string): value is Power => (POWERS as readonly string[]).includes(value);
  // 15.4.2: `defender` may be a non-player control id ("Serbia", "IT"), so only
  // its allies are checked against the player list.
  for (const side of ["attackerAllies", "defenderAllies"] as const) {
    const seen = new Set<string>();
    (war[side] ?? []).forEach((power, index) => {
      if (!isPower(power)) out.push(bad(`${path}.${side}[${index}]`, power, "a player power", `${path}.${side} lists ${String(power)}`));
      if (seen.has(power)) out.push(bad(`${path}.${side}[${index}]`, power, "each ally once", `${path}.${side} lists ${power} twice`));
      seen.add(power);
    });
  }
  const attackerAllies = new Set(war.attackerAllies ?? []);
  const defenderAllies = new Set(war.defenderAllies ?? []);
  for (const power of attackerAllies) {
    if (defenderAllies.has(power)) out.push(bad(`${path}.attackerAllies`, power, "one side only", `${power} fights on both sides of this war`));
  }
  if (attackerAllies.has(war.attacker)) out.push(bad(`${path}.attackerAllies`, war.attacker, "the attacker is not its own ally", `${war.attacker} is listed among its own allies`));
  if (defenderAllies.has(war.attacker)) out.push(bad(`${path}.defenderAllies`, war.attacker, "the two sides are disjoint", `the attacker ${war.attacker} is also a defender ally`));
  if (isPower(war.defender) && attackerAllies.has(war.defender)) {
    out.push(bad(`${path}.attackerAllies`, war.defender, "the two sides are disjoint", `the defender ${war.defender} is also an attacker ally`));
  }
  const objectives = new Set<string>();
  (war.objectives ?? []).forEach((space: SpaceId, index: number) => {
    if (!G.spaces[space]) out.push(bad(`${path}.objectives[${index}]`, space, "an existing space", `${path} names objective ${String(space)}, which is not on the board`));
    if (objectives.has(space)) out.push(bad(`${path}.objectives[${index}]`, space, "each objective once", `${path} names ${space} twice`));
    objectives.add(space);
  });
  if (war.warAim !== null && !["liberation", "unification", "conquest"].includes(war.warAim)) {
    out.push(bad(`${path}.warAim`, war.warAim, "liberation, unification, conquest or null", `${path}.warAim is ${String(war.warAim)}`));
  }
};

export const B07: Invariant = {
  code: "B07",
  rule: "13.x / 14.x",
  level: "cheap",
  severity: "error",
  title: "a war's sides are legal and disjoint, and its objectives exist",
  check: (G) => {
    const out: Violation[] = [];
    if (G.war) warViolations(G, G.war, "war", out);
    (G.wars ?? []).forEach((war, index) => warViolations(G, war, `wars[${index}]`, out));
    return out;
  },
};

// ---------------------------------------------------------------------------
// B10 — the end phase walks its printed steps once
// ---------------------------------------------------------------------------

export const B10: Invariant = {
  code: "B10",
  rule: "20.1–20.12",
  level: "cheap",
  severity: "error",
  title: "end-phase progress is a cursor into the twelve printed steps",
  check: (G) => {
    const bad = at(B10);
    const out: Violation[] = [];
    const progress = G.endPhase;
    if (!progress) return out;
    const steps = endPhaseOrder().length;
    if (G.phase !== "end") {
      out.push(bad("endPhase", G.phase, "the end phase", `end-phase progress survives outside the end phase (phase ${G.phase})`));
    }
    if (!Number.isInteger(progress.step) || progress.step < 0 || progress.step > steps) {
      out.push(bad("endPhase.step", progress.step, `0..${steps}`, `end-phase step ${String(progress.step)} is outside the printed list`));
    }
    const settled = new Set<string>();
    for (const power of progress.militarismSettled ?? []) {
      if (!(POWERS as readonly string[]).includes(power)) out.push(bad("endPhase.militarismSettled", power, "a player power", `20.1 settled ${String(power)}`));
      if (settled.has(power)) out.push(bad("endPhase.militarismSettled", power, "each power once", `20.1 settled ${power} twice`));
      settled.add(power);
    }
    if (progress.ngDraw && (!Number.isInteger(progress.ngDraw.index) || progress.ngDraw.index < 0 || progress.ngDraw.index > POWERS.length)) {
      out.push(bad("endPhase.ngDraw.index", progress.ngDraw.index, `0..${POWERS.length}`, `20.11 cursor ${String(progress.ngDraw.index)} is out of range`));
    }
    if (progress.alliance) {
      const order = progress.alliance.order ?? [];
      for (const power of order) {
        if (!(POWERS as readonly string[]).includes(power)) out.push(bad("endPhase.alliance.order", power, "a player power", `20.9 resolves ${String(power)}`));
      }
      if (!Number.isInteger(progress.alliance.index) || progress.alliance.index < 0 || progress.alliance.index > order.length) {
        out.push(bad("endPhase.alliance.index", progress.alliance.index, `0..${order.length}`, `20.9 cursor ${String(progress.alliance.index)} is past its order`));
      }
    }
    return out;
  },
};

// ---------------------------------------------------------------------------
// B18 — 29.1 blockade caps industry
// ---------------------------------------------------------------------------

export const B18: Invariant = {
  code: "B18",
  rule: "29.1",
  level: "cheap",
  severity: "error",
  title: "industry never exceeds its blockade maximum, and that maximum never falls below 3",
  check: (G) => {
    const bad = at(B18);
    const out: Violation[] = [];
    for (const p of POWERS) {
      const ps = G.powers[p];
      const printed = printedMaxIndustry(p);
      // `maxIndustryOf` clamps the stored value (29.1's floor of 3 and the
      // printed display maximum), so a bad stored maximum has to be read
      // directly; the clamped value is what industry is compared against.
      const stored = ps.maxIndustry;
      if (stored !== undefined) {
        if (!Number.isInteger(stored) || stored < 3) {
          out.push(bad(`powers.${p}.maxIndustry`, stored, "a whole number >= 3 (29.1's floor)", `${p} industry maximum ${String(stored)} is below the printed floor`));
        } else if (stored > printed) {
          out.push(bad(`powers.${p}.maxIndustry`, stored, `<= ${printed}`, `${p} industry maximum ${stored} exceeds its printed display maximum ${printed}`));
        }
      }
      const cap = maxIndustryOf(G, p);
      if (ps.industry > cap) {
        out.push(bad(`powers.${p}.industry`, ps.industry, `<= ${cap}`, `${p} industry ${ps.industry} is above its blockade maximum ${cap}`));
      }
    }
    return out;
  },
};

// ---------------------------------------------------------------------------
// B22 — national characteristic markers stay with their power
// ---------------------------------------------------------------------------

const CHARACTERISTIC_MARKERS: {field: string; power: Power; numeric?: boolean}[] = [
  {field: "unified", power: "GE"},
  {field: "tsrr", power: "RU"},
  {field: "scorchedEarth", power: "RU"},
  {field: "jihad", power: "OT", numeric: true},
  {field: "indiaStable", power: "UK"},
  {field: "indiaIndependent", power: "UK"},
  {field: "cityOfLight", power: "FR", numeric: true},
  {field: "government", power: "FR"},
];

export const B22: Invariant = {
  code: "B22",
  rule: "33.x",
  level: "cheap",
  severity: "error",
  title: "national-characteristic markers are held only by the power that owns them",
  check: (G) => {
    const bad = at(B22);
    const out: Violation[] = [];
    for (const p of POWERS) {
      const ps = G.powers[p] as unknown as Record<string, unknown>;
      for (const marker of CHARACTERISTIC_MARKERS) {
        const value = ps[marker.field];
        const present = marker.numeric ? typeof value === "number" && value > 0 : value !== undefined && value !== null && value !== false;
        if (present && marker.power !== p) {
          out.push(bad(`powers.${p}.${marker.field}`, value, `only ${marker.power} carries this marker`, `${p} holds ${marker.field} (${String(value)}), a ${marker.power} characteristic`));
        }
      }
    }
    return out;
  },
};

// ---------------------------------------------------------------------------
// The war ledger shared by B23–B26: the live war plus every archived one
// ---------------------------------------------------------------------------

/**
 * Every war the state holds, with the path a report should name.  `G.war` is
 * the one being fought; `G.wars` is history (a settled war, kept for its truce
 * and its 17.0 free-action record).  The B04/B07 checks keep their own loops so
 * their existing reports read unchanged.
 */
const eachWar = (G: ImperialElegyState): [string, WarState][] => {
  const out: [string, WarState][] = [];
  if (G.war) out.push(["war", G.war]);
  (G.wars ?? []).forEach((war, index) => out.push([`wars[${index}]`, war]));
  return out;
};

const WAR_STATUSES = ["warAim", "alliance", "maneuver", "victory", "done"] as const;

// ---------------------------------------------------------------------------
// B23 — a war's status is one of the printed rungs, and history is settled
// ---------------------------------------------------------------------------

/**
 * `WarState.status` is only ever written with a literal from the printed
 * ladder: `createWarState` starts at `"warAim"`, `startWarManeuver` writes
 * `"maneuver"`, the aim step `"alliance"`, the victory/surrender paths
 * `"victory"`, and `demobilizeWar` writes `"done"` *before* it archives the war
 * into `G.wars`.  So an archived war that is not `"done"` is a war that left
 * the board without being settled.
 */
export const B23: Invariant = {
  code: "B23",
  rule: "13.0 / 15.5 / 17.0",
  level: "cheap",
  severity: "error",
  title: "a war's status is a printed rung, and every archived war is settled",
  check: (G) => {
    const bad = at(B23);
    const out: Violation[] = [];
    const statusOf = (value: unknown): value is (typeof WAR_STATUSES)[number] =>
      (WAR_STATUSES as readonly unknown[]).includes(value);
    if (G.war && !statusOf(G.war.status)) {
      out.push(bad("war.status", G.war.status, WAR_STATUSES.join(" / "), `the live war's status is ${String(G.war.status)}`));
    }
    (G.wars ?? []).forEach((war, index) => {
      if (!statusOf(war.status)) {
        out.push(bad(`wars[${index}].status`, war.status, WAR_STATUSES.join(" / "), `archived war ${index} has status ${String(war.status)}`));
      } else if (war.status !== "done") {
        out.push(bad(`wars[${index}].status`, war.status, "done", `archived war ${index} is not settled (status ${war.status})`));
      }
    });
    return out;
  },
};

// ---------------------------------------------------------------------------
// B24 — a truce is a whole number of turns from 0 to 2
// ---------------------------------------------------------------------------

/**
 * `truceTurns` is written in exactly three places: `createWarState` (2),
 * `applyVictoryOutcome` (1 for a white peace, 2 otherwise — 16.3/17.0), and
 * 20.7's `Math.max(0, … - 1)` decrement.  There is no other writer, so a value
 * outside 0..2 is a stray write, and a fractional one could never come from a
 * countdown.
 */
export const B24: Invariant = {
  code: "B24",
  rule: "16.3 / 17.0 / 20.7",
  level: "cheap",
  severity: "error",
  title: "a war's truce counter is a whole number of turns from 0 to 2",
  check: (G) => {
    const bad = at(B24);
    const out: Violation[] = [];
    for (const [path, war] of eachWar(G)) {
      const value = war.truceTurns;
      if (!Number.isInteger(value) || value < 0 || value > 2) {
        out.push(bad(`${path}.truceTurns`, value, "a whole number 0..2", `${path}.truceTurns is ${String(value)}`));
      }
    }
    return out;
  },
};

// ---------------------------------------------------------------------------
// B25 — a war's classified outcome is one of the printed values
// ---------------------------------------------------------------------------

const VICTORY_PRIMARY_KINDS = ["major", "normal", "defensive", "negotiated", "whitePeace"] as const;
const WAR_SIDES = ["attacker", "defender"] as const;

export const B25: Invariant = {
  code: "B25",
  rule: "15.5 / 16.1",
  level: "cheap",
  severity: "error",
  title: "a war's victor and victory classification are printed values",
  check: (G) => {
    const bad = at(B25);
    const out: Violation[] = [];
    for (const [path, war] of eachWar(G)) {
      if (war.victor !== null && !(WAR_SIDES as readonly unknown[]).includes(war.victor)) {
        out.push(bad(`${path}.victor`, war.victor, "attacker, defender or null", `${path}.victor is ${String(war.victor)}`));
      }
      // Optional: absent on wars created before the field existed, and on a
      // war that has not been classified yet.  Present, it must be a printed
      // `PrimaryVictoryKind` — `applyVictoryOutcome` copies the classification
      // straight into it.
      if (war.victoryPrimary !== undefined && !(VICTORY_PRIMARY_KINDS as readonly unknown[]).includes(war.victoryPrimary)) {
        out.push(bad(`${path}.victoryPrimary`, war.victoryPrimary, VICTORY_PRIMARY_KINDS.join(" / "), `${path}.victoryPrimary is ${String(war.victoryPrimary)}`));
      }
    }
    return out;
  },
};

// ---------------------------------------------------------------------------
// B26 — treaty options are printed options, each chosen at most once
// ---------------------------------------------------------------------------

/**
 * 16.2: the five printed treaty options, each usable at most once per war.
 * `canApplyTreaty` rejects an option already in `war.treaties` before
 * `applyTreaty` appends to both `treaties` and `treatyTargets`, so a repeat is
 * provably impossible through the engine; a save or a card path that wrote one
 * directly is what this catches.
 */
export const B26: Invariant = {
  code: "B26",
  rule: "16.2",
  level: "cheap",
  severity: "error",
  title: "a war's treaty options are printed, and each is chosen at most once",
  check: (G) => {
    const bad = at(B26);
    const out: Violation[] = [];
    for (const [path, war] of eachWar(G)) {
      const seen = new Set<string>();
      (war.treaties ?? []).forEach((option, index) => {
        if (!isTreatyOption(option)) {
          out.push(bad(`${path}.treaties[${index}]`, option, "a printed treaty option", `${path}.treaties holds ${String(option)}, which is not a printed option`));
        }
        if (seen.has(option)) {
          out.push(bad(`${path}.treaties[${index}]`, option, "each option once per war", `${path} chooses ${option} twice`));
        }
        seen.add(option);
      });
      const seenTargets = new Set<string>();
      (war.treatyTargets ?? []).forEach((entry, index) => {
        if (!isTreatyOption(entry.option)) {
          out.push(bad(`${path}.treatyTargets[${index}].option`, entry.option, "a printed treaty option", `${path}.treatyTargets holds ${String(entry.option)}, which is not a printed option`));
        }
        if (seenTargets.has(entry.option)) {
          out.push(bad(`${path}.treatyTargets[${index}].option`, entry.option, "each option once per war", `${path}.treatyTargets lists ${entry.option} twice`));
        }
        seenTargets.add(entry.option);
      });
    }
    return out;
  },
};

// ---------------------------------------------------------------------------
// B27 — the Great War's two alliances partition the belligerents
// ---------------------------------------------------------------------------

/**
 * 25.2 forms the alliances, 29.3 lets a neutral join one, and 30.1 removes an
 * eliminated power from both the alliance and the belligerent list in the same
 * write.  So the two alliance lists stay disjoint, both stay inside the
 * belligerents, and neither holds a power still listed as neutral.  (A15
 * already checks that each list is made of player powers and that no power is
 * both belligerent and neutral; this check asserts the partition itself.)
 */
export const B27: Invariant = {
  code: "B27",
  rule: "25.2 / 29.3",
  level: "cheap",
  severity: "error",
  title: "the two Great War alliances are disjoint, inside the belligerents, and never neutral",
  check: (G) => {
    const gw = G.gw;
    if (!gw) return [];
    const bad = at(B27);
    const out: Violation[] = [];
    const te = new Set(gw.te ?? []);
    const ta = new Set(gw.ta ?? []);
    const belligerents = new Set(gw.belligerents ?? []);
    const neutrals = new Set(gw.neutrals ?? []);
    for (const power of te) {
      if (ta.has(power)) out.push(bad("gw.ta", power, "disjoint alliances", `${power} is in both the Triple Entente and the Triple Alliance`));
      if (!belligerents.has(power)) out.push(bad("gw.te", power, "a belligerent power", `${power} is in the Triple Entente but not a belligerent`));
      if (neutrals.has(power)) out.push(bad("gw.neutrals", power, "an alliance-free neutral", `${power} is listed as neutral but sits in the Triple Entente`));
    }
    for (const power of ta) {
      if (!belligerents.has(power)) out.push(bad("gw.ta", power, "a belligerent power", `${power} is in the Triple Alliance but not a belligerent`));
      if (neutrals.has(power)) out.push(bad("gw.neutrals", power, "an alliance-free neutral", `${power} is listed as neutral but sits in the Triple Alliance`));
    }
    return out;
  },
};

// ---------------------------------------------------------------------------
// B28 — 26.1's in-front combat cards are one copy each, in front of a player
// ---------------------------------------------------------------------------

/**
 * 26.1: a played GW-03/GW-04 sits in front of a player (facedown, or faceup
 * after the next planning step's flip).  `placeGwCombatCardFaceDown` keys the
 * list by `cardId` — it reuses the existing entry rather than adding a second
 * copy — and the gift path only moves an entry's holder, so a duplicate card id
 * or a non-combat-card id cannot come from the engine.
 */
export const B28: Invariant = {
  code: "B28",
  rule: "26.1",
  level: "cheap",
  severity: "error",
  title: "a Great War combat card in front of a player is one real card, once",
  check: (G) => {
    const cards = G.gw?.combatCardsInFront;
    if (!cards) return [];
    const bad = at(B28);
    const out: Violation[] = [];
    const seen = new Set<string>();
    cards.forEach((entry, index) => {
      if (!isCombatCardId(entry.cardId)) {
        out.push(bad(`gw.combatCardsInFront[${index}].cardId`, entry.cardId, "a Great War combat card", `in-front card ${String(entry.cardId)} is not a combat card`));
      }
      if (!(POWERS as readonly string[]).includes(entry.holder)) {
        out.push(bad(`gw.combatCardsInFront[${index}].holder`, entry.holder, "a player power", `in-front card ${String(entry.cardId)} sits in front of ${String(entry.holder)}, not a player`));
      }
      if (typeof entry.faceup !== "boolean") {
        out.push(bad(`gw.combatCardsInFront[${index}].faceup`, entry.faceup, "true or false", `in-front card ${String(entry.cardId)} has faceup ${String(entry.faceup)}`));
      }
      if (seen.has(entry.cardId)) {
        out.push(bad(`gw.combatCardsInFront[${index}].cardId`, entry.cardId, "each card once", `combat card ${entry.cardId} lies in front of more than one player`));
      }
      seen.add(entry.cardId);
    });
    return out;
  },
};

// ---------------------------------------------------------------------------
// B29 — 27.4's neutral impulses and 27.6's exhaustion queue
// ---------------------------------------------------------------------------

/**
 * 27.4 walks the neutral players one event-only impulse each, in a list built
 * from `POWERS.filter(...)` with a cursor that only advances through it; 27.6
 * queues at most one exhaustion mode on the power that played the card.
 * Neither is pruned when a neutral is later eliminated (the cursor simply skips
 * it), so the check asserts distinct player powers and a cursor inside the
 * list, not membership in `neutrals`.
 */
export const B29: Invariant = {
  code: "B29",
  rule: "27.4 / 27.6",
  level: "cheap",
  severity: "error",
  title: "the neutral-impulse cursor is inside its order, and the exhaustion queue is well-formed",
  check: (G) => {
    const gw = G.gw;
    if (!gw) return [];
    const bad = at(B29);
    const out: Violation[] = [];
    const sequence = gw.neutralImpulses;
    if (sequence) {
      const seen = new Set<string>();
      sequence.order.forEach((power, index) => {
        if (!(POWERS as readonly string[]).includes(power)) {
          out.push(bad(`gw.neutralImpulses.order[${index}]`, power, "a player power", `the neutral impulse order lists ${String(power)}`));
        }
        if (seen.has(power)) {
          out.push(bad(`gw.neutralImpulses.order[${index}]`, power, "each power once", `${power} gets two neutral impulses in one list`));
        }
        seen.add(power);
      });
      if (!Number.isInteger(sequence.index) || sequence.index < 0 || sequence.index > sequence.order.length) {
        out.push(bad("gw.neutralImpulses.index", sequence.index, `0..${sequence.order.length}`, `the neutral impulse cursor is ${String(sequence.index)}`));
      }
    }
    const pending = gw.exhaustionPending;
    if (pending) {
      if (pending.mode !== "stability" && pending.mode !== "vp") {
        out.push(bad("gw.exhaustionPending.mode", pending.mode, "stability or vp", `the queued exhaustion mode is ${String(pending.mode)}`));
      }
      if (!(POWERS as readonly string[]).includes(pending.power)) {
        out.push(bad("gw.exhaustionPending.power", pending.power, "a player power", `the exhaustion queue names ${String(pending.power)}`));
      }
      if (!Number.isInteger(pending.turn) || pending.turn < 0) {
        out.push(bad("gw.exhaustionPending.turn", pending.turn, "a whole GW turn >= 0", `the exhaustion queue is stamped for turn ${String(pending.turn)}`));
      }
    }
    return out;
  },
};

// ---------------------------------------------------------------------------
// B30 — 21.x rebellion records name their own live rebel armies
// ---------------------------------------------------------------------------

/**
 * 21.0/21.1: a rebellion record carries the WoI step and the rebel armies
 * placed under it, and `removeUnit` drops a destroyed rebel from the list (and
 * clears the record when the last one goes).  The one-way claim is what is
 * provable: **a listed id must be a distinct, live `rebelArmy`**.  The reverse
 * is not — campaign setup places a rebel army with no record at all, and an
 * exhausted non-player counter pool can leave a record with no army — and the
 * record's `minor` does not always name the unit's owner (`"Italian Rebels"`
 * vs `REBEL:Italian`), so neither is asserted.
 */
export const B30: Invariant = {
  code: "B30",
  rule: "21.0 / 21.1",
  level: "cheap",
  severity: "error",
  title: "a rebellion's listed rebels are distinct, live rebel armies",
  check: (G) => {
    const bad = at(B30);
    const out: Violation[] = [];
    for (const [space, state] of Object.entries(G.spaces)) {
      const rebellion = state.rebellion;
      if (!rebellion) continue;
      if (rebellion.step !== 0 && rebellion.step !== 1) {
        out.push(bad(`spaces.${space}.rebellion.step`, rebellion.step, "0 or 1", `the WoI marker in ${space} is step ${String(rebellion.step)}`));
      }
      if (typeof rebellion.minor !== "string" || rebellion.minor.length === 0) {
        out.push(bad(`spaces.${space}.rebellion.minor`, rebellion.minor, "a nationality name", `the rebellion in ${space} names no nationality`));
      }
      const seen = new Set<string>();
      (rebellion.rebels ?? []).forEach((id, index) => {
        if (seen.has(id)) {
          out.push(bad(`spaces.${space}.rebellion.rebels[${index}]`, id, "each rebel once", `${space} lists rebel ${id} twice`));
        }
        seen.add(id);
        const unit = G.units[id];
        if (unit === undefined) {
          out.push(bad(`spaces.${space}.rebellion.rebels[${index}]`, id, "a live rebel army", `${space} lists rebel ${id}, which is not on the board`));
        } else if (unit.kind !== "rebelArmy") {
          out.push(bad(`spaces.${space}.rebellion.rebels[${index}]`, id, "a rebel army", `${space} lists ${id} as a rebel, but it is a ${unit.kind}`));
        }
      });
    }
    return out;
  },
};

// ---------------------------------------------------------------------------
// B31 — a listed rebel still stands in the space that lists it
// ---------------------------------------------------------------------------

/**
 * The space half of B30's claim is a `warn`: every creation site places the
 * army in the space it records, and the paths that remove a rebel army go
 * through `removeUnit`, which also unlists it — but a future path that *moves*
 * one (a displacement, a forced retreat) would not rewrite the record, and the
 * census is where that has to be learned rather than guessed.
 */
export const B31: Invariant = {
  code: "B31",
  rule: "21.0",
  level: "cheap",
  severity: "warn",
  title: "a rebellion's listed rebels stand in that very space",
  check: (G) => {
    const bad = at(B31);
    const out: Violation[] = [];
    for (const [space, state] of Object.entries(G.spaces)) {
      for (const [index, id] of (state.rebellion?.rebels ?? []).entries()) {
        const unit = G.units[id];
        if (unit === undefined || unit.kind !== "rebelArmy") continue;
        if (unit.space !== space) {
          out.push(bad(`spaces.${space}.rebellion.rebels[${index}]`, id, `a rebel army in ${space}`, `${space} lists rebel ${id}, which stands in ${String(unit.space)}`));
        }
      }
    }
    return out;
  },
};

export const PRINTED: readonly Invariant[] = [B02, B04, B07, B10, B18, B22, B23, B24, B25, B26, B27, B28, B29, B30, B31];
