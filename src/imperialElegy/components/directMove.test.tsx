/**
 * The sheet's direct counter picking: with `directMove` set, one of the seat's
 * counters carries the unit ids it stands for and answers a click; without it,
 * the counter layer stays the decorative art it has always been.
 */
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {IEMap} from "./map";
import {createSpaceStates} from "../constant/spaces";
import type {ImperialElegyState, Unit} from "../types";

const army: Unit = {
  id: "ge-1",
  kind: "army",
  owner: "GE",
  steps: 2,
  space: "berlin",
  flags: {},
} as Unit;

const state = (): ImperialElegyState => ({
  spaces: createSpaceStates(),
  units: {"ge-1": army},
  persistent: {},
} as unknown as ImperialElegyState);

const map = (directMove: {power: "GE" | "FR"; onPick: (space: string, ids: string[]) => void} | null): string =>
  renderToStaticMarkup(
    <IEMap
      G={state()}
      selected={null}
      onSelect={() => undefined}
      targets={[]}
      locale="zh_CN"
      directMove={directMove}
    />,
  );

describe("direct counter picking on the sheet", () => {
  test("counters stay decorative until the mode is on", () => {
    const html = map(null);
    expect(html).not.toContain("data-unit-ids");
    expect(html).not.toContain("ie-map-token-hit");
  });

  test("an own counter becomes a button that names its units", () => {
    const html = map({power: "GE", onPick: () => undefined});
    expect(html).toMatch(/data-unit-ids="ge-1"/);
    expect(html).toMatch(/role="button"/);
    expect(html).toContain("ie-map-token-hit");
  });

  test("another power's counter does not answer the click", () => {
    const html = map({power: "FR", onPick: () => undefined});
    expect(html).not.toContain("data-unit-ids");
    expect(html).not.toContain("ie-map-token-hit");
  });
});
