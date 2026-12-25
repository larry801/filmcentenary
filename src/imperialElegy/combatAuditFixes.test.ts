/**
 * Regression coverage for the five verified war-audit defects in §18–19 combat:
 *  1. 19.7 — a defeated attacker in a same-box naval battle never retreated.
 *  2. 18.6.3 — the EF coupling was applied twice to the defender (per-unit + group).
 *  3. 18.5 — Hydraulic Recoil footnotes were skipped when a post-dice card was played.
 *  4. 19.10 — the amphibious assault fought with every army in the staging box.
 *  5. 18.6.2/18.6.3 — an eliminated squadron removed its port's attached EC/EF.
 *
 * The fixtures drive the real engine helpers (`beginNavalBattle`, `finishBattle`,
 * `applyLosses`, the GW combat-card window and `amphibiousAssault`) so each clause is
 * exercised where the ordinary flow reaches it.
 */
import type {Ctx} from "boardgame.io";
import type {BattleState, GreatWarState, ImperialElegyState, Power, WarState} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {placeUnit, removeUnit} from "./engine/effects";
import {landUnitsIn, navalUnitsIn} from "./engine/rules";
import {SPACES} from "./constant/spaces";
import {
  applyLosses,
  beginLandBattle,
  beginNavalBattle,
  chooseSupport,
  finishBattle,
  playCombatCard,
} from "./engine/combat";
import {amphibiousAssault} from "./moves";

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

const warState = (attacker: Power, defender: Power): WarState => ({
  attacker,
  defender,
  attackerAllies: [],
  defenderAllies: [],
  attackerMinors: [],
  defenderMinors: [],
  warAim: "conquest",
  objectives: [],
  status: "maneuver",
  budgets: {},
  initiative: [],
  treaties: [],
  victor: null,
  truceTurns: 2,
  passed: [],
  startedTurn: 1,
} as unknown as WarState);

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

const clearHands = (G: ImperialElegyState): void => {
  for (const power of POWERS) {
    G.powers[power].hand = [];
    G.powers[power].gwCard = null;
  }
};

const clearNaval = (G: ImperialElegyState): void => {
  for (const unit of Object.values(G.units)) {
    if (unit.naval === true) removeUnit(G, unit.id);
  }
};

const clearLand = (G: ImperialElegyState, space: string): void => {
  for (const unit of landUnitsIn(G, space)) removeUnit(G, unit.id);
};

/** One direct step-loss group, the way `applyLosses` sees it after a CRT result. */
const takeLosses = (
  G: ImperialElegyState,
  ctx: Ctx,
  side: "attacker" | "defender",
  count: number,
): void => {
  const battle = G.battle;
  if (!battle) throw new Error("the fixture's battle is already over");
  battle.winner = battle.winner ?? "attacker";
  if (side === "attacker") battle.attackerLosses = count;
  else battle.defenderLosses = count;
  // This suite reads the loss step itself; GW-06's no-retreat clause keeps the
  // beaten force on the board for the counters the assertions read.
  if (!battle.notes.includes("noRetreat")) battle.notes.push("noRetreat");
  applyLosses(G, ctx, side);
};

// ---------------------------------------------------------------------------
// 1) 19.7: a same-box naval attacker that loses must leave the box
// ---------------------------------------------------------------------------

