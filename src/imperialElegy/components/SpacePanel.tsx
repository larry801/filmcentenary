/** The selected space: what it *is* (`SpaceDetailPanel`) and what this seat may *do* (`SpaceActionsPanel`); `SpacePanel` composes both for the suites.  Legal rows form the "available now" strip, refused rows fold with their printed reason. */
import React from "react";
import {ImperialElegyState, Power, SpaceId, Unit} from "../types";
import {SPACES, neighboursOf, spaceLabel} from "../constant/spaces";
import {effectiveKeyType, gwAllyImpulseFor, gwEntryLocked, hasLoc} from "../engine/rules";
import {diplomacyHolders} from "../engine/foreignAffairs";
import {polishReserveDeployer} from "../engine/poland";
import {IEPanel} from "./theme";
import {RuleLink} from "./RuleRef";
import {ActionRow} from "./ActionRow";
import {ieT} from "./i18n";
import {bi, controlLabel, minorPowerName, spaceTypeLabel, unitIsCommanded, unitLabel} from "./boardHelpers";
import {spaceFlashpointLines} from "./flashpointHints";
import {ACTION_GROUP_LABELS, ACTION_GROUP_ORDER, armyRefillAction, type ActionGroupId, type SpaceAction} from "./actionAvailability";
import {readShowUnavailable, writeShowUnavailable} from "./preferences";
import {useSpaceActions} from "./spaceActionModel";

/** What both halves need: the selection, the seat, the phase. */
interface SpaceBaseProps {
  G: ImperialElegyState;
  selected: SpaceId | null;
  viewer: Power | null;
  me: ImperialElegyState["powers"][Power] | null;
  locale: "en" | "zh_CN";
  t: ReturnType<typeof ieT>;
  phase: string;
  canAct: boolean;
}

// --- Space details (read + unit selection) ---

export interface SpaceUnitPickerProps extends SpaceBaseProps {
  selectedUnit: string | null;
  setSelectedUnit: (id: string | null) => void;
  /** Namespace for the picker's test ids: it is printed twice (Orders page and War tab), both mounted, so addresses must differ. */
  testIdPrefix?: string;
  /** Every unit of the current selection, primary first (12.15/16.1 stacks). */
  selectedUnitIds?: string[];
  /** Add or remove one unit from the current selection (the stack form). */
  toggleUnitSelection?: (id: string) => void;
  /** Replace the selection with a stack in one dispatch; a loop of `toggleUnitSelection` loses units to React batching. */
  selectUnitGroup?: (ids: string[]) => void;
  pending: ImperialElegyState["pending"];
  canDecide: boolean;
  /** Runs a move; `describe` lets the board explain a refusal. */
  doAction: (fn: () => void, describe?: {label: string; reason?: string}) => void;
  moves: Record<string, (...args: any[]) => void>;
  /** This impulse's wallet, for the per-army 12.2 refill button; omitted reads as 0. */
  cpRemaining?: number;
}

export interface SpaceDetailPanelProps extends SpaceBaseProps {
  /** The Orders page already prints the space's name and controller above the page; omit them here. */
  hideIdentity?: boolean;
  /** The selection, so the read-only chips can mark which units are chosen. */
  selectedUnitIds?: string[];
  pending: ImperialElegyState["pending"];
  canDecide: boolean;
  /** Runs a move; `describe` lets the board explain a refusal. */
  doAction: (fn: () => void, describe?: {label: string; reason?: string}) => void;
  moves: Record<string, (...args: any[]) => void>;
  /** Opens the reference drawer at the flashpoint chart. */
  onOpenReference?: (anchor: string) => void;
}

