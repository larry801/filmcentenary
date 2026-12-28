import {Ctx} from "boardgame.io";
import {ImperialElegyState, Power, POWERS, ScoreBreakdown, ScoreLine, SpaceId} from "../types";
import {GoalDef, GOALS_BY_ID} from "../constant/goals";
import {POWER_DEFS} from "../constant/powers";
import {SPACES} from "../constant/spaces";
import {scenarioOf} from "../constant/scenarios";
import {
  controlCountsForScoring,
  controlledBy,
  dominatedFlashpoints,
  hasControlledLandPathToCapital,
  isHomeSpace,
  isKeySpace,
  isPower,
  keyTypeForPower,
  log,
  minorAlliesOf,
  recomputeTracks,
  setSpaceControl,
  sweepOrphanedMinorUnits,
} from "./rules";
import {matchedAuCitizenshipCount} from "./nationality";
import {isItalyUnified} from "./italyEntry";
import {drawBotGoals} from "./botGoals";
import {altGwVictoryOnly, campaignWindow, countsVp, isNoGwScenario, noGwVictory, startsInGreatWar} from "./scenario";
import {GERMAN_CONFEDERATION_MINORS} from "./characteristics";
import {botProfileOf, isBotPower} from "../configuration";

const initialControl = (G: ImperialElegyState, id: SpaceId): string | null => {
  const override = scenarioOf(G).controlOverrides.find((o) => o.space === id);
  return override ? override.control : SPACES[id].control;
};

const scoresControl = (G: ImperialElegyState, id: SpaceId, power: Power): boolean =>
  G.spaces[id].control === power && controlCountsForScoring(G, id);

const newKeyCount = (G: ImperialElegyState, power: Power, region: "europe" | "asia"): number =>
  Object.values(SPACES).filter((s) =>
    (s.region === region || (region === "asia" && s.region === "pacific")) &&
    isKeySpace(G, s.id) && scoresControl(G, s.id, power) && initialControl(G, s.id) !== power,
  ).length;

/** A49 South German Confederation: while AU controls Bavaria it still counts as allied to that minor for National Goals. */
export const ngMinorAlliesOf = (G: ImperialElegyState, power: Power): SpaceId[] => {
  const allies = minorAlliesOf(G, power);
  if (power !== "AU" || !scoresControl(G, "bavaria", "AU")) return allies;
  return allies.includes("bavaria") ? allies : [...allies, "bavaria"];
};

export const europeanKeys = (G: ImperialElegyState, power: Power): number =>
  Object.values(SPACES).filter(
    (s) =>
      s.region === "europe" &&
      // 2.4.2's ranked metric is geographic: every key in Europe counts,
      // whether its owner classifies it as territorial or colonial.
      isKeySpace(G, s.id) &&
      scoresControl(G, s.id, power),
  ).length;

export const africaKeys = (G: ImperialElegyState, power: Power): number =>
  Object.values(SPACES).filter((space) =>
    space.region === "africa" && isKeySpace(G, space.id) &&
    controlledBy(G, space.id, power) && controlCountsForScoring(G, space.id),
  ).length;

export const colonialKeys = (G: ImperialElegyState, power: Power, mexicoDouble = false): number => {
  const keys = Object.values(SPACES).filter((s) =>
    scoresControl(G, s.id, power) && keyTypeForPower(G, s.id, power) === "colonial",
  );
  return keys.length + Number(mexicoDouble && keys.some((s) => s.id === "mexico"));
};

export const asiaColonialKeys = (G: ImperialElegyState, power: Power): number =>
  Object.values(SPACES).filter((s) => {
    if (s.region !== "asia" && s.region !== "pacific") return false;
    if (!isKeySpace(G, s.id) || !scoresControl(G, s.id, power)) return false;
    // NG-38 uses the geographical definition (3.2.1, 16.2.5) even though
    // Russia records every key on its territorial track.
    if (power === "RU") return !hasControlledLandPathToCapital(G, s.id, power);
    return keyTypeForPower(G, s.id, power) === "colonial";
  }).length;

export const germanKeysControlled = (G: ImperialElegyState, power: Power): number =>
  Object.values(SPACES).filter((s) => (s.home === "GE" || s.flashpoints?.includes("germany")) && scoresControl(G, s.id, power)).length;

