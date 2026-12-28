/**
 * Great-War scenario setup: the printed scenario pages (`IE_playbook.pdf` pp. 7-10)
 * and the map facts they depend on — Hanover's North Sea anchor making it a port
 * (3.2.7), the German Alsace-Lorraine, the alternate GWs' five-step setup (build
 * points, uncontrolled keys, manpower, legal placement), the printed alliances and
 * Poland's reserve box (22.5(1)), 25.7's initiative order, and 31.0 replaced by
 * "the team that wins the GW wins the game, all other players lose".
 */

import type {Ctx} from "boardgame.io";
import {setupImperialElegy} from "./engine/setup";
import {SPACES, portBoxes} from "./constant/spaces";
import {POWERS, PendingDecision} from "./types";
import type {ImperialElegyState, Power} from "./types";
import {SCENARIOS} from "./constant/scenarios";
import {PORT_NAVAL_LIMIT, landStackingLimit, recomputeTracks} from "./engine/rules";
import {altGwVictoryOnly, offMapControlMarkerOf, offMapControlMarkers, startingGwTurn} from "./engine/scenario";
import {openGwBuildPointDecision} from "./engine/scenarioSetup";
import {redactForView} from "./engine/privacy";
import {POWER_DEFS} from "./constant/powers";
import {resolvePending} from "./moves";
import {endGreatWar} from "./engine/greatWar";
import {beginGwTurn} from "./engine/greatWarFlow";
import {logText} from "./components/logText";

const ctxOf = (die = 1, playerID: string | null = "0"): Ctx =>
  ({
    playerID,
    random: {Die: (sides: number) => (die === 1 ? sides : Math.min(sides, die))},
    events: {
      setPhase: () => undefined,
      setActivePlayers: () => undefined,
      endGame: () => undefined,
      endTurn: () => undefined,
    },
    turn: 1,
    phase: "prep",
  } as unknown as Ctx);

const setupRaw = (scenario: string): ImperialElegyState =>
  setupImperialElegy(ctxOf(), {scenario});

const seatCtx = (power: Power): Ctx => ctxOf(1, String(POWERS.indexOf(power)));

/** Answer setup pendings with their first option until the opening procedure finishes. */
const answerSetup = (G: ImperialElegyState, stopAtKind?: string): void => {
  let guard = 0;
  while (G.pending !== null && guard < 512) {
    if (stopAtKind !== undefined && G.pending.kind === stopAtKind) return;
    guard += 1;
    const pending: PendingDecision = G.pending;
    const option = pending.options[0];
    expect(option).toBeDefined();
    expect(resolvePending(G, seatCtx(pending.power), option.id)).toBeUndefined();
  }
  expect(guard).toBeLessThan(512);
};

/** The full printed setup, with every decision answered by its deterministic first option. */
const setup = (scenario: string): ImperialElegyState => {
  const G = setupRaw(scenario);
  answerSetup(G);
  return G;
};

const navalUnits = (G: ImperialElegyState) =>
  Object.values(G.units).filter((unit) => unit.kind === "squadron" || unit.kind === "dreadnought");

const armies = (G: ImperialElegyState) =>
  Object.values(G.units).filter((unit) => unit.kind === "army" || unit.kind === "minorArmy" || unit.kind === "italianArmy" || unit.kind === "usArmy");

test("Hanover is a North Sea port (the GW tutorial places the German fleet there)", () => {
  expect(SPACES.hanover.ports).toEqual(["north-atlantic"]);
  expect(portBoxes("hanover")).toEqual(["north-atlantic"]);
});

test("every naval unit the GW tutorial places stands in a port", () => {
  const G = setup("gwTutorial");
  const misplaced = navalUnits(G).filter((unit) => {
    if (unit.space === null || unit.space === undefined) return true;
    return portBoxes(unit.space).length === 0 && SPACES[unit.space]?.type !== "navalBox";
  });
  expect(misplaced).toEqual([]);
  // "Hanover: 3 dreadnoughts, 1 squadron" — the port can hold all four.
  const hanover = G.spaces.hanover.units
    .map((id) => G.units[id])
    .filter((unit) => unit !== undefined && (unit.kind === "squadron" || unit.kind === "dreadnought"));
  expect(hanover).toHaveLength(4);
});

