/**
 * App-level React Profiler harness (perf only; `perf/` has its own jest config).
 *
 * `react-render-count.test.tsx` proves the *mechanics* of `React.memo` on a spy
 * component.  This file measures the real board: it mounts the actual Imperial
 * Elegy board (the same `ImperialElegyBoard` the seat shell renders) in jsdom
 * and wraps it in a `Profiler`, then replays the three updates a live socket
 * produces:
 *
 *   1. shell-only re-render with the same props (boardgame.io `forceUpdate`)
 *   2. a new deep-equal G (the shape `reuseStable` hands back after a sync
 *      that changed nothing the seat can see)
 *   3. a real move: same state, one visible field changed
 *
 * The Profiler callback counts **committed** renders and their actual
 * duration, so a change can be compared apples-to-apples on the same machine.
 * It cannot see why a component rendered (context, own state, forceUpdate), so
 * pair a duration change with a structural count (helper calls, DOM churn).
 *
 * Needs jsdom: `npm i --no-save jsdom@24.1.3`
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
    (global as any).requestAnimationFrame = win.requestAnimationFrame.bind(win);
    (global as any).cancelAnimationFrame = win.cancelAnimationFrame.bind(win);
    (global as any).getComputedStyle = win.getComputedStyle.bind(win);
    (global as any).localStorage = win.localStorage;
    (global as any).ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
    };
    // The board reads media queries for its layout preferences.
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

const ctx = {
    numPlayers: 6,
    turn: 1,
    phase: "impulse",
    currentPlayer: "0",
    activePlayers: {},
    numMoves: 0,
    playOrder: [],
    playOrderPos: 0,
    playerID: "0",
    random: {
        Die: (sides: number) => 1 + Math.floor(Math.random() * sides),
        Number: () => 0.5,
        Shuffle: (x: any[]) => x,
        Seed: 0,
    },
};

const boardProps = (G: any, playerID: string | null) => ({
    G,
    ctx: ctx as any,
    moves: new Proxy({}, {get: () => () => undefined}) as any,
    events: {},
    undo: () => undefined,
    redo: () => undefined,
    reset: () => undefined,
    matchData: undefined,
    matchID: "perf-app",
    playerID,
    isActive: true,
    isMultiplayer: true,
    isConnected: true,
    plugins: {},
});

const stats = (xs: number[]) => {
    const sorted = [...xs].sort((a, b) => a - b);
    return {
        min: +sorted[0].toFixed(2),
        median: +sorted[Math.floor(sorted.length / 2)].toFixed(2),
        max: +sorted[sorted.length - 1].toFixed(2),
    };
};

maybe("Imperial Elegy board: committed renders per update shape", async () => {
    const {setupImperialElegy} = require("../src/imperialElegy/engine/setup");
    const {redactForView} = require("../src/imperialElegy/engine/privacy");
    const {ImperialElegyBoard} = require("../src/imperialElegy/components/board");

    const baseG = redactForView(setupImperialElegy(ctx as any, {}), "0", ctx as any);
    const container = dom!.window.document.getElementById("root")!;
    const root = createRoot(container);

    let commits = 0;
    let duration = 0;
    const rendered: number[] = [];
    const onRender = (_id: string, _phase: string, actualDuration: number) => {
        commits += 1;
        duration += actualDuration;
        rendered.push(actualDuration);
    };
    const app = (G: any) =>
        React.createElement(React.Profiler, {id: "ie-board", onRender},
            React.createElement(ImperialElegyBoard, boardProps(G, "0")));
    const step = async (G: any) => {
        commits = 0;
        duration = 0;
        rendered.length = 0;
        const t0 = performance.now();
        await act(async () => {
            root.render(app(G));
        });
        const wall = performance.now() - t0;
        return {
            commits,
            wallMs: +wall.toFixed(1),
            actualMs: +duration.toFixed(1),
            perCommit: stats(rendered),
        };
    };

    const results: Record<string, any> = {};
    results.mount = await step(baseG);
    // 1. boardgame.io's `forceUpdate` on a connection/chat notify: same state.
    results.sameRef = await step(baseG);
    // 2. a sync the seat cannot see: deep-equal next G (what reuseStable keeps).
    const equalCopy = JSON.parse(JSON.stringify(baseG));
    results.deepEqualNewRef = await step(equalCopy);
    // 3. a real move: one public field changes.
    const moved = JSON.parse(JSON.stringify(baseG));
    moved.turn += 1;
    moved.cpRemaining = (moved.cpRemaining ?? 0) + 1;
    results.realMove = await step(moved);
    // 4. a second real move, so the first is not a one-off.
    const moved2 = JSON.parse(JSON.stringify(moved));
    moved2.turn += 1;
    results.realMove2 = await step(moved2);

    // eslint-disable-next-line no-console
    console.log("APP_PROFILER " + JSON.stringify({board: "imperial-elegy", results}, null, 1));

    await act(async () => {
        root.unmount();
    });

    expect(results.mount.commits).toBeGreaterThanOrEqual(1);
    expect(results.sameRef.commits).toBeGreaterThan(0);
    expect(results.realMove.commits).toBeGreaterThan(0);
}, 900000);

maybe("Film board: committed renders per update shape", async () => {
    const {Client} = require("boardgame.io/client");
    const {Local} = require("boardgame.io/multiplayer");
    const {FilmCentenaryGame} = require("../src/Game");
    const {FilmCentenaryBoard} = require("../src/components/board");
    const {makeLateGame} = require("./late-state");

    const numPlayers = 4;
    const clients: any[] = [];
    for (let i = 0; i < numPlayers; i++) {
        clients.push(Client({numPlayers, game: {...FilmCentenaryGame, seed: "app-profiler"}, multiplayer: Local(), playerID: i.toString()} as any) as any);
    }
    clients.forEach((c) => c.start());
    const master = clients[0].transport.master;
    const {state} = master.storageAPI.fetch(clients[0].matchID, {state: true});
    const late = makeLateGame(state.G, state.ctx, {logLength: 240});

    const container = dom!.window.document.getElementById("root")!;
    const root = createRoot(container);
    let commits = 0;
    let duration = 0;
    const rendered: number[] = [];
    const onRender = (_id: string, _phase: string, actualDuration: number) => {
        commits += 1;
        duration += actualDuration;
        rendered.push(actualDuration);
    };
    const app = (G: any) =>
        React.createElement(React.Profiler, {id: "film-board", onRender},
            React.createElement(FilmCentenaryBoard, boardProps(G, "0")));
    const step = async (G: any) => {
        commits = 0;
        duration = 0;
        rendered.length = 0;
        const t0 = performance.now();
        await act(async () => {
            root.render(app(G));
        });
        const wall = performance.now() - t0;
        return {commits, wallMs: +wall.toFixed(1), actualMs: +duration.toFixed(1), perCommit: stats(rendered)};
    };

    const results: Record<string, any> = {};
    results.mount = await step(late.G);
    results.sameRef = await step(late.G);
    results.deepEqualNewRef = await step(JSON.parse(JSON.stringify(late.G)));
    const moved = JSON.parse(JSON.stringify(late.G));
    moved.pub[0].vp += 1;
    moved.pub[0].resource += 1;
    results.realMove = await step(moved);
    const moved2 = JSON.parse(JSON.stringify(moved));
    moved2.pub[0].vp += 1;
    results.realMove2 = await step(moved2);

    // eslint-disable-next-line no-console
    console.log("APP_PROFILER " + JSON.stringify({board: "film", results}, null, 1));

    await act(async () => {
        root.unmount();
    });
    clients.forEach((c) => c.stop());

    expect(results.mount.commits).toBeGreaterThanOrEqual(1);
    expect(results.realMove.commits).toBeGreaterThan(0);
}, 900000);
