/**
 * The full-screen map's HUD.
 *
 * With the chrome gone (the site app bar, the track strip, the space card and
 * the desktop hand tray are all hidden by `body.ie-map-fullscreen`), a small bar
 * floats over the map and carries the four things a player still needs: whose
 * seat it is, the CP left, the Orders drawer and the way out.  The hand is the
 * fifth: the tray is a floating sheet in the mode (`20-shell.css`), and this bar
 * is its only route on a desktop — reported as "帝国遗歌全屏模式找不到手牌面板".
 *
 * A phone keeps its bottom dock, which already has a Hand tab, so both the
 * Orders and the Hand buttons are desktop-only (`orders` / `hand` are absent
 * there).
 */
import type {JSX} from "react";
import {Icon} from "./Icon";
import {bi} from "./boardHelpers";

export interface MapHudOrders {
  /** Whether the Orders drawer is open (the button reflects it). */
  open: boolean;
  /** A decision or battle is owed: the button says so and carries its pip. */
  decision: boolean;
  /** A decision *this* seat owes, drawn as the drawer's pip. */
  pip: boolean;
  onToggle: () => void;
}

export interface MapHudHand {
  /** Cards in the seat's hand (not drawn with the Great War on: it has none). */
  count: number;
  /** Whether the count is drawn; false once the Great War discards the hand. */
  showCount: boolean;
  /** Whether the tray sheet is up (the button reflects it). */
  open: boolean;
  /** The tray's own title, so the button reads "手牌" / "Hand". */
  label: string;
  /**
   * A decision owns the board (its dialog is up), so the sheet cannot be opened
   * over it: the button stays drawn but switched off, with the reason as its
   * tooltip, exactly like every other blocked control in the board.
   */
  disabled?: boolean;
  disabledTitle?: string;
  onToggle: () => void;
}

export interface MapHudProps {
  locale: "en" | "zh_CN";
  /** The visible seat's printed name, or the spectator word. */
  seat: string;
  /** The CP readout's short label ("剩余" / "CP left"). */
  cpLabel: string;
  /** The CP readout's tooltip ("本行动轮剩余 CP" / "CP left this impulse"). */
  cpTitle: string;
  cp: number;
  orders?: MapHudOrders;
  hand?: MapHudHand;
  onExit: () => void;
}

export const MapHud = ({
  locale, seat, cpLabel, cpTitle, cp, orders, hand, onExit,
}: MapHudProps): JSX.Element => (
  <div
    className="ie-map-hud"
    data-testid="ie-map-hud"
    role="toolbar"
    aria-label={bi(locale, "Full-screen map", "全屏地图")}
  >
    <span className="ie-map-hud-seat" data-testid="ie-map-hud-seat">{seat}</span>
    <span className="ie-map-hud-cp" data-testid="ie-map-hud-cp" title={cpTitle}>
      <span className="ie-map-hud-cp-label">{cpLabel}</span>
      <b>{cp}</b>
    </span>
    {orders !== undefined && (
      <button
        type="button"
        className="ie-btn secondary ie-mini"
        data-testid="ie-map-hud-orders"
        aria-expanded={orders.open}
        aria-controls="ie-dock"
        onClick={orders.onToggle}
      >
        {orders.decision ? bi(locale, "Decision", "决策") : bi(locale, "Orders", "指令")}
        {orders.pip && <i className="ie-panel-pip" aria-hidden="true"/>}
      </button>
    )}
    {hand !== undefined && (
      <button
        type="button"
        className="ie-btn secondary ie-mini"
        data-testid="ie-map-hud-hand"
        aria-expanded={hand.open}
        aria-controls="ie-hand-tray"
        disabled={hand.disabled === true}
        title={hand.disabled === true
          ? hand.disabledTitle
          : hand.open
            ? bi(locale, "Fold the hand", "收起手牌")
            : bi(locale, "Open the hand", "展开手牌")}
        onClick={hand.onToggle}
      >
        <span>{hand.label}</span>
        {hand.showCount && (
          <span className="ie-map-hud-hand-count" data-testid="ie-map-hud-hand-count">
            {hand.count}
          </span>
        )}
      </button>
    )}
    <button
      type="button"
      className="ie-btn secondary ie-mini"
      data-testid="ie-map-fullscreen-exit"
      title={bi(locale, "Exit full screen (Esc)", "退出全屏（Esc）")}
      onClick={onExit}
    >
      <Icon name="minimize" size={16}/>
      <span className="ie-map-hud-exit-label">{bi(locale, "Exit full screen", "退出全屏")}</span>
    </button>
  </div>
);
