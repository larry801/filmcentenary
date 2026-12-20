/**
 * Victoria bot (v2) — the parts of its aid sheet that are pure tables: the Bot
 * Diplomatic Interest Table, the home-card "Revealed" rows, the war aims and the
 * printed build/reinforce/fort priorities.  `~/Downloads/Imperial_Elegy_Victoria_bot_(v2).pdf`
 * is the source; page numbers below refer to that sheet.
 *
 * This is a third-party design, not the printed Rule 34 bot: the printed B1/B2
 * PAC (`referenceCharts/botPlayerAid1.ts` / `botPlayerAid2.ts`) and `engine/bot.ts`
 * stay untouched, and `botProfileOf(G)` selects between the two policies.
 */
import {CardId, Power, POWERS} from "../types";
import {botDifficultyOf} from "../configuration";

/** The Victoria BDIT region labels (p. 16), the same vocabulary as B2's. */
export type VictoriaRegion =
  | "germany"
  | "italy"
  | "lowCountries"
  | "balkans"
  | "africa"
  | "greatGame"
  | "japanPacific";

/**
 * p. 16 Main Map block, one column per power, die face 1-6 left to right.
 * Null means the cell is blank (that power has no interest there on that face),
 * which the sheet treats as "reroll" — see `victoriaRegion`.
 *
 * Differences from the printed B1/B2 `BDIT` in `bot.ts`:
 * - RU's submap face 6 is Pacific/Oman/Aden, not Great Game (the sheet's Submaps
 *   row prints "RU 6" under Pacific, Oman & Aden).
 * - AU's Balkans cell carries the footnote "only on turn 2 or later; reroll on
 *   turn 1", which Rule 34 never implemented.
 */
const VICTORIA_BDIT: Record<Power, {main: readonly (VictoriaRegion | null)[]; submap: readonly (VictoriaRegion | null)[]}> = {
  GE: {
    main: ["germany", "germany", "germany", "germany", "lowCountries", "lowCountries"],
    submap: ["africa", "africa", "africa", "africa", "japanPacific", "japanPacific"],
  },
  UK: {
    main: ["lowCountries", "lowCountries", "lowCountries", "lowCountries", "lowCountries", "lowCountries"],
    submap: ["africa", "africa", "greatGame", "greatGame", "japanPacific", "japanPacific"],
  },
  FR: {
    main: ["italy", "italy", "italy", "lowCountries", "lowCountries", "lowCountries"],
    submap: ["africa", "africa", "africa", "africa", "japanPacific", "japanPacific"],
  },
  AU: {
    main: ["germany", "germany", "italy", "italy", "balkans", "balkans"],
    submap: [null, null, null, null, null, null],
  },
  RU: {
    main: ["balkans", "balkans", "balkans", "balkans", "balkans", "balkans"],
    submap: ["greatGame", "greatGame", "greatGame", "greatGame", "greatGame", "japanPacific"],
  },
  OT: {
    main: ["balkans", "balkans", "balkans", "balkans", "balkans", "balkans"],
    submap: ["africa", "africa", "africa", "greatGame", "greatGame", "greatGame"],
  },
};

/** p. 16 "†": the AU Balkans cell resolves only from turn 2; turn 1 rerolls. */
export const victoriaAuBalkansTurn = 2;

/** A BDIT lookup, or null when the sheet leaves that cell inside this match's rules. */
export const victoriaRegion = (
  power: Power,
  die: number,
  layer: "main" | "submap",
  turn: number,
): VictoriaRegion | null => {
  const clamped = Math.max(1, Math.min(6, Math.trunc(die)));
  const region = VICTORIA_BDIT[power]?.[layer]?.[clamped - 1] ?? null;
  if (region === null) return null;
  if (power === "AU" && layer === "main" && region === "balkans" && turn < victoriaAuBalkansTurn) {
    return null;
  }
  return region;
};

/** The whole column for a power, for tests that pin the printed ranges. */
export const victoriaBditColumn = (power: Power, layer: "main" | "submap"): readonly (VictoriaRegion | null)[] =>
  VICTORIA_BDIT[power][layer];

// ---------------------------------------------------------------- home cards

/**
 * p. 8-9 "Home Card Revealed" — which home card the bot piles.  The sheet's GE
 * row has a conditional (Bismarck only when the army/reserve condition holds),
 * so the profile-specific conditions live in `botVictoria.ts`; this table names
 * the card each row starts from.
 */
export const VICTORIA_HOME_CARD: Record<Power, readonly CardId[]> = {
  // "Play Bismarck to declare war or play the next GE card"; German General Staff
  // when Bismarck is removed or Germany is unified.
  GE: ["IE-H-GE-1", "IE-H-GE-2"],
  // "Always play Sun Never Sets"; Balance of Power via the war-declaration die.
  UK: ["IE-H-UK-3", "IE-H-UK-4"],
  // "Roll a die; on 1 play Aux Armes, Citoyens!, otherwise City of Light."
  FR: ["IE-H-FR-5", "IE-H-FR-6"],
  // "Play Habsburg Dynasty on turn 1; later, 1-4 Kaiserreich otherwise Habsburg."
  AU: ["IE-H-AU-7", "IE-H-AU-8"],
  // "1-3 Russо-Turkish Wars (unless a truce with OT), otherwise God Save the Tsar."
  RU: ["IE-H-RU-9", "IE-H-RU-10"],
  // "Always play Modernization unless industry ≥ 3, then Jihad on 1-2."
  OT: ["IE-H-OT-11", "IE-H-OT-12"],
};

// ----------------------------------------------------------------- war aims

/** p. 11-12: the aim each power's declaration uses; RU and FR roll for it. */
export const victoriaPrintedAim = (
  power: Power,
  die: number,
): "unification" | "conquest" | "liberation" | null => {
  switch (power) {
    case "GE": return "unification";
    // "UK will never declare offensive wars" — no aim row at all.
    case "UK": return null;
    case "FR": return "conquest";
    case "AU": return "unification";
    case "RU": return die <= 3 ? "conquest" : "liberation";
    case "OT": return "liberation";
    default: return null;
  }
};

/** p. 8/9 "roll a die" thresholds the home-card rows share, keyed by row. */
export const VICTORIA_HOME_ROLLS = {
  /** FR: Aux Armes on 1. */
  frAuxArmes: 1,
  /** AU later turns: Kaiserreich on 1-4 (Habsburg on 5-6). */
  auKaiserreichMax: 4,
  /** AU after Habsburg: declare a unification war on 1-2. */
  auDeclareMax: 2,
  /** RU: Russo-Turkish Wars on 1-3. */
  ruRussianMax: 3,
  /** OT industry ≥ 3: Jihad on 1-2. */
  otJihadMax: 2,
  /** UK on every declaration: Balance of Power on 1-2. */
  ukBalanceMax: 2,
} as const;

/**
 * p. 4-5 Excess CP VI: a GE or RU bot's strategic rival — never reciprocal, and
 * RU's is always OT.  GE's is the first other player in turn order controlling
 * any German unification space or allied to a German minor power.
 */
export const victoriaStrategicRivalRuled = (power: Power): boolean => power === "GE" || power === "RU";

/**
 * p. 2/9/15: bot profiles share one difficulty level across the table (the
 * Victoria sheet has no levels at all, so every level reads the same).  Kept as
 * one function so a later "Victory bot difficulty" row has one place to land.
 */
export const victoriaDifficulty = botDifficultyOf;

/** Every power, for tables that must stay in printed order. */
export const VICTORIA_POWERS = POWERS;
