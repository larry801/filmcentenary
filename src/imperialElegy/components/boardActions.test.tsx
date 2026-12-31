/**
 * Board controls for the round-1 engine moves that had no buttons:
 * 33.4 auAction, 33.3 rebuildZouave, 33.5 tsrrRailMove, 33.6 useJihad.
 * Jest has no jsdom, so this suite stubs the two hooks, walks the returned
 * element tree and invokes `onClick` against a mocked `moves` bag.
 */
jest.mock("react", () => {
  const actual = jest.requireActual("react");
  const useState = (initial: unknown) => [
    typeof initial === "function" ? (initial as () => unknown)() : initial,
    () => undefined,
  ];
  // The board's map selection is one interaction reducer; stub its idle state to
  // Berlin, which is what the old useState(null) stub selected for SpacePanel.
  const useReducer = (reducer: (state: unknown, action: unknown) => unknown, initial: unknown) => {
    const state = initial && typeof initial === "object" && (initial as {kind?: string}).kind === "idle"
      ? {kind: "space", space: "berlin"}
      : initial;
    return [state, () => state];
  };
  const useMemo = (fn: () => unknown) => fn();
  const useCallback = (fn: unknown) => fn;
  const useRef = (initial: unknown) => ({current: initial});
  const useContext = (ctx: {defaultValue?: unknown}) => ctx?.defaultValue;
  return {...actual, useState, useReducer, useEffect: () => undefined, useLayoutEffect: () => undefined,
    useId: () => "test-id", useMemo, useCallback, useRef, useContext};
});

jest.mock("./theme", () => {
  const React = require("react");
  return {
    IESurface: ({children, className}: any) => React.createElement("div", {className}, children),
    IEPanel: ({title, children, actions}: any) => React.createElement("section", null, React.createElement("h3", null, title), actions, children),
    IEBadge: ({children}: any) => React.createElement("span", null, children),
    IEChip: ({children}: any) => React.createElement("span", null, children),
  };
});

jest.mock("./map", () => {
  const React = require("react");
  return {IEMap: () => React.createElement("svg", {"data-testid": "ie-map"})};
});

jest.mock("../../constant/i18n", () => ({
  __esModule: true,
  default: {use: () => undefined, getLocaleName: () => "en", locale: async () => undefined},
}));

import React from "react";
import type {Ctx} from "boardgame.io";
import type {BattleState, ImperialElegyState, Power} from "../types";
import {POWERS} from "../types";
import {setupImperialElegy} from "../engine/setup";
import {placeUnit, removeUnit} from "../engine/effects";
import {useBoardModel} from "./useBoardModel";
import {BoardLayout} from "./BoardLayout";
import {MapPanel} from "./MapPanel";
import {nextStep} from "./nextStep";
import {beginGwImpulse} from "../engine/gwImpulse";
import {createWarState} from "../engine/limitedWar";
import {AU_NATIONALITIES, EXHAUSTION_CARD} from "../engine/characteristics";

const testCtx = {
  random: {Die: () => 1, Number: () => 1, Shuffle: (a: unknown[]) => a},
  events: {setActivePlayers: () => undefined, setPhase: () => undefined, endGame: () => undefined, endTurn: () => undefined},
  turn: 1,
  phase: "action",
} as unknown as Ctx;

const seat = (power: Power): string => String(POWERS.indexOf(power));

const fresh = (active: Power, cp = 3): ImperialElegyState => {
  const G = setupImperialElegy(testCtx);
  G.phase = "action";
  G.activePower = active;
  G.cpRemaining = cp;
  G.pending = null;
  G.battle = null;
  return G;
};

const battleState = (): BattleState => ({
  kind: "land",
  attacker: "RU",
  defender: "OT",
  from: "ankara",
  to: "istanbul",
  mainAttack: [],
  mainDefense: [],
  supportAttack: [],
  supportDefense: [],
  stage: "cards",
  supportSide: "attacker",
  attackerDrm: 0,
  defenderDrm: 0,
  attackerLosses: 0,
  defenderLosses: 0,
  decisive: false,
  notes: [],
});

type MoveBag = Record<string, (...args: any[]) => void>;

const moveBag = (...names: string[]): MoveBag =>
  Object.fromEntries(names.map((name) => [name, jest.fn()]));

const renderTree = (G: ImperialElegyState, power: Power, moves: MoveBag): React.ReactElement => {
  const tree = ((props: unknown) => React.createElement(BoardLayout, {model: (useBoardModel as unknown as (p: unknown) => never)(props)}))({
    G,
    ctx: testCtx,
    moves,
    playerID: seat(power),
  });
  return tree;
};

const walk = (node: unknown, visit: (element: React.ReactElement<any>) => void): void => {
  if (node === null || node === undefined || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const child of node) walk(child, visit);
    return;
  }
  if (!React.isValidElement(node)) return;
  const el = node as React.ReactElement<any>;
  visit(el);
  // Expand function components so sub-panels are visible to byTestId
  if (typeof el.type === "function") {
    try { walk((el.type as (p: any) => unknown)(el.props), visit); } catch {}
  }
  walk(el.props?.children, visit);
};

/** The one map the shell renders, before `walk` expands its hooks. */
const mapElement = (tree: React.ReactElement): React.ReactElement<any> => {
  let found: React.ReactElement<any> | undefined;
  walk(tree, (element) => {
    if (element.type === MapPanel) found = element;
  });
  if (found === undefined) throw new Error("no MapPanel");
  return found;
};

