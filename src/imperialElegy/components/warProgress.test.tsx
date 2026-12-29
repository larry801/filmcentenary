/**
 * The War page's standing progress strip. It repeats no engine rule: it prints
 * the rungs, sides, aim, objectives, budgets and maneuver order the existing
 * `WarState` already holds, for every reader. Jest has no jsdom, so the
 * component is rendered with `renderToStaticMarkup`.
 */
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import type {Ctx} from "boardgame.io";
import {WarProgress} from "./WarProgress";
import {ieStringsOf} from "./panelLocale";
import {setupImperialElegy} from "../engine/setup";
import {createWarState} from "../engine/limitedWar";
import type {ImperialElegyState, Power, WarState} from "../types";

const testCtx = {
  random: {Die: () => 1, Number: () => 1, Shuffle: (a: unknown[]) => a},
  events: {setActivePlayers: () => undefined, setPhase: () => undefined, endGame: () => undefined, endTurn: () => undefined},
  turn: 3,
  phase: "action",
} as unknown as Ctx;

const fresh = (): ImperialElegyState => {
  const G = setupImperialElegy(testCtx);
  G.phase = "wartime";
  G.activePower = "GE";
  G.pending = null;
  G.battle = null;
  return G;
};

const aimLabel = (t: ReturnType<typeof ieStringsOf>) => (aim: string | null): string =>
  aim === "conquest" ? t.conquest : aim === "liberation" ? t.liberation : aim === "unification" ? t.unification : "—";

const render = (
  war: WarState,
  options: {locale?: "en" | "zh_CN"; active?: Power; italian?: boolean; rows?: Power[]} = {},
): string => {
  const locale = options.locale ?? "en";
  const t = ieStringsOf(locale);
  return renderToStaticMarkup(React.createElement(WarProgress, {
    war,
    locale,
    t,
    warAimLabel: aimLabel(t),
    warBudgetRows: options.rows ?? ["GE", "FR"],
    active: options.active ?? "GE",
    italian: options.italian ?? false,
  }));
};

/** Inner markup of the first element carrying the test id, matched to its own close. */
const contentOf = (markup: string, testId: string): string => {
  const needle = `data-testid="${testId}"`;
  const hit = markup.indexOf(needle);
  if (hit === -1) return "";
  const tagStart = markup.lastIndexOf("<", hit);
  const tag = markup.slice(tagStart + 1).match(/^[a-z-]+/i)?.[0];
  if (tag === undefined) return "";
  let depth = 0;
  const open = new RegExp(`<${tag}[^>]*>`, "gi");
  const close = new RegExp(`</${tag}>`, "gi");
  const bodyStart = markup.indexOf(">", hit) + 1;
  let position = tagStart;
  while (position < markup.length) {
    open.lastIndex = position;
    close.lastIndex = position;
    const nextOpen = open.exec(markup);
    const nextClose = close.exec(markup);
    if (nextClose === null) return "";
    if (nextOpen !== null && nextOpen.index < nextClose.index) {
      depth += 1;
      position = nextOpen.index + nextOpen[0].length;
      continue;
    }
    depth -= 1;
    if (depth <= 0) return markup.slice(bodyStart, nextClose.index);
    position = nextClose.index + nextClose[0].length;
  }
  return "";
};

const tagOf = (markup: string, testId: string): string => {
  const match = markup.match(new RegExp(`<[^>]*data-testid="${testId}"[^>]*>`));
  return match?.[0] ?? "";
};

const playerWar = (status: "warAim" | "alliance" | "maneuver" = "alliance"): WarState => {
  const G = fresh();
  const war = createWarState(G, "GE", "FR", "conquest", ["alsace-lorraine", "lorraine"], 3);
  war.status = status;
  war.defenderSetupDone = status === "maneuver";
  war.budgets.GE = 3;
  war.budgets.FR = 2;
  return war;
};

