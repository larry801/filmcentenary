/**
 * The card inspector's "what this card will ask about" preview.
 *
 * Every action card in this module runs through a `special` handler that computes
 * its targets at play time (`constant/cards.data.ts` has no declarative
 * `targetSpace`/`targetPower`), so the only honest preview is a dry run: copy the
 * state, play the card's event on the copy with a stubbed RNG, and read the
 * decision it opens. The copy is thrown away — every printed fact is read from the
 * real `G`, so a handler's mutations can never leak into the hint.
 *
 * Pure and React-free so the lines are testable against hand-built states; a
 * handler that throws or opens something other than a space/power choice simply
 * yields no preview.
 */
import type {Ctx} from "boardgame.io";
import type {CardDef} from "../constant/cards";
import type {ImperialElegyState, PendingDecision, PendingOption, Power, PowerOrMinor, SpaceId} from "../types";
import {POWERS} from "../types";
import {SPACES, spaceLabel} from "../constant/spaces";
import {POWER_DEFS} from "../constant/powers";
import {MINOR_POWER_HOMES} from "../constant/setup";
import {
  allied,
  atWar,
  effectiveKeyType,
  flashpointController,
  hasLiveRebelArmy,
  hasPacificationMarker,
  isPower,
  landUnitsIn,
  refreshPowerProjection,
  unitsIn,
} from "../engine/rules";
import {diplomacyHolders} from "../engine/foreignAffairs";
import {CARD_BY_ID} from "../engine/deck";
import {cardDisplayNameById} from "./cardDisplay";
import {matchedAuCitizenshipCount} from "../engine/nationality";
import {hasTruce} from "../engine/limitedWar";
import {resolveCard, resolveCardDecision} from "../engine/effects";
import {eventPlayability} from "../engine/playability";
import {unitKindLabel} from "../engine/unitKind";
import {spaceUnitGroups} from "./spaceFacts";
import {bi, controlLabel} from "./boardHelpers";
import {ieStringsFor, type IELocale} from "./i18n";

export interface SituationLine {
  key: string;
  text: string;
}

/** One decision (or one branch of a printed choice) and the targets it offers. */
export interface SituationGroup {
  key: string;
  /** Named branch ("Gain 1 stability"), or null for the card's single question. */
  label: string | null;
  /** The seat that will answer this decision; null when it is the reader. */
  decider: Power | null;
  lines: SituationLine[];
}

export interface CardSituation {
  groups: SituationGroup[];
  /** The dry run found no legal target at all ("this event has no effect now"). */
  noTarget: boolean;
}

type Targets = {kind: "space"; ids: SpaceId[]} | {kind: "power"; ids: Power[]};

/** More branches or targets than this stop being readable in the inspector. */
const MAX_GROUPS = 6;
const MAX_LINES = 10;
/** Only a hand-sized printed choice is expanded into named branches. */
const MAX_BRANCHES = 4;

/** A probe context: fixed dice, the viewer's seat, no events plugin (a no-op). */
const probeCtx = (viewer: Power, G: ImperialElegyState): Ctx => ({
  playerID: String(POWERS.indexOf(viewer)),
  turn: G.turn,
  phase: G.phase,
  currentPlayer: String(POWERS.indexOf(G.activePower)),
  random: {Die: (sides: number) => Math.min(sides, 3), Number: () => 0, Shuffle: (array: unknown[]) => array},
}) as unknown as Ctx;

/**
 * A working copy for the dry run. The log is replaced before serialising (it is
 * the largest zone and the probe only reads the entries it adds itself), and an
 * open decision is cleared so the probe's own question is the first one.
 */
const cloneState = (G: ImperialElegyState): ImperialElegyState => {
  const flat = {...G, log: [], pending: null, pendingStack: []};
  return JSON.parse(JSON.stringify(flat)) as ImperialElegyState;
};

/** The top decision the probe left open, or null (a suspended AU roll is skipped). */
const openDecisionOf = (probe: ImperialElegyState): PendingDecision | null => {
  const top = probe.pending;
  if (top === null) return null;
  if (top.kind === "auUnstable") {
    return probe.pendingStack[probe.pendingStack.length - 1] ?? null;
  }
  return top;
};

const TARGET_KINDS: ReadonlySet<string> = new Set(["eventTargetSpace", "eventTargetPower"]);

