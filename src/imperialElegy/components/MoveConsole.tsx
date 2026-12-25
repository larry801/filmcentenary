/**
 * The War tab's movement half: the same unit picker and action rows as the
 * Orders page, restricted to the "Move & battle" group. It reuses
 * `useSpaceActions`/`SpaceActionsPanel` (never re-implemented, so gate and
 * refusal reasons cannot drift) and prefixes its test ids (`ie-war-`). The
 * selection is the board's single selection, and the console stays mounted
 * while another tab is in front, so a half-made selection survives a switch.
 */
import React from "react";
// `SPACES` and `spaceLabel` are already imported below; `unitIsCommanded`/`unitLabel`
// come from `boardHelpers`, the same helpers the Orders page selects units with.
import {SPACES, SPACE_IDS, spaceLabel} from "../constant/spaces";
import type {SpaceId, Unit} from "../types";
import {PHASE_LABEL, bi, unitIsCommanded, unitLabel} from "./boardHelpers";
import {IEPanel} from "./theme";
import {SpaceActionsPanel, SpaceUnitPicker} from "./SpacePanel";
import {useSpaceActions} from "./spaceActionModel";
import {intentLabel} from "./IntentChooser";
import type {OrdersSlice} from "./boardSlices";
import type {SpaceAction} from "./actionAvailability";
import type {TargetingInteraction} from "./useInteraction";

export interface MoveConsoleProps extends OrdersSlice {
  /** The live `ie_show_unavailable` preference, shared with the Orders page. */
  showUnavailable?: boolean;
  setShowUnavailable?: (open: boolean) => void;
  /**
   * The board's one map-interaction state. The War page prints its legal targets
   * as buttons, so a march or battle is two clicks on this page; the same state
   * still paints the map's rings, and every submission goes through
   * `submitTargeting` (the only path that spends CP).
   */
  targeting?: TargetingInteraction | null;
  submitTargeting?: (target: SpaceId) => void;
  /** The board's single selection setter, as clicking a space on the map does. */
  onSelect?: (space: SpaceId) => void;
  /** Select a commanded unit in its space, as clicking its counter does. */
  selectToken?: (space: SpaceId, unitIds: string[]) => void;
}

/** The rows this console prints: the player aid's "Move & battle" group. */
export const isMovementRow = (row: SpaceAction): boolean => row.group === "move";

/** The selected space's printed name, or null when nothing is selected. */
export const moveConsoleSpaceLabel = (
  locale: "en" | "zh_CN",
  selected: OrdersSlice["selected"],
): string | null =>
  selected !== null && SPACES[selected] !== undefined
    ? (locale === "zh_CN" ? SPACES[selected].nameZh : SPACES[selected].name)
    : null;

