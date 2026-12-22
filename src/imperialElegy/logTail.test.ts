/**
 * A view carries only the newest `LOG_TAIL` entries so a long game's state
 * broadcast stops growing with its history; the server keeps the whole log.
 * These checks pin the two properties that matter: the tail is the newest
 * entries and reports the full count, and truncation never changes what an
 * entry says (redaction runs over the whole source log first).
 */
import {redactForView, redactForViewUnstabilized, redactFullLog, LOG_TAIL, HIDDEN_CARD} from "./engine/privacy";
import {setupImperialElegy} from "./engine/setup";
import {ImperialElegyState, LogEntry} from "./types";

const ctx = {
  random: {Die: () => 1, Number: () => 1, Shuffle: (a: unknown[]) => a},
  events: {setActivePlayers: () => {}, setPhase: () => {}, endGame: () => {}, endTurn: () => {}},
  turn: 1,
  phase: "prep",
  playerID: "0",
  numPlayers: 6,
} as any;

const game = (): ImperialElegyState => setupImperialElegy(ctx);

let nextId = 9000;
const entry = (overrides: Partial<LogEntry> = {}): LogEntry => ({
  id: nextId++,
  turn: 3,
  phase: "action",
  power: "GE",
  key: "note",
  args: {text: "x"},
  ...overrides,
});

const fill = (G: ImperialElegyState, count: number) => {
  for (let i = 0; i < count; i += 1) G.log.push(entry({args: {i}}));
};

test("a short log travels whole, with its count", () => {
  const G = game();
  fill(G, 12);
  const view = redactForView(G, "0", ctx);
  expect(view.log).toHaveLength(G.log.length);
  expect(view.logCount).toBe(G.log.length);
  expect(view.logOffset).toBe(0);
});

test("a long log travels only its newest entries and reports the total", () => {
  const G = game();
  fill(G, LOG_TAIL + 140);
  const view = redactForViewUnstabilized(G, "0", ctx);
  expect(view.log).toHaveLength(LOG_TAIL);
  expect(view.logCount).toBe(G.log.length);
  expect(view.logOffset).toBe(G.log.length - LOG_TAIL);
  // The tail is the newest slice, ids in order, not a random window.
  expect(view.log[0]).toEqual(G.log[G.log.length - LOG_TAIL]);
  expect(view.log[view.log.length - 1]).toEqual(G.log[G.log.length - 1]);
});

test("truncation does not change privacy: a private card saved before the window stays masked", () => {
  const G = game();
  // A private entry early in the game, outside the newest LOG_TAIL entries.
  const earlyId = 9001;
  G.log.push(entry({id: earlyId, turn: 2, power: "GE", key: "cardSaved", args: {card: "IE-A041"}}));
  fill(G, LOG_TAIL + 60);
  const view = redactForViewUnstabilized(G, "1", ctx);
  expect(view.log.some((logEntry) => logEntry.id === earlyId)).toBe(false);
  // The full-log fetch keeps the same masking the whole view would have had.
  const fullForOpponent = redactFullLog(G, "1", ctx);
  expect(fullForOpponent.find((logEntry) => logEntry.id === earlyId)!.args?.card).toBe(HIDDEN_CARD);
  const fullForOwner = redactFullLog(G, "0", ctx);
  expect(fullForOwner.find((logEntry) => logEntry.id === earlyId)!.args?.card).toBe("IE-A041");
});

test("the full-log fetch returns every entry, redacted the same way as the view", () => {
  const G = game();
  fill(G, LOG_TAIL + 25);
  const full = redactFullLog(G, "0", ctx);
  expect(full).toHaveLength(G.log.length);
  const view = redactForViewUnstabilized(G, "0", ctx);
  const tailOfFull = full.slice(-LOG_TAIL);
  expect(tailOfFull).toEqual(view.log);
});

test("the spectator fetch redacts too", () => {
  const G = game();
  G.log.push(entry({power: "FR", key: "cardSaved", args: {card: "IE-A054"}}));
  fill(G, LOG_TAIL + 5);
  const full = redactFullLog(G, null, ctx);
  expect(full.find((entry) => entry.key === "cardSaved")!.args?.card).toBe(HIDDEN_CARD);
});

test("once the match is over every viewer gets the whole log unmasked", () => {
  const G = game();
  const earlyId = 9001;
  G.log.push(entry({id: earlyId, turn: 2, power: "GE", key: "cardSaved", args: {card: "IE-A041"}}));
  fill(G, LOG_TAIL + 60);
  G.result = {winners: ["GE"], reason: "test"} as ImperialElegyState["result"];
  const view = redactForViewUnstabilized(G, "1", ctx);
  expect(view.log).toHaveLength(G.log.length);
  expect(view.logCount).toBe(G.log.length);
  expect(view.logOffset).toBe(0);
  expect(view.log.find((logEntry) => logEntry.id === earlyId)!.args?.card).toBe("IE-A041");
  expect(redactFullLog(G, null, ctx).find((logEntry) => logEntry.id === earlyId)!.args?.card).toBe("IE-A041");
  // The source state is a separate graph; the open log never aliases it.
  expect(view.log).not.toBe(G.log);
});

test("an unsettled result keeps the running redaction and tail", () => {
  const G = game();
  const earlyId = 9001;
  G.log.push(entry({id: earlyId, turn: 2, power: "GE", key: "cardSaved", args: {card: "IE-A041"}}));
  fill(G, LOG_TAIL + 10);
  G.result = {winners: ["GE"], reason: "test"} as ImperialElegyState["result"];
  G.settlementReviews = [{id: "review"}] as ImperialElegyState["settlementReviews"];
  const view = redactForViewUnstabilized(G, "1", ctx);
  expect(view.log).toHaveLength(LOG_TAIL);
  expect(view.logOffset).toBe(G.log.length - LOG_TAIL);
  const full = redactFullLog(G, "1", ctx);
  expect(full.find((logEntry) => logEntry.id === earlyId)!.args?.card).toBe(HIDDEN_CARD);
});
