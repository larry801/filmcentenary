/**
 * The space card: what a space on the map actually is.
 *
 * Reported as "地块tooltip 内容太少 只显示有几个单位": the table's hover named
 * the space and counted its counters, and the sheet showed nothing at all until
 * a stack overflowed.  This card is the one place both presentations answer the
 * questions a player asks of a space before clicking it:
 *
 *   who controls it       control, wartime occupation, key type, allies/influence
 *   what defends it       fort, pacification, rebellion, trench line, flashpoint
 *   how it connects       ports, adjacent spaces
 *   can an army stay here the seat's own supply (5.6)
 *   what stands on it     every counter group by power, kind and step state
 *
 * It keeps the name `StackPopover` and the `entries` prop because the map's
 * `+N` marker and the table both open it that way; given `G` and `space` it
 * renders the full card, and without them it falls back to the stack list it
 * always printed.
 *
 * It is a non-modal `role="dialog"`: Escape or the close button dismisses it.
 * The parent owns the open state, so nothing renders while `open` is false.
 * A card opened by *hover* must not take focus — the pointer crossing the board
 * would otherwise steal focus from whatever the player was typing in — so focus
 * moves onto the close button only when `focusOnOpen` says a press opened it.
 */
import React from "react";
import type {ImperialElegyState, Power, PowerOrMinor, SpaceId, UnitKind} from "../types";
import {SPACES, neighboursOf, spaceLabel} from "../constant/spaces";
import {effectiveKeyType, hasLoc} from "../engine/rules";
import {AU_NAMES} from "./seatNames";
import {bi, controlLabel, ottomanArmyVariantLabel, ukArmyVariantLabel} from "./boardHelpers";
import {spaceFlashpointNames} from "./flashpointHints";
import type {ieT} from "./i18n";
import {spaceFacts, type SpaceFacts} from "./spaceFacts";
import type {StackEntry} from "./stackSummary";

export interface StackPopoverProps {
  /** The major-power stack groups; the fallback list, and the card's own map tokens. */
  entries: StackEntry[];
  locale: "en" | "zh_CN";
  open: boolean;
  onClose: () => void;
  testId?: string;
  /** A047: whether AU is the Dual Monarchy at this point of the match. */
  auFormed?: boolean;
  /** The whole state; with `space` this switches the card to the full form. */
  G?: ImperialElegyState;
  /** The space to describe. */
  space?: SpaceId | null;
  /** The seat reading the card: adds its supply line and marks its own counters. */
  viewer?: Power | null;
  /** What a click would do here, when the map is pointing at a legal target. */
  heading?: string | null;
  /** The board's own one-line hint ("click to select", …). */
  mapHint?: string | null;
  /** Whether a right-click or long-press opens the actions card here. */
  canAct?: boolean;
  /** Move focus to the close button: true for a pressed card, false for a hover. */
  focusOnOpen?: boolean;
}

/** Counter name, in the order the card lists them. */
const kindName = (locale: "en" | "zh_CN", kind: UnitKind): string => {
  switch (kind) {
    case "army": return bi(locale, "Army", "军团");
    case "reserveArmy": return bi(locale, "Reserve army", "预备军");
    case "eliteCorps": return bi(locale, "Elite Corps", "精锐军");
    case "expeditionary": return bi(locale, "Expeditionary force", "远征军");
    case "squadron": return bi(locale, "Squadron", "舰队");
    case "dreadnought": return bi(locale, "Dreadnought", "无畏舰");
    default: return bi(locale, "Unit", "单位");
  }
};

const powerName = (locale: "en" | "zh_CN", power: PowerOrMinor, auFormed: boolean): string => {
  switch (power) {
    case "GE": return bi(locale, "Germany", "德国");
    case "UK": return bi(locale, "Britain", "英国");
    case "FR": return bi(locale, "France", "法国");
    case "AU": return (auFormed ? AU_NAMES.formed : AU_NAMES.empire)[locale === "en" ? "en" : "zh_CN"];
    case "RU": return bi(locale, "Russia", "俄国");
    case "OT": return bi(locale, "Ottoman Empire", "奥斯曼");
    case "US": return bi(locale, "United States", "美国");
    case "IT": return bi(locale, "Italy", "意大利");
    // A rebel's owner is "REBEL:<name>"; the name itself is the readable half.
    default: return String(power).replace(/^REBEL:/, "");
  }
};

/** The printed kinds of space, as the card names them. */
const spaceTypeName = (locale: "en" | "zh_CN", type: string): string => {
  switch (type) {
    case "capital": return bi(locale, "Capital", "首都");
    case "subcapital": return bi(locale, "Sub-capital", "次都");
    case "key": return bi(locale, "Key", "关键区");
    case "home": return bi(locale, "Home space", "本土");
    case "navalBase": return bi(locale, "Naval base", "海军基地");
    case "navalBox": return bi(locale, "Naval box", "海域");
    case "territory": return bi(locale, "Territory", "属地");
    default: return type;
  }
};

