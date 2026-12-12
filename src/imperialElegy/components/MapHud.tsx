/**
 * The map's floating bar, a vertical column at the map's bottom-left like the
 * map's own zoom stack: the seat, the Orders drawer, the Hand drawer and (in
 * full screen) the way out. Outside full screen it replaces the status row's
 * two drawer buttons, so the map stays reachable after they are gone. A phone
 * keeps its bottom dock, so Orders/Hand are desktop-only there. The bar carries
 * no readouts of its own: CP stays in the status row and the turn panel.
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
  /** A decision owns the board (its dialog is up), so the sheet stays shut: the button is drawn but off, with the reason as tooltip. */
  disabled?: boolean;
  disabledTitle?: string;
  onToggle: () => void;
}

export interface MapHudProps {
  locale: "en" | "zh_CN";
  /** The visible seat's printed name, or the spectator word. */
  seat: string;
  orders?: MapHudOrders;
  hand?: MapHudHand;
  tools?: {clear: () => void; mat?: () => void; rules: () => void; log: () => void};
  /** The way out of full screen; omitted outside the mode, which has no exit. */
  onExit?: () => void;
  /** The toolbar's accessible name; the full-screen reading by default. */
  label?: string;
}

export const MapHud = ({
  locale, seat, orders, hand, onExit, label, tools,
}: MapHudProps): JSX.Element => (
  <div
    className="ie-map-hud"
    data-testid="ie-map-hud"
    role="toolbar"
    aria-orientation="vertical"
    aria-label={label ?? bi(locale, "Full-screen map", "全屏地图")}
  >
    <span className="ie-map-hud-seat" data-testid="ie-map-hud-seat">{seat}</span>
    {tools && <button type="button" className="ie-btn secondary ie-mini" onClick={tools.clear}>
      {bi(locale, "Select", "选择")}
    </button>}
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
    {tools && <>
      {tools.mat && <button type="button" className="ie-btn secondary ie-mini" onClick={tools.mat}>{bi(locale, "Mat", "国家面板")}</button>}
      <button type="button" className="ie-btn secondary ie-mini" onClick={tools.rules}>{bi(locale, "Rules", "规则")}</button>
      <button type="button" className="ie-btn secondary ie-mini" onClick={tools.log}>{bi(locale, "Log", "记录")}</button>
    </>}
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