/** The space an option names, from `data.space`, the id, or a prefixed id (`pacify:tripoli`). */
const optionSpace = (option: PendingOption): SpaceId | null => {
  const data = option.data?.space;
  if (typeof data === "string" && SPACES[data]) return data;
  if (SPACES[option.id]) return option.id as SpaceId;
  const colon = option.id.indexOf(":");
  if (colon >= 0) {
    const suffix = option.id.slice(colon + 1);
    if (SPACES[suffix]) return suffix;
  }
  return null;
};

const optionPower = (option: PendingOption): Power | null => {
  const data = option.data?.power;
  if (typeof data === "string" && isPower(data)) return data;
  return isPower(option.id) ? option.id : null;
};

/** Targets offered by one option set: spaces, powers, or null when it asks something else. */
const optionTargets = (options: readonly PendingOption[]): Targets | null => {
  const spaces: SpaceId[] = [];
  const powers: Power[] = [];
  for (const option of options) {
    const space = optionSpace(option);
    if (space !== null) {
      spaces.push(space);
      continue;
    }
    const power = optionPower(option);
    if (power !== null) powers.push(power);
  }
  if (spaces.length > 0 && powers.length === 0) return {kind: "space", ids: spaces};
  if (powers.length > 0 && spaces.length === 0) return {kind: "power", ids: powers};
  return null;
};

/** Targets offered by one decision; null when it asks nothing about the board. */
const decisionTargets = (pending: PendingDecision): Targets | null =>
  TARGET_KINDS.has(pending.kind) ? optionTargets(pending.options) : null;

/** The lines one space prints: who holds it, what it is, what stands there. */
const spaceLines = (
  G: ImperialElegyState,
  id: SpaceId,
  locale: IELocale,
): SituationLine[] => {
  const state = G.spaces[id];
  if (state === undefined || SPACES[id] === undefined) return [];
  const t = ieStringsFor(locale);
  const parts: string[] = [];
  const occupied = state.occupiedBy ?? null;
  if (occupied !== null) {
    parts.push(bi(locale,
      `${controlLabel(t, occupied, locale)} (occupied)`,
      `${controlLabel(t, occupied, locale)} 占领`));
  } else if (state.control === null) {
    parts.push(bi(locale, "uncontrolled", "无人控制"));
  } else {
    parts.push(controlLabel(t, state.control, locale));
  }
  const keyType = effectiveKeyType(G, id);
  if (keyType !== undefined) parts.push(keyType === "colonial" ? t.keyTypeColonial : t.keyTypeTerritorial);
  const groups = spaceUnitGroups(G, id);
  const counters = groups.slice(0, 4).map((group) =>
    `${controlLabel(t, group.power as PowerOrMinor, locale)} ${unitKindLabel(group.kind, locale)}×${group.count}` +
    (group.reduced ? bi(locale, " (reduced)", "（受损）") : ""));
  if (groups.length > counters.length) {
    counters.push(bi(locale, `+${groups.length - counters.length} more kinds`, `另 ${groups.length - counters.length} 种`));
  }
  if (counters.length > 0) parts.push(counters.join(", "));
  if (state.fort) parts.push(`${t.fort} ${state.fort.level} (${controlLabel(t, state.fort.power, locale)})`);
  if (state.pacificationMarker === true || (state.pacification ?? 0) > 0) {
    parts.push(`${t.pacification} ${state.pacification ?? 0}`);
  }
  if (state.rebellion) {
    parts.push(`${t.rebellion}: ${controlLabel(t, state.rebellion.minor, locale)} (${state.rebellion.step})`);
  }
  if (state.trench) {
    const status = state.trench.status;
    parts.push(bi(locale,
      status === "attacker" ? "trenches (attacker)" : status === "defender" ? "trenches (defender)" : "trenches (deadlock)",
      status === "attacker" ? "战壕（攻方）" : status === "defender" ? "战壕（守方）" : "战壕（僵持）"));
  } else if (state.trenchLine === true) {
    parts.push(bi(locale, "trench line", "战壕线"));
  }
  return [{key: id, text: `${spaceLabel(id, locale)} — ${parts.join(" · ")}`}];
};

/** The printed Alliance Track boxes, in the log's own wording. */
const ALLIANCE_BOX_LABEL: Record<string, {en: string; zh: string}> = {
  neutral: {en: "neutral", zh: "中立框"},
  teAligned: {en: "TE aligned", zh: "协约国倾向框"},
  teCommitted: {en: "TE committed", zh: "协约国承诺框"},
  taAligned: {en: "TA aligned", zh: "同盟国倾向框"},
  taCommitted: {en: "TA committed", zh: "同盟国承诺框"},
};

