/**
 * The two full-log downloads at game over: the unmasked log as JSON and as
 * readable text.  Rendered only from the final-score block, where the board
 * already holds the complete history.
 */
import React from "react";
import type {ImperialElegyState} from "../types";
import {bi} from "./boardHelpers";
import {logJsonFile, logTextFile} from "./logFileFormat";

export interface LogExportProps {
  G: ImperialElegyState;
  locale: "en" | "zh_CN";
  /** The server match id, or undefined for a local hotseat match. */
  matchID?: string;
}

const download = (contents: string, type: string, filename: string): void => {
  const blob = new Blob([contents], {type});
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
};

export const LogExport = ({G, locale, matchID}: LogExportProps) => {
  // A running match still has secrets in the log and playerView keeps them
  // masked, so the controls exist only once a result is written.
  if (G.result == null) return null;
  const stem = `imperialElegy-${matchID ?? "local"}-log`;
  return (
    <div className="ie-log-export ie-inline" data-testid="ie-log-export">
      <button
        type="button"
        className="ie-btn secondary ie-mini"
        data-testid="ie-export-log-json"
        onClick={() => download(JSON.stringify(logJsonFile(G, matchID), null, 2), "application/json", `${stem}.json`)}
      >
        {bi(locale, "Export full log (JSON)", "导出完整日志（JSON）")}
      </button>
      <button
        type="button"
        className="ie-btn secondary ie-mini"
        data-testid="ie-export-log-text"
        onClick={() => download(logTextFile(G.log, locale), "text/plain;charset=utf-8", `${stem}.txt`)}
      >
        {bi(locale, "Export full log (text)", "导出完整日志（文本）")}
      </button>
    </div>
  );
};
