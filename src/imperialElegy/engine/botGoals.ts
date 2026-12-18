/**
 * Rule 34.1 — bot National Goals: Easy 3 NGs, Normal 4, Hard 5, all drawn at
 * the end of the game (or start of the GW) rather than with the players' 20.11
 * draw, which skips bot seats. `outbreakGreatWar` hands them out before 25.5
 * scores them, `finishScenario` before end-of-game scoring.
 */
import {Ctx} from "boardgame.io";
import {ImperialElegyState, POWERS} from "../types";
import {botDifficultyOf, botProfileOf, isBotPower} from "../configuration";
import {log} from "./rules";
import {shuffle} from "./deck";

/**
 * The number of NGs a bot draws.  Rule 34.1 prints Easy 3 / Normal 4 / Hard 5;
 * the Victoria bot (v2) always draws 4 (p. 1), whatever level is set.
 */
export const botGoalCount = (G: ImperialElegyState): number => {
  if (botProfileOf(G) === "victoria") return 4;
  switch (botDifficultyOf(G)) {
    case "easy": return 3;
    case "hard": return 5;
    default: return 4;
  }
};

/**
 * Give every bot seat its 34.1 NGs from its NG deck (shuffled per 2.4/20.11).
 * Bots cannot choose; 34.3's die-roll for a decision the PAC does not lay out
 * covers the pick.
 */
export const drawBotGoals = (G: ImperialElegyState, ctx: Ctx): void => {
  const count = botGoalCount(G);
  for (const power of POWERS) {
    if (!isBotPower(G, power)) continue;
    const p = G.powers[power];
    if (p.eliminated) continue;
    const need = count - p.goals.length;
    if (need <= 0) continue;
    p.goalDeck = shuffle(ctx, p.goalDeck);
    const drawn = p.goalDeck.splice(0, Math.min(need, p.goalDeck.length));
    p.goals.push(...drawn);
    log(G, power, "botGoalsDrawn", {count: drawn.length, difficulty: botDifficultyOf(G), profile: botProfileOf(G)});
  }
};