test("the historical setup's Alsace-Lorraine is German", () => {
  const G = setup("gwTutorial");
  expect(G.spaces["alsace-lorraine"].control).toBe("GE");
  // The printed "1 army, level 2 fort" stand there.
  const units = G.spaces["alsace-lorraine"].units.map((id) => G.units[id]).filter((unit) => unit?.owner === "GE");
  expect(units.length).toBeGreaterThan(0);
  expect(G.spaces["alsace-lorraine"].fort).toMatchObject({power: "GE", level: 2});
});

test("the GW tutorial's Rapid Deployment is already accounted for by the setup", () => {
  // Playbook p. 7: the setup already accounts for the UK Rapid Deployment.
  const G = setup("gwTutorial");
  expect(G.powers.UK.rapidDeployment).toMatchObject({scope: "gw", spent: true});
});

test("a scenario that prints 'Italy: Unified' marks Italy unified at runtime", () => {
  for (const id of ["gwTutorial", "altGw2", "altGw3"] as const) {
    const G = setup(id);
    expect(G.persistent.italyUnified).toBe(true);
    expect(SCENARIOS[id].italy?.unified).toBe(true);
  }
  // A scenario that prints "Italy: Not unified" must not.
  expect(setup("altGw1").persistent.italyUnified).toBeUndefined();
});

test("alternate-GW order: GE's alliance first, or the UK's when GE is neutral", () => {
  expect(setup("altGw1").gw?.order).toEqual(["GE", "UK", "FR", "AU", "OT", "RU"]);
  expect(setup("altGw2").gw?.order).toEqual(["RU", "FR", "GE", "AU"]);
  // GE in the TE leads; in the TA the TA leads; neutral, 25.7 gives the UK's
  // alliance the first impulse.
  expect(setup("altGw3").gw?.order).toEqual(["UK", "FR", "OT", "RU"]);
  // All four alternate/GW setups are 2v2 or 3v3, so no bonus chit is printed.
  for (const id of ["altGw1", "altGw2", "altGw3"] as const) expect(setup(id).gw?.bonusImpulseSide ?? null).toBeNull();
});

const defIndustryCap = (power: Power): number => POWER_DEFS[power].industryCards.length - 1;

test("alternate-GW build points are offered first, then step 3 opens before the GW planning starts", () => {
  const G = setupRaw("altGw2");
  expect(G.buildPoints?.remaining).toEqual({GE: 7, UK: 5, FR: 6, AU: 6, RU: 6, OT: 6});
  expect(G.flags.gwSetupPending).toBe(true);
  expect(G.pending?.kind).toBe("gwBuildPoint");
  const industryBefore = Object.fromEntries(POWERS.map((power) => [power, G.powers[power].industry])) as Record<Power, number>;
  let guard = 0;
  while (G.pending?.kind === "gwBuildPoint" && guard < 64) {
    guard += 1;
    const pick = G.pending.options.find((entry) => entry.id === "industry") ?? G.pending.options[0];
    expect(resolvePending(G, seatCtx(G.pending.power), pick.id)).toBeUndefined();
  }
  expect(G.buildPoints?.remaining).toEqual({GE: 0, UK: 0, FR: 0, AU: 0, RU: 0, OT: 0});
  expect(G.flags.gwSetupPending).toBe(true);
  expect(G.pending?.kind).toBe("gwUncontrolledKey");
  const printed = SCENARIOS.altGw2.special.altGw!.buildPoints!;
  for (const power of POWERS) {
    // The printed industry track stops at its last box (6, GE 7); once it is
    // full, the loop spends the remaining points on stability instead.
    expect(G.powers[power].industry).toBe(Math.min(
      defIndustryCap(power),
      industryBefore[power] + (printed[power] ?? 0),
    ));
  }
  answerSetup(G);
  expect(G.flags.gwSetupPending).toBeUndefined();
  expect(G.pending).toBeNull();
});

test("the build-point opener only offers points that are still unspent", () => {
  const G = setup("altGw1");
  G.buildPoints!.remaining = {GE: 0, UK: 0, FR: 0, AU: 0, RU: 0, OT: 0};
  G.pending = null;
  G.flags.gwSetupPending = false;
  expect(openGwBuildPointDecision(G)).toBe(false);
});

