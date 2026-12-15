/**
 * 13.1.1 / 21.2 / 21.4 — rebels and wars of liberation, three printed clauses
 * the engine used to miss: 21.4's enemy units defend first (rebels used to take
 * losses there), 13.1.1 makes rebels friendly to a liberating attacker, and
 * 21.2 lets a solely rebel-held space count as occupied for the attacker — a
 * rebel-held objective wins the war and supplies without garrison.
 */
import type {Ctx} from "boardgame.io";
import type {ImperialElegyState, Power, WarState} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {beginLandBattle, canBeginLandBattle, finishBattle, supportCandidates} from "./engine/combat";
import {classifyVictory} from "./engine/limitedWar";
import {placeUnit, removeUnit} from "./engine/effects";
import {hasLoc, locFriendlySpace, recordOccupation} from "./engine/rules";

const makeCtx = (dice: number[] = [], playerID: string | null = "0"): Ctx => {
  let index = 0;
  return {
    playerID,
    random: {Die: (_sides: number) => dice[Math.min(index++, dice.length - 1)] ?? 3},
    events: {setPhase: () => undefined, setActivePlayers: () => undefined, endGame: () => undefined, endTurn: () => undefined},
    turn: 1,
    phase: "wartime",
  } as unknown as Ctx;
};

const fresh = (): ImperialElegyState => setupImperialElegy(makeCtx());

const warState = (
  attacker: Power,
  defender: Power,
  aim: WarState["warAim"],
  objectives: string[],
): WarState => ({
  attacker,
  defender,
  attackerAllies: [],
  defenderAllies: [],
  attackerMinors: [],
  defenderMinors: [],
  warAim: aim,
  objectives,
  status: "maneuver",
  budgets: {},
  initiative: [],
  treaties: [],
  victor: null,
  truceTurns: 2,
  passed: [],
  startedTurn: 1,
} as unknown as WarState);

const clearLand = (G: ImperialElegyState, space: string): void => {
  for (const id of [...G.spaces[space].units]) {
    const unit = G.units[id];
    if (unit !== undefined && unit.naval !== true) removeUnit(G, id);
  }
};

const placeRebellion = (
  G: ImperialElegyState,
  space: string,
  minor: string,
  armies = 1,
): string[] => {
  clearLand(G, space);
  G.spaces[space].rebellion = {minor, step: 0, rebels: []};
  const ids: string[] = [];
  for (let i = 0; i < armies; i += 1) {
    const rebel = placeUnit(G, `REBEL:${minor}`, "rebelArmy", space, 2);
    ids.push(rebel.id);
    G.spaces[space].rebellion!.rebels.push(rebel.id);
  }
  return ids;
};

describe("21.4 attacking a space with rebels and enemy units", () => {
  test("rebels stand out of the battle while enemy-power units defend it", () => {
    const G = fresh();
    G.war = warState("RU", "OT", "conquest", ["bulgaria"]);
    G.spaces.bulgaria.rebellion = {minor: "Bulgars", step: 0, rebels: []};
    const otArmy = placeUnit(G, "OT", "army", "bulgaria", 2);
    const rebel = placeUnit(G, "REBEL:Bulgars", "rebelArmy", "bulgaria", 2);
    G.spaces.bulgaria.rebellion!.rebels.push(rebel.id);
    const ruArmy = placeUnit(G, "RU", "army", "serbia", 2);

    const battle = beginLandBattle(G, makeCtx(), "RU", "serbia", "bulgaria");
    expect(battle).not.toBeNull();
    expect(battle!.mainDefense).toEqual([otArmy.id]);
    expect(battle!.mainDefense).not.toContain(rebel.id);
    void ruArmy;
  });

  test("the rebels are still a legal battle on their own afterwards", () => {
    const G = fresh();
    G.war = warState("RU", "OT", "conquest", ["bulgaria"]);
    placeRebellion(G, "bulgaria", "Bulgars");
    const ruArmy = placeUnit(G, "RU", "army", "serbia", 2);
    expect(canBeginLandBattle(G, "RU", "serbia", "bulgaria")).toBe(true);
    void ruArmy;
  });
});

