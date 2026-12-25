/** 17.1 / 29.1 — the shared blockade trace: no LoC from the capital to a naval box except the Baltic/Black Sea, where ending counts as blockaded.  17.1 (war end) and 29.1 (GW winter) share it, but the TSRR Pacific gate differs: 17.1 prints "the RU player (and RU allies)", 29.1 only "the RU player". */
import {ImperialElegyState, Power, SpaceId} from "../types";
import {SPACES, connectionBetween, neighboursOf} from "../constant/spaces";
import {
  allied,
  atWar,
  capitalOf,
  friendlySpace,
  hostileOwner,
  isPower,
  locFriendlySpace,
  navalHopPassable,
} from "./rules";

/** 17.1 / 29.1: a trace may pass through these boxes, but ending there is blockaded. */
export const BLOCKADE_EXEMPT_BOXES: readonly SpaceId[] = ["baltic-sea", "black-sea"];

/** 29.1: the RU Pacific gate applies to both Pacific boxes on the map. */
export const PACIFIC_BOXES: readonly SpaceId[] = ["pacific-ocean", "south-central-pacific"];

/** 17.1 / 29.1: every naval box that counts as "a naval box" for the blockade check. */
export const BLOCKADE_ALLOWED_BOXES: readonly SpaceId[] = Object.values(SPACES)
  .filter((def) => def.type === "navalBox" && !BLOCKADE_EXEMPT_BOXES.includes(def.id))
  .map((def) => def.id);

/** A naval box whose enemy ships cut the LoC (5.6: boxes with enemy units). */
const boxHasEnemyNaval = (G: ImperialElegyState, power: Power, box: SpaceId): boolean =>
  (G.spaces[box]?.units ?? []).some((id) => {
    const unit = G.units[id];
    return Boolean(unit) && unit!.naval === true && hostileOwner(G, power, unit!.owner);
  });

/** 15.2.5 + 27.5 + 33.5: the TSRR lets RU and its wartime allies use the completed railroad. */
export const tsrrConnectionUsable = (G: ImperialElegyState, power: Power): boolean =>
  G.powers.RU?.tsrr === true && ruWarAlly(G, power);

/** The limited-war side a power fights on, or null while it is not a belligerent. */
const warSideOf = (G: ImperialElegyState, power: Power): "attacker" | "defender" | null => {
  const war = G.war;
  if (!war) return null;
  if (war.attacker === power || war.attackerAllies.includes(power)) return "attacker";
  if (war.defender === power || war.defenderAllies.includes(power)) return "defender";
  return null;
};

/** 4.9.4: allied to RU *in this war* — GW side rosters, else the live war's sides; peace-time falls back to the 8.x boxes. A neutral RU never qualifies. */
const ruWarAlly = (G: ImperialElegyState, power: Power): boolean => {
  if (power === "RU") return true;
  if (G.gw?.active) {
    const side = gwSideOf(G, power);
    const ruSide = gwSideOf(G, "RU");
    return side !== null && ruSide !== null && ruSide === side;
  }
  if (G.war) {
    const side = warSideOf(G, power);
    const ruSide = warSideOf(G, "RU");
    return side !== null && ruSide !== null && ruSide === side;
  }
  return allied(G, power, "RU");
};

/** The Great War side a power fights on, or null while it is neutral. */
const gwSideOf = (G: ImperialElegyState, power: Power): "te" | "ta" | null => {
  if (!G.gw) return null;
  if (G.gw.te.includes(power)) return "te";
  if (G.gw.ta.includes(power)) return "ta";
  return null;
};

/** The clause whose blockade is being checked: 17.1 war-end vs 29.1 Great War winter. */
export type BlockadeRule = "17.1" | "29.1";

/** 17.1 includes RU's wartime allies in the Pacific gate; 29.1 prints only the RU player. */
const tsrrPacificGateApplies = (G: ImperialElegyState, power: Power, rule: BlockadeRule): boolean =>
  power === "RU" || (rule === "17.1" && ruWarAlly(G, power));

/**
 * 17.1 / 29.1: naval boxes reachable by LoC.  Land crosses friendly spaces only
 * (5.6); boxes with enemy ships are cut (5.6); the Baltic/Black Sea are returned
 * so ending there counts; the rule's TSRR Pacific gate applies only while the
 * railroad is incomplete.
 *
 * The land hop uses the 5.6 LoC predicate rather than movement's `friendlySpace`:
 * 15.3 puts occupation ahead of control, so an own key that an enemy army occupies
 * is *not* friendly for a LoC even though the control marker is still ours.  With
 * `friendlySpace` such a space kept the trace alive, so a blockaded power silently
 * escaped both 17.1's -1 card marker and 16.1.3(2)'s defensive victory.
 */
export const blockadeTrace = (G: ImperialElegyState, power: Power, rule: BlockadeRule): SpaceId[] => {
  // 33.5: the OT capital may have moved to Ankara; 30.0 also means an
  // enemy-held capital cannot be traced from at all.
  const capital = capitalOf(G, power);
  const capitalState = G.spaces[capital];
  if (!capitalState) return [];
  if (!friendlySpace(G, capital, power)) return [];
  const occupier = capitalState.occupiedBy;
  if (occupier !== null && occupier !== undefined && occupier !== power) {
    if (!isPower(occupier) || atWar(G, power, occupier)) return [];
  }
  const reached: SpaceId[] = [];
  const visited = new Set<SpaceId>([capital]);
  const queue: SpaceId[] = [capital];
  // 4.9.4: "RU and its allies" means allies *in this war*; 29.1 omits the allies.
  const pacificGated = tsrrPacificGateApplies(G, power, rule);
  const tsrrComplete = tsrrConnectionUsable(G, power);
  while (queue.length > 0) {
    const current = queue.shift()!;
    if (current !== capital && SPACES[current]?.type === "navalBox") reached.push(current);
    for (const next of neighboursOf(current)) {
      if (visited.has(next)) continue;
      const def = SPACES[next];
      if (!def) continue;
      const connection = connectionBetween(current, next);
      if (connection?.type === "tsrr" && !tsrrComplete) continue;
      // 17.1/29.1 traces a real sea route: a closed/blocked Suez or a refused
      // Dardanelles crossing cannot connect the capital to a naval box.
      if (connection?.type === "sea" && !navalHopPassable(G, power, current, next)) continue;
      if (def.type === "navalBox") {
        if (boxHasEnemyNaval(G, power, next)) continue;
        // A gated power reaches the Pacific only via the completed TSRR; under
        // 29.1 an RU ally keeps its ordinary route.
        if (pacificGated && !tsrrComplete && PACIFIC_BOXES.includes(next)) continue;
        visited.add(next);
        queue.push(next);
        continue;
      }
      if (!locFriendlySpace(G, next, power)) continue;
      visited.add(next);
      queue.push(next);
    }
  }
  return reached;
};

/** 17.1/29.1: true when the only boxes reached are Baltic/Black Sea (or none). */
export const blockadedAt = (G: ImperialElegyState, power: Power, rule: BlockadeRule): boolean => {
  const reached = blockadeTrace(G, power, rule);
  return !reached.some((box) => BLOCKADE_ALLOWED_BOXES.includes(box));
};
