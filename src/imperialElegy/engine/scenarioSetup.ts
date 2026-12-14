/** Scenario setup steps decided after the boards are set: the 1870 FR concession of the Franco-Prussian War (playbook p. 4, six steps) as a FR `PendingDecision`, and the AU National Goal deck edits, run during setup. */

import {Ctx} from "boardgame.io";
import {reviewDefault, snapshotBoard} from "./settlement";
import {ImperialElegyState, Power, POWERS, SpaceId, Unit} from "../types";
import type {ScenarioDef} from "../constant/scenarios/types";
import {SPACES} from "../constant/spaces";
import {GOALS_BY_ID, goalsForPower} from "../constant/goals";
import {log, randomIndex, recomputeTracks, setSpaceControl} from "./rules";
import {shuffle, drawCards} from "./deck";
import {displaceUnitToFriendlyLoc, placeUnit, removeUnit} from "./effects";
import {decision, openDecision, option} from "./pending";
import {buildPointsRemaining} from "./scenario";

/** The scenario's printed goal-deck edits, applied while the decks are built. */
export const applyGoalDeckEdits = (G: ImperialElegyState, def: ScenarioDef, ctx: Ctx): void => {
  for (const edit of def.goalDeck ?? []) {
    const p = G.powers[edit.power];
    if (edit.add !== undefined) {
      const goal = GOALS_BY_ID[edit.add];
      // 2.4: AU has nine NG cards and one of them is only used in the 1870 and
      // 1880 scenarios, so the card is dealt into that power's deck only.
      if (goal !== undefined && goal.power === edit.power && !p.goalDeck.includes(edit.add)) {
        p.goalDeck.push(edit.add);
        log(G, edit.power, "goalDeckAdded", {goal: edit.add});
      }
    }
    if (edit.removeOneOf !== undefined && edit.removeOneOf.length > 0) {
      // "they may remove either A or B": the choice belongs to the power, so the
      // deck keeps both until it answers; recorded as a setup choice below.
      G.flags[`goalChoice:${edit.power}`] = edit.removeOneOf.join(",");
    }
    p.goalDeck = shuffle(ctx, p.goalDeck);
  }
};

/** Resolve the "may remove either A or B" edit during turn 1 prep; `keep` retains both, and only a candidate still in the deck can go. */
export const resolveGoalChoice = (
  G: ImperialElegyState,
  power: Power,
  choice: string,
): boolean => {
  const raw = G.flags[`goalChoice:${power}`];
  if (typeof raw !== "string") return false;
  const candidates = raw.split(",").filter(Boolean);
  if (choice !== "keep" && !candidates.includes(choice)) return false;
  const p = G.powers[power];
  if (choice === "keep") {
    delete G.flags[`goalChoice:${power}`];
    log(G, power, "goalRemovalDeclined", {});
    return true;
  }
  if (!p.goalDeck.includes(choice)) return false;
  p.goalDeck = p.goalDeck.filter((entry) => entry !== choice);
  delete G.flags[`goalChoice:${power}`];
  log(G, power, "goalRemoved", {
    goal: choice,
    kept: candidates.filter((id) => id !== choice).join(","),
    mode: "deckEdit",
  });
  return true;
};

/** Resolve "draw N NGs, keep one, return the rest" (2.4 / 20.11); unkept cards go back so the deck keeps its printed size. */
export const resolveStartingGoal = (
  G: ImperialElegyState,
  power: Power,
  keep: string,
): boolean => {
  const raw = G.powers[power].flags.startingGoalChoices;
  if (typeof raw !== "string") return false;
  const candidates = raw.split(",").filter(Boolean);
  if (!candidates.includes(keep)) return false;
  const p = G.powers[power];
  p.goals.push(keep);
  p.goalDeck.push(...candidates.filter((id) => id !== keep));
  p.flags.startingGoal = keep;
  delete p.flags.startingGoalChoices;
  log(G, power, "goalKept", {goal: keep, returned: candidates.length - 1});
  return true;
};

/** True while a printed goal-deck choice is still waiting for its power. */
export const pendingGoalChoice = (G: ImperialElegyState): {power: Power; candidates: string[]}[] =>
  POWERS.flatMap((power) => {
    const raw = G.flags[`goalChoice:${power}`];
    if (typeof raw !== "string") return [];
    const candidates = raw.split(",").filter(Boolean);
    return candidates.length > 0 ? [{power, candidates}] : [];
  });

// --- 1870 — The Franco-Prussian War ---

/** The six printed adjustments as data, one per numbered step, auditable against the page. */
export interface FrancoPrussianAdjustment {
  /** The numbered printed step (1-6). */
  step: 1 | 2 | 3 | 4 | 5 | 6;
  /** The printed instruction, verbatim. */
  text: string;
}