export const SpaceDetailPanel = (props: SpaceDetailPanelProps) => {
  const {
    G, selected, viewer, me, locale, t, hideIdentity = false,
    selectedUnitIds = [], pending, canDecide, doAction, moves, onOpenReference,
  } = props;

  const selectedSpace = selected ? SPACES[selected] : null;
  const selectedState = selected ? G.spaces[selected] : null;

  return (
    <IEPanel className="ie-space-detail-panel" title={t.spaceDetail}>
      {!selectedSpace || !selectedState ? <div className="ie-muted">{t.noSpace}</div> : (
        <div className="ie-space-detail" data-testid="ie-space-detail">
          {hideIdentity
            ? <h4 className="ie-space-detail-type">{spaceTypeLabel(locale, selectedSpace.type)}</h4>
            : <h4>{locale === "zh_CN" ? selectedSpace.nameZh : selectedSpace.name} <span className="ie-muted">({spaceTypeLabel(locale, selectedSpace.type)})</span></h4>}
          <div>
            {!hideIdentity && <><strong>{t.control}:</strong> {controlLabel(t, selectedState.control, locale)} · </>}
            <strong>{t.influence}:</strong> {controlLabel(t, selectedState.influence ?? null, locale)} · <strong>{t.diplomacy}:</strong> {diplomacyHolders(selectedState).map((power) => controlLabel(t, power, locale)).join(", ") || "—"} · <strong>{t.ally}:</strong> {controlLabel(t, selectedState.ally ?? null, locale)}
          </div>
          <div>
            <strong>{t.fort}:</strong> {selectedState.fort ? `${selectedState.fort.level} (${controlLabel(t, selectedState.fort.power, locale)})` : "—"} · <strong>{t.pacification}:</strong> {selectedState.pacification ?? 0} · <strong>{t.rebellion}:</strong> {selectedState.rebellion ? `${minorPowerName(locale, selectedState.rebellion.minor)} (${selectedState.rebellion.step})` : "—"}
          </div>
          {selectedSpace.ports?.length ? <div><strong>{t.ports}:</strong> {selectedSpace.ports.map((p) => spaceLabel(p, locale)).join(", ")}</div> : null}
          {selectedSpace.flashpoints?.length ? (
            <div data-testid="ie-space-flashpoints">
              <strong>{bi(locale, "Flashpoints", "热点")}:</strong>{" "}
              {spaceFlashpointLines(G, selected!, viewer, locale).join(" · ")}{" "}
              <RuleLink
                anchor="chart:map-flashpoints"
                locale={locale}
                label={bi(locale, "Flashpoints chart", "热点图表")}
                onOpenReference={onOpenReference}
                testId="ie-space-flashpoint-ref"
              />
            </div>
          ) : null}
          {effectiveKeyType(G, selected!) !== undefined && (
            <div data-testid="ie-space-key-type">
              <strong>{t.keyType}:</strong>{" "}
              {effectiveKeyType(G, selected!) === "colonial" ? t.keyTypeColonial : t.keyTypeTerritorial}
              {selectedState.keyTypeOverride !== undefined && selectedState.keyTypeOverride !== selectedSpace.keyType
                ? ` (${bi(locale, "changed in play", "游戏中变更")})`
                : ""}
            </div>
          )}
          <div><strong>{t.connections}:</strong> {neighboursOf(selected!).map((id) => spaceLabel(id, locale)).join(", ")}</div>
          {viewer && me && <div><strong>{t.supply}:</strong> {hasLoc(G, viewer, selected!) ? t.inSupply : t.outOfSupply}</div>}
          {/* Read-only: picking a unit starts an action, so the buttons live on
              the Actions page; here the chips only mark the selection. */}
          <div className="ie-space-units" data-testid="ie-space-units">
            <strong>{hideIdentity ? bi(locale, "Units (read-only)", "驻军（只读）") : t.units}:</strong> {selectedState.units.length === 0 ? "—" : selectedState.units.map((id) => {
              const u = G.units[id];
              if (!u) return null;
              const isPendingUnit = canDecide && pending !== null && pending.options.some((o) => o.id === id);
              const selectedHere = selectedUnitIds.includes(id);
              return (
                <span
                  key={id}
                  className={`ie-unit-chip${isPendingUnit ? " pending" : ""}${selectedHere ? " selected" : ""}`}
                  data-testid={`ie-space-unit-${id}`}
                  aria-current={selectedHere ? "true" : undefined}
                >
                  {unitLabel(u, t, locale)}
                </span>
              );
            })}</div>
        </div>
      )}
    </IEPanel>
  );
};

