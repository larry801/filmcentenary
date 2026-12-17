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
import {allied, atWar, effectiveKeyType, isPower} from "../engine/rules";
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