const byTestId = (tree: React.ReactElement, testId: string): React.ReactElement<any> | undefined => {
  let found: React.ReactElement<any> | undefined;
  walk(tree, (element) => {
    if (element.props?.["data-testid"] === testId) found = element;
  });
  return found;
};

const click = (tree: React.ReactElement, testId: string): void => {
  const element = byTestId(tree, testId);
  if (element === undefined) throw new Error(`no element ${testId}`);
  const onClick = element.props?.onClick;
  if (typeof onClick !== "function") throw new Error(`${testId} has no onClick`);
  onClick();
};

const isDisabled = (tree: React.ReactElement, testId: string): boolean => {
  const element = byTestId(tree, testId);
  if (element === undefined) throw new Error(`no element ${testId}`);
  return element.props?.disabled === true;
};

const titleOf = (tree: React.ReactElement, testId: string): string | undefined => byTestId(tree, testId)?.props?.title;

describe("next step", () => {
  afterEach(() => { jest.useRealTimers(); });

  const modelFor = (G: ImperialElegyState, viewer: Power | null = "GE") => useBoardModel({
    G, ctx: testCtx, moves: moveBag("pass", "finishPrep", "finishNegotiation", "decide", "gwPass", "endPhaseTurn"),
    playerID: viewer === null ? null : seat(viewer),
  });
  const stepFor = (model: ReturnType<typeof modelFor>) => nextStep(model.core, model.interaction, model.war);

  test("an unused impulse can pass only when the phase control allows it", () => {
    const game = fresh("GE", 0);
    game.powers.GE.hand = ["IE-H-GE-1"];
    expect(stepFor(modelFor(game)).shortcut?.to).toBe("hand");
    game.powers.GE.hand = [];
    expect(stepFor(modelFor(game)).primary?.key).toBe("pass");
    game.powers.GE.flags.actionCpSpentThisImpulse = true;
    const used = modelFor(game);
    expect(stepFor(used).primary?.label).toBe("End impulse");
    expect(stepFor(used).details[0]).toContain("No CP left");
    game.powers.GE.flags.freeOperationCp = 2;
    expect(stepFor(modelFor(game)).text).toContain("2 event CP");
    expect(stepFor(modelFor(game)).shortcut?.to).toBe("orders");
  });

  test("the guide warns before the last hand card is played without a usable CP chain", () => {
    const game = fresh("GE", 0);
    game.powers.GE.hand = ["IE-A029"];
    game.powers.GE.cpChain = ["IE-A020"];
    const warned = stepFor(modelFor(game));
    expect(warned.shortcut?.to).toBe("hand");
    expect(warned.text).toContain("Last card in hand");
    expect(warned.text).toContain("CP chain");

    // More than one hand card: the ordinary play prompt stays.
    game.powers.GE.hand = ["IE-A029", "IE-A018"];
    const ordinary = stepFor(modelFor(game));
    expect(ordinary.text).not.toContain("Last card in hand");

    // A spent chain cannot be funded any more.
    game.powers.GE.hand = ["IE-A029"];
    game.powers.GE.flags.cpChainSpent = true;
    expect(stepFor(modelFor(game)).text).not.toContain("Last card in hand");
  });

  test("negotiation is simultaneous but home cards are sequential", () => {
    const game = fresh("FR");
    game.phase = "diplomacy";
    for (const power of POWERS) game.powers[power].flags.negotiationDone = false;
    game.powers.GE.homeCards = ["IE-H-GE-1"];
    expect(stepFor(modelFor(game)).shortcut?.to).toBe("deals");
    game.powers.GE.flags.negotiationDone = true;
    expect(stepFor(modelFor(game))).toMatchObject({actor: null, status: "waiting", text: "5 powers are still negotiating"});
    for (const power of POWERS) game.powers[power].flags.negotiationDone = true;
    const waiting = modelFor(game);
    expect(stepFor(waiting)).toMatchObject({actor: "FR", status: "waiting", text: expect.stringContaining("France")});
    game.activePower = "GE";
    expect(stepFor(modelFor(game)).primary?.key).toBe("chooseHomeCard");
  });

  test("only a local human can switch to a human decision owner", () => {
    const game = fresh("GE");
    game.battle = battleState();
    game.pending = {id: "test", kind: "eventTargetSpace", power: "FR", prompt: "private", options: [], createdAt: 1};
    const model = modelFor(game);
    expect(stepFor(model)).toMatchObject({actor: "FR", status: "waiting", text: "France is deciding", details: []});
    expect(model.core.phaseActions).toEqual([]);
    expect(stepFor(modelFor(game, "FR")).shortcut?.to).toBe("decision");
    const onSwitchSeat = jest.fn();
    model.core.hotseat = true;
    model.core.seatUi = {currentSeat: "GE", onSwitchSeat};
    click(<BoardLayout model={model}/>, "ie-next-shortcut");
    expect(onSwitchSeat).toHaveBeenCalledWith("FR");
    expect(model.core.moves.decide).not.toHaveBeenCalled();
    model.core.botSeats = new Set(["FR"]);
    expect(stepFor(model).shortcut).toBeUndefined();
    model.core.connected = false;
    expect(stepFor(model).text).toContain("Disconnected");
    model.core.phase = "gameOver";
    expect(stepFor(model)).toMatchObject({status: "finished", text: model.core.t.gameOver});
  });

  test("the rail's powers entry pins the overview and folds it on a second press", () => {
    const model = modelFor(fresh("GE"));
    const {core} = model;
    core.setPlayerPanelTab = jest.fn();
    core.setPlayerPanelOpen = jest.fn();
    // The suite starts with the archive in front and the panel closed, so the
    // rail's Powers tab is not expanded.
    expect(byTestId(<BoardLayout model={model}/>, "ie-turn-tab-powers")?.props["aria-expanded"]).toBe(false);
    click(<BoardLayout model={model}/>, "ie-turn-tab-powers");
    expect(core.setPlayerPanelTab).toHaveBeenCalledWith("powers");
    expect(core.setPlayerPanelOpen).toHaveBeenCalledWith(true);
    // With the overview in front, the same tab is the selected rail page and
    // folding it closes the panel rather than the archive column.
    core.playerPanelOpen = true;
    core.playerPanelTab = "powers";
    core.setPanelOpen = jest.fn();
    const open = <BoardLayout model={model}/>;
    expect(byTestId(open, "ie-turn-tab-powers")?.props["aria-expanded"]).toBe(true);
    click(open, "ie-turn-tab-powers");
    expect(core.setPlayerPanelOpen).toHaveBeenLastCalledWith(false);
    expect(core.setPanelOpen).not.toHaveBeenCalled();
    // The seat's own panel tool is its own toggle: it pins the mat body.
    core.playerPanelOpen = false;
    click(<BoardLayout model={model}/>, "ie-nav-panel");
    expect(core.setPlayerPanelTab).toHaveBeenLastCalledWith("mat");
    expect(core.setPlayerPanelOpen).toHaveBeenLastCalledWith(true);
  });

  test("the rail's tracks entry opens the archive's tracks page beside Orders and War", () => {
    const model = modelFor(fresh("GE"));
    const {core} = model;
    core.setMobileTab = jest.fn();
    core.setPanelOpen = jest.fn();
    core.setPlayerPanelOpen = jest.fn();
    // The page opens like any other archive page: the player panel folds when
    // the archive column comes to the front, and a second press folds the column.
    core.mobileTab = "orders";
    core.panelOpen = false;
    click(<BoardLayout model={model}/>, "ie-turn-tab-tracks");
    expect(core.setMobileTab).toHaveBeenCalledWith("tracks");
    expect(core.setPanelOpen).toHaveBeenLastCalledWith(true);
    expect(core.setPlayerPanelOpen).toHaveBeenLastCalledWith(false);
    core.mobileTab = "tracks";
    core.panelOpen = true;
    const open = <BoardLayout model={model}/>;
    expect(byTestId(open, "ie-turn-tab-tracks")?.props["aria-expanded"]).toBe(true);
    click(open, "ie-turn-tab-tracks");
    expect(core.setPanelOpen).toHaveBeenLastCalledWith(false);
    // The map's own chip focuses the same page rather than opening a sheet over
    // it, so there is exactly one body and one copy of the 18 buttons.
    expect(byTestId(open, "ie-map-tracks")?.props["aria-controls"]).toBe("ie-turn-panel-tracks");
    expect(byTestId(open, "ie-tracks-panel-wrap")).toBeUndefined();
  });

  test("the desktop rail can reopen a folded decision without answering it", () => {
    const game = fresh("GE");
    game.pending = {id: "test", kind: "eventTargetSpace", power: "GE", prompt: "Choose a space", options: [], createdAt: 1};
    const model = modelFor(game);
    const {core} = model;
    core.setMobileTab = jest.fn();
    core.setPanelOpen = jest.fn();
    core.setTrayOpen = jest.fn();
    click(<BoardLayout model={model}/>, "ie-decision-collapse");
    expect(core.setMobileTab).toHaveBeenCalledWith("orders");
    expect(core.setPanelOpen).toHaveBeenCalledWith(true);

    core.mobileTab = "orders";
    core.panelOpen = true;
    click(<BoardLayout model={model}/>, "ie-turn-tab-action");
    expect(core.setPanelOpen).toHaveBeenLastCalledWith(false);
    core.panelOpen = false;
    click(<BoardLayout model={model}/>, "ie-turn-tab-action");
    expect(core.setPanelOpen).toHaveBeenLastCalledWith(true);
    expect(core.setTrayOpen).not.toHaveBeenCalled();
    expect(core.moves.decide).not.toHaveBeenCalled();
  });

  test("folding a decision on a phone opens its half-height Orders tab without answering", () => {
    const game = fresh("GE");
    game.pending = {id: "test", kind: "eventTargetSpace", power: "GE", prompt: "Choose a space", options: [], createdAt: 1};
    const model = modelFor(game);
    const {core} = model;
    core.isPhone = true;
    core.mobileTab = "hand";
    core.setMobileTab = jest.fn();
    core.setTrayOpen = jest.fn();
    core.setTrayExpanded = jest.fn();

    click(<BoardLayout model={model}/>, "ie-decision-collapse");

    expect(core.setMobileTab).toHaveBeenCalledWith("orders");
    expect(core.setTrayOpen).toHaveBeenCalledWith(true);
    expect(core.setTrayExpanded).toHaveBeenCalledWith(false);
    expect(core.moves.decide).not.toHaveBeenCalled();
  });

  test("selecting a space on a phone leaves the dock closed", () => {
    const phone = modelFor(fresh("GE"));
    phone.core.isPhone = true;
    phone.core.setMobileTab = jest.fn();
    phone.core.setTrayOpen = jest.fn();
    phone.core.setPanelOpen = jest.fn();
    mapElement(<BoardLayout model={phone}/>).props.onSelect("berlin");
    // The selected-space card is the map's own action entry; the 40dvh dock
    // used to cover the map on every pick.
    expect(phone.core.setTrayOpen).not.toHaveBeenCalled();
    expect(phone.core.setMobileTab).not.toHaveBeenCalled();
    expect(phone.core.setPanelOpen).not.toHaveBeenCalled();

    const desktop = modelFor(fresh("GE"));
    desktop.core.setMobileTab = jest.fn();
    desktop.core.setTrayOpen = jest.fn();
    desktop.core.setPanelOpen = jest.fn();
    mapElement(<BoardLayout model={desktop}/>).props.onSelect("berlin");
    expect(desktop.core.setPanelOpen).toHaveBeenCalledWith(true);
    expect(desktop.core.setTrayOpen).not.toHaveBeenCalled();
  });

  test("read-only viewers never receive private budget or navigation", () => {
    const game = fresh("GE", 6);
    const bot = modelFor(game);
    bot.core.isBotViewer = true;
    const eliminated = modelFor(game);
    eliminated.core.eliminated = true;
    for (const model of [bot, eliminated, modelFor(game, null)]) {
      expect(stepFor(model).shortcut).toBeUndefined();
      expect(stepFor(model).primary).toBeUndefined();
      expect(stepFor(model).details).toEqual([]);
      expect(stepFor(model).text).not.toContain("CP");
    }
  });

  test("only a connected human at the active seat may submit Ready", () => {
    const game = fresh("GE");
    game.phase = "prep";
    const moves = moveBag("finishPrep");
    const props = {G: game, ctx: testCtx, moves, playerID: seat("GE")};
    for (const model of [
      useBoardModel({...props, playerID: null}),
      useBoardModel({...props, isConnected: false}),
      useBoardModel({...props, injectedUi: {botSeats: new Set(["GE"])}}),
      useBoardModel({...props, hotseat: true, injectedUi: {seatUi: {currentSeat: "FR"}}}),
    ]) {
      expect(model.core.phaseActions).toEqual([]);
      expect(stepFor(model).primary).toBeUndefined();
    }
    const model = useBoardModel(props);
    expect(stepFor(model).primary?.key).toBe("finishPrep");
    model.core.panelOpen = false;
    const ready = byTestId(<BoardLayout model={model}/>, "ie-finish-prep")!;
    ready.props.onClick({currentTarget: {disabled: false}, detail: 0});
    expect(moves.finishPrep).toHaveBeenCalledTimes(1);
  });

  test("the end phase points to the last unfinished seat instead of repeating Continue", () => {
    const game = fresh("GE");
    game.phase = "end";
    for (const power of POWERS) game.powers[power].flags.endDone = power !== "FR";
    expect(stepFor(modelFor(game))).toMatchObject({actor: "FR", status: "waiting", text: expect.stringContaining("France")});
    expect(modelFor(game).core.phaseActions).toEqual([]);
    expect(stepFor(modelFor(game, "FR")).primary?.key).toBe("endPhaseTurn");
  });

  test("GW uses the live allowance and keeps mandatory cards private", () => {
    const game = setupImperialElegy(testCtx, {scenario: "gwTutorial"});
    game.phase = "gwManeuver";
    game.activePower = "GE";
    game.gw!.belligerents = ["GE", "FR"];
    game.gw!.order = ["GE", "FR"];
    game.turnIndex = 0;
    beginGwImpulse(game, "GE");
    game.powers.GE.gwBudget = 7;
    game.powers.GE.gwCard = null;
    expect(stepFor(modelFor(game)).shortcut?.to).toBe("orders");
    game.powers.GE.gwCard = EXHAUSTION_CARD;
    expect(stepFor(modelFor(game)).text).toContain("Exhaustion");
    expect(stepFor(modelFor(game, null)).text).not.toContain("Exhaustion");
    game.gw!.impulse!.bonusPending = true;
    expect(stepFor(modelFor(game)).text).toContain("Card bonus");
    game.gw!.impulse!.bonusPending = false;
    game.powers.GE.gwCard = null;
    game.powers.GE.gwBudget = 1;
    expect(stepFor(modelFor(game)).primary?.key).toBe("gwPass");
    game.phase = "gwWinter";
    expect(stepFor(modelFor(game)).text).toContain("automatically");
  });

  test("war guidance reads the belligerent's war budget and hides a redundant link", () => {
    const game = fresh("GE", 6);
    game.phase = "wartime";
    game.war = createWarState(game, "GE", "FR", "conquest", ["alsace-lorraine"], 2);
    game.war.status = "maneuver";
    game.war.budgets.GE = 2;
    const model = modelFor(game);
    expect(stepFor(model)).toMatchObject({actor: "GE", text: "2 war CP left", shortcut: {to: "war"}});
    model.core.mobileTab = "war";
    // The page must actually be in front: the archive rests closed on load.
    model.core.panelOpen = true;
    expect(byTestId(<BoardLayout model={model}/>, "ie-next-shortcut")).toBeUndefined();
    expect(stepFor(modelFor(game, "FR"))).toMatchObject({status: "waiting", actor: "GE"});
  });

  test("phone CP guidance uses the dock's Orders tab and keeps the move untouched", () => {
    const model = modelFor(fresh("GE", 3));
    const {core} = model;
    core.isPhone = true;
    core.setMobileTab = jest.fn();
    core.setTrayOpen = jest.fn();
    core.setTrayExpanded = jest.fn();
    expect(stepFor(model)).toMatchObject({actor: "GE", text: "3 CP left. Choose an action"});
    // The dock already has the Orders tab, so the guide prints no second button.
    expect(byTestId(<BoardLayout model={model}/>, "ie-next-shortcut")).toBeUndefined();
    click(<BoardLayout model={model}/>, "ie-mobile-tab-orders");
    expect(core.setMobileTab).toHaveBeenCalledWith("orders");
    expect(core.setTrayOpen).toHaveBeenCalledWith(true);
    expect(core.setTrayExpanded).toHaveBeenCalledWith(false);
    expect(core.moves.pass).not.toHaveBeenCalled();
    core.trayOpen = true;
    core.mobileTab = "orders";
    expect(byTestId(<BoardLayout model={model}/>, "ie-next-shortcut")).toBeUndefined();
  });

  test.each([true, false])("phone phase control submits directly once or arms, confirm=%s", (confirm) => {
    jest.useFakeTimers();
    const game = fresh("GE", 0);
    game.powers.GE.flags.actionCpSpentThisImpulse = true;
    const model = modelFor(game);
    const {core} = model;
    core.isPhone = true;
    core.confirmActions = confirm;
    core.setTrayOpen = jest.fn();
    const tree = <BoardLayout model={model}/>;
    expect(byTestId(tree, "ie-next-shortcut")).toBeUndefined();
    const pass = byTestId(tree, "ie-pass")!;
    expect(pass.props.className).toBe("ie-btn");
    pass.props.onClick({currentTarget: {disabled: false}, detail: 0});
    if (!confirm) pass.props.onClick({currentTarget: {disabled: false}, detail: 0});
    expect(core.setTrayOpen).not.toHaveBeenCalled();
    expect(core.moves.pass).toHaveBeenCalledTimes(confirm ? 0 : 1);
  });
});

