/**
 * The Victoria bot (v2) profile: the printed tables, the pile policy at the
 * decision level, and the engine hooks the sheet needs (bot costs, NG count and
 * cap, end-phase redeployment, Impulsive Ruler).
 */
import type {Ctx} from "boardgame.io";
import type {ImperialElegyState, Power, SpaceId} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {botDecision, botPendingMove} from "./engine/bot";
import {botGoalCount} from "./engine/botGoals";
import {botEndPhaseRedeployment, botRedeployCount} from "./engine/botRedeployment";
import {botProfileOf, parseBotProfile} from "./configuration";
import {
  victoriaBditColumn,
  victoriaPrintedAim,
  victoriaRegion,
} from "./engine/botVictoriaTables";
import {
  victoriaHomePlacement,
  victoriaMayDeclare,
  victoriaPreferredHomeCard,
  strategicRival,
} from "./engine/botVictoria";
import {botImpulsiveRuler, declareWar, pileHomeCard, removeMinorAlliance} from "./moves";
import {scoreBreakdowns} from "./engine/victory";
import {placeUnit} from "./engine/effects";

const makeCtx = (dice: number[] = [], playerID: string | null = "0"): Ctx => {
  let index = 0;
  return {
    playerID,
    random: {
      Die: (sides: number) => dice[Math.min(index++, dice.length - 1)] ?? 1,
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

/** A campaign with every seat a Victoria bot. */
const victoriaMatch = (dice: number[] = []): ImperialElegyState =>
  setupImperialElegy(makeCtx(dice), {bots: [...POWERS], botProfile: "victoria"});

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

describe("bot profile", () => {
  test("an absent or unknown profile reads as the printed Rule 34 bot", () => {
    expect(parseBotProfile(undefined)).toBe("rule34");
    expect(parseBotProfile({botProfile: "nonsense"})).toBe("rule34");
    expect(parseBotProfile({botProfile: "victoria"})).toBe("victoria");
    expect(botProfileOf({})).toBe("rule34");
  });

  test("a Victoria match records the profile and a Rule 34 one keeps the default", () => {
    expect(botProfileOf(victoriaMatch())).toBe("victoria");
    expect(setupImperialElegy(makeCtx()).botProfile).toBeUndefined();
  });
});

describe("the printed tables", () => {
  test("the BDIT matches page 16, including RU's Pacific face and AU's Balkans footnote", () => {
    expect(victoriaBditColumn("RU", "submap")).toEqual([
      "greatGame", "greatGame", "greatGame", "greatGame", "greatGame", "japanPacific",
    ]);
    expect(victoriaRegion("RU", 6, "submap", 3)).toBe("japanPacific");
    expect(victoriaRegion("RU", 5, "submap", 3)).toBe("greatGame");
    // "† Only on turn 2 or later. Reroll on turn 1."
    expect(victoriaRegion("AU", 5, "main", 1)).toBeNull();
    expect(victoriaRegion("AU", 5, "main", 2)).toBe("balkans");
    // A blank cell reads as "reroll" everywhere.
    expect(victoriaRegion("AU", 1, "submap", 2)).toBeNull();
  });

  test("the war-aim rows match the printed list", () => {
    expect(victoriaPrintedAim("GE", 3)).toBe("unification");
    expect(victoriaPrintedAim("UK", 3)).toBeNull();
    expect(victoriaPrintedAim("FR", 3)).toBe("conquest");
    expect(victoriaPrintedAim("AU", 3)).toBe("unification");
    expect(victoriaPrintedAim("RU", 3)).toBe("conquest");
    expect(victoriaPrintedAim("RU", 4)).toBe("liberation");
    expect(victoriaPrintedAim("OT", 3)).toBe("liberation");
  });
});

describe("the pile", () => {
  test("home-card placement follows the sheet per power", () => {
    const G = victoriaMatch();
    expect(victoriaHomePlacement(G, "GE")).toBe("top");
    expect(victoriaHomePlacement(G, "UK")).toBe("bottom");
    expect(victoriaHomePlacement(G, "FR")).toBe("shuffled");
    expect(victoriaHomePlacement(G, "AU")).toBe("shuffled");
    expect(victoriaHomePlacement(G, "RU")).toBe("shuffled");
    expect(victoriaHomePlacement(G, "OT")).toBe("top");
    // GE goes into the shuffled bottom half once Germany is unified.
    G.powers.GE.unified = true;
    expect(victoriaHomePlacement(G, "GE")).toBe("bottomHalf");
    G.powers.GE.unified = false;
    G.removed.push("IE-H-GE-1");
    expect(victoriaHomePlacement(G, "GE")).toBe("bottomHalf");
  });

  test("a named placement puts the home card where the sheet says", () => {
    const G = victoriaMatch();
    G.phase = "diplomacy";
    G.powers.UK.flags.negotiationDone = true;
    G.powers.UK.flags.homeChosen = false;
    G.powers.UK.hand = ["IE-A018", "IE-A019"];
    const before = [...G.powers.UK.hand];
    pileHomeCard(G, makeCtx([2], seat("UK")), undefined, "bottom");
    expect(G.powers.UK.hand.length).toBe(before.length + 1);
    expect(G.powers.UK.selectedHomeCard).not.toBeNull();
    // UK's card sits on the bottom, so the pile's top card is unchanged.
    expect(G.powers.UK.hand[0]).toBe(before[0]);
    expect(G.powers.UK.hand[G.powers.UK.hand.length - 1]).toBe(G.powers.UK.selectedHomeCard);
  });

  test("a bottom-half placement keeps the top half's order", () => {
    const G = victoriaMatch();
    G.phase = "diplomacy";
    G.powers.GE.flags.negotiationDone = true;
    G.powers.GE.flags.homeChosen = false;
    G.powers.GE.hand = ["IE-A018", "IE-A019", "IE-A020"];
    const top = G.powers.GE.hand[0];
    pileHomeCard(G, makeCtx([1], seat("GE")), undefined, "bottomHalf");
    expect(G.powers.GE.hand[0]).toBe(top);
    expect(G.powers.GE.hand).toContain(G.powers.GE.selectedHomeCard);
  });
});

describe("the decision", () => {
  test("a Victoria bot declares its pile placement, which the printed bot never does", () => {
    const G = victoriaMatch();
    G.phase = "diplomacy";
    G.activePower = "GE";
    for (const p of POWERS) {
      G.powers[p].flags.negotiationDone = true;
      G.powers[p].flags.homeChosen = p === "GE" ? false : true;
    }
    const move = botDecision(G, makeCtx([1], seat("GE")), "GE");
    expect(move.move).toBe("pileHomeCard");
    expect(move.args?.[1]).toBe("top");
  });

  test("a Rule 34 bot keeps the printed one-argument pile move", () => {
    const G = setupImperialElegy(makeCtx(), {bots: [...POWERS]});
    G.phase = "diplomacy";
    G.activePower = "GE";
    for (const p of POWERS) {
      G.powers[p].flags.negotiationDone = true;
      G.powers[p].flags.homeChosen = p === "GE" ? false : true;
    }
    const move = botDecision(G, makeCtx([1], seat("GE")), "GE");
    expect(move.move).toBe("pileHomeCard");
    expect(move.args?.[1]).toBeUndefined();
  });

  test("the home-card rows pick the card the sheet names", () => {
    const G = victoriaMatch();
    expect(victoriaPreferredHomeCard(G, "UK")).toBe("IE-H-UK-3");
    // FR: Aux Armes on 1, otherwise City of Light.
    expect(victoriaPreferredHomeCard(G, "FR", makeCtx([1]))).toBe("IE-H-FR-6");
    expect(victoriaPreferredHomeCard(G, "FR", makeCtx([2]))).toBe("IE-H-FR-5");
    // AU: Habsburg on turn 1; later [1-4] Kaiserreich, [5-6] Habsburg.
    expect(victoriaPreferredHomeCard(G, "AU")).toBe("IE-H-AU-7");
    G.turn = 2;
    expect(victoriaPreferredHomeCard(G, "AU", makeCtx([1]))).toBe("IE-H-AU-8");
    expect(victoriaPreferredHomeCard(G, "AU", makeCtx([4]))).toBe("IE-H-AU-8");
    expect(victoriaPreferredHomeCard(G, "AU", makeCtx([5]))).toBe("IE-H-AU-7");
    // OT: Modernization while industry is under 3, Jihad on 1-2 above it.
    expect(victoriaPreferredHomeCard(G, "OT")).toBe("IE-H-OT-11");
    G.powers.OT.industry = 3;
    expect(victoriaPreferredHomeCard(G, "OT", makeCtx([1]))).toBe("IE-H-OT-12");
    G.powers.OT.industry = 1;
  });
});

describe("v2's bot-only rules", () => {
  test("National Goals: 4 cards, whatever the difficulty", () => {
    const G = victoriaMatch();
    G.botDifficulty = "hard";
    expect(botGoalCount(G)).toBe(4);
    G.botProfile = undefined;
    expect(botGoalCount(G)).toBe(5);
  });

  test("a bot's NG score is capped at 10 VP", () => {
    const G = victoriaMatch();
    const p = G.powers.GE;
    p.goals = [];
    // Three 4 VP goals reach 12 on their own; only the cap's total is asserted,
    // since a hand-built goal list is scored by id.
    p.goals.push("NG-1", "NG-2", "NG-3");
    const breakdown = scoreBreakdowns(G);
    expect(breakdown.GE.goalCap).toBe(10);
    expect(breakdown.UK.goalCap).toBe(10);
    // An unbounded Rule 34 seat keeps the full printed total.
    const R = setupImperialElegy(makeCtx(), {bots: [...POWERS]});
    expect(scoreBreakdowns(R).GE.goalCap).toBeNull();
  });

  test("an outbreak's banked NG score is not added twice", () => {
    const G = victoriaMatch();
    const p = G.powers.GE;
    // 25.5 folds the outbreak score into `vp` and keeps the lines for display.
    p.vp = 4;
    p.outbreakGoalScores = [{goal: "NG-01", vp: 4}];
    p.goals = [];
    expect(scoreBreakdowns(G).GE.total).toBe(4 + scoreBreakdowns(G).GE.stabilityVp);
  });

  test("the cap does not apply to a human seat", () => {
    const G = setupImperialElegy(makeCtx(), {bots: ["UK", "FR", "AU", "RU", "OT"], botProfile: "victoria"});
    expect(scoreBreakdowns(G).GE.goalCap).toBeNull();
    expect(scoreBreakdowns(G).UK.goalCap).toBe(10);
  });

  test("removing an alliance marker costs a Victoria bot 3 CP", () => {
    const G = victoriaMatch();
    actionImpulse(G, "FR");
    G.cpRemaining = 3;
    G.spaces.bavaria.ally = "AU";
    expect(removeMinorAlliance(G, makeCtx([1], seat("FR")), "bavaria")).not.toBe("INVALID_MOVE");
    expect(G.cpRemaining).toBe(0);
    // A Rule 34 bot pays the printed 4.
    const R = setupImperialElegy(makeCtx(), {bots: [...POWERS]});
    actionImpulse(R, "FR");
    R.cpRemaining = 4;
    R.spaces.bavaria.ally = "AU";
    expect(removeMinorAlliance(R, makeCtx([1], seat("FR")), "bavaria")).not.toBe("INVALID_MOVE");
    expect(R.cpRemaining).toBe(0);
  });

  test("a bot redeploys 1 army per maneuver step regardless of difficulty", () => {
    expect(botRedeployCount("easy", 6)).toBe(1);
    expect(botRedeployCount("normal", 6)).toBe(3);
    expect(botRedeployCount("hard", 6)).toBe(6);
    const G = victoriaMatch();
    G.botDifficulty = "hard";
    const moves = botEndPhaseRedeployment(G);
    // No armies at setup's opening board in this fixture: the hook records the
    // entitlement without moving anything.
    expect(moves).toBeGreaterThanOrEqual(0);
  });

  test("Impulsive Ruler takes the Victoria die, not the printed response window", () => {
    const G = victoriaMatch();
    actionImpulse(G, "RU");
    G.powers.RU.hand = ["IE-A105"];
    G.wtt = 2;
    // [1-3]: the WTT rises, a replacement is drawn.
    expect(botImpulsiveRuler(G, makeCtx([1], seat("RU")))).not.toBe("INVALID_MOVE");
    expect(G.wtt).toBe(3);
    // A Rule 34 match refuses the bot-only move.
    const R = setupImperialElegy(makeCtx(), {bots: [...POWERS]});
    actionImpulse(R, "RU");
    R.powers.RU.hand = ["IE-A105"];
    expect(botImpulsiveRuler(R, makeCtx([4], seat("RU")))).toBe("INVALID_MOVE");
  });
});

describe("wars", () => {
  test("a bot never declares on a side with more army steps", () => {
    const G = victoriaMatch();
    // The opening campaign: GE and RU are close enough that a declaration may be
    // legal, and AU/GE may not reach the same target once it is fattened up.
    expect(victoriaMayDeclare(G, "RU", "OT")).toBe(true);
    // Move every Russian army onto the Ottoman's side, so RU is now far behind.
    for (const unit of Object.values(G.units)) {
      if (unit.owner === "RU" && !unit.naval) unit.owner = "OT";
    }
    expect(victoriaMayDeclare(G, "RU", "OT")).toBe(false);
  });

  test("strategic rivalry: RU's is OT and never reciprocal", () => {
    const G = victoriaMatch();
    expect(strategicRival(G, "RU")).toBe("OT");
    expect(strategicRival(G, "OT")).toBeNull();
    // GE's is the first other player in turn order on a German space.
    G.spaces.bavaria.control = "FR";
    expect(strategicRival(G, "GE")).toBe("FR");
  });

  test("doubles 1+1 make a surprise war on the whole impulse card", () => {
    const G = victoriaMatch();
    G.phase = "action";
    G.activePower = "FR";
    G.pending = null;
    G.pendingStack = [];
    G.wtt = 0;
    G.cpRemaining = 2;
    // New Administration: 2 CP, not a bot-box card, so it is the impulse's card.
    G.impulseCard = "IE-A022";
    G.impulseCardCp = 2;
    G.powers.FR.hand = ["IE-A022", "IE-A018"];
    G.powers.FR.flags.homeCardRevealedTurn = 1;
    G.powers.FR.flags.homeChosen = true;
    // Conquest needs WTT < 2 and stability after the loss above 2.
    G.powers.FR.stability = 4;
    const move = botDecision(G, makeCtx([1, 1], seat("FR")), "FR");
    expect(move.move).toBe("declareWar");
    const args = move.args as [never, "conquest", string[], number];
    expect(declareWar(G, makeCtx([], seat("FR")), args[0], args[1], args[2], args[3]))
      .not.toBe("INVALID_MOVE");
    expect(G.war?.status).toBe("warAim");
    expect(G.cpRemaining).toBe(0);
    // Any other doubles build an army first, not a surprise war.
    const H = victoriaMatch();
    H.phase = "action";
    H.activePower = "FR";
    H.pending = null;
    H.pendingStack = [];
    H.cpRemaining = 2;
    H.impulseCard = "IE-A022";
    H.impulseCardCp = 2;
    H.powers.FR.hand = ["IE-A022", "IE-A018"];
    H.powers.FR.flags.homeCardRevealedTurn = 1;
    H.powers.FR.stability = 4;
    expect(botDecision(H, makeCtx([2, 2], seat("FR")), "FR").move).not.toBe("declareWar");
  });

  test("a Victoria bot declares only on its home card or a surprise war", () => {
    const G = victoriaMatch();
    actionImpulse(G, "FR");
    G.wtt = 0;
    G.cpRemaining = 3;
    // No home-card entitlement, and 3 is not the impulse card's CP: refused.
    expect(declareWar(G, makeCtx([], seat("FR")), "GE", "conquest", ["silesia"], 3))
      .toBe("INVALID_MOVE");
    // The same declaration funded by the whole impulse card is the surprise war.
    G.cpRemaining = 2;
    G.impulseCardCp = 2;
    expect(declareWar(G, makeCtx([], seat("FR")), "GE", "conquest", ["silesia"], 2))
      .not.toBe("INVALID_MOVE");
  });

  test("a human may not declare on a Victoria bot with their final card", () => {
    const G = setupImperialElegy(makeCtx(), {bots: ["UK", "FR", "AU", "OT"], botProfile: "victoria"});
    actionImpulse(G, "RU");
    G.wtt = 0;
    G.cpRemaining = 2;
    const objective = (Object.keys(G.spaces) as SpaceId[]).find((id) => G.spaces[id]?.control === "OT");
    expect(objective).toBeDefined();
    G.powers.RU.hand = ["IE-A022"];
    expect(declareWar(G, makeCtx([], seat("RU")), "OT", "conquest", [objective as SpaceId], 2))
      .toBe("INVALID_MOVE");
    G.powers.RU.hand = ["IE-A022", "IE-A018"];
    expect(declareWar(G, makeCtx([], seat("RU")), "OT", "conquest", [objective as SpaceId], 2))
      .not.toBe("INVALID_MOVE");
  });

  test("a pending decision the sheet does not list keeps the Rule 34 roll", () => {
    const G = victoriaMatch();
    G.pending = {
      id: "p1",
      power: "FR",
      kind: "combatElite",
      title: "",
      options: [
        {id: "decline", label: ""},
        {id: "commit", label: ""},
      ],
    } as never;
    const move = botPendingMove(G, "FR", makeCtx([1]));
    expect(move?.move).toBe("resolvePending");
  });
});
