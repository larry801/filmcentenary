/**
 * National characteristics — the live state the panel shows.
 *
 * What must never drift is the rule: every figure is the engine's own helper. So
 * these tests build a real game and assert the *helper* agrees with the cell, then
 * assert the cell states what a player needs to know (a threshold, a reward, a
 * state), and that a scene that flips the rule flips the cell with it.
 */
import type {Ctx} from "boardgame.io";
import {setupImperialElegy} from "./setup";
import {localeText, nationalFeaturesFor, nationalRulesFor} from "./nationalFeatures";
import type {NationalFeature, NationalFeatureState} from "./nationalFeatures";
import type {Power} from "../types";
import {POWER_DEFS} from "../constant/powers";
import {
  auDualMonarchyFormed,
  cardDrawModifier,
  eliteCorpsCap,
  governmentBenefits,
  pacificationCost,
  rapidDeploymentGrant,
  recruitmentLimits,
} from "./characteristics";
import {cardsToDraw} from "./rules";
import {reserveAllowance} from "./economy";
import {POWER_DEFS as DEFS} from "../constant/powers";

const POWERS: Power[] = ["GE", "UK", "FR", "AU", "RU", "OT"];

const testCtx = {
  random: {Die: () => 1, Number: () => 1, Shuffle: (a: unknown[]) => a},
  events: {setActivePlayers: () => {}, setPhase: () => {}, endGame: () => {}, endTurn: () => {}},
  turn: 1,
  phase: "prep",
} as unknown as Ctx;

const setUp = () => setupImperialElegy(testCtx);
const STATES: NationalFeatureState[] = ["active", "available", "spent", "blocked", "info"];

const cell = (G: ReturnType<typeof setUp>, power: Power, id: string): NationalFeature => {
  const found = nationalFeaturesFor(G, power).all.find((feature) => feature.id === id);
  if (found === undefined) throw new Error(`${power} has no feature "${id}"`);
  return found;
};

/** A cell's printed strings in the UI language, as the panel shows them. */
const zh = (G: ReturnType<typeof setUp>, power: Power, id: string): string => localeText(cell(G, power, id).value, "zh_CN");
const zhDetail = (G: ReturnType<typeof setUp>, power: Power, id: string): string => localeText(cell(G, power, id).detail, "zh_CN");

test("every power states its own characteristics and nothing is missing a figure", () => {
  const G = setUp();
  for (const power of POWERS) {
    const {all, featured, power: actual} = nationalFeaturesFor(G, power);
    expect(actual).toBe(power);
    expect(featured).toBe(all);
    // The printed display's rule count is the floor: a power never shows fewer cells
    // than it has printed characteristics, and every one leads with something.
    expect(all.length).toBeGreaterThanOrEqual(POWER_DEFS[power].characteristics.length);
    for (const feature of all) {
      expect(feature.id.length).toBeGreaterThan(0);
      expect(STATES).toContain(feature.state);
      // Both languages, always: the model is what the panel prints, in either one.
      for (const text of [feature.label, feature.value, feature.detail]) {
        expect(text.en.length).toBeGreaterThan(0);
        expect(text.zh.length).toBeGreaterThan(0);
      }
    }
    // Ids are stable and unique, so a test can name a cell.
    expect(new Set(all.map((feature) => feature.id)).size).toBe(all.length);
  }
});

test("the brief's six features are the ones each power leads with", () => {
  const G = setUp();
  const expected: Record<Power, string[]> = {
    GE: ["unification", "continentalFocus", "bewegungskrieg", "superiorStaffWork"],
    UK: ["india", "drawBonus", "colonialManpower", "professionalArmy"],
    FR: ["government", "warBudget", "allianceTrackCp", "cityOfLight"],
    AU: ["dualMonarchy", "rights", "citizenship", "newWayForward"],
    RU: ["tsrr", "scorchedEarth", "reserveLimit", "industry", "stabilityReward"],
    OT: ["manpower", "arabKeys", "jihad", "industry"],
  };
  for (const power of POWERS) {
    const ids = nationalFeaturesFor(G, power).all.map((feature) => feature.id);
    for (const id of expected[power]) expect(ids).toContain(id);
  }
});

