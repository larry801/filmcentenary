/**
 * Where an Imperial Elegy map update goes (perf only, production React).
 *
 * `ie-region-cost` shows the map is the only region that costs a meaningful
 * share of an update.  This splits it further: the SVG marker loop, the label
 * placement pass (`placeLabels`), the connection layer, and the marker-radius
 * pass (`shrinkMarkers`).  Run with `NODE_ENV=production` for the numbers a
 * player's bundle sees:
 *
 *   NODE_ENV=production npx jest --config perf/jest.config.js perf/ie-map-cost.test.tsx
 *
 * The production flag matters: a development React build is 5-10x slower here
 * and its numbers do not describe the bundle a player loads.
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

/* eslint-disable @typescript-eslint/no-var-requires */
const React = require("react");
const {createRoot} = require("react-dom/client");
const {flushSync} = require("react-dom");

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

const median = (xs: number[]) => {
    const s = [...xs].sort((a, b) => a - b);
    return +s[Math.floor(s.length / 2)].toFixed(2);
};

maybe("map update: the parts that recompute on a move", () => {
    const {setupImperialElegy} = require("../src/imperialElegy/engine/setup");
    const {redactForView} = require("../src/imperialElegy/engine/privacy");
    const {IEMap} = require("../src/imperialElegy/components/map");
    const geometry = require("../src/imperialElegy/components/map-geometry");
    const {SPACES, SPACE_IDS} = require("../src/imperialElegy/constant/spaces");
    const {markerRadius} = require("../src/imperialElegy/components/printedStyle");

    const G = redactForView(setupImperialElegy(ctx as any, {}), "0", ctx as any);
    const next = JSON.parse(JSON.stringify(G));
    next.cpRemaining += 1;
    next.turn += 1;

    const props = (state: any) => ({
        G: state, selected: null, onSelect: () => undefined, targets: [], locale: "en",
    });

    const container = dom!.window.document.createElement("div");
    dom!.window.document.body.appendChild(container);
    const root = createRoot(container);
    const step = (state: any) => {
        const started = performance.now();
        flushSync(() => {
            root.render(React.createElement(IEMap, props(state)));
        });
        return +(performance.now() - started).toFixed(2);
    };
    const mountMs = step(G);
    const samples: number[] = [];
    for (let i = 0; i < 7; i += 1) samples.push(step(i % 2 === 0 ? next : G));
    flushSync(() => {
        root.unmount();
    });

    // The pure passes, on the same data, so the component number can be read
    // against its parts.
    const points = SPACE_IDS.map((id: string) => ({
        id, x: SPACES[id].x, y: SPACES[id].y, radius: markerRadius(SPACES[id]),
    }));
    let t0 = performance.now();
    for (let i = 0; i < 20; i += 1) geometry.shrinkMarkers(points);
    const shrinkMs = +((performance.now() - t0) / 20).toFixed(3);

    const requests = SPACE_IDS.flatMap((id: string) => {
        const space = SPACES[id];
        return [{id, x: space.x, y: space.y + 90, text: id, priority: 100}];
    });
    const obstacles = SPACE_IDS.map((id: string) => {
        const space = SPACES[id];
        return {id, x: space.x - 60, y: space.y - 60, width: 120, height: 120};
    });
    t0 = performance.now();
    for (let i = 0; i < 20; i += 1) geometry.placeLabels(requests, 12, {always: new Set(), limit: 60, obstacles});
    const labelsMs = +((performance.now() - t0) / 20).toFixed(3);

    // eslint-disable-next-line no-console
    console.log("IE_MAP_COST " + JSON.stringify({
        mountMs,
        updateMedianMs: median(samples),
        samples,
        pureMs: {shrinkMarkers: shrinkMs, placeLabels: labelsMs},
        nodes: container.querySelectorAll("*").length,
    }, null, 1));

    container.remove();
    expect(samples.length).toBe(7);
}, 900000);
