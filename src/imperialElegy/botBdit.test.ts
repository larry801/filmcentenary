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
import {decision, option} from "./engine/pending";
import {placeDiplomacy, removeInfluence} from "./moves";
import {createWarState} from "./engine/limitedWar";
import {beginGwImpulse} from "./engine/gwImpulse";
import {performGwManeuver} from "./engine/greatWarFlow";
import {alliedBmpitDice, alliedBmpitTarget, bditRegion, botDecision, botPendingMove, botPreferredHomeCard, pinImpulseDice, priorityTwoModifier} from "./engine/bot";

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
    // B1: one priority-2 die per impulse; the row after AU's +1 DRM.
    pinImpulseDice(G, "AU", {priorityTwo: 2, bdit: 2});
    const decision = botDecision(G, makeCtx([2, 2], seat("AU")), "AU");
    expect(decision.move).toBe("pacify");
    expect(decision.args?.[0]).toBe("bosnia-herzegovina");
  });
});

describe("B1 priority-2 modifiers", () => {
  const bare = (power: Power): ImperialElegyState => {
    const G = fresh();
    quietImpulse(G, power);
    G.bots = [power];
    return G;
  };

  test("AU and a pre-unification GE roll +1", () => {
    expect(priorityTwoModifier(bare("AU"), "AU")).toBe(1);
    const ge = bare("GE");
    ge.powers.GE.unified = false;
    expect(priorityTwoModifier(ge, "GE")).toBe(1);
    ge.powers.GE.unified = true;
    expect(priorityTwoModifier(ge, "GE")).toBe(0);
  });

  test("the UK rolls -1, and FR only while it has nothing to pacify", () => {
    expect(priorityTwoModifier(bare("UK"), "UK")).toBe(-1);
    const fr = bare("FR");
    expect(priorityTwoModifier(fr, "FR")).toBe(-1);
    fr.spaces.algeria.control = "FR";
    fr.spaces.algeria.pacificationMarker = true;
    fr.spaces.algeria.pacification = 1;
    placeUnit(fr, "FR", "army", "algeria", 2);
    expect(priorityTwoModifier(fr, "FR")).toBe(0);
  });

  test("the modifier shifts the priority row while the BDIT die stays unmodified", () => {
    // AU's +1 turns a raw 3 into the 1-4 automatic-pacification band and a raw 4 out
    // of it; the BDIT die is passed through unmodified either way.
    const G = bare("AU");
    G.powers.AU.manpower = 0;
    G.cpRemaining = 2;
    G.spaces["bosnia-herzegovina"].control = "AU";
    G.spaces["bosnia-herzegovina"].pacificationMarker = true;
    G.spaces["bosnia-herzegovina"].pacification = 1;
    placeUnit(G, "AU", "army", "bosnia-herzegovina", 2);
    // The B1 die is held for the impulse, so each case pins its own face.
    pinImpulseDice(G, "AU", {priorityTwo: 3, bdit: 5});
    expect(botDecision(G, makeCtx([3, 5], seat("AU")), "AU").move).toBe("pacify");
    pinImpulseDice(G, "AU", {priorityTwo: 4, bdit: 5});
    expect(botDecision(G, makeCtx([4, 5], seat("AU")), "AU").move).not.toBe("pacify");
    expect(bditRegion("AU", 5, "main")).toBe("balkans");
  });
});

describe("B2 joining a war uses the top non-home card", () => {
  test("the accept option follows hand order, not the highest CP", () => {
    const G = fresh();
    G.phase = "wartime";
    G.activePower = "GE";
    G.pending = null;
    G.pendingStack = [];
    G.war = createWarState(G, "GE", "AU", "conquest", ["lombardy"], 2);
    G.war.status = "alliance";
    // Two legal join cards, the cheaper one first in the pile.
    const cheap = "IE-A076";
    const dear = "IE-A075";
    G.powers.FR.hand = [cheap, dear];
    const pending = decision(
      "warAllyConsent",
      "FR",
      "A player ally has called you to war",
      [
        option(`accept:${cheap}`, "join with the cheap card", {cardId: cheap}),
        option(`accept:${dear}`, "join with the dear card", {cardId: dear}),
        option("refuse", "refuse"),
      ],
    );
    G.pending = pending;
    expect(botPendingMove(G, "FR", makeCtx([5], seat("FR")))).toEqual({move: "resolvePending", args: [`accept:${cheap}`]});
  });
});

