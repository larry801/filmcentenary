/**
 * 13.7 Defender plays card: "the defender may play a card to add CP to their war
 * budget [14.3]", but "cannot play a mandatory event" to do so.  The defender's
 * 14.3 industry budget exists before this optional card, and the card's printed
 * CP is added to it.
 */
import type {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import type {ImperialElegyState, Power} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {createWarState, warBudgetFor} from "./engine/limitedWar";
import {ALL_CARDS} from "./engine/deck";
import {redactForView} from "./engine/privacy";
import {playWarBudgetCard} from "./moves";

const makeCtx = (playerID: string): Ctx => ({
  playerID,
  random: {Die: () => 3},
  events: {setPhase: () => undefined, setActivePlayers: () => undefined, endGame: () => undefined, endTurn: () => undefined},
  turn: 3,
  phase: "action",
} as unknown as Ctx);

const seat = (power: Power): string => String(POWERS.indexOf(power));

const begin = (): ImperialElegyState => {
  const G = setupImperialElegy(makeCtx(seat("GE")));
  G.phase = "action";
  G.activePower = "GE";
  G.war = createWarState(G, "GE", "FR", "conquest", [], 2);
  G.war.status = "warAim";
  return G;
};

const card = (type: string, cp = 2) => {
  const found = ALL_CARDS.find((c) => c.kind === "action" && c.type === type && c.cp === cp);
  if (!found) throw new Error(`no ${type} card`);
  return found.id;
};

describe("13.7 defender war budget card", () => {
  test("a defender starts with its 14.3 industry budget before playing a card", () => {
    const G = begin();
    // 14.3: an unfunded defender still holds its industry (plus a characteristic bonus).
    expect(G.war!.budgets.FR).toBe(warBudgetFor(G, "FR", 0));
    expect(G.war!.budgets.FR).toBeGreaterThan(0);
  });

  test("a defending power adds the card's printed CP to its budget", () => {
    const G = begin();
    const id = card("event", 2);
    G.powers.FR.hand = [id];
    const before = G.war!.budgets.FR ?? 0;
    expect(before).toBe(warBudgetFor(G, "FR", 0));

    expect(playWarBudgetCard(G, makeCtx(seat("FR")), id)).toBeUndefined();
    expect(G.war!.budgets.FR).toBe(before + 2);
    expect(G.powers.FR.hand).not.toContain(id);
    expect(G.discard).toContain(id);
    expect(G.log.some((entry) => entry.key === "warBudgetCard" && entry.args?.card === id)).toBe(true);
    // The card is played to the table: one line names it, and the discard does
    // not also announce it.
    expect(G.log.filter((entry) => entry.args?.card === id)).toHaveLength(1);

    // One card per defending power.
    expect(playWarBudgetCard(G, makeCtx(seat("FR")), id)).toBe(INVALID_MOVE);
  });

  test("the attacker cannot use the defender's allowance", () => {
    const G = begin();
    const id = card("event", 1);
    G.powers.GE.hand = [id];
    expect(playWarBudgetCard(G, makeCtx(seat("GE")), id)).toBe(INVALID_MOVE);
  });

  test("a mandatory event cannot fund the budget", () => {
    const G = begin();
    const mandatory = ALL_CARDS.find((c) => c.kind === "action" && c.type === "mandatory")!;
    G.powers.FR.hand = [mandatory.id];
    expect(playWarBudgetCard(G, makeCtx(seat("FR")), mandatory.id)).toBe(INVALID_MOVE);
  });

  test("the played card is named in every seat's and the spectator's log", () => {
    const G = begin();
    const id = card("event", 2);
    G.powers.FR.hand = [id];
    expect(playWarBudgetCard(G, makeCtx(seat("FR")), id)).toBeUndefined();
    const line = G.log.find((entry) => entry.key === "warBudgetCard")!;
    // The card funds a public budget, so 13.7 is not a hidden hand operation.
    for (const viewer of ["0", "1", "5", null]) {
      const view = redactForView(G, viewer);
      expect(view.log.find((entry) => entry.id === line.id)!.args?.card).toBe(id);
    }
  });
});