describe("33.3 French Zouaves", () => {
  test("the rebuild button is enabled, costs 1 CP and calls rebuildZouave", () => {
    const G = fresh("FR", 2);
    const zouave = Object.values(G.units).find((unit) => unit.kind === "zouave" && unit.owner === "FR");
    expect(zouave).toBeDefined();
    removeUnit(G, zouave!.id);

    const moves = moveBag("rebuildZouave");
    const tree = renderTree(G, "FR", moves);
    expect(byTestId(tree, "ie-national-actions")).toBeDefined();
    expect(isDisabled(tree, "ie-rebuild-zouave")).toBe(false);
    click(tree, "ie-rebuild-zouave");
    expect(moves.rebuildZouave).toHaveBeenCalledTimes(1);
  });

  test("the button is disabled while the Zouaves are in play or CP are gone", () => {
    const inPlay = fresh("FR", 2);
    const moves = moveBag("rebuildZouave");
    const tree = renderTree(inPlay, "FR", moves);
    expect(isDisabled(tree, "ie-rebuild-zouave")).toBe(true);
    expect(titleOf(tree, "ie-rebuild-zouave")).toContain("already in play");

    const noCp = fresh("FR", 0);
    removeUnit(noCp, Object.values(noCp.units).find((unit) => unit.kind === "zouave" && unit.owner === "FR")!.id);
    const noCpTree = renderTree(noCp, "FR", moveBag("rebuildZouave"));
    expect(isDisabled(noCpTree, "ie-rebuild-zouave")).toBe(true);
    expect(titleOf(noCpTree, "ie-rebuild-zouave")).toContain("Needs 1 CP");
  });

  test("the button is disabled when Algeria is not a legal rebuild destination", () => {
    const G = fresh("FR", 2);
    removeUnit(G, Object.values(G.units).find((unit) => unit.kind === "zouave" && unit.owner === "FR")!.id);
    G.spaces.algeria.control = "GE";
    const tree = renderTree(G, "FR", moveBag("rebuildZouave"));
    expect(isDisabled(tree, "ie-rebuild-zouave")).toBe(true);
    expect(titleOf(tree, "ie-rebuild-zouave")).toContain("Algeria");
    expect(byTestId(tree, "ie-rebuild-zouave")?.props?.disabled).toBe(true);
  });

  test("the FR panel only appears for the active French player", () => {
    const G = fresh("GE", 3);
    const tree = renderTree(G, "FR", moveBag("rebuildZouave"));
    expect(byTestId(tree, "ie-national-actions")).toBeUndefined();
  });
});

