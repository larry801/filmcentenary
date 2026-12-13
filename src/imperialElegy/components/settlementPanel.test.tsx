import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {SettlementReview} from "../engine/settlement";
import {SettlementPanel} from "./SettlementPanel";
import {ieT} from "./i18n";

const review: SettlementReview = {
  id: "default-1", rule: "8.2", kind: "defender-shift", required: ["FR"], confirmed: [], revision: 1,
  fields: [{scope: "power", target: "FR", field: "alliance", before: "neutral", original: "teAligned", draft: "taAligned", author: "FR"}], units: {},
};

const render = (viewer: "FR" | "UK" | null, switchSeat?: () => void) => renderToStaticMarkup(
  <SettlementPanel viewer={viewer} switchSeat={switchSeat} locale="zh_CN" review={review} t={ieT()} moves={{}} auFormed/>,
);

test("the decision owner sees the rule, the proposal and the confirmation control", () => {
  const markup = render("FR");
  for (const label of ["规则 8.2", "协约倾向", "同盟倾向", "确认结算", "恢复原判定", "查看地图"]) expect(markup).toContain(label);
});

test("other seats can pass the hotseat, spectators see a read-only report", () => {
  expect(render("UK", () => undefined)).toContain("交给");
  const markup = render(null);
  expect(markup).toContain("待确认");
  expect(markup).not.toContain("ie-confirm-settlement");
  expect(markup).not.toContain("恢复原判定");
});