describe("B1 roll 2: place, then remove diplomacy", () => {
  test("with only this impulse's marker the bot removes that one", () => {
    const G = fresh();
    quietImpulse(G, "GE");
    G.powers.GE.manpower = 0;
    G.cpRemaining = 3;
    // Priority row 2 (raw 1 + GE's +1) with the BDIT die on the Low Countries.
    pinImpulseDice(G, "GE", {priorityTwo: 1, bdit: 5});
    const place = botDecision(G, makeCtx([1, 5], seat("GE")), "GE");
    expect(place).toEqual({move: "placeDiplomacy", args: ["netherlands"]});
    expect(placeDiplomacy(G, makeCtx([], seat("GE")), "netherlands")).toBeUndefined();
    const remove = botDecision(G, makeCtx([1, 5], seat("GE")), "GE");
    expect(remove).toEqual({move: "removeInfluence", args: ["netherlands"]});
    expect(removeInfluence(G, makeCtx([], seat("GE")), "netherlands")).toBeUndefined();
    expect(G.spaces.netherlands.diplomacy).toBeNull();
  });

  test("an older marker in the BDIT region is removed instead of the new placement", () => {
    const G = fresh();
    quietImpulse(G, "GE");
    G.powers.GE.manpower = 0;
    G.cpRemaining = 3;
    // An earlier planting of GE's own, on the same Low Countries region.  Allied
    // minors leave the roll-2 alliance step with nothing, so the row reaches its
    // placement and then its removal.
    G.spaces.belgium.diplomacy = "GE";
    G.spaces.belgium.ally = "UK";
    G.spaces.netherlands.ally = "UK";
    pinImpulseDice(G, "GE", {priorityTwo: 1, bdit: 5});
    const place = botDecision(G, makeCtx([1, 5], seat("GE")), "GE");
    expect(place).toEqual({move: "placeDiplomacy", args: ["netherlands"]});
    expect(placeDiplomacy(G, makeCtx([], seat("GE")), "netherlands")).toBeUndefined();
    // The printed row's removal follows the same BDIT region, so the two steps are
    // not each other's undo.
    const remove = botDecision(G, makeCtx([1, 5], seat("GE")), "GE");
    expect(remove).toEqual({move: "removeInfluence", args: ["belgium"]});
    expect(removeInfluence(G, makeCtx([], seat("GE")), "belgium")).toBeUndefined();
    expect(G.spaces.belgium.diplomacy).toBeNull();
    expect(G.spaces.netherlands.diplomacy).toBe("GE");
  });

  test("an older marker outside the region is still preferred over the new one", () => {
    const G = fresh();
    quietImpulse(G, "GE");
    G.powers.GE.manpower = 0;
    G.cpRemaining = 3;
    // GE's own marker in Germany, outside the Low Countries region the die names;
    // the German minor is allied, so no alliance target competes with the row.
    G.spaces.saxony.diplomacy = "GE";
    G.spaces.saxony.ally = "UK";
    G.spaces.netherlands.ally = "UK";
    G.spaces.belgium.ally = "UK";
    pinImpulseDice(G, "GE", {priorityTwo: 1, bdit: 5});
    expect(botDecision(G, makeCtx([1, 5], seat("GE")), "GE")).toEqual({move: "placeDiplomacy", args: ["netherlands"]});
    expect(placeDiplomacy(G, makeCtx([], seat("GE")), "netherlands")).toBeUndefined();
    // No older marker sits in the BDIT region, so the removal falls to the other
    // older marker rather than undoing the just-placed one.
    expect(botDecision(G, makeCtx([1, 5], seat("GE")), "GE")).toEqual({move: "removeInfluence", args: ["saxony"]});
  });
});

describe("B2 Bot Wars: never attack a side with ≥4 more army steps", () => {
  /** GE holding the maneuver impulse, with a legal attack from Champagne into Paris. */
  const warState = (): ImperialElegyState => {
    const G = fresh();
    quietImpulse(G, "GE");
    G.phase = "wartime";
    G.units = {};
    for (const state of Object.values(G.spaces)) state.units = [];
    G.war = createWarState(G, "GE", "FR", "conquest", ["alsace-lorraine"], 6);
    G.war.status = "maneuver";
    G.war.initiative = ["GE", "FR"];
    G.powers.GE.warBudget = 9;
    placeUnit(G, "GE", "army", "champagne", 2);
    return G;
  };

  test("an attack on a much stronger defender is refused", () => {
    const G = warState();
    for (let i = 0; i < 3; i += 1) placeUnit(G, "FR", "army", "paris", 2);
    G.cpRemaining = 9;
    const decision = botDecision(G, makeCtx([1], seat("GE")), "GE");
    expect(decision).not.toEqual({move: "landBattle", args: ["champagne", "paris"]});
  });

  test("an attack within three steps is still taken", () => {
    const G = warState();
    placeUnit(G, "FR", "army", "paris", 2);
    G.cpRemaining = 9;
    const decision = botDecision(G, makeCtx([1], seat("GE")), "GE");
    expect(decision).toEqual({move: "landBattle", args: ["champagne", "paris"]});
  });
});