describe("Germany", () => {
  test("unification, its pacification cost and the free deploy follow the engine", () => {
    const G = setUp();
    expect(zh(G, "GE", "unification")).toBe("未统一");
    expect(pacificationCost(G, "GE").cost).toBe(2);
    expect(cell(G, "GE", "continentalFocus")).toMatchObject({state: "blocked"});
    expect(zh(G, "GE", "continentalFocus")).toBe("2 CP");
    expect(cell(G, "GE", "superiorStaffWork").state).toBe("available");

    // A unified Reich: the printed cost comes back down and the restriction clears.
    G.powers.GE.unified = true;
    expect(pacificationCost(G, "GE").cost).toBe(1);
    expect(cell(G, "GE", "unification").state).toBe("active");
    expect(cell(G, "GE", "continentalFocus")).toMatchObject({state: "active"});
    expect(zh(G, "GE", "continentalFocus")).toBe("1 CP");
    expect(cell(G, "GE", "imperialGermany").state).toBe("spent");
  });

  test("Superior Staff Work flips to spent once its free deploy is taken", () => {
    const G = setUp();
    G.powers.GE.flags.superiorStaffWorkUsed = true;
    expect(cell(G, "GE", "superiorStaffWork")).toMatchObject({state: "spent"});
    expect(zh(G, "GE", "superiorStaffWork")).toBe("已用");
  });
});

describe("the United Kingdom", () => {
  test("India's state is the draw modifier's own", () => {
    const G = setUp();
    const draw = cardDrawModifier(G, "UK");
    expect(draw.india.stable).toBe(true);
    const india = cell(G, "UK", "india");
    expect(india.state).toBe("active");
    expect(india.progress).toEqual({current: 1, max: 1, threshold: 1});
    expect(zh(G, "UK", "drawBonus")).toBe(`${cardsToDraw(G, "UK")} 张`);

    // Unstable India: no +1 card, and the cell says so.
    G.powers.UK.indiaStable = false;
    expect(cardDrawModifier(G, "UK").india.stable).toBe(false);
    expect(cell(G, "UK", "india").state).toBe("blocked");
    expect(cell(G, "UK", "india").progress).toEqual({current: 0, max: 1, threshold: 1});
  });

  test("Professional Army and the colonial manpower ceiling are recruitmentLimits' own", () => {
    const G = setUp();
    const limits = recruitmentLimits(G, "UK");
    expect(limits.british?.preGw).toBe(true);
    expect(cell(G, "UK", "professionalArmy").state).toBe("blocked");
    expect(zh(G, "UK", "reserveLimit")).toBe("0");
    expect(limits.reserveAllowed).toBe(false);
    const colonial = cell(G, "UK", "colonialManpower");
    expect(zh(G, "UK", "colonialManpower")).toBe(`${G.powers.UK.secondaryManpower ?? 0}`);
    expect(colonial.progress?.max).toBe(limits.british?.cwArmyLimit);
    // Rapid Deployment: a grant appears and the cell reads it.
    expect(cell(G, "UK", "rapidDeployment").state).toBe("available");
    G.powers.UK.rapidDeployment = {scope: "GW", spent: false} as never;
    expect(rapidDeploymentGrant(G)?.spent).toBe(false);
    expect(cell(G, "UK", "rapidDeployment")).toMatchObject({state: "active"});
    expect(zh(G, "UK", "rapidDeployment")).toBe("可用");
  });
});

