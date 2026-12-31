/**
 * Rulebook audit of the Great War chapters 24–32 (2027-01-01).
 *
 * The printed text is `IE_rule.pdf` (with the 2026-03-20 errata); the wording each
 * test quotes is the printed sentence.  Six defects the audit exposed:
 *
 * - 28.1.5: "when a space contains a trench battle marker it may be moved into and
 *   out of using March and/or Rail move actions" — the march/rail entry test refused
 *   a marker space that still held the opposing side's units, and rail could not end
 *   in a contested marker space at all.
 * - 28.1.5: "when units leave a trench battle space the first space they enter cannot
 *   be an enemy controlled (or occupied) space (unless it also contains a trench
 *   battle marker)" — only the final destination was checked, so a two-space march
 *   left through enemy-controlled ground.
 * - 30.0: "Losing a controlled territorial key on the main map … -1 stability /
 *   Recapturing one of the above keys: +1 stability" — a march or rail into a key ran
 *   the 15.3 occupation bookkeeping but not 30.0's stability step (only a battle
 *   advance did).
 * - 32.2 / 30.2: "Decrease Italian stability by 1 whenever an enemy power occupies an
 *   Italian home key" and "Surrender occurs immediately" — the Italy reconciliaton
 *   ran after battles and in the winter, not after a maneuver.
 * - 26.3: "Players may not conduct actions with US or Italian units with CP from their
 *   personal war budget" — during a US/Italian impulse the seat's own armies could
 *   still be the main attack force, fighting on the major's budget.
 */
import type {Ctx} from "boardgame.io";
import type {GreatWarState, ImperialElegyState, Power} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {placeUnit} from "./engine/effects";
import {checkLandBattle, setTrenchBattleMarker} from "./engine/combat";
import {enterGwAlly, performGwManeuver} from "./engine/greatWarFlow";
import {hasSurrendered} from "./engine/gwMajors";
import {POWERS} from "./types";
import {gwDeclareWarOnNonPlayer, resolvePending} from "./moves";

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

const gwState = (overrides: Partial<GreatWarState> = {}): GreatWarState => ({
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
  combatCardsInFront: [],
  ...overrides,
} as GreatWarState);

/** A GW maneuver board for GE with an empty map (no units, markers or forts). */
const maneuverFixture = (gw: Partial<GreatWarState> = {}): ImperialElegyState => {
  const G = setupImperialElegy(makeCtx());
  G.gw = gwState(gw);
  G.phase = "gwManeuver";
  G.activePower = "GE";
  G.turnIndex = 0;
  G.powers.GE.gwBudget = 6;
  G.powers.GE.flags.gwActionsThisImpulse = 0;
  G.powers.GE.flags.passedGw = false;
  G.units = {};
  for (const state of Object.values(G.spaces)) {
    state.units = [];
    state.control = null;
    state.occupiedBy = null;
    state.ally = null;
    state.trench = null;
    state.trenchLine = false;
    state.fort = null;
    state.rebellion = false;
  }
  return G;
};

const maneuver = (
  G: ImperialElegyState,
  power: Power,
  unitId: string,
  to: string,
  kind: "march" | "rail" = "march",
) => performGwManeuver(G, makeCtx(), {kind, power, unitId, to});