describe("B2 strength guard never leaves a must-act impulse without a move", () => {
  /** GE alone in Alsace-Lorraine facing three French armies in Champagne. */
  const gwStuck = (budget: number): ImperialElegyState => {
    const G = setupImperialElegy(makeCtx(), {scenario: "gwTutorial"});
    G.phase = "gwManeuver";
    G.gw!.active = true;
    G.gw!.te = ["FR"];
    G.gw!.ta = ["GE"];
    G.gw!.belligerents = ["GE", "FR"];
    G.gw!.order = ["GE"];
    G.turnIndex = 0;
    G.activePower = "GE";
    beginGwImpulse(G, "GE");
    G.units = {};
    for (const state of Object.values(G.spaces)) state.units = [];
    placeUnit(G, "GE", "army", "alsace-lorraine", 2);
    for (let i = 0; i < 3; i += 1) placeUnit(G, "FR", "army", "champagne", 2);
    G.powers.GE.gwBudget = budget;
    return G;
  };

  test("a budget over 2 attacks anyway, because 27.1 forbids the pass", () => {
    const G = gwStuck(5);
    // Raw priority-2 roll 1 is the attack band.
    const decision = botDecision(G, makeCtx([1], seat("GE")), "GE");
    expect(decision).toEqual({move: "landBattle", args: ["alsace-lorraine", "champagne"]});
  });

  test("a budget of 2 may pass, so the guard is still honoured", () => {
    const G = gwStuck(2);
    expect(botDecision(G, makeCtx([1], seat("GE")), "GE")).toEqual({move: "gwPass"});
  });
});

describe("GW priority 2 attacks with the fleet too (19.0)", () => {
  /** GE in the GW with a fleet in the North Atlantic facing a French one in the Baltic. */
  const gwFleet = (): ImperialElegyState => {
    const G = setupImperialElegy(makeCtx(), {scenario: "gwTutorial"});
    G.phase = "gwManeuver";
    G.gw!.active = true;
    G.gw!.te = ["FR"];
    G.gw!.ta = ["GE"];
    G.gw!.belligerents = ["GE", "FR"];
    G.gw!.order = ["GE"];
    G.turnIndex = 0;
    G.activePower = "GE";
    beginGwImpulse(G, "GE");
    G.units = {};
    for (const state of Object.values(G.spaces)) state.units = [];
    // No land target anywhere: a box is never a land-battle origin (26.x), and the
    // two armies sit with their fleets.
    placeUnit(G, "GE", "army", "north-atlantic", 2);
    placeUnit(G, "GE", "squadron", "north-atlantic", 2);
    placeUnit(G, "FR", "squadron", "baltic-sea", 2);
    G.powers.GE.gwBudget = 5;
    return G;
  };

  test("roll 1-3 sails into the enemy box and the flow accepts it", () => {
    const G = gwFleet();
    // Raw priority-2 roll 1 is the attack band; the GW manoeuvrer charges one budget.
    const decision = botDecision(G, makeCtx([1], seat("GE")), "GE");
    expect(decision.move).toBe("navalMove");
    const [ids, to] = decision.args as [string[], string];
    expect(to).toBe("baltic-sea");
    expect(ids).toEqual([Object.values(G.units).find((unit) => unit.owner === "GE" && unit.naval)!.id]);
    const probe = JSON.parse(JSON.stringify(G)) as ImperialElegyState;
    expect(performGwManeuver(probe, makeCtx([1], seat("GE")), {
      kind: "naval", power: "GE", unitIds: ids, to,
    }).ok).toBe(true);
  });

  test("an attack on an enemy port commits at most four ships (5.5.4)", () => {
    const G = gwFleet();
    // Move the French ship from the Baltic box into its Brittany port, then grow the
    // GE North Atlantic stack to five ships: the port attack may only send four.
    const fr = Object.values(G.units).find((unit) => unit.owner === "FR")!;
    G.spaces[fr.space!].units = G.spaces[fr.space!].units.filter((id) => id !== fr.id);
    G.units = Object.fromEntries(Object.entries(G.units).filter(([id]) => id !== fr.id));
    G.spaces.brittany.control = "FR";
    placeUnit(G, "FR", "squadron", "brittany", 2);
    for (let i = 0; i < 4; i++) placeUnit(G, "GE", "squadron", "north-atlantic", 2);

    const decision = botDecision(G, makeCtx([1], seat("GE")), "GE");
    expect(decision.move).toBe("navalMove");
    const [ids, to] = decision.args as [string[], string];
    expect(to).toBe("brittany");
    expect(ids).toHaveLength(4);
    const probe = JSON.parse(JSON.stringify(G)) as ImperialElegyState;
    expect(performGwManeuver(probe, makeCtx([1], seat("GE")), {
      kind: "naval", power: "GE", unitIds: ids, to,
    }).ok).toBe(true);
  });
});

