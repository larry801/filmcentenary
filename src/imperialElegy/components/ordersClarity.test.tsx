/**
 * The Orders Actions page reads as one column: no second space heading, one
 * available list (no-space rows included) with its count, and one folded list
 * of refusals.  The panel's CP and selected-unit echo are left to the status
 * strip and the unit picker.
 */
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {Ctx} from "boardgame.io";

jest.mock("./theme", () => {
  const React = require("react");
  return {
    IEPanel: ({title, children}: any) => React.createElement("section", null, React.createElement("h3", null, title), children),
    IEBadge: ({children}: any) => React.createElement("span", null, children),
  };
});

import {SpaceActionsPanel} from "./SpacePanel";
import {setupImperialElegy} from "../engine/setup";
import {ieStringsFor} from "./i18n";
import type {SpaceAction} from "./actionAvailability";
import type {ImperialElegyState, Power} from "../types";

const testCtx = {
  random: {Die: () => 1, Number: () => 1, Shuffle: (a: unknown[]) => a},
  events: {setActivePlayers: () => {}, setPhase: () => {}, endGame: () => {}, endTurn: () => {}},
  turn: 1,
  phase: "action",
} as unknown as Ctx;

const freshGame = (): ImperialElegyState => {
  const G = setupImperialElegy(testCtx);
  G.phase = "action";
  G.activePower = "GE";
  G.cpRemaining = 6;
  return G;
};

const row = (over: Partial<SpaceAction> & {id: string}): SpaceAction => ({
  group: "recruit",
  label: over.id,
  cost: 1,
  enabled: true,
  run: () => undefined,
  ...over,
}) as SpaceAction;

const renderHosted = (over: {rows?: SpaceAction[]; spacelessRows?: SpaceAction[]; freeGrant?: number} = {}): string => {
  const G = freshGame();
  if (over.freeGrant !== undefined) G.powers.GE.flags.freeColonialCp = over.freeGrant;
  return renderToStaticMarkup(
    <SpaceActionsPanel
      G={G}
      selected="berlin"
      viewer={"GE" as Power}
      me={G.powers.GE}
      locale="en"
      t={ieStringsFor("en")}
      phase="action"
      canAct
      rows={over.rows ?? [
        row({id: "recruitArmy", label: "Recruit army", cost: 1}),
        row({id: "buildFort", label: "Build fort", group: "build", enabled: false, reason: "No fort slot"}),
      ]}
      spacelessRows={over.spacelessRows ?? [
        row({id: "recruitReserve", label: "Recruit reserve army", cost: 1}),
        row({id: "polishReserve", label: "Polish reserve army", enabled: false, reason: "Poland is not independent"}),
      ]}
      polishReserve={false}
      setPolishReserve={() => undefined}
      selectedUnitDef={undefined}
      setSelectedUnit={() => undefined}
      battleFrom={null}
      setBattleFrom={() => undefined}
      navalFrom={null}
      setNavalFrom={() => undefined}
      cpRemaining={6}
      showHead={false}
    />,
  );
};

describe("the hosted Orders action list", () => {
  test("has one heading and one available list, with no-space rows inside it", () => {
    const html = renderHosted();
    expect(html).not.toContain('data-testid="ie-actions-space"');
    expect((html.match(/data-testid="ie-action-available"/g) ?? []).length).toBe(1);
    expect(html).toContain('data-testid="ie-action-available" data-count="2"');
    expect(html).toContain('data-testid="ie-spaceless-spaceless"');
    expect(html).toContain('data-testid="ie-spaceless-action-now-recruitReserve"');
    expect(html).toContain('data-testid="ie-action-now-recruitArmy"');
    expect((html.match(/>Actions</g) ?? []).length).toBe(1);
    expect(html).not.toContain("Now available");
    // The static explanation and the second availability count are gone.
    expect(html).not.toContain("Every action the rules allow");
    expect(html).not.toContain("available now");
    expect(html).not.toContain("ie-action-now-label");
  });

  test("one fold carries every refusal with its reason and no zero badges", () => {
    const html = renderHosted();
    const foldStart = html.indexOf('data-testid="ie-unavailable"');
    expect(foldStart).toBeGreaterThan(-1);
    const fold = html.slice(foldStart);
    expect(fold).toContain("Unavailable (2)");
    expect(fold).toContain('data-testid="ie-action-buildFort"');
    expect(fold).toContain('data-testid="ie-spaceless-action-polishReserve"');
    expect(fold).toContain("Poland is not independent");
    expect(fold).toContain("ie-action-reason");
    expect(fold).not.toContain("ie-action-group-badge");
    expect(fold).not.toContain("0 available");
  });

  test("leaves the CP and selected-unit echo to the status strip and picker", () => {
    const html = renderHosted();
    expect(html).not.toContain("CP left this impulse");
    expect(html).not.toContain('data-testid="ie-action-selected"');
    expect(html).not.toContain('data-testid="ie-action-foot"');
  });

  test("still notes event CP because the status strip does not show it", () => {
    const html = renderHosted({freeGrant: 2});
    expect(html).toContain('data-testid="ie-action-foot"');
    expect(html).toContain("plus 2 event CP");
    expect(html).not.toContain("CP left this impulse");
  });
});
