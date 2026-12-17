/**
 * `unitKindLabel` — the engine builds decision and log text of its own (a
 * retreat split names each unit's kind, 18.7), so this table lives beside the
 * engine rather than in the board's helpers.  The key set is asserted against
 * the `UnitKind` union instead of a count: a kind added to `types.ts` without a
 * label fails here by name instead of falling through to an English fallback.
 */
import type {UnitKind} from "../types";
import {UNIT_KIND_LABELS, unitKindLabel} from "./unitKind";

/** Every `UnitKind` in `types.ts`, spelled out so a new kind is reported by name. */
const KINDS: readonly UnitKind[] = [
  "army", "reserveArmy", "eliteCorps", "expeditionary", "eliteColonialEf", "zouave",
  "squadron", "dreadnought", "rebelArmy", "italianArmy", "usArmy", "minorArmy",
];

const EN: Record<UnitKind, string> = {
  army: "army", reserveArmy: "R army", eliteCorps: "EC", expeditionary: "EF",
  eliteColonialEf: "colonial EF", zouave: "zouave", squadron: "Sq", dreadnought: "Dn",
  rebelArmy: "rebel army", italianArmy: "Italian army", usArmy: "US army", minorArmy: "minor army",
};

const ZH: Record<UnitKind, string> = {
  army: "军团", reserveArmy: "预备军", eliteCorps: "精英军", expeditionary: "远征军",
  eliteColonialEf: "殖民远征军", zouave: "祖阿夫", squadron: "分舰队", dreadnought: "无畏舰",
  rebelArmy: "叛军", italianArmy: "意大利军团", usArmy: "美军", minorArmy: "小国军团",
};

test("the table covers exactly the UnitKind union", () => {
  expect(Object.keys(UNIT_KIND_LABELS).sort()).toEqual([...KINDS].sort());
});

describe("unitKindLabel", () => {
  test("prints every kind in both languages", () => {
    for (const kind of KINDS) {
      expect(unitKindLabel(kind, "en")).toBe(EN[kind]);
      expect(unitKindLabel(kind, "zh_CN")).toBe(ZH[kind]);
    }
  });

  test("an unknown kind prints as it is stored, in either language", () => {
    expect(unitKindLabel("cavalry", "en")).toBe("cavalry");
    expect(unitKindLabel("cavalry", "zh_CN")).toBe("cavalry");
  });
});
