import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {Ctx} from "boardgame.io";

jest.mock("./theme", () => {
  const React = require("react");
  return {
    IEBadge: ({children}: any) => React.createElement("span", null, children),
    IEChip: ({children}: any) => React.createElement("span", null, children),
  };
});

/**
 * `ConfirmButton`'s `confirm` prop is only observable through markup, so the mock
 * keeps the real button and mirrors `confirm` into `data-confirm`.
 */
jest.mock("./ConfirmButton", () => {
  const React = require("react");
  const actual = jest.requireActual("./ConfirmButton");
  return {
    ...actual,
    ConfirmButton: (props: any) => React.createElement(actual.ConfirmButton, {
      ...props,
      "data-confirm": String(props.confirm),
    }),
  };
});

import {HandTray} from "./HandTray";
import {ImperialElegyState} from "../types";
import {setupImperialElegy} from "../engine/setup";
import {placeUnit} from "../engine/effects";
import {ieT} from "./i18n";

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

const props = (G: ImperialElegyState, open: boolean) => {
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

test("the desktop tray opens to its hand rows and folds to a header", () => {
  const open = renderToStaticMarkup(<HandTray {...props(game(), true)}/>);
  expect(open).toContain('data-testid="ie-hand-tray"');
  expect(open).toContain('data-open="true"');
  expect(open).toContain('class="ie-hand"');
  expect(open).toContain(".ie-card".slice(1));
  expect(open).toContain('data-testid="ie-tray-toggle"');
  expect(open).toContain('aria-expanded="true"');

  const folded = renderToStaticMarkup(<HandTray {...props(game(), false)}/>);
  expect(folded).toContain('data-open="false"');
  expect(folded).toContain('aria-expanded="false"');
  expect(folded).not.toContain('class="ie-hand"');
  expect(folded).toContain("手牌 · 德国");
});

test("a desktop closed drawer can be made inert, and an open one is not", () => {
  const closed = renderToStaticMarkup(<HandTray {...props(game(), false)} inert/>);
  expect(closed).toContain("inert");
  // The board only asks while the drawer is closed.
  const open = renderToStaticMarkup(<HandTray {...props(game(), true)}/>);
  expect(open).not.toContain("inert");
});

test("a card row is its CP value and name, with its operations on the row", () => {
  const G = game();
  // A plain event card: a mandatory event has no CP control (its CP play is its event).
  G.powers.GE.hand = ["IE-A029"];
  const id = "IE-A029";
  const html = renderToStaticMarkup(<HandTray {...props(G, true)}/>);
  const row = html.slice(html.lastIndexOf("<article", html.indexOf(`data-testid="ie-card-${id}"`)));
  const rowHtml = row.slice(0, row.indexOf("</article>"));

  expect(rowHtml).toContain(`data-testid="ie-card-cp-${id}"`);
  expect(rowHtml).toContain("ie-card-name");
  // The type is data for the suites, not a printed glyph (it once sat over the CP).
  expect(rowHtml).not.toContain("ie-card-type");
  expect(rowHtml).toContain('data-card-type="');
  expect(rowHtml).toContain('data-expanded="false"');
  expect(rowHtml).toContain('aria-expanded="false"');
  // Desktop row: CP, event, industrialization, CP chain and Save all sit on the row.
  expect(rowHtml).toContain('data-row-actions="true"');
  expect(rowHtml).toContain(`data-testid="ie-card-row-actions-${id}"`);
  expect(rowHtml).toContain(`data-testid="ie-play-cp-${id}"`);
  expect(rowHtml).toContain(`data-testid="ie-play-event-${id}"`);
  expect(rowHtml).toContain(`data-testid="ie-industrialize-${id}"`);
  expect(rowHtml).toContain(`data-testid="ie-cp-chain-add-${id}"`);
  expect(rowHtml).toContain(`data-testid="ie-save-${id}"`);
  expect(rowHtml).not.toContain(`data-testid="ie-card-face-${id}"`);
  expect(rowHtml).not.toContain("ie-card-face");
  expect(rowHtml).not.toContain("ie-card-translation");
});

test("12.14 the CP chain's play button sits on each fundable hand card, and the bar is read-only", () => {
  const G = game();
  const home = G.powers.GE.homeCards[0];
  G.powers.GE.hand = ["IE-A029", "IE-A013", home];
  G.powers.GE.selectedHomeCard = home;
  G.powers.GE.cpChain = ["IE-A020"];
  const chainProps = {chainNonEmpty: true, chainSpendable: 2, chainCap: 4, chainReady: true};
  const html = renderToStaticMarkup(<HandTray {...props(G, true)} {...chainProps} expandAll/>);

  // The fundable action card and the selected home card (9.1.1) carry the
  // operation; the mandatory card does not (its CP play is its event).
  expect(html).toContain('data-testid="ie-use-cp-chain-IE-A029"');
  expect(html).toContain(`data-testid="ie-use-cp-chain-${home}"`);
  expect(html).not.toContain('data-testid="ie-use-cp-chain-IE-A013"');
  // The bar keeps the sum and the chained card, but no picker and no bar button.
  expect(html).toContain('data-testid="ie-cp-chain-total"');
  expect(html).not.toContain('data-testid="ie-cp-chain-card"');
  expect(html).not.toContain('data-testid="ie-use-cp-chain"');
  expect(html).not.toContain('data-testid="ie-cp-chain-reason"');

  // An empty chain leaves nothing to fund, so no "Use CP chain" is drawn at all —
  // not a greyed-out twin; the bar says why (`ie-cp-chain-reason`).
  G.powers.GE.cpChain = [];
  const emptied = renderToStaticMarkup(<HandTray {...props(G, true)} expandAll/>);
  expect(emptied).not.toMatch(/data-testid="ie-use-cp-chain-[^"]*"/);

  // A full chain takes no third card, so the add control disappears.
  G.powers.GE.cpChain = ["IE-A020", "IE-A029"];
  const fullChain = renderToStaticMarkup(<HandTray {...props(G, true)} expandAll/>);
  expect(fullChain).not.toMatch(/data-testid="ie-cp-chain-add-[^"]*"/);
});

test("12.0 a used impulse offers no second card in the industry slot or the CP chain", () => {
  // Bismarck's open impulse must not let every other card play a second card (12.0).
  const G = game();
  G.powers.GE.hand = ["IE-A029", "IE-A030"];
  G.powers.GE.flags.actionCpSpentThisImpulse = true;
  const id = "IE-A030";
  const html = renderToStaticMarkup(<HandTray {...props(G, true)}/>);
  const row = html.slice(html.lastIndexOf("<article", html.indexOf(`data-testid="ie-card-${id}"`)));
  const rowHtml = row.slice(0, row.indexOf("</article>"));
  const button = (testId: string): string => {
    const at = rowHtml.indexOf(`data-testid="${testId}"`);
    const start = rowHtml.lastIndexOf("<button", at);
    return rowHtml.slice(start, rowHtml.indexOf(">", at) + 1);
  };

  expect(button(`ie-industrialize-${id}`)).toContain("disabled");
  expect(button(`ie-cp-chain-add-${id}`)).toContain("disabled");
  expect(button(`ie-industrialize-${id}`)).toContain("每次行动轮只能打出 1 张牌");
  expect(button(`ie-cp-chain-add-${id}`)).toContain("每次行动轮只能打出 1 张牌");

  // A fresh impulse hands both controls back. The funding control needs something
  // on the chain to be drawn at all (an empty chain draws no button anywhere), so
  // the chain is seeded first; IE-A030 is mandatory, so only the plain event card
  // (IE-A029) can fund it.
  delete G.powers.GE.flags.actionCpSpentThisImpulse;
  G.powers.GE.cpChain = ["IE-A020"];
  const fresh = renderToStaticMarkup(<HandTray {...props(G, true)}/>);
  const freshRow = fresh.slice(fresh.lastIndexOf("<article", fresh.indexOf(`data-testid="ie-card-${id}"`)));
  const freshHtml = freshRow.slice(0, freshRow.indexOf("</article>"));
  const freshAt = freshHtml.indexOf(`data-testid="ie-industrialize-${id}"`);
  expect(freshHtml.slice(freshHtml.lastIndexOf("<button", freshAt), freshHtml.indexOf(">", freshAt) + 1))
    .not.toContain("disabled");
  expect(freshHtml).not.toContain(`data-testid="ie-use-cp-chain-${id}"`);
  const freshButton = (testId: string): string => {
    const at = freshHtml.indexOf(`data-testid="${testId}"`);
    const start = freshHtml.lastIndexOf("<button", at);
    return freshHtml.slice(start, freshHtml.indexOf(">", at) + 1);
  };
  expect(freshButton(`ie-cp-chain-add-${id}`)).not.toContain("disabled");
  const fundRow = fresh.slice(fresh.lastIndexOf("<article", fresh.indexOf('data-testid="ie-card-IE-A029"')));
  expect(fundRow.slice(0, fundRow.indexOf("</article>")).includes('data-testid="ie-use-cp-chain-IE-A029"')).toBe(true);
});

test("33.6 the Ottoman row draws no industrialize control at all", () => {
  const G = game();
  G.activePower = "OT";
  G.powers.OT.hand = ["IE-A029"];
  const otProps = {
    ...props(G, true),
    viewer: "OT" as const,
    me: G.powers.OT,
    hand: G.powers.OT.hand,
  };
  const html = renderToStaticMarkup(<HandTray {...otProps} expandAll/>);
  // 12.13.1: the move refuses every OT card, so the inspector is the one place
  // that says why; the control itself is not drawn.
  expect(html).not.toMatch(/data-testid="ie-industrialize-[^"]*"/);
  expect(html).not.toMatch(/data-testid="ie-industry-odds-[^"]*"/);
  // The card keeps its other operations, so the hide is the slot alone.
  expect(html).toContain('data-testid="ie-play-cp-IE-A029"');

  // The other seats keep the control on the same card.
  const geHtml = renderToStaticMarkup(<HandTray {...props(G, true)} expandAll/>);
  expect(geHtml).toMatch(/data-testid="ie-industrialize-[^"]*"/);
});

test("the desktop fan draws card faces, overlapped, with plays floating over each foot", () => {
  const G = game();
  G.powers.GE.hand = ["IE-A029", "IE-A104", "IE-A041"];
  const html = renderToStaticMarkup(<HandTray {...props(G, true)} fan/>);

  // The hand is a fan strip, not ledger rows.
  expect(html).toMatch(/class="ie-hand"[^>]*data-fan="true"/);
  // Each bare tile carries a real card face and a plate with CP and name.
  for (const id of G.powers.GE.hand) {
    expect(html).toContain(`data-testid="ie-card-${id}"`);
    expect(html).toContain(`data-testid="ie-card-cp-${id}"`);
  }
  expect(html).toContain("ie-card-fan-face");
  expect(html).toContain("ie-card-fan-plate");
  // A tile's two printed plays float over its foot; the rest stay in the pinned body.
  expect(html).toContain('data-testid="ie-card-fan-actions-IE-A029"');
  expect(html).toContain('data-testid="ie-play-cp-IE-A029"');
  expect(html).toContain('data-testid="ie-play-event-IE-A029"');
  // The fan replaces the row strip: a bare tile carries no compact row actions.
  expect(html).not.toContain('data-testid="ie-card-row-actions-IE-A029"');
  // The middle card sits square; the ends lean outward via the inline `--fan-tilt`.
  expect(html).toMatch(/--fan-tilt:[^;"]*-?[1-9][\d.]*deg/);
});

test("a fan tile pinned by a tap is the card: no second tap into the inspector", () => {
  // The desktop fan's pinned card fills the strip and is scaled by its height,
  // so it *is* the readable card; a second tap into the inspector dialog only
  // repeated what was already on screen ("点开直接足够大，不需要再加一级界面").
  // A static render cannot pin (the pin is the tray's own `openedCard` state),
  // so the branch is read from the source the way `CardInspector.test.tsx` pins
  // its own ordering; the strip's size is the cascade's (handOverlay.test.ts)
  // and e2e/ie-map-actions.spec.ts clicks it for real.
  const source = readFileSync(join(__dirname, "HandTray.tsx"), "utf8");
  expect(source).toContain("{fan && !expandAll ? cardFace(card) : (");
  expect(source).toContain('className="ie-card-zoom"');

  const G = game();
  const id = G.powers.GE.hand[0];
  const html = renderToStaticMarkup(<HandTray {...props(G, true)} fan/>);
  expect(html).toContain(`data-testid="ie-card-fan-actions-${id}"`);

  // `expandAll` is another host, not a pin: the ledger body keeps its enlarge
  // control (the archive page and the rules-level suites read cards this way).
  const expanded = renderToStaticMarkup(<HandTray {...props(G, true)} fan expandAll/>);
  expect(expanded).toContain(`data-testid="ie-card-face-${id}"`);
  expect(expanded).toContain("ie-card-zoom");
  expect(expanded).toMatch(/class="ie-hand"[^>]*data-fan="false"/);
});

test("the floating strip draws bare cards only: no header, quiet row or guidance line", () => {
  const G = game();
  G.powers.GE.hand = ["IE-A029", "IE-A104"];
  const html = renderToStaticMarkup(<HandTray {...props(G, true)} fan bare/>);
  // No tray header and no header toggle: the host owns the way in and out.
  expect(html).not.toContain("ie-tray-head");
  expect(html).not.toContain('data-testid="ie-tray-toggle"');
  expect(html).not.toContain('data-testid="ie-tray-expand"');
  expect(html).toMatch(/data-bare="true"/);
  // The expanded fan stands on its own: no hand count, CP chain chip or bar,
  // quiet meta row or guidance line.
  expect(html).not.toContain('data-testid="ie-hand-count"');
  expect(html).not.toContain('data-testid="ie-cp-chain"');
  expect(html).not.toContain('data-testid="ie-cp-chain-total"');
  expect(html).not.toContain("ie-hand-bare-strip");
  expect(html).not.toContain("ie-hand-choices-hint");
  const withResponse = renderToStaticMarkup(<HandTray {...props(G, true)} fan bare responseInHand/>);
  expect(withResponse).not.toContain("响应牌");
  expect(withResponse).not.toContain("Response card");
  expect(html).toMatch(/class="ie-hand"[^>]*data-fan="true"/);
  // Saved, reserved and industry chips and the guidance sentence stay off the
  // bare strip too, even when present.
  G.powers.GE.industryCard = "IE-A020";
  const withMeta = renderToStaticMarkup(<HandTray {...props(G, true)} fan bare
    saveList={["IE-A020"]} reservedList={["IE-A013"]} handChoicesHint="先结束谈判"/>);
  expect(withMeta).not.toContain("ie-hand-bare-strip");
  expect(withMeta).not.toContain("ie-hand-choices-hint");
  expect(withMeta).not.toContain("已保留的牌");
  expect(withMeta).not.toContain("已预约响应");
  expect(withMeta).not.toContain("工业牌");
  expect(withMeta).not.toContain("先结束谈判");

  // Folded, the section stays mounted (so a pinned card survives) but draws no body.
  const folded = renderToStaticMarkup(<HandTray {...props(G, false)} bare/>);
  expect(folded).toContain('data-testid="ie-hand-tray"');
  expect(folded).toContain('data-open="false"');
  expect(folded).not.toContain('class="ie-hand"');
  expect(folded).not.toContain('data-testid="ie-hand-count"');
  // The header stays for every other host (the phone dock above), with its
  // hand count, CP chain bar, meta chips and guidance line.
  const dock = renderToStaticMarkup(<HandTray {...props(G, true)} isPhone
    saveList={["IE-A020"]} reservedList={["IE-A013"]} handChoicesHint="先结束谈判"/>);
  expect(dock).toContain("ie-tray-head");
  expect(dock).not.toContain('data-bare="true"');
  expect(dock).toContain('data-testid="ie-hand-count"');
  expect(dock).toContain('data-testid="ie-cp-chain"');
  expect(dock).toContain('data-testid="ie-hand-choices-hint"');
  expect(dock).toContain("已保留的牌");
  expect(dock).toContain("已预约响应");
  expect(dock).toContain("工业牌");
  expect(dock).toContain("先结束谈判");
});

test("the phone dock keeps its ledger rows: no fan without the prop", () => {
  const G = game();
  const id = G.powers.GE.hand[0];
  const html = renderToStaticMarkup(<HandTray {...props(G, true)} isPhone/>);
  expect(html).toMatch(/class="ie-hand"[^>]*data-fan="false"/);
  expect(html).not.toContain("ie-card-fan-face");
  expect(html).not.toContain(`data-testid="ie-card-fan-actions-${id}"`);
});

test("a phone row keeps its operations in the inspector, not on the row", () => {
  const G = game();
  const id = G.powers.GE.hand[0];
  const html = renderToStaticMarkup(<HandTray {...props(G, true)} isPhone/>);
  const row = html.slice(html.lastIndexOf("<article", html.indexOf(`data-testid="ie-card-${id}"`)));
  const rowHtml = row.slice(0, row.indexOf("</article>"));

  expect(rowHtml).toContain('data-expanded="false"');
  expect(rowHtml).toContain('data-row-actions="false"');
  expect(rowHtml).toContain(`data-testid="ie-open-card-${id}"`);
  expect(rowHtml).not.toContain(`data-testid="ie-play-cp-${id}"`);
  expect(rowHtml).not.toContain(`data-testid="ie-industrialize-${id}"`);
  expect(rowHtml).not.toContain("ie-card-row-actions");
});

test("every card in the hand is listed and the tray has no sort control", () => {
  const G = game();
  const html = renderToStaticMarkup(<HandTray {...props(G, true)}/>);
  expect(html).not.toContain('data-testid="ie-hand-filter"');
  expect(html).not.toContain('data-testid="ie-hand-empty-filter"');
  for (const id of G.powers.GE.hand) expect(html).toContain(`data-testid="ie-card-${id}"`);
  // The hand is always printed order; rows carry their own operations, no sort control.
  expect(html).not.toContain('data-testid="ie-hand-sort"');
  expect(html).not.toContain('data-testid="ie-hand-tools"');
});

test("cards are listed in the order they are held", () => {
  const G = game();
  G.powers.GE.hand = ["IE-A029", "IE-A104", "IE-A041"];
  const html = renderToStaticMarkup(<HandTray {...props(G, true)}/>);
  const positions = ["IE-A029", "IE-A104", "IE-A041"]
    .map((id) => html.indexOf(`data-testid="ie-card-${id}"`));
  expect(positions.every((at) => at >= 0)).toBe(true);
  expect(positions).toEqual([...positions].sort((a, b) => a - b));
});

test("a home card is pinned to the front of the row, ahead of the rest of the hand", () => {
  const G = game();
  // A home card must not be pushed off the right edge; the player must find it.
  const home = G.powers.GE.homeCards[0];
  G.powers.GE.hand = ["IE-A029", "IE-A104", home, "IE-A041"];
  const html = renderToStaticMarkup(<HandTray {...props(G, true)}/>);
  const positions = [home, "IE-A029", "IE-A104", "IE-A041"]
    .map((id) => html.indexOf(`data-testid="ie-card-${id}"`));
  expect(positions.every((at) => at >= 0)).toBe(true);
  expect(positions).toEqual([...positions].sort((a, b) => a - b));
  // The row is the hand: every card is still drawn exactly once.
  expect(html.match(/data-testid="ie-card-IE-/g)?.length ?? 0).toBe(4);
});

test("a card that forbids passing is still one row; its event is on the row", () => {
  const G = game();
  const id = G.powers.GE.hand[0];
  const html = renderToStaticMarkup(<HandTray {...props(G, true)} forcedCardIds={[id]}/>);
  const row = html.slice(html.lastIndexOf("<article", html.indexOf(`data-testid="ie-card-${id}"`)));
  const rowHtml = row.slice(0, row.indexOf("</article>"));
  // Nothing unfolds in place: buttons on the row, reasons in the inspector.
  expect(rowHtml).toContain('data-expanded="false"');
  expect(rowHtml).toContain(`data-testid="ie-card-row-actions-${id}"`);
  expect(rowHtml).not.toContain(`data-testid="ie-card-face-${id}"`);
});

test("expandAll draws the operations inline for embeds and rules-level tests", () => {
  const G = game();
  const id = G.powers.GE.hand[0];
  const html = renderToStaticMarkup(<HandTray {...props(G, true)} expandAll/>);
  const row = html.slice(html.lastIndexOf("<article", html.indexOf(`data-testid="ie-card-${id}"`)));
  const rowHtml = row.slice(0, row.indexOf("</article>"));
  expect(rowHtml).toContain('data-expanded="true"');
  expect(rowHtml).toContain('class="ie-card-actions"');
  expect(rowHtml).toMatch(/data-testid="ie-play-(?:cp|event)-/);
  expect(rowHtml).toContain(`data-testid="ie-card-face-${id}"`);
});

test("a mandatory card's button says 打出强制事件, not 打出事件", () => {
  const G = game();
  // GE holds only mandatory A104, so the unfolded row's event button is under test.
  G.powers.GE.hand = ["IE-A104"];
  const html = renderToStaticMarkup(<HandTray {...props(G, true)} expandAll/>);
  const eventButton = html.match(/<button[^>]*data-testid="ie-play-event-IE-A104"[^>]*>[\s\S]*?<\/button>/)?.[0] ?? "";
  expect(eventButton).not.toBe("");
  expect(eventButton).toContain("打出强制事件");
  expect(eventButton).not.toContain(">打出事件<");
});

test("a mandatory event is one control: 打出强制事件, with no CP alternative", () => {
  const G = game();
  G.powers.GE.hand = ["IE-A104"];
  const html = renderToStaticMarkup(<HandTray {...props(G, true)} expandAll/>);
  // 12.0: a mandatory event has no CP-only mode, so CP/event would be a false choice.
  expect(html).not.toContain('data-testid="ie-play-cp-IE-A104"');
  const eventButton = html.match(/<button[^>]*data-testid="ie-play-event-IE-A104"[^>]*>[\s\S]*?<\/button>/)?.[0] ?? "";
  expect(eventButton).not.toBe("");
  expect(eventButton).toContain(">打出强制事件<");
});

test("A105 keeps its CP control and draws no event control: its printed CP play does not trigger the event", () => {
  const G = game();
  G.powers.GE.hand = ["IE-A105"];
  const html = renderToStaticMarkup(<HandTray {...props(G, true)} expandAll/>);
  expect(html).toContain('data-testid="ie-play-cp-IE-A105"');
  // 9.1.5: A105 is a mandatory *response*; its event has no impulse mode, so a
  // "打出强制响应" button would be a permanent refusal (and its reason named the
  // event gate, not the WTT trigger). The response control carries the play.
  expect(html).not.toContain('data-testid="ie-play-event-IE-A105"');
});

test("an ordinary card keeps the plain 打出事件 label", () => {
  const G = game();
  G.powers.GE.hand = ["IE-A029"];
  const html = renderToStaticMarkup(<HandTray {...props(G, true)} expandAll/>);
  const eventButton = html.match(/<button[^>]*data-testid="ie-play-event-IE-A029"[^>]*>[\s\S]*?<\/button>/)?.[0] ?? "";
  expect(eventButton).not.toBe("");
  expect(eventButton).toContain(">打出事件<");
  expect(eventButton).not.toContain("打出强制事件");
});

test("International Conference draws its printed event control at WTT 5", () => {
  // A67's standard event is printed, so the row offers it (blocked at WTT < 5).
  const G = game();
  G.powers.GE.hand = ["IE-A067"];
  G.wtt = 4;
  const low = renderToStaticMarkup(<HandTray {...props(G, true)} expandAll/>);
  const lowButton = low.match(/<button[^>]*data-testid="ie-play-event-IE-A067"[^>]*>[\s\S]*?<\/button>/)?.[0] ?? "";
  expect(lowButton).not.toBe("");
  expect(lowButton).toContain("disabled");
  expect(lowButton).toContain('data-blocked="wtt-max"');
  expect(lowButton).toContain("世界紧张达到 5 时才能打出。");

  G.wtt = 5;
  const top = renderToStaticMarkup(<HandTray {...props(G, true)} expandAll/>);
  const topButton = top.match(/<button[^>]*data-testid="ie-play-event-IE-A067"[^>]*>[\s\S]*?<\/button>/)?.[0] ?? "";
  expect(topButton).not.toBe("");
  expect(topButton).not.toContain("disabled");
  expect(topButton).toContain(">打出事件<");
});

test("Indian Ocean Arms Trade draws its normal-event control once a rebel is reduced", () => {
  // A65's grey box is an ordinary event: the row offers it, naming the printed reason.
  const G = game();
  G.powers.GE.hand = ["IE-A065"];
  const empty = renderToStaticMarkup(<HandTray {...props(G, true)} expandAll/>);
  const blocked = empty.match(/<button[^>]*data-testid="ie-play-event-IE-A065"[^>]*>[\s\S]*?<\/button>/)?.[0] ?? "";
  expect(blocked).not.toBe("");
  expect(blocked).toContain("disabled");
  expect(blocked).toContain('data-blocked="no-reduced-rebel"');
  expect(blocked).toContain("没有减员的叛军可翻为满编。");

  placeUnit(G, "REBEL:Poland", "rebelArmy", "poland", 1);
  const open = renderToStaticMarkup(<HandTray {...props(G, true)} expandAll/>);
  const button = open.match(/<button[^>]*data-testid="ie-play-event-IE-A065"[^>]*>[\s\S]*?<\/button>/)?.[0] ?? "";
  expect(button).not.toBe("");
  expect(button).not.toContain("disabled");
  expect(button).toContain(">打出事件<");
});

test("svg is the zero-image default and print mode uses the stored card scan", () => {
  const G = game();
  // The face belongs to the inspector; `expandAll` renders it statically.
  const svg = renderToStaticMarkup(<HandTray {...props(G, true)} expandAll/>);
  expect(svg).toContain("<svg");
  expect(svg).not.toContain("img class=\"ie-card-face");

  const print = renderToStaticMarkup(<HandTray {...props(G, true)} cardFaceMode="print" expandAll/>);
  expect(print).toContain('img class="ie-card-face ie-card-print"');
  expect(print).toContain("/imperial-elegy/cards/");
});

test("card play is a two-step confirm: the armed state is data, never a modal", () => {
  const G = game();
  const open = renderToStaticMarkup(<HandTray {...props(G, true)} expandAll/>);
  // Every card-play control carries the confirm state, and starts disarmed.
  const cpButtons = open.match(/<button[^>]*data-testid="ie-play-cp-[^"]*"[^>]*>/g) ?? [];
  expect(cpButtons.length).toBeGreaterThan(0);
  for (const tag of cpButtons) {
    expect(tag).toContain('data-armed="false"');
    expect(tag).not.toContain("dialog");
  }
  // No overlay element is inserted for the confirmation.
  expect(open).not.toContain("ie-confirm-dialog");
});

/** The opening tag of every CP/event card-play control, attribute order ignored. */
const playTags = (html: string): string[] =>
  html.match(/<button[^>]*data-testid="ie-play-(?:cp|event)-[^"]*"[^>]*>/g) ?? [];

/** Run `render` with a fake `localStorage` holding `raw`; Jest's `node` env has none. */
const withStoredPreference = (raw: string, render: () => string): string => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {getItem: () => raw, setItem: () => undefined},
  });
  try {
    return render();
  } finally {
    if (descriptor) Object.defineProperty(globalThis, "localStorage", descriptor);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
};

/** The switch must reach the card buttons with no remount, beating the mount-time read. */
test("the live confirmActions prop governs every card-play control", () => {
  const G = game();

  const on = playTags(renderToStaticMarkup(<HandTray {...props(G, true)} expandAll confirmActions/>));
  expect(on.length).toBeGreaterThan(0);
  for (const tag of on) {
    expect(tag).toContain('data-confirm="true"');
    expect(tag).toContain('data-armed="false"');
  }

  const offHtml = renderToStaticMarkup(<HandTray {...props(G, true)} expandAll confirmActions={false}/>);
  const off = playTags(offHtml);
  expect(off.length).toBe(on.length);
  for (const tag of off) {
    expect(tag).toContain('data-confirm="false"');
    expect(tag).toContain('data-armed="false"');
  }
  // Off is still a plain button, never an armed label or an overlay.
  expect(offHtml).not.toContain("Confirm:");
  expect(offHtml).not.toContain("ie-confirm-dialog");
});

test("the prop wins over the value stored at mount, in both directions", () => {
  const G = game();

  // Storage off, switch on: the live prop wins without a remount.
  const enabled = withStoredPreference("off", () =>
    renderToStaticMarkup(<HandTray {...props(G, true)} expandAll confirmActions/>));
  for (const tag of playTags(enabled)) expect(tag).toContain('data-confirm="true"');

  // Storage says on, the switch is off (the fast-play path the e2e helpers use).
  const disabled = withStoredPreference("on", () =>
    renderToStaticMarkup(<HandTray {...props(G, true)} expandAll confirmActions={false}/>));
  for (const tag of playTags(disabled)) expect(tag).toContain('data-confirm="false"');
});

test("without the prop the tray still uses the stored preference", () => {
  const G = game();
  // A caller that renders the tray alone (no board) keeps the persisted value.
  const stored = withStoredPreference("off", () =>
    renderToStaticMarkup(<HandTray {...props(G, true)} expandAll/>));
  const buttons = playTags(stored);
  expect(buttons.length).toBeGreaterThan(0);
  for (const tag of buttons) expect(tag).toContain('data-confirm="false"');
});

test("11.0 the hand row asks whom to show the card to", () => {
  const G = game();
  G.phase = "diplomacy";
  G.powers.GE.hand = ["IE-A019"];
  const html = renderToStaticMarkup(<HandTray {...props(G, true)} phase="diplomacy"/>);
  // 11.0 also allows a private show to one power, so the label names the wider action.
  expect(html).toContain('data-testid="ie-show-card-IE-A019"');
  expect(html).toContain("向他人展示");
  expect(html).not.toContain(">展示</button>");
});

test("a card already faceup to the table offers no further show", () => {
  const G = game();
  G.phase = "diplomacy";
  G.powers.GE.hand = ["IE-A019"];
  G.negotiation = {offers: [], history: [], nextId: 1, shown: [{card: "IE-A019", from: "GE", to: null, turn: G.turn}]};
  const html = renderToStaticMarkup(<HandTray {...props(G, true)} phase="diplomacy"/>);
  expect(html).not.toContain('data-testid="ie-show-card-IE-A019"');
  // The shown list names the recipient instead of just the card.
  expect(html).toContain("本阶段已展示");
  expect(html).toContain("全桌");
});

describe("one accent per card", () => {
  const button = (html: string, testId: string): string =>
    html.match(new RegExp(`<button[^>]*data-testid="${testId}"[^>]*>[\\s\\S]*?</button>`))?.[0] ?? "";

  test("an ordinary card's plays are outlined, not filled", () => {
    const G = game();
    G.powers.GE.hand = ["IE-A029"];
    const html = renderToStaticMarkup(<HandTray {...props(G, true)}/>);
    expect(button(html, "ie-play-cp-IE-A029")).not.toContain("ie-card-primary");
    expect(button(html, "ie-play-event-IE-A029")).not.toContain("ie-card-primary");
  });

  test("a mandatory card's event keeps the fill", () => {
    const G = game();
    G.powers.GE.hand = ["IE-A104"];
    const html = renderToStaticMarkup(<HandTray {...props(G, true)} expandAll/>);
    expect(button(html, "ie-play-event-IE-A104")).toContain("ie-card-primary");
  });

  test("a mandatory response keeps its CP play outlined: it is a real choice", () => {
    // A105's CP mode does not resolve the event: a fill would claim one play of two.
    const G = game();
    G.powers.GE.hand = ["IE-A105"];
    const html = renderToStaticMarkup(<HandTray {...props(G, true)} expandAll/>);
    expect(button(html, "ie-play-cp-IE-A105")).not.toContain("ie-card-primary");
  });

  test("the card an event forces plays for CP with the fill", () => {
    const G = game();
    G.powers.GE.hand = ["IE-A029"];
    const html = renderToStaticMarkup(<HandTray {...props(G, true)} forcedCardIds={["IE-A029"]}/>);
    expect(button(html, "ie-play-cp-IE-A029")).toContain("ie-card-primary");
  });
});

test("a held National Goal in the tray carries its live ranking hint", () => {
  const G = game();
  for (const [power, stability] of [["GE", 5], ["UK", 4], ["FR", 3], ["AU", 2], ["RU", 1], ["OT", 0]] as const) {
    G.powers[power].stability = stability;
  }
  G.powers.GE.goals = ["NG-04"];
  const html = renderToStaticMarkup(<HandTray {...props(G, true)}/>);
  const goal = html.match(/<button[^>]*data-testid="ie-goal-NG-04"[\s\S]*?<\/button>/)?.[0] ?? "";
  expect(goal).toContain("稳定");
  expect(goal).toContain("当前 5 · 第 1 名（现得 3 VP）");
});

test("12.14 the tray warns when the last hand card should fund a usable CP chain", () => {
  const G = game();
  G.powers.GE.hand = ["IE-A029"];
  G.powers.GE.cpChain = ["IE-A020"];
  const chainProps = {chainNonEmpty: true, chainSpendable: 2, chainReady: true};
  const last = renderToStaticMarkup(<HandTray {...props(G, true)} {...chainProps}/>);
  expect(last).toContain('data-testid="ie-cp-chain-last-card-hint"');
  expect(last).toContain("手牌只剩最后一张");
  expect(last).toContain("使用 CP 链");

  // Two hand cards: this is not the last-card warning yet.
  G.powers.GE.hand = ["IE-A029", "IE-A018"];
  const two = renderToStaticMarkup(<HandTray {...props(G, true)} {...chainProps}/>);
  expect(two).not.toContain('data-testid="ie-cp-chain-last-card-hint"');

  // A spent chain cannot be funded any more.
  G.powers.GE.hand = ["IE-A029"];
  G.powers.GE.flags.cpChainSpent = true;
  const spent = renderToStaticMarkup(<HandTray {...props(G, true)} {...chainProps}/>);
  expect(spent).not.toContain('data-testid="ie-cp-chain-last-card-hint"');
});

test("12.13 the industrialization control prints the end-phase die it needs on its own face", () => {
  const G = game();
  // The odds sit inside the button they price, not beside it: the face is one
  // target, so the printed die cannot drift from the commitment it describes.
  const industryButton = (html: string, id: string): string => {
    const at = html.indexOf(`data-testid="ie-industrialize-${id}"`);
    const start = html.lastIndexOf("<button", at);
    return html.slice(start, html.indexOf("</button>", at));
  };

  // GE's industry target is 5; a 4 CP card needs a 1, which always succeeds.
  G.powers.GE.hand = ["IE-A067"];
  const id = "IE-A067";
  const html = renderToStaticMarkup(<HandTray {...props(G, true)} expandAll/>);
  const button = industryButton(html, id);
  expect(button).toContain("<button");
  expect(button).toContain(`data-testid="ie-industry-odds-${id}"`);
  expect(button).toContain("必定成功");

  // A 1 CP card needs a 4+ on the same track — GE's target is 5, so 5 − 1.
  G.powers.GE.hand = ["IE-A018"];
  const low = renderToStaticMarkup(<HandTray {...props(G, true)} expandAll/>);
  expect(industryButton(low, "IE-A018")).toContain("需 4+（约 50%）");

  // A shut slot still prints the price: the refusal explains why not, and the
  // face says what the card would roll once the refusal is cleared.
  const spent = {...props(G, true), canActionCard: false};
  const closed = renderToStaticMarkup(<HandTray {...spent} expandAll/>);
  expect(industryButton(closed, "IE-A018")).toContain("需 4+（约 50%）");

  // The desktop ledger row carries it too, in the inline operations before the
  // card is unfolded — the price is on the control the player clicks.
  const row = renderToStaticMarkup(<HandTray {...props(G, true)}/>);
  expect(industryButton(row, "IE-A018")).toContain("需 4+（约 50%）");
});

test("9.1.3 a reservable response card offers reserve/unreserve and a chip, not on another seat's impulse", () => {
  const G = game();
  // A54 is a reservable response (its printed window is the Ottoman impulse).
  G.powers.GE.hand = ["IE-A054"];
  G.activePower = "GE";
  const html = renderToStaticMarkup(<HandTray {...props(G, true)} expandAll/>);
  expect(html).toContain('data-testid="ie-reserve-IE-A054"');
  expect(html).not.toContain('data-testid="ie-unreserve-IE-A054"');

  // Already reserved: the control flips to "unreserve" and the chip lists it.
  const reserved = renderToStaticMarkup(
    <HandTray {...props(G, true)} reservedList={["IE-A054"]} expandAll/>,
  );
  expect(reserved).toContain('data-testid="ie-unreserve-IE-A054"');
  expect(reserved).not.toContain('data-testid="ie-reserve-IE-A054"');
  expect(reserved).toContain("已预约响应");

  // A non-reservable response (A43 combat window) never offers the control.
  G.powers.GE.hand = ["IE-A043"];
  const combat = renderToStaticMarkup(<HandTray {...props(G, true)} expandAll/>);
  expect(combat).not.toContain('data-testid="ie-reserve-IE-A043"');

  // On another seat's impulse the control is drawn but disabled.
  G.powers.GE.hand = ["IE-A054"];
  const offImpulse = renderToStaticMarkup(<HandTray {...props(G, true)} isActive={false} expandAll/>);
  expect(offImpulse).toContain('data-testid="ie-reserve-IE-A054"');
  expect(offImpulse).toMatch(/data-testid="ie-reserve-IE-A054"[^>]*disabled/);
});
