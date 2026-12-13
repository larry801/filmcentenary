/**
 * Printed-style unit counter drawn as SVG for the map's token layer.
 *
 * Shape follows the printed counters (army square, Elite circle, EF small
 * square, ship hull, fort hexagon), filled with the owner's colour and banded
 * when reduced.  All positioning is SVG attributes in a 20 x 20 box scaled to
 * `size`, so no CSS lives inside the SVG and it stays sharp at any zoom.
 */
import type {JSX} from "react";
import type {PowerOrMinor, UnitKind} from "../types";
import {minorLabel} from "../engine/minorLabel";
import type {OttomanArmyFlavor} from "../engine/ottomanArmy";
import type {UkArmyVariant} from "../engine/ukArmy";
import {bi, EXTRA_NON_PLAYER_LABELS, ottomanArmyVariantLabel, ukArmyVariantLabel} from "./boardHelpers";
import {AU_NAMES} from "./seatNames";
import {minorCounterMark, tokenKindOf} from "./stackSummary";

export interface UnitTokenProps {
  kind: UnitKind;
  power: PowerOrMinor;
  reduced: boolean;
  /** Side length in board units. */
  size: number;
  locale: "en" | "zh_CN";
  /** The printed UK army family, when the counter is a UK standing army. */
  variant?: UkArmyVariant;
  /** The printed Ottoman army family, when the counter is an OT standing army. */
  ottoman?: OttomanArmyFlavor;
  testId?: string;
  /** True when a popover or label already names the counter; hides it from AT. */
  decorative?: boolean;
  /** A047: whether AU is the Dual Monarchy, for the counter's spoken name. */
  auFormed?: boolean;
}

/** The 20-unit design box every counter is drawn in. */
const BOX = 20;
const CENTRE = BOX / 2;

const kindLong = (locale: "en" | "zh_CN", kind: UnitKind): string => {
  switch (kind) {
    case "army": return bi(locale, "Army", "军团");
    case "minorArmy": return bi(locale, "Minor army", "小国军团");
    case "reserveArmy": return bi(locale, "Reserve army", "预备军");
    case "eliteCorps": return bi(locale, "Elite Corps", "精锐军");
    case "expeditionary": return bi(locale, "Expeditionary Force", "远征军");
    case "squadron": return bi(locale, "Squadron", "舰队");
    case "dreadnought": return bi(locale, "Dreadnought", "无畏舰");
    default: return bi(locale, "Unit", "单位");
  }
};

export const counterOwnerName = (locale: "en" | "zh_CN", power: PowerOrMinor, auFormed: boolean): string => {
  switch (power) {
    case "GE": return bi(locale, "Germany", "德国");
    case "UK": return bi(locale, "Britain", "英国");
    case "FR": return bi(locale, "France", "法国");
    case "AU": return (auFormed ? AU_NAMES.formed : AU_NAMES.empire)[locale === "en" ? "en" : "zh_CN"];
    case "RU": return bi(locale, "Russia", "俄国");
    case "OT": return bi(locale, "Ottoman Empire", "奥斯曼");
    case "Two Sicilies": return bi(locale, power, "两西西里");
    case "Sardinia-Piedmont": return bi(locale, power, "撒丁-皮埃蒙特");
    case "Papal States": return bi(locale, power, "教皇国");
    case "Poland": return bi(locale, power, "波兰");
  }
  if (power.startsWith("REBEL:")) return power.slice(6);
  const extra = EXTRA_NON_PLAYER_LABELS[power];
  if (extra) return bi(locale, extra.en, extra.zh);
  return locale === "en" ? power : minorLabel(power, locale);
};

/** Hexagon around the centre of the design box, flat side down. */
const HEX_POINTS = Array.from({length: 6}, (_, i) => {
  const angle = (Math.PI / 3) * i - Math.PI / 2;
  const r = 9;
  return `${(CENTRE + Math.cos(angle) * r).toFixed(2)},${(CENTRE + Math.sin(angle) * r).toFixed(2)}`;
}).join(" ");

/** The printed UK army marks.  A plain British army needs no mark. */
const UK_ARMY_MARK: Partial<Record<UkArmyVariant, string>> = {
  first: "1st",
  indian: "IND",
  cw: "CW",
};

/** A simple ship silhouette: the hull, plus a deck line and a funnel. */
const HULL_POINTS = "1,11 19,11 14.5,16 5.5,16";

