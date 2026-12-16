import {LAND_NEIGHBORS, SPACE_BY_ID} from "./mapData";
import {OFFICIAL_LAND_LINKS, OFFICIAL_SPACE_BY_ID, OFFICIAL_SPACES} from "./data/spaces";

const neighborIds = (id: string): string[] => (LAND_NEIGHBORS[id] ?? []).map((entry) => entry.id);

describe("printed Europe map catalogue", () => {
    it("adds the printed regions that the reconstruction omitted", () => {
        for (const id of ["shrewsbury", "wales", "lincoln", "oxford", "groningen", "liege", "boulogne", "caen",
            "bilbao", "zaragoza", "palma", "valladolid", "cordoba", "bastia", "taranto", "sienna", "modena", "pavia",
            "nice", "trent", "besancon", "basel", "durazzo", "lepanto", "coron", "finica", "larissa", "nis",
            "nicopolis", "szegedin", "agram", "trieste", "linz", "salzburg", "regensburg", "leipzig", "erfurt",
            "zurich", "strassburg", "kassel", "munster"]) {
            expect(SPACE_BY_ID[id]).toBeDefined();
            expect(OFFICIAL_SPACE_BY_ID[id]).toBeDefined();
        }
        expect(OFFICIAL_SPACES).toHaveLength(155);
        expect(OFFICIAL_SPACES.filter((space) => space.source === "vassal-map")).toHaveLength(155);
        expect(OFFICIAL_LAND_LINKS).toHaveLength(249);
        for (const id of ["aberdeen", "bearn", "cork", "edirne", "nimes", "pamplona", "zagreb"]) {
            expect(SPACE_BY_ID[id]).toBeUndefined();
        }
    });

    it("uses the printed adjacency rather than the reconstruction shortcuts", () => {
        expect(neighborIds("madrid")).toEqual(expect.arrayContaining(["valladolid", "cordoba", "zaragoza", "valencia"]));
        expect(neighborIds("madrid")).not.toContain("barcelona");
        expect(neighborIds("london")).toEqual(expect.arrayContaining(["oxford", "lincoln", "norwich", "dover"]));
        expect(neighborIds("london")).not.toContain("bristol");
        expect(neighborIds("paris")).toEqual(expect.arrayContaining(["amiens", "rouen", "dijon", "orleans", "boulogne"]));
    });

    it("marks the printed mountain passes", () => {
        const link = (a: string, b: string) => OFFICIAL_LAND_LINKS.find((entry) =>
            (entry.a === a && entry.b === b) || (entry.a === b && entry.b === a));
        expect(link("barcelona", "toulouse")?.pass).toBe(true);
        expect(link("barcelona", "montpellier")?.pass).toBe(true);
        expect(link("bayonne", "zaragoza")?.pass).toBe(true);
        expect(link("innsbruck", "trent")?.pass).toBe(true);
        expect(link("augsburg", "innsbruck")?.pass).toBe(true);
        expect(link("salzburg", "graz")?.pass).toBe(true);
        expect(link("paris", "amiens")?.pass).toBe(false);
    });

    it("records the printed ports for the added regions", () => {
        expect(SPACE_BY_ID.palma.ports).toEqual(expect.arrayContaining(["gulfOfLyon", "barbaryCoast"]));
        expect(SPACE_BY_ID.bastia.ports).toEqual(expect.arrayContaining(["gulfOfLyon", "tyrrhenian"]));
        expect(SPACE_BY_ID.trieste.ports).toContain("adriatic");
        expect(SPACE_BY_ID.boulogne.ports).toContain("englishChannel");
    });
});