/** The lines one power prints: its alliance box, its relation to the reader, public figures. */
const powerLines = (
  G: ImperialElegyState,
  power: Power,
  viewer: Power | null,
  locale: IELocale,
): SituationLine[] => {
  const state = G.powers[power];
  const t = ieStringsFor(locale);
  if (state === undefined) return [];
  const parts: string[] = [];
  const box = ALLIANCE_BOX_LABEL[state.alliance];
  if (box !== undefined) parts.push(bi(locale, box.en, box.zh));
  if (viewer !== null) {
    if (power === viewer) parts.push(bi(locale, "this is you", "就是你自己"));
    else if (state.eliminated) parts.push(t.eliminated);
    else if (hasTruce(G, viewer, power)) parts.push(bi(locale, "at truce with you", "与你停战"));
    else if (atWar(G, viewer, power)) parts.push(bi(locale, "at war with you", "与你交战"));
    else if (allied(G, viewer, power)) parts.push(bi(locale, "allied to you", "与你同盟"));
  } else if (state.eliminated) {
    parts.push(t.eliminated);
  }
  parts.push(`${t.stability} ${state.stability}`);
  parts.push(`${t.manpower} ${state.manpower}${state.secondaryManpower === undefined ? "" : `/${state.secondaryManpower}`}`);
  parts.push(`${t.industry} ${state.industry}`);
  parts.push(`${t.territorialKeys} ${state.territorialKeys} · ${t.colonialKeys} ${state.colonialKeys}`);
  return [{key: power, text: `${bi(locale, POWER_DEFS[power].name, POWER_DEFS[power].nameZh)} — ${parts.join(" · ")}`}];
};

const groupFor = (
  G: ImperialElegyState,
  key: string,
  label: string | null,
  decider: Power | null,
  viewer: Power | null,
  locale: IELocale,
  targets: Targets,
): SituationGroup => {
  const lines: SituationLine[] = [];
  if (targets.kind === "space") {
    for (const id of targets.ids.slice(0, MAX_LINES)) lines.push(...spaceLines(G, id, locale));
  } else {
    for (const id of targets.ids.slice(0, MAX_LINES)) lines.push(...powerLines(G, id, viewer, locale));
  }
  if (targets.ids.length > MAX_LINES) {
    lines.push({
      key: `${key}:more`,
      text: bi(locale, `and ${targets.ids.length - MAX_LINES} more`, `另有 ${targets.ids.length - MAX_LINES} 处`),
    });
  }
  return {key, label, decider, lines};
};

/** Reproduce `resolvePending`'s first step on a probe: close, then resolve the branch. */
const branchProbe = (
  probe: ImperialElegyState,
  ctx: Ctx,
  pending: PendingDecision,
  option: PendingOption,
): ImperialElegyState | null => {
  const branch = cloneState(probe);
  branch.pending = null;
  branch.pendingStack = [];
  try {
    resolveCardDecision(branch, ctx, pending, option.id, option.data ?? {});
  } catch {
    return null;
  }
  return branch;
};

interface ProbedGroup {
  label: string | null;
  decider: Power | null;
  targets: Targets;
}

interface Probed {
  groups: ProbedGroup[];
  noTarget: boolean;
}

/**
 * The targets the card's event would ask about right now, or null when the card
 * offers no preview (a response, a battlefield card, a gate that is shut, or a
 * handler that throws).
 */
