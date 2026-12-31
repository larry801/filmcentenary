import {bi} from "./boardHelpers";
import type {OrdersSlice} from "./boardSlices";
import {Icon, type IconName} from "./Icon";
import type {MobileTab} from "./modelValues";
import {useRovingTabs} from "./useRovingTabs";

interface DesktopNavProps {
  orders: OrdersSlice;
  page: MobileTab;
  open: boolean;
  decision: boolean;
  ownDecision: boolean;
  declarationWaiting: boolean;
  /** The six-power overview (the player panel's "powers" body) is in front. */
  powersOpen: boolean;
  onTogglePowers: () => void;
  /** The seat's own display (the player panel's "mat" body) is in front. */
  myPanelOpen: boolean;
  onToggleMyPanel: () => void;
  /** A spectator has no display of their own, so the "my panel" tool is absent. */
  hasSeat: boolean;
  onOpen: (page: MobileTab) => void;
  onCollapse: () => void;
  onClear: () => void;
  onReference: (anchor: string) => void;
}

/** One page per entry: the five top-level pages, with Orders' own pages at its head. */
interface Entry {
  key: "action" | "war" | "tracks" | "powers" | "log";
  label: string;
  icon: IconName;
  urgent?: string;
  /** Where the rail's own state lives: the panel aside, not a turn-panel body. */
  controls?: string;
  open: () => void;
  /** Its own fold; the turn-panel entries all fold the archive column. */
  collapse?: () => void;
}

export const DesktopNav = ({
  orders, page, open, decision, ownDecision, declarationWaiting,
  powersOpen, onTogglePowers, myPanelOpen, onToggleMyPanel, hasSeat,
  onOpen, onCollapse, onClear, onReference,
}: DesktopNavProps) => {
  const {locale, t, interceptVisible, pendingDeals} = orders;
  // Orders has one rail entry again; its four pages are a tab row at the head
  // of the Orders page.  A deal to answer or an interception offer still has to
  // reach the rail, because the reader may not have opened Orders.
  const active = powersOpen ? "powers" : page === "orders" ? "action" : page;
  const entries: Entry[] = [{
    key: "action",
    label: decision ? bi(locale, "Decision", "决策") : bi(locale, "Orders", "行动"),
    icon: decision ? "seal-decision" : "arrow-right",
    urgent: decision
      ? (ownDecision ? t.yourDecision : undefined)
      : interceptVisible
        ? bi(locale, "Interception offered", "可尝试拦截")
        : pendingDeals.length
          ? bi(locale, "Deal to answer", "有待确认的交易")
          : undefined,
    open: () => onOpen("orders"),
  }, {
    key: "war", label: bi(locale, "War", "战局"), icon: "crossed-sabres",
    urgent: declarationWaiting ? bi(locale, "Declaration pending", "等待宣战") : undefined,
    open: () => onOpen("war"),
  }, {
    // The Alliance Track and the MPIT matrix are a page of the archive, not an
    // overlay over the map: a reader checks "which box is everyone in" and places
    // 8.0's marker beside Orders and War. The map's own chip focuses this page.
    key: "tracks", label: bi(locale, "Tracks", "轨道"), icon: "chart",
    open: () => onOpen("tracks"),
  }, {
    // The six-power overview split out of the player panel into its own rail
    // page: 9.1's seats, their public counters and the revealed Goals are read
    // beside Orders, War and the Log, not behind a second tab in the aside.
    key: "powers", label: bi(locale, "Powers", "势力"), icon: "star",
    controls: "ie-player-panel", open: onTogglePowers, collapse: onTogglePowers,
  }, {
    key: "log", label: bi(locale, "Log", "记录"), icon: "log", open: () => onOpen("log"),
  }];

  const roving = useRovingTabs(entries.map(entry => entry.key), active, key => entries.find(entry => entry.key === key)?.open());
  const name = bi(locale, "Board sections", "面板分页");
  return (
    <nav className="ie-desktop-nav" data-testid="ie-desktop-nav" aria-label={name}>
      <div role="tablist" aria-label={name} aria-orientation="vertical">
        {entries.map(entry => {
          // A rail page is "expanded" when its body is in front: the archive
          // column for a turn-panel page, the player panel for the powers.
          const expanded = entry.controls !== undefined ? powersOpen : open && entry.key === active;
          const tabId = `ie-turn-tab-${entry.key}`;
          return (
            <button key={entry.key} type="button" role="tab" id={tabId} data-testid={tabId}
              data-group={entry.key === "action" && decision ? "decision" : "turn"}
              aria-controls={entry.controls ?? `ie-turn-panel-${entry.key}`}
              aria-selected={expanded} aria-expanded={expanded}
              title={expanded ? bi(locale, `Collapse ${entry.label}`, `收起${entry.label}`) : entry.label}
              {...roving(entry.key)} onClick={expanded ? (entry.collapse ?? onCollapse) : entry.open}>
              <Icon name={entry.icon} size={20}/>
              {entry.label}
              {entry.urgent && <span className="ie-nav-alert" aria-label={entry.urgent}>!</span>}
            </button>
          );
        })}
      </div>
      <div className="ie-nav-tools">
        <button type="button" data-testid="ie-nav-clear" onClick={onClear}>
          <Icon name="close"/>{bi(locale, "Clear", "清除选择")}
        </button>
        {hasSeat && (
          <button type="button" data-testid="ie-nav-panel" aria-expanded={myPanelOpen} aria-controls="ie-player-panel"
            title={bi(locale, "My display and national characteristics", "我的面板与国家特性")}
            onClick={onToggleMyPanel}>
            <Icon name="fort"/>{bi(locale, "My panel", "我的面板")}
          </button>
        )}
        <button type="button" data-testid="ie-nav-rules" onClick={() => onReference("rules:sequence")}>
          <Icon name="book-reference" size={20}/>{bi(locale, "Rules", "规则")}
        </button>
      </div>
    </nav>
  );
};
