/**
 * Bot audit regressions: printed PAC B1/B2 and Victoria v2 discrepancies fixed
 * together (row redirects, pending choices, MPIT splitting/prohibitions,
 * coalition army steps and the priority-2 event row reachability).
 */
import type {Ctx} from "boardgame.io";
import type {ImperialElegyState, Power} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {placeUnit} from "./engine/effects";
import {alliedBmpitDice, botDecision, botPendingMove, pinImpulseDice} from "./engine/bot";
import {
  prohibitedMpit,
  victoriaMayDeclare,
  victoriaMpitMove,
  victoriaPendingMove,
  victoriaPreferredHomeCard,
  victoriaSideArmySteps,
} from "./engine/botVictoria";
import {option} from "./engine/pending";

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

const fresh = (setupData?: Record<string, unknown>): ImperialElegyState =>
  setupImperialElegy(makeCtx(), setupData);

const victoriaMatch = (): ImperialElegyState =>
  setupImperialElegy(makeCtx(), {bots: [...POWERS], botProfile: "victoria"});

const actionImpulse = (G: ImperialElegyState, power: Power): void => {
  G.phase = "action";
  G.activePower = power;
  G.pending = null;
  G.pendingStack = [];
  G.cpRemaining = 0;
  G.powers[power].hand = [];
  G.powers[power].selectedHomeCard = null;
  G.powers[power].flags.homeChosen = true;
  G.powers[power].flags.homeCardRevealedTurn = G.turn;
  G.powers[power].flags.actionCpSpentThisImpulse = false;
};

const clearUnits = (G: ImperialElegyState): void => {
  G.units = {};
  for (const state of Object.values(G.spaces)) state.units = [];
};

describe("pending decisions no longer answer as minor aid", () => {
  test.each([
    ["gwNeutralEntry", ["join:te", "join:ta", "stay"]],
    ["allianceTie", ["te", "ta", "neutral"]],
    ["auUnstable", ["discard", "marker"]],
    ["dardanellesPassage", ["grant", "refuse"]],
  ] as const)("%s follows 34.3's die", (kind, ids) => {
    const G = fresh();
    for (let die = 1; die <= ids.length; die += 1) {
      G.pending = {
        id: "p1",
        kind,
        power: "FR",
        prompt: "",
        options: ids.map((id) => option(id, id)),
      } as never;
      expect(botPendingMove(G, "FR", makeCtx([die]))).toEqual({
        move: "resolvePending",
        args: [ids[die - 1]],
      });
    }
  });

  test("minor aid still always aids the asked minor", () => {
    const G = fresh();
    G.pending = {
      id: "p1",
      kind: "minorAid",
      power: "FR",
      prompt: "",
      options: [option("aid", "aid"), option("decline", "decline")],
    } as never;
    expect(botPendingMove(G, "FR", makeCtx([2]))).toEqual({move: "resolvePending", args: ["aid"]});
  });
});

describe("priority-2 event row is reachable from a fresh impulse", () => {
  test("rule 34 B1 roll 5-6 plays an event instead of always banking CP", () => {
    const G = fresh();
    actionImpulse(G, "OT");
    G.powers.OT.manpower = 0;
    G.powers.OT.hand = ["IE-A022"];
    // B1: the impulse's priority die is pinned to the 5-6 event row.
    pinImpulseDice(G, "OT", {priorityTwo: 5});
    expect(botDecision(G, makeCtx([5], seat("OT")), "OT")).toEqual({
      move: "playCard",
      args: ["IE-A022", "event"],
    });
  });

  test("Victoria [3] and the redirected [2] row play the revealed top card", () => {
    for (const dice of [[3, 4], [2, 4]]) {
      const G = victoriaMatch();
      actionImpulse(G, "RU");
      G.wtt = 1;
      G.powers.RU.manpower = 0;
      G.powers.RU.hand = ["IE-A022"];
      expect(botDecision(G, makeCtx(dice, seat("RU")), "RU")).toEqual({
        move: "playCard",
        args: ["IE-A022", "event"],
      });
    }
  });

  test("UK on [2] still redirects to [1] and banks CP", () => {
    const G = victoriaMatch();
    actionImpulse(G, "UK");
    G.wtt = 1;
    G.powers.UK.manpower = 0;
    G.powers.UK.hand = ["IE-A022"];
    expect(botDecision(G, makeCtx([2, 4], seat("UK")), "UK")).toEqual({
      move: "playCard",
      args: ["IE-A022", "cp"],
    });
  });
});

