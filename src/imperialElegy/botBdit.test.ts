/**
 * Rule 34's BDIT decisions (B2 Bot Diplomatic Interest Table), beyond the table
 * lookup `botReferenceCharts.test.ts` pins: the pacification price the ticket's
 * roll 1–4 band has to afford (33.4 Continental Power / 33.1 Continental Focus),
 * the OT/Egypt footnote, 34.3's die between equally valid region targets, and the
 * BMPIT "single power, kept for the turn" rule.
 */
import type {Ctx} from "boardgame.io";
import type {ImperialElegyState, Power} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {placeUnit} from "./engine/effects";
import {SPACES} from "./constant/spaces";
import {alliedBmpitTarget, botDecision} from "./engine/bot";

const makeCtx = (dice: number[] = [], playerID: string | null = "0"): Ctx => {
  let index = 0;
  return {
    playerID,
    random: {
      Die: (_sides: number) => dice[Math.min(index++, dice.length - 1)] ?? 2,
      Shuffle: (items: unknown[]) => items,
    },
    events: {
      setPhase: () => undefined,
      setActivePlayers: () => undefined,
      endGame: () => undefined,
      endTurn: () => undefined,
    },
    turn: 1,
    phase: "action",
  } as unknown as Ctx;
};

const seat = (power: Power): string => String(POWERS.indexOf(power));

const fresh = (): ImperialElegyState => setupImperialElegy(makeCtx());

/** A quiet action impulse: no hand, no home card, no setup pacification markers. */
const quietImpulse = (G: ImperialElegyState, power: Power): void => {
  G.phase = "action";
  G.activePower = power;
  G.pending = null;
  G.pendingStack = [];
  G.cpRemaining = 0;
  G.wtt = 1;
  G.powers[power].hand = [];
  G.powers[power].selectedHomeCard = null;
  G.powers[power].flags.homeChosen = true;
  for (const state of Object.values(G.spaces)) {
    state.pacificationMarker = false;
    state.pacification = 0;
  }
};

describe("BDIT priority-2 pacification price", () => {
  const markerState = (power: Power, marks: number): ImperialElegyState => {
    const G = fresh();
    quietImpulse(G, power);
    G.powers[power].manpower = 0;
    // 33.4/33.1: AU and a pre-unification GE pay 2 CP, so a 1 CP treasury cannot
    // afford the chart's automatic pacification.
    G.spaces["bosnia-herzegovina"].control = power;
    G.spaces["bosnia-herzegovina"].pacificationMarker = true;
    G.spaces["bosnia-herzegovina"].pacification = 2;
    G.cpRemaining = marks;
    placeUnit(G, power, "army", "bosnia-herzegovina", 2);
    return G;
  };

  test("AU with 1 CP cannot pay for pacification and names no pacify", () => {
    const G = markerState("AU", 1);
    // Priority-2 roll 2: no pacify, so the alliance/diplomacy band answers instead.
    const decision = botDecision(G, makeCtx([2, 2], seat("AU")), "AU");
    expect(decision.move).not.toBe("pacify");
  });

  test("AU with 2 CP pacifies in the automatic band", () => {
    const G = markerState("AU", 2);
    const decision = botDecision(G, makeCtx([2, 2], seat("AU")), "AU");
    expect(decision.move).toBe("pacify");
    expect(decision.args?.[0]).toBe("bosnia-herzegovina");
  });
});

describe("B2 OT footnote: always diplomacy/ally Egypt", () => {
  const otState = (cp: number): ImperialElegyState => {
    const G = fresh();
    quietImpulse(G, "OT");
    G.powers.OT.manpower = 0;
    G.bots = ["OT"];
    G.cpRemaining = cp;
    return G;
  };

  test("a 1 CP priority-2 roll 2 places diplomacy in Egypt, not the Balkans", () => {
    const G = otState(1);
    const decision = botDecision(G, makeCtx([2, 2], seat("OT")), "OT");
    expect(decision).toEqual({move: "placeDiplomacy", args: ["egypt"]});
  });

  test("2 CP with its own marker in Egypt turns it into an alliance", () => {
    const G = otState(2);
    G.spaces.egypt.diplomacy = "OT";
    const decision = botDecision(G, makeCtx([2, 2], seat("OT")), "OT");
    expect(decision).toEqual({move: "minorAlliance", args: ["egypt"]});
  });
});

describe("34.3 rolls between equally valid BDIT targets", () => {
  test("GE on BDIT 5 (Low Countries) rolls between Belgium and the Netherlands", () => {
    const lowCountries = (pick: number): {move: string; args?: unknown[]} => {
      const G = fresh();
      quietImpulse(G, "GE");
      G.powers.GE.manpower = 0;
      // Setup starts with a UK marker in Belgium, which leaves the Netherlands as the
      // region's only legal target; clear it so both Low Countries are open.
      G.spaces.belgium.diplomacy = null;
      // 1 CP: the automatic band needs 2 for GE, so the diplomacy step is reached.
      G.cpRemaining = 1;
      return botDecision(G, makeCtx([2, 5, pick], seat("GE")), "GE");
    };
    expect(lowCountries(1)).toEqual({move: "placeDiplomacy", args: ["belgium"]});
    expect(lowCountries(2)).toEqual({move: "placeDiplomacy", args: ["netherlands"]});
    expect(SPACES.belgium.flashpoints).toContain("lowCountries");
    expect(SPACES.netherlands.flashpoints).toContain("lowCountries");
  });
});

describe("34.3 BMPIT: one power within an impulse", () => {
  test("the same turn and board give the same BMPIT target", () => {
    const G = fresh();
    const first = alliedBmpitTarget(G, "GE");
    // A CP placement grows the log; the target must not move with it.
    const later = {...G, log: [...G.log, {id: 999, turn: G.turn, phase: G.phase, key: "test"} as never]};
    expect(alliedBmpitTarget(later as ImperialElegyState, "GE")).toEqual(first);
    expect(POWERS).toContain(first.power);
    expect(["ta", "neutral", "te"]).toContain(first.track);
  });

  test("a later impulse rolls a new row", () => {
    const G = fresh();
    const seen = new Set<string>();
    for (let turn = 1; turn <= 12; turn += 1) {
      const target = alliedBmpitTarget({...G, turn} as ImperialElegyState, "GE");
      seen.add(`${target.power}:${target.track}`);
    }
    expect(seen.size).toBeGreaterThan(1);
  });
});
