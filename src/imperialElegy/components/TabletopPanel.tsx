/**
 * The tabletop correction console.
 *
 * Online matches only: when the lobby created the match with the tabletop flag,
 * the engine still resolves everything automatically and the host seat may use
 * this dialog to record what the physical table actually did.  Every control
 * here dispatches one of the `tabletop*` moves; the dialog itself makes no rules
 * decisions, so a value the engine refuses is explained by the usual refusal
 * toast instead of being silently accepted by two different code paths.
 */
import React from "react";
import type {ImperialElegyState, Power, PowerOrMinor, SpaceId} from "../types";
import {POWERS} from "../types";
import {POWER_DEFS} from "../constant/powers";
import {MINOR_POWER_HOMES} from "../constant/setup";
import {SPACES, SPACE_IDS, spaceLabel} from "../constant/spaces";
import {ALL_CARDS, CARD_BY_ID} from "../engine/deck";
import {unitKindLabel} from "../engine/unitKind";
import {
  TABLETOP_MARKERS,
  TABLETOP_MARKER_KEYS,
  TABLETOP_POWER_FIELDS,
  TABLETOP_SPACE_FIELDS,
  TABLETOP_UNIT_KINDS,
} from "../engine/tabletop";
import type {DoAction} from "./moveFeedback";
import {Modal} from "./Modal";
import {ConfirmButton} from "./ConfirmButton";
import {bi} from "./boardHelpers";
import {cardDisplayName} from "./cardDisplay";

export interface TabletopPanelProps {
  G: ImperialElegyState;
  moves: Record<string, (...args: any[]) => void>;
  viewer: Power | null;
  locale: "en" | "zh_CN";
  open: boolean;
  onClose: () => void;
  doAction: DoAction;
  /** The board's `confirmActions` preference; corrections also honour it. */
  confirmActions?: boolean;
}

type Tab = "power" | "space" | "unit" | "card" | "marker";

const TABS: readonly Tab[] = ["power", "space", "unit", "card", "marker"];

const TAB_LABELS: Record<Tab, {en: string; zh: string}> = {
  power: {en: "Powers", zh: "国家"},
  space: {en: "Spaces", zh: "空间"},
  unit: {en: "Units", zh: "单位"},
  card: {en: "Cards", zh: "卡牌"},
  marker: {en: "Markers", zh: "标记"},
};

const POWER_FIELD_LABELS: Record<string, {en: string; zh: string}> = {
  stability: {en: "Stability", zh: "稳定"},
  industry: {en: "Industry", zh: "工业"},
  vp: {en: "Victory points", zh: "胜利点"},
  alliance: {en: "Alliance box", zh: "同盟轨"},
  mpitTe: {en: "MPIT: TE", zh: "MPIT：协约"},
  mpitTa: {en: "MPIT: TA", zh: "MPIT：同盟"},
  mpitNeutral: {en: "MPIT: Neutral", zh: "MPIT：中立"},
};

const SPACE_FIELD_LABELS: Record<string, {en: string; zh: string}> = {
  control: {en: "Control", zh: "控制"},
  occupiedBy: {en: "Occupied by", zh: "占领者"},
  influence: {en: "Influence", zh: "影响"},
  diplomacy: {en: "Diplomacy", zh: "外交"},
  ally: {en: "Alliance", zh: "联盟"},
  trenchLine: {en: "Trench line", zh: "堑壕线"},
  strictNeutrality: {en: "Strict neutrality", zh: "严格中立"},
  keyTypeOverride: {en: "Key type", zh: "关键区类型"},
  homeOverride: {en: "Home power", zh: "本土归属"},
};

const ALLIANCE_BOXES: readonly {id: string; en: string; zh: string}[] = [
  {id: "neutral", en: "Neutral", zh: "中立"},
  {id: "teAligned", en: "TE aligned", zh: "协约倾向"},
  {id: "teCommitted", en: "TE committed", zh: "协约承诺"},
  {id: "taAligned", en: "TA aligned", zh: "同盟倾向"},
  {id: "taCommitted", en: "TA committed", zh: "同盟承诺"},
];

