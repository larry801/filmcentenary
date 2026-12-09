/**
 * The map popover's row builder: the popover opens on a space that is *not* the
 * Orders selection, so rows derive from that space — the unit selection only
 * counts in the unit's own space, and a battle row arms for the popover's space.
 * `spaceActions` is shared with the drawer, so the drift test compares both.
 */
import type {Ctx} from "boardgame.io";
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {setupImperialElegy} from "../engine/setup";
import {placeUnit} from "../engine/effects";
import {spaceActionInputFor, spaceActionRowsForSpace, useSpaceActions} from "./spaceActionModel";
import type {ImperialElegyState, Power, SpaceId} from "../types";
import type {SpaceAction} from "./actionAvailability";
import * as moves from "../moves";

const testCtx = {
  random: {Die: () => 1, Number: () => 1, Shuffle: (a: unknown[]) => a},
  events: {setActivePlayers: () => {}, setPhase: () => {}, endGame: () => {}, endTurn: () => {}},
  turn: 1,
  phase: "action",
} as unknown as Ctx;

const freshGame = (cp = 6): ImperialElegyState => {
  const G = setupImperialElegy(testCtx);
  G.phase = "action";
  G.activePower = "GE";
  G.cpRemaining = cp;
  return G;
};

/** The globals the popover hands the builder, with spies for the two setters. */
const globalsFor = (
  G: ImperialElegyState,
  over: {
    selectedUnit?: string | null;
    setBattleFrom?: (id: SpaceId | null) => void;
    setNavalFrom?: (id: SpaceId | null) => void;
    startMoveTargeting?: () => void;
  } = {},
) => ({
  G,
  viewer: "GE" as Power,
  phase: G.phase,
  cp: G.cpRemaining,
  canAct: true,
  canActionCard: true,
  war: G.war,
  me: G.powers.GE,
  moves: moves as unknown as Record<string, (...args: any[]) => void>,
  doAction: (fn: () => void) => fn(),
  deployFree: false,
  deployLimit: 0,
  gwJointNavalAllies: [] as Power[],
  gwJointNavalUnitIds: () => [] as string[],
  selectedUnit: over.selectedUnit ?? null,
  setBattleFrom: over.setBattleFrom ?? (() => undefined),
  setNavalFrom: over.setNavalFrom ?? (() => undefined),
  startMoveTargeting: over.startMoveTargeting,
  locale: "en" as const,
  battleFrom: null,
  navalFrom: null,
});

describe("spaceActionInputFor: the space, not the selection", () => {
  test("a unit selected elsewhere is not carried into this space's rows", () => {
    const G = freshGame();
    const unit = placeUnit(G, "GE", "army", "berlin", 2);
    const globals = globalsFor(G, {selectedUnit: unit.id});

    // The unit's own space keeps the selection: its "move" row can exist here.
    expect(spaceActionInputFor(globals, "berlin").selectedUnit).toBe(unit.id);
    // Another space must not, or its rows would describe a move made elsewhere.
    expect(spaceActionInputFor(globals, "paris").selectedUnit).toBeNull();
  });

  test("the owned-unit lists come from the space, not the selection", () => {
    const G = freshGame();
    const unit = placeUnit(G, "GE", "army", "berlin", 2);
    const globals = globalsFor(G);
    const inBerlin = spaceActionInputFor(globals, "berlin").ownLandInSelected;
    expect(inBerlin.some((u) => u.id === unit.id)).toBe(true);
    const inParis = spaceActionInputFor(globals, "paris").ownLandInSelected;
    expect(inParis.some((u) => u.id === unit.id)).toBe(false);
  });

  test("a battle row arms for the popover's own space", () => {
    const G = freshGame();
    placeUnit(G, "GE", "army", "berlin", 2);
    const armed: (SpaceId | null)[] = [];
    const globals = globalsFor(G, {setBattleFrom: (id) => armed.push(id)});
    const input = spaceActionInputFor(globals, "paris");
    input.startBattle();
    expect(armed).toEqual(["paris"]);
  });

  test("a naval battle row arms for the popover's own space", () => {
    const G = freshGame();
    const armed: (SpaceId | null)[] = [];
    const globals = globalsFor(G, {setNavalFrom: (id) => armed.push(id)});
    spaceActionInputFor(globals, "north-atlantic").startNavalBattle();
    expect(armed).toEqual(["north-atlantic"]);
  });
});

describe("spaceActionRowsForSpace", () => {
  test("offers the space's legal recruit and runs it against that space", () => {
    const G = freshGame(6);
    const recruited: unknown[][] = [];
    const globals = globalsFor(G);
    globals.moves = {
      ...(moves as unknown as Record<string, (...args: any[]) => void>),
      recruit: (...args: unknown[]) => recruited.push(args),
    };
    const rows = spaceActionRowsForSpace(globals, "berlin");
    const recruit = rows.find((row) => row.id === "recruitArmy");
    expect(recruit).toBeDefined();
    // Legal rows run; refused ones carry the engine's reason, never nothing.
    if (recruit?.enabled === true) {
      recruit.run();
      expect(recruited[0]?.[0]).toBe("berlin");
    } else {
      expect(recruit?.reason).toEqual(expect.any(String));
    }
  });

  test("the move row arms the map for this space's selected unit", () => {
    const G = freshGame();
    const unit = placeUnit(G, "GE", "army", "berlin", 2);
    let armed = 0;
    const globals = globalsFor(G, {selectedUnit: unit.id, startMoveTargeting: () => { armed += 1; }});
    const row = spaceActionRowsForSpace(globals, "berlin").find((r) => r.id === "move");
    expect(row).toBeDefined();
    // The drawer hands `spaceActions` a `startMove`; the builder owes the same bridge.
    row?.run();
    expect(armed).toBe(1);
  });

  test("a read-only seat gets nothing", () => {
    const G = freshGame();
    const globals = globalsFor(G);
    expect(spaceActionRowsForSpace({...globals, viewer: null, me: null}, "berlin")).toEqual([]);
  });
});

/**
 * The drift alarm: the popover and the Orders drawer must agree on a space's
 * rows, or the map offers a different game than the drawer. The drawer builds
 * its input from the selection, the popover from the space.
 */
const drawerRows = (globals: ReturnType<typeof globalsFor>, space: SpaceId): SpaceAction[] => {
  const input = spaceActionInputFor(globals, space);
  let captured: SpaceAction[] = [];
  const Probe = () => {
    captured = useSpaceActions(input);
    return null;
  };
  renderToStaticMarkup(React.createElement(Probe));
  return captured;
};

describe("the popover and the drawer agree", () => {
  test("same rows, same ids, same enabled flags, same reasons", () => {
    const G = freshGame(6);
    placeUnit(G, "GE", "army", "berlin", 2);
    const globals = globalsFor(G);
    for (const space of ["berlin", "paris", "north-atlantic"] as SpaceId[]) {
      const popover = spaceActionRowsForSpace(globals, space);
      const drawer = drawerRows(globals, space);
      const shape = (rows: SpaceAction[]) =>
        rows.map((row) => [row.uid ?? row.id, row.enabled, row.reason ?? null]);
      expect(shape(popover)).toEqual(shape(drawer));
      expect(popover.map((row) => [row.label, row.cost])).toEqual(drawer.map((row) => [row.label, row.cost]));
    }
  });
});
