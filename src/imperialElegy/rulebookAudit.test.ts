import type {Ctx} from "boardgame.io";
import {confirmReview} from "./testing/confirmReview";
import {INVALID_MOVE} from "boardgame.io/core";
import {POWERS, Power} from "./types";
import {CARDS} from "./constant/cards.data";
import {setupImperialElegy} from "./engine/setup";
import {endGreatWar, italyTable, outbreakGreatWar} from "./engine/greatWar";
import {applyTreaty, canApplyTreaty, classifyVictory, createWarState, joinWarAsAlly, minorTruceRivals, recordItalyKnockout} from "./engine/limitedWar";
import {ensureStateDefaults} from "./engine/migrations";
import {recomputeTracks, setSpaceControl} from "./engine/rules";
import {finishScenario, gameOutcome, resolveAutoVictory, scoreGame} from "./engine/victory";
import {ImperialElegyGameDef} from "./game";
import {callWarAlly, callWarMinor, canPassNow, cpChain, industrialize, pass, playCard, resolvePending, resolveWar, useCpChain} from "./moves";

const ctx = (power: Power = "GE"): Ctx => ({
  playerID: String(POWERS.indexOf(power)), turn: 1, phase: "action",
  random: {Die: () => 6},
  events: {setPhase: jest.fn(), setActivePlayers: jest.fn(), endGame: jest.fn(), endTurn: jest.fn()},
} as unknown as Ctx);

const fresh = () => {
  const state = setupImperialElegy(ctx());
  state.phase = "action";
  state.activePower = "GE";
  state.pending = null;
  return state;
};

test("2.2.4 actual control ends a move after settlement even with a higher VP rival", () => {
  const state = fresh();
  state.powers.FR.vp = 100;
  // 3.2.1 classifies GE's keys by a continuous land path to Berlin. Control a
  // connected set of 14 keys so Vienna is the fifteenth and final one.
  for (const space of [
    "berlin", "silesia", "pomerania", "prussia", "westphalia",
    "hanover", "saxony", "bavaria", "schleswig-holstein",
    "bohemia", "galicia", "tyrol", "hungary", "croatia",
  ] as const) {
    setSpaceControl(state, space, "GE");
  }
  recomputeTracks(state);
  expect(state.powers.GE.territorialKeys).toBe(14);
  state.spaces.vienna.occupiedBy = "GE";
  expect(resolveAutoVictory(state)).toBe(false);
  state.war = createWarState(state, "GE", "AU", "conquest", ["vienna"], 2);
  setSpaceControl(state, "vienna", "GE");
  const afterMove = ImperialElegyGameDef.phases!.wartime.turn!.onMove!;
  afterMove(state, ctx());
  expect(state.result).toBeFalsy();
  state.war = null;
  afterMove(state, ctx());
  expect(state.result).toMatchObject({reason: "autoVictory:GE", winners: ["GE"]});
  expect(state.phase).toBe("gameOver");
});

test("tutorial has no winner in either game outcome", () => {
  const state = setupImperialElegy(ctx(), {scenario: "tutorial1850"});
  finishScenario(state, ctx());
  expect(gameOutcome(state)).toEqual({reason: "tutorialNoVp", winners: []});
  expect(ImperialElegyGameDef.endIf!(state, ctx())).toEqual(gameOutcome(state));
});

test("No GW equal alliance totals leave the framework winner absent", () => {
  const state = fresh();
  outbreakGreatWar(state, ctx(), "GE", "audit");
  while (state.settlementReviews?.length) confirmReview(state, ctx());
  state.noGw = true;
  Object.assign(state.gw!, {te: ["FR", "UK"], ta: ["GE", "AU"], neutrals: ["RU", "OT"]});
  for (const power of POWERS) Object.assign(state.powers[power], {vp: 0, goals: [], stability: 4});
  finishScenario(state, ctx());
  expect(gameOutcome(state)).toEqual({reason: "noGw:tie", winners: []});
});

test("a pass cannot reset manpower from the board while checking victory", () => {
  const state = fresh();
  state.powers.GE.hand = [];
  state.powers.OT.manpower = 3;
  state.powers.UK.secondaryManpower = 2;
  expect(pass(state, ctx())).toBeUndefined();
  expect(state.powers.OT.manpower).toBe(3);
  expect(state.powers.UK.secondaryManpower).toBe(2);
});

