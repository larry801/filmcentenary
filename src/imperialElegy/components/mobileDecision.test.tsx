/**
 * The phone decision contract: while a decision is owed the turn panel shows
 * only the decision body and the hand tray folds to a one-line peek. Both are
 * static-markup contracts (the hiding is CSS-only, parts stay mounted), so the
 * tests assert data attributes and DOM presence, never computed style.
 */
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {Ctx} from "boardgame.io";

// `theme` pulls in MUI and the stylesheet; the tray only needs the chip primitives (as HandTray.test.tsx stubs them).
jest.mock("./theme", () => {
  const React = require("react");
  return {
    IEBadge: ({children}: any) => React.createElement("span", null, children),
    IEChip: ({children}: any) => React.createElement("span", null, children),
    IEPanel: ({children, actions}: any) => React.createElement("section", null, actions, children),
  };
});

import {TurnPanel, TurnPanelProps} from "./TurnPanel";
import {HandTray} from "./HandTray";
import {PendingPanel} from "./PendingPanel";
import {ImperialElegyState} from "../types";
import {setupImperialElegy} from "../engine/setup";
import {ieT} from "./i18n";

/* ------------------------------- TurnPanel ------------------------------- */

/** Minimal pending props for the dock body the collapsed decision shows. */
const pendingBody: Omit<Parameters<typeof PendingPanel>[0], "dock"> = {
  G: {spaces: {}} as never,
  pending: {
    id: "d1",
    kind: "eventTargetSpace",
    power: "GE",
    prompt: "Choose a space",
    options: [{id: "berlin", label: "Berlin"}],
    createdAt: 1,
  },
  canDecide: true,
  pendingKind: "eventTargetSpace",
  pendingPrompt: "Choose a space",
  optionLabel: (option) => option.label,
  canDecline: false,
  pendingSpaceTargets: ["berlin"],
  viewer: "GE",
  locale: "en",
  t: ieT(),
  jihadDecision: null,
  doAction: () => undefined,
  moves: {},
};

const turnProps = (overrides: Partial<TurnPanelProps> = {}): TurnPanelProps => ({
  locale: "en",
  t: ieT(),
  cp: 3,
  phaseActions: [{key: "pass", label: "Pass", onClick: () => undefined}],
  phaseLabel: "Action",
  activeLabel: "Germany",
  turn: 1,
  summary: "Choose an action",
  hasDecision: false,
  tabs: {
    action: <p data-testid="ie-action-body-marker">the decision body</p>,
    war: <p data-testid="ie-war-body-marker">war</p>,
    log: <p data-testid="ie-log-body-marker">log</p>,
  },
  ...overrides,
});

test("decisionOnlyOnPhone keeps the tab strip and bodies mounted but marks the panel decision-only", () => {
  const html = renderToStaticMarkup(
    <TurnPanel {...turnProps({decisionOnlyOnPhone: true, hasDecision: true})}/>,
  );

  expect(html).toContain('data-testid="ie-dock"');
  // The space card's "Open orders" button points at this id; a duplicate would
  // send `aria-controls` at the wrong element (the leading space excludes the testid).
  expect(html.match(/\sid="ie-dock"/g) ?? []).toHaveLength(1);
  expect(html).toContain('data-decision-only="true"');
  expect(html).toContain("ie-turn-panel-decision");

  // The tab strip stays in the DOM: the phone stylesheet hides it, never unmounts it.
  expect(html).toContain('class="ie-turn-tabs"');
  expect(html).toContain('role="tablist"');
  expect(html).toContain('data-testid="ie-turn-tab-action"');
  expect(html).toContain('data-testid="ie-turn-tab-log"');

  // The decision (action) body is rendered, and so is the marker inside it.
  expect(html).toContain('data-testid="ie-turn-panel-action"');
  expect(html).toContain('data-testid="ie-action-body-marker"');

  expect(html).toContain('id="ie-turn-tab-action"');
  expect(html).toMatch(/<button[^>]*id="ie-turn-tab-action"[^>]*aria-selected="true"/);
  expect(html).toContain("Decision");
});

