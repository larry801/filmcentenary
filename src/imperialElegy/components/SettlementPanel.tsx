import React from "react";
import {Power, POWERS} from "../types";
import {SPACE_IDS} from "../constant/spaces";
import {SINGLE_STEP_KINDS} from "../engine/tabletop";
import {ReviewField, SettlementReview, validUnitSpace} from "../engine/settlement";
import {unitKindLabel} from "../engine/unitKind";
import {BattleResultBody} from "./BattleResultModal";
import {Modal, STAY_IN_ARCHIVE} from "./Modal";
import {bi} from "./boardHelpers";
import {ieT} from "./i18n";
import {logText, tabletopField, tabletopValue} from "./logText";

interface Props {
  review: SettlementReview;
  viewer: Power | null;
  locale: "zh_CN" | "en";
  t: ReturnType<typeof ieT>;
  auFormed: boolean;
  moves: Record<string, (...args: unknown[]) => void>;
  switchSeat?: (power: Power) => void;
  inline?: boolean;
  dismissible?: boolean;
}

type Value = ReviewField["original"];
const proposed = (field: ReviewField) => field.draft === undefined ? field.original : field.draft;

const choicesFor = (review: SettlementReview, field: ReviewField): Value[] | null => {
  if (field.scope === "unit") {
    const unit = review.units[field.target];
    if (field.field === "steps") return SINGLE_STEP_KINDS.has(unit.kind) ? [0, 1] : [0, 1, 2];
    return SPACE_IDS.filter(space => validUnitSpace(unit, space));
  }
  if (field.field === "alliance") return ["neutral", "teAligned", "teCommitted", "taAligned", "taCommitted"];
  if (field.field === "trenchLine") return [true, false];
  if (field.scope === "space") return Array.from(new Set([null, ...POWERS, field.before, field.original]));
  return null;
};

