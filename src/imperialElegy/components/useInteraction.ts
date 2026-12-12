import {useReducer} from "react";
import type {Dispatch} from "react";
import {SpaceId} from "../types";

/** The action a targeting interaction will eventually submit. */
export type TargetIntent =
  | "redeploy"
  | "landBattle"
  | "navalBattle"
  | "amphibious"
  | "navalTransport"
  | "navalIntercept"
  | "gwMarch"
  | "gwRail";

/**
 * The board's whole map-click state. `targeting` is the only state that submits a
 * move on the next click; the source space is kept so a cancel can restore it.
 */
export type Interaction =
  | {kind: "idle"}
  | {kind: "space"; space: SpaceId}
  /**
   * A unit selection: `unit` is primary (rings, panels), `extra` the other units of
   * the same space, so a whole stack moves with one click (12.15 "move all their
   * land units", 16.1 "all naval units ... may move with one Naval Move action");
   * a single-unit selection leaves `extra` empty.
   */
  | {kind: "unit"; space: SpaceId; unit: string; extra?: string[]}
  | {
      kind: "targeting";
      intent: TargetIntent;
      from: SpaceId;
      sources: string[];
      targets: SpaceId[];
      /**
       * Soft targeting (entered from a unit selection): a miss cancels it and selects
       * the clicked space, so the map never feels stuck. Armed targeting ignores misses.
       */
      soft?: boolean;
      /** Which intent each target would submit; two or more opens a chooser. */
      byTarget?: Record<SpaceId, TargetIntent[]>;
      /** The destination whose intents are being chosen between. */
      choosing?: SpaceId;
      dragging?: boolean;
    };

export type InteractionAction =
  | {type: "selectSpace"; space: SpaceId}
  | {type: "selectUnit"; space: SpaceId; unit: string; extra?: string[]}
  /** Add or remove one unit from the current space's selection. */
  | {type: "toggleUnit"; space: SpaceId; unit: string}
  | {
      type: "beginTargeting";
      intent: TargetIntent;
      from: SpaceId;
      sources?: string[];
      dragging?: boolean;
      targets: SpaceId[];
      soft?: boolean;
      byTarget?: Record<SpaceId, TargetIntent[]>;
    }
  | {type: "choose"; space: SpaceId}
  | {type: "cancel"}
  | {type: "commit"; space: SpaceId}
  | {type: "reset"};

export type TargetingInteraction = Extract<Interaction, {kind: "targeting"}>;

export const needsIntentChoice = (intents: readonly TargetIntent[], confirm: boolean): boolean =>
  intents.length > 1 || (confirm && intents.some(intent => intent === "landBattle" || intent === "navalBattle"));

export const initialInteraction: Interaction = {kind: "idle"};

/**
 * Pure transition function for the map interaction state: the four `useState`s it
 * replaces could disagree (stale `selected` plus live `battleFrom`), and a stray
 * click while targeting must never submit an action.
 */