describe("28.1.5 moving into a trench battle space", () => {
  test("a march may enter a marker space that holds the opposing side's armies", () => {
    const G = maneuverFixture();
    // The printed Attacker (GE) already holds the space with the printed Defender
    // (FR), so 28.1.1's marker sits on GE's stack.
    const reinforcement = placeUnit(G, "GE", "army", "berlin", 2);
    placeUnit(G, "FR", "army", "saxony", 2);
    placeUnit(G, "GE", "army", "saxony", 2);
    G.spaces.berlin.control = "GE";
    G.spaces.saxony.control = "FR";
    setTrenchBattleMarker(G, "saxony", "attacker", 1, "GE");

    const res = maneuver(G, "GE", reinforcement.id, "saxony");
    expect(res.ok).toBe(true);
    expect(G.units[reinforcement.id].space).toBe("saxony");
  });

  test("rail may end in a contested marker space over a friendly path", () => {
    const G = maneuverFixture();
    const railer = placeUnit(G, "GE", "army", "prussia", 2);
    placeUnit(G, "FR", "army", "saxony", 2);
    placeUnit(G, "GE", "army", "saxony", 2);
    G.spaces.prussia.control = "GE";
    G.spaces.berlin.control = "GE";
    G.spaces.saxony.control = "FR";
    setTrenchBattleMarker(G, "saxony", "attacker", 1, "GE");

    const res = maneuver(G, "GE", railer.id, "saxony", "rail");
    expect(res.ok).toBe(true);
    expect(G.units[railer.id].space).toBe("saxony");
  });

  test("a two-space march may not leave the trench through enemy-held ground", () => {
    const G = maneuverFixture();
    const mover = placeUnit(G, "GE", "army", "berlin", 2);
    placeUnit(G, "FR", "army", "berlin", 2); // the marker needs a real trench battle
    G.spaces.berlin.control = "GE";
    G.spaces.bohemia.control = "GE";
    // Saxony is the only space on both connections (Berlin–Bohemia is a two-space
    // march through it); enemy controlled and empty, so 15.2.4 alone would pass it.
    G.spaces.saxony.control = "FR";
    setTrenchBattleMarker(G, "berlin", "deadlock", 1, "FR");

    const res = maneuver(G, "GE", mover.id, "bohemia");
    expect(res.ok).toBe(false);
    expect(G.units[mover.id].space).toBe("berlin");
  });

  test("control: the same march through a friendly first space is legal", () => {
    const G = maneuverFixture();
    const mover = placeUnit(G, "GE", "army", "berlin", 2);
    G.spaces.berlin.control = "GE";
    G.spaces.bohemia.control = "GE";
    G.spaces.saxony.control = "GE";
    // No enemy army in Berlin: an enemy occupying the capital would surrender GE by 30.1.
    setTrenchBattleMarker(G, "berlin", "deadlock", 1, "FR");

    const res = maneuver(G, "GE", mover.id, "bohemia");
    expect(res.ok).toBe(true);
    expect(G.units[mover.id].space).toBe("bohemia");
  });
});

describe("30.0 key stability on a maneuver capture", () => {
  const keyFixture = (): ImperialElegyState => {
    const G = maneuverFixture({order: ["GE", "RU", "FR"], te: ["RU", "FR"], ta: ["GE"], belligerents: ["GE", "RU", "FR"]});
    G.powers.RU.stability = 4;
    G.powers.RU.alliance = "teCommitted";
    G.powers.GE.alliance = "taCommitted";
    // 33.5 RU Scorched Earth absorbs the first key loss; this test is about the 30.0
    // charge itself, so spend the characteristic first.
    G.powers.RU.scorchedEarth = false;
    G.spaces.prussia.control = "GE";
    return G;
  };

  test("marching into an empty enemy key costs its controller 1 stability", () => {
    const G = keyFixture();
    const army = placeUnit(G, "GE", "army", "prussia", 2);
    G.spaces.poland.control = "RU";
    G.spaces.poland.occupiedBy = null;

    const res = maneuver(G, "GE", army.id, "poland");
    expect(res.ok).toBe(true);
    expect(G.spaces.poland.occupiedBy).toBe("GE");
    expect(G.powers.RU.stability).toBe(3);
  });

  test("marching back into an enemy-occupied key gives its holder +1 stability", () => {
    const G = maneuverFixture({order: ["RU", "GE", "FR"], te: ["RU", "FR"], ta: ["GE"], belligerents: ["GE", "RU", "FR"]});
    G.powers.RU.stability = 2;
    G.powers.RU.alliance = "teCommitted";
    G.powers.GE.alliance = "taCommitted";
    G.activePower = "RU";
    G.turnIndex = 0;
    G.powers.RU.gwBudget = 6;
    const army = placeUnit(G, "RU", "army", "belorussia", 2);
    G.spaces.belorussia.control = "RU";
    G.spaces.poland.control = "RU";
    G.spaces.poland.occupiedBy = "GE";

    const res = maneuver(G, "RU", army.id, "poland");
    expect(res.ok).toBe(true);
    expect(G.spaces.poland.occupiedBy).toBeNull();
    expect(G.powers.RU.stability).toBe(3);
  });
});

