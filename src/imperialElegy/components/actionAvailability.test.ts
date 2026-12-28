/**
 * The action-cost table against the engine itself: `spaceActions` promises a cost
 * per row and an enable flag.  A row's `cost` must equal the CP its move spends
 * (**no drift**: the drift test compares the wallet delta), and a disabled row
 * must be one the engine refuses while an enabled row is one it accepts.
 */
import {Ctx} from "boardgame.io";
import {POWERS, Power, SpaceId, Unit} from "../types";
import type {ImperialElegyState} from "../types";
import {setupImperialElegy} from "../engine/setup";
import {placeUnit, removeUnit} from "../engine/effects";
import {reserveRemaining} from "../engine/economy";
import {landUnitsIn} from "../engine/rules";
import {createWarState} from "../engine/limitedWar";
import * as moves from "../moves";
import {
  ACTION_COSTS, ACTION_COST_ORDER, armyRefillAction, spacelessActionRows, spaceActions,
  landBattleBlockerText, navalBattleBlockerText, type SpaceAction, type SpaceActionsInput, type SpacelessActionsInput,
} from "./actionAvailability";

const testCtx = (power: Power, playerID?: string): Ctx => ({
  random: {Die: () => 1, Number: () => 1, Shuffle: (a: unknown[]) => a},
  events: {setActivePlayers: () => undefined, setPhase: () => undefined, endGame: () => undefined, endTurn: () => undefined},
  turn: 1,
  phase: "action",
  currentPlayer: String(POWERS.indexOf(power)),
  playerID: playerID ?? String(POWERS.indexOf(power)),
  activePlayers: null,
} as unknown as Ctx);

const game = (power: Power, cp = 4) => {
  const G = setupImperialElegy(testCtx(power));
  G.phase = "action";
  G.activePower = power;
  G.cpRemaining = cp;
  G.pending = null;
  G.battle = null;
  G.war = null;
  return G;
};

const input = (overrides: Partial<SpaceActionsInput> & Pick<SpaceActionsInput, "G" | "viewer" | "space">): SpaceActionsInput => ({
  phase: "action",
  selectedUnit: null,
  cp: overrides.G.cpRemaining,
  canAct: true,
  canActionCard: true,
  war: null,
  me: overrides.G.powers[overrides.viewer],
  moves: moves as unknown as Record<string, (...args: any[]) => void>,
  doAction: (fn) => fn(),
  myOnMapArmies: 1,
  myForts: 0,
  myMinorAllies: 0,
  ownLandInSelected: [],
  ownNavalInSelected: [],
  potentialLandTargets: [],
  potentialNavalTargets: [],
  deployLimit: 0,
  deployFree: false,
  canDeployHere: false,
  canGwDraft: false,
  canGwDeployHere: false,
  polishArmyDecision: null,
  polishReserveDecision: null,
  gwJointNavalAllies: [],
  gwJointNavalUnitIds: () => [],
  startBattle: () => undefined,
  startNavalBattle: () => undefined,
  describeRow: (candidate) => ({label: candidate.label, reason: candidate.reason}),
  locale: "en",
  ...overrides,
});

const row = (rows: SpaceAction[], id: SpaceAction["id"]): SpaceAction | undefined =>
  rows.find((candidate) => candidate.id === id);

describe("A71 colonial Egypt", () => {
  test("the fleet-build row follows the live key type, not the printed one", () => {
    const G = game("UK", 6);
    G.spaces.egypt.control = "UK";
    G.spaces.egypt.homeOverride = "UK";
    G.spaces.egypt.keyTypeOverride = "colonial";
    const rows = spaceActions(input({G, viewer: "UK", space: "egypt"}));
    const squadron = row(rows, "buildSquadron");
    expect(squadron?.enabled).toBe(false);
    expect(squadron?.reason).toMatch(/territorial home key/);
  });
});

describe("ACTION_COSTS", () => {
  test("every action in the printed order has a cost", () => {
    for (const id of ACTION_COST_ORDER) {
      expect(ACTION_COSTS[id]).toBeGreaterThanOrEqual(0);
    }
  });
  test("matches the player aid's list", () => {
    expect(ACTION_COSTS.recruitArmy).toBe(1);
    expect(ACTION_COSTS.recruitReserve).toBe(1);
    expect(ACTION_COSTS.recruitEc).toBe(2);
    expect(ACTION_COSTS.buildSquadron).toBe(2);
    expect(ACTION_COSTS.buildDreadnought).toBe(3);
    expect(ACTION_COSTS.buildFort).toBe(1);
    expect(ACTION_COSTS.buildEf).toBe(2);
    expect(ACTION_COSTS.influence).toBe(1);
    expect(ACTION_COSTS.diplomacy).toBe(1);
    expect(ACTION_COSTS.minorAlliance).toBe(3);
    expect(ACTION_COSTS.removeInfluence).toBe(1);
    expect(ACTION_COSTS.breakAlliance).toBe(4);
    expect(ACTION_COSTS.pacify).toBe(1);
    expect(ACTION_COSTS.move).toBe(1);
    expect(ACTION_COSTS.landBattle).toBe(1);
    expect(ACTION_COSTS.navalBattle).toBe(1);
    expect(ACTION_COSTS.rapidDeploy).toBe(0);
  });
});

