/**
 * 33.4 Metternich's Legacy: at the end of turn 1's diplomacy phase AU allies two
 * minors of its choice with no opponent marker; zero or exactly two candidates
 * skip the choice.  The printed turn is 1, so scenarios that open later (1870,
 * 1880) never reach it.
 */
import type {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import type {ImperialElegyState, Power} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {metternichAllies} from "./engine/characteristics";
import {SPACES} from "./constant/spaces";
import {chooseHomeCard, endDiplomacy, finishPrep, resolvePending} from "./moves";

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

const seat = (power: Power): string => String(POWERS.indexOf(power));
const fresh = (): ImperialElegyState => setupImperialElegy(makeCtx());

/** Run the printed turn-1 prep + diplomacy phases up to the diplomacy close. */
const runDiplomacy = (G: ImperialElegyState): void => {
  for (const power of POWERS) finishPrep(G, makeCtx([3], seat(power)));
  for (const power of POWERS) {
    expect(chooseHomeCard(G, makeCtx([3], seat(power)), G.powers[power].homeCards[0])).toBeUndefined();
  }
};

describe("33.4 Metternich's Legacy", () => {
  test("the AU player chooses each of the two minor allies", () => {
    const G = fresh();
    runDiplomacy(G);

    // 33.4 resolves at the end of the diplomacy phase, so the phase stays there
    // until the second ally is applied (the old order already said Action).
    expect(G.phase).toBe("diplomacy");
    expect(G.pending?.kind).toBe("metternich");
    expect(G.pending?.power).toBe("AU");
    const candidates = metternichAllies(G).candidates;
    expect(G.pending!.options.map((option) => option.id)).toEqual(candidates);
    // The second pick is not the deterministic "first two": pick the last two.
    const firstPick = candidates[candidates.length - 1];
    const secondPick = candidates[candidates.length - 2];

    expect(resolvePending(G, makeCtx([3], seat("GE")), firstPick)).toBe(INVALID_MOVE);
    expect(resolvePending(G, makeCtx([3], seat("AU")), firstPick)).toBeUndefined();
    expect(G.spaces[firstPick].ally).toBe("AU");
    // The second decision offers only the remaining candidates.
    expect(G.pending?.kind).toBe("metternich");
    expect(G.pending!.options.map((option) => option.id)).not.toContain(firstPick);
    expect(resolvePending(G, makeCtx([3], seat("AU")), secondPick)).toBeUndefined();

    expect(G.pending).toBeNull();
    expect(G.phase).toBe("action");
    expect(G.spaces[firstPick].ally).toBe("AU");
    expect(G.spaces[secondPick].ally).toBe("AU");
    expect(G.persistent.metternich).toBe(true);

    const allied = Object.values(SPACES)
      .filter((def) => G.spaces[def.id].ally === "AU" && def.minorHome)
      .map((def) => def.id);
    expect(allied.sort()).toEqual([firstPick, secondPick].sort());
  });

  test("negative: an opponent's diplomacy marker removes a candidate", () => {
    const G = fresh();
    const candidates = metternichAllies(G).candidates;
    const blocked = candidates[0];
    G.spaces[blocked].diplomacy = "GE";
    expect(metternichAllies(G).candidates).not.toContain(blocked);
  });

  test("with exactly two candidates there is no decision (nothing to choose)", () => {
    const G = fresh();
    // Block every candidate except two with an opponent's diplomacy marker.
    const candidates = metternichAllies(G).candidates;
    expect(candidates.length).toBeGreaterThan(2);
    for (const space of candidates.slice(2)) G.spaces[space].diplomacy = "GE";
    const remaining = candidates.slice(0, 2);

    for (const power of POWERS) finishPrep(G, makeCtx([3], seat(power)));
    for (const power of POWERS) {
      expect(chooseHomeCard(G, makeCtx([3], seat(power)), G.powers[power].homeCards[0])).toBeUndefined();
    }
    expect(G.pending).toBeNull();
    expect(G.persistent.metternich).toBe(true);
    expect(remaining.map((space) => G.spaces[space].ally)).toEqual(["AU", "AU"]);
    expect(G.phase).toBe("action");
  });

  test("declining the decision takes the deterministic first candidate", () => {
    const G = fresh();
    runDiplomacy(G);
    const first = G.pending!.options[0].id;
    // 12.0-style decline path: `declinePending` picks the printed fallback.
    expect(require("./moves").declinePending(G, makeCtx([3], seat("AU")))).toBeUndefined();
    expect(G.spaces[first].ally).toBe("AU");
    expect(G.pending?.kind).toBe("metternich");
  });

  test("the trigger stays tied to the end of the campaign's first diplomacy phase", () => {
    const G = fresh();
    G.persistent.metternich = true;
    G.phase = "diplomacy";
    for (const power of POWERS) G.powers[power].flags.homeChosen = true;
    // Already resolved: endDiplomacy goes straight to the action phase.
    expect(endDiplomacy(G, makeCtx([3], seat("GE")))).toBeUndefined();
    expect(G.phase).toBe("action");
    expect(G.pending).toBeNull();
  });

  test.each([
    ["s1870", 3],
    ["s1880", 4],
  ] as const)("%s opens later than turn 1, so Metternich's Legacy does not trigger (turn %i)", (scenario, firstTurn) => {
    const G = setupImperialElegy(makeCtx(), {scenario});
    expect(G.turn).toBe(firstTurn);
    G.phase = "diplomacy";
    // 33.4 says "the diplomacy phase of turn 1"; a scenario that starts on a
    // later campaign turn has no such window.
    expect(metternichAllies(G).applies).toBe(false);
    expect(metternichAllies(G).reasons).toContain("Only applies on turn 1");
    for (const power of POWERS) G.powers[power].flags.homeChosen = true;
    expect(endDiplomacy(G, makeCtx([3], seat("GE")))).toBeUndefined();
    expect(G.pending?.kind).not.toBe("metternich");
    expect(G.persistent.metternich).not.toBe(true);
    expect(G.phase).toBe("action");
    // AU gained no free minor allies either.
    const allied = Object.values(SPACES)
      .filter((def) => def.minorHome && G.spaces[def.id]?.ally === "AU")
      .map((def) => def.id);
    expect(allied).toEqual([]);
  });
});