describe("33.4 Austrian special actions", () => {
  test("Reforms defaults to the first eligible nationality and calls auAction", () => {
    const G = fresh("AU", 3);
    const moves = moveBag("auAction");
    const tree = renderTree(G, "AU", moves);
    expect(byTestId(tree, "ie-au-actions")).toBeDefined();
    expect(isDisabled(tree, "ie-au-reforms")).toBe(false);
    click(tree, "ie-au-reforms");
    expect(moves.auAction).toHaveBeenCalledWith("reforms", "Italians");
  });

  test("Expand Citizenship picks an eligible nationality and passes the sacrifice flag", () => {
    const G = fresh("AU", 3);
    G.powers.AU.rights = ["Hungarians"];
    const moves = moveBag("auAction");
    const tree = renderTree(G, "AU", moves);
    expect(isDisabled(tree, "ie-au-citizenship")).toBe(false);
    click(tree, "ie-au-citizenship");
    expect(moves.auAction).toHaveBeenCalledWith("expandCitizenship", "Hungarians", false);
  });

  test("Incorporate lists allied minors with full citizenship and calls auAction", () => {
    const G = fresh("AU", 3);
    G.powers.AU.citizenship = ["Germans"];
    G.spaces.saxony.ally = "AU";
    const moves = moveBag("auAction");
    const tree = renderTree(G, "AU", moves);
    expect(isDisabled(tree, "ie-au-incorporate")).toBe(false);
    click(tree, "ie-au-incorporate");
    expect(moves.auAction).toHaveBeenCalledWith("incorporate", "saxony");
  });

  test("all three actions are disabled and explain the 3 CP cost", () => {
    const G = fresh("AU", 2);
    G.powers.AU.rights = ["Hungarians"];
    G.powers.AU.citizenship = ["Germans"];
    G.spaces.saxony.ally = "AU";
    const tree = renderTree(G, "AU", moveBag("auAction"));
    for (const id of ["ie-au-reforms", "ie-au-citizenship", "ie-au-incorporate"]) {
      expect(isDisabled(tree, id)).toBe(true);
      expect(titleOf(tree, id)).toContain("Needs 3 CP");
    }
  });

  test("an allied minor without full citizenship is never offered as a target", () => {
    const G = fresh("AU", 3);
    G.spaces.netherlands.ally = "AU";
    const tree = renderTree(G, "AU", moveBag("auAction"));
    const select = byTestId(tree, "ie-au-incorporate-target");
    expect(select).toBeDefined();
    const values: string[] = [];
    walk(select, (element) => {
      if (element.type === "option") values.push(String(element.props.value));
    });
    expect(values).not.toContain("netherlands");
    expect(values).toContain("");
    // The button explains the empty picker rather than naming an illegal target.
    expect(isDisabled(tree, "ie-au-incorporate")).toBe(true);
    expect(titleOf(tree, "ie-au-incorporate")).toContain("eligible");
  });

  test("ineligible targets surface the decision reasons", () => {
    const G = fresh("AU", 3);
    const tree = renderTree(G, "AU", moveBag("auAction"));
    expect(isDisabled(tree, "ie-au-citizenship")).toBe(true);
    // With no rights granted, no nationality can be picked at all: the empty
    // picker is a rule state, and the reason says so on the page.
    expect(titleOf(tree, "ie-au-citizenship")).toContain("No nationality has rights yet");
    expect(byTestId(tree, "ie-au-citizenship-reason")?.props.children).toContain("No nationality has rights yet");
    expect(isDisabled(tree, "ie-au-incorporate")).toBe(true);
    expect(titleOf(tree, "ie-au-incorporate")).toContain("eligible");
  });

  test("granted nationalities leave the target pickers", () => {
    const G = fresh("AU", 3);
    G.powers.AU.rights = ["Hungarians", "Czechs"];
    G.powers.AU.citizenship = ["Hungarians"];
    const tree = renderTree(G, "AU", moveBag("auAction"));
    const options = (testId: string): string[] => {
      const values: string[] = [];
      walk(byTestId(tree, testId)!, (element) => {
        if (element.type === "option") values.push(String(element.props.value));
      });
      return values;
    };
    const reform = options("ie-au-reform-target");
    expect(reform).not.toContain("Hungarians");
    expect(reform).not.toContain("Czechs");
    expect(reform).toContain("Italians");
    expect(reform).not.toContain("");
    const citizen = options("ie-au-citizenship-target");
    expect(citizen).toContain("Czechs");
    expect(citizen).not.toContain("Hungarians");
    expect(citizen).not.toContain("Italians");
  });

  test("with every nationality granted the pickers are empty and explain why", () => {
    const G = fresh("AU", 3);
    G.powers.AU.rights = [...AU_NATIONALITIES];
    G.powers.AU.citizenship = [...AU_NATIONALITIES];
    const tree = renderTree(G, "AU", moveBag("auAction"));
    for (const id of ["ie-au-reform-target", "ie-au-citizenship-target"]) {
      const values: string[] = [];
      walk(byTestId(tree, id)!, (element) => {
        if (element.type === "option") values.push(String(element.props.value));
      });
      expect(values).toEqual([""]);
    }
    expect(isDisabled(tree, "ie-au-reforms")).toBe(true);
    expect(titleOf(tree, "ie-au-reforms")).toContain("All eight nationalities already hold rights");
    expect(byTestId(tree, "ie-au-reforms-reason")?.props.children).toContain("All eight nationalities already hold rights");
    expect(isDisabled(tree, "ie-au-citizenship")).toBe(true);
    expect(titleOf(tree, "ie-au-citizenship")).toContain("already full citizens");
  });
});