test("decisionOnlyOnPhone={false} renders the normal, fully readable panel", () => {
  const html = renderToStaticMarkup(
    <TurnPanel {...turnProps({decisionOnlyOnPhone: false, hasDecision: true})}/>,
  );

  expect(html).toContain('data-decision-only="false"');
  expect(html).not.toContain("ie-turn-panel-decision");
  // The flag is the phone contract alone; desktop without it renders normally.
  expect(html).toContain('class="ie-turn-tabs"');
  expect(html).toContain('data-testid="ie-action-body-marker"');

  // Omitting the prop means the same thing.
  const omitted = renderToStaticMarkup(<TurnPanel {...turnProps({hasDecision: true})}/>);
  expect(omitted).toContain('data-decision-only="false"');
  expect(omitted).not.toContain("ie-turn-panel-decision");
});

/* -------------------------------- HandTray ------------------------------- */

const testCtx = {
  random: {Die: () => 1, Number: () => 1, Shuffle: (a: unknown[]) => a},
  events: {setActivePlayers: () => {}, setPhase: () => {}, endGame: () => {}, endTurn: () => {}},
  turn: 1,
  phase: "action",
} as unknown as Ctx;

const game = (): ImperialElegyState => {
  const G = setupImperialElegy(testCtx);
  G.phase = "action";
  G.activePower = "GE";
  G.cpRemaining = 0;
  return G;
};

const trayProps = (G: ImperialElegyState, open: boolean) => {
  const me = G.powers.GE;
  return {
    G, viewer: "GE" as const, me, locale: "zh_CN" as const, t: ieT(),
    phase: "action", isActive: true, eliminated: false, pending: null,
    canActionCard: true, isBelligerent: false, war: null, forcedCardIds: [],
    hand: me.hand, saveList: [], shownCards: [], cardsShownToMe: [],
    responseInHand: false, responseWindow: false, chainNonEmpty: false, chainSpendable: 0,
    chainCap: 4, chainReady: false, chainDisabledReason: undefined,
    cpBudget: () => 3, doAction: (fn: () => void) => fn(), moves: {},
    handChoicesHint: null, cardFaceMode: "svg" as const,
    open, onToggleOpen: () => undefined,
  };
};

test("decisionPeek folds the tray to a one-line peek even when the reader had it open", () => {
  const html = renderToStaticMarkup(<HandTray {...trayProps(game(), true)} decisionPeek/>);

  expect(html).toContain('data-testid="ie-hand-tray"');
  expect(html).toContain('data-open="false"');
  expect(html).toContain('aria-expanded="false"');
  expect(html).toContain('data-decision-peek="true"');
  expect(html).toContain("ie-hand-tray-decision");

  // One line, not the hand: the peek text is present and the hand body is not.
  expect(html).toContain('data-testid="ie-tray-decision-peek"');
  expect(html).toContain('class="ie-tray-decision-line"');
  expect(html).toContain("有决策待处理——请在面板中作答");
  expect(html).not.toContain('class="ie-tray-body"');
  expect(html).not.toContain('class="ie-hand"');
  expect(html).toContain("手牌 · 德国");

  // Without the peek the same "open" prop really opens the tray, so the fold comes from the decision flag alone.
  const plain = renderToStaticMarkup(<HandTray {...trayProps(game(), true)}/>);
  expect(plain).toContain('data-decision-peek="false"');
  expect(plain).toContain('data-open="true"');
  expect(plain).toContain('class="ie-tray-body"');
  expect(plain).not.toContain('data-testid="ie-tray-decision-peek"');
});

test("a decision the reader folded away keeps the phone panel decision-only and offers 展开", () => {
  // The collapsed dock body after 收起: the decision stays owed and 展开 brings the dialog back.
  const html = renderToStaticMarkup(
    <TurnPanel {...turnProps({
      decisionOnlyOnPhone: true,
      hasDecision: true,
      tabs: {
        action: <PendingPanel dock onExpand={() => undefined} {...pendingBody}/>,
        war: <p data-testid="ie-war-body-marker">war</p>,
        log: <p data-testid="ie-log-body-marker">log</p>,
      },
    })}/>,
  );
  expect(html).toContain('data-decision-only="true"');
  expect(html).toContain('data-testid="ie-decision-expand"');
});

test("a decisionPeekLabel names another player's decision instead of asking the reader to answer", () => {
  const html = renderToStaticMarkup(
    <HandTray {...trayProps(game(), true)} decisionPeek decisionPeekLabel="法国决策中"/>,
  );
  expect(html).toContain('data-testid="ie-tray-decision-peek"');
  expect(html).toContain("法国决策中");
  expect(html).not.toContain("请在面板中作答");
});
