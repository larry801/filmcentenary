/**
 * The crisis table's roll, priced before it is thrown.
 *
 * The row is printed (`PRINTED_CRISIS_ROWS`) and the resolution is pure
 * (`resolveCrisisRoll`), so the distribution is exact: walk the six faces
 * through the same resolver the move will use, with the same DRM and the same
 * `†`/conference footnotes.  When the once-per-game conference is spent, a
 * conference face rerolls (§23.0 footnote `*`), so those faces renormalise over
 * the faces that actually end the crisis; the engine's safety valve (a constant
 * die for twelve rerolls is an unavoidable outbreak) is mirrored here.
 *
 * Imports `crisisTable.ts` only, never `greatWar.ts` (which owns `crisisRoll`),
 * so the great-war module can build the decision's detail lines without a cycle.
 */
import type {Power} from "../types";
import {
  CRISIS_ROWS,
  FALLBACK_CRISIS_ROW,
  crisisIncitingFor,
  resolveCrisisRoll,
  type CrisisResultKind,
  type CrisisRowId,
} from "./crisisTable";

export type CrisisOutcomeClass = "conference" | "outbreakSpecial" | "outbreakNarrative";

/** One printed cell as the roll can reach it, with its share of the faces. */
export interface CrisisOddsCell {
  kind: CrisisResultKind;
  /** The printed label, in English (the caller localizes it). */
  label: string;
  /** The raw face values that reach this cell. */
  faces: number[];
  outcome: CrisisOutcomeClass;
  probability: number;
}

export interface CrisisOdds {
  rowId: CrisisRowId;
  drm: number;
  cells: CrisisOddsCell[];
  /** Total chance the Great War starts (every non-conference class). */
  warChance: number;
  conferenceChance: number;
}

const facesText = (faces: readonly number[]): string => {
  const runs: string[] = [];
  let start = faces[0];
  let previous = faces[0];
  for (let index = 1; index <= faces.length; index += 1) {
    const face = faces[index];
    if (face === undefined || face !== previous + 1) {
      runs.push(start === previous ? String(start) : `${start}–${previous}`);
      start = face;
    }
    previous = face;
  }
  return runs.join(", ");
};

/**
 * The six faces through the resolver.  `drm`, `conferenceUsed` and the `†`
 * allies are the same values `crisisRoll` reads (the A105 zero-DRM exception is
 * the caller's business: pass `drm: 0` for Impulsive Ruler).
 */
export const crisisOdds = (
  inciting: string | null | undefined,
  drm: number,
  options: {conferenceUsed?: boolean; alliedToAU?: readonly Power[]} = {},
): CrisisOdds => {
  const def = crisisIncitingFor(inciting ?? null);
  // For two-roll rows the *last* row carries the result (the Black Hand's step 1
  // rolls the target, not the outcome), matching `crisisRoll`.
  const rowId = def.incident === "blackHandTarget" ? def.rows[1] ?? def.rows[0] : def.rows[0];
  const row = CRISIS_ROWS[rowId] ?? FALLBACK_CRISIS_ROW;
  const conferenceUsed = options.conferenceUsed === true;

  const buckets = new Map<string, {cell: CrisisOddsCell; weight: number}>();
  for (let face = 1; face <= 6; face += 1) {
    const resolution = resolveCrisisRoll({
      rowId,
      roll: face,
      drm,
      conferenceUsed,
      alliedToAU: options.alliedToAU,
    });
    // A spent conference rerolls; its faces renormalise over the rest.
    if (resolution.kind === "conference" && resolution.reroll) continue;
    const cell: CrisisOddsCell = resolution.kind === "conference"
      ? {
          kind: "internationalConference",
          label: "International Conference",
          faces: [face],
          outcome: "conference",
          probability: 0,
        }
      : {
          kind: resolution.result.kind,
          label: resolution.result.label,
          faces: [face],
          outcome: resolution.special ? "outbreakSpecial" : "outbreakNarrative",
          probability: 0,
        };
    const key = `${cell.outcome}:${cell.kind}:${cell.label}`;
    const entry = buckets.get(key);
    if (entry) {
      entry.cell.faces = [...entry.cell.faces, face];
      entry.weight += 1;
    } else {
      buckets.set(key, {cell, weight: 1});
    }
  }

  let reachable = [...buckets.values()];
  let totalWeight = reachable.reduce((sum, entry) => sum + entry.weight, 0);
  if (totalWeight === 0) {
    // Every face conference-rerolls: the engine's safety valve ends in a
    // narrative outbreak (§23.5), so the preview says the same.
    reachable = [{
      cell: {kind: "narrative", label: "Narrative result", faces: [1], outcome: "outbreakNarrative", probability: 0},
      weight: 6,
    }];
    totalWeight = 6;
  }

  const cells = reachable
    .map((entry) => ({...entry.cell, probability: entry.weight / totalWeight}))
    .sort((a, b) => a.faces[0] - b.faces[0]);
  const conferenceChance = cells
    .filter((cell) => cell.outcome === "conference")
    .reduce((sum, cell) => sum + cell.probability, 0);
  return {rowId, drm, cells, warChance: 1 - conferenceChance, conferenceChance};
};

/** The Chinese name of one printed result kind, in the table's own wording. */
export const crisisKindZh = (kind: CrisisResultKind): string => {
  switch (kind) {
    case "internationalConference": return "国际会议";
    case "minorityNationality": return "少数民族";
    case "borderingNation": return "邻国";
    case "firedOnFishingBoats": return "向渔船开火";
    case "colonialProxyWar": return "殖民地代理战争";
    case "balkanTable": return "巴尔干表";
    case "allyRespondent": return "巴尔干国家求援";
    case "targetPower": return "点名目标";
    case "losingPower": return "失败方";
    case "borderIncident": return "边境事件";
    case "espionage": return "间谍活动";
    case "narrative": return "叙事结果";
  }
};

/** The printed English label with its power names swapped for Chinese ones. */
export const crisisLabelZh = (label: string): string =>
  label
    .replace(/Ally \((.+?) if no ally\)/, "盟友（无盟友则为$1）")
    .replace("Unless AU Ally", "除非与奥匈同盟")
    .replace("Germany", "德国")
    .replace("Ottomans", "奥斯曼")
    .replace("Austria", "奥匈")
    .replace("France", "法国")
    .replace("Russia", "俄国")
    .replace("UK", "英国");

/** One bilingual line per cell: "1–2 少数民族 · 大战爆发（约 33%）". */
export const crisisOddsLine = (cell: CrisisOddsCell, locale: "en" | "zh_CN"): string => {
  const faces = facesText(cell.faces);
  const outcome = cell.outcome === "conference"
    ? (locale === "zh_CN" ? "化解危机" : "crisis averted")
    : (locale === "zh_CN" ? "大战爆发" : "Great War starts");
  const label = locale === "zh_CN" ? crisisLabelZh(crisisKindZh(cell.kind)) : cell.label;
  const percent = `${Math.round(cell.probability * 100)}%`;
  return locale === "zh_CN"
    ? `${faces}：${label} — ${outcome}（约 ${percent}）`
    : `${faces}: ${label} — ${outcome} (~${percent})`;
};
