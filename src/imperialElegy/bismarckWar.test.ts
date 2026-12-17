/**
 * GE home card #1 "Otto von Bismarck" — the printed event: "Gain 1 stability.
 * Declare a war of unification using this card's CP value.  You may target two
 * different powers with this declaration. …"
 *
 * The event used to set a dead `warDeclaration` flag and end the impulse
 * (reported as "事件俾斯麦无法发动统一战争").  It now leaves a declaration
 * entitlement: `declareWar` spends the card's printed CP (errata 12.17), accepts
 * only a war of unification, and the impulse stays open until the seat declares
 * or hands it over.
 */
import type {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import type {ImperialElegyState, Power} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {BISMARCK_HOME_CARD, minorAlliesOf, warDeclarationEntitlement} from "./engine/rules";
import {allyCallEligibility, warBudgetFor, warCardCp} from "./engine/limitedWar";
import {BISMARCK_CARD, chooseWarAim, chooseWarPrimary, declareWar, declinePending, pass, passWarMove, playCard, resolvePending, startWarManeuver, surrender} from "./moves";

const makeCtx = (dice: number[] = [], playerID: string | null = "0"): Ctx => {
  let index = 0;
  return {
    playerID,
    random: {Die: (_sides: number) => dice[Math.min(index++, dice.length - 1)] ?? 3},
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

/** GE's action impulse with Bismarck in hand, as the live board deals it. */
const bismarckImpulse = (): ImperialElegyState => {
  const G = fresh();
  G.phase = "action";
  G.activePower = "GE";
  G.turn = 5;
  G.powers.GE.hand = [BISMARCK_HOME_CARD];
  G.powers.GE.selectedHomeCard = BISMARCK_HOME_CARD;
  return G;
};

const OTHER_CARD = "IE-A029";

const playBismarck = (G: ImperialElegyState): void => {
  playCard(G, makeCtx([], seat("GE")), BISMARCK_HOME_CARD, "event");
};

const closeDefenderSetup = (G: ImperialElegyState): void => {
  if (!G.war) throw new Error("Expected an active war");
  // Bismarck fixes the aim to unification at declaration, so the war opens at
  // the alliance step with no second aim announcement.
  expect(G.war.status).toBe("alliance");
  expect(G.war.warAim).toBe("unification");
  G.war.defenderSetupDone = true;
};

describe("Otto von Bismarck's war of unification", () => {
  test("the event grants the declaration and keeps the impulse open", () => {
    const G = bismarckImpulse();
    const stabilityBefore = G.powers.GE.stability;
    playBismarck(G);
    expect(G.powers.GE.stability).toBe(stabilityBefore + 1);
    expect(G.phase).toBe("action");
    expect(G.activePower).toBe("GE");
    expect(G.cpRemaining).toBe(0);
    expect(G.powers.GE.flags.warDeclaration).toBe(true);
    expect(warDeclarationEntitlement(G, "GE")).toEqual({
      card: BISMARCK_HOME_CARD,
      cp: 3,
      aim: "unification",
    });
  });

  test("the card's printed CP funds a war of unification", () => {
    const G = bismarckImpulse();
    playBismarck(G);
    // Alsace-Lorraine: French-controlled, German nationality — a legal unification objective against a player power.
    expect(declareWar(G, makeCtx([], seat("GE")), "FR", "unification", ["alsace-lorraine"], 3))
      .toBeUndefined();
    expect(G.war).not.toBeNull();
    expect(G.war!.attacker).toBe("GE");
    expect(G.war!.defender).toBe("FR");
    expect(G.war!.warAim).toBe("unification");
    expect(G.war!.status).toBe("alliance");
    expect(G.war!.objectives).toEqual(["alsace-lorraine"]);
    // 14.3: the budget is card CP plus industry, so read the card CP (3) back out, not the budget (4).
    expect(warCardCp(G, G.war!, "GE")).toBe(3);
    // The entitlement is spent, and the carried card stops UK's Balance of Power answering it (14.2.1).
    expect(G.powers.GE.flags.warDeclaration).toBeUndefined();
    expect(G.powers.GE.flags.warDeclarationCard).toBeUndefined();
    expect(G.war!.declarationCard).toBe(BISMARCK_CARD);
    expect(G.phase).toBe("wartime");
  });

  test("the declaration settles the aim, so no separate aim step remains", () => {
    const G = bismarckImpulse();
    playBismarck(G);
    expect(declareWar(G, makeCtx([], seat("GE")), "FR", "unification", ["alsace-lorraine"], 3))
      .toBeUndefined();
    expect(G.war!.warAim).toBe("unification");
    // The printed aim is fixed by the card, so the war opens at the alliance
    // step; there is no 13.2 aim announcement left to make.
    expect(G.war!.status).toBe("alliance");
    expect(chooseWarAim(G, makeCtx([], seat("GE")), "unification")).toBe(INVALID_MOVE);
    G.war!.defenderSetupDone = true;
    expect(startWarManeuver(G, makeCtx([], seat("GE")))).toBeUndefined();
    expect(G.war!.status).toBe("maneuver");
  });

  test("a war of unification can be declared on a minor power", () => {
    const G = bismarckImpulse();
    playBismarck(G);
    // Schleswig-Holstein is Danish-held with Germans; the declaration opens the 13.4.2 aid search.
    expect(declareWar(G, makeCtx([2, 1], seat("GE")), {minor: "Denmark"}, "unification", ["schleswig-holstein"], 3))
      .toBeUndefined();
    expect(G.powers.GE.flags.warDeclaration).toBeUndefined();
    expect(G.pending).not.toBeNull();
    // Decline every offered aid: the declaration then proceeds unopposed.
    let guard = 0;
    while (G.pending !== null && guard++ < 10) {
      const pending = G.pending;
      const option = pending.kind === "minorAbandon" ? "abandon" : "decline";
      expect(resolvePending(G, makeCtx([2, 1], seat(pending.power)), option)).toBeUndefined();
    }
    expect(G.war).not.toBeNull();
    expect(G.war!.attacker).toBe("GE");
    expect(G.war!.warAim).toBe("unification");
    expect(G.war!.objectives).toEqual(["schleswig-holstein"]);
    expect(G.war!.declarationCard).toBe(BISMARCK_CARD);
  });

  test("the declaration must commit the card's full CP value", () => {
    const G = bismarckImpulse();
    playBismarck(G);
    expect(declareWar(G, makeCtx([], seat("GE")), "FR", "unification", ["alsace-lorraine"], 1)).toBe(INVALID_MOVE);
    expect(declareWar(G, makeCtx([], seat("GE")), "FR", "unification", ["alsace-lorraine"], 2)).toBe(INVALID_MOVE);
    // The entitlement survives a refused declaration, so the player can retry.
    expect(warDeclarationEntitlement(G, "GE")).not.toBeNull();
    expect(G.war).toBeNull();
  });

  test("the Bismarck event only declares a war of unification", () => {
    const G = bismarckImpulse();
    playBismarck(G);
    expect(declareWar(G, makeCtx([], seat("GE")), "FR", "conquest", ["alsace-lorraine"], 3)).toBe(INVALID_MOVE);
    expect(declareWar(G, makeCtx([], seat("GE")), "FR", "liberation", ["alsace-lorraine"], 3)).toBe(INVALID_MOVE);
    expect(G.war).toBeNull();
  });

  test("the card may name two different powers in one declaration", () => {
    const G = bismarckImpulse();
    playBismarck(G);
    expect(declareWar(G, makeCtx([], seat("GE")), "FR", "unification", ["alsace-lorraine"], 3, {
      secondTarget: "AU",
    })).toBeUndefined();
    expect(G.war!.defender).toBe("FR");
    expect(G.war!.coDefenders).toEqual(["AU"]);
    // 14.1: the second power is a defending belligerent, not a volunteer.
    expect(G.war!.defenderAllies).toContain("AU");
    expect(G.war!.budgets.AU).toBe(warBudgetFor(G, "AU", 0));
    expect(G.war!.declarationCard).toBe(BISMARCK_CARD);
    // 8.2 applies to each attacked power, so the co-defender's shift is recorded too.
    expect(G.war!.coDefenderShift).toMatchObject({power: "AU", choice: false});
  });

  test("8.4's forced join is recorded for a co-defender, not only the primary", () => {
    const G = bismarckImpulse();
    // Three players already fill the Entente; GE attacks from the Triple Alliance, so
    // both neutral defenders are forced to shift into a full alliance.
    G.powers.GE.alliance = "taCommitted";
    for (const power of ["UK", "RU", "OT"] as const) G.powers[power].alliance = "teCommitted";
    G.powers.FR.alliance = "neutral";
    G.powers.AU.alliance = "neutral";
    playBismarck(G);
    expect(declareWar(G, makeCtx([], seat("GE")), "FR", "unification", ["alsace-lorraine"], 3, {
      secondTarget: "AU",
    })).toBeUndefined();
    expect(G.war!.defenderShift).toMatchObject({to: "teAligned", forced: true});
    expect(G.war!.coDefenderShift).toMatchObject({power: "AU", to: "teAligned", forced: true});
    // Both records are needed to explain a five-player alliance (A12).
    expect(["FR", "AU"].every((power) => G.powers[power as Power].alliance === "teAligned")).toBe(true);
  });

  test("the defenders' chosen primary may be the second power", () => {
    const G = bismarckImpulse();
    playBismarck(G);
    expect(declareWar(G, makeCtx([], seat("GE")), "FR", "unification", ["alsace-lorraine"], 3, {
      secondTarget: "AU",
      primary: "AU",
    })).toBeUndefined();
    expect(G.war!.defender).toBe("AU");
    expect(G.war!.coDefenders).toEqual(["FR"]);
    expect(G.war!.budgets.FR).toBe(warBudgetFor(G, "FR", 0));
  });

  test("the current primary may concede to the co-defender (14.1)", () => {
    const G = bismarckImpulse();
    playBismarck(G);
    expect(declareWar(G, makeCtx([], seat("GE")), "FR", "unification", ["alsace-lorraine"], 3, {
      secondTarget: "AU",
    })).toBeUndefined();
    expect(G.war!.defender).toBe("FR");
    // Only the current primary can concede; the co-defender cannot seize primacy.
    expect(chooseWarPrimary(G, makeCtx([], seat("AU")), "AU")).toBe(INVALID_MOVE);
    const frBudget = G.war!.budgets.FR;
    const auBudget = G.war!.budgets.AU;
    expect(chooseWarPrimary(G, makeCtx([], seat("FR")), "AU")).toBeUndefined();
    expect(G.war!.defender).toBe("AU");
    expect(G.war!.coDefenders).toEqual(["FR"]);
    expect(G.war!.defenderAllies).toContain("FR");
    expect(G.war!.defenderAllies).not.toContain("AU");
    expect(G.war!.budgets.AU).toBe(auBudget);
    expect(G.war!.budgets.FR).toBe(frBudget);
    expect(G.war!.primarySettled).toBe(true);
    // Settled once; the other direction is not a second negotiation.
    expect(chooseWarPrimary(G, makeCtx([], seat("AU")), "FR")).toBe(INVALID_MOVE);
  });

  test("the attacker may forbid other players from joining the war", () => {
    const G = bismarckImpulse();
    playBismarck(G);
    expect(declareWar(G, makeCtx([], seat("GE")), "FR", "unification", ["alsace-lorraine"], 3, {
      forbidPlayers: true,
    })).toBeUndefined();
    expect(G.war!.forbidPlayerJoins).toBe(true);
    const call = allyCallEligibility(G, G.war, "GE", "AU");
    expect(call.ok).toBe(false);
    expect(call.reason).toBe("forbid-join");
  });

  test("errata 13.4.5: the printed example — Denmark and Hanover, joins forbidden", () => {
    const G = bismarckImpulse();
    playBismarck(G);
    // Hanover is allied to AU; Denmark is unaligned.
    G.spaces.hanover.ally = "AU";
    G.spaces.hanover.diplomacy = null;
    // "Germany attacks Denmark and Hanover.  Hanover is allied to Austria, so that
    // attack counts as one on Austria; Denmark has no ally, so it immediately allies Austria."
    expect(declareWar(G, makeCtx([], seat("GE")), {minor: "Denmark"}, "unification",
      ["schleswig-holstein", "hanover"], 3, {
        secondTarget: {minor: "Hanover"},
        forbidPlayers: true,
      })).toBeUndefined();
    // Immediate alliance: no 13.4.2 aid search and no 13.4.1 fight-or-abandon choice.
    expect(G.pending).toBeNull();
    expect(G.spaces.denmark.ally).toBe("AU");
    // The alliance belongs to the minor, so every Danish space carries the marker, as the 13.4.2 path writes it.
    expect(G.spaces["schleswig-holstein"].ally).toBe("AU");
    expect(G.war).not.toBeNull();
    expect(G.war!.defender).toBe("AU");
    expect(G.war!.forbidPlayerJoins).toBe(true);
    expect(G.war!.objectives).toEqual(["schleswig-holstein", "hanover"]);
    expect(G.war!.coDefenderMinors).toEqual(expect.arrayContaining(["Denmark", "Hanover"]));
    expect(G.war!.declarationCard).toBe(BISMARCK_CARD);
  });

  test("errata 13.4.5 does not depend on which target is named first", () => {
    const G = bismarckImpulse();
    playBismarck(G);
    G.spaces.hanover.ally = "AU";
    G.spaces.hanover.diplomacy = null;
    expect(declareWar(G, makeCtx([], seat("GE")), {minor: "Hanover"}, "unification",
      ["hanover", "schleswig-holstein"], 3, {
        secondTarget: {minor: "Denmark"},
        forbidPlayers: true,
      })).toBeUndefined();
    expect(G.pending).toBeNull();
    expect(G.spaces.denmark.ally).toBe("AU");
    expect(G.spaces["schleswig-holstein"].ally).toBe("AU");
    expect(G.war!.defender).toBe("AU");
    expect(G.war!.coDefenderMinors).toEqual(expect.arrayContaining(["Denmark", "Hanover"]));
  });

  test("errata 13.4.5 allies the unaligned minor over the five-ally cap", () => {
    const G = bismarckImpulse();
    playBismarck(G);
    // AU already holds the printed maximum of five minor allies, Hanover among them.
    for (const key of ["hanover", "bavaria", "saxony", "netherlands", "belgium"]) {
      G.spaces[key].ally = "AU";
      G.spaces[key].diplomacy = null;
    }
    expect(minorAlliesOf(G, "AU")).toHaveLength(5);
    expect(declareWar(G, makeCtx([], seat("GE")), {minor: "Denmark"}, "unification",
      ["schleswig-holstein", "hanover"], 3, {
        secondTarget: {minor: "Hanover"},
      })).toBeUndefined();
    // "This occurs even if that player already has five minor power allies."
    expect(minorAlliesOf(G, "AU")).toHaveLength(6);
    expect(minorAlliesOf(G, "AU")).toContain("Denmark");
    expect(G.war!.defender).toBe("AU");
  });

  test("errata 13.4.5 needs a named allied minor, not merely a player ally", () => {
    const G = bismarckImpulse();
    playBismarck(G);
    G.spaces.hanover.ally = "AU";
    G.spaces.hanover.diplomacy = null;
    // France is named directly; the errata does not hand Denmark to Austria — the 13.4.2 search runs.
    expect(declareWar(G, makeCtx([2, 1], seat("GE")), {minor: "Denmark"}, "unification",
      ["schleswig-holstein"], 3, {
        secondTarget: "FR",
      })).toBeUndefined();
    expect(G.spaces.denmark.ally).toBeNull();
    expect(G.pending?.kind).toBe("minorAid");
  });

  test("a refused 13.4.5 declaration leaves no alliance behind", () => {
    const G = bismarckImpulse();
    playBismarck(G);
    G.spaces.hanover.ally = "AU";
    G.spaces.hanover.diplomacy = null;
    // Paris is not German and belongs to neither defender, so aim validation refuses after the pair is recognized.
    expect(declareWar(G, makeCtx([], seat("GE")), {minor: "Denmark"}, "unification",
      ["paris"], 3, {
        secondTarget: {minor: "Hanover"},
      })).toBe(INVALID_MOVE);
    expect(G.spaces.denmark.ally).toBeNull();
    expect(G.war).toBeNull();
  });

  test("the join ban also stops the 13.4.2 aid search on a minor", () => {
    const G = bismarckImpulse();
    playBismarck(G);
    // Schleswig-Holstein is Danish-held with no player ally, so an ordinary declaration
    // would let Denmark seek aid (13.4.2); Bismarck's clause forbids joiners, so it
    // defends alone (15.4.2).
    expect(declareWar(G, makeCtx([2, 1], seat("GE")), {minor: "Denmark"}, "unification", ["schleswig-holstein"], 3, {
      forbidPlayers: true,
    })).toBeUndefined();
    expect(G.pending).toBeNull();
    expect(G.war).not.toBeNull();
    expect(G.war!.defender).toBe("Denmark");
    expect(G.war!.forbidPlayerJoins).toBe(true);
  });

  test("the aid decision cannot join once the ban is recorded", () => {
    const G = bismarckImpulse();
    playBismarck(G);
    // The ban skips the aid search; a decision opened before it (e.g. from a save)
    // must still refuse "aid", so a queued seat cannot bypass the clause.
    expect(declareWar(G, makeCtx([2, 1], seat("GE")), {minor: "Denmark"}, "unification", ["schleswig-holstein"], 3))
      .toBeUndefined();
    expect(G.pending?.kind).toBe("minorAid");
    G.flags.declarationForbid = true;
    expect(resolvePending(G, makeCtx([2, 1], seat(G.pending!.power)), "aid")).toBe(INVALID_MOVE);
  });

  test("the ban does not stop an existing minor ally from fighting for it", () => {
    const G = bismarckImpulse();
    // The card's Clarification: war on a minor with a player ally counts as war on
    // that player, who may still aid its minor ally (13.4.1).
    G.spaces["schleswig-holstein"].ally = "FR";
    playBismarck(G);
    expect(declareWar(G, makeCtx([2, 1], seat("GE")), {minor: "Denmark"}, "unification", ["schleswig-holstein"], 3, {
      forbidPlayers: true,
    })).toBeUndefined();
    expect(G.pending?.kind).toBe("minorAbandon");
    expect(G.pending?.power).toBe("FR");
    expect(resolvePending(G, makeCtx([2, 1], seat("FR")), "join")).toBeUndefined();
    expect(G.war!.defender).toBe("FR");
    expect(G.war!.forbidPlayerJoins).toBe(true);
  });

  test("a won two-power war cedes both named defenders' objectives in one pick (16.2.1)", () => {
    // Reported as "帝国挽歌俾斯麦宣战2个目标胜利之后只能割让一个": 16.2.1 cedes
    // *the* targeted spaces, so one pick must take France's and Austria's.
    const G = bismarckImpulse();
    // Austria holds Saxony (German nationality), so it is a legal pair objective.
    G.spaces.saxony.control = "AU";
    G.spaces.saxony.ally = null;
    playBismarck(G);
    expect(declareWar(G, makeCtx([], seat("GE")), "FR", "unification",
      ["alsace-lorraine", "saxony"], 3, {secondTarget: "AU"})).toBeUndefined();
    expect(G.war!.coDefenders).toEqual(["AU"]);
    closeDefenderSetup(G);
    expect(startWarManeuver(G, makeCtx([], seat("GE")))).toBeUndefined();
    // 16.1.1: the primary defender concedes, so the attacker wins a major victory.
    expect(surrender(G, makeCtx([], seat("FR")))).toBeUndefined();
    let guard = 0;
    while ((G.war !== null || G.pending !== null) && guard++ < 20) {
      if (G.pending?.kind === "treatyOption") {
        expect(G.pending.options.map((option) => option.id)).toContain("territorialCession");
        // No per-defender duplicate: one cession covers both named powers.
        expect(G.pending.options.filter((option) => option.id.startsWith("territorialCession"))).toHaveLength(1);
        expect(resolvePending(G, makeCtx([], seat(G.pending.power)), "territorialCession")).toBeUndefined();
        // Both spaces change hands without a follow-up `treatySpace` choice.
        expect(G.spaces["alsace-lorraine"].control).toBe("GE");
        expect(G.spaces.saxony.control).toBe("GE");
        continue;
      }
      if (G.pending !== null) {
        expect(resolvePending(G, makeCtx([], seat(G.pending.power)), "done")).toBeUndefined();
        continue;
      }
      const power = G.activePower;
      G.war!.budgets[power] = Math.min(G.war!.budgets[power] ?? 0, 2);
      expect(passWarMove(G, makeCtx([], seat(power)))).toBeUndefined();
    }
    expect(G.pending).toBeNull();
    expect(G.war).toBeNull();
    expect(G.wars[0]?.treaties).toContain("territorialCession");
    // The errata cap: one option was imposed on the co-defender too, so no
    // second option against Austria may follow in this war.
    expect(G.wars[0]?.treatyTargets).toEqual([
      {option: "territorialCession", target: "FR", targets: ["AU"]},
    ]);
  });

  test("the second power must be different from the first", () => {
    const G = bismarckImpulse();
    playBismarck(G);
    expect(declareWar(G, makeCtx([], seat("GE")), "FR", "unification", ["alsace-lorraine"], 3, {
      secondTarget: "FR",
    })).toBe(INVALID_MOVE);
    expect(G.war).toBeNull();
  });

  test("handing the impulse over drops the declaration", () => {
    const G = bismarckImpulse();
    playBismarck(G);
    expect(pass(G, makeCtx([], seat("GE")))).toBeUndefined();
    expect(G.powers.GE.flags.warDeclaration).toBeUndefined();
    expect(warDeclarationEntitlement(G, "GE")).toBeNull();
    expect(G.activePower).not.toBe("GE");
  });

  test("a unification war GE won resumes the action phase with the next seat, not GE", () => {
    // Reported as "帝国挽歌 事件俾斯麦之后不应该还能在同一行动轮还能打出其他牌":
    // the declaration spent GE's impulse, so 4.3 resumes with the next seat.
    const G = bismarckImpulse();
    G.powers.GE.hand = [BISMARCK_HOME_CARD, OTHER_CARD];
    playBismarck(G);
    expect(declareWar(G, makeCtx([], seat("GE")), "FR", "unification", ["alsace-lorraine"], 3)).toBeUndefined();
    closeDefenderSetup(G);
    expect(startWarManeuver(G, makeCtx([], seat("GE")))).toBeUndefined();
    // 16.1.1: the defender concedes, so the attacker wins the war.
    expect(surrender(G, makeCtx([], seat("FR")))).toBeUndefined();
    let guard = 0;
    while ((G.war !== null || G.pending !== null) && guard++ < 20) {
      if (G.pending !== null) {
        // The treaty chooser and the 17.0 free actions are all declined.
        expect(resolvePending(G, makeCtx([], seat(G.pending.power)), "done")).toBeUndefined();
        continue;
      }
      const power = G.activePower;
      // 15.0: a wartime pass needs a budget of 2 or less.
      G.war!.budgets[power] = Math.min(G.war!.budgets[power] ?? 0, 2);
      expect(passWarMove(G, makeCtx([], seat(power)))).toBeUndefined();
    }
    expect(G.pending).toBeNull();
    expect(G.war).toBeNull();
    expect(G.wars[0]?.victor).toBe("attacker");
    expect(G.phase).toBe("action");
    expect(G.activePower).toBe("UK");
    expect(G.flags.postWarWinner).toBe("UK");
    // The second card is still in hand and cannot be opened now.
    expect(G.powers.GE.hand).toContain(OTHER_CARD);
    expect(playCard(G, makeCtx([], seat("GE")), OTHER_CARD, "cp")).toBe(INVALID_MOVE);
  });

  test("a white peace after Bismarck resumed the action phase with the next seat, not GE", () => {
    // Reported as "德国bot在事件俾斯麦之后打出了另一张牌": white peace handed the
    // action phase back to the attacker, so GE could play a second card before the UK acted.
    const G = bismarckImpulse();
    playBismarck(G);
    expect(declareWar(G, makeCtx([], seat("GE")), "FR", "unification", ["alsace-lorraine"], 3)).toBeUndefined();
    closeDefenderSetup(G);
    expect(startWarManeuver(G, makeCtx([], seat("GE")))).toBeUndefined();
    let guard = 0;
    while (G.war !== null && guard++ < 10) {
      const power = G.activePower;
      // 15.0: pass only at war budget ≤ 2; these passes test the pass chain.
      G.war.budgets[power] = Math.min(G.war.budgets[power] ?? 0, 2);
      expect(passWarMove(G, makeCtx([], seat(power)))).toBeUndefined();
    }
    expect(G.war).toBeNull();
    expect(G.wars[0]?.victor).toBeNull();
    while (G.pending !== null && guard++ < 20) {
      expect(declinePending(G, makeCtx([], seat(G.pending.power)))).toBeUndefined();
    }
    expect(G.pending).toBeNull();
    expect(G.phase).toBe("action");
    // 4.3: the attacker's impulse was spent on the declaration, so play resumes with the next seat (UK).
    expect(G.activePower).toBe("UK");
  });
});
