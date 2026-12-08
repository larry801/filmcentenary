/**
 * The hover card's unit grouping.
 *
 * Reported as "地块tooltip 内容太少 只显示有几个单位": the card now lists every
 * counter group, so these tests pin what "every" means — minor powers and
 * rebels included, stale ids skipped, and the reduced rule shared with the
 * map's own tokens.
 */
import {spaceFacts, spaceUnitGroups} from "./spaceFacts";
import {stackSummary} from "./stackSummary";
import {createSpaceStates} from "../constant/spaces";
import type {ImperialElegyState, SpaceId, Unit} from "../types";

const unit = (id: string, over: Partial<Unit>): Unit => ({
  id,
  kind: "army",
  owner: "GE",
  steps: 2,
  space: "berlin",
  ...over,
});

/** A state with only `units` and the printed spaces: the card reads nothing else. */
const state = (units: Unit[], place: {berlin?: string[]; paris?: string[]} = {}): ImperialElegyState => {
  const spaces = createSpaceStates();
  spaces.berlin.units = place.berlin ?? units.filter((u) => u.space === "berlin").map((u) => u.id);
  spaces.paris.units = place.paris ?? units.filter((u) => u.space === "paris").map((u) => u.id);
  return {
    spaces,
    units: Object.fromEntries(units.map((u) => [u.id, u])),
  } as unknown as ImperialElegyState;
};

describe("spaceUnitGroups", () => {
  test("groups identical counters and keeps distinct ones apart", () => {
    const groups = spaceUnitGroups(state([
      unit("a1", {owner: "GE", kind: "army", steps: 2}),
      unit("a2", {owner: "GE", kind: "army", steps: 2}),
      unit("a3", {owner: "GE", kind: "army", steps: 1}),
      unit("b1", {owner: "GE", kind: "eliteCorps", steps: 1}),
      unit("c1", {owner: "FR", kind: "army"}),
    ]), "berlin");
    expect(groups).toEqual([
      {power: "GE", kind: "army", count: 2, reduced: false},
      {power: "GE", kind: "army", count: 1, reduced: true},
      {power: "GE", kind: "eliteCorps", count: 1, reduced: false},
      {power: "FR", kind: "army", count: 1, reduced: false},
    ]);
  });

  test("lists the counters the map's tokens leave out", () => {
    // `stackSummary` keeps the six majors only; the card reports what is on the
    // board, so a minor's army and a rebel are listed too.
    const units = [
      unit("m1", {owner: "Serbia"}),
      unit("r1", {owner: "REBEL:Bulgaria"}),
      unit("g1", {owner: "GE"}),
    ];
    const groups = spaceUnitGroups(state(units), "berlin");
    expect(groups.map((g) => `${g.power}:${g.kind}:${g.count}`)).toEqual([
      "GE:army:1",
      "REBEL:Bulgaria:army:1",
      "Serbia:army:1",
    ]);
  });

  test("majors come first in seat order, then everyone else alphabetically", () => {
    const groups = spaceUnitGroups(state([
      unit("a", {owner: "OT"}),
      unit("b", {owner: "GE"}),
      unit("c", {owner: "Zulu"}),
      unit("d", {owner: "Albania"}),
      unit("e", {owner: "UK"}),
    ]), "berlin");
    expect(groups.map((g) => g.power)).toEqual(["GE", "UK", "OT", "Albania", "Zulu"]);
  });

  test("orders by the printed counter family, full before reduced", () => {
    const groups = spaceUnitGroups(state([
      unit("a", {owner: "GE", kind: "squadron", naval: true}),
      unit("b", {owner: "GE", kind: "army", steps: 1}),
      unit("c", {owner: "GE", kind: "army", steps: 2}),
      unit("d", {owner: "GE", kind: "reserveArmy"}),
    ]), "berlin");
    expect(groups.map((g) => `${g.kind}:${g.reduced}`)).toEqual([
      "army:false", "army:true", "reserveArmy:false", "squadron:false",
    ]);
  });

  test("an EC with one step is full, not reduced", () => {
    // Same rule as `stackSummary`: elite corps and expeditionary forces have a
    // single step, so one remaining step is their full strength.
    const groups = spaceUnitGroups(state([
      unit("a", {kind: "eliteCorps", steps: 1}),
      unit("b", {kind: "expeditionary", steps: 1}),
      unit("c", {kind: "army", steps: 1}),
    ]), "berlin");
    const reduced = Object.fromEntries(groups.map((g) => [g.kind, g.reduced]));
    expect(reduced).toEqual({army: true, eliteCorps: false, expeditionary: false});
  });

  test("skips an id with no counter and a counter listed in two spaces", () => {
    const units = [unit("here", {space: "berlin"}), unit("there", {space: "paris"})];
    const groups = spaceUnitGroups(
      state(units, {berlin: ["here", "ghost", "there"], paris: ["there"]}),
      "berlin",
    );
    expect(groups.map((g) => g.count)).toEqual([1]);
    expect(spaceFacts(state(units, {berlin: ["here", "ghost", "there"]}), "berlin").total).toBe(1);
  });

  test("an empty or unknown space has no units", () => {
    const G = state([]);
    expect(spaceUnitGroups(G, "berlin")).toEqual([]);
    expect(spaceUnitGroups(G, "nowhere" as SpaceId)).toEqual([]);
    expect(spaceFacts(G, "berlin")).toEqual({total: 0, groups: [], majorGroups: []});
  });
});

describe("spaceFacts", () => {
  test("total counts every owner, majorGroups only the majors", () => {
    const facts = spaceFacts(state([
      unit("a", {owner: "GE"}),
      unit("b", {owner: "GE"}),
      unit("c", {owner: "Serbia"}),
    ]), "berlin");
    expect(facts.total).toBe(3);
    expect(facts.majorGroups).toEqual([{power: "GE", kind: "army", count: 2, reduced: false}]);
  });

  test("majorGroups is exactly stackSummary, so the card and the tokens agree", () => {
    const units = [
      unit("a", {owner: "RU", kind: "army", steps: 1}),
      unit("b", {owner: "RU", kind: "army", steps: 2}),
      unit("c", {owner: "OT", kind: "squadron", naval: true}),
      unit("d", {owner: "Japan"}),
    ];
    const facts = spaceFacts(state(units), "berlin");
    expect(facts.majorGroups).toEqual(stackSummary(units, "berlin"));
  });
});
