/**
 * Where an Imperial Elegy update spends its time (perf only).
 *
 * The app-level Profiler (`app-profiler.test.tsx`) times one committed update of
 * the real board.  This file splits that commit into the two halves that can be
 * separated without touching `src/`:
 *
 *   hook   `useBoardModel(props)` alone (all derivations, slices included),
 *          rendered into a component that draws nothing
 *   full   the same hook plus `BoardLayout` (the whole SVG map and panels)
 *
 * Both are wrapped in `Profiler`, so `actualMs` is committed React work, not
 * wall clock.  Compare the two to see which half a change is actually helping.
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

const boardProps = (G: any) => ({
    G,
    ctx,
    moves: new Proxy({}, {get: () => () => undefined}),
    events: {},
    undo: () => undefined,
    redo: () => undefined,
    reset: () => undefined,
    matchData: undefined,
    matchID: "perf-hook-vs-layout",
    playerID: "0",
    isActive: true,
    isMultiplayer: true,
    isConnected: true,
    plugins: {},
});

const median = (xs: number[]) => {
    const s = [...xs].sort((a, b) => a - b);
    return +s[Math.floor(s.length / 2)].toFixed(2);
};

maybe("Imperial Elegy: hook-only vs hook+layout commit cost", async () => {
    const {setupImperialElegy} = require("../src/imperialElegy/engine/setup");
    const {redactForView} = require("../src/imperialElegy/engine/privacy");
    const {useBoardModel} = require("../src/imperialElegy/components/useBoardModel");
    const {BoardLayout} = require("../src/imperialElegy/components/BoardLayout");

    const baseG = redactForView(setupImperialElegy(ctx as any, {}), "0", ctx as any);
    const variants = [baseG, baseG, baseG, baseG, baseG].map((G, i) => {
        const next = JSON.parse(JSON.stringify(G));
        next.turn += i > 1 ? 1 : 0;
        return next;
    });

    const measure = async (render: (G: any) => any, first: any) => {
        const container = dom!.window.document.createElement("div");
        dom!.window.document.body.appendChild(container);
        const root = createRoot(container);
        let commits = 0;
        let actual = 0;
        const onRender = (_id: string, _phase: string, duration: number) => {
            commits += 1;
            actual += duration;
        };
        const run = async (G: any, phase: "mount" | "update") => {
            commits = 0;
            actual = 0;
            await act(async () => {
                root.render(React.createElement(React.Profiler, {id: phase, onRender}, render(G)));
            });
            return {commits, ms: +actual.toFixed(2)};
        };
        const mount = await run(first, "mount");
        const updates: number[] = [];
        for (const G of variants.slice(1)) {
            const result = await run(G, "update");
            updates.push(result.ms);
        }
        await act(async () => {
            root.unmount();
        });
        container.remove();
        return {mount, updateMedianMs: median(updates), updates};
    };

    // The component types must be stable: an inline function would give React
    // a new type per render, remounting the whole tree instead of updating it.
    const HookOnlyBoard = ({G}: {G: any}) => {
        useBoardModel(boardProps(G));
        return null;
    };
    const FullBoard = ({G}: {G: any}) => {
        const model = useBoardModel(boardProps(G));
        return React.createElement(BoardLayout, {model});
    };

    const runBoard = async (Board: any, G: any) => {
        const container = dom!.window.document.createElement("div");
        dom!.window.document.body.appendChild(container);
        const root = createRoot(container);
        let commits = 0;
        let actual = 0;
        const onRender = (_id: string, _phase: string, duration: number) => {
            commits += 1;
            actual += duration;
        };
        const run = async (next: any) => {
            commits = 0;
            actual = 0;
            await act(async () => {
                root.render(React.createElement(React.Profiler, {id: "board", onRender},
                    React.createElement(Board, {G: next})));
            });
            return {commits, ms: +actual.toFixed(2)};
        };
        const mount = await run(G);
        const updates: number[] = [];
        for (const next of variants.slice(1)) updates.push((await run(next)).ms);
        await act(async () => {
            root.unmount();
        });
        container.remove();
        return {mount, updateMedianMs: median(updates), updates};
    };

    const hookOnly = await runBoard(HookOnlyBoard, baseG);
    const hookAndLayout = await runBoard(FullBoard, baseG);

    // eslint-disable-next-line no-console
    console.log("IE_SPLIT " + JSON.stringify({
        hookOnly,
        hookAndLayout,
        layoutMs: +(hookAndLayout.updateMedianMs - hookOnly.updateMedianMs).toFixed(2),
    }, null, 1));

    expect(hookAndLayout.updateMedianMs).toBeGreaterThan(0);
}, 900000);
