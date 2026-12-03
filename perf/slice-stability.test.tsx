/**
 * Which board-model members change identity between two renders of the same
 * state (perf only).
 *
 * `sliceModel` hands each layout region a plain slice object.  If every member
 * in a slice is `Object.is`-equal to the previous render's, the region can be
 * memoised and skip its whole subtree.  This reports the members that are
 * rebuilt anyway, so an optimisation targets a real churn point instead of a
 * guess.
 *
 * Development-mode harness: it reports *which* members are rebuilt, not how
 * long they take, so `NODE_ENV` does not change what it means.
 *
 * Run: npx jest --config perf/jest.config.js perf/slice-stability.test.tsx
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
    random: {Die: () => 3, Number: () => 0.5, Shuffle: (x: any[]) => x, Seed: 1},
};

// boardgame.io's `WrappedBoard` hands the board the *same* `moves` proxy on
// every render; a fresh one here would make derived callbacks look unstable for
// reasons the real client never produces.
const moves = new Proxy({}, {get: () => () => undefined});
const props = (G: any) => ({
    G,
    ctx,
    moves,
    events: {},
    undo: () => undefined,
    redo: () => undefined,
    reset: () => undefined,
    matchData: undefined,
    matchID: "perf-slices",
    playerID: "0",
    isActive: true,
    isMultiplayer: true,
    isConnected: true,
    plugins: {},
});

maybe("board model: member identity between two renders of one state", async () => {
    const {setupImperialElegy} = require("../src/imperialElegy/engine/setup");
    const {redactForView} = require("../src/imperialElegy/engine/privacy");
    const {useBoardModel} = require("../src/imperialElegy/components/useBoardModel");

    const G = redactForView(setupImperialElegy(ctx as any, {}), "0", ctx as any);
    const seen: Array<Record<string, unknown>> = [];
    const Probe = ({model}: {model: any}) => {
        seen.push(model);
        return null;
    };
    const Container = () => React.createElement(Probe, {model: useBoardModel(props(G))});

    const container = dom!.window.document.createElement("div");
    dom!.window.document.body.appendChild(container);
    const root = createRoot(container);
    const step = async () => {
        await act(async () => {
            root.render(React.createElement(Container));
        });
    };
    await step();
    await step();
    await act(async () => {
        root.unmount();
    });
    container.remove();

    const before = seen[0];
    const after = seen[1];
    const changed: Record<string, string[]> = {};
    for (const [key, value] of Object.entries(after)) {
        if (!Object.is(value, before[key])) {
            const type = value === null ? "null" : Array.isArray(value) ? "array" : typeof value;
            (changed[type] ??= []).push(key);
        }
    }
    // eslint-disable-next-line no-console
    console.log("SLICE_STABILITY " + JSON.stringify({
        members: Object.keys(after).length,
        changed: Object.fromEntries(Object.entries(changed).map(([k, v]) => [k, v.sort()])),
    }, null, 1));

    expect(seen.length).toBeGreaterThanOrEqual(2);
}, 900000);
