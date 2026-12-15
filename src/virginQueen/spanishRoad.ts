import {isPower, VQGame} from "./constant/general";
import {LEADER_BY_ID, leaderIsArmy} from "./constant/leaders";
import {
    atWar,
    atWarWithMinor,
    friendlyController,
    friendlyControlled,
    landNeighbors,
    leaderPower,
    ownersWithLand,
    ownersWithNaval,
} from "./util";

/** Card FAQ #3: the event is playable only while Milan is Spanish and calm. */
export const spanishRoadMilanIssue = (G: VQGame): "control" | "unrest" | "siege" | undefined => {
    const milan = G.spaces.milan;
    if (milan?.control !== "spain") return "control";
    if (milan.unrest) return "unrest";
    if (milan.siege !== undefined) return "siege";
    return undefined;
};

/** Card FAQ #3: the leader moved to Milan may not start the impulse under siege. */
export const leaderUnderSiegeAtImpulseStart = (G: VQGame, id: string): boolean => {
    const recorded = G.leadersBesiegedAtImpulse;
    if (recorded !== undefined && recorded.impulse === G.impulse) {
        return recorded.leaders.includes(id);
    }
    const location = G.leaders[id]?.location;
    return location !== undefined && G.spaces[location]?.siege !== undefined;
};

export const spanishRoadLeaderId = (target?: string): string | undefined => {
    if (target === undefined || target === "") return undefined;
    return target.startsWith("leader:") || target.startsWith("move:")
        ? target.slice(target.indexOf(":") + 1)
        : target;
};

/** Army leaders that may be moved to Milan by card #3. */
export const spanishRoadLeaderTargets = (G: VQGame): string[] =>
    Object.values(G.leaders)
        .filter((leader) => {
            if (leader.id === "guise" || !leaderIsArmy(leader.id) ||
                leader.location === "milan" || leader.location === "pool" ||
                leader.location === "dead" || leader.location === "captured" ||
                G.spaces[leader.location] === undefined) return false;
            const owner = leaderPower(G, leader.id);
            return owner !== undefined && friendlyController(G, "spain", owner) &&
                !leaderUnderSiegeAtImpulseStart(G, leader.id);
        })
        .map((leader) => leader.id);

/** Shared pre-check for playing #3; an invalid optional leader target is refused. */
export const spanishRoadPlayIssue = (G: VQGame, target?: string): string | undefined => {
    const milan = spanishRoadMilanIssue(G);
    if (milan !== undefined) return milan;
    if (target === undefined || target === "") return undefined;
    const id = spanishRoadLeaderId(target);
    if (id === undefined || !spanishRoadLeaderTargets(G).includes(id)) return "leader";
    return undefined;
};

/**
 * True when a land space may be used by the Spanish Road march: the route may
 * pass through neutral spaces, but not through unrest, a siege, a space
 * controlled by an enemy power, or a space with any unit that is not friendly
 * to Spain.  Spring Deployment's "all units must be friendly" rule is part of
 * the card's printed deployment procedure (Rules 10.1 and 3 FAQ).
 */
const spanishRoadBlocked = (G: VQGame, id: string): boolean => {
    const state = G.spaces[id];
    if (state === undefined || state.unrest || state.siege !== undefined) return true;
    const controller = state.control;
    if (isPower(controller) ? atWar(G, "spain", controller)
        : controller !== "independent" && atWarWithMinor(G, "spain", controller)) return true;
    if (ownersWithLand(G, id).some((owner) => !friendlyController(G, "spain", owner))) return true;
    if (ownersWithNaval(G, id).some((owner) => !friendlyController(G, "spain", owner))) return true;
    return state.leaders.some((leader) => {
        const owner = leaderPower(G, leader);
        return owner !== undefined && !friendlyController(G, "spain", owner);
    });
};

/** Every land space reachable from Milan by card #3 (destination included). */
export const spanishRoadReachable = (G: VQGame, allowed: (id: string) => boolean = () => true): Set<string> => {
    const reachable = new Set<string>();
    const queue: {id: string; passes: number}[] = [{id: "milan", passes: 0}];
    const seen = new Set(["milan:0"]);
    while (queue.length > 0) {
        const current = queue.shift()!;
        if (current.id !== "milan") reachable.add(current.id);
        for (const neighbor of landNeighbors(current.id)) {
            if (!allowed(neighbor.id) || spanishRoadBlocked(G, neighbor.id)) continue;
            const passes = current.passes + (neighbor.pass ? 1 : 0);
            if (passes > 1) continue;
            const key = `${neighbor.id}:${passes}`;
            if (seen.has(key)) continue;
            seen.add(key);
            queue.push({id: neighbor.id, passes});
        }
    }
    return reachable;
};

/** Friendly destinations for the Spanish Road move (the card allows no sea crossing). */
export const spanishRoadDestinations = (G: VQGame, allowed: (id: string) => boolean = () => true): string[] =>
    [...spanishRoadReachable(G, allowed)].filter((id) => friendlyControlled(G, "spain", id));
