/**
 * The selected space's action rows, computed once per render for the two pages
 * that need them.
 *
 * `spaceActions` runs every engine gate (`canRecruitIn`, `influencePlacementProblem`,
 * `gwActionAllowance`, …) for ~15 rows, so the Orders panel's Action page and its
 * Space page must not each compute their own copy: the same hook feeds both, and
 * the memo keys are the inputs that can flip a row.
 *
 * The rows themselves stay a pure description — the pages only group, sort and
 * render them, exactly as `SpacePanel` did before the split.
 */
import React from "react";
import type {ImperialElegyState, Power, SpaceId, Unit} from "../types";
import {SPACES, isNavalBox} from "../constant/spaces";
import {friendlySpace, gwAllyImpulseFor, hasLoc, isArmyKind, isHomeSpace, landStackingLimit, landUnitsIn, ownsKey} from "../engine/rules";
import {deployReserveLimit, rapidMobilizationFreeDeploy} from "../engine/limitedWar";
import {superiorStaffWorkFreeDeploy} from "../engine/characteristics";
import {gwDraftProblem} from "../engine/greatWarFlow";
import {gwActionAllowance} from "../engine/gwImpulse";
import {polishController, polishRecruitDecision} from "../engine/poland";
import {spaceActions, type SpaceAction} from "./actionAvailability";
import {legalUnitTargets} from "./legalTargets";
import {legalLandBattleTargets} from "./landBattleStatus";
import {legalNavalBattleTargets} from "./navalBattleStatus";
import {unitIsCommanded} from "./boardHelpers";

export interface UseSpaceActionsInput {
  G: ImperialElegyState;
  viewer: Power | null;
  phase: string;
  /** The space in the map selection; `null` means "nothing selected". */
  selected: SpaceId | null;
  selectedUnit: string | null;
  cp: number;
  canAct: boolean;
  canActionCard: boolean;
  war: ImperialElegyState["war"];
  me: ImperialElegyState["powers"][Power] | null;
  moves: Record<string, (...args: any[]) => void>;
  doAction: (fn: () => void, describe?: {label: string; reason?: string}) => void;
  myOnMapArmies: number;
  myForts: number;
  myMinorAllies: number;
  ownLandInSelected: Unit[];
  ownNavalInSelected: Unit[];
  potentialLandTargets: SpaceId[];
  potentialNavalTargets: SpaceId[];
  deployLimit: number;
  deployFree: boolean;
  canDeployHere: boolean;
  canGwDraft: boolean;
  canGwDeployHere: boolean;
  polishArmyDecision: {allowed: boolean; cost: number; reasons: string[]} | null;
  polishReserveDecision: {allowed: boolean; cost: number; reasons: string[]} | null;
  polishReserve: boolean;
  gwJointNavalAllies: Power[];
  gwJointNavalUnitIds: (ally: Power) => string[];
  /** 12.15/16.1: arm the map's move rings for the current selection. */
  startMoveTargeting?: () => void;
  /** Land-battle intent: the map picks the target space. */
  startBattle: () => void;
  /** Naval-battle intent: the map picks the target space. */
  startNavalBattle: () => void;
  locale: "en" | "zh_CN";
  battleFrom: SpaceId | null;
  navalFrom: SpaceId | null;
}

/**
 * The global half of a space's action inputs: everything that does not depend
 * on *which* space the rows are for.
 */
interface SpaceGlobals {
  G: ImperialElegyState;
  viewer: Power | null;
  phase: string;
  cp: number;
  canAct: boolean;
  canActionCard: boolean;
  war: ImperialElegyState["war"];
  me: ImperialElegyState["powers"][Power] | null;
  moves: Record<string, (...args: any[]) => void>;
  doAction: (fn: () => void, describe?: {label: string; reason?: string}) => void;
  deployFree: boolean;
  deployLimit: number;
  gwJointNavalAllies: Power[];
  gwJointNavalUnitIds: (ally: Power) => string[];
  /** The board's current unit selection; used only in the unit's own space. */
  selectedUnit: string | null;
  startMoveTargeting?: () => void;
  setBattleFrom: (id: SpaceId | null) => void;
  setNavalFrom: (id: SpaceId | null) => void;
  locale: "en" | "zh_CN";
  battleFrom: SpaceId | null;
  navalFrom: SpaceId | null;
}