/** The unit buttons, first click of most actions; on the Actions page because selecting a unit arms the map's rings. */
export const SpaceUnitPicker = (props: SpaceUnitPickerProps) => {
  const {
    G, selected, viewer, locale, t, phase, canAct,
    selectedUnit, setSelectedUnit, selectedUnitIds = [], toggleUnitSelection, selectUnitGroup,
    pending, canDecide, doAction, moves,
    cpRemaining = 0,
    testIdPrefix = "ie-",
  } = props;
  /** `ie-unit-…` on the Orders page, `ie-war-unit-…` in the War tab's copy. */
  const tid = (name: string): string => `${testIdPrefix}${name}`;

  const selectedState = selected ? G.spaces[selected] : null;
  if (selectedState === null) return null;
  const commandedOwner = viewer === null ? null : gwAllyImpulseFor(G, viewer) ?? viewer;
  const commanded = (unit: Unit): boolean => unitIsCommanded(G, viewer, unit, phase);

  const ownUnits = selectedState.units
    .map((id) => G.units[id])
    .filter((u): u is Unit => u !== undefined && viewer !== null && commanded(u));
  if (ownUnits.length === 0) return null;

  // A 15.4 controlled minor fights for its controller, but 12.15/16.1 moves accept only the seat's counters (27.5 in the GW); "move all" must not leave it behind.
  const moveCapable = (unit: Unit): boolean =>
    phase === "gwManeuver" || unit.owner === commandedOwner;
  const movable = ownUnits.filter((u) => !(u.flags?.deployedThisImpulse === true) && !gwEntryLocked(u) && moveCapable(u));
  const allSelected = movable.length > 0 && movable.every((u) => selectedUnitIds.includes(u.id));

  return (
    <div className="ie-unit-picker" data-testid={tid("unit-picker")}>
      {phase === "gwManeuver" && selectedUnitIds.length > 1 && selectedUnitIds.some(id => !G.units[id]?.naval) &&
        <div role="status">{bi(locale, "Split the stack. March or rail one army at a time.", "请拆分部队，大战每次只能移动一支陆军。")}</div>}
      <div className="ie-space-units">
        <strong>{bi(locale, "Choose a unit", "选择单位")}</strong>
        {selectedState.units.map((id) => {
          const u = G.units[id];
          if (!u) return null;
          const mine = viewer !== null && commanded(u);
          const isPendingUnit = canDecide && pending !== null && pending.options.some((o) => o.id === id);
          if (!mine) return <span key={id} className={`ie-unit-chip${isPendingUnit ? " pending" : ""}`}>{unitLabel(u, t, locale)}</span>;
          if (isPendingUnit) return <button key={id} className="ie-btn secondary selected" aria-pressed onClick={() => doAction(() => moves.resolvePending(id), {label: unitLabel(u, t, locale)})}>{unitLabel(u, t, locale)}</button>;
          const selectedHere = selectedUnitIds.includes(id);
          // Clicking toggles the unit, so several units of one space can move as
          // one action (12.15 land stacks, 16.1 fleets).
          const onClick = toggleUnitSelection !== undefined
            ? () => (selectedUnit === id && selectedUnitIds.length === 1 ? setSelectedUnit(null) : toggleUnitSelection(id))
            : () => setSelectedUnit(id);
          // 12.2: a reduced standing army of the seat's own flips back to full in
          // place for 1 CP, and the player picks which counter — the space's
          // "Recruit army" row would flip the first reduced one instead.
          const refill = viewer === null ? null : armyRefillAction({
            G, viewer, space: selected!, unit: u, phase, cp: cpRemaining, canAct, moves, locale,
          });
          return (
            <span key={id} className="ie-unit-entry">
              <button data-testid={tid(`unit-${id}`)} className="ie-btn secondary" aria-pressed={selectedHere} onClick={onClick}>{unitLabel(u, t, locale)}</button>
              {refill !== null && (
                <>
                  <button
                    type="button"
                    data-testid={tid(`unit-refill-${id}`)}
                    data-enabled={refill.enabled ? "true" : "false"}
                    className="ie-btn secondary ie-mini"
                    disabled={!refill.enabled}
                    title={refill.reason ?? refill.label}
                    aria-label={`${bi(locale, "Refill", "补满")} ${unitLabel(u, t, locale)}`}
                    onClick={() => doAction(() => refill.run(), {label: refill.label, reason: refill.reason})}
                  >
                    {refill.label}
                  </button>
                  {!refill.enabled && refill.reason !== undefined && (
                    <span className="ie-action-reason">{refill.reason}</span>
                  )}
                </>
              )}
            </span>
          );
        })}
      </div>
      {/*
        * Whole-stack shortcut: 12.15/16.1 move "all" units, so select every commanded one that can leave.
        */}
      {canAct && movable.length > 1 && (
        <div className="ie-space-select-all">
          <button
            type="button"
            className="ie-btn secondary ie-mini"
            data-testid={tid("select-stack")}
            data-all-selected={allSelected ? "true" : "false"}
            onClick={() => {
              if (allSelected) { setSelectedUnit(null); return; }
              // One dispatch, not "select first then toggle the rest": React
              // batches these, so a second dispatch reads pre-batch state.
              selectUnitGroup?.(movable.map((unit) => unit.id));
            }}
          >
            {allSelected
              ? bi(locale, "Clear selection", "取消选择")
              : bi(locale, `Select all ${movable.length} units`, `全选 ${movable.length} 个单位`)}
          </button>
        </div>
      )}
    </div>
  );
};