test("alternate-GW setup takes its printed uncontrolled keys and derives manpower", () => {
  for (const id of ["altGw1", "altGw2", "altGw3"] as const) {
    const G = setup(id);
    const def = SCENARIOS[id];
    const claimed = G.log.filter((entry) => entry.key === "gwSetupControl");
    expect(claimed.length).toBeGreaterThan(0);
    for (const entry of claimed) {
      expect(G.spaces[String(entry.args?.space)].control).toBe(entry.power);
    }
    const printedTotal = Object.values(def.special.altGw!.uncontrolledKeys).reduce(
      (total, counts) => total + (counts?.africa ?? 0) + (counts?.asia ?? 0),
      0,
    );
    expect(claimed.length).toBeLessThanOrEqual(printedTotal);
    // Step 3's exact quota and step 4's manpower derivation (GW active skips the
    // normal track recompute, so setup applies the printed key track explicitly).
    for (const power of POWERS) {
      const quota = def.special.altGw!.uncontrolledKeys[power];
      const taken = claimed.filter((entry) => entry.power === power).length;
      if (quota !== undefined) expect(taken).toBeLessThanOrEqual(quota.africa + quota.asia);
      const p = G.powers[power];
      const powerDef = POWER_DEFS[power];
      const keyIndex = Math.max(0, Math.min(powerDef.keyManpower.length - 1, p.territorialKeys));
      expect(p.manpower).toBe(powerDef.keyManpower[keyIndex]);
      if (power === "UK") {
        const secondary = powerDef.secondaryKeyManpower ?? powerDef.keyManpower;
        expect(p.secondaryManpower).toBe(secondary[Math.min(secondary.length - 1, p.colonialKeys)]);
      }
      if (power === "OT") {
        const secondary = powerDef.secondaryKeyManpower ?? powerDef.keyManpower;
        expect(p.secondaryManpower).toBe(secondary[Math.min(secondary.length - 1, p.arabKeys ?? 0)]);
      }
    }
    // The final tracks match the board; recomputing is idempotent.
    const clone = JSON.parse(JSON.stringify(G)) as ImperialElegyState;
    recomputeTracks(clone);
    for (const power of POWERS) {
      expect(clone.powers[power].territorialKeys).toBe(G.powers[power].territorialKeys);
      expect(clone.powers[power].colonialKeys).toBe(G.powers[power].colonialKeys);
    }
  }
});

test("alternate-GW step 3 is a turn-order player decision and the UK picks twice per placement", () => {
  const G = setupRaw("altGw1");
  // Spend only the opening build points, then enter step 3.
  let guard = 0;
  while (G.pending?.kind === "gwBuildPoint" && guard < 64) {
    guard += 1;
    const pick = G.pending.options.find((entry) => entry.id === "industry") ?? G.pending.options[0];
    expect(resolvePending(G, seatCtx(G.pending.power), pick.id)).toBeUndefined();
  }
  expect(G.pending?.kind).toBe("gwUncontrolledKey");
  // altGw1 starts in GE's alliance (GE, UK, FR, AU, OT, RU) and GE claims first.
  expect(G.pending?.power).toBe("GE");
  const geOptions = G.pending?.options.map((entry) => entry.id) ?? [];
  expect(geOptions.length).toBeGreaterThan(0);
  expect(geOptions.every((space) => SCENARIOS.altGw1.special.altGw!.uncontrolledKeys.GE !== undefined
    && ["africa", "asia"].includes(SPACES[space]?.region ?? ""))).toBe(true);
  // GE's choice becomes public control and advances to the UK's placement.
  const first = G.pending!.options[0].id;
  expect(resolvePending(G, seatCtx("GE"), first)).toBeUndefined();
  expect(G.spaces[first].control).toBe("GE");
  expect(G.log.some((entry) => entry.key === "gwSetupControl" && entry.power === "GE" && entry.args?.space === first)).toBe(true);
  expect(G.pending?.power).toBe("UK");
  const ukFirst = G.pending!.options[0].id;
  expect(resolvePending(G, seatCtx("UK"), ukFirst)).toBeUndefined();
  // The UK's second pick of the same placement is the same seat again, not the next power.
  expect(G.pending?.power).toBe("UK");
  expect(G.pending?.kind).toBe("gwUncontrolledKey");
});