/**
 * `spaceActions`' inputs for **any** space, derived from the global state.
 *
 * The Orders list is built for the *selected* space, and most of its inputs are
 * derived from that selection (`ownLandInSelected`, `canDeployHere`,
 * `canGwDraft`, `polishArmyDecision`, …).  A map popover can open on a space
 * that is not selected, so it must not reuse those; this builder re-derives
 * every space-scoped input from `space` and only carries the unit selection
 * when that unit actually stands in `space` — otherwise the destination-only
 * rows ("move from here", a battle at the origin) would describe another space.
 */
export const spaceActionInputFor = (globals: SpaceGlobals, space: SpaceId): UseSpaceActionsInput => {
  const {G, viewer, phase, me} = globals;
  const state = G.spaces[space];
  const commanded = (unit: Unit): boolean => unitIsCommanded(G, viewer, unit, phase);
  const ownUnits = (state?.units ?? [])
    .map((id) => G.units[id])
    .filter((u): u is Unit => u !== undefined && viewer !== null && commanded(u));
  // The selection counts only where the unit is: the row set is "actions in
  // this space", never "move a unit from somewhere else to here".
  const selectedUnitId = globals.selectedUnit !== null && G.units[globals.selectedUnit]?.space === space
    ? globals.selectedUnit
    : null;
  const active = viewer !== null && G.activePower === viewer;
  const polishOwner = viewer === null ? null : polishController(G);
  const gwAllowed = (kind: Parameters<typeof gwActionAllowance>[2]) =>
    viewer === null ? {ok: false, reason: "busy"} : gwActionAllowance(G, viewer, kind);
  const gwDeployRoom = Math.max(0,
    landStackingLimit(space) - landUnitsIn(G, space).filter((u) => isArmyKind(u.kind)).length);
  const deployRoom = Math.max(0,
    landStackingLimit(space) - landUnitsIn(G, space).filter((u) => isArmyKind(u.kind)).length);
  return {
    G,
    viewer,
    phase,
    selected: space,
    selectedUnit: selectedUnitId,
    cp: globals.cp,
    canAct: globals.canAct,
    canActionCard: globals.canActionCard,
    war: globals.war,
    me,
    moves: globals.moves,
    doAction: globals.doAction,
    // The rows keep these for the panels that build the input by hand; the
    // battle rows read the gates below, not these lists.
    myOnMapArmies: viewer === null ? 0 : Object.values(G.units).filter((u) => u.owner === viewer && isArmyKind(u.kind) && u.space).length,
    myForts: viewer === null ? 0 : Object.values(G.spaces).filter((s) => s.fort?.power === viewer).length,
    myMinorAllies: viewer === null ? 0 : Object.values(G.spaces).filter((s) => s.ally === viewer).length,
    ownLandInSelected: ownUnits.filter((u) => !u.naval),
    ownNavalInSelected: ownUnits.filter((u) => u.naval),
    potentialLandTargets: viewer === null ? [] : legalLandBattleTargets(G, viewer, space, phase),
    potentialNavalTargets: viewer === null ? [] : legalNavalBattleTargets(G, viewer, space),
    deployLimit: globals.deployLimit,
    deployFree: globals.deployFree,
    canDeployHere: Boolean(
      viewer !== null && me !== null && state &&
      phase === "wartime" && active && G.pending === null && me.eliminated !== true &&
      me.reserves.length > 0 && deployRoom > 0 && globals.deployLimit > 0 &&
      (globals.deployFree || globals.cp >= 1) &&
      SPACES[space]?.submap === "main" &&
      (state.control === viewer || state.occupiedBy === viewer) &&
      hasLoc(G, viewer, space, {landOnly: true}),
    ),
    canGwDraft: viewer !== null && me !== null && phase === "gwManeuver" && active && G.pending === null &&
      me.eliminated !== true && gwAllowed("draft").ok && me.manpower >= 1 &&
      gwDraftProblem(G, viewer, space) === null,
    canGwDeployHere: Boolean(
      viewer !== null && me !== null && phase === "gwManeuver" && active && G.pending === null &&
      me.eliminated !== true && gwAllowed("deploy").ok && me.reserves.length > 0 &&
      gwDeployRoom > 0 && !isNavalBox(space) && friendlySpace(G, space, viewer) &&
      (isHomeSpace(G, space, viewer) || ownsKey(G, space, viewer)) && !state?.trench,
    ),
    polishArmyDecision: viewer !== null && phase === "action" && polishOwner === viewer
      ? polishRecruitDecision(G, viewer, "army", space, 2)
      : null,
    polishReserveDecision: viewer !== null && phase === "action" && polishOwner === viewer
      ? polishRecruitDecision(G, viewer, "reserveArmy", null, 2)
      : null,
    polishReserve: false,
    gwJointNavalAllies: globals.gwJointNavalAllies,
    gwJointNavalUnitIds: globals.gwJointNavalUnitIds,
    startMoveTargeting: globals.startMoveTargeting,
    // The battle rows arm for *this* space, not for the selection.
    startBattle: () => globals.setBattleFrom(space),
    startNavalBattle: () => globals.setNavalFrom(space),
    locale: globals.locale,
    battleFrom: globals.battleFrom,
    navalFrom: globals.navalFrom,
  };
};