describe("33.5 Trans-Siberian Railroad", () => {
  test("a completed railroad with an army on the route enables the rail move", () => {
    const G = fresh("RU", 0);
    G.powers.RU.tsrr = true;
    const army = placeUnit(G, "RU", "army", "moscow", 2);
    const moves = moveBag("tsrrRailMove");
    const tree = renderTree(G, "RU", moves);
    expect(byTestId(tree, "ie-tsrr-actions")).toBeDefined();
    expect(isDisabled(tree, "ie-tsrr-rail")).toBe(false);
    click(tree, "ie-tsrr-rail");
    expect(moves.tsrrRailMove).toHaveBeenCalledWith(army.id, "urals");
  });

  test("an incomplete railroad disables the move and shows the reason", () => {
    const G = fresh("RU", 0);
    placeUnit(G, "RU", "army", "moscow", 2);
    const tree = renderTree(G, "RU", moveBag("tsrrRailMove"));
    expect(isDisabled(tree, "ie-tsrr-rail")).toBe(true);
    expect(titleOf(tree, "ie-tsrr-rail")).toContain("not complete");
  });

  test("no army on the route disables the move even when the line is complete", () => {
    const G = fresh("RU", 0);
    G.powers.RU.tsrr = true;
    const tree = renderTree(G, "RU", moveBag("tsrrRailMove"));
    expect(isDisabled(tree, "ie-tsrr-rail")).toBe(true);
    expect(titleOf(tree, "ie-tsrr-rail")).toContain("No army");
  });
});

