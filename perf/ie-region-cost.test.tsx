/**
 * Per-region cost of an Imperial Elegy board update (perf only).
 *
 * `BoardLayout` renders several independent regions (map, orders, war, hand,
 * reference, player mat, track strip, turn panel).  This times each one on its
 * own with the same model, so an optimisation can target the region that
 * actually costs the update instead of the whole layout.
 *
 * Run with a production React build, which is what the shipped bundle uses:
 *
 *   NODE_ENV=production npx jest --config perf/jest.config.js perf/ie-region-cost.test.tsx
 *
 * `React.Profiler` is a no-op in production, so the harness times the
 * synchronous commit (`flushSync`) instead; a development build is 5-10x
 * slower and its numbers do not describe a player's update.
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
(global as any).IS_REACT_ACT_ENVIRONMENT = false;

/* eslint-disable @typescript-eslint/no-var-requires */
const React = require("react");
const {createRoot} = require("react-dom/client");
const {flushSync} = require("react-dom");
// A commit has to be synchronous in both React modes: `act` is a development
// export, and `flushSync` is the one API that flushes a root in production.
const commit = (render: () => void) => flushSync(render);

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
    matchID: "perf-regions",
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

maybe("per-region committed cost of one board update", async () => {
    const {setupImperialElegy} = require("../src/imperialElegy/engine/setup");
    const {redactForView} = require("../src/imperialElegy/engine/privacy");
    const {useBoardModel} = require("../src/imperialElegy/components/useBoardModel");
    const layout = require("../src/imperialElegy/components/BoardLayout");
    const {MapPanel} = require("../src/imperialElegy/components/MapPanel");
    const {TurnPanel} = require("../src/imperialElegy/components/TurnPanel");
    const {PlayerMat} = require("../src/imperialElegy/components/PlayerMat");
    const {TrackStrip} = require("../src/imperialElegy/components/TrackStrip");
    const {LogList} = require("../src/imperialElegy/components/LogList");

    const G = redactForView(setupImperialElegy(ctx as any, {}), "0", ctx as any);
    const next = JSON.parse(JSON.stringify(G));
    next.cpRemaining += 1;
    next.turn += 1;

    const regions: Array<[string, (m: any) => any]> = [
        ["MapPanel", (m) => React.createElement(MapPanel, {
            G: m.G, selected: m.selected, onSelect: m.onSelect, targets: m.mapTargets,
            focusedTarget: m.mapFocusedTarget, locale: m.locale, t: m.t, mapHint: m.mapHint,
            modePill: m.modePill, viewer: m.viewer, view: m.mapView, art: m.tableArt,
            onViewChange: m.setMapView, onArtChange: m.setTableArt, onOpenReference: m.onOpenReference,
        })],
        ["TurnPanel", (m) => React.createElement(TurnPanel, {
            locale: m.locale, t: m.t, cp: m.cpBudget(), phaseActions: m.phaseActions,
            phaseLabel: m.t.phaseLabel ?? "", activeLabel: m.t.active ?? "",
            turn: m.G.turn, summary: m.dockSummary, nextSteps: m.dockNextSteps,
            hasDecision: false, decisionOnlyOnPhone: false, decisionBadge: false,
            confirmActions: m.confirmActions, tabs: {action: null, war: null, log: null},
        })],
        ["PlayerMat", (m) => React.createElement(PlayerMat, m.core)],
        ["TrackStrip", (m) => React.createElement(TrackStrip, m.core)],
        ["OrdersRegion", (m) => React.createElement(layout.OrdersRegion, m.orders)],
        ["WarRegion", (m) => React.createElement(layout.WarRegion, {...m.war, locale: m.locale, t: m.t})],
        ["HandRegion", (m) => React.createElement(layout.HandRegion, {...m.hand, locale: m.locale, t: m.t})],
        ["ReferenceRegion", (m) => React.createElement(layout.ReferenceRegion, m.reference)],
        ["LogList", (m) => React.createElement(LogList, {entries: (m.G.log ?? []).slice(-40).reverse(), locale: m.locale})],
    ];

    const results: Record<string, {mountMs: number; updateMedianMs: number}> = {};
    for (const [name, element] of regions) {
        const container = dom!.window.document.createElement("div");
        dom!.window.document.body.appendChild(container);
        const root = createRoot(container);
        let actual = 0;
        const onRender = (_id: string, _phase: string, duration: number) => {
            actual += duration;
        };
        // The host owns the hook, so the update is a real re-render with a new
        // `G` (not a repeated render of the same model, which would measure
        // nothing).  The profiler wraps the region only; the hook's own cost is
        // measured separately by `ie-hook-vs-layout`.
        // React's `Profiler` is a no-op in a production build, so the harness
        // measures the synchronous commit's wall time; run it with
        // NODE_ENV=production to get the numbers a player's bundle would see.
        const Host = ({G: state}: {G: any}) => {
            const m = useBoardModel(boardProps(state));
            return element(m);
        };
        const step = (state: any) => {
            const started = performance.now();
            commit(() => {
                root.render(React.createElement(Host, {G: state}));
            });
            actual = performance.now() - started;
            return +actual.toFixed(2);
        };
        const mountMs = await step(G);
        const samples: number[] = [];
        for (let i = 0; i < 6; i += 1) samples.push(step(i % 2 === 0 ? next : G));
        commit(() => {
            root.unmount();
        });
        container.remove();
        results[name] = {mountMs, updateMedianMs: median(samples)};
    }

    // Whole layout, for the same machine and the same five updates.
    const container = dom!.window.document.createElement("div");
    dom!.window.document.body.appendChild(container);
    const root = createRoot(container);
    let actual = 0;
    const onRender = (_id: string, _phase: string, duration: number) => {
        actual += duration;
    };
    const Board = ({G: state}: {G: any}) => {
        const m = useBoardModel(boardProps(state));
        return React.createElement(layout.BoardLayout, {model: m});
    };
    const step = (state: any) => {
        const started = performance.now();
        commit(() => {
            root.render(React.createElement(Board, {G: state}));
        });
        actual = performance.now() - started;
        return +actual.toFixed(2);
    };
    const mountMs = step(G);
    const samples: number[] = [];
    for (let i = 0; i < 5; i += 1) samples.push(step(next));
    commit(() => {
        root.unmount();
    });
    const all = {mountMs, updateMedianMs: median(samples)};

    container.remove();

    // eslint-disable-next-line no-console
    console.log("IE_REGIONS " + JSON.stringify({regions: results, layout: all}, null, 1));

    expect(Object.keys(results).length).toBe(regions.length);
}, 900000);
