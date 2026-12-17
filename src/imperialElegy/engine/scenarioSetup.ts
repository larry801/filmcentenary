/** Scenario setup steps decided after the boards are set: the 1870 FR concession of the Franco-Prussian War (playbook p. 4, six steps) as a FR `PendingDecision`, and the AU National Goal deck edits, run during setup. */

import {Ctx} from "boardgame.io";
import {reviewDefault, snapshotBoard} from "./settlement";
import {AltGwSetupState, ImperialElegyState, Power, POWERS, SpaceId, Unit} from "../types";
import type {ScenarioDef} from "../constant/scenarios/types";
import {SPACES, spaceLabel} from "../constant/spaces";
import {GOALS_BY_ID, goalsForPower} from "../constant/goals";
import {POWER_DEFS} from "../constant/powers";
import {log, randomIndex, recomputeTracks, setSpaceControl} from "./rules";
import {shuffle, drawCards} from "./deck";
import {displaceUnitToFriendlyLoc, placeUnit, removeUnit} from "./effects";
import {decision, openDecision, option} from "./pending";
import {unitKindLabel} from "./unitKind";
import {
  altGwDeployCandidates,
  altGwDeployPlan,
  altGwInventory,
  altGwLandPool,
  altGwNavalPool,
  altGwTurnOrder,
  altGwUncontrolledKeyCandidates,
  buildPointsRemaining,
  placeAltGwInventory,
  placeAltGwInventoryAtPicks,
  scenarioDefOf,
  scenarioFirstTurn,
} from "./scenario";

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
  /** The same instruction in Chinese, for the board's setup decision. */
  textZh: string;
}

export const FRANCO_PRUSSIAN_STEPS: FrancoPrussianAdjustment[] = [
  {
    step: 1,
    text:
      "GE: gains control of Alsace-Lorraine, Bavaria, and Saxony. Eliminate the Saxon and Bavarian armies " +
      "and both GE ECs. 1 GE standing army takes a step loss. Set GE territorial keys to 10. Gain a +1 card " +
      "marker. Gain a 2 turn FR truce marker.",
    textZh:
      "德国：获得阿尔萨斯-洛林、巴伐利亚与萨克森的控制权。消灭萨克森与巴伐利亚军团以及 2 个德国远征军。" +
      "1 个德国常备军团承受 1 次减员。德国领土关键区设为 10。获得 +1 抽牌标记。获得 1 个为期 2 回合的对法停战标记。",
  },
  {
    step: 2,
    text:
      "FR: displace any units in Alsace-Lorraine. eliminate 2 FR standing armies and 1 EC. Set FR territorial " +
      "keys to 8. Gain a -1 card marker. Gain a 2 turn GE truce marker.",
    textZh:
      "法国：移走阿尔萨斯-洛林内的任意单位。消灭 2 个法国常备军团与 1 个远征军。法国领土关键区设为 8。" +
      "获得 -1 抽牌标记。获得 1 个为期 2 回合的对德停战标记。",
  },
  {
    step: 3,
    text:
      "Alliance Track: place GE in the Triple Alliance (uncommitted) and FR in the committed box of the " +
      "Triple Entente. All other players' markers remain in the neutral box.",
    textZh:
      "同盟轨道：将德国放入同盟国（未承诺）格，将法国放入协约国的承诺格。其他所有玩家的标记保留在中立格。",
  },
  {
    step: 4,
    text: "Turn Track: place a -1 card marker with a FR control marker on turn 4 of the turn track.",
    textZh: "回合轨道：在第 4 回合格放置 1 个法国 -1 抽牌标记，并附 1 个法国控制标记。",
  },
  {
    step: 5,
    text: "Cards: on the first turn, GE does not select a home card and FR receives one less card.",
    textZh: "卡牌：第 1 回合，德国不选择本土牌，法国少获得 1 张牌。",
  },
  {
    step: 6,
    text: "Turn Sequence: Skip the GE's first impulse (it is assumed they fought the war).",
    textZh: "回合顺序：跳过德国的第 1 个行动轮（视为其已进行过战争）。",
  },
];

/**
 * The concession decision's detail lines, one per printed step: what FR gives
 * up and what GE gains.  The board prints them under the prompt so the choice
 * is not a bare "concede or fight"; they are public by rule, so both languages
 * travel with the decision.
 */