describe("Victoria v2 home-card roll and MPIT rules", () => {
  test("AU later turns roll Kaiserreich on 1-4 and Habsburg on 5-6", () => {
    const G = victoriaMatch();
    G.turn = 3;
    expect(victoriaPreferredHomeCard(G, "AU", makeCtx([4]))).toBe("IE-H-AU-8");
    expect(victoriaPreferredHomeCard(G, "AU", makeCtx([5]))).toBe("IE-H-AU-7");
  });

  test("a neutral bot alternates BMPIT influence between itself and the rolled other power", () => {
    const G = victoriaMatch();
    G.phase = "action";
    G.activePower = "GE";
    G.powers.GE.alliance = "neutral";
    const [col, row] = alliedBmpitDice(G, "GE");
    const rolled = POWERS[col - 1];
    const other = rolled === "GE" ? POWERS[1] : rolled;
    const track = row <= 2 ? "ta" : row <= 4 ? "neutral" : "te";

    G.cpRemaining = 3;
    expect(victoriaMpitMove(G, "GE", makeCtx())).toEqual({move: "placeMpit", args: ["GE", track]});
    G.cpRemaining = 2;
    expect(victoriaMpitMove(G, "GE", makeCtx())).toEqual({move: "placeMpit", args: [other, track]});
  });

  test("GE/RU never influence themselves into a rival's alliance", () => {
    const G = victoriaMatch();
    G.spaces.bavaria.control = "FR";
    G.powers.GE.alliance = "taCommitted";
    G.powers.FR.alliance = "teAligned";
    expect(prohibitedMpit(G, "GE", "GE", "te")).toBe(true);
    expect(prohibitedMpit(G, "GE", "GE", "ta")).toBe(false);
    expect(prohibitedMpit(G, "GE", "FR", "ta")).toBe(true);
  });

  test("doubles on BMPIT spend the Italy grant when able", () => {
    const G = victoriaMatch();
    G.powers.GE.alliance = "taCommitted";
    G.turn = 3;
    G.flags.italyUnificationMpitCpPower = "GE";
    G.flags.italyUnificationMpitCpTurn = 3;
    G.flags.italyUnificationMpitCp = 1;
    expect(victoriaMpitMove(G, "GE", makeCtx([2, 2]))).toEqual({
      move: "placeItalyMpit",
      args: ["ta"],
    });
  });
});

describe("Victoria v2 Modernization offer and accept", () => {
  const offerPending = (G: ImperialElegyState, power: Power): void => {
    G.pending = {
      id: "p1",
      kind: "eventChoice",
      power,
      prompt: "",
      context: {special: "modernization", stage: "offer"},
      options: [option("pass", "pass"), option("offer:IE-A022", "offer", {card: "IE-A022"})],
    } as never;
  };

  test("offer rolls a die with ally/enemy DRM and offers the pile's top eligible card", () => {
    const G = victoriaMatch();
    G.powers.UK.hand = ["IE-A022"];
    offerPending(G, "UK");
    expect(victoriaPendingMove(G, "UK", makeCtx([4]))).toEqual({move: "resolvePending", args: ["pass"]});
    expect(victoriaPendingMove(G, "UK", makeCtx([1]))).toEqual({
      move: "resolvePending",
      args: ["offer:IE-A022"],
    });
    G.powers.OT.alliance = "taAligned";
    G.powers.UK.alliance = "taAligned";
    expect(victoriaPendingMove(G, "UK", makeCtx([3]))).toEqual({
      move: "resolvePending",
      args: ["offer:IE-A022"],
    });
  });

  test("OT accepts the highest CP offer, ties going to an ally", () => {
    const G = victoriaMatch();
    G.powers.OT.alliance = "taAligned";
    G.powers.RU.alliance = "taAligned";
    G.pending = {
      id: "p1",
      kind: "eventChoice",
      power: "OT",
      prompt: "",
      context: {special: "modernization", stage: "accept"},
      options: [
        option("accept:IE-A022", "from GE", {card: "IE-A022", power: "GE"}),
        option("accept:IE-A019", "from RU", {card: "IE-A019", power: "RU"}),
      ],
    } as never;
    expect(victoriaPendingMove(G, "OT", makeCtx())).toEqual({
      move: "resolvePending",
      args: ["accept:IE-A019"],
    });
  });
});

describe("Victoria v2 coalition army steps", () => {
  test("counts aligned half and committed full allies, including their minor allies", () => {
    const G = victoriaMatch();
    clearUnits(G);
    G.spaces.bavaria.ally = "RU";
    G.powers.GE.alliance = "taCommitted";
    G.powers.RU.alliance = "taAligned";
    G.powers.AU.alliance = "taCommitted";
    placeUnit(G, "GE", "army", "berlin", 2);
    placeUnit(G, "RU", "army", "berlin", 4);
    placeUnit(G, "Bavaria", "minorArmy", "bavaria", 2);
    placeUnit(G, "AU", "army", "berlin", 2);
    // 2 GE + ½ × (4 RU + 2 Bavarian) + 2 AU = 7.
    expect(victoriaSideArmySteps(G, "GE")).toBe(7);
  });

  test("coalition steps decide a declaration on a player power", () => {
    const G = victoriaMatch();
    clearUnits(G);
    G.powers.GE.alliance = "taCommitted";
    G.powers.FR.alliance = "teCommitted";
    G.powers.UK.alliance = "teCommitted";
    placeUnit(G, "GE", "army", "berlin", 4);
    placeUnit(G, "FR", "army", "paris", 2);
    placeUnit(G, "UK", "army", "london", 6);
    expect(victoriaSideArmySteps(G, "FR")).toBe(8);
    expect(victoriaMayDeclare(G, "GE", "FR")).toBe(false);
  });
});
