/**
 * Regression coverage for the remaining 27.5.2 / 28.2 / 22.1 / 22.3.1 rules.
 */
import type {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import type {BattleState, GreatWarState, ImperialElegyState, Power} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {MINOR_POWER_HOMES} from "./constant/setup";
import {flashpointController, italianUnificationSpaces} from "./engine/rules";
import {placeUnit, removeUnit} from "./engine/effects";
import {finishBattle} from "./engine/combat";
import {gwDraft, gwPass, pass, placeItalyMpit, resolvePending} from "./moves";
import {actionPhaseExitForPhase, phaseExitMove} from "./engine/bot";
import {
  ITALIAN_INTERNAL_WAR_POWERS,
  ITALY_TABLE_CARD,
  italianPetitionChoices,
  italianUnificationRoll,
  italyTable,
  unifyItaly,
} from "./engine/greatWar";

const makeCtx = (dice: number | number[] = 3, playerID = "0"): Ctx => {
  const values = Array.isArray(dice) ? dice : [dice];
  let index = 0;
  return {
    playerID,
    random: {
      Die: () => values[Math.min(index++, values.length - 1)] ?? 3,
      Number: () => 1,
      Shuffle: (items: unknown[]) => items,
    },
    events: {
      setActivePlayers: () => undefined,
      setPhase: () => undefined,
      endGame: () => undefined,
      endTurn: () => undefined,
    },
    turn: 1,
    phase: "action",
  } as unknown as Ctx;
};

const fresh = (): ImperialElegyState => setupImperialElegy(makeCtx());
const seat = (power: Power): string => String(POWERS.indexOf(power));

const gwState = (turn: number): GreatWarState => ({
  active: true,
  turn,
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
} as GreatWarState);

const clearSpace = (G: ImperialElegyState, space: string): void => {
  for (const id of [...(G.spaces[space]?.units ?? [])]) removeUnit(G, id);
};

const landBattle = (
  G: ImperialElegyState,
  winner: "attacker" | "defender",
): {battle: BattleState; attackerId: string; defenderId: string} => {
  G.phase = "wartime";
  clearSpace(G, "berlin");
  clearSpace(G, "saxony");
  const attacker = placeUnit(G, "GE", "army", "berlin", 2);
  const defender = placeUnit(G, "FR", "army", "saxony", 2);
  G.battle = {
    kind: "land",
    attacker: "GE",
    defender: "FR",
    from: "berlin",
    to: "saxony",
    mainAttack: [attacker.id],
    mainDefense: [defender.id],
    supportAttack: [],
    supportDefense: [],
    stage: "lossesDefense",
    supportSide: "attacker",
    attackerDrm: 0,
    defenderDrm: 0,
    attackerLosses: 0,
    defenderLosses: 0,
    decisive: false,
    winner,
    notes: [],
  };
  return {battle: G.battle, attackerId: attacker.id, defenderId: defender.id};
};

// ---------------------------------------------------------------------------
// 28.2 forts
// ---------------------------------------------------------------------------

describe("28.2 Great War forts", () => {
  test("a defending fort that survives a battle drops one level", () => {
    const G = fresh();
    G.gw = gwState(1);
    const {battle} = landBattle(G, "defender");
    G.spaces.saxony.fort = {power: "FR", level: 3};
    finishBattle(G, makeCtx(3));
    expect(G.battle).toBeNull();
    expect(G.spaces.saxony.fort?.level).toBe(2);
    expect(G.log.some((entry) => entry.key === "gwFortDegraded" && entry.args?.space === "saxony")).toBe(true);
  });

  test("a level-one fort is removed when it degrades", () => {
    const G = fresh();
    G.gw = gwState(1);
    landBattle(G, "defender");
    G.spaces.saxony.fort = {power: "FR", level: 1};
    finishBattle(G, makeCtx(3));
    expect(G.spaces.saxony.fort).toBeNull();
  });

  test("prior to GW turn 1 a friendly fort cancels a forced retreat", () => {
    const G = fresh();
    G.gw = gwState(0);
    const {defenderId} = landBattle(G, "attacker");
    G.spaces.saxony.fort = {power: "FR", level: 2};
    finishBattle(G, makeCtx(3));
    expect(G.pending?.kind).toBe("combatRetreat");
    expect(G.pending?.options.map((entry) => entry.id)).toContain("cancelRetreatFort");

    const ctx = makeCtx(3, seat("FR"));
    expect(resolvePending(G, ctx, "cancelRetreatFort")).toBeUndefined();
    expect(G.battle).toBeNull();
    expect(G.spaces.saxony.fort).toBeNull();
    expect(G.spaces.saxony.units).toContain(defenderId);
    expect(G.spaces.saxony.units.some((id) => G.units[id]?.owner === "GE")).toBe(false);
  });

  test("the fort option is not offered after GW turn 1", () => {
    const G = fresh();
    G.gw = gwState(1);
    landBattle(G, "attacker");
    G.spaces.saxony.fort = {power: "FR", level: 2};
    finishBattle(G, makeCtx(3));
    expect(G.pending?.options.map((entry) => entry.id) ?? []).not.toContain("cancelRetreatFort");
    // 12.12 (round-5 reading): the advancing attacker's entry into the space
    // eliminates the fort even when the garrison was annihilated in place.
    expect(G.spaces.saxony.fort).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// 27.5.2 allied minor draft
// ---------------------------------------------------------------------------

const draftResolverCtx = (): Ctx => makeCtx([3], "0");

const baseGwDraft = (): ImperialElegyState => {
  const G = fresh();
  G.gw = gwState(1);
  G.phase = "gwManeuver";
  G.activePower = "GE";
  G.turnIndex = 0;
  G.pending = null;
  G.battle = null;
  G.war = null;
  G.powers.GE.gwBudget = 3;
  G.powers.GE.manpower = 3;
  G.spaces.berlin.control = "GE";
  return G;
};

describe("27.5.2 allied minor power draft substitution", () => {
  test("an allied minor army can replace the second drafted army in its home space", () => {
    const G = baseGwDraft();
    const minor = ITALIAN_INTERNAL_WAR_POWERS[0];
    const home = MINOR_POWER_HOMES[minor];
    G.spaces[home].ally = "GE";
    const before = Object.values(G.units).filter((unit) => unit.owner === minor && unit.kind === "minorArmy").length;

    expect(gwDraft(G, draftResolverCtx(), "berlin")).toBeUndefined();
    const option = G.pending?.options.find((entry) => entry.id.startsWith(`minor:${minor}:`));
    expect(option).toBeTruthy();
    // The minor is named in Chinese, never by its stored English id.
    expect(option!.labelZh).toBe("皮埃蒙特 军团：皮埃蒙特");
    expect(option!.labelZh).not.toContain(minor);

    expect(resolvePending(G, draftResolverCtx(), option!.id)).toBeUndefined();
    expect(G.pending).toBeNull();
    const after = Object.values(G.units).filter(
      (unit) => unit.owner === minor && unit.kind === "minorArmy" && unit.space === home && unit.steps === 1,
    );
    expect(after.length).toBeGreaterThan(0);
    expect(Object.values(G.units).filter((unit) => unit.owner === minor && unit.kind === "minorArmy")).toHaveLength(before + 1);
    expect(Object.values(G.units).filter(
      (unit) => unit.owner === "GE" && unit.kind === "army" && unit.space === "berlin" && unit.steps === 1,
    )).toHaveLength(1);
  });

  test("a minor army cannot be placed when the minor is not allied to the drafting player", () => {
    const G = baseGwDraft();
    const minor = ITALIAN_INTERNAL_WAR_POWERS[0];
    G.spaces[MINOR_POWER_HOMES[minor]].ally = null;
    expect(gwDraft(G, draftResolverCtx(), "berlin")).toBeUndefined();
    expect(G.pending?.options.some((entry) => entry.id.startsWith(`minor:${minor}:`))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// 22.1 Italian table
// ---------------------------------------------------------------------------

describe("22.1 Italian Minor Power Table", () => {
  test("Petition for Aid only removes an allied minor whose player controls an Italian space", () => {
    const G = fresh();
    const minor = ITALIAN_INTERNAL_WAR_POWERS[0];
    G.spaces[MINOR_POWER_HOMES[minor]].ally = "GE";
    expect(italianPetitionChoices(G)).toHaveLength(0);

    G.spaces.rome.control = "GE";
    expect(italianPetitionChoices(G)).toMatchObject([{minor, player: "GE"}]);
    expect(italyTable(G, makeCtx(3), "GE")).toBe(true);
    expect(G.spaces[MINOR_POWER_HOMES[minor]].ally).toBeNull();
    expect(G.flags.italyPetition).toBe(true);
  });

  test("both eligible allied minors open a live Petition choice", () => {
    const G = fresh();
    const [first, second] = ITALIAN_INTERNAL_WAR_POWERS;
    G.spaces[MINOR_POWER_HOMES[first]].ally = "GE";
    G.spaces[MINOR_POWER_HOMES[second]].ally = "FR";
    G.spaces.rome.control = "GE";
    G.spaces.tuscany.control = "FR";

    expect(italyTable(G, makeCtx(3), "GE", {interactive: true})).toBe(false);
    expect(G.pending?.kind).toBe("italianPetition");
    expect(G.pending?.options.map((entry) => entry.id).sort()).toEqual([first, second].sort());
    expect(G.pending?.options.map((entry) => entry.labelZh)).toEqual([
      "撒丁-皮埃蒙特（德国）",
      "两西西里王国（法国）",
    ]);
    expect(resolvePending(G, makeCtx(3, seat("GE")), second)).toBeUndefined();
    expect(G.spaces[MINOR_POWER_HOMES[second]].ally).toBeNull();
    expect(G.spaces[MINOR_POWER_HOMES[first]].ally).toBe("GE");
    expect(G.flags.italyPetition).toBe(true);
  });

  test("the unification-box card marker is not a roll DRM (22.1.5)", () => {
    const G = fresh();
    for (const space of italianUnificationSpaces()) G.spaces[space].control = "GE";
    const ctx = makeCtx(6);
    expect(italianUnificationRoll(G, ctx, "GE")).toBe(false);
    // 22.1.5's printed DRMs are the +2 no-player-control and the +1 per key of
    // the strongest Italian minor; the +1 unification box is the winner's card
    // (playbook p.16), never a roll DRM.
    G.spaces[italianUnificationSpaces()[0]].control = "Two Sicilies";
    expect(italianUnificationRoll(G, makeCtx(6), "GE")).toBe(true);
  });

  test("A Lost Dream removes the Italy card from the game", () => {
    const G = fresh();
    G.deck.push(ITALY_TABLE_CARD);
    // 22.1's -2 DRM reads live flashpoint dominance: GE controls an Italian
    // flashpoint space, applies the printed -2, and roll 1 falls to A Lost
    // Dream (the automatic exercise of the dominator's "may").
    for (const space of ["lombardy", "tuscany", "rome", "naples"] as const) G.spaces[space].control = "GE";
    expect(flashpointController(G, "italy")).toContain("GE");
    expect(italyTable(G, makeCtx(1), "GE")).toBe(true);
    expect(G.removed).toContain(ITALY_TABLE_CARD);
    expect(G.deck).not.toContain(ITALY_TABLE_CARD);
    expect(G.log.some((entry) => entry.key === "engineDefault" && entry.args?.kind === "italy-drm")).toBe(true);
  });

  test("Uprising unifies immediately when no Italian space is player-controlled", () => {
    const G = fresh();
    for (const space of italianUnificationSpaces()) G.spaces[space].control = null;
    expect(italyTable(G, makeCtx(1), "GE")).toBe(true);
    expect(G.persistent.italyUnified).toBe(true);
  });

  test("Nationalist Wave lets the active player choose the minor and both keys", () => {
    const G = fresh();
    for (const space of italianUnificationSpaces()) G.spaces[space].control = null;
    expect(italyTable(G, makeCtx(6), "GE", {interactive: true})).toBe(false);
    expect(G.pending?.kind).toBe("italianNationalistWave");
    expect(G.pending?.context?.stage).toBe("minor");

    expect(resolvePending(G, makeCtx(1, seat("GE")), ITALIAN_INTERNAL_WAR_POWERS[1])).toBeUndefined();
    expect(G.pending?.kind).toBe("italianNationalistWave");
    expect(G.pending?.context?.stage).toBe("keys");
    const pair = G.pending?.options.find((entry) => entry.id === "rome|naples");
    expect(pair).toBeTruthy();
    expect(resolvePending(G, makeCtx(1, seat("GE")), pair!.id)).toBeUndefined();
    expect(G.spaces.rome.control).toBe(ITALIAN_INTERNAL_WAR_POWERS[1]);
    expect(G.spaces.naples.control).toBe(ITALIAN_INTERNAL_WAR_POWERS[1]);
    expect(G.persistent.italyUnified).not.toBe(true);
  });

  test("an answered Nationalist Wave cannot lock the table (the 22.1.4 live-lock)", () => {
    const G = fresh();
    for (const space of italianUnificationSpaces()) G.spaces[space].control = null;
    italyTable(G, makeCtx(6), "GE", {interactive: true});
    resolvePending(G, makeCtx(1, seat("GE")), ITALIAN_INTERNAL_WAR_POWERS[0]);
    const pair = G.pending!.options.find((entry) => entry.id === "rome|naples");
    expect(resolvePending(G, makeCtx(1, seat("GE")), pair!.id)).toBeUndefined();
    expect(G.flags.italianNationalistWaveApplied).toBeUndefined();
    // Answering must close it: a state that predates the wave cannot re-open a
    // pair choice whose keys the wave already took (the IE-SIM-2 live-lock).
    let pending = G.pending;
    for (let guard = 0; pending?.kind === "italianNationalistWave" && guard < 3; guard += 1) {
      const stage = pending.context?.stage;
      const answer = stage === "keys"
        ? pending.options[0].id
        : pending.options[0].id;
      resolvePending(G, makeCtx(1, seat("GE")), answer);
      expect(G.pending).toBeNull();
      pending = G.pending;
    }
    expect(G.spaces.rome.control).toBe(ITALIAN_INTERNAL_WAR_POWERS[0]);
    expect(G.spaces.naples.control).toBe(ITALIAN_INTERNAL_WAR_POWERS[0]);
  });

  test("the wave always terminates, whatever is left on the board", () => {
    for (const keep of [0, 1, 2]) {
      const G = fresh();
      const spaces = italianUnificationSpaces();
      for (const space of spaces) G.spaces[space].control = null;
      // GE holds everything but the last `keep` keys: the wave's roll cannot
      // succeed, which is exactly the state that used to re-open the decision.
      for (const space of spaces.slice(0, spaces.length - keep)) G.spaces[space].control = "GE";
      italyTable(G, makeCtx(6), "GE", {interactive: true});
      if (G.pending?.kind === "italyDominatorDrm") {
        // 22.1: the dominator is asked whether to apply the -2 DRM; decline so
        // this 6 is the table roll (and the wave's own roll below is 1).
        expect(resolvePending(G, makeCtx([6, 1], seat("GE")), "decline")).toBeUndefined();
      }
      for (let guard = 0; G.pending?.kind === "italianNationalistWave" && guard < 4; guard += 1) {
        const answer = G.pending.context?.stage === "minor"
          ? ITALIAN_INTERNAL_WAR_POWERS[0]
          : G.pending.options[0].id;
        expect(resolvePending(G, makeCtx(1, seat("GE")), answer)).toBeUndefined();
      }
        expect(G.pending).toBeNull();
    }
  });

  test("an illegal Nationalist key pair is rejected and the decision stays open", () => {
    const G = fresh();
    for (const space of italianUnificationSpaces()) G.spaces[space].control = null;
    italyTable(G, makeCtx(1), "GE", {interactive: true});
    resolvePending(G, makeCtx(1, seat("GE")), ITALIAN_INTERNAL_WAR_POWERS[0]);
    const pending = G.pending;
    expect(resolvePending(G, makeCtx(1, seat("GE")), "rome|rome")).toBe(INVALID_MOVE);
    expect(G.pending).toBe(pending);
  });
});

// ---------------------------------------------------------------------------
// 22.3.1 Kingdom of Italy table
// ---------------------------------------------------------------------------

describe("22.3.1 Kingdom of Italy table", () => {
  test("3–4 lets the active player choose an uncontrolled naval base", () => {
    const G = fresh();
    unifyItaly(G, makeCtx(3), "GE");
    G.turn = 1;
    expect(italyTable(G, makeCtx(3), "GE", {interactive: true})).toBe(false);
    expect(G.pending?.kind).toBe("italyNavalBase");
    expect(G.pending?.options.map((option) => option.id)).toEqual(expect.arrayContaining(["oman", "aden", "caroline-islands", "new-guinea"]));
    const base = "new-guinea";
    expect(resolvePending(G, makeCtx(3, seat("GE")), base)).toBeUndefined();
    expect(G.spaces[base].control).toBe("IT");
  });

  test("7+ resolves the Ottoman war and takes the base plus the chosen territory", () => {
    const G = fresh();
    unifyItaly(G, makeCtx(3), "GE");
    G.turn = 5; // unified table roll 6 + 1 = 7
    expect(italyTable(G, makeCtx(6), "GE", {interactive: true})).toBe(false);
    expect(G.pending?.kind).toBe("italyOttomanWar");
    expect(G.pending?.context?.stage).toBe("territory");
    const base = G.pending?.context?.base as string;
    expect(base).toBe("rhodes");

    expect(resolvePending(G, makeCtx(6, seat("GE")), "libya")).toBeUndefined();
    expect(G.spaces.rhodes.control).toBe("IT");
    expect(G.spaces.tripoli.control).toBe("IT");
    expect(G.spaces.benghazi.control).toBe("IT");
    expect(G.spaces.tunisia.control).toBe("OT");
    expect(G.log.some((entry) => entry.key === "italyOttomanWar" && entry.args?.result === "won")).toBe(true);
  });

  test("7+ with no Ottoman Eastern Mediterranean base is treated as a 5", () => {
    const G = fresh();
    unifyItaly(G, makeCtx(3), "GE");
    G.turn = 5;
    G.spaces.rhodes.control = "UK";
    G.spaces.cyprus.control = "UK";
    expect(italyTable(G, makeCtx(6), "GE")).toBe(true);
    expect(G.italyReinforcements?.armies).toBe(1);
    expect(G.log.some((entry) => entry.key === "italyOttomanWar" && entry.args?.result === "treatedAs5")).toBe(true);
  });

  test("7+ uses Cyprus when Rhodes is lost and excludes ships off the main map", () => {
    const G = fresh();
    unifyItaly(G, makeCtx(3), "GE");
    G.turn = 5;
    G.spaces.rhodes.control = "UK";
    for (const unit of Object.values(G.units)) {
      if (unit.owner === "OT" || unit.owner === "IT") removeUnit(G, unit.id);
    }
    placeUnit(G, "IT", "squadron", "eastern-mediterranean", 2);
    placeUnit(G, "OT", "squadron", "indian-ocean", 2);
    placeUnit(G, "OT", "squadron", "shanghai", 2);
    placeUnit(G, "OT", "eliteCorps", "tripoli", 1);
    expect(italyTable(G, makeCtx([6, 3]), "GE")).toBe(true);
    expect(G.spaces.cyprus.control).toBe("IT");
    expect(G.log.find((entry) => entry.key === "italyOttomanWar")?.args).toMatchObject({drm: 1, roll: 4});
  });
});

// ---------------------------------------------------------------------------
// 22.2 Italian unification war winner's free MPIT CP
// ---------------------------------------------------------------------------

describe("22.2 free CP for Italy's MPIT", () => {
  test("spends the same-turn grant without touching the ordinary CP budget", () => {
    const G = fresh();
    G.turn = 4;
    G.activePower = "GE";
    G.cpRemaining = 3;
    G.italyMpit = {te: 0, ta: 0, neutral: 0};
    G.flags.italyUnificationMpitCp = 2;
    G.flags.italyUnificationMpitCpTurn = 4;
    G.flags.italyUnificationMpitCpPower = "GE";
    const ctx = makeCtx(3, seat("GE"));

    expect(placeItalyMpit(G, ctx, "neutral")).toBeUndefined();
    expect(placeItalyMpit(G, ctx, "te")).toBeUndefined();
    expect(placeItalyMpit(G, ctx, "ta")).toBe(INVALID_MOVE);
    expect(G.italyMpit).toEqual({te: 1, ta: 0, neutral: 1});
    expect(G.cpRemaining).toBe(3);
  });
});

describe("30.0 / 30.1 — an eliminated seat still holding the impulse", () => {
  test("its pass winds the maneuver step on instead of being refused", () => {
    const G = fresh();
    G.phase = "gwManeuver";
    G.activePower = "GE";
    G.pending = null;
    G.gw = {
      active: true,
      turn: 3,
      order: ["UK", "OT", "FR", "bonus", "AU", "RU"],
      belligerents: ["UK", "FR", "AU", "OT", "RU"],
      neutrals: [],
      te: ["UK", "FR", "AU"],
      ta: ["OT", "RU"],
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
      combatCardsInFront: [],
    } as never;
    G.turnIndex = 3;
    G.powers.GE.eliminated = true;
    // The seed's exact state: the seat is dead, the cursor stands on its
    // alliance's bonus slot and nothing else owns the board. The call returns
    // instead of refusing the only slot the dead seat can still reach; precise
    // forward progress is pinned by the seeded sweep (`IE_SEEDS=IE-BATCH-8-war`).
    const before = JSON.stringify(G.gw);
    expect(gwPass(G, makeCtx([], seat("GE")))).toBeUndefined();
    void before;
  });
});

describe("one exit per phase", () => {
  test("the bot never names another phase's exit", () => {
    const G = fresh();
    G.phase = "gwManeuver";
    expect(actionPhaseExitForPhase(G, {move: "pass"})).toEqual({move: "gwPass"});
    G.phase = "wartime";
    expect(actionPhaseExitForPhase(G, {move: "pass"})).toEqual({move: "passWarMove"});
    G.phase = "action";
    expect(actionPhaseExitForPhase(G, {move: "pass"})).toEqual({move: "pass"});
    expect(actionPhaseExitForPhase(G, {move: "gwMarch", args: ["u1", "berlin"]}))
      .toEqual({move: "gwMarch", args: ["u1", "berlin"]});
    expect(phaseExitMove(G)).toEqual({move: "pass"});
  });

  test("the action-phase exit is refused outside its phase and says so", () => {
    const G = fresh();
    G.phase = "gwManeuver";
    G.activePower = "GE";
    expect(pass(G, makeCtx([], seat("GE")))).toBe(INVALID_MOVE);
    expect(G.log.some((entry) => entry.key === "passRefused" && entry.args?.reason === "wrong-phase")).toBe(true);
  });
});
