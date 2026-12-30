/**
 * 33.2.2: "Only the UK player can control India."  That holds before as well as
 * after independence: no effect, treaty, colonial-war transfer or legacy save may
 * write another power's control marker into India, and India never counts as a
 * key for a non-UK controller.  Bengal remains an ordinary separate space.
 */
import type {Ctx} from "boardgame.io";
import type {GreatWarState, ImperialElegyState, PendingDecision} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {
  applyIndiaIndependence,
  placeControlMarker,
  removeUnit,
  resolveEffects,
} from "./engine/effects";
import {
  classifyVictory,
  createWarState,
} from "./engine/limitedWar";
import {applyTreatyChoice, treatyOptionsFor, treatySpaceOptions} from "./engine/treatyChoice";
import {applyColonialTransferTo, colonialTransferOptions} from "./engine/greatWarFlow";
import type {GwColonialWarRoll} from "./engine/greatWarFlow";
import {mayControlIndia, recomputeTracks, setSpaceControl} from "./engine/rules";

const makeCtx = (dice: number[] = [], playerID: string | null = "0"): Ctx => {
  let index = 0;
  return {
    playerID,
    random: {Die: (_sides: number) => dice[Math.min(index++, dice.length - 1)] ?? 3},
    events: {
      setPhase: () => undefined,
      setActivePlayers: () => undefined,
      endGame: () => undefined,
      endTurn: () => undefined,
    },
    turn: 1,
    phase: "action",
  } as unknown as Ctx;
};

const fresh = (): ImperialElegyState => setupImperialElegy(makeCtx());

const logArgs = (G: ImperialElegyState, key: string) =>
  G.log.filter((entry) => entry.key === key).map((entry) => entry.args);

const gwState = (): GreatWarState => ({
  active: true,
  turn: 1,
  order: ["UK", "GE"],
  belligerents: ["UK", "GE"],
  neutrals: [],
  te: ["UK"],
  ta: ["GE"],
  usIn: false,
  italyIn: false,
  usStability: 3,
  usManpower: 3,
  usBudget: 4,
  italyStability: 3,
  italyManpower: 2,
  italyBudget: 2,
  trenches: {},
  lastColonialWar: null,
  victor: null,
  outbreakDone: true,
  nationalWillDone: true,
  bonusImpulses: [],
});

const forgedTreaty = (victory: ReturnType<typeof classifyVictory>): PendingDecision => ({
  id: "forged",
  kind: "treatyOption",
  power: "GE",
  prompt: "Choose a treaty option",
  options: [{
    id: "territorialCession",
    label: "Territorial Cession",
    data: {
      option: "territorialCession",
      choice: {option: "territorialCession", spaces: ["india"], beneficiary: "GE"},
    },
  }],
  context: {victory},
  createdAt: 1,
}) as unknown as PendingDecision;

describe("33.2.2 only the UK may control India", () => {
  test("the central control writer refuses every other controller", () => {
    const G = fresh();
    expect(G.spaces.india.control).toBe("UK");
    expect(mayControlIndia(G, "UK")).toBe(true);
    expect(mayControlIndia(G, "GE")).toBe(false);
    expect(mayControlIndia(G, "Independent")).toBe(false);

    expect(setSpaceControl(G, "india", "GE")).toBe(false);
    expect(G.spaces.india.control).toBe("UK");
    // No marker is the other legal value (a rebellion, or independence).
    expect(setSpaceControl(G, "india", null)).toBe(true);
    expect(G.spaces.india.control).toBeNull();
    expect(setSpaceControl(G, "india", "UK")).toBe(true);

    applyIndiaIndependence(G);
    expect(mayControlIndia(G, "UK")).toBe(false);
    expect(setSpaceControl(G, "india", "UK")).toBe(false);
    expect(setSpaceControl(G, "india", "GE")).toBe(false);
    expect(G.spaces.india.control).toBeNull();
  });

  test("placeControlMarker skips and logs a non-UK marker", () => {
    const G = fresh();
    placeControlMarker(G, "india", "GE", "GE");
    expect(G.spaces.india.control).toBe("UK");
    expect(logArgs(G, "indiaMarkerRejected")).toEqual(
      expect.arrayContaining([expect.objectContaining({space: "india", marker: "control"})]),
    );

    placeControlMarker(G, "india", "UK", "UK");
    expect(G.spaces.india.control).toBe("UK");
  });

  test("a card controlSpace effect cannot hand India to another power", () => {
    const G = fresh();
    expect(resolveEffects(G, makeCtx(), "GE", [{type: "controlSpace"}], {targetSpace: "india"})).toBe(true);
    expect(G.spaces.india.control).toBe("UK");
    expect(logArgs(G, "indiaMarkerRejected")).toEqual(
      expect.arrayContaining([expect.objectContaining({space: "india", marker: "control"})]),
    );

    expect(resolveEffects(G, makeCtx(), "UK", [{type: "controlSpace"}], {targetSpace: "india"})).toBe(true);
    expect(G.spaces.india.control).toBe("UK");
  });

  test("a minorIndependence effect cannot make India a minor's holding", () => {
    const G = fresh();
    G.spaces.india.rebellion = {minor: "GE", step: 0, rebels: []};
    expect(resolveEffects(G, makeCtx(), "GE", [{type: "minorIndependence"}], {targetSpace: "india"})).toBe(true);
    expect(G.spaces.india.control).toBe("UK");
    expect(G.spaces.india.rebellion).toBeNull();
    expect(logArgs(G, "indiaMarkerRejected")).toEqual(
      expect.arrayContaining([expect.objectContaining({space: "india", marker: "control"})]),
    );
  });

  test("recomputeTracks never counts India for a legacy non-UK controller", () => {
    const G = fresh();
    const geBefore = G.powers.GE.colonialKeys;
    const ukBefore = G.powers.UK.colonialKeys;
    G.spaces.india.control = "GE";
    recomputeTracks(G);
    expect(G.powers.GE.colonialKeys).toBe(geBefore);
    // The UK loses the Crown Jewel's 2 colonial keys; nobody else gains them.
    expect(G.powers.UK.colonialKeys).toBe(ukBefore - 2);
  });
});