export const italianKeysControlled = (G: ImperialElegyState, power: Power): number =>
  Object.values(SPACES).filter((s) => s.flashpoints?.includes("italy") && scoresControl(G, s.id, power)).length;

export const goalMetric = (G: ImperialElegyState, power: Power, goal: GoalDef): number => {
  switch (goal.kind) {
    // 2.4.2's example counts "keys in Europe", so the ranked metric is geographic:
    // the display's worldwide `territorialKeys` would hand UK/FR a phantom key
    // for Egypt and RU one for the Russian Far East.
    case "rankedEuropeanKeys": return europeanKeys(G, power);
    case "rankedAfricaKeys": return africaKeys(G, power);
    case "rankedAlliances": return ngMinorAlliesOf(G, power).length;
    case "rankedStability": return G.powers[power].stability;
    case "rankedFlashpoints": return dominatedFlashpoints(G, power).length;
    default: return 0;
  }
};

/** A ranked National Goal's live standing: the metric, shared place, and the VP a rank pays now. */
export interface RankedGoalStanding {
  metric: number;
  place: number;
  /** VP the place would pay at scoring; tied players share the place and skip the next reward. */
  vp: number;
  tied: boolean;
}

export const rankedGoalStanding = (G: ImperialElegyState, power: Power, goal: GoalDef): RankedGoalStanding => {
  const metrics = POWERS.map((p) => goalMetric(G, p, goal));
  const metric = goalMetric(G, power, goal);
  const greater = metrics.filter((value) => value > metric).length;
  const equal = metrics.filter((value) => value === metric).length;
  const place = greater + 1;
  const vp = place === 1 ? 3 : place === 2 ? 2 : place === 3 ? 1 : 0;
  return {metric, place, vp, tied: equal > 1};
};

const opposingAlliance = (G: ImperialElegyState, power: Power): "te" | "ta" | null => {
  const box = G.powers[power].alliance;
  if (box === "teAligned" || box === "teCommitted") return "te";
  if (box === "taAligned" || box === "taCommitted") return "ta";
  return null;
};

const sameAlliance = (G: ImperialElegyState, a: Power, b: Power): boolean => {
  const aa = opposingAlliance(G, a);
  const bb = opposingAlliance(G, b);
  return aa !== null && aa === bb;
};