export const francoPrussianConcessionDetails = (locale: "en" | "zh_CN"): string[] => [
  locale === "zh_CN"
    ? "认输：按印刷第 4 页的六步依次结算。"
    : "Concede: the six printed steps apply in order.",
  ...FRANCO_PRUSSIAN_STEPS.map((entry) =>
    `${entry.step}. ${locale === "zh_CN" ? entry.textZh : entry.text}`),
  locale === "zh_CN"
    ? "开战：以上调整均不生效，按正常规则进行这场战争。"
    : "Fight: none of these adjustments apply; the war is played normally.",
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
  // 7.1: stability ranges from 6 to 0 and the player board has seven boxes;
  // industry is bounded by the power display's printed boxes. A build point
  // cannot push either track past its last box.
  const maxStability = 6;
  const maxIndustry = POWER_DEFS[power].industryCards.length - 1;
  const current = G.powers[power];
  if (field === "stability" && current.stability >= maxStability) return false;
  if (field === "industry" && current.industry >= maxIndustry) return false;
  ledger.remaining[power] = remaining - 1;
  ledger.spends.push({power, field});
  if (field === "stability") current.stability += 1;
  else current.industry += 1;
  log(G, power, "gwBuildPointSpent", {field, remaining: remaining - 1});
  return true;
};

/** Open the next alternate-GW build-point decision; `engine/setup.ts` starts the chain and each answer opens the next until points run out. */
export const openGwBuildPointDecision = (G: ImperialElegyState, ctx?: Ctx): boolean => {
  for (const power of POWERS) {
    const remaining = buildPointsRemaining(G, power);
    if (remaining <= 0) continue;
    const p = G.powers[power];
    const maxIndustry = POWER_DEFS[power].industryCards.length - 1;
    const options = [];
    // 7.1: only tracks that still have a printed box to step into are offered.
    if (p.stability < 6) options.push(option("stability", "Increase stability by 1", undefined, false, "稳定度 +1"));
    if (p.industry < maxIndustry) options.push(option("industry", "Increase industry by 1", undefined, false, "工业 +1"));
    if (options.length === 0) {
      // No printed box left on either track: the build points have no legal
      // use, so drop them rather than open an answerless decision.
      G.buildPoints!.remaining[power] = 0;
      continue;
    }
    openDecision(G, ctx, decision(
      "gwBuildPoint",
      power,
      `Spend a build point (${remaining} left) on stability or industry`,
      options,
      undefined,
      undefined,
      `花费 1 个建设点（剩余 ${remaining}）提升稳定或工业`,
    ));
    return true;
  }
  return false;
};

// ---------------------------------------------------------------------------
// Alternate-GW setup, printed steps 3-5 (playbook p. 8)
// ---------------------------------------------------------------------------

/** Expand the printed Africa/Asia quotas into a fresh mutable cursor for step 3. */
const ensureAltGwKeyState = (
  G: ImperialElegyState,
  def: ScenarioDef,
): {order: Power[]; remaining: Partial<Record<Power, {africa: number; asia: number}>>} => {
  const setup = G.altGwSetup!;
  if (setup.keyOrder === undefined) {
    const order = altGwTurnOrder(G);
    const remaining: Partial<Record<Power, {africa: number; asia: number}>> = {};
    for (const power of order) {
      const counts = def.special.altGw?.uncontrolledKeys?.[power];
      if (counts === undefined) continue;
      remaining[power] = {africa: Math.max(0, counts.africa), asia: Math.max(0, counts.asia)};
    }
    setup.keyOrder = order;
    setup.keyRemaining = remaining;
    setup.keyIndex = 0;
    setup.keyPicksLeft = 0;
    setup.keyClaimed = 0;
  }
  return {order: setup.keyOrder ?? [], remaining: setup.keyRemaining ?? {}};
};