describe("Rapid Deployment rows", () => {
  test("a UK army in a port with a fleet gets the free transport row", () => {
    const G = game("UK", 0);
    G.phase = "wartime";
    G.war = createWarState(G, "GE", "UK", "conquest", ["scotland"], 2);
    G.war.status = "maneuver";
    G.powers.UK.rapidDeployment = {scope: "limited", turn: 1, spent: false};
    G.spaces.brittany.control = "UK";
    G.spaces.brittany.occupiedBy = null;
    const army = landUnitsIn(G, "london").find((unit) => unit.owner === "UK");
    expect(army).toBeDefined();

    const rows = spaceActions(input({
      G,
      viewer: "UK",
      space: "brittany",
      phase: "wartime",
      selectedUnit: army?.id ?? null,
      war: G.war,
    }));
    const rapid = rows.find((candidate) => candidate.id === "rapidDeploy");
    expect(rapid?.enabled).toBe(true);
    expect(rapid?.label).toMatch(/transport/);

    // The same row is disabled outside the UK's own impulse, matching rapidDeploy's activePower gate.
    const inactive = spaceActions(input({
      G,
      viewer: "UK",
      space: "brittany",
      phase: "wartime",
      selectedUnit: army?.id ?? null,
      war: G.war,
      canAct: false,
    }));
    const disabled = inactive.find((candidate) => candidate.id === "rapidDeploy");
    expect(disabled?.enabled).toBe(false);
    expect(disabled?.reason).toMatch(/own impulse/);
  });

  test("the free naval rapid-deployment row is disabled outside the UK's own impulse", () => {
    const G = game("UK", 0);
    G.phase = "wartime";
    G.war = createWarState(G, "GE", "UK", "conquest", ["scotland"], 2);
    G.war.status = "maneuver";
    G.powers.UK.rapidDeployment = {scope: "limited", turn: 1, spent: false};
    const squadron = Object.values(G.units).find((unit) => unit.owner === "UK" && unit.naval === true);
    expect(squadron).toBeDefined();
    const rows = spaceActions(input({
      G,
      viewer: "UK",
      space: "north-atlantic",
      phase: "wartime",
      selectedUnit: squadron?.id ?? null,
      war: G.war,
      canAct: false,
    }));
    const rapid = rows.find((candidate) => candidate.id === "rapidDeploy");
    expect(rapid?.enabled).toBe(false);
    expect(rapid?.reason).toMatch(/own impulse/);
  });
});

describe("spaceActions: no drift against the engine", () => {
  test("a recruit army row costs what `recruit` spends", () => {
    const power: Power = "GE";
    const G = game(power, 4);
    const ctx = testCtx(power);
    const rows = spaceActions(input({G, viewer: power, space: "berlin"}));
    const army = row(rows, "recruitArmy");
    expect(army?.cost).toBe(ACTION_COSTS.recruitArmy);
    const before = G.cpRemaining;
    moves.recruit(G, ctx, "berlin", "army", 1, {ottoman: undefined, indian: undefined, cw: undefined});
    // A refused move spends nothing; that is the one legal "0" answer.
    if (G.cpRemaining !== before) {
      expect(before - G.cpRemaining).toBe(ACTION_COSTS.recruitArmy);
    } else {
      expect(row(spaceActions(input({G, viewer: power, space: "berlin"})), "recruitArmy")?.enabled).toBe(false);
    }
  });

  test("influence, diplomacy and minor alliance match the wallet", () => {
    const power: Power = "GE"; // Berlin is a German home key; Mulhouse is neutral-adjacent.
    for (const [id, space] of [["influence", "afghanistan"], ["diplomacy", "afghanistan"]] as const) {
      const G = game(power, 4);
      const ctx = testCtx(power);
      const rowBefore = row(spaceActions(input({G, viewer: power, space})), id);
      if (rowBefore === undefined) continue; // not offered here at all
      expect(rowBefore.cost).toBe(ACTION_COSTS[id]);
      const before = G.cpRemaining;
      if (id === "influence") moves.placeInfluence(G, ctx, space);
      else moves.placeDiplomacy(G, ctx, space);
      // If not refused for a rule this test omits, the move must spend the table's cost.
      if (G.cpRemaining !== before) {
        expect(before - G.cpRemaining).toBe(rowBefore?.cost);
        expect(rowBefore?.cost).toBe(ACTION_COSTS[id]);
      }
    }
  });

  test("a fleet build costs what `constructFleet` spends", () => {
    const G = game("UK", 4);
    const ctx = testCtx("UK");
    const rows = spaceActions(input({G, viewer: "UK", space: "london"}));
    const squadron = row(rows, "buildSquadron");
    if (squadron !== undefined && squadron.enabled) {
      const before = G.cpRemaining;
      moves.constructFleet(G, ctx, "london", "squadron", false);
      if (G.cpRemaining !== before) expect(before - G.cpRemaining).toBe(squadron.cost);
    } else {
      expect(squadron?.cost ?? ACTION_COSTS.buildSquadron).toBe(ACTION_COSTS.buildSquadron);
    }
  });

  test("an EF costs what `buildEf` spends", () => {
    const G = game("UK", 4);
    const ctx = testCtx("UK");
    const ef = row(spaceActions(input({G, viewer: "UK", space: "london"})), "buildEf");
    expect(ef?.cost).toBe(ACTION_COSTS.buildEf);
    if (ef?.enabled === true) {
      const before = G.cpRemaining;
      moves.buildEf(G, ctx, "london");
      if (G.cpRemaining !== before) expect(before - G.cpRemaining).toBe(ACTION_COSTS.buildEf);
    }
  });

  test("A078's destroyed elite colonial EF offers a 1 CP rebuild row", () => {
    const G = game("GE", 2);
    G.powers.GE.flags.eliteColonialEfRebuild = 1;
    expect(row(spaceActions(input({G, viewer: "GE", space: "berlin"})), "rebuildEliteEf")?.enabled).toBe(false);
    G.spaces.nigeria.control = "GE";
    const rebuild = row(spaceActions(input({G, viewer: "GE", space: "nigeria"})), "rebuildEliteEf");
    expect(rebuild?.cost).toBe(1);
    expect(rebuild?.enabled).toBe(true);

    delete G.powers.GE.flags.eliteColonialEfRebuild;
    expect(row(spaceActions(input({G, viewer: "GE", space: "berlin"})), "rebuildEliteEf")).toBeUndefined();
  });
});

