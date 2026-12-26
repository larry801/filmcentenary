/**
 * GW-01 Minor Power Entry regression suite: side/controller choices, the
 * pre-GW ally restriction, the "(if able)" army placement, the printed entry
 * lock, and the outbreak ally snapshot that feeds the restriction.
 */
import type {Ctx} from "boardgame.io";
import {setupImperialElegy} from "./engine/setup";
import {POWERS} from "./types";
import {playGwCardMove, resolvePending} from "./moves";
import {checkLandBattle} from "./engine/combat";
import {advanceGwImpulse, gwLandMoveProblem, performGwManeuver} from "./engine/greatWarFlow";
import {gwMinorBelligerents, markMinorGwBelligerent, outbreakGreatWar} from "./engine/greatWar";
import {gwEntryLocked} from "./engine/rules";

const seats = POWERS as unknown as string[];
const seatOf = (power: string): string => String(seats.indexOf(power));

const makeCtx = (seat = "0", dice: number[] = []): Ctx => {
  let index = 0;
  return {
    playerID: seat,
    random: {Die: () => dice[Math.min(index++, Math.max(0, dice.length - 1))] ?? 3},
    events: {
      setPhase: () => undefined,
      setActivePlayers: () => undefined,
      endGame: () => undefined,
      endTurn: () => undefined,
    },
    turn: 1,
    phase: "gwManeuver",
  } as unknown as Ctx;
};

const gwGame = () => {
  const G: any = setupImperialElegy(makeCtx());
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
    discard: [],
    combatCardsInFront: [],
  } as any;
  G.powers.GE.alliance = "taCommitted";
  G.powers.FR.alliance = "teCommitted";
  G.powers.GE.gwBudget = 2;
  G.powers.FR.gwBudget = 2;
  G.phase = "gwManeuver";
  G.activePower = "GE";
  G.pending = null;
  G.battle = null;
  G.impulseCard = null;
  return G;
};

const pendingCtx = (G: any, dice: number[] = []): Ctx =>
  makeCtx(seatOf(G.pending.power), dice);

const playGw01 = (G: any): void => {
  G.powers.GE.gwCard = "IE-GW-01";
  expect(playGwCardMove(G, makeCtx(seatOf("GE")), "event")).toBeUndefined();
};

/** Walk GW-01's join branch to the target-space choice and pick `space` with `roll`. */
const chooseJoinTarget = (G: any, space: string, roll: number): void => {
  playGw01(G);
  expect(resolvePending(G, pendingCtx(G), "join")).toBeUndefined();
  expect(G.pending?.kind).toBe("eventTargetSpace");
  expect(resolvePending(G, pendingCtx(G, [roll]), space)).toBeUndefined();
};

