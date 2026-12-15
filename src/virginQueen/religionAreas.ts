import {ReligionArea} from "./constant/general";

/** The four printed religious struggle areas. */
export const STRUGGLE_AREAS: readonly ReligionArea[] = ["england", "scotland", "netherlands", "france"];

/**
 * #70 Tridentine Catechism targets exactly two distinct struggle areas.  The
 * card drawer stores them as `area1:area2`; the order does not matter because
 * the eight conversion attempts are one batch.
 */
export const tridentineAreaPair = (target?: string): [ReligionArea, ReligionArea] | undefined => {
    if (target === undefined) return undefined;
    const parts = target.split(":").filter((part) => part !== "") as ReligionArea[];
    if (parts.length !== 2 || parts[0] === parts[1] ||
        parts.some((part) => !STRUGGLE_AREAS.includes(part))) return undefined;
    return [parts[0], parts[1]];
};

/** Every unordered pair of struggle areas, in printed order. */
export const tridentineAreaPairs = (): [ReligionArea, ReligionArea][] => {
    const pairs: [ReligionArea, ReligionArea][] = [];
    for (let first = 0; first < STRUGGLE_AREAS.length; first++) {
        for (let second = first + 1; second < STRUGGLE_AREAS.length; second++) {
            pairs.push([STRUGGLE_AREAS[first], STRUGGLE_AREAS[second]]);
        }
    }
    return pairs;
};
