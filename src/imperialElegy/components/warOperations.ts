/**
 * The war operation model: one pure derivation of the current war stage, the seat
 * responsible for it, the budget it may spend, the primary advance and every
 * restriction reason. The fixed turn guide (`nextStep`), the seat strip and the War
 * page all read this same state, so none of them can disagree with the engine.
 *
 * The rules stay in the engine: this module only asks the existing validators
 * (`holdsWarImpulse`, `warPassBudgetBlocked`, `warAllPassed`, `gwFinishImpulseProblem`,
 * `gwCanEndTurn`, `cpBudgetFor`) and shapes their answers for the UI. It does not
 * invent a second gate.
 */
import type {ImperialElegyState, Power} from "../types";
import {cpBudgetFor, gwAllyImpulseFor, isPower} from "../engine/rules";
import {
  belligerentsOf,
  canPassWarImpulse,
  holdsWarImpulse,
  warAllPassed,
  warPassBudgetBlocked,
} from "../engine/limitedWar";
import {gwCanEndTurn, gwFinishImpulseProblem} from "../engine/gwImpulse";
import {bi, gwImpulseReasonText} from "./boardHelpers";

/** The phase-action keys owned by the war flow (the same keys `PhaseActions` renders). */
export type WarOperationKey =
  | "finishWarDefense"
  | "startWarManeuver"
  | "passWar"
  | "resolveWar"
  | "endGwPlanning"
  | "gwPass"
  | "gwEndTurn";

/**
 * Why an operation cannot be taken now. The Great War impulse codes are the
 * engine's own `GwImpulseReason` values; the rest are the limited war's printed
 * gates. `null` means the operation is allowed.
 */
export type WarRestriction =
  | "defenderSetupOpen"
  | "allianceShiftOpen"
  | "notActive"
  | "notHolder"
  | "warBudget"
  | "notAllPassed"
  | "busy"
  | "notBelligerent"
  | "budget"
  | "actionUsed"
  | "repeatAction"
  | "bonusLandBattle"
  | "bonusPending"
  | "exhaustion"
  | "mustAct"
  | "cardWindow"
  | "battleCard"
  | "majorCard"
  | null;

/** One operation's visibility and whether the engine would accept it now. */
export interface WarOperationGate {
  key: WarOperationKey;
  /** Render the control at this stage for this viewer. */
  visible: boolean;
  /** The engine would accept the move now. */
  enabled: boolean;
  restriction: WarRestriction;
}

/**
 * A neutral description of the current war stage, independent of locale and of
 * the reader's seat. A `null` reader sees the same responsible seat and budget
 * but no controls of its own.
 */
export interface WarOperationState {
  kind: "limited" | "greatwar" | "none";
  /** `war.status` for a limited war, the GW phase for a great war, else `none`. */
  stage: string;
  /** The seat that must act next (or the seat the stage is waiting on). */
  responsible: Power | null;
  /** War/great-war budget of the responsible seat, or `null` outside a war. */
  budget: number | null;
  /** The reader's own budget in the current war wallet. */
  viewerBudget: number | null;
  /** Whether the reader holds the current limited-war maneuver impulse. */
  viewerHoldsImpulse: boolean;
  /** The single action that advances the stage, when one exists. */
  primary: WarOperationKey | null;
  /** Every operation relevant to this stage and reader. */
  gates: WarOperationGate[];
  /** Restrictions on the reader's own visible controls, with their reason codes. */
  restrictions: {key: WarOperationKey; restriction: Exclude<WarRestriction, null>}[];
  /** Whether every limited-war belligerent has passed. */
  allPassed: boolean;
  /** The US/Italian major budget a GW ally impulse spends (26.3), else null. */
  specialImpulse: "IT" | "US" | null;
  /** The budget for the reader's impulse, taking the special major wallet into account. */
  impulseBudget: number | null;
  /**
   * The home card that opened this declaration (Bismarck, Aux Armes, Russo-Turkish
   * Wars, Jihad), copied from the war so the guide, seat strip and War page can tell
   * a fixed-aim card's direct start from an ordinary declaration's aim choice.
   */
  declarationCard: string | null;
  /** The reader is a seat and a belligerent of the live limited war. */
  viewerIsBelligerent: boolean;
  /** The reader is the principal (attacker or defender) of the live limited war. */
  viewerIsPrincipal: boolean;
  /** Limits 15.0/14.1: the defender still owes the 13.6 defense preparation. */
  defenderSetupOpen: boolean;
}