export const FRANCO_PRUSSIAN_STEPS: FrancoPrussianAdjustment[] = [
  {
    step: 1,
    text:
      "GE: gains control of Alsace-Lorraine, Bavaria, and Saxony. Eliminate the Saxon and Bavarian armies " +
      "and both GE ECs. 1 GE standing army takes a step loss. Set GE territorial keys to 10. Gain a +1 card " +
      "marker. Gain a 2 turn FR truce marker.",
  },
  {
    step: 2,
    text:
      "FR: displace any units in Alsace-Lorraine. eliminate 2 FR standing armies and 1 EC. Set FR territorial " +
      "keys to 8. Gain a -1 card marker. Gain a 2 turn GE truce marker.",
  },
  {
    step: 3,
    text:
      "Alliance Track: place GE in the Triple Alliance (uncommitted) and FR in the committed box of the " +
      "Triple Entente. All other players' markers remain in the neutral box.",
  },
  {
    step: 4,
    text: "Turn Track: place a -1 card marker with a FR control marker on turn 4 of the turn track.",
  },
  {
    step: 5,
    text: "Cards: on the first turn, GE does not select a home card and FR receives one less card.",
  },
  {
    step: 6,
    text: "Turn Sequence: Skip the GE's first impulse (it is assumed they fought the war).",
  },
];

/** True when the live scenario prints the optional Franco-Prussian War. */
export const hasFrancoPrussianWar = (G: ImperialElegyState): boolean =>
  G.scenario === "s1870";

/** Apply "FR concedes the Franco-Prussian War" before the first Prep Phase; idempotent via `persistent`. */
export const applyFrancoPrussianConcession = (
  G: ImperialElegyState,
  ctx: Ctx,
): boolean => {
  if (!hasFrancoPrussianWar(G)) return false;
  if (G.persistent.francoPrussianConceded === true) return false;
  G.persistent.francoPrussianConceded = true;

  // ---------------------------------------------------------------- step 1 GE
  const geSpaces: SpaceId[] = ["alsace-lorraine", "bavaria", "saxony"];
  const start = snapshotBoard(G, ["GE", "FR"], geSpaces, Object.values(G.units)
    .filter(unit => ["GE", "FR", "Bavaria", "Saxony"].includes(unit.owner) && !unit.naval && unit.space).map(unit => unit.id));
  for (const space of geSpaces) {
    setSpaceControl(G, space, "GE");
  }
  // "Eliminate the Saxon and Bavarian armies"
  let geMinorArmies = 0;
  for (const unit of Object.values(G.units)) {
    if (unit.kind !== "minorArmy") continue;
    if (unit.owner !== "Saxony" && unit.owner !== "Bavaria") continue;
    removeUnit(G, unit.id);
    geMinorArmies += 1;
  }
  // "and both GE ECs"
  let geEliteCorps = 0;
  for (const unit of Object.values(G.units)) {
    if (unit.owner === "GE" && unit.kind === "eliteCorps") {
      removeUnit(G, unit.id);
      geEliteCorps += 1;
    }
  }
  // "1 GE standing army takes a step loss" — the reduced step is a loss, so an
  // already-reduced army is destroyed (18.6.2: an army at one step is removed).
  const geArmy = Object.values(G.units)
    .filter((unit) => unit.owner === "GE" && unit.kind === "army")
    .sort((a, b) => String(a.space ?? "").localeCompare(String(b.space ?? "")) || a.id.localeCompare(b.id))[0];
  let geStepLoss = 0;
  if (geArmy !== undefined) {
    if (geArmy.steps > 1) geArmy.steps = 1;
    else removeUnit(G, geArmy.id);
    geStepLoss = 1;
  }
  // "Set GE territorial keys to 10.  Gain a +1 card marker.  Gain a 2 turn FR truce
  // marker."  Keys derive from the board (`engine/rules.ts#recomputeTracks`).  The
  // +1 card marker is applied to the turn-3 opening hand in step 5 below.
  G.flags.francoPrussianGeKeys = 10;
  G.persistent["scenarioTruce:GE:FR"] = 2;

  // --- step 2 FR
  // "displace any units in Alsace-Lorraine": now German, so French units move to the
  // nearest friendly space (5.7); one with no destination is eliminated.
  const alsace = G.spaces["alsace-lorraine"];
  let frDisplaced = 0;
  for (const unitId of [...(alsace?.units ?? [])]) {
    const unit = G.units[unitId];
    if (!unit || unit.owner !== "FR") continue;
    displaceToNearestFriendly(G, unit);
    frDisplaced += 1;
  }
  // "eliminate 2 FR standing armies and 1 EC"
  const frArmies = removeFirstUnits(G, "FR", "army", 2);
  const frEliteCorps = removeFirstUnits(G, "FR", "eliteCorps", 1);
  // "Set FR territorial keys to 8.  Gain a -1 card marker.  Gain a 2 turn GE
  // truce marker."  The -1 card marker is applied to the turn-3 opening hand in
  // step 5 below.
  G.flags.francoPrussianFrKeys = 8;

  // ---------------------------------------------------------------- step 3 track
  // Triple Alliance (uncommitted) / committed Triple Entente.
  G.powers.GE.alliance = "taAligned";
  G.powers.FR.alliance = "teCommitted";
  G.powers.GE.mpit = {te: 0, ta: 1, neutral: 0};
  G.powers.FR.mpit = {te: 1, ta: 0, neutral: 0};

  // --- step 4 turn track
  // The FR marker is already on its display, so only the -1 card marker is new.
  G.flags.francoPrussianTrackMarker = 4;

  // --- step 5 cards
  // "on the first turn, GE does not select a home card and FR receives one less card."
  G.flags.francoPrussianNoHomeCard = "GE";
  G.flags.francoPrussianFrMinusOne = 1;
  // 10.2/10.3: setup dealt the turn-3 hand before FR answered this decision, so
  // the printed +1 (GE) and -1 (FR) card markers are applied to that opening
  // deal now and then discarded; keeping them in `cardMarkers` would make them
  // spill into the turn-4 deal instead.
  const geOpeningDrawn = drawCards(G, ctx, "GE", 1).length;
  let frOpeningReturned = 0;
  const frHand = G.powers.FR.hand;
  if (frHand.length > 0) {
    const [returned] = frHand.splice(randomIndex(ctx, frHand.length), 1);
    if (returned !== undefined) {
      G.deck.push(returned);
      G.deck = shuffle(ctx, G.deck);
      frOpeningReturned = 1;
    }
  }

  // --- step 6 order
  // "Skip the GE's first impulse": the action phase opens with the next seat.
  G.flags.francoPrussianSkipGeImpulse = true;

  // The printed territorial-key totals are board-derived: recompute so the
  // displayed tracks match the board the printed markers just built.
  recomputeTracks(G);

  log(G, "FR", "francoPrussianConcession", {
    geKeys: G.powers.GE.territorialKeys,
    frKeys: G.powers.FR.territorialKeys,
    geSpaces: geSpaces.join(","),
    geMinorArmies,
    geEliteCorps,
    geStepLoss,
    frDisplaced,
    frArmies,
    frEliteCorps,
    geMarker: 1,
    frMarker: -1,
    geOpeningDrawn,
    frOpeningReturned,
    truce: 2,
    geBox: "taAligned",
    frBox: "teCommitted",
    skipGeImpulse: true,
    noHomeCard: "GE",
    frMinusOne: true,
  });
  // The printed steps name effects, not counters: which army takes the step
  // loss and which armies/EC are removed is the engine's deterministic pick.
  reviewDefault(G, "FR", "1870", "concession-affected", undefined, start);
  return true;
};

