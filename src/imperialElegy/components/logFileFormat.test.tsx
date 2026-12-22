import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
jest.mock("./imperial-elegy.css", () => ({}));
import {logJsonFile, logTextFile, timeMarker} from "./logFileFormat";
import {LogExport} from "./LogExport";
import {logText} from "./logText";
import {CARD_BY_ID} from "../engine/deck";
import type {ImperialElegyState, LogEntry} from "../types";

const CARD_ID = "IE-A013";
const CARD = CARD_BY_ID[CARD_ID];

const entry = (over: Partial<LogEntry> = {}): LogEntry => ({
  id: 1,
  turn: 3,
  phase: "action",
  power: "GE",
  key: "cardPlayed",
  args: {card: CARD_ID, mode: "cp"},
  ...over,
});

const state = (log: LogEntry[]): ImperialElegyState => ({
  log,
  result: {winners: ["GE"], reason: "test"},
} as ImperialElegyState);

test("the text file groups by turn and keeps campaign and Great War turns apart", () => {
  const entries = [
    entry({id: 1, turn: 3, gwTurn: undefined}),
    entry({id: 2, turn: 2, gwTurn: 3}),
    entry({id: 3, turn: 2, gwTurn: 3, power: "FR"}),
  ];
  const text = logTextFile(entries, "en");
  const turnHeads = text.split("\n").filter((line) => line.startsWith("Turn ") || line.startsWith("Great War"));
  expect(turnHeads).toEqual(["Turn 3", "Great War · 3"]);
  expect(text).toContain(`T3  ${logText(entries[0], "en")}`);
  expect(text).toContain(`GW 3  ${logText(entries[2], "en")}`);
  expect(text).toContain(CARD.title);
  expect(timeMarker(entries[1])).toBe("GW 3");
});

test("the text file keeps entry order and the localized text", () => {
  const entries = [
    entry({id: 1, turn: 1}),
    entry({id: 2, turn: 2, power: "FR", gwTurn: 1}),
  ];
  const text = logTextFile(entries, "zh_CN");
  expect(text.indexOf("T1  ")).toBeLessThan(text.indexOf("GW 1  "));
  expect(text).toContain(CARD.titleZh);
  expect(text.startsWith("帝国挽歌 — 完整日志")).toBe(true);
});

test("the JSON document carries the full log and result with the match id", () => {
  const log = [entry({id: 1})];
  const online = logJsonFile(state(log), "m42");
  expect(online).toMatchObject({gameName: "imperialElegy", matchID: "m42", log});
  expect(online.gameover).toEqual({winners: ["GE"], reason: "test"});
  const local = logJsonFile(state(log), undefined);
  expect(local).toMatchObject({matchID: "local", local: true, log});
});

test("the text output ends with a newline and the JSON round-trips", () => {
  const log = [entry({id: 1})];
  expect(logTextFile(log, "en").endsWith("\n")).toBe(true);
  expect(JSON.parse(JSON.stringify(logJsonFile(state(log), "m1"))).log).toHaveLength(1);
});

test("LogExport renders both buttons only once a result exists", () => {
  const markup = renderToStaticMarkup(<LogExport G={state([])} locale="en" matchID="m42"/>);
  expect(markup).toContain('data-testid="ie-export-log-json"');
  expect(markup).toContain('data-testid="ie-export-log-text"');
  expect(markup).toContain("Export full log (JSON)");
  const running = {...state([]), result: null} as ImperialElegyState;
  expect(renderToStaticMarkup(<LogExport G={running} locale="en"/>)).toBe("");
});

test("LogExport buttons render Chinese labels", () => {
  const markup = renderToStaticMarkup(<LogExport G={state([])} locale="zh_CN"/>);
  expect(markup).toContain("导出完整日志（JSON）");
  expect(markup).toContain("导出完整日志（文本）");
});
