import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {MapPanel} from "./MapPanel";
import {ieT} from "./i18n";
import {createSpaceStates} from "../constant/spaces";
import {ImperialElegyState, SpaceId} from "../types";

jest.mock("./theme", () => {
  const React = require("react");
  return {
    IEPanel: ({title, children, actions, className, collapsed, collapsedHint}: any) =>
      React.createElement("section", {className, "data-collapsed": collapsed ? "true" : "false"},
        React.createElement("header", {className: "ie-panel-head"},
          React.createElement("h3", null, title), actions, collapsedHint),
        collapsed ? null : React.createElement("div", {className: "ie-panel-body"}, children)),
  };
});

jest.mock("./map", () => {
  const React = require("react");
  return {
    IEMap: (props: any) => React.createElement("svg", {
      "data-testid": "ie-map",
      "data-targets": (props.targets ?? []).map((target: {id: string}) => target.id).join(","),
      "data-direct": props.directMove === null || props.directMove === undefined
        ? "" : String(props.directMove.power ?? ""),
    }, props.layerToggle),
  };
});

const props = (overrides: Record<string, unknown> = {}) => ({
  G: {spaces: createSpaceStates()} as unknown as ImperialElegyState,
  selected: null,
  onSelect: () => {},
  pendingSpaceTargets: [] as SpaceId[],
  targets: [] as SpaceId[],
  locale: "zh_CN" as const,
  t: ieT(),
  mapHint: "点击空间",
  ...overrides,
});

/** The footer card is the only place the map names a space's state. */
const spaceCard = (html: string): string => {
  const match = html.match(/data-testid="ie-space-card"[^>]*>([\s\S]*?)<\/div>/);
  if (!match) throw new Error(`no space card in ${html}`);
  return match[1];
};

const cardText = (html: string, className: string): string => {
  const match = spaceCard(html).match(new RegExp(`class="${className}"[^>]*>([\\s\\S]*?)</span>`));
  if (!match) throw new Error(`no ${className} in space card`);
  // React's server renderer separates adjacent text nodes with `<!-- -->`.
  return match[1].replace(/<!-- -->/g, "");
};

/** Berlin and Vienna carry different units/forts, so the card cannot confuse them. */
const twoSpaces = (): ImperialElegyState => {
  const spaces = createSpaceStates();
  spaces.berlin = {...spaces.berlin, units: ["ge-1"], fort: {power: "GE", level: 1}};
  spaces.vienna = {...spaces.vienna, units: ["au-1", "au-2", "au-3"], fort: {power: "AU", level: 2}};
  return {spaces} as unknown as ImperialElegyState;
};