/** Remove the first `count` units of one kind owned by `power`, in space order. */
const removeFirstUnits = (
  G: ImperialElegyState,
  power: Power,
  kind: Unit["kind"],
  count: number,
): number => {
  const candidates = Object.values(G.units)
    .filter((unit) => unit.owner === power && unit.kind === kind)
    .sort((a, b) => String(a.space ?? "").localeCompare(String(b.space ?? "")) || a.id.localeCompare(b.id));
  let removed = 0;
  for (const unit of candidates.slice(0, count)) {
    removeUnit(G, unit.id);
    removed += 1;
  }
  return removed;
};

/** 5.7 displacement to the nearest friendly space; no destination eliminates the unit, as elsewhere in the engine. */
const displaceToNearestFriendly = (G: ImperialElegyState, unit: Unit): void => {
  const id = displaceUnitToFriendlyLoc(G, unit.id);
  if (id === null) removeUnit(G, unit.id);
};

/** Alternate GW build points (playbook p. 8 step 2): one point on stability or industry; false when none remain. */
export const spendBuildPoint = (
  G: ImperialElegyState,
  power: Power,
  field: "stability" | "industry",
): boolean => {
  const ledger = G.buildPoints;
  if (!ledger) return false;
  const remaining = ledger.remaining?.[power] ?? 0;
  if (remaining <= 0) return false;
  ledger.remaining[power] = remaining - 1;
  ledger.spends.push({power, field});
  if (field === "stability") G.powers[power].stability += 1;
  else G.powers[power].industry += 1;
  log(G, power, "gwBuildPointSpent", {field, remaining: remaining - 1});
  return true;
};