test("alternate-GW step 5 stages secret deployments privately, then reveals every printed counter together", () => {
  const G = setupRaw("altGw1");
  answerSetup(G, "gwDeployUnit");
  expect(G.pending?.kind).toBe("gwDeployUnit");
  expect(G.pending?.power).toBe("GE");
  const chosen = G.pending!.options[1]?.id ?? G.pending!.options[0].id;
  const geBefore = Object.values(G.units).filter((unit) => unit.owner === "GE").length;
  expect(resolvePending(G, seatCtx("GE"), chosen)).toBeUndefined();
  // The staged pick is private to GE and its unit is not on the public board yet.
  expect(String(G.powers.GE.flags.altGwDeployPicks)).toContain(chosen);
  expect(Object.values(G.units).filter((unit) => unit.owner === "GE").length).toBe(geBefore);
  const ukView = redactForView(G, String(POWERS.indexOf("UK")), ctxOf(1, String(POWERS.indexOf("UK"))));
  expect(ukView.powers.GE.flags.altGwDeployPicks).toBeUndefined();
  expect(ukView.pending?.options ?? []).toEqual([]);
  expect(ukView.log.some((entry) => JSON.stringify(entry.args ?? {}).includes(chosen))).toBe(false);
  // Finish the secret deployments; only then are all counters materialised and the staging cleared.
  answerSetup(G);
  expect(G.pending).toBeNull();
  expect(G.flags.gwSetupPending).toBeUndefined();
  for (const power of POWERS) expect(G.powers[power].flags.altGwDeployPicks).toBeUndefined();
  const geUnits = Object.values(G.units).filter((unit) => unit.owner === "GE");
  expect(geUnits.some((unit) => unit.space === chosen)).toBe(true);
  const printed = SCENARIOS.altGw1.special.altGw!.units!.GE!.reduce((total, entry) => total + entry.count, 0);
  expect(geUnits.length).toBe(printed);
});

test.each(["altGw2", "altGw3"])("%s places Italy's printed inventory in Italy, not in uncontrolled spaces", (id) => {
  const G = setup(id);
  const italian = Object.values(G.units).filter((unit) => unit.owner === "IT");
  expect(italian.length).toBeGreaterThan(0);
  const deployable = new Set(["rome", "piedmont", "lombardy", "tuscany", "naples"]);
  for (const unit of italian) {
    if (unit.space === null || unit.space === undefined) continue;
    // Scenario 2's Tripoli/Benghazi/Cyprus holdings are not unit spaces.
    expect(deployable.has(unit.space)).toBe(true);
  }
  // 22.4: the fleet sits in Naples/Piedmont, never in an ocean box.
  for (const unit of italian.filter((entry) => entry.kind === "squadron" || entry.kind === "dreadnought")) {
    expect(["naples", "piedmont"]).toContain(unit.space);
  }
  expect(italian.filter((unit) => unit.kind === "italianArmy")).toHaveLength(3);
});

test.each(["altGw1", "altGw2", "altGw3"] as const)("%s places every printed counter in a legal position", (id) => {
  const G = setup(id);
  // Naval units in ports, no port over capacity, at most two per non-main submap.
  const perPort: Record<string, number> = {};
  for (const unit of navalUnits(G)) {
    if (unit.space === null || unit.space === undefined) continue;
    expect(portBoxes(unit.space).length > 0 || SPACES[unit.space]?.type === "navalBox").toBe(true);
    perPort[unit.space] = (perPort[unit.space] ?? 0) + 1;
  }
  for (const [space, count] of Object.entries(perPort)) {
    if (SPACES[space]?.type === "navalBox") continue;
    expect(count).toBeLessThanOrEqual(PORT_NAVAL_LIMIT);
  }
  // Land stacking: the normal limit, and at most two setup armies of one power.
  for (const [space, state] of Object.entries(G.spaces)) {
    if (SPACES[space]?.type === "navalBox") continue;
    const land = state.units.map((unitId) => G.units[unitId]).filter((unit) => unit !== undefined && !unit.naval);
    expect(land.length).toBeLessThanOrEqual(landStackingLimit(space));
    for (const power of POWERS) {
      const ownArmies = land.filter((unit) => unit.owner === power && (unit.kind === "army" || unit.kind === "minorArmy"));
      expect(ownArmies.length).toBeLessThanOrEqual(2);
    }
  }
  if (id !== "altGw1") {
    const rome = G.spaces.rome.units.map((unitId) => G.units[unitId]).filter((unit) => unit?.owner === "IT" && unit.kind === "italianArmy");
    expect(rome.length).toBeLessThanOrEqual(2);
  }
});