export const probeCardTargets = (
  G: ImperialElegyState,
  card: CardDef,
  viewer: Power | null,
): Probed | null => {
  if (viewer === null || card.kind === "greatWar") return null;
  if (card.type === "response" || card.type === "combat" || card.type === "mandatoryResponse") return null;
  // A printed gate that is shut right now (A034 before unification, A070 after
  // Italy unifies, a power list) means the card's question is not live yet: the
  // inspector's own "cannot play" line already says why, and a preview would
  // promise a target the play would never offer.
  if (!eventPlayability(G, viewer, card.id).ok) return null;
  const probe = cloneState(G);
  const ctx = probeCtx(viewer, G);
  probe.activePower = viewer;
  try {
    resolveCard(probe, ctx, viewer, card);
  } catch {
    return null;
  }
  const pending = openDecisionOf(probe);
  if (pending === null) {
    // Reaching no decision at all is already a dry run with a stale RNG, so it is
    // not a claim about the board ("no effect") unless the card's own text says so:
    // a card with no target asks nothing. Only a logged `noLegalTarget` is printed.
    return probe.log.some((entry) => entry.key === "noLegalTarget")
      ? {groups: [], noTarget: true}
      : null;
  }
  const direct = decisionTargets(pending);
  if (direct !== null) {
    return {groups: [{label: null, decider: pending.power, targets: direct}], noTarget: false};
  }
  // A printed choice (A048, A056, A065, …) leads to its own targets: expand the
  // branches so the reader sees what each one would ask, never only the first.
  if (pending.kind !== "eventChoice" || pending.options.length > MAX_BRANCHES) return null;
  const groups: ProbedGroup[] = [];
  for (const option of pending.options) {
    const label = bi("en", option.label, option.labelZh ?? option.label);
    // An option that names its space directly (`pacify:<id>`, `rebel:<id>`) needs
    // no second decision: the space is the target.
    const own = optionSpace(option);
    if (own !== null) {
      groups.push({label, decider: pending.power, targets: {kind: "space", ids: [own]}});
      continue;
    }
    const branch = branchProbe(probe, ctx, pending, option);
    if (branch === null) continue;
    const next = openDecisionOf(branch);
    const targets = next === null ? null : decisionTargets(next);
    if (next === null || targets === null) continue;
    groups.push({label, decider: next.power, targets});
  }
  return {groups, noTarget: false};
};

/**
 * The inspector's preview for one card in the reader's language. `null` when the
 * card asks nothing about the board now (no preview is better than a wrong one).
 */
export const cardSituation = (
  G: ImperialElegyState,
  card: CardDef,
  viewer: Power | null,
  locale: IELocale,
): CardSituation | null => {
  const probed = probeCardTargets(G, card, viewer);
  if (probed === null) return null;
  if (probed.groups.length === 0) {
    return probed.noTarget ? {groups: [], noTarget: true} : null;
  }
  const groups = probed.groups.slice(0, MAX_GROUPS).map((group, index) =>
    groupFor(G, `g${index}`, group.label, group.decider === viewer ? null : group.decider, viewer, locale, group.targets));
  return {groups, noTarget: false};
};

/** The steps a power still holds in its reserve-army box (3.8). */
const reserveStepsInBox = (G: ImperialElegyState, power: Power): number =>
  G.powers[power].reserves.reduce((sum, id) => sum + (G.units[id]?.steps ?? 0), 0);

/**
 * A card whose event resolves itself still depends on the board. `probeCardTargets`
 * cannot describe those — it reads the decision the handler opens, and an `auto`
 * handler opens none — so each such card gets a hand-written describer here that
 * reads the same live state the handler reads. Return `null` for "no effect now",
 * or the lines the inspector prints.
 */
type EffectDescriber = (
  G: ImperialElegyState,
  viewer: Power,
  locale: IELocale,
) => SituationLine[] | null;

/** A016: everyone loses two reserve steps, and the actor cannot build this impulse. */
const liberalReformsEffect: EffectDescriber = (G, viewer, locale) => {
  const t = ieStringsFor(locale);
  const lines: SituationLine[] = [];
  for (const power of POWERS) {
    const before = reserveStepsInBox(G, power);
    if (before === 0) continue;
    const after = Math.max(0, before - 2);
    const removed = before - after;
    lines.push({
      key: `reserves-${power}`,
      text: `${bi(locale, POWER_DEFS[power].name, POWER_DEFS[power].nameZh)} — ${t.reserves} ${before} → ${after}` +
        bi(locale, ` (removes ${removed})`, `（移除 ${removed}）`),
    });
  }
  // With no reserve step anywhere the CP restriction still stands, so the card is
  // never "no effect": say which half does nothing instead of dropping the block.
  if (lines.length === 0) {
    lines.push({
      key: "no-reserves",
      text: bi(locale, "No power holds a reserve army step: nothing is removed.", "没有势力持有预备军步骤：无人移除。"),
    });
  }
  lines.push({
    key: "no-build",
    text: bi(locale,
      `${POWER_DEFS[viewer].name} may not build new armies this impulse.`,
      `${POWER_DEFS[viewer].nameZh}本轮不能建造新军团。`),
  });
  return lines;
};

/**
 * A028: the projection track is derived from the board, so the describer refreshes
 * it on a copy (the cached flag can be stale, exactly as the handler recomputes it).
 */