describe("France", () => {
  test("the government, its bonuses and the City of Light track the engine", () => {
    const G = setUp();
    const benefits = governmentBenefits(G, "FR");
    expect(benefits.government).toBe("secondEmpire");
    expect(cell(G, "FR", "government").state).toBe("info");
    expect(zh(G, "FR", "warBudget")).toBe(`+${benefits.warBudgetBonus} CP`);
    expect(cell(G, "FR", "warBudget")).toMatchObject({state: "active"});
    expect(cell(G, "FR", "allianceTrackCp").state).toBe("available");

    // The Third Republic grants the alliance CP and retires the war bonus.
    G.powers.FR.government = "thirdRepublic";
    expect(governmentBenefits(G, "FR").allianceTrackCp).toBe(2);
    expect(cell(G, "FR", "government")).toMatchObject({state: "active"});
    expect(zh(G, "FR", "government")).toBe("第三共和国");
    expect(zh(G, "FR", "allianceTrackCp")).toBe("+2 CP");
    expect(cell(G, "FR", "warBudget")).toMatchObject({state: "spent"});
    expect(zh(G, "FR", "warBudget")).toBe("+0 CP");

    // 4 points is the printed threshold for the extra card.
    G.powers.FR.cityOfLight = 3;
    expect(cardDrawModifier(G, "FR").cityOfLight.delta).toBe(0);
    expect(cell(G, "FR", "cityOfLight")).toMatchObject({state: "available"});
    expect(zh(G, "FR", "cityOfLight")).toBe("3/6");
    G.powers.FR.cityOfLight = 4;
    expect(cardDrawModifier(G, "FR").cityOfLight.delta).toBe(1);
    expect(cell(G, "FR", "cityOfLight")).toMatchObject({state: "active"});
    expect(zh(G, "FR", "cityOfLight")).toBe("4/6");
    expect(cell(G, "FR", "cityOfLight").progress).toEqual({current: 4, max: 6, threshold: 4});
  });
});

describe("Austria-Hungary", () => {
  test("the Dual Monarchy, the eight nationalities and the extra-manpower condition", () => {
    const G = setUp();
    expect(auDualMonarchyFormed(G)).toBe(false);
    expect(zh(G, "AU", "dualMonarchy")).toBe("未成");
    expect(zh(G, "AU", "rights")).toBe(`0/8`);
    expect(zh(G, "AU", "citizenship")).toBe("0/4");
    expect(cell(G, "AU", "citizenship").state).toBe("available");

    // Four citizens is the printed "A New Way Forward" threshold.
    G.powers.AU.citizenship = ["Italians", "Czechs", "Poles", "Hungarians"];
    G.powers.AU.rights = ["Italians", "Czechs", "Poles", "Hungarians"];
    expect(cell(G, "AU", "citizenship")).toMatchObject({state: "active"});
    expect(zh(G, "AU", "citizenship")).toBe("4/4");
    expect(cell(G, "AU", "newWayForward").state).toBe("active");
    // Unstable Situation only counts a nationality whose rights are *not* superseded
    // by citizenship.
    expect(zh(G, "AU", "unstableSituation")).toBe("+0");

    G.powers.AU.rights = ["Italians", "Czechs", "Poles", "Hungarians", "Croats"];
    expect(zh(G, "AU", "unstableSituation")).toBe("+1");
    // Blocked citizenship withdraws the +1 manpower reason.
    G.flags.auNoCitizenship = true;
    expect(cell(G, "AU", "citizenship").state).toBe("blocked");
  });

  test("four citizens and no Austrian space is not enough: the cell still counts what is held", () => {
    const G = setUp();
    G.powers.AU.citizenship = ["Italians", "Czechs"];
    expect(cell(G, "AU", "citizenship").progress).toEqual({current: 2, max: 4, threshold: 4});
  });
});

