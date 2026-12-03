/**
 * FinalScoreTable cost + re-render behaviour (perf only).
 *
 * The film board renders `FinalScoreTable` on every game-state update, and the
 * table derives VP matrices and a settlement timeline from `G`.  This measures:
 *
 *   - server-render cost of the component for a late-game state
 *   - how many times it commits when a new, deep-equal `G` arrives (what
 *     `reuseStable` hands a seat after a sync it cannot see)
 *   - the cost of that update, split from mount
 *
 * Run: npx jest --config perf/jest.config.js perf/final-score-render.test.tsx
 */
let JSDOM: any = null;
try {
    JSDOM = require("jsdom").JSDOM;
} catch {
    // handled below
}
const maybe = JSDOM ? it : it.skip;
const dom = JSDOM
    ? new JSDOM("<!doctype html><html><body><div id=\"root\"></div></body></html>", {
        pretendToBeVisual: true,
        url: "http://localhost/",
    })
    : null;

if (dom) {
    const win = dom.window;
    (global as any).window = win;
    (global as any).document = win.document;
    (global as any).navigator = win.navigator;
    (global as any).HTMLElement = win.HTMLElement;
    (global as any).Element = win.Element;
    (global as any).Node = win.Node;
    (global as any).SVGElement = win.SVGElement;
    (global as any).MutationObserver = win.MutationObserver;
    (global as any).localStorage = win.localStorage;
    (global as any).requestAnimationFrame = win.requestAnimationFrame.bind(win);
    (global as any).cancelAnimationFrame = win.cancelAnimationFrame.bind(win);
    (global as any).getComputedStyle = win.getComputedStyle.bind(win);
    (global as any).ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
    };
    if (typeof win.matchMedia !== "function") {
        (win as any).matchMedia = (query: string) => ({
            matches: false,
            media: query,
            onchange: null,
            addListener: () => undefined,
            removeListener: () => undefined,
            addEventListener: () => undefined,
            removeEventListener: () => undefined,
            dispatchEvent: () => false,
        });
    }
    (win.Element.prototype as any).scrollIntoView = () => undefined;
}
(global as any).IS_REACT_ACT_ENVIRONMENT = true;

/* eslint-disable @typescript-eslint/no-var-requires */
const React = require("react");
const {createRoot} = require("react-dom/client");
const {act} = React;

const median = (xs: number[]) => {
    const s = [...xs].sort((a, b) => a - b);
    return +s[Math.floor(s.length / 2)].toFixed(2);
};

maybe("FinalScoreTable: server render cost + committed renders", async () => {
    const {Client} = require("boardgame.io/client");
    const {Local} = require("boardgame.io/multiplayer");
    const {FilmCentenaryGame} = require("../src/Game");
    const {makeLateGame} = require("./late-state");
    const FinalScoreTable = require("../src/components/boards/final").default;

    const numPlayers = 4;
    const clients: any[] = [];
    for (let i = 0; i < numPlayers; i++) {
        clients.push(Client({numPlayers, game: {...FilmCentenaryGame, seed: "final-score-perf"}, multiplayer: Local(), playerID: i.toString()} as any) as any);
    }
    clients.forEach((c) => c.start());
    const master = clients[0].transport.master;
    const {state} = master.storageAPI.fetch(clients[0].matchID, {state: true});
    const late = makeLateGame(state.G, state.ctx, {logLength: 240});
    const getName = (id: number) => `P${id}`;

    // Server render cost (the same path `renderToString` benches).
    const {renderToString} = require("react-dom/server");
    const renderOnce = () => renderToString(React.createElement(FinalScoreTable, {
        G: late.G, ctx: late.ctx, getName, showFinalScoreTable: true, showStatsSection: true,
    }));
    renderOnce();
    const samples: number[] = [];
    for (let i = 0; i < 5; i += 1) {
        const t0 = performance.now();
        renderOnce();
        samples.push(performance.now() - t0);
    }

    // Committed renders in a client tree: same ref, deep-equal new ref, move.
    const container = dom!.window.document.getElementById("root")!;
    const root = createRoot(container);
    let commits = 0;
    let actual = 0;
    const onRender = (_id: string, _phase: string, duration: number) => {
        commits += 1;
        actual += duration;
    };
    const app = (G: any) => React.createElement(React.Profiler, {id: "final", onRender},
        React.createElement(FinalScoreTable, {G, ctx: late.ctx, getName, showFinalScoreTable: true, showStatsSection: true}));
    const step = async (G: any) => {
        commits = 0;
        actual = 0;
        await act(async () => {
            root.render(app(G));
        });
        return {commits, actualMs: +actual.toFixed(2)};
    };
    const mount = await step(late.G);
    const sameRef = await step(late.G);
    const equalCopy = await step(JSON.parse(JSON.stringify(late.G)));
    const moved = JSON.parse(JSON.stringify(late.G));
    moved.pub[0].vp += 1;
    const realMove = await step(moved);
    await act(async () => {
        root.unmount();
    });
    clients.forEach((c) => c.stop());

    // eslint-disable-next-line no-console
    console.log("FINAL_SCORE " + JSON.stringify({
        serverRenderMedianMs: median(samples),
        mount, sameRef, equalCopy, realMove,
    }, null, 1));

    expect(samples.length).toBe(5);
    expect(realMove.commits).toBeGreaterThan(0);
}, 900000);
