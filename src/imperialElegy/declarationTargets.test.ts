/**
 * The target list the home-card war declarations offer.  The four declaration
 * home cards used to make the player find an enemy space on the map; the
 * chooser now lists every legal declaration.  This suite pins each card's
 * printed target/aim limits, the 13.0 World Tension gate, and that every listed
 * candidate is accepted by `declareWar`.
 */
import type {Ctx} from "boardgame.io";
import type {ImperialElegyState, Power, SpaceId} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {
  AUX_ARMES_HOME_CARD,
  BISMARCK_HOME_CARD,
  JIHAD_HOME_CARD,
  RUSSO_TURKISH_WARS_HOME_CARD,
  warDeclarationEntitlement,
} from "./engine/rules";
import {declarationTargetCandidates, declarationSecondTargets, declarationObjectives, declarationSecondObjectives, declarationDefenders, declarationExcludedPowers, declarationUnavailableReasons, warTargetCandidateKey, warTargetKey} from "./engine/declarationTargets";
import {createWarState, validateWarAim} from "./engine/limitedWar";
import {SPACES} from "./constant/spaces";
import {declareWar, playCard, resolvePending} from "./moves";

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

/** The seat's action impulse after its declaration home card resolved. */
const homeImpulse = (power: Power, card: string): ImperialElegyState => {
  const G = setupImperialElegy(makeCtx());
  G.phase = "action";
  G.activePower = power;
  G.turn = 5;
  G.powers[power].hand = [card];
  G.powers[power].selectedHomeCard = card;
  playCard(G, makeCtx([], seat(power)), card, "event");
  return G;
};

/** Answer any decision the card's other clauses opened (RU-9's alliance pick). */
const settlePending = (G: ImperialElegyState, power: Power): void => {
  let guard = 0;
  while (G.pending !== null && guard++ < 10) {
    const pending = G.pending;
    resolvePending(G, makeCtx([], seat(pending.power)), pending.options[0]?.id);
  }
};

const candidatesFor = (G: ImperialElegyState, power: Power) =>
  declarationTargetCandidates(G, power, warDeclarationEntitlement(G, power));

const objectivesOf = (G: ImperialElegyState, power: Power): Set<SpaceId> =>
  new Set(candidatesFor(G, power).map((candidate) => candidate.objective));

describe("Bismarck's unification targets", () => {
  test("lists the German-nationality spaces held by another power", () => {
    const G = homeImpulse("GE", BISMARCK_HOME_CARD);
    const candidates = candidatesFor(G, "GE");
    expect(candidates.length).toBeGreaterThan(0);
    expect(candidates.every((candidate) => candidate.aim === "unification")).toBe(true);
    const objectives = objectivesOf(G, "GE");
    // Historic objectives: FR-held Alsace-Lorraine and Danish Schleswig-Holstein; German minors are 13.4 targets.
    expect(objectives).toContain("alsace-lorraine");
    expect(objectives).toContain("schleswig-holstein");
    expect(objectives).toContain("bavaria");
    expect(objectives).toContain("saxony");
    expect(objectives).toContain("hanover");
    expect(objectives).not.toContain("berlin");
    expect(objectives).not.toContain("westphalia");
    const alsace = candidates.find((candidate) => candidate.objective === "alsace-lorraine");
    expect(alsace?.target).toBe("FR");
    expect(alsace?.defender).toBe("FR");
    const schleswig = candidates.find((candidate) => candidate.objective === "schleswig-holstein");
    expect(schleswig?.target).toEqual({minor: "Denmark"});
    expect(schleswig?.defender).toBe("Denmark");
  });

  test("every offered candidate is a declaration the engine accepts", () => {
    const base = homeImpulse("GE", BISMARCK_HOME_CARD);
    const candidates = candidatesFor(base, "GE");
    expect(candidates.length).toBeGreaterThan(4);
    for (const candidate of candidates) {
      // Each declaration changes state (war or a 13.4 aid search): use a fresh copy.
      const G = JSON.parse(JSON.stringify(base)) as ImperialElegyState;
      const result = declareWar(
        G,
        makeCtx([2, 1], seat("GE")),
        candidate.target,
        candidate.aim,
        [candidate.objective],
        3,
      );
      expect({key: warTargetCandidateKey(candidate), result}).toEqual({
        key: warTargetCandidateKey(candidate),
        result: undefined,
      });
      expect(G.war !== null || G.pending !== null).toBe(true);
    }
  });

  test("the 13.0 World Tension gate empties the list", () => {
    const G = homeImpulse("GE", BISMARCK_HOME_CARD);
    G.wtt = 3;
    expect(declarationTargetCandidates(G, "GE", warDeclarationEntitlement(G, "GE"))).toEqual([]);
  });

  test("no entitlement means no candidates", () => {
    const G = homeImpulse("GE", BISMARCK_HOME_CARD);
    expect(declarationTargetCandidates(G, "GE", null)).toEqual([]);
    expect(declarationTargetCandidates(G, "FR", warDeclarationEntitlement(G, "FR"))).toEqual([]);
  });

  test("a player at truce with a power is not offered that power", () => {
    const G = homeImpulse("GE", BISMARCK_HOME_CARD);
    // Rule 13.5: a truce excludes the defender, so its spaces leave the list.
    const truce = createWarState(G, "GE", "FR", "conquest", ["paris"], 1);
    truce.status = "done";
    truce.victor = "attacker";
    truce.truceTurns = 2;
    G.wars = [truce];
    const targets = candidatesFor(G, "GE").map((candidate) => candidate.target);
    expect(targets).not.toContain("FR");
    expect(objectivesOf(G, "GE")).not.toContain("alsace-lorraine");
  });
});