describe("GW-01 Minor Power Entry", () => {
  test("a successful roll lets the player choose the side and its controller", () => {
    const G = gwGame();
    chooseJoinTarget(G, "greece", 6);
    expect(G.pending?.kind).toBe("eventChoice");
    expect(G.pending?.options.map((o: any) => o.id)).toEqual(["te", "ta"]);

    expect(resolvePending(G, pendingCtx(G), "ta")).toBeUndefined();
    expect(G.pending?.kind).toBe("eventTargetPower");
    expect(G.pending?.options.map((o: any) => o.id)).toEqual(["GE"]);
    expect(resolvePending(G, pendingCtx(G), "GE")).toBeUndefined();

    expect(G.pending).toBeNull();
    expect(G.spaces.greece.ally).toBe("GE");
    expect(G.spaces.greece.diplomacy).toBeNull();
    expect(gwMinorBelligerents(G)).toContain("greece");
    const joined = G.log.find((entry: any) => entry.key === "gwMinorJoined");
    expect(joined?.power).toBe("GE");
    expect(joined?.args).toMatchObject({
      space: "greece",
      side: "ta",
      controller: "GE",
      roll: 6,
    });
  });

  test("a roll of 2 or less declines without marking the minor as a belligerent (printed roll ≥ 3)", () => {
    const G = gwGame();
    chooseJoinTarget(G, "greece", 2);
    expect(G.pending).toBeNull();
    expect(G.spaces.greece.ally).toBeNull();
    expect(gwMinorBelligerents(G)).not.toContain("greece");
    const declined = G.log.find((entry: any) => entry.key === "gwMinorDeclined");
    expect(declined?.args).toMatchObject({space: "greece", roll: 2});
  });

  test.each([3, 4])("a roll of %i succeeds per the printed 'On a roll ≥ 3' face", (roll) => {
    const G = gwGame();
    chooseJoinTarget(G, "greece", roll);
    expect(G.pending?.kind).toBe("eventChoice");
    expect(G.pending?.options.map((o: any) => o.id)).toEqual(["te", "ta"]);
  });

  test("the minor gains one army only if its counter row has one", () => {
    const G = gwGame();
    // Greece starts with 1 army (cap 2), so it gains a full-strength army.
    expect(Object.values(G.units).filter((u: any) => u.owner === "Greece")).toHaveLength(1);
    chooseJoinTarget(G, "greece", 6);
    resolvePending(G, pendingCtx(G), "ta");
    resolvePending(G, pendingCtx(G), "GE");
    const greeks = Object.values(G.units).filter((u: any) => u.owner === "Greece") as any[];
    expect(greeks).toHaveLength(2);
    const added = greeks.find((u) => u.steps === 2);
    expect(added?.kind).toBe("minorArmy");
    expect(added?.space).toBe("greece");
    expect(greeks.every((u) => gwEntryLocked(u))).toBe(true);
    expect(greeks.every((u) => u.flags?.gwEntryLockPower === "GE")).toBe(true);

    // Belgium starts with its only army (cap 1): no extra army, but still locked.
    const H = gwGame();
    chooseJoinTarget(H, "belgium", 6);
    resolvePending(H, pendingCtx(H), "te");
    resolvePending(H, pendingCtx(H), "FR");
    const belgians = Object.values(H.units).filter((u: any) => u.owner === "Belgium") as any[];
    expect(belgians).toHaveLength(1);
    expect(belgians.every((u) => gwEntryLocked(u))).toBe(true);
    const exhausted = H.log.find((entry: any) => entry.key === "nonPlayerCounterExhausted");
    expect(exhausted?.args).toMatchObject({
      owner: "Belgium",
      kind: "minorArmy",
      space: "belgium",
    });
  });

  test("a non-Balkan minor cannot join the side fighting its pre-GW ally; a Balkan minor can", () => {
    const G = gwGame();
    G.flags.preGwMinorAllies = "belgium:FR,serbia:FR";
    chooseJoinTarget(G, "belgium", 6);
    expect(G.pending?.kind).toBe("eventChoice");
    expect(G.pending?.options.map((o: any) => o.id)).toEqual(["te"]);
    resolvePending(G, pendingCtx(G), "te");
    expect(G.pending?.kind).toBe("eventTargetPower");
    expect(G.pending?.options.map((o: any) => o.id)).toEqual(["FR"]);
    resolvePending(G, pendingCtx(G), "FR");
    expect(G.spaces.belgium.ally).toBe("FR");

    const H = gwGame();
    H.flags.preGwMinorAllies = "belgium:FR,serbia:FR";
    H.spaces.serbia.control = "Serbia";
    chooseJoinTarget(H, "serbia", 6);
    expect(H.pending?.kind).toBe("eventChoice");
    expect(H.pending?.options.map((o: any) => o.id)).toEqual(["te", "ta"]);
  });

  test("the GW outbreak snapshots each minor's pre-war player ally", () => {
    const G: any = setupImperialElegy(makeCtx());
    G.spaces.belgium.ally = "FR";
    G.spaces.serbia.ally = "FR";
    outbreakGreatWar(G, makeCtx(seatOf("GE")), "GE", "snapshot test");
    expect(String(G.flags.preGwMinorAllies)).toContain("belgium:FR");
    expect(String(G.flags.preGwMinorAllies)).toContain("serbia:FR");
  });

  test("strictly neutral and already belligerent minors are not offered, and no minor is duplicated", () => {
    const G = gwGame();
    G.spaces.belgium.strictNeutrality = true;
    markMinorGwBelligerent(G, "netherlands");
    playGw01(G);
    resolvePending(G, pendingCtx(G), "join");
    const options = G.pending!.options.map((o: any) => o.id);
    expect(options).not.toContain("belgium");
    expect(options).not.toContain("netherlands");
    expect(options).not.toContain("the-south");
    expect(new Set(options).size).toBe(options.length);
  });

  test("entering units cannot march, attack or sail until after the active player's next impulse", () => {
    const G = gwGame();
    chooseJoinTarget(G, "greece", 6);
    resolvePending(G, pendingCtx(G), "ta");
    resolvePending(G, pendingCtx(G), "GE");
    const greek = Object.values(G.units).find((u: any) => u.owner === "Greece") as any;
    expect(gwEntryLocked(greek)).toBe(true);

    const move = gwLandMoveProblem(G, "GE", greek.id, "macedonia", "march");
    expect(move?.message).toContain("entering the Great War");
    const battle = checkLandBattle(G, "GE", "greece", "macedonia");
    expect(battle.ok).toBe(false);
    if (!battle.ok) expect(battle.problem).toBe("attackers-gw-entry-locked");

    // Naval units of an entering minor (Denmark's squadron) are locked too.
    const N = gwGame();
    chooseJoinTarget(N, "denmark", 6);
    resolvePending(N, pendingCtx(N), "ta");
    resolvePending(N, pendingCtx(N), "GE");
    const squadron = Object.values(N.units).find(
      (u: any) => u.owner === "Denmark" && u.naval === true,
    ) as any;
    expect(gwEntryLocked(squadron)).toBe(true);
    const sail = performGwManeuver(N, makeCtx(seatOf("GE")), {
      kind: "naval",
      power: "GE",
      unitIds: [squadron.id],
      to: "baltic-sea",
    });
    expect(sail.ok).toBe(false);
    if (!sail.ok) expect(sail.message).toContain("entering the Great War");

    // The lock holds through the active player's next impulse (turn 2 GE) and
    // clears once that impulse is over.
    const lockedUnits = () =>
      Object.values(G.units).filter((u: any) => u.owner === "Greece").every(gwEntryLocked);
    expect(lockedUnits()).toBe(true);
    expect(advanceGwImpulse(G, makeCtx(seatOf("FR"))).ok).toBe(true);
    expect(lockedUnits()).toBe(true);
    G.gw.turn = 2;
    expect(advanceGwImpulse(G, makeCtx(seatOf("GE"))).ok).toBe(true);
    expect(G.activePower).toBe("GE");
    expect(lockedUnits()).toBe(true);
    expect(advanceGwImpulse(G, makeCtx(seatOf("FR"))).ok).toBe(true);
    expect(lockedUnits()).toBe(false);
  });
});