describe("19.7 same-box naval retreat", () => {
  const boxBattle = (noRetreat: boolean): {
    G: ImperialElegyState;
    ctx: Ctx;
    battle: BattleState;
    uk: string[];
    fr: string;
  } => {
    const G = fresh();
    G.phase = "action";
    G.activePower = "UK";
    G.pending = null;
    G.battle = null;
    G.war = warState("UK", "FR");
    clearHands(G);
    clearNaval(G);
    // A pre-dice card holds the battle at its card window, so the dice never roll
    // and the fixture can award the result by hand (like the other naval suites).
    G.powers.UK.hand = ["IE-A061"];
    const uk = [
      placeUnit(G, "UK", "squadron", "north-atlantic", 2).id,
      placeUnit(G, "UK", "squadron", "north-atlantic", 2).id,
    ];
    const fr = placeUnit(G, "FR", "squadron", "north-atlantic", 2).id;
    const ctx = makeCtx([], seat("UK"));
    // 19.1/15.1/19.11 all begin a naval battle with `from === to`.
    const battle = beginNavalBattle(G, ctx, "UK", "north-atlantic", "north-atlantic");
    if (!battle) throw new Error("naval battle did not start");
    G.pending = null;
    battle.winner = "defender";
    battle.attackerLosses = 0;
    battle.defenderLosses = 0;
    if (noRetreat) battle.notes.push("noRetreat");
    return {G, ctx, battle, uk, fr};
  };

  test("a beaten attacker retreats its surviving ships out of the shared box", () => {
    const {G, ctx, uk, fr} = boxBattle(false);
    finishBattle(G, ctx);
    // The box now holds only the victor's fleet, so the 15.1 sweep cannot re-fight
    // the stack the losing side left behind.
    expect(navalUnitsIn(G, "north-atlantic").map((unit) => unit.owner)).toEqual(["FR"]);
    expect(G.units[fr].space).toBe("north-atlantic");
    for (const id of uk) {
      expect(G.units[id]).toBeDefined();
      expect(G.units[id].space).not.toBe("north-atlantic");
    }
    // The survivors retreated; they are not casualties.
    expect(G.battleReport?.attackerUnits ?? []).toEqual([]);
  });

  test("control: GW-06's no-retreat clause still keeps the beaten ships in place", () => {
    const {G, ctx, uk} = boxBattle(true);
    finishBattle(G, ctx);
    for (const id of uk) expect(G.units[id].space).toBe("north-atlantic");
  });

  test("19.6.1: the carried land unit follows its retreating escort out of the box", () => {
    const G = fresh();
    G.phase = "action";
    G.activePower = "UK";
    G.pending = null;
    G.battle = null;
    G.war = warState("UK", "FR");
    clearHands(G);
    clearNaval(G);
    for (const space of ["north-atlantic"]) clearLand(G, space);
    G.powers.UK.hand = ["IE-A061"];
    const ship = placeUnit(G, "UK", "squadron", "north-atlantic", 2).id;
    const army = placeUnit(G, "UK", "army", "north-atlantic", 2).id;
    placeUnit(G, "FR", "squadron", "north-atlantic", 2);
    const ctx = makeCtx([], seat("UK"));
    const battle = beginNavalBattle(G, ctx, "UK", "north-atlantic", "north-atlantic");
    if (!battle) throw new Error("naval battle did not start");
    G.pending = null;
    battle.winner = "defender";
    battle.attackerLosses = 0;
    battle.defenderLosses = 0;
    finishBattle(G, ctx);
    expect(G.units[ship].space).not.toBe("north-atlantic");
    // The transport's army retreats with its escort (19.6.1).
    expect(G.units[army].space).toBe(G.units[ship].space);
  });

  test("a ship with no legal 19.7 destination is eliminated and recorded as a casualty", () => {
    const G = fresh();
    G.phase = "action";
    G.activePower = "UK";
    G.pending = null;
    G.battle = null;
    G.war = warState("UK", "FR");
    clearHands(G);
    clearNaval(G);
    // Both adjacent boxes hold enemy ships and no adjacent port is friendly, so the
    // beaten attacker has nowhere to retreat to.
    for (const def of Object.values(SPACES)) {
      if (def.ports?.includes("north-atlantic") !== true) continue;
      G.spaces[def.id].control = "FR";
      G.spaces[def.id].influence = null;
      G.spaces[def.id].ally = null;
      G.spaces[def.id].occupiedBy = null;
    }
    placeUnit(G, "FR", "squadron", "baltic-sea", 2);
    placeUnit(G, "FR", "squadron", "western-mediterranean", 2);
    G.powers.UK.hand = ["IE-A061"];
    const ships = [
      placeUnit(G, "UK", "squadron", "north-atlantic", 2).id,
      placeUnit(G, "UK", "squadron", "north-atlantic", 2).id,
    ];
    placeUnit(G, "FR", "squadron", "north-atlantic", 2);
    const ctx = makeCtx([], seat("UK"));
    const battle = beginNavalBattle(G, ctx, "UK", "north-atlantic", "north-atlantic");
    if (!battle) throw new Error("naval battle did not start");
    G.pending = null;
    battle.winner = "defender";
    battle.attackerLosses = 0;
    battle.defenderLosses = 0;
    finishBattle(G, ctx);
    for (const id of ships) expect(G.units[id]).toBeUndefined();
    // 19.7: no retreat space means elimination, written into the public report.
    expect(G.battleReport?.attackerUnits ?? []).toEqual(
      expect.arrayContaining([
        expect.objectContaining({unitId: ships[0], kind: "squadron", eliminated: true}),
        expect.objectContaining({unitId: ships[1], kind: "squadron", eliminated: true}),
      ]),
    );
  });
});

