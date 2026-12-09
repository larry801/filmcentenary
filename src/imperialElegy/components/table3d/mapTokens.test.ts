/** The printed tracks on the map: positions, art and the alliance box order. */
import type {ImperialElegyState, Power, PowerState} from "../../types";
import {ALLIANCE_ART, ALLIANCE_INDEX, mapTokens} from "./mapTokens";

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
  it("puts the turn, tension and alliance markers on their printed boxes", () => {
    const tokens = mapTokens(game());
    const byKey = new Map(tokens.map((token) => [token.key, token]));
    expect(byKey.get("turn")).toMatchObject({x: 5915 + 180 * 2, y: 3551});
    expect(byKey.get("wtt")).toMatchObject({x: 5921 + 180 * 2, y: 3973});
    expect(byKey.has("gw-turn")).toBe(false);
    expect(byKey.get("alliance-GE")).toMatchObject({x: 2227 + 366 * 0, y: 4656});
    expect(byKey.get("alliance-UK")).toMatchObject({x: 2227 + 366 * 3});
    expect(byKey.get("alliance-FR")).toMatchObject({x: 2227 + 366 * 2});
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