test("no printed alternate-GW counter is dropped", () => {
  for (const id of ["altGw1", "altGw2", "altGw3"] as const) {
    const def = SCENARIOS[id];
    const G = setup(id);
    for (const power of POWERS) {
      const inventory = def.special.altGw?.units?.[power] ?? [];
      const printed = inventory.reduce((total, entry) => total + entry.count, 0);
      if (printed === 0) continue;
      const placed = Object.values(G.units).filter((unit) => unit.owner === power).length;
      expect(placed).toBeGreaterThanOrEqual(printed);
    }
    const italy = def.special.altGw?.units?.Italy ?? [];
    if (italy.length > 0) {
      const printed = italy.reduce((total, entry) => total + entry.count, 0);
      expect(Object.values(G.units).filter((unit) => unit.owner === "IT").length).toBeGreaterThanOrEqual(printed);
    }
  }
});

test("alternate GW 1 gives AU the printed Papal States alliance", () => {
  const G = setup("altGw1");
  expect(G.spaces.rome.ally).toBe("AU");
  expect(G.spaces.rome.control).toBe("Papal States");
});

test("alternate GW 2 records independent Poland, allied to AU and at war with RU", () => {
  const G = setup("altGw2");
  expect(G.spaces.poland.control).toBe("Poland");
  expect(G.spaces.poland.ally).toBe("AU");
  expect(G.persistent["startingWar:RU:Poland"]).toBe(true);
  expect(G.log.some((entry) => entry.key === "scenarioStartingWar")).toBe(true);
  // 22.5(1): the printed "1 reserve army" waits in the Polish reserve box.
  const reserve = G.nonPlayerBuildBox?.poland?.reserveArmies ?? [];
  expect(reserve).toHaveLength(1);
  const unit = G.units[reserve[0]];
  expect(unit).toMatchObject({owner: "Poland", kind: "reserveArmy", steps: 1});
});

test("only the alternate GW pages replace 31.0's neutral-VP comparison", () => {
  expect(altGwVictoryOnly(setup("altGw1"))).toBe(true);
  expect(altGwVictoryOnly(setup("altGw2"))).toBe(true);
  expect(altGwVictoryOnly(setup("altGw3"))).toBe(true);
  expect(altGwVictoryOnly(setup("gwTutorial"))).toBe(false);
  expect(altGwVictoryOnly(setup("campaign"))).toBe(false);
});

test("an alternate GW's alliance victory is not stolen by a neutral player", () => {
  // Alternate GW 3: TE = FR/RU, TA = UK/OT, neutral = GE/AU.
  const G = setup("altGw3");
  G.powers.OT.eliminated = true;
  // A neutral with huge VP must not win: 31.0 becomes "the team that wins the GW
  // wins the game, all other players lose".
  G.powers.GE.vp = 999;
  endGreatWar(G, ctxOf(), "onePower");
  expect(G.gw?.victor).toBe("te");
  expect(G.result?.winners.sort()).toEqual(["FR", "RU"]);
  expect(G.result?.winners).not.toContain("GE");
});