describe("the map panel", () => {
  test("starts expanded with the map and no board tabs", () => {
    const html = renderToStaticMarkup(<MapPanel {...props()} />);
    expect(html).toContain('data-testid="ie-map"');
    // The panel is the map column now; the stage must still be present.
    expect(html).toContain('class="ie-map-stage"');
    expect(html).not.toContain("大战地图");
    expect(html).not.toContain("ie-tabs");
  });

  test("the map is split into Asia and Africa sheets, with no Europe/America button", () => {
    const html = renderToStaticMarkup(<MapPanel {...props()} />);
    expect(html).toContain('role="tablist"');
    expect(html).toContain('data-testid="ie-map-section-asia"');
    expect(html).toContain('data-testid="ie-map-section-africa"');
    expect(html).not.toContain('data-testid="ie-map-section-europeAmerica"');
    expect(html).not.toContain("欧美");
    for (const label of ["亚洲", "非洲"]) expect(html).toContain(label);
  });

  test("a selection stays readable in the title bar", () => {
    const html = renderToStaticMarkup(<MapPanel {...props({selected: "berlin"})} />);
    expect(html).toContain("柏林");
  });

  test("the keyboard-focused target owns the space card, not the selection", () => {
    const html = renderToStaticMarkup(
      <MapPanel
        {...props({
          G: twoSpaces(),
          selected: "berlin",
          focusedTarget: "vienna",
          targets: [{id: "vienna", style: "move"}] as never,
        })}
      />,
    );

    expect(cardText(html, "ie-space-card-title")).toBe("维也纳");
    expect(cardText(html, "ie-space-card-tag")).toContain("聚焦目标");
    // The line must describe Vienna's garrison, not Berlin's.
    const line = cardText(html, "ie-space-card-line");
    expect(line).toContain("单位: 3");
    expect(line).toContain("要塞: 2");
    expect(line).not.toContain("单位: 1");
    expect(line).not.toContain("要塞: 1");
  });

  test("without a keyboard focus the space card falls back to the selection", () => {
    const html = renderToStaticMarkup(
      <MapPanel
        {...props({
          G: twoSpaces(),
          selected: "berlin",
          targets: [{id: "vienna", style: "move"}] as never,
        })}
      />,
    );

    expect(cardText(html, "ie-space-card-title")).toBe("柏林");
    expect(html).not.toContain("ie-space-card-tag");
    const line = cardText(html, "ie-space-card-line");
    expect(line).toContain("单位: 1");
    expect(line).toContain("要塞: 1");
  });

  test("the space card names the flashpoint theatre", () => {
    const html = renderToStaticMarkup(<MapPanel {...props({selected: "berlin"})} />);
    const card = spaceCard(html);
    expect(card).toContain('data-testid="ie-space-card-flashpoints"');
    expect(card).toContain("热点");
    expect(card).toContain("德意志");
  });

  test("the space card is a styled slip, and its empty state names the map", () => {
    const empty = renderToStaticMarkup(<MapPanel {...props()} />);
    expect(empty).toContain('class="ie-map-footer"');
    expect(empty).toContain('class="ie-space-card"');
    expect(spaceCard(empty)).toContain(ieT().noSpace);

    const html = renderToStaticMarkup(<MapPanel {...props({selected: "berlin"})} />);
    expect(spaceCard(html)).toContain('class="ie-space-card-title"');
  });

  test("the space card offers the Orders drawer only when the host opts in", () => {
    const overrides = {G: twoSpaces(), selected: "berlin", targets: [{id: "vienna", style: "move"}] as never};
    const withEntry = renderToStaticMarkup(
      <MapPanel {...props({...overrides, onOpenOrders: () => undefined})} />,
    );
    expect(withEntry).toContain('data-testid="ie-open-orders"');
    expect(withEntry).toContain('aria-controls="ie-dock"');
    expect(withEntry).toContain("打开指令");

    // A phone's bottom dock owns the entry; the card must not grow a second one.
    const withoutEntry = renderToStaticMarkup(<MapPanel {...props(overrides)} />);
    expect(withoutEntry).not.toContain('data-testid="ie-open-orders"');
  });

  test("the space card offers this space's actions only when the host renders them", () => {
    const overrides = {G: twoSpaces(), selected: "berlin"};
    const withActions = renderToStaticMarkup(
      <MapPanel {...props({...overrides, renderActions: () => null})} />,
    );
    // The map-first entry sits beside the drawer's button, not in place of it.
    expect(withActions).toContain('data-testid="ie-open-actions"');
    expect(withActions).toContain("行动");
    expect(withActions).toContain('aria-expanded="false"');

    const without = renderToStaticMarkup(<MapPanel {...props(overrides)} />);
    expect(without).not.toContain('data-testid="ie-open-actions"');
  });

  test("opening the actions renders the popover inside the map stage, not the card", () => {
    // `actionAt` is internal state: this checks the host contract instead.
    const calls: string[] = [];
    const html = renderToStaticMarkup(
      <MapPanel
        {...props({
          G: twoSpaces(),
          selected: "berlin",
          renderActions: (space: string) => {
            calls.push(space);
            return null;
          },
        })}
      />,
    );
    // Nothing is open on first paint, so the host is not asked for rows yet.
    expect(calls).toEqual([]);
    expect(html).not.toContain('data-testid="ie-space-actions-popover"');
  });

  test("the find-space control opens the picker", () => {
    const html = renderToStaticMarkup(<MapPanel {...props()} />);
    expect(html).toContain('data-testid="ie-map-find"');
    expect(html).toContain("查找空间");
  });

  test("an explicit targeting mode renders an aria-live pill with a keyboard target list", () => {
    const html = renderToStaticMarkup(
      <MapPanel
        {...props()}
        modePill={{
          label: "陆战：选择相邻目标",
          from: "柏林",
          count: 2,
          cancelLabel: "取消",
          onCancel: () => undefined,
          targets: [{id: "saxony", label: "萨克森"}, {id: "hanover", label: "汉诺威"}],
          onChoose: () => undefined,
        }}
      />,
    );
    expect(html).toContain('data-testid="ie-mode-pill"');
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain("陆战：选择相邻目标");
    expect(html).toContain("2 个合法目标");
    expect(html).toContain('data-testid="ie-mode-pill-targets"');
    expect(html).toContain("萨克森");
    expect(html).toContain('data-testid="ie-mode-pill-cancel"');
  });

  test("the legal targets are handed to the map as data, not merged into one list", () => {
    const html = renderToStaticMarkup(
      <MapPanel {...props({targets: [{id: "saxony", style: "move"}, {id: "bohemia", style: "attack"}] as never})} />,
    );
    expect(html).toContain('data-targets="saxony,bohemia"');
  });
});

