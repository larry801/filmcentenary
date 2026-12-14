/**
 * The map's floating bar, a panel of chips at the map's bottom-left:
 *
 *  - the game docks, one chip each — 战局 (War), 记录 (Log), 行动 (Actions; it
 *    reads 决策 and carries a pip while a decision is owed), 海军 (Naval; present
 *    only while a naval flow is offered) and 空间 (Space, this space's legal
 *    actions) — each opening the same left drawer the Orders tab does at that
 *    tab, and the chip that was last opened highlighted while the drawer is up;
 *  - one chip per card in the hand, each opening the left drawer's 手牌 tab, so a
 *    card is one press away without opening the hand first;
 *  - outside full screen, a 指令 chip for the drawer itself; in full screen, the
 *    way out.
 *
 * A decision or a battle turns the bar into the answer sheet: it lists the
 * choices inline (`decision`) and the docks step aside, because the engine
 * refuses every other control while one is owed. The bar carries no readout of
 * its own and no seat name: CP stays in the status row and the turn panel, and
 * the seat is named by the hotseat tabs and the strip.
 */
import type {JSX} from "react";
import {Icon} from "./Icon";
import {bi} from "./boardHelpers";

/**
 * One game dock on the bar. Its label says which dock it is; the chip opens the
 * left drawer at that tab (modelled on the map's view chips: always pressable,
 * the one in front highlighted).
 */
export interface MapHudDock {
  /** A stable key: the dock's name in each language, or a card id for a hand chip. */
  key: string;
  label: string;
  /** The dock's tooltip: what opening it shows. */
  title: string;
  /** The dock last opened from the bar (it stays lit while the drawer is up). */
  selected?: boolean;
  /** An explanation for a chip that cannot be used right now (read-only seats). */
  disabledTitle?: string;
  onOpen: () => void;
}

/** A hand card's chip: the card's name, opening the drawer on it. */
export interface MapHudCardDock extends MapHudDock {
  /** The printed CP value, drawn as the card's own badge. */
  cp: number;
}

export interface MapHudProps {
  locale: "en" | "zh_CN";
  /** 战局 / 记录 / 行动 / 海军 / 空间; a dock that cannot work is left out. */
  docks?: readonly MapHudDock[];
  /**
   * The seat's hand, one chip per card in hand order. The Cards are the seat's
   * private property: a spectator gets none.
   */
  cards?: readonly MapHudCardDock[];
  /** The seat's goals and every other hand-tray extra behind one chip. */
  more?: MapHudDock;
  /** 指令: the left drawer itself (outside full screen the docks live in it too). */
  drawer?: MapHudDock;
  /**
   * A decision this seat owes: the bar becomes the answer sheet, drawn from the
   * same panel the drawer's 行动 tab prints (other seats' decisions are read-only
   * there and keep the docks).
   */
  decision?: MapHudDock;
  /** The way out of full screen; omitted outside the mode, which has no exit. */
  onExit?: () => void;
  /** A phone's dock is its own route to every body, so the bar keeps only the exit. */
  exitOnly?: boolean;
  /**
   * Which edge of the stage the column hangs from. `top` is the full-screen map
   * without a drawer: the five docks read down the top-left and the cards and
   * the way out close the column above the corner, so the map's own framing bar
   * (top) and legend (bottom) step clear of the bar's width.
   */
  stack?: "top" | "bottom";
  /**
   * Whether the column owns its edge from top to bottom (the mode's stack).
   * Otherwise the bar floats above the map's bottom-left corner, whose row it
   * leaves to the legend and its own space card.
   */
  docked?: boolean;
  /** The toolbar's accessible name; the full-screen reading by default. */
  label?: string;
}

const Chip = ({chip, testId, cp}: {chip: MapHudDock; testId: string; cp?: number}) => (
  <button
    type="button"
    className={`ie-view-chip ie-map-hud-chip${chip.selected === true ? " selected" : ""}`}
    data-testid={testId}
    data-dock={chip.key}
    aria-pressed={chip.selected === true}
    title={chip.disabledTitle ?? chip.title}
    onClick={chip.onOpen}
  >
    <span className="ie-map-hud-chip-label">{chip.label}</span>
    {cp !== undefined && <b className="ie-map-hud-chip-cp" aria-hidden="true">{cp}</b>}
  </button>
);

export const MapHud = ({
  locale, docks, cards, more, drawer, decision, onExit, exitOnly = false, stack = "bottom",
  docked = stack === "top", label,
}: MapHudProps): JSX.Element => {
  const showsBar = exitOnly !== true;
  return (
    <div
      className="ie-map-hud"
      data-testid="ie-map-hud"
      data-stack={stack}
      // Both corners of the stack are the bar's: the docks read down it from the
      // top and the cards close it above the bottom, so a chip never sits on the
      // map's own zoom stack in the other corner.
      data-docked={docked ? "true" : undefined}
      role="toolbar"
      aria-orientation="vertical"
      aria-label={label ?? bi(locale, "Full-screen map", "全屏地图")}
    >
      {showsBar && decision !== undefined && (
        <div className="ie-map-hud-decision" data-testid="ie-map-hud-decision" role="group"
          aria-label={decision.label}>
          <Chip chip={decision} testId="ie-map-hud-decision-chip"/>
        </div>
      )}
      {showsBar && decision === undefined && (
        <>
          {drawer !== undefined && <Chip chip={drawer} testId="ie-map-hud-drawer"/>}
          {docks !== undefined && docks.length > 0 && (
            <div className="ie-map-hud-docks" data-testid="ie-map-hud-docks" role="group"
              aria-label={bi(locale, "Panels", "面板")}>
              {docks.map((dock) => (
                <Chip key={dock.key} chip={dock} testId={`ie-map-hud-dock-${dock.key}`}/>
              ))}
            </div>
          )}
          {cards !== undefined && (
            <div className="ie-map-hud-hand" data-testid="ie-map-hud-cards" role="group"
              aria-label={bi(locale, "Hand", "手牌")}>
              {cards.map((card) => (
                <Chip key={card.key} chip={card} cp={card.cp} testId={`ie-map-hud-card-${card.key}`}/>
              ))}
              {more !== undefined && <Chip chip={more} testId="ie-map-hud-more"/>}
            </div>
          )}
        </>
      )}
      {onExit !== undefined && (
        <button
          type="button"
          className="ie-btn secondary ie-mini"
          data-testid="ie-map-fullscreen-exit"
          aria-label={bi(locale, "Exit full screen", "退出全屏")}
          title={bi(locale, "Exit full screen (Esc)", "退出全屏（Esc）")}
          onClick={onExit}
        >
          <Icon name="minimize" size={16}/>
        </button>
      )}
    </div>
  );
};
