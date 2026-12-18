/**
 * Imperial Elegy sheet map: what a pan hands to React (perf only, needs jsdom).
 *
 * The map used to call `setView` on every pointer move, so a drag re-rendered
 * 145 markers, 340 frontier lines and the label layer once per event (and
 * `pointerenter` over each marker opened the hover card, whose anchor probe
 * forced layout).  It now writes the board group's `transform` straight into the
 * DOM (one frame at a time) and commits the view to React at most every
 * `GESTURE_COMMIT_MS`, once again at pointerup.
 *
 * This file pins that shape:
 *   1. during a press the DOM moves every frame while React commits at the
 *      throttle cadence, not once per pointer move,
 *   2. entering a space during the press opens no card,
 *   3. the release leaves the last frame on screen (no snap-back) and the
 *      `data-k` chip agrees with the transform.
 *
 * `act` is a development export; without it the events are dispatched bare and
 * React logs its "not wrapped in act" warning, which does not affect any
 * assertion here.  Run:
 *
 *   npx jest --config perf/jest.config.js perf/ie-map-pan.test.tsx
 *
 * jsdom is not a project dependency: `npm i --no-save jsdom@24.1.3`.
 */
let JSDOM: any = null;
try {
    JSDOM = require("jsdom").JSDOM;
} catch {
    // handled below
}
const maybe = JSDOM ? it : it.skip;
const dom: any = JSDOM
    ? new JSDOM("<!doctype html><html><body><div id=\"root\"></div></body></html>", {
        pretendToBeVisual: true,
        url: "http://localhost/",
    })
    : null;
/** The jsdom window, module-scoped so the event helpers can reach its classes. */
const win: any = dom ? dom.window : null;

if (dom) {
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

    // jsdom has no `PointerEvent`; React 19's root handlers key off the DOM
    // event and read `pointerId`/`pointerType`, which a MouseEvent subclass
    // carries fine.
    if (typeof win.PointerEvent !== "function") {
        class PointerEventShim extends win.MouseEvent {
            pointerId: number;
            pointerType: string;
            isPrimary: boolean;
            constructor(type: string, params: any = {}) {
                super(type, params);
                this.pointerId = params.pointerId ?? 1;
                this.pointerType = params.pointerType ?? "mouse";
                this.isPrimary = params.isPrimary ?? true;
            }
        }
        (win as any).PointerEvent = PointerEventShim;
        (global as any).PointerEvent = PointerEventShim;
    }

    // jsdom measures every element as 0x0.  The map's pan divides by the fitted
    // board scale, so with a zero rect `fit` is 0 and the view never moves: the
    // old code would pass this test for the wrong reason.  Give the SVG a real
    // size (the sheet fits a 960x600 box exactly at k=1).
    const rect = {x: 0, y: 0, left: 0, top: 0, width: 960, height: 600, right: 960, bottom: 600};
    (win.Element.prototype as any).getBoundingClientRect = function () {
        return {...rect, toJSON: () => rect};
    };
    // `cardPoint`'s `coveredRight` probe: jsdom returns null and logs a
    // "not implemented" error, which the map already treats as "no occlusion".
    (win.document as any).elementFromPoint = () => null;
}

(global as any).IS_REACT_ACT_ENVIRONMENT = true;

/* eslint-disable @typescript-eslint/no-var-requires */
const React = require("react");
const {createRoot} = require("react-dom/client");

/** The board group: the single `<g>` directly under the map's `<svg>` carries the view. */
const boardGroup = (container: Element): Element | null => container.querySelector("svg.ie-map > g");

/** One real animation frame, so the map's coalesced DOM write can land. */
const nextFrame = (): Promise<void> => new Promise((resolve) => {
    if (typeof win.requestAnimationFrame === "function") win.requestAnimationFrame(() => resolve());
    else setTimeout(resolve, 16);
});

/** Run a dispatch, then let a frame pass (inside `act` when the build exports it). */
const step = async (run: () => void): Promise<void> => {
    const act = (React as any).act as ((cb: () => Promise<void>) => Promise<void>) | undefined;
    const body = async () => {
        run();
        await nextFrame();
    };
    if (act) await act(body);
    else await body();
};

const pointer = (type: string, target: EventTarget, x: number, y: number) => {
    target.dispatchEvent(new win.PointerEvent(type, {
        bubbles: true, cancelable: true, clientX: x, clientY: y,
        pointerId: 1, pointerType: "mouse", button: 0, buttons: 1,
    }));
};

/**
 * A hover, the way React synthesises one: `onPointerEnter` rides `pointerover`
 * with a `relatedTarget` outside the element.
 */
const hover = (target: EventTarget) => {
    target.dispatchEvent(new win.PointerEvent("pointerover", {
        bubbles: true, cancelable: false, relatedTarget: win.document.body,
        pointerId: 1, pointerType: "mouse",
    }));
};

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

