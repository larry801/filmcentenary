/**
 * The "rules still in force" derivation: which `persistent` keys count, and where
 * the provenance comes from.  The three-way provenance is the point of the suite:
 * a key with no public play line must never be reported as set up by the scenario
 * unless the scenario's own definition says so.
 */
import {Ctx} from "boardgame.io";
import type {ImperialElegyState, LogEntry} from "../types";
import {setupImperialElegy} from "../engine/setup";
import {inForceEvents, provenanceLabel} from "./inForceEvents";

const testCtx = {
  random: {Die: () => 1, Number: () => 1, Shuffle: (a: unknown[]) => a},
  events: {setActivePlayers: () => {}, setPhase: () => {}, endGame: () => {}, endTurn: () => {}},
  turn: 1,
  phase: "prep",
} as unknown as Ctx;

const game = (scenario = "campaign"): ImperialElegyState =>
  setupImperialElegy(testCtx, {scenario});

const entry = (over: Partial<LogEntry>): LogEntry => ({
  id: 1, turn: 4, phase: "action", power: "GE", key: "cardPlayed",
  args: {card: "IE-A074", mode: "event"}, ...over,
});

const keys = (G: ImperialElegyState): string[] => inForceEvents(G, "zh_CN").map((event) => event.key);

test("a fresh campaign has no permanent event in force", () => {
  expect(keys(game())).toEqual([]);
});

test("1880 seats the Dual Monarchy, Meiji and the printed canal as scenario state", () => {
  const G = game("s1880");
  const events = inForceEvents(G, "zh_CN");
  expect(events.map((event) => event.key)).toEqual(expect.arrayContaining(["dualMonarchy", "meiji", "suezCanal"]));
  for (const key of ["dualMonarchy", "meiji", "suezCanal"]) {
    expect(events.find((event) => event.key === key)?.provenance).toBe("scenario");
  }
});

test("1880 does not pre-set the Berlin Conference: the card only sits on top of the deck", () => {
  const G = game("s1880");
  expect(G.persistent.berlinConference).toBeUndefined();
  expect(keys(G)).not.toContain("berlinConference");
});

test("a public event play names the turn and the power", () => {
  const G = game();
  G.persistent.berlinConference = true;
  G.log.push(entry({id: 99, turn: 4, power: "FR"}));
  const berlin = inForceEvents(G, "zh_CN").find((event) => event.key === "berlinConference");
  expect(berlin).toMatchObject({cardId: "IE-A074", provenance: "played", turn: 4, power: "FR"});
  expect(provenanceLabel(berlin!, "zh_CN")).toBe("第 4 回合由法国打出");
});

test("a CP play is not an event play", () => {
  const G = game();
  G.persistent.berlinConference = true;
  G.log.push(entry({id: 99, turn: 4, args: {card: "IE-A074", mode: "cp"}}));
  expect(inForceEvents(G, "zh_CN")[0]).toMatchObject({provenance: "active"});
});

test("a key with no play line is 'in force', not 'scenario' (9.1.4 discard triggers and tabletop edits)", () => {
  const G = game();
  G.persistent.machineGuns = true;
  const machineGuns = inForceEvents(G, "zh_CN")[0];
  expect(machineGuns.provenance).toBe("active");
  expect(provenanceLabel(machineGuns, "zh_CN")).toBe("已生效");
});

test("a GW play carries the GW turn", () => {
  const G = game();
  G.persistent.navalLimitRaised = "GE";
  G.log.push(entry({id: 99, key: "gwCardPlayed", gwTurn: 3, args: {card: "IE-A092", mode: "event"}}));
  const race = inForceEvents(G, "zh_CN").find((event) => event.key === "navalLimitRaised");
  expect(race).toMatchObject({provenance: "played", gwTurn: 3});
  expect(race!.effect).toContain("德国");
});

test("the ACW reads as independent once the CSA won, and names the colonial winner", () => {
  const G = game();
  G.persistent.acw = true;
  G.persistent.csaIndependent = true;
  G.persistent.csaColonialWinner = "UK";
  const acw = inForceEvents(G, "zh_CN").find((event) => event.key === "acw");
  expect(acw!.effect).toContain("南方邦联已独立");
  expect(acw!.effect).toContain("英国");
});

test("Suez names its blocker", () => {
  const G = game();
  G.persistent.suezCanal = true;
  G.persistent.suezBlockedBy = "RU";
  const suez = inForceEvents(G, "zh_CN").find((event) => event.key === "suezCanal");
  expect(suez!.effect).toContain("俄国");
});

test("the Dual Monarchy is live through either key", () => {
  const G = game();
  G.persistent.dualMonarchyPlayed = true;
  expect(keys(G)).toContain("dualMonarchy");
});

test("an old save without a persistent bag returns nothing instead of throwing", () => {
  const G = game();
  delete (G as {persistent?: unknown}).persistent;
  expect(inForceEvents(G, "en")).toEqual([]);
});
