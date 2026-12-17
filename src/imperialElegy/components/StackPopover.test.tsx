/**
 * The space card ("地块tooltip") answers what a player asks before clicking; the
 * legacy stack list still serves the `+N` marker. Both languages.
 */
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {StackPopover, type StackPopoverProps} from "./StackPopover";
import {createSpaceStates} from "../constant/spaces";
import type {ImperialElegyState, SpaceId, StackEntry, Unit} from "../types";

const state = (over: {
  berlin?: string[];
  units?: Unit[];
  berlinState?: Record<string, unknown>;
} = {}): ImperialElegyState => {
  const spaces = createSpaceStates();
  const units = over.units ?? [];
  spaces.berlin.units = over.berlin ?? units.map((unit) => unit.id);
  spaces.berlin = {...spaces.berlin, ...(over.berlinState ?? {})};
  // `hasLoc` reads map and war ledger: a peacetime position has no war.
  return {
    spaces,
    units: Object.fromEntries(units.map((unit) => [unit.id, unit])),
    war: null,
    wars: [],
    greatWar: null,
    powers: {},
  } as unknown as ImperialElegyState;
};

const army = (id: string, owner: Unit["owner"], steps = 2): Unit => ({
  id, kind: "army", owner, steps, space: "berlin",
});

const props = (over: Partial<StackPopoverProps> = {}): StackPopoverProps => ({
  entries: [],
  locale: "zh_CN",
  open: true,
  onClose: () => undefined,
  testId: "ie-space-tooltip",
  ...over,
});

const render = (over: Partial<StackPopoverProps> = {}): string => renderToStaticMarkup(<StackPopover {...props(over)}/>);

