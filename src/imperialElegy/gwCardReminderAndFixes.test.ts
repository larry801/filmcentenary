/**
 * GW-01 Minor Power Entry and GW-02 Major Power Entry printed-card fixes:
 * - GW-01 joins on a roll of 3+ (printed "On a roll ≥ 3"); 6.0 points to the card.
 * - Both cards are kept in front of the active player as a reminder and discarded
 *   at the end of that player's next turn, not discarded immediately into the
 *   GW discard that reshuffles at the very next planning step.
 */
import type {Ctx} from "boardgame.io";
import {setupImperialElegy} from "./engine/setup";
import {POWERS} from "./types";
import {playGwCardMove, resolvePending} from "./moves";
import {beginGwTurn, drawReplacementGwCard} from "./engine/greatWarFlow";
import {cardById} from "./engine/deck";
import {A01, A02} from "./testing/invariants/structural";

const seats = POWERS as unknown as string[];
const seatOf = (power: string): string => String(seats.indexOf(power));

const makeCtx = (seat = "0", dice: number[] = []): Ctx => {
  let index = 0;
  return {
    playerID: seat,
    random: {Die: () => dice[Math.min(index++, Math.max(0, dice.length - 1))] ?? 3},
    events: {
      setPhase: () => undefined,
      setActivePlayers: () => undefined,
      endGame: () => undefined,
      endTurn: () => undefined,
    },
    turn: 1,
    phase: "gwManeuver",
  } as unknown as Ctx;
};

const gwGame = () => {
  const G: any = setupImperialElegy(makeCtx());
  G.gw = {
    active: true,
    turn: 1,
    order: ["GE", "FR"],
    belligerents: ["GE", "FR"],
    neutrals: ["UK", "AU", "RU", "OT"],
    te: ["FR"],
    ta: ["GE"],
    usIn: false,
    italyIn: false,
    usStability: 3,
    usManpower: 3,
    usBudget: 4,
    italyStability: 3,
    italyManpower: 3,
    italyBudget: 2,
    trenches: {},
    lastColonialWar: null,
    victor: null,
    outbreakDone: true,
    nationalWillDone: true,
    bonusImpulses: [],
    discard: [],
    combatCardsInFront: [],
  } as any;
  G.powers.GE.alliance = "taCommitted";
  G.powers.FR.alliance = "teCommitted";
  G.powers.GE.gwBudget = 2;
  G.powers.FR.gwBudget = 2;
  G.phase = "gwManeuver";
  G.activePower = "GE";
  G.pending = null;
  G.battle = null;
  G.impulseCard = null;
  for (const p of POWERS) {
    G.powers[p].gwCard = null;
    G.powers[p].reminders = [];
  }
  return G;
};

describe("GW-01 / GW-02 reminder lifecycle", () => {
  test("GW-01 event stays in front of the player through their next turn, then rejoins the pool", () => {
    const G = gwGame();
    G.powers.GE.gwCard = "IE-GW-01";
    expect(playGwCardMove(G, makeCtx(seatOf("GE")), "event")).toBeUndefined();
    expect(resolvePending(G, makeCtx(seatOf("GE")), "join")).toBeUndefined();
    // A roll of exactly 3 enters per the printed "On a roll ≥ 3" face.
    expect(resolvePending(G, makeCtx(seatOf("GE"), [3]), "greece")).toBeUndefined();
    expect(G.pending?.kind).toBe("eventChoice");
    expect(resolvePending(G, makeCtx(seatOf("GE")), "ta")).toBeUndefined();
    expect(resolvePending(G, makeCtx(seatOf("GE")), "GE")).toBeUndefined();
    expect(G.pending).toBeNull();
    expect(G.spaces.greece.ally).toBe("GE");

    expect(G.powers.GE.reminders).toContain("IE-GW-01");
    expect(G.gw.discard).not.toContain("IE-GW-01");
    expect(G.discard).not.toContain("IE-GW-01");
    expect(G.gw.gwReminderDue["IE-GW-01"]).toBe(2);
    expect(A01.check(G)).toEqual([]);
    expect(A02.check(G)).toEqual([]);

    // Planning of GW turn 2 (the active player's next turn): still a reminder,
    // and nobody is dealt IE-GW-01 even though the GW discard reshuffles.
    G.gw.turn = 2;
    G.gw.discard = ["IE-GW-07"];
    expect(beginGwTurn(G, makeCtx(seatOf("GE"), [1])).ok).toBe(true);
    expect(G.powers.GE.reminders).toContain("IE-GW-01");
    for (const p of POWERS) expect(G.powers[p].gwCard).not.toBe("IE-GW-01");
    expect(A01.check(G)).toEqual([]);
    expect(A02.check(G)).toEqual([]);

    // Planning of GW turn 3: turn 2 has ended, so the reminder is released to the
    // GW discard and reshuffled into the pool rather than staying on display.
    G.gw.turn = 3;
    expect(beginGwTurn(G, makeCtx(seatOf("GE"), [1])).ok).toBe(true);
    expect(G.powers.GE.reminders).not.toContain("IE-GW-01");
    expect(G.gw.gwReminderDue["IE-GW-01"]).toBeUndefined();
    expect(A01.check(G)).toEqual([]);
    expect(A02.check(G)).toEqual([]);
  });

  test("GW-02 event is parked as a reminder and excluded from replacement draws while held", () => {
    const G = gwGame();
    G.powers.GE.gwCard = "IE-GW-02";
    expect(playGwCardMove(G, makeCtx(seatOf("GE")), "event")).toBeUndefined();
    expect(G.powers.GE.reminders).toContain("IE-GW-02");
    expect(G.gw.discard).not.toContain("IE-GW-02");
    expect(resolvePending(G, makeCtx(seatOf("GE")), "US")).toBeUndefined();
    expect(G.pending).toBeNull();
    // Even after its decision chain finishes, it is not discarded or removed.
    expect(G.powers.GE.reminders).toContain("IE-GW-02");
    expect(G.removed).not.toContain("IE-GW-02");

    // Pool has only IE-GW-03 and the held IE-GW-02 outside `removed`; drawReplacement
    // must never pick the reminder card sitting in front of GE.
    const allGw = ["IE-GW-01", "IE-GW-02", "IE-GW-03", "IE-GW-04", "IE-GW-05", "IE-GW-06", "IE-GW-07", "IE-GW-08", "IE-GW-09", "IE-GW-10"];
    G.removed = allGw.filter((id) => id !== "IE-GW-02" && id !== "IE-GW-03");
    for (let i = 0; i < 5; i += 1) {
      G.powers.GE.gwCard = null;
      drawReplacementGwCard(G, makeCtx(seatOf("GE"), [i % 2 + 1]), "GE");
      expect(G.powers.GE.gwCard).toBe("IE-GW-03");
    }
  });

  test("card face text matches the printed 3+ roll and reminder clause", () => {
    const gw1 = cardById("IE-GW-01");
    expect(gw1.text).toContain("On a roll of 3 or more");
    expect(gw1.text).not.toContain("5 or more");
    expect(gw1.clauses?.[0]?.text).toContain("On a roll of 3 or more");
    expect(gw1.textZh).toContain("3+");
  });

});