describe("32.2 / 30.2 an Italian home key taken by a maneuver", () => {
  const italianSetup = (): ImperialElegyState => {
    // Lombardy (3.2.5.2) is an Italian home key that stays an AU home; AU and GE are
    // on the same GW side, so a GE march into the empty AU key is legal.
    const G = maneuverFixture({order: ["GE", "FR", "AU"], te: ["FR"], ta: ["GE", "AU"], belligerents: ["GE", "FR", "AU"]});
    G.persistent.italyUnified = true;
    G.powers.AU.alliance = "taCommitted";
    G.powers.GE.alliance = "taCommitted";
    G.powers.FR.alliance = "teCommitted";
    expect(enterGwAlly(G, makeCtx(), "IT", "te").ok).toBe(true);
    G.spaces.tyrol.control = "AU";
    G.spaces.lombardy.control = "AU";
    G.spaces.lombardy.occupiedBy = null;
    return G;
  };

  test("an enemy maneuver-occupation costs Italy 1 stability immediately", () => {
    const G = italianSetup();
    const army = placeUnit(G, "GE", "army", "tyrol", 2);
    const res = maneuver(G, "GE", army.id, "lombardy");
    expect(res.ok).toBe(true);
    // 32.2: a maneuver reaches the same occupation a battle advance does.
    expect(G.gw!.italyStability).toBe(2);
    expect(G.gw!.italyLostKeys).toEqual(["lombardy"]);
  });

  test("an allied army may march into an Italian-held home key (26.3: Italy is a belligerent, not a neutral)", () => {
    const G = maneuverFixture({order: ["FR", "GE"], te: ["FR"], ta: ["GE"], belligerents: ["FR", "GE"]});
    G.persistent.italyUnified = true;
    G.powers.FR.alliance = "teCommitted";
    G.powers.GE.alliance = "taCommitted";
    expect(enterGwAlly(G, makeCtx(), "IT", "te").ok).toBe(true);
    G.activePower = "FR";
    G.turnIndex = 0;
    G.powers.FR.gwBudget = 6;
    G.spaces.tyrol.control = "FR";
    // 22.2 unification writes IT control into Italy's home keys.
    G.spaces.lombardy.control = "IT";
    G.spaces.lombardy.ally = null;
    const army = placeUnit(G, "FR", "army", "tyrol", 2);

    // 15.2.4 refuses only enemy land, an enemy fort and neutral territory; Italy fights for
    // the Entente (26.3), so its ground is allied ground.
    const res = maneuver(G, "FR", army.id, "lombardy");
    expect(res.ok).toBe(true);
    expect(G.units[army.id].space).toBe("lombardy");
  });

  test("an enemy march into an empty Italian-held key also costs Italy 1 stability", () => {
    const G = maneuverFixture({order: ["GE", "FR"], te: ["FR"], ta: ["GE"], belligerents: ["GE", "FR"]});
    G.persistent.italyUnified = true;
    G.powers.GE.alliance = "taCommitted";
    G.powers.FR.alliance = "teCommitted";
    expect(enterGwAlly(G, makeCtx(), "IT", "te").ok).toBe(true);
    G.spaces.tyrol.control = "GE";
    G.spaces.lombardy.control = "IT";
    G.spaces.lombardy.ally = null;
    const army = placeUnit(G, "GE", "army", "tyrol", 2);

    const res = maneuver(G, "GE", army.id, "lombardy");
    expect(res.ok).toBe(true);
    expect(G.gw!.italyStability).toBe(2);
  });

  test("the same maneuver at stability 1 surrenders Italy at once", () => {
    const G = italianSetup();
    G.gw!.italyStability = 1;
    const army = placeUnit(G, "GE", "army", "tyrol", 2);
    const res = maneuver(G, "GE", army.id, "lombardy");
    expect(res.ok).toBe(true);
    // 30.2: "Surrender occurs immediately, not at the end of the turn."
    expect(hasSurrendered(G, "IT")).toBe(true);
    expect(G.gw!.italyIn).toBe(false);
    expect(Object.values(G.units).filter((u) => u.owner === "IT")).toHaveLength(0);
  });
});