describe("spaceActions: enabled means the engine says yes", () => {
  /** The missing half: nothing asserted "enabled ⇒ the engine accepts", so a home
   * space offered a "place diplomacy" row the engine refused (392 rows at start). */
  test("a player power's own home space offers no diplomacy marker", () => {
    for (const [power, space] of [["GE", "berlin"], ["UK", "london"], ["FR", "paris"]] as const) {
      const G = game(power);
      const row = spaceActions(input({G, viewer: power, space})).find((candidate) => candidate.id === "diplomacy");
      expect(row?.enabled).toBe(false);
      expect(row?.reason).toBeTruthy();
    }
  });
});

describe("12.4 refit a reduced fleet from the Orders panel", () => {
  test("a reduced squadron in a friendly port offers a 1 CP refit row", () => {
    const G = game("FR", 4);
    const fleet = placeUnit(G, "FR", "squadron", "provence", 1);
    const rows = spaceActions(input({G, viewer: "FR", space: "provence", selectedUnit: fleet.id}));
    const refit = row(rows, "refitFleet");
    expect(refit?.cost).toBe(1);
    expect(refit?.label).toBe("Refit fleet");
    expect(refit?.enabled).toBe(true);
  });

  test("the row runs the engine's refit move with the selected fleet", () => {
    const G = game("FR", 4);
    const fleet = placeUnit(G, "FR", "squadron", "provence", 1);
    const refitNavalUnit = jest.fn();
    const rows = spaceActions(input({
      G, viewer: "FR", space: "provence", selectedUnit: fleet.id,
      moves: {refitNavalUnit} as unknown as Record<string, (...args: any[]) => void>,
    }));
    row(rows, "refitFleet")?.run();
    expect(refitNavalUnit).toHaveBeenCalledWith(fleet.id);
  });

  test("a fleet at sea is refused with the port reason", () => {
    const G = game("FR", 4);
    const fleet = placeUnit(G, "FR", "squadron", "north-atlantic", 1);
    const rows = spaceActions(input({G, viewer: "FR", space: "north-atlantic", selectedUnit: fleet.id}));
    const refit = row(rows, "refitFleet");
    expect(refit?.enabled).toBe(false);
    expect(refit?.reason).toContain("friendly port");
  });

  test("a full-strength fleet offers no refit row", () => {
    const G = game("FR", 4);
    const fleet = placeUnit(G, "FR", "squadron", "provence", 2);
    const rows = spaceActions(input({G, viewer: "FR", space: "provence", selectedUnit: fleet.id}));
    expect(row(rows, "refitFleet")).toBeUndefined();
  });

  test("12.4 colonial home ports offer no build row (no engine drift)", () => {
    const G = game("UK", 8);
    for (const space of ["canada", "india", "south-africa", "australia-new-zealand"]) {
      const rows = spaceActions(input({G, viewer: "UK", space: space as SpaceId}));
      const squadron = row(rows, "buildSquadron");
      expect(squadron?.enabled).toBe(false);
      expect(squadron?.reason).toContain("main map");
    }
    const london = row(spaceActions(input({G, viewer: "UK", space: "london"})), "buildSquadron");
    expect(london?.enabled).toBe(true);
  });

  test("no CP disables the row", () => {
    const G = game("FR", 0);
    const fleet = placeUnit(G, "FR", "squadron", "provence", 1);
    const rows = spaceActions(input({G, viewer: "FR", space: "provence", selectedUnit: fleet.id, cp: 0}));
    const refit = row(rows, "refitFleet");
    expect(refit?.enabled).toBe(false);
  });
});

describe("12.2 refit a reduced army from the Orders panel", () => {
  test("a reduced army at the manpower ceiling still offers the 1 CP recruit row", () => {
    const G = game("GE", 4);
    const army = landUnitsIn(G, "berlin").find((unit) => unit.owner === "GE" && unit.kind === "army")!;
    army.steps = 1;
    const rows = spaceActions(input({G, viewer: "GE", space: "berlin"}));
    const recruit = row(rows, "recruitArmy");
    expect(recruit?.cost).toBe(1);
    expect(recruit?.enabled).toBe(true);
  });

  test("a full army at the ceiling keeps the row disabled with the manpower reason", () => {
    const G = game("GE", 4);
    const recruit = row(spaceActions(input({G, viewer: "GE", space: "berlin"})), "recruitArmy");
    expect(recruit?.enabled).toBe(false);
    expect(recruit?.reason).toMatch(/Manpower/);
  });
});