export const achievementReached = (G: ImperialElegyState, power: Power, goal: GoalDef): number => {
  if (goal.noGreatWar && G.gw?.active) return 0;
  switch (goal.condition) {
    case "noGreatWar": return goal.vp;
    case "GE_placeInTheSun": {
      const four = colonialKeys(G, power) >= 4 && asiaColonialKeys(G, power) >= 1;
      const two = colonialKeys(G, power) >= 2 && dominatedFlashpoints(G, power).includes("powerProjection");
      return four || two ? goal.vp : 0;
    }
    case "GE_surrounded": {
      const fr = G.powers.FR.alliance;
      // Printed (playbook p.36): FR must be neutral or not in the opposing
      // alliance, and AU and RU must not both be in it; while GE is in the
      // neutral box both alliances count as opposing.
      const frOk = fr === "neutral" || sameAlliance(G, "FR", "GE");
      const au = G.powers.AU.alliance;
      const ru = G.powers.RU.alliance;
      const bothOpposing = opposingAlliance(G, "AU") !== null && opposingAlliance(G, "AU") === opposingAlliance(G, "RU") && opposingAlliance(G, "AU") !== opposingAlliance(G, "GE");
      return frOk && !bothOpposing ? goal.vp : 0;
    }
    case "GE_germanHome": {
      // "Control all German home spaces.  Unification is not sufficient if you
      // later lose a German home space."  The minor German states are 33.1.1
      // unification spaces, permanent homes once GE has taken one (`homeOverride`).
      const homes = Object.values(SPACES).filter(
        (s) =>
          s.home === "GE" ||
          G.spaces[s.id]?.homeOverride === "GE" ||
          s.flashpoints?.includes("germany") === true,
      );
      const controlled = homes.filter((s) => scoresControl(G, s.id, "GE")).length;
      if (controlled === homes.length) return goal.vp;
      if (controlled >= 8) return goal.partialVp ?? 0;
      return 0;
    }
    case "UK_twoPower": {
      const pp = Number(G.powers.UK.flags.powerProjection ?? 0);
      const others = POWERS.filter((p) => p !== "UK").map((p) => Number(G.powers[p].flags.powerProjection ?? 0));
      return pp > 0 && pp >= Math.max(0, ...others) * 2 ? goal.vp : 0;
    }
    case "UK_ruleBritannia": {
      const newly = Object.values(SPACES).filter((s) =>
        scoresControl(G, s.id, "UK") && initialControl(G, s.id) !== "UK",
      );
      const keys = newly.filter((s) => keyTypeForPower(G, s.id, "UK") === "colonial").length;
      const bases = newly.filter((s) => s.type === "navalBase").length;
      return keys + Math.floor(bases / 2) >= 8 ? goal.vp : 0;
    }
    case "UK_balanceOfPower": {
      // "No player controls >=1 non-home keys in Europe": counts are per player,
      // so two powers holding one key each still pay the 2-VP partial.
      const counts = new Map<Power, number>();
      for (const s of Object.values(SPACES)) {
        if (s.region !== "europe") continue;
        const owner = G.spaces[s.id].control;
        if (!isPower(owner)) continue;
        if (!isKeySpace(G, s.id) || !controlCountsForScoring(G, s.id)) continue;
        if (isHomeSpace(G, s.id, owner)) continue;
        counts.set(owner, (counts.get(owner) ?? 0) + 1);
      }
      const max = Math.max(0, ...counts.values());
      if (max === 0) return goal.vp;
      if (max === 1) return goal.partialVp ?? 0;
      return 0;
    }
    case "FR_franceResurgent": {
      const six = colonialKeys(G, power, true) >= 6 && asiaColonialKeys(G, power) >= 2;
      const three = colonialKeys(G, power, true) >= 3 && dominatedFlashpoints(G, power).includes("powerProjection");
      return six || three ? goal.vp : 0;
    }
    case "FR_cityOfLight": return (G.powers.FR.cityOfLight ?? 0) >= 4 ? goal.vp : 0;
    case "FR_napoleon": {
      // A liberated minor can be an ally without a printed minorHome.
      const allies = minorAlliesOf(G, "FR");
      const europeanAlly = Object.values(SPACES).some((s) =>
        s.region === "europe" && allies.includes(G.spaces[s.id].control ?? ""),
      );
      const count = newKeyCount(G, "FR", "europe") + Number(europeanAlly);
      if (count >= 4) return goal.vp;
      if (count >= 3) return goal.partialVp ?? 0;
      return 0;
    }
    case "AU_containItaly": {
      if (!isItalyUnified(G)) return goal.vp;
      const italian = Object.values(SPACES).filter((s) => s.flashpoints?.includes("italy"));
      const count = italian.filter((s) => (G.spaces[s.id].control === "IT" || G.spaces[s.id].control === "Italy") && controlCountsForScoring(G, s.id)).length;
      return count <= 3 ? goal.vp : 0;
    }
    case "AU_containPrussia": {
      if (!G.powers.GE.unified) return goal.vp;
      return germanKeysControlled(G, "GE") <= 8 ? goal.vp : 0;
    }
    case "AU_precarious":
    case "OT_precarious": {
      const p = G.powers[power];
      const other = POWERS.find((x) => x !== power && G.powers[x].alliance === p.alliance && p.alliance.includes("Committed"));
      return other ? goal.vp : 0;
    }
    case "AU_bindThemTogether": {
      const count = matchedAuCitizenshipCount(G);
      if (count >= 4) return goal.vp;
      if (count >= 3) return goal.partialVp ?? 0;
      return 0;
    }
    case "RU_easternAmbitions": {
      const four = newKeyCount(G, "RU", "asia") >= 4;
      const two = asiaColonialKeys(G, "RU") >= 2 && dominatedFlashpoints(G, "RU").includes("powerProjection");
      return four || two ? goal.vp : 0;
    }
    case "RU_finishTurks": {
      const held = Object.values(SPACES).filter((s) => scoresControl(G, s.id, "OT"));
      const otBalkan = held.filter((s) => s.flashpoints?.includes("balkans")).length;
      const otCaucasus = held.filter((s) => s.flashpoints?.includes("caucasus")).length;
      return otBalkan <= 2 || otCaucasus === 0 ? goal.vp : 0;
    }
    case "RU_russianHegemony": {
      const allies = minorAlliesOf(G, "RU");
      const alliedKeys = Object.values(SPACES).filter((s) =>
        s.flashpoints?.includes("balkans") && isKeySpace(G, s.id) &&
        allies.includes(G.spaces[s.id].control ?? "") && controlCountsForScoring(G, s.id),
      );
      const count = newKeyCount(G, "RU", "europe") + alliedKeys.length;
      if (count >= 5) return goal.vp;
      if (count >= 4) return goal.partialVp ?? 0;
      return 0;
    }
    case "OT_industry4": return G.powers.OT.industry >= 4 ? goal.vp : 0;
    case "OT_deathGrip": {
      // Playbook p. 41: Egypt starts lost and is already a printed OT home key.
      const lost = Object.values(SPACES).filter((s) =>
        s.home === "OT" && isKeySpace(G, s.id) && !scoresControl(G, s.id, "OT"),
      ).length;
      if (lost < G.turn) return goal.vp;
      if (lost < G.turn + 1) return goal.partialVp ?? 0;
      return 0;
    }
    default:
      return 0;
  }
};

