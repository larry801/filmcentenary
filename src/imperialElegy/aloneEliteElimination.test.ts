/**
 * 5.1.3 / 5.1.5 / 5.1.6 — a counter left alone is eliminated.
 *
 * 5.1.3: an EC "must always begin and end their movement stacked with ... an
 * army ... If an EC is ever alone in a space at the end of a combat or at the end
 * of a movement, it is eliminated." 5.1.5's elite colonial EFs and 5.1.6's
 * Zouaves add the same clause (`isEliteKind` covers all three).
 *
 * The sweep runs at every printed moment: end of battle (`finishBattle`), after a
 * resolved pending (`resolvePending`) and at the impulse boundary
 * (`beginImpulseUpkeep`). 5.1.4 EFs and 5.1.2 reserve armies print only the
 * weaker form, so they are left alone; setup's lone counters carry
 * `SETUP_PLACEMENT_FLAG`, so a printed 1850 position is never swept early.
 */
import type {Ctx} from "boardgame.io";
import type {ImperialElegyState, Power, WarState} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {placeUnit} from "./engine/effects";
import {beginLandBattle, resolveBattleRoll} from "./engine/combat";
import {beginImpulseUpkeep, eliminateAloneEliteUnits, landUnitsIn} from "./engine/rules";
import {redeploy} from "./moves";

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

/** A quiet board: no units anywhere, every space uncontrolled. */
const blank = (): ImperialElegyState => {
  const G = setupImperialElegy(makeCtx());
  G.pending = null;
  G.pendingStack = [];
  G.battle = null;
  G.war = null;
  G.units = {};
  for (const state of Object.values(G.spaces)) {
    state.units = [];
    state.control = null;
    state.occupiedBy = null;
    state.ally = null;
    state.influence = null;
  }
  for (const power of POWERS) G.powers[power].alliance = "neutral";
  return G;
};

const unitsInSpace = (G: ImperialElegyState, space: string): string[] =>
  landUnitsIn(G, space).map((unit) => unit.kind).sort();

