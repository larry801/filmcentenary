/**
 * Rule 28.1.2 / 28.1.5 — land battles and movement in trench battle spaces.
 * 28.1.2: only units already in a trench battle space may initiate a battle
 * there (a same-space battle, from === to, is the intra-space trench battle);
 * adjacent armies cannot.  28.1.5: march/rail may enter and leave a marker space,
 * the first space left must not be enemy controlled/occupied unless it also has a
 * marker, and a side that completely vacates removes the marker while the opponent occupies.
 */

import type {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import type {GreatWarState, ImperialElegyState} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {placeUnit, removeUnit} from "./engine/effects";
import {landUnitsIn} from "./engine/rules";
import {planNavalTransport} from "./engine/navalMovement";
import {navalTransport} from "./moves";
import {beginLandBattle, chooseSupport, finishBattle, setTrenchBattleMarker} from "./engine/combat";
import {beginGwTurn, performGwManeuver} from "./engine/greatWarFlow";
import {landBattle, resolvePending} from "./moves";

const makeCtx = (dice: number[] = [], playerID: string | null = "0"): Ctx => {
  let index = 0;
  return {
    playerID,
    random: {
      Die: (_sides: number) => dice[Math.min(index++, dice.length - 1)] ?? 3,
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

const fresh = (): ImperialElegyState => setupImperialElegy(makeCtx());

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
  combatCardsInFront: [],
});

const clearLand = (G: ImperialElegyState, space: string): void => {
  for (const unit of [...landUnitsIn(G, space)]) removeUnit(G, unit.id);
};

/** Strip every land unit off the map, so a fixture's battle has no stray support. */
const clearAllLand = (G: ImperialElegyState): void => {
  for (const space of Object.keys(G.spaces)) clearLand(G, space);
};

/** GW fixture with no dealt combat cards, so battle windows stay closed. */
const gw = (turn: number): {G: ImperialElegyState; ctx: Ctx} => {
  const G = fresh();
  G.gw = gwState(turn);
  G.phase = "gwPlanning";
  const ctx = makeCtx([6, 1, 3]);
  beginGwTurn(G, ctx);
  for (const power of POWERS) G.powers[power].gwCard = null;
  G.gw.combatCardsInFront = [];
  G.flags.gwFaceupCombat = "";
  return {G, ctx};
};

const finishSupportWindows = (G: ImperialElegyState, ctx: Ctx): void => {
  let guard = 0;
  while (G.pending?.kind === "combatSupport" && guard++ < 6) {
    G.pending = null;
    chooseSupport(G, ctx, "done");
  }
};

/** Answer the deterministic loss/retreat choices so a fixture reaches `finishBattle`. */
const drainBattleDecisions = (G: ImperialElegyState, ctx: Ctx): void => {
  let guard = 0;
  while (G.pending !== null && guard++ < 12) {
    if (G.pending.kind !== "combatLosses" && G.pending.kind !== "combatRetreat") return;
    resolvePending(G, ctx, G.pending.options[0].id);
  }
};

const maneuverFixture = (): {G: ImperialElegyState; ctx: Ctx} => {
  const {G, ctx} = gw(1);
  G.phase = "gwManeuver";
  G.activePower = "GE";
  G.turnIndex = 0;
  G.powers.GE.gwBudget = 6;
  G.powers.GE.flags.gwActionsThisImpulse = 0;
  G.powers.GE.flags.passedGw = false;
  return {G, ctx};
};

// 28.1.2 battle initiation

describe("28.1.2 trench battle space initiation", () => {
  test("an adjacent army cannot attack into a space with a trench battle marker", () => {
    const {G, ctx} = gw(1);
    clearLand(G, "berlin");
    clearLand(G, "saxony");
    placeUnit(G, "GE", "army", "berlin", 2);
    placeUnit(G, "FR", "army", "saxony", 2);
    setTrenchBattleMarker(G, "saxony", "deadlock", 1);
    expect(beginLandBattle(G, ctx, "GE", "berlin", "saxony")).toBeNull();
    expect(G.battle).toBeNull();
  });

  test("the live land battle move refuses the adjacent attack without spending the GW budget", () => {
    const {G, ctx} = maneuverFixture();
    clearLand(G, "berlin");
    clearLand(G, "saxony");
    placeUnit(G, "GE", "army", "berlin", 2);
    placeUnit(G, "FR", "army", "saxony", 2);
    setTrenchBattleMarker(G, "saxony", "deadlock", 1);
    const budget = G.powers.GE.gwBudget!;
    expect(landBattle(G, makeCtx([], "0"), "berlin", "saxony")).toBe(INVALID_MOVE);
    expect(G.battle).toBeNull();
    expect(G.powers.GE.gwBudget).toBe(budget);
  });

  test("units already in the space may attack there (same-space battle)", () => {
    const {G, ctx} = gw(1);
    clearLand(G, "saxony");
    clearLand(G, "berlin");
    placeUnit(G, "GE", "army", "saxony", 2);
    placeUnit(G, "FR", "army", "saxony", 2);
    setTrenchBattleMarker(G, "saxony", "deadlock", 1);
    const battle = beginLandBattle(G, ctx, "GE", "saxony", "saxony");
    expect(battle).not.toBeNull();
    expect(battle!.from).toBe("saxony");
    expect(battle!.to).toBe("saxony");
    finishSupportWindows(G, ctx);
    expect(G.battle).toBeNull();
    expect(landUnitsIn(G, "saxony").filter((unit) => unit.owner === "FR")).toHaveLength(1);
    expect(G.gw!.trenches.saxony).toBeUndefined();
  });

  test("normally the marker space cannot be attacked from outside even with a full-strength army", () => {
    const {G, ctx} = gw(1);
    clearLand(G, "saxony");
    clearLand(G, "berlin");
    placeUnit(G, "GE", "army", "berlin", 2);
    placeUnit(G, "FR", "army", "saxony", 2);
    expect(G.spaces.saxony.trench).toBeFalsy();
    const battle = beginLandBattle(G, ctx, "GE", "berlin", "saxony");
    expect(battle).not.toBeNull();
    expect(battle!.trench).toBe(true);
    finishSupportWindows(G, ctx);
  });
});

// 28.1.1 / 28.1.5 same-space battles and marker removal

describe("28.1.1 same-space trench battles", () => {
  test("a winning attacker does not expel the defender while the trench battle is Deadlocked", () => {
    const {G, ctx} = gw(1);
    clearLand(G, "saxony");
    clearLand(G, "bavaria");
    placeUnit(G, "GE", "army", "saxony", 1);
    placeUnit(G, "FR", "army", "saxony", 2);
    placeUnit(G, "FR", "army", "bavaria", 2);
    setTrenchBattleMarker(G, "saxony", "deadlock", 1);
    G.battle = {
      kind: "land", attacker: "GE", defender: "FR", from: "saxony", to: "saxony",
      mainAttack: landUnitsIn(G, "saxony").filter((u) => u.owner === "GE").map((u) => u.id),
      mainDefense: landUnitsIn(G, "saxony").filter((u) => u.owner === "FR").map((u) => u.id),
      forceOwners: {attacker: ["GE"], defender: ["FR"]},
      supportAttack: [], supportDefense: [], stage: "roll", supportSide: "attacker",
      attackerDrm: 0, defenderDrm: 0, attackerLosses: 0, defenderLosses: 0,
      decisive: false, winner: "attacker", trench: true, notes: [],
    };
    finishBattle(G, ctx);
    expect(G.battle).toBeNull();
    expect(landUnitsIn(G, "saxony").filter((unit) => unit.owner === "FR")).toHaveLength(1);
    expect(G.gw!.trenches.saxony).toBe("attacker");
    expect(G.spaces.saxony.trench?.status).toBe("attacker");
  });

  test("the advancing Attacker advantage expels the defender and ends the trench battle", () => {
    const {G, ctx} = gw(1);
    for (const space of ["saxony", "berlin", "champagne", "bavaria", "hanover"]) clearLand(G, space);
    const attacker = placeUnit(G, "GE", "army", "saxony", 2);
    const defender = placeUnit(G, "FR", "army", "saxony", 2);
    setTrenchBattleMarker(G, "saxony", "attacker", 1);
    const battleCtx = makeCtx([6, 1]);
    const battle = beginLandBattle(G, battleCtx, "GE", "saxony", "saxony");
    expect(battle).not.toBeNull();
    finishSupportWindows(G, battleCtx);
    if (G.pending?.kind === "combatRetreat") {
      expect(G.pending.power).toBe("FR");
      expect(resolvePending(G, battleCtx, G.pending.options[0].id)).toBeUndefined();
    }
    expect(G.battle).toBeNull();
    expect(G.gw!.trenches.saxony).toBeUndefined();
    expect(G.spaces.saxony.trench).toBeFalsy();
    expect(G.units[attacker.id]?.space).toBe("saxony");
    expect(G.units[defender.id]).toBeUndefined();
  });

  test("a winning defender does not expel the attacker in a Deadlock", () => {
    const {G, ctx} = gw(1);
    clearLand(G, "saxony");
    clearLand(G, "bavaria");
    const attackers = [placeUnit(G, "GE", "army", "saxony", 2), placeUnit(G, "GE", "army", "saxony", 2)];
    const defender = placeUnit(G, "FR", "army", "saxony", 2);
    placeUnit(G, "FR", "army", "bavaria", 2);
    setTrenchBattleMarker(G, "saxony", "deadlock", 1);
    G.battle = {
      kind: "land", attacker: "GE", defender: "FR", from: "saxony", to: "saxony",
      mainAttack: attackers.map((u) => u.id), mainDefense: [defender.id],
      forceOwners: {attacker: ["GE"], defender: ["FR"]},
      supportAttack: [], supportDefense: [], stage: "roll", supportSide: "attacker",
      attackerDrm: 0, defenderDrm: 0, attackerLosses: 0, defenderLosses: 0,
      decisive: false, winner: "defender", trench: true, notes: [],
    };
    finishBattle(G, ctx);
    expect(G.battle).toBeNull();
    for (const unit of attackers) expect(G.units[unit.id]?.space).toBe("saxony");
    expect(G.units[defender.id]?.space).toBe("saxony");
    expect(G.spaces.saxony.trench?.status).toBe("defender");
    expect(G.gw!.trenches.saxony).toBe("defender");
  });

  test("the defending advantage expels the attacker and ends the trench battle", () => {
    const {G, ctx} = gw(1);
    for (const space of ["saxony", "berlin", "champagne", "bavaria", "hanover"]) clearLand(G, space);
    const attacker = placeUnit(G, "GE", "army", "saxony", 2);
    const defender = placeUnit(G, "FR", "army", "saxony", 2);
    setTrenchBattleMarker(G, "saxony", "defender", 1);
    const battleCtx = makeCtx([1, 6]);
    const battle = beginLandBattle(G, battleCtx, "GE", "saxony", "saxony");
    expect(battle).not.toBeNull();
    finishSupportWindows(G, battleCtx);
    expect(G.battle).toBeNull();
    expect(G.units[attacker.id]).toBeUndefined();
    expect(G.units[defender.id]?.space).toBe("saxony");
    expect(G.spaces.saxony.trench).toBeFalsy();
    expect(G.gw!.trenches.saxony).toBeUndefined();
    expect(G.spaces.saxony.occupiedBy).toBe("FR");
  });

  test("28.1.1: the marker records the printed Attacker when the first attack creates it", () => {
    const {G, ctx} = gw(1);
    clearAllLand(G);
    placeUnit(G, "GE", "army", "berlin", 2);
    placeUnit(G, "GE", "army", "berlin", 2);
    placeUnit(G, "FR", "army", "saxony", 2);
    placeUnit(G, "FR", "army", "saxony", 2);
    expect(G.spaces.saxony.trench).toBeFalsy();
    // Attacker 6 + 4 FP vs defender 4 + 4 FP − 1 broken LoC: differential 3, the
    // Att + 3 row (1/2 plus the trench step), so both sides survive with an army.
    const battleCtx = makeCtx([6, 4]);
    const battle = beginLandBattle(G, battleCtx, "GE", "berlin", "saxony");
    expect(battle).not.toBeNull();
    finishSupportWindows(G, battleCtx);
    drainBattleDecisions(G, battleCtx);
    // 28.1.1: the successful attack into the trench space places the marker on the
    // attacker's stack, so GE is the printed Attacker from now on.
    expect(G.spaces.saxony.trench?.status).toBe("attacker");
    expect(G.spaces.saxony.trench?.attacker).toBe("GE");
    expect(G.gw!.trenches.saxony).toBe("attacker");
    expect(landUnitsIn(G, "saxony").some((unit) => unit.owner === "GE")).toBe(true);
    expect(landUnitsIn(G, "saxony").some((unit) => unit.owner === "FR")).toBe(true);
  });

  test("28.1.1: the printed Defender wins an advantageous attack and expels the printed Attacker", () => {
    const {G, ctx} = gw(1);
    clearAllLand(G);
    placeUnit(G, "FR", "army", "saxony", 2);
    placeUnit(G, "FR", "army", "saxony", 2);
    placeUnit(G, "GE", "army", "saxony", 2);
    placeUnit(G, "GE", "army", "saxony", 2);
    // FR attacked into Saxony earlier; GE holds Defender Advantage (status "defender").
    setTrenchBattleMarker(G, "saxony", "defender", 1, "FR");
    const battleCtx = makeCtx([6, 4]);
    // GE is the battle-relative attacker here, but FR is 28.1.1's printed Attacker.
    const battle = beginLandBattle(G, battleCtx, "GE", "saxony", "saxony");
    expect(battle).not.toBeNull();
    finishSupportWindows(G, battleCtx);
    drainBattleDecisions(G, battleCtx);
    expect(G.battle).toBeNull();
    // The advantaged side won, so its opponent (the printed Attacker) must leave.
    expect(landUnitsIn(G, "saxony").some((unit) => unit.owner === "FR")).toBe(false);
    expect(landUnitsIn(G, "saxony").some((unit) => unit.owner === "GE")).toBe(true);
    expect(G.spaces.saxony.trench).toBeFalsy();
    expect(G.gw!.trenches.saxony).toBeUndefined();
    expect(G.spaces.saxony.occupiedBy).toBe("GE");
  });

  test("28.1.1: the printed Defender wins while the printed Attacker holds the advantage: Deadlock, nobody leaves", () => {
    const {G, ctx} = gw(1);
    clearAllLand(G);
    placeUnit(G, "FR", "army", "saxony", 2);
    placeUnit(G, "FR", "army", "saxony", 2);
    placeUnit(G, "GE", "army", "saxony", 2);
    placeUnit(G, "GE", "army", "saxony", 2);
    // FR attacked into Saxony earlier and holds Attacker Advantage (status "attacker").
    setTrenchBattleMarker(G, "saxony", "attacker", 1, "FR");
    const battleCtx = makeCtx([6, 4]);
    const battle = beginLandBattle(G, battleCtx, "GE", "saxony", "saxony");
    expect(battle).not.toBeNull();
    finishSupportWindows(G, battleCtx);
    drainBattleDecisions(G, battleCtx);
    expect(G.battle).toBeNull();
    // The power with the advantage was forced back, which 28.1.1 calls a Deadlock:
    // the printed Attacker is not expelled (that was the pre-fix bug) and the role
    // recorded on the marker must not be overwritten by GE.
    expect(G.spaces.saxony.trench?.status).toBe("deadlock");
    expect(G.spaces.saxony.trench?.attacker).toBe("FR");
    expect(G.gw!.trenches.saxony).toBe("deadlock");
    expect(landUnitsIn(G, "saxony").some((unit) => unit.owner === "FR")).toBe(true);
    expect(landUnitsIn(G, "saxony").some((unit) => unit.owner === "GE")).toBe(true);
  });
});

// 28.1.5 march / rail movement

describe("28.1.5 naval movement and trench battle ports", () => {
  test("a land unit may be transported directly into and out of a trench battle port", () => {
    const {G, ctx} = maneuverFixture();
    clearLand(G, "picardy");
    // A German army and squadron wait in the North Atlantic; Picardy is the French North Atlantic port.
    const army = placeUnit(G, "GE", "army", "north-atlantic", 2);
    const fleet = placeUnit(G, "GE", "squadron", "north-atlantic", 2);

    // Without the marker this is 19.10's enemy port: no transport.
    expect(planNavalTransport(G, "GE", army, [fleet], "picardy").reason).toBe("target-hostile");

    setTrenchBattleMarker(G, "picardy", "deadlock", 1);
    expect(planNavalTransport(G, "GE", army, [fleet], "picardy").ok).toBe(true);

    // The live move lands the stack without an amphibious assault and spends one GW budget point.
    const budget = G.powers.GE.gwBudget;
    expect(navalTransport(G, ctx, army.id, [fleet.id], "picardy")).toBeUndefined();
    expect(G.units[army.id].space).toBe("picardy");
    expect(G.units[fleet.id].space).toBe("picardy");
    expect(G.powers.GE.gwBudget).toBe(budget - 1);

    // Leaving the same trench battle port by naval movement is equally legal.
    G.spaces.brittany.control = "GE";
    G.spaces.brittany.occupiedBy = null;
    G.spaces.brittany.trench = null;
    for (const id of [...G.spaces.brittany.units]) removeUnit(G, id);
    const outbound = planNavalTransport(G, "GE", G.units[army.id], [G.units[fleet.id]], "brittany");
    expect(outbound.reason).toBe("ok");
  });
});

describe("28.1.5 leaving and entering trench battle spaces", () => {
  test("marching out of a marker space into an enemy space is refused", () => {
    const {G, ctx} = maneuverFixture();
    clearLand(G, "saxony");
    clearLand(G, "berlin");
    const unit = placeUnit(G, "GE", "army", "saxony", 2);
    G.spaces.saxony.control = "GE";
    G.spaces.berlin.control = "FR";
    G.spaces.berlin.occupiedBy = "FR";
    setTrenchBattleMarker(G, "saxony", "deadlock", 1);
    const res = performGwManeuver(G, ctx, {kind: "march", power: "GE", unitId: unit.id, to: "berlin"});
    expect(res.ok).toBe(false);
    expect(G.units[unit.id].space).toBe("saxony");
  });

  test("marching out to a friendly space is legal and the marker is removed when the side vacates", () => {
    const {G, ctx} = maneuverFixture();
    clearLand(G, "saxony");
    clearLand(G, "berlin");
    clearLand(G, "silesia");
    const mover = placeUnit(G, "GE", "army", "saxony", 2);
    placeUnit(G, "FR", "army", "saxony", 2);
    G.spaces.saxony.control = "GE";
    G.spaces.silesia.control = "GE";
    setTrenchBattleMarker(G, "saxony", "deadlock", 1);
    const res = performGwManeuver(G, ctx, {kind: "march", power: "GE", unitId: mover.id, to: "silesia"});
    if (!res.ok) throw new Error(res.message);
    expect(res.ok).toBe(true);
    expect(G.units[mover.id].space).toBe("silesia");
    expect(G.spaces.saxony.trench).toBeFalsy();
    expect(G.spaces.saxony.occupiedBy).toBe("FR");
  });

  test("rail may enter a friendly space that holds a trench battle marker", () => {
    const {G, ctx} = maneuverFixture();
    clearLand(G, "saxony");
    clearLand(G, "berlin");
    clearLand(G, "prussia");
    const unit = placeUnit(G, "GE", "army", "berlin", 2);
    G.spaces.saxony.control = "GE";
    G.spaces.saxony.occupiedBy = "GE";
    G.spaces.prussia.control = "GE";
    setTrenchBattleMarker(G, "saxony", "deadlock", 1);
    const res = performGwManeuver(G, ctx, {kind: "rail", power: "GE", unitId: unit.id, to: "saxony"});
    expect(res.ok).toBe(true);
    expect(G.units[unit.id].space).toBe("saxony");
  });

  test("march and rail cannot end overstacked (5.5.3)", () => {
    const {G, ctx} = maneuverFixture();
    clearLand(G, "berlin");
    clearLand(G, "saxony");
    clearLand(G, "prussia");
    const mover = placeUnit(G, "GE", "army", "berlin", 2);
    for (let i = 0; i < 3; i += 1) placeUnit(G, "GE", "army", "saxony", 2);
    G.spaces.saxony.control = "GE";
    G.spaces.prussia.control = "GE";
    const march = performGwManeuver(G, ctx, {kind: "march", power: "GE", unitId: mover.id, to: "saxony"});
    expect(march.ok).toBe(false);
    const rail = performGwManeuver(G, ctx, {kind: "rail", power: "GE", unitId: mover.id, to: "saxony"});
    expect(rail.ok).toBe(false);
    expect(G.units[mover.id].space).toBe("berlin");
  });

  test("marching out of a marker space into a friendly space is legal", () => {
    const {G, ctx} = maneuverFixture();
    clearLand(G, "berlin");
    clearLand(G, "saxony");
    G.spaces.berlin.trench = {status: "deadlock", turn: 1};
    const unit = placeUnit(G, "GE", "army", "berlin", 2);
    G.spaces.saxony.control = "GE";
    G.spaces.saxony.occupiedBy = "GE";
    const res = performGwManeuver(G, ctx, {kind: "march", power: "GE", unitId: unit.id, to: "saxony"});
    expect(res.ok).toBe(true);
    expect(G.powers.GE.gwBudget).toBe(5);
  });
});