test.each([
  {turn: 1, neutral: 9, expected: ["FR", "UK"]},
  {turn: 4, neutral: 8, expected: ["FR", "UK", "AU", "OT"]},
  {turn: 5, neutral: 8, expected: ["AU", "OT"]},
])("2.2.2 / 2.3 compare living members and team scores at turn $turn", ({turn, neutral, expected}) => {
  const state = fresh();
  outbreakGreatWar(state, ctx(), "GE", "audit");
  Object.assign(state.gw!, {te: ["FR", "UK", "RU"], ta: ["GE"], neutrals: ["AU", "OT"], turn});
  for (const power of POWERS) {
    Object.assign(state.powers[power], {vp: 0, goals: [], stability: 4, eliminated: power === "RU"});
  }
  state.powers.RU.vp = 100;
  state.powers.FR.vp = 8;
  state.powers.AU.vp = state.powers.OT.vp = neutral;
  endGreatWar(state, ctx(), "onePower");
  expect(state.result?.winners).toEqual(expected);
  expect(state.result?.breakdown?.FR).toMatchObject({gwVictoryBonus: 4 - turn, total: 12 - turn});
  expect(state.result?.breakdown?.RU.gwVictoryBonus).toBe(0);
  expect(state.scores).toEqual(scoreGame(state).scores);
});

test("3.4.1 occupation alone leaves the strait unchanged and control follows Istanbul both ways", () => {
  const state = fresh();
  state.spaces.istanbul.occupiedBy = "RU";
  expect(state.spaces.dardanelles.control).toBe("OT");
  state.spaces.dardanelles.occupiedBy = "FR";
  setSpaceControl(state, "istanbul", "RU");
  expect(state.spaces.dardanelles).toMatchObject({control: "RU", occupiedBy: null});
  setSpaceControl(state, "istanbul", "OT");
  expect(state.spaces.dardanelles.control).toBe("OT");
});

test.each(["cp", "chain", "industry"])("12.0 %s card play reopens a passed seat", (mode) => {
  const state = fresh();
  for (const power of POWERS) state.powers[power].hand = [];
  state.powers.GE.hand = ["IE-A043"];
  state.powers.UK.hand = ["IE-A061"];
  expect(pass(state, ctx())).toBeUndefined();
  expect(state.activePower).toBe("UK");
  expect(playCard(state, ctx("UK"), "IE-A043", "cp")).toBe(INVALID_MOVE);
  expect(state.passed).toEqual(["GE"]);
  if (mode === "cp") {
    expect(playCard(state, ctx("UK"), "IE-A061", "cp")).toBeUndefined();
    expect(pass(state, ctx("UK"))).toBeUndefined();
  } else {
    expect((mode === "chain" ? cpChain : industrialize)(state, ctx("UK"), "IE-A061")).toBeUndefined();
  }
  expect(state.passed).toEqual([]);
  expect(state.activePower).toBe("GE");
  const last = ctx();
  expect(pass(state, last)).toBeUndefined();
  if (mode === "chain") {
    // 12.14: UK's empty hand still holds the chained card, so UK is not skipped.
    expect(state.activePower).toBe("UK");
    const ukLast = ctx("UK");
    expect(pass(state, ukLast)).toBeUndefined();
    expect(ukLast.events!.setPhase).toHaveBeenCalledWith("end");
  } else {
    expect(last.events!.setPhase).toHaveBeenCalledWith("end");
  }
});

test("12.14 / 25.1 outbreak discards the parked chain and clears both spending windows", () => {
  const state = fresh();
  state.powers.GE.cpChain = ["IE-A043"];
  state.powers.GE.flags.cpChainSpent = true;
  state.flags.cpChainActive = true;
  outbreakGreatWar(state, ctx(), "GE", "audit");
  expect(state.powers.GE.cpChain).toEqual([]);
  expect(state.discard).toContain("IE-A043");
  expect(state.flags.cpChainActive).toBeUndefined();
  expect(state.powers.GE.flags.cpChainSpent).toBeUndefined();
});

test("12.0 response and combat cards count against both pass limits", () => {
  const state = fresh();
  state.powers.GE.hand = ["IE-A023", "IE-A043"];
  state.powers.UK.hand = [...state.powers.GE.hand];
  expect(pass(state, ctx())).toBe(INVALID_MOVE);
  expect(canPassNow(state, "UK")).toBe(true);
  state.powers.UK.hand.push("IE-A023");
  expect(canPassNow(state, "UK")).toBe(false);
});

test.each([true, false])("12.14 a spent chain only blocks its owner, legacy = %s", (legacy) => {
  const state = fresh();
  state.powers.GE.cpChain = ["IE-A023"];
  state.powers.GE.hand = ["IE-A061", "IE-A043"];
  state.powers.UK.cpChain = ["IE-A042"];
  state.powers.UK.hand = ["IE-A021"];
  if (legacy) {
    Object.assign(state.flags, {cpChainSpent: true, cpChainPower: "GE"});
    ensureStateDefaults(state);
  } else {
    expect(useCpChain(state, ctx(), "IE-A061")).toBeUndefined();
    expect(pass(state, ctx())).toBeUndefined();
  }
  state.activePower = "GE";
  expect(useCpChain(state, ctx(), "IE-A043")).toBe(INVALID_MOVE);
  state.activePower = "UK";
  expect(useCpChain(state, ctx("UK"), "IE-A021")).toBeUndefined();
  expect(state.powers.GE.flags.cpChainSpent).toBe(true);
  expect(state.powers.UK.flags.cpChainSpent).toBe(true);
});