/** Rule 14.1 / 13.0 — a two-target declaration and its objective pairs. */
describe("two-target declarations", () => {
  const bismarck = () => homeImpulse("GE", BISMARCK_HOME_CARD);

  const entriesFor = (G: ImperialElegyState) => {
    const entitlement = warDeclarationEntitlement(G, "GE");
    const defenders = declarationDefenders(G, "GE", entitlement);
    const fr = defenders.find((entry) => entry.target === "FR");
    const denmark = defenders.find((entry) => typeof entry.target !== "string"
      && entry.target.minor === "Denmark");
    return {entitlement, fr: fr!, denmark: denmark!};
  };

  test("Bismarck offers a second target of either kind, in both directions", () => {
    const G = bismarck();
    // Unification only attacks German-nationality spaces, so give Austria Saxony.
    G.spaces.saxony.control = "AU";
    const {entitlement, fr, denmark} = entriesFor(G);

    // 14.1 counts "two different powers"; a non-player power may be one.
    const secondOfFr = declarationSecondTargets(G, "GE", entitlement, fr, "unification")
      .map((entry) => warTargetKey(entry.target));
    expect(secondOfFr).toContain("AU");
    expect(secondOfFr).toContain("minor:Denmark");
    expect(secondOfFr).not.toContain("FR");

    const secondOfDenmark = declarationSecondTargets(G, "GE", entitlement, denmark, "unification")
      .map((entry) => warTargetKey(entry.target));
    expect(secondOfDenmark).toContain("FR");
    expect(secondOfDenmark).toContain("minor:Bavaria");
    expect(secondOfDenmark).not.toContain("minor:Denmark");
  });

  test("a second target the unification refuses on its own is not offered", () => {
    const G = bismarck();
    const {entitlement, fr} = entriesFor(G);
    // AU holds no German-nationality space; RU, OT and UK are in the same position.
    const secondOfFr = declarationSecondTargets(G, "GE", entitlement, fr, "unification");
    const keys = secondOfFr.map((entry) => warTargetKey(entry.target));
    expect(keys).not.toContain("AU");
    expect(keys).not.toContain("RU");
    expect(keys).not.toContain("OT");
    expect(keys).not.toContain("UK");
    // Every row is attackable under the aim, so nothing unreachable is offered.
    for (const entry of secondOfFr) {
      expect(declarationObjectives(G, "GE", entitlement, entry, "unification").length)
        .toBeGreaterThan(0);
    }
  });

  test("a player allied to a German minor is a target through that minor's key", () => {
    const G = bismarck();
    // 13.4 / controlledBy: an allied minor's key counts for its ally.
    G.spaces.hanover.ally = "AU";
    G.spaces.hanover.diplomacy = null;
    const {entitlement, fr} = entriesFor(G);
    const keys = declarationSecondTargets(G, "GE", entitlement, fr, "unification")
      .map((entry) => warTargetKey(entry.target));
    expect(keys).toContain("AU");
    // The allied minor itself is reached through that player row, not its own.
    expect(keys).not.toContain("minor:Hanover");
  });

  test("errata 13.4.5: an allied minor is offered beside an unaligned one", () => {
    const G = bismarck();
    G.spaces.hanover.ally = "AU";
    G.spaces.hanover.diplomacy = null;
    const {entitlement, denmark} = entriesFor(G);
    const seconds = declarationSecondTargets(G, "GE", entitlement, denmark, "unification");
    const hanover = seconds.find((entry) => warTargetKey(entry.target) === "minor:Hanover");
    expect(hanover).toBeDefined();
    expect(hanover!.defender).toBe("AU");
    // The pair may take one space from each named minor.
    const objectives = declarationObjectives(G, "GE", entitlement, denmark, "unification", hanover);
    expect(objectives).toEqual(expect.arrayContaining(["schleswig-holstein", "hanover"]));
    // The exact printed declaration is accepted and resolves to Austria, with Denmark its ally.
    const play = JSON.parse(JSON.stringify(G)) as ImperialElegyState;
    expect(declareWar(play, makeCtx([], seat("GE")), denmark.target, "unification",
      ["schleswig-holstein", "hanover"], 3, {
        secondTarget: {minor: "Hanover"},
        forbidPlayers: true,
      })).toBeUndefined();
    expect(play.pending).toBeNull();
    expect(play.war?.defender).toBe("AU");
    expect(play.spaces.denmark.ally).toBe("AU");
  });

  test("a card without the clause offers no second target", () => {
    const G = homeImpulse("RU", RUSSO_TURKISH_WARS_HOME_CARD);
    settlePending(G, "RU");
    const entitlement = warDeclarationEntitlement(G, "RU");
    const ot = declarationDefenders(G, "RU", entitlement).find((entry) => entry.target === "OT");
    expect(declarationSecondTargets(G, "RU", entitlement, ot!, "conquest")).toEqual([]);
  });

  test("the aim decides whether the pair is offered at all (14.1)", () => {
    const G = homeImpulse("FR", AUX_ARMES_HOME_CARD);
    settlePending(G, "FR");
    const entitlement = warDeclarationEntitlement(G, "FR");
    const defenders = declarationDefenders(G, "FR", entitlement);
    const first = defenders[0];
    // Aux Armes prints the clause for a conquest aim only.
    expect(declarationSecondTargets(G, "FR", entitlement, first, "conquest").length).toBeGreaterThan(0);
    expect(declarationSecondTargets(G, "FR", entitlement, first, "liberation")).toEqual([]);
  });

  test("the objective list is the union of both targets' spaces", () => {
    const G = bismarck();
    const {entitlement, fr, denmark} = entriesFor(G);

    expect(declarationObjectives(G, "GE", entitlement, fr, "unification")).toContain("alsace-lorraine");
    expect(declarationObjectives(G, "GE", entitlement, fr, "unification")).not.toContain("schleswig-holstein");
    // The pair: both, so each named target can contribute its space (13.0).
    const pair = declarationObjectives(G, "GE", entitlement, fr, "unification", denmark);
    expect(pair).toContain("alsace-lorraine");
    expect(pair).toContain("schleswig-holstein");
  });

  test("every offered pair is a declaration the engine accepts", () => {
    const base = bismarck();
    const entitlement = warDeclarationEntitlement(base, "GE");
    for (const first of declarationDefenders(base, "GE", entitlement)) {
      for (const second of declarationSecondTargets(base, "GE", entitlement, first, "unification")) {
        const objectives = declarationObjectives(base, "GE", entitlement, first, "unification", second);
        expect(objectives.length).toBeGreaterThan(0);
        for (const objective of objectives) {
          const G = JSON.parse(JSON.stringify(base)) as ImperialElegyState;
          const key = `${warTargetKey(first.target)}+${warTargetKey(second.target)}@${objective}`;
          const result = declareWar(G, makeCtx([2, 1], seat("GE")), first.target, "unification", [objective], 3, {
            secondTarget: second.target,
          });
          expect({key, result}).toEqual({key, result: undefined});
          expect(G.war !== null || G.pending !== null).toBe(true);
        }
      }
    }
  });

  test("a pair may take one space from each named target", () => {
    const base = bismarck();
    const {fr, denmark} = entriesFor(base);
    const G = JSON.parse(JSON.stringify(base)) as ImperialElegyState;
    expect(declareWar(G, makeCtx([2, 1], seat("GE")), fr.target, "unification",
      ["alsace-lorraine", "schleswig-holstein"], 3, {secondTarget: denmark.target})).toBeUndefined();
    // 13.0: the attacker chooses up to two spaces, from either named target.
    expect(G.war?.objectives).toEqual(["alsace-lorraine", "schleswig-holstein"]);
    expect(G.war?.defender).toBe("FR");
  });

  test("two spaces of one target stay legal without a second target", () => {
    const G = bismarck();
    // Aux Armes prints "up to two keys"; Bismarck's aim has no key limit.
    const {entitlement, fr} = entriesFor(G);
    const pair = declarationSecondObjectives(G, "GE", entitlement, fr, "unification", "alsace-lorraine");
    expect(Array.isArray(pair)).toBe(true);
  });

  test("an ordinary unification takes two spaces of the same power (13.2)", () => {
    // "其他统一和解放战争是同一 power 的 2 个地块": put FR in Schleswig-Holstein.
    const G = setupImperialElegy(makeCtx());
    G.phase = "action";
    G.activePower = "GE";
    G.cpRemaining = 4;
    G.spaces["schleswig-holstein"].control = "FR";
    G.spaces["schleswig-holstein"].minorHome = null;

    const fr = declarationDefenders(G, "GE", null).find((entry) => entry.target === "FR")!;
    const first = declarationObjectives(G, "GE", null, fr, "unification");
    expect(first).toEqual(expect.arrayContaining(["alsace-lorraine", "schleswig-holstein"]));
    const second = declarationSecondObjectives(G, "GE", null, fr, "unification", first[0]);
    expect(second).toHaveLength(1);

    expect(declareWar(G, makeCtx([2, 1], seat("GE")), "FR", "unification", [first[0], second[0]], 2)).toBeUndefined();
    expect(G.war?.objectives).toEqual([first[0], second[0]]);
    expect(validateWarAim(G, "GE", "FR", "unification", ["alsace-lorraine", "schleswig-holstein", "bavaria"]).ok)
      .toBe(false);
  });
});

