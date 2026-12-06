import type React from "react";

/**
 * A deliberately tiny subset of MUI's `sx` for the VQ primitives.
 *
 * The board was written against `sx={{...}}`; rather than rewrite several
 * hundred style objects while replacing the component library, the primitives
 * accept the same `sx` and translate the handful of keys the board actually
 * uses into inline styles.  Values in spacing units are multiplied by 8 px;
 * palette names are mapped to the token custom properties.  Anything outside
 * the subset is ignored, which is exactly the old behaviour for the properties
 * the board never used.
 */

const SPACING = 8;

const PALETTE: Record<string, string> = {
    "text.primary": "var(--vq-ink)",
    "text.secondary": "var(--vq-ink-muted)",
    "text.disabled": "var(--vq-ink-muted)",
    "primary.main": "var(--vq-accent)",
    "secondary.main": "var(--vq-ok)",
    "success.main": "var(--vq-ok)",
    "error.main": "var(--vq-danger)",
    "warning.main": "var(--vq-owed)",
    "divider": "var(--vq-rule)",
    "background.paper": "var(--vq-paper)",
    "background.default": "var(--vq-paper-2)",
};

const space = (value: unknown): string | undefined => {
    if (typeof value === "number") return `${value * SPACING}px`;
    if (typeof value === "string") return value;
    return undefined;
};

const color = (value: unknown): string | undefined =>
    typeof value === "string" ? PALETTE[value] ?? value : undefined;

/** Resolve a palette name (`text.secondary`, `error.main`, …) to a token value. */
export const paletteColor = (value?: string): string | undefined => (value === undefined ? undefined : color(value));

type Sx = Record<string, unknown>;

/** Properties copied through unchanged (camelCase → CSS). */
const DIRECT = new Set([
    "flexWrap", "display", "alignItems", "justifyContent", "textAlign", "minWidth", "maxWidth",
    "width", "height", "gap", "flex", "flexDirection", "overflow", "overflowWrap",
    "borderCollapse", "textTransform", "whiteSpace", "position", "top", "right", "bottom", "left",
    "verticalAlign", "fontWeight", "fontSize", "lineHeight", "letterSpacing",
]);

const SPACED = new Set(["m", "mt", "mb", "ml", "mr", "mx", "my", "p", "pt", "pb", "pl", "pr", "px", "py"]);

const SIDE: Record<string, string> = {
    t: "Top", b: "Bottom", l: "Left", r: "Right",
};

const BORDER_WIDTH: Record<number, string> = {1: "1px solid", 2: "2px solid"};

/** Translate an `sx` object into a React style object. */
export const sxToStyle = (sx?: Sx): React.CSSProperties | undefined => {
    if (sx === undefined) return undefined;
    const style: Record<string, string | number> = {};
    for (const [key, raw] of Object.entries(sx)) {
        if (raw === undefined || raw === null) continue;
        if (key.startsWith("...")) continue;
        if (SPACED.has(key)) {
            if (key === "m" || key === "p") {
                const prop = key === "m" ? "margin" : "padding";
                const value = space(raw);
                if (value !== undefined) style[prop] = value;
            } else {
                const prop = (key[0] === "m" ? "margin" : "padding") + SIDE[key[1]];
                const value = space(raw);
                if (value !== undefined) style[prop] = value;
            }
            continue;
        }
        if (key === "border") {
            const width = typeof raw === "number" ? BORDER_WIDTH[raw] ?? `${raw}px solid` : String(raw);
            style.border = width.includes("solid") ? width : `${width} solid var(--vq-rule)`;
            continue;
        }
        if (key === "borderTop" || key === "borderBottom" || key === "borderLeft" || key === "borderRight") {
            const width = typeof raw === "number" ? BORDER_WIDTH[raw] ?? `${raw}px solid` : String(raw);
            style[key] = width.includes("solid") ? `${width} var(--vq-rule)` : `${width} solid var(--vq-rule)`;
            continue;
        }
        if (key === "borderColor") {const value = color(raw); if (value !== undefined) style.borderColor = value; continue;}
        if (key === "borderRadius") {
            style.borderRadius = typeof raw === "number" ? `${raw * 4}px` : String(raw);
            continue;
        }
        if (key === "bgcolor") {const value = color(raw); if (value !== undefined) style.background = value; continue;}
        if (key === "color") {const value = color(raw); if (value !== undefined) style.color = value; continue;}
        if (DIRECT.has(key)) {
            style[key] = typeof raw === "number" && key === "gap" ? `${raw * SPACING}px` : raw as string;
            continue;
        }
        // Unknown keys are dropped: the board never relied on them.
    }
    return style as React.CSSProperties;
};