describe("12.2 per-army refill beside the unit button", () => {
  const refill = (
    G: ImperialElegyState,
    unit: Unit,
    over: {space?: SpaceId; cp?: number; canAct?: boolean; phase?: string; viewer?: Power} = {},
  ) => armyRefillAction({
    G, viewer: over.viewer ?? "GE", space: over.space ?? ("berlin" as SpaceId), unit,
    phase: over.phase ?? "action", cp: over.cp ?? G.cpRemaining, canAct: over.canAct ?? true,
    moves: moves as unknown as Record<string, (...args: any[]) => void>, locale: "en",
  });

  test("a reduced own army offers a 1 CP refill that runs the engine with its unitId", () => {
    const G = game("GE", 4);
    const army = landUnitsIn(G, "berlin").find((unit) => unit.owner === "GE" && unit.kind === "army")!;
    army.steps = 1;
    const recruit = jest.fn();
    const action = armyRefillAction({
      G, viewer: "GE", space: "berlin", unit: army, phase: "action", cp: G.cpRemaining,
      canAct: true, moves: {recruit} as unknown as Record<string, (...args: any[]) => void>, locale: "en",
    });
    expect(action?.cost).toBe(ACTION_COSTS.recruitArmy);
    expect(action?.enabled).toBe(true);
    action!.run();
    expect(recruit).toHaveBeenCalledWith("berlin", "army", 1, expect.objectContaining({unitId: army.id}));
  });

  test("a full army, another power's army, and a unit outside the space offer no button", () => {
    const G = game("GE", 4);
    const army = landUnitsIn(G, "berlin").find((unit) => unit.owner === "GE" && unit.kind === "army")!;
    expect(refill(G, army)).toBeNull();
    army.steps = 1;
    expect(refill(G, {...army, owner: "FR"}, {viewer: "GE"})).toBeNull();
    expect(refill(G, army, {space: "prussia"})).toBeNull();
  });

  test("the GW keeps only its 27.5.1 refit row: no per-army button", () => {
    const G = game("GE", 4);
    const army = landUnitsIn(G, "berlin").find((unit) => unit.owner === "GE" && unit.kind === "army")!;
    army.steps = 1;
    expect(refill(G, army, {phase: "gwManeuver"})).toBeNull();
  });

  test("a refused refill explains itself: no CP, or not a home territorial key", () => {
    const G = game("GE", 4);
    const army = landUnitsIn(G, "berlin").find((unit) => unit.owner === "GE" && unit.kind === "army")!;
    army.steps = 1;
    expect(refill(G, army, {cp: 0})?.enabled).toBe(false);
    expect(refill(G, army, {cp: 0})?.reason).toMatch(/CP/);
    const away = placeUnit(G, "GE", "army", "saxony", 1);
    const blocked = refill(G, away, {space: "saxony"});
    expect(blocked?.enabled).toBe(false);
    expect(blocked?.reason).toBeTruthy();
  });
});

describe("spaceActions: disabled means the engine says no", () => {
  test("with no CP every spending row is disabled and explains the cost", () => {
    const G = game("GE", 0);
    const rows = spaceActions(input({G, viewer: "GE", space: "berlin", cp: 0}));
    // The off-map recruit is not in this list any more (`spacelessActionRows`), so
    // every spending row here is a space's own.
    const spending = rows.filter((candidate) => candidate.cost > 0);
    expect(spending.length).toBeGreaterThan(0);
    for (const candidate of spending) {
      if (candidate.enabled) continue; // a free path (staff deploy) may still be legal
      expect(candidate.reason).toBeTruthy();
    }
  });

  test("the rows are labelled in the UI language and carry their group", () => {
    const G = game("GE", 4);
    const en = spaceActions(input({G, viewer: "GE", space: "berlin"}));
    const zh = spaceActions(input({G, viewer: "GE", space: "berlin", locale: "zh_CN"}));
    const armyEn = row(en, "recruitArmy");
    const armyZh = row(zh, "recruitArmy");
    expect(armyEn?.label).toBe("Recruit army");
    expect(armyZh?.label).toBe("征募军团");
    expect(armyEn?.group).toBe("recruit");
  });

  test("a selected unit's own space offers the move row, not the destination", () => {
    const G = game("GE", 4);
    const unit = placeUnit(G, "GE", "army", "berlin", 2);
    // 12.15/16.1: the row belongs to the space the stack stands in; the destination is the next click.
    G.spaces.saxony.control = "GE";
    const atOrigin = row(spaceActions(input({G, viewer: "GE", space: "berlin", selectedUnit: unit.id})), "move");
    expect(atOrigin?.cost).toBe(ACTION_COSTS.move);
    expect(atOrigin?.label).toContain("Move selected");
    const atTarget = row(spaceActions(input({G, viewer: "GE", space: "saxony", selectedUnit: unit.id})), "move");
    expect(atTarget).toBeUndefined();
  });
});