export const interactionReducer = (
  state: Interaction,
  action: InteractionAction,
): Interaction => {
  switch (action.type) {
    case "selectSpace":
      // A click that lands while an action is targeting is a miss, not a submission and not an exit: ignore it entirely.
      if (state.kind === "targeting") return state;
      return {kind: "space", space: action.space};
    case "selectUnit":
      return {
        kind: "unit", space: action.space, unit: action.unit,
        ...(action.extra !== undefined && action.extra.length > 0 ? {extra: [...action.extra]} : {}),
      };
    case "toggleUnit": {
      // Ctrl/Cmd-click: add the unit to the selection or drop it. A toggle in another
      // space starts a new selection there (a stack is always within one space —
      // 12.15 and 16.1 both move units that start together). While targeting the
      // selection is read from `sources`, since soft mode enters targeting on select.
      const current = state.kind === "unit" && state.space === action.space
        ? [state.unit, ...(state.extra ?? [])]
        : state.kind === "targeting" && state.from === action.space
          ? [...state.sources]
          : [];
      if (!current.includes(action.unit)) {
        const next = [...current, action.unit];
        return {kind: "unit", space: action.space, unit: next[0], ...(next.length > 1 ? {extra: next.slice(1)} : {})};
      }
      const next = current.filter((id) => id !== action.unit);
      if (next.length === 0) return {kind: "space", space: action.space};
      return {kind: "unit", space: action.space, unit: next[0], ...(next.length > 1 ? {extra: next.slice(1)} : {})};
    }
    case "beginTargeting":
      return {
        kind: "targeting",
        intent: action.intent,
        from: action.from,
        sources: action.sources ? [...action.sources] : [],
        targets: [...action.targets],
        ...(action.soft === true ? {soft: true} : {}),
        ...(action.dragging ? {dragging: true} : {}),
        ...(action.byTarget !== undefined ? {byTarget: {...action.byTarget}} : {}),
      };
    case "choose":
      // Asking which intent to use costs nothing and keeps the rings up.
      return state.kind === "targeting" && state.targets.includes(action.space)
        ? {...state, choosing: action.space, ...(state.dragging ? {dragging: false} : {})}
        : state;
    case "cancel":
      return state.kind === "targeting" ? {kind: "space", space: state.from} : {kind: "idle"};
    case "commit":
      // Only a targeting interaction can consume a click; outside it the
      // action is a no-op so a delayed click cannot create phantom movement.
      return state.kind === "targeting" ? {kind: "space", space: action.space} : state;
    case "reset":
      return {kind: "idle"};
  }
};

export const isTargeting = (state: Interaction): state is TargetingInteraction =>
  state.kind === "targeting";

/**
 * Every unit of a selection, primary first: the board, the space panel and the move
 * submission share it so a multi-unit selection is never half-applied. Targeting
 * carries the units in `sources` (soft mode enters targeting on select), so a
 * reader accepting only `kind: "unit"` would lose the selection one render later.
 */
export const selectedUnitIds = (state: Interaction): string[] =>
  state.kind === "unit" ? [state.unit, ...(state.extra ?? [])]
    : state.kind === "targeting" ? [...state.sources]
      : [];

/** How many intents a target offers (1 = click submits, 2+ = a chooser). */
export const intentsAt = (state: TargetingInteraction, space: SpaceId): TargetIntent[] =>
  state.byTarget?.[space] ?? [state.intent];

/**
 * The intent a click on `space` submits now, or null when a chooser must open
 * first — the one place that decides "one intent spends CP, several ask first".
 */
export const submitNow = (state: TargetingInteraction, space: SpaceId): TargetIntent | null => {
  if (!state.targets.includes(space)) return null;
  if (state.choosing !== undefined) {
    // The chooser is open for this destination: its first-order intent applies.
    return state.intent;
  }
  const intents = intentsAt(state, space);
  return intents.length === 1 ? intents[0] : null;
};

const PROMPTS: Record<TargetIntent, {en: string; zh_CN: string}> = {
  redeploy: {en: "Redeploy", zh_CN: "重新部署"},
  landBattle: {en: "Land battle: choose an adjacent target", zh_CN: "陆战：选择相邻目标"},
  navalBattle: {en: "Naval battle", zh_CN: "海战"},
  amphibious: {en: "Amphibious assault", zh_CN: "两栖突击"},
  navalTransport: {en: "Naval transport", zh_CN: "海上运输"},
  navalIntercept: {en: "Naval interception", zh_CN: "海上拦截"},
  gwMarch: {en: "Great War march", zh_CN: "大战行军"},
  gwRail: {en: "Great War rail", zh_CN: "大战铁路"},
};

/** Label for the map mode pill while the given action is targeting. */
export const interactionPrompt = (intent: TargetIntent, locale: "en" | "zh_CN"): string =>
  PROMPTS[intent][locale];

/** Board hook. Deliberately trivial so the reducer is testable without a DOM. */
export const useInteraction = (): {
  interaction: Interaction;
  dispatch: Dispatch<InteractionAction>;
} => {
  const [interaction, dispatch] = useReducer(interactionReducer, initialInteraction);
  return {interaction, dispatch};
};
