/**
 * Rule 25.3 — Italy in the Great War (Outbreak Step), plus GW #2 Major Power
 * Entry and the 26.3 Italy impulse slot.
 *
 * Neutral Italy stays out; aligned 4+ joins and 3 or less withdraws; committed
 * and blamed-incident join automatically; an un-unified Italy is untouched.
 * Italy enters under its own flag through 22.4's redeployment and its own
 * impulse slot; 25.4 grants 1 stability at 0.
 */
import type {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import type {AllianceBox, GreatWarState, ImperialElegyState, Power} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {outbreakGreatWar, applyGwKeyCapture, keyHolder} from "./engine/greatWar";
import {italianHomeKeys} from "./engine/gwMajors";
import {
  allyImpulseController,
  enterGwAlly,
  isIndependentItaly,
  italyCommander,
  majorEntryOptions,
  usAllianceBox,
} from "./engine/greatWarFlow";
import {italyAllianceBox, italyAllianceSide, planItalyOutbreak, shiftItalyToward} from "./engine/italyEntry";
import {landUnitsIn, navalUnitsIn} from "./engine/rules";
import {SPACES} from "./constant/spaces";
import {gwPass, playGwCardMove, resolvePending} from "./moves";

const makeCtx = (dice: number[] = [], playerID: string | null = "0"): Ctx => {
  let index = 0;
  return {
    playerID,
    random: {Die: (_sides: number) => dice[Math.min(index++, dice.length - 1)] ?? 3},
    events: {
      setPhase: () => undefined,
      setActivePlayers: () => undefined,
      endGame: () => undefined,
      endTurn: () => undefined,
    },
    turn: 1,
    phase: "action",
  } as unknown as Ctx;
};

const seat = (power: Power): string => String(POWERS.indexOf(power));

const gwState = (overrides: Partial<GreatWarState> = {}): GreatWarState => ({
  active: true,
  turn: 1,
  order: ["GE", "RU"],
  belligerents: ["GE", "RU"],
  neutrals: ["UK", "FR", "AU", "OT"],
  te: ["RU"],
  ta: ["GE"],
  usIn: false,
  italyIn: false,
  usStability: 3,
  usManpower: 3,
  usBudget: 4,
  italyStability: 3,
  italyManpower: 3,
  italyBudget: 2,
  trenches: {},
  lastColonialWar: null,
  victor: null,
  outbreakDone: true,
  nationalWillDone: true,
  bonusImpulses: [],
  combatCardsInFront: [],
  ...overrides,
});

/** A fresh campaign; `setAlliances` picks the alliance boxes. */
const fresh = (): ImperialElegyState => setupImperialElegy(makeCtx());

const setAlliances = (G: ImperialElegyState, boxes: Partial<Record<Power, AllianceBox>>): void => {
  for (const p of POWERS) G.powers[p].alliance = barriersDefault(p, boxes[p]);
};

const barriersDefault = (power: Power, box: AllianceBox | undefined): AllianceBox => {
  if (box !== undefined) return box;
  return power === "GE" ? "taCommitted" : power === "FR" ? "teCommitted" : "neutral";
};

/**
 * Unify Italy and choose its Alliance Track box.  The chit lives on `persistent`
 * in a real campaign (unification happens long before the war); `G.gw` is only
 * the fallback slot for a later war state.
 */
const unifiedItaly = (G: ImperialElegyState, box: AllianceBox = "neutral"): void => {
  G.persistent.italyUnified = true;
  G.flags.italyUnified = true;
  G.persistent.italyAlliance = box;
};

describe("25.3 Italy's Alliance Track chit", () => {
  test("an un-unified Italy is always in the neutral box", () => {
    const G = fresh();
    G.persistent.italyAlliance = "teCommitted";
    G.gw = gwState({italyAlliance: "teCommitted"});
    expect(italyAllianceBox(G)).toBe("neutral");
    expect(italyAllianceSide(G)).toBeNull();
  });

  test("a unified Italy keeps its box; the aligned box points at an alliance", () => {
    const G = fresh();
    unifiedItaly(G, "taAligned");
    G.gw = gwState({italyAlliance: "taAligned"});
    expect(italyAllianceBox(G)).toBe("taAligned");
    expect(italyAllianceSide(G)).toBe("ta");
    G.gw.italyAlliance = "teAligned";
    expect(italyAllianceSide(G)).toBe("te");
    G.gw.italyAlliance = "teCommitted";
    expect(italyAllianceSide(G)).toBe("te");
  });

  test("a missing box reads as neutral and junk is ignored", () => {
    const G = fresh();
    unifiedItaly(G, "neutral");
    G.gw = gwState();
    expect(italyAllianceBox(G)).toBe("neutral");
    G.gw.italyAlliance = "nonsense" as AllianceBox;
    expect(italyAllianceBox(G)).toBe("neutral");
  });

  test("GW #2's shift walks Italy neutral -> aligned -> committed", () => {
    const G = fresh();
    unifiedItaly(G, "neutral");
    expect(shiftItalyToward(G, "te")).toBe("teAligned");
    expect(shiftItalyToward(G, "te")).toBe("teCommitted");
    expect(shiftItalyToward(G, "te")).toBe("teCommitted");
    expect(shiftItalyToward(G, "ta")).toBe("teAligned");
    expect(shiftItalyToward(G, "ta")).toBe("neutral");
    expect(shiftItalyToward(G, "ta")).toBe("taAligned");
  });
});

describe("25.3 the Outbreak Step", () => {
  test("neutral: a unified Italy does not join and its slot is absent", () => {
    const G = fresh();
    setAlliances(G, {});
    unifiedItaly(G, "neutral");
    outbreakGreatWar(G, makeCtx([4]), "GE", "IE-A015");
    expect(G.gw!.italyIn).toBe(false);
    expect(G.gw!.order).not.toContain("IT");
    expect(G.gw!.belligerents).not.toContain("IT");
    expect(isIndependentItaly(G)).toBe(false);
  });

  test("aligned and 4 or more: Italy joins at once on that alliance's side", () => {
    const G = fresh();
    setAlliances(G, {});
    unifiedItaly(G, "teAligned");
    outbreakGreatWar(G, makeCtx([4]), "GE", "IE-A017");
    expect(G.gw!.italyIn).toBe(true);
    expect(G.flags.italySide).toBe("te");
    expect(isIndependentItaly(G)).toBe(true);
  });

  test("aligned and 3 or less: Italy withdraws to the neutral box", () => {
    const G = fresh();
    setAlliances(G, {});
    unifiedItaly(G, "taAligned");
    outbreakGreatWar(G, makeCtx([3]), "GE", "IE-A015");
    expect(G.gw!.italyIn).toBe(false);
    expect(G.gw!.italyAlliance).toBe("neutral");
    expect(italyAllianceBox(G)).toBe("neutral");
  });

  test("committed: Italy joins automatically without a die", () => {
    const G = fresh();
    setAlliances(G, {});
    unifiedItaly(G, "taCommitted");
    // A die of 1 would withdraw an aligned Italy; a committed one ignores it.
    outbreakGreatWar(G, makeCtx([1]), "GE", "IE-A017");
    expect(G.gw!.italyIn).toBe(true);
    expect(G.flags.italySide).toBe("ta");
  });

  test("committed to the opposing alliance of GE still joins its own side", () => {
    const G = fresh();
    setAlliances(G, {});
    unifiedItaly(G, "teCommitted");
    outbreakGreatWar(G, makeCtx([1]), "GE", "IE-A017");
    expect(G.flags.italySide).toBe("te");
    expect(G.gw!.te).not.toContain("IT");
    expect(G.gw!.belligerents).not.toContain("IT");
  });

  test("blamed by the Crisis Table result: Italy joins even from the neutral box", () => {
    const G = fresh();
    setAlliances(G, {});
    unifiedItaly(G, "neutral");
    // 25.3 blames Italy only "based on the Crisis Table Result" (23.3 naming it
    // as the bordering nation) — the inciting card alone never does.
    outbreakGreatWar(G, makeCtx([4]), "GE", "IE-A017", {
      label: "Assassination — Blame — Bordering Nation",
      blame: "IT",
      alliance: "ta",
    });
    expect(G.gw!.italyIn).toBe(true);
    expect(G.flags.italySide).toBe("ta");
    expect(G.gw!.italyAlliance).toBe("taAligned");
    expect(G.gw!.order).toContain("IT");
  });

  test("23.3: a blamed Italy joins the alliance opposing the targeted player", () => {
    const G = fresh();
    setAlliances(G, {});
    unifiedItaly(G, "neutral");
    // The target sits in TA, so the table shifts Italy into TE and it joins there
    // even though the card was played by a TA power (GE).
    outbreakGreatWar(G, makeCtx([4]), "GE", "IE-A017", {
      label: "Assassination — Blame — Bordering Nation",
      blame: "IT",
      alliance: "te",
    });
    expect(G.gw!.italyIn).toBe(true);
    expect(G.flags.italySide).toBe("te");
    expect(italyAllianceSide(G)).toBe("te");
    expect(G.gw!.ta).not.toContain("IT");
  });

  test("25.3 rolls a die only from an aligned box", () => {
    // 25.3 rolls nowhere but the aligned box; every other box must leave the
    // game's RNG stream untouched so later dice do not shift.
    const cases: {box: AllianceBox; blamed: boolean; rolls: number}[] = [
      {box: "neutral", blamed: false, rolls: 0},
      {box: "taCommitted", blamed: false, rolls: 0},
      {box: "teCommitted", blamed: false, rolls: 0},
      {box: "neutral", blamed: true, rolls: 0},
      {box: "teAligned", blamed: false, rolls: 1},
      {box: "taAligned", blamed: false, rolls: 1},
    ];
    for (const {box, blamed, rolls} of cases) {
      const G = fresh();
      unifiedItaly(G, box);
      let calls = 0;
      const plan = planItalyOutbreak(G, blamed, () => ((calls += 1), 4));
      expect(calls).toBe(rolls);
      expect(plan.roll === null).toBe(rolls === 0);
    }
    // A non-unified Italy never rolls either.
    const G = fresh();
    G.persistent.italyUnified = false;
    let calls = 0;
    expect(planItalyOutbreak(G, false, () => ((calls += 1), 4)).outcome).toBe("notUnified");
    expect(calls).toBe(0);
  });

  test("a blamed Italy the table names into the other alliance is pinned into the joining one", () => {
    // `applyBorderingChoice` shifts the chit one box toward the opposing alliance;
    // from taAligned that lands it in neutral, and 23.3's "if Italy was chosen"
    // still makes it join.  The pin is what puts the marker in TE's box rather
    // than leaving an entered Italy sitting in neutral.
    const G = fresh();
    setAlliances(G, {});
    unifiedItaly(G, "taAligned");
    outbreakGreatWar(G, makeCtx([4]), "GE", "IE-A017", {
      label: "Assassination — Blame — Bordering Nation",
      blame: "IT",
      alliance: "te",
    });
    expect(G.gw!.italyIn).toBe(true);
    expect(G.flags.italySide).toBe("te");
    expect(italyAllianceBox(G)).toBe("teAligned");
  });

  test("not blamed: a neutral Italy still stays out", () => {
    const G = fresh();
    setAlliances(G, {});
    unifiedItaly(G, "neutral");
    outbreakGreatWar(G, makeCtx([6]), "GE", "IE-A015");
    expect(G.gw!.italyIn).toBe(false);
  });

  test("an un-unified Italy is unaffected even from a committed box", () => {
    const G = fresh();
    setAlliances(G, {});
    G.persistent.italyUnified = false;
    G.gw = gwState({italyAlliance: "teCommitted", turn: 0});
    // `outbreakGreatWar` rebuilds the GW state.
    G.gw = null;
    outbreakGreatWar(G, makeCtx([6]), "GE", "IE-A017");
    expect(G.gw!.italyIn).toBe(false);
    expect(G.gw!.order).not.toContain("IT");
  });
});

describe("25.3 a joined Italy takes the field", () => {
  test("Italian armies stand in the Italian home keys and Italy holds them", () => {
    const G = fresh();
    setAlliances(G, {});
    unifiedItaly(G, "taCommitted");
    outbreakGreatWar(G, makeCtx([1]), "GE", "IE-A017");
    // Piedmont is held by Sardinia-Piedmont, so Italy takes it in its own name.
    const italianArmies = Object.values(G.units).filter((u) => u.owner === "IT" && u.kind === "italianArmy");
    expect(italianArmies.length).toBeGreaterThan(0);
    expect(landUnitsIn(G, "piedmont").some((u) => u.owner === "IT")).toBe(true);
    expect(G.spaces.piedmont.control).toBe("IT");
    expect(G.spaces.piedmont.diplomacy).toBeNull();
    expect(landUnitsIn(G, "piedmont").some((u) => u.owner === "Sardinia-Piedmont")).toBe(false);
    expect(G.spaces.lombardy.control).toBe("AU");
    expect(landUnitsIn(G, "lombardy").some((u) => u.owner === "IT")).toBe(false);
    // 22.4: three armies (Rome + two frontier) and 22.2's squadron in Naples.
    expect(italianArmies).toHaveLength(3);
    expect(landUnitsIn(G, "rome").some((u) => u.owner === "IT")).toBe(true);
    expect(Object.values(G.units).filter((u) => u.owner === "IT" && u.space === null)).toHaveLength(0);
    expect(navalUnitsIn(G, "naples").some((u) => u.owner === "IT")).toBe(true);
  });

  test("placing the presence twice does not duplicate armies", () => {
    const G = fresh();
    setAlliances(G, {});
    unifiedItaly(G, "taCommitted");
    outbreakGreatWar(G, makeCtx([1]), "GE", "IE-A017");
    const before = Object.values(G.units).filter((u) => u.owner === "IT").length;
    expect(enterGwAlly(G, makeCtx(), "IT", "ta", {independent: true}).ok).toBe(false);
    expect(Object.values(G.units).filter((u) => u.owner === "IT").length).toBe(before);
  });

  test("Italy's slot closes the GW order and its controller is a power on its side", () => {
    const G = fresh();
    setAlliances(G, {});
    unifiedItaly(G, "taCommitted");
    outbreakGreatWar(G, makeCtx([1]), "GE", "IE-A017");
    expect(G.gw!.order[G.gw!.order.length - 1]).toBe("IT");
    expect(allyImpulseController(G, "IT")).toBe(G.gw!.ta[0]);
    expect(italyCommander(G)).toBe("IT");
  });

  test("GW #2 keeps Italy under the playing power instead of the Kingdom", () => {
    const G = fresh();
    setAlliances(G, {});
    unifiedItaly(G, "teCommitted");
    G.gw = gwState({italyAlliance: "teCommitted", turn: 1, te: ["FR", "RU"], ta: ["GE"]});
    expect(enterGwAlly(G, makeCtx(), "IT", "te").ok).toBe(true);
    expect(isIndependentItaly(G)).toBe(false);
    expect(italyCommander(G)).toBe(G.gw!.te[0]);
  });

  test("25.4: an Italy joining at 0 stability gains 1", () => {
    const G = fresh();
    setAlliances(G, {});
    unifiedItaly(G, "taCommitted");
    G.gw = gwState({italyAlliance: "taCommitted", italyStability: 0, turn: 0});
    G.gw.italyIn = false;
    // GW #2 cannot bring in a major with no stability left...
    unifiedItaly(G, "teCommitted");
    G.gw.italyAlliance = "teCommitted";
    expect(majorEntryOptions(G, "FR")).not.toContain("IT");
    // ...and 25.3's own entry applies 25.4 to a track that starts at 0.
    G.persistent.italyAlliance = "teCommitted";
    G.gw.active = false;
    outbreakGreatWar(G, makeCtx([1]), "GE", "IE-A015");
    expect(G.gw!.italyStability).toBe(3);
  });
});

describe("25.3 with GW #2 Major Power Entry", () => {
  test("GW #2 cannot be played on GW turn 0 even when Italy stayed out of the war", () => {
    const G = fresh();
    setAlliances(G, {});
    unifiedItaly(G, "neutral");
    // A015 Shifting Alliances is not a "Blame" row, so 25.3 leaves Italy out.
    outbreakGreatWar(G, makeCtx([4, 3]), "GE", "IE-A015");
    expect(G.gw!.italyIn).toBe(false);
    expect(G.gw!.turn).toBe(0);
    expect(majorEntryOptions(G, G.gw!.ta[0])).toEqual([]);
    G.gw!.turn = 1;
    expect(majorEntryOptions(G, G.gw!.ta[0])).toContain("IT");
    G.persistent.italyUnified = false;
    // 22.2: the flag mirrors the marker; an un-unified save carries neither.
    delete G.flags.italyUnified;
    expect(majorEntryOptions(G, G.gw!.ta[0])).not.toContain("IT");
  });

  test("GW #2 is refused on turn 0; from turn 1 a 1–3 has no effect and a 4–6 shifts Italy in and joins", () => {
    const G = fresh();
    setAlliances(G, {});
    unifiedItaly(G, "neutral");
    outbreakGreatWar(G, makeCtx([4, 3]), "GE", "IE-A015");
    const ta = G.gw!.ta[0];
    G.powers[ta].gwCard = "IE-GW-02";

    // Printed "Cannot be played on GW turn 0."
    expect(playGwCardMove(G, makeCtx([4], seat(ta)), "event")).toBe(INVALID_MOVE);
    expect(G.powers[ta].gwCard).toBe("IE-GW-02");

    G.gw!.turn = 1;
    // 1–3: "otherwise no effect" — Italy neither shifts nor joins.
    const onePlay = makeCtx([3], seat(ta));
    const r = playGwCardMove(G, onePlay, "event");
    expect(r).toBeUndefined();
    expect(G.pending?.options.map((o) => o.id)).toContain("IT");
    const italyOption = G.pending!.options.find((o) => o.id === "IT")!;
    expect(italyOption.label).toBe("Italy (in neutral box; joins on 4–6 by shifting into the chosen alliance)");
    expect(italyOption.labelZh).toBe("意大利（中立框；掷出 4–6 并转入所选同盟即参战）");
    const usOption = G.pending!.options.find((o) => o.id !== "IT")!;
    expect(usOption).toBeTruthy();
    expect(usOption.label).toBe("United States (now neutral box)");
    expect(usOption.labelZh).toBe("美国（当前 中立框）");
    expect(resolvePending(G, makeCtx([3], seat(ta)), "IT")).toBeUndefined();
    expect(G.gw!.italyAlliance).toBe("neutral");
    expect(G.gw!.italyIn).toBe(false);

    // A later play with a 4–6 shifts and joins Italy.
    G.gw!.turn = 2;
    G.powers[ta].gwCard = "IE-GW-02";
    expect(playGwCardMove(G, makeCtx([4], seat(ta)), "event")).toBeUndefined();
    expect(resolvePending(G, makeCtx([4], seat(ta)), "IT")).toBeUndefined();
    expect(G.gw!.italyIn).toBe(true);
    expect(G.flags.italySide).toBe("ta");
    // A 4-6 shifts neutral Italy into the chosen alliance's aligned box and joins
    // under the player's, not its own, control.
    expect(G.gw!.italyAlliance).toBe("taAligned");
    expect(isIndependentItaly(G)).toBe(false);
    expect(G.gw!.order).toContain("IT");
  });

  test("GW #2's Italy die gates both the shift and entry even from an aligned box", () => {
    const G = fresh();
    setAlliances(G, {});
    unifiedItaly(G, "neutral");
    outbreakGreatWar(G, makeCtx([4, 3]), "GE", "IE-A015");
    const ta = G.gw!.ta[0];
    // Place Italy in the chosen side's aligned box while still outside the war.
    G.gw!.italyAlliance = "taAligned";
    G.gw!.turn = 1;
    G.powers[ta].gwCard = "IE-GW-02";
    expect(playGwCardMove(G, makeCtx([2], seat(ta)), "event")).toBeUndefined();
    expect(resolvePending(G, makeCtx([2], seat(ta)), "IT")).toBeUndefined();
    // A 1–3 from the chosen aligned box does not promote Italy or join the war.
    expect(G.gw!.italyAlliance).toBe("taAligned");
    expect(G.gw!.italyIn).toBe(false);

    // A 4–6 does join — and the marker must sit in the side it fights for, so an
    // Italy aligned to the other alliance is pinned into the entering one.
    G.gw!.italyAlliance = "teAligned";
    G.powers[ta].gwCard = "IE-GW-02";
    expect(playGwCardMove(G, makeCtx([5], seat(ta)), "event")).toBeUndefined();
    expect(resolvePending(G, makeCtx([5], seat(ta)), "IT")).toBeUndefined();
    expect(G.gw!.italyIn).toBe(true);
    expect(G.flags.italySide).toBe("ta");
    expect(italyAllianceSide(G)).toBe("ta");
    const entry = G.log.filter((entry) => entry.key === "gwMajorEntry").at(-1);
    expect(entry?.args?.from).toBe("teAligned");
    expect(entry?.args?.to).toBe("taAligned");
  });

  test("the US path is unchanged: it shifts one box and joins at committed", () => {
    const G = fresh();
    setAlliances(G, {});
    unifiedItaly(G, "neutral");
    outbreakGreatWar(G, makeCtx([4, 3]), "GE", "IE-A015");
    const ta = G.gw!.ta[0];
    G.gw!.turn = 2;
    G.powers[ta].gwCard = "IE-GW-02";
    expect(majorEntryOptions(G, ta)).toEqual(["IT", "US"]);
    expect(playGwCardMove(G, makeCtx([2], seat(ta)), "event")).toBeUndefined();
    expect(resolvePending(G, makeCtx([2], seat(ta)), "US")).toBeUndefined();
    expect(usAllianceBox(G)).toBe("taAligned");
    expect(G.gw!.usIn).toBe(false);
  });

  test("GW #2 cannot be played on turn 0 when 25.3 already settled Italy", () => {
    const G = fresh();
    setAlliances(G, {});
    unifiedItaly(G, "taCommitted");
    outbreakGreatWar(G, makeCtx([1]), "GE", "IE-A017");
    expect(G.gw!.italyIn).toBe(true);
    G.powers[G.gw!.ta[0]].gwCard = "IE-GW-02";
    expect(playGwCardMove(G, makeCtx([3], seat(G.gw!.ta[0])), "event")).toBe(INVALID_MOVE);
  });
});

describe("an entered Italy acts on its own impulse", () => {
  test("Italy's impulse is handed to a power on its side with the Italian budget", () => {
    const G = fresh();
    setAlliances(G, {});
    unifiedItaly(G, "taCommitted");
    outbreakGreatWar(G, makeCtx([1]), "GE", "IE-A017");
    G.gw!.order = [G.gw!.ta[0], "IT"];
    G.gw!.belligerents = [G.gw!.ta[0]];
    G.phase = "gwManeuver";
    G.activePower = G.gw!.ta[0];
    G.turnIndex = 0;
    const ctx = makeCtx([1], seat(G.gw!.ta[0]));
    expect(gwPass(G, ctx)).toBeUndefined();
    expect(G.flags.gwAllyImpulse).toBe("IT");
    expect(G.activePower).toBe(G.gw!.ta[0]);
    expect(G.gw!.italyBudget).toBe(2);
    expect(G.spaces).toBeDefined();
  });
});

describe("the map knows the Italian home keys", () => {
  test("Piedmont, Tuscany and Naples are the Italian home keys, not Lombardy", () => {
    expect(SPACES.piedmont.flashpoints).toContain("italy");
    expect(SPACES.tuscany.flashpoints).toContain("italy");
    expect(SPACES.naples.flashpoints).toContain("italy");
    expect(SPACES.lombardy.home).toBe("AU");
  });

  test("25.3 grants a fresh Italian budget when Italy joins on its own", () => {
    const G = fresh();
    setAlliances(G, {});
    unifiedItaly(G, "taCommitted");
    outbreakGreatWar(G, makeCtx([1]), "GE", "IE-A017");
    expect(G.gw!.italyBudget).toBe(2);
  });

  test("an independent Italy's keys belong to the Kingdom, not to a player", () => {
    const G = fresh();
    setAlliances(G, {});
    unifiedItaly(G, "taCommitted");
    outbreakGreatWar(G, makeCtx([1]), "GE", "IE-A015");
    // 25.3 gives Piedmont to Italy itself: no player owns it (30.0, 32.2).
    expect(G.spaces.piedmont.control).toBe("IT");
    const ta = G.gw!.ta[0];
    expect(keyHolder(G, "piedmont")).toBeNull();
    expect(applyGwKeyCapture(G, "piedmont", null, ta)).toEqual({loser: 0, captor: 0});
    expect(G.gw!.italyStability).toBe(3);
    expect(italyCommander(G)).toBe("IT");
    expect(italianHomeKeys()).toContain("piedmont");
  });
});