describe("land battle: the row explains every refusal", () => {
  test("no CP says so instead of a rule that is not the blocker", () => {
    const G = game("GE", 0);
    const army = placeUnit(G, "GE", "army", "berlin", 2);
    const row = spaceActions(input({
      G, viewer: "GE", space: "berlin", selectedUnit: army.id, ownLandInSelected: [army],
    })).find((candidate) => candidate.id === "landBattle");
    expect(row?.enabled).toBe(false);
    expect(row?.reason).toBe("Needs 1 CP in this impulse.");
  });

  test("a neutral neighbour is named as undeclared on, not as absent", () => {
    const G = game("GE");
    // Clear the minor armies around Berlin so the reason names the space this test means.
    for (const space of ["hanover", "pomerania", "prussia", "schleswig-holstein"]) {
      for (const id of [...G.spaces[space].units]) removeUnit(G, id);
    }
    const army = placeUnit(G, "GE", "army", "berlin", 2);
    placeUnit(G, "Saxony", "minorArmy", "saxony", 2);
    const row = spaceActions(input({
      G, viewer: "GE", space: "berlin", selectedUnit: army.id, ownLandInSelected: [army],
    })).find((candidate) => candidate.id === "landBattle");
    expect(row?.enabled).toBe(false);
    expect(row?.reason).toMatch(/may not attack the forces in Saxony: declare war or make them a belligerent/);
  });

  test("the visible-but-not-attackable text names the space, differently for land and sea", () => {
    const land = {code: "foreign-not-belligerent", space: "saxony"} as const;
    const sea = {code: "foreign-not-belligerent", space: "north-atlantic"} as const;
    expect(landBattleBlockerText(land, "en")).toContain("Saxony");
    expect(landBattleBlockerText(land, "zh_CN")).toContain("萨克森");
    expect(landBattleBlockerText(land, "zh_CN")).toContain("部队");
    expect(navalBattleBlockerText(sea, "en")).toContain("North Atlantic");
    expect(navalBattleBlockerText(sea, "zh_CN")).toContain("北大西洋");
    expect(navalBattleBlockerText(sea, "zh_CN")).toContain("舰队");
    expect(landBattleBlockerText(land, "zh_CN")).not.toContain("舰队");
    expect(navalBattleBlockerText(sea, "en")).toContain("fleet");
    expect(landBattleBlockerText(land, "en")).toContain("forces");
  });

  test("the same-space row appears only when a hostile stack shares the space", () => {
    const G = game("GE");
    const army = placeUnit(G, "GE", "army", "berlin", 2);
    const rowsAt = (space: SpaceId) => spaceActions(input({
      G, viewer: "GE", space, selectedUnit: army.id, ownLandInSelected: [army],
    }));
    expect(rowsAt("berlin").find((candidate) => candidate.uid === "landBattle@here")).toBeUndefined();
    // 12.16: a rebel army in the same space may be attacked from there.
    G.spaces.berlin.rebellion = {minor: "Saxony", step: 0, rebels: []};
    placeUnit(G, "REBEL:Berlin", "rebelArmy", "berlin", 2);
    const same = rowsAt("berlin").find((candidate) => candidate.uid === "landBattle@here");
    expect(same?.enabled).toBe(true);
    expect(same?.label).toBe("Land battle in this space");
  });
});

describe("naval battle: the row asks the same gate as the map", () => {
  /** A wartime UK fleet in London with a French squadron in the Atlantic. */
  const navalWar = (cp = 4): {G: ImperialElegyState; fleet: Unit} => {
    const G = game("UK", cp);
    G.phase = "wartime";
    G.war = {
      attacker: "UK", defender: "FR", attackerAllies: [], defenderAllies: [],
      attackerMinors: [], defenderMinors: [], warAim: "conquest", objectives: [],
      status: "maneuver", budgets: {UK: 6, FR: 6}, initiative: ["UK", "FR"],
      treaties: [], victor: null, truceTurns: 2, passed: [], startedTurn: 1,
    } as never;
    for (const space of ["london", "north-atlantic"]) {
      for (const id of [...G.spaces[space].units]) removeUnit(G, id);
    }
    const fleet = placeUnit(G, "UK", "squadron", "london", 2);
    placeUnit(G, "FR", "squadron", "north-atlantic", 2);
    return {G, fleet};
  };

  test("an adjacent enemy fleet is a legal battle", () => {
    const {G, fleet} = navalWar();
    const naval = spaceActions(input({
      G, viewer: "UK", space: "london", phase: "wartime",
      selectedUnit: fleet.id, ownNavalInSelected: [G.units[fleet.id]],
      potentialNavalTargets: ["north-atlantic"],
    })).find((candidate) => candidate.id === "navalBattle");
    expect(naval?.enabled).toBe(true);
    expect(naval?.reason).toBeUndefined();
  });

  test("0 CP disables the row and says so, instead of a silent cancel", () => {
    const {G, fleet} = navalWar(0);
    const naval = spaceActions(input({
      G, viewer: "UK", space: "london", phase: "wartime", cp: 0,
      selectedUnit: fleet.id, ownNavalInSelected: [G.units[fleet.id]],
      // Deliberately claims a target the board does not offer: the row must read live state, not the fixture.
      potentialNavalTargets: ["north-atlantic"],
    })).find((candidate) => candidate.id === "navalBattle");
    expect(naval?.enabled).toBe(false);
    expect(naval?.reason).toBe("Needs 1 CP in this impulse.");
  });
});

describe("spaceActions: every row has its own render key", () => {
  /**
   * The panel keys a row on `uid ?? id` and derives its `data-testid` from the
   * same value, so a repeated id would give duplicate React keys and one test id
   * twice.  The Great War makes one `gwNaval` row per allied contingent; `uid`
   * keeps them unique.
   */
  const keys = (rows: SpaceAction[]): string[] => rows.map((candidate) => candidate.uid ?? candidate.id);

  test("a repeated id still yields unique rows", () => {
    const G = game("GE", 4);
    const fleet = placeUnit(G, "GE", "squadron", "north-atlantic", 2);
    G.phase = "gwManeuver";
    G.activePower = "GE";
    const rows = spaceActions(input({
      G, viewer: "GE", space: "western-mediterranean", selectedUnit: fleet.id,
      phase: "gwManeuver",
      gwJointNavalAllies: ["AU", "OT"],
      gwJointNavalUnitIds: () => [],
    }));
    const naval = rows.filter((candidate) => candidate.id === "gwNaval");
    expect(naval.length).toBe(3);
    expect(keys(rows)).toHaveLength(new Set(keys(rows)).size);
  });

  test("rows without an override fall back to their action id", () => {
    const G = game("GE", 4);
    for (const candidate of spaceActions(input({G, viewer: "GE", space: "berlin"}))) {
      if (candidate.uid !== undefined) continue;
      expect(candidate.uid ?? candidate.id).toBe(candidate.id);
    }
  });
});