describe("33.6 Ottoman Jihad markers", () => {
  test("the pre-dice battle panel offers a Jihad marker and calls useJihad", () => {
    const G = fresh("RU", 1);
    G.powers.OT.jihad = 1;
    G.battle = battleState();
    const moves = moveBag("useJihad");
    const tree = renderTree(G, "OT", moves);
    expect(byTestId(tree, "ie-jihad-actions")).toBeDefined();
    expect(isDisabled(tree, "ie-use-jihad")).toBe(false);
    click(tree, "ie-use-jihad");
    expect(moves.useJihad).toHaveBeenCalledTimes(1);
  });

  test("the button is disabled after the dice or after Jihad was used", () => {
    const rolled = fresh("RU", 1);
    rolled.powers.OT.jihad = 1;
    rolled.battle = {...battleState(), attackerRoll: 4};
    const rolledTree = renderTree(rolled, "OT", moveBag("useJihad"));
    expect(isDisabled(rolledTree, "ie-use-jihad")).toBe(true);
    expect(titleOf(rolledTree, "ie-use-jihad")).toContain("dice have already been rolled");

    const used = fresh("RU", 1);
    used.powers.OT.jihad = 1;
    used.battle = {...battleState(), jihadUsed: true};
    const usedTree = renderTree(used, "OT", moveBag("useJihad"));
    expect(isDisabled(usedTree, "ie-use-jihad")).toBe(true);
    expect(titleOf(usedTree, "ie-use-jihad")).toContain("already used");
  });

  test("no marker means no available button", () => {
    const G = fresh("RU", 1);
    G.powers.OT.jihad = 0;
    G.battle = battleState();
    const tree = renderTree(G, "OT", moveBag("useJihad"));
    expect(isDisabled(tree, "ie-use-jihad")).toBe(true);
    expect(titleOf(tree, "ie-use-jihad")).toContain("No Jihad marker");
  });
});