const gate = (
  key: WarOperationKey,
  visible: boolean,
  enabled: boolean,
  restriction: WarRestriction = null,
): WarOperationGate => ({key, visible, enabled: visible && enabled, restriction: visible && !enabled ? restriction : null});

/**
 * The limited war's printed phase actions for `viewer`. A lone non-player defender
 * has no seat, so the attacker advances straight from the aim to maneuver; a
 * player defender owes 13.6's defense setup first.
 */
/**
 * 13.6: the primary defender still owes its defense preparation. A player defender
 * closes it with `finishWarDefenseSetup`; a lone non-player defender has no seat and
 * the attacker starts maneuver straight from the aim step.
 */
export const isDefenderSetupOpen = (war: NonNullable<ImperialElegyState["war"]>): boolean =>
  war.status === "alliance" && isPower(war.defender) && war.defenderSetupDone === false;

export const limitedWarGates = (
  G: ImperialElegyState,
  viewer: Power | null,
): WarOperationGate[] => {
  const war = G.war;
  if (war === null || G.gw?.active === true || G.phase !== "wartime") return [];
  const defenderIsPlayer = isPower(war.defender);
  const defenderSetupOpen = isDefenderSetupOpen(war);
  const viewerIsDefender = viewer !== null && defenderIsPlayer && viewer === war.defender;
  const viewerIsAttacker = viewer !== null && viewer === war.attacker;
  const allPassed = war.status === "maneuver" && warAllPassed(war);

  // 12.17.2's printed order: 13.7's card and 14.0's calls are optional, but 14.2's
  // alliance shift is mandatory, so the setup cannot close while the defender's
  // both-neutral box choice is still open (the engine would default it silently).
  const allianceShiftOpen = war.status === "alliance" && war.defenderShift?.choice === true;
  const finishWarDefense = gate(
    "finishWarDefense",
    war.status === "alliance" && defenderSetupOpen && viewerIsDefender,
    !allianceShiftOpen,
    "allianceShiftOpen",
  );

  const startWarManeuver = gate(
    "startWarManeuver",
    war.status === "alliance" && viewerIsAttacker,
    !defenderSetupOpen && G.activePower === war.attacker,
    defenderSetupOpen ? "defenderSetupOpen" : "notActive",
  );

  const holder = viewer !== null && war.status === "maneuver" && holdsWarImpulse(G, viewer);
  const passBlocked = viewer !== null && holder && warPassBudgetBlocked(G, viewer);
  const passVisible = war.status === "victory" || holder;
  const passWar = gate(
    "passWar",
    passVisible,
    war.status === "victory"
      ? viewer !== null && belligerentsOf(war).includes(viewer)
      : holder && !allPassed && !passBlocked,
    passBlocked ? "warBudget" : war.status === "victory" ? "notHolder" : "warBudget",
  );

  const settle = war.status === "victory" || allPassed;
  const resolveWar = gate(
    "resolveWar",
    settle,
    viewer !== null && (war.status === "victory" || belligerentsOf(war).includes(viewer)),
    "notHolder",
  );

  return [finishWarDefense, startWarManeuver, passWar, resolveWar];
};

/**
 * The Great War's phase actions. Planning's advance is open to every seat (the
 * table starts maneuver together); the maneuver exits belong to the active
 * impulse holder and carry the engine's own blocked-impulse reason.
 */
