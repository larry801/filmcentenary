import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import type {Ctx} from "boardgame.io";
import {TrackStrip} from "./TrackStrip";
import {HandChoices} from "./HandChoices";
import {ieStringsFor} from "./i18n";
import {setupImperialElegy} from "../engine/setup";
import type {ImperialElegyState} from "../types";

const makeGame = (): ImperialElegyState => setupImperialElegy({
  random: {Die: () => 3, Number: () => 0.5, Shuffle: (items: unknown[]) => items},
  events: {setActivePlayers: () => {}, setPhase: () => {}, endGame: () => {}, endTurn: () => {}},
  turn: 1,
  phase: "prep",
} as unknown as Ctx);

describe("Imperial Elegy interface polish", () => {
  test("the track strip names and colour-marks the acting power while keeping its code text", () => {
    const G = makeGame();
    const html = renderToStaticMarkup(
      <TrackStrip
        G={G}
        viewer="GE"
        active="GE"
        phase="prep"
        war={null}
        gw={null}
        cp={4}
        cpBudget={() => 4}
        locale="zh_CN"
        t={ieStringsFor("zh_CN")}
      />,
    );
    expect(html).toContain('data-testid="ie-track-step-power"');
    expect(html).toContain('data-power="GE"');
    expect(html).toContain('aria-label="当前行动方：德国"');
    expect(html).toContain("--ie-actor-color:var(--ie-power-ge)");
    expect(html).toContain('class="ie-track-step-power-pip"');
  });

  test("optional random discards are secondary buttons, not competing primary CTAs", () => {
    const G = makeGame();
    const me = G.powers.GE;
    expect(me.hand.length).toBeGreaterThan(0);
    const html = renderToStaticMarkup(
      <HandChoices
        viewer="GE"
        me={me}
        locale="zh_CN"
        t={ieStringsFor("zh_CN")}
        phase="prep"
        canPhaseAct
        hand={me.hand}
        ngChoices={[]}
        doAction={() => undefined}
        moves={{}}
      />,
    );
    const discardTag = html.match(/<button[^>]*data-testid="ie-discard-random"[^>]*>/)?.[0] ?? "";
    expect(discardTag).toContain('class="ie-btn secondary"');
    expect(html).toContain('data-testid="ie-stability-discard"');
  });

  test("segmented map views show pressed state and the menu keeps seat names accessible", () => {
    const styles = (file: string) => readFileSync(join(__dirname, "styles", file), "utf8");
    const mapCss = styles("50-map.css");
    const archiveCss = styles("70-archive.css");
    expect(mapCss).toContain('.ie-map-views .ie-view-chip[aria-pressed="true"]');
    expect(archiveCss).not.toContain(".ie-track-menu :is(.ie-seat-index, .ie-seat-state, .ie-seat-figures) { display: none; }");
    expect(archiveCss).toContain(".ie-track-menu :is(.ie-seat-index, .ie-seat-state)");
  });
});