export interface GoalScore extends ScoreLine {}

export const scoreGoals = (G: ImperialElegyState): Record<Power, GoalScore[]> => {
  const result = Object.fromEntries(POWERS.map((p) => [p, [] as GoalScore[]])) as Record<Power, GoalScore[]>;
  // Ranked goals are compared across all powers, but only the selecting player
  // receives the VPs (2.4.2).
  for (const power of POWERS) {
    for (const goalId of G.powers[power].goals) {
      const goal = GOALS_BY_ID[goalId];
      if (!goal) continue;
      if (goal.kind === "achievement") {
        const vp = achievementReached(G, power, goal);
        result[power].push({goal: goalId, vp});
        continue;
      }
      // Tied players share the place; the next place reward is skipped.
      const standing = rankedGoalStanding(G, power, goal);
      result[power].push({
        goal: goalId,
        vp: standing.vp,
        metric: standing.metric,
        rank: standing.place,
        note: standing.tied ? "tied" : undefined,
      });
    }
  }
  return result;
};

/** 2.2.1 special VP from the German Colonial Keys track (6+: +2 VPs). */
export const colonialKeysVp = (G: ImperialElegyState, power: Power): number =>
  power === "GE" && G.powers.GE.colonialKeys >= 6 ? 2 : 0;

export const stabilityVp = (G: ImperialElegyState, power: Power): number => {
  // 7.1: the stability track has seven boxes (0-6); clamp like the player mat
  // so an off-track legacy value cannot fall out of the table and read 0 VP.
  const table = POWER_DEFS[power].stability;
  const index = Math.max(0, Math.min(table.length - 1, G.powers[power].stability));
  return table[index]?.vp ?? 0;
};

/**
 * Victoria bot (v2, p. 1): "Bots can score a maximum of 10 VP from NG cards."  The
 * cap covers the NG subtotal only — RU's Second Rome stays outside it — and leaves
 * a human seat at the printed maximum.  The outbreak applies the same cap when it
 * banks the 25.5 score, so the banked and the held NG totals agree.
 */
export const goalCapFor = (G: ImperialElegyState, power: Power): number | null =>
  botProfileOf(G) === "victoria"
  && (isBotPower(G, power) || G.powers[power]?.flags?.isBot === true)
    ? 10
    : null;

/**
 * Break each power's score into its printed sources; the same arithmetic feeds
 * `scoreGame`.  A Great War clears the NG cards after scoring (25.5), so their VP
 * lives in `PowerState.vp`; `outbreakGoalScores` keeps the lines explainable.
 */
