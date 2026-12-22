/**
 * The complete, unmasked Imperial Elegy log as downloadable files.  Once the
 * match is over `playerView` hands every viewer the whole history with card
 * names intact (`engine/privacy.ts#matchFinished`), so both files are built
 * from the state the board already holds — local hotseat and online alike.
 */
import type {ImperialElegyState, LogEntry} from "../types";
import {bi} from "./boardHelpers";
import {logText} from "./logText";
import {turnLabel} from "./LogList";

/** The time marker printed at the head of a log line (`T3` / `GW 2`). */
export const timeMarker = (entry: LogEntry): string =>
  entry.gwTurn === undefined ? `T${entry.turn}` : `GW ${entry.gwTurn}`;

const turnKey = (entry: LogEntry): string =>
  entry.gwTurn == null ? `t${entry.turn}` : `gw${entry.gwTurn}`;

/**
 * One readable line per entry, oldest first, grouped under its turn heading.
 * Campaign and Great War turns never share a heading even when the numbers
 * match, exactly as the Log tab groups them.
 */
export const logTextFile = (entries: readonly LogEntry[], locale: "en" | "zh_CN"): string => {
  const lines: string[] = [bi(locale, "Imperial Elegy — complete log", "帝国挽歌 — 完整日志"), ""];
  let currentKey: string | null = null;
  for (const entry of entries) {
    const key = turnKey(entry);
    if (key !== currentKey) {
      if (currentKey !== null) lines.push("");
      lines.push(turnLabel(entry, locale));
      currentKey = key;
    }
    lines.push(`${timeMarker(entry)}  ${logText(entry, locale)}`);
  }
  return `${lines.join("\n")}\n`;
};

/** The downloadable JSON document for a finished match's full log. */
export const logJsonFile = (
  G: ImperialElegyState,
  matchID: string | undefined,
): Record<string, unknown> => (
  matchID === undefined
    ? {gameName: "imperialElegy", matchID: "local", local: true, gameover: G.result, log: G.log}
    : {gameName: "imperialElegy", matchID, gameover: G.result, log: G.log}
);