describe("32.4 the attacked non-player's neutral friend may join", () => {
  test("a neutral player joins the opposing alliance even when that alliance is the larger one", () => {
    // 32.4: "If a neutral player is allied to or has a diplomacy marker in the attacked
    // power's space, that neutral player has the option to immediately join the GW with
    // the opposing alliance."  Only 8.4's three-player cap is printed here; 29.3's
    // "not … more players than the opposing alliance" belongs to the winter chit shift.
    const G = maneuverFixture({
      order: ["GE", "FR", "RU"],
      te: ["FR", "RU"],
      ta: ["GE"],
      belligerents: ["GE", "FR", "RU"],
      neutrals: ["UK", "AU", "OT"],
    });
    G.powers.FR.alliance = "teCommitted";
    G.powers.RU.alliance = "teCommitted";
    G.powers.GE.alliance = "taCommitted";
    G.powers.UK.alliance = "neutral";
    G.activePower = "GE";
    G.turnIndex = 0;
    G.powers.GE.gwBudget = 6;
    G.spaces.greece.control = "Greece";
    G.spaces.greece.ally = null;
    G.spaces.greece.diplomacy = "UK";
    placeUnit(G, "Greece", "minorArmy", "greece", 2);

    const ukSeat = String(POWERS.indexOf("UK"));
    expect(gwDeclareWarOnNonPlayer(G, makeCtx([3], "0"), "Greece")).toBeUndefined();
    expect(G.pending?.kind).toBe("gwNonPlayerJoin");
    expect(G.pending?.power).toBe("UK");
    resolvePending(G, makeCtx([3], ukSeat), "join");

    expect(G.gw!.te).toContain("UK");
    expect(G.gw!.neutrals).not.toContain("UK");
    expect(G.powers.UK.alliance).toBe("teCommitted");
  });
});

describe("26.3 the US/Italian impulse fights with the major's units", () => {
  const majorImpulseFixture = (slot: "US" | "IT"): ImperialElegyState => {
    const G = maneuverFixture({order: ["GE", "FR"], te: ["FR"], ta: ["GE"], belligerents: ["GE", "FR"]});
    G.powers.GE.alliance = "taCommitted";
    G.powers.FR.alliance = "teCommitted";
    // 26.3: the major's slot is run by a player on its side; the seat's own armies wait.
    const seat: Power = slot === "US" ? "FR" : "FR";
    G.activePower = seat;
    G.turnIndex = 0;
    G.flags.gwAllyImpulse = slot;
    G.flags.usSide = "te";
    G.flags.italySide = "te";
    if (slot === "US") G.gw!.usIn = true;
    else G.gw!.italyIn = true;
    G.spaces.berlin.control = "GE";
    G.spaces.saxony.control = "GE";
    return G;
  };

  test("a US impulse cannot use the controlling player's own army as the main attack force", () => {
    const G = majorImpulseFixture("US");
    const playerArmy = placeUnit(G, "FR", "army", "saxony", 2);
    placeUnit(G, "GE", "army", "berlin", 2);
    const check = checkLandBattle(G, "FR", "saxony", "berlin");
    expect(check.ok && check.attackUnits.some((u) => u.id === playerArmy.id)).toBe(false);
  });

  test("control: a US army fights on the US impulse", () => {
    const G = majorImpulseFixture("US");
    G.gw!.usStability = 3;
    const usArmy = placeUnit(G, "US", "army", "saxony", 2);
    placeUnit(G, "GE", "army", "berlin", 2);
    const check = checkLandBattle(G, "FR", "saxony", "berlin");
    expect(check.ok && check.attackUnits.some((u) => u.id === usArmy.id)).toBe(true);
  });

  test("control: a US army may still join a player-launched battle in the player's own impulse", () => {
    const G = maneuverFixture({order: ["FR", "GE"], te: ["FR"], ta: ["GE"], belligerents: ["GE", "FR"]});
    G.powers.GE.alliance = "taCommitted";
    G.powers.FR.alliance = "teCommitted";
    G.activePower = "FR";
    G.flags.gwAllyImpulse = "";
    G.flags.usSide = "te";
    G.gw!.usIn = true;
    G.spaces.saxony.control = "FR";
    G.spaces.berlin.control = "GE";
    const usArmy = placeUnit(G, "US", "army", "saxony", 2);
    expect(placeUnit(G, "GE", "army", "berlin", 2)).toBeDefined();
    const check = checkLandBattle(G, "FR", "saxony", "berlin");
    expect(check.ok && check.attackUnits.some((u) => u.id === usArmy.id)).toBe(true);
  });
});
