/**
 * Home-card bot branches shared by the printed Rule 34 PAC and Victoria v2:
 * UK Balance of Power, GE Bismarck/German General Staff fallback, FR Aux Armes /
 * City of Light DRM, AU Habsburg unification war and target choice, RU God Save
 * fallback, Sun Never Sets CP priorities, and God Save build grants.
 */
import type {Ctx} from "boardgame.io";
import type {ImperialElegyState, Power} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {ALL_CARDS, cardById} from "./engine/deck";
import {SPACES} from "./constant/spaces";
import {placeUnit} from "./engine/effects";
import {freeGrantCp} from "./engine/rules";
import {botDecision, botPendingMove} from "./engine/bot";
import {
  cityOfLightDrmChoice,
  geBismarckCanDeclare,
  homeCardPendingMove,
  homeGrantMove,
  ukBalanceOfPowerDie,
  ukBalanceOfPowerMove,
  ukBalanceOfPowerOwed,
} from "./engine/botHomeCards";
import {victoriaPendingMove} from "./engine/botVictoria";
import {botOwedNow} from "./engine/botSeat";
import {botSeatToAct} from "../game/ieBotDriver";
import {option} from "./engine/pending";
import {
  buildEf,
  declareWar,
  playBalanceOfPower,
  playCard,
  recruit,
  resolvePending,
} from "./moves";

