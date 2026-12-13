import type {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import {BattleReport, BattleState, ImperialElegyState, Power, POWERS, Unit} from "../types";
import {isBotPower} from "../configuration";
import {isNavalBox, portBoxes, SPACES} from "../constant/spaces";
import {isPower, log, recomputeTracks, refreshPowerProjection} from "./rules";
import {
  applyTabletopPower, applyTabletopSpace, applyTabletopUnitMove, applyTabletopUnitRemove,
  applyTabletopUnitSteps, SINGLE_STEP_KINDS,
} from "./tabletop";

const tracks = ["stability", "industry", "vp", "alliance"] as const;
const markers = ["control", "occupiedBy", "influence", "diplomacy", "ally", "trenchLine"] as const;
type Value = string | number | boolean | null;
type Figures = Record<string, Value>;
export type BattleContinuation = Pick<BattleState, "kind" | "attacker" | "to" | "mainAttack" | "forceOwners" | "winner" | "decisive">;
export interface BoardSnapshot {
  units: Record<string, Unit>;
  spaces: Record<string, Figures>;
  powers: Partial<Record<Power, Figures>>;
}

export interface ReviewField {
  scope: "unit" | "power" | "space";
  target: string;
  field: string;
  before: Value;
  original: Value;
  draft?: Value;
  author?: Power;
  reason?: string;
}

export interface SettlementReview {
  id: string;
  rule: string;
  kind: string;
  detail?: string;
  report?: BattleReport;
  continuation?: BattleContinuation;
  required: Power[];
  confirmed: Power[];
  revision: number;
  fields: ReviewField[];
  units: Record<string, Unit>;
}

const copyUnit = (unit: Unit): Unit => ({...unit, ...(unit.flags ? {flags: {...unit.flags}} : {})});

export const snapshotBoard = (G: ImperialElegyState, powers: Power[], spaces: string[], units: string[] = []): BoardSnapshot => {
  const snapshot: BoardSnapshot = {units: {}, spaces: {}, powers: {}};
  for (const power of powers) {
    if (isPower(power)) snapshot.powers[power] = Object.fromEntries(tracks.map(field => [field, G.powers[power][field]]));
  }
  for (const space of spaces) {
    const state = G.spaces[space];
    if (state) snapshot.spaces[space] = Object.fromEntries(markers.map(field => [field, state[field] ?? (field === "trenchLine" ? false : null)]));
  }
  for (const id of units) if (G.units[id]) snapshot.units[id] = copyUnit(G.units[id]);
  return snapshot;
};

export const battleStart = (G: ImperialElegyState, battle: BattleState): BoardSnapshot =>
  snapshotBoard(G, [battle.attacker, battle.defender], [battle.from, battle.to], [...battle.mainAttack, ...battle.mainDefense]);

const queueReview = (G: ImperialElegyState, parties: Power[], start: BoardSnapshot, source: Pick<SettlementReview, "id" | "kind" | "rule" | "detail" | "report" | "continuation">): void => {
  const humans = POWERS.filter(power => !isBotPower(G, power));
  if (!humans.length) return;
  const involved = humans.filter(power => parties.includes(power));
  const fields: ReviewField[] = [];
  const current = snapshotBoard(G, Object.keys(start.powers) as Power[], Object.keys(start.spaces));
  for (const scope of ["power", "space"] as const) {
    const group = scope === "power" ? "powers" : "spaces";
    for (const [target, figures] of Object.entries(start[group])) {
      const values = (current[group] as Record<string, Figures>)[target];
      for (const [field, before] of Object.entries(figures)) {
        if (field === "alliance" && before === values[field] && source.kind !== "outbreak-target") continue;
        if (source.kind === "outbreak-target" && field !== "alliance") continue;
        fields.push({scope, target, field, before, original: values[field]});
      }
    }
  }
  for (const [target, unit] of Object.entries(start.units)) {
    const live = G.units[target];
    fields.push({scope: "unit", target, field: "steps", before: unit.steps, original: live?.steps ?? 0});
    if (unit.space) fields.push({scope: "unit", target, field: "space", before: unit.space, original: live?.space ?? null});
  }
  (G.settlementReviews ??= []).push({
    ...source, fields, units: start.units, required: involved.length ? involved : [humans[0]], confirmed: [], revision: 0,
  });
};

export const reviewBattle = (G: ImperialElegyState, battle: BattleState, report: BattleReport): void => {
  const {kind, attacker, to, mainAttack, forceOwners, decisive} = battle;
  const start = battle.reviewStart ?? battleStart(G, battle);
  queueReview(G, [attacker, battle.defender], start, {
    id: report.id, kind: "battle", rule: kind === "naval" ? "19" : report.trench ? "18 / 28.1" : "18", report,
    continuation: {kind, attacker, to, mainAttack, forceOwners, decisive, winner: report.winner},
  });
};

export const reviewDefault = (
  G: ImperialElegyState, power: Power | undefined, rule: string, kind: string,
  detail?: string, start = snapshotBoard(G, power ? [power] : [], []),
): void => {
  const id = `default-${G.nextLogId}`;
  log(G, power, "engineDefault", {rule, kind, ...(detail ? {detail} : {})});
  queueReview(G, power ? [power] : [], start, {id, rule, kind, detail});
};

export const validUnitSpace = (unit: Unit, space: string): boolean =>
  Object.hasOwn(SPACES, space) && (unit.naval ? isNavalBox(space) || portBoxes(space).length > 0 : !isNavalBox(space));

const reviewer = (G: ImperialElegyState, ctx: Ctx, id: string, revision: number) => {
  const review = G.settlementReviews?.[0];
  const power = POWERS.find((_, index) => String(index) === ctx.playerID);
  if (!review || review.id !== id || review.revision !== revision || !power || isBotPower(G, power) || !review.required.includes(power)) return null;
  return {review, power};
};

const validField = (G: ImperialElegyState, review: SettlementReview, field: ReviewField, value: Value, power: Power): boolean => {
  if (value !== null && !["string", "number", "boolean"].includes(typeof value)) return false;
  if (field.scope === "unit") {
    const unit = review.units[field.target];
    if (field.field === "space") return typeof value === "string" && validUnitSpace(unit, value);
    return value === 0 || value === 1 || (value === 2 && !SINGLE_STEP_KINDS.has(unit.kind));
  }
  if (typeof field.original === "number" && !Number.isInteger(value)) return false;
  const probe: ImperialElegyState = JSON.parse(JSON.stringify(G));
  return field.scope === "power"
    ? isPower(field.target) && applyTabletopPower(probe, power, field.target, field.field, value)
    : applyTabletopSpace(probe, power, field.target, field.field, value);
};

export const adjustSettlement = (G: ImperialElegyState, ctx: Ctx, id: string, revision: number, index: number, value: Value, reason = ""): string | void => {
  const request = reviewer(G, ctx, id, revision);
  if (!request || !Number.isInteger(index) || typeof reason !== "string" || reason.length > 200) return INVALID_MOVE;
  const {review, power} = request;
  const field = review.fields[index];
  if (!field || !validField(G, review, field, value, power)) return INVALID_MOVE;
  if (field.scope === "unit") {
    const related = review.fields.find(other => other.scope === "unit" && other.target === field.target && other.field !== field.field);
    if (field.field === "space" && (!related || (related.draft ?? related.original) === 0)) return INVALID_MOVE;
    if (value === 0 && related) {
      delete related.draft;
      delete related.author;
      delete related.reason;
    }
  }
  field.draft = value;
  field.author = power;
  field.reason = reason.trim();
  review.confirmed = [];
  review.revision++;
};

export const resetSettlementAdjustment = (G: ImperialElegyState, ctx: Ctx, id: string, revision: number): string | void => {
  const request = reviewer(G, ctx, id, revision);
  if (!request) return INVALID_MOVE;
  const {review} = request;
  for (const field of review.fields) {
    delete field.draft;
    delete field.author;
    delete field.reason;
  }
  review.confirmed = [];
  review.revision++;
};

const commitDraft = (G: ImperialElegyState, review: SettlementReview): void => {
  const changed = review.fields.filter(field => field.draft !== undefined && field.draft !== field.original);
  for (const field of changed) {
    const {scope, target, draft, author, reason} = field;
    if (!author || draft === undefined) continue;
    if (scope === "power" && isPower(target)) applyTabletopPower(G, author, target, field.field, draft);
    if (scope === "space") applyTabletopSpace(G, author, target, field.field, draft);
    if (scope === "unit") {
      const original = review.units[target];
      if (field.field === "steps" && draft === 0) applyTabletopUnitRemove(G, author, target);
      else if (field.field === "steps") {
        if (!G.units[target]) {
          const restored = copyUnit(original);
          if (restored.attachedTo && G.units[restored.attachedTo]?.space !== restored.space) restored.attachedTo = null;
          G.units[target] = restored;
          if (restored.space) G.spaces[restored.space].units.push(target);
        }
        applyTabletopUnitSteps(G, author, target, draft);
      } else if (G.units[target]) applyTabletopUnitMove(G, author, target, draft);
    }
    log(G, author, "settlementAdjusted", {id: review.id, rule: review.rule, kind: review.kind, scope, target, field: field.field, from: field.original, to: draft, reason});
  }
  if (changed.some(field => field.scope !== "power")) {
    recomputeTracks(G);
    refreshPowerProjection(G);
  }
};

export const confirmSettlement = (G: ImperialElegyState, ctx: Ctx, id: string, revision: number): SettlementReview | typeof INVALID_MOVE | undefined => {
  const request = reviewer(G, ctx, id, revision);
  if (!request || request.review.confirmed.includes(request.power)) return INVALID_MOVE;
  const {review, power} = request;
  review.confirmed.push(power);
  log(G, power, "settlementConfirmed", {id, rule: review.rule, revision});
  if (review.confirmed.length < review.required.length) return;
  commitDraft(G, review);
  G.settlementReviews!.shift();
  return review;
};
