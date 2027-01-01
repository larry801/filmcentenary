import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {Ctx} from "boardgame.io";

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
  return {
    IEMap: (props: any) => React.createElement("svg", {
      "data-testid": "ie-map",
      "data-move": (props.moveTargets ?? []).join(","),
      "data-battle": (props.battleTargets ?? []).join(","),
      "data-legal": (props.targets ?? []).map((target: {id: string}) => target.id).join(","),
      "data-direct": props.directMove === null || props.directMove === undefined
        ? "" : String(props.directMove.power ?? ""),
    }),
  };
});

import {useBoardModel} from "./useBoardModel";
import {SeatUiContext} from "./seatUiContext";
import {BoardLayout} from "./BoardLayout";
import {ieStringsOf, setPanelLocale} from "./panelLocale";
import {GOD_SAVE_TSRR_KEY} from "./rollNotice";

/**
 * Whole-hook board for static markup: the board's `useContext` hooks are safe to
 * call from a renderer, and the layout regions are the host's own components.
 */
// The suite runs the zh_CN UI: pin the locale and the real sentence table.
const Board = (props: Parameters<typeof useBoardModel>[0]) => {
  setPanelLocale("zh_CN");
  const model = useBoardModel({...props, injectedUi: props.injectedUi ?? {i18n: ieStringsOf("zh_CN")}});
  return React.createElement(BoardLayout, {model});
};
import {PendingPanel, TargetDock} from "./PendingPanel";
import {DecisionDock} from "./DecisionDock";
import {PhaseActions} from "./PhaseActions";
import {CardChoiceModal} from "./CardChoiceModal";
import {HandChoices} from "./HandChoices";
import {ieT} from "./i18n";
import {ImperialElegyGameDef} from "../game";
import {setupImperialElegy} from "../engine/setup";
import {placeUnit} from "../engine/effects";
import {redactForView} from "../engine/privacy";
import {CARDS} from "../constant/cards.data";
import {CARD_BY_ID} from "../engine/deck";
import {createWarState} from "../engine/limitedWar";
import {chooseGoal, pacify, resolveEnd, resolvePending, resolveWar, surrender} from "../moves";
import {advanceGwImpulse} from "../engine/greatWarFlow";
import {scoreGame} from "../engine/victory";
import {resolveAnchor} from "./ReferenceDrawer";
import {GreatWarState, ImperialElegyState, POWERS} from "../types";
import i18n from "../../constant/i18n";

const testCtx = {
  random: {Die: () => 1, Number: () => 1, Shuffle: (a: unknown[]) => a},
  events: {setActivePlayers: () => {}, setPhase: () => {}, endGame: () => {}, endTurn: () => {}},
  turn: 1,
  phase: "prep",
} as unknown as Ctx;

const freshGame = (): ImperialElegyState => {
  const G = setupImperialElegy(testCtx);
  G.phase = "action";
  G.activePower = "GE";
  G.cpRemaining = 3;
  G.wtt = 2;
  return G;
};

const greatWarState = (
  combatCardsInFront: GreatWarState["combatCardsInFront"] = [],
): GreatWarState => ({
  active: true,
  turn: 2,
  order: ["GE", "UK", "FR", "AU", "RU", "OT"],
  belligerents: ["GE", "FR"],
  neutrals: [],
  te: ["GE"],
  ta: ["FR"],
  usIn: false,
  italyIn: false,
  usStability: 0,
  usManpower: 0,
  usBudget: 0,
  italyStability: 0,
  italyManpower: 0,
  italyBudget: 0,
  trenches: {},
  lastColonialWar: {africa: "te", asia: "ta"},
  victor: null,
  outbreakDone: true,
  nationalWillDone: false,
  bonusImpulses: [],
  combatCardsInFront,
});

const html = (G: ImperialElegyState, playerID: string | null): string =>
  renderToStaticMarkup(React.createElement(Board, {
    G,
    ctx: testCtx,
    moves: {},
    playerID,
    handOpen: true,
    expandHand: true,
    // The suites read the board from static markup and cannot press the map's
    // panel button, so the player panel starts open here.
    playerPanelOpen: true,
  }));

const buttonTag = (markup: string, testId: string): string =>
  markup.match(new RegExp(`<button[^>]*data-testid="${testId}"[^>]*>[\\s\\S]*?</button>`))?.[0] ?? "";

const divTag = (markup: string, testId: string): string =>
  markup.match(new RegExp(`<div[^>]*data-testid="${testId}"[^>]*>[\\s\\S]*?</div>`))?.[0] ?? "";

describe("12.2 / 22.5: the reserve recruit joins the Orders list, not a second box", () => {
  test("with no space selected a refused no-space row sits in the unavailable fold", () => {
    const markup = html(freshGame(), "0");
    // The Orders page has no separate no-space block: a refused row folds with
    // the other unavailable rows, under its own namespace.
    const fold = markup.slice(markup.indexOf('data-testid="ie-unavailable"'));
    expect(fold).toContain('data-testid="ie-spaceless-action-recruitReserve"');
    expect(markup).not.toContain('data-testid="ie-spaceless-spaceless"');
    // The player panel's mat: the same row under its own namespace.
    expect(markup).toContain('data-testid="ie-mat-reserve-action"');
    expect(markup).toContain('data-testid="ie-mat-spaceless"');
    expect(markup).toContain('data-testid="ie-mat-action-recruitReserve"');
  });

  test("the Orders heading states the missing selection once and carries the one count", () => {
    const markup = html(freshGame(), "0");
    const start = markup.indexOf('data-testid="ie-orders-heading"');
    expect(start).toBeGreaterThan(-1);
    const heading = markup.slice(start, markup.indexOf("</div>", start));
    expect(heading).toContain("未选择地区");
    expect(heading).toContain("在地图上点选地区");
    expect((heading.match(/项可做/g) ?? []).length).toBe(1);
    expect((markup.match(/data-testid="ie-actions-space"/g) ?? []).length).toBe(1);
  });

  test("a selected space's list no longer repeats it", () => {
    const G = freshGame();
    placeUnit(G, "GE", "army", "berlin", 2);
    const markup = html(G, "0");
    // The selection there offers the space's own rows, not the off-map recruit.
    expect(markup).not.toContain('data-testid="ie-action-recruitReserve"');
  });
});