export const greatWarGates = (
  G: ImperialElegyState,
  viewer: Power | null,
): WarOperationGate[] => {
  const gw = G.gw;
  if (gw === null || gw === undefined || gw.active !== true) return [];
  const activeViewer = viewer !== null && viewer === G.activePower;
  const planning = G.phase === "gwPlanning";
  const maneuver = G.phase === "gwManeuver";
  const problem = viewer !== null && maneuver && activeViewer ? gwFinishImpulseProblem(G, viewer) : "notActive";
  const endGwPlanning = gate(
    "endGwPlanning",
    planning,
    planning && viewer !== null,
    "notActive",
  );
  const gwPass = gate(
    "gwPass",
    maneuver && activeViewer,
    maneuver && activeViewer && problem === null,
    problem,
  );
  // 27.7: the whole-table turn end: visible whenever the engine's `gwCanEndTurn` says
  // the maneuver is finished and no impulse problem blocks the holder. It is offered
  // only to the active seat in the maneuver phase; outside it no control shows.
  const canEndTurn = maneuver && activeViewer && gwCanEndTurn(G, viewer as Power);
  const gwEndTurn = gate(
    "gwEndTurn",
    canEndTurn,
    canEndTurn,
    problem,
  );
  return [endGwPlanning, gwPass, gwEndTurn];
};

/** Every war gate for the reader, limited war first. */
export const warOperationGates = (
  G: ImperialElegyState,
  viewer: Power | null,
): WarOperationGate[] => [
  ...limitedWarGates(G, viewer),
  ...greatWarGates(G, viewer),
];

/**
 * The stage's responsible seat, budget and primary advance. This is the single
 * source shared by the guide bar, seat strip and War page.
 */
export const warOperationState = (
  G: ImperialElegyState,
  viewer: Power | null,
): WarOperationState => {
  const empty: WarOperationState = {
    kind: "none",
    stage: "none",
    responsible: null,
    budget: null,
    viewerBudget: null,
    viewerHoldsImpulse: false,
    primary: null,
    gates: [],
    restrictions: [],
    allPassed: false,
    specialImpulse: null,
    impulseBudget: null,
    declarationCard: null,
    viewerIsBelligerent: false,
    viewerIsPrincipal: false,
    defenderSetupOpen: false,
  };
  const war = G.war;
  const gw = G.gw;
  if (war === null && (gw === null || gw === undefined || gw.active !== true)) {
    // No war or Great War: the stage is whichever peacetime phase runs now.
    return {...empty, stage: G.phase};
  }

  if (war !== null && gw?.active !== true) {
    const gates = limitedWarGates(G, viewer);
    const allPassed = war.status === "maneuver" && warAllPassed(war);
    const defenderSetupOpen = isDefenderSetupOpen(war);
    const belligerents = belligerentsOf(war);
    let responsible: Power | null = G.activePower;
    if (war.status === "warAim") responsible = war.attacker;
    else if (war.status === "alliance") responsible = defenderSetupOpen ? war.defender : war.attacker;
    else if (war.status === "maneuver") responsible = G.activePower;
    else if (war.status === "victory") responsible = war.attacker;
    if (G.pending !== null) responsible = G.pending.power;
    const visiblePrimary = gates.find((entry) => entry.visible && entry.enabled && entry.key !== "passWar" && entry.key !== "resolveWar");
    let primary: WarOperationKey | null = null;
    if (war.status === "maneuver" && allPassed) primary = "resolveWar";
    else if (war.status === "victory") primary = "resolveWar";
    else if (war.status === "maneuver" && viewer !== null && canPassWarImpulse(G, viewer)) primary = "passWar";
    else if (war.status === "maneuver" && viewer !== null && holdsWarImpulse(G, viewer)) primary = "passWar";
    else if (visiblePrimary !== undefined) primary = visiblePrimary.key;
    else if (war.status === "warAim") primary = null;
    const restrictions = gates
      .filter((entry) => entry.visible && !entry.enabled && entry.restriction !== null)
      .map((entry) => ({key: entry.key, restriction: entry.restriction as Exclude<WarRestriction, null>}));
    return {
      ...empty,
      kind: "limited",
      stage: war.status,
      responsible,
      budget: responsible !== null ? cpBudgetFor(G, responsible) : null,
      viewerBudget: viewer !== null ? cpBudgetFor(G, viewer) : null,
      viewerHoldsImpulse: viewer !== null && holdsWarImpulse(G, viewer),
      primary,
      gates,
      restrictions,
      allPassed,
      declarationCard: war.declarationCard ?? null,
      viewerIsBelligerent: viewer !== null && belligerents.includes(viewer),
      viewerIsPrincipal: viewer !== null && (viewer === war.attacker || viewer === war.defender),
      defenderSetupOpen,
    };
  }

  const gates = greatWarGates(G, viewer);
  const stage = G.phase;
  let responsible: Power | null = null;
  if (stage === "gwManeuver") responsible = G.activePower;
  else if (stage === "gwPlanning") responsible = viewer ?? null;
  if (G.pending !== null) responsible = G.pending.power;
  const specialImpulse = viewer !== null && stage === "gwManeuver" ? gwAllyImpulseFor(G, viewer) : null;
  let primary: WarOperationKey | null = null;
  if (stage === "gwPlanning" && viewer !== null && gates.find((entry) => entry.key === "endGwPlanning")?.enabled) {
    primary = "endGwPlanning";
  } else if (stage === "gwManeuver") {
    // 27.7: once the whole maneuver is finished the table closes the turn; otherwise
    // the active seat ends its own impulse (blocked or not, so the guide can name the
    // reason the pass is refused).
    const endTurn = gates.find((entry) => entry.key === "gwEndTurn" && entry.enabled);
    if (endTurn !== undefined) primary = "gwEndTurn";
    else if (gates.find((entry) => entry.key === "gwPass" && entry.visible) !== undefined) primary = "gwPass";
  }
  const restrictions = gates
    .filter((entry) => entry.visible && !entry.enabled && entry.restriction !== null)
    .map((entry) => ({key: entry.key, restriction: entry.restriction as Exclude<WarRestriction, null>}));
  const impulseBudget = viewer !== null && stage === "gwManeuver" ? cpBudgetFor(G, viewer) : null;
  return {
    ...empty,
    kind: "greatwar",
    stage,
    responsible,
    budget: responsible !== null ? cpBudgetFor(G, responsible) : null,
    viewerBudget: viewer !== null ? cpBudgetFor(G, viewer) : null,
    viewerHoldsImpulse: viewer !== null && stage === "gwManeuver" && G.activePower === viewer,
    primary,
    gates,
    restrictions,
    specialImpulse,
    impulseBudget,
  };
};