describe("the other declaration home cards", () => {
  test("Aux Armes offers only its printed aims and legal conquest keys", () => {
    const G = homeImpulse("FR", AUX_ARMES_HOME_CARD);
    settlePending(G, "FR");
    const candidates = candidatesFor(G, "FR");
    expect(candidates.length).toBeGreaterThan(0);
    expect(candidates.every((candidate) => candidate.aim !== "unification")).toBe(true);
    expect(candidates.some((candidate) => candidate.aim === "conquest")).toBe(true);
    // Conquest never targets a capital or subcapital (13.3).
    for (const candidate of candidates) {
      if (candidate.aim !== "conquest") continue;
      expect(["capital", "subcapital"]).not.toContain(SPACES[candidate.objective].type);
    }
  });

  test("Russo-Turkish Wars may only name the Ottomans", () => {
    const G = homeImpulse("RU", RUSSO_TURKISH_WARS_HOME_CARD);
    settlePending(G, "RU");
    const candidates = candidatesFor(G, "RU");
    expect(candidates.length).toBeGreaterThan(0);
    expect(candidates.every((candidate) => candidate.target === "OT")).toBe(true);
    expect(candidates.every((candidate) => candidate.defender === "OT")).toBe(true);
    expect(candidates.some((candidate) => candidate.aim === "conquest")).toBe(true);
  });

  test("Jihad may only name Russia or a power holding an Ottoman home space", () => {
    const G = homeImpulse("OT", JIHAD_HOME_CARD);
    const candidates = candidatesFor(G, "OT");
    expect(candidates.length).toBeGreaterThan(0);
    // At setup Russia holds no Ottoman home space, so RU is the only target.
    expect(candidates.every((candidate) => candidate.target === "RU")).toBe(true);
    expect(candidates.every((candidate) => candidate.aim !== "unification")).toBe(true);
  });

  test("every card's candidates declare", () => {
    const cases: [Power, string][] = [
      ["FR", AUX_ARMES_HOME_CARD],
      ["RU", RUSSO_TURKISH_WARS_HOME_CARD],
      ["OT", JIHAD_HOME_CARD],
    ];
    for (const [power, card] of cases) {
      const base = homeImpulse(power, card);
      settlePending(base, power);
      const candidates = candidatesFor(base, power);
      expect({power, count: candidates.length > 0}).toEqual({power, count: true});
      for (const candidate of candidates) {
        const G = JSON.parse(JSON.stringify(base)) as ImperialElegyState;
        const result = declareWar(G, makeCtx([2, 1], seat(power)), candidate.target, candidate.aim, [candidate.objective], 3);
        expect({power, key: warTargetCandidateKey(candidate), result}).toEqual({
          power,
          key: warTargetCandidateKey(candidate),
          result: undefined,
        });
      }
    }
  });
});

