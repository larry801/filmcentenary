/**
 * The board's error boundary.
 *
 * `src/components/error.tsx` wraps only the Film Centenary pages, and it prints
 * the caught error's name, message and stack straight into the page: useful in
 * development, unreadable and unsafe in a game a player is in the middle of.
 *
 * A render or effect error in the Imperial Elegy board (the map, a panel, the
 * three.js table) would otherwise unmount the whole app and leave a blank page.
 * This boundary catches it, logs the details to the console for a report, and
 * shows a localized, actionable panel instead — the same behaviour for all four
 * entrances (hotseat, solo, online, embedded) because they all render
 * `ImperialElegyBoard`.
 *
 * `IEErrorPanel` is split out so the fallback can be tested without making
 * React throw.
 */
import React from "react";
import {bi} from "./boardHelpers";
import {ieLocale} from "./i18n";

export interface IEErrorPanelProps {
  locale: "en" | "zh_CN";
  /** Reload the page; the board is rebuilt from the saved match. */
  onReload?: () => void;
}

/** The fallback surface: one sentence and two ways out, no stack. */
export const IEErrorPanel = ({locale, onReload}: IEErrorPanelProps) => (
  <div className="ie-surface ie-board-error" data-locale={locale} data-testid="ie-board-error" role="alert">
    <div className="ie-board-error-card">
      <h2 className="ie-board-error-title">{bi(locale, "The board could not be drawn", "棋盘渲染出错")}</h2>
      <p className="ie-board-error-body">
        {bi(locale,
          "Something in this screen failed. Reloading rebuilds the board from the saved match; nothing in the match is lost.",
          "这个界面出现了错误。重新载入会从已保存的对局重建棋盘，对局内容不会丢失。")}
      </p>
      <div className="ie-board-error-actions">
        <button
          type="button"
          className="ie-btn"
          data-testid="ie-board-reload"
          onClick={() => {
            if (onReload !== undefined) onReload();
            else {
              try {
                globalThis.location?.reload();
              } catch {
                // Nothing else can be done without a location.
              }
            }
          }}
        >
          {bi(locale, "Reload", "重新载入")}
        </button>
        <a className="ie-btn secondary" data-testid="ie-board-home" href="/">
          {bi(locale, "Back to the home page", "返回主页")}
        </a>
      </div>
    </div>
  </div>
);

interface IEBoardBoundaryProps {
  /** The language the board is in; defaults to the app's current one. */
  locale?: "en" | "zh_CN";
  children: React.ReactNode;
}

interface IEBoardBoundaryState {
  failed: boolean;
}

export class IEBoardBoundary extends React.Component<IEBoardBoundaryProps, IEBoardBoundaryState> {
  state: IEBoardBoundaryState = {failed: false};

  static getDerivedStateFromError(): IEBoardBoundaryState {
    return {failed: true};
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    // The details stay in the console for a bug report; the page shows only
    // the fallback panel.
    console.error("[IE board] render failed", error, info.componentStack);
  }

  render(): React.ReactNode {
    if (this.state.failed) return <IEErrorPanel locale={this.props.locale ?? ieLocale()}/>;
    return this.props.children;
  }
}