test("every GW scenario grants and logs the printed 33.6 Jihad markers", () => {
  // The scenario setup is the printed Outbreak Step, so it must write the same
  // `jihadMarkersGained` line the campaign path logs when the war breaks out.
  for (const id of ["gwTutorial", "altGw1", "altGw2", "altGw3"] as const) {
    const G = setup(id);
    expect(G.powers.OT.jihad).toBe(3);
    const gained = G.log.find((entry) => entry.key === "jihadMarkersGained");
    expect(gained?.power).toBe("OT");
    expect(gained?.args).toMatchObject({markers: 3, total: 3});
    expect(gained?.gwTurn).toBe(0);
  }
  // A campaign start is not a GW start: no markers until the war breaks out.
  expect(setup("campaign").log.some((entry) => entry.key === "jihadMarkersGained")).toBe(false);
});

test("every GW scenario still opens inside the Great War", () => {
  for (const id of ["gwTutorial", "altGw1", "altGw2", "altGw3"] as const) {
    expect(startingGwTurn(setup(id))).toBe(0);
  }
});

test("a Great-War scenario does not claim the 1850 campaign has begun", () => {
  for (const id of ["gwTutorial", "altGw1", "altGw2", "altGw3"] as const) {
    const G = setup(id);
    expect(G.log.some((entry) => entry.key === "campaignStarted")).toBe(false);
    expect(G.log.some((entry) => entry.key === "greatWarOutbreak")).toBe(true);
  }
  expect(setup("campaign").log.some((entry) => entry.key === "campaignStarted")).toBe(true);
});

test("a scenario opening inside the war names no inciting card and prints its neutral Italy", () => {
  // The setup *is* the printed Outbreak Step, so the line names no card; a unified
  // non-player Italy in the neutral box is named in the sentence (p. 7's
  // "Neutral: OT and Italy"), without touching the winter entry list.
  for (const id of ["gwTutorial", "altGw1", "altGw2", "altGw3"] as const) {
    const G = setup(id);
    const outbreak = G.log.find((entry) => entry.key === "greatWarOutbreak");
    expect(outbreak?.args?.incident).toBe("");
    const unified = SCENARIOS[id].italy?.unified === true;
    expect(outbreak?.args?.italy).toBe(unified ? "neutral" : "");
  }
  const G = setup("gwTutorial");
  expect(G.gw?.neutrals).toEqual(["OT"]);
});

test("the planning step is written to the log once per GW turn", () => {
  const G = setup("gwTutorial");
  const turn = G.gw?.turn ?? 0;
  // Both `prepBegin` and the planning hook call beginGwTurn; log it once.
  beginGwTurn(G, ctxOf());
  beginGwTurn(G, ctxOf());
  const planning = G.log.filter((entry) => entry.key === "gwPlanning" && entry.args?.turn === turn);
  expect(planning).toHaveLength(1);
});

test("the GW tutorial records Fiji as a UK off-map control marker without inventing a map space", () => {
  const G = setup("gwTutorial");
  expect(SPACES.fiji).toBeUndefined();
  expect(G.spaces.fiji).toBeUndefined();
  expect(offMapControlMarkerOf(G, "fiji")).toBe("UK");
  expect(offMapControlMarkers(G)).toEqual([{key: "fiji", power: "UK", name: "Fiji", nameZh: "斐济"}]);
  const logged = G.log.find((entry) => entry.key === "offMapControlMarker");
  expect(logged?.power).toBe("UK");
  expect(logged?.args).toMatchObject({key: "fiji", name: "Fiji", nameZh: "斐济"});
  // The line is written after the war is live, so it reads GW 0, not the frozen
  // campaign turn 7, and the Chinese sentence names Fiji from its own data.
  expect(logged?.gwTurn).toBe(0);
  const outbreakIndex = G.log.findIndex((entry) => entry.key === "greatWarOutbreak");
  expect(G.log.indexOf(logged!)).toBeGreaterThan(outbreakIndex);
  expect(logText(logged!, "zh_CN")).toContain("斐济");
  expect(logText(logged!, "zh_CN")).not.toContain("Fiji");
});

test("the last alternate-GW setup pick starts GW turn 0 when the planning phase is active", () => {
  const G = setupRaw("altGw2");
  G.phase = "gwPlanning";
  answerSetup(G);
  expect(G.pending).toBeNull();
  expect(G.flags.gwSetupPending).toBeUndefined();
  expect(G.flags.setupDecisionsDone).toBe(true);
  expect(G.gw?.budgetTurn).toBe(0);
});
