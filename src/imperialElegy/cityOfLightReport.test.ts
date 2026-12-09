/**
 * H-FR-5 The City of Light's roll is public state, not only a log line.
 *
 * The roll used to end with a log entry alone, so the table could miss the raw
 * die, the CP the seat forgone, and why the modified result did or did not
 * score against the current turn.  Keeping the report in `G` is what lets every
 * client raise the same result dialog instead of only the French seat.
 *
 * The rule itself is unchanged (`modified ≤ turn` gains the point, capped at
 * six); these checks pin the record, not a new rule.
 */

import type {Ctx} from "boardgame.io";
import type {ImperialElegyState, Power} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {redactForView} from "./engine/privacy";
import {playCard, resolvePending} from "./moves";

const makeCtx = (dice: number[] = [], playerID = "0", turn = 1): Ctx => {
  let index = 0;
  return {
    playerID,
    random: {Die: () => dice[Math.min(index++, Math.max(0, dice.length - 1))] ?? 3},
    events: {setPhase: () => undefined, setActivePlayers: () => undefined, endGame: () => undefined, endTurn: () => undefined},
    turn,
    phase: "action",
  } as unknown as Ctx;
};

const seat = (power: Power): string => String(POWERS.indexOf(power));

const begin = (turn = 1): ImperialElegyState => {
  const G = setupImperialElegy(makeCtx());
  G.phase = "action";
  G.activePower = "FR";
  G.turn = turn;
  G.cpRemaining = 0;
  G.pending = null;
  G.battle = null;
  G.war = null;
  G.powers.FR.flags.homeChosen = true;
  G.powers.FR.hand = ["IE-H-FR-5"];
  G.powers.FR.selectedHomeCard = "IE-H-FR-5";
  G.powers.FR.cityOfLight = 2;
  return G;
};

/** The scenario the seat reported: T3, a raw 6, 3 CP forgone, so 3 ≤ 3 scores. */
const reported = (): ImperialElegyState => {
  const G = begin(3);
  playCard(G, makeCtx([6], seat("FR"), 3), "IE-H-FR-5", "event");
  resolvePending(G, makeCtx([6], seat("FR"), 3), "x3");
  return G;
};

describe("the public City of Light report", () => {
  test("records the raw die, the CP forgone, the modified result and the turn", () => {
    const G = reported();
    expect(G.cityOfLightReport).toEqual({
      id: expect.stringMatching(/^city-of-light-3-\d+$/),
      power: "FR",
      roll: 6,
      drm: 3,
      total: 3,
      turn: 3,
      gained: true,
      pointsBefore: 2,
      points: 3,
    });
  });

  test("is public: every seat's player view keeps the same report", () => {
    const G = reported();
    const report = G.cityOfLightReport;
    const frView = redactForView(G, seat("FR"));
    const geView = redactForView(G, seat("GE"));
    expect(frView.cityOfLightReport).toEqual(report);
    expect(geView.cityOfLightReport).toEqual(report);
  });

  test("a miss keeps the pre-roll count and says so", () => {
    const G = begin(2);
    playCard(G, makeCtx([5], seat("FR"), 2), "IE-H-FR-5", "event");
    resolvePending(G, makeCtx([5], seat("FR"), 2), "x0");
    expect(G.cityOfLightReport).toMatchObject({
      roll: 5,
      drm: 0,
      total: 5,
      turn: 2,
      gained: false,
      pointsBefore: 2,
      points: 2,
    });
  });

  test("a scoring roll at the six-point cap records that the count did not move", () => {
    const G = begin(6);
    G.powers.FR.cityOfLight = 6;
    playCard(G, makeCtx([1], seat("FR"), 6), "IE-H-FR-5", "event");
    resolvePending(G, makeCtx([1], seat("FR"), 6), "x0");
    expect(G.cityOfLightReport).toMatchObject({total: 1, gained: true, pointsBefore: 6, points: 6});
  });
});
