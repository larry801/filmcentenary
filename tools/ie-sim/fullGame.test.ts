/**
 * Fixed-seed full game: campaign turn 1 → Great War turn limit.
 *
 * One continuous match with all six seats human-controlled (no `G.bots`): 1850
 * through a real Great War outbreak, then GW planning/maneuver/winter to the
 * turn-5 limit. Reproducible with:
 *
 *   npx jest --testPathPatterns "tools/ie-sim/fullGame" \
 *     --testPathIgnorePatterns "/node_modules/" --runInBand
 */
import {runSeededGame, SimResult} from "./harness";

jest.setTimeout(1800000);

/** A seed that reaches a real outbreak inside the campaign and plays GW 0–5. */
const SEED = "IE-FULL-3";

let game: SimResult;

beforeAll(() => {
  game = runSeededGame({
    seed: SEED,
    maxSteps: 30000,
    // The Rule 34 bot never declares war, so `war` is needed to reach the Great War.
    war: true,
    aggressive: true,
  });
});

const logKeys = (result: SimResult): Set<string> =>
  new Set(result.finalState.log.map((entry) => entry.key));

test("the fixed-seed hotseat game reaches the Great War turn limit without a refused move", () => {
  // All six seats are human-controlled, so every decision came from a seat's own view.
  expect(game.finalState.bots ?? []).toEqual([]);
  expect(game.issues).toEqual([]);
  expect(game.events.filter((event) => event.status !== "ok")).toEqual([]);
  expect(game.finished).toBe(true);
  expect(game.gw).toBe(true);
  expect(game.result?.reason).toMatch(/^gwTurnLimit:/);
  expect(game.result?.winners.length).toBeGreaterThan(0);
  // The WTT crisis breaks out inside the campaign, GW turns 0–5 are played, and the
  // winter after turn 5 ends the match (GW winters advance `gw.turn`). The
  // milestones below are the contract, not the season.
  expect(game.turn).toBe(6);
  expect(game.finalState.gw?.budgetTurn).toBe(5);
  expect(game.finalState.gw?.turn).toBe(6);
});

test("the run covers the printed campaign, outbreak and Great War milestones", () => {
  const keys = logKeys(game);
  for (const milestone of [
    "warDeclared",
    "crisisRoll",
    "greatWarOutbreak",
    "trenchesPlaced",
    "colonialWar",
    "gwNeutralEntry",
    "greatWarEnded",
  ]) {
    expect(keys.has(milestone)).toBe(true);
  }
  const gwSeats = new Set(
    game.events
      .filter((event) => event.phase.startsWith("gw") && event.power !== null)
      .map((event) => event.power),
  );
  expect([...gwSeats].sort()).toEqual(["AU", "FR", "GE", "OT", "RU", "UK"]);
});