export const scoreBreakdowns = (G: ImperialElegyState): Record<Power, ScoreBreakdown> => {
  const details = scoreGoals(G);
  return Object.fromEntries(POWERS.map((power) => {
    const state = G.powers[power];
    const bankedGoals: ScoreLine[] = state.outbreakGoalScores ?? [];
    const bankedSecondRomeVp = state.outbreakSecondRomeVp ?? 0;
    const goals = details[power];
    // 25.5 scores the outbreak goals with the stability modifier of that moment;
    // keep the snapshot so later stability changes do not rewrite that score.
    const stability = state.outbreakStabilityVp ?? stabilityVp(G, power);
    const colonialVp = colonialKeysVp(G, power);
    const secondRomeVp = power === "RU" && scoresControl(G, "istanbul", "RU") ? 2 : 0;
    const goalCap = goalCapFor(G, power);
    // The cap covers the NGs scored here.  A Great War folds its outbreak score
    // into `state.vp` (25.5), so `bankedGoals` are display-only and never added
    // again; the outbreak itself applies the same cap when it banks them.
    const goalsTotal = goals.reduce((sum, entry) => sum + entry.vp, 0);
    const goalsCounted = goalCap === null ? goalsTotal : Math.min(goalsTotal, goalCap);
    const war = G.gw;
    const gwVictoryBonus = war?.victor && war[war.victor].includes(power) && !state.eliminated &&
      war.neutrals.some((neutral) => !G.powers[neutral].eliminated) && !altGwVictoryOnly(G) && !isNoGwScenario(G)
      ? 4 - war.turn : 0;
    const total = state.vp + goalsCounted + stability + colonialVp + secondRomeVp + gwVictoryBonus;
    return [power, {
      bankedVp: state.vp,
      bankedGoals,
      bankedSecondRomeVp,
      goals,
      goalCap,
      stabilityVp: stability,
      colonialVp,
      secondRomeVp,
      gwVictoryBonus,
      total,
    }];
  })) as Record<Power, ScoreBreakdown>;
};

export const scoreGame = (G: ImperialElegyState): {
  scores: Record<Power, number>;
  details: Record<Power, GoalScore[]>;
  winners: Power[];
  breakdown: Record<Power, ScoreBreakdown>;
} => {
  const breakdown = scoreBreakdowns(G);
  const details = Object.fromEntries(POWERS.map((p) => [p, breakdown[p].goals])) as Record<Power, GoalScore[]>;
  const scores = Object.fromEntries(POWERS.map((p) => [p, breakdown[p].total])) as Record<Power, number>;
  const max = Math.max(...POWERS.map((p) => scores[p]));
  const winners = POWERS.filter((p) => scores[p] === max);
  return {scores, details, winners, breakdown};
};

/**
 * 33.1 Imperial Germany: pay the latched one-time +1 manpower exactly once.
 * During an active GW there is no end phase (and `recomputeTracks` leaves
 * manpower frozen), so callers grant it immediately instead of losing it.
 */
export const grantImperialGermanyManpower = (G: ImperialElegyState): boolean => {
  if (G.persistent.imperialGermany !== "pending") return false;
  G.persistent.imperialGermany = "granted";
  G.powers.GE.manpower += 1;
  log(G, "GE", "imperialGermanyManpower", {});
  return true;
};

export const checkGermanUnification = (G: ImperialElegyState, ctx?: Ctx): boolean => {
  if (G.powers.GE.unified) return false;
  const german = Object.values(SPACES).filter((s) => s.flashpoints?.includes("germany"));
  const controlled = german.every((s) => {
    const st = G.spaces[s.id];
    return controlCountsForScoring(G, s.id) && (st.control === "GE" || st.diplomacy === "GE" || st.ally === "GE");
  });
  if (!controlled) return false;
  G.powers.GE.unified = true;
  for (const s of german) {
    if (G.spaces[s.id].diplomacy === "GE" || G.spaces[s.id].ally === "GE") {
      setSpaceControl(G, s.id, "GE", {clearDiplomacy: true});
      G.spaces[s.id].diplomacy = null;
      G.spaces[s.id].ally = null;
    }
  }
  // 33.1/33.1.1: the absorbed German minors leave the game permanently, with
  // every counter (including their elite steps) returned to the box.
  const absorbedMinors: string[] = [];
  for (const minor of GERMAN_CONFEDERATION_MINORS) {
    const state = G.spaces[minor.toLowerCase() as SpaceId];
    if (state?.control !== "GE") continue;
    absorbedMinors.push(minor);
    const eliminated = G.eliminatedMinors ?? (G.eliminatedMinors = []);
    if (!eliminated.includes(minor)) eliminated.push(minor);
    if (G.nonPlayerBuildBox) {
      G.nonPlayerBuildBox.minors = G.nonPlayerBuildBox.minors.filter((entry) => entry !== minor);
    }
  }
  // Imperial Germany: "+1 manpower during the end phase (one time)".  The bonus is
  // granted by the next end phase and is then permanent on top of the track in
  // `recomputeTracks`, so the per-turn recomputation does not wipe it out.  A
  // unification completed during the GW has no end phase to wait for.
  if (G.persistent.imperialGermany !== "granted") G.persistent.imperialGermany = "pending";
  log(G, "GE", "germanUnification", {});
  recomputeTracks(G);
  if (G.gw?.active) grantImperialGermanyManpower(G);
  if (absorbedMinors.length > 0) sweepOrphanedMinorUnits(G, {candidates: absorbedMinors});
  return true;
};

