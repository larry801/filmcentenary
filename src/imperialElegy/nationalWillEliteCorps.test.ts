/**
 * 25.6 / 25.6.1 — the National Will Step.
 *
 * Two rule details the engine used to miss:
 *  - the EC "is attached to (and likewise deployed with) reserve armies in
 *    players' reserve armies holding box" (25.6).  A box EC must not be a
 *    deployable box resident of its own (it is not a reserve army), and when
 *    its host deploys it must travel along;
 *  - the bands key on the VP total, which 25.5 says "can be modified by their
 *    current stability".  The threshold therefore reads the stability-adjusted
 *    total without banking the stability VP (7.1: the penalty applies at
 *    scoring only).
 */
import type {Ctx} from "boardgame.io";
import type {ImperialElegyState, Power} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {placeUnit} from "./engine/effects";
import {deployableReserveIds} from "./engine/effects";
import {outbreakGreatWar} from "./engine/greatWar";
import {performGwManeuver} from "./engine/greatWarFlow";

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

const fresh = (): ImperialElegyState => setupImperialElegy(makeCtx());

const geEliteCorps = (G: ImperialElegyState) =>
  Object.values(G.units).filter((unit) => unit.owner === "GE" && unit.kind === "eliteCorps");

/**
 * Run the outbreak with GE/FR committed (so 25.2 needs no die roll) and an
 * empty GE NG deck, so 25.5 neither tops up nor scores: the National Will
 * thresholds then read the VP the test set.
 */
const outbreakWithVp = (G: ImperialElegyState, vp: number, stability: number): void => {
  G.powers.GE.alliance = "taCommitted";
  G.powers.FR.alliance = "teCommitted";
  for (const power of POWERS) {
    if (power !== "GE" && power !== "FR") G.powers[power].alliance = "neutral";
  }
  G.powers.GE.vp = vp;
  G.powers.GE.stability = stability;
  G.powers.GE.goals = [];
  G.powers.GE.goalDeck = [];
  G.pending = null;
  outbreakGreatWar(G, makeCtx([3]), "GE", "incident");
};

describe("25.6 — the band reads the stability-adjusted VP total", () => {
  test("3 VP at stability 1 is an adjusted total of 2: no EC", () => {
    const G = fresh();
    const before = geEliteCorps(G).length;
    outbreakWithVp(G, 3, 1);
    // genericStability[1] prints -1 VP, so 3 + (-1) = 2 is below the 3 band.
    expect(geEliteCorps(G)).toHaveLength(before);
    // The VP itself is not re-banked: 7.1 applies the penalty at scoring.
    expect(G.powers.GE.vp).toBe(3);
  });

  test("4 VP at stability 1 is an adjusted total of 3: exactly one EC", () => {
    const G = fresh();
    const before = geEliteCorps(G).length;
    outbreakWithVp(G, 4, 1);
    expect(geEliteCorps(G)).toHaveLength(before + 1);
    expect(G.powers.GE.vp).toBe(4);
  });

  test("5 VP at stability 1 is an adjusted total of 4: one EC, no track boost", () => {
    const G = fresh();
    const industry = G.powers.GE.industry;
    outbreakWithVp(G, 5, 1);
    // genericStability[1] prints -1 VP, so 5 + (-1) = 4 reaches the 3 band
    // (one EC) but not the 5 band (the first track boost).
    expect(G.powers.GE.stability).toBe(1);
    expect(G.powers.GE.industry).toBe(industry);
    expect(G.log.some((entry) => entry.key === "boostReserveArmy" && entry.power === "GE")).toBe(false);
  });
});

