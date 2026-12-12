/**
 * Solo progress: an eliminated seat still owns its own step.
 *
 * The full seeded campaigns — every state the solo page can reach has an owner
 * that moves — live in `tools/ie-sim/soloProgress.test.ts`, because a campaign
 * seed plays thousands of moves through the real reducer and takes minutes; CI
 * runs that file as its own job. What stays here is the focused, fixture-only
 * part of the same regression: a dead seat must wind up its own step instead of
 * being skipped (the "帝国挽歌 solo 卡住" stall), checked in milliseconds.
 */
import {ImperialElegyGameDef} from "./game";
import {botOwedNow, botResponseFor} from "./engine/botSeat";
import {POWERS, type ImperialElegyState, type Power} from "./types";

describe("a dead seat still winds up its own step", () => {
  /** The campaign fixture with one seat killed, for a focused unit check. */
  const deadFixture = (power: Power, phase: ImperialElegyState["phase"]): ImperialElegyState => {
    const G = ImperialElegyGameDef.setup(
      {random: {Die: () => 3, Number: () => 0.5, Shuffle: (a: unknown[]) => a.slice()}, events: undefined} as never,
      {scenario: "campaign"},
    ) as ImperialElegyState;
    G.phase = phase;
    G.activePower = power;
    G.powers[power].eliminated = true;
    return G;
  };

  test("the dead active seat owes its Great War pass", () => {
    const G = deadFixture("FR", "gwManeuver");
    expect(botOwedNow(G, "FR")).toEqual({owed: true, reason: "eliminated-wrapup"});
    expect(botResponseFor(G, {} as never, "FR").move).toBe("gwPass");
  });

  test("a dead seat in prep and end still writes its own closure flag", () => {
    const prep = deadFixture("FR", "prep");
    expect(botResponseFor(prep, {} as never, "FR").move).toBe("finishPrep");
    const end = deadFixture("FR", "end");
    expect(botResponseFor(end, {} as never, "FR").move).toBe("endPhaseTurn");
  });

  test("a dead seat parks in diplomacy until the living seats have finished negotiating", () => {
    const G = deadFixture("FR", "diplomacy");
    for (const power of POWERS) G.powers[power].flags.homeChosen = false;
    // `negotiationConcluded` ignores a dead seat: while the living seats talk, it has nothing to send.
    for (const power of POWERS) G.powers[power].flags.negotiationDone = power === "FR";
    expect(botOwedNow(G, "FR").owed).toBe(false);
    for (const power of POWERS) {
      if (power !== "FR") G.powers[power].flags.negotiationDone = true;
    }
    expect(botResponseFor(G, {} as never, "FR").move).toBe("pileHomeCard");
    G.powers.FR.flags.homeChosen = true;
    expect(botOwedNow(G, "FR").owed).toBe(false);
  });

  test("a living seat is never handed a dead seat's wrap-up", () => {
    const G = deadFixture("FR", "gwManeuver");
    G.activePower = "GE";
    expect(botOwedNow(G, "GE")).toEqual({owed: true, reason: "active"});
    expect(botOwedNow(G, "RU").owed).toBe(false);
  });
});