// --- Space actions (the write side) ---

export interface SpaceActionsPanelProps extends SpaceBaseProps {
  /** Opens the reference drawer (the "?" next to the action list). */
  onOpenReference?: (anchor: string) => void;
  /** The rows `useSpaceActions` computed for this selection. */
  rows: SpaceAction[];
  /** Live "show unavailable" preference; omitted reads storage on mount, the board passes its state so the menu applies live. */
  showUnavailable?: boolean;
  setShowUnavailable?: (open: boolean) => void;
  cpRemaining: number;
  /** 22.5(2): the deploy-reserves row's Polish-reserve modifier. */
  polishReserve: boolean;
  setPolishReserve: (b: boolean) => void;
  selectedUnitDef: Unit | undefined;
  setSelectedUnit: (id: string | null) => void;
  battleFrom: SpaceId | null;
  setBattleFrom: (id: SpaceId | null) => void;
  navalFrom: SpaceId | null;
  setNavalFrom: (id: SpaceId | null) => void;
  /** Render only accepted rows: the War tab prints this list's movement half, with identical labels, costs and reasons. */
  rowFilter?: (row: SpaceAction) => boolean;
  /** Namespace for every test id inside the panel; both bodies stay mounted, so addresses must not collide. */
  testIdPrefix?: string;
  /** 12.2 / 22.5 no-space rows: their legal rows join the one available list and their refusals join the fold. */
  spacelessRows?: SpaceAction[];
  /** Namespace for the no-space rows (Orders and the player mat both mount them). */
  spacelessTestIdPrefix?: string;
  /** Print the space's own heading (default true; the Orders page and War tab supply it instead). */
  showHead?: boolean;
  /** The heading's one count, passed by the board so the list and heading cannot disagree. */
  availableCount?: number;
}

/** The space's name and control, always on screen above the action list. */
const ActionsHeading = ({G, selected, locale, t, testIdPrefix = "ie-"}: Pick<SpaceBaseProps, "G" | "selected" | "locale" | "t"> & {testIdPrefix?: string}) => {
  const space = selected ? SPACES[selected] : null;
  const state = selected ? G.spaces[selected] : null;
  if (!space || !state) return <div className="ie-muted" data-testid={`${testIdPrefix}actions-space`}>{t.noSpace}</div>;
  return (
    <div className="ie-actions-space" data-testid={`${testIdPrefix}actions-space`}>
      <b>{locale === "zh_CN" ? space.nameZh : space.name}</b>
      <span className="ie-muted"> · {t.control}: {controlLabel(t, state.control, locale)}</span>
    </div>
  );
};

