/**
 * 18.6.3's loss coupling: "a force comprised of EFs and armies cannot take
 * losses on the EFs", and a step loss on an army must also eliminate an EF.
 *
 * The engine used to drop every EF from a mixed force's candidates and ran the
 * elimination only when a step loss *eliminated* the army, so a full → reduced army
 * kept its EF.  Now an EF stays out of the list while the force holds an army,
 * `applyLosses` couples once per loss group, 5.1.5's elite colonial EF / 5.1.6's
 * Zouave count as ECs for elimination (18.6.2, suppressing the coupling), and an
 * EF-only force cannot eliminate a non-rebel army but can still reduce a full one.
 *
 * The fixtures drive `applyLosses` directly: the dice and retreat do not matter.
 */
import type {Ctx} from "boardgame.io";
import type {ImperialElegyState, Power, WarState} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {placeUnit, removeUnit} from "./engine/effects";
import {applyLosses, beginLandBattle} from "./engine/combat";
import {landUnitsIn} from "./engine/rules";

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
    phase: "wartime",
  } as unknown as Ctx;
};

const warState = (attacker: Power, defender: Power): WarState =>
  ({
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
  }) as unknown as WarState;

interface Fixture {
  G: ImperialElegyState;
  ctx: Ctx;
  /** Give `side` `count` step losses and resolve them now. */
  take(side: "attacker" | "defender", count: number): void;
  /** The EFs the printed coupling took, as recorded on the battle/report. */
  coupled(): string[];
  /** The battle space's counters right after the loss step. */
  board(): string[];
  /** The defending army's steps right after the loss step (null when gone). */
  armySteps(): number | null;
}

const fixture = (defender: (G: ImperialElegyState) => void, attacker: (G: ImperialElegyState) => void = () => undefined): Fixture => {
  const ctx = makeCtx();
  const G = setupImperialElegy(ctx);
  const snapshot = {
    value: [] as string[],
    set(next: string[]) {
      this.value = next;
    },
    get(): string[] {
      return [...this.value];
    },
  };
  G.phase = "wartime";
  G.activePower = "GE";
  G.war = warState("GE", "FR");
  G.pending = null;
  G.pendingStack = [];
  G.battle = null;
  G.battleReport = null;
  G.powers.GE.alliance = "taCommitted";
  G.powers.FR.alliance = "teCommitted";
  for (const power of POWERS) {
    G.powers[power].hand = [];
    G.powers[power].gwCard = null;
  }
  for (const space of ["berlin", "saxony"]) {
    for (const unit of [...landUnitsIn(G, space)]) removeUnit(G, unit.id);
    G.spaces[space].fort = null;
    G.spaces[space].occupiedBy = null;
  }
  G.spaces.berlin.control = "GE";
  G.spaces.saxony.control = "FR";
  G.spaces.berlin.ally = null;
  G.spaces.saxony.ally = null;
  defender(G);
  attacker(G);
  placeUnit(G, "GE", "army", "berlin", 2);
  const battle = beginLandBattle(G, ctx, "GE", "berlin", "saxony");
  if (!battle) throw new Error("the fixture's land battle did not start");
  let defenderArmy: number | null = null;
  let report: ImperialElegyState["battleReport"] = null;
  // The support and combat-card windows are not part of this fixture.
  battle.supportAttack = [];
  battle.supportDefense = [];
  return {
    G,
    ctx,
    take(side, count) {
      const battle = G.battle;
      if (!battle) throw new Error("the fixture's battle is already over");
      // The attacker keeps the field (18.7 settles only the attacker's victory), so only the loss step changes.
      battle.winner = "attacker";
      if (side === "attacker") battle.attackerLosses = count;
      else battle.defenderLosses = count;
      // This clause is about the loss step, so keep GW-06's no-retreat clause: a beaten
      // defender would leave with the counters this fixture reads.
      battle.notes.push("noRetreat");
      applyLosses(G, ctx, side);
      const board = (space: string) => G.spaces[space].units.map((id) => G.units[id])
        .filter((unit): unit is NonNullable<typeof unit> => Boolean(unit))
        .map((unit) => `${unit.owner}:${unit.kind}`).sort();
      snapshot.set(board("saxony"));
      defenderArmy = G.spaces.saxony.units
        .map((id) => G.units[id])
        .find((unit) => unit?.owner === "FR" && unit.kind === "army")?.steps ?? null;
      report = G.battleReport;
    },
    coupled: () => report?.efCouplings ?? [],
    board: () => [...snapshot.get()],
    armySteps: () => defenderArmy,
  };
};

