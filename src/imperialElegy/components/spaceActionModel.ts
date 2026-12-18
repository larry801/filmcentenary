/**
 * The selected space's action rows, computed once per render for both pages:
 * `spaceActions` runs ~15 engine gates (`canRecruitIn`,
 * `influencePlacementProblem`, `gwActionAllowance`…), so Orders' Action and Space
 * pages share one hook. The rows stay a pure description.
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
import {spacelessActionRows, spaceActions, type SpaceAction} from "./actionAvailability";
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
  selectedUnitIds?: readonly string[];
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

/** The global half of a space's action inputs: independent of *which* space. */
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
  selectedUnitIds?: readonly string[];
  startMoveTargeting?: () => void;
  setBattleFrom: (id: SpaceId | null) => void;
  setNavalFrom: (id: SpaceId | null) => void;
  locale: "en" | "zh_CN";
  battleFrom: SpaceId | null;
  navalFrom: SpaceId | null;
}

/**
 * `spaceActions`' inputs for **any** space, derived from the global state: a map
 * popover can open on a space that is not selected, so every space-scoped input
 * is re-derived from `space`. The unit selection counts only when that unit
 * stands in `space`, or origin rows would describe another space.
 */
export const spaceActionInputFor = (globals: SpaceGlobals, space: SpaceId): UseSpaceActionsInput => {
  const {G, viewer, phase, me} = globals;
  const state = G.spaces[space];
  const commanded = (unit: Unit): boolean => unitIsCommanded(G, viewer, unit, phase);
  const ownUnits = (state?.units ?? [])
    .map((id) => G.units[id])
    .filter((u): u is Unit => u !== undefined && viewer !== null && commanded(u));
  // The selection counts only where the unit is: "actions in this space".
  const selectedUnitId = globals.selectedUnit !== null && G.units[globals.selectedUnit]?.space === space
    ? globals.selectedUnit
    : null;
  const active = viewer !== null && G.activePower === viewer;
  const polishOwner = viewer === null ? null : polishController(G);
  const gwAllowed = (kind: Parameters<typeof gwActionAllowance>[2]) =>
    viewer === null ? {ok: false, reason: "busy"} : gwActionAllowance(G, viewer, kind);
  // Both deploy gates ask the same space: how many armies may still stack here.
  const deployRoom = Math.max(0,
    landStackingLimit(space) - landUnitsIn(G, space).filter((u) => isArmyKind(u.kind)).length);
  return {
    G,
    viewer,
    phase,
    selected: space,
    selectedUnit: selectedUnitId,
    selectedUnitIds: globals.selectedUnitIds,
    cp: globals.cp,
    canAct: globals.canAct,
    canActionCard: globals.canActionCard,
    war: globals.war,
    me,
    moves: globals.moves,
    doAction: globals.doAction,
    // Kept for panels that build the input by hand; battle rows read the gates below.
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
      me.eliminated !== true && gwAllowed("draft").ok &&
      gwDraftProblem(G, viewer, space) === null,
    canGwDeployHere: Boolean(
      viewer !== null && me !== null && phase === "gwManeuver" && active && G.pending === null &&
      me.eliminated !== true && gwAllowed("deploy").ok && me.reserves.length > 0 &&
      deployRoom > 0 && !isNavalBox(space) && friendlySpace(G, space, viewer) &&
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
 * Every row for `space`: builds the space-scoped inputs, runs the same
 * `spaceActions` as the Orders drawer, and hands each row's label/reason to
 * `doAction`.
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
 * The rows for the selection, memoised on the inputs that can flip one, so a clock
 * tick or hover does not re-run fifteen gates.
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
    selectedUnitIds: input.selectedUnitIds,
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
  // `doAction`, `moves`, `spaceActions`' helpers and setters are stable, so only
  // the state that can flip a row is listed.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  })), [
    G, viewer, phase, selected, selectedUnit, input.selectedUnitIds, cp, canAct, canActionCard, war,
    myOnMapArmies, myForts, myMinorAllies, ownLandInSelected, ownNavalInSelected,
    potentialLandTargets, potentialNavalTargets, deployLimit, deployFree, canDeployHere,
    canGwDraft, canGwDeployHere, polishArmyDecision, polishReserveDecision, polishReserve,
    gwJointNavalAllies, battleFrom, navalFrom, locale,
  ]);
};

/**
 * 12.2 / 22.5: the off-map rows (reserve armies), for the Orders page and the
 * player panel. No selection is needed, so they render on a bare board too.
 */
export const useSpacelessActions = (input: {
  G: ImperialElegyState;
  viewer: Power | null;
  phase: string;
  cp: number;
  canAct: boolean;
  me: ImperialElegyState["powers"][Power] | null;
  moves: Record<string, (...args: any[]) => void>;
  doAction: (fn: () => void, describe?: {label: string; reason?: string}) => void;
  polishReserveDecision: {allowed: boolean; cost: number; reasons: string[]} | null;
  locale: "en" | "zh_CN";
}): SpaceAction[] => {
  const {G, viewer, phase, cp, canAct, me, moves, doAction, polishReserveDecision, locale} = input;
  return React.useMemo(() => (viewer === null || me === null ? [] : spacelessActionRows({
    G, viewer, phase, cp, canAct, me, moves, doAction, polishReserveDecision,
    describeRow: (row) => ({label: row.label, reason: row.reason}),
    locale,
  // `doAction`, `moves` and the gate helpers are stable; only state that can flip
  // an enabled row is listed.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  })), [G, viewer, phase, me, cp, canAct, polishReserveDecision, locale]);
};