/** A scrub band across the counter, drawn inside the shape. */
const ReductionBand = ({r}: {r: number}) => (
  <line className="ie-unit-token-reduced" x1={CENTRE - r * 0.9} y1={CENTRE + r * 0.9}
    x2={CENTRE + r * 0.9} y2={CENTRE - r * 0.9} strokeWidth={1.1} vectorEffect="non-scaling-stroke"/>
);

export const UnitToken = ({kind, power, reduced, size, locale, variant, ottoman, testId, decorative = false, auFormed = true}: UnitTokenProps): JSX.Element => {
  // Shape comes from `tokenKindOf` so map and token never disagree.
  const shape = tokenKindOf(kind);
  const minorMark = minorCounterMark(power);
  const pip = minorMark === null ? power.toLowerCase() : "neutral";
  const baseLabel = variant !== undefined
    ? ukArmyVariantLabel(locale, variant)
    : ottoman !== undefined
      ? ottomanArmyVariantLabel(locale, ottoman, kind === "reserveArmy")
      : kindLong(locale, kind);
  const label = `${counterOwnerName(locale, power, auFormed)} ${baseLabel}${reduced ? bi(locale, " · reduced", " · 受损") : ""}`;
  const common = {
    className: `ie-unit-token ie-unit-token-${shape} ie-power-pip-${pip}${reduced ? " is-reduced" : ""}`,
    width: size,
    height: size,
    viewBox: `0 0 ${BOX} ${BOX}`,
    "data-testid": testId,
    "data-power": power,
    "data-kind": kind,
    "data-reduced": reduced ? "true" : "false",
    ...(variant === undefined ? {} : {"data-variant": variant}),
    ...(ottoman === undefined ? {} : {"data-ottoman": ottoman}),
    role: "img",
    "aria-label": label,
  } as const;
  // A counter the popover already names goes `aria-hidden`, so a stack is
  // announced once, not once per counter.
  const {role: _role, "aria-label": _label, ...frame} = common;
  void _role;
  void _label;
  const a11y = decorative ? {"aria-hidden": true as const} : {role: common.role, "aria-label": label};

  return (
    <svg {...frame} {...a11y} focusable="false">
      {shape === "army" && (
        <rect x={1} y={1} width={BOX - 2} height={BOX - 2} rx={1.5}/>
      )}
      {shape === "elite" && <circle cx={CENTRE} cy={CENTRE} r={9}/>}
      {shape === "ef" && <rect x={4} y={4} width={BOX - 8} height={BOX - 8} rx={1}/>}
      {shape === "fort" && <polygon points={HEX_POINTS}/>}
      {shape === "ship" && (
        <>
          <polygon points={minorMark ? "1,10 19,10 16,18 4,18" : HULL_POINTS}/>
          <rect className="ie-unit-token-deck" x={8} y={5} width={4} height={5}/>
          <line className="ie-unit-token-deck" x1={3} y1={11} x2={17} y2={11} strokeWidth={0.8}
            vectorEffect="non-scaling-stroke"/>
        </>
      )}
      {kind === "reserveArmy" && (
        <text className="ie-unit-token-mark" x={CENTRE} y={CENTRE + 3.4} textAnchor="middle" fontSize={11}
          fontWeight={700}>R</text>
      )}
      {shape === "army" && variant !== undefined && UK_ARMY_MARK[variant] !== undefined && (
        <text className="ie-unit-token-mark" x={CENTRE} y={CENTRE + 1.9} textAnchor="middle"
          fontSize={variant === "cw" ? 6.2 : 5.1} fontWeight={700}>
          {UK_ARMY_MARK[variant]}
        </text>
      )}
      {shape === "army" && ottoman === "arab" && (
        <text className="ie-unit-token-mark" x={CENTRE} y={CENTRE + 1.9} textAnchor="middle"
          fontSize={5.4} fontWeight={700}>AR</text>
      )}
      {reduced && <ReductionBand r={shape === "ef" ? 5 : shape === "ship" ? 6 : 8.4}/>}
      {minorMark && kind !== "reserveArmy" && (
        <text className="ie-unit-token-mark" x={CENTRE} y={shape === "ship" ? 16 : CENTRE + 2}
          textAnchor="middle" fontSize={shape === "ship" || shape === "ef" ? 4.5 : 6.5} fontWeight={700}>
          {minorMark}
        </text>
      )}
    </svg>
  );
};