describe("the live battle's dice modifiers", () => {
  test("both sides' named DRM lists show while the battle runs", () => {
    const G = fresh("RU", 1);
    G.battle = {
      ...battleState(),
      drmSources: {
        attacker: [{key: "stability", side: "attacker", drm: -1, detail: {value: 1}}],
        defender: [{key: "difficulty", side: "defender", drm: 0}],
      },
      attackerDrm: -1,
      defenderDrm: 0,
    } as BattleState;
    const tree = renderTree(G, "RU", moveBag());
    expect(byTestId(tree, "ie-battle-drm-attacker")).toBeDefined();
    expect(byTestId(tree, "ie-battle-drm-defender")).toBeDefined();
    // The named entry, not only the total, reaches the panel.
    const attacker = byTestId(tree, "ie-battle-drm-attacker")!;
    expect(JSON.stringify(attacker.props)).toContain("stability");
  });
});

describe("prompts while the reader is on History", () => {
  /**
   * The model computes `readingHistory` itself; a suite cannot change the page
   * hooks' initial state, so it sets the derived value on the core slice, as the
   * other page assertions here set `core.mobileTab`/`core.isPhone`.
   */
  const modelFor = (G: ImperialElegyState, viewer: Power | null = "GE", reading = false) => {
    const model = useBoardModel({
      G, ctx: testCtx, moves: moveBag("pass", "finishPrep", "finishNegotiation", "decide", "gwPass", "endPhaseTurn"),
      playerID: viewer === null ? null : seat(viewer),
    });
    model.core.readingHistory = reading;
    return model;
  };
  const withBattleReport = (): ImperialElegyState => {
    const game = fresh("GE");
    game.battle = null;
    game.battleReport = {
      id: "battle-1-7-land-saxony",
      kind: "land",
      from: "berlin",
      to: "saxony",
      attacker: "GE",
      defender: "FR",
      winner: "attacker",
      decisive: false,
      attackerRoll: 4,
      defenderRoll: 4,
      differential: 0,
      attackerDrm: 0,
      defenderDrm: 0,
      attackerLosses: 1,
      defenderLosses: 1,
      attackerUnits: [{unitId: "u-ge-1", owner: "GE", kind: "army", steps: 1, eliminated: false}],
      defenderUnits: [{unitId: "u-fr-1", owner: "FR", kind: "army", steps: 1, eliminated: false}],
      mines: 0,
      trench: false,
      noRetreat: false,
      turn: 1,
    } as never;
    return game;
  };

  test("the battle report holds while History is read and raises elsewhere", () => {
    // The reader on History closed nothing: leaving the page raises the report.
    expect(byTestId(<BoardLayout model={modelFor(withBattleReport(), "GE", true)}/>, "ie-battle-result-modal"))
      .toBeUndefined();
    expect(byTestId(<BoardLayout model={modelFor(withBattleReport(), "GE", false)}/>, "ie-battle-result-modal"))
      .toBeDefined();
  });

  test("another seat's decision already stays out of this seat's dialog", () => {
    // `decisionModalOpen` needs `canDecide`, so the foreign decision never mounted
    // a modal; History must not regress that into one either.
    const game = fresh("GE");
    game.pending = {id: "d-other", kind: "eventTargetSpace", power: "FR", prompt: "private", options: [], createdAt: 1};
    for (const reading of [true, false]) {
      expect(byTestId(<BoardLayout model={modelFor(game, "GE", reading)}/>, "ie-decision-modal")).toBeUndefined();
    }
  });
});

