import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {SpacelessActions} from "./SpacelessActions";

const row = (over: any) => ({
  id: "recruitReserve", group: "recruit", label: "Recruit reserve army", cost: 1,
  enabled: true, run: () => undefined, ...over,
});

/**
 * 12.2 / 22.5: the off-map recruit block. It renders with no space selected,
 * names its host namespace (the Orders page and the mat are mounted together),
 * and prints each refused row's reason.
 */
test("renders without a space and names its namespace", () => {
  const html = renderToStaticMarkup(
    <SpacelessActions locale="en" rows={[row({}), row({id: "polishReserve", label: "Polish reserve army", enabled: false, reason: "Poland is not independent"}) as any]} testIdPrefix="ie-spaceless-"/>
  );
  expect(html).toContain('data-testid="ie-spaceless-spaceless"');
  expect(html).toContain("No space needed");
  expect(html).toContain('data-testid="ie-spaceless-action-recruitReserve"');
  expect(html).toContain('data-testid="ie-spaceless-action-now-recruitReserve"');
  expect(html).toContain("Poland is not independent");
  const zh = renderToStaticMarkup(<SpacelessActions locale="zh_CN" rows={[row({label: "征募预备军"})]} testIdPrefix="ie-mat-"/>);
  expect(zh).toContain("无需地点");
  expect(zh).toContain("征募预备军");
});

test("a row hint renders outside the button even while the row is legal", () => {
  const html = renderToStaticMarkup(
    <SpacelessActions
      locale="zh_CN"
      rows={[row({hint: "预备军：满编 1 · 减员 1 — 本次补满 1 支减员预备军"})]}
      testIdPrefix="ie-spaceless-"
    />,
  );
  expect(html).toContain('data-testid="ie-spaceless-action-hint-recruitReserve"');
  expect(html).toContain("满编 1 · 减员 1");
  // The hint stays outside the button, so the button's own name is unchanged.
  const button = html.slice(html.indexOf("<button"), html.indexOf("</button>"));
  expect(button).not.toContain("满编");
});
