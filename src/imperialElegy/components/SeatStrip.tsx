/**
 * The hotseat seat strip: one 40px row replacing MUI Tabs. Each seat keeps a `role="tab"` so
 * the Playwright helpers (`getByRole("tab", {name: /P1/})`) work, and the derivation is pure
 * so the rules are testable without mounting. No game state: the caller passes `SeatStatus[]`.
 */
import React from "react";
import {POWERS, type Power} from "../types";
import {ieStringsFor, type IELocale} from "./i18n";
import {Icon} from "./Icon";
import {useRovingTabs} from "./useRovingTabs";
import {seatPowerName} from "./seatNames";

export type SeatState = "decide" | "pending" | "active" | "bot" | "eliminated" | "waiting";

export interface SeatStatus {
  power: Power;
  index: number; // 0-based
  state: SeatState;
  label: string; // localized state text
  /** True when this seat is the one currently shown to the person at the keyboard. */
  current: boolean;
}

/** Short bilingual state labels — the strip is only 40px tall. */
const LABELS: Record<SeatState, Record<IELocale, string>> = {
  decide: {en: "Your decision", zh_CN: "待你决策"},
  pending: {en: "Deciding", zh_CN: "决策中"},
  active: {en: "Acting", zh_CN: "行动中"},
  bot: {en: "Bot", zh_CN: "机器人"},
  eliminated: {en: "Eliminated", zh_CN: "已淘汰"},
  waiting: {en: "Waiting", zh_CN: "等待"},
};

/**
 * The dot is a redundant, colour-independent cue beside the label: ● acts/must decide, ○
 * passive; bot and eliminated use icons.
 */
const DOTS: Record<SeatState, string | null> = {
  decide: "●",
  pending: "○",
  active: "●",
  bot: null,
  eliminated: null,
  waiting: "○",
};

const stateDot = (state: SeatState) => {
  if (state === "bot") return <Icon name="bot" size={14} />;
  if (state === "eliminated") return <Icon name="close" size={14} />;
  return DOTS[state];
};

export const seatStateLabel = (state: SeatState, locale: IELocale): string => LABELS[state][locale];

/**
 * Derive one status per power, in rulebook seat order. Priority, highest first —
 * each shadows everything below it:
 *   1. eliminated            -> "eliminated" (never acts, even if a stale pending names it)
 *   2. pendingPower === power -> "decide" for the viewer, else "pending"
 *   3. botSeats.has(power)    -> "bot" (acts by itself; viewer cannot decide for it)
 *   4. power === activePower  -> "active"
 *   5. otherwise              -> "waiting"
 * `current` is independent: it marks the seat whose panel the keyboard user is looking at.
 */
export const deriveSeatStatuses = (input: {
  pendingPower: Power | null;
  activePower: Power;
  botSeats: ReadonlySet<Power>;
  eliminated: ReadonlySet<Power>;
  viewer: Power | null;
  locale: IELocale;
}): SeatStatus[] => {
  const {pendingPower, activePower, botSeats, eliminated, viewer, locale} = input;
  return POWERS.map((power, index) => {
    let state: SeatState;
    if (eliminated.has(power)) state = "eliminated";
    else if (pendingPower === power) state = viewer === power ? "decide" : "pending";
    else if (botSeats.has(power)) state = "bot";
    else if (power === activePower) state = "active";
    else state = "waiting";
    return {power, index, state, label: LABELS[state][locale], current: viewer === power};
  });
};

export interface SeatStripProps {
  seats: SeatStatus[];
  figures?: Record<Power, {vp: number; stability: number}>;
  acting?: Power;
  bots?: ReadonlySet<Power>;
  onSelect: (power: Power) => void;
  locale: IELocale;
  /** A047: print "Austrian Empire" until the Dual Monarchy is formed. */
  auFormed?: boolean;
  /**
   * The responsible seat of the current stage (`warOperationState.responsible`):
   * during a limited war's defense prep the defender must act even though the
   * attacker still holds the peacetime active marker. Same derivation as the turn
   * guide and the War page, so the strip marks who the table is waiting on.
   */
  responsible?: Power | null;
  /** A short note printed on the responsible tab (e.g. "defense setup"). */
  responsibleTask?: string | null;
}

/**
 * The strip itself. Its visible text ("P1 · GE Germany ● Your decision") is the accessible
 * name. Keyboard: one tab stop with a roving tabindex; Arrow/Home/End select as they move
 * (automatic activation), so `onSelect` follows focus.
 */
export const SeatStrip: React.FC<SeatStripProps> = ({seats, onSelect, locale, auFormed = false, figures, acting, bots, responsible = null, responsibleTask = null}) => {
  const t = ieStringsFor(locale);
  const seatKeys = seats.map((seat) => seat.power);
  // Fall back to the first seat so the strip always has exactly one tab stop.
  const currentKey = seats.find((seat) => seat.current)?.power ?? seats[0]?.power ?? "";
  const roving = useRovingTabs(seatKeys, currentKey, (key) => {
    const seat = seats.find((candidate) => candidate.power === key);
    if (seat) onSelect(seat.power);
  });
  return (
    <div
      className="ie-seat-strip"
      data-testid="ie-seat-strip"
      role="tablist"
      aria-label={locale === "en" ? "Seats" : "席位"}
    >
      {seats.map((seat) => (
        <button
          key={seat.power}
          type="button"
          role="tab"
          aria-selected={seat.current}
          data-testid={`ie-seat-status-${seat.power}`}
          data-state={seat.state}
          data-acting={seat.power === acting}
          data-responsible={responsible === seat.power ? "true" : undefined}
          style={{"--seat-color": `var(--ie-power-${seat.power.toLowerCase()})`} as React.CSSProperties}
          title={`P${seat.index + 1} · ${seatPowerName(t, seat.power, locale, auFormed)} — ${seat.label}${responsible === seat.power && responsibleTask !== null ? ` · ${responsibleTask}` : ""}`}
          className={`ie-seat-tab ie-seat-tab-${seat.state}${responsible === seat.power ? " ie-seat-tab-responsible" : ""}`}
          {...roving(seat.power)}
          onClick={() => onSelect(seat.power)}
        >
          <span className="ie-seat-code"><span className="ie-seat-index">P{seat.index + 1} · </span>{seat.power}</span>{" "}
          <span className="ie-seat-name">{seatPowerName(t, seat.power, locale, auFormed)}</span>{" "}
          <span className="ie-seat-dot" aria-hidden="true">{stateDot(seat.state)}</span>{" "}
          <span className="ie-seat-state">{seat.label}</span>
          {responsible === seat.power && responsibleTask !== null && (
            <span className="ie-seat-todo" data-testid={`ie-seat-todo-${seat.power}`}>{responsibleTask}</span>
          )}
          {seat.state !== "bot" && bots?.has(seat.power) && <Icon name="bot" size={16}/>}
          {figures && <span className="ie-seat-figures">VP {figures[seat.power].vp} · {locale === "en" ? "Stab." : "稳定"} {figures[seat.power].stability}</span>}
        </button>
      ))}
    </div>
  );
};
