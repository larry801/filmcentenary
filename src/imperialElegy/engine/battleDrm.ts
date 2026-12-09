/**
 * Named battle-DRM bookkeeping: every site that changes a total records the
 * printed clause it came from (18.2.1 land list, 19.5 naval list, national
 * characteristics, event flags, combat cards, elite bonus, FP differential).
 *
 * The list is deliberately partial: the FP differential and committed elite
 * bonus are computed on read by `combat.ts#battleDrmBreakdown` (support can
 * change after the battle is created).  Only type imports, so `combatCards.ts`
 * can record a card's DRM without importing `combat.ts`.
 */
import type {BattleDrmSource, BattleState} from "../types";

export type BattleSideName = "attacker" | "defender";

export interface BattleDrmDetail {
  space?: string;
  card?: string;
  count?: number;
  power?: string;
  value?: number;
}

/**
 * Add `drm` to one side's total and remember the clause.
 *
 * A zero contribution is skipped: printed informational entries (Bewegungskrieg,
 * Endless Space, Jihad availability) would only clutter the breakdown.
 */
export const recordBattleDrm = (
  battle: BattleState,
  side: BattleSideName,
  drm: number,
  key: string,
  detail?: BattleDrmDetail,
  origin?: BattleDrmSource["origin"],
): void => {
  if (drm === 0) return;
  if (side === "attacker") battle.attackerDrm += drm;
  else battle.defenderDrm += drm;
  const sources = (battle.drmSources ??= {attacker: [], defender: []});
  const entry: BattleDrmSource = {
    key,
    side,
    drm,
    ...(origin === undefined ? {} : {origin}),
    ...(detail === undefined ? {} : {detail}),
  };
  sources[side].push(entry);
};

/** A saved battle's recorded sources, defaulted to empty lists. */
export const battleDrmRecords = (battle: BattleState): {attacker: BattleDrmSource[]; defender: BattleDrmSource[]} => ({
  attacker: battle.drmSources?.attacker ?? [],
  defender: battle.drmSources?.defender ?? [],
});