describe("5.1.3 — a counter alone in a space is eliminated", () => {
  test("each printed counter kind is swept when no army of its owner stacks with it", () => {
    const G = blank();
    for (const space of ["berlin", "vienna", "paris"]) G.spaces[space].control = null;
    const ec = placeUnit(G, "GE", "eliteCorps", "berlin", 1);
    const colonial = placeUnit(G, "GE", "eliteColonialEf", "vienna", 1);
    const zouave = placeUnit(G, "FR", "zouave", "paris", 1);

    const eliminated = eliminateAloneEliteUnits(G);

    expect(eliminated.map((entry) => entry.unitId).sort()).toEqual([ec.id, colonial.id, zouave.id].sort());
    expect(G.units[ec.id]).toBeUndefined();
    expect(G.units[colonial.id]).toBeUndefined();
    expect(G.units[zouave.id]).toBeUndefined();
    expect(G.log.some((entry) => entry.key === "aloneEliteEliminated")).toBe(true);
  });

  test("a counter stacked with one of its own armies stays", () => {
    const G = blank();
    placeUnit(G, "GE", "army", "berlin", 2);
    const ec = placeUnit(G, "GE", "eliteCorps", "berlin", 1);
    const colonial = placeUnit(G, "GE", "eliteColonialEf", "berlin", 1);

    expect(eliminateAloneEliteUnits(G)).toHaveLength(0);
    expect(G.units[ec.id]).toBeDefined();
    expect(G.units[colonial.id]).toBeDefined();
  });

  test("another power's army does not shelter a counter, and a sweeper is idempotent", () => {
    const G = blank();
    G.phase = "wartime";
    G.war = warState("GE", "FR");
    placeUnit(G, "FR", "army", "berlin", 2);
    const ec = placeUnit(G, "GE", "eliteCorps", "berlin", 1);

    expect(eliminateAloneEliteUnits(G)).toHaveLength(1);
    expect(G.units[ec.id]).toBeUndefined();
    expect(eliminateAloneEliteUnits(G)).toHaveLength(0);
  });

  test("5.1.4 EFs and 5.1.2 reserve armies are not swept by the EC clause", () => {
    const G = blank();
    const ef = placeUnit(G, "GE", "expeditionary", "berlin", 1);
    const reserve = placeUnit(G, "GE", "reserveArmy", "vienna", 1);

    expect(eliminateAloneEliteUnits(G)).toHaveLength(0);
    expect(G.units[ef.id]).toBeDefined();
    expect(G.units[reserve.id]).toBeDefined();
  });

  test("the campaign setup's own lone counters are exempt until the game moves on", () => {
    // The real fixture: a FR Zouave starts alone in Algeria.
    const placed = setupImperialElegy(makeCtx());
    const zouave = Object.values(placed.units).find((unit) => unit.kind === "zouave" && unit.owner === "FR");
    expect(zouave?.space).toBe("algeria");
    expect(eliminateAloneEliteUnits(placed, {space: "algeria"})).toHaveLength(0);
    expect(placed.units[zouave!.id]).toBeDefined();
    placed.turn += 1;
    expect(eliminateAloneEliteUnits(placed, {space: "algeria"})).toHaveLength(1);
    expect(placed.units[zouave!.id]).toBeUndefined();
  });

  test("the impulse boundary sweeps a counter an army left behind", () => {
    const G = blank();
    G.phase = "action";
    G.activePower = "GE";
    G.powers.GE.flags.homeChosen = true;
    G.turnIndex = 4;
    const army = placeUnit(G, "GE", "army", "berlin", 2);
    const ec = placeUnit(G, "GE", "eliteCorps", "berlin", 1);

    // The army leaves without its EC (a redeployment path the engine allows),
    // then the impulse ends.
    G.spaces.berlin.units = G.spaces.berlin.units.filter((id) => id !== army.id);
    G.spaces.bavaria.units.push(army.id);
    army.space = "bavaria";

    beginImpulseUpkeep(G, makeCtx(), "GE");
    expect(G.units[ec.id]).toBeUndefined();
    expect(unitsInSpace(G, "berlin")).toEqual([]);
  });

  test("a live redeployment of the army that carried it is settled at the next upkeep", () => {
    const G = blank();
    G.phase = "action";
    G.activePower = "GE";
    G.turnIndex = 4;
    for (const space of ["berlin", "saxony"]) G.spaces[space].control = "GE";
    const army = placeUnit(G, "GE", "army", "berlin", 2);
    const ec = placeUnit(G, "GE", "eliteCorps", "berlin", 1);
    G.powers.GE.hand = [];
    G.cpRemaining = 3;
    G.powers.GE.flags.homeChosen = true;

    expect(redeploy(G, makeCtx([], seat("GE")), army.id, "saxony")).toBeUndefined();
    expect(G.units[ec.id]).toBeDefined();
    expect(unitsInSpace(G, "berlin")).toEqual(["eliteCorps"]);

    beginImpulseUpkeep(G, makeCtx(), "GE");
    expect(G.units[ec.id]).toBeUndefined();
  });

  test("a battle in which the covering army is destroyed eliminates its EC", () => {
    const G = blank();
    const ctx = makeCtx([6, 1]);
    G.phase = "wartime";
    G.activePower = "GE";
    G.war = warState("GE", "FR");
    G.powers.GE.alliance = "taCommitted";
    G.powers.FR.alliance = "teCommitted";
    for (const power of POWERS) {
      G.powers[power].hand = [];
      G.powers[power].gwCard = null;
    }
    G.spaces.berlin.control = "GE";
    G.spaces.saxony.control = "FR";
    placeUnit(G, "GE", "army", "berlin", 2);
    const defender = placeUnit(G, "FR", "army", "saxony", 2);
    const ec = placeUnit(G, "FR", "eliteCorps", "saxony", 1);

    const battle = beginLandBattle(G, ctx, "GE", "berlin", "saxony");
    expect(battle).not.toBeNull();
    // The dice are the whole battle in this fixture.
    G.pending = null;
    G.pendingStack = [];
    battle!.attackerDrm = 0;
    battle!.defenderDrm = 0;
    resolveBattleRoll(G, ctx);

    // The decisive result eliminated the defending army; its EC cannot stand alone.
    expect(G.units[defender.id]).toBeUndefined();
    expect(G.units[ec.id]).toBeUndefined();
  });
});
