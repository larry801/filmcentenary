/**
 * Die arithmetic for the pre-roll previews, and nothing else.
 *
 * Deliberately import-free so every engine module that wants to *say* an odds
 * number (the naval interception and avoidance windows, the crisis table) can
 * import it without closing an import cycle through `combat.ts` or `greatWar.ts`.
 * The previews never roll: these are the exact face distributions a fair d6 (or
 * two) produce, not a simulation.
 */

/** One die value and how many of the six faces land on it. */
export interface DieFace {
  value: number;
  weight: number;
}

/**
 * A d6's faces, with A080 Machine Guns' printed floor folded in: a face below
 * `floor` rolls as `floor`, so 1 and 2 add weight to the 3 face instead of
 * vanishing.  `weight` always totals six.
 */
export const dieFaces = (floor = 1): DieFace[] => {
  const floorValue = Math.max(1, Math.min(6, Math.trunc(floor)));
  const faces: DieFace[] = [];
  for (let face = 1; face <= 6; face += 1) {
    const value = Math.max(floorValue, face);
    const existing = faces.find((entry) => entry.value === value);
    if (existing) existing.weight += 1;
    else faces.push({value, weight: 1});
  }
  return faces;
};

/** Probability one die, under `floor`, totals `needed` or more. */
export const d6AtLeast = (needed: number, floor = 1): number => {
  if (needed > 6) return 0;
  if (needed <= 1) return 1;
  return dieFaces(floor).reduce(
    (sum, face) => sum + (face.value >= needed ? face.weight / 6 : 0),
    0,
  );
};

/** Probability two dice plus `bonus` total `needed` or more (12.11 pacification). */
export const twoDiceAtLeast = (needed: number, bonus = 0): number => {
  let hits = 0;
  for (let a = 1; a <= 6; a += 1) {
    for (let d = 1; d <= 6; d += 1) if (a + d + bonus >= needed) hits += 1;
  }
  return hits / 36;
};

/** A 0..1 probability as the whole-number percentage the previews print. */
export const oddsPercent = (probability: number): number =>
  Math.round(Math.max(0, Math.min(1, probability)) * 100);

/** "~50%" / "约 50%": a sentence-level probability, never a rounded table cell. */
export const approxPercentText = (probability: number, locale: "en" | "zh_CN"): string =>
  locale === "zh_CN" ? `约 ${oddsPercent(probability)}%` : `~${oddsPercent(probability)}%`;

/**
 * The "what has to be rolled" half of a preview: `4+ (~50%)`.  A roll that
 * cannot fail says so, and one that cannot succeed says that instead of "7+".
 */
export const needText = (needed: number, probability: number, locale: "en" | "zh_CN"): string => {
  if (needed <= 1 || probability >= 1) return locale === "zh_CN" ? "必定成功" : "always succeeds";
  if (needed > 6 || probability <= 0) return locale === "zh_CN" ? "无法成功" : "cannot succeed";
  return locale === "zh_CN"
    ? `需 ${needed}+（${approxPercentText(probability, locale)}）`
    : `${needed}+ (${approxPercentText(probability, locale)})`;
};

/** Two dice at once, e.g. pacification: `2d6 9+ (~28%)`. */
export const twoDiceNeedText = (needed: number, probability: number, locale: "en" | "zh_CN"): string => {
  if (needed <= 2 || probability >= 1) return locale === "zh_CN" ? "必定成功" : "always succeeds";
  if (needed > 12 || probability <= 0) return locale === "zh_CN" ? "无法成功" : "cannot succeed";
  return locale === "zh_CN"
    ? `需 2d6 掷 ${needed}+（${approxPercentText(probability, locale)}）`
    : `2d6 ${needed}+ (${approxPercentText(probability, locale)})`;
};

/**
 * A CRT row's difference span as it prints: `4+`, `0–1`, `−3`, `−4 or less`.
 * Uses the typographic minus the rest of the table uses.
 */
export const diffRangeText = (min: number, max: number, locale: "en" | "zh_CN"): string => {
  const dash = "–";
  if (min >= 4) return "4+";
  if (max <= -4) return locale === "zh_CN" ? "−4 或更低" : "−4 or less";
  if (min === max) return String(max).replace("-", "−");
  return `${String(min).replace("-", "−")}${dash}${String(max).replace("-", "−")}`;
};