export const SettlementPanel = ({review, viewer, locale, t, auFormed, moves, switchSeat, inline = false, dismissible = true}: Props) => {
  const [open, setOpen] = React.useState(true);
  const [editing, setEditing] = React.useState<number | null>(null);
  const [reason, setReason] = React.useState("");
  const {id, revision, report, fields, confirmed, required} = review;
  const canEdit = viewer !== null && required.includes(viewer) && !inline;
  const waiting = required.filter(power => !confirmed.includes(power));
  const changed = (field: ReviewField) => field.original !== field.before || field.draft !== undefined;
  const label = (en: string, zh: string) => bi(locale, en, zh);
  const value = (item: Value) => tabletopValue(item, locale);
  const title = `${report ? label("Battle review", "战斗核对") : label("Review engine choice", "代选核对")} · ${label("Rule", "规则")} ${review.rule}`;
  React.useEffect(() => { setEditing(null); setReason(""); }, [revision]);
  if (!open && !inline) return <button type="button" className="ie-btn primary ie-review-resume" onClick={() => setOpen(true)}>
    {title} · {label("Waiting for", "等待")} {waiting.map(value).join(" / ")}
  </button>;

  const row = (field: ReviewField, index: number) => {
    const unit = review.units[field.target];
    const name = unit ? `${value(unit.owner)} ${unitKindLabel(unit.kind, locale)} · ${unit.id}` : value(field.target);
    const caption = `${name} · ${tabletopField(field.field, locale)}`;
    const current = proposed(field);
    const choices = editing === index ? choicesFor(review, field) : null;
    const steps = unit && fields.find(other => other.target === field.target && other.field === "steps");
    const removed = steps && proposed(steps) === 0;
    const display = (item: Value) => field.field === "steps" && item === 0 ? label("Removed", "移除") : value(item);
    return <div key={index} className="ie-review-row">
      <span>{caption}</span>
      <span>{display(field.before)} → {display(field.original)} {field.draft !== undefined && <strong> → {display(field.draft)}</strong>}</span>
      {canEdit && !(removed && field.field === "space") && <button type="button" className="ie-btn secondary" onClick={() => {
        setEditing(index === editing ? null : index);
        setReason(field.reason ?? "");
      }}>{editing === index ? label("Cancel", "取消") : label("Edit", "修改")}</button>}
      {field.author && <small>{value(field.author)} · {label("Proposed", "提议修正")} {field.reason}</small>}
      {editing === index && <form onSubmit={event => {
        event.preventDefault();
        const raw = String(new FormData(event.currentTarget).get("correction"));
        moves.adjustSettlement(id, revision, index, choices ? JSON.parse(raw) : Number(raw), reason);
      }}>
        {choices ? <select className="ie-select" name="correction" aria-label={caption} defaultValue={JSON.stringify(field.field === "space" ? current ?? field.before : current)}>
          {choices.map(choice => <option key={String(choice)} value={JSON.stringify(choice)}>{display(choice)}</option>)}
        </select> : <input className="ie-input" type="number" name="correction" required min={field.field === "vp" ? -99 : 0}
          max={field.field === "stability" ? 6 : 99} defaultValue={Number(current)} aria-label={caption}/>}
        <input className="ie-input" value={reason} onChange={event => setReason(event.target.value)} maxLength={200}
          placeholder={label("Public reason (optional)", "公开理由（选填）")} aria-label={label("Reason", "修正理由")}/>
        <button className="ie-btn primary" type="submit">{label("Propose change", "提交修正")}</button>
      </form>}
    </div>;
  };

  return <Modal open dismissible={dismissible} presentation={inline ? "report" : "dialog"} title={title} locale={locale} testId="ie-settlement-review" onClose={inline ? STAY_IN_ARCHIVE : () => setOpen(false)}
    className="ie-battle-result-modal ie-review" footer={<>
      {!inline && <button type="button" className="ie-btn secondary" onClick={() => setOpen(false)}>{label("View map", "查看地图")}</button>}
      {canEdit && fields.some(field => field.draft !== undefined) && <button className="ie-btn secondary" type="button"
        onClick={() => moves.resetSettlementAdjustment(id, revision)}>{label("Reset", "恢复原判定")}</button>}
      {switchSeat && !inline && waiting.length > 0 && !waiting.includes(viewer as Power) && <button type="button" className="ie-btn primary"
        onClick={() => switchSeat(waiting[0])}>{label("Switch to", "交给")} {value(waiting[0])}</button>}
      {viewer && waiting.includes(viewer) && <button type="button" className="ie-btn primary" disabled={editing !== null}
        data-testid="ie-confirm-settlement" onClick={() => moves.confirmSettlement(id, revision)}>{label("Confirm", "确认结算")}</button>}
    </>}>
    <div className="ie-review-status">{required.map(power => <span key={power}>
      {value(power)} · {confirmed.includes(power) ? label("Confirmed", "已确认") : label("Awaiting review", "待确认")}
    </span>)}</div>
    {report ? <BattleResultBody report={report} t={t} locale={locale} auFormed={auFormed}/> : <p>
      {logText({key: "engineDefault", args: {kind: review.kind, rule: review.rule}}, locale)}
      {review.detail && <strong> {review.kind === "outbreak-boost" ? tabletopField(review.detail, locale) : value(review.detail)}</strong>}
    </p>}
    {fields.length > 0 && <>
      <h3>{label("Board changes", "棋面变化")}</h3>
      <p>{label("Before → engine result → proposed correction. Changes require a new confirmation from each reviewer.", "结算前 → 引擎结果 → 提议修正。修改后需各方重新确认。")}</p>
      {fields.map((field, index) => changed(field) && row(field, index))}
      {fields.some(field => !changed(field)) && <details><summary>{label("Other related counters and tracks", "其他相关单位与轨道")}</summary>
        {fields.map((field, index) => !changed(field) && row(field, index))}
      </details>}
    </>}
  </Modal>;
};
