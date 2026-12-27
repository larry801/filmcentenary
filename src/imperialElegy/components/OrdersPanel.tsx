/**
 * Orders pages, selected from the desktop rail or the phone's segmented control.
 *
 *   actions    the national actions (33.x, no space needed), the space's name,
 *              its legal actions and the folded refused rows
 *   space      what the space *is*, and its unit selection
 *   deals      the 11.0/11.1 negotiation table (only during the diplomacy phase)
 *   naval      amphibious / transport / interception (only while offered)
 *
 * 8.0's MPIT matrix is not an Orders page: it is the archive's own "轨道" page
 * (`TracksPanel.tsx`), beside the printed Alliance Track and beside Orders, War
 * and the Log. On a phone the same body opens as a sheet over the map.
 *
 * Every page stays mounted and inactive pages are `hidden`, so an armed
 * `ConfirmButton`, a half-filled naval form and the bots' effects survive a switch.
 * The naval page jumps to the front when an interception window opens, falls back to
 * actions when it closes, and the deals page jumps to an offer addressed to it.
 */
import React from "react";
import {bi} from "./boardHelpers";
import type {T} from "./boardSlices";
import {useRovingTabs} from "./useRovingTabs";

export type OrdersTab = "actions" | "space" | "deals" | "naval";

export const ordersLabels = (strings: T): Record<OrdersTab, string> => ({
  actions: strings.ordersActions,
  space: strings.ordersSpace,
  deals: strings.ordersDeals,
  naval: strings.ordersNaval,
});

export interface OrdersPanelProps {
  locale: "en" | "zh_CN";
  labels: Record<OrdersTab, string>;
  externalNav?: boolean;
  active: OrdersTab;
  onTab: (tab: OrdersTab) => void;
  /** The naval page has something to offer this render. */
  navalVisible: boolean;
  /** 11.0/11.1: the diplomacy phase's negotiation table is open this render. */
  dealsVisible?: boolean;
  /** A deal addressed to the reader just arrived: pull its page to the front. */
  dealUrgent?: boolean;
  /** An interception window just opened: pull the naval page to the front. */
  navalUrgent?: boolean;
  /** The selected space's name, for the always-on heading above the pages. */
  heading?: React.ReactNode;
  tabs: Record<OrdersTab, React.ReactNode>;
}

/**
 * The page keys in reading order, restricted to the pages that exist.  Exported
 * for the tests and the model: when a page disappears the fallback is "first
 * key", as in the turn panel and the phone dock.
 */
export const ordersTabKeys = (
  navalVisible: boolean,
  dealsVisible = false,
): OrdersTab[] => [
  "actions",
  "space",
  ...(dealsVisible ? ["deals" as OrdersTab] : []),
  ...(navalVisible ? ["naval" as OrdersTab] : []),
];

/** Where the panel lands when the requested page no longer exists. */
export const resolveOrdersTab = (
  requested: OrdersTab,
  navalVisible: boolean,
  dealsVisible = false,
): OrdersTab =>
  ordersTabKeys(navalVisible, dealsVisible).includes(requested) ? requested : "actions";

export const OrdersPanel = ({
  locale, labels, active, onTab, navalVisible, navalUrgent = false, externalNav = false,
  dealsVisible = false, dealUrgent = false, heading, tabs,
}: OrdersPanelProps) => {
  const keys = ordersTabKeys(navalVisible, dealsVisible);
  const selected = resolveOrdersTab(active, navalVisible, dealsVisible);
  const roving = useRovingTabs(keys, selected, (key) => onTab(key as OrdersTab));

  return (
    <div className="ie-orders" data-testid="ie-orders">
      {heading !== undefined && <div className="ie-orders-heading" data-testid="ie-orders-heading">{heading}</div>}

      {!externalNav && <div
        className="ie-orders-nav"
        data-testid="ie-orders-nav"
        role="tablist"
        aria-label={bi(locale, "Orders sections", "指令分页")}
      >
        {keys.map((key) => {
          const isSelected = key === selected;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              id={`ie-orders-tab-${key}`}
              aria-selected={isSelected}
              aria-controls={`ie-orders-panel-${key}`}
              className={`ie-orders-tab${(key === "naval" && navalUrgent) || (key === "deals" && dealUrgent) ? " urgent" : ""}`}
              data-testid={`ie-orders-tab-${key}`}
              {...roving(key)}
              onClick={() => onTab(key)}
            >
              {labels[key]}
              {key === "naval" && navalUrgent && (
                <span className="ie-orders-tab-badge" aria-label={bi(locale, "Interception offered", "可尝试拦截")}>!</span>
              )}
              {key === "deals" && dealUrgent && (
                <span className="ie-orders-tab-badge" aria-label={bi(locale, "Deal to answer", "有待确认的交易")}>!</span>
              )}
            </button>
          );
        })}
      </div>}

      {keys.map((key) => (
        <div
          key={key}
          id={`ie-orders-panel-${key}`}
          tabIndex={-1}
          role="tabpanel"
          aria-labelledby={`ie-orders-tab-${key}`}
          className={`ie-orders-pane ie-orders-pane-${key}`}
          data-testid={`ie-orders-panel-${key}`}
          hidden={key !== selected}
          // Inactive pages stay mounted (hidden) so their derived state, an
          // armed confirmation and the bots' effects survive a switch.
        >
          {tabs[key]}
        </div>
      ))}
    </div>
  );
};
