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
  // B2's "*Bot attacks — only with a +1 DRM or greater" (2026-12) made even-matched
  // attacks illegal, so the bots now march where they used to fight; this fixed seed
  // is the one whose campaign still runs to the outbreak and the GW turn limit.
  // A path fact from the stricter attack gate, not an assertion about the rules.
  seed: "IE-FULL-9",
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

test("taking colonial transfers reaches the Great War and ends on an automatic victory", () => {
  const conquest = runSeededGame(campaign);
  expect(conquest.issues).toEqual([]);
  expect(conquest.events.filter((event) => event.status !== "ok")).toEqual([]);
  expect(conquest.finished).toBe(true);
  expect(conquest.gw).toBe(true);
  // Holding one BMPIT target per impulse (34.3) shifts this fixed seed's
  // deterministic campaign path; at the Great War turn-5 stability tally the UK
  // and OT share the top step.
  //
  // The bots now fight for their war aims in a limited war (34.1, B2's wartime
  // priority 2), and the bot-audit fixes (event-row reachability, pending rolls,
  // neutral BMPIT split) move this seed's deterministic path again: the WTT crisis
  // breaks out earlier and the GW turn-5 tally had FR/AU on top.  The home-card
  // branches (Balance of Power, Bismarck/GGS fallback, Aux Armes/City of Light,
  // Habsburg, Russian Wars/God Save, Sun Never Sets grants) shift the seed once
  // more and GE topped the GW turn-5 stability tally.  The bots' wartime/GW naval
  // and land battle rows now fight for real, and this seed's path lets AU run its
  // territorial-key tally to the printed automatic-victory threshold, before the
  // turn-5 stability tally ends the war.  Those are path facts, not
  // assertions about the rules — the contract is the milestones below.
  // The bots' war-aim rows (AU's BDIT order, FR's adjacent-target roll, GE's
  // second unaligned minor) and the B2 war-budget procedure move this seed's
  // deterministic path once more: the campaign runs a little longer and the
  // turn-5 stability tally the war ends on puts the UK on top.  Those are path
  // facts, not assertions about the rules — the contract is the milestones below.
  // B2's "+1 DRM or greater" attack line (2026-12) then refused the even-matched
  // battles this path used to fight, so the bot campaigns run differently again;
  // this seed reaches the outbreak on turn 6 and the UK's key tally wins it.
  // The France-rule fixes then removed an automatic Zouave land DRM that was
  // double-counting the optional elite bonus, moved the turn-2 prep hook and put
  // the Third Republic's free CP before the alliance roll; battles and alliances
  // on this seed resolve differently, so the GW turn-5 stability tally ends it
  // with the Ottomans on top instead of the UK's key tally.  Path fact again.
  expect(conquest.result).toMatchObject({reason: "gwTurnLimit:stability", winners: ["OT"]});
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
  // This fixed seed reaches the outbreak on campaign turn 7 after the war-aim,
  // war-budget, +1 DRM and named-event-direction rows moved the deterministic
  // campaign path; the GW duration is asserted below.
  expect(game.turn).toBe(7);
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