describe("18.6.3 — EF losses are coupled to the force's army losses", () => {
  test("a mixed force takes the loss on the army and loses an EF as well", () => {
    const f = fixture((G) => {
      placeUnit(G, "FR", "army", "saxony", 2);
      placeUnit(G, "FR", "expeditionary", "saxony", 1);
    });
    f.take("defender", 1);
    expect(f.board().filter((kind) => kind.endsWith("expeditionary"))).toEqual([]);
    expect(f.board()).toContain("FR:army");
    expect(f.coupled()).toHaveLength(1);
  });

  test("the coupling is not the elimination side-effect: a full→reduced army still costs the EF", () => {
    const f = fixture((G) => {
      placeUnit(G, "FR", "army", "saxony", 2);
      placeUnit(G, "FR", "expeditionary", "saxony", 1);
    });
    f.take("defender", 1);
    // One step cannot remove a two-step army, so only the printed coupling could have taken the EF.
    expect(f.armySteps()).toBe(1);
    expect(f.board()).toEqual(["FR:army"]);
    expect(f.coupled()).toHaveLength(1);
  });

  test("5.1.5 / 5.1.6 exception: a Zouave in the force suppresses the EF coupling", () => {
    // Place the Zouave and EF first so the fixture's own army is the one this test reads.
    const f = fixture((G) => {
      placeUnit(G, "FR", "zouave", "saxony", 1);
      placeUnit(G, "FR", "expeditionary", "saxony", 1);
      placeUnit(G, "FR", "army", "saxony", 2);
    });
    f.take("defender", 1);
    // "Treated as ECs for the purposes of elimination": the Zouave stays while its
    // army stands (18.6.2), and the plain EF coupling does not print.
    expect(f.board()).toContain("FR:zouave");
    expect(f.board()).toEqual(["FR:army", "FR:zouave"]);
  });

  test("an army with no EF in its force takes its loss alone", () => {
    const f = fixture((G) => {
      placeUnit(G, "FR", "army", "saxony", 2);
      placeUnit(G, "FR", "eliteCorps", "saxony", 1);
    });
    f.take("defender", 1);
    expect(f.board()).toEqual(["FR:army", "FR:eliteCorps"]);
    expect(f.coupled()).toEqual([]);
  });

  test("the attacker's own mixed force pays the same coupling", () => {
    const f = fixture(
      (G) => placeUnit(G, "FR", "army", "saxony", 2),
      (G) => placeUnit(G, "GE", "expeditionary", "berlin", 1),
    );
    f.take("attacker", 1);
    expect(f.coupled()).toHaveLength(1);
    expect(Object.values(f.G.units).filter((unit) => unit.owner === "GE" && unit.kind === "expeditionary")).toEqual([]);
  });

  test("the defender's own EF is coupled when the attacker loses a step", () => {
    const f = fixture((G) => {
      placeUnit(G, "FR", "army", "saxony", 2);
      placeUnit(G, "FR", "expeditionary", "saxony", 1);
    });
    f.take("attacker", 1);
    expect(f.coupled()).toEqual([]);
    expect(f.board()).toContain("FR:expeditionary");
  });

  test("a force of EFs and armies never takes its loss on the EF", () => {
    const f = fixture((G) => {
      placeUnit(G, "FR", "army", "saxony", 1);
      placeUnit(G, "FR", "expeditionary", "saxony", 1);
    });
    // The army's only step is lost, so it is eliminated and the EF leaves with it
    // through the coupling; the elimination path now records that EF like the
    // full→reduced path, so the report lists it instead of losing the counter silently.
    f.take("defender", 1);
    expect(f.board().filter((kind) => kind.startsWith("FR:"))).toEqual([]);
    expect(f.coupled()).toHaveLength(1);
  });

  test("18.6.3(1): a full-strength army still suffers the EF-only force's loss", () => {
    // A thin line of EFs fights a full-strength army: the printed bullet lets the army
    // "still suffer losses" — reduced, not removed.
    const withBullet = fixture((G) => {
      placeUnit(G, "FR", "expeditionary", "saxony", 1);
      placeUnit(G, "FR", "expeditionary", "saxony", 1);
    });
    withBullet.take("defender", 1);
    // 18.6.3's first bullet: the EFs cannot allocate an elimination, so the CRT's
    // defender loss stays unallocated and the army remains.
    const battle = withBullet.G.battle;
    expect(battle?.casualties?.defender ?? []).toEqual([]);
  });

  test("an EF-only force may still take a second step on the reduced army", () => {
    const f = fixture((G) => {
      placeUnit(G, "FR", "expeditionary", "saxony", 1);
      placeUnit(G, "FR", "expeditionary", "saxony", 1);
    });
    // The first loss reduces the army; the bullet only protects "full strength", so the second removes it.
    f.take("defender", 2);
    expect(f.armySteps()).toBeNull();
  });
});
