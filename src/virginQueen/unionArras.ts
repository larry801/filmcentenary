import {Controller, isPower, MinorPower, navalCount, VQGame} from "./constant/general";
import {LEADER_BY_ID} from "./constant/leaders";
import {SPACES} from "./mapData";
import {atWar, atWarWithMinor, isDutchTwoColorSpace} from "./util";

export type DutchConversionMode = "control" | "religion";

export const dutchConversionMode = (token: string): DutchConversionMode | undefined => {
    if (["control", "political", "politics", "spain"].includes(token)) return "control";
    if (["religion", "religious", "catholic", "faith"].includes(token)) return "religion";
    return undefined;
};

/**
 * FAQ #109: "Spain cannot choose invalid targets."  A conversion mode is valid
 * only when it actually changes the space's current control or religion.
 */
export const dutchConversionModes = (G: VQGame, id: string): DutchConversionMode[] => {
    const state = G.spaces[id];
    if (state === undefined) return [];
    const modes: DutchConversionMode[] = [];
    if (state.control !== "spain") modes.push("control");
    if (state.religion !== "catholic") modes.push("religion");
    return modes;
};

export const defaultDutchConversionMode = (G: VQGame, id: string): DutchConversionMode | undefined =>
    dutchConversionModes(G, id)[0];

/** Every two-color Netherlands space on which #109 can make a real change. */
export const unionArrasEligibleTargets = (G: VQGame): string[] => SPACES.filter((def) => {
    if (!isDutchTwoColorSpace(def)) return false;
    const state = G.spaces[def.id];
    if (state.unrest || state.siege !== undefined || dutchConversionModes(G, def.id).length === 0) return false;
    const controllerEnemyOfSpain = (controller: Controller): boolean => {
        if (controller === "spain") return false;
        if (controller === "independent") return true;
        if (isPower(controller)) return atWar(G, "spain", controller);
        return atWarWithMinor(G, "spain", controller as MinorPower);
    };
    for (const owner of Object.keys(state.land) as Controller[]) {
        const stack = state.land[owner];
        // All mercenaries in the Netherlands are removed before Spain chooses
        // the five spaces, so enemy mercenaries alone do not disqualify a space.
        if (stack !== undefined && stack.regular + stack.cav > 0 && controllerEnemyOfSpain(owner)) return false;
    }
    for (const owner of Object.keys(state.naval) as Controller[]) {
        const stack = state.naval[owner];
        if (stack !== undefined && navalCount(stack) > 0 && controllerEnemyOfSpain(owner)) return false;
    }
    if (state.leaders.some((id) => {
        const power = LEADER_BY_ID[id]?.power;
        return power !== undefined && controllerEnemyOfSpain(power);
    })) return false;
    return true;
}).map((def) => def.id);
