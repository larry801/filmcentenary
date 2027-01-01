/**
 * Multi-stage prompt stack hygiene for side-effect decisions (33.4 AU Unstable
 * Situation) and end-phase suspensions: an open `auUnstable` prompt is never
 * overwritten by a later colonial/neutral/demobilization stage, and 20.8's
 * independence stability loss pauses the remaining end-phase steps until AU
 * answers.
 */
import type {Ctx} from "boardgame.io";
import {GreatWarState, ImperialElegyState, Power, POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {SPACES as SPACES_MAP} from "./constant/spaces";
import {placeUnit} from "./engine/effects";
import {changeStability} from "./engine/rules";
import {
  POLITICAL_PRESSURE_KEY,
  POLITICAL_PRESSURE_TURN_KEY,
  resolveGwWinter,
} from "./engine/greatWarFlow";
import {beginEndPhase, resolvePending} from "./moves";

const makeCtx = (playerID: string, dice: number[] = [1]): Ctx => {
  let index = 0;
  return {
    playerID,
    random: {
      Die: () => dice[Math.min(index++, dice.length - 1)] ?? 1,
      Number: (max: number) => 1,
      Shuffle: (arr: unknown[]) => arr,
    },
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

const seatCtx = (power: Power, dice: number[] = [1]): Ctx =>
  makeCtx(String(POWERS.indexOf(power)), dice);

const gwBase = (): ImperialElegyState => {
  const G = setupImperialElegy(makeCtx("0"));
  const gw: GreatWarState = {
    active: true,
    turn: 2,
    order: ["FR", "GE"],
    belligerents: ["FR", "GE"],
    neutrals: [],
    te: ["FR"],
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
  } as GreatWarState;
  G.gw = gw;
  G.phase = "gwWinter";
  G.pending = null;
  G.pendingStack = [];
  G.powers.AU.stability = 4;
  G.powers.AU.rights = [];
  G.powers.AU.hand = ["IE-A018", "IE-A019"];
  G.powers.AU.selectedHomeCard = null;
  return G;
};

describe("GW winter auUnstable side-effect prompt", () => {
  test("a pressured AU's failed 33.4 roll survives into neutral entry and resolves before winter closes", () => {
    const G = gwBase();
    G.gw!.te = ["FR"];
    G.gw!.ta = ["GE", "AU"];
    G.gw!.belligerents = ["FR", "GE", "AU"];
    G.gw!.neutrals = ["OT"];
    // Place an AU army adjacent to a hostile FR army so AU is pressured and made no land attack.
    placeUnit(G, "AU", "army", "vienna", 2);
    const viennaNeighbours = require("./constant/spaces").neighboursOf("vienna");
    const enemySpace = viennaNeighbours.find((id: string) => SPACES_MAP[id]?.type !== "navalBox") ?? "prague";
    placeUnit(G, "FR", "army", enemySpace, 2);
    G.persistent[POLITICAL_PRESSURE_KEY] = "AU";
    G.persistent[POLITICAL_PRESSURE_TURN_KEY] = G.gw!.turn;

    const res = resolveGwWinter(G, {...makeCtx("0", [1]), phase: "gwWinter"} as Ctx, {promptChoices: true});
    expect(res.ok).toBe(true);
    if (!res.ok) throw new Error(res.message);
    expect(G.pending?.kind).toBe("auUnstable");
    expect(G.pending?.power).toBe("AU");
    expect(res.turnAfter).toBe(res.turnBefore);
    expect(G.phase).toBe("gwWinter");

    // While auUnstable is open, winter retry and unrelated answers cannot close winter.
    expect(resolvePending(G, seatCtx("AU", [1, 1]), "marker")).toBeUndefined();
    expect(G.powers.AU.cardMarkers).toBe(-1);
    // OT is the remaining neutral: its entry prompt (or winter completion) follows cleanly.
    let guard = 0;
    while (G.pending !== null) {
      expect(++guard).toBeLessThan(20);
      expect(G.pending.kind).not.toBe("auUnstable");
      const pick = G.pending.options.find((o) => o.id === "done" || o.id === "stay") ?? G.pending.options[0];
      const seat = String(POWERS.indexOf(G.pending.power));
      expect(resolvePending(G, makeCtx(seat, [1]), pick.id)).toBeUndefined();
    }
    expect(G.pending).toBeNull();
    expect(G.pendingStack).toEqual([]);
    expect(G.gw!.turn).toBe(3);
    expect(G.phase).toBe("gwPlanning");
  });
});


  test("a colonial choice suspends beneath an open auUnstable instead of replacing it", () => {
    const seqs = [[1, 1, 1, 1], [6, 1, 6, 1], [2, 6, 2, 6], [5, 2, 5, 2]];
    let sawStacked = false;
    for (const seq of seqs) {
      const H = gwBase();
      H.gw!.te = ["FR"];
      H.gw!.ta = ["GE", "AU"];
      H.gw!.belligerents = ["FR", "GE", "AU"];
      placeUnit(H, "FR", "army", "vienna", 2);
      const adj = require("./constant/spaces").neighboursOf("vienna").find((id: string) => SPACES_MAP[id as keyof typeof SPACES_MAP]?.type !== "navalBox") as never;
      placeUnit(H, "GE", "army", adj, 2);
      // Put an AU army in Africa so AU can hold a colonial loss candidate.
      for (const id of Object.keys(H.spaces)) {
        const def = SPACES_MAP[id as keyof typeof SPACES_MAP];
        if (def?.submap === "africa" && def.type !== "navalBox") {
          placeUnit(H, "AU", "army", id as never, 2);
          break;
        }
      }
      H.persistent[POLITICAL_PRESSURE_KEY] = "AU";
      H.persistent[POLITICAL_PRESSURE_TURN_KEY] = H.gw!.turn;
      const res = resolveGwWinter(H, {...makeCtx("0", seq), phase: "gwWinter"} as Ctx, {promptChoices: true});
      if (res.ok && H.pending?.kind === "auUnstable" && H.pendingStack.some((p) => p.kind.startsWith("gwColonial"))) {
        sawStacked = true;
        const auPromptId = H.pending.id;
        // Answer auUnstable first: the suspended colonial prompt becomes current.
        expect(resolvePending(H, seatCtx("AU", [1]), "marker")).toBeUndefined();
        expect(H.pending?.kind.startsWith("gwColonial")).toBe(true);
        expect(H.pending?.id).not.toBe(auPromptId);
        let guard = 0;
        while (H.pending !== null) {
          expect(++guard).toBeLessThan(40);
          const p = H.pending;
          const pick = p.options.find((o) => o.id === "skip" || o.id === "done" || o.id === "stay") ?? p.options[0];
          expect(resolvePending(H, seatCtx(p.power, [1]), pick.id)).toBeUndefined();
        }
        expect(H.pendingStack).toEqual([]);
        expect(H.phase === "gwPlanning" || H.phase === "gameOver").toBe(true);
        break;
      }
    }
    expect(sawStacked).toBe(true);
  });

describe("20.8 end-phase independence stability loss", () => {
  test("an AU controller's WoI independence pauses later end-phase steps until auUnstable is answered", () => {
    const G = setupImperialElegy(makeCtx("0", [1]));
    G.scenario = "campaign";
    G.turn = 1;
    G.phase = "diplomacy";
    G.pending = null;
    G.pendingStack = [];
    // Remove fort choices and reserve choices so 20.1/20.5 do not pre-empt 20.8 in this fixture.
    for (const power of POWERS) {
      G.powers[power].flags.noBuildArmiesThisImpulse = true;
      G.powers[power].reserves = Array.from({length: 20}, (_, i) => `res-${power}-${i}`);
      for (const state of Object.values(G.spaces)) {
        if (state.fort?.power === power) state.fort.level = 3;
      }
      G.powers[power].alliance = "neutral";
      G.powers[power].mpit = {te: 0, ta: 0, neutral: 1};
    }
    G.powers.AU.stability = 4;
    G.powers.AU.rights = [];
    G.powers.AU.hand = ["IE-A018", "IE-A019"];
    G.powers.AU.flags.savedCards = "IE-A018,IE-A019";
    G.powers.AU.selectedHomeCard = null;
    // Deterministic AU roll failure: rights 0 and die 1 (< 6).
    const st = G.spaces.scotland;
    st.control = "AU";
    st.occupiedBy = null;
    st.diplomacy = null;
    st.ally = null;
    st.rebellion = {minor: "Scots", step: 1, units: []} as unknown as typeof st.rebellion;
    // Turn 1 scenario bloodAndIron for GE is in its deck in campaign; keep GE deck without NG-08 here so 20.11 does not also prompt.
    G.powers.GE.goalDeck = G.powers.GE.goalDeck.filter((id) => id !== "NG-08");

    beginEndPhase(G, makeCtx("0", [1]));
    expect(G.pending?.kind).toBe("auUnstable");
    // 20.11/20.12 must NOT have run: turn has not advanced, ng draw has not run.
    expect(G.turn).toBe(1);
    expect(G.flags.turnEnded).toBeUndefined();
    expect(G.endPhase).toBeDefined();

    // AU answers marker: end phase resumes and advances the turn once.
    expect(resolvePending(G, seatCtx("AU", [1]), "marker")).toBeUndefined();
    expect(G.powers.AU.cardMarkers).toBe(-1);
    expect(G.pending).toBeNull();
    expect(G.pendingStack).toEqual([]);
    expect(G.endPhase).toBeUndefined();
    expect(G.turn).toBe(2);
    expect(G.flags.turnEnded).toBe(1);
  });

  test("changeStability keeps an already-open decision current instead of opening auUnstable over it", () => {
    const G = setupImperialElegy(makeCtx("0", [1]));
    G.powers.AU.stability = 3;
    G.powers.AU.rights = [];
    G.powers.AU.hand = ["IE-A018"];
    // Simulate a prompt already open (e.g. inside a resolver) — changeStability takes its fallback.
    G.pending = {
      id: "existing",
      createdAt: 1,
      kind: "allianceTie",
      power: "FR",
      prompt: "existing",
      options: [{id: "a", label: "a"}],
      blocking: true,
    };
    changeStability(G, "AU", -1, makeCtx("3", [1]));
    expect(G.pending?.id).toBe("existing");
    expect(G.pendingStack).toEqual([]);
  });
});

describe("17.0 demobilization vs 33.4 auUnstable", () => {
  test("settling a war where AU loses Vienna keeps AU's prompt until answered, then opens 17.0 free actions", async () => {
    const {resolveWar} = await import("./moves");
    const {createWarState} = await import("./engine/limitedWar");
    const G = setupImperialElegy(makeCtx("0", [1]));
    G.phase = "action";
    G.activePower = "GE";
    G.cpRemaining = 0;
    G.pending = null;
    G.pendingStack = [];
    G.powers.AU.stability = 3;
    G.powers.AU.rights = [];
    G.powers.AU.hand = ["IE-A018", "IE-A019"];
    G.powers.AU.selectedHomeCard = null;
    G.spaces.bohemia.occupiedBy = "GE";
    G.spaces.vienna.occupiedBy = "GE";
    const war = createWarState(G, "GE", "AU", "conquest", ["bohemia"], 2);
    war.status = "victory";
    G.war = war;

    expect(resolveWar(G, makeCtx("0", [1]), [])).toBeUndefined();
    // 33.4 opens during settlement; 17.0's demobilization prompt suspends beneath it, never overwrites it.
    expect(G.pending?.kind).toBe("auUnstable");
    expect(G.pendingStack.some((p) => p.kind === "demobilizationFreeAction")).toBe(true);

    expect(resolvePending(G, seatCtx("AU", [1, 1]), "marker")).toBeUndefined();
    expect(G.pending?.kind).toBe("demobilizationFreeAction");
    expect(G.pending?.power).toBe("GE");
    expect(G.pendingStack).toEqual([]);

    // Finish the free-action chain cleanly.
    let guard = 0;
    while (G.pending !== null) {
      expect(++guard).toBeLessThan(20);
      const p = G.pending;
      expect(p.kind).toBe("demobilizationFreeAction");
      expect(resolvePending(G, seatCtx(p.power, [1]), "done")).toBeUndefined();
    }
    expect(G.phase).toBe("action");
  });

  test("a mandatory event discarded for 33.4 over a settlement prompt triggers when the stack closes", async () => {
    const {resolveWar} = await import("./moves");
    const {createWarState} = await import("./engine/limitedWar");
    const G = setupImperialElegy(makeCtx("0", [1]));
    G.phase = "wartime";
    G.activePower = "GE";
    G.pending = null;
    G.pendingStack = [];
    G.powers.AU.stability = 3;
    G.powers.AU.rights = [];
    // Mandatory A016 "Liberal Reforms": discarding it must still trigger 9.1.4.
    G.powers.AU.hand = ["IE-A016"];
    G.powers.AU.selectedHomeCard = null;
    G.spaces.bohemia.occupiedBy = "GE";
    G.spaces.vienna.occupiedBy = "GE";
    const war = createWarState(G, "GE", "AU", "conquest", ["bohemia"], 2);
    war.status = "victory";
    G.war = war;

    expect(resolveWar(G, makeCtx("0", [1]))).toBeUndefined();
    expect(G.pending?.kind).toBe("auUnstable");
    expect(G.pendingStack.some((p) => p.kind === "treatyOption")).toBe(true);
    expect(G.powers.AU.flags.noBuildArmiesThisImpulse).toBeUndefined();

    // 33.4 random discard hits the only hand card while the treaty chooser is suspended beneath.
    expect(resolvePending(G, seatCtx("AU", [1]), "discard")).toBeUndefined();
    expect(G.pending?.kind).toBe("treatyOption");
    expect(G.flags.mandatoryDiscardQueue).toBe("AU:IE-A016");

    let guard = 0;
    while (G.pending !== null) {
      expect(++guard).toBeLessThan(30);
      const p = G.pending;
      const preferred = p.options.find((entry) => entry.id === "done")?.id ?? p.options[p.options.length - 1].id;
      expect(resolvePending(G, seatCtx(p.power, [1]), preferred)).toBeUndefined();
    }
    // 9.1.4: the queued mandatory event resolves once no decision remains, instead of being stranded.
    expect(G.flags.mandatoryDiscardQueue).toBeUndefined();
    expect(G.powers.AU.flags.noBuildArmiesThisImpulse).toBe(true);
  });
});