/** The same operation key lookup used by the guide bar and the War page. */
export const warGate = (
  state: WarOperationState,
  key: WarOperationKey,
): WarOperationGate | undefined => state.gates.find((entry) => entry.key === key);

/**
 * The bilingual reason a war operation is unavailable. The Great War impulse
 * reasons reuse `gwImpulseReasonText`; the limited war adds the printed gates.
 */
export const warRestrictionText = (
  locale: "en" | "zh_CN",
  restriction: WarRestriction,
): string | undefined => {
  if (restriction === null) return undefined;
  switch (restriction) {
    case "defenderSetupOpen":
      return bi(locale,
        "Waiting for the primary defender to finish defense setup (13.6).",
        "等待主要防守方完成防守准备（13.6）。");
    case "allianceShiftOpen":
      return bi(locale,
        "Settle the defender's alliance shift first (8.2 / 14.2): both chits are neutral, so the defender chooses the box.",
        "先为防守方确定同盟转换（8.2 / 14.2）：双方都在中立框，须由防守方选择同盟框。");
    case "notActive":
      return bi(locale,
        "Only the active power may act.",
        "仅当前行动国家可以行动。");
    case "notHolder":
      return bi(locale,
        "Only the belligerent holding the maneuver impulse may pass it (15.0).",
        "只有持有本次机动行动轮的交战方可以停牌（15.0）。");
    case "warBudget":
      return bi(locale,
        "Your war budget is above 2 CP and you still have land forces or reserves: spend war CP on an action before passing (15.0).",
        "战争预算高于 2 CP 且仍有地面部队或预备军：必须先用战争 CP 行动，才能停牌（15.0）。");
    case "notAllPassed":
      return bi(locale,
        "Every belligerent must pass before the war can settle (15.0).",
        "所有交战方都停牌后，战争才能结算（15.0）。");
    case "busy":
      return bi(locale, "Finish the pending choice or battle first.", "请先处理待决选择或战斗。");
    case "budget":
      return gwImpulseReasonText(locale, "budget");
    case "actionUsed":
      return gwImpulseReasonText(locale, "actionUsed");
    case "repeatAction":
      return gwImpulseReasonText(locale, "repeatAction");
    case "bonusLandBattle":
      return gwImpulseReasonText(locale, "bonusLandBattle");
    case "bonusPending":
      return gwImpulseReasonText(locale, "bonusPending");
    case "exhaustion":
      return gwImpulseReasonText(locale, "exhaustion");
    case "mustAct":
      return gwImpulseReasonText(locale, "mustAct");
    case "notBelligerent":
      return gwImpulseReasonText(locale, "notBelligerent");
    case "cardWindow":
      return gwImpulseReasonText(locale, "cardWindow");
    case "battleCard":
      return gwImpulseReasonText(locale, "battleCard");
    case "majorCard":
      return gwImpulseReasonText(locale, "majorCard");
    default:
      return undefined;
  }
};

