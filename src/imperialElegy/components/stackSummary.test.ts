import {stackSummary, tokenKindOf, unitsOfEntry} from "./stackSummary";
import type {Unit} from "../types";

const unit = (id: string, over: Partial<Unit>): Unit => ({
  id,
  kind: "army",
  owner: "GE",
  steps: 2,
  space: "berlin",
  ...over,
});

describe("stackSummary", () => {
  test("groups identical counters and keeps distinct ones apart", () => {
    const units: Unit[] = [
      unit("a1", {kind: "army", owner: "GE", steps: 2}),
      unit("a2", {kind: "army", owner: "GE", steps: 2}),
      unit("a3", {kind: "army", owner: "GE", steps: 1}),
      unit("b1", {kind: "eliteCorps", owner: "GE", steps: 1}),
      unit("c1", {kind: "army", owner: "FR"}),
    ];
    const summary = stackSummary(units, "berlin");
    expect(summary).toEqual([
      {power: "GE", kind: "army", count: 2, reduced: false},
      {power: "GE", kind: "army", count: 1, reduced: true},
      {power: "GE", kind: "eliteCorps", count: 1, reduced: false},
      {power: "FR", kind: "army", count: 1, reduced: false},
    ]);
  });

  test("orders by power, then the printed counter family", () => {
    const summary = stackSummary([
      unit("a", {owner: "OT", kind: "army"}),
      unit("b", {owner: "GE", kind: "squadron", naval: true}),
      unit("c", {owner: "GE", kind: "army"}),
      unit("d", {owner: "GE", kind: "reserveArmy"}),
      unit("e", {owner: "GE", kind: "eliteCorps", steps: 1}),
    ], "berlin");
    expect(summary.map((entry) => `${entry.power}:${entry.kind}`)).toEqual([
      "GE:army",
      "GE:reserveArmy",
      "GE:eliteCorps",
      "GE:squadron",
      "OT:army",
    ]);
  });

  test("only units in the named space are counted", () => {
    const summary = stackSummary([
      unit("a", {space: "berlin"}),
      unit("b", {space: "vienna"}),
      unit("c", {space: null}),
    ], "berlin");
    expect(summary).toHaveLength(1);
    expect(summary[0].count).toBe(1);
  });

  test("UK British, Indian, CW and 1st armies stay separate groups", () => {
    const summary = stackSummary([
      unit("b1", {owner: "UK", flags: {}}),
      unit("b2", {owner: "UK", flags: {}}),
      unit("i1", {owner: "UK", flags: {indian: true}}),
      unit("c1", {owner: "UK", flags: {cw: true}}),
      unit("f1", {owner: "UK", flags: {firstArmy: true}}),
    ], "berlin");
    expect(summary.map((entry) => `${entry.variant}:${entry.count}`)).toEqual([
      "first:1", "british:2", "indian:1", "cw:1",
    ]);
  });

  test("Ottoman Turkish and Arab armies stay separate groups", () => {
    const summary = stackSummary([
      unit("t1", {owner: "OT", flags: {}}),
      unit("t2", {owner: "OT", flags: {}}),
      unit("a1", {owner: "OT", flags: {arab: true}}),
    ], "berlin");
    expect(summary.map((entry) => `${entry.ottoman}:${entry.count}`)).toEqual([
      "turkish:2", "arab:1",
    ]);
  });

  test("minor counters follow the seats, grouped by owner and strength", () => {
    const units = [
      unit("s1", {owner: "Serbia", kind: "minorArmy"}),
      unit("b2", {owner: "Bavaria", kind: "minorArmy"}),
      unit("b3", {owner: "Bavaria", kind: "minorArmy", steps: 1}),
      unit("b1", {owner: "Bavaria", kind: "minorArmy"}),
      unit("off", {owner: "Bavaria", kind: "minorArmy", space: null}),
      unit("g1", {owner: "GE"}),
    ];
    const entries = stackSummary(units, "berlin");
    expect(entries).toEqual([
      {power: "GE", kind: "army", count: 1, reduced: false},
      {power: "Bavaria", kind: "minorArmy", count: 2, reduced: false},
      {power: "Bavaria", kind: "minorArmy", count: 1, reduced: true},
      {power: "Serbia", kind: "minorArmy", count: 1, reduced: false},
    ]);
    expect(unitsOfEntry(units, "berlin", entries[1])).toEqual(["b1", "b2"]);
  });

  test("rebels and non-player majors are left to the space overlay", () => {
    expect(stackSummary([
      unit("a", {owner: "REBEL:bavaria"}),
      unit("b", {owner: "IT"}),
      unit("c", {owner: "GE"}),
      unit("d", {owner: "US"}),
    ], "berlin").map((entry) => entry.power)).toEqual(["GE"]);
  });

  test("one-step counters never print as reduced", () => {
    const summary = stackSummary([
      unit("a", {kind: "eliteCorps", steps: 1}),
      unit("b", {kind: "expeditionary", steps: 1}),
    ], "berlin");
    expect(summary.every((entry) => entry.reduced === false)).toBe(true);
  });

  test("token shapes follow the rulebook's counter family", () => {
    expect(tokenKindOf("army")).toBe("army");
    expect(tokenKindOf("reserveArmy")).toBe("army");
    expect(tokenKindOf("eliteCorps")).toBe("elite");
    expect(tokenKindOf("expeditionary")).toBe("ef");
    expect(tokenKindOf("squadron")).toBe("ship");
    expect(tokenKindOf("dreadnought")).toBe("ship");
  });

  test("a counter group resolves to exactly its units", () => {
    const units: Unit[] = [
      unit("a2", {kind: "army", owner: "GE", steps: 2}),
      unit("a1", {kind: "army", owner: "GE", steps: 2}),
      unit("a3", {kind: "army", owner: "GE", steps: 1}),
      unit("b1", {kind: "army", owner: "GE", steps: 2, space: "vienna"}),
      unit("c1", {kind: "army", owner: "FR", steps: 2}),
      unit("i1", {kind: "army", owner: "UK", steps: 2, flags: {indian: true}}),
      unit("u1", {kind: "army", owner: "UK", steps: 2, flags: {}}),
    ];
    const summary = stackSummary(units, "berlin");
    const full = summary.find((entry) => entry.power === "GE" && entry.kind === "army" && !entry.reduced);
    expect(full?.count).toBe(2);
    expect(unitsOfEntry(units, "berlin", full!)).toEqual(["a1", "a2"]);

    const reduced = summary.find((entry) => entry.power === "GE" && entry.reduced);
    expect(unitsOfEntry(units, "berlin", reduced!)).toEqual(["a3"]);

    const indian = summary.find((entry) => entry.variant === "indian");
    expect(unitsOfEntry(units, "berlin", indian!)).toEqual(["i1"]);
    const british = summary.find((entry) => entry.variant === "british");
    expect(unitsOfEntry(units, "berlin", british!)).toEqual(["u1"]);
  });

  test("a one-step group stays unreduced when resolved", () => {
    const units = [unit("e1", {kind: "eliteCorps", steps: 1})];
    const [entry] = stackSummary(units, "berlin");
    expect(entry.reduced).toBe(false);
    expect(unitsOfEntry(units, "berlin", entry)).toEqual(["e1"]);
  });
});