maybe("a pan moves the DOM every frame and costs no render between press and release", async () => {
    const {setupImperialElegy} = require("../src/imperialElegy/engine/setup");
    const {redactForView} = require("../src/imperialElegy/engine/privacy");
    const {IEMap} = require("../src/imperialElegy/components/map");

    const G = redactForView(setupImperialElegy(ctx as any, {}), "0", ctx as any);

    // `Profiler` counts commits of the map's own subtree, which is what a
    // `setView` per pointer move used to force; a counter on the wrapper would
    // only see the wrapper (its state lives inside `IEMap`).
    let renders = 0;
    const onRender = () => { renders += 1; };
    const Map = () => React.createElement(React.Profiler, {id: "ie-map-pan", onRender},
        React.createElement(IEMap, {
            G, selected: null, onSelect: () => undefined, targets: [], locale: "en",
        }));

    const container = dom!.window.document.createElement("div");
    dom!.window.document.body.appendChild(container);
    const root = createRoot(container);
    await step(() => root.render(React.createElement(Map)));
    const svg: any = container.querySelector("svg.ie-map")!;
    const group = boardGroup(container)!;
    expect(group).not.toBeNull();

    // At k=1 the view is clamped to the sheet, so a pan has nowhere to go:
    // zoom in first, with the wheel (the same live path a pinch uses).
    for (let i = 0; i < 3; i += 1) {
        await step(() => svg.dispatchEvent(new win.WheelEvent("wheel", {
            bubbles: true, cancelable: true, deltaY: -100, clientX: 480, clientY: 300,
        })));
    }
    expect(Number(svg.getAttribute("data-k"))).toBeGreaterThan(1);

    const rendersBefore = renders;
    const perStep: number[] = [];
    const mark = () => perStep.push(renders);
    const transforms: string[] = [];
    await step(() => pointer("pointerdown", svg, 500, 400));
    mark();
    for (let i = 1; i <= 10; i += 1) {
        await step(() => pointer("pointermove", svg, 500 - i * 12, 400 - i * 8));
        transforms.push(group.getAttribute("transform") ?? "");
        mark();
    }
    const lastLive = transforms[transforms.length - 1];
    // Renders per step: the press (which may also absorb the tail of the wheel
    // zoom's throttled commit) is index 0; every pan move after it must be 0.
    const perStepDeltas = perStep.map((v, i) => v - (i === 0 ? rendersBefore : perStep[i - 1]));
    // eslint-disable-next-line no-console
    console.log(JSON.stringify({label: "IE map pan: renders per step", perStepDeltas}));
    await step(() => pointer("pointerup", svg, 500 - 12 * 10, 400 - 8 * 10));
    const afterRelease = group.getAttribute("transform");

    // Every move reached the DOM; a pan changes no `view.k`, so nothing the
    // render draws depends on it and the ten moves cost no render at all.  The
    // press (`setDragging(true)`, the hover clears) and the release are the
    // only commits, and the pan moves between them are all zero.
    expect(new Set(transforms.filter(Boolean)).size).toBeGreaterThan(1);
    expect(perStepDeltas.slice(1).every((delta) => delta === 0)).toBe(true);
    expect(renders - rendersBefore).toBeLessThanOrEqual(5);

    // No snap-back: the release leaves the last frame, and the `data-k` chip
    // agrees with the scale in the transform.
    expect(afterRelease).toEqual(lastLive);
    const k = Number(svg.getAttribute("data-k"));
    const scale = Number((afterRelease ?? "").match(/scale\(([^)]+)\)/)?.[1]);
    expect(Math.abs(scale - k)).toBeLessThan(0.01);

    await step(() => root.unmount());
    container.remove();
}, 900000);

maybe("entering a space during a press opens no card", async () => {
    const {setupImperialElegy} = require("../src/imperialElegy/engine/setup");
    const {redactForView} = require("../src/imperialElegy/engine/privacy");
    const {IEMap} = require("../src/imperialElegy/components/map");

    const G = redactForView(setupImperialElegy(ctx as any, {}), "0", ctx as any);
    const container = dom!.window.document.createElement("div");
    dom!.window.document.body.appendChild(container);
    const root = createRoot(container);
    await step(() => root.render(React.createElement(IEMap, {
        G, selected: null, onSelect: () => undefined, targets: [], locale: "en",
    })));
    const svg: any = container.querySelector("svg.ie-map")!;
    const berlin: any = container.querySelector('[data-testid="ie-space-berlin"]')!;
    expect(berlin).not.toBeNull();
    const card = () => container.querySelector(".ie-stack-popover-anchor");

    // A hover with no press still opens the card, so the guard is specific to
    // the gesture rather than "hover is dead".
    await step(() => hover(berlin));
    expect(card()).not.toBeNull();

    // With a press down, entering Berlin must not open a card: a pan crosses
    // dozens of markers and each open was a render plus a forced layout.
    await step(() => pointer("pointerdown", svg, 400, 300));
    await step(() => hover(berlin));
    await step(() => pointer("pointerup", svg, 400, 300));
    expect(card()).toBeNull();

    await step(() => root.unmount());
    container.remove();
}, 900000);
