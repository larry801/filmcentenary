import {bi} from "./boardHelpers";
import type {OrdersSlice} from "./boardSlices";
import {Icon, type IconName} from "./Icon";
import type {Power} from "../types";
import type {MobileTab} from "./modelValues";
import {ordersLabels, ordersTabKeys, resolveOrdersTab, type OrdersTab} from "./OrdersPanel";
import {useRovingTabs} from "./useRovingTabs";

interface DesktopNavProps {
  orders: OrdersSlice;
  page: MobileTab;
  open: boolean;
  decision: boolean;
  ownDecision: boolean;
  privateSeat: boolean;
  handCount?: number;
  declarationWaiting: boolean;
  /** The player panel occupies the right column while open. */
  panelOpen: boolean;
  onTogglePanel: () => void;
  /** Desktop seat click opens the log beside a closed player panel. */
  onTakeSeat?: () => void;
  reports?: {key: string; label: string; actor: Power | null; owns: boolean}[];
  pendingActor?: Power | null;
  onOpenReport: (key: string) => void;
  reportOpen?: boolean;
  settledReports?: {key: string; label: string; actor: Power | null}[] | undefined;
  inboxOpen?: boolean;
  onToggleInbox?: () => void;
  onOpen: (page: MobileTab) => void;
  onCollapse: () => void;
  onClear: () => void;
  onReference: (anchor: string) => void;
}

interface Entry {
  key: OrdersTab | "action" | "hand" | "war" | "log" | "offTurn";
  section: "orders" | "turn" | "reports";
  label: string;
  icon: IconName;
  urgent?: string;
  count?: number;
  open: () => void;
  starts?: string[];
}