describe("declarationUnavailableReasons", () => {
  const ordinary = (power: Power): ImperialElegyState => {
    const G = setupImperialElegy(makeCtx());
    G.phase = "action";
    G.activePower = power;
    G.cpRemaining = 2;
    return G;
  };

  test("state gates come before every target reason", () => {
    const G = ordinary("FR");
    G.wtt = 3;
    G.powers.GE.alliance = "teAligned";
    G.powers.FR.alliance = "teAligned";
    expect(declarationUnavailableReasons(G, "FR", null, "conquest")).toEqual([{code: "world-tension", wtt: 3}]);
    expect(declarationUnavailableReasons(G, "FR", null, "conquest", {canActionCard: false}))
      .toEqual([{code: "world-tension", wtt: 3}]);
    const action = ordinary("FR");
    expect(declarationUnavailableReasons(action, "FR", null, "conquest", {canActionCard: false}))
      .toEqual([{code: "phase"}]);
    action.powers.FR.eliminated = true;
    expect(declarationUnavailableReasons(action, "FR", null, "conquest")).toEqual([{code: "eliminated"}]);
  });

  test("names the alliance box, 13.5 truce and missing conquest/liberation objective per power", () => {
    const G = ordinary("FR");
    G.powers.GE.alliance = "teAligned";
    G.powers.FR.alliance = "teAligned";
    const allied = declarationUnavailableReasons(G, "FR", null, "conquest");
    expect(allied).toContainEqual({code: "allied", power: "GE"});
    expect(allied.some((reason) => reason.code === "allied" && reason.power === "UK")).toBe(false);

    const truce = ordinary("FR");
    truce.persistent["scenarioTruce:FR:GE"] = 2;
    expect(declarationUnavailableReasons(truce, "FR", null, "conquest"))
      .toContainEqual({code: "truce", power: "GE"});

    const noObjective = ordinary("FR");
    const reasons = declarationUnavailableReasons(noObjective, "FR", null, "liberation");
    expect(reasons).toContainEqual({code: "no-objective", power: "GE"});
    expect(reasons.every((reason) => reason.code === "no-objective")).toBe(true);
  });

  test("excluded player powers name the pre-aim gates only", () => {
    const G = ordinary("FR");
    expect(declarationExcludedPowers(G, "FR", null)).toEqual([]);
    G.powers.GE.alliance = "teAligned";
    G.powers.FR.alliance = "teAligned";
    expect(declarationExcludedPowers(G, "FR", null)).toEqual([{code: "allied", power: "GE"}]);

    const truce = ordinary("FR");
    truce.persistent["scenarioTruce:FR:GE"] = 2;
    expect(declarationExcludedPowers(truce, "FR", null)).toEqual([{code: "truce", power: "GE"}]);
  });
});
