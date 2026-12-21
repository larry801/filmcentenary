/**
 * Reserve-army box strength summaries (12.2 / 15.2.3 / 27.5).
 *
 * The holding box is off-map, so the board only printed its count.  These pure
 * helpers count the box's existing counters by step state and describe the slice
 * a deploy will actually place; every panel and button hint reads the same
 * summaries instead of re-deriving the rules.
 */
import type {ImperialElegyState, Power, SpaceId} from "../types";
import {planDeployReserves} from "../engine/limitedWar";
import {bi} from "./boardHelpers";

export interface ReserveStrength {
  /** Counters at full strength (two steps). */
  full: number;
  /** Counters at reduced strength (one step, or any lower step value). */
  reduced: number;
  /** Existing counters in the box; stale ids with no unit are ignored. */
  total: number;
}

const strengthOfIds = (G: ImperialElegyState, ids: readonly string[]): ReserveStrength => {
  let full = 0;
  let reduced = 0;
  for (const id of ids) {
    const unit = G.units[id];
    if (unit === undefined) continue;
    if ((unit.steps ?? 0) >= 2) full += 1;
    else reduced += 1;
  }
  return {full, reduced, total: full + reduced};
};

/** The box's counters, split by 满编 / 减员; counts counters, never summed steps. */
export const reserveStrength = (G: ImperialElegyState, power: Power): ReserveStrength => {
  const box = G.powers[power]?.reserves ?? [];
  return strengthOfIds(G, box);
};

/** True when the box holds a reduced reserve army that 12.2's recruit would flip first. */
export const hasReducedReserveArmy = (G: ImperialElegyState, power: Power): boolean =>
  (G.powers[power]?.reserves ?? []).some((id) => {
    const unit = G.units[id];
    return unit !== undefined && unit.kind === "reserveArmy" && unit.steps < 2;
  });

/** The shared summary wording: 中文 `满编 X · 减员 Y`, English `X full · Y reduced`. */
export const reserveStrengthLabel = (locale: "en" | "zh_CN", strength: ReserveStrength): string =>
  bi(locale, `${strength.full} full · ${strength.reduced} reduced`, `满编 ${strength.full} · 减员 ${strength.reduced}`);

/** Compact label for the 3D player display, where a long label covers printed art. */
export const reservePanelLabel = (
  locale: "en" | "zh_CN",
  count: number,
  strength: ReserveStrength,
): string =>
  count <= 0
    ? `R ${count}`
    : bi(locale, `R ${count} (${strength.full} full, ${strength.reduced} reduced)`, `R ${count}（满 ${strength.full} 减 ${strength.reduced}）`);

/** A hint under the 12.2 reserve recruit row, or undefined while the box is empty. */
export const recruitReserveHint = (
  G: ImperialElegyState,
  power: Power,
  locale: "en" | "zh_CN",
): string | undefined => {
  const strength = reserveStrength(G, power);
  if (strength.total === 0) return undefined;
  const label = reserveStrengthLabel(locale, strength);
  return hasReducedReserveArmy(G, power)
    ? bi(locale,
      `Reserves: ${label} — this recruit refills 1 reduced reserve army`,
      `预备军：${label} — 本次补满 1 支减员预备军`)
    : bi(locale,
      `Reserves: ${label} — this recruit creates a new reserve army (1 step)`,
      `预备军：${label} — 本次新建 1 支预备军（1 步）`);
};

/** The exact batch an automatic deploy places, summarized for the deploy button hint. */
export const deployReserveHint = (
  G: ImperialElegyState,
  power: Power,
  space: SpaceId,
  limit: number,
  locale: "en" | "zh_CN",
): string | undefined => {
  const plan = planDeployReserves(G, power, space, limit);
  if (plan.chosen.length === 0) return undefined;
  const strength = strengthOfIds(G, plan.chosen);
  const label = reserveStrengthLabel(locale, strength);
  return bi(locale, `Deploying ${plan.chosen.length} (${label})`, `将部署 ${plan.chosen.length} 支（${label}）`);
};
