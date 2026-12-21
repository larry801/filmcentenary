import {Controller, isPower, VQGame} from "./constant/general";
import {SPACES} from "./mapData";
import {cleanupLand, takeLandUnitsFromStack} from "./util";

/**
 * #13 Reiters, Ottoman loss grammar.  Printed text: "eliminate any 2
 * mercenaries on the map (not necessarily of the same power)".  Kept in its
 * own module so the target list, the branch panel and the engine share one
 * parser without importing `moves.ts`.
 */

/** One named Ottoman #13 stack: the space and, when given, the stack's owner. */
export interface ReiterLossPick {
    space: string;
    owner?: Controller;
}

/** Legal Ottoman #13 stacks: every (space, owner) pair holding mercenaries. */
export const ottomanReiterStacks = (G: VQGame): {space: string; owner: Controller; merc: number}[] =>
    SPACES.flatMap((def) => (Object.keys(G.spaces[def.id].land) as Controller[]).flatMap((owner) => {
        const merc = G.spaces[def.id].land[owner]?.merc ?? 0;
        return merc > 0 ? [{space: def.id, owner, merc}] : [];
    }));

/**
 * Parse the Ottoman loss grammar: `space` (legacy automatic choice inside that
 * space), `space:owner`, or two picks joined by `|`.  The tutorial card
 * scripts the same stack with the `army:` prefix, which is accepted too.
 */
export const reiterLossPicks = (G: VQGame, target: string): ReiterLossPick[] | undefined => {
    const picks: ReiterLossPick[] = [];
    for (const segment of target.split("|")) {
        const parts = segment.split(":").map((part) => part.trim()).filter((part) => part !== "");
        const tokens = parts[0] === "army" ? parts.slice(1) : parts;
        const [space, owner] = tokens;
        if (space === undefined || G.spaces[space] === undefined || tokens.length > 2) return undefined;
        if (owner !== undefined && !isPower(owner) && !(owner in G.spaces[space].land)) return undefined;
        picks.push({space, ...(owner !== undefined ? {owner: owner as Controller} : {})});
    }
    return picks.length > 0 && picks.length <= 2 ? picks : undefined;
};

/** Printed eligibility for the Ottoman's #13 losses: a named stack must hold mercenaries. */
export const canRemoveReiterMercenaries = (G: VQGame, target: string | undefined): boolean => {
    if (target === undefined) return false;
    const picks = reiterLossPicks(G, target);
    if (picks === undefined) return false;
    return picks.every((pick) => {
        const state = G.spaces[pick.space];
        if (pick.owner !== undefined) return (state.land[pick.owner]?.merc ?? 0) > 0;
        return Object.values(state.land).some((stack) => (stack?.merc ?? 0) > 0);
    });
};

/**
 * Remove the two printed mercenaries.  One named stack supplies both; two
 * named stacks supply one each (the card says "any 2 mercenaries on the map,
 * not necessarily of the same power").  A bare space (no owner) keeps the old
 * automatic order inside that space.
 */
export const removeReiterMercenaries = (G: VQGame, picks: ReiterLossPick[]): number => {
    let remaining = 2;
    const perPick = picks.length === 1 ? 2 : 1;
    for (const pick of picks) {
        if (remaining === 0) break;
        const state = G.spaces[pick.space];
        const owners = pick.owner !== undefined ? [pick.owner] : (Object.keys(state.land) as Controller[]);
        for (const owner of owners) {
            if (remaining === 0) break;
            const stack = state.land[owner];
            if (stack === undefined || stack.merc <= 0) continue;
            const take = Math.min(remaining, perPick, stack.merc);
            takeLandUnitsFromStack(G, pick.space, owner, "merc", take);
            cleanupLand(G, pick.space, owner);
            remaining -= take;
        }
    }
    return remaining;
};