// ---------------------------------------------------------------------------
// 2) 18.6.3: the EF coupling is per army step loss, exactly once
// ---------------------------------------------------------------------------

describe("18.6.3 EF coupling applied once", () => {
  const fixture = (defender: (G: ImperialElegyState) => void): {G: ImperialElegyState; ctx: Ctx} => {
    const ctx = makeCtx();
    const G = fresh();
    G.phase = "wartime";
    G.activePower = "GE";
    G.war = warState("GE", "FR");
    G.pending = null;
    G.pendingStack = [];
    G.battle = null;
    G.battleReport = null;
    clearHands(G);
    for (const space of ["berlin", "saxony"]) {
      clearLand(G, space);
      G.spaces[space].fort = null;
      G.spaces[space].occupiedBy = null;
    }
    G.spaces.berlin.control = "GE";
    G.spaces.saxony.control = "FR";
    G.spaces.berlin.ally = null;
    G.spaces.saxony.ally = null;
    defender(G);
    placeUnit(G, "GE", "army", "berlin", 2);
    const battle = beginLandBattle(G, ctx, "GE", "berlin", "saxony");
    if (!battle) throw new Error("the fixture's land battle did not start");
    battle.supportAttack = [];
    battle.supportDefense = [];
    return {G, ctx};
  };

  test("army + 2 EFs taking one step loss loses exactly one EF", () => {
    const {G, ctx} = fixture((state) => {
      placeUnit(state, "FR", "army", "saxony", 2);
      placeUnit(state, "FR", "expeditionary", "saxony", 1);
      placeUnit(state, "FR", "expeditionary", "saxony", 1);
    });
    takeLosses(G, ctx, "defender", 1);
    const efs = landUnitsIn(G, "saxony").filter((unit) => unit.kind === "expeditionary");
    expect(efs).toHaveLength(1);
    expect(G.battleReport?.efCouplings ?? []).toHaveLength(1);
    // The coupled EF is a recorded casualty, not a counter that silently vanishes.
    expect(G.battleReport?.defenderUnits ?? []).toEqual(
      expect.arrayContaining([
        expect.objectContaining({kind: "expeditionary", eliminated: true}),
      ]),
    );
  });

  test("an eliminating army step couples one EF and records it", () => {
    const {G, ctx} = fixture((state) => {
      placeUnit(state, "FR", "army", "saxony", 1);
      placeUnit(state, "FR", "expeditionary", "saxony", 1);
    });
    takeLosses(G, ctx, "defender", 1);
    expect(landUnitsIn(G, "saxony").filter((unit) => unit.owner === "FR")).toEqual([]);
    expect(G.battleReport?.efCouplings ?? []).toHaveLength(1);
    expect(G.battleReport?.defenderUnits ?? []).toEqual(
      expect.arrayContaining([
        expect.objectContaining({kind: "army", eliminated: true}),
        expect.objectContaining({kind: "expeditionary", eliminated: true}),
      ]),
    );
  });
});

// ---------------------------------------------------------------------------
// 3) 18.5: Hydraulic Recoil still applies after a post-dice card
// ---------------------------------------------------------------------------

