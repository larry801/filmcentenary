/**
 * The war-operation model is the single derivation the fixed guide bar, the seat
 * strip and the War page share: stage, responsible seat, budget, primary
 * operation and blocked reasons. These tests pin the engine gates to it, so a
 * new restriction cannot appear on the board without the guide explaining it.
 */
import type {Ctx} from "boardgame.io";
import {setupImperialElegy} from "../engine/setup";
import {placeUnit} from "../engine/effects";
import {createWarState} from "../engine/limitedWar";
import {beginGwImpulse} from "../engine/gwImpulse";
import {EXHAUSTION_CARD} from "../engine/characteristics";
import type {ImperialElegyState, Power} from "../types";
import {limitedWarGates, warGate, warOperationState, warRestrictionText, warNextStepHint} from "./warOperations";

const ctx = {
  random: {Die: () => 1, Number: () => 1, Shuffle: (a: unknown[]) => a},
  events: {setActivePlayers: () => undefined, setPhase: () => undefined, endGame: () => undefined, endTurn: () => undefined},
  turn: 1,
  phase: "wartime",
} as unknown as Ctx;

const limited = (): ImperialElegyState => {
  const G = setupImperialElegy(ctx);
  G.phase = "wartime";
  G.activePower = "GE";
  G.pending = null;
  G.battle = null;
  G.war = createWarState(G, "GE", "FR", "conquest", ["alsace-lorraine"], 3);
  G.war.budgets.GE = 3;
  G.war.budgets.FR = 2;
  return G;
};

const greatWar = (): ImperialElegyState => {
  const G = setupImperialElegy(ctx);
  G.phase = "gwManeuver";
  G.activePower = "GE";
  G.pending = null;
  G.battle = null;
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
    ...({impulse: {power: "GE", turn: 1, index: 0, serial: 1, acted: false}} as never),
  };
  G.powers.GE.gwBudget = 3;
  G.powers.FR.gwBudget = 2;
  G.powers.GE.gwCard = null;
  return G;
};

describe("limited war operation model", () => {
  test("the war-aim step belongs to the attacker and offers no phase advance", () => {
    const G = limited();
    const state = warOperationState(G, "GE");
    expect(state.kind).toBe("limited");
    expect(state.stage).toBe("warAim");
    expect(state.responsible).toBe("GE");
    expect(state.budget).toBe(3);
    expect(state.primary).toBeNull();
    expect(state.gates.every((gate) => !gate.visible && !gate.enabled)).toBe(true);
  });

  test("defense preparation hands responsibility to the player defender", () => {
    const G = limited();
    G.war!.status = "alliance";
    G.war!.defenderSetupDone = false;
    const defender = warOperationState(G, "FR");
    expect(defender.responsible).toBe("FR");
    expect(warGate(defender, "finishWarDefense")).toMatchObject({visible: true, enabled: true});
    expect(warGate(defender, "startWarManeuver")?.visible).toBe(false);

    const attacker = warOperationState(G, "GE");
    expect(attacker.responsible).toBe("FR");
    expect(warGate(attacker, "startWarManeuver")).toMatchObject({
      visible: true, enabled: false, restriction: "defenderSetupOpen",
    });
    expect(attacker.restrictions).toContainEqual({key: "startWarManeuver", restriction: "defenderSetupOpen"});
    expect(warRestrictionText("zh_CN", "defenderSetupOpen")).toContain("防守准备");
    expect(warNextStepHint("zh_CN", attacker)).toContain("下一步");
  });

  test("once the defender finishes, the attacker may start maneuver", () => {
    const G = limited();
    G.war!.status = "alliance";
    G.war!.defenderSetupDone = true;
    const attacker = warOperationState(G, "GE");
    expect(attacker.responsible).toBe("GE");
    expect(warGate(attacker, "startWarManeuver")).toMatchObject({visible: true, enabled: true});
    expect(warGate(warOperationState(G, "FR"), "finishWarDefense")?.visible).toBe(false);
  });

  test("a lone non-player defender lets the attacker start maneuver directly", () => {
    const G = setupImperialElegy(ctx);
    G.phase = "wartime";
    G.activePower = "GE";
    G.pending = null;
    G.battle = null;
    G.war = createWarState(G, "GE", "Denmark" as Power, "conquest", ["schleswig-holstein"], 2, {
      minor: {minor: "Denmark", ally: null},
    });
    G.war.status = "alliance";
    const state = warOperationState(G, "GE");
    expect(state.responsible).toBe("GE");
    expect(warGate(state, "startWarManeuver")).toMatchObject({visible: true, enabled: true});
    expect(warGate(state, "finishWarDefense")?.visible).toBe(false);
  });

  test("a high-budget impulse blocks the pass and names the next legal step", () => {
    const G = limited();
    G.war!.status = "maneuver";
    G.war!.initiative = ["GE", "FR"];
    G.war!.passed = [];
    G.war!.budgets.GE = 3;
    placeUnit(G, "GE", "army", "berlin", 2);
    const state = warOperationState(G, "GE");
    expect(state.viewerHoldsImpulse).toBe(true);
    expect(warGate(state, "passWar")).toMatchObject({visible: true, enabled: false, restriction: "warBudget"});
    expect(state.primary).toBe("passWar");
    expect(warRestrictionText("en", "warBudget")).toContain("2 CP");
    expect(warNextStepHint("en", state)).toContain("Next:");
  });

  test("a budget of 2 or less allows the pass with the spent-impulse label", () => {
    const G = limited();
    G.war!.status = "maneuver";
    G.war!.initiative = ["GE", "FR"];
    G.war!.passed = [];
    G.war!.budgets.GE = 2;
    const fresh = warOperationState(G, "GE");
    expect(warGate(fresh, "passWar")).toMatchObject({visible: true, enabled: true});
    G.powers.GE.flags.warCpSpentThisImpulse = true;
    expect(warOperationState(G, "GE")).toMatchObject({stage: "maneuver", viewerHoldsImpulse: true});
  });

  test("all belligerents passed opens the settlement and hides the pass", () => {
    const G = limited();
    G.war!.status = "maneuver";
    G.war!.initiative = ["GE", "FR"];
    G.war!.passed = ["GE", "FR"];
    const state = warOperationState(G, "GE");
    expect(state.allPassed).toBe(true);
    expect(warGate(state, "passWar")?.visible).toBe(false);
    expect(warGate(state, "resolveWar")).toMatchObject({visible: true, enabled: true});
    expect(state.primary).toBe("resolveWar");
  });

  test("the victory step also resolves through the resolve action", () => {
    const G = limited();
    G.war!.status = "victory";
    const state = warOperationState(G, "GE");
    expect(warGate(state, "resolveWar")).toMatchObject({visible: true, enabled: true});
    expect(state.primary).toBe("resolveWar");
    // Widened dispatch does not make a non-belligerent seat a settler.
    expect(warGate(warOperationState(G, "AU"), "resolveWar")).toMatchObject({visible: true, enabled: false});
  });

  test("a non-belligerent gets no gate and a spectator sees only the public state", () => {
    const G = limited();
    G.war!.status = "alliance";
    G.war!.defenderSetupDone = false;
    expect(limitedWarGates(G, "AU").every((gate) => !gate.visible)).toBe(true);
    const spectator = warOperationState(G, null);
    expect(spectator.responsible).toBe("FR");
    expect(spectator.budget).toBe(2);
    expect(spectator.gates.every((gate) => !gate.visible)).toBe(true);
    expect(spectator.viewerBudget).toBeNull();
  });
});