const seaPowerEffect: EffectDescriber = (G, _viewer, locale) => {
  const probe = cloneState(G);
  refreshPowerProjection(probe);
  const controllers = flashpointController(probe, "powerProjection");
  const ukPp = Number(probe.powers.UK.flags.powerProjection ?? 0);
  const others = POWERS.filter((power) => power !== "UK")
    .map((power) => Number(probe.powers[power].flags.powerProjection ?? 0));
  const ukDoubles = ukPp > 0 && ukPp >= Math.max(0, ...others) * 2;
  const gainers = controllers.filter((power) => power !== "UK" || ukDoubles);
  const lines: SituationLine[] = POWERS
    .filter((power) => Number(probe.powers[power].flags.powerProjection ?? 0) > 0)
    .map((power) => {
      const value = Number(probe.powers[power].flags.powerProjection ?? 0);
      const dominates = controllers.includes(power);
      return {
        key: `projection-${power}`,
        text: `${bi(locale, POWER_DEFS[power].name, POWER_DEFS[power].nameZh)} ${value}` +
          (dominates ? ` · ${bi(locale, "dominates", "支配")}` : ""),
      };
    });
  lines.push({
    key: "gainers",
    text: gainers.length === 0
      ? bi(locale, "Nobody dominates Power Projection: no card marker is given.", "无人支配力量投射：无人获得抽牌标记。")
      : `${bi(locale, "+1 card marker", "+1 抽牌标记")}: ${gainers
        .map((power) => bi(locale, POWER_DEFS[power].name, POWER_DEFS[power].nameZh)).join(", ")}`,
  });
  if (controllers.includes("UK") && !ukDoubles) {
    lines.push({
      key: "uk-threshold",
      text: bi(locale,
        `The UK leads (${ukPp}) but does not double the next highest (${Math.max(0, ...others)}), so it gains nothing.`,
        `英国领先（${ukPp}）但未达到第二名的两倍（${Math.max(0, ...others)}），因此不获得。`),
    });
  }
  return lines;
};

/** A035: both stability losses print their printed immunity check. */
const sickManEffect: EffectDescriber = (G, _viewer, locale) => {
  const citizenships = matchedAuCitizenshipCount(G);
  const industry = G.powers.OT.industry;
  return [
    {
      key: "au",
      text: bi(locale,
        `Austria-Hungary — ${citizenships} citizen nationalities (4+ ignores this card) → ` +
          (citizenships >= 4 ? "ignores it" : "stability −1"),
        `奥匈 — 享有公民权的民族 ${citizenships} 个（≥4 免疫）→ ` + (citizenships >= 4 ? "免疫" : "稳定 −1")),
    },
    {
      key: "ot",
      text: bi(locale,
        `Ottomans — industry ${industry} (4+ ignores this card) → ` + (industry >= 4 ? "ignores it" : "stability −1"),
        `奥斯曼 — 工业 ${industry}（≥4 免疫）→ ` + (industry >= 4 ? "免疫" : "稳定 −1")),
    },
  ];
};

/** A050: the roll decides; print the printed branches, never a chosen face. */
const reforms1860sEffect: EffectDescriber = (_G, _viewer, locale) => [
  {
    key: "1-2",
    text: bi(locale, "Roll 1–2: Russia loses 1 stability.", "掷骰 1–2：俄国稳定 −1。"),
  },
  {
    key: "3-4",
    text: bi(locale, "Roll 3–4: Russia gains 1 stability.", "掷骰 3–4：俄国稳定 +1。"),
  },
  {
    key: "5-6",
    text: bi(locale, "Roll 5–6: Russia gains 1 stability and a +1 card marker.", "掷骰 5–6：俄国稳定 +1，并获得 +1 抽牌标记。"),
  },
];

/** A094: the three printed spaces with a player control marker, and every marked power. */
const boxerRebellionEffect: EffectDescriber = (G, _viewer, locale) => {
  const boxerSpaces: SpaceId[] = ["shandong-peninsula", "shanghai", "guangzhou"];
  const placed = boxerSpaces.filter((id) => isPower(G.spaces[id]?.control));
  if (placed.length === 0) return null;
  const marked = new Set<Power>();
  for (const [spaceId, state] of Object.entries(G.spaces)) {
    if (SPACES[spaceId]?.minorHome !== "Qing China") continue;
    if (isPower(state.control)) marked.add(state.control);
  }
  const lines: SituationLine[] = placed.map((id) => ({
    key: `boxer-${id}`,
    text: `${spaceLabel(id, locale)} — ${bi(locale, "a reduced Boxer army appears", "出现 1 个减员义和团军团")}`,
  }));
  if (marked.size > 0) {
    lines.push({
      key: "markers",
      text: `${bi(locale, "−1 persistent card marker until all Boxers are destroyed", "−1 持久抽牌标记，直至所有义和团被消灭")}: ${
        [...marked].map((power) => bi(locale, POWER_DEFS[power].name, POWER_DEFS[power].nameZh)).join(", ")}`,
    });
  }
  return lines;
};

