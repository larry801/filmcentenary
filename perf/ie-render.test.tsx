/**
 * Imperial Elegy rendering perf smoke (not part of `yarn test`; `perf/` has
 * its own jest config). Measures `redactForView` cost + reference stability
 * (reuseStable) and server-render cost of the 2D `IEMap` for a fresh state.
 * Output-equivalence is covered by the IE unit suites; this tracks cost shape.
 */
import React from "react";
import {renderToString} from "react-dom/server";
import {setupImperialElegy} from "../src/imperialElegy/engine/setup";
import {redactForView} from "../src/imperialElegy/engine/privacy";
import {IEMap} from "../src/imperialElegy/components/map";

const ctx: any = {numPlayers: 6, turn: 1, phase: "impulse", currentPlayer: "0", activePlayers: {}, numMoves: 0, playOrder: [], playOrderPos: 0, playerID: "0", random: {Die: (sides: number) => 1 + Math.floor(Math.random() * sides), Number: () => 0.5, Shuffle: (x: any[]) => x, Seed: 0}};

const freshG = () => setupImperialElegy(ctx, {});

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };

it("redactForView cost + reference stability", () => {
    const G = freshG();
    // warm
    for (let i = 0; i < 5; i++) redactForView(G, "0", ctx);
    const samples: number[] = [];
    for (let i = 0; i < 25; i++) { const t0 = performance.now(); redactForView(G, "0", ctx); samples.push(performance.now() - t0); }
    const a = redactForView(G, "0", ctx);
    const b = redactForView(G, "0", ctx);
    // eslint-disable-next-line no-console
    console.log(JSON.stringify({label: "IE redactForView", medianMs: +median(samples).toFixed(3), identityStableWhenUnchanged: a === b, spacesStable: a.spaces === b.spaces, unitsStable: a.units === b.units}));
    expect(a).toBe(b); // reuseStable: unchanged state -> same reference
    expect(JSON.stringify(a)).toBe(JSON.stringify(redactForView(G, "0", ctx)));
});

it("IEMap server render cost (fresh)", () => {
    const G = redactForView(freshG(), "0", ctx);
    const renderOnce = () => renderToString(<IEMap G={G} selected={null} onSelect={() => undefined} targets={[]} locale="en"/>);
    renderOnce(); // warm
    const samples: number[] = [];
    for (let i = 0; i < 5; i++) { const t0 = performance.now(); renderOnce(); samples.push(performance.now() - t0); }
    // eslint-disable-next-line no-console
    console.log(JSON.stringify({label: "IE render IEMap fresh", medianMs: +median(samples).toFixed(1), samples: samples.map(x => +x.toFixed(1))}));
    expect(samples.length).toBe(5);
});