const UNIT_ACTION_LABELS: Record<string, {en: string; zh: string}> = {
  add: {en: "Add", zh: "放置"},
  remove: {en: "Remove", zh: "移除"},
  move: {en: "Move", zh: "移动"},
  steps: {en: "Steps", zh: "步骤"},
  owner: {en: "Owner", zh: "归属"},
};

/** Human-readable card title; the card table is the source of every face. */
const cardTitle = (id: string, locale: "en" | "zh_CN"): string => {
  const card = CARD_BY_ID[id];
  return card === undefined ? id : cardDisplayName(card, locale);
};

const powerName = (power: string, locale: "en" | "zh_CN"): string => {
  const def = (POWER_DEFS as Record<string, {name?: string; nameZh?: string} | undefined>)[power];
  if (def !== undefined) return locale === "zh_CN" ? def.nameZh ?? power : def.name ?? power;
  if (power === "IT") return locale === "zh_CN" ? "意大利" : "Italy";
  if (power === "US") return locale === "zh_CN" ? "美国" : "United States";
  return power;
};

const ownerOptions = (): string[] => [
  ...POWERS,
  ...Object.keys(MINOR_POWER_HOMES).sort(),
  "IT",
  "US",
];

const sortedSpaceIds = (): SpaceId[] =>
  [...SPACE_IDS].sort((a, b) => SPACES[a].name.localeCompare(SPACES[b].name));

const number = (value: string): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : Number.NaN;
};

/** One labelled form row. */
const Row = ({label, children}: {label: string; children: React.ReactNode}) => (
  <label className="ie-tabletop-row">
    <span className="ie-tabletop-label">{label}</span>
    {children}
  </label>
);

