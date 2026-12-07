/**
 * D group — protocol: determinism.
 *
 * The engine's whole self-play gate rests on one property: a seeded match is
 * a function of its seed and its decisions.  If it is not, every census,
 * every baseline entry and every reproduced bug is a coin flip, and a saved
 * online match can diverge from the one the server played.
 *
 * `testing/hash.ts#hashState` already produces a stable, key-sorted FNV-1a
 * digest of a state (it was written for the undo tests); nothing has used it
 * to compare two runs.  This suite runs the same seed twice through the real
 * reducer and compares the hashes at fixed step intervals, then runs a second
 * seed as a negative control so the comparison is known to be sensitive.
 *
 * Lives under `tools/` because a full campaign is ~30-60 s per run; run it
 * explicitly like the rest of the harness.
 */
import {hashState} from "../../src/imperialElegy/testing/hash";
import type {ImperialElegyState} from "../../src/imperialElegy/types";
import {runSeededGame, type SimOptions} from "./harness";

jest.setTimeout(1800000);

/** The steps to compare at; fixed so two runs sample identical positions. */
const SAMPLE_EVERY = 10;

interface Sample {
  step: number;
  hash: string;
  position: string;
}

const sample = (opts: SimOptions): {samples: Sample[]; steps: number; finished: boolean} => {
  const samples: Sample[] = [];
  const result = runSeededGame({
    ...opts,
    observe: (step, G) => {
      if (step % SAMPLE_EVERY !== 0) return;
      const {hash, position} = hashState(G as ImperialElegyState);
      samples.push({
        step,
        hash,
        position: `${position.turn}/${position.phase}/${String(position.gwTurn)}/${position.cpRemaining}/${String(position.pending)}`,
      });
    },
  });
  return {samples, steps: result.steps, finished: result.finished};
};

describe("D — a seeded match is a function of its seed", () => {
  test("two runs of the same seed and options agree at every sampled step", () => {
    const opts: SimOptions = {seed: "IE-DET-1", maxSteps: 1200};
    const first = sample(opts);
    const second = sample(opts);
    expect(second.steps).toBe(first.steps);
    expect(second.finished).toBe(first.finished);
    // Compare the positions first: a divergence reads better as
    // "step 380: turn 2 / action -> turn 3 / end" than as two hex digests.
    expect(second.samples.map((entry) => [entry.step, entry.position]))
      .toEqual(first.samples.map((entry) => [entry.step, entry.position]));
    expect(second.samples.map((entry) => entry.hash))
      .toEqual(first.samples.map((entry) => entry.hash));
    expect(first.samples.length).toBeGreaterThan(0);
  });

  test("a different seed diverges (the comparison is sensitive)", () => {
    const first = sample({seed: "IE-DET-1", maxSteps: 600});
    const other = sample({seed: "IE-DET-2", maxSteps: 600});
    const same = first.samples.map((entry) => entry.hash).join() === other.samples.map((entry) => entry.hash).join();
    expect(same).toBe(false);
  });

  test("the Great War path is deterministic too", () => {
    const opts: SimOptions = {seed: "IE-DET-GW", maxSteps: 500, greatWar: true, aggressive: true};
    const first = sample(opts);
    const second = sample(opts);
    expect(second.steps).toBe(first.steps);
    expect(second.samples.map((entry) => entry.hash)).toEqual(first.samples.map((entry) => entry.hash));
  });
});