describe("33.2.2 treaties cannot name India before independence either", () => {
  const indiaWar = (): {G: ImperialElegyState; victory: ReturnType<typeof classifyVictory>} => {
    const G = fresh();
    G.spaces.india.occupiedBy = "GE";
    const war = createWarState(G, "GE", "UK", "conquest", ["india"], 2);
    war.status = "victory";
    G.war = war;
    return {G, victory: classifyVictory(G, war)};
  };

  test("treaty option and space generation exclude India", () => {
    const {G, victory} = indiaWar();
    expect(victory.victor).toBe("attacker");
    expect(treatyOptionsFor(G, G.war!, victory).some((entry) => entry.option === "territorialCession")).toBe(false);
    for (const entry of treatyOptionsFor(G, G.war!, victory)) expect(entry.spaces).not.toContain("india");
    expect(treatySpaceOptions(G, "territorialCession", victory)).toEqual([]);
  });

  test("a forged cession into India is rejected with india-uk-only", () => {
    const {G, victory} = indiaWar();
    const result = applyTreatyChoice(G, forgedTreaty(victory), "territorialCession");
    expect(result.ok).toBe(false);
    expect(result.issues).toEqual(["india-uk-only"]);
    expect(G.spaces.india.control).toBe("UK");
  });
});

describe("33.2.2 29.2 colonial war cannot transfer India", () => {
  test("the option list and the applier both exclude India", () => {
    const G = fresh();
    G.gw = gwState();
    for (const id of [...G.spaces.india.units]) removeUnit(G, id);
    // A German-held India would otherwise be a legal TE colonial-war target.
    G.spaces.india.control = "GE";
    expect(colonialTransferOptions(G, "asia", "te")).not.toContain("india");

    const roll = {transfers: []} as unknown as GwColonialWarRoll;
    applyColonialTransferTo(G, makeCtx(), "asia", "te", "UK", "india", roll);
    expect(G.spaces.india.control).toBe("GE");
    expect(roll.transfers).toEqual([]);
    expect(logArgs(G, "indiaMarkerRejected")).toEqual(
      expect.arrayContaining([expect.objectContaining({space: "india", marker: "control"})]),
    );
  });

  test("Bengal still moves normally", () => {
    const G = fresh();
    G.gw = gwState();
    for (const id of [...G.spaces.bengal.units]) removeUnit(G, id);
    G.spaces.bengal.control = "GE";
    expect(colonialTransferOptions(G, "asia", "te")).toContain("bengal");
  });
});

describe("GW independence keeps the occupation marker until units leave", () => {
  test("occupiedBy survives while displacement is skipped", () => {
    const G = fresh();
    G.gw = gwState();
    G.spaces.india.occupiedBy = "GE";
    applyIndiaIndependence(G);
    expect(G.spaces.india.occupiedBy).toBe("GE");
  });

  test("outside the GW the marker is cleared with the displaced units", () => {
    const G = fresh();
    G.spaces.india.occupiedBy = "GE";
    applyIndiaIndependence(G);
    expect(G.spaces.india.occupiedBy).toBeNull();
  });
});
