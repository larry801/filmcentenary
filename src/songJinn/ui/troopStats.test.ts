import {Ctx} from "boardgame.io";
import {SongJinnGame} from "../constant/general";
import {setupSongJinn} from "../constant/general";
import {fieldMeleeText, fieldRangeText, troopFlags} from "./troopStats";

const newGame = (): SongJinnGame =>
  JSON.parse(JSON.stringify(setupSongJinn({events: {}} as unknown as Ctx, {})));

describe("troop stats", () => {
  it("renders field strength as a plain number or a breakdown", () => {
    const G = newGame();
    const troop = G.song.troops[0];
    expect(fieldRangeText(G, troop)).toMatch(/^(\d+|\d+.*= \d+)$/);
    expect(fieldMeleeText(G, troop)).toMatch(/^(\d+|\d+.*= \d+)$/);
  });

  it("collects the current status flags without duplicates", () => {
    const G = newGame();
    const flags = troopFlags(G, G.song.troops[0]);
    expect(new Set(flags).size).toBe(flags.length);
    expect(flags.every((flag) => ["断补", "对峙", "被围困", "围城"].includes(flag))).toBe(true);
  });
});
