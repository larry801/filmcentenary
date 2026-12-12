import React from "react";
import {Icon} from "./Icon";
import {ImperialElegyState, Power, SpaceId} from "../types";
import {spaceLabel} from "../constant/spaces";
import {ieStringsFor, ieT} from "./i18n";
import {bi} from "./boardHelpers";
import {PICKER_REGIONS, filterSpaces} from "./spaceFilter";

export interface SpacePickerProps {
  G: ImperialElegyState;
  locale: "en" | "zh_CN";
  t: ReturnType<typeof ieT>;
  selected: SpaceId | null;
  /** Spaces the current decision or selected unit can actually act on. */
  targets: SpaceId[];
  search: string;
  setSearch: (value: string) => void;
  onChoose: (id: SpaceId) => void;
  /** Centre the map on a space without selecting it. */
  onFocus: (id: SpaceId) => void;
  onClose?: () => void;
  /**
   * Open straight on the search field: the map's find control mounts the picker
   * for immediate use, so a phone skips a second disclosure.
   */
  defaultOpen?: boolean;
}

const REGION_LABEL: Record<string, {en: string; zh: string}> = {
  all: {en: "All", zh: "全部"},
  europe: {en: "Europe", zh: "欧洲"},
  africa: {en: "Africa", zh: "非洲"},
  asia: {en: "Asia", zh: "亚洲"},
  northAmerica: {en: "North America", zh: "北美洲"},
  pacific: {en: "Pacific", zh: "太平洋"},
  naval: {en: "Sea boxes", zh: "海域"},
};

/**
 * Searchable space chooser for the printed board's 145 spaces: narrows by
 * either printed language ("柏林" or "berlin") and lists legal targets first.
 */