export const DesktopNav = ({
  orders, page, open, decision, ownDecision, privateSeat, handCount, declarationWaiting,
  panelOpen, onTogglePanel, onOpen, onCollapse, onClear, onReference,
  reports, onOpenReport,
  reportOpen = false, settledReports, inboxOpen = false, onToggleInbox,
}: DesktopNavProps) => {
  const {locale, t, navalVisible, dealsVisible, influenceVisible, interceptVisible, pendingDeals} = orders;
  const labels = ordersLabels(t);
  const keys = ordersTabKeys(navalVisible, dealsVisible, influenceVisible);
  const selected = resolveOrdersTab(orders.ordersTab, navalVisible, dealsVisible, influenceVisible);
  const active = reportOpen ? "offTurn" : page !== "orders" ? page : selected;
  const entries: Entry[] = [];
  if (decision) {
    entries.push({
      key: "action", section: "turn", label: bi(locale, "Decision", "决策"), icon: "seal-decision",
      urgent: ownDecision ? t.yourDecision : undefined, open: () => onOpen("orders"),
    });
  } else {
    const icons = {actions: "arrow-right", space: "crosshair", influence: "chart", deals: "deals", naval: "anchor"} as const;
    for (const key of keys) {
      entries.push({
        key, section: "orders", label: labels[key], icon: icons[key],
        urgent: key === "naval" && interceptVisible ? bi(locale, "Interception offered", "可尝试拦截")
          : key === "deals" && pendingDeals.length ? bi(locale, "Deal to answer", "有待确认的交易") : undefined,
        open: () => {
          orders.setOrdersTab(key);
          onOpen("orders");
        },
      });
    }
  }
  if (privateSeat) {
    entries.push({key: "hand", section: "turn", label: t.hand, icon: "cards", count: handCount, open: () => onOpen("hand")});
  }
  entries.push({
    key: "war", section: "turn", label: bi(locale, "War", "战局"), icon: "crossed-sabres",
    urgent: declarationWaiting ? bi(locale, "Declaration pending", "等待宣战") : undefined,
    open: () => onOpen("war"),
  }, {key: "log", section: "turn", label: bi(locale, "Log", "记录"), icon: "log", open: () => onOpen("log")});
  if (reports && reports.length > 0) {
    entries.push({
      key: "offTurn", section: "reports", icon: "log", open: () => {
        const first = reports.find(report => !report.owns) ?? reports[0];
        onOpenReport(first.key);
      },
      label: reports.length === 1 && reports[0].actor
        ? bi(locale, `${t.seats[reports[0].actor]} · ${reports[0].label}`, `${t.seats[reports[0].actor]} · ${reports[0].label}`)
        : bi(locale, `Decisions & results (${reports.length})`, `决策与结果（${reports.length}）`),
      // Stable route, per-seat name: only the label/live count changes.
    });
  }

  const roving = useRovingTabs(entries.map(entry => entry.key), active, key => entries.find(entry => entry.key === key)?.open());
  const name = bi(locale, "Board sections", "面板分页");
  const summary = settledReports && settledReports.length > 0 && onToggleInbox ? (
    <button type="button" className="ie-nav-inbox" data-testid="ie-nav-inbox-toggle" aria-expanded={inboxOpen}
      aria-controls="ie-result-inbox-entries" onClick={onToggleInbox}>
      <Icon name="chevron-down" size={16}/>
      {settledReports.length === 1 && settledReports[0].actor
        ? <span>{bi(locale, `New ${settledReports[0].label.toLowerCase()}`, "新结果")}</span>
        : <span>{bi(locale, `New results (${settledReports.length})`, `新结果（${settledReports.length}）`)}</span>}
      {settledReports.length === 1 && settledReports[0].actor && <b>{t.seats[settledReports[0].actor]}</b>}
    </button>
  ) : null;
  return (
    <nav className="ie-desktop-nav" data-testid="ie-desktop-nav" aria-label={name}>
      {summary && onToggleInbox && <div className="ie-result-inbox" data-testid="ie-result-inbox" aria-label={bi(locale, "New results", "新结果")}>
        {summary}
        {inboxOpen && settledReports && <div id="ie-result-inbox-entries" className="ie-result-inbox-entries">
          {settledReports.map(entry => <button key={entry.key} type="button" data-testid="ie-result-inbox-entry"
            aria-label={[entry.actor ? t.seats[entry.actor] : t.pending, entry.label].join(" · ")}
            onClick={() => onOpenReport(entry.key)}><span aria-hidden="true">{entry.label}</span></button>)}
        </div>}
      </div>}
      <div role="tablist" aria-label={name} aria-orientation="vertical">
        {entries.map(entry => {
          const expanded = open && entry.key === active;
          const tabId = `ie-${entry.section}-tab-${entry.key}`;
          const actorName = reports?.length === 1 && reports[0].actor ? t.seats[reports[0].actor] : undefined;
          return (
            <button key={entry.key} type="button" role="tab" id={tabId} data-testid={tabId}
              data-group={entry.key === "action" ? "decision" : entry.section}
              aria-controls={`ie-${entry.section}-panel-${entry.key}`}
              aria-selected={expanded} aria-expanded={expanded}
              title={expanded ? bi(locale, `Collapse ${entry.label}`, `收起${entry.label}`) : entry.label}
              {...roving(entry.key)} onClick={entry.key === "offTurn" ? entry.open : expanded ? onCollapse : entry.open}>
              {!actorName && <Icon name={entry.icon} size={20}/>}
              {actorName ? <span className="ie-nav-report-actor" aria-label={actorName}>{actorName[0]}</span> : entry.label}
              {actorName && <span className="ie-nav-report-label">{entry.label.slice(actorName.length + 3)}</span>}
              {entry.urgent && <span className="ie-nav-alert" aria-label={entry.urgent}>!</span>}
              {entry.count !== undefined && <span className="ie-nav-count">{entry.count}</span>}
            </button>
          );
        })}
      </div>
      <div className="ie-nav-tools">
        <button type="button" data-testid="ie-nav-clear" onClick={onClear}>
          <Icon name="close"/>{bi(locale, "Clear", "清除选择")}
        </button>
        <button type="button" data-testid="ie-nav-panel" aria-expanded={panelOpen} aria-controls="ie-player-panel"
          title={bi(locale, "My display and the six powers", "我的面板与各国总览")} onClick={onTogglePanel}>
          <Icon name="fort"/>{bi(locale, "Player panel", "玩家面板")}
        </button>
        <button type="button" data-testid="ie-nav-rules" onClick={() => onReference("rules:sequence")}>
          <Icon name="book-reference" size={20}/>{bi(locale, "Rules", "规则")}
        </button>
      </div>
    </nav>
  );
};