describe("18.5 Hydraulic Recoil after a post-dice combat card", () => {
  /** Three armies per side: the `**` row's two losses leave a real loss choice open. */
  const stageBattle = (G: ImperialElegyState, ctx: Ctx): BattleState => {
    for (const space of ["berlin", "saxony"]) clearLand(G, space);
    for (let i = 0; i < 3; i += 1) placeUnit(G, "GE", "army", "berlin", 2);
    for (let i = 0; i < 3; i += 1) placeUnit(G, "FR", "army", "saxony", 2);
    const battle = beginLandBattle(G, ctx, "GE", "berlin", "saxony");
    if (!battle) throw new Error("the fixture's land battle did not start");
    // Equal forces and zeroed DRMs: dice 3/3 is the printed 0 differential (`**`).
    battle.attackerDrm = 0;
    battle.defenderDrm = 0;
    return battle;
  };

  const finishSupport = (G: ImperialElegyState, ctx: Ctx): void => {
    chooseSupport(G, ctx, "done");
    chooseSupport(G, ctx, "done");
  };

  const setup = (withCard: boolean): {G: ImperialElegyState; ctx: Ctx} => {
    const ctx = makeCtx([3, 3], seat("GE"));
    const G = fresh();
    G.phase = "gwManeuver";
    G.activePower = "GE";
    G.gw = gwState(3);
    G.pending = null;
    G.battle = null;
    G.persistent.hydraulicRecoil = true;
    clearHands(G);
    // GW-06 is printed "after dice".
    if (withCard) G.powers.FR.gwCard = "IE-GW-06";
    stageBattle(G, ctx);
    return {G, ctx};
  };

  test("GW-06 played after the dice cannot skip the mandatory `**` losses", () => {
    const {G, ctx} = setup(true);
    finishSupport(G, ctx);
    expect(G.battle?.doubleStar).toBe(true);
    expect(G.pending?.kind).toBe("combatCard");
    expect(G.pending?.options.map((entry) => entry.id)).toContain("card:IE-GW-06");
    playCombatCard(G, ctx, "IE-GW-06");
    const battle = G.battle;
    if (!battle) throw new Error("the battle ended too early for this fixture");
    // The `**` row is 1/1 plus one extra loss to both sides.
    expect(battle.attackerLosses).toBe(2);
    expect(battle.defenderLosses).toBe(2);
    expect(battle.hydraulicRecoilResolved).toBe(true);
  });

  test("control: the same roll without a card also yields 2/2", () => {
    const {G, ctx} = setup(false);
    finishSupport(G, ctx);
    const battle = G.battle;
    if (!battle) throw new Error("the battle ended too early for this fixture");
    expect(battle.doubleStar).toBe(true);
    expect(battle.attackerLosses).toBe(2);
    expect(battle.defenderLosses).toBe(2);
    expect(battle.hydraulicRecoilResolved).toBe(true);
    // The extra losses leave the attacker choosing among its three armies.
    expect(G.pending?.kind).toBe("combatLosses");
  });
});

// ---------------------------------------------------------------------------
// 4) 19.10: the amphibious assault fights with the selected armies only
// ---------------------------------------------------------------------------

describe("19.10 amphibious assault force", () => {
  test("only the two selected armies join the battle; the third stays in the box", () => {
    const G = fresh();
    G.phase = "action";
    G.activePower = "UK";
    G.pending = null;
    G.battle = null;
    G.cpRemaining = 6;
    G.war = warState("UK", "GE");
    clearHands(G);
    for (const space of ["baltic-sea", "pomerania"]) {
      clearLand(G, space);
      clearNaval(G, space);
    }
    G.spaces.pomerania.control = "GE";
    G.spaces.pomerania.ally = null;
    placeUnit(G, "GE", "army", "pomerania", 2);
    // Land units may legally stage in a box; all three are assault-capable.
    const staged = [0, 1, 2].map(() => placeUnit(G, "UK", "army", "baltic-sea", 2).id);
    const ctx = makeCtx([], seat("UK"));
    expect(amphibiousAssault(G, ctx, "baltic-sea", "pomerania", staged.slice(0, 2))).toBeUndefined();
    const battle = G.battle;
    if (!battle) throw new Error("the assault did not start a battle");
    expect(battle.kind).toBe("land");
    expect(battle.from).toBe("baltic-sea");
    expect(battle.mainAttack).toEqual(staged.slice(0, 2));
    expect(battle.mainAttack).not.toContain(staged[2]);
    expect(G.units[staged[2]].space).toBe("baltic-sea");
  });
});

