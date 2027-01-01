/**
 * 25.7: "The alliances set their turn order secretly and then reveal them simultaneously.
 * … If players cannot decide, use a die roll to determine the order."
 *
 * Before this change an alliance that submitted no order kept the 4.3 seat order
 * (GE, UK, FR, AU, RU, OT) and the engine recorded a review default instead of rolling.
 * The roll now decides and is stored as that alliance's order, so every later
 * `rebuildGwOrder` (planning steps, 30.1) keeps the same sequence.
 */
import type {Ctx} from "boardgame.io";
import type {GreatWarState, ImperialElegyState} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {rebuildGwOrder, setGwOrderChoice} from "./engine/greatWar";
import {startGwManeuver} from "./engine/greatWarFlow";

const makeCtx = (dice: number[], playerID: string | null = "0"): Ctx => {
  let index = 0;
  return {
    playerID,
    random: {Die: (_sides: number) => dice[Math.min(index++, dice.length - 1)] ?? 1},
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

const gwState = (overrides: Partial<GreatWarState> = {}): GreatWarState => ({
  active: true,
  turn: 0,
  order: [],
  belligerents: ["GE", "AU", "FR", "RU"],
  neutrals: ["UK", "OT"],
  te: ["FR", "RU"],
  ta: ["GE", "AU"],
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
  combatCardsInFront: [],
  orderChoice: {te: null, ta: null},
  ...overrides,
} as GreatWarState);

const planningFixture = (): ImperialElegyState => {
  const G = setupImperialElegy(makeCtx([3]));
  G.gw = gwState();
  G.phase = "gwPlanning";
  G.powers.GE.alliance = "taCommitted";
  G.powers.AU.alliance = "taCommitted";
  G.powers.FR.alliance = "teCommitted";
  G.powers.RU.alliance = "teCommitted";
  G.powers.UK.alliance = "neutral";
  G.powers.OT.alliance = "neutral";
  G.units = {};
  for (const state of Object.values(G.spaces)) {
    state.units = [];
    state.trench = null;
    state.trenchLine = false;
  }
  return G;
};

/** The whole order, with the alternating slots intact. */
const whyOrder = (G: ImperialElegyState): GreatWarState["order"] => [...G.gw!.order];

/** The members of one alliance in the order they actually act. */
const sideSequence = (G: ImperialElegyState, side: "te" | "ta"): string[] => {
  const members = new Set<string>(side === "te" ? G.gw!.te : G.gw!.ta);
  return G.gw!.order.filter((slot): slot is string => typeof slot === "string" && members.has(slot));
};

describe("25.7 an alliance that cannot decide rolls its order", () => {
  test("the die roll, not the 4.3 seat order, decides both alliances", () => {
    const G = planningFixture();
    // TE: FR rolls 2, RU rolls 5 → RU first.  TA: GE rolls 1, AU rolls 6 → AU first.
    // Seat order would be FR, RU and GE, AU.
    const res = startGwManeuver(G, makeCtx([2, 5, 1, 6]));
    expect(res.ok).toBe(true);
    expect(sideSequence(G, "te")).toEqual(["RU", "FR"]);
    expect(sideSequence(G, "ta")).toEqual(["AU", "GE"]);
    // 25.7: the roll decides, so it is recorded like a submitted order.
    expect(G.gw!.orderChoice).toEqual({te: ["RU", "FR"], ta: ["AU", "GE"]});
  });

  test("the rolled order survives a later rebuild", () => {
    const G = planningFixture();
    startGwManeuver(G, makeCtx([2, 5, 1, 6]));
    const before = whyOrder(G);
    rebuildGwOrder(G);
    expect(whyOrder(G)).toEqual(before);
  });

  test("a tie re-rolls among the tied members only", () => {
    const G = planningFixture();
    // TE: FR 4, RU 4 → tied; the re-roll gives FR 6, RU 1.  TA: GE 5, AU 2.
    const res = startGwManeuver(G, makeCtx([4, 4, 6, 1, 5, 2]));
    expect(res.ok).toBe(true);
    expect(sideSequence(G, "te")).toEqual(["FR", "RU"]);
    expect(sideSequence(G, "ta")).toEqual(["GE", "AU"]);
  });

  test("control: a submitted order is kept and no die is rolled for it", () => {
    const G = planningFixture();
    expect(setGwOrderChoice(G, "ta", ["AU", "GE"])).toBe(true);
    // Only TE rolls (FR 1, RU 6); TA keeps its submission.
    const res = startGwManeuver(G, makeCtx([1, 6]));
    expect(res.ok).toBe(true);
    expect(sideSequence(G, "ta")).toEqual(["AU", "GE"]);
    expect(sideSequence(G, "te")).toEqual(["RU", "FR"]);
  });

  test("constant dice fall back to the printed seat order instead of looping", () => {
    const G = planningFixture();
    const res = startGwManeuver(G, makeCtx([3]));
    expect(res.ok).toBe(true);
    expect(sideSequence(G, "te")).toEqual(["FR", "RU"]);
    expect(sideSequence(G, "ta")).toEqual(["GE", "AU"]);
  });
});