/** The operation's printed label, shared by the guide and the War page. */
export const warOperationLabel = (
  locale: "en" | "zh_CN",
  key: WarOperationKey,
  acted: boolean,
): string => {
  switch (key) {
    case "finishWarDefense":
      return bi(locale, "Finish defense setup", "完成防守准备");
    case "startWarManeuver":
      return bi(locale, "Start maneuver", "开始机动");
    case "passWar":
      return acted ? bi(locale, "End impulse", "结束行动轮") : bi(locale, "Pass war impulse", "战争停牌");
    case "resolveWar":
      return bi(locale, "Resolve war", "结算战争");
    case "endGwPlanning":
      return bi(locale, "Start GW maneuver", "开始大战机动");
    case "gwPass":
      return acted ? bi(locale, "End impulse", "结束行动轮") : bi(locale, "Pass GW impulse", "大战停牌");
    case "gwEndTurn":
      return bi(locale, "End GW turn", "结束大战回合");
  }
};

/** The single next step under a blocked operation: what the player can do instead. */
export const warNextStepHint = (
  locale: "en" | "zh_CN",
  state: WarOperationState,
): string | undefined => {
  if (state.restrictions.length === 0) return undefined;
  const {key, restriction} = state.restrictions[0];
  if (key === "finishWarDefense" && restriction === "allianceShiftOpen") {
    return bi(locale,
      "Next: choose the defender's alliance box in the War page (8.2), then finish defense setup.",
      "下一步：在战局页为防守方选择同盟框（8.2），再完成防守准备。");
  }
  if (key === "passWar" && restriction === "warBudget") {
    return bi(locale,
      "Next: use the map to move, rail, deploy, recruit or fight, spending war CP until the budget is 2 or less.",
      "下一步：在地图上移动、铁路、部署、征召或战斗，直到战争预算不超过 2。");
  }
  if (key === "startWarManeuver" && restriction === "defenderSetupOpen") {
    return bi(locale,
      "Next: the defender finishes defense setup; then the attacker starts maneuver.",
      "下一步：防守方完成防守准备后，进攻方即可开始机动。");
  }
  if (key === "gwPass" && restriction === "mustAct") {
    return bi(locale,
      "Next: spend 1 war-budget CP on march, rail, draft or refit, then end the impulse.",
      "下一步：用 1 点战争预算执行行军、铁路、征召或整补，然后结束行动轮。");
  }
  if (key === "gwPass" && restriction === "exhaustion") {
    return bi(locale,
      "Next: play Exhaustion, then end the impulse.",
      "下一步：打出「精疲力竭」，然后结束行动轮。");
  }
  if (key === "gwPass" && restriction === "bonusPending") {
    return bi(locale,
      "Next: take the card's bonus action, then end the impulse.",
      "下一步：执行卡牌奖励行动，然后结束行动轮。");
  }
  return bi(locale, "Next: answer the blocked control's printed requirement, then continue.", "下一步：满足受限操作的规则要求后继续。");
};
