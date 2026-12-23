/**
 * The printed Bot Player Aid charts B1/B2 are now in the repository
 * (`public/imperial-elegy/charts/bot-pac-1.png`, `bot-pac-2.png`).  These
 * regressions pin the chart details the engine previously simplified or read
 * from a different table: the BDIT layout, bot-only 2 CP minor alliances,
 * automatic bot pacification success, the priority-2 army sub-die, auto-industry
 * cards and rule 34.5's response/combat exclusion.
 */
import type {Ctx} from "boardgame.io";
import type {ImperialElegyState, Power, SpaceId} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {placeUnit} from "./engine/effects";
import {ACTION_CARDS} from "./constant/cards.data";
import {SPACES} from "./constant/spaces";
import {minorAllianceProblem} from "./engine/foreignAffairs";
import {bditRegion, botDecision, pinImpulseDice} from "./engine/bot";
import {industrialize, minorAlliance, pacify} from "./moves";

const makeCtx = (dice: number[] = [], playerID: string | null = "0"): Ctx => {
  let index = 0;
  return {
    playerID,
    random: {
      Die: (_sides: number) => dice[Math.min(index++, dice.length - 1)] ?? 1,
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

const actionImpulse = (G: ImperialElegyState, power: Power): void => {
  G.phase = "action";
  G.activePower = power;
  G.pending = null;
  G.pendingStack = [];
  G.cpRemaining = 0;
  G.wtt = 1;
  G.powers[power].hand = [];
  G.powers[power].selectedHomeCard = null;
  G.powers[power].flags.homeChosen = true;
};

const fresh = (): ImperialElegyState => setupImperialElegy(makeCtx());

describe("B2 Bot Diplomatic Interest Table (BDIT)", () => {
  test("every power column matches the printed Main Map and Submap ranges", () => {
    const main: Record<Power, string[]> = {
      GE: ["germany", "germany", "germany", "germany", "lowCountries", "lowCountries"],
      UK: ["lowCountries", "lowCountries", "lowCountries", "lowCountries", "lowCountries", "lowCountries"],
      FR: ["italy", "italy", "italy", "lowCountries", "lowCountries", "lowCountries"],
      AU: ["germany", "germany", "italy", "italy", "balkans", "balkans"],
      RU: ["balkans", "balkans", "balkans", "balkans", "balkans", "balkans"],
      OT: ["balkans", "balkans", "balkans", "balkans", "balkans", "balkans"],
    };
    const submap: Record<Power, (string | null)[]> = {
      GE: ["africa", "africa", "africa", "africa", "japanPacific", "japanPacific"],
      UK: ["africa", "africa", "africa", "greatGame", "greatGame", "japanPacific"],
      FR: ["africa", "africa", "africa", "africa", "japanPacific", "japanPacific"],
      AU: [null, null, null, null, null, null],
      RU: ["greatGame", "greatGame", "greatGame", "greatGame", "greatGame", "greatGame"],
      OT: ["africa", "africa", "africa", "greatGame", "greatGame", "greatGame"],
    };
    for (const power of POWERS) {
      expect([1, 2, 3, 4, 5, 6].map((die) => bditRegion(power, die, "main"))).toEqual(main[power]);
      expect([1, 2, 3, 4, 5, 6].map((die) => bditRegion(power, die, "submap"))).toEqual(submap[power]);
    }
  });
});

describe("B1 bot-only minor alliance cost", () => {
  const allianceState = (): {G: ImperialElegyState; space: SpaceId} => {
    const G = fresh();
    actionImpulse(G, "FR");
    for (const state of Object.values(G.spaces)) {
      state.pacificationMarker = false;
      state.pacification = 0;
    }
    const space = (Object.keys(SPACES) as SpaceId[]).find((id) => {
      const state = G.spaces[id];
      if (state === undefined || state.ally !== null) return false;
      if (minorAllianceProblem(G, "FR", id) !== "needs-diplomacy") return false;
      const previous = state.diplomacy;
      state.diplomacy = "FR";
      const legal = minorAllianceProblem(G, "FR", id) === null;
      state.diplomacy = previous;
      return legal;
    });
    expect(space).toBeDefined();
    G.spaces[space!].diplomacy = "FR";
    G.spaces[space!].ally = null;
    return {G, space: space!};
  };

  test("a bot seat can ally with 2 CP, and botDecision chooses it", () => {
    const {G, space} = allianceState();
    G.bots = ["FR"];
    G.cpRemaining = 2;
    // B1's modifier: a FR bot that is not pacifying a space rolls at -1, so the
    // buffered 3 is the alliance/diplomacy row 2.
    pinImpulseDice(G, "FR", {priorityTwo: 3, bdit: 1});
    const decision = botDecision(G, makeCtx([3, 1], seat("FR")), "FR");
    expect(decision).toEqual({move: "minorAlliance", args: [space]});
    expect(minorAlliance(G, makeCtx([], seat("FR")), space)).toBeUndefined();
    expect(G.cpRemaining).toBe(0);
    expect(G.spaces[space].ally).toBe("FR");
  });

  test("a human seat still pays the printed 3 CP", () => {
    const {G, space} = allianceState();
    G.cpRemaining = 2;
    expect(minorAlliance(G, makeCtx([], seat("FR")), space)).toBe("INVALID_MOVE");
    G.cpRemaining = 3;
    expect(minorAlliance(G, makeCtx([], seat("FR")), space)).toBeUndefined();
    expect(G.cpRemaining).toBe(0);
  });
});

describe("B1 bot automatic pacification", () => {
  const pacifyState = (isBot: boolean): {G: ImperialElegyState; space: SpaceId} => {
    const G = fresh();
    actionImpulse(G, "FR");
    const space: SpaceId = "algeria";
    G.units = {};
    for (const state of Object.values(G.spaces)) state.units = [];
    G.spaces[space].control = "FR";
    G.spaces[space].pacificationMarker = true;
    G.spaces[space].pacification = 1;
    placeUnit(G, "FR", "army", space, 2);
    G.powers.FR.flags.isBot = isBot;
    if (isBot) G.bots = ["FR"];
    return {G, space};
  };

  test("a bot's attempt at a marker with value ≥ 1 always succeeds, even on snake eyes", () => {
    const {G, space} = pacifyState(true);
    G.cpRemaining = 1;
    // Row 3 after FR's -1: raw 4 is the face to pin, and an empty manpower
    // limit leaves the army band with no build, so the chart's auto-pacification
    // is the next answer.
    G.powers.FR.manpower = 0;
    pinImpulseDice(G, "FR", {priorityTwo: 4, bdit: 1});
    const decision = botDecision(G, makeCtx([2, 1], seat("FR")), "FR");
    expect(decision).toEqual({move: "pacify", args: [space, true]});
    expect(pacify(G, makeCtx([1, 1], seat("FR")), space, true)).toBeUndefined();
    expect(G.spaces[space].pacificationMarker).toBe(false);
    expect(G.log.some((entry) => entry.key === "pacified" && entry.args?.space === space)).toBe(true);
    expect(G.pacificationReport?.automatic).toBe(true);
  });

  test("the convenience flag does not make a human's pacification automatic", () => {
    const {G, space} = pacifyState(false);
    G.cpRemaining = 1;
    expect(pacify(G, makeCtx([1, 1], seat("FR")), space, true)).toBeUndefined();
    expect(G.spaces[space].pacificationMarker).toBe(true);
    expect(G.log.some((entry) => entry.key === "pacificationFailed" && entry.args?.space === space)).toBe(true);
    expect(G.pacificationReport?.automatic).toBe(false);
  });
});

describe("B1 priority-2 army sub-die", () => {
  const noArmyState = (power: Power, cp = 2): ImperialElegyState => {
    const G = fresh();
    actionImpulse(G, power);
    // Clear setup pacification markers so the automatic priority-2 pacification
    // band does not pre-empt the army sub-roll under test.
    for (const state of Object.values(G.spaces)) {
      state.pacificationMarker = false;
      state.pacification = 0;
    }
    // A zero manpower limit makes standing/reserve builds impossible, so the
    // chart's post-build sub-roll is reached deterministically.
    G.powers[power].manpower = 0;
    G.cpRemaining = cp;
    return G;
  };

  // B1's modifier: a FR bot that is not pacifying a space rolls at -1, so a raw 4
  // is the 3-4 army row whose sub-die each case pins.
  test("sub-roll 1-3 builds a naval unit instead of a fort", () => {
    const G = noArmyState("FR");
    // Row 3 after FR's -1: pin raw 4; the second die is the army sub-roll.
    pinImpulseDice(G, "FR", {priorityTwo: 4, bdit: 1});
    const decision = botDecision(G, makeCtx([2], seat("FR")), "FR");
    expect(decision.move).toBe("constructFleet");
    expect(decision.args?.[1]).toBe("squadron");
  });

  test("sub-roll 4-5 builds a fort", () => {
    const G = noArmyState("FR");
    pinImpulseDice(G, "FR", {priorityTwo: 4, bdit: 1});
    const decision = botDecision(G, makeCtx([4], seat("FR")), "FR");
    expect(decision.move).toBe("buildFort");
  });

  test("sub-roll 6 builds an elite corps", () => {
    const G = noArmyState("FR");
    pinImpulseDice(G, "FR", {priorityTwo: 4, bdit: 1});
    const decision = botDecision(G, makeCtx([6], seat("FR")), "FR");
    expect(decision.move).toBe("recruit");
    expect(decision.args?.[1]).toBe("eliteCorps");
  });
});

describe("B1 auto-industry", () => {
  test("a bot with the auto-industry marker industrializes with a 1 or 2 CP card", () => {
    const G = fresh();
    actionImpulse(G, "FR");
    const cheap = ACTION_CARDS.find((card) =>
      card.kind === "action"
      && card.type !== "mandatory"
      && card.type !== "mandatoryResponse"
      && card.type !== "response"
      && card.type !== "combat"
      && card.botBox?.includes("FR") !== true
      && (card.cp === 1 || card.cp === 2))!;
    G.powers.FR.autoIndustry = true;
    G.powers.FR.industryCard = null;
    G.powers.FR.hand = [cheap.id];
    const decision = botDecision(G, makeCtx([1], seat("FR")), "FR");
    expect(decision).toEqual({move: "industrialize", args: [cheap.id]});
    expect(industrialize(G, makeCtx([], seat("FR")), cheap.id)).toBeUndefined();
    expect(G.powers.FR.industryCard).toBe(cheap.id);
  });
});

describe("34.5 response and combat cards for events", () => {
  test("a bot never plays a response card for its normal event", () => {
    const G = fresh();
    actionImpulse(G, "FR");
    G.powers.FR.hand = ["IE-A041"];
    G.cpRemaining = 1;
    const decision = botDecision(G, makeCtx([5, 1], seat("FR")), "FR");
    expect(decision).not.toEqual({move: "playCard", args: ["IE-A041", "event"]});
  });
});
