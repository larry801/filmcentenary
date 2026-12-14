/**
 * 27.5.2 EF substitution in a Great War draft: instead of two reduced armies, a
 * player may substitute 1 EF for an army, placed in a controlled home key or a
 * controlled colonial home key with a LoC (neither may hold a trench marker).
 * Elite Colonial EFs may be rebuilt the same way.
 *
 * `gwDraft` places the first army; the second is the `gwDraft` pending whose
 * options are army spaces plus `ef:<space>` / `eliteEf:<space>`.
 */
import type {Ctx} from "boardgame.io";
import type {GreatWarState, ImperialElegyState, Power} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {gwDraft, resolvePending} from "./moves";
import {gwDraftEfChoices, gwDraftProblem, gwDraftZouaveChoice, resolveGwDraftSecond} from "./engine/greatWarFlow";
import {counterRemaining} from "./engine/counters";
import {placeUnit, removeUnit} from "./engine/effects";
import {INVALID_MOVE} from "boardgame.io/core";

const ctxFor = (): Ctx =>
  ({
    playerID: "0",
    random: {Die: () => 3, Number: () => 1, Shuffle: (a: unknown[]) => a},
    events: {
      setActivePlayers: () => undefined,
      setPhase: () => undefined,
      endGame: () => undefined,
      endTurn: () => undefined,
    },
    turn: 1,
    phase: "gwManeuver",
  }) as unknown as Ctx;

const baseGw = (): ImperialElegyState => {
  const G = setupImperialElegy(ctxFor());
  G.gw = {
    active: true,
    turn: 1,
    order: ["GE"],
    belligerents: ["GE"],
    neutrals: ["UK", "FR", "AU", "RU", "OT"],
    te: [],
    ta: ["GE"],
    usIn: false,
    italyIn: false,
    usStability: 3,
    usManpower: 3,
    usBudget: 4,
    italyStability: 3,
    italyManpower: 3,
    italyBudget: 2,
    trenches: {},
    lastColonialWar: null,
    victor: null,
    outbreakDone: true,
    nationalWillDone: true,
    bonusImpulses: [],
  } as GreatWarState;
  G.phase = "gwManeuver";
  G.activePower = "GE";
  G.turnIndex = 0;
  G.pending = null;
  G.battle = null;
  G.war = null;
  G.powers.GE.gwBudget = 3;
  G.powers.GE.manpower = 3;
  G.spaces.berlin.control = "GE";
  return G;
};

const unitsOfKind = (G: ImperialElegyState, owner: Power, kind: string) =>
  Object.values(G.units).filter((unit) => unit.owner === owner && unit.kind === kind);