/** The War tab's copy of every move/battle row for the selected space. */
export const MoveConsole = (props: MoveConsoleProps) => {
  const {
    G, viewer, me, locale, t, phase, canAct, canPhaseAct, cpBudget, canActionCard,
    pending, canDecide, war, moves, doAction,
    selected, selectedUnit, setSelectedUnit, selectedUnitIds, toggleUnitSelection, selectUnitGroup,
    battleFrom, setBattleFrom, navalFrom, setNavalFrom, startMoveTargeting, selectedUnitDef,
    gwJointNavalAllies, gwJointNavalUnitIds, polishReserve, setPolishReserve,
    deployLimit, deployFree, canDeployHere, canGwDraft, canGwDeployHere,
    polishArmyDecision, polishReserveDecision, myOnMapArmies, myForts, myMinorAllies,
    ownLandInSelected, ownNavalInSelected, potentialLandTargets, potentialNavalTargets,
    onOpenReference, showUnavailable, setShowUnavailable,
    targeting = null, submitTargeting, onSelect, selectToken,
  } = props;

  // The same hook and engine gates as the Orders page, so a row refused there is
  // refused here with the same printed reason.
  const rows = useSpaceActions({
    G, viewer, phase, selected, selectedUnit, selectedUnitIds,
    cp: cpBudget(), canAct, canActionCard, war, me, moves, doAction,
    myOnMapArmies, myForts, myMinorAllies, ownLandInSelected, ownNavalInSelected,
    potentialLandTargets, potentialNavalTargets, deployLimit, deployFree, canDeployHere,
    canGwDraft, canGwDeployHere, polishArmyDecision, polishReserveDecision, polishReserve,
    gwJointNavalAllies, gwJointNavalUnitIds, startMoveTargeting,
    startBattle: () => battleFrom !== selected && setBattleFrom.current(selected),
    startNavalBattle: () => navalFrom !== selected && setNavalFrom.current(selected),
    locale, battleFrom, navalFrom,
  });

  const spaceName = moveConsoleSpaceLabel(locale, selected);
  const legal = rows.filter((row) => isMovementRow(row) && row.enabled).length;

  /**
   * The seat's commanded counters, grouped by space and in printed-map order. The
   * commands test is the board's own (`unitIsCommanded`), so a controlled minor or
   * a Great War ally's counters appear exactly as they do in Orders. Selecting one
   * here runs the same dispatch as clicking its counter (`selectToken`), which is
   * what arms the soft targeting the map's rings and this page's target buttons read.
   */
  const forceRows = React.useMemo(() => {
    if (!canAct || viewer === null || selectToken === undefined) return [];
    const out: {space: SpaceId; label: string; units: Unit[]}[] = [];
    for (const id of SPACE_IDS) {
      const state = G.spaces[id];
      if (state === undefined) continue;
      const units = state.units
        .map((unitId) => G.units[unitId])
        .filter((unit): unit is Unit => unit !== undefined && unitIsCommanded(G, viewer, unit, phase));
      if (units.length > 0) out.push({space: id, label: spaceLabel(id, locale), units});
    }
    return out;
    // `unitIsCommanded` closes over G/phase; G is the trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [G, phase, viewer, canAct, selectToken, locale]);

  /** While targeting, the destinations as buttons: the same `submitTargeting` the map submits. */
  const targetButtons = targeting !== null && submitTargeting !== undefined
    ? targeting.targets.map((id) => ({
        id,
        label: spaceLabel(id, locale),
        intents: targeting.byTarget?.[id] ?? [targeting.intent],
      }))
    : [];

  return (
    <IEPanel
      className="ie-move-console"
      title={bi(locale, "Move & battle", "移动与战斗")}
      actions={spaceName === null ? undefined : <span className="ie-move-console-space">{spaceName}</span>}
    >
      <div className="ie-move-console-body" data-testid="ie-war-move-console">
        {forceRows.length > 0 && (
          <div className="ie-war-force" data-testid="ie-war-force">
            <div className="ie-war-force-head">
              <span className="ie-section-title">{bi(locale, "My forces", "我的部队")}</span>
              <span className="ie-muted">{bi(locale, "Pick a counter here; the map stays optional.", "在此点选单位即可，地图可选。")}</span>
            </div>
            {forceRows.map((row) => (
              <div key={row.space} className="ie-war-force-row" data-testid={`ie-war-force-space-${row.space}`}>
                <button
                  type="button"
                  className="ie-btn secondary ie-btn-xs ie-war-force-space"
                  onClick={() => onSelect?.(row.space)}
                  title={bi(locale, `Select ${row.label}`, `选择${row.label}`)}
                >
                  {row.label}
                </button>
                {row.units.map((unit) => (
                  <button
                    key={unit.id}
                    type="button"
                    className={`ie-btn secondary ie-btn-xs${selectedUnitIds.includes(unit.id) ? " selected" : ""}`}
                    aria-pressed={selectedUnitIds.includes(unit.id)}
                    data-testid={`ie-war-force-unit-${unit.id}`}
                    onClick={() => selectToken?.(row.space, [unit.id])}
                  >
                    {unitLabel(unit, t, locale)}
                  </button>
                ))}
              </div>
            ))}
          </div>
        )}
        {targetButtons.length > 0 && (
          <div className="ie-war-targets" data-testid="ie-war-targets">
            <div className="ie-war-force-head">
              <span className="ie-section-title">{bi(locale, "Legal destinations", "合法目的地")}</span>
              <span className="ie-muted">{bi(locale, `${targetButtons.length} available from ${spaceLabel(targeting!.from, locale)}`, `自${spaceLabel(targeting!.from, locale)}出发 ${targetButtons.length} 处可用`)}</span>
            </div>
            {targetButtons.map((target) => (
              <button
                key={target.id}
                type="button"
                className="ie-btn secondary"
                data-testid={`ie-war-target-${target.id}`}
                onClick={() => submitTargeting!(target.id)}
              >
                {target.label}
                {" · "}
                {target.intents.map((intent) => intentLabel(intent, locale)).join(" / ")}
              </button>
            ))}
          </div>
        )}
        {spaceName === null ? (
          <div className="ie-muted" data-testid="ie-war-move-hint">
            {bi(locale,
              "Pick a space and a unit here — or on the map — then choose where it goes; the same action rows follow below.",
              "在此（或在地图上）点选空间与单位，再选目的地；下方是同一组行动。")}
          </div>
        ) : (
          <>
            <div className="ie-move-console-head" data-testid="ie-war-move-space">
              <b>{spaceName}</b>
              <span className="ie-muted">
                {canAct
                  ? ` · ${bi(locale, `${legal} move/battle available`, `${legal} 项移动或战斗可用`)}`
                  : canPhaseAct
                    ? ` · ${bi(locale, `${PHASE_LABEL(t, phase)} phase`, `${PHASE_LABEL(t, phase)}阶段`)}`
                    : ` · ${bi(locale, "read-only", "只读")}`}
              </span>
            </div>
            {/* Unit first: choosing one is the first click of every move. */}
            <SpaceUnitPicker
              G={G} selected={selected} viewer={viewer} me={me} locale={locale} t={t} phase={phase} canAct={canAct}
              selectedUnit={selectedUnit} setSelectedUnit={setSelectedUnit}
              selectedUnitIds={selectedUnitIds}
              toggleUnitSelection={toggleUnitSelection}
              selectUnitGroup={selectUnitGroup}
              pending={pending} canDecide={canDecide}
              doAction={doAction} moves={moves}
              cpRemaining={cpBudget()}
              testIdPrefix="ie-war-"
            />
            <SpaceActionsPanel
              G={G} selected={selected} viewer={viewer} me={me} locale={locale} t={t} phase={phase} canAct={canAct}
              onOpenReference={onOpenReference}
              rows={rows}
              rowFilter={isMovementRow}
              testIdPrefix="ie-war-"
              showHead={false}
              cpRemaining={cpBudget()}
              polishReserve={polishReserve} setPolishReserve={setPolishReserve}
              selectedUnitDef={selectedUnitDef} setSelectedUnit={setSelectedUnit}
              battleFrom={battleFrom} setBattleFrom={(id) => setBattleFrom.current(id)}
              navalFrom={navalFrom} setNavalFrom={(id) => setNavalFrom.current(id)}
              showUnavailable={showUnavailable} setShowUnavailable={setShowUnavailable}
            />
            {selectedUnitDef === undefined && (
              <div className="ie-hint" data-testid="ie-war-move-pick-unit">
                {bi(locale, "Pick a unit above to see its legal destinations here and on the map.", "点选上方单位后，此处与地图会一并标出合法目的地。")}
              </div>
            )}
          </>
        )}
      </div>
    </IEPanel>
  );
};
