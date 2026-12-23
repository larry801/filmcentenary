/**
 * The roll-notice table and its pure selectors.  The board renders these through
 * `RollNoticeModal` (four keys) and the toast hook (the rest); here only the
 * classification, the audience rule and the watermark selection are fixed.
 */
import {
  GOD_SAVE_TSRR_KEY,
  EXCLUDED_ROLL_KEYS,
  ROLL_NOTICES,
  latestRollToastAfter,
  pickRollModal,
  rollNoticeAudience,
  rollNoticeDetails,
  rollNoticeOf,
  rollNoticeTitle,
  rollToastNotice,
  type RollLogEntry,
} from "./rollNotice";

const entry = (over: Partial<RollLogEntry>): RollLogEntry => ({
  id: 1, key: "auCitizenshipRoll", power: "AU",
  args: {nationality: "Hungarians", roll: 4, needed: 3, success: true},
  ...over,
});

describe("which roll raises what", () => {
  test("the four bought-or-lost rolls are dialogs", () => {
    for (const key of ["auCitizenshipRoll", GOD_SAVE_TSRR_KEY, "italyOttomanWar", "gwMajorEntry"]) {
      expect(ROLL_NOTICES[key]?.form).toBe("modal");
    }
  });

  test("the ordinary rolls are toasts", () => {
    for (const key of [
      "auUnstable", "harshTermsShift", "gwMinorJoined", "gwMinorDeclined",
      "stabilityOrCardBackfire", "navalInterception", "navalAvoidance", "impulsiveRuler",
      "minorAidRoll", "gwItalyOutbreak", "gwAllianceRoll", "acwRoll", "colonialWar", "crisisRoll",
    ]) {
      expect(ROLL_NOTICES[key]?.form).toBe("toast");
    }
  });

  test("a key that already has its own dialog raises no notice", () => {
    for (const key of EXCLUDED_ROLL_KEYS) expect(rollNoticeOf(entry({key}))).toBeNull();
    expect(rollNoticeOf(entry({key: "cardPlayed", args: {}}))).toBeNull();
  });

  test("lines that did not roll a die are skipped", () => {
    // GW #2's US half shifts a box and logs `roll: null`.
    expect(rollNoticeOf(entry({key: "gwMajorEntry", power: "GE", args: {major: "US", roll: null}}))).toBeNull();
    // Italy–Ottoman war's two non-dice results.
    expect(rollNoticeOf(entry({key: "italyOttomanWar", args: {result: "alliedNeutral"}}))).toBeNull();
    expect(rollNoticeOf(entry({key: "italyOttomanWar", args: {result: "treatedAs5"}}))).toBeNull();
    // 23.5's "no legal alliance" line logs `roll: 0, impossible: true`.
    expect(rollNoticeOf(entry({key: "crisisRoll", args: {roll: 0, impossible: true}}))).toBeNull();
    // 8.2's deterministic chit shift is not a roll.
    expect(rollNoticeOf(entry({key: "allianceShifted", args: {random: false, roll: null}}))).toBeNull();
    expect(rollNoticeOf(entry({key: "allianceShifted", args: {random: true, roll: 5}}))?.form).toBe("toast");
  });
});

describe("who hears a roll", () => {
  test("the rolling seat hears its own line", () => {
    expect(rollNoticeAudience(entry({power: "AU"}), "AU")).toBe("self");
  });

  test("another seat's line stays in the log", () => {
    expect(rollNoticeAudience(entry({power: "AU"}), "GE")).toBe("none");
    expect(rollNoticeAudience(entry({power: "AU"}), null)).toBe("none");
  });

  test("a line logged without a power was rolled for the table", () => {
    expect(rollNoticeAudience(entry({key: "acwRoll", power: undefined}), "GE")).toBe("table");
    expect(rollNoticeAudience(entry({key: "acwRoll", power: undefined}), null)).toBe("table");
  });
});

