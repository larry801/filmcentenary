/**
 * Tabletop correction mode: the host-only state-correction moves.
 *
 * The mode deliberately leaves every rule automatic, so these tests pin the
 * contract of the escape hatch: the gate (mode + host + no live battle), the
 * validation of each field, the public audit line, derived-track recalculation,
 * and the privacy boundary around cards.
 */
import {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import {setupImperialElegy} from "./engine/setup";
import {
  parseNoGw,
  parseTabletop,
  tabletopHostOf,
  tabletopOf,
  validateIESetupData,
} from "./configuration";
import {redactForView} from "./engine/privacy";
import {tabletopActiveValue} from "./engine/tabletop";
import {
  tabletopCard,
  tabletopFlag,
  tabletopFort,
  tabletopPacification,
  tabletopPower,
  tabletopSpace,
  tabletopUnitAdd,
  tabletopUnitMove,
  tabletopUnitOwner,
  tabletopUnitRemove,
  tabletopUnitSteps,
} from "./moves";
import {ImperialElegyState} from "./types";
import {soloSetupData} from "./components/localSetup";

const ctx = (playerID: string | null = "0"): Ctx => ({
  playerID,
  random: {Die: (n: number) => ((n - 1) % 6) + 1},
  events: {
    setPhase: () => {},
    setActivePlayers: () => {},
    endGame: () => {},
    endTurn: () => {},
  },
  turn: 1,
  phase: "action",
}) as unknown as Ctx;

const fresh = (setupData: unknown = {tabletop: true, bots: ["OT"]}): ImperialElegyState => {
  const G = setupImperialElegy(ctx(), setupData);
  G.phase = "action";
  G.activePower = "GE";
  return G;
};

const lastLog = (G: ImperialElegyState) => G.log[G.log.length - 1];

const handCard = (G: ImperialElegyState): string => {
  const card = G.powers.GE.hand[0];
  if (card === undefined) throw new Error("the test needs a card in GE's hand");
  return card;
};

describe("tabletop mode configuration", () => {
  test("only a real true enables the mode", () => {
    expect(parseTabletop({tabletop: true})).toBe(true);
    expect(parseTabletop({tabletop: "true"})).toBe(false);
    expect(parseTabletop({})).toBe(false);
    expect(parseTabletop(undefined)).toBe(false);
    expect(parseNoGw({tabletop: true})).toBe(false);
  });

  test("setup stores the flag and pins the first human seat as host", () => {
    const G = fresh({tabletop: true, bots: ["UK", "OT"]});
    expect(G.tabletop).toBe(true);
    expect(G.tabletopHost).toBe("GE");
    expect(tabletopOf(G)).toBe(true);
    expect(tabletopHostOf(G)).toBe("GE");
  });

  test("a solo setup bag pins the chosen power as host, so the player may correct", () => {
    const G = setupImperialElegy(ctx(), soloSetupData("OT", "campaign", false, "normal", true));
    expect(G.tabletop).toBe(true);
    expect(tabletopHostOf(G)).toBe("OT");
    expect(tabletopPower(G, ctx("5"), "OT", "stability", 4)).toBeUndefined();
  });

  test("an ordinary match never gets the mode or the host", () => {
    const G = fresh({bots: ["OT"]});
    expect(G.tabletop).toBeUndefined();
    expect(tabletopOf(G)).toBe(false);
    expect(tabletopHostOf(G)).toBeNull();
  });

  test("the lobby validator refuses a non-boolean tabletop value", () => {
    expect(validateIESetupData({tabletop: "yes"}, 6)).toMatch(/tabletop/i);
    expect(validateIESetupData({tabletop: true}, 6)).toBeUndefined();
  });
});

describe("the correction gate", () => {
  test("all correction moves are refused outside tabletop mode", () => {
    const G = fresh({bots: ["OT"]});
    expect(tabletopPower(G, ctx(), "GE", "stability", 4)).toBe(INVALID_MOVE);
    expect(tabletopSpace(G, ctx(), "paris", "control", "FR")).toBe(INVALID_MOVE);
    expect(tabletopFlag(G, ctx(), "suezCanal", true)).toBe(INVALID_MOVE);
  });

  test("only the pinned host may correct", () => {
    const G = fresh();
    expect(tabletopPower(G, ctx("1"), "GE", "stability", 4)).toBe(INVALID_MOVE);
    expect(tabletopPower(G, ctx("0"), "GE", "stability", 4)).toBeUndefined();
  });

  test("a live battle blocks corrections", () => {
    const G = fresh();
    // The battle only needs to exist for the gate; no battle move is dispatched.
    G.battle = {kind: "land"} as unknown as ImperialElegyState["battle"];
    expect(tabletopPower(G, ctx(), "GE", "stability", 4)).toBe(INVALID_MOVE);
  });

  test("a finished match blocks corrections", () => {
    const G = fresh();
    G.result = {winners: ["GE"], reason: "test", scores: {}};
    expect(tabletopPower(G, ctx(), "GE", "stability", 4)).toBe(INVALID_MOVE);
  });
});

describe("power-display corrections", () => {
  test("stability, industry, VP and MPIT are recorded and logged", () => {
    const G = fresh();
    expect(G.powers.GE.stability).toBe(3);
    expect(tabletopPower(G, ctx(), "GE", "stability", 4)).toBeUndefined();
    expect(G.powers.GE.stability).toBe(4);
    expect(lastLog(G).key).toBe("tabletopAdjusted");
    expect(lastLog(G).args).toMatchObject({scope: "power", power: "GE", field: "stability", from: 3, to: 4});

    expect(tabletopPower(G, ctx(), "GE", "industry", 3)).toBeUndefined();
    expect(G.powers.GE.industry).toBe(3);
    expect(tabletopPower(G, ctx(), "GE", "vp", -2)).toBeUndefined();
    expect(G.powers.GE.vp).toBe(-2);
    expect(tabletopPower(G, ctx(), "GE", "mpitNeutral", 2)).toBeUndefined();
    expect(G.powers.GE.mpit.neutral).toBe(2);
    expect(tabletopPower(G, ctx(), "GE", "alliance", "taCommitted")).toBeUndefined();
    expect(G.powers.GE.alliance).toBe("taCommitted");
  });

  test("out-of-range and unknown values are refused without a write", () => {
    const G = fresh();
    const before = JSON.stringify(G.powers.GE);
    expect(tabletopPower(G, ctx(), "GE", "stability", 9)).toBe(INVALID_MOVE);
    expect(tabletopPower(G, ctx(), "GE", "stability", 2.5)).toBe(INVALID_MOVE);
    expect(tabletopPower(G, ctx(), "GE", "industry", 99)).toBe(INVALID_MOVE);
    expect(tabletopPower(G, ctx(), "GE", "alliance", "nonsense")).toBe(INVALID_MOVE);
    expect(tabletopPower(G, ctx(), "GE", "territorialKeys", 9)).toBe(INVALID_MOVE);
    expect(JSON.stringify(G.powers.GE)).toBe(before);
  });

  test("manpower is not directly editable (derived from the key track)", () => {
    const G = fresh();
    expect(tabletopPower(G, ctx(), "GE", "manpower", 9)).toBe(INVALID_MOVE);
  });
});

describe("space corrections", () => {
  test("control writes the marker, cascades the printed trio, and recomputes keys", () => {
    const G = fresh();
    // Egypt's trio is controlled by the same power (3.4.4).
    expect(tabletopSpace(G, ctx(), "egypt", "control", "FR")).toBeUndefined();
    expect(G.spaces.egypt.control).toBe("FR");
    expect(G.spaces.sinai.control).toBe("FR");
    expect(G.spaces["great-sand-sea"].control).toBe("FR");
    expect(lastLog(G).key).toBe("tabletopAdjusted");
    expect(lastLog(G).args).toMatchObject({scope: "space", space: "egypt", field: "control"});
    // Keys are derived, not hand-written: the recompute stamp proves the
    // board-reading pass ran after the correction.
    expect(G.flags.lastRecomputeTurn).toBe(G.turn);
  });

  test("occupation and influence are separate from control", () => {
    const G = fresh();
    expect(tabletopSpace(G, ctx(), "paris", "occupiedBy", "GE")).toBeUndefined();
    expect(G.spaces.paris.control).toBe("FR");
    expect(G.spaces.paris.occupiedBy).toBe("GE");
    expect(tabletopSpace(G, ctx(), "paris", "influence", "GE")).toBeUndefined();
    expect(G.spaces.paris.influence).toBe("GE");
    expect(tabletopSpace(G, ctx(), "paris", "influence", null)).toBeUndefined();
    expect(G.spaces.paris.influence).toBeNull();
  });

  test("trench line, strict neutrality, key type and home override are editable", () => {
    const G = fresh();
    expect(tabletopSpace(G, ctx(), "paris", "trenchLine", true)).toBeUndefined();
    expect(G.spaces.paris.trenchLine).toBe(true);
    expect(tabletopSpace(G, ctx(), "belgium", "strictNeutrality", true)).toBeUndefined();
    expect(G.spaces.belgium.strictNeutrality).toBe(true);
    expect(tabletopSpace(G, ctx(), "egypt", "keyTypeOverride", "colonial")).toBeUndefined();
    expect(G.spaces.egypt.keyTypeOverride).toBe("colonial");
    expect(tabletopSpace(G, ctx(), "paris", "homeOverride", "GE")).toBeUndefined();
    expect(G.spaces.paris.homeOverride).toBe("GE");
  });

  test("forts can be placed at any level and removed", () => {
    const G = fresh();
    expect(tabletopFort(G, ctx(), "paris", "FR", 2)).toBeUndefined();
    expect(G.spaces.paris.fort).toMatchObject({power: "FR", level: 2});
    expect(tabletopFort(G, ctx(), "paris", "FR", 0)).toBeUndefined();
    expect(G.spaces.paris.fort).toBeNull();
    expect(tabletopFort(G, ctx(), "paris", "FR", 4)).toBe(INVALID_MOVE);
  });

  test("pacification keeps the value and the physical marker", () => {
    const G = fresh();
    expect(tabletopPacification(G, ctx(), "paris", 2, true)).toBeUndefined();
    expect(G.spaces.paris.pacification).toBe(2);
    expect(G.spaces.paris.pacificationMarker).toBe(true);
    expect(tabletopPacification(G, ctx(), "paris", 0, false)).toBeUndefined();
    expect(G.spaces.paris.pacificationMarker).toBe(false);
    expect(lastLog(G).args).toMatchObject({scope: "pacification", space: "paris", from: 2, to: 0, marker: false});
  });
});

describe("unit corrections", () => {
  test("place, move, step, re-home and remove one counter", () => {
    const G = fresh();
    expect(tabletopUnitAdd(G, ctx(), "GE", "army", "paris", 2)).toBeUndefined();
    const unit = Object.values(G.units).find((entry) => entry.owner === "GE" && entry.kind === "army" && entry.space === "paris");
    expect(unit).toBeDefined();
    const id = unit!.id;
    expect(G.spaces.paris.units).toContain(id);

    expect(tabletopUnitMove(G, ctx(), id, "berlin")).toBeUndefined();
    expect(G.spaces.paris.units).not.toContain(id);
    expect(G.spaces.berlin.units).toContain(id);

    expect(tabletopUnitSteps(G, ctx(), id, 1)).toBeUndefined();
    expect(G.units[id].steps).toBe(1);

    expect(tabletopUnitOwner(G, ctx(), id, "FR")).toBeUndefined();
    expect(G.units[id].owner).toBe("FR");

    expect(tabletopUnitRemove(G, ctx(), id)).toBeUndefined();
    expect(G.units[id]).toBeUndefined();
    expect(G.spaces.berlin.units).not.toContain(id);
    expect(lastLog(G).key).toBe("tabletopAdjusted");
  });

  test("a reserve army placed in the holding box joins the reserve list", () => {
    const G = fresh();
    const before = G.powers.GE.reserves.length;
    expect(tabletopUnitAdd(G, ctx(), "GE", "reserveArmy", null, 2)).toBeUndefined();
    expect(G.powers.GE.reserves.length).toBe(before + 1);
    const id = G.powers.GE.reserves[G.powers.GE.reserves.length - 1];
    expect(G.units[id].space).toBeNull();
    expect(tabletopUnitMove(G, ctx(), id, "berlin")).toBeUndefined();
    expect(G.powers.GE.reserves).not.toContain(id);
    expect(G.spaces.berlin.units).toContain(id);
  });

  test("an attached elite travels with its army and is detached when the army is removed", () => {
    const G = fresh();
    expect(tabletopUnitAdd(G, ctx(), "GE", "army", "berlin", 2)).toBeUndefined();
    const army = Object.values(G.units).find((entry) => entry.owner === "GE" && entry.kind === "army" && entry.space === "berlin")!;
    expect(tabletopUnitAdd(G, ctx(), "GE", "eliteCorps", "berlin", 1)).toBeUndefined();
    const elite = Object.values(G.units).find((entry) => entry.owner === "GE" && entry.kind === "eliteCorps")!;
    elite.attachedTo = army.id;
    expect(tabletopUnitMove(G, ctx(), army.id, "paris")).toBeUndefined();
    expect(G.units[elite.id].space).toBe("paris");
    expect(tabletopUnitRemove(G, ctx(), army.id)).toBeUndefined();
    expect(G.units[elite.id].attachedTo).toBeNull();
  });

  test("single-step kinds cannot be made full", () => {
    const G = fresh();
    expect(tabletopUnitAdd(G, ctx(), "GE", "eliteCorps", "berlin", 2)).toBeUndefined();
    const elite = Object.values(G.units).find((entry) => entry.owner === "GE" && entry.kind === "eliteCorps")!;
    expect(elite.steps).toBe(1);
    expect(tabletopUnitSteps(G, ctx(), elite.id, 2)).toBe(INVALID_MOVE);
  });

  test("placing a counter bypasses the printed pool (the table is truth)", () => {
    const G = fresh();
    for (let i = 0; i < 8; i += 1) {
      expect(tabletopUnitAdd(G, ctx(), "GE", "dreadnought", "baltic-sea", 2)).toBeUndefined();
    }
    const placed = Object.values(G.units).filter((unit) => unit.owner === "GE" && unit.kind === "dreadnought");
    expect(placed.length).toBeGreaterThanOrEqual(8);
  });
});

describe("card corrections", () => {
  test("a card moves from the host's hand to the discard pile and back", () => {
    const G = fresh();
    const card = handCard(G);
    expect(tabletopCard(G, ctx(), card, "discard")).toBeUndefined();
    expect(G.powers.GE.hand).not.toContain(card);
    expect(G.discard).toContain(card);
    expect(tabletopCard(G, ctx(), card, "hand")).toBeUndefined();
    expect(G.powers.GE.hand).toContain(card);
    expect(G.discard).not.toContain(card);
  });

  test("a card in the deck can be pulled into the host's hand", () => {
    const G = fresh();
    const card = G.deck[0];
    expect(card).toBeDefined();
    expect(tabletopCard(G, ctx(), card, "hand")).toBeUndefined();
    expect(G.deck).not.toContain(card);
    expect(G.powers.GE.hand).toContain(card);
  });

  test("another seat's hand cannot be touched", () => {
    const G = fresh();
    G.powers.UK.hand.push("IE-A017");
    const foreign = "IE-A017";
    expect(tabletopCard(G, ctx(), foreign, "hand")).toBe(INVALID_MOVE);
    expect(tabletopCard(G, ctx(), foreign, "removed")).toBe(INVALID_MOVE);
  });

  test("the card identity is masked in other seats' logs", () => {
    const G = fresh();
    const card = handCard(G);
    expect(tabletopCard(G, ctx(), card, "removed")).toBeUndefined();
    const own = redactForView(G, "0");
    const other = redactForView(G, "1");
    const ownLine = own.log.find((entry) => entry.key === "tabletopAdjusted");
    const otherLine = other.log.find((entry) => entry.key === "tabletopAdjusted");
    expect(ownLine?.args?.card).toBe(card);
    expect(otherLine?.args?.card).toBe("hidden");
  });
});

describe("persistent markers", () => {
  test("a whitelisted boolean marker flips and its absence is the printed default", () => {
    const G = fresh();
    expect(tabletopFlag(G, ctx(), "suezCanal", true)).toBeUndefined();
    expect(G.persistent.suezCanal).toBe(true);
    expect(lastLog(G).args).toMatchObject({scope: "marker", marker: "suezCanal", to: true});
    expect(tabletopFlag(G, ctx(), "suezCanal", false)).toBeUndefined();
    expect(G.persistent.suezCanal).toBeUndefined();
  });

  test("power, alliance and space markers keep their type", () => {
    const G = fresh();
    expect(tabletopFlag(G, ctx(), "suezBlockedBy", "FR")).toBeUndefined();
    expect(G.persistent.suezBlockedBy).toBe("FR");
    expect(tabletopFlag(G, ctx(), "usAlliance", "teCommitted")).toBeUndefined();
    expect(G.persistent.usAlliance).toBe("teCommitted");
    expect(tabletopFlag(G, ctx(), "goe", "afghanistan")).toBeUndefined();
    expect(G.persistent.goe).toBe("afghanistan");
    expect(tabletopFlag(G, ctx(), "goe", null)).toBeUndefined();
    expect(G.persistent.goe).toBeUndefined();
  });

  test("an unlisted marker or a wrong value type is refused", () => {
    const G = fresh();
    expect(tabletopFlag(G, ctx(), "pendingMandatory", true)).toBe(INVALID_MOVE);
    expect(tabletopFlag(G, ctx(), "suezCanal", "on")).toBe(INVALID_MOVE);
    expect(tabletopFlag(G, ctx(), "suezBlockedBy", "Denmark")).toBe(INVALID_MOVE);
  });
});

describe("dispatch window", () => {
  test("the host stays dispatchable when another seat holds the impulse", () => {
    const G = fresh();
    expect(tabletopActiveValue(G, ["FR"])).toEqual({"0": "play", "2": "play"});
    const ordinary = fresh({bots: ["OT"]});
    expect(tabletopActiveValue(ordinary, ["FR"])).toEqual({"2": "play"});
  });

  test("a host seat handed to a bot does not stay dispatchable", () => {
    const G = fresh();
    G.bots = ["GE"];
    expect(tabletopActiveValue(G, ["FR"])).toEqual({"2": "play"});
  });
});

describe("the audit trail", () => {
  test("every correction is public and names the actor", () => {
    const G = fresh();
    expect(tabletopPower(G, ctx(), "GE", "vp", 5)).toBeUndefined();
    const spies = redactForView(G, "5");
    const entry = spies.log.find((line) => line.key === "tabletopAdjusted");
    expect(entry).toBeDefined();
    expect(entry?.power).toBe("GE");
    expect(entry?.args).toMatchObject({scope: "power", power: "GE", field: "vp", to: 5});
  });

  test("no correction silently bypasses the log", () => {
    const G = fresh();
    const before = G.log.length;
    tabletopSpace(G, ctx(), "paris", "control", "GE");
    tabletopPower(G, ctx(), "GE", "stability", 2);
    tabletopUnitAdd(G, ctx(), "GE", "army", "paris", 2);
    expect(G.log.length).toBe(before + 3);
  });
});