describe("13.1.1 friendly rebels in a liberation war", () => {
  test("the attacker cannot battle the rebels it is liberating", () => {
    const G = fresh();
    G.war = warState("RU", "OT", "liberation", ["bulgaria"]);
    placeRebellion(G, "bulgaria", "Bulgars");
    placeUnit(G, "RU", "army", "serbia", 2);
    expect(canBeginLandBattle(G, "RU", "serbia", "bulgaria")).toBe(false);
    expect(beginLandBattle(G, makeCtx(), "RU", "serbia", "bulgaria")).toBeNull();
  });

  test("rebels outside the objectives stay hostile to the attacker", () => {
    const G = fresh();
    G.war = warState("RU", "OT", "liberation", ["bulgaria"]);
    placeRebellion(G, "macedonia", "Macedonians");
    placeUnit(G, "RU", "army", "serbia", 2);
    expect(canBeginLandBattle(G, "RU", "serbia", "macedonia")).toBe(true);
  });

  test("the defender still fights the rebels in the liberated space", () => {
    const G = fresh();
    G.war = warState("RU", "OT", "liberation", ["bulgaria"]);
    placeRebellion(G, "bulgaria", "Bulgars");
    placeUnit(G, "OT", "army", "serbia", 2);
    expect(canBeginLandBattle(G, "OT", "serbia", "bulgaria")).toBe(true);
  });
});

describe("21.2 rebels occupy liberation objectives for the attacker", () => {
  test("a rebel-held objective wins the war as a normal victory", () => {
    const G = fresh();
    G.war = warState("RU", "OT", "liberation", ["bulgaria"]);
    placeRebellion(G, "bulgaria", "Bulgars", 2);
    const victory = classifyVictory(G, G.war);
    expect(victory.primary).toBe("normal");
    expect(victory.victor).toBe("attacker");
  });

  test("the rebel-held objective supplies the attacker's stack", () => {
    const G = fresh();
    G.war = warState("AU", "OT", "liberation", ["bulgaria"]);
    placeRebellion(G, "bulgaria", "Bulgars");
    G.spaces.serbia.control = "AU";
    placeUnit(G, "AU", "army", "bulgaria", 2);
    // 21.4's friendly-rebel exception: the stack beside the rebels takes the marker.
    recordOccupation(G, "bulgaria");
    expect(G.spaces.bulgaria.occupiedBy).toBe("AU");
    expect(locFriendlySpace(G, "bulgaria", "AU")).toBe(true);
    expect(hasLoc(G, "AU", "bulgaria")).toBe(true);
  });

  test("hostile rebels in the same space block the occupation and the LoC", () => {
    const G = fresh();
    G.war = warState("RU", "OT", "conquest", ["bulgaria"]);
    placeRebellion(G, "bulgaria", "Bulgars");
    placeUnit(G, "RU", "army", "bulgaria", 2);
    expect(locFriendlySpace(G, "bulgaria", "RU")).toBe(false);
    const occupation = recordOccupation(G, "bulgaria");
    expect(occupation.after).toBeNull();
  });

  test("friendly rebels do not block the attacker's occupation marker", () => {
    const G = fresh();
    G.war = warState("RU", "OT", "liberation", ["bulgaria"]);
    placeRebellion(G, "bulgaria", "Bulgars");
    placeUnit(G, "RU", "army", "bulgaria", 2);
    const occupation = recordOccupation(G, "bulgaria");
    expect(occupation.after).toBe("RU");
  });
});

