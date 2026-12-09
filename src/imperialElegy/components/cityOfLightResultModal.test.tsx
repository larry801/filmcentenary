/**
 * The City of Light result dialog shows the part the table asked for: the raw
 * die, the CP forgone, the modified result next to the turn it was compared
 * against, and whether the point was gained.  It is a dismissible report, so it
 * has a close control and does not trap the reader like a required decision.
 */
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import type {CityOfLightReport} from "../types";
import {CityOfLightResultModal} from "./CityOfLightResultModal";
import {ieT} from "./i18n";

const report = (over: Partial<CityOfLightReport> = {}): CityOfLightReport => ({
  id: "city-of-light-3-42",
  power: "FR",
  roll: 6,
  drm: 3,
  total: 3,
  turn: 3,
  gained: true,
  pointsBefore: 2,
  points: 3,
  ...over,
});

const render = (over: Partial<CityOfLightReport> = {}, open = true): string =>
  renderToStaticMarkup(React.createElement(CityOfLightResultModal, {
    report: report(over),
    open,
    locale: "zh_CN",
    t: ieT(),
    onClose: () => undefined,
  }));

describe("the City of Light result dialog", () => {
  test("is a dismissible dialog and names the card", () => {
    const html = render();
    expect(html).toContain('data-testid="ie-city-of-light-modal"');
    expect(html).toContain('data-testid="ie-city-of-light-backdrop"');
    expect(html).toContain('data-dismissible="true"');
    expect(html).toContain('data-testid="ie-city-of-light-close"');
    expect(html).toContain('data-testid="ie-city-of-light-dismiss"');
    expect(html).toContain("光之城");
    expect(html).toContain("法国");
  });

  test("states the reported roll: raw die, CP forgone, modified result and turn", () => {
    const html = render();
    expect(html).toMatch(/ie-city-of-light-roll[^>]*>6</);
    expect(html).toMatch(/ie-city-of-light-drm[^>]*>-3</);
    expect(html).toMatch(/ie-city-of-light-total[^>]*>3</);
    expect(html).toMatch(/ie-city-of-light-turn[^>]*>T3</);
    expect(html).toMatch(/ie-city-of-light-points[^>]*>3 \/ 6</);
    // The printed comparison is written out, not left to the reader.
    expect(html).toMatch(/ie-city-of-light-compare[^>]*>3 ≤ T3：得分</);
    expect(html).toContain("获得 1 点“光之城”");
  });

  test("a miss says no point was gained", () => {
    const html = render({roll: 5, drm: 0, total: 5, turn: 2, gained: false, pointsBefore: 2, points: 2});
    expect(html).toContain("未获得点数");
    expect(html).toMatch(/ie-city-of-light-compare[^>]*>5 ≤ T2：不得分</);
    expect(html).not.toContain("ie-city-of-light-cap");
  });

  test("a scoring roll at the cap does not claim a point that was not added", () => {
    const html = render({total: 1, gained: true, pointsBefore: 6, points: 6});
    expect(html).toContain("已达牌面上限：未增加点数");
    expect(html).toContain('data-testid="ie-city-of-light-cap"');
    expect(html).toMatch(/ie-city-of-light-points[^>]*>6 \/ 6</);
  });

  test("renders nothing when closed", () => {
    expect(render({}, false)).toBe("");
  });
});