describe("Imperial Elegy board controls", () => {
  test("score breakdown opens from the command menu and prints on game over", () => {
    const strip = html(freshGame(), "0");
    expect(strip).toContain('data-testid="ie-menu-toggle"');
    expect(strip).toMatch(/data-testid="ie-menu" data-open="false"[^>]*hidden/);
    expect(strip).toContain('data-testid="ie-open-scores"');
    expect(resolveAnchor("rules:scores").section).toBe("scores");

    const done = freshGame();
    done.powers.GE.goals = ["NG-01"];
    const {scores, breakdown} = scoreGame(done);
    done.result = {winners: ["GE"], reason: "test", scores, breakdown};
    const markup = html(done, "0");
    expect(markup).toContain('data-testid="ie-final-score"');
    expect(markup).toContain('data-testid="ie-score-panel"');
    expect(markup).toContain('data-testid="ie-score-GE"');
  });

  test("active player sees impulse, card and MPIT controls", () => {
    const markup = html(freshGame(), "0");
    expect(markup).toContain("data-testid=\"ie-impulse-actions\"");
    expect(markup).toContain("data-testid=\"ie-mpit-controls\"");
    expect(markup).toContain("作为 CP 打出");
    expect(markup).toContain("放置大国影响力（1 CP）");
    expect(markup).toContain("data-testid=\"ie-mpit\"");
    expect(markup).not.toContain("data-testid=\"ie-pending\"");
    expect(markup).toContain("战役开始");
  });

  test("spectators and non-active seats do not receive private action controls", () => {
    const spectator = html(freshGame(), null);
    expect(spectator).toContain("观战者");
    expect(spectator).not.toContain("data-testid=\"ie-mpit-controls\"");
    expect(spectator).not.toContain("data-testid=\"ie-impulse-actions\"");

    const otherSeat = html(freshGame(), "1");
    expect(otherSeat).not.toContain("data-testid=\"ie-mpit-controls\"");
    expect(otherSeat).not.toContain("data-testid=\"ie-impulse-actions\"");
  });

  test("a mandatory benefit offers no generic refuse button", () => {
    const G = freshGame();
    G.pending = {
      id: "d-mil",
      kind: "militarism",
      power: "GE",
      prompt: "End phase 20.1",
      options: [{id: "reserve", label: "Reserve army step"}],
      createdAt: 1,
    };
    const markup = html(G, "0");
    expect(markup).toContain('data-testid="ie-pending-option-reserve"');
    // 20.1 says "gain one of the following"; the decline fallback is for idle seats.
    expect(buttonTag(markup, "ie-pending-option-decline")).toBe("");
  });

  test("the opening National Goal choice is mandatory (no generic refuse)", () => {
    const G = freshGame();
    G.pending = {
      id: "d-goal",
      kind: "startingGoal",
      power: "GE",
      prompt: "Keep one starting National Goal",
      options: [{id: "NG-01", label: "European Keys"}],
      createdAt: 1,
    };
    const markup = html(G, "0");
    expect(markup).toContain('data-testid="ie-pending-option-NG-01"');
    expect(buttonTag(markup, "ie-pending-option-decline")).toBe("");
  });

  test("the alternate-GW build point is spent, never declined", () => {
    const G = freshGame();
    G.pending = {
      id: "d-bp",
      kind: "gwBuildPoint",
      power: "GE",
      prompt: "Alternate GW setup: spend the build point",
      options: [
        {id: "stability", label: "Stability +1"},
        {id: "industry", label: "Industry +1"},
      ],
      createdAt: 1,
    };
    const markup = html(G, "0");
    expect(markup).toContain('data-testid="ie-pending-option-stability"');
    expect(markup).toContain('data-testid="ie-pending-option-industry"');
    // p. 8 step 2: every build point is spent, so no generic 拒绝 may appear.
    expect(buttonTag(markup, "ie-decline-generic")).toBe("");
    expect(markup).not.toContain(">拒绝<");
    expect(markup).toContain('data-testid="ie-decision-collapse"');
  });

  test("a printed answer replaces the generic decline (naval interception, elite, recoil)", () => {
    const interception = freshGame();
    interception.pending = {
      id: "d-int",
      kind: "navalInterception",
      power: "FR",
      prompt: "19.1: attempt interception?",
      options: [{id: "skip", label: "Do not intercept"}],
      createdAt: 1,
    };
    const intMarkup = html(interception, "2");
    expect(intMarkup).toContain('data-testid="ie-pending-option-skip"');
    expect(buttonTag(intMarkup, "ie-decline-generic")).toBe("");

    const elite = freshGame();
    elite.pending = {
      id: "d-elite",
      kind: "combatElite",
      power: "GE",
      prompt: "Commit an elite unit for its printed +1? (attacker)",
      options: [
        {id: "commit", label: "Commit the elite unit (+1)"},
        {id: "decline", label: "Do not use its bonus"},
      ],
      createdAt: 1,
    };
    const eliteMarkup = html(elite, "0");
    expect(eliteMarkup).toContain('data-testid="ie-pending-option-decline"');
    // The generic 拒绝 would commit the elite; the printed decline is the only refusal.
    expect(buttonTag(eliteMarkup, "ie-decline-generic")).toBe("");

    const recoil = freshGame();
    recoil.pending = {
      id: "d-recoil",
      kind: "hydraulicRecoil",
      power: "GE",
      prompt: "Hydraulic Recoil: inflict +1 loss to both sides?",
      options: [
        {id: "apply", label: "Inflict +1 loss to both sides"},
        {id: "decline", label: "No extra loss"},
      ],
      createdAt: 1,
    };
    const recoilMarkup = html(recoil, "0");
    expect(recoilMarkup).toContain('data-testid="ie-pending-option-apply"');
    expect(buttonTag(recoilMarkup, "ie-decline-generic")).toBe("");
  });

  test("pending decision renders options and highlights legal spaces", () => {
    const G = freshGame();
    G.pending = {
      id: "d1",
      kind: "eventTargetSpace",
      power: "GE",
      prompt: "Choose a space",
      options: [{id: "berlin", label: "Berlin"}],
      createdAt: 1,
    };
    const markup = html(G, "0");
    expect(markup).toContain("data-testid=\"ie-pending\"");
    expect(markup).toContain("data-testid=\"ie-pending-option-berlin\"");
    expect(markup).toContain("data-legal=\"berlin\"");
    expect(markup).toContain("选择一个空间");
  });

  test("limited-war panel exposes aim, ally and maneuver controls only to a belligerent", () => {
    const G = freshGame();
    G.phase = "wartime";
    G.war = {
      attacker: "GE",
      defender: "FR",
      attackerAllies: [],
      defenderAllies: [],
      attackerMinors: [],
      defenderMinors: [],
      warAim: "conquest",
      objectives: ["berlin"],
      status: "warAim",
      budgets: {GE: 5, FR: 3},
      initiative: [],
      treaties: ["territorialCession", "warReparations"],
      victor: null,
      truceTurns: 2,
      passed: [],
      startedTurn: 1,
    };
    const belligerent = html(G, "0");
    expect(belligerent).toContain("data-testid=\"ie-war\"");
    expect(belligerent).toContain("设定战争目标");
    expect(belligerent).not.toContain("召唤盟友");
    expect(belligerent).toContain("设定战争目标");
    G.war.status = "alliance";
    expect(html(G, "0")).toContain("召唤盟友");
    // 13.6: only the defender may concede before maneuver; 15.5 opens the
    // attacker's offer at a wartime impulse boundary.
    expect(buttonTag(belligerent, "ie-surrender")).toBe("");
    expect(buttonTag(html(G, "2"), "ie-surrender")).not.toBe("");
    // 16.2: the war panel shows human labels (zh_CN here), never the stored keys.
    expect(belligerent).toContain("领土割让");
    expect(belligerent).toContain("战争赔款");
    expect(belligerent).not.toContain("territorialCession");
    expect(belligerent).not.toContain("warReparations");

    const spectator = html(G, null);
    expect(spectator).toContain("data-testid=\"ie-war\"");
    expect(spectator).not.toContain("开始机动");
    expect(spectator).not.toContain("召唤盟友");
  });

  test("Great War panel shows order, budgets and draft control on the active impulse", () => {
    const G = freshGame();
    G.phase = "gwManeuver";
    G.activePower = "GE";
    G.powers.GE.gwBudget = 3;
    G.gw = greatWarState();
    const markup = html(G, "0");
    expect(markup).toContain("data-testid=\"ie-gw\"");
    expect(markup).toContain("data-testid=\"ie-gw-draft\"");
    expect(markup).toContain('data-testid="ie-gw-pass-dock"');
    expect(markup).not.toContain('data-testid="ie-gw-pass"');
    expect(markup).toContain("data-testid=\"ie-gw-winter\"");
    expect(markup).toContain("协约国:");
    expect(markup).toContain("同盟国:");
    expect(markup).not.toContain("TE:");
    expect(markup).not.toContain("TA:");

    const spectator = html(G, null);
    expect(spectator).not.toContain("data-testid=\"ie-gw-draft\"");
  });

  test("national actions lead the Actions page", () => {
    // 33.x actions need no space, so they sit on the page the seat lands on.
    const G = freshGame();
    G.activePower = "AU";
    const markup = html(G, "3");
    const actions = markup.indexOf('data-testid="ie-orders-panel-actions"');
    const space = markup.indexOf('data-testid="ie-orders-panel-space"');
    const national = markup.indexOf('data-testid="ie-national-actions"');
    expect(actions).toBeGreaterThan(-1);
    expect(national).toBeGreaterThan(actions);
    expect(national).toBeLessThan(space);
  });

  test("the strip carries no Alliance Track: the map prints it; the Great War drops the World Tension", () => {
    const G = freshGame();
    const peace = html(G, "0");
    expect(peace).toContain('data-testid="ie-track-wtt"');
    // The Alliance Track lives on the printed board only.
    expect(peace).not.toContain('data-testid="ie-track-alliance"');
    expect(peace).not.toContain('data-testid="ie-track-box-');
    expect(peace).not.toContain('ie-track-alliance');
    expect(peace).not.toContain('ie-track-box-');
    expect(peace).not.toContain('data-testid="ie-status-wtt"');
    expect(peace).toMatch(/data-testid="ie-track-turn">T\d+</);
    // The matrix and the five boxes are a page of the archive beside Orders and
    // War; the map's own tracks sheet is a phone's entry, so a desktop prints one
    // body and one copy of the 18 placement buttons.
    expect(peace).not.toContain('data-testid="ie-orders-tab-influence"');
    expect(peace).toContain('data-testid="ie-turn-tab-tracks"');
    expect(peace).toContain('data-testid="ie-turn-panel-tracks"');
    expect(peace).toContain('data-testid="ie-mpit"');
    expect(peace).toContain('data-testid="ie-tracks-box-neutral"');
    expect(peace).toContain('data-testid="ie-dash-mpit-GE"');
    expect(peace).not.toContain('data-testid="ie-tracks-panel-wrap"');
    expect(peace.match(/data-testid="ie-tracks"/g) ?? []).toHaveLength(1);

    // The outbreak pins WTT at 5, resolves the Alliance Track into `G.gw` and stops
    // the clock, so the MPIT has nothing left to place (27.5).
    G.phase = "gwManeuver";
    G.wtt = 5;
    G.gw = greatWarState();
    const gw = html(G, "0");
    expect(gw).toMatch(/data-testid="ie-track-turn">GW 2</);
    expect(gw).not.toContain('data-testid="ie-command-turn"');
    expect(gw).not.toContain('data-testid="ie-track-wtt"');
    expect(gw).not.toContain('data-testid="ie-track-alliance"');
    expect(gw).not.toContain('data-testid="ie-track-box-');
    expect(gw).not.toContain('data-testid="ie-orders-tab-influence"');
    expect(gw).not.toContain('data-testid="ie-orders-panel-influence"');
    // The page stays mounted (hidden) and switches to the rosters; the matrix is
    // read-only, so no placement button is printed.
    expect(gw).toContain('data-testid="ie-tracks-rosters"');
    expect(gw).not.toContain('data-testid="ie-tracks-box-neutral"');
    expect(gw).not.toContain('data-testid="ie-mpit-place-');
    expect(gw).toContain('data-testid="ie-mpit-locked"');
    expect(gw).not.toContain('data-testid="ie-dash-mpit-');
  });

  test("the Great War drops the hand count and the CP chain", () => {
    // 25.1 discards every action card at the outbreak; 12.14's chain is action-phase only.
    const G = freshGame();
    const [first, second] = CARDS.actions;
    G.powers.GE.hand = [first.id];
    G.powers.GE.cpChain = [second.id];

    const peace = html(G, "0");
    // The desktop hand strip prints neither the hand count nor a CP chain chip;
    // the dashboard's hand metric and the player mat still report both in peace.
    expect(peace).not.toContain('data-testid="ie-hand-count"');
    expect(peace).not.toContain('data-testid="ie-cp-chain"');
    expect(peace).toContain('data-testid="ie-dash-hand-');
    expect(peace).toContain('data-testid="ie-mat-cp-chain"');
    expect(peace).toContain('class="ie-mat-chain-card"');

    G.phase = "gwManeuver";
    G.gw = greatWarState();
    const gw = html(G, "0");
    expect(gw).not.toContain('data-testid="ie-dash-hand-');
    expect(gw).not.toContain('data-testid="ie-mat-cp-chain"');
    expect(gw).not.toContain('class="ie-mat-chain-card"');
  });

  test("the Great War panel shows off-map control markers such as Fiji", () => {
    const G = freshGame();
    G.scenario = "gwTutorial";
    G.phase = "gwManeuver";
    G.persistent["offMapControl:fiji"] = "UK";
    G.gw = greatWarState();
    const markup = html(G, "0");
    expect(markup).toContain('data-testid="ie-gw-offmap-marker-fiji"');
    expect(markup).toContain('data-power="UK"');
    expect(markup).toContain("斐济");
  });

  test("Great War panel shows US/Italian stability and a surrender", () => {
    const G = freshGame();
    G.phase = "gwManeuver";
    G.gw = greatWarState();
    expect(html(G, "0")).not.toContain("data-testid=\"ie-gw-majors\"");

    G.gw.usIn = true;
    G.gw.usStability = 2;
    G.gw.usBudget = 4;
    G.gw.italySurrendered = true;
    const markup = html(G, "0");
    expect(markup).toContain("data-testid=\"ie-gw-majors\"");
    expect(markup).toContain("data-testid=\"ie-gw-major-US\" data-surrendered=\"false\"");
    expect(markup).toContain("2/3");
    expect(markup).toContain("data-testid=\"ie-gw-major-IT\" data-surrendered=\"true\"");
  });

  test("25.3: the Great War panel shows a unified Italy still outside the war", () => {
    const G = freshGame();
    G.phase = "gwManeuver";
    G.gw = greatWarState();
    expect(html(G, "0")).not.toContain("data-testid=\"ie-gw-italy-track\"");

    G.persistent.italyUnified = true;
    G.gw.italyAlliance = "teAligned";
    const aligned = html(G, "0");
    expect(aligned).toContain("data-testid=\"ie-gw-italy-track\" data-box=\"teAligned\"");
    expect(aligned).toContain("4–6");

    G.gw.italyAlliance = "taCommitted";
    expect(html(G, "0")).toContain("data-box=\"taCommitted\"");

    G.gw.italyIn = true;
    const joined = html(G, "0");
    expect(joined).not.toContain("data-testid=\"ie-gw-italy-track\"");
    expect(joined).toContain("data-testid=\"ie-gw-major-IT\"");
  });

  test("Great War panel shows an in-front combat card face down and another face up", () => {    const G = freshGame();
    G.phase = "gwManeuver";
    G.gw = greatWarState([
      {holder: "GE", cardId: "IE-GW-03", faceup: false},
      {holder: "FR", cardId: "IE-GW-04", faceup: true},
    ]);

    const markup = html(G, "0");
    expect(markup).toContain("data-testid=\"ie-gw-combat-cards-in-front\"");

    const facedown = divTag(markup, "ie-gw-in-front-IE-GW-03");
    expect(facedown).toContain("data-holder=\"GE\"");
    expect(facedown).toContain("data-faceup=\"false\"");
    expect(facedown).toContain("技术恐怖");
    expect(facedown).toContain("暗置");

    const faceup = divTag(markup, "ie-gw-in-front-IE-GW-04");
    expect(faceup).toContain("data-holder=\"FR\"");
    expect(faceup).toContain("data-faceup=\"true\"");
    expect(faceup).toContain("现代战争黎明");
    expect(faceup).toContain("明置");
  });

  test("Great War panel shows both in-front combat cards held by one power", () => {
    const G = freshGame();
    G.phase = "gwManeuver";
    // The legacy partial map is not the source of truth: both cards may share a power.
    G.flags.gwFaceupCombat = "GE:IE-GW-03";
    G.gw = greatWarState([
      {holder: "FR", cardId: "IE-GW-03", faceup: false},
      {holder: "FR", cardId: "IE-GW-04", faceup: true},
    ]);

    const markup = html(G, "0");
    const cards = [...markup.matchAll(/data-testid="ie-gw-in-front-(IE-GW-\d+)"/g)].map((match) => match[1]);
    expect(cards).toEqual(["IE-GW-03", "IE-GW-04"]);

    const first = divTag(markup, "ie-gw-in-front-IE-GW-03");
    expect(first).toContain("data-holder=\"FR\"");
    expect(first).toContain("data-faceup=\"false\"");
    expect(first).toContain("法国");
    expect(first).toContain("技术恐怖");

    const second = divTag(markup, "ie-gw-in-front-IE-GW-04");
    expect(second).toContain("data-holder=\"FR\"");
    expect(second).toContain("data-faceup=\"true\"");
    expect(second).toContain("法国");
    expect(second).toContain("现代战争黎明");
  });

  test("CP chain control is enabled only for a fresh impulse with chained cards", () => {
    const G = freshGame();
    const [first, second] = CARDS.actions;
    G.powers.GE.cpChain = [first.id, second.id];
    G.cpRemaining = 0;
    // 12.14: the operation lives on each hand card, so the ready control is the
    // one on a fundable (non-mandatory, non-home) hand card, not a tray-bar button.
    const funder = G.powers.GE.hand.find((id) => {
      const card = CARD_BY_ID[id];
      return card.kind !== "home" && card.type !== "mandatory" && card.type !== "mandatoryResponse";
    });
    expect(funder).toBeDefined();

    const ready = html(G, "0");
    const readyButton = buttonTag(ready, `ie-use-cp-chain-${funder}`);
    expect(readyButton).toContain("使用 CP 链");
    expect(readyButton).not.toContain("disabled");
    // The desktop hand strip no longer prints the CP chain summary chip or a
    // second chain bar; the fan shows the cards and their controls alone.
    expect(ready).not.toContain('data-testid="ie-cp-chain"');
    expect(ready).not.toContain('data-testid="ie-cp-chain-total"');
    expect(ready).toContain(first.titleZh);

    // A half-spent impulse cannot start a chain-funded action, so the funding
    // control is not drawn at all (a greyed twin is a button nobody can press).
    G.cpRemaining = 2;
    const halfSpent = html(G, "0");
    expect(buttonTag(halfSpent, `ie-use-cp-chain-${funder}`)).toBe("");

    // Once used, the chain stays shut for the phase; faceup cards stay visible.
    G.cpRemaining = 0;
    G.powers.GE.flags.cpChainSpent = true;
    const used = html(G, "0");
    expect(buttonTag(used, `ie-use-cp-chain-${funder}`)).toBe("");
    expect(used).toContain(first.titleZh);

    // A full chain takes no third card, so no add control is drawn.
    expect(ready).not.toMatch(/data-testid="ie-cp-chain-add-[^"]*"/);

    G.powers.GE.flags.cpChainSpent = false;
    // Another seat's view draws its own cards: the GE funder's control is not
    // there, and no chain-fund control appears on the UK rows either — outside
    // the active seat's impulse the operation is hidden, not greyed out.
    const inactive = html(G, "1");
    expect(inactive).not.toContain('data-testid="ie-cp-chain"');
    expect(buttonTag(inactive, `ie-use-cp-chain-${funder}`)).toBe("");
    expect(inactive).not.toMatch(/data-testid="ie-use-cp-chain-[^"]*"/);
  });

  test("engine-supplied pending option text renders in Chinese, with no decorated id", () => {
    const G = freshGame();
    G.pending = {
      id: "d-treaty",
      kind: "treatyOption",
      power: "GE",
      prompt: "Choose a treaty option",
      options: [{
        id: "territorialCession@UK#AU",
        label: "Territorial Cession (Germany) — Austria-Hungary",
        labelZh: "领土割让（德国）— 奥匈帝国",
      }],
      createdAt: 1,
    };

    const markup = html(G, "0");
    const option = buttonTag(markup, "ie-pending-option-territorialCession@UK#AU");
    const label = option.slice(option.indexOf(">") + 1, option.lastIndexOf("<"));
    expect(label.split("<")[0]).toBe("领土割让（德国）— 奥匈帝国");
    expect(label).toContain("此操作不可撤销。");
    expect(label).not.toContain("territorialCession");
    expect(label).not.toContain("Territorial Cession");
  });

  test("the live righteous-defense liberation choice renders its nationality in the treaty panel", () => {
    const G = freshGame();
    G.phase = "wartime";
    G.activePower = "FR";
    G.war = createWarState(G, "AU", "FR", "conquest", ["provence"], 2);
    G.war.status = "victory";
    G.war.victor = "defender";
    G.spaces.bohemia.occupiedBy = "FR";
    expect(resolveWar(G, {...testCtx, playerID: "2"})).toBeUndefined();
    // The major-victory stability loss opens AU's 33.4 Unstable Situation first.
    expect(resolvePending(G, {...testCtx, playerID: "3"}, "marker")).toBeUndefined();
    const markup = html(G, "2");
    const button = buttonTag(markup, "ie-pending-option-righteousDefense:liberate:bohemia:Czechs");
    expect(button).toContain("正义防御：解放波希米亚的捷克民族");
    expect(button).not.toContain("disabled");
  });

  test("the live bonus-impulse chooser renders bilingual player and skip buttons for the deciding seat", () => {
    const G = freshGame();
    G.gw = greatWarState();
    G.gw.te = ["UK", "FR"];
    G.gw.ta = ["GE", "AU", "RU"];
    G.gw.belligerents = ["GE", "UK", "FR", "AU", "RU"];
    G.gw.order = ["GE", "UK", "AU", "FR", "RU", "bonus"];
    G.gw.bonusImpulseSide = "te";
    // 25.7.1: the chooser only opens for allies that still have a GW budget;
    // the live flow grants this in beginGwTurn, which the fixture skips.
    for (const power of ["UK", "FR"] as const) G.powers[power].gwBudget = 2;
    G.phase = "gwManeuver";
    G.activePower = "RU";
    G.turnIndex = 4;
    expect(advanceGwImpulse(G, testCtx)).toMatchObject({kind: "choice"});
    const markup = html(G, "1");
    expect(markup).toContain("奖励行动轮：选择一位联盟成员行动，或跳过");
    expect(buttonTag(markup, "ie-pending-option-FR")).toContain("由法国行动");
    expect(buttonTag(markup, "ie-pending-option-skip")).toContain("跳过本次奖励行动轮");
    expect(buttonTag(html(G, "4"), "ie-pending-option-FR")).toBe("");
  });

  test("the surrender control opens the defending seat's accept/refuse choices", () => {
    const G = freshGame();
    G.phase = "wartime";
    G.war = createWarState(G, "GE", "FR", "conquest", ["alsace-lorraine"], 2);
    G.war.status = "maneuver";
    expect(buttonTag(html(G, "0"), "ie-surrender")).not.toBe("");
    expect(surrender(G, {...testCtx, playerID: "0"})).toBeUndefined();
    const defender = html(G, "2");
    expect(buttonTag(defender, "ie-pending-option-accept")).toContain("接受投降（重大胜利）");
    expect(buttonTag(defender, "ie-pending-option-refuse")).toContain("拒绝投降，继续战争");
    expect(defender).toContain("接受进攻方投降，还是继续战争？");
    expect(buttonTag(html(G, "0"), "ie-pending-option-accept")).toBe("");
    expect(buttonTag(defender, "ie-surrender")).toBe("");
  });

  test("a desktop map-space decision answers inline with the map clickable, not under a modal backdrop", () => {
    const G = freshGame();
    G.pending = {
      id: "d-space-inline",
      kind: "eventTargetSpace",
      power: "GE",
      prompt: "Choose a space",
      options: [{id: "berlin", label: "Berlin"}, {id: "paris", label: "Paris"}],
      createdAt: 1,
    };
    const markup = html(G, "0");
    // Every option is a map space: the backdrop would cover the highlighted spaces.
    expect(markup).not.toContain("data-testid=\"ie-decision-modal\"");
    expect(markup).not.toContain("data-testid=\"ie-decision-modal-backdrop\"");
    expect(markup).toContain("data-testid=\"ie-pending-option-berlin\"");
    expect(markup).toContain("点击地图上的高亮空间作答");
    // Still owed (the inline Orders body holds it and the rail's tab is the decision tab).
    expect(markup).toContain("data-testid=\"ie-turn-panel-action\"");
  });

  test("a non-space (or mixed) decision still raises the non-dismissible decision modal", () => {
    const G = freshGame();
    G.pending = {
      id: "d-dock",
      kind: "eventTargetSpace",
      power: "GE",
      prompt: "Choose a space or option",
      options: [{id: "berlin", label: "Berlin"}, {id: "skip", label: "Skip"}],
      createdAt: 1,
    };
    const markup = html(G, "0");
    const modal = markup.indexOf("data-testid=\"ie-decision-modal\"");
    expect(modal).toBeGreaterThan(-1);
    expect(markup).toContain("data-testid=\"ie-decision-modal-backdrop\"");
    expect(markup.indexOf("data-testid=\"ie-pending-option-berlin\"")).toBeGreaterThan(modal);
    // It cannot be dismissed: the step cannot continue without an answer.
    expect(markup).toContain('data-dismissible="false"');
    expect(markup).not.toContain("data-testid=\"ie-choice-close\"");
    expect(markup).not.toContain("data-testid=\"ie-dock-toggle\"");
    expect(markup).toContain("data-testid=\"ie-turn-panel-action\"");
  });

  test("a phone map-space decision still raises the bottom-sheet modal", () => {
    const prevWindow = (globalThis as {window?: unknown}).window;
    (globalThis as {window?: unknown}).window = {
      matchMedia: () => ({matches: true, addEventListener: () => {}, removeEventListener: () => {}}),
    };
    try {
      const G = freshGame();
      G.pending = {
        id: "d-phone-space",
        kind: "eventTargetSpace",
        power: "GE",
        prompt: "Choose a space",
        options: [{id: "berlin", label: "Berlin"}],
        createdAt: 1,
      };
      const markup = html(G, "0");
      expect(markup).toContain("data-testid=\"ie-decision-modal\"");
    } finally {
      if (prevWindow === undefined) delete (globalThis as {window?: unknown}).window;
      else (globalThis as {window?: unknown}).window = prevWindow;
    }
  });

  test("the desktop hotseat track strip renders a compact seat bar with its own test ids", () => {
    const onSwitchSeat = jest.fn();
    const G = freshGame();
    const markup = renderToStaticMarkup(
      React.createElement(SeatUiContext.Provider, {value: {currentSeat: "GE", onSwitchSeat}},
        React.createElement(Board, {G, ctx: testCtx, moves: {}, playerID: "0", hotseat: true})),
    );
    expect(markup).toContain('data-testid="ie-seat-strip-top"');
    expect(markup).toContain('data-testid="ie-seat-top-GE"');
    expect(markup).toContain('aria-pressed="true"');
    expect(markup).toContain('data-testid="ie-seat-top-UK"');
    expect(markup).toContain('data-testid="ie-seat-cycle-top"');
  });

  test("an online or solo board (no seat switcher) renders no top-bar seat bar", () => {
    expect(html(freshGame(), "0")).not.toContain('data-testid="ie-seat-strip-top"');
  });

  test("another seat's decision stays a read-only panel, not a dialog", () => {
    const G = freshGame();
    G.pending = {
      id: "d-other",
      kind: "eventTargetSpace",
      power: "FR",
      prompt: "Choose a space",
      options: [{id: "berlin", label: "Berlin"}],
      createdAt: 1,
    };
    // GE is active and the decision is FR's: a dialog would cover a board GE cannot answer.
    const markup = html(G, "0");
    expect(markup).not.toContain("data-testid=\"ie-decision-modal\"");
    expect(markup).toContain("data-testid=\"ie-pending\"");
    expect(markup).toContain("等待");
    // The reader is told who is deciding; an online table cannot switch seats.
    expect(markup).toContain("法国决策中");
    expect(markup).not.toContain('data-testid="ie-seat-alert"');
    expect(markup).toContain('data-testid="ie-next-bar" data-status="waiting" data-actor="FR"');
    expect(markup).toContain('role="status" aria-live="polite" aria-atomic="true"');
    expect(markup).not.toContain('data-testid="ie-next-shortcut"');
  });

  test("the dock is the control bar for the active seat and is absent for a spectator", () => {
    // Phase buttons live in the dock; a spectator has nothing to press.
    const active = html(freshGame(), "0");
    expect(active).toContain("data-testid=\"ie-dock\"");
    expect(active).toContain("data-testid=\"ie-phase-actions\"");

    // A spectator keeps the panel (orders explain, the log works) but no private control.
    const spectator = html(freshGame(), null);
    expect(spectator).toContain("data-testid=\"ie-dock\"");
    expect(spectator).toContain("data-testid=\"ie-turn-panel-log\"");
    expect(spectator).not.toContain("data-testid=\"ie-mpit-controls\"");
  });

  test("a hotseat hand starts folded in the bottom bar until its owner reveals it", () => {
    const markup = renderToStaticMarkup(React.createElement(Board, {
      hotseat: true,
      G: freshGame(),
      ctx: testCtx,
      moves: {},
      playerID: "0",
    }));
    // The desktop hand floats over the map, not an archive page: folded by
    // default it is a small stack of card backs, and its toggle opens it.
    expect(markup).toContain('data-testid="ie-hand-bar"');
    expect(markup).toMatch(/data-testid="ie-hand-bar"[^>]*data-open="false"/);
    expect(markup).toContain('class="ie-hand-toggle ie-hand-stack"');
    expect(markup).toContain('class="ie-hand-stack-backs"');
    expect(markup).toContain('data-testid="ie-hand-stack-count"');
    expect(markup).toContain('data-testid="ie-tray-toggle"');
    expect(markup).toContain('data-testid="ie-hand-tray"');
    // No tray header anywhere: the strip draws the cards alone.
    expect(markup).not.toContain('class="ie-tray-head"');
    expect(markup).not.toContain('data-testid="ie-turn-tab-hand"');
    expect(markup).not.toContain("ie-turn-panel-hand");
    // The archive rests as a book spine so the map opens at full width; the
    // spine carries the seat's figures and reopens the last page.
    expect(markup).toContain('data-orders-open="false"');
    expect(markup).toContain('data-testid="ie-archive-spine"');
  });

  test("a spectator has the seats in the menu and no hand bar", () => {
    const spectator = html(freshGame(), null);
    expect(spectator).not.toContain('data-testid="ie-turn-tab-hand"');
    expect(spectator).not.toContain('data-testid="ie-hand-tray"');
    expect(spectator).not.toContain('data-testid="ie-hand-bar"');
    // The seat strip lives in the ☰ menu now, on both shells.
    expect(spectator).toContain('data-testid="ie-menu-seats"');
    expect(spectator).toContain('data-testid="ie-seat-strip"');
    expect(spectator).not.toContain('data-testid="ie-nav-mat"');
    expect(spectator).toContain('data-testid="ie-orders-tab-actions"');
    expect(spectator).toContain('data-testid="ie-private-info"');
  });

  test("the rail is five pages and Orders keeps one tab row at its own head", () => {
    const markup = html(freshGame(), "0");
    const rail = markup.match(/<nav class="ie-desktop-nav"[^]*?<\/nav>/)?.[0] ?? "";
    for (const id of ["action", "war", "tracks", "powers", "log"]) {
      expect(rail).toContain(`data-testid="ie-turn-tab-${id}"`);
    }
    // The rail no longer carries Orders' pages; the page head carries them once.
    expect(rail).not.toContain("ie-orders-tab-");
    expect((markup.match(/data-testid="ie-orders-nav"/g) ?? []).length).toBe(1);
    expect((markup.match(/data-testid="ie-orders-tab-actions"/g) ?? []).length).toBe(1);
    // The closed archive is the spine, with the seat's figures still readable.
    expect(markup).toContain('data-testid="ie-archive-spine"');
    expect(markup).toContain('data-testid="ie-archive-spine-stats"');
  });

  test("a seat gets the floating hand, never an archive Hand page", () => {
    const markup = html(freshGame(), "0");
    expect(markup).toContain('data-testid="ie-hand-bar"');
    expect(markup).not.toContain('data-testid="ie-turn-tab-hand"');
    // The hand floats inside the map stage, so no board row (the grid's third
    // row) and no seat strip row survives it.
    expect(markup.indexOf('data-testid="ie-map-stage"')).toBeLessThan(markup.indexOf('data-testid="ie-hand-bar"'));
    expect(markup).toContain('data-testid="ie-menu-seats"');
    expect(markup.indexOf('data-testid="ie-menu"')).toBeLessThan(markup.indexOf('data-testid="ie-seat-strip"'));
  });

  test("the six powers are a rail page, and a seat keeps its own panel tool", () => {
    const seat = html(freshGame(), "0");
    // The rail's Powers entry controls the player panel's powers body directly.
    const powers = buttonTag(seat, "ie-turn-tab-powers");
    expect(powers).toContain("势力");
    expect(powers).toContain('aria-controls="ie-player-panel"');
    // The helper opens the panel on the mat body, so the tool is the one in front.
    expect(powers).toContain('aria-expanded="false"');
    expect(seat).toContain('data-testid="ie-player-panel"');
    expect(seat).toContain('data-player-panel="true"');
    // The bottom tool is now the seat's own display only.
    const panel = buttonTag(seat, "ie-nav-panel");
    expect(panel).toContain("我的面板");
    expect(panel).toContain('aria-expanded="true"');
    expect(panel).toContain('aria-controls="ie-player-panel"');
    // A spectator has no display of their own: no tool, and the rail entry
    // falls back to the public overview it already shows.
    const spectator = html(freshGame(), null);
    expect(buttonTag(spectator, "ie-turn-tab-powers")).toContain("势力");
    expect(spectator).not.toContain('data-testid="ie-nav-panel"');
    expect(spectator).toContain('data-tab="powers"');
    expect(spectator).not.toContain('data-testid="ie-player-mat"');
    expect(spectator).toContain("观战：仅显示六国公开总览。");
  });

  test("the panel starts closed on a live board, so the map keeps the table", () => {
    const markup = renderToStaticMarkup(React.createElement(Board, {
      G: freshGame(),
      ctx: testCtx,
      moves: {},
      playerID: "0",
    }));
    expect(buttonTag(markup, "ie-turn-tab-powers")).toContain('aria-expanded="false"');
    expect(buttonTag(markup, "ie-nav-panel")).toContain('aria-expanded="false"');
    // The panel stays mounted (hidden) so its bodies keep their scroll; the
    // table's grid only gives it a column while it is open.
    expect(markup).toMatch(/data-testid="ie-player-panel"[^>]*hidden/);
    expect(markup).toContain('data-open="false"');
    expect(markup).toContain('data-player-panel="false"');
  });

  test("the reference drawer no longer carries the mat or the six powers", () => {
    const markup = html(freshGame(), "0");
    // The reference drawer's own tabs stay; the two player-panel pages are gone.
    expect(markup).toContain('data-testid="ie-ref-tab-sequence"');
    expect(markup).not.toContain('data-testid="ie-ref-tab-mat"');
    expect(markup).not.toContain('data-testid="ie-ref-tab-dashboard"');
    // The old floating "Mat" tool is replaced by the panel button.
    expect(markup).not.toContain("国家面板");
  });

  test("the phase buttons render in the dock bar, not the hand panel header", () => {
    const G = freshGame();
    G.phase = "action";
    G.activePower = "GE";
    G.cpRemaining = 0;
    const markup = html(G, "0");
    const dock = markup.indexOf("data-testid=\"ie-dock\"");
    const layout = markup.indexOf("class=\"ie-table\"");
    expect(dock).toBeGreaterThan(-1);
    // The phase buttons sit once, next to the CP readout, so no test id renders twice.
    const first = markup.indexOf("data-testid=\"ie-impulse-actions\"");
    expect(first).toBeGreaterThan(layout);
    expect(markup.indexOf("data-testid=\"ie-impulse-actions\"", first + 1)).toBe(-1);
    // 12.0 has one exit: a single button whose label follows the impulse state.
    expect(buttonTag(markup, "ie-pass")).toContain("停牌");
    expect(markup).not.toContain("ie-end-impulse");
    expect(markup).not.toContain("ie-hand-panel-actions");
  });

  test("the Orders action-cost link reaches the reference drawer", () => {
    // `onOpenReference` used to be added to the model only after the slices were
    // built, so the Orders/War slices received undefined and every rule link in
    // the drawer rendered disabled ("此处无法打开参考面板").
    const markup = html(freshGame(), "0");
    const link = buttonTag(markup, "ie-rule-ref-action-costs");
    expect(link).not.toBe("");
    expect(link).not.toMatch(/\bdisabled\b/);
    expect(link).not.toContain("此处无法打开参考面板");
  });

  test("the single exit is relabelled once the seat has acted", () => {
    const G = freshGame();
    G.phase = "action";
    G.activePower = "GE";
    G.cpRemaining = 0;
    expect(buttonTag(html(G, "0"), "ie-pass")).toContain("停牌");

    G.cpRemaining = 1;
    G.powers.GE.flags.actionCpSpentThisImpulse = true;
    const used = buttonTag(html(G, "0"), "ie-pass");
    expect(used).toContain("结束行动轮");
    expect(used).not.toContain("disabled");
  });

  test("the dock names a printed free-CP grant the wallet readout cannot show", () => {
    // Report follow-up: after Sun Never Sets the UK still has its 2 event CP to spend.
    const G = freshGame();
    G.activePower = "UK";
    G.cpRemaining = 0;
    G.powers.UK.flags.actionCpSpentThisImpulse = true;
    G.powers.UK.flags.freeOperationCp = 2;
    const seat = String(POWERS.indexOf("UK"));
    expect(html(G, seat)).toContain("0 CP + 2 事件 CP");
    delete G.powers.UK.flags.freeOperationCp;
    expect(html(G, seat)).toContain("本次行动已完成");
  });

  test("a collapsed DecisionDock keeps the summary and phase buttons but hides the body", () => {
    const summary = "你的行动轮 · 剩余 3 CP";
    const open = renderToStaticMarkup(React.createElement(DecisionDock, {
      summary,
      collapsed: false,
      onToggleCollapsed: () => undefined,
      locale: "zh_CN" as const,
      actions: React.createElement(PhaseActions, {
        title: "行动",
        locale: "zh_CN" as const,
        actions: [{key: "pass", label: "停牌", testId: "ie-pass", onClick: () => undefined}],
      }),
      children: React.createElement("div", {"data-testid": "ie-dock-child"}, "body"),
    }));
    expect(open).toContain("data-testid=\"ie-dock-child\"");

    const collapsed = renderToStaticMarkup(React.createElement(DecisionDock, {
      summary,
      collapsed: true,
      onToggleCollapsed: () => undefined,
      locale: "zh_CN" as const,
      actions: React.createElement(PhaseActions, {
        title: "行动",
        locale: "zh_CN" as const,
        actions: [{key: "pass", label: "停牌", testId: "ie-pass", onClick: () => undefined}],
      }),
      children: React.createElement("div", {"data-testid": "ie-dock-child"}, "body"),
    }));
    expect(collapsed).toContain("data-testid=\"ie-dock-summary\"");
    expect(collapsed).toContain(summary);
    expect(collapsed).toContain("aria-expanded=\"false\"");
    expect(collapsed).toContain("展开");
    expect(collapsed).toContain("data-testid=\"ie-pass\"");
    expect(collapsed).not.toContain("data-testid=\"ie-dock-child\"");
  });

  test("a pending decision highlights the deciding seat's rail entry and keeps its options", () => {
    const G = freshGame();
    G.pending = {
      id: "d-expanded",
      kind: "eventTargetSpace",
      power: "GE",
      prompt: "Choose a space",
      options: [{id: "berlin", label: "Berlin"}],
      createdAt: 1,
    };
    const markup = renderToStaticMarkup(<Board G={G} ctx={testCtx} moves={{}} playerID="0"/>);
    expect(markup).toContain("data-testid=\"ie-dock\"");
    expect(markup).toContain("data-testid=\"ie-pending-option-berlin\"");
    const decision = buttonTag(markup, "ie-turn-tab-action");
    expect(decision).toContain('aria-controls="ie-turn-panel-action"');
    expect(decision).toContain('class="ie-nav-alert"');
    expect(decision).toContain('data-group="decision"');
    // A desktop map-space pick answers inline in Orders (no modal over the map),
    // so its options sit in the Orders body rather than a dialog.
    expect(markup).not.toContain('data-testid="ie-decision-modal"');
    expect(markup.indexOf('data-testid="ie-pending-option-berlin"')).toBeGreaterThan(markup.indexOf('data-testid="ie-turn-panel-action"'));
    const waiting = buttonTag(html(G, "1"), "ie-turn-tab-action");
    expect(waiting).toContain('data-group="decision"');
    expect(waiting).not.toContain('class="ie-nav-alert"');
  });

  test("the target instruction strip renders the prompt and a cancel button", () => {
    const stripe = renderToStaticMarkup(React.createElement(TargetDock, {
      title: "选择战斗目标",
      body: "从柏林出击：在地图上点击高亮的相邻空间。",
      cancelLabel: "取消",
      onCancel: () => undefined,
    }));
    expect(stripe).toContain("data-testid=\"ie-dock-target\"");
    expect(stripe).toContain("选择战斗目标");
    expect(stripe).toContain("从柏林出击");
    expect(buttonTag(stripe, "ie-dock-target-cancel")).toContain("取消");
  });

  test("the home-card choice waits until the whole table has finished negotiating", () => {
    const G = freshGame();
    G.phase = "diplomacy";
    G.activePower = "GE";
    // 9.1: the home card must wait until every seat has ended its negotiation.
    for (const power of POWERS) G.powers[power].flags.negotiationDone = false;
    const markup = html(G, "0");
    expect(markup).not.toContain("data-testid=\"ie-choice-modal\"");
    expect(markup).not.toContain("data-testid=\"ie-open-home-card\"");
    expect(markup).not.toContain("data-testid=\"ie-deals-home-step\"");
    // The seat's own next step is to end its negotiation; the dock says the
    // step is running, while the desktop hand strip no longer carries the
    // guidance sentence.
    expect(markup).toContain("data-testid=\"ie-finish-negotiation\"");
    expect(markup).toContain("6 个国家正在谈判");
    expect(markup).not.toContain("data-testid=\"ie-hand-choices-hint\"");
    expect(markup).not.toContain("先结束谈判");
    expect(markup).toContain("data-testid=\"ie-deals-negotiation-step\"");
    expect(markup.match(/data-testid="ie-home-card-choice"/g)).toBeNull();
  });

  test("once every seat has finished negotiating, the table closes and the dock opens the home-card step", () => {
    const G = freshGame();
    G.phase = "diplomacy";
    G.activePower = "GE";
    for (const power of POWERS) G.powers[power].flags.negotiationDone = true;
    const markup = html(G, "0");
    expect(markup).not.toContain("data-testid=\"ie-choice-modal\"");
    expect(markup).toContain("请选择本回合本国牌");
    expect(markup).toContain("data-testid=\"ie-open-home-card\"");
    // 9.1: the negotiation page goes with the closed table, so the dock button is its
    // only successor and nothing on a deals page can duplicate it.
    expect(markup).not.toContain("data-testid=\"ie-orders-tab-deals\"");
    expect(markup).not.toContain("data-testid=\"ie-deals\"");
    expect(markup).not.toContain("data-testid=\"ie-deals-home-step\"");
    expect(markup).not.toContain("data-testid=\"ie-open-home-card-from-deals\"");
    expect(markup).not.toContain("data-testid=\"ie-finish-negotiation\"");
  });

  test("the home-card dialog is a blocker: it stays until a card is chosen", () => {
    // 9.1 closes the negotiation table before this step, so the pick is the only
    // thing left to do and may not be put off.
    const html = renderToStaticMarkup(
      React.createElement(CardChoiceModal, {
        open: true,
        dismissible: false,
        locale: "zh_CN" as const,
        title: "选择本土牌",
        requiredLabel: "必须选择本国牌才能继续。",
        onClose: () => undefined,
        children: React.createElement("p", {"data-testid": "choice-body"}, "cards"),
      }),
    );
    expect(html).toContain('data-dismissible="false"');
    expect(html).not.toContain('data-testid="ie-choice-close"');
    expect(html).not.toContain('data-testid="ie-choice-continue"');
    expect(html).toContain("必须选择本国牌才能继续。");
  });

  test("a home-card choice renders the printed face, not just its title", () => {
    const G = freshGame();
    G.phase = "diplomacy";
    G.activePower = "GE";
    const home = G.powers.GE.homeCards[0];
    const markup = renderToStaticMarkup(React.createElement(HandChoices, {
      viewer: "GE",
      me: G.powers.GE,
      locale: "zh_CN",
      t: ieT(),
      phase: "diplomacy",
      canPhaseAct: true,
      hand: G.powers.GE.hand,
      ngChoices: [],
      doAction: (fn: () => void) => fn(),
      moves: {},
    }));
    expect(markup).toContain(`data-card-id="${home}"`);
    const face = markup.match(new RegExp(`<article[^>]*data-testid="ie-home-card-${home}"[\\s\\S]*?</article>`))?.[0] ?? "";
    expect(face).toContain("<svg");
    expect(face).toContain(CARD_BY_ID[home].titleZh);
    expect(face).toContain(`data-testid="ie-choose-home-${home}"`);
  });

  test("the end-phase National Goal pick shows each candidate's face", () => {
    const G = freshGame();
    G.phase = "end";
    const drawn = G.powers.GE.goalDeck.slice(0, 3);
    G.powers.GE.flags.ngChoices = drawn.join(",");
    const markup = html(G, "0");
    for (const id of drawn) {
      expect(markup).toContain(`data-testid="ie-ng-card-${id}"`);
      expect(markup).toContain(`data-testid="ie-choose-goal-${id}"`);
    }
    const first = markup.match(new RegExp(`<article[^>]*data-testid="ie-ng-card-${drawn[0]}"[\\s\\S]*?</article>`))?.[0] ?? "";
    expect(first).toContain("<svg");
  });

  test("the stability discard shows a random-draw control, not a card pick", () => {
    const G = freshGame();
    G.phase = "prep";
    G.activePower = "GE";
    G.powers.GE.flags.prepStability = false;
    const markup = html(G, "0");
    // The card is drawn at random, so the dock must never offer a per-card pick.
    expect(markup).toContain(`data-testid="ie-discard-random"`);
    expect(markup).not.toMatch(/data-testid="ie-discard-card-/);
    expect(markup).not.toMatch(/data-testid="ie-discard-IE-/);
  });

  test("a pending decision that names a card renders its face with the option button", () => {
    const G = freshGame();
    const card = CARDS.actions.find((entry) => entry.kind === "action" && entry.type !== "combat")!;
    G.pending = {
      id: "d-card",
      kind: "combatDiscard",
      power: "GE",
      prompt: "At Any Cost: discard a card to play it from the discard pile",
      options: [{id: card.id, label: card.title, data: {card: card.id}}],
      createdAt: 1,
    };
    const markup = html(G, "0");
    expect(markup).toContain("data-testid=\"ie-pending-cards\"");
    expect(markup).toContain(`data-testid="ie-pending-card-${card.id}"`);
    expect(markup).toContain(`data-testid="ie-pending-option-${card.id}"`);
    const face = markup.match(new RegExp(`<article[^>]*data-testid="ie-pending-card-${card.id}"[\\s\\S]*?</article>`))?.[0] ?? "";
    expect(face).toContain("<svg");
    expect(face).toContain(card.titleZh);
  });

  test("a goal option in a pending decision renders the Goal face", () => {
    const G = freshGame();
    const goal = G.powers.GE.goalDeck[0];
    G.pending = {
      id: "d-goal",
      kind: "goalChoice",
      power: "GE",
      prompt: "Draw three National Goals and keep one",
      options: [{id: goal, label: "Goal"}],
      createdAt: 1,
    };
    const markup = html(G, "0");
    expect(markup).toContain(`data-testid="ie-pending-card-${goal}"`);
    const face = markup.match(new RegExp(`<article[^>]*data-testid="ie-pending-card-${goal}"[\\s\\S]*?</article>`))?.[0] ?? "";
    expect(face).toContain("<svg");
  });

  test("the National Goal pick carries live standing for candidates and held Goals", () => {
    const G = freshGame();
    G.phase = "end";
    for (const [power, stability] of [["GE", 5], ["UK", 4], ["FR", 3], ["AU", 2], ["RU", 1], ["OT", 0]] as const) {
      G.powers[power].stability = stability;
    }
    G.powers.GE.goals = ["NG-04"];
    G.powers.GE.flags.ngChoices = "NG-01,NG-06";
    const markup = html(G, "0");
    expect(markup).toContain('data-testid="ie-ng-progress-NG-01"');
    expect(markup).toContain("欧洲关键区：当前");
    // A ranked pick lists the other seats' live totals beside its own standing.
    expect(markup).toContain("其他玩家：");
    // Peace in Our Time carries no live hint: before the outbreak it would read
    // as already met, so the face prints the rule alone.
    expect(markup).not.toContain('data-testid="ie-ng-progress-NG-06"');
    expect(markup).not.toContain("我们时代的和平：已达成");
    expect(markup).toContain('data-testid="ie-held-goal-NG-04"');
    expect(markup).toContain("当前 5 · 第 1 名（现得 3 VP）");
  });

  test("a pending starting-Goal decision shows the deciding seat's ranking hint", () => {
    const G = freshGame();
    for (const [power, stability] of [["GE", 6], ["UK", 4], ["FR", 3], ["AU", 2], ["RU", 1], ["OT", 0]] as const) {
      G.powers[power].stability = stability;
    }
    G.pending = {
      id: "d-goal-start",
      kind: "startingGoal",
      power: "GE",
      prompt: "Keep one starting National Goal",
      options: [{id: "NG-04", label: "Stability"}],
      createdAt: 1,
    };
    const markup = html(G, "0");
    expect(markup).toContain('data-testid="ie-pending-goal-progress-NG-04"');
    expect(markup).toContain("当前 6 · 第 1 名（现得 3 VP）");
  });

  test("a face-down auction bid shows its face to the bidder but stays hidden from others", () => {
    const G = freshGame();
    const card = CARDS.actions.find((entry) => entry.kind === "action")!;
    G.pending = {
      id: "d-auction",
      kind: "eventChoice",
      power: "GE",
      prompt: "Moroccan Crisis: play a card face down",
      options: [
        {id: `card:${card.id}`, label: card.title, data: {card: card.id}, secret: true},
        {id: "pass", label: "Play no card"},
      ],
      createdAt: 1,
    };
    const own = html(G, "0");
    expect(own).toContain(`data-testid="ie-pending-card-${card.id}"`);

    // An opponent never sees which card is hidden: no options, therefore no face.
    for (const playerID of ["1", null]) {
      const markup = html(G, playerID);
      expect(markup).not.toContain("data-testid=\"ie-pending-cards\"");
      const dock = markup.slice(markup.indexOf("data-testid=\"ie-dock\""), markup.indexOf("class=\"ie-table\""));
      expect(dock).not.toContain(`data-card-id="${card.id}"`);
      expect(dock).not.toContain(card.titleZh);
    }
  });

  test("spaces, powers and units keep plain option buttons", () => {
    const G = freshGame();
    G.pending = {
      id: "d-space",
      kind: "eventTargetSpace",
      power: "GE",
      prompt: "Choose a space",
      options: [{id: "berlin", label: "Berlin"}],
      createdAt: 1,
    };
    const markup = html(G, "0");
    expect(markup).not.toContain("data-testid=\"ie-pending-cards\"");
    expect(markup).toContain("data-testid=\"ie-pending-option-berlin\"");
  });

  test("the end-phase National Goal pick is raised as a dismissible dialog", () => {
    const G = freshGame();
    G.phase = "end";
    G.powers.GE.flags.ngChoices = "G1,G2,G3";
    const markup = html(G, "0");
    const modal = markup.indexOf("data-testid=\"ie-choice-modal\"");
    const choice = markup.indexOf("data-testid=\"ie-goal-choice\"");
    expect(choice).toBeGreaterThan(-1);
    expect(choice).toBeGreaterThan(modal);
    expect(markup.match(/data-testid="ie-goal-choice"/g)).toHaveLength(1);
    expect(markup).toContain('data-dismissible="true"');
    expect(markup).toContain("data-testid=\"ie-choice-close\"");
    expect(markup).toContain("继续（保留第一张目标）");
  });

  test("the prep-phase stability discard is one line at the top of the Actions page", () => {
    const G = freshGame();
    G.phase = "prep";
    G.flags = {...G.flags};
    G.powers.GE.flags.prepStability = false;
    const markup = html(G, "0");
    // A skippable choice stays inline, above the action list, never a dialog.
    expect(markup).toContain("data-testid=\"ie-stability-discard\"");
    expect(markup.match(/data-testid="ie-stability-discard"/g)).toHaveLength(1);
    expect(markup).not.toContain("data-testid=\"ie-choice-modal\"");
    const discard = markup.indexOf("data-testid=\"ie-stability-discard\"");
    const actions = markup.indexOf("data-testid=\"ie-orders-panel-actions\"");
    expect(actions).toBeGreaterThan(-1);
    expect(discard).toBeGreaterThan(actions);
  });

  test("the optional stability discard lists the hand and marks which cards the random draw may take", () => {
    const G = freshGame();
    G.phase = "prep";
    G.activePower = "GE";
    G.powers.GE.flags.prepStability = false;
    const normal = CARDS.actions.find((entry) =>
      entry.kind === "action" && entry.type !== "combat" && entry.type !== "mandatory" && entry.type !== "mandatoryResponse")!;
    const mandatory = CARDS.actions.find((entry) => entry.type === "mandatory")!;
    const home = G.powers.GE.homeCards[0];
    G.powers.GE.hand = [normal.id, mandatory.id, home];
    const markup = html(G, "0");
    const preview = markup.slice(
      markup.indexOf('data-testid="ie-stability-discard-hand"'),
      markup.indexOf('data-testid="ie-stability-discard-hint"'),
    );
    expect(preview).toContain("当前手牌 · 可随机弃 1 张");
    const chip = (id: string): string =>
      preview.match(new RegExp(`<li[^>]*data-testid="ie-stability-discard-hand-card-${id}"[^>]*>[\\s\\S]*?</li>`))?.[0] ?? "";
    expect(chip(normal.id)).toContain('data-discardable="true"');
    expect(chip(normal.id)).toContain("可能被弃");
    expect(chip(mandatory.id)).toContain('data-discardable="false"');
    expect(chip(mandatory.id)).toContain("保留 · 强制牌");
    expect(chip(home)).toContain('data-discardable="false"');
    expect(chip(home)).toContain("保留 · 本土牌");
    // Still a random draw: no per-card discard control.
    expect(markup).not.toMatch(/data-testid="ie-discard-card-/);
    expect(markup).not.toMatch(/data-testid="ie-discard-IE-/);
  });

  test("the UK Indian stability discard also shows the hand under its own test id", () => {
    const G = freshGame();
    G.phase = "prep";
    G.activePower = "UK";
    G.powers.UK.flags.prepStability = false;
    G.powers.UK.indiaStable = false;
    G.powers.UK.flags.prepIndiaStability = false;
    const normal = CARDS.actions.find((entry) =>
      entry.kind === "action" && entry.type !== "combat" && entry.type !== "mandatory" && entry.type !== "mandatoryResponse")!;
    G.powers.UK.hand = [normal.id];
    const markup = html(G, "1");
    expect(markup).toContain('data-testid="ie-stability-discard-hand-card-' + normal.id + '"');
    expect(markup).toContain('data-testid="ie-india-stability-discard-hand"');
    expect(markup).toContain(`data-testid="ie-india-stability-discard-hand-card-${normal.id}"`);
    expect(markup.match(/data-testid="ie-stability-discard-hand-card-/g)).toHaveLength(1);
  });

  test("the stability discard is marked optional and says it may be skipped", () => {
    const G = freshGame();
    G.phase = "prep";
    G.activePower = "GE";
    G.powers.GE.flags.prepStability = false;
    const markup = html(G, "0");
    expect(markup).toContain("ie-dock-choice-optional");
    expect(markup).toContain(`data-testid="ie-stability-discard-optional"`);
    expect(markup).toContain("可选");
    const hint = markup.slice(
      markup.indexOf(`data-testid="ie-stability-discard-hint"`),
      markup.indexOf(`data-testid="ie-stability-discard-hint"`) + 400,
    );
    expect(hint).toContain("也可跳过");
    expect(hint).toContain("准备完毕");
    expect(markup).toContain("可弃牌换取稳定度");
    expect(markup).not.toContain("需要选择卡牌");
    expect(buttonTag(markup, "ie-finish-prep")).toContain("准备完毕");
  });

  test("the mandatory home card and Goal choices are not marked optional", () => {
    const home = freshGame();
    home.phase = "diplomacy";
    home.activePower = "GE";
    const homeMarkup = html(home, "0");
    // 9.1: the home card is still required; the dock reports the owed step, not a dialog.
    expect(homeMarkup).toContain("请选择本回合本国牌");
    expect(homeMarkup).not.toContain("ie-dock-choice-optional");
    expect(homeMarkup).not.toContain(`data-testid="ie-stability-discard-optional"`);
    expect(homeMarkup).not.toContain('data-testid="ie-stability-discard-hand"');

    const goal = freshGame();
    goal.phase = "end";
    goal.powers.GE.flags.ngChoices = goal.powers.GE.goalDeck.slice(0, 3).join(",");
    const goalMarkup = html(goal, "0");
    expect(goalMarkup).toContain("保留一张国家目标");
    expect(goalMarkup).not.toContain("ie-dock-choice-optional");
    expect(goalMarkup).not.toContain('data-testid="ie-stability-discard-hand"');
  });

  test("the discard is only offered when a legal card is in hand", () => {
    const G = freshGame();
    G.phase = "prep";
    G.activePower = "GE";
    G.powers.GE.flags.prepStability = false;
    G.powers.GE.hand = [];
    const markup = html(G, "0");
    expect(markup).not.toContain("data-testid=\"ie-stability-discard\"");
    expect(markup).not.toContain("可选：随机弃牌换稳定");
  });

  test("an already-used stability discard stops being offered", () => {
    const G = freshGame();
    G.phase = "prep";
    G.activePower = "GE";
    G.powers.GE.flags.prepStability = true;
    const markup = html(G, "0");
    expect(markup).not.toContain("data-testid=\"ie-stability-discard\"");
  });

  test("11.0 shows a card from the hand and the deals page owns the offers", () => {
    const G = freshGame();
    G.phase = "diplomacy";
    G.activePower = "GE";
    G.powers.GE.hand = ["IE-A018", "IE-A019"];
    // The negotiation segment is open, so the table's page exists for this seat.
    for (const power of POWERS) G.powers[power].flags.negotiationDone = false;
    const markup = html(G, "0");

    // 11.0: players may show other players their action cards.
    expect(markup).toContain('data-testid="ie-show-card-IE-A018"');
    expect(markup).toContain('data-testid="ie-show-card-IE-A019"');

    // 11.1's offer form lives on the Orders panel's deals page, not in the hand.
    expect(markup).not.toContain('data-testid="ie-give-card"');
    expect(markup).toContain('data-testid="ie-orders-tab-deals"');
    expect(markup).toContain('data-testid="ie-deals-form"');
  });

  test("every move the board calls is registered on the game definition", () => {
    // A missing ALL_MOVES entry makes the deploy-reserves button throw at runtime.
    expect(typeof (ImperialElegyGameDef.moves as unknown as Record<string, unknown>).deployReserves).toBe("function");
  });
});

describe("direct token movement", () => {
  /** Run `render` with the direct-move preference stored, then restore storage. */
  const withPreference = (run: () => void) => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    const written = new Map<string, string>([["ie_direct_move", "on"]]);
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem: (key: string) => written.get(key) ?? null,
        setItem: (key: string, value: string) => { written.set(key, value); },
      },
    });
    try {
      run();
    } finally {
      if (descriptor) Object.defineProperty(globalThis, "localStorage", descriptor);
      else Reflect.deleteProperty(globalThis, "localStorage");
    }
  };

  test("the acting seat's counters become directly pickable", () => {
    withPreference(() => {
      // playerID "0" is Germany, the active power in `freshGame`.
      expect(html(freshGame(), "0")).toContain('data-direct="GE"');
    });
  });

  test("direct picking defaults on only for the acting seat", () => {
    expect(html(freshGame(), "0")).toContain('data-direct="GE"');
    withPreference(() => {
      // Seat 1 is not the active power, so `canAct` is false and the map gets no control.
      expect(html(freshGame(), "1")).toContain('data-direct=""');
    });
  });
});

describe("Imperial Elegy decade header", () => {
  // The decade moved into the track strip's second line.
  const header = (markup: string): string =>
    markup.match(/class="ie-track-decade-label ie-sub">([^<]*)</)?.[1] ?? "";

  afterEach(async () => {
    await i18n.locale("zh_CN");
  });

  test("localizes the 1860s and 1910s values instead of printing the raw decade", async () => {
    for (const [decade, zh] of [["1860s", "1860年代"], ["1910s", "1910年代"]] as const) {
      const G = freshGame();
      G.decade = decade;

      const chinese = header(html(G, "0"));
      expect(chinese).toContain(zh);
      expect(chinese).not.toContain(decade);

      // The English side renders through a wrapper that pins "en".
      const english = header(renderToStaticMarkup(React.createElement(Board, {
        G, ctx: testCtx, moves: {}, playerID: "0",
        injectedUi: {i18n: ieStringsOf("en"), locale: {current: "en"}},
      } as never)));
      expect(english).toContain(decade);
      expect(english).not.toContain("年代");
    }
  });
});

describe("Rule 34 handover control", () => {
  // The board sends the engine's `setSeatBot`; the move bag must carry that name.
  const withMove = (markup: string) => markup.includes('data-testid="ie-hand-over-seat"');

  test("a human seat offers the handover control when the move exists", () => {
    const markup = renderToStaticMarkup(React.createElement(Board, {
      G: freshGame(), ctx: testCtx, playerID: "0",
      moves: {setSeatBot: () => undefined} as never,
    }));
    expect(withMove(markup)).toBe(true);
    expect(markup).toContain("交给机器人托管");
  });

  test("a board that opts out (the solo page) renders no handover control", () => {
    const markup = renderToStaticMarkup(React.createElement(Board, {
      G: freshGame(), ctx: testCtx, playerID: "0", allowSeatHandover: false,
      moves: {setSeatBot: () => undefined} as never,
    }));
    expect(withMove(markup)).toBe(false);
  });

  test("a board without the move renders no handover control", () => {
    const markup = renderToStaticMarkup(React.createElement(Board, {
      G: freshGame(), ctx: testCtx, playerID: "0", moves: {},
    }));
    expect(withMove(markup)).toBe(false);
  });

  test("an open decision hides the control", () => {
    // Handing a seat over mid-question would leave it unanswerable, so it is withheld.
    const G = freshGame();
    G.pending = {
      id: "d1",
      createdAt: 1,
      kind: "confirm",
      power: "GE",
      prompt: "Confirm?",
      options: [{id: "yes", label: "Yes"}],
    } as never;
    const markup = renderToStaticMarkup(React.createElement(Board, {
      G, ctx: testCtx, playerID: "0",
      moves: {setSeatBot: () => undefined} as never,
    }));
    expect(withMove(markup)).toBe(false);
  });

  test("a bot seat shows the take-back control instead", () => {
    const G = freshGame();
    G.bots = ["GE"];
    const markup = renderToStaticMarkup(React.createElement(Board, {
      G, ctx: testCtx, playerID: "0",
      moves: {setSeatBot: () => undefined} as never,
    }));
    expect(withMove(markup)).toBe(false);
    expect(markup).toContain('data-testid="ie-bot-banner"');
    expect(markup).toContain('data-testid="ie-take-back-seat"');
    expect(markup).toContain("收回席位");
  });
});

describe("the public battle result dialog", () => {
  const withReport = (): ImperialElegyState => {
    const G = freshGame();
    G.battle = null;
    G.battleReport = {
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
    return G;
  };

  test("opens for the attacker and for the defender alike", () => {
    const G = withReport();
    for (const playerID of ["0", "1"]) {
      const markup = html(G, playerID);
      expect(markup).toContain('data-testid="ie-battle-result-modal"');
      expect(markup).toContain('data-testid="ie-battle-result-damage"');
    }
  });

  test("stays closed while a new battle owns the board", () => {
    const G = withReport();
    G.battle = {
      kind: "land",
      attacker: "GE",
      defender: "FR",
      from: "berlin",
      to: "saxony",
      mainAttack: [],
      mainDefense: [],
      supportAttack: [],
      supportDefense: [],
      stage: "roll",
      supportSide: "attacker",
      attackerDrm: 0,
      defenderDrm: 0,
      attackerLosses: 0,
      defenderLosses: 0,
      decisive: false,
      notes: [],
    } as never;
    expect(html(G, "0")).not.toContain('data-testid="ie-battle-result-modal"');
  });
});

describe("the pacification result dialog", () => {
  test("shows both dice, bonuses and the restored colonial key to each seat", () => {
    const G = freshGame();
    G.activePower = "FR";
    placeUnit(G, "FR", "squadron", "western-mediterranean", 1);
    const dice = [3, 5];
    const ctx = {...testCtx, playerID: "2", random: {...testCtx.random, Die: () => dice.shift()!}};
    expect(pacify(G, ctx, "algeria")).toBeUndefined();
    for (const playerID of ["2", "0"]) {
      const markup = html(redactForView(G, playerID), playerID);
      expect(markup).toContain('data-testid="ie-pacification-modal" data-dismissible="true"');
      expect(markup).toContain("绥靖结果 · 阿尔及利亚");
      expect(markup).toMatch(/法国 · 1 CP[^]*绥靖成功[^]*掷骰 3 \+ 5 · 目标值 10\+/);
      expect(markup).toMatch(/绥靖标记 \+0 · 邻接海军 \+1[^]*祖阿夫：绥靖 \+1 DRM[^]*8 \+ 2 = 10 ≥ 10/);
      expect(markup).toMatch(/绥靖标记 0 → 移除 · 保持控制权[^]*殖民地关键区 0 → 1/);
    }
  });

  test("waits for a decision and keeps the failed roll's marker value", () => {
    const G = freshGame();
    G.activePower = "FR";
    expect(pacify(G, {...testCtx, playerID: "2"}, "algeria")).toBeUndefined();
    G.pending = {
      id: "d-1", createdAt: 1, kind: "allianceTie", power: "FR", prompt: "Choose the shift",
      options: [{id: "TE", label: "TE"}, {id: "TA", label: "TA"}],
    };
    expect(html(G, "2")).not.toContain('data-testid="ie-pacification-modal"');
    G.pending = null;
    G.spaces.algeria.pacification = 3;
    expect(html(G, "2")).toMatch(/绥靖失败[^]*2 \+ 1 = 3 &lt; 10[^]*绥靖标记 0 → 1/);
  });
});

describe("the industrialization result dialog", () => {
  test("shows every investment to another seat after the turn advances, then leaves the results in the log", () => {
    const G = freshGame();
    const turn = G.turn;
    G.phase = "end";
    G.powers.GE.industry = 1;
    G.powers.GE.industryCard = "IE-A027";
    G.powers.GE.autoIndustry = true;
    G.powers.RU.industryCard = "IE-A070";
    resolveEnd(G, testCtx);

    expect(G.turn).toBe(turn + 1);
    const goalChoice = html(redactForView(G, "1"), "1");
    expect(goalChoice).toContain('data-testid="ie-choice-modal"');
    expect(goalChoice).not.toContain('data-testid="ie-industrialization-modal"');
    const goal = String(G.powers.UK.flags.ngChoices).split(",")[0];
    expect(chooseGoal(G, {...testCtx, playerID: "1"}, goal)).toBeUndefined();
    const view = redactForView(G, "1");
    const results = view.log.filter(entry => entry.key === "industrializationResolved");
    expect(results).toMatchObject([
      {turn, power: "GE", args: {card: "IE-A027", roll: null, success: true, before: 1, after: 2}},
      {turn, power: "RU", args: {card: "IE-A070", cp: 2, roll: 1, target: 6, success: false}},
    ]);
    const markup = html(view, "1");
    expect(markup).toContain(`第 ${turn} 回合 · 工业化结算`);
    expect(markup).toContain('data-testid="ie-industrialization-dismiss"');
    expect(markup).toMatch(/ie-industrialization-GE[^]*自动成功[^]*工业 1 → 2[^]*免掷骰/);
    expect(markup).toMatch(/ie-industrialization-RU[^]*失败[^]*骰点 1 \+ 2 CP[^]*&lt; 6[^]*下次投入工业化牌时自动成功/);
    expect(markup).not.toContain('data-testid="ie-industrialization-UK"');

    resolveEnd(G, testCtx);
    expect(html(G, null)).not.toContain('data-testid="ie-industrialization-modal"');
    expect(G.log.filter(entry => entry.key === "industrializationResolved")).toHaveLength(2);
  });

  test("waits for a required decision while the end phase is suspended after 20.6", () => {
    const G = freshGame();
    G.phase = "end";
    G.endPhase = {step: 8};
    G.log.push({
      id: G.nextLogId++, turn: G.turn, phase: "end", key: "industrializationResolved", power: "GE",
      args: {card: "IE-A070", cp: 2, roll: 2, drm: 1, target: 5, success: true, before: 7, after: 7},
    });
    G.pending = {
      id: "d-1", createdAt: 1, kind: "allianceTie", power: "GE", prompt: "Choose the shift",
      options: [{id: "TE", label: "TE"}, {id: "TA", label: "TA"}],
    };
    expect(html(G, "0")).not.toContain('data-testid="ie-industrialization-modal"');
    G.pending = null;
    expect(html(G, "0")).toMatch(/ie-industrialization-GE[^]*成功[^]*工业 7 → 7[^]*骰点 2 \+ 2 CP \+ 1 DRM = 5 ≥ 5[^]*已达上限/);
  });
});

describe("the roll result dialog", () => {
  const withRoll = (key: string, power: Power, args: Record<string, unknown>): ImperialElegyState => {
    const G = freshGame();
    G.battle = null;
    G.log.push({id: G.nextLogId++, turn: G.turn, phase: "action", key, power, args});
    return G;
  };

  test("opens for the seat that rolled", () => {
    const G = withRoll("auCitizenshipRoll", "AU", {nationality: "Hungarians", roll: 4, needed: 3, success: true});
    const markup = html(G, "3");
    expect(markup).toContain('data-testid="ie-roll-modal"');
    expect(markup).toContain("扩大公民权");
    expect(markup).toContain("奥匈帝国为匈牙利争取完整公民权掷出 4（需要 3）：成功。");
  });

  test("stays quiet for another seat's roll and for a line without a die", () => {
    const G = withRoll("auCitizenshipRoll", "AU", {nationality: "Hungarians", roll: 4, needed: 3, success: true});
    expect(html(G, "0")).not.toContain('data-testid="ie-roll-modal"');
    // GW #2's US half shifts a box and logs `roll: null`.
    const noDie = withRoll("gwMajorEntry", "GE", {major: "US", roll: null, box: "teAligned", entered: false});
    expect(html(noDie, "0")).not.toContain('data-testid="ie-roll-modal"');
  });

  test("waits while this seat owes a decision", () => {
    const G = withRoll("auCitizenshipRoll", "AU", {nationality: "Hungarians", roll: 4, needed: 3, success: true});
    G.pending = {
      id: "d-1", createdAt: 1, kind: "confirm", power: "AU",
      prompt: "Confirm?", options: [{id: "yes", label: "Yes"}],
    } as never;
    expect(html(G, "3")).not.toContain('data-testid="ie-roll-modal"');
  });

  test("God Save the Tsar's failed railroad is a dialog for the Russian seat", () => {
    const G = withRoll(GOD_SAVE_TSRR_KEY, "RU", {roll: 2, complete: false});
    const markup = html(G, "4");
    expect(markup).toContain('data-testid="ie-roll-modal"');
    expect(markup).toContain("铁路未建成");
  });
});

describe("the City of Light result dialog", () => {
  const withReport = (): ImperialElegyState => {
    const G = freshGame();
    G.battle = null;
    G.cityOfLightReport = {
      id: "city-of-light-3-9",
      power: "FR",
      roll: 6,
      drm: 3,
      total: 3,
      turn: 3,
      gained: true,
      pointsBefore: 2,
      points: 3,
    };
    return G;
  };

  test("opens for the French seat and for the others alike", () => {
    const G = withReport();
    for (const playerID of ["0", "1", "2"]) {
      expect(html(G, playerID)).toContain('data-testid="ie-city-of-light-modal"');
    }
  });

  test("waits while this seat owes a decision", () => {
    const G = withReport();
    // playerID "0" is GE, so the decision must be GE's to be this seat's blocker.
    G.pending = {
      id: "d-1",
      createdAt: 1,
      kind: "confirm",
      power: "GE",
      prompt: "Confirm?",
      options: [{id: "yes", label: "Yes"}],
    } as never;
    expect(html(G, "0")).not.toContain('data-testid="ie-city-of-light-modal"');
  });

  test("yields to a live battle and to the battle report", () => {
    const battle = withReport();
    battle.battle = {
      kind: "land",
      attacker: "GE",
      defender: "FR",
      from: "berlin",
      to: "saxony",
      mainAttack: [],
      mainDefense: [],
      supportAttack: [],
      supportDefense: [],
      stage: "roll",
      supportSide: "attacker",
      attackerDrm: 0,
      defenderDrm: 0,
      attackerLosses: 0,
      defenderLosses: 0,
      decisive: false,
      notes: [],
    } as never;
    expect(html(battle, "0")).not.toContain('data-testid="ie-city-of-light-modal"');

    const report = withReport();
    report.battleReport = {
      id: "battle-1-7-land-saxony",
      kind: "land",
      from: "berlin",
      to: "saxony",
      attacker: "GE",
      defender: "FR",
      winner: "attacker",
      decisive: false,
      attackerDrm: 0,
      defenderDrm: 0,
      attackerLosses: 1,
      defenderLosses: 1,
      attackerUnits: [],
      defenderUnits: [],
      mines: 0,
      trench: false,
      noRetreat: false,
      turn: 1,
    } as never;
    expect(html(report, "0")).not.toContain('data-testid="ie-city-of-light-modal"');
  });
});

describe("the alliance resolution result dialog", () => {
  const withAllianceReport = (): ImperialElegyState => {
    const G = freshGame();
    G.battle = null;
    G.allianceReport = {
      id: "alliance-3-9",
      turn: 3,
      source: "endPhase",
      entries: [
        {
          power: "GE",
          influence: {te: 2, ta: 1, neutral: 0},
          dice: {te: 3, ta: 5, neutral: 0},
          totals: {te: 5, ta: 6, neutral: 0},
          direction: "ta",
          plannedSteps: 1,
          steps: 1,
          blocked: false,
          from: "neutral",
          to: "taAligned",
          tied: true,
          orderTotal: 3,
        },
        {
          power: "UK",
          influence: {te: 1, ta: 0, neutral: 0},
          dice: null,
          totals: {te: 1, ta: 0, neutral: 0},
          direction: "te",
          plannedSteps: 1,
          steps: 0,
          blocked: true,
          from: "neutral",
          to: "neutral",
          tied: false,
          orderTotal: 1,
        },
      ],
      italy: {
        influence: {te: 0, ta: 0, neutral: 2},
        dice: null,
        totals: {te: 0, ta: 0, neutral: 2},
        direction: "neutral",
        plannedSteps: 1,
        steps: 1,
        blocked: false,
        from: "teAligned",
        to: "neutral",
      },
    };
    return G;
  };

  test("shows every seat the dice, direction and blocked note", () => {
    const G = withAllianceReport();
    for (const playerID of ["0", "1", "2"]) {
      const markup = html(G, playerID);
      expect(markup).toContain('data-testid="ie-alliance-resolution-modal"');
      expect(markup).toContain("第 3 回合 · 同盟结算");
      expect(markup).toMatch(/ie-alliance-resolution-GE[^]*协约国 3 \+ 2 = 5[^]*同盟国 5 \+ 1 = 6/);
      expect(markup).toMatch(/ie-alliance-resolution-GE[^]*中立框 → 同盟国倾向框/);
      expect(markup).toContain("平局——由玩家选择偏移方向");
      expect(markup).toMatch(/ie-alliance-resolution-UK[^]*自动偏移，无需掷骰[^]*被 8.4 上限或轨道端点阻挡/);
      expect(markup).toMatch(/ie-alliance-resolution-IT[^]*意大利[^]*协约国倾向框 → 中立框/);
      expect(markup).toContain('data-testid="ie-alliance-resolution-dismiss"');
    }
  });

  test("a card event's title names the card instead of the turn", () => {
    const G = withAllianceReport();
    const card = CARD_BY_ID["IE-A015"];
    G.allianceReport = {...G.allianceReport!, source: "card", card: "IE-A015"};
    const markup = html(G, "0");
    expect(markup).toContain(`${card.titleZh} · 同盟结算`);
    expect(markup).not.toContain("第 3 回合 · 同盟结算");
  });

  test("an old card report without the recorded card still falls back to the turn", () => {
    const G = withAllianceReport();
    G.allianceReport = {...G.allianceReport!, source: "card", card: undefined};
    expect(html(G, "0")).toContain("第 3 回合 · 同盟结算");
  });

  test("persists past the end phase until dismissed", () => {
    const G = withAllianceReport();
    G.phase = "prep";
    expect(html(G, "0")).toContain('data-testid="ie-alliance-resolution-modal"');
  });

  test("waits while this seat owes a decision and yields to the industrialization report", () => {
    const G = withAllianceReport();
    G.pending = {
      id: "d-1", createdAt: 1, kind: "allianceTie", power: "GE",
      prompt: "Choose the shift", options: [{id: "te", label: "TE"}, {id: "ta", label: "TA"}],
    } as never;
    expect(html(G, "0")).not.toContain('data-testid="ie-alliance-resolution-modal"');

    const industry = withAllianceReport();
    industry.phase = "end";
    industry.turn = 4;
    industry.flags.turnEnded = 3;
    industry.log.push({
      id: industry.nextLogId++, turn: 3, phase: "end", key: "industrializationResolved", power: "GE",
      args: {card: "IE-A070", cp: 2, roll: 2, drm: 1, target: 5, success: true, before: 7, after: 7},
    });
    const markup = html(industry, "0");
    expect(markup).toContain('data-testid="ie-industrialization-modal"');
    expect(markup).not.toContain('data-testid="ie-alliance-resolution-modal"');
  });

  test("a chit already in the winning direction's box reads as no move, not a shortened shift", () => {
    const G = withAllianceReport();
    G.allianceReport = {
      id: "alliance-4-9",
      turn: 4,
      source: "endPhase",
      entries: [
        {
          power: "GE",
          influence: {te: 2, ta: 0, neutral: 2},
          dice: {te: 5, ta: 0, neutral: 2},
          totals: {te: 4, ta: 0, neutral: 7},
          direction: "neutral",
          plannedSteps: 1,
          steps: 0,
          blocked: false,
          from: "neutral",
          to: "neutral",
          tied: false,
          orderTotal: 4,
        },
      ],
      italy: null,
    };
    const markup = html(G, "0");
    expect(markup).toMatch(/ie-alliance-resolution-GE[^]*中立 · 不移动[^]*留在中立框[^]*已在目标框（中立框），不移动/);
    expect(markup).not.toContain("按 8.6.1 应移");
    expect(markup).not.toContain("被 8.4 上限或轨道端点阻挡");
  });
});