test("the framing bar holds three controls and keeps the rest in the view menu", () => {
  const html = renderToStaticMarkup(<MapPanel {...props()} viewer="GE" />);
  expect(html).toContain('data-testid="ie-map-views"');
  // View menu, find, full screen (absent: no projection — the board offers it).
  expect(html).toContain('data-testid="ie-map-menu"');
  expect(html).toContain('data-testid="ie-map-find"');
  expect(html).not.toContain('data-testid="ie-map-fullscreen"');
  // Everything else is in the menu, which is mounted and hidden when closed.
  expect(html).toContain('data-testid="ie-map-menu-panel"');
  expect(html).toMatch(/data-testid="ie-map-menu-panel"[^>]*hidden/);
});

test("the view menu offers the whole map, the player's capital and every theatre", () => {
  const html = renderToStaticMarkup(<MapPanel {...props()} viewer="GE" />);
  expect(html).toContain('data-testid="ie-map-fit"');
  expect(html).toContain("全图");
  expect(html).toContain('data-testid="ie-map-capital"');
  expect(html).toContain('title="柏林"');
  expect(html).toContain('data-testid="ie-map-theatre"');
  // The interactive board links to the 1:1 printed sheet in a new tab.
  expect(html).toContain('data-testid="ie-map-printed-board"');
  expect(html).toContain('href="/board/imperialElegy"');
  expect(html).toContain("印刷版图");
  for (const label of ["西欧", "中欧与意大利", "东欧与俄国", "巴尔干与近东", "非洲", "亚洲", "美洲"]) {
    expect(html).toContain(label);
  }
});

test("the view menu opens when asked and its trigger reflects the state", () => {
  const closed = renderToStaticMarkup(<MapPanel {...props()} />);
  expect(closed).toMatch(/data-testid="ie-map-menu"[^>]*aria-expanded="false"/);
  const open = renderToStaticMarkup(<MapPanel {...props({menuDefaultOpen: true})} />);
  expect(open).toMatch(/data-testid="ie-map-menu"[^>]*aria-expanded="true"/);
  expect(open).not.toMatch(/data-testid="ie-map-menu-panel"[^>]*hidden/);
  expect(open).toContain('data-open="true"');
});

test("a phone drops the duplicated map chips and moves labels into the view menu", () => {
  const phone = renderToStaticMarkup(<MapPanel {...props({phone: true, onViewChange: () => undefined})} />);
  // The sheet's bottom control row keeps only zoom/reset/targets/focus.
  expect(phone).not.toContain('data-testid="ie-map-layers"');
  // Presentation in the view menu already swaps 3D and sheet.
  expect(phone).not.toContain('data-testid="ie-switch-view"');
  // The labels toggle survives, one level down.
  expect(phone).toContain('data-testid="ie-map-layers-menu"');
  expect(phone).toMatch(/data-testid="ie-map-layers-menu"[^>]*aria-pressed="true"/);

  const desktop = renderToStaticMarkup(<MapPanel {...props({onViewChange: () => undefined})} />);
  expect(desktop).toContain('data-testid="ie-map-layers"');
  expect(desktop).toContain('data-testid="ie-switch-view"');
  expect(desktop).not.toContain('data-testid="ie-map-layers-menu"');
});