describe("Great War operation model", () => {
  test("planning offers the maneuver start to every seat", () => {
    const G = greatWar();
    G.phase = "gwPlanning";
    const state = warOperationState(G, "FR");
    expect(state.kind).toBe("greatwar");
    expect(state.stage).toBe("gwPlanning");
    expect(warGate(state, "endGwPlanning")).toMatchObject({visible: true, enabled: true});
    expect(state.primary).toBe("endGwPlanning");
  });

  test("an impulse that still owes a budget action blocks the pass with the engine reason", () => {
    const G = greatWar();
    G.powers.GE.gwBudget = 5;
    beginGwImpulse(G, "GE");
    const state = warOperationState(G, "GE");
    expect(warGate(state, "gwPass")).toMatchObject({visible: true, enabled: false, restriction: "mustAct"});
    expect(state.restrictions).toContainEqual({key: "gwPass", restriction: "mustAct"});
    expect(warRestrictionText("en", "mustAct")).toContain("war-budget CP");
  });

  test("a completed or affordable impulse may pass", () => {
    const G = greatWar();
    G.powers.GE.gwBudget = 1;
    beginGwImpulse(G, "GE");
    const state = warOperationState(G, "GE");
    expect(warGate(state, "gwPass")).toMatchObject({visible: true, enabled: true});
    expect(state.primary).toBe("gwPass");
    G.powers.GE.gwBudget = 5;
    G.gw!.impulse = {power: "GE", turn: 1, index: 0, serial: 1, acted: true, budgetAction: "deploy"};
    expect(warGate(warOperationState(G, "GE"), "gwPass")).toMatchObject({enabled: true});
  });

  test("mandatory Exhaustion and a pending card bonus are named, not hidden", () => {
    const G = greatWar();
    G.powers.GE.gwCard = EXHAUSTION_CARD;
    G.powers.GE.gwBudget = 5;
    beginGwImpulse(G, "GE");
    expect(warGate(warOperationState(G, "GE"), "gwPass")).toMatchObject({enabled: false, restriction: "exhaustion"});
    G.powers.GE.gwCard = null;
    G.gw!.impulse!.bonusPending = true;
    expect(warGate(warOperationState(G, "GE"), "gwPass")).toMatchObject({enabled: false, restriction: "bonusPending"});
  });

  test("the US/Italian major impulse reads that major's budget", () => {
    const G = greatWar();
    G.flags.gwAllyImpulse = "US";
    G.gw!.usIn = true;
    G.gw!.usBudget = 4;
    const state = warOperationState(G, "GE");
    expect(state.specialImpulse).toBe("US");
    expect(state.budget).toBe(4);
    expect(state.impulseBudget).toBe(4);
  });

  test("winter is automatic and has no phase operation", () => {
    const G = greatWar();
    G.phase = "gwWinter";
    const state = warOperationState(G, "GE");
    expect(state.kind).toBe("greatwar");
    expect(state.stage).toBe("gwWinter");
    expect(state.primary).toBeNull();
    expect(state.gates.every((gate) => !gate.visible)).toBe(true);
  });
});

