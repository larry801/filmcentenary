/**
 * Full Great-War scenario autoplay: each printed GW scenario (the historical
 * tutorial and Alternates 1-3) runs from setup through the real reducer to a
 * decisive `G.result`, exercising the interactive alternate setup pending chain
 * (build points -> uncontrolled keys -> manpower -> secret deployment) and every
 * GW planning/maneuver/winter cycle in between.
 *
 * One case per CI job through `IE_GW_SCENARIO`; local runs without it play all
 * four.  Under `tools/`, so run explicitly:
 *
 *   IE_GW_SCENARIO=altGw1 npx jest --testPathPatterns "tools/ie-sim/gwScenarios" \
 *     --testPathIgnorePatterns "/node_modules/" --runInBand
 */
import type {ScenarioId} from "../../src/imperialElegy/constant/scenarios";
import {runSeededGame, SimResult} from "./harness";

jest.setTimeout(900_000);

const GW_SCENARIOS: readonly ScenarioId[] = ["gwTutorial", "altGw1", "altGw2", "altGw3"];
const only = process.env.IE_GW_SCENARIO?.trim() || null;
if (only !== null && !GW_SCENARIOS.includes(only as ScenarioId)) {
  throw new Error(
    `IE_GW_SCENARIO=${only} matches no GW scenario (${GW_SCENARIOS.join(", ")})`,
  );
}
const selected = only === null ? GW_SCENARIOS : [only as ScenarioId];

const refusals = (result: SimResult) => result.issues.filter((issue) => issue.kind !== "invariant");

describe.each(selected)("GW scenario long autoplay — %s", (id) => {
  test("plays to a decisive result without refused moves", () => {
    const result = runSeededGame({
      seed: `gw-scenario-long-${id}`,
      scenario: id,
      maxSteps: 12000,
    });
    if (!result.finished || result.result === null) {
      throw new Error(
        `${id} did not finish: turn=${result.turn} phase=${result.phase} steps=${result.steps} gw=${result.gw} `
        + `first refusal=${JSON.stringify(refusals(result)[0] ?? null)}`,
      );
    }
    expect(result.finalState.gw?.active).toBe(true);
    expect(result.finalState.gw?.outbreakDone).toBe(true);
    expect(result.finalState.gw?.nationalWillDone).toBe(true);
    expect(result.finalState.gw?.turn ?? 0).toBeGreaterThanOrEqual(1);
    // The full war cycle ran, not only the setup decisions.
    expect(result.events.some((event) => event.phase === "gwManeuver")).toBe(true);
    expect(result.events.some((event) => event.phase === "gwWinter")).toBe(true);
    expect(refusals(result)).toEqual([]);
  });
});