describe("21.2 rebel armies supporting a battle", () => {
  const battleFixture = (aim: WarState["warAim"], objectives: string[]) => {
    const G = fresh();
    G.war = warState("RU", "OT", aim, objectives);
    for (const id of ["serbia", "romania", "bulgaria"]) clearLand(G, id);
    G.spaces.serbia.control = "RU";
    G.spaces.romania.control = "OT";
    placeUnit(G, "RU", "army", "serbia", 2);
    placeUnit(G, "OT", "army", "romania", 2);
    const rebels = placeRebellion(G, "bulgaria", "Bulgars");
    const battle = beginLandBattle(G, makeCtx(), "RU", "serbia", "romania");
    if (!battle) throw new Error("the battle did not start");
    return {G, battle, rebels};
  };

  test("friendly rebels in a liberation objective may support the attacker only", () => {
    const {G, battle, rebels} = battleFixture("liberation", ["bulgaria"]);
    const attacker = supportCandidates(G, "RU", battle, "attacker").find((entry) => entry.space === "bulgaria");
    expect(attacker).toBeDefined();
    expect(attacker!.units).toEqual(expect.arrayContaining(rebels));
    const defender = supportCandidates(G, "OT", battle, "defender").find((entry) => entry.space === "bulgaria");
    expect(defender).toBeUndefined();
  });

  test("hostile rebels may support neither side", () => {
    const {G, battle} = battleFixture("conquest", ["bulgaria"]);
    expect(supportCandidates(G, "RU", battle, "attacker").find((entry) => entry.space === "bulgaria")).toBeUndefined();
    expect(supportCandidates(G, "OT", battle, "defender").find((entry) => entry.space === "bulgaria")).toBeUndefined();
  });
});

describe("21.4 rebels stand out of a battle under enemy-power defence", () => {
  const finishFixture = (aim: WarState["warAim"], objectives: string[]) => {
    const G = fresh();
    G.war = warState("RU", "OT", aim, objectives);
    for (const id of ["serbia", "macedonia", "bulgaria"]) clearLand(G, id);
    G.spaces.serbia.control = "RU";
    for (const id of ["bosnia-herzegovina", "romania", "istanbul"]) G.spaces[id].control = "RU";
    G.spaces.bulgaria.control = "OT";
    G.spaces.macedonia.control = "OT";
    const ru = placeUnit(G, "RU", "army", "serbia", 2);
    const rebels = placeRebellion(G, "bulgaria", "Bulgars");
    const ot = placeUnit(G, "OT", "army", "bulgaria", 2);
    const battle = beginLandBattle(G, makeCtx(), "RU", "serbia", "bulgaria");
    if (!battle) throw new Error("the battle did not start");
    G.pending = null;
    battle.winner = "attacker";
    battle.attackerLosses = 0;
    battle.defenderLosses = 0;
    finishBattle(G, makeCtx());
    return {G, ru, ot, rebels, battle};
  };

  test("hostile rebels survive the retreat and block the occupation marker", () => {
    const {G, ru, ot, rebels} = finishFixture("conquest", ["bulgaria"]);
    expect(G.units[ot.id]?.space).toBe("macedonia");
    expect(G.units[rebels[0]]?.space).toBe("bulgaria");
    expect(G.spaces.bulgaria.rebellion).not.toBeNull();
    expect(G.units[ru.id]?.space).toBe("bulgaria");
    expect(G.spaces.bulgaria.occupiedBy ?? null).toBeNull();
  });

  test("friendly liberation rebels survive and still allow the occupation marker", () => {
    const {G, ru, ot, rebels} = finishFixture("liberation", ["bulgaria"]);
    expect(G.units[ot.id]?.space).toBe("macedonia");
    expect(G.units[rebels[0]]?.space).toBe("bulgaria");
    expect(G.spaces.bulgaria.rebellion).not.toBeNull();
    expect(G.units[ru.id]?.space).toBe("bulgaria");
    expect(G.spaces.bulgaria.occupiedBy).toBe("RU");
  });
});