/**
 * A031: the chit goes to Afghanistan, one EF dies, and the marker holder pays for
 * it. The gate already guarantees a player holds a control or influence marker.
 */
const graveyardOfEmpiresEffect: EffectDescriber = (G, _viewer, locale) => {
  const lines: SituationLine[] = [{
    key: "chit",
    text: bi(locale,
      "Afghanistan — place the Graveyard of Empires chit (pacifying it needs 12+).",
      "阿富汗 — 放置帝国坟场标记（绥靖需掷 12+）。"),
  }];
  const ef = landUnitsIn(G, "afghanistan").find((unit) => unit.kind === "expeditionary");
  if (ef !== undefined) {
    lines.push({
      key: "ef",
      text: bi(locale,
        `Eliminate the ${controlLabel(ieStringsFor(locale), ef.owner, locale)} expeditionary force in Afghanistan.`,
        `消灭${controlLabel(ieStringsFor(locale), ef.owner, locale)}在阿富汗的远征军。`),
    });
  }
  // Control outranks bare influence, exactly as the handler reads it.
  const state = G.spaces.afghanistan;
  const holder = isPower(state.control) ? state.control : isPower(state.influence) ? state.influence : null;
  if (holder !== null) {
    const marker = state.control === holder
      ? bi(locale, "control marker", "控制标记")
      : bi(locale, "influence marker", "影响标记");
    lines.push({
      key: "holder",
      text: bi(locale,
        `${POWER_DEFS[holder].name} — −1 card marker, then its ${marker} is removed (keys are recomputed).`,
        `${POWER_DEFS[holder].nameZh} — −1 抽牌标记，随后移除其${marker}（重算关键区）。`),
    });
  }
  return lines;
};

/**
 * A033: the Indian Stability marker flips and the Sepoy takes India's keys and
 * its +1 card until the rebel is destroyed.
 */
const sepoyMutinyEffect: EffectDescriber = (G, _viewer, locale) => {
  const t = ieStringsFor(locale);
  const alreadyUnstable = G.powers.UK.indiaStable === false;
  const lines: SituationLine[] = [{
    key: "stability",
    text: alreadyUnstable
      ? bi(locale, "The Indian Stability marker is already unstable: it stays there.", "印度稳定标记已在不稳定面：保持不动。")
      : bi(locale, "The UK flips the Indian Stability marker to its unstable side.", "英国将印度稳定标记翻到不稳定面。"),
  }, {
    key: "rebel",
    text: hasLiveRebelArmy(G, "india")
      ? bi(locale,
        "India — the War of Independence marker is reset to 0 and another Sepoy rebel army is placed.",
        "印度 — 独立战争标记重置为 0，并再放置 1 个印度叛军军团。")
      : bi(locale, "India — a 0 War of Independence marker and 1 Sepoy rebel army are placed.", "印度 — 放置 0 独立战争标记与 1 个印度叛军军团。"),
  }];
  // 21.1: a rebel-held space cannot be controlled, so the Crown Jewel's two
  // colonial keys and the stable-India card stop counting.
  if (G.spaces.india.control === "UK" && !hasLiveRebelArmy(G, "india")) {
    const keys = 2 - Number(hasPacificationMarker(G, "india"));
    const parts: string[] = [];
    if (keys > 0) parts.push(`−${keys} ${t.colonialKeys}`);
    if (G.powers.UK.indiaStable !== false) parts.push(bi(locale, "−1 card while India is unstable", "稳定印度每回合 −1 抽牌"));
    if (parts.length > 0) {
      lines.push({
        key: "keys",
        text: bi(locale,
          `The UK loses, until the Sepoy is destroyed: ${parts.join(", ")}.`,
          `在叛军被消灭前英国失去：${parts.join("、")}。`),
      });
    }
  }
  return lines;
};

/**
 * A027: the recipient takes the card as its industrialization card and will
 * industrialize automatically. The target block already lists the two seats; this
 * says what each choice does to them, including the slot being replaced.
 */