export const TabletopPanel = ({
  G, moves, viewer, locale, open, onClose, doAction, confirmActions = true,
}: TabletopPanelProps) => {
  const [tab, setTab] = React.useState<Tab>("power");

  // Power tab.
  const [powerTarget, setPowerTarget] = React.useState<Power>(viewer ?? "GE");
  const [powerField, setPowerField] = React.useState<string>("stability");
  const [powerValue, setPowerValue] = React.useState<string>("3");

  // Space tab.
  const [spaceTarget, setSpaceTarget] = React.useState<SpaceId>("paris");
  const [spaceField, setSpaceField] = React.useState<string>("control");
  const [spaceValue, setSpaceValue] = React.useState<string>("");
  const [fortOwner, setFortOwner] = React.useState<string>(viewer ?? "GE");
  const [fortLevel, setFortLevel] = React.useState<string>("1");
  const [pacificationValue, setPacificationValue] = React.useState<string>("1");
  const [pacificationMarker, setPacificationMarker] = React.useState<boolean>(true);

  // Unit tab.
  const [unitSpace, setUnitSpace] = React.useState<string>("__all__");
  const [unitId, setUnitId] = React.useState<string>("");
  const [unitDestination, setUnitDestination] = React.useState<string>("");
  const [unitSteps, setUnitSteps] = React.useState<string>("2");
  const [unitOwner, setUnitOwner] = React.useState<string>(viewer ?? "GE");
  const [addOwner, setAddOwner] = React.useState<string>(viewer ?? "GE");
  const [addKind, setAddKind] = React.useState<string>("army");
  const [addSpace, setAddSpace] = React.useState<string>("");
  const [addSteps, setAddSteps] = React.useState<string>("2");

  // Card tab.
  const [cardId, setCardId] = React.useState<string>("");

  // Marker tab.
  const [markerKey, setMarkerKey] = React.useState<string>(TABLETOP_MARKER_KEYS[0] ?? "");
  const [markerValue, setMarkerValue] = React.useState<string>("");

  // Keep the target selects coherent when the board state arrives late.
  React.useEffect(() => {
    if (viewer !== null) {
      setPowerTarget((current) => (POWERS.includes(current) ? current : viewer));
      setFortOwner((current) => (current === "" ? viewer : current));
      setAddOwner((current) => (current === "" ? viewer : current));
      setUnitOwner((current) => (current === "" ? viewer : current));
    }
  }, [viewer]);

  React.useEffect(() => {
    setPowerValue(powerField === "alliance" ? "neutral" : "3");
  }, [powerField]);

  React.useEffect(() => {
    setSpaceValue(defaultValueFor(spaceField));
  }, [spaceField]);

  React.useEffect(() => {
    setMarkerValue(defaultMarkerValue(markerKey));
  }, [markerKey]);

  const apply = (label: string, fn: () => void) => doAction(fn, {label});

  const confirm = (label: string, fn: () => void, testId: string) => {
    const button = (
      <button type="button" className="ie-btn primary ie-mini" data-testid={testId}
        onClick={() => apply(label, fn)}>{label}</button>
    );
    if (!confirmActions) return button;
    return (
      <ConfirmButton
        className="ie-btn primary ie-mini"
        data-testid={testId}
        confirm
        confirmLabel={bi(locale, `Confirm: ${label}`, `确认：${label}`)}
        onConfirm={() => apply(label, fn)}
      >
        {label}
      </ConfirmButton>
    );
  };

  if (viewer === null) return null;

  const ownHand = G.powers[viewer]?.hand ?? [];
  const units = Object.values(G.units)
    .filter((unit) => {
      if (unitSpace === "__all__") return true;
      if (unitSpace === "__holding__") return unit.space === null || unit.space === undefined;
      return (unit.space ?? "") === unitSpace;
    })
    .sort((a, b) => (a.space ?? "").localeCompare(b.space ?? "") || a.kind.localeCompare(b.kind));
  const selectedUnit = unitId !== "" ? G.units[unitId] : undefined;
  const markerKind = TABLETOP_MARKERS[markerKey];

  return (
    <Modal
      open={open}
      dismissible
      locale={locale}
      title={bi(locale, "Tabletop corrections", "桌游修正")}
      onClose={onClose}
      testId="ie-tabletop"
      backdropTestId="ie-tabletop-backdrop"
      closeTestId="ie-tabletop-close"
      className="ie-tabletop-modal"
    >
      <p className="ie-muted ie-tabletop-intro" data-testid="ie-tabletop-intro">
        {bi(locale,
          "The engine still resolves everything automatically. Record here what the physical table actually did; every correction is written to the public log.",
          "引擎仍会自动结算；这里只记录实体桌面实际发生的结果，每次修正都会写入公开日志。")}
      </p>
      <div className="ie-tabletop-tabs" role="tablist" aria-label={bi(locale, "Correction sections", "修正分类")}>
        {TABS.map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            className="ie-btn secondary ie-mini"
            data-testid={`ie-tabletop-tab-${key}`}
            onClick={() => setTab(key)}
          >
            {bi(locale, TAB_LABELS[key].en, TAB_LABELS[key].zh)}
          </button>
        ))}
      </div>

      {tab === "power" && (
        <section className="ie-tabletop-body" data-testid="ie-tabletop-power">
          <Row label={bi(locale, "Power", "国家")}>
            <select className="ie-select" value={powerTarget} data-testid="ie-tabletop-power-target"
              onChange={(event) => setPowerTarget(event.target.value as Power)}>
              {POWERS.map((power) => (
                <option key={power} value={power}>{powerName(power, locale)}</option>
              ))}
            </select>
          </Row>
          <Row label={bi(locale, "Field", "项目")}>
            <select className="ie-select" value={powerField} data-testid="ie-tabletop-power-field"
              onChange={(event) => setPowerField(event.target.value)}>
              {TABLETOP_POWER_FIELDS.map((field) => (
                <option key={field} value={field}>
                  {bi(locale, POWER_FIELD_LABELS[field].en, POWER_FIELD_LABELS[field].zh)}
                </option>
              ))}
            </select>
          </Row>
          <Row label={bi(locale, "Value", "数值")}>
            {powerField === "alliance" ? (
              <select className="ie-select" value={powerValue} data-testid="ie-tabletop-power-value"
                onChange={(event) => setPowerValue(event.target.value)}>
                {ALLIANCE_BOXES.map((box) => (
                  <option key={box.id} value={box.id}>{bi(locale, box.en, box.zh)}</option>
                ))}
              </select>
            ) : (
              <input className="ie-input" type="number" value={powerValue} data-testid="ie-tabletop-power-value"
                onChange={(event) => setPowerValue(event.target.value)}/>
            )}
          </Row>
          {confirm(
            bi(locale, "Apply", "应用"),
            () => moves.tabletopPower(powerTarget, powerField, powerField === "alliance" ? powerValue : number(powerValue)),
            "ie-tabletop-power-apply",
          )}
          <p className="ie-muted ie-tabletop-hint">
            {bi(locale,
              "Key counts and manpower follow the map: correct control markers instead, then they recalculate.",
              "关键区与人力由地图推导：请改控制标记，随后会自动重算。")}
          </p>
        </section>
      )}

      {tab === "space" && (
        <section className="ie-tabletop-body" data-testid="ie-tabletop-space">
          <Row label={bi(locale, "Space", "空间")}>
            <select className="ie-select" value={spaceTarget} data-testid="ie-tabletop-space-target"
              onChange={(event) => setSpaceTarget(event.target.value as SpaceId)}>
              {sortedSpaceIds().map((space) => (
                <option key={space} value={space}>{spaceLabel(space, locale)}</option>
              ))}
            </select>
          </Row>
          <Row label={bi(locale, "Field", "项目")}>
            <select className="ie-select" value={spaceField} data-testid="ie-tabletop-space-field"
              onChange={(event) => setSpaceField(event.target.value)}>
              {TABLETOP_SPACE_FIELDS.map((field) => (
                <option key={field} value={field}>
                  {bi(locale, SPACE_FIELD_LABELS[field].en, SPACE_FIELD_LABELS[field].zh)}
                </option>
              ))}
            </select>
          </Row>
          <Row label={bi(locale, "Value", "数值")}>
            {spaceField === "control" || spaceField === "occupiedBy" ? (
              <select className="ie-select" value={spaceValue} data-testid="ie-tabletop-space-value"
                onChange={(event) => setSpaceValue(event.target.value)}>
                <option value="">{bi(locale, "None", "无")}</option>
                {ownerOptions().map((owner) => (
                  <option key={owner} value={owner}>{owner === "IT" || owner === "US" ? powerName(owner, locale) : owner}</option>
                ))}
              </select>
            ) : spaceField === "influence" || spaceField === "diplomacy" || spaceField === "ally" || spaceField === "homeOverride" ? (
              <select className="ie-select" value={spaceValue} data-testid="ie-tabletop-space-value"
                onChange={(event) => setSpaceValue(event.target.value)}>
                <option value="">{bi(locale, "None", "无")}</option>
                {POWERS.map((power) => (
                  <option key={power} value={power}>{powerName(power, locale)}</option>
                ))}
              </select>
            ) : spaceField === "trenchLine" || spaceField === "strictNeutrality" ? (
              <select className="ie-select" value={spaceValue} data-testid="ie-tabletop-space-value"
                onChange={(event) => setSpaceValue(event.target.value)}>
                <option value="true">{bi(locale, "On", "开")}</option>
                <option value="false">{bi(locale, "Off", "关")}</option>
              </select>
            ) : (
              <select className="ie-select" value={spaceValue} data-testid="ie-tabletop-space-value"
                onChange={(event) => setSpaceValue(event.target.value)}>
                <option value="">{bi(locale, "None", "无")}</option>
                <option value="territorial">{bi(locale, "Territorial key", "领土关键区")}</option>
                <option value="colonial">{bi(locale, "Colonial key", "殖民地关键区")}</option>
              </select>
            )}
          </Row>
          {confirm(
            bi(locale, "Apply", "应用"),
            () => moves.tabletopSpace(
              spaceTarget,
              spaceField,
              spaceField === "trenchLine" || spaceField === "strictNeutrality"
                ? spaceValue === "true"
                : spaceValue === "" ? null : spaceValue,
            ),
            "ie-tabletop-space-apply",
          )}

          <h4 className="ie-tabletop-subhead">{bi(locale, "Fort", "要塞")}</h4>
          <Row label={bi(locale, "Owner", "归属")}>
            <select className="ie-select" value={fortOwner} data-testid="ie-tabletop-fort-owner"
              onChange={(event) => setFortOwner(event.target.value)}>
              {ownerOptions().map((owner) => (
                <option key={owner} value={owner}>{owner === "IT" || owner === "US" ? powerName(owner, locale) : owner}</option>
              ))}
            </select>
          </Row>
          <Row label={bi(locale, "Level (0 removes)", "等级（0 为移除）")}>
            <input className="ie-input" type="number" min={0} max={3} value={fortLevel}
              data-testid="ie-tabletop-fort-level" onChange={(event) => setFortLevel(event.target.value)}/>
          </Row>
          {confirm(
            bi(locale, "Apply fort", "应用要塞"),
            () => moves.tabletopFort(spaceTarget, fortOwner, number(fortLevel)),
            "ie-tabletop-fort-apply",
          )}

          <h4 className="ie-tabletop-subhead">{bi(locale, "Pacification", "绥靖")}</h4>
          <Row label={bi(locale, "Value", "数值")}>
            <input className="ie-input" type="number" min={0} max={3} value={pacificationValue}
              data-testid="ie-tabletop-pacification-value"
              onChange={(event) => setPacificationValue(event.target.value)}/>
          </Row>
          <Row label={bi(locale, "Marker", "标记")}>
            <select className="ie-select" value={pacificationMarker ? "true" : "false"}
              data-testid="ie-tabletop-pacification-marker"
              onChange={(event) => setPacificationMarker(event.target.value === "true")}>
              <option value="true">{bi(locale, "On", "有")}</option>
              <option value="false">{bi(locale, "Off", "无")}</option>
            </select>
          </Row>
          {confirm(
            bi(locale, "Apply pacification", "应用绥靖"),
            () => moves.tabletopPacification(spaceTarget, number(pacificationValue), pacificationMarker),
            "ie-tabletop-pacification-apply",
          )}
        </section>
      )}

      {tab === "unit" && (
        <section className="ie-tabletop-body" data-testid="ie-tabletop-unit">
          <Row label={bi(locale, "Filter by space", "按空间筛选")}>
            <select className="ie-select" value={unitSpace} data-testid="ie-tabletop-unit-space"
              onChange={(event) => { setUnitSpace(event.target.value); setUnitId(""); }}>
              <option value="__all__">{bi(locale, "All spaces", "全部空间")}</option>
              <option value="__holding__">{bi(locale, "Holding box", "待命区")}</option>
              {sortedSpaceIds().map((space) => (
                <option key={space} value={space}>{spaceLabel(space, locale)}</option>
              ))}
            </select>
          </Row>
          <div className="ie-tabletop-units" data-testid="ie-tabletop-unit-list">
            {units.length === 0 ? (
              <p className="ie-muted">{bi(locale, "No counters match this filter.", "没有符合筛选的棋子。")}</p>
            ) : units.slice(0, 80).map((unit) => (
              <button
                key={unit.id}
                type="button"
                className="ie-btn secondary ie-mini ie-tabletop-unit"
                data-testid={`ie-tabletop-unit-${unit.id}`}
                aria-pressed={unit.id === unitId}
                onClick={() => setUnitId(unit.id)}
              >
                {ownerName(unit.owner, locale)} · {unitKindLabel(unit.kind, locale)} · {unit.steps}
                {unit.space === null || unit.space === undefined ? ` · ${bi(locale, "box", "待命区")}` : ` · ${spaceLabel(unit.space, locale)}`}
              </button>
            ))}
            {units.length > 80 && (
              <p className="ie-muted">{bi(locale, `${units.length - 80} more counters — narrow the filter.`, `还有 ${units.length - 80} 个棋子——请缩小筛选范围。`)}</p>
            )}
          </div>

          {selectedUnit !== undefined && (
            <div className="ie-tabletop-editor" data-testid="ie-tabletop-unit-editor">
              <p className="ie-tabletop-selected">
                {ownerName(selectedUnit.owner, locale)} · {unitKindLabel(selectedUnit.kind, locale)} · {selectedUnit.steps}
                {selectedUnit.space === null || selectedUnit.space === undefined ? "" : ` · ${spaceLabel(selectedUnit.space, locale)}`}
              </p>
              <Row label={bi(locale, "Steps", "步骤")}>
                <input className="ie-input" type="number" min={1} max={2} value={unitSteps}
                  data-testid="ie-tabletop-unit-steps" onChange={(event) => setUnitSteps(event.target.value)}/>
              </Row>
              {confirm(
                bi(locale, "Set steps", "设置步骤"),
                () => moves.tabletopUnitSteps(selectedUnit.id, number(unitSteps)),
                "ie-tabletop-unit-steps-apply",
              )}
              <Row label={bi(locale, "Move to", "移动至")}>
                <select className="ie-select" value={unitDestination} data-testid="ie-tabletop-unit-destination"
                  onChange={(event) => setUnitDestination(event.target.value)}>
                  <option value="">{bi(locale, "Holding box", "待命区")}</option>
                  {sortedSpaceIds().map((space) => (
                    <option key={space} value={space}>{spaceLabel(space, locale)}</option>
                  ))}
                </select>
              </Row>
              {confirm(
                bi(locale, "Move", "移动"),
                () => moves.tabletopUnitMove(selectedUnit.id, unitDestination === "" ? null : unitDestination),
                "ie-tabletop-unit-move-apply",
              )}
              <Row label={bi(locale, "Owner", "归属")}>
                <select className="ie-select" value={unitOwner} data-testid="ie-tabletop-unit-owner"
                  onChange={(event) => setUnitOwner(event.target.value)}>
                  {ownerOptions().map((owner) => (
                    <option key={owner} value={owner}>{owner === "IT" || owner === "US" ? powerName(owner, locale) : owner}</option>
                  ))}
                </select>
              </Row>
              {confirm(
                bi(locale, "Set owner", "设置归属"),
                () => moves.tabletopUnitOwner(selectedUnit.id, unitOwner),
                "ie-tabletop-unit-owner-apply",
              )}
              {confirm(
                bi(locale, "Remove", "移除"),
                () => moves.tabletopUnitRemove(selectedUnit.id),
                "ie-tabletop-unit-remove-apply",
              )}
            </div>
          )}

          <h4 className="ie-tabletop-subhead">{bi(locale, "Place a counter", "放置棋子")}</h4>
          <Row label={bi(locale, "Owner", "归属")}>
            <select className="ie-select" value={addOwner} data-testid="ie-tabletop-add-owner"
              onChange={(event) => setAddOwner(event.target.value)}>
              {ownerOptions().map((owner) => (
                <option key={owner} value={owner}>{owner === "IT" || owner === "US" ? powerName(owner, locale) : owner}</option>
              ))}
            </select>
          </Row>
          <Row label={bi(locale, "Kind", "兵种")}>
            <select className="ie-select" value={addKind} data-testid="ie-tabletop-add-kind"
              onChange={(event) => setAddKind(event.target.value)}>
              {TABLETOP_UNIT_KINDS.map((kind) => (
                <option key={kind} value={kind}>{unitKindLabel(kind, locale)}</option>
              ))}
            </select>
          </Row>
          <Row label={bi(locale, "Space", "空间")}>
            <select className="ie-select" value={addSpace} data-testid="ie-tabletop-add-space"
              onChange={(event) => setAddSpace(event.target.value)}>
              <option value="">{bi(locale, "Holding box", "待命区")}</option>
              {sortedSpaceIds().map((space) => (
                <option key={space} value={space}>{spaceLabel(space, locale)}</option>
              ))}
            </select>
          </Row>
          <Row label={bi(locale, "Steps", "步骤")}>
            <input className="ie-input" type="number" min={1} max={2} value={addSteps}
              data-testid="ie-tabletop-add-steps" onChange={(event) => setAddSteps(event.target.value)}/>
          </Row>
          {confirm(
            bi(locale, "Place", "放置"),
            () => moves.tabletopUnitAdd(addOwner, addKind, addSpace === "" ? null : addSpace, number(addSteps)),
            "ie-tabletop-add-apply",
          )}
        </section>
      )}

      {tab === "card" && (
        <section className="ie-tabletop-body" data-testid="ie-tabletop-card">
          <h4 className="ie-tabletop-subhead">{bi(locale, "Your hand", "你的手牌")}</h4>
          {ownHand.length === 0 ? (
            <p className="ie-muted">{bi(locale, "Your hand is empty.", "你的手牌为空。")}</p>
          ) : (
            <ul className="ie-tabletop-cards" data-testid="ie-tabletop-hand">
              {ownHand.map((id) => (
                <li key={id}>
                  <span>{cardTitle(id, locale)}</span>
                  <button type="button" className="ie-btn secondary ie-mini"
                    data-testid={`ie-tabletop-discard-${id}`}
                    onClick={() => apply(bi(locale, "Discard", "弃置"), () => moves.tabletopCard(id, "discard"))}>
                    {bi(locale, "Discard", "弃置")}
                  </button>
                  <button type="button" className="ie-btn secondary ie-mini"
                    data-testid={`ie-tabletop-remove-${id}`}
                    onClick={() => apply(bi(locale, "Remove", "移出"), () => moves.tabletopCard(id, "removed"))}>
                    {bi(locale, "Remove from game", "移出游戏")}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <h4 className="ie-tabletop-subhead">{bi(locale, "Return a card to your hand", "将一张牌取回手牌")}</h4>
          <Row label={bi(locale, "Card", "卡牌")}>
            <select className="ie-select" value={cardId} data-testid="ie-tabletop-card-target"
              onChange={(event) => setCardId(event.target.value)}>
              <option value="">{bi(locale, "Choose a card", "选择卡牌")}</option>
              {[...ALL_CARDS].sort((a, b) => a.id.localeCompare(b.id)).map((card) => (
                <option key={card.id} value={card.id}>{cardTitle(card.id, locale)}</option>
              ))}
            </select>
          </Row>
          <button type="button" className="ie-btn primary ie-mini" data-testid="ie-tabletop-card-return"
            disabled={cardId === ""}
            onClick={() => apply(bi(locale, "Return to hand", "取回手牌"), () => moves.tabletopCard(cardId, "hand"))}>
            {bi(locale, "Return to hand", "取回手牌")}
          </button>
          <p className="ie-muted ie-tabletop-hint">
            {bi(locale,
              "A card may come back from the deck, the discard pile or the removed pile. Other seats' hands are never touched.",
              "只能从牌堆、弃牌堆或移出区取回；不会改动其他玩家的暗牌。")}
          </p>
        </section>
      )}

      {tab === "marker" && (
        <section className="ie-tabletop-body" data-testid="ie-tabletop-marker">
          <Row label={bi(locale, "Marker", "标记")}>
            <select className="ie-select" value={markerKey} data-testid="ie-tabletop-marker-key"
              onChange={(event) => setMarkerKey(event.target.value)}>
              {TABLETOP_MARKER_KEYS.map((key) => (
                <option key={key} value={key}>
                  {bi(locale, markerLabel(key).en, markerLabel(key).zh)}
                </option>
              ))}
            </select>
          </Row>
          <Row label={bi(locale, "Value", "取值")}>
            {markerKind === "boolean" ? (
              <select className="ie-select" value={markerValue} data-testid="ie-tabletop-marker-value"
                onChange={(event) => setMarkerValue(event.target.value)}>
                <option value="">{bi(locale, "Off", "关")}</option>
                <option value="on">{bi(locale, "On", "开")}</option>
              </select>
            ) : markerKind === "alliance" ? (
              <select className="ie-select" value={markerValue} data-testid="ie-tabletop-marker-value"
                onChange={(event) => setMarkerValue(event.target.value)}>
                {ALLIANCE_BOXES.map((box) => (
                  <option key={box.id} value={box.id}>{bi(locale, box.en, box.zh)}</option>
                ))}
              </select>
            ) : markerKind === "power" ? (
              <select className="ie-select" value={markerValue} data-testid="ie-tabletop-marker-value"
                onChange={(event) => setMarkerValue(event.target.value)}>
                <option value="">{bi(locale, "None", "无")}</option>
                {POWERS.map((power) => (
                  <option key={power} value={power}>{powerName(power, locale)}</option>
                ))}
              </select>
            ) : (
              <select className="ie-select" value={markerValue} data-testid="ie-tabletop-marker-value"
                onChange={(event) => setMarkerValue(event.target.value)}>
                <option value="">{bi(locale, "None", "无")}</option>
                {sortedSpaceIds().map((space) => (
                  <option key={space} value={space}>{spaceLabel(space, locale)}</option>
                ))}
              </select>
            )}
          </Row>
          {confirm(
            bi(locale, "Apply marker", "应用标记"),
            () => moves.tabletopFlag(
              markerKey,
              markerKind === "boolean" ? markerValue === "on" : markerValue === "" ? null : markerValue,
            ),
            "ie-tabletop-marker-apply",
          )}
        </section>
      )}
    </Modal>
  );
};

const markerLabel = (key: string): {en: string; zh: string} => {
  const labels: Record<string, {en: string; zh: string}> = {
    suezCanal: {en: "Suez Canal", zh: "苏伊士运河"},
    kielCanal: {en: "Kiel Canal", zh: "基尔运河"},
    machineGuns: {en: "Machine guns", zh: "机枪"},
    hydraulicRecoil: {en: "Hydraulic recoil", zh: "液压后座"},
    conferenceUsed: {en: "International Conference used", zh: "国际会议已用"},
    italyUnified: {en: "Italy unified", zh: "意大利统一"},
    italyIndependent: {en: "Italy independent", zh: "意大利独立"},
    otTwoElite: {en: "Ottoman second elite corps", zh: "奥斯曼第二精锐军"},
    dualMonarchy: {en: "Dual Monarchy", zh: "二元君主国"},
    dreadnoughts: {en: "Dreadnoughts available", zh: "无畏舰可用"},
    suezBlockedBy: {en: "Suez blocked by", zh: "苏伊士封锁者"},
    usAlliance: {en: "US alliance chit", zh: "美国同盟标记"},
    italyAlliance: {en: "Italy alliance chit", zh: "意大利同盟标记"},
    goe: {en: "Graveyard of Empires", zh: "帝国坟场"},
    boers: {en: "Boers", zh: "布尔人"},
  };
  return labels[key] ?? {en: key, zh: key};
};

const defaultValueFor = (field: string): string => {
  if (field === "trenchLine" || field === "strictNeutrality") return "true";
  if (field === "keyTypeOverride") return "";
  return "";
};

const defaultMarkerValue = (key: string): string =>
  TABLETOP_MARKERS[key] === "alliance" ? "neutral" : "";

const ownerName = (owner: PowerOrMinor, locale: "en" | "zh_CN"): string =>
  POWERS.includes(owner as Power) || owner === "IT" || owner === "US"
    ? powerName(owner, locale)
    : owner;

export default TabletopPanel;