export const SpaceActionsPanel = (props: SpaceActionsPanelProps) => {
  const {
    G, selected, viewer, me, locale, t, canAct, onOpenReference,
    rows: allRows,
    polishReserve, setPolishReserve,
    battleFrom, setBattleFrom, navalFrom, setNavalFrom,
    rowFilter, testIdPrefix = "ie-", spacelessRows = [], spacelessTestIdPrefix = "ie-spaceless-",
    showHead = true,
    availableCount: liveAvailableCount,
    showUnavailable: liveShowUnavailable, setShowUnavailable: setLiveShowUnavailable,
  } = props;
  const rows = rowFilter === undefined ? allRows : allRows.filter(rowFilter);
  // A088 / UK-3: these free-CP grants are part of this impulse's budget without
  // appearing in `cpRemaining`, so the foot still notes them.
  const freeGrants = me === null
    ? 0
    : Number(me.flags.freeColonialCp ?? 0) + Number(me.flags.freeOperationCp ?? 0) + Number(me.flags.freeIndianCp ?? 0);

  /** Fold state remembered per browser (`ie_show_unavailable`); the board supplies it live, otherwise storage is read once. */
  const [internalShow, setInternalShow] = React.useState<boolean>(() => readShowUnavailable());
  const showUnavailable = liveShowUnavailable ?? internalShow;
  const setShowUnavailable = (open: boolean) => {
    // The board owns the preference when connected (so the menu, fold and
    // storage cannot drift); otherwise the panel writes it directly.
    if (setLiveShowUnavailable !== undefined) setLiveShowUnavailable(open);
    else {
      writeShowUnavailable(open);
      setInternalShow(open);
    }
  };

  /** Legal rows, cheapest first (the list is clicked without reading); ties keep list order. */
  const enabledRows: SpaceAction[] = React.useMemo(
    () => rows.filter((item) => item.enabled).sort((a, b) => a.cost - b.cost),
    [rows],
  );
  const refusedRows: SpaceAction[] = React.useMemo(
    () => rows.filter((item) => !item.enabled),
    [rows],
  );
  const enabledSpaceless: SpaceAction[] = React.useMemo(
    () => spacelessRows.filter((item) => item.enabled).sort((a, b) => a.cost - b.cost),
    [spacelessRows],
  );
  const refusedSpaceless: SpaceAction[] = React.useMemo(
    () => spacelessRows.filter((item) => !item.enabled),
    [spacelessRows],
  );
  /** The one available list: the no-space rows stay together under their small label, cheapest group first. */
  const availableGroups: {key: "spaceless" | "space"; label?: string; rows: {key: string; item: SpaceAction; prefix: string}[]}[] = [];
  if (enabledSpaceless.length > 0) {
    availableGroups.push({
      key: "spaceless",
      label: bi(locale, "No space needed", "无需地点"),
      rows: enabledSpaceless.map((item) => ({key: `spaceless-${item.uid ?? item.id}`, item, prefix: spacelessTestIdPrefix})),
    });
  }
  if (enabledRows.length > 0) {
    availableGroups.push({
      key: "space",
      rows: enabledRows.map((item) => ({key: `space-${item.uid ?? item.id}`, item, prefix: testIdPrefix})),
    });
  }
  availableGroups.sort((a, b) => {
    const ca = a.rows[0].item.cost;
    const cb = b.rows[0].item.cost;
    if (ca !== cb) return ca - cb;
    if (a.key === b.key) return 0;
    return a.key === "spaceless" ? -1 : 1;
  });
  const availableCount = liveAvailableCount ?? (enabledRows.length + enabledSpaceless.length);
  /** Refused rows by printed group, so the fold reads like the player aid. */
  const refusedByGroup = React.useMemo(() => {
    const out: {group: ActionGroupId; items: {key: string; item: SpaceAction; prefix: string}[]}[] = [];
    for (const group of ACTION_GROUP_ORDER) {
      const items = [
        ...refusedRows.filter((item) => item.group === group)
          .map((item) => ({key: `space-${item.uid ?? item.id}`, item, prefix: testIdPrefix})),
        ...refusedSpaceless.filter((item) => item.group === group)
          .map((item) => ({key: `spaceless-${item.uid ?? item.id}`, item, prefix: spacelessTestIdPrefix})),
      ];
      if (items.length > 0) out.push({group, items});
    }
    return out;
  }, [refusedRows, refusedSpaceless, testIdPrefix, spacelessTestIdPrefix]);
  const refusedCount = refusedRows.length + refusedSpaceless.length;

  /** 22.5(2): only the Polish controller carries the reserve-army modifier. */
  const polishOwner = viewer !== null && polishReserveDeployer(G) === viewer;
  const deployLegal = enabledRows.some((item) => item.id === "deployReserves");

  return (
    <section className="ie-space-actions" data-testid={`${testIdPrefix}space-actions`}>
      {showHead && <ActionsHeading G={G} selected={selected} locale={locale} t={t} testIdPrefix={testIdPrefix}/>}

      {canAct && (
        <div className="ie-action-groups" data-testid={`${testIdPrefix}action-list`}>
          <div className="ie-action-section-head">
            {(availableCount > 0 || selected !== null) && (
              <span className="ie-action-section-title">{bi(locale, "Actions", "可做行动")}</span>
            )}
            {/* The player aid's cost list, rendered from ACTION_COSTS. */}
            <RuleLink anchor="rules:costs" locale={locale} onOpenReference={onOpenReference} testId={`${testIdPrefix}rule-ref-action-costs`}/>
          </div>

          {/*
            * The legal rows and their only copy, cheapest first, in one list:
            * the no-space rows are a small labelled subgroup, not a second box.
            */}
          {availableCount > 0 ? (
            <div className="ie-action-now" data-testid={`${testIdPrefix}action-available`} data-count={availableCount}>
              {availableGroups.map((group, groupIndex) => (
                <div
                  key={group.key}
                  className="ie-action-subgroup"
                  data-testid={group.key === "spaceless" ? `${spacelessTestIdPrefix}spaceless` : undefined}
                >
                  {group.label !== undefined && <span className="ie-action-subgroup-label">{group.label}</span>}
                  <div className="ie-actions-grid">
                    {group.rows.map((entry, rowIndex) => (
                      <ActionRow
                        key={entry.key}
                        item={entry.item}
                        testIdPrefix={entry.prefix}
                        primary={groupIndex === 0 && rowIndex === 0}
                      />
                    ))}
                  </div>
                </div>
              ))}
              {/* 22.5(2): the modifier belongs to the deploy row, which lives in
                  this list while it is legal. */}
              {deployLegal && polishOwner && (
                <label className="ie-inline ie-check" data-testid={`${testIdPrefix}polish-reserve-toggle`} title={bi(locale, "22.5(2): a deploy-reserves action may also deploy one Polish reserve army.", "22.5(2)：部署预备军行动可额外部署 1 支波兰预备军。")}>
                  <input type="checkbox" checked={polishReserve} onChange={(e) => setPolishReserve(e.target.checked)} />
                  {bi(locale, "Also deploy 1 Polish reserve army", "同时部署 1 支波兰预备军")}
                </label>
              )}
            </div>
          ) : selected !== null ? (
            <div className="ie-muted" data-testid={`${testIdPrefix}action-none`}>
              {bi(locale, "No action is legal in this space right now.", "此空间当前没有可执行的行动。")}
            </div>
          ) : null}

          {/*
            * Refused rows fold but never drop: their reason teaches the restriction.
            */}
          {refusedByGroup.length > 0 && (
            <details
              className="ie-unavailable"
              data-testid={`${testIdPrefix}unavailable`}
              open={showUnavailable}
              onToggle={(event) => {
                const open = (event.currentTarget as HTMLDetailsElement).open;
                setShowUnavailable(open);
              }}
            >
              <summary className="ie-unavailable-summary" data-testid={`${testIdPrefix}unavailable-summary`}>
                {bi(locale, `Unavailable (${refusedCount})`, `不可用（${refusedCount}）`)}
              </summary>
              <div className="ie-unavailable-body">
                {refusedByGroup.map(({group, items}) => (
                  <section key={group} className="ie-action-group" data-testid={`${testIdPrefix}actions-${group}`} data-available="0">
                    <h5 className="ie-action-group-title">
                      {locale === "zh_CN" ? ACTION_GROUP_LABELS[group].zh : ACTION_GROUP_LABELS[group].en}
                    </h5>
                    <div className="ie-actions-grid">
                      {items.map((entry) => (
                        <ActionRow key={entry.key} item={entry.item} testIdPrefix={entry.prefix}/>
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            </details>
          )}
        </div>
      )}

      {canAct && (battleFrom !== null || navalFrom !== null) && (
        <div className="ie-target-hint" data-testid={`${testIdPrefix}target-hint`}>
          <strong>{battleFrom ?? navalFrom}</strong>: {bi(locale, "choose a highlighted adjacent target space on the map.", "在地图上选择高亮的相邻目标空间。")}
          <button className="ie-btn secondary ie-mini" onClick={() => { setBattleFrom(null); setNavalFrom(null); }}>{t.cancel}</button>
        </div>
      )}

      {/* CP itself sits in the always-on status strip; only the event grant needs a note here. */}
      {canAct && freeGrants > 0 && (
        <div className="ie-action-foot" data-testid={`${testIdPrefix}action-foot`}>
          <span className="ie-action-cp-note">
            {bi(locale,
              `plus ${freeGrants} event CP for its printed actions`,
              `另有 ${freeGrants} 点事件赠予 CP（仅限对应行动）`)}
          </span>
        </div>
      )}
    </section>
  );
};

// --- The composite (suites that render the panel on its own) ---

export interface SpacePanelProps extends SpaceBaseProps {
  /** Unit-picker selection state; the rows' engine inputs follow when `rows` is omitted. */
  selectedUnit?: string | null;
  setSelectedUnit?: (id: string | null) => void;
  selectedUnitIds?: string[];
  toggleUnitSelection?: (id: string) => void;
  selectUnitGroup?: (ids: string[]) => void;
  pending?: ImperialElegyState["pending"];
  canDecide?: boolean;
  selectedUnitDef?: Unit;
  /** The board's action wrapper and move bag; the panel suites pass them too. */
  doAction: (fn: () => void, describe?: {label: string; reason?: string}) => void;
  moves: Record<string, (...args: any[]) => void>;
  /** Opens the reference drawer; forwarded to the Actions half only. */
  onOpenReference?: (anchor: string) => void;
  /** The rows the board computed; omitted means "compute them here". */
  rows?: SpaceAction[];
  cpRemaining?: number;
  canSpend?: (cost: number) => boolean;
  canActionCard?: boolean;
  war?: ImperialElegyState["war"];
  polishReserve?: boolean;
  setPolishReserve?: (b: boolean) => void;
  battleFrom?: SpaceId | null;
  navalFrom?: SpaceId | null;
  /** The board holds these as refs; the suites pass plain setters. */
  setBattleFrom?: React.MutableRefObject<(id: SpaceId | null) => void> | ((id: SpaceId | null) => void);
  setNavalFrom?: React.MutableRefObject<(id: SpaceId | null) => void> | ((id: SpaceId | null) => void);
  startMoveTargeting?: () => void;
  // The inputs `spaceActions` needs when the caller does not pass `rows`.
  polishArmyDecision?: {allowed: boolean; cost: number; reasons: string[]} | null;
  polishReserveDecision?: {allowed: boolean; cost: number; reasons: string[]} | null;
  gwJointNavalAllies?: Power[];
  gwJointNavalUnitIds?: (ally: Power) => string[];
  myOnMapArmies?: number;
  myForts?: number;
  myMinorAllies?: number;
  ownLandInSelected?: Unit[];
  ownNavalInSelected?: Unit[];
  potentialLandTargets?: SpaceId[];
  potentialNavalTargets?: SpaceId[];
  deployLimit?: number;
  deployFree?: boolean;
  canDeployHere?: boolean;
  canGwDraft?: boolean;
  canGwDeployHere?: boolean;
}

/** The board passes refs, the suites pass setters: call whichever arrives. */
const invokeSetter = (
  setter: React.MutableRefObject<(id: SpaceId | null) => void> | ((id: SpaceId | null) => void) | undefined,
  id: SpaceId | null,
): void => {
  if (setter === undefined) return;
  if (typeof setter === "function") setter(id);
  else setter.current(id);
};

/** Detail + actions for the panel suites; the board uses separate Orders pages.  Computes rows when the caller does not supply them. */
export const SpacePanel = (props: SpacePanelProps) => {
  const {
    G, selected, viewer, me, locale, t, phase, canAct, selectedUnit, selectedUnitDef,
    setBattleFrom, setNavalFrom, cpRemaining, canActionCard, war,
    polishArmyDecision, polishReserveDecision, polishReserve, gwJointNavalAllies, gwJointNavalUnitIds,
    startMoveTargeting, doAction, moves,
  } = props;
  const battleFrom = props.battleFrom ?? null;
  const navalFrom = props.navalFrom ?? null;

  const computedRows = useSpaceActions({
    G, viewer, phase, selected, selectedUnit: selectedUnit ?? null,
    selectedUnitIds: props.selectedUnitIds,
    cp: cpRemaining ?? 0,
    canAct, canActionCard: canActionCard ?? false, war: war ?? null, me, moves, doAction,
    myOnMapArmies: props.myOnMapArmies ?? 0,
    myForts: props.myForts ?? 0,
    myMinorAllies: props.myMinorAllies ?? 0,
    ownLandInSelected: props.ownLandInSelected ?? [],
    ownNavalInSelected: props.ownNavalInSelected ?? [],
    potentialLandTargets: props.potentialLandTargets ?? [],
    potentialNavalTargets: props.potentialNavalTargets ?? [],
    deployLimit: props.deployLimit ?? 0,
    deployFree: props.deployFree ?? false,
    canDeployHere: props.canDeployHere ?? false,
    canGwDraft: props.canGwDraft ?? false,
    canGwDeployHere: props.canGwDeployHere ?? false,
    polishArmyDecision: polishArmyDecision ?? null,
    polishReserveDecision: polishReserveDecision ?? null,
    polishReserve: polishReserve ?? false,
    gwJointNavalAllies: gwJointNavalAllies ?? [],
    gwJointNavalUnitIds: gwJointNavalUnitIds ?? (() => []),
    startMoveTargeting,
    startBattle: () => battleFrom !== selected && invokeSetter(setBattleFrom, selected),
    startNavalBattle: () => navalFrom !== selected && invokeSetter(setNavalFrom, selected),
    locale, battleFrom, navalFrom,
  });
  const rows = props.rows ?? computedRows;

  return (
    <>
      <SpaceDetailPanel
        G={G} selected={selected} viewer={viewer} me={me} locale={locale} t={t} phase={phase} canAct={canAct}
        selectedUnitIds={props.selectedUnitIds}
        pending={props.pending ?? null} canDecide={props.canDecide ?? false}
        doAction={doAction} moves={moves}
      />
      <SpaceUnitPicker
        G={G} selected={selected} viewer={viewer} me={me} locale={locale} t={t} phase={phase} canAct={canAct}
        selectedUnit={selectedUnit ?? null}
        setSelectedUnit={props.setSelectedUnit ?? (() => undefined)}
        selectedUnitIds={props.selectedUnitIds}
        toggleUnitSelection={props.toggleUnitSelection}
        selectUnitGroup={props.selectUnitGroup}
        pending={props.pending ?? null} canDecide={props.canDecide ?? false}
        doAction={doAction} moves={moves}
        cpRemaining={cpRemaining ?? 0}
      />
      <SpaceActionsPanel
        G={G}
        selected={selected}
        viewer={viewer}
        me={me}
        locale={locale}
        t={t}
        phase={phase}
        canAct={canAct}
        onOpenReference={props.onOpenReference}
        rows={rows}
        cpRemaining={cpRemaining ?? 0}
        polishReserve={polishReserve ?? false}
        setPolishReserve={props.setPolishReserve ?? (() => undefined)}
        selectedUnitDef={selectedUnitDef}
        setSelectedUnit={props.setSelectedUnit ?? (() => undefined)}
        battleFrom={battleFrom ?? null}
        setBattleFrom={(id) => invokeSetter(setBattleFrom, id)}
        navalFrom={navalFrom ?? null}
        setNavalFrom={(id) => invokeSetter(setNavalFrom, id)}
      />
    </>
  );
};