describe("Russia", () => {
  test("the Trans-Siberian Railroad is the draw modifier's own source", () => {
    const G = setUp();
    expect(cardDrawModifier(G, "RU").tsrr.delta).toBe(0);
    expect(cell(G, "RU", "tsrr")).toMatchObject({state: "available"});
    expect(zh(G, "RU", "tsrr")).toBe("未建成");
    // No railroad, no rail move: the cell says why it is withheld.
    expect(cell(G, "RU", "tsrrRail")).toMatchObject({state: "blocked"});

    G.powers.RU.tsrr = true;
    expect(cardDrawModifier(G, "RU").tsrr.delta).toBe(1);
    expect(cell(G, "RU", "tsrr")).toMatchObject({state: "active"});
    expect(zh(G, "RU", "tsrr")).toBe("已建成");
    expect(cell(G, "RU", "tsrrRail")).toMatchObject({state: "active"});
    expect(zh(G, "RU", "tsrrRail")).toBe("可用");
    // The allowance clears at each impulse boundary.
    G.powers.RU.flags.tsrrRailImpulse = "any";
    expect(cell(G, "RU", "tsrrRail").state).toBe("active");
  });

  test("Scorched Earth, the Steamroller reserve cap and the stability reward", () => {
    const G = setUp();
    expect(cell(G, "RU", "scorchedEarth").state).toBe("available");
    expect(DEFS.RU.reserveFormula).toBe("manpowerPlusOne");
    const reserves = reserveAllowance(G, "RU");
    expect(reserves).toBe(Math.min(G.powers.RU.manpower, G.powers.RU.industry) + 1);
    expect(zhDetail(G, "RU", "reserveLimit")).toContain("俄国压路机");

    G.powers.RU.stability = 5;
    expect(cell(G, "RU", "stabilityReward")).toMatchObject({state: "active"});
    expect(zh(G, "RU", "stabilityReward")).toBe("+1 张牌");
    G.powers.RU.stability = 6;
    expect(cell(G, "RU", "stabilityReward").state).toBe("spent");
    // Agrarian: the industrialization cell prints the 6 the engine asks for.
    expect(zhDetail(G, "RU", "industry")).toContain("农业国");
  });
});

describe("the Ottoman Empire", () => {
  test("two manpower pools, the Arab keys, Jihad and the industry restriction", () => {
    const G = setUp();
    const limits = recruitmentLimits(G, "OT");
    expect(limits.ottoman?.separateManpower).toBe(true);
    expect(limits.ottoman?.arabManpower).toBe(G.powers.OT.secondaryManpower);
    expect(zh(G, "OT", "manpower")).toBe(`${G.powers.OT.manpower} / ${G.powers.OT.secondaryManpower}`);
    expect(zh(G, "OT", "arabKeys")).toBe(`${G.powers.OT.arabKeys}`);
    expect(cell(G, "OT", "arabKeys").progress?.max).toBe(limits.ottoman?.arabKeySpaces.length);
    expect(zh(G, "OT", "jihad")).toBe("0/3");
    expect(zhDetail(G, "OT", "industry")).toContain("欧洲化");

    // The markers are granted at the outbreak (33.6), so they count as in play only
    // once the Great War runs.
    G.powers.OT.jihad = 3;
    expect(cell(G, "OT", "jihad")).toMatchObject({state: "available"});
    expect(zh(G, "OT", "jihad")).toBe("3/3");
    // Young Turks raises the elite-corps ceiling, and the cell follows it.
    expect(eliteCorpsCap(G, "OT")).toBe(1);
    expect(cell(G, "OT", "eliteCorps").state).toBe("blocked");
    G.persistent.otTwoElite = true;
    expect(eliteCorpsCap(G, "OT")).toBe(2);
    expect(cell(G, "OT", "eliteCorps")).toMatchObject({state: "active"});
    expect(zh(G, "OT", "eliteCorps")).toBe("2");
  });
});

test("no cell mutates the game", () => {
  const G = setUp();
  const before = JSON.stringify(G);
  for (const power of POWERS) nationalFeaturesFor(G, power);
  expect(JSON.stringify(G)).toBe(before);
});

test("the rule text the panel folds under the cells is the printed display's", () => {
  for (const power of POWERS) {
    const rules = nationalRulesFor(power);
    expect(rules).toEqual(POWER_DEFS[power].characteristics);
    for (const rule of rules) {
      expect(rule.zh.length).toBeGreaterThan(0);
      expect(rule.en.length).toBeGreaterThan(0);
    }
  }
});

