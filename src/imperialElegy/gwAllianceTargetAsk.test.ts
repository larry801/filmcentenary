/**
 * 25.2.2: "If one alliance has players in it but the other does not, the alliance
 * with players declares war on a player of their choice that is not in their
 * alliance (roll a die to break a dispute)."
 *
 * The choice belongs to that alliance's players, so an interactive table is asked;
 * the die is the dispute/tie-break and the bot or unattended fallback. The other
 * case of 25.2.2 (neither alliance has a player) is printed as a die + fixed table
 * and stays a roll, never a question.
 */
import type {Ctx} from "boardgame.io";
import type {ImperialElegyState} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {outbreakGreatWar} from "./engine/greatWar";
import {resolvePending} from "./moves";

const ctxFor = (die: number, power: string = "GE"): Ctx =>
  ({
    playerID: String(POWERS.indexOf(power as never)),
    random: {Die: (sides: number) => Math.min(die, sides), Shuffle: (items: unknown[]) => items},
    events: {
      setPhase: () => undefined,
      setActivePlayers: () => undefined,
      endGame: () => undefined,
      endTurn: () => undefined,
    },
    turn: 7,
    phase: "end",
  }) as unknown as Ctx;

const campaign = (): ImperialElegyState => {
  const G = setupImperialElegy(ctxFor(1));
  for (const power of POWERS) G.powers[power].alliance = "neutral";
  return G;
};

const committed = (G: ImperialElegyState, side: "te" | "ta"): string[] =>
  POWERS.filter((power) => G.powers[power].alliance === (side === "te" ? "teCommitted" : "taCommitted"));

describe("25.2.2 the alliance with players chooses its target", () => {
  test("an interactive outbreak asks the alliance instead of rolling", () => {
    const G = campaign();
    G.powers.GE.alliance = "taAligned";
    outbreakGreatWar(G, ctxFor(3), "GE", "IE-A001", undefined, {interactive: true});

    expect(G.pending?.kind).toBe("gwOutbreakTarget");
    // The Triple Alliance is the alliance with players, and GE is its only member.
    expect(G.pending?.power).toBe("GE");
    // Every neutral is offered, in seat order; the die has not picked one.
    expect(G.pending?.options.map((entry) => entry.id)).toEqual(["UK", "FR", "AU", "RU", "OT"]);
    expect(committed(G, "te")).toEqual([]);
  });

  test("the chosen target joins the opposing alliance and the run continues into 25.5", () => {
    const G = campaign();
    G.powers.GE.alliance = "taAligned";
    outbreakGreatWar(G, ctxFor(3), "GE", "IE-A001", undefined, {interactive: true});
    expect(G.pending?.kind).toBe("gwOutbreakTarget");

    resolvePending(G, ctxFor(3), "AU");

    expect(G.powers.AU.alliance).toBe("teCommitted");
    expect(G.gw!.te).toContain("AU");
    expect(committed(G, "te")).toEqual(["AU"]);
    expect(G.log.some((entry) => entry.key === "gwAllianceTarget" && entry.args?.target === "AU")).toBe(true);
    // 25.5 follows immediately: the interactive run opens the first goal top-up.
    expect(G.pending?.kind).toBe("outbreakGoal");
  });

  test("a bot alliance lets the die pick the target without a question", () => {
    const G = campaign();
    G.powers.GE.alliance = "taAligned";
    G.bots = ["GE"];
    outbreakGreatWar(G, ctxFor(5), "GE", "IE-A001", undefined, {interactive: true});

    expect(G.pending?.kind).not.toBe("gwOutbreakTarget");
    expect(committed(G, "te")).toHaveLength(1);
  });

  test("a non-interactive outbreak keeps the die pick", () => {
    const G = campaign();
    G.powers.GE.alliance = "taAligned";
    outbreakGreatWar(G, ctxFor(2), "GE", "IE-A001");

    expect(G.pending?.kind).not.toBe("gwOutbreakTarget");
    expect(committed(G, "te")).toHaveLength(1);
    expect(G.settlementReviews?.some((review) => review.rule === "25.2.2")).toBe(true);
  });

  test("neither alliance has a player: the printed die table, never a question", () => {
    const G = campaign();
    outbreakGreatWar(G, ctxFor(2), "GE", "IE-A001", undefined, {interactive: true});
    expect(G.pending?.kind).not.toBe("gwOutbreakTarget");
    // Result 2 is FR and UK into opposing committed boxes.
    expect(committed(G, "te")).toEqual(["FR"]);
    expect(committed(G, "ta")).toEqual(["UK"]);
  });
});