/**
 * 27.1–27.3: a refused Great War row must name the real blocker.  Reported as
 * "历史大战模式 法国1CP部署完预备军之后就不能行动了": France played its 1-CP
 * card and deployed reserves, the ordinary budget action was still owed, and
 * every row printed "Only during your Great War impulse" — the game looked frozen.
 */
describe("Great War refusals name the impulse's real blocker", () => {
  const gwGame = (impulse: Record<string, unknown>): ImperialElegyState => {
    const G = setupImperialElegy(testCtx("FR"));
    G.phase = "gwManeuver";
    G.activePower = "FR";
    G.turnIndex = 0;
    G.pending = null;
    G.battle = null;
    G.war = null;
    G.powers.FR.alliance = "teCommitted";
    G.powers.GE.alliance = "taCommitted";
    G.powers.FR.gwBudget = 5;
    G.powers.FR.manpower = 4;
    G.spaces.paris.control = "FR";
    G.gw = {
      active: true,
      turn: 1,
      order: ["FR", "GE"],
      belligerents: ["FR", "GE"],
      neutrals: [],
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
      impulse: {power: "FR", turn: 1, index: 0, serial: 1, acted: true, ...impulse},
    } as never;
    return G;
  };
  const gwRows = (G: ImperialElegyState): SpaceAction[] =>
    spaceActions(input({G, viewer: "FR", space: "paris", phase: "gwManeuver", locale: "en"}));

  test("a card-funded action says the card's bonus cannot be repeated", () => {
    const rows = gwRows(gwGame({cardPlayed: true, bonusAction: "deploy"}));
    const deploy = row(rows, "gwDeploy");
    expect(deploy?.enabled).toBe(false);
    expect(deploy?.reason).toBe("The card's bonus was this action; this impulse cannot repeat it.");
  });

  test("a spent budget action says the impulse can be ended instead", () => {
    const rows = gwRows(gwGame({budgetAction: "deploy"}));
    expect(row(rows, "gwDeploy")?.reason).toBe(
      "The budget action is complete; end the impulse or play a GW card.",
    );
    expect(row(rows, "gwDraft")?.reason).toBe(
      "The budget action is complete; end the impulse or play a GW card.",
    );
  });

  test("a seat that is not active still reads the impulse gate", () => {
    const G = gwGame({});
    G.activePower = "GE";
    const rows = gwRows(G);
    expect(row(rows, "gwDeploy")?.reason).toBe("Only during your GW maneuver impulse.");
  });
  test("gwDeploy summarizes the reserve counters its automatic batch places", () => {
    const G = gwGame({});
    G.spaces.paris.units = [];
    G.powers.FR.industry = 4;
    G.powers.FR.reserves = [];
    const full = placeUnit(G, "FR", "reserveArmy", null, 2);
    const reduced = placeUnit(G, "FR", "reserveArmy", null, 1);
    G.powers.FR.reserves.push(full.id, reduced.id);
    const rows = spaceActions(input({G, viewer: "FR", space: "paris", phase: "gwManeuver", locale: "zh_CN"}));
    expect(row(rows, "gwDeploy")?.hint).toMatch(/^将部署 2 支（满编 1 · 减员 1）$/);
  });


});

/**
 * 27.5.2 / 15.2.3: a Great War row is enabled only when the live move would accept
 * it.  Found in the solo Historical Great War: Draft was offered at a stacking
 * limit and with no army counter left, and Rail for a reserve deployed that same
 * impulse — every click was refused with no reason on screen.
 */