const makeCtx = (dice: number[] = [], playerID: string | null = "0"): Ctx => {
  let index = 0;
  return {
    playerID,
    random: {
      Die: (sides: number) => dice[Math.min(index++, dice.length - 1)] ?? 3,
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

const fresh = (profile: "rule34" | "victoria" = "rule34"): ImperialElegyState =>
  setupImperialElegy(makeCtx(), {
    bots: [...POWERS],
    ...(profile === "victoria" ? {botProfile: "victoria" as const} : {}),
  });

const actionImpulse = (G: ImperialElegyState, power: Power): void => {
  G.phase = "action";
  G.activePower = power;
  G.pending = null;
  G.pendingStack = [];
  G.cpRemaining = 0;
  G.impulseCardCp = null;
  G.war = null;
  G.powers[power].hand = [];
  G.powers[power].selectedHomeCard = null;
  G.powers[power].flags.homeChosen = true;
  G.powers[power].flags.homeCardRevealedTurn = G.turn;
  delete G.powers[power].flags.homeCardPlayedTurn;
  delete G.powers[power].flags.homeCardPlayedId;
  delete G.powers[power].flags.actionCpSpentThisImpulse;
};

const clearUnits = (G: ImperialElegyState): void => {
  G.units = {};
  for (const state of Object.values(G.spaces)) state.units = [];
};

const beginWar = (G: ImperialElegyState): void => {
  actionImpulse(G, "GE");
  G.wtt = 0;
  G.cpRemaining = 2;
  G.impulseCardCp = 2;
  expect(declareWar(G, makeCtx([], seat("GE")), "FR", "conquest", ["alsace-lorraine"], 2)).toBeUndefined();
  expect(G.war).not.toBeNull();
};

describe("UK Balance of Power", () => {
  const findSeed = (G: ImperialElegyState, low: boolean): number => {
    for (let seed = 1; seed < 500; seed += 1) {
      G.seed = seed;
      const die = ukBalanceOfPowerDie(G);
      if (low ? die <= 2 : die > 2) return seed;
    }
    throw new Error("no seed");
  };

  test("die 1-2 plays Balance of Power from the pool while Sun Never Sets is unplayed in hand", () => {
    const G = fresh();
    beginWar(G);
    G.powers.UK.hand = ["IE-H-UK-3"];
    G.powers.UK.selectedHomeCard = "IE-H-UK-3";
    G.powers.UK.homeCards = ["IE-H-UK-3", "IE-H-UK-4"];
    delete G.powers.UK.flags.homeCardPlayedTurn;
    findSeed(G, true);
    expect(ukBalanceOfPowerOwed(G, "UK")).toBe(true);
    expect(botDecision(G, makeCtx([], seat("UK")), "UK")).toEqual({move: "playBalanceOfPower"});

    const stability = G.powers.UK.stability;
    expect(playBalanceOfPower(G, makeCtx([], seat("UK")))).toBeUndefined();
    expect(G.pending?.kind).toBe("balanceOfPower");
    expect(G.pending?.power).toBe("FR");
    expect(G.powers.UK.stability).toBe(stability + 1);
    expect(G.powers.UK.hand).not.toContain("IE-H-UK-3");
    expect(G.powers.UK.selectedHomeCard).toBeNull();
    expect(G.powers.UK.flags.homeCardPlayedId).toBe("IE-H-UK-4");
  });

  test("die 3-6 leaves the declaration window alone", () => {
    const G = fresh();
    beginWar(G);
    G.powers.UK.hand = ["IE-H-UK-3"];
    G.powers.UK.selectedHomeCard = "IE-H-UK-3";
    G.powers.UK.homeCards = ["IE-H-UK-3", "IE-H-UK-4"];
    delete G.powers.UK.flags.homeCardPlayedTurn;
    findSeed(G, false);
    expect(ukBalanceOfPowerOwed(G, "UK")).toBe(false);
    expect(ukBalanceOfPowerMove(G, "UK")).toBeNull();
    expect(botDecision(G, makeCtx([], seat("UK")), "UK").move).not.toBe("playBalanceOfPower");
  });

  test("drivers schedule the UK seat in the declaration window", () => {
    const G = fresh();
    beginWar(G);
    G.powers.UK.hand = ["IE-H-UK-3"];
    G.powers.UK.selectedHomeCard = "IE-H-UK-3";
    G.powers.UK.homeCards = ["IE-H-UK-3", "IE-H-UK-4"];
    delete G.powers.UK.flags.homeCardPlayedTurn;
    findSeed(G, true);
    expect(botOwedNow(G, "UK")).toEqual({owed: true, reason: "balanceOfPower"});
    expect(botOwedNow(G, "FR").owed).toBe(false);
    expect(botSeatToAct(G, makeCtx([], "0"))).toBe("UK");
  });

  test("the original defending Victoria bot always accepts; Rule 34 keeps its 3+ roll", () => {
    const G = fresh("victoria");
    G.pending = {
      id: "p1",
      kind: "balanceOfPower",
      power: "FR",
      prompt: "",
      context: {defender: "FR"},
      options: [option("accept", "accept"), option("decline", "decline")],
    } as never;
    expect(victoriaPendingMove(G, "FR", makeCtx([1]))).toEqual({move: "resolvePending", args: ["accept"]});

    const R = fresh();
    R.pending = G.pending;
    expect(botPendingMove(R, "FR", makeCtx([2]))).toEqual({move: "resolvePending", args: ["decline"]});
    expect(botPendingMove(R, "FR", makeCtx([3]))).toEqual({move: "resolvePending", args: ["accept"]});
  });
});

describe("GE Bismarck / German General Staff fallback", () => {
  test("when Bismarck cannot declare and GE is on its last card, play GGS from the pool", () => {
    const G = fresh();
    actionImpulse(G, "GE");
    G.powers.GE.hand = ["IE-H-GE-1"];
    G.powers.GE.selectedHomeCard = "IE-H-GE-1";
    G.powers.GE.homeCards = ["IE-H-GE-1", "IE-H-GE-2"];
    G.powers.GE.reserves = [];
    expect(geBismarckCanDeclare(G, "rule34")).toBe(false);
    const move = botDecision(G, makeCtx([], seat("GE")), "GE");
    expect(move.move).toBe("playCard");
    expect(move.args?.[0]).toBe("IE-H-GE-2");
  });

  test("otherwise play the next GE card and leave Bismarck on top of the pile", () => {
    const G = fresh();
    actionImpulse(G, "GE");
    G.powers.GE.hand = ["IE-H-GE-1", "IE-A022"];
    G.powers.GE.selectedHomeCard = "IE-H-GE-1";
    G.powers.GE.homeCards = ["IE-H-GE-1", "IE-H-GE-2"];
    G.powers.GE.reserves = [];
    const move = botDecision(G, makeCtx([], seat("GE")), "GE");
    expect(move.move).toBe("playCard");
    expect(move.args?.[0]).toBe("IE-A022");
    expect(G.powers.GE.hand[0]).toBe("IE-H-GE-1");
  });

  test("GGS picks EC with at least two available ECs, else the highest-CP response/combat card", () => {
    const G = fresh("victoria");
    const response = ALL_CARDS.find((card) => card.type === "response" && card.cp >= 1)!;
    const combat = ALL_CARDS.find((card) => card.type === "combat" && card.cp >= 1)!;
    G.discard = [response.id, combat.id];
    const mode = (special: string, stage: string, options: string[]): void => {
      G.pending = {
        id: "p1", kind: "eventChoice", power: "GE", prompt: "",
        context: {special, stage},
        options: options.map((id) => option(id, id)),
      } as never;
    };
    mode("germanGeneralStaff", "mode", ["card", "ec"]);
    expect(victoriaPendingMove(G, "GE", makeCtx())).toEqual({move: "resolvePending", args: ["ec"]});

    // Remove all but one available EC counter; the printed first option now wins.
    const remaining = 4; // GE printed EC pool; place enough fake ECs to leave one free.
    for (let i = 0; i < remaining - 1; i += 1) {
      G.units[`fake-ec-${i}`] = {
        id: `fake-ec-${i}`, owner: "GE", kind: "eliteCorps", steps: 1, space: "berlin", naval: false,
      } as never;
    }
    const choice = homeCardPendingMove(G, "GE", makeCtx(), "victoria");
    expect(choice).toEqual({move: "resolvePending", args: ["card"]});
    mode("germanGeneralStaff", "card", [response.id, combat.id]);
    const picked = victoriaPendingMove(G, "GE", makeCtx());
    expect(picked?.move).toBe("resolvePending");
    const pickedId = String(picked?.args?.[0]);
    expect(cardById(pickedId).type).toMatch(/response|combat/);
    expect(cardById(pickedId).cp).toBe(Math.max(response.cp, combat.cp));
  });

  test("GGS uses its CP for a German unification war when able", () => {
    const G = fresh();
    actionImpulse(G, "GE");
    G.powers.GE.hand = ["IE-H-GE-2"];
    G.powers.GE.selectedHomeCard = "IE-H-GE-2";
    G.powers.GE.homeCards = ["IE-H-GE-1", "IE-H-GE-2"];
    G.powers.GE.manpower = 0;
    G.powers.GE.reserves = ["r1"];
    clearUnits(G);
    for (const def of Object.values(SPACES)) {
      if (!def.minorHome) continue;
      if (!(def.flashpoints?.includes("germany") || def.nationalities?.includes("Germans"))) continue;
      G.spaces[def.id].control = "FR";
      G.spaces[def.id].ally = null;
    }
    const first = botDecision(G, makeCtx([], seat("GE")), "GE");
    expect(first).toEqual({move: "playCard", args: ["IE-H-GE-2", "cp"]});
    expect(playCard(G, makeCtx([], seat("GE")), "IE-H-GE-2", "cp")).toBeUndefined();
    const declaration = botDecision(G, makeCtx([], seat("GE")), "GE");
    expect(declaration.move).toBe("declareWar");
    expect(declaration.args?.[1]).toBe("unification");
    expect(declareWar(G, makeCtx([], seat("GE")), ...(declaration.args as [any, any, any, any]))).toBeUndefined();
    expect(G.war?.attacker).toBe("GE");
    expect(G.war?.warAim).toBe("unification");
    expect(G.cpRemaining).toBe(0);
  });
});

describe("FR Aux Armes and City of Light", () => {
  test("City of Light DRM follows the printed guarantee and reachability bounds", () => {
    const cases: Array<[number, number, number, string]> = [
      // turn, points, cpRemaining, expected
      [1, 0, 3, "x3"],
      [3, 0, 3, "x3"],
      [4, 0, 3, "x2"],
      [5, 0, 3, "x0"], // 0 + 3 remaining turns < 4
      [6, 0, 3, "x0"],
      [6, 1, 3, "x0"], // 1 + 2 remaining turns < 4
      [5, 2, 3, "x1"], // reachable, need 1
      [3, 0, 1, "x1"], // desired 3 but only 1 CP spendable
    ];
    for (const [turn, points, cp, expected] of cases) {
      const G = fresh();
      G.turn = turn;
      G.cpRemaining = cp;
      G.powers.FR.cityOfLight = points;
      const options = ["x0", "x1", "x2", "x3"].slice(0, cp + 1);
      expect({turn, points, cp, choice: cityOfLightDrmChoice(G, options)}).toEqual({turn, points, cp, choice: expected});
    }
  });

  test("when Aux Armes cannot declare, FR switches to City of Light from the pool", () => {
    const G = fresh();
    actionImpulse(G, "FR");
    G.wtt = 3;
    G.powers.FR.hand = ["IE-H-FR-6"];
    G.powers.FR.selectedHomeCard = "IE-H-FR-6";
    G.powers.FR.homeCards = ["IE-H-FR-5", "IE-H-FR-6"];
    const move = botDecision(G, makeCtx([], seat("FR")), "FR");
    expect(move).toEqual({move: "playCard", args: ["IE-H-FR-5", "event"]});
    expect(playCard(G, makeCtx([], seat("FR")), "IE-H-FR-5", "event")).toBeUndefined();
    expect(G.pending?.context?.special).toBe("cityOfLightHome");
    expect(G.powers.FR.hand).not.toContain("IE-H-FR-6");
  });

  test("with the Italy +1 marker and no Aux declaration, Aux Armes CP funds a war of unification", () => {
    const G = fresh();
    actionImpulse(G, "FR");
    G.wtt = 1;
    G.powers.FR.hand = ["IE-H-FR-6"];
    G.powers.FR.selectedHomeCard = "IE-H-FR-6";
    G.powers.FR.homeCards = ["IE-H-FR-5", "IE-H-FR-6"];
    G.powers.FR.stability = 2; // conquest would fall below 3, so Aux Armes will not choose war
    G.powers.FR.manpower = 0;
    G.powers.FR.reserves = [];
    G.flags.italyPetition = true;
    G.spaces.piedmont.diplomacy = "FR";
    const first = botDecision(G, makeCtx([], seat("FR")), "FR");
    expect(first).toEqual({move: "playCard", args: ["IE-H-FR-6", "cp"]});
    expect(playCard(G, makeCtx([], seat("FR")), "IE-H-FR-6", "cp")).toBeUndefined();
    const declaration = botDecision(G, makeCtx([], seat("FR")), "FR");
    expect(declaration.move).toBe("declareWar");
    expect(declaration.args?.[1]).toBe("unification");
    expect(declaration.args?.[4]).toMatchObject({italianBeneficiary: expect.any(String)});
    expect(declareWar(G, makeCtx([], seat("FR")), ...(declaration.args as [any, any, any, any, any]))).toBeUndefined();
    expect(G.war?.attacker).toBe("FR");
    expect(G.war?.warAim).toBe("unification");
    expect(G.war?.italianBeneficiary).toBeTruthy();
  });

  test("Aux Armes pending mode chooses war when FR can declare and stay at stability 3+", () => {
    const G = fresh();
    actionImpulse(G, "FR");
    G.wtt = 1;
    G.powers.FR.stability = 5;
    G.powers.FR.manpower = 0;
    G.powers.FR.reserves = [];
    G.pending = {
      id: "p1", kind: "eventChoice", power: "FR", prompt: "",
      context: {special: "auxArmes", stage: "mode"},
      options: [option("war", "war"), option("retrieve", "retrieve")],
    } as never;
    expect(homeCardPendingMove(G, "FR", makeCtx(), "victoria")).toEqual({move: "resolvePending", args: ["war"]});
  });
});

describe("AU Habsburg Dynasty", () => {
  const withTarget = (G: ImperialElegyState): void => {
    G.powers.AU.citizenship = ["Italians"];
    G.powers.AU.manpower = 0;
    G.powers.AU.reserves = [];
    clearUnits(G);
    G.spaces.piedmont.control = "FR"; // a neighbour with Italian nationality
    G.spaces.piedmont.ally = null;
  };

  test("roll 1-2 turns Habsburg into a unification declaration using its CP", () => {
    const G = fresh();
    actionImpulse(G, "AU");
    withTarget(G);
    G.powers.AU.hand = ["IE-H-AU-7"];
    G.powers.AU.selectedHomeCard = "IE-H-AU-7";
    G.powers.AU.homeCards = ["IE-H-AU-7", "IE-H-AU-8"];
    const first = botDecision(G, makeCtx([1], seat("AU")), "AU");
    expect(first).toEqual({move: "playCard", args: ["IE-H-AU-7", "cp"]});
    expect(playCard(G, makeCtx([], seat("AU")), "IE-H-AU-7", "cp")).toBeUndefined();
    const declaration = botDecision(G, makeCtx([], seat("AU")), "AU");
    expect(declaration.move).toBe("declareWar");
    expect(declaration.args?.[1]).toBe("unification");
    expect(declareWar(G, makeCtx([], seat("AU")), ...(declaration.args as [any, any, any, any]))).toBeUndefined();
    expect(G.war?.attacker).toBe("AU");
    expect(G.war?.warAim).toBe("unification");
  });

  test("roll 3+ resolves the event instead", () => {
    const G = fresh();
    actionImpulse(G, "AU");
    withTarget(G);
    G.powers.AU.hand = ["IE-H-AU-7"];
    G.powers.AU.selectedHomeCard = "IE-H-AU-7";
    const move = botDecision(G, makeCtx([3], seat("AU")), "AU");
    expect(move).toEqual({move: "playCard", args: ["IE-H-AU-7", "event"]});
  });

  test("target choice prefers a German minor for Victoria and uses BDIT otherwise", () => {
    const G = fresh("victoria");
    G.pending = {
      id: "p1", kind: "eventTargetSpace", power: "AU", prompt: "",
      context: {special: "habsburgDynasty"},
      options: ["tuscany", "bavaria", "rome"].map((id) => option(id, id)),
    } as never;
    expect(victoriaPendingMove(G, "AU", makeCtx([4]))).toEqual({move: "resolvePending", args: ["bavaria"]});

    const R = fresh();
    R.pending = G.pending;
    expect(botPendingMove(R, "AU", makeCtx([3]))).toEqual({move: "resolvePending", args: ["rome"]});
  });

  test("germanAlly removes the opposing marker to gain the alliance", () => {
    const G = fresh("victoria");
    G.pending = {
      id: "p1", kind: "eventChoice", power: "AU", prompt: "",
      context: {special: "habsburgDynasty", stage: "germanAlly"},
      options: [option("remove", "remove"), option("keep", "keep")],
    } as never;
    expect(victoriaPendingMove(G, "AU", makeCtx())).toEqual({move: "resolvePending", args: ["remove"]});
    const R = fresh();
    R.pending = G.pending;
    expect(botPendingMove(R, "AU", makeCtx())).toEqual({move: "resolvePending", args: ["remove"]});
  });
});

describe("RU Russian Wars fallback and God Save the Tsar builds", () => {
  test("when Russian Wars cannot declare, RU switches to God Save the Tsar", () => {
    const G = fresh();
    actionImpulse(G, "RU");
    G.wtt = 3;
    G.powers.RU.hand = ["IE-H-RU-9"];
    G.powers.RU.selectedHomeCard = "IE-H-RU-9";
    G.powers.RU.homeCards = ["IE-H-RU-9", "IE-H-RU-10"];
    const move = botDecision(G, makeCtx([], seat("RU")), "RU");
    expect(move).toEqual({move: "playCard", args: ["IE-H-RU-10", "event"]});
    expect(playCard(G, makeCtx([], seat("RU")), "IE-H-RU-10", "event")).toBeUndefined();
    expect(G.powers.RU.hand).not.toContain("IE-H-RU-9");
  });

  test("God Save builds keeps the impulse open and spends the 4 CP grant, counting a standing army step", () => {
    const G = fresh();
    actionImpulse(G, "RU");
    G.powers.RU.hand = ["IE-H-RU-10"];
    G.powers.RU.selectedHomeCard = "IE-H-RU-10";
    G.powers.RU.flags.actionCpSpentThisImpulse = false;
    const ctx = makeCtx([1], seat("RU"));
    expect(playCard(G, makeCtx([], seat("RU")), "IE-H-RU-10", "event")).toBeUndefined();
    expect(G.pending?.context?.special).toBe("godSaveTheTsar");
    // 34.3's die picks the printed builds option on a 1.
    expect(botPendingMove(G, "RU", makeCtx([1]))).toEqual({move: "resolvePending", args: ["builds"]});
    expect(resolvePending(G, makeCtx([], seat("RU")), "builds")).toBeUndefined();
    expect(G.phase).toBe("action");
    expect(G.activePower).toBe("RU");
    expect(freeGrantCp(G, "RU", "freeBuildCp")).toBe(4);

    const spend = botDecision(G, makeCtx([], seat("RU")), "RU");
    expect(["recruit", "buildFort"]).toContain(spend.move);
    if (spend.move === "recruit") {
      const [space, kind, steps, options] = spend.args as [any, any, any, any];
      expect(recruit(G, ctx, space, kind, steps, options)).toBeUndefined();
      expect(freeGrantCp(G, "RU", "freeBuildCp")).toBe(3);
    }
  });
});

describe("Sun Never Sets priorities and grants", () => {
  test("the fleet choice follows the India stability marker", () => {
    for (const stable of [true, false]) {
      const G = fresh("victoria");
      G.powers.UK.indiaStable = stable;
      G.pending = {
        id: "p1", kind: "eventChoice", power: "UK", prompt: "",
        context: {special: "sunNeverSets", stage: "fleet"},
        options: [option("squadron", "squadron"), option("dreadnought", "dreadnought")],
      } as never;
      expect(victoriaPendingMove(G, "UK", makeCtx())).toEqual({
        move: "resolvePending",
        args: [stable ? "squadron" : "dreadnought"],
      });
    }
  });

  const pacifySpace = (G: ImperialElegyState, space: string): void => {
    G.spaces[space].control = null;
    G.spaces[space].influence = "UK";
    G.spaces[space].pacification = 1;
    G.spaces[space].pacificationMarker = true;
    G.spaces[space].units = [];
  };

  test("I builds an EF in a space it could pacify while the UK has fewer than two EFs", () => {
    const G = fresh();
    actionImpulse(G, "UK");
    clearUnits(G);
    pacifySpace(G, "egypt");
    G.powers.UK.flags.freeOperationCp = 2;
    const move = homeGrantMove(G, "UK", makeCtx(), "victoria");
    expect(move).toEqual({move: "buildEf", args: ["egypt"]});
    expect(buildEf(G, makeCtx([], seat("UK")), "egypt")).toBeUndefined();
    expect(freeGrantCp(G, "UK", "freeOperationCp")).toBe(0);
  });

  test("II pacifies when the buildup condition is already met", () => {
    const G = fresh();
    actionImpulse(G, "UK");
    clearUnits(G);
    pacifySpace(G, "egypt");
    placeUnit(G, "UK", "army", "egypt", 1);
    placeUnit(G, "UK", "expeditionary", "canada", 1);
    placeUnit(G, "UK", "expeditionary", "australia-new-zealand", 1);
    G.powers.UK.flags.freeOperationCp = 1;
    const move = homeGrantMove(G, "UK", makeCtx(), "victoria");
    expect(move?.move).toBe("pacify");
    expect(move?.args?.[0]).toBe("egypt");
  });

  test("III moves an existing EF to a space it can then pacify", () => {
    const G = fresh();
    actionImpulse(G, "UK");
    clearUnits(G);
    pacifySpace(G, "egypt");
    const ef = placeUnit(G, "UK", "expeditionary", "canada", 1);
    placeUnit(G, "UK", "expeditionary", "australia-new-zealand", 1);
    G.powers.UK.flags.freeOperationCp = 1;
    const move = homeGrantMove(G, "UK", makeCtx(), "victoria");
    expect(move).toEqual({move: "buildEf", args: ["egypt", ef.id]});
  });

  test("the Indian grant spends on an Indian army step or an India/Bengal EF", () => {
    const G = fresh();
    actionImpulse(G, "UK");
    clearUnits(G);
    // Make an Indian army refit the only legal Indian step: one reduced Indian
    // army in India, and no free EF counter for an India/Bengal EF.
    const indian = placeUnit(G, "UK", "army", "india", 1, {flags: {indian: true}});
    indian.steps = 1;
    for (let i = 0; i < 5; i += 1) {
      G.units[`uk-ef-${i}`] = {
        id: `uk-ef-${i}`, owner: "UK", kind: "expeditionary", steps: 1, space: "canada", naval: false,
      } as never;
    }
    G.spaces.canada.units = Object.keys(G.units).filter((id) => id.startsWith("uk-ef-"));
    G.powers.UK.flags.freeIndianCp = 2;
    const move = homeGrantMove(G, "UK", makeCtx(), "rule34");
    expect(move?.move).toBe("recruit");
    expect(move?.args?.[0]).toBe("india");
  });
});

describe("Victoria wiring and RU truce home-card choice", () => {
  test("Victoria RU home-card row skips Russian Wars under an OT truce", () => {
    const G = fresh("victoria");
    G.persistent["scenarioTruce:RU:OT"] = 1;
    // `victoriaPreferredHomeCard` is exercised through the diplomacy decision.
    G.phase = "diplomacy";
    G.powers.RU.flags.negotiationDone = true;
    G.powers.RU.flags.homeChosen = false;
    G.powers.RU.hand = [];
    G.powers.RU.selectedHomeCard = null;
    G.powers.RU.homeCards = ["IE-H-RU-9", "IE-H-RU-10"];
    const decision = botDecision(G, makeCtx([1], seat("RU")), "RU");
    expect(decision.move).toBe("pileHomeCard");
    expect(decision.args?.[0]).toBe("IE-H-RU-10");
  });

  test("Victoria action phase runs the FR Aux Armes -> City of Light pre-play", () => {
    const G = fresh("victoria");
    actionImpulse(G, "FR");
    G.wtt = 3;
    G.powers.FR.hand = ["IE-H-FR-6"];
    G.powers.FR.selectedHomeCard = "IE-H-FR-6";
    G.powers.FR.homeCards = ["IE-H-FR-5", "IE-H-FR-6"];
    expect(botDecision(G, makeCtx([], seat("FR")), "FR")).toEqual({
      move: "playCard",
      args: ["IE-H-FR-5", "event"],
    });
  });

  test("Victoria war declaration window returns UK Balance of Power", () => {
    const G = fresh("victoria");
    beginWar(G);
    G.powers.UK.hand = ["IE-H-UK-3"];
    G.powers.UK.selectedHomeCard = "IE-H-UK-3";
    G.powers.UK.homeCards = ["IE-H-UK-3", "IE-H-UK-4"];
    delete G.powers.UK.flags.homeCardPlayedTurn;
    for (let seed = 1; seed < 500; seed += 1) {
      G.seed = seed;
      if (ukBalanceOfPowerDie(G) <= 2) break;
    }
    expect(botDecision(G, makeCtx([], seat("UK")), "UK")).toEqual({move: "playBalanceOfPower"});
  });
});