/** The trench marker's posture (28.x), or null. */
const trenchName = (
  locale: "en" | "zh_CN",
  trench: {status: "attacker" | "deadlock" | "defender"} | null | undefined,
  line: boolean | undefined,
): string | null => {
  if (trench) {
    switch (trench.status) {
      case "attacker": return bi(locale, "Trenches (attacker)", "战壕（进攻方）");
      case "deadlock": return bi(locale, "Trenches (deadlock)", "战壕（僵持）");
      case "defender": return bi(locale, "Trenches (defender)", "战壕（防守方）");
    }
  }
  return line ? bi(locale, "Trench line", "战壕线") : null;
};

/** One `label: value` line; omitted entirely when there is nothing to say. */
const FactRow = ({k, children, testId}: {k: string; children: React.ReactNode; testId?: string}) => (
  <div className="ie-space-tooltip-row" data-testid={testId}>
    <span className="ie-space-tooltip-k">{k}</span>
    <span className="ie-space-tooltip-v">{children}</span>
  </div>
);

/** The unit groups, one row each, with the pip the map already uses. */
const UnitRows = ({
  groups, locale, auFormed, testId,
}: {groups: SpaceFacts["groups"]; locale: "en" | "zh_CN"; auFormed: boolean; testId?: string}) => (
  <ul className="ie-stack-popover-list">
    {groups.map((entry) => (
      <li key={`${entry.power}-${entry.kind}-${entry.reduced ? "r" : "f"}-${entry.variant ?? ""}-${entry.ottoman ?? ""}`}
        className="ie-stack-popover-row"
        data-testid={testId === undefined
          ? undefined
          : `${testId}-${entry.power}-${entry.kind}${entry.variant === undefined ? "" : `-${entry.variant}`}${entry.ottoman === undefined ? "" : `-${entry.ottoman}`}`}>
        <i className={`ie-stack-popover-pip ie-power-pip-${String(entry.power).toLowerCase()}`} aria-hidden="true"/>
        <span className="ie-stack-popover-kind">
          {entry.variant !== undefined
            ? ukArmyVariantLabel(locale, entry.variant)
            : entry.ottoman !== undefined
              ? ottomanArmyVariantLabel(locale, entry.ottoman, entry.kind === "reserveArmy")
              : kindName(locale, entry.kind)}
        </span>
        <span className="ie-stack-popover-power">{powerName(locale, entry.power, auFormed)}</span>
        <span className="ie-stack-popover-count">×{entry.count}</span>
        {entry.reduced && (
          <span className="ie-stack-popover-reduced">{bi(locale, "reduced", "受损")}</span>
        )}
      </li>
    ))}
  </ul>
);

/**
 * The card's static labels, in the reader's language.
 *
 * They are the words the Orders drawer's space page uses, but taken from
 * `bi(locale)` rather than `ieT()`: `ieT()` follows the *document* locale,
 * which in a hotseat is not necessarily the locale this card is drawn in, and
 * an English card came out half Chinese.
 */
const cardLabels = (locale: "en" | "zh_CN") => ({
  /**
   * The shape `controlLabel` takes.  Only `seats` is read (`powerOrMinorLabel`
   * asks it nothing else), and it is filled from the card's own locale rather
   * than the document's.
   */
  seats: {
    GE: bi(locale, "Germany", "德国"),
    UK: bi(locale, "Britain", "英国"),
    FR: bi(locale, "France", "法国"),
    AU: bi(locale, "Austria-Hungary", "奥匈帝国"),
    RU: bi(locale, "Russia", "俄国"),
    OT: bi(locale, "Ottoman Empire", "奥斯曼帝国"),
  },
  control: bi(locale, "Control", "控制"),
  influence: bi(locale, "Influence", "影响力"),
  diplomacy: bi(locale, "Diplomacy", "外交"),
  ally: bi(locale, "Ally", "盟友"),
  fort: bi(locale, "Fort", "要塞"),
  pacification: bi(locale, "Pacification", "绥靖"),
  rebellion: bi(locale, "Rebellion", "叛乱"),
  ports: bi(locale, "Ports", "港口"),
  connections: bi(locale, "Connects to", "连接"),
  supply: bi(locale, "Supply", "补给"),
  inSupply: bi(locale, "In supply", "补给充足"),
  outOfSupply: bi(locale, "Out of supply", "补给中断"),
  units: bi(locale, "Units", "单位"),
  keyTypeColonial: bi(locale, "Colonial key", "殖民地关键区"),
  keyTypeTerritorial: bi(locale, "Territorial key", "领土关键区"),
});