/**
 * Every row for `space`, ready to render.
 *
 * The single entry the map popover uses: builds the space-scoped inputs and
 * runs the same `spaceActions` the Orders drawer runs, with the row's own label
 * and reason handed to `doAction` so a refusal is explained in the words the
 * player is already reading.
 */
export const spaceActionRowsForSpace = (globals: SpaceGlobals, space: SpaceId): SpaceAction[] => {
  if (globals.viewer === null || globals.me === null) return [];
  return spaceActions({
    ...spaceActionInputFor(globals, space),
    viewer: globals.viewer,
    me: globals.me,
    space,
    // `useSpaceActions` maps this for the drawer; the builder owes the same
    // bridge, or the "Move selected unit(s)…" row would run nothing.
    startMove: () => globals.startMoveTargeting?.(),
    describeRow: (row) => ({label: row.label, reason: row.reason}),
  });
};

/**
 * The rows for the selection, in the player aid's order.
 *
 * Memoised on the inputs above (the setters and helpers are stable), because a
 * clock tick, a hover or a selection change inside the same space must not re-run
 * fifteen engine gates.
 */
export const useSpaceActions = (input: UseSpaceActionsInput): SpaceAction[] => {
  const {
    G, viewer, phase, selected, selectedUnit, cp, canAct, canActionCard, war, me, moves, doAction,
    myOnMapArmies, myForts, myMinorAllies, ownLandInSelected, ownNavalInSelected,
    potentialLandTargets, potentialNavalTargets, deployLimit, deployFree, canDeployHere,
    canGwDraft, canGwDeployHere, polishArmyDecision, polishReserveDecision, polishReserve,
    gwJointNavalAllies, gwJointNavalUnitIds, startMoveTargeting, startBattle, startNavalBattle,
    locale, battleFrom, navalFrom,
  } = input;

  return React.useMemo(() => (viewer === null || selected === null ? [] : spaceActions({
    G,
    viewer,
    phase,
    space: selected,
    selectedUnit,
    cp,
    canAct,
    canActionCard,
    war,
    me: me as never,
    moves: moves as never,
    doAction,
    myOnMapArmies,
    myForts,
    myMinorAllies,
    ownLandInSelected,
    ownNavalInSelected,
    potentialLandTargets,
    potentialNavalTargets,
    deployLimit,
    deployFree,
    canDeployHere,
    canGwDraft,
    canGwDeployHere,
    polishArmyDecision,
    polishReserveDecision,
    polishReserve,
    gwJointNavalAllies,
    gwJointNavalUnitIds,
    startMove: () => startMoveTargeting?.(),
    startBattle,
    startNavalBattle,
    describeRow: (row) => ({label: row.label, reason: row.reason}),
    locale,
  // `doAction`, `moves`, `spaceActions`' own helpers and the setters are stable
  // (useCallback / module scope), so the state that can flip a row is listed.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  })), [
    G, viewer, phase, selected, selectedUnit, cp, canAct, canActionCard, war,
    myOnMapArmies, myForts, myMinorAllies, ownLandInSelected, ownNavalInSelected,
    potentialLandTargets, potentialNavalTargets, deployLimit, deployFree, canDeployHere,
    canGwDraft, canGwDeployHere, polishArmyDecision, polishReserveDecision, polishReserve,
    gwJointNavalAllies, battleFrom, navalFrom, locale,
  ]);
};