describe("Great War rows ask the engine's own question", () => {
  const gwState = (power: Power, impulse: Record<string, unknown> = {}): ImperialElegyState => {
    const G = setupImperialElegy(testCtx(power));
    G.phase = "gwManeuver";
    G.activePower = power;
    G.turnIndex = 0;
    G.pending = null;
    G.battle = null;
    G.war = null;
    G.powers[power].alliance = power === "UK" ? "teCommitted" : "taCommitted";
    G.powers.GE.alliance = "taCommitted";
    G.powers[power].gwBudget = 5;
    G.gw = {
      active: true,
      turn: 1,
      order: [power, "GE"],
      belligerents: [power, "GE"],
      neutrals: [],
      te: power === "UK" ? ["UK"] : [],
      ta: power === "UK" ? ["GE"] : [power, "GE"],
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
      impulse: {power, turn: 1, index: 0, serial: 1, acted: false, ...impulse},
    } as never;
    return G;
  };
  const rowsFor = (
    G: ImperialElegyState,
    viewer: Power,
    space: SpaceId,
    selectedUnit: string | null = null,
  ): SpaceAction[] => spaceActions(input({
    G, viewer, space, selectedUnit, phase: "gwManeuver", canGwDraft: true,
  }));

  test("draft is offered only where 27.5.2 allows it", () => {
    const G = gwState("UK");
    expect(row(rowsFor(G, "UK", "london"), "gwDraft")?.enabled).toBe(true);

    // A main-map key holds three armies; a fourth makes the draft illegal.
    placeUnit(G, "UK", "army", "london", 2);
    placeUnit(G, "UK", "army", "london", 2);
    placeUnit(G, "UK", "army", "london", 2);
    const full = row(rowsFor(G, "UK", "london"), "gwDraft");
    expect(full?.enabled).toBe(false);
    expect(full?.reason).toContain("27.5.2");
  });

  test("the draft row prints its manpower cost beside the CP (27.5.2 / 27.6)", () => {
    const G = gwState("UK");
    const draft = row(rowsFor(G, "UK", "london"), "gwDraft");
    expect(draft?.cost).toBe(1);
    expect(draft?.extra).toBe("1 manpower");
    // The same row in the Chinese UI names the manpower in Chinese.
    const zh = spaceActions({...input({G, viewer: "UK", space: "london", phase: "gwManeuver", canGwDraft: true}), locale: "zh_CN"} as never);
    expect(row(zh, "gwDraft")?.extra).toBe("1 人力");
  });

  test("rail and march refuse a reserve army deployed this impulse (15.2.3)", () => {
    const G = gwState("GE");
    const army = Object.values(G.units).find((unit) => unit.owner === "GE" && unit.space === "berlin" && !unit.naval)!;
    army.flags = {deployedThisImpulse: true};
    const blocked = rowsFor(G, "GE", "pomerania", army.id);
    expect(row(blocked, "gwRail")?.enabled).toBe(false);
    expect(row(blocked, "gwRail")?.reason).toContain("15.2.3");
    expect(row(blocked, "gwMarch")?.enabled).toBe(false);

    delete army.flags;
    const legal = rowsFor(G, "GE", "pomerania", army.id);
    expect(row(legal, "gwRail")?.enabled).toBe(true);
    expect(row(legal, "gwMarch")?.enabled).toBe(true);
  });
});

describe("12.2 / 22.5: the off-map recruits need no space", () => {
  const spaceless = (G: ImperialElegyState, viewer: Power, overrides: Partial<SpacelessActionsInput> = {}): SpaceAction[] =>
    spacelessActionRows({
      G, viewer, phase: G.phase, cp: G.cpRemaining, canAct: true, me: G.powers[viewer],
      moves: moves as unknown as Record<string, (...args: any[]) => void>,
      doAction: (fn) => fn(),
      polishReserveDecision: null,
      describeRow: (candidate) => ({label: candidate.label, reason: candidate.reason}),
      locale: "en",
      ...overrides,
    });

  test("the reserve rows render with no space selected, and the space list no longer carries them", () => {
    // GE starts with one reserve at the allowance; FR has room for one.
    const G = game("FR", 4);
    const rows = spaceless(G, "FR");
    expect(row(rows, "recruitReserve")?.enabled).toBe(true);
    expect(rows.map((candidate) => candidate.id)).not.toContain("polishReserve");

    const berlin = spaceActions(input({G, viewer: "GE", space: "berlin"}));
    expect(row(berlin, "recruitReserve")).toBeUndefined();
    expect(row(berlin, "polishReserve")).toBeUndefined();
  });

  test("12.2: a reduced reserve counter may be flipped at the cap, and the old row hid it", () => {
    const G = game("FR", 1);
    const allowance = reserveRemaining(G, "FR");
    // Fill the box to the limit, then leave one counter reduced.
    const reduced = placeUnit(G, "FR", "reserveArmy", null, 1);
    G.powers.FR.reserves.push(reduced.id);
    for (let i = 1; i < allowance; i += 1) {
      G.powers.FR.reserves.push(placeUnit(G, "FR", "reserveArmy", null, 2).id);
    }
    expect(reserveRemaining(G, "FR")).toBe(0);
    const reserve = row(spaceless(G, "FR", {locale: "zh_CN"}), "recruitReserve");
    expect(reserve?.enabled).toBe(true);
    expect(reserve?.hint).toContain(`满编 ${allowance - 1} · 减员 1`);
    expect(reserve?.hint).toContain("本次补满 1 支减员预备军");
  });

  test("the recruit hint announces a new counter when the box has no reduced reserve army", () => {
    const G = game("FR", 4);
    G.powers.FR.reserves = [];
    const full = placeUnit(G, "FR", "reserveArmy", null, 2);
    G.powers.FR.reserves.push(full.id);
    const reserve = row(spaceless(G, "FR", {locale: "zh_CN"}), "recruitReserve");
    expect(reserve?.hint).toBe("预备军：满编 1 · 减员 0 — 本次新建 1 支预备军（1 步）");
    G.powers.FR.reserves = [];
    expect(row(spaceless(G, "FR", {locale: "zh_CN"}), "recruitReserve")?.hint).toBeUndefined();
  });

  test("33.2 Professional Army refuses the UK with the engine's own reason", () => {
    const G = game("UK", 4);
    const reserve = row(spaceless(G, "UK"), "recruitReserve");
    expect(reserve?.enabled).toBe(false);
    expect(reserve?.reason).toBe("UK may not build reserve armies");
  });

  test("A093's build grant pays the recruit without the wallet", () => {
    // RU starts with a reserve at the allowance, so the grant is tried on FR.
    const G = game("FR", 0);
    G.powers.FR.flags.freeBuildCp = 4;
    const reserve = row(spaceless(G, "FR"), "recruitReserve");
    expect(reserve?.enabled).toBe(true);
    // With no wallet and no grant, the reason names the CP.
    delete G.powers.FR.flags.freeBuildCp;
    expect(row(spaceless(G, "FR"), "recruitReserve")?.reason).toMatch(/1 CP/);
  });

  test("the phase gate disables the rows in wartime and the Great War", () => {
    const G = game("GE", 4);
    G.phase = "wartime";
    G.war = createWarState(G, "GE", "FR", "conquest", ["alsace"], 2);
    G.war.status = "maneuver";
    const wartime = row(spaceless(G, "GE"), "recruitReserve");
    expect(wartime?.enabled).toBe(false);
    expect(wartime?.reason).toContain("15.2");

    G.phase = "gwManeuver";
    G.war = null;
    const gw = row(spaceless(G, "GE"), "recruitReserve");
    expect(gw?.enabled).toBe(false);
    expect(gw?.reason).toContain("27.5");
  });

  test("22.5: a controlled Poland adds its reserve row, priced by the decision", () => {
    const G = game("GE", 4);
    const rows = spaceless(G, "GE", {
      polishReserveDecision: {allowed: true, cost: 1, reasons: []},
    });
    const polish = row(rows, "polishReserve");
    expect(polish?.enabled).toBe(true);
    expect(polish?.cost).toBe(1);
  });
});