// ---------------------------------------------------------------------------
// 5) 18.6.2/18.6.3: only an eliminated army takes the port's EC/EF with it
// ---------------------------------------------------------------------------

describe("18.6.2 attached EC survives a naval elimination", () => {
  test("a squadron eliminated in its port does not remove the port's EC", () => {
    const G = fresh();
    G.phase = "action";
    G.activePower = "RU";
    G.pending = null;
    G.battle = null;
    G.war = warState("RU", "GE");
    clearHands(G);
    for (const space of ["baltic-sea", "pomerania"]) {
      clearLand(G, space);
      clearNaval(G, space);
    }
    G.spaces.pomerania.control = "GE";
    G.spaces.pomerania.ally = null;
    const army = placeUnit(G, "GE", "army", "pomerania", 2).id;
    const ec = placeUnit(G, "GE", "eliteCorps", "pomerania", 1).id;
    // A one-step squadron is eliminated by the first loss.
    const ship = placeUnit(G, "GE", "squadron", "pomerania", 1).id;
    // Hold the pre-dice card window so the fixture controls the result.
    G.powers.RU.hand = ["IE-A061"];
    const ctx = makeCtx([], seat("RU"));
    placeUnit(G, "RU", "squadron", "baltic-sea", 2);
    const battle = beginNavalBattle(G, ctx, "RU", "baltic-sea", "pomerania");
    if (!battle) throw new Error("the port battle did not start");
    G.pending = null;
    battle.winner = "attacker";
    battle.attackerLosses = 0;
    battle.defenderLosses = 1;
    takeLosses(G, ctx, "defender", 1);
    expect(G.units[ship]).toBeUndefined();
    // 18.6.2/18.6.3: no army was eliminated, so the EC stays on the board.
    expect(G.units[ec]).toBeDefined();
    expect(G.spaces.pomerania.units).toContain(ec);
    expect(G.units[army]).toBeDefined();
    expect(G.battleReport?.defenderUnits ?? []).toEqual(
      expect.arrayContaining([
        expect.objectContaining({unitId: ship, kind: "squadron", eliminated: true}),
      ]),
    );
  });

  test("an eliminated army still takes its attached EC", () => {
    const G = fresh();
    G.phase = "wartime";
    G.activePower = "FR";
    G.pending = null;
    G.battle = null;
    G.war = warState("FR", "GE");
    clearHands(G);
    for (const space of ["berlin", "saxony"]) {
      clearLand(G, space);
      G.spaces[space].fort = null;
      G.spaces[space].occupiedBy = null;
    }
    G.spaces.berlin.control = "FR";
    G.spaces.saxony.control = "GE";
    G.spaces.berlin.ally = null;
    G.spaces.saxony.ally = null;
    placeUnit(G, "FR", "army", "berlin", 2);
    // A one-step army: the first loss eliminates it.
    const army = placeUnit(G, "GE", "army", "saxony", 1).id;
    const ec = placeUnit(G, "GE", "eliteCorps", "saxony", 1).id;
    const ctx = makeCtx();
    const battle = beginLandBattle(G, ctx, "FR", "berlin", "saxony");
    if (!battle) throw new Error("the fixture's land battle did not start");
    battle.supportAttack = [];
    battle.supportDefense = [];
    takeLosses(G, ctx, "defender", 1);
    expect(G.units[army]).toBeUndefined();
    expect(G.units[ec]).toBeUndefined();
    expect(G.battleReport?.defenderUnits ?? []).toEqual(
      expect.arrayContaining([expect.objectContaining({unitId: army, kind: "army", eliminated: true})]),
    );
  });
});
