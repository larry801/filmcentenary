/**
 * Regression coverage for the selected Great War rulings A–E.
 */
import type {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import type {GreatWarState} from "./types";
import type {ImperialElegyState, Power} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {placeUnit, removeUnit} from "./engine/effects";
import {landUnitsIn} from "./engine/rules";
import {finishBattle, setTrenchBattleMarker} from "./engine/combat";
import {createWarState, demobilizeWar} from "./engine/limitedWar";
import {ITALIAN_INTERNAL_WAR_POWERS, italianUncontrolledKeys, italyTable} from "./engine/greatWar";
import {stabilityLoss} from "./engine/characteristics";
import {playCard, resolvePending} from "./moves";

const makeCtx = (dice: number[] = [], playerID: string | null = "6"): Ctx =>
  ({
    playerID,
    random: {Die: (_sides: number) => dice.shift() ?? 1},
    events: {setPhase: () => undefined, setActivePlayers: () => undefined, endGame: () => undefined, endTurn: () => undefined},
    turn: 1,
    phase: "action",
  }) as unknown as Ctx;

const gwState = (): GreatWarState => ({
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
});

const seat = (power: Power): string => String(POWERS.indexOf(power));

/** A52.1.1 same-space trench battle with GE as the original attacker. */
const trench = (status: "attacker" | "deadlock" | "defender", winner: "attacker" | "defender", attacker = "GE", defender = "FR") => {
  const G = setupImperialElegy(makeCtx());
  G.gw = gwState();
  G.phase = "gwManeuver";
  G.activePower = "GE";
  for (const id of ["saxony", "berlin", "silesia", "bohemia", "bavaria", "westphalia"]) {
    for (const unit of [...landUnitsIn(G, id)]) removeUnit(G, unit.id);
  }
  const ge = placeUnit(G, attacker as Power, "army", "saxony", 2);
  const fr = placeUnit(G, defender as Power, "army", "saxony", 2);
  setTrenchBattleMarker(G, "saxony", status, 1);
  G.battle = {
    kind: "land", attacker, defender, from: "saxony", to: "saxony",
    mainAttack: [ge.id], mainDefense: [fr.id],
    forceOwners: {attacker:[attacker], defender:[defender]},
    supportAttack: [], supportDefense: [], stage: "roll", supportSide: "attacker",
    attackerDrm: 0, defenderDrm: 0, attackerLosses: 0, defenderLosses: 0,
    decisive: false, winner, trench: true, notes: [],
  };
  return {G, ctx: makeCtx([], seat("GE")), ge, fr};
};

describe("A. 28.1.1 advantageous force expels the other side; Deadlock and failed attacks do not", () => {
  test("attacker advantage win forces FR out and clears the trench battle", () => {
    const {G, ctx, ge, fr} = trench("attacker", "attacker", "FR", "GE");
    finishBattle(G, ctx);
    expect(G.pending?.kind).toBe("combatRetreat");
    expect(G.pending?.power).toBe("GE");
    expect(resolvePending(G, ctx, G.pending!.options[0].id)).toBeUndefined();
    expect(G.units[fr.id].space).not.toBe("saxony");
    expect(G.units[ge.id].space).toBe("saxony");
    expect(G.spaces.saxony.trench).toBeFalsy();
  });

  test("Deadlock defender win shifts to defender advantage but does not force GE out", () => {
    const {G, ctx, ge, fr} = trench("deadlock", "defender", "FR", "GE");
    finishBattle(G, ctx);
    expect(G.pending).toBeNull();
    expect(G.spaces.saxony.trench?.status).toBe("defender");
    expect(G.units[ge.id].space).toBe("saxony");
    expect(G.units[fr.id].space).toBe("saxony");
    expect(G.battle).toBeNull();
  });

  test("Deadlock attacker win shifts to attacker advantage without expelling FR", () => {
    const {G, ctx, fr} = trench("deadlock", "attacker");
    finishBattle(G, ctx);
    expect(G.pending).toBeNull();
    expect(G.spaces.saxony.trench?.status).toBe("attacker");
    expect(G.units[fr.id].space).toBe("saxony");
  });

  test("the beyond advantage side winning does not expel the advantageous side", () => {
    const {G, ctx, ge, fr} = trench("defender", "attacker", "FR", "GE");
    finishBattle(G, ctx);
    expect(G.pending).toBeNull();
    expect(G.spaces.saxony.trench?.status).toBe("deadlock");
    expect(G.units[ge.id].space).toBe("saxony");
    expect(G.units[fr.id].space).toBe("saxony");
  });
});

describe("B. 22.1.4 waves are not once-per-game", () => {
  test("Italian candidates exclude only the selected minor's own keys", () => {
    const G = setupImperialElegy(makeCtx());
    for (const id of ["piedmont", "lombardy", "tyrol", "tuscany", "rome", "naples"]) {
      G.spaces[id as "piedmont"].control = null;
    }
    G.spaces.piedmont.control = "Sardinia-Piedmont";
    G.spaces.lombardy.control = "Two Sicilies";
    G.spaces.rome.control = "Tuscany";
    G.spaces.tuscany.control = "GE";
    expect(italianUncontrolledKeys(G, "Sardinia-Piedmont")).toEqual(["lombardy", "rome", "naples"]);
    expect(italianUncontrolledKeys(G, "Two Sicilies")).toEqual(["piedmont", "rome", "naples"]);
  });

  test("two successive 6s show the full dialogue each time", () => {
    const G = setupImperialElegy(makeCtx());
    const keys = ["piedmont", "lombardy", "tyrol", "tuscany", "rome", "naples"];
    for (const id of keys) G.spaces[id as "piedmont"].control = null;
    G.spaces.rome.control = "GE";
    G.spaces.tuscany.control = "Tuscany";
    for (let wave = 0; wave < 2; wave += 1) {
      const ctx = makeCtx([6, 1], seat("GE"));
      expect(italyTable(G, ctx, "GE", {interactive:true})).toBe(false);
      expect(G.pending?.kind).toBe("italianNationalistWave");
      expect(G.pending?.context?.stage).toBe("minor");
      expect(resolvePending(G, ctx, ITALIAN_INTERNAL_WAR_POWERS[wave])).toBeUndefined();
      expect(G.pending?.context?.stage).toBe("keys");
      expect(G.pending?.options.length).toBeGreaterThan(0);
      const choice = G.pending!.options.find((o) => {
        const [a, b] = o.id.split("|");
        return a !== b && (wave === 1 ? [a, b].includes("piedmont") : [a, b].includes("naples"));
      });
      expect(choice).toBeTruthy();
      expect(resolvePending(G, ctx, choice!.id)).toBeUndefined();
      expect(G.pending).toBeNull();
      expect(G.flags.italianNationalistWaveApplied).toBeUndefined();
      expect(G.spaces.rome.control).toBe("GE");
      expect(italyTable(G, makeCtx([1], seat("GE")), "GE", {interactive:true})).toBe(true);
    }
  });

  test("a later wave opens a fresh choice and a played pick can be a self-key", () => {
    const G = setupImperialElegy(makeCtx());
    const keys = ["piedmont", "lombardy", "tyrol", "tuscany", "rome", "naples"];
    for (const id of keys) G.spaces[id as "piedmont"].control = null;
    G.spaces.rome.control = "GE";
    G.spaces.tuscany.control = "Tuscany";
    expect(italyTable(G, makeCtx([6, 1], seat("GE")), "GE", {interactive:true})).toBe(false);
    const first = G.pending!.id;
    expect(resolvePending(G, makeCtx([1, 1], seat("GE")), ITALIAN_INTERNAL_WAR_POWERS[0])).toBeUndefined();
    expect(G.pending?.context?.stage).toBe("keys");
    expect(G.pending!.options.map((o) => o.id)).toContain("tuscany|naples");
    expect(resolvePending(G, makeCtx([1, 1], seat("GE")), "tuscany|naples")).toBeUndefined();
    expect(G.spaces.tuscany.control).toBe(ITALIAN_INTERNAL_WAR_POWERS[0]);
    expect(G.flags.italianNationalistWaveApplied).toBeUndefined();
    // second wave must create a new pending rather than reuse or skip the first
    const second = italyTable(G, makeCtx([6, 1], seat("GE")), "GE", {interactive:true});
    expect(second).toBe(false);
    expect(G.pending?.kind).toBe("italianNationalistWave");
    expect(G.pending!.id).not.toBe(first);
    expect(G.flags.italianNationalistWaveApplied).toBeUndefined();
  });
  test("the minor -> keys wave stages never leave answered prompts on pendingStack", () => {
    const G = setupImperialElegy(makeCtx());
    const keys = ["piedmont", "lombardy", "tyrol", "tuscany", "rome", "naples"];
    for (const id of keys) G.spaces[id as "piedmont"].control = null;
    G.spaces.rome.control = "GE";
    G.spaces.tuscany.control = "Tuscany";
    const ctx = makeCtx([6, 1], seat("GE"));
    expect(italyTable(G, ctx, "GE", {interactive: true})).toBe(false);
    expect(G.pending?.context?.stage).toBe("minor");
    expect(resolvePending(G, ctx, ITALIAN_INTERNAL_WAR_POWERS[0])).toBeUndefined();
    expect(G.pending?.context?.stage).toBe("keys");
    expect(G.pendingStack).toEqual([]);
    expect(resolvePending(G, ctx, G.pending!.options[0].id)).toBeUndefined();
    expect(G.pending).toBeNull();
    expect(G.pendingStack).toEqual([]);
  });
});

describe("C. A048/A056 exclusive printed options", () => {
  test("A048 grey option lowers AU stability without grant; grant option does not lower", () => {
    const G = setupImperialElegy(makeCtx());
    G.phase = "action"; G.activePower = "AU"; G.cpRemaining = 0;
    G.persistent.dualMonarchyPlayed = true;
    G.powers.AU.stability = 4;
    G.powers.AU.hand = ["IE-A048"];
    const ctx = makeCtx([], seat("AU"));
    expect(playCard(G, ctx, "IE-A048", "event")).toBeUndefined();
    expect(G.pending?.kind).toBe("eventChoice");
    expect(G.pending?.options.map((o) => o.id)).toEqual(expect.arrayContaining(["rights", "stability"]));
    expect(resolvePending(G, ctx, "stability")).toBeUndefined();
    expect(G.powers.AU.stability).toBe(3);
    expect(G.powers.AU.rights).toEqual([]);
  });

  test("A048 rights grant does not also reduce AU stability", () => {
    const G = setupImperialElegy(makeCtx());
    G.phase = "action"; G.activePower = "AU"; G.cpRemaining = 0;
    G.persistent.dualMonarchyPlayed = true;
    G.powers.AU.stability = 4;
    G.powers.AU.rights = ["Czechs"];
    G.powers.AU.hand = ["IE-A048"];
    const ctx = makeCtx([], seat("AU"));
    expect(playCard(G, ctx, "IE-A048", "event")).toBeUndefined();
    expect(resolvePending(G, ctx, "rights")).toBeUndefined();
    expect(G.pending?.kind).toBe("eventChoice");
    expect(resolvePending(G, ctx, G.pending!.options[0].id)).toBeUndefined();
    expect(G.powers.AU.rights.length).toBe(2);
    expect(G.powers.AU.stability).toBe(4);
  });

  test("A056 self stability choice costs no opponent and cannot then target opponent", () => {
    const G = setupImperialElegy(makeCtx());
    G.phase = "action"; G.activePower = "GE"; G.cpRemaining = 0;
    G.powers.GE.stability = 2;
    G.powers.GE.hand = ["IE-A056"];
    const ctx = makeCtx([], seat("GE"));
    expect(playCard(G, ctx, "IE-A056", "event")).toBeUndefined();
    expect(G.pending?.kind).toBe("eventChoice");
    expect(G.pending?.options.map((o) => o.id)).toContain("self");
    expect(resolvePending(G, ctx, "self")).toBeUndefined();
    expect(G.powers.GE.stability).toBe(3);
    expect(G.pending).toBeNull();
  });

  test("A056 opponent choice opens the victim choice and does not award actor +1", () => {
    const G = setupImperialElegy(makeCtx());
    G.phase = "action"; G.activePower = "GE"; G.cpRemaining = 0;
    G.powers.GE.stability = 2;
    G.powers.GE.hand = ["IE-A056"];
    const ctx = makeCtx([], seat("GE"));
    expect(playCard(G, ctx, "IE-A056", "event")).toBeUndefined();
    expect(resolvePending(G, ctx, "opponent")).toBeUndefined();
    const target = G.pending!.options[0].id as Power;
    expect(G.pending?.kind).toBe("eventTargetPower");
    expect(resolvePending(G, ctx, target)).toBeUndefined();
    expect(G.pending?.kind).toBe("eventChoice");
    expect(G.pending?.options.map((o) => o.id)).toEqual(["stability", "discard"]);
  });
});

describe("D. AU citizenship keeps the 33.4.1 rights DRM", () => {
  test("full citizenship does not remove the rights DRM", () => {
    const G = setupImperialElegy(makeCtx());
    G.powers.AU.stability = 3;
    G.powers.AU.rights = ["Hungarians", "Czechs"];
    G.powers.AU.citizenship = ["Hungarians"];
    expect(stabilityLoss(G, "AU", -1, {dieRoll: 3}).unstableSituation).toMatchObject({rights:2, total:5, passes:false});
  });
});

describe("E. 17.0 displaces fleets in ports, not fleets at sea", () => {
  test("GE fleet in a friendly ally port is displaced to adjacent box", () => {
    const G = setupImperialElegy(makeCtx());
    G.phase = "wartime";
    const war = createWarState(G, "GE", "FR", "conquest", ["alsace-lorraine"], 2);
    G.war = war;
    G.spaces.bavaria.control = "GE";
    G.spaces.bavaria.ally = "GE";
    G.spaces.bavaria.units = [];
    G.spaces.berlin.control = "GE";
    const fleet = placeUnit(G, "GE", "squadron", "bavaria", 2);
    const homeFleet = placeUnit(G, "GE", "squadron", "berlin", 2);
    const atSea = placeUnit(G, "GE", "dreadnought", "north-sea", 2);
    demobilizeWar(G, war, makeCtx());
    expect(G.units[fleet.id]?.space).not.toBe("bavaria");
    expect(G.units[atSea.id]?.space).toBe("north-sea");
    expect(G.spaces.bavaria.units).not.toContain(fleet.id);
    expect(G.units[homeFleet.id]?.space).toBe("berlin");
  });

  test("a minor fleet remains in its own controlled home port", () => {
    const G = setupImperialElegy(makeCtx());
    G.phase = "wartime";
    const war = createWarState(G, "GE", "FR", "conquest", ["alsace-lorraine"], 2);
    G.war = war;
    G.spaces.rome.units = [];
    G.spaces.rome.control = "Papal States";
    G.spaces.rome.ally = "GE";
    const fleet = placeUnit(G, "Papal States", "squadron", "rome", 1);
    const moved = demobilizeWar(G, war, makeCtx());
    expect(moved.ok).toBe(true);
    expect(G.units[fleet.id]?.space).toBe("rome");
  });
});