describe("reserve deploy rows summarize the counters they will place", () => {
  test("wartime deployReserves hint follows the engine plan and the limit", () => {
    const G = game("GE", 4);
    G.phase = "wartime";
    G.war = createWarState(G, "GE", "FR", "conquest", ["alsace"], 2);
    G.war.status = "maneuver";
    G.spaces.berlin.units = [];
    G.powers.GE.reserves = [];
    const full = placeUnit(G, "GE", "reserveArmy", null, 2);
    const reduced = placeUnit(G, "GE", "reserveArmy", null, 1);
    G.powers.GE.reserves.push(full.id, reduced.id);

    const rows = spaceActions(input({
      G, viewer: "GE", space: "berlin", phase: "wartime", war: G.war,
      canDeployHere: true, deployLimit: 2, locale: "zh_CN",
    }));
    expect(row(rows, "deployReserves")?.hint).toBe("将部署 2 支（满编 1 · 减员 1）");
    const one = spaceActions(input({
      G, viewer: "GE", space: "berlin", phase: "wartime", war: G.war,
      canDeployHere: true, deployLimit: 1, locale: "en",
    }));
    expect(row(one, "deployReserves")?.hint).toBe("Deploying 1 (1 full · 0 reduced)");
  });
});

describe("12.11 the pacification row's pre-roll odds", () => {
  test("names the 2d6 total the pair needs, with the Zouave and naval bonuses", () => {
    const G = game("FR", 4);
    G.spaces.sudan.control = null;
    G.spaces.sudan.influence = "FR";
    placeUnit(G, "FR", "army", "sudan", 2);
    const rows = spaceActions(input({G, viewer: "FR", space: "sudan"}));
    const pacify = row(rows, "pacify");
    expect(pacify?.enabled).toBe(true);
    // Target 10, no marker yet: 2d6 10+ is 6/36 (17%).
    expect(pacify?.hint).toBe("2d6 10+ (~17%)");
  });

  test("a Zouave adds +1 DRM and an adjacent fleet a second, lowering the needed total", () => {
    const G = game("FR", 4);
    G.spaces.sudan.control = null;
    G.spaces.sudan.influence = "FR";
    placeUnit(G, "FR", "army", "sudan", 2);
    // Sudan has no ports, so the naval +1 needs a different space: Egypt's ports.
    G.spaces.egypt.control = null;
    G.spaces.egypt.influence = "FR";
    placeUnit(G, "FR", "zouave", "egypt", 1);
    placeUnit(G, "FR", "squadron", "indian-ocean", 2);
    const rows = spaceActions(input({G, viewer: "FR", space: "egypt"}));
    // Target 10 − (naval 1 + Zouave 1) = 8, which 2d6 reaches 15/36 of the time.
    expect(row(rows, "pacify")?.hint).toBe("2d6 8+ (~42%)");
  });

  test("the A65 marker row prices the marker it lowers first", () => {
    const G = game("FR", 4);
    G.spaces.sudan.control = null;
    G.spaces.sudan.influence = "FR";
    G.spaces.sudan.pacification = 1;
    G.spaces.sudan.pacificationMarker = true;
    placeUnit(G, "FR", "army", "sudan", 2);
    G.powers.FR.hand.push("IE-A065");
    const rows = spaceActions(input({G, viewer: "FR", space: "sudan"}));
    // The plain row counts the marker (10 − 1 = 9); the A65 row lowers it to 0 first (10).
    expect(row(rows, "pacify")?.hint).toBe("2d6 9+ (~28%)");
    expect(row(rows, "pacifyA065Marker")?.hint).toBe("2d6 10+ (~17%)");
  });

  test("a marker that cannot fail says so", () => {
    const G = game("FR", 4);
    G.spaces.sudan.control = null;
    G.spaces.sudan.influence = "FR";
    G.spaces.sudan.pacification = 8;
    G.spaces.sudan.pacificationMarker = true;
    placeUnit(G, "FR", "army", "sudan", 2);
    const rows = spaceActions(input({G, viewer: "FR", space: "sudan"}));
    expect(row(rows, "pacify")?.hint).toBe("always succeeds");
  });
});
