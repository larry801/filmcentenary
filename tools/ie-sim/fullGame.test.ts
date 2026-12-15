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
import {isArmyKind, landUnitsIn} from "../../src/imperialElegy/engine/rules";
import {runSeededGame, type SimOptions, type SimResult} from "./harness";

jest.setTimeout(1800000);

const campaign: SimOptions = {
  seed: "IE-FULL-3",
  maxSteps: 30000,
  war: true,
  aggressive: true,
  shouldPacify: (state, power, space) =>
    landUnitsIn(state, space).some((unit) => unit.owner === power && isArmyKind(unit.kind)),
};

let game: SimResult;

beforeAll(() => {
  game = runSeededGame({...campaign, declineColonialTransfers: true});
});

const logKeys = (result: SimResult): Set<string> =>
  new Set(result.finalState.log.map((entry) => entry.key));

test("taking colonial transfers leaves the coalition winning at the Great War turn limit", () => {
  const conquest = runSeededGame(campaign);
  expect(conquest.issues).toEqual([]);
  expect(conquest.events.filter((event) => event.status !== "ok")).toEqual([]);
  expect(conquest.finished).toBe(true);
  expect(conquest.gw).toBe(true);
  // The corrected rule implementations shift this fixed seed's deterministic
  // campaign and war path; at the turn-5 stability tally the top three powers
  // now tie instead of the UK standing alone.
  expect(conquest.result).toMatchObject({reason: "gwTurnLimit:stability", winners: ["UK", "AU", "RU"]});
  expect(conquest.finalState.powers.UK.colonialKeys).toBeGreaterThanOrEqual(16);
});

test("declining colonial transfers reaches the Great War turn limit without a refused move", () => {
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
  // This fixed seed reaches the outbreak on campaign turn 2; the GW duration is
  // asserted below.
  expect(game.turn).toBe(2);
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
    "greatWarEnded",
  ]) {
    if (!keys.has(milestone)) throw new Error(`full-game log is missing ${milestone}`);
  }
  const gwSeats = new Set(
    game.events
      .filter((event) => event.phase.startsWith("gw") && event.power !== null)
      .map((event) => event.power),
  );
  expect([...gwSeats].sort()).toEqual(["AU", "FR", "GE", "OT", "RU", "UK"]);
});