/**
 * The full space card.  Every line is derived from `G` and the printed space
 * definition; nothing here knows a rule the engine does not already answer
 * (`effectiveKeyType` for the key's class, `hasLoc` for the supply line).
 */
const SpaceCardBody = ({
  G, space, locale, auFormed, viewer, testId,
}: {
  G: ImperialElegyState;
  space: SpaceId;
  locale: "en" | "zh_CN";
  auFormed: boolean;
  viewer: Power | null;
  testId?: string;
}) => {
  const def = SPACES[space];
  const state = G.spaces[space];
  if (!def || !state) {
    return <p className="ie-space-tooltip-empty">{bi(locale, "No game state for this space.", "该地块没有战场信息。")}</p>;
  }

  const labels = cardLabels(locale);
  // `controlLabel`/`powerOrMinorLabel` read only `seats`; the cast says so
  // without pulling the document-locale dictionary into the card.
  const t = labels as unknown as ReturnType<typeof ieT>;
  const facts = spaceFacts(G, space);
  const keyType = effectiveKeyType(G, space);
  const flashpoints = spaceFlashpointNames(space, locale);
  const ports = (def.ports ?? []).map((id) => spaceLabel(id as SpaceId, locale));
  // Adjacency is printed information: a player choosing a move wants the
  // neighbours without tracing the sea routes by eye.  A frontier can have a
  // dozen entries, so the list is capped and the rest is counted.
  const NEIGHBOURS_SHOWN = 6;
  const neighbours = neighboursOf(space).map((id) => spaceLabel(id, locale));
  const trench = trenchName(locale, state.trench ?? null, state.trenchLine);
  const fort = state.fort ? `${state.fort.level} · ${controlLabel(t, state.fort.power, locale)}` : null;
  const pacification = state.pacificationMarker === true || (state.pacification ?? 0) > 0
    ? String(state.pacification ?? 0)
    : null;
  // A rebellion names the minor in revolt and the marker's step, as the Orders
  // drawer's space page does — but with its printed name, not the raw id.
  const rebellion = state.rebellion
    ? `${controlLabel(t, state.rebellion.minor, locale)} (${state.rebellion.step})`
    : null;
  // A spectator gets no supply line: 5.6 is a question about a seat's army.
  const supply = viewer === null ? null : hasLoc(G, viewer, space);

  return (
    <>
      <div className="ie-space-tooltip-head">
        <span className="ie-space-tooltip-name">{spaceLabel(space, locale)}</span>
        <span className="ie-space-tooltip-type" data-testid={testId === undefined ? undefined : `${testId}-type`}>
          {spaceTypeName(locale, def.type)}
          {keyType !== undefined && ` · ${keyType === "colonial" ? labels.keyTypeColonial : labels.keyTypeTerritorial}`}
        </span>
      </div>

      <FactRow k={labels.control} testId={testId === undefined ? undefined : `${testId}-control`}>
        {controlLabel(t, state.control, locale)}
        {state.occupiedBy ? bi(locale, ` · occupied by ${controlLabel(t, state.occupiedBy, locale)}`,
          ` · 被 ${controlLabel(t, state.occupiedBy, locale)} 占领`) : null}
      </FactRow>
      {state.ally || state.influence || state.diplomacy ? (
        <FactRow k={bi(locale, "Diplomacy", "外交")}>
          {[
            state.influence ? `${labels.influence}: ${controlLabel(t, state.influence, locale)}` : null,
            state.diplomacy ? `${labels.diplomacy}: ${controlLabel(t, state.diplomacy, locale)}` : null,
            state.ally ? `${labels.ally}: ${controlLabel(t, state.ally, locale)}` : null,
          ].filter((part): part is string => part !== null).join(" · ")}
        </FactRow>
      ) : null}

      {fort !== null && <FactRow k={labels.fort} testId={testId === undefined ? undefined : `${testId}-fort`}>{fort}</FactRow>}
      {pacification !== null && <FactRow k={labels.pacification}>{pacification}</FactRow>}
      {rebellion !== null && <FactRow k={labels.rebellion}>{rebellion}</FactRow>}
      {trench !== null && <FactRow k={bi(locale, "Terrain", "地形")} testId={testId === undefined ? undefined : `${testId}-trench`}>{trench}</FactRow>}
      {flashpoints.length > 0 && <FactRow k={bi(locale, "Flashpoint", "热点")} testId={testId === undefined ? undefined : `${testId}-flashpoint`}>{flashpoints.join(" · ")}</FactRow>}
      {ports.length > 0 && <FactRow k={labels.ports} testId={testId === undefined ? undefined : `${testId}-ports`}>{ports.join(", ")}</FactRow>}
      {neighbours.length > 0 && (
        <FactRow k={neighbours.length > NEIGHBOURS_SHOWN ? bi(locale, `Connects to (${neighbours.length})`, `连接（${neighbours.length}）`) : labels.connections}
          testId={testId === undefined ? undefined : `${testId}-connections`}>
          {neighbours.length > NEIGHBOURS_SHOWN
            ? `${neighbours.slice(0, NEIGHBOURS_SHOWN).join(", ")} ${bi(locale, `+${neighbours.length - NEIGHBOURS_SHOWN} more`, `另 ${neighbours.length - NEIGHBOURS_SHOWN} 处`)}`
            : neighbours.join(", ")}
        </FactRow>
      )}
      {supply !== null && (
        <FactRow k={labels.supply} testId={testId === undefined ? undefined : `${testId}-supply`}>
          {supply ? labels.inSupply : labels.outOfSupply}
        </FactRow>
      )}

      <div className="ie-space-tooltip-units" data-testid={testId === undefined ? undefined : `${testId}-units`}>
        <span className="ie-space-tooltip-k">{labels.units}</span>
        <span className="ie-space-tooltip-v" data-testid={testId === undefined ? undefined : `${testId}-total`} data-count={facts.total}>
          {facts.total === 0 ? "—" : facts.total}
        </span>
      </div>
      {facts.groups.length > 0 && (
        <UnitRows groups={facts.groups} locale={locale} auFormed={auFormed}
          testId={testId === undefined ? undefined : `${testId}-row`}/>
      )}
    </>
  );
};