describe("B1 BMPIT: doubles influence Italy when the 22.2 grant is live", () => {
  /** Turn 2's fixed GE row is doubles (6,6), so the branch is reachable deterministically. */
  const doublesTurn = (): ImperialElegyState => {
    const G = fresh();
    quietImpulse(G, "GE");
    G.turn = 2;
    G.powers.GE.manpower = 0;
    G.cpRemaining = 2;
    // Spend this impulse's influence action so priority 2 has nothing left to name
    // and the excess-CP step (the BMPIT row) is reached.
    G.powers.GE.flags.alreadyInfluenced = true;
    // The 5-6 event row with an empty hand names no card, so Priority 2 falls
    // through to the excess-CP step (the BMPIT row) deterministically.
    pinImpulseDice(G, "GE", {priorityTwo: 5, bdit: 1});
    return G;
  };

  test("the fixed row is doubles", () => {
    const [col, row] = alliedBmpitDice(doublesTurn(), "GE");
    expect(col).toBe(row);
  });

  test("with the grant the bot spends the CP on Italy's column", () => {
    const G = doublesTurn();
    G.flags.italyUnificationMpitCp = 2;
    G.flags.italyUnificationMpitCpTurn = G.turn;
    G.flags.italyUnificationMpitCpPower = "GE";
    expect(botDecision(G, makeCtx([1], seat("GE")), "GE").move).toBe("placeItalyMpit");
  });

  test("without the grant the same row goes to the BMPIT as usual", () => {
    const G = doublesTurn();
    expect(botDecision(G, makeCtx([1], seat("GE")), "GE").move).toBe("placeMpit");
  });
});

describe("B2 per-power war aims", () => {
  /** GE holding Bismarck's entitlement on a quiet impulse. */
  const declaring = (): ImperialElegyState => {
    const G = fresh();
    quietImpulse(G, "GE");
    G.powers.GE.manpower = 0;
    G.cpRemaining = 0;
    G.wtt = 0;
    G.powers.GE.flags.warDeclarationCard = "IE-H-GE-1";
    return G;
  };

  test("GE declares a war of unification (Bismarck's printed aim)", () => {
    const G = declaring();
    const decision = botDecision(G, makeCtx([1], seat("GE")), "GE");
    expect(decision.move).toBe("declareWar");
    expect(decision.args?.[1]).toBe("unification");
  });

  test("without the card's entitlement there is no declaration to pick", () => {
    const G = declaring();
    delete G.powers.GE.flags.warDeclarationCard;
    expect(botDecision(G, makeCtx([1], seat("GE")), "GE").move).not.toBe("declareWar");
  });
});

describe("B1 Home Card Revealed", () => {
  const diplomatic = (power: Power): ImperialElegyState => {
    const G = fresh();
    quietImpulse(G, power);
    G.phase = "diplomacy";
    G.powers[power].flags.homeChosen = false;
    G.powers[power].selectedHomeCard = null;
    G.powers[power].hand = [];
    return G;
  };

  test("UK always piles Sun Never Sets", () => {
    const G = diplomatic("UK");
    expect(botPreferredHomeCard(G, "UK")).toBe("IE-H-UK-3");
  });

  test("OT piles Modernization under industry 3", () => {
    const G = diplomatic("OT");
    G.powers.OT.industry = 2;
    expect(botPreferredHomeCard(G, "OT")).toBe("IE-H-OT-11");
  });

  test("GE only names Bismarck when it may declare, else keeps the random pile", () => {
    const G = diplomatic("GE");
    G.powers.GE.manpower = 0;
    expect(botPreferredHomeCard(G, "GE")).toBe("IE-H-GE-1");
    G.powers.GE.reserves = [];
    G.powers.GE.manpower = 2;
    expect(botPreferredHomeCard(G, "GE")).toBeNull();
  });

  test("the decision carries the pick as the pile move's argument", () => {
    const G = diplomatic("UK");
    expect(botDecision(G, makeCtx([1], seat("UK")), "UK")).toEqual({move: "pileHomeCard", args: ["IE-H-UK-3"]});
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
    pinImpulseDice(G, "OT", {priorityTwo: 2, bdit: 2});
    const decision = botDecision(G, makeCtx([2, 2], seat("OT")), "OT");
    expect(decision).toEqual({move: "placeDiplomacy", args: ["egypt"]});
  });

  test("2 CP with its own marker in Egypt turns it into an alliance", () => {
    const G = otState(2);
    G.spaces.egypt.diplomacy = "OT";
    pinImpulseDice(G, "OT", {priorityTwo: 2, bdit: 2});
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
      // B1's modifier: a pre-unification GE rolls at +1, so the raw 1 is row 2.
      pinImpulseDice(G, "GE", {priorityTwo: 1, bdit: 5});
      return botDecision(G, makeCtx([pick], seat("GE")), "GE");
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
