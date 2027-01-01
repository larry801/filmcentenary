/**
 * Non-Austrian war-settlement ordering: the immediate (explicit choices) and
 * interactive paths must apply the same 16.x/33.x/17.0 sequence, preconditions
 * must run before any side effect, and an agreed binding treaty must survive
 * into settlement.
 */
import type {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import type {ImperialElegyState, Power, TreatyChoice} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {createWarState} from "./engine/limitedWar";
import {placeUnit} from "./engine/effects";
import {declinePending, proposeWarPeace, resolvePending, resolveWar} from "./moves";

const makeCtx = (playerID: string | null = "0", dice: number[] = []): Ctx => {
  let index = 0;
  return {
    playerID,
    random: {
      Die: () => dice[Math.min(index++, dice.length - 1)] ?? 2,
      Shuffle: (items: unknown[]) => items,
    },
    events: {
      setPhase: () => undefined,
      setActivePlayers: () => undefined,
      endGame: () => undefined,
      endTurn: () => undefined,
    },
    turn: 1,
    phase: "wartime",
  } as unknown as Ctx;
};

const seat = (power: Power): string => String(POWERS.indexOf(power));
const fresh = (): ImperialElegyState => setupImperialElegy(makeCtx());

/** Answer every pending prompt with the least committing legal choice. */
const finishPrompts = (G: ImperialElegyState): void => {
  for (let guard = 0; guard < 30 && G.pending !== null; guard += 1) {
    const pending = G.pending;
    const ctx = makeCtx(seat(pending.power));
    let preferred: string | undefined;
    if (pending.kind === "warPeace") preferred = "accept";
    else if (pending.kind === "auUnstable") preferred = "marker";
    else if (pending.kind === "germanConfederation") preferred = "decline";
    else if (pending.kind === "demobilizationFreeAction") {
      preferred = pending.options.find((entry) => entry.id === "done")?.id;
    } else {
      preferred = pending.options.find((entry) => entry.id === "done")?.id ??
        pending.options[0]?.id;
    }
    const result = preferred === undefined
      ? INVALID_MOVE
      : resolvePending(G, ctx, preferred);
    if (result === INVALID_MOVE) {
      const declined = declinePending(G, ctx);
      if (declined === INVALID_MOVE) throw new Error(`stuck on ${pending.kind}`);
    }
  }
};

describe("war settlement ordering", () => {
  test("33.5 Second Rome sees a treaty cession consistently in immediate and interactive settlement", () => {
    const build = (): ImperialElegyState => {
      const G = fresh();
      G.phase = "wartime";
      G.activePower = "RU";
      G.pending = null;
      G.spaces.istanbul.control = "OT";
      G.spaces.istanbul.occupiedBy = "RU";
      const war = createWarState(G, "RU", "OT", "conquest", ["istanbul"], 2);
      war.status = "victory";
      war.passed = ["RU", "OT"];
      war.attackerAllies = ["UK"];
      war.defenderMinors = [];
      war.attackerMinors = [];
      G.war = war;
      return G;
    };
    const choice: TreatyChoice = {
      option: "territorialCession", spaces: ["istanbul"], beneficiary: "UK",
    };

    const immediate = build();
    expect(resolveWar(immediate, makeCtx(seat("RU")), [choice])).toBeUndefined();
    finishPrompts(immediate);
    expect(immediate.spaces.istanbul.control).toBe("UK");
    expect(immediate.persistent.otCapital).toBeUndefined();
    expect(immediate.log.some((entry) => entry.key === "secondRome")).toBe(false);

    const interactive = build();
    expect(resolveWar(interactive, makeCtx(seat("RU")))).toBeUndefined();
    expect(interactive.pending?.kind).toBe("treatyOption");
    const cession = interactive.pending!.options.find((entry) => entry.id.startsWith("territorialCession@UK"));
    expect(cession).toBeDefined();
    expect(resolvePending(interactive, makeCtx(seat("RU")), cession!.id)).toBeUndefined();
    if (interactive.pending?.kind === "treatySpace") {
      const space = interactive.pending.options.find((entry) => entry.id === "istanbul") ?? interactive.pending.options[0];
      expect(resolvePending(interactive, makeCtx(seat("RU")), space.id)).toBeUndefined();
    }
    finishPrompts(interactive);
    expect(interactive.spaces.istanbul.control).toBe("UK");
    expect(interactive.persistent.otCapital).toBeUndefined();
    expect(interactive.log.some((entry) => entry.key === "secondRome")).toBe(false);
  });

  test("33.5 Second Rome applies when Russia takes Istanbul by cession, not when the pre-treaty board is read first", () => {
    const build = (): ImperialElegyState => {
      const G = fresh();
      G.phase = "wartime";
      G.activePower = "RU";
      G.pending = null;
      G.spaces.istanbul.control = "OT";
      G.spaces.istanbul.occupiedBy = null;
      const war = createWarState(G, "RU", "OT", "conquest", ["istanbul"], 2);
      war.status = "victory";
      war.passed = ["RU", "OT"];
      war.attackerAllies = [];
      war.defenderMinors = [];
      war.attackerMinors = [];
      war.peace = {kind: "negotiated", conceding: "defender"};
      G.war = war;
      return G;
    };
    const choice: TreatyChoice = {option: "territorialCession", spaces: ["istanbul"]};

    const immediate = build();
    expect(resolveWar(immediate, makeCtx(seat("RU")), [choice])).toBeUndefined();
    finishPrompts(immediate);
    expect(immediate.spaces.istanbul.control).toBe("RU");
    expect(immediate.persistent.otCapital).toBe("ankara");
    expect(immediate.log.some((entry) => entry.key === "secondRome")).toBe(true);

    const interactive = build();
    expect(resolveWar(interactive, makeCtx(seat("RU")))).toBeUndefined();
    expect(interactive.pending?.kind).toBe("treatyOption");
    const cession = interactive.pending!.options.find((entry) => entry.id.startsWith("territorialCession"));
    expect(cession).toBeDefined();
    expect(resolvePending(interactive, makeCtx(seat("RU")), cession!.id)).toBeUndefined();
    if (interactive.pending?.kind === "treatySpace") {
      const space = interactive.pending.options.find((entry) => entry.id === "istanbul") ?? interactive.pending.options[0];
      expect(resolvePending(interactive, makeCtx(seat("RU")), space.id)).toBeUndefined();
    }
    finishPrompts(interactive);
    expect(interactive.spaces.istanbul.control).toBe("RU");
    expect(interactive.persistent.otCapital).toBe("ankara");
    expect(interactive.log.some((entry) => entry.key === "secondRome")).toBe(true);
  });

  test("an over-count explicit settlement rejects the move before victory effects, war-end characteristics or post-war draws", () => {
    const G = fresh();
    G.phase = "wartime";
    G.activePower = "GE";
    G.pending = null;
    G.powers.FR.government = "secondEmpire";
    G.powers.FR.stability = 5;
    G.spaces["alsace-lorraine"].occupiedBy = "GE";
    const war = createWarState(G, "GE", "FR", "conquest", ["alsace-lorraine"], 2);
    war.status = "maneuver";
    war.passed = ["GE", "FR"];
    war.postWarDraws = ["UK"];
    G.war = war;
    const ukHandBefore = G.powers.UK.hand.length;

    // A normal victory allows one pick; two choices must leave the war untouched.
    const tooMany: TreatyChoice[] = [
      {option: "territorialCession", spaces: ["alsace-lorraine"]},
      {option: "warReparations", target: "FR"},
    ];
    expect(resolveWar(G, makeCtx(seat("GE")), tooMany)).toBe(INVALID_MOVE);
    expect(G.war).toBe(war);
    expect(war.victor).toBeNull();
    expect(war.status).toBe("maneuver");
    expect(G.powers.FR.government).toBe("secondEmpire");
    expect(G.flags.frLostWarTurn).toBeUndefined();
    expect(G.powers.UK.hand.length).toBe(ukHandBefore);
    expect(G.log.some((entry) => entry.key === "warSettlementIssues")).toBe(false);

    // A valid retry settles once and draws the post-war card only once.
    expect(resolveWar(G, makeCtx(seat("GE")), [{option: "territorialCession", spaces: ["alsace-lorraine"]}])).toBeUndefined();
    finishPrompts(G);
    expect(G.war).toBeNull();
    expect(G.powers.FR.government).toBe("thirdRepublic");
    expect(G.flags.frLostWarTurn).toBe(G.turn);
    expect(G.powers.UK.hand.length).toBe(ukHandBefore + 1);
  });

  test("explicit settlement applies the victory outcome before war-end characteristics", () => {
    const G = fresh();
    G.phase = "wartime";
    G.activePower = "GE";
    G.pending = null;
    G.powers.FR.government = "secondEmpire";
    G.powers.FR.stability = 5;
    placeUnit(G, "GE", "army", "paris", 2);
    G.spaces.paris.occupiedBy = "GE";
    const war = createWarState(G, "GE", "FR", "conquest", ["alsace-lorraine"], 2);
    war.status = "victory";
    war.passed = ["GE", "FR"];
    G.war = war;

    expect(resolveWar(G, makeCtx(seat("GE")), [])).toBeUndefined();
    finishPrompts(G);
    expect(G.powers.FR.government).toBe("thirdRepublic");
    expect(G.powers.FR.stability).toBe(4);
    const victoryLog = G.log.findIndex((entry) => entry.key === "warVictory");
    const republicLog = G.log.findIndex((entry) => entry.key === "frThirdRepublic");
    expect(victoryLog).toBeGreaterThanOrEqual(0);
    expect(republicLog).toBeGreaterThan(victoryLog);
  });

  test("an invalid explicit treaty choice is rejected as a whole before any side effect", () => {
    const build = (): ImperialElegyState => {
      const G = fresh();
      G.phase = "wartime";
      G.activePower = "GE";
      G.pending = null;
      G.powers.FR.government = "secondEmpire";
      G.powers.FR.stability = 5;
      // GE holds the objective by control, not by occupying a French home.
      G.spaces["alsace-lorraine"].control = "GE";
      G.spaces["alsace-lorraine"].occupiedBy = null;
      const war = createWarState(G, "GE", "FR", "conquest", ["alsace-lorraine"], 2);
      war.status = "maneuver";
      war.passed = ["GE", "FR"];
      war.postWarDraws = ["UK"];
      G.war = war;
      return G;
    };
    const invalidChoices: TreatyChoice[] = [
      {option: "territorialCession", spaces: ["paris"]},
      {option: "realignment", minor: "Bavaria", target: "FR"},
      {option: "warReparations", target: "FR"},
      {option: "righteousDefense", space: "paris"},
    ];
    for (const choice of invalidChoices) {
      const G = build();
      const war = G.war!;
      const ukHandBefore = G.powers.UK.hand.length;
      const frMarkersBefore = G.powers.FR.cardMarkers;
      expect(resolveWar(G, makeCtx(seat("GE")), [choice])).toBe(INVALID_MOVE);
      expect(G.war).toBe(war);
      expect(war.status).toBe("maneuver");
      expect(war.victor).toBeNull();
      expect(war.treaties).toEqual([]);
      expect(G.wars).toHaveLength(0);
      expect(G.powers.FR.government).toBe("secondEmpire");
      expect(G.powers.FR.cardMarkers).toBe(frMarkersBefore);
      expect(G.flags.frLostWarTurn).toBeUndefined();
      expect(G.powers.UK.hand.length).toBe(ukHandBefore);
    }
  });

  test("a duplicate explicit option in a multi-pick settlement rejects the whole move", () => {
    const G = fresh();
    G.phase = "wartime";
    G.activePower = "GE";
    G.pending = null;
    G.powers.FR.government = "secondEmpire";
    G.powers.FR.stability = 5;
    placeUnit(G, "GE", "army", "paris", 2);
    G.spaces.paris.occupiedBy = "GE";
    const war = createWarState(G, "GE", "FR", "conquest", ["alsace-lorraine"], 2);
    war.status = "maneuver";
    war.passed = ["GE", "FR"];
    war.postWarDraws = ["UK"];
    G.war = war;
    const ukHandBefore = G.powers.UK.hand.length;
    const frMarkersBefore = G.powers.FR.cardMarkers;
    const geMarkersBefore = G.powers.GE.cardMarkers;

    const duplicate: TreatyChoice[] = [
      {option: "warReparations", target: "FR"},
      {option: "warReparations", target: "FR"},
    ];
    expect(resolveWar(G, makeCtx(seat("GE")), duplicate)).toBe(INVALID_MOVE);
    expect(G.war).toBe(war);
    expect(war.victor).toBeNull();
    expect(war.treaties).toEqual([]);
    expect(G.spaces.paris.control).toBe("FR");
    expect(G.powers.GE.cardMarkers).toBe(geMarkersBefore);
    expect(G.powers.FR.cardMarkers).toBe(frMarkersBefore);
    expect(G.powers.FR.government).toBe("secondEmpire");
    expect(G.flags.frLostWarTurn).toBeUndefined();
    expect(G.powers.UK.hand.length).toBe(ukHandBefore);
  });

  test("33.1 German Confederation keeps the war open until answered in explicit settlement too", () => {
    const G = fresh();
    G.phase = "wartime";
    G.activePower = "GE";
    G.pending = null;
    G.spaces.bavaria.control = "Bavaria";
    G.spaces.bavaria.ally = "GE";
    placeUnit(G, "Bavaria", "army", "bavaria", 2);
    const war = createWarState(G, "GE", "AU", "unification", ["bavaria"], 2);
    war.status = "maneuver";
    war.passed = ["GE", "AU"];
    G.war = war;

    expect(resolveWar(G, makeCtx(seat("GE")), [])).toBeUndefined();
    expect(G.pending?.kind).toBe("germanConfederation");
    expect(G.war).toBe(war);
    expect(G.phase).toBe("wartime");

    expect(resolvePending(G, makeCtx(seat("GE")), "decline")).toBeUndefined();
    expect(G.war).toBeNull();
    expect(G.phase).toBe("action");
    finishPrompts(G);
  });

  test("the Balance of Power draw prompt runs after the victory outcome and treaties, identically in both paths", () => {
    const build = (): {G: ImperialElegyState; stability: number} => {
      const G = fresh();
      G.phase = "wartime";
      G.activePower = "GE";
      G.pending = null;
      G.powers.FR.stability = 5;
      placeUnit(G, "GE", "army", "paris", 2);
      G.spaces.paris.occupiedBy = "GE";
      const war = createWarState(G, "GE", "FR", "conquest", ["alsace-lorraine"], 2);
      war.status = "victory";
      war.passed = ["GE", "FR"];
      war.attackerAllies = ["UK"];
      war.defenderAllies = ["AU", "RU"];
      war.postWarDraws = ["UK", "AU", "RU"];
      war.postWarDrawCandidates = ["AU", "RU"];
      G.war = war;
      return {G, stability: G.powers.GE.stability};
    };

    const explicit = build();
    expect(resolveWar(explicit.G, makeCtx(seat("GE")), [])).toBeUndefined();
    expect(explicit.G.pending?.context?.special).toBe("balanceOfPowerDraw");
    expect(explicit.G.war?.victor).toBe("attacker");
    expect(explicit.G.war?.victoryPrimary).toBe("major");
    expect(explicit.G.powers.GE.stability).toBe(explicit.stability + 1);

    const interactive = build();
    expect(resolveWar(interactive.G, makeCtx(seat("GE")))).toBeUndefined();
    expect(interactive.G.pending?.kind).toBe("treatyOption");
    expect(resolvePending(interactive.G, makeCtx(seat("GE")), "done")).toBeUndefined();
    expect(interactive.G.pending?.context?.special).toBe("balanceOfPowerDraw");
    expect(interactive.G.war?.victor).toBe("attacker");
    expect(interactive.G.war?.victoryPrimary).toBe("major");
    expect(interactive.G.powers.GE.stability).toBe(interactive.stability + 1);

    expect(resolvePending(explicit.G, makeCtx(seat("UK")), "AU")).toBeUndefined();
    expect(resolvePending(interactive.G, makeCtx(seat("UK")), "AU")).toBeUndefined();
    finishPrompts(explicit.G);
    finishPrompts(interactive.G);
    expect(explicit.G.war).toBeNull();
    expect(interactive.G.war).toBeNull();
    expect(explicit.G.wars.at(-1)?.postWarDraws).toEqual(["UK", "AU"]);
    expect(interactive.G.wars.at(-1)?.postWarDraws).toEqual(["UK", "AU"]);
  });

  test("16.1.4 a binding righteousDefense agreement keeps its named space", () => {
    const G = fresh();
    G.phase = "wartime";
    G.activePower = "FR";
    G.pending = null;
    const war = createWarState(G, "GE", "FR", "conquest", ["alsace-lorraine"], 2);
    war.status = "maneuver";
    war.passed = ["GE", "FR"];
    G.war = war;
    G.spaces.prussia.occupiedBy = "FR";
    G.spaces.prussia.control = "GE";

    expect(
      proposeWarPeace(G, makeCtx(seat("FR")), "negotiated", "attacker", "righteousDefense", ["prussia"]),
    ).toBeUndefined();
    expect(resolvePending(G, makeCtx(seat("GE")), "accept")).toBeUndefined();
    finishPrompts(G);
    expect(G.war).toBeNull();
    expect(G.wars.at(-1)?.treaties).toContain("righteousDefense");
    expect(G.spaces.prussia.control).toBe("FR");
    expect(G.log.some((entry) => entry.key === "warSettlementIssues")).toBe(false);
  });

  test("16.1.4 an agreed treaty option 16.2 cannot apply is refused at proposal time", () => {
    const G = fresh();
    G.phase = "wartime";
    G.activePower = "GE";
    G.pending = null;
    const war = createWarState(G, "GE", "FR", "conquest", ["alsace-lorraine"], 2);
    war.status = "maneuver";
    war.passed = ["GE", "FR"];
    G.war = war;

    // No occupied French home for war reparations, and no minor for realignment.
    expect(proposeWarPeace(G, makeCtx(seat("GE")), "negotiated", "defender", "warReparations")).toBe(INVALID_MOVE);
    expect(proposeWarPeace(G, makeCtx(seat("GE")), "negotiated", "defender", "realignment")).toBe(INVALID_MOVE);
    expect(G.pending).toBeNull();
    expect(G.war).toBe(war);
    expect(war.peace).toBeUndefined();
  });

  test("resolveWar refuses to settle while a battle is still open", () => {
    const G = fresh();
    G.phase = "wartime";
    G.activePower = "GE";
    G.pending = null;
    G.powers.FR.government = "secondEmpire";
    G.powers.FR.stability = 5;
    G.spaces["alsace-lorraine"].occupiedBy = "GE";
    const war = createWarState(G, "GE", "FR", "conquest", ["alsace-lorraine"], 2);
    war.status = "maneuver";
    war.passed = ["GE", "FR"];
    war.postWarDraws = ["UK"];
    G.war = war;
    G.battle = {id: "open-battle"} as never;
    const ukHandBefore = G.powers.UK.hand.length;

    expect(resolveWar(G, makeCtx(seat("GE")), [])).toBe(INVALID_MOVE);
    expect(resolveWar(G, makeCtx(seat("GE")))).toBe(INVALID_MOVE);
    expect(G.war).toBe(war);
    expect(war.victor).toBeNull();
    expect(war.status).toBe("maneuver");
    expect(G.powers.FR.government).toBe("secondEmpire");
    expect(G.flags.frLostWarTurn).toBeUndefined();
    expect(G.powers.UK.hand.length).toBe(ukHandBefore);

    // Once the battle closes, the same all-passed boundary settles normally.
    G.battle = null;
    expect(resolveWar(G, makeCtx(seat("GE")), [])).toBeUndefined();
    finishPrompts(G);
    expect(G.war).toBeNull();
    expect(G.powers.FR.government).toBe("thirdRepublic");
  });
});