describe("war progress strip", () => {
  test("the rungs name where the war stands", () => {
    const markup = render(playerWar("alliance"));
    expect(markup).toContain('data-testid="ie-war-progress"');
    expect(markup).toContain('data-stage="alliance"');
    expect(tagOf(markup, "ie-war-progress-stage-warAim")).toContain('data-state="done"');
    expect(tagOf(markup, "ie-war-progress-stage-alliance")).toContain('data-state="current"');
    expect(tagOf(markup, "ie-war-progress-stage-alliance")).toContain('aria-current="step"');
    expect(tagOf(markup, "ie-war-progress-stage-warAim")).not.toContain("aria-current");
    expect(tagOf(markup, "ie-war-progress-stage-maneuver")).toContain('data-state="waiting"');
    expect(tagOf(markup, "ie-war-progress-stage-victory")).toContain('data-state="waiting"');
    // The labels are the printed rung names, not bare keys.
    expect(markup).toContain("War alliance");
  });

  test("the sides, the aim, the objectives and every budget are printed", () => {
    const markup = render(playerWar("alliance"));
    expect(contentOf(markup, "ie-war-progress-sides")).toContain("Germany");
    expect(contentOf(markup, "ie-war-progress-sides")).toContain("France");
    expect(contentOf(markup, "ie-war-progress-aim")).toContain("Conquest");
    const objectives = contentOf(markup, "ie-war-progress-objectives");
    expect(objectives).toContain("Alsace");
    expect(objectives).toContain("Lorraine");
    // Budget chips reuse the report's row format, including both powers.
    expect(contentOf(markup, "ie-war-progress-budget-GE")).toContain("Germany 3");
    expect(contentOf(markup, "ie-war-progress-budget-FR")).toContain("France 2");
    expect(tagOf(markup, "ie-war-progress-budget-GE")).toContain('class="active"');
    expect(tagOf(markup, "ie-war-progress-budget-FR")).not.toContain('class="active"');
  });

  test("unified Italy's own wallet is printed and marked when it acts", () => {
    const war = playerWar("alliance");
    war.italyBudget = 2;
    war.italyKnockedOut = undefined;
    const italian = render(war, {italian: true});
    expect(contentOf(italian, "ie-war-progress-budget-IT")).toContain("Italy");
    expect(contentOf(italian, "ie-war-progress-budget-IT")).toContain("2");
    expect(tagOf(italian, "ie-war-progress-budget-IT")).toContain('class="active"');
    const attacker = tagOf(italian, "ie-war-progress-budget-GE");
    expect(attacker).not.toContain('class="active"');
    // 15.6: a knocked-out Italy keeps no budget chip.
    const knockedOut = {...war, italyKnockedOut: {by: "attacker" as const, captor: "GE" as Power, capital: "rome", turn: 3}};
    expect(render(knockedOut)).not.toContain("ie-war-progress-budget-IT");
  });

  test("the maneuver adds the initiative order and the passed seats", () => {
    const war = playerWar("maneuver");
    war.initiative = ["FR", "GE"];
    war.passed = ["FR"];
    const markup = render(war, {active: "GE"});
    const initiative = contentOf(markup, "ie-war-progress-initiative");
    expect(initiative).toContain("France");
    expect(initiative).toContain("Germany");
    expect(initiative.indexOf("France")).toBeLessThan(initiative.indexOf("Germany"));
    // The live holder is the only current seat.
    expect(contentOf(markup, "ie-war-progress-initiative")).toContain('data-current="true"');
    expect(contentOf(markup, "ie-war-progress-passed")).toContain("France");
    // Outside the maneuver the warp step has no order to print.
    expect(render(playerWar("alliance"))).not.toContain("ie-war-progress-initiative");
  });

  test("a lone non-player defender is named and keeps no invented 0 budget", () => {
    const G = fresh();
    const war = createWarState(G, "GE", "Denmark" as Power, "conquest", ["schleswig-holstein"], 2, {
      minor: {minor: "Denmark", ally: null},
    });
    const markup = render(war, {rows: ["GE"]});
    expect(contentOf(markup, "ie-war-progress-sides")).toContain("Denmark");
    expect(contentOf(markup, "ie-war-progress-sides")).not.toContain(" 0");
    expect(markup).not.toContain("ie-war-progress-budget-Denmark");
    expect(contentOf(markup, "ie-war-progress-budget-GE")).toContain("Germany");
  });

  test("renders bilingually", () => {
    const war = playerWar("maneuver");
    war.initiative = ["GE", "FR"];
    war.passed = [];
    const markup = render(war, {locale: "zh_CN"});
    expect(markup).toContain("战争进展");
    expect(markup).toContain("战争目标");
    expect(markup).toContain("目标空间");
    expect(markup).toContain("先手");
    expect(markup).toContain("已停牌");
    expect(markup).toContain("德国");
  });
});