/** Step 4: "Set manpower for each player based on how many keys they control." The GW's finite-manpower mutator normally skips this, so the setup applies the printed key tracks explicitly once. */
const applyAltGwManpower = (G: ImperialElegyState): void => {
  for (const power of POWERS) {
    const p = G.powers[power];
    const powerDef = POWER_DEFS[power];
    const keyIndex = Math.max(0, Math.min(powerDef.keyManpower.length - 1, p.territorialKeys));
    p.manpower = powerDef.keyManpower[keyIndex] ?? p.manpower;
    const secondary = powerDef.secondaryKeyManpower ?? powerDef.keyManpower;
    if (power === "UK") {
      const index = Math.max(0, Math.min(secondary.length - 1, p.colonialKeys));
      p.secondaryManpower = secondary[index] ?? p.secondaryManpower;
    }
    if (power === "OT") {
      const index = Math.max(0, Math.min(secondary.length - 1, p.arabKeys ?? 0));
      p.secondaryManpower = secondary[index] ?? p.secondaryManpower;
    }
  }
};

/** Open the next legal step-3 key pick, or finish step 3 and derive manpower when no quota remains. */
const openAltGwKeyDecision = (G: ImperialElegyState, ctx: Ctx | undefined, def: ScenarioDef): boolean => {
  const setup = G.altGwSetup!;
  const {order, remaining} = ensureAltGwKeyState(G, def);
  if (order.length === 0) {
    setup.keysDone = true;
    recomputeTracks(G);
    applyAltGwManpower(G);
    return false;
  }
  let guard = 0;
  const limit = order.length * 8 + 16;
  while (guard < limit) {
    guard += 1;
    if (setup.keyIndex === undefined || setup.keyIndex >= order.length) setup.keyIndex = 0;
    const power = order[setup.keyIndex];
    const counts = remaining[power] ?? {africa: 0, asia: 0};
    const total = counts.africa + counts.asia;
    if (total <= 0) {
      setup.keyPicksLeft = 0;
      setup.keyIndex = (setup.keyIndex + 1) % order.length;
      const anyLeft = order.some((entry) => {
        const left = remaining[entry];
        return left !== undefined && left.africa + left.asia > 0;
      });
      if (!anyLeft) break;
      continue;
    }
    if ((setup.keyPicksLeft ?? 0) <= 0) setup.keyPicksLeft = power === "UK" ? Math.min(2, total) : 1;
    const africa = counts.africa > 0 ? altGwUncontrolledKeyCandidates(G, power, "africa") : [];
    const asia = counts.asia > 0 ? altGwUncontrolledKeyCandidates(G, power, "asia") : [];
    if (africa.length === 0 && asia.length === 0) {
      for (const region of ["africa", "asia"] as const) {
        if (counts[region] > 0) log(G, power, "gwSetupControlShortfall", {region, missing: counts[region]});
      }
      remaining[power] = {africa: 0, asia: 0};
      setup.keyPicksLeft = 0;
      setup.keyIndex = (setup.keyIndex + 1) % order.length;
      continue;
    }
    const options = [
      ...africa.map((space) => option(
        space,
        `${spaceLabel(space, "en")} (Africa)`,
        {space, region: "africa"},
        false,
        `${spaceLabel(space, "zh_CN")}（非洲）`,
      )),
      ...asia.map((space) => option(
        space,
        `${spaceLabel(space, "en")} (Asia)`,
        {space, region: "asia"},
        false,
        `${spaceLabel(space, "zh_CN")}（亚洲）`,
      )),
    ];
    openDecision(G, ctx, decision(
      "gwUncontrolledKey",
      power,
      `Take an uncontrolled key (Africa ${counts.africa} left, Asia ${counts.asia} left)`,
      options,
      {power},
      undefined,
      `取得一个无人关键区（非洲剩余 ${counts.africa}，亚洲剩余 ${counts.asia}）`,
    ));
    return true;
  }
  setup.keysDone = true;
  recomputeTracks(G);
  applyAltGwManpower(G);
  if ((setup.keyClaimed ?? 0) > 0) log(G, undefined, "altGwUncontrolledKeys", {count: setup.keyClaimed ?? 0});
  return false;
};

