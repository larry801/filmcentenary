/**
 * Two rule-surfacing fixes from hotseat play:
 *
 * - 12.1's pacification is not a flat 1 CP (GE pays 2 until it unifies, AU
 *   always 2), so the Orders row must quote the price the move charges;
 * - a decision that prints its own decline option must not also get the panel's
 *   generic one, or the seat sees 拒绝 twice.
 */
jest.mock("./components/imperial-elegy.css", () => ({}));

import type {Ctx} from "boardgame.io";
import type {ImperialElegyState, Power} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {placeUnit} from "./engine/effects";
import {pacificationCost} from "./engine/characteristics";
import {recomputeTracks} from "./engine/rules";
import {africaKeys, colonialKeys} from "./engine/victory";
import {declareWar, pacify} from "./moves";
import * as moves from "./moves";
import {spaceActions, type SpaceActionsInput} from "./components/actionAvailability";
import {pendingDeclinesItself} from "./components/PendingPanel";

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

const beginAction = (G: ImperialElegyState, active: Power = "GE", cp = 4): void => {
  G.phase = "action";
  G.activePower = active;
  G.cpRemaining = cp;
  G.pending = null;
  G.battle = null;
  G.war = null;
};

const input = (G: ImperialElegyState, viewer: Power, space: string): SpaceActionsInput => ({
  G,
  viewer,
  space: space as never,
  phase: "action",
  selectedUnit: null,
  cp: G.cpRemaining,
  canAct: true,
  canActionCard: true,
  war: null,
  me: G.powers[viewer],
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
  describeRow: (candidate: {label: string; reason?: string}) => ({label: candidate.label, reason: candidate.reason}),
  locale: "en",
} as never);

describe("12.1 pacification cost", () => {
  test("France can spend 1 CP to pacify Algeria with the starting Zouaves alone in 1850", () => {
    const state = fresh();
    beginAction(state, "FR", 1);
    const algeria = state.spaces.algeria;
    expect(algeria.units.map((id) => state.units[id].kind)).toEqual(["zouave"]);
    expect(algeria).toMatchObject({control: "FR", pacification: 0, pacificationMarker: true});
    recomputeTracks(state);
    expect(state.powers.FR.colonialKeys).toBe(0);
    expect(colonialKeys(state, "FR")).toBe(0);
    expect(africaKeys(state, "FR")).toBe(0);

    const row = spaceActions(input(state, "FR", "algeria")).find((entry) => entry.id === "pacify");
    expect(row).toMatchObject({enabled: true, cost: 1});
    expect(pacify(state, makeCtx([4, 5], seat("FR")), "algeria")).toBeUndefined();
    expect(state.cpRemaining).toBe(0);
    expect(algeria).toMatchObject({control: "FR", pacificationMarker: false});
    expect(state.powers.FR).toMatchObject({colonialKeys: 1, territorialKeys: 9});
    expect(colonialKeys(state, "FR")).toBe(1);
    expect(africaKeys(state, "FR")).toBe(1);
  });

  test("France gains one colonial key per pacified space, even when West Africa is first", () => {
    const state = fresh();
    beginAction(state, "FR", 2);
    placeUnit(state, "FR", "expeditionary", "west-africa", 1);
    const ctx = makeCtx([5, 5, 4, 5], seat("FR"));

    expect(pacify(state, ctx, "west-africa")).toBeUndefined();
    expect(state.spaces["west-africa"]).toMatchObject({control: "FR", influence: null});
    expect(state.powers.FR.colonialKeys).toBe(1);
    expect(pacify(state, ctx, "algeria")).toBeUndefined();
    expect(state.powers.FR.colonialKeys).toBe(2);
    recomputeTracks(state);
    expect(state.powers.FR).toMatchObject({colonialKeys: 2, territorialKeys: 9});
    expect(colonialKeys(state, "FR")).toBe(2);
    expect(africaKeys(state, "FR")).toBe(2);
  });

  test("an unsuccessful Algerian pacification keeps the colonial key suppressed", () => {
    const state = fresh();
    beginAction(state, "FR", 1);
    expect(pacify(state, makeCtx([1, 1], seat("FR")), "algeria")).toBeUndefined();
    expect(state.spaces.algeria).toMatchObject({control: "FR", pacificationMarker: true, pacification: 1});
    recomputeTracks(state);
    expect(state.powers.FR.colonialKeys).toBe(0);
  });

  test("rebels in unpacified Algeria do not cancel the key gained in West Africa", () => {
    const state = fresh();
    beginAction(state, "FR", 1);
    placeUnit(state, "REBEL:Mahdi", "rebelArmy", "algeria", 1);
    placeUnit(state, "FR", "expeditionary", "west-africa", 1);
    expect(pacify(state, makeCtx([5, 5], seat("FR")), "west-africa")).toBeUndefined();
    expect(state.powers.FR.colonialKeys).toBe(1);
  });

  test("AU's row quotes 2 CP and the move charges 2 CP", () => {
    const G = fresh();
    beginAction(G, "AU", 4);
    G.spaces.saxony.control = null;
    G.spaces.saxony.influence = "AU";
    // 12.11 requires a land unit in the space to pacify it.
    placeUnit(G, "AU", "army", "saxony", 2);
    expect(pacificationCost(G, "AU").cost).toBe(2);
    const row = spaceActions(input(G, "AU", "saxony")).find((entry) => entry.id === "pacify");
    expect(row?.cost).toBe(2);
    expect(row?.enabled).toBe(true);
    const before = G.cpRemaining;
    expect(pacify(G, makeCtx([3, 3], seat("AU")), "saxony")).toBeUndefined();
    expect(before - G.cpRemaining).toBe(2);
  });

  test("a unified Germany pays 1 CP, an ununified one pays 2", () => {
    const G = fresh();
    beginAction(G, "GE", 4);
    G.spaces.saxony.control = null;
    G.spaces.saxony.influence = "GE";
    G.powers.GE.unified = false;
    const ununified = spaceActions(input(G, "GE", "saxony")).find((entry) => entry.id === "pacify");
    expect(ununified?.cost).toBe(2);

    const H = fresh();
    beginAction(H, "GE", 4);
    H.spaces.saxony.control = null;
    H.spaces.saxony.influence = "GE";
    H.powers.GE.unified = true;
    const unified = spaceActions(input(H, "GE", "saxony")).find((entry) => entry.id === "pacify");
    expect(unified?.cost).toBe(1);
  });
});

describe("pending decisions that print their own decline", () => {
  test("13.4.2's aid search offers exactly one decline", () => {
    const G = fresh();
    beginAction(G, "GE", 4);
    expect(declareWar(G, makeCtx([3], seat("GE")), {minor: "Saxony"}, "conquest", ["saxony"], 2)).toBeUndefined();
    expect(G.pending?.kind).toBe("minorAid");
    expect(G.pending?.options.map((option) => option.id)).toEqual(["aid", "decline"]);
    expect(pendingDeclinesItself(G.pending)).toBe(true);
  });

  test("a decision with no printed decline keeps the generic button", () => {
    expect(pendingDeclinesItself({options: [{id: "aid"}]})).toBe(false);
    expect(pendingDeclinesItself(null)).toBe(false);
  });
});
