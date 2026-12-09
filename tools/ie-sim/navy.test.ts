/**
 * Naval sweep: builds fleets, sails them and fights 19.0 contact battles, so
 * 19.1–19.9 (avoid, interception, DRMs, losses, retreat, port forts) runs.
 */
import {runSeededGame, SimResult} from "./harness";

const STALL_KINDS = new Set(["stall", "invariant", "exception", "unfinished"]);

jest.setTimeout(1800000);

const seeds = (process.env.IE_SEEDS ?? "N-1,N-2,N-3").split(",");

test("naval sweep", () => {
  const results: SimResult[] = seeds.map((seed) =>
    runSeededGame({seed, maxSteps: 20000, navy: true, war: true}));
  for (const r of results) {
    console.log(`${r.seed}: steps=${r.steps} turn=${r.turn} phase=${r.phase} finished=${r.finished} reason=${r.result?.reason ?? null}`);
    for (const issue of r.issues.slice(0, 8)) {
      console.log(`   ${issue.kind} step=${issue.step} t${issue.turn} ${issue.phase} ${issue.power ?? "-"} ${issue.move ?? ""} ${JSON.stringify(issue.args ?? [])}: ${issue.detail.slice(0, 400)}`);
    }
  }
  // A stranded fleet can make one named move illegal (recorded once, never
  // retried); what must never happen is a spin, a break, a crash or an unfinished game.
  const fatal = results.flatMap((r) => r.issues.filter((issue) => STALL_KINDS.has(issue.kind)));
  expect(fatal).toEqual([]);
  expect(results.filter((r) => !r.finished).map((r) => r.seed)).toEqual([]);
});