/** Apply one step-3 pick; false when the option is not currently legal for this power. */
export const claimAltGwUncontrolledKey = (
  G: ImperialElegyState,
  power: Power,
  space: SpaceId,
): boolean => {
  const setup = G.altGwSetup;
  if (!setup || setup.done === true || setup.keysDone === true) return false;
  const order = setup.keyOrder;
  if (order === undefined || order.length === 0) return false;
  if (order[setup.keyIndex ?? 0] !== power) return false;
  const counts = setup.keyRemaining?.[power];
  if (counts === undefined) return false;
  const africa = counts.africa > 0 && altGwUncontrolledKeyCandidates(G, power, "africa").includes(space);
  const asia = !africa && counts.asia > 0 && altGwUncontrolledKeyCandidates(G, power, "asia").includes(space);
  if (!africa && !asia) return false;
  const region = africa ? "africa" : "asia";
  setSpaceControl(G, space, power);
  log(G, power, "gwSetupControl", {space, region});
  counts[region] -= 1;
  setup.keyClaimed = (setup.keyClaimed ?? 0) + 1;
  setup.keyPicksLeft = Math.max(0, (setup.keyPicksLeft ?? 1) - 1);
  if (setup.keyPicksLeft === 0) setup.keyIndex = ((setup.keyIndex ?? 0) + 1) % order.length;
  return true;
};

/** The already-staged secret deployment picks of one power, in printed inventory order. */
const stagedAltGwPicks = (G: ImperialElegyState, power: Power): string[] => {
  const raw = G.powers[power]?.flags?.altGwDeployPicks;
  if (typeof raw !== "string" || raw.length === 0) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((entry): entry is string => typeof entry === "string") : [];
  } catch {
    return [];
  }
};

const saveStagedAltGwPicks = (G: ImperialElegyState, power: Power, picks: string[]): void => {
  G.powers[power].flags.altGwDeployPicks = JSON.stringify(picks);
};

const advanceAltGwDeployCursor = (setup: AltGwSetupState, planLength: number): void => {
  const next = (setup.deployUnitIndex ?? 0) + 1;
  if (next >= planLength) {
    setup.deployPowerIndex = (setup.deployPowerIndex ?? 0) + 1;
    setup.deployUnitIndex = 0;
  } else {
    setup.deployUnitIndex = next;
  }
};

/** Materialise every player's secretly staged inventory together once all seats have submitted. */
const materialiseAltGwDeployment = (G: ImperialElegyState, def: ScenarioDef): void => {
  const setup = G.altGwSetup!;
  const units = def.special.altGw?.units;
  if (units !== undefined) {
    for (const power of POWERS) {
      const inventory = units[power];
      if (inventory === undefined) continue;
      const picks = stagedAltGwPicks(G, power);
      const placed = placeAltGwInventoryAtPicks(G, power, inventory, picks);
      log(G, power, "altGwUnitsPlaced", {count: placed.length});
      delete G.powers[power].flags.altGwDeployPicks;
    }
  }
  setup.done = true;
  setup.deployPowerIndex = POWERS.length;
  setup.deployUnitIndex = 0;
};