describe("war flow guide hand-offs", () => {
  const modelFor = (G: ImperialElegyState, viewer: Power | null = "GE") => useBoardModel({
    G, ctx: testCtx, moves: moveBag("pass", "finishPrep", "finishNegotiation", "decide", "gwPass", "endPhaseTurn"),
    playerID: viewer === null ? null : seat(viewer),
  });
  const stepFor = (model: ReturnType<typeof modelFor>) => nextStep(model.core, model.interaction, model.war);
  const warGame = (status: "alliance" | "maneuver", defenderSetupDone: boolean): ImperialElegyState => {
    const game = fresh("GE", 6);
    game.phase = "wartime";
    game.war = createWarState(game, "GE", "FR", "conquest", ["alsace-lorraine"], 3);
    game.war.status = status;
    game.war.defenderSetupDone = defenderSetupDone;
    game.war.budgets.GE = 2;
    game.war.budgets.FR = 2;
    if (status === "maneuver") {
      game.war.initiative = ["GE", "FR"];
      game.war.passed = [];
    }
    return game;
  };

  test("prep names the acting seat's concrete todo", () => {
    const game = fresh("GE", 6);
    game.phase = "prep";
    const step = stepFor(modelFor(game));
    expect(step.status).toBe("acting");
    expect(step.text).toMatch(/Discard for stability|Finish preparation/);
    // A non-acting seat gets the preparation todo attributed to the acting seat.
    const other = stepFor(modelFor(game, "FR"));
    expect(other).toMatchObject({status: "waiting", actor: "GE"});
    expect(other.text).toContain("finish preparation");
  });

  test("a non-holder during maneuver names the holder and the impulse it is waiting on", () => {
    const game = warGame("maneuver", true);
    game.war!.initiative = ["FR", "GE"];
    const step = stepFor(modelFor(game, "FR"));
    expect(step).toMatchObject({status: "waiting", actor: "GE"});
    expect(step.text).toContain("Germany");
    expect(step.text).toContain("war impulse");
  });

  test("a bot holder is named as a bot in the guide text", () => {
    const game = warGame("maneuver", true);
    game.war!.initiative = ["FR", "GE"];
    const model = modelFor(game, "FR");
    model.core.botSeats = new Set(["GE"]);
    const step = stepFor(model);
    expect(step.actor).toBe("GE");
    expect(step.text).toContain("(bot)");
    const waiting = stepFor(modelFor(game, "GE"));
    expect(waiting.status).toBe("acting");
  });

  test("a victory names the settlement todo for the waiting seat", () => {
    const victory = warGame("alliance", true);
    victory.war!.status = "victory";
    const v = stepFor(modelFor(victory, "GE"));
    // The attacker resolves a won war itself; the waiting seat (any non-attacker) is
    // told the settlement todo it will act on.
    expect(v.status).toBe("acting");
    expect(v.text).toBe("Resolve war");
    // A non-attacker belligerent is offered the settlement too (16.1) — the victory
    // step belongs to every belligerent, so the guide reads "acting" for it as well.
    const other = stepFor(modelFor(victory, "FR"));
    expect(other.status).toBe("acting");
    expect(other.text).toBe("Resolve war");
  });

  test("an all-passed maneuver hands the settlement to the belligerents", () => {
    const passed = warGame("maneuver", true);
    passed.war!.initiative = ["FR", "GE"];
    passed.war!.passed = ["GE", "FR"];
    const p = stepFor(modelFor(passed, "GE"));
    expect(p.primary?.key).toBe("resolveWar");
    const other = stepFor(modelFor(passed, "FR"));
    expect(other.primary?.key).toBe("resolveWar");
  });

  test("an active battle names the CRT step the players must resolve", () => {
    const game = fresh("GE", 6);
    game.battle = {
      kind: "land", attacker: "GE", defender: "FR", from: "berlin", to: "paris",
      mainAttack: [], mainDefense: [], supportAttack: [], supportDefense: [],
      stage: "cards", supportSide: "attacker", attackerDrm: 0, defenderDrm: 0,
    } as never;
    game.pending = null;
    const step = stepFor(modelFor(game));
    expect(step.text).toContain("Land battle");
    expect(step.text).toContain("combat cards");
  });
});


describe("33.4.1 the citizenship control's printed odds", () => {
  const text = (node: unknown): string => {
    if (node === null || node === undefined) return "";
    if (typeof node === "string" || typeof node === "number") return String(node);
    if (Array.isArray(node)) return node.map(text).join("");
    if (!React.isValidElement(node)) return "";
    return text((node as React.ReactElement<any>).props?.children);
  };
  const rollText = (G: ImperialElegyState): string => {
    const tree = renderTree(G, "AU", moveBag("auAction"));
    const span = byTestId(tree, "ie-au-citizenship-roll");
    return span === undefined ? "" : text(span);
  };

  test("a plain 3+ roll is quoted with its share", () => {
    const G = fresh("AU", 3);
    G.powers.AU.rights = ["Hungarians"];
    expect(rollText(G)).toContain("Roll 3+");
    expect(rollText(G)).toContain("67%");
  });

  test("a citizen raises the difficulty and the printed share falls with it", () => {
    const G = fresh("AU", 3);
    G.powers.AU.rights = ["Hungarians"];
    G.powers.AU.citizenship = ["Germans"];
    expect(rollText(G)).toContain("Roll 4+");
    expect(rollText(G)).toContain("50%");
  });
});