export const StackPopover = ({
  entries, locale, open, onClose, testId, auFormed = true,
  G, space = null, viewer = null, heading = null, mapHint = null, canAct = false, focusOnOpen = true,
}: StackPopoverProps): React.JSX.Element | null => {
  const closeRef = React.useRef<HTMLButtonElement | null>(null);
  const latestClose = React.useRef(onClose);
  latestClose.current = onClose;

  // Escape closes from anywhere, including when focus stayed on the map.
  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      latestClose.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  // Move focus onto the close button so Escape and Tab stay inside a card the
  // player opened by pressing something.  A hover-opened card stays unfocused.
  React.useEffect(() => {
    if (open && focusOnOpen) closeRef.current?.focus({preventScroll: true});
  }, [open, focusOnOpen]);

  if (!open) return null;

  const full = G !== undefined && space !== null && space !== undefined && SPACES[space] !== undefined;
  const total = entries.reduce((sum, entry) => sum + entry.count, 0);
  const title = full ? spaceLabel(space as SpaceId, locale) : bi(locale, "Unit stack", "单位堆叠");
  const unitStatus = full
    ? null
    : total === 0
      ? bi(locale, "No units", "无单位")
      : bi(locale, `${total} unit${total === 1 ? "" : "s"}`, `${total} 个单位`);

  return (
    <div className="ie-stack-popover" role="dialog" aria-label={title}
      aria-modal={false} data-testid={testId ?? "ie-space-tooltip"}
      data-kind={full ? "space" : "stack"}>
      <div className="ie-stack-popover-head">
        {heading !== null && heading !== undefined && (
          <span className="ie-stack-popover-heading" data-testid="ie-space-tooltip-heading">{heading}</span>
        )}
        {!full && <span className="ie-stack-popover-title">{title}</span>}
        {unitStatus !== null && <span className="ie-stack-popover-total">{unitStatus}</span>}
        <button ref={closeRef} type="button" className="ie-stack-popover-close"
          aria-label={bi(locale, "Close", "关闭")} title={bi(locale, "Close", "关闭")}
          onClick={onClose}>×</button>
      </div>

      {full ? (
        <SpaceCardBody G={G as ImperialElegyState} space={space as SpaceId} locale={locale}
          auFormed={auFormed} viewer={viewer} testId={testId}/>
      ) : entries.length > 0 && <UnitRows groups={
        entries.map((entry) => ({
          power: entry.power,
          kind: entry.kind,
          count: entry.count,
          reduced: entry.reduced,
          ...(entry.variant === undefined ? {} : {variant: entry.variant}),
          ...(entry.ottoman === undefined ? {} : {ottoman: entry.ottoman}),
        }))
      } locale={locale} auFormed={auFormed} testId={testId}/>}

      {mapHint !== null && mapHint !== undefined && mapHint !== "" && (
        <p className="ie-space-tooltip-hint" data-testid="ie-space-tooltip-hint">{mapHint}</p>
      )}
      {canAct && (
        <p className="ie-space-tooltip-hint ie-space-tooltip-act" data-testid="ie-space-tooltip-act">
          {bi(locale, "Right-click or long-press for this space's actions.", "右键或长按查看该地块的行动。")}
        </p>
      )}
    </div>
  );
};