const foreignInvestmentEffect: EffectDescriber = (G, _viewer, locale) => {
  return (["OT", "RU"] as const).map((power) => {
    const p = G.powers[power];
    const name = bi(locale, POWER_DEFS[power].name, POWER_DEFS[power].nameZh);
    if (p.eliminated === true) {
      return {
        key: power,
        text: bi(locale, `${name} — eliminated: nothing happens.`, `${name} — 已淘汰：无效果。`),
      };
    }
    // 12.13: one industrialisation slot; a parked card returns to its own zone. A
    // stale save could name a card this build no longer knows, so the lookup is a
    // map read rather than `cardById` (which throws).
    const previous = p.industryCard;
    const previousCard = previous === null ? undefined : CARD_BY_ID[previous];
    const replaces = previous === null
      ? ""
      : bi(locale,
        ` (its current ${cardDisplayNameById(previous, locale)} goes back to ${previousCard?.kind === "home" ? "its home slot" : "the discard"})`,
        `（现有工业化牌${cardDisplayNameById(previous, locale)}退回${previousCard?.kind === "home" ? "本土牌槽" : "弃牌堆"}）`);
    const industry = p.autoIndustry === true
      ? bi(locale, "it is already on the auto-industrialisation chit, so the end phase raises its industry by 1",
        "该势力已持有自动工业化标记，结束阶段工业必 +1")
      : bi(locale, "the end phase industrializes automatically for it",
        "结束阶段自动为其结算工业化");
    return {key: power, text: `${name} — ${industry}${replaces}.`};
  });
};

/**
 * A068: a printed choice whose two branches do different things, so the target
 * block (which only knows the Carry a Big Stick spaces) cannot show the trade half.
 */
const theUnitedStatesEffect: EffectDescriber = (G, _viewer, locale) => {
  if (G.persistent.acw === true || G.persistent.csaIndependent === true) return null;
  const lines: SituationLine[] = [{
    key: "trade",
    text: bi(locale,
      "American Trade — draw 1 card and gain a +1 card marker.",
      "美国贸易 — 抽 1 张牌并获得 +1 抽牌标记。"),
  }];
  for (const id of ["mexico", "japan"] as const) {
    const state = G.spaces[id];
    if (state === undefined) continue;
    const parts = [bi(locale, "the United States takes control", "美国取得控制")];
    const diplomacy = diplomacyHolders(state);
    if (diplomacy.length > 0) {
      const names = diplomacy.map((power) => bi(locale, POWER_DEFS[power].name, POWER_DEFS[power].nameZh)).join(bi(locale, ", ", "、"));
      parts.push(bi(locale, `diplomacy markers removed: ${names}`, `移除外交标记：${names}`));
    }
    // Only player units are displaced; a minor's own army stays (printed card).
    const displaced = unitsIn(G, id).filter((unit) => isPower(unit.owner));
    if (displaced.length > 0) {
      const owners = [...new Set(displaced.map((unit) => unit.owner as Power))]
        .map((power) => bi(locale, POWER_DEFS[power].name, POWER_DEFS[power].nameZh));
      parts.push(bi(locale,
        `${displaced.length} player ${displaced.length === 1 ? "unit is" : "units are"} displaced (${owners.join(", ")})`,
        `驱逐 ${displaced.length} 个玩家单位（${owners.join("、")}）`));
    }
    parts.push(bi(locale, "then take 3 CP of actions", "随后获得 3 CP 行动"));
    lines.push({
      key: `stick-${id}`,
      text: `${bi(locale, "Carry a Big Stick", "挥舞大棒")} — ${spaceLabel(id, locale)}: ${parts.join(bi(locale, "; ", "；"))}。`,
    });
  }
  return lines;
};

/**
 * The autoplay cards the inspector can describe. A card absent here gets no
 * "what it would do" block: a hand-written describer is the only honest source,
 * since the handler's own result may depend on a die or on hidden information.
 */
const EFFECT_DESCRIBERS: Readonly<Record<string, EffectDescriber>> = {
  "IE-A016": liberalReformsEffect,
  "IE-A027": foreignInvestmentEffect,
  "IE-A028": seaPowerEffect,
  "IE-A031": graveyardOfEmpiresEffect,
  "IE-A033": sepoyMutinyEffect,
  "IE-A035": sickManEffect,
  "IE-A050": reforms1860sEffect,
  "IE-A068": theUnitedStatesEffect,
  "IE-A094": boxerRebellionEffect,
};