describe("StackPopover as the space card", () => {
  test("names the space, its kind and who holds it", () => {
    const html = render({G: state(), space: "berlin" as SpaceId, viewer: "GE"});
    expect(html).toContain('data-kind="space"');
    expect(html).toContain("柏林");
    expect(html).toContain("首都");
    expect(html).toContain('data-testid="ie-space-tooltip-control"');
    expect(html).toContain("德国");
  });

  test("reports a fortified space, its key class and its ports", () => {
    const G = state({berlinState: {fort: {power: "GE", level: 2}, pacification: 1}});
    const html = render({G, space: "berlin" as SpaceId, viewer: "GE"});
    expect(html).toContain('data-testid="ie-space-tooltip-fort"');
    expect(html).toContain("2");
    expect(html).toContain("领土关键区");
    // Berlin has no printed port; the line must then be absent.
    expect(html).not.toContain('data-testid="ie-space-tooltip-ports"');
    const coastal = render({G, space: "scotland" as SpaceId});
    expect(coastal).toContain('data-testid="ie-space-tooltip-ports"');
  });

  test("lists adjacency and the seat's supply line", () => {
    const html = render({G: state(), space: "berlin" as SpaceId, viewer: "GE"});
    expect(html).toContain('data-testid="ie-space-tooltip-connections"');
    expect(html).toContain('data-testid="ie-space-tooltip-supply"');
    // A spectator's card has no supply line: 5.6 is about a seat's army.
    const spectator = render({G: state(), space: "berlin" as SpaceId, viewer: null});
    expect(spectator).not.toContain('data-testid="ie-space-tooltip-supply"');
  });

  test("prints every counter group, including a minor power's", () => {
    const units = [army("g1", "GE"), army("g2", "GE"), army("s1", "Serbia")];
    const html = render({G: state({units}), space: "berlin" as SpaceId, viewer: "GE"});
    expect(html).toContain('data-testid="ie-space-tooltip-total"');
    expect(html).toContain('data-count="3"');
    const rows = html.match(/data-testid="ie-space-tooltip-row-/g) ?? [];
    expect(rows).toHaveLength(2);
    expect(html).toContain("德国");
    expect(html).toContain("塞尔维亚");
  });

  test("names a minor army by its owner even when its home has another name", () => {
    const units: Unit[] = [{...army("minor", "Two Sicilies"), kind: "minorArmy"}];
    const card = {G: state({units}), space: "berlin"};
    const html = render(card);
    expect(html).toContain("小国军团");
    expect(html).toContain("两西西里");
    expect(render({...card, locale: "en"})).toContain(">Two Sicilies</span>");
  });

  test("marks a reduced counter", () => {
    const units = [army("g1", "GE", 1)];
    expect(render({G: state({units}), space: "berlin" as SpaceId})).toContain("受损");
  });

  test("names the UK army families instead of collapsing them into one Army row", () => {
    const units = [
      {...army("b1", "UK"), flags: {}},
      {...army("i1", "UK"), flags: {indian: true}},
      {...army("c1", "UK"), flags: {cw: true}},
      {...army("f1", "UK"), flags: {firstArmy: true}},
    ];
    const html = render({G: state({units}), space: "berlin" as SpaceId});
    expect(html).toContain("英国本土军");
    expect(html).toContain("英印军");
    expect(html).toContain("自治领军");
    expect(html).toContain("第一军团");
    expect((html.match(/ie-space-tooltip-row-/g) ?? []).length).toBe(4);
  });

  test("names the Ottoman Turkish and Arab armies separately", () => {
    const units = [
      {...army("t1", "OT"), flags: {}},
      {...army("a1", "OT"), flags: {arab: true}},
    ];
    const html = render({G: state({units}), space: "berlin" as SpaceId});
    expect(html).toContain("土耳其军团");
    expect(html).toContain("阿拉伯军团");
    expect((html.match(/ie-space-tooltip-row-/g) ?? []).length).toBe(2);
  });

  test("shows a trench posture only when there is one", () => {
    const plain = render({G: state(), space: "berlin" as SpaceId});
    expect(plain).not.toContain('data-testid="ie-space-tooltip-trench"');
    const trenched = state({berlinState: {trench: {status: "deadlock", turn: 2}}});
    const html = render({G: trenched, space: "berlin" as SpaceId});
    expect(html).toContain('data-testid="ie-space-tooltip-trench"');
    expect(html).toContain("僵持");
  });

  test("names what a click would do and how to reach the actions", () => {
    const html = render({
      G: state(), space: "berlin" as SpaceId, heading: "目标：可攻击此处",
      mapHint: "点击空间", canAct: true,
    });
    expect(html).toContain('data-testid="ie-space-tooltip-heading"');
    expect(html).toContain("目标：可攻击此处");
    expect(html).toContain('data-testid="ie-space-tooltip-hint"');
    expect(html).toContain('data-testid="ie-space-tooltip-act"');
  });

  test("an empty space says so instead of printing a blank row", () => {
    const html = render({G: state(), space: "berlin" as SpaceId, viewer: "GE"});
    expect(html).toContain('data-count="0"');
    expect(html).not.toContain('data-testid="ie-space-tooltip-row-');
  });

  test("reads in English when the locale says so", () => {
    const html = render({G: state(), space: "berlin" as SpaceId, locale: "en", viewer: "GE"});
    expect(html).toContain("Berlin");
    expect(html).toContain("Capital");
    expect(html).toContain("Control");
  });

  test("without a state it falls back to the stack list the +N marker opened", () => {
    const entries: StackEntry[] = [{power: "GE", kind: "army", count: 2, reduced: false}];
    const html = render({entries, testId: "ie-stack-popover-berlin"});
    expect(html).toContain('data-kind="stack"');
    expect(html).toContain("单位堆叠");
    expect(html).toContain("2 个单位");
    expect(html).toContain('data-testid="ie-stack-popover-berlin-GE-army"');
  });

  test("names a rebellion's minor and a rebel counter in Chinese", () => {
    const G = state({berlinState: {rebellion: {minor: "Poland", step: 0, rebels: []}}});
    const html = render({G, space: "berlin" as SpaceId, viewer: "GE"});
    expect(html).toContain("波兰");
    expect(html).not.toContain(">Poland<");
    const units: Unit[] = [{...army("rebel", "REBEL:Sepoy"), kind: "rebelArmy"}];
    const withRebel = render({G: state({units}), space: "berlin" as SpaceId});
    expect(withRebel).toContain("印度兵");
  });

  test("renders nothing while closed", () => {
    expect(render({G: state(), space: "berlin" as SpaceId, open: false})).toBe("");
  });
});