describe("war operation details shared with the guide and the War page", () => {
  test("a fixed-aim declaration carries its card and the defender-role flags", () => {
    const G = limited();
    G.war!.status = "alliance";
    G.war!.defenderSetupDone = false;
    G.war!.declarationCard = "IE-BISMARCK" as never;
    const defender = warOperationState(G, "FR");
    expect(defender).toMatchObject({
      declarationCard: "IE-BISMARCK",
      viewerIsBelligerent: true,
      viewerIsPrincipal: true,
      defenderSetupOpen: true,
    });
    // A non-belligerent reads the same public stage but is no belligerent/principal.
    const neutral = warOperationState(G, "AU");
    expect(neutral).toMatchObject({viewerIsBelligerent: false, viewerIsPrincipal: false, defenderSetupOpen: true});
    expect(neutral.responsible).toBe("FR");
    // A spectator has no role at all.
    expect(warOperationState(G, null)).toMatchObject({
      viewerIsBelligerent: false, viewerIsPrincipal: false, declarationCard: "IE-BISMARCK",
    });
  });

  test("a lone non-player defender leaves defense setup closed", () => {
    const G = setupImperialElegy(ctx);
    G.phase = "wartime";
    G.activePower = "GE";
    G.pending = null;
    G.battle = null;
    G.war = createWarState(G, "GE", "Denmark" as Power, "conquest", ["schleswig-holstein"], 2, {
      minor: {minor: "Denmark", ally: null},
    });
    G.war.status = "alliance";
    const state = warOperationState(G, "GE");
    expect(state.defenderSetupOpen).toBe(false);
    expect(state.responsible).toBe("GE");
    expect(warGate(state, "startWarManeuver")).toMatchObject({visible: true, enabled: true});
  });

  test("outside a war the new fields stay neutral", () => {
    const G = setupImperialElegy(ctx);
    G.phase = "action";
    G.pending = null;
    const state = warOperationState(G, "GE");
    expect(state).toMatchObject({
      kind: "none", declarationCard: null, viewerIsBelligerent: false,
      viewerIsPrincipal: false, defenderSetupOpen: false,
    });
  });
});

describe("war operation details keep Great War exceptions explicit", () => {
  test("a high-budget GW counter-move is blocked and the guide names the next step", () => {
    const G = greatWar();
    G.powers.GE.gwBudget = 5;
    beginGwImpulse(G, "GE");
    const state = warOperationState(G, "GE");
    expect(warGate(state, "gwPass")).toMatchObject({enabled: false, restriction: "mustAct"});
    expect(state.restrictions).toContainEqual({key: "gwPass", restriction: "mustAct"});
    expect(state.primary).toBe("gwPass");
    expect(warRestrictionText("zh_CN", "mustAct")).toContain("战争预算");
  });

  test("a finished maneuver offers the whole-table turn end before the pass", () => {
    const G = greatWar();
    G.powers.GE.gwBudget = 0;
    G.powers.FR.gwBudget = 0;
    G.gw!.usIn = true;
    G.gw!.usBudget = 0;
    G.gw!.italyIn = true;
    G.gw!.italyBudget = 0;
    beginGwImpulse(G, "GE");
    const state = warOperationState(G, "GE");
    expect(warGate(state, "gwEndTurn")).toMatchObject({visible: true, enabled: true});
    expect(state.primary).toBe("gwEndTurn");
  });

  test("a neutral event impulse keeps the stage's gate open but hands play to the event window", () => {
    const G = greatWar();
    G.gw!.neutralImpulses = [{power: "GE", turn: 1, slot: 0} as never];
    G.powers.GE.gwBudget = 2;
    const state = warOperationState(G, "GE");
    expect(state.kind).toBe("greatwar");
    expect(state.stage).toBe("gwManeuver");
    expect(state.responsible).toBe("GE");
    // `nextStep` (the guide) owns the neutral-event shortcut: play a GW event or keep
    // the card, not end the impulse. The shared gate stays the engine's own check.
    G.powers.GE.gwBudget = 5;
    expect(warGate(warOperationState(G, "GE"), "gwPass")?.visible).toBe(true);
  });
});
