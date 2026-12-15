import {
    VQ_MAP_EUROPE_REGION_COUNT,
    VQ_MAP_HOME_ZONES,
    VQ_MAP_IMAGE_SIZE,
    VQ_MAP_REGIONS,
} from "./data/official-map";

describe("VASSAL official map reference data", () => {
    it("contains all Europe-map region centres and the world settlements", () => {
        expect(VQ_MAP_REGIONS).toHaveLength(184);
        expect(VQ_MAP_REGIONS.slice(0, VQ_MAP_EUROPE_REGION_COUNT).map((region) => region.name)).toContain("Shrewsbury");
        expect(VQ_MAP_REGIONS.slice(0, VQ_MAP_EUROPE_REGION_COUNT).map((region) => region.name)).toContain("Valladolid");
        expect(VQ_MAP_REGIONS.slice(0, VQ_MAP_EUROPE_REGION_COUNT).map((region) => region.name)).toContain("Augsburg");
        const names = new Set(VQ_MAP_REGIONS.map((region) => region.name));
        expect(names.size).toBe(VQ_MAP_REGIONS.length);
        for (const region of VQ_MAP_REGIONS) {
            expect(region.x).toBeGreaterThanOrEqual(0);
            expect(region.x).toBeLessThan(VQ_MAP_IMAGE_SIZE.width);
            expect(region.y).toBeGreaterThanOrEqual(0);
            expect(region.y).toBeLessThan(VQ_MAP_IMAGE_SIZE.height);
        }
    });

    it("records the printed home zones retrieved from the module", () => {
        expect(VQ_MAP_HOME_ZONES.England).toHaveLength(13);
        expect(VQ_MAP_HOME_ZONES.Scotland).toEqual(["Perth", "Stirling", "Edinburgh", "Glasgow"]);
        expect(VQ_MAP_HOME_ZONES.France).toHaveLength(27);
        expect(VQ_MAP_HOME_ZONES.Bayonne).toEqual(["Bayonne"]);
        expect(VQ_MAP_HOME_ZONES.Netherlands).toHaveLength(21);
        expect(VQ_MAP_HOME_ZONES.Germany).toEqual(["Frankfurt", "Augsburg"]);
    });
});