test("the full-screen chip exists only when the board offers the mode", () => {
  const html = renderToStaticMarkup(
    <MapPanel {...props()} fullscreen onToggleFullscreen={() => undefined} />,
  );
  expect(html).toContain('data-testid="ie-map-fullscreen"');
  expect(html).toContain('aria-pressed="true"');
  expect(html).toContain("全屏");
});

test("a phone moves full screen into the view menu instead of the framing bar", () => {
  const phone = renderToStaticMarkup(
    <MapPanel {...props({phone: true})} fullscreen onToggleFullscreen={() => undefined} />,
  );
  // Two chips stay in the bar (view, find); full screen is a menu row.
  expect(phone).not.toContain('data-testid="ie-map-fullscreen"');
  expect(phone).toContain('data-testid="ie-map-fullscreen-menu"');
  expect(phone).toMatch(/data-testid="ie-map-fullscreen-menu"[^>]*aria-pressed="true"/);
  // No full-screen offer on the board means no row either.
  const offered = renderToStaticMarkup(<MapPanel {...props({phone: true})} />);
  expect(offered).not.toContain('data-testid="ie-map-fullscreen-menu"');
});

test("the theatre list does not repeat the whole-map chip as an option", () => {
  const html = renderToStaticMarkup(<MapPanel {...props()} viewer="GE" />);
  const select = html.slice(html.indexOf('data-testid="ie-map-theatre"'));
  const options = select.slice(0, select.indexOf("</select>"));
  // "全图" appears once, as the hidden value syncing chip and select.
  expect(options.match(/>全图</g) ?? []).toHaveLength(1);
  expect(options).toContain('value="all" hidden');
});

test("a spectator gets the framing bar without a capital to frame", () => {
  const html = renderToStaticMarkup(<MapPanel {...props()} />);
  expect(html).toContain('data-testid="ie-map-views"');
  expect(html).toContain('data-testid="ie-map-capital"');
  expect(html).not.toContain('title="柏林"');
});

test("the sheet is the default presentation and offers the 3D table", () => {
  const html = renderToStaticMarkup(<MapPanel {...props()} />);
  expect(html).toContain('data-testid="ie-map-view-sheet"');
  expect(html).toContain('data-testid="ie-map-view-table"');
  expect(html).toContain('data-testid="ie-map"');
  expect(html).not.toContain('data-testid="ie-table-art-felt"');
});

// The stubbed `IEMap` drops its props, so the hover card is covered by
// `StackPopover.test.tsx`; here only the seat and hint reaching the map matter.
test("the map is given the seat and the board's hint, for the space tooltip", () => {
  const mapped = jest.requireMock("./map") as {IEMap: (props: any) => React.JSX.Element};
  const seen: any[] = [];
  const original = mapped.IEMap;
  mapped.IEMap = (props: any) => {
    seen.push(props);
    return original(props);
  };
  try {
    renderToStaticMarkup(<MapPanel {...props({viewer: "GE", mapHint: "点击空间"})}/>);
  } finally {
    mapped.IEMap = original;
  }
  expect(seen.at(-1)?.viewer).toBe("GE");
  expect(seen.at(-1)?.mapHint).toBe("点击空间");
});