/** Open the next step-5 secret deployment pick, or materialise the board when every seat has finished. */
const openAltGwDeployDecision = (G: ImperialElegyState, ctx: Ctx | undefined, def: ScenarioDef): boolean => {
  const setup = G.altGwSetup!;
  if (setup.deployStarted !== true) {
    setup.deployStarted = true;
    setup.deployPowerIndex = 0;
    setup.deployUnitIndex = 0;
    // A unified Italy is a non-player major with no seat to decide; its printed
    // inventory is placed by the 22.4 deterministic order as part of step 5.
    const italianInventory = def.special.altGw?.units?.Italy;
    if (italianInventory !== undefined && def.italy?.unified === true) {
      const placed = placeAltGwInventory(G, "IT", italianInventory);
      log(G, undefined, "altGwUnitsPlaced", {count: placed.length, power: "IT"});
    }
  }
  let guard = 0;
  const limit = POWERS.length * 4 + 8;
  while ((setup.deployPowerIndex ?? 0) < POWERS.length && guard < limit) {
    guard += 1;
    const power = POWERS[setup.deployPowerIndex ?? 0];
    const plan = altGwDeployPlan(def, power);
    const unitIndex = setup.deployUnitIndex ?? 0;
    if (unitIndex >= plan.length) {
      setup.deployPowerIndex = (setup.deployPowerIndex ?? 0) + 1;
      setup.deployUnitIndex = 0;
      continue;
    }
    const unit = plan[unitIndex];
    const picks = stagedAltGwPicks(G, power);
    if (picks.length > unitIndex) {
      picks.length = unitIndex;
      saveStagedAltGwPicks(G, power, picks);
    }
    const candidates = altGwDeployCandidates(G, power, unit, plan, picks);
    if (candidates.length === 0) {
      // No legal synthetic default exists; preserve every counter and record the overstack,
      // matching `placeAltGwInventory`'s deterministic fallback.
      const pool = unit.naval ? altGwNavalPool(G, power) : altGwLandPool(G, power);
      const fallback = pool[0] ?? "";
      picks.push(fallback);
      saveStagedAltGwPicks(G, power, picks);
      if (fallback === "") {
        G.flags.altGwUnplaceable = Number(G.flags.altGwUnplaceable ?? 0) + 1;
      } else {
        const key = unit.naval ? "altGwNavalOverstacked" : "altGwOverstacked";
        G.flags[key] = Number(G.flags[key] ?? 0) + 1;
      }
      advanceAltGwDeployCursor(setup, plan.length);
      continue;
    }
    const nameEn = unit.flags?.indian === true
      ? "Indian army"
      : unit.flags?.arab === true
        ? "Arab army"
        : unitKindLabel(unit.kind, "en");
    const nameZh = unit.flags?.indian === true
      ? "印度军团"
      : unit.flags?.arab === true
        ? "阿拉伯军团"
        : unitKindLabel(unit.kind, "zh_CN");
    const position = `${unitIndex + 1}/${plan.length}`;
    openDecision(G, ctx, decision(
      "gwDeployUnit",
      power,
      `Secretly deploy your ${nameEn} to a legal space (${position})`,
      candidates.map((space) => option(
        space,
        spaceLabel(space, "en"),
        {space},
        false,
        spaceLabel(space, "zh_CN"),
      )),
      {unitIndex, kind: unit.kind},
      undefined,
      `秘密部署你的${nameZh}到合法空间（${position}）`,
    ));
    return true;
  }
  materialiseAltGwDeployment(G, def);
  return false;
};

/**
 * Advance the alternate-GW printed setup procedure after step 2 (build points):
 * step 3 key picks in turn order, step 4 manpower from the final control
 * markers, then step 5 secret deployment.  Returns true when a decision opened.
 */
export const openAltGwSetupDecision = (G: ImperialElegyState, ctx?: Ctx): boolean => {
  const setup = G.altGwSetup;
  if (setup === undefined || setup.done === true) return false;
  const def = scenarioDefOf(G);
  if (!def.special.altGw) {
    setup.done = true;
    return false;
  }
  if (setup.keysDone !== true) {
    if (openAltGwKeyDecision(G, ctx, def)) return true;
  }
  return openAltGwDeployDecision(G, ctx, def);
};

/** Record one step-5 secret deployment pick; false when the option is not legal for the current unit. */
export const chooseAltGwDeploySpace = (
  G: ImperialElegyState,
  power: Power,
  space: SpaceId,
): boolean => {
  const setup = G.altGwSetup;
  if (!setup || setup.done === true || setup.deployStarted !== true) return false;
  if (setup.deployPowerIndex === undefined) return false;
  if (POWERS[setup.deployPowerIndex] !== power) return false;
  const def = scenarioDefOf(G);
  if (!def.special.altGw) return false;
  const plan = altGwDeployPlan(def, power);
  const unitIndex = setup.deployUnitIndex ?? 0;
  const unit = plan[unitIndex];
  if (unit === undefined) return false;
  const picks = stagedAltGwPicks(G, power);
  if (picks.length !== unitIndex) return false;
  if (!altGwDeployCandidates(G, power, unit, plan, picks).includes(space)) return false;
  picks.push(space);
  saveStagedAltGwPicks(G, power, picks);
  advanceAltGwDeployCursor(setup, plan.length);
  return true;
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
  const first = G.turn === scenarioFirstTurn(G);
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

/** The first power to take an action-phase impulse in a scenario. */
export const firstImpulsePower = (G: ImperialElegyState): Power =>
  G.flags.francoPrussianSkipGeImpulse === true && G.turn === scenarioFirstTurn(G) ? "UK" : "GE";

/** Kept so a caller can pre-place the setup's own units without a cycle. */
export const _scenarioSetupInternals = {goalsForPower, SPACES, drawCards, placeUnit};