describe("27.5.2 draft EF substitution", () => {
  test("only home keys qualify and colonial home keys need a LoC", () => {
    const G = baseGw();
    G.spaces.nigeria.control = "UK";
    const spaces = (power: Power) => gwDraftEfChoices(G, power).map((choice) => choice.space);
    expect(spaces("UK")).not.toContain("gibraltar");
    expect(spaces("RU")).not.toContain("urals");
    expect(spaces("UK")).not.toContain("nigeria");
    expect(spaces("UK")).toContain("india");
    for (const state of Object.values(G.spaces)) {
      if (state.control === "UK" && state !== G.spaces.india) state.control = null;
    }
    expect(spaces("UK")).not.toContain("india");
  });

  test("the last army can be drafted with an EF, but a second army cannot use the same counter", () => {
    const G = baseGw();
    while (counterRemaining(G, "GE", "army")! > 1) placeUnit(G, "GE", "army", null, 1);
    const ctx = ctxFor();
    expect(gwDraft(G, ctx, "berlin")).toBeUndefined();
    const pending = G.pending!;
    expect(counterRemaining(G, "GE", "army")).toBe(0);
    expect(pending.options.map((o) => o.id)).not.toContain("silesia");
    expect(resolveGwDraftSecond(G, ctx, pending, "silesia")).toBe(false);
    expect(G.pending).toBe(pending);
    expect(resolvePending(G, ctx, "ef:silesia")).toBeUndefined();
    expect(unitsOfKind(G, "GE", "army")).toHaveLength(5);
  });

  test("an elite EF must have been lost and each rebuild consumes that loss", () => {
    const G = baseGw();
    G.spaces.nigeria.control = "GE";
    const offersElite = () => gwDraftEfChoices(G, "GE").some((choice) => choice.kind === "eliteColonialEf");
    expect(offersElite()).toBe(false);
    const elite = placeUnit(G, "GE", "eliteColonialEf", "nigeria", 1, {elite: true});
    removeUnit(G, elite.id);
    expect(offersElite()).toBe(true);
    const ctx = ctxFor();
    expect(gwDraft(G, ctx, "berlin")).toBeUndefined();
    expect(resolvePending(G, ctx, "eliteEf:silesia")).toBeUndefined();
    expect(G.powers.GE.flags.eliteColonialEfRebuild).toBeUndefined();
    expect(offersElite()).toBe(false);
    const rebuilt = unitsOfKind(G, "GE", "eliteColonialEf")[0];
    expect(rebuilt.elite).toBe(true);
    removeUnit(G, rebuilt.id);
    expect(offersElite()).toBe(true);
  });

  test("the tutorial's East African unit is an elite EF with the same rebuild rights", () => {
    const G = setupImperialElegy(ctxFor(), {scenario: "gwTutorial"});
    const [elite] = unitsOfKind(G, "GE", "eliteColonialEf");
    expect(elite.space).toBe("east-africa");
    removeUnit(G, elite.id);
    expect(G.powers.GE.flags.eliteColonialEfRebuild).toBe(1);
  });

  test("UK Indian and CW counters draw on the colonial track together", () => {
    const G = baseGw();
    G.activePower = "UK";
    G.gw!.order = ["UK"];
    G.gw!.belligerents = ["UK"];
    G.gw!.ta = ["UK"];
    G.powers.UK.gwBudget = 2;
    G.powers.UK.manpower = 0;
    G.powers.UK.secondaryManpower = 1;
    const ctx = {...ctxFor(), playerID: "1"};
    expect(gwDraftProblem(G, "UK", "london")?.error).toBe("noManpower");
    expect(gwDraft(G, ctx, "canada")).toBeUndefined();
    expect(G.powers.UK.secondaryManpower).toBe(0);
    expect(G.powers.UK.manpower).toBe(0);
    expect(G.pending!.options.map((o) => o.id)).not.toContain("london");
    expect(resolvePending(G, ctx, "bengal")).toBeUndefined();
    const armies = unitsOfKind(G, "UK", "army");
    expect(armies.some((u) => u.space === "canada" && u.flags?.cw)).toBe(true);
    expect(armies.some((u) => u.space === "bengal" && u.flags?.indian && u.steps === 1)).toBe(true);
  });

  test("the second-placement options include EF replacements for home keys", () => {
    const G = baseGw();
    const choices = gwDraftEfChoices(G, "GE", "berlin");
    expect(choices.length).toBeGreaterThan(0);
    // Every offered choice is a controlled home key and not the first space.
    for (const choice of choices) {
      expect(choice.space).not.toBe("berlin");
      expect(G.spaces[choice.space].control).toBe("GE");
    }
    expect(choices.some((choice) => choice.kind === "expeditionary")).toBe(true);
  });

  test("choosing ef:<space> places an EF and no second army", () => {
    const G = baseGw();
    const beforeEf = unitsOfKind(G, "GE", "expeditionary").length;
    const ctx = ctxFor();
    expect(gwDraft(G, ctx, "berlin")).toBeUndefined();
    const pending = G.pending;
    expect(pending?.kind).toBe("gwDraft");
    const efOptions = pending!.options.filter((o) => o.id.startsWith("ef:"));
    expect(efOptions.length).toBeGreaterThan(0);
    const target = efOptions[0].id.slice("ef:".length);
    const armiesBefore = Object.values(G.units).filter(
      (unit) => unit.owner === "GE" && unit.kind === "army" && unit.space === target,
    ).length;

    expect(resolvePending(G, ctx, efOptions[0].id)).toBeUndefined();
    expect(G.pending).toBeNull();
    expect(unitsOfKind(G, "GE", "expeditionary").length).toBe(beforeEf + 1);
    // The first drafted army is in Berlin; the substitute is an EF, not an army.
    expect(Object.values(G.units).filter(
      (unit) => unit.owner === "GE" && unit.kind === "army" && unit.space === target,
    ).length).toBe(armiesBefore);
    expect(G.powers.GE.manpower).toBe(2);
    expect(G.powers.GE.gwBudget).toBe(2);
  });

  test("27.5.2: FR may rebuild the eliminated Zouaves as the second placement", () => {
    const G = baseGw();
    G.activePower = "FR";
    G.gw!.order = ["FR"];
    G.gw!.belligerents = ["FR"];
    G.gw!.ta = ["FR"];
    G.powers.FR.gwBudget = 3;
    G.powers.FR.manpower = 3;
    G.spaces.paris.control = "FR";
    // 33.3: the rebuild only applies once the Zouave is out of play.
    const zouave = Object.values(G.units).find((unit) => unit.kind === "zouave" && unit.owner === "FR");
    expect(zouave).toBeTruthy();
    if (zouave) {
      if (zouave.space) G.spaces[zouave.space].units = G.spaces[zouave.space].units.filter((id) => id !== zouave.id);
      delete G.units[zouave.id];
    }

    const ctx = {...ctxFor(), playerID: "2"} as Ctx;
    expect(gwDraft(G, ctx, "paris")).toBeUndefined();
    const pending = G.pending;
    expect(pending?.kind).toBe("gwDraft");
    const option = pending!.options.find((o) => o.id === "zouave:algeria");
    expect(option).toBeTruthy();

    expect(resolvePending(G, ctx, "zouave:algeria")).toBeUndefined();
    expect(G.pending).toBeNull();
    const rebuilt = Object.values(G.units).find((unit) => unit.kind === "zouave" && unit.owner === "FR");
    expect(rebuilt?.space).toBe("algeria");
    // One Zouave already in play means the substitution is not offered.
    expect(gwDraftZouaveChoice(G, "FR", null)).toBeNull();
  });

  test("the Zouave substitution is FR-only and needs Algeria friendly", () => {
    const G = baseGw();
    G.powers.FR.gwBudget = 3;
    const zouave = Object.values(G.units).find((unit) => unit.kind === "zouave");
    if (zouave) {
      if (zouave.space) G.spaces[zouave.space].units = G.spaces[zouave.space].units.filter((id) => id !== zouave.id);
      delete G.units[zouave.id];
    }
    // A GE draft never offers the French Zouaves.
    expect(gwDraftZouaveChoice(G, "GE", null)).toBeNull();
    // A lost Algeria is not a legal rebuild space.
    G.spaces.algeria.control = "GE";
    expect(gwDraftZouaveChoice(G, "FR", null)).toBeNull();
  });

  test("an illegal substitution id is rejected and the decision stays open", () => {
    const G = baseGw();
    const ctx = ctxFor();
    expect(gwDraft(G, ctx, "berlin")).toBeUndefined();
    const pending = G.pending;
    expect(pending?.kind).toBe("gwDraft");
    // Berlin is the first space: it can never be the second placement.
    expect(resolvePending(G, ctx, "ef:berlin")).toBe(INVALID_MOVE);
    expect(G.pending).toBe(pending);
    // A bogus space is rejected too.
    expect(resolvePending(G, ctx, "ef:nowhere")).toBe(INVALID_MOVE);
    expect(G.pending).toBe(pending);
  });

});
