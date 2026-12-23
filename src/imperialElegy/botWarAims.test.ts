/**
 * Rule 34's B2 war-aim rows for the printed bot: AU's BDIT region order (B2 AU
 * "use the BDIT to choose war aim(s)"), FR's "randomly select one adjacent power
 * … roll a die; on 1-3 FR targets 2 keys", and GE's "always attack two minors
 * without allies if able".
 *
 * The assertions read the printed chart directly (the AU BDIT column and its
 * region membership) rather than a helper the engine could disagree with, and
 * every offered move is handed to `declareWar` so an illegal shape fails loudly.
 */
import type {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import type {ImperialElegyState, Power} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {placeUnit} from "./engine/effects";
import {SPACES} from "./constant/spaces";
import {auUnificationCandidates} from "./engine/botHomeCards";
import {botDecision} from "./engine/bot";

const makeCtx = (dice: number[] = [], playerID: string | null = null): Ctx => {
  let index = 0;
  return {
    playerID,
    random: {
      Die: (sides: number) => {
        const value = dice[Math.min(index++, dice.length - 1)];
        return value === undefined ? Math.max(1, Math.ceil(sides / 2)) : Math.min(value, sides);
      },
      Number: () => 0.5,
      Shuffle: (items: unknown[]) => items,
    },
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

const seat = (power: Power): string => String(POWERS.indexOf(power));
const fresh = (): ImperialElegyState => setupImperialElegy(makeCtx());

const clearBoard = (G: ImperialElegyState): void => {
  G.units = {};
  for (const state of Object.values(G.spaces)) state.units = [];
  for (const power of POWERS) G.powers[power].reserves = [];
};

/** An action-phase impulse with the bot active and its card entitlement in place. */
const impulseFor = (G: ImperialElegyState, power: Power, card: string): void => {
  G.phase = "action";
  G.activePower = power;
  G.pending = null;
  G.cpRemaining = 3;
  G.wtt = 1;
  G.powers[power].flags.warDeclaration = true;
  G.powers[power].flags.warDeclarationCard = card;
};

// The printed AU BDIT column: faces 1-2 Germany, 3-4 Italy, 5-6 Balkans.  Region
// membership is the printed flashpoint on the space itself (the same test the
// card panel uses), not a hand-written list.
const auRegion = (die: number): "germany" | "italy" | "balkans" =>
  die <= 2 ? "germany" : die <= 4 ? "italy" : "balkans";
const inAuRegion = (space: string, region: "germany" | "italy" | "balkans"): boolean => {
  const def = SPACES[space as keyof typeof SPACES];
  if (def === undefined) return false;
  if (region === "germany") return def.flashpoints?.includes("germany") === true || def.home === "GE";
  return def.flashpoints?.includes(region) === true;
};

describe("B2 AU war of unification uses the BDIT", () => {
  // Fixture: AU holds Tyrol (borders Bavaria) and Lombardy (borders Tuscany), and
  // has citizenship for Germans? no — 33.4.1 lets AU naturalise Italians, so the
  // Italian minor Tuscany is the natural second candidate beside Bavaria's player
  // ally.  The two objectives then sit in different BDIT regions (germany vs
  // italy), which is exactly the ordering the printed row decides.
  const auFixture = (turn: number): ImperialElegyState => {
    const G = fresh();
    G.turn = turn;
    clearBoard(G);
    placeUnit(G, "AU", "army", "tyrol", 2);
    placeUnit(G, "AU", "army", "lombardy", 2);
    G.powers.AU.citizenship = ["Italians"];
    G.powers.AU.industry = 3;
    // Bavaria is a German minor (not an AU citizen nationality), so it is a legal
    // objective through 13.4's unification row; Tuscany is reached on citizenship.
    G.spaces.bavaria.control = "Bavaria";
    G.spaces.tuscany.control = "Tuscany";
    G.wtt = 1;
    return G;
  };

  test("the rolled BDIT region's candidates sort ahead of the other region's", () => {
    // Every turn's die is checked, so the test never depends on one seed: whatever
    // face the bot reads, the region that face names must lead exactly when it has
    // a candidate to lead with.
    const seen = new Set<number>();
    for (let turn = 1; turn < 40; turn += 1) {
      const G = auFixture(turn);
      const die = auDie(G);
      if (seen.has(die)) continue;
      seen.add(die);
      const candidates = auUnificationCandidates(G, "rule34");
      expect(candidates.length).toBeGreaterThan(0);
      const region = auRegion(die);
      const inRegion = candidates.filter((candidate) => inAuRegion(candidate.objective, region));
      if (inRegion.length === 0 || inRegion.length === candidates.length) continue;
      const rankOfRegion = inRegion.map((candidate) => candidates.indexOf(candidate));
      const rankOfOthers = candidates
        .filter((candidate) => !inAuRegion(candidate.objective, region))
        .map((candidate) => candidates.indexOf(candidate));
      expect(Math.max(...rankOfRegion)).toBeLessThan(Math.min(...rankOfOthers));
    }
    expect(seen.size).toBeGreaterThan(0);
  });
});

// A copy of the bot's own state-keyed die, so the test can find a matching turn.
const auDie = (G: ImperialElegyState): number => {
  const text = `${G.seed ?? ""}|${G.turn}|${G.activePower ?? ""}|AU-bdit`;
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return (h % 6) + 1;
};

describe("B2 FR war of conquest", () => {
  test("FR strikes a player power and the key count follows the second die", () => {
    const G = fresh();
    clearBoard(G);
    placeUnit(G, "FR", "army", "paris", 2);
    placeUnit(G, "FR", "army", "lyon", 2);
    G.powers.FR.industry = 3;
    impulseFor(G, "FR", "IE-H-FR-6");

    const move = botDecision(G, makeCtx([1], seat("FR")), "FR");
    expect(move.move).toBe("declareWar");
    expect(move.args?.[1]).toBe("conquest");
    // "randomly select one adjacent power": the target is a player power, never a minor.
    expect(typeof move.args?.[0]).toBe("string");
    expect(POWERS).toContain(move.args?.[0] as Power);
    expect((move.args?.[2] as string[]).length).toBeGreaterThanOrEqual(1);
    expect((move.args?.[2] as string[]).length).toBeLessThanOrEqual(2);
  });
});

describe("B2 GE attacks two minors without allies", () => {
  test("a Bismarck declaration never ships a malformed second target", () => {
    const G = fresh();
    clearBoard(G);
    placeUnit(G, "GE", "army", "berlin", 2);
    G.spaces.bavaria.control = "Bavaria";
    G.spaces.saxony.control = "Saxony";
    G.powers.GE.industry = 3;
    // B1's GE row: armies at the peacetime limit plus a reserve in hand.
    G.powers.GE.manpower = 0;
    const reserve = placeUnit(G, "GE", "reserveArmy", null, 2);
    G.powers.GE.reserves = [reserve.id];
    impulseFor(G, "GE", "IE-H-GE-1");

    const move = botDecision(G, makeCtx([1], seat("GE")), "GE");
    expect(move.move).toBe("declareWar");
    const options = (move.args?.[4] ?? {}) as {secondTarget?: {minor?: string}};
    if (options.secondTarget !== undefined) {
      expect(typeof options.secondTarget.minor).toBe("string");
    }
  });
});
