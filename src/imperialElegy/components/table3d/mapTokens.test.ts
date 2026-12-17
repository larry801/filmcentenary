/** The printed tracks on the map: positions, art and the alliance box order. */
import {readdirSync} from "fs";
import {join} from "path";
import {createSpaceStates, SPACES} from "../../constant/spaces";
import {POWERS, type ImperialElegyState, type Power, type PowerState} from "../../types";
import {counterAt, spaceCounters} from "../spaceCounters";
import {ALLIANCE_ART, ALLIANCE_INDEX, mapTokens, tableSpaceCounters} from "./mapTokens";

const power = (alliance: PowerState["alliance"]): PowerState =>
  ({alliance} as PowerState);

const game = (overrides: Partial<ImperialElegyState> = {}): ImperialElegyState => ({
  turn: 3,
  wtt: 2,
  gw: null,
  powers: {
    GE: power("taCommitted"),
    UK: power("teAligned"),
    FR: power("neutral"),
    AU: power("taAligned"),
    RU: power("teCommitted"),
    OT: power("neutral"),
  },
  ...overrides,
} as unknown as ImperialElegyState);

describe("map tokens", () => {
  it("places clickable space chits above the unit row and clears them with the live state", () => {
    const spaces = createSpaceStates();
    spaces.belgium.ally = "UK";
    spaces.belgium.occupiedBy = "GE";
    const counters = tableSpaceCounters(game({spaces}));
    const belgium = counters.filter((counter) => counter.space === "belgium");
    expect(belgium.map(({kind, owner}) => [kind, owner])).toEqual([
      ["control", "Belgium"], ["ally", "UK"], ["occupied", "GE"],
    ]);
    for (const counter of belgium) {
      expect(counterAt(counter, counters)).toBe("belgium");
      expect(counter.y + counter.size / 2).toBeLessThan(SPACES.belgium.y);
      expect(counterAt(counter, belgium.filter((other) => other !== counter))).toBeUndefined();
    }
    expect(counters.filter(({space}) => space === "west-africa")).toMatchObject([{kind: "influence", owner: "FR"}]);
    spaces["west-africa"].influence = null;
    spaces["west-africa"].control = "UK";
    expect(tableSpaceCounters(game({spaces})).filter(({space}) => space === "west-africa"))
      .toMatchObject([{kind: "control", art: "Flag-UK.jpg"}]);
  });

  it("keeps a zero pacification marker distinct from no marker and skips naval boxes", () => {
    const state = {control: null, units: [], pacification: 0};
    expect(spaceCounters(SPACES.algeria, state, 60)).toEqual([]);
    expect(spaceCounters(SPACES.algeria, {...state, pacificationMarker: true}, 60))
      .toMatchObject([{kind: "pacification", mark: "0"}]);
    expect(spaceCounters(SPACES["north-atlantic"], {...state, control: "UK"}, 60)).toEqual([]);
    expect(spaceCounters(SPACES.denmark, {...state, control: "Denmark"}, 60))
      .toMatchObject([{kind: "control", mark: "DEN", art: null}]);
  });

  it("draws one ally counter per minor, on the namesake space", () => {
    const spaces = createSpaceStates();
    // 13.4.2 writes the alliance on every space Egypt controls; 12.8 prints one marker.
    for (const id of ["egypt", "sinai", "great-sand-sea"]) {
      spaces[id].control = "Egypt";
      spaces[id].ally = "UK";
    }
    const allies = tableSpaceCounters(game({spaces}))
      .filter((counter) => counter.kind === "ally")
      .map((counter) => counter.space);
    expect(allies).toEqual(["egypt"]);

    // A minor that lost its namesake space keeps exactly one marker on what it
    // still holds (12.8: "otherwise, it is the player's choice").
    spaces.egypt.control = "OT";
    spaces.egypt.ally = null;
    const homeless = tableSpaceCounters(game({spaces}))
      .filter((counter) => counter.kind === "ally")
      .map((counter) => counter.space);
    expect(homeless).toHaveLength(1);
    expect(["sinai", "great-sand-sea"]).toContain(homeless[0]);
  });

  it("draws both A032 South diplomacy markers while the UK and FR share the space", () => {
    const counters = spaceCounters(SPACES["the-south"], {
      control: "United States", units: [], diplomacy: "UK", diplomacyExtra: ["FR"],
    }, 60);
    expect(counters.filter(({kind}) => kind === "diplomacy").map(({owner}) => owner)).toEqual(["UK", "FR"]);
  });

  it("uses published counter faces with the exact case for every power", () => {
    const files = new Set(readdirSync(join(__dirname, "../../../../public/imperial-elegy/counters")));
    for (const owner of POWERS) {
      const counters = spaceCounters(SPACES.romania, {
        control: owner, influence: owner, diplomacy: owner, occupiedBy: owner, ally: owner, units: [],
        strictNeutrality: true, fort: {level: 2, power: owner},
      }, 66);
      for (const counter of counters) expect(files.has(counter.art ?? "")).toBe(true);
    }
  });

  it("prints counter captions in the board's language", () => {
    const state = {
      control: "UK", units: [], fort: {level: 1, power: "GE"},
      pacificationMarker: true, pacification: 0,
    };
    const counters = spaceCounters(SPACES.algeria, state, 60, "zh_CN");
    expect(counters.find(({kind}) => kind === "control")).toMatchObject({caption: "控制"});
    expect(counters.find(({kind}) => kind === "fort")).toMatchObject({caption: "要塞"});
    expect(counters.find(({kind}) => kind === "pacification")).toMatchObject({caption: "绥靖"});
    expect(spaceCounters(SPACES.algeria, state, 60).find(({kind}) => kind === "control"))
      .toMatchObject({caption: "CONTROL"});
  });

  it("puts the turn, tension and alliance markers on their printed boxes", () => {
    const tokens = mapTokens(game());
    const byKey = new Map(tokens.map((token) => [token.key, token]));
    expect(byKey.get("turn")).toMatchObject({x: 5915 + 180 * 2, y: 3551});
    expect(byKey.get("wtt")).toMatchObject({x: 5921 + 180 * 2, y: 3973});
    expect(byKey.has("gw-turn")).toBe(false);
    // GE is the only power in the committed Triple Alliance box.
    expect(byKey.get("alliance-GE")).toMatchObject({x: 2227 + 366 * 0, y: 4656});
    expect(byKey.get("alliance-UK")).toMatchObject({x: 2227 + 366 * 3, y: 4656});
    // FR and OT share the neutral box, side by side around its centre.
    expect(byKey.get("alliance-FR")).toMatchObject({y: 4656});
    expect(byKey.get("alliance-OT")).toMatchObject({y: 4656});
    expect(byKey.get("alliance-FR")!.x).toBeCloseTo(2227 + 366 * 2 - 75);
    expect(byKey.get("alliance-OT")!.x).toBeCloseTo(2227 + 366 * 2 + 75);
  });

  it("never draws two alliance chits of one box on top of each other", () => {
    // 1870 and 1880 start with every power neutral: the worst-filled box there is six chits.
    const everyNeutral = mapTokens(game({
      powers: {
        GE: power("neutral"), UK: power("neutral"), FR: power("neutral"),
        AU: power("neutral"), RU: power("neutral"), OT: power("neutral"),
      },
    })).filter((token) => token.key.startsWith("alliance-"));
    expect(everyNeutral).toHaveLength(6);
    for (let i = 0; i < everyNeutral.length; i++) {
      for (let j = i + 1; j < everyNeutral.length; j++) {
        const a = everyNeutral[i];
        const b = everyNeutral[j];
        expect(Math.abs(a.x - b.x) >= a.size || Math.abs(a.y - b.y) >= a.size).toBe(true);
      }
    }
    // The spread stays inside the neutral box's printed frame (inner frame 330 wide, 360 tall).
    const left = 2020 + 366 * 2 + 42;
    const top = 4360 + 116;
    for (const token of everyNeutral) {
      expect(token.x - token.size / 2).toBeGreaterThanOrEqual(left);
      expect(token.x + token.size / 2).toBeLessThanOrEqual(left + 330);
      expect(token.y - token.size / 2).toBeGreaterThanOrEqual(top);
      expect(token.y + token.size / 2).toBeLessThanOrEqual(top + 360);
    }
    const shared = mapTokens(game()).filter((token) => ["alliance-FR", "alliance-OT"].includes(token.key));
    expect(shared[0].x).not.toBeCloseTo(shared[1].x);
  });

  it("adds the Great War turn marker only once the war exists", () => {
    const tokens = mapTokens(game({gw: {turn: 4} as ImperialElegyState["gw"]}));
    expect(tokens.find((token) => token.key === "gw-turn")).toMatchObject({x: 5917 + 180 * 4, y: 3757});
  });

  it("gives every power its printed alliance chit", () => {
    for (const alliance of ["neutral", "teAligned", "teCommitted", "taAligned", "taCommitted"] as const) {
      expect(ALLIANCE_INDEX[alliance]).toBeGreaterThanOrEqual(0);
    }
    for (const powerId of ["GE", "UK", "FR", "AU", "RU", "OT"] as Power[]) {
      expect(ALLIANCE_ART[powerId]).toMatch(/\.png$/);
    }
  });
});