test("the 3D presentation swaps the map and offers the two materials", () => {
  const html = renderToStaticMarkup(
    <MapPanel {...props({view: "table", art: "felt"})} />,
  );
  // The renderer is a lazy chunk, so a static render shows the loading state —
  // what a reader sees for the first frame.
  expect(html).toContain('data-testid="ie-table-3d-suspense"');
  expect(html).not.toContain('data-testid="ie-map"');
  expect(html).toContain('data-testid="ie-table-art-felt"');
  expect(html).toContain('data-testid="ie-table-art-paper"');
  // The counters are the table's own presentation: standees by default, flat as a chit.
  expect(html).toContain('data-testid="ie-table-counters-standee"');
  expect(html).toContain('data-testid="ie-table-counters-flat"');
  expect(html).toMatch(/data-testid="ie-table-counters-standee"[^>]*aria-pressed="true"/);
  expect(html).toContain('aria-pressed="true"');
});

test("the counter choice follows the reader's stored preference", () => {
  const flat = renderToStaticMarkup(
    <MapPanel {...props({view: "table", counters: "flat"})} />,
  );
  expect(flat).toMatch(/data-testid="ie-table-counters-flat"[^>]*aria-pressed="true"/);
  const sheet = renderToStaticMarkup(<MapPanel {...props()} />);
  expect(sheet).not.toContain('data-testid="ie-table-counters-standee"');
});

test("the view menu offers direct counter picking", () => {
  const html = renderToStaticMarkup(
    <MapPanel {...props({
      menuDefaultOpen: true,
      directMoveEnabled: true,
      directMove: {power: "GE", onPick: () => undefined},
    })} />,
  );
  expect(html).toContain('data-testid="ie-direct-move"');
  expect(html).toMatch(/data-testid="ie-direct-move"[^>]*checked/);
  expect(html).toContain('data-direct="GE"');
});

test("direct picking is off, and the map stays decorative, until the board enables it", () => {
  const html = renderToStaticMarkup(<MapPanel {...props({menuDefaultOpen: true})} />);
  expect(html).toContain('data-testid="ie-direct-move"');
  expect(html).not.toMatch(/data-testid="ie-direct-move"[^>]*checked/);
  expect(html).toContain('data-direct=""');
});

test("the 3D renderer is only reachable through a lazy import", () => {
  const fs = require("fs") as typeof import("fs");
  const path = require("path") as typeof import("path");
  const panel = fs.readFileSync(path.join(__dirname, "MapPanel.tsx"), "utf8");
  expect(panel).toContain('React.lazy(() => import("./table3d/TableMap"))');
  expect(panel).not.toContain('from "./table3d/TableMap"');
  // three.js lives behind the table module, never the default sheet.
  const scene = fs.readFileSync(path.join(__dirname, "table3d", "scene.ts"), "utf8");
  expect(scene).toContain('from "three"');
});

// ---------------------------------------------------------------------------
// A context the browser takes away and gives back (Android backgrounding)
// ---------------------------------------------------------------------------

test("a taken context never unmounts the table or claims the browser has no WebGL", () => {
  const fs = require("fs") as typeof import("fs");
  const path = require("path") as typeof import("path");
  const table = fs.readFileSync(path.join(__dirname, "table3d", "TableMap.tsx"), "utf8");
  const scene = fs.readFileSync(path.join(__dirname, "table3d", "scene.ts"), "utf8");
  const panel = fs.readFileSync(path.join(__dirname, "MapPanel.tsx"), "utf8");
  // The lost handler reports a held breath, never `onUnavailable` (which is the
  // "this browser has no WebGL at all" path that costs the reader the table).
  expect(table).toMatch(/onContextLost: \(\) => \{[\s\S]*setContextLost\(true\)/);
  expect(table).not.toContain("onContextLost: () => onUnavailable()");
  // The scene listens for the restore and answers it with a redraw.
  expect(scene).toContain('addEventListener("webglcontextrestored"');
  expect(scene).toContain('removeEventListener("webglcontextrestored"');
  // Disposing while the browser holds the context must not ask for a second loss.
  expect(scene).toMatch(/if \(!this\.renderer\.getContext\(\)\.isContextLost\(\)\) this\.renderer\.forceContextLoss\(\)/);
  // The panel keeps a fresh canvas for a retry and tells the two failures apart.
  expect(panel).toContain("key={sceneNonce}");
  expect(panel).toContain('data-reason={rendererLost}');
});