const warState = () => {
  const state = fresh();
  state.phase = "wartime";
  state.war = createWarState(state, "GE", "AU", "conquest", ["bohemia"], 2);
  state.war.status = "alliance";
  state.war.defenderAllies = ["RU"];
  state.spaces.moscow.occupiedBy = "GE";
  return state;
};

test("13.5 / 14.0 a new truce with a secondary opponent invalidates acceptance", () => {
  const state = warState();
  state.powers.GE.alliance = state.powers.FR.alliance = "taAligned";
  const card = CARDS.actions.find((entry) => entry.type === "event")!.id;
  state.powers.FR.hand = [card];
  state.persistent["scenarioTruce:GE:FR"] = 1;
  expect(callWarAlly(state, ctx(), "FR")).toBeUndefined();
  state.persistent["scenarioTruce:RU:FR"] = 1;
  expect(resolvePending(state, ctx("FR"), "accept")).toBe(INVALID_MOVE);
  expect(joinWarAsAlly(state, state.war, "GE", "FR").reason).toBe("truce");
  expect(state.powers.FR.hand).toEqual([card]);
  expect(resolvePending(state, ctx("FR"), "refuse")).toBeUndefined();
  expect(state.war!.attackerAllies).toEqual([]);
});

test("16.3 / 22.3.1 Italian participation and the Kingdom table share the same truce", () => {
  const state = warState();
  state.persistent.italyUnified = true;
  state.spaces.rome.control = "IT";
  state.spaces.rome.ally = "GE";
  const old = createWarState(state, "FR", "OT", "conquest", ["syria"], 2);
  old.attackerMinors = ["Italy"];
  old.defenderAllies = ["RU"];
  old.status = "done";
  state.wars = [old];
  expect(callWarMinor(state, ctx(), "Italy")).toBe(INVALID_MOVE);
  expect(minorTruceRivals(state, "OT")).toContain("Italy");
  recordItalyKnockout(state, old, "defender", "OT");
  expect(old.attackerMinors).toEqual([]);
  expect(minorTruceRivals(state, "OT")).toContain("Italy");
  state.turn = 5;
  italyTable(state, ctx(), "GE");
  expect(state.log.some((entry) => entry.args?.reason === "truce")).toBe(true);
  old.truceTurns = 0;
  expect(callWarMinor(state, ctx(), "Italy")).toBeUndefined();
});

test("16.2 a non-primary opponent can receive only one ordinary option", () => {
  const state = warState();
  const war = state.war!;
  war.victor = "attacker";
  state.spaces.bavaria.ally = "RU";
  const victory = classifyVictory(state, war);
  expect(canApplyTreaty(state, war, victory, {option: "warReparations", target: "UK"}).ok).toBe(false);
  expect(applyTreaty(state, war, victory, {option: "warReparations", target: "RU"}).applied).toBe(true);
  expect(canApplyTreaty(state, war, victory, {option: "realignment", target: "RU", minor: "Bavaria"}).issues)
    .toContainEqual(expect.objectContaining({code: "non-primary-cap"}));
});

test("16.1.4 an explicit treaty cannot settle a negotiated ally concession without consent", () => {
  const state = warState();
  const war = state.war!;
  war.status = "maneuver";
  war.peace = {kind: "negotiated", conceding: "defender"};
  expect(resolveWar(state, ctx(), [{option: "warReparations", target: "RU"}])).toBe(INVALID_MOVE);
  expect(state.war).toBe(war);
  expect(war.treaties).toEqual([]);
  expect(state.wars).toHaveLength(0);
});

test.each(["accept", "decline"])("16.1.4 a negotiated ally concession waits for the ally to %s", (answer) => {
  const state = warState();
  const war = state.war!;
  war.status = "maneuver";
  war.peace = {kind: "negotiated", conceding: "defender"};
  const victory = classifyVictory(state, war, {negotiatedPeace: "defender"});
  expect(canApplyTreaty(state, war, victory, {option: "warReparations", target: "RU"}).ok).toBe(false);
  expect(resolveWar(state, ctx())).toBeUndefined();
  expect(resolvePending(state, ctx(), "warReparations#RU")).toBeUndefined();
  expect(state.pending?.power).toBe("RU");
  expect(resolvePending(state, ctx("AU"), answer)).toBe(INVALID_MOVE);
  expect(war.treaties).toEqual([]);
  expect(resolvePending(state, ctx("RU"), answer)).toBeUndefined();
  if (answer === "accept") expect(war.treaties).toEqual(["warReparations"]);
  else {
    expect(war.treaties).toEqual([]);
    expect(state.pending?.power).toBe("GE");
    expect(resolvePending(state, ctx(), "done")).toBeUndefined();
  }
});