describe("25.6 — the EC attaches to a reserve army in the box", () => {
  test("a non-UK EC is attached to the box reserve and is not a box resident itself", () => {
    const G = fresh();
    const reserve = G.powers.GE.reserves[0];
    expect(reserve).toBeTruthy();
    outbreakWithVp(G, 4, 1);

    const gained = geEliteCorps(G).filter((unit) => unit.space === null || unit.space === undefined);
    expect(gained).toHaveLength(1);
    expect(gained[0].attachedTo).toBe(reserve);
    // The EC is a dependent counter, never a reserve-army box entry.
    expect(G.powers.GE.reserves).not.toContain(gained[0].id);
    // And it is not offered as a deploy choice of its own.
    expect(deployableReserveIds(G, "GE")).not.toContain(gained[0].id);
  });

  test("the attached EC deploys together with its host army", () => {
    const G = fresh();
    const reserve = G.powers.GE.reserves[0];
    outbreakWithVp(G, 4, 1);
    const ec = geEliteCorps(G).find((unit) => unit.attachedTo === reserve)!;
    expect(ec).toBeTruthy();

    G.phase = "gwManeuver";
    G.activePower = "GE";
    G.turnIndex = 0;
    G.powers.GE.gwBudget = 6;
    G.pending = null;
    const result = performGwManeuver(G, makeCtx(), {kind: "deploy", power: "GE", space: "berlin"});
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.message);

    expect(G.units[reserve].space).toBe("berlin");
    expect(G.units[ec.id].space).toBe("berlin");
    expect(G.units[ec.id].attachedTo).toBe(reserve);
    expect(result.unitIds).toEqual(expect.arrayContaining([reserve, ec.id]));
    expect(G.spaces.berlin.units).toEqual(expect.arrayContaining([reserve, ec.id]));
  });
});

describe("25.6 — a bonus army from a maxed boost is a deployable box resident", () => {
  test("the box lists it for deploy while the attached EC stays out of the choices", () => {
    const G = fresh();
    const bonus = placeUnit(G, "GE", "army", null, 1);
    G.powers.GE.reserves.push(bonus.id);
    const ec = placeUnit(G, "GE", "eliteCorps", null, 1, {attachedTo: bonus.id});
    G.powers.GE.reserves.push(ec.id);

    const list = deployableReserveIds(G, "GE");
    expect(list).toContain(bonus.id);
    expect(list).not.toContain(ec.id);
  });
});

describe("25.6.1 — the UK EC goes to an on-map army, never the box", () => {
  const maxedUk = (G: ImperialElegyState): void => {
    G.powers.UK.vp = 9;
    G.powers.UK.stability = 6;
    G.powers.UK.industry = 7;
    G.powers.UK.manpower = 3;
  };

  test("the UK keeps an empty holding box and an EC on an on-map army", () => {
    const G = fresh();
    maxedUk(G);
    G.powers.GE.alliance = "taCommitted";
    G.powers.UK.alliance = "teCommitted";
    for (const power of POWERS) {
      if (power !== "GE" && power !== "UK") G.powers[power].alliance = "neutral";
    }
    G.pending = null;
    outbreakGreatWar(G, makeCtx([3]), "GE", "incident");

    expect(G.powers.UK.reserves).toHaveLength(0);
    const ec = Object.values(G.units).find((unit) => unit.owner === "UK" && unit.kind === "eliteCorps");
    expect(ec).toBeTruthy();
    expect(ec!.space).toBe("london");
    expect(ec!.attachedTo).toBeTruthy();
  });
});

describe("25.6 — no host means no counter", () => {
  test("a power with no box reserve and no army logs the unhosted case instead of a dangling counter", () => {
    const G = fresh();
    // Remove AU's armies and reserve armies; keep the seat itself.
    for (const [id, unit] of Object.entries(G.units)) {
      if (unit.owner === "AU" && (unit.kind === "army" || unit.kind === "reserveArmy")) {
        if (unit.space) G.spaces[unit.space].units = G.spaces[unit.space].units.filter((x) => x !== id);
        delete G.units[id];
      }
    }
    G.powers.AU.reserves = [];
    G.powers.AU.vp = 4;
    G.powers.AU.stability = 3;
    G.powers.AU.goals = [];
    G.powers.AU.goalDeck = [];
    G.pending = null;
    outbreakGreatWar(G, makeCtx([3]), "AU", "incident");

    expect(Object.values(G.units).some((unit) => unit.owner === "AU" && unit.kind === "eliteCorps"))
      .toBe(false);
    expect(G.log.some((entry) => entry.key === "nationalWillEcUnhosted" && entry.power === "AU")).toBe(true);
  });
});