export const checkAutoVictory = (G: ImperialElegyState): Power | null => {
  if (!countsVp(G) || startsInGreatWar(G) || (isNoGwScenario(G) && G.gw?.active)) return null;
  for (const power of POWERS) {
    if (G.powers[power].eliminated) continue;
    const def = POWER_DEFS[power];
    if (def.autoVictoryKeys !== undefined && G.powers[power].territorialKeys >= def.autoVictoryKeys) return power;
    if (def.autoVictoryColonialKeys !== undefined && G.powers[power].colonialKeys >= def.autoVictoryColonialKeys) return power;
  }
  return null;
};

export const finishGame = (G: ImperialElegyState, reason: string, automatic?: Power): void => {
  const {scores, winners: leaders, breakdown} = scoreGame(G);
  const winners = automatic ? [automatic] : leaders;
  G.scores = scores;
  G.result = {winners, reason, scores, breakdown};
  log(G, undefined, "gameOver", {winners: winners.join(","), reason});
};

export const resolveAutoVictory = (G: ImperialElegyState): boolean => {
  if (G.settlementReviews?.length) return false;
  if (G.result) return true;
  if (G.pending || G.battle || G.war) return false;
  if (G.flags.controlChanged) {
    delete G.flags.controlChanged;
    recomputeTracks(G);
  }
  const winner = checkAutoVictory(G);
  if (winner === null) return false;
  finishGame(G, `autoVictory:${winner}`, winner);
  G.phase = "gameOver";
  return true;
};

export const gameOutcome = (G: ImperialElegyState) => {
  if (G.settlementReviews?.length) return undefined;
  if (!G.result) return undefined;
  const {winners, reason} = G.result;
  return {winners, reason, ...(winners.length ? {winner: String(POWERS.indexOf(winners[0]))} : {})};
};

/**
 * End the match on the scenario's terms: the **1850 tutorial** (playbook p. 3) counts
 * no VPs (nobody wins, score and reason recorded); **Scenario 4 "No GW"** (p. 7) lets
 * alliance totals decide (`engine/scenario.ts#noGwVictory`); everything else uses 2.2.1.
 */
export const finishScenario = (G: ImperialElegyState, ctx: Ctx): void => {
  // 34.1: "bots draw all their NGs at the end of the game (if there has been no
  // GW)".  The GW path deals them at the outbreak instead.
  if (G.gw?.outbreakDone !== true) drawBotGoals(G, ctx);
  // 2.2.1: "At the end of turn 7 (or the end of the scenario)".  The reason names
  // the scenario's printed final turn, so shorter scenarios report their own.
  const reason = `endOfTurn${campaignWindow(G).last}`;
  if (!countsVp(G)) {
    const {scores, breakdown} = scoreGame(G);
    G.scores = scores;
    // No winner: the tutorial is a walk-through, not a competitive match.
    G.result = {winners: [], reason: "tutorialNoVp", scores, breakdown};
    log(G, undefined, "gameOver", {winners: "", reason: "tutorialNoVp"});
    return;
  }
  if (isNoGwScenario(G) && G.gw?.active) {
    const {scores, breakdown} = scoreGame(G);
    const verdict = noGwVictory(G, scores, (state, power) => gwSideOf(state, power));
    G.scores = scores;
    G.result = {winners: verdict.winners, reason: verdict.reason, scores, breakdown};
    log(G, undefined, "gameOver", {winners: verdict.winners.join(","), reason: verdict.reason});
    return;
  }
  finishGame(G, reason);
};

/** The GW side for Scenario 4's tally: live rosters once the war starts, else the Alliance Track box; Italy and the US never appear. */
const gwSideOf = (G: ImperialElegyState, power: Power): "te" | "ta" | null => {
  if (G.gw?.active) {
    if (G.gw.te.includes(power)) return "te";
    if (G.gw.ta.includes(power)) return "ta";
    return null;
  }
  return opposingAlliance(G, power);
};