describe("selection over the log", () => {
  const log = (): RollLogEntry[] => [
    entry({id: 1, power: "AU"}),
    entry({id: 2, key: "gwMinorJoined", power: "GE", args: {space: "belgium", roll: 5}},
    ),
    entry({id: 3, key: "acwRoll", power: undefined, args: {roll: 4, drm: 2, total: 6, independent: true}}),
    entry({id: 4, power: "AU", args: {roll: 2, needed: 5, success: false}}),
  ];

  test("the toast is the newest qualifying toast above the watermark", () => {
    expect(latestRollToastAfter(log(), 0, "GE")?.id).toBe(3);
    expect(latestRollToastAfter(log(), 3, "GE")).toBeNull();
    // The ACW line is the table's; AU's own toast entry would be the modal at 1/4.
    expect(latestRollToastAfter(log(), 0, "AU")?.power).toBeUndefined();
  });

  test("the modal is the oldest unanswered modal entry (rolls read in order)", () => {
    expect(pickRollModal(log(), 0, "AU")?.id).toBe(1);
    expect(pickRollModal(log(), 1, "AU")?.id).toBe(4);
    expect(pickRollModal(log(), 4, "AU")).toBeNull();
    expect(pickRollModal(log(), 0, "GE")).toBeNull();
  });

  test("a mount sees no backlog: the watermark starts at the log's newest id", () => {
    const entries = log();
    const newest = entries.reduce((max, item) => Math.max(max, item.id), 0);
    expect(pickRollModal(entries, newest, "AU")).toBeNull();
    expect(latestRollToastAfter(entries, newest, "GE")).toBeNull();
  });
});

describe("copy", () => {
  test("the toast is the table's heading over the entry's own sentence", () => {
    const notice = rollToastNotice(entry({id: 9, power: "AU"}), "zh_CN");
    expect(notice.title).toBe("扩大公民权");
    expect(notice.body).toBe("奥匈帝国为匈牙利争取完整公民权掷出 4（需要 3）：成功。");
    expect(notice.tone).toBe("info");
    // The notice carries its own log line, so the toast can jump back to it.
    expect(notice.logEntryId).toBe(9);
  });

  test("the dialog names the nationality, the die, the threshold and the outcome", () => {
    const rows = rollNoticeDetails(entry({}), "zh_CN");
    expect(rows).toEqual([
      {label: "骰点", value: "4"},
      {label: "需要", value: "3+"},
      {label: "民族", value: "匈牙利"},
      {label: "结果", value: "取得完整公民权"},
    ]);
  });

  test("the stability sacrifice is spelled out when it was paid", () => {
    const rows = rollNoticeDetails(entry({args: {nationality: "Hungarians", roll: 2, needed: 1, success: true, stabilitySpent: true}}), "en");
    expect(rows).toContainEqual({label: "Stability", value: "-1 for +2 DRM"});
  });

  test("God Save the Tsar, the Ottoman war and GW #2 each report their own outcome", () => {
    expect(rollNoticeDetails(entry({key: GOD_SAVE_TSRR_KEY, args: {roll: 3, complete: true}}), "zh_CN"))
      .toEqual([{label: "骰点", value: "3"}, {label: "结果", value: "铁路建成"}]);
    expect(rollNoticeDetails(entry({key: "italyOttomanWar", args: {result: "lost", roll: 3, drm: 0}}), "zh_CN"))
      .toEqual([
        {label: "修正后骰值", value: "3"},
        {label: "修正", value: "无"},
        {label: "结果", value: "意大利失败"},
      ]);
    expect(rollNoticeDetails(entry({key: "gwMajorEntry", args: {major: "IT", roll: 5, box: "neutral", entered: true}}), "zh_CN"))
      .toEqual([{label: "骰点", value: "5"}, {label: "结果", value: "意大利参战"}]);
  });

  test("the heading falls back to a plain die for an unknown key", () => {
    expect(rollNoticeTitle(entry({key: "someNewRoll"}), "zh_CN")).toBe("掷骰");
  });
});