/**
 * What one autoplay event would do to the board right now, or null when the card
 * is not described here (or its printed gate is shut, or it would do nothing).
 */
export const cardEffectPreview = (
  G: ImperialElegyState,
  card: CardDef,
  viewer: Power | null,
  locale: IELocale,
): CardSituation | null => {
  if (viewer === null || card.kind === "greatWar") return null;
  if (card.type === "response" || card.type === "combat" || card.type === "mandatoryResponse") return null;
  const describer = EFFECT_DESCRIBERS[card.id];
  if (describer === undefined) return null;
  if (!eventPlayability(G, viewer, card.id).ok) return null;
  const lines = describer(G, viewer, locale);
  if (lines === null || lines.length === 0) return {groups: [], noTarget: true};
  return {
    groups: [{key: "effect", label: null, decider: null, lines: lines.slice(0, MAX_LINES)}],
    noTarget: false,
  };
};

/** Decisions whose options are the board's spaces or the seats, in either host. */
const SITUATION_KINDS: ReadonlySet<string> = new Set([
  "eventTargetSpace",
  "eventTargetPower",
  // 16.2/16.3: the treaty's spaces and the realignment minors.
  "treatySpace",
  // Demobilization and knockout displacement name a destination space.
  "movementDestination",
  // 22.1/22.3: the Italian minor tables' spatial answers.
  "italyNavalBase",
  "italianPetition",
  "italianInternalWar",
  "italianNationalistWave",
  "italyOttomanWar",
  // 29.3: a neutral's free deployment and redeployment name spaces.
  "gwNeutralDeploy",
  "gwNeutralDestination",
]);

/** 22.3.1 result 7+: "Tunisia or Libya (Tripoli and Benghazi)" as spaces. */
const OTTOMAN_WAR_TERRITORY_SPACES: Record<string, readonly SpaceId[]> = {
  tunisia: ["tunisia"],
  libya: ["tripoli", "benghazi"],
};

/**
 * The spaces a decision's options name when they are not plain space ids: an
 * Italian minor (its home space), the Nationalist Wave's `first|second` key
 * pairs, and the Ottoman-war territory rows. Null when the kind is not one of these.
 */
const pendingSpaceIds = (pending: PendingDecision): SpaceId[] | null => {
  const ids: SpaceId[] = [];
  const add = (id: SpaceId | null | undefined): void => {
    if (id !== undefined && id !== null && SPACES[id] !== undefined && !ids.includes(id)) ids.push(id);
  };
  if (pending.kind === "italianNationalistWave" && pending.context?.stage === "keys") {
    for (const option of pending.options) {
      for (const part of option.id.split("|")) add(part as SpaceId);
    }
    return ids;
  }
  if (pending.kind === "italyOttomanWar") {
    for (const option of pending.options) {
      for (const space of OTTOMAN_WAR_TERRITORY_SPACES[option.id] ?? []) add(space);
    }
    return ids;
  }
  if (pending.kind === "italianPetition" || pending.kind === "italianInternalWar"
    || pending.kind === "italianNationalistWave") {
    // The option is the minor's printed name; its home space is where the board
    // can show the markers the event would move.
    for (const option of pending.options) add(MINOR_POWER_HOMES[option.id]);
    return ids;
  }
  return null;
};

/**
 * The same block for the decision the rules are waiting on: the options the
 * engine offered, each with its current situation. It reads the decision itself,
 * not a dry run — the candidate list is exactly what a click would resolve.
 * `null` for a decision that asks about something other than spaces or seats, and
 * for another seat's decision (its options are redacted, so nothing can be listed).
 */
export const pendingSituation = (
  G: ImperialElegyState,
  pending: PendingDecision | null | undefined,
  viewer: Power | null,
  locale: IELocale,
): CardSituation | null => {
  if (pending === null || pending === undefined || viewer === null) return null;
  if (pending.power !== viewer || !SITUATION_KINDS.has(pending.kind)) return null;
  const named = pendingSpaceIds(pending);
  const targets = named !== null && named.length > 0 ? {kind: "space" as const, ids: named} : optionTargets(pending.options);
  if (targets === null) return null;
  const group = groupFor(G, "pending", null, null, viewer, locale, targets);
  // A fixture whose `G.spaces` has no entry for the options (a hand-built state, a
  // stale id) would print an empty block; no block is the honest answer there.
  if (group.lines.length === 0) return null;
  return {groups: [group], noTarget: false};
};
