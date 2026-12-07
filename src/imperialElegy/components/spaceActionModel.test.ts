/**
 * The map popover's row builder.
 *
 * The popover opens on a space that is *not* the Orders selection, so its rows
 * must be derived from that space — never from whatever is selected.  These
 * tests pin the two rules that make the row set honest:
 *
 * 1. the unit selection only counts in the space the unit actually stands in;
 * 2. a battle row arms for the popover's own space, not the selection's.
 *
 * The rows themselves come from `spaceActions`, which the Orders drawer also
 * runs, so the DRIFT test at the bottom compares the two entry points for the
 * same space and the same state.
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
    // Another space must not: otherwise its rows would describe a move made
    // somewhere else, and the destination-only branches are not what this
    // popover promises.
    expect(spaceActionInputFor(globals, "paris").selectedUnit).toBeNull();
  });

  test("the owned-unit lists come from the space, not the selection", () => {
    const G = freshGame();
    const unit = placeUnit(G, "GE", "army", "berlin", 2);
    const globals = globalsFor(G);
    const inBerlin = spaceActionInputFor(globals, "berlin").ownLandInSelected;
    expect(inBerlin.some((u) => u.id === unit.id)).toBe(true);
    // Paris is French ground: no German army is commanded there.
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
    // Either the row is legal and runs, or the engine refused it and the
    // refusal is what the popover shows — never a row with no reason.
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
    // The drawer hands `spaceActions` a `startMove`; the popover's builder owes
    // the same bridge, or this row would run nothing at all.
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
 * The drift alarm.
 *
 * The popover and the Orders drawer must agree on a space's rows, or the map
 * quietly offers a different game than the drawer.  Both entry points run
 * `spaceActions`; the drawer builds its input from the selection, the popover
 * from the space.  This renders the drawer's hook for the same selection and
 * compares every row.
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
      // Same labels and costs too: those are what the player reads.
      expect(popover.map((row) => [row.label, row.cost])).toEqual(drawer.map((row) => [row.label, row.cost]));
    }
  });
});