export const SpacePicker = ({
  G, locale, t, selected, targets, search, setSearch, onChoose, onFocus, onClose, defaultOpen = false,
}: SpacePickerProps) => {
  const [open, setOpen] = React.useState(defaultOpen);
  const [region, setRegion] = React.useState<typeof PICKER_REGIONS[number]>("all");
  const [onlyTargets, setOnlyTargets] = React.useState(false);
  const input = React.useRef<HTMLInputElement>(null);
  const list = React.useRef<HTMLUListElement>(null);
  const [focused, setFocused] = React.useState<SpaceId | null>(null);
  const targetsOnly = onlyTargets && targets.length > 0;

  const shown = React.useMemo(
    () => filterSpaces({search, region, onlyTargets: targetsOnly, targets}, locale),
    [search, region, targetsOnly, targets, locale],
  );

  const current = selected ? spaceLabel(selected, locale) : "";
  const tabStop = focused !== null && shown.includes(focused) ? focused : shown[0];
  const close = () => {
    setOpen(false);
    onClose?.();
  };
  const choose = (id: SpaceId) => {
    close();
    onChoose(id);
  };
  const focusRow = (index: number, locate = false) => {
    if (index < 0) {
      input.current?.focus();
      return;
    }
    const selector = locate ? ".ie-picker-locate" : ".ie-picker-item";
    list.current?.children[index]?.querySelector<HTMLButtonElement>(selector)?.focus();
  };
  const handleSearchKey = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229 || shown.length === 0) return;
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp" && event.key !== "Enter") return;
    event.preventDefault();
    if (event.key === "Enter" && shown.length === 1 && search.trim() && targets.length === 0) {
      choose(shown[0]);
    } else {
      focusRow(event.key === "ArrowUp" ? shown.length - 1 : 0);
    }
  };
  const reset = () => {
    setSearch("");
    setRegion("all");
    setOnlyTargets(false);
    input.current?.focus();
  };
  React.useEffect(() => {
    setFocused(null);
    if (list.current) list.current.scrollTop = 0;
  }, [search, region, targetsOnly]);
  const targetFilter = targets.length > 0 && (
    <button
      type="button"
      className="ie-chip"
      data-testid="ie-picker-targets-only"
      aria-pressed={targetsOnly}
      onClick={() => { setOnlyTargets((value) => !value); setOpen(true); }}
    >
      {bi(locale, `Targets (${targets.length})`, `仅目标 (${targets.length})`)}
    </button>
  );

  return (
    <div className="ie-picker" data-testid="ie-space-picker" onKeyDown={(event) => {
      if (event.key === "Enter" || event.key === "Escape") event.stopPropagation();
      if (event.defaultPrevented || event.nativeEvent.isComposing || event.keyCode === 229) return;
      if (event.key === "Escape") {
        event.preventDefault();
        close();
      }
    }}>
      {!open && <div className="ie-picker-row">
        <button
          type="button"
          className="ie-picker-current"
          data-testid="ie-picker-toggle"
          aria-expanded={open}
          aria-controls="ie-picker-panel"
          onClick={() => setOpen((value) => !value)}
        >
          <span className="ie-picker-value">{current || t.selectSpace}</span>
          <span className="ie-picker-caret" aria-hidden="true">{open ? "▲" : "▼"}</span>
        </button>
        {targetFilter}
      </div>}

      {open && (
        <div className="ie-picker-panel" id="ie-picker-panel" data-testid="ie-picker-panel">
          <div className="ie-picker-row">
            <input
              ref={input}
              className="ie-input ie-picker-search"
              data-testid="ie-picker-search"
              type="search"
              autoFocus
              aria-label={bi(locale, "Search a space", "搜索地点")}
              placeholder={bi(locale, "Space name in English or Chinese", "输入中文或英文地名")}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              onKeyDown={handleSearchKey}
            />
            <button type="button" className="ie-picker-close" data-testid="ie-picker-close"
              aria-label={bi(locale, "Close search", "关闭查找")} title={bi(locale, "Close search", "关闭查找")} onClick={close}>
              <Icon name="close"/>
            </button>
          </div>
          <div className="ie-picker-regions" role="group" aria-label={bi(locale, "Filter by region", "按区域筛选")}>
            {targetFilter}
            {PICKER_REGIONS.map((key) => (
              <button
                key={key}
                type="button"
                className="ie-chip"
                aria-pressed={region === key}
                onClick={() => setRegion(key)}
              >
                {bi(locale, REGION_LABEL[key].en, REGION_LABEL[key].zh)}
              </button>
            ))}
          </div>
          <ul
            ref={list}
            className="ie-picker-list"
            data-testid="ie-picker-list"
            aria-label={bi(locale, "Spaces", "地点")}
          >
            {shown.length === 0 && (
              <li className="ie-picker-empty">
                {bi(locale, "No matching spaces", "没有匹配的地点")}
                <button type="button" className="ie-btn secondary ie-mini" data-testid="ie-picker-reset" onClick={reset}>
                  {bi(locale, "Reset filters", "重置筛选")}
                </button>
              </li>
            )}
            {shown.map((id, index) => {
              const state = G.spaces[id];
              const isTarget = targets.includes(id);
              const isSelected = selected === id;
              return (
                <li key={id} onFocus={() => setFocused(id)} onKeyDown={(event) => {
                  const locate = (event.target as HTMLElement).classList.contains("ie-picker-locate");
                  if (event.key === "ArrowDown") focusRow(Math.min(index + 1, shown.length - 1), locate);
                  else if (event.key === "ArrowUp") focusRow(index - 1, locate);
                  else if (event.key === "Home") focusRow(0, locate);
                  else if (event.key === "End") focusRow(shown.length - 1, locate);
                  else return;
                  event.preventDefault();
                }}>
                  <button
                    type="button"
                    tabIndex={tabStop === id ? 0 : -1}
                    className={`ie-picker-item${isTarget ? " target" : ""}${isSelected ? " selected" : ""}`}
                    data-testid={`ie-picker-item-${id}`}
                    aria-current={isSelected ? "true" : undefined}
                    onClick={() => choose(id)}
                  >
                    <span className="ie-picker-name">{spaceLabel(id, locale)}</span>
                    {isTarget && <span className="ie-picker-flag">{bi(locale, "target", "目标")}</span>}
                    <span className="ie-picker-meta">
                      {state?.control ? controlName(state.control, locale) : bi(locale, "neutral", "中立")}
                      {state && state.units.length > 0 ? ` · ${state.units.length}` : ""}
                    </span>
                  </button>
                  <button
                    type="button"
                    tabIndex={tabStop === id ? 0 : -1}
                    className="ie-picker-locate"
                    data-testid={`ie-picker-locate-${id}`}
                    title={bi(locale, "Show on the map", "在地图上定位")}
                    aria-label={bi(locale, `Show ${spaceLabel(id, locale)} on the map`, `在地图上定位${spaceLabel(id, locale)}`)}
                    onClick={() => { close(); onFocus(id); }}
                  >
                    <Icon name="crosshair" size={16}/>
                    {bi(locale, "Locate", "定位")}
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="ie-picker-count" aria-live="polite">
            {bi(locale, `${shown.length} spaces`, `${shown.length} 个地点`)}
          </div>
        </div>
      )}
    </div>
  );
};

const controlName = (control: string, locale: "en" | "zh_CN"): string => {
  const seat = ieStringsFor(locale).seats[control as Power];
  return seat ?? control;
};