/** Open the next alternate-GW build-point decision; `engine/setup.ts` starts the chain and each answer opens the next until points run out. */
export const openGwBuildPointDecision = (G: ImperialElegyState, ctx?: Ctx): boolean => {
  for (const power of POWERS) {
    const remaining = buildPointsRemaining(G, power);
    if (remaining <= 0) continue;
    openDecision(G, ctx, decision(
      "gwBuildPoint",
      power,
      `Spend a build point (${remaining} left) on stability or industry`,
      [
        option("stability", "Increase stability by 1", undefined, false, "稳定度 +1"),
        option("industry", "Increase industry by 1", undefined, false, "工业 +1"),
      ],
      undefined,
      undefined,
      `花费 1 个建设点（剩余 ${remaining}）提升稳定或工业`,
    ));
    return true;
  }
  return false;
};

/** The spaces a scenario hands to a minor power's control (IMP markers). */
export const applyIndependentMinorMarkers = (G: ImperialElegyState, def: ScenarioDef): number => {
  let applied = 0;
  for (const marker of def.independentMinorMarkers ?? []) {
    const space = G.spaces[marker.space];
    if (!space) continue;
    G.persistent[`independentMinor:${marker.minor}`] = true;
    G.persistent[`impMarker:${marker.space}`] = marker.minor;
    applied += 1;
  }
  return applied;
};

/** The minor power an IMP marker names for a space, if any. */
export const impMarkerOf = (G: ImperialElegyState, space: SpaceId): string | null => {
  const raw = G.persistent?.[`impMarker:${space}`];
  return typeof raw === "string" ? raw : null;
};

/** True when a minor power is printed as independent (IMP) in this scenario. */
export const isIndependentMinor = (G: ImperialElegyState, minor: string): boolean =>
  G.persistent?.[`independentMinor:${minor}`] === true;

/** The prep-phase turn-1 restriction the Franco-Prussian branch installs (the one-card adjustment is applied when FR concedes). */
export const francoPrussianPrepRule = (
  G: ImperialElegyState,
  power: Power,
): {noHomeCard: boolean} => {
  const first = G.turn === 1 || G.turn === scenarioFirstTurnOf(G);
  return {noHomeCard: first && G.flags.francoPrussianNoHomeCard === power};
};

/**
 * 1870 step 4: "place a -1 card marker with a FR control marker on turn 4 of
 * the turn track."  It applies once to FR's turn-4 deal (10.2/10.3) and is then
 * discarded by `prepBegin` with the other card markers.
 */
export const applyFrancoPrussianTurnMarkers = (G: ImperialElegyState): boolean => {
  const markerTurn = Number(G.flags.francoPrussianTrackMarker ?? 0);
  if (markerTurn <= 0 || G.turn !== markerTurn) return false;
  if (G.flags.francoPrussianTurn4Applied === true) return false;
  G.flags.francoPrussianTurn4Applied = true;
  G.powers.FR.cardMarkers -= 1;
  log(G, "FR", "francoPrussianTrackMarker", {
    turn: markerTurn,
    delta: -1,
    cardMarkers: G.powers.FR.cardMarkers,
  });
  return true;
};

/** Settle a skipped home card (1870's "GE does not select a home card") as diplomacy opens, never by refusing a move; `homeChosen` lets the phase close. */
export const settleSkippedHomeCards = (G: ImperialElegyState): Power[] => {
  const skipped: Power[] = [];
  for (const power of POWERS) {
    if (!francoPrussianPrepRule(G, power).noHomeCard) continue;
    if (G.powers[power].flags.homeChosen) continue;
    G.powers[power].flags.homeChosen = true;
    G.flags[`skippedHomeCard:${power}`] = G.turn;
    log(G, power, "homeCardSkipped", {reason: "francoPrussian"});
    skipped.push(power);
  }
  // A skip-marked seat is already "chosen", so the pointer must move past it or the phase waits forever.
  if (skipped.length > 0) {
    const next = POWERS.find((power) => !G.powers[power].flags.homeChosen);
    G.activePower = next ?? G.activePower;
  }
  return skipped;
};

/** The scenario's first campaign turn (kept local to avoid an import cycle). */
const scenarioFirstTurnOf = (G: ImperialElegyState): number =>
  G.scenario === "s1870" ? 3 : G.scenario === "s1880" ? 4 : 1;

/** The first power to take an action-phase impulse in a scenario. */
export const firstImpulsePower = (G: ImperialElegyState): Power =>
  G.flags.francoPrussianSkipGeImpulse === true && G.turn === scenarioFirstTurnOf(G) ? "UK" : "GE";

/** Kept so a caller can pre-place the setup's own units without a cycle. */
export const _scenarioSetupInternals = {goalsForPower, SPACES, drawCards, placeUnit};
