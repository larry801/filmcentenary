/**
 * 19.10's assault target and 19.1's interception port once read only the alliance
 * boxes (`friendlySpace`, which deliberately ignores an ally's marker).  Three
 * consequences, all fixed by `warSideFriendlySpace` / the strict garrison rule:
 *
 *   - an allied minor's own port was not "friendly", so a two-landing force could
 *     assault it and record an occupation on the minor's home key;
 *   - a war ally whose chit never moved (14.2.1 Balance of Power leaves the UK, and
 *     everyone who joined it, neutral) could not intercept from its own port;
 *   - a lone non-player defender (15.4.2) had no controller, so its port was not an
 *     enemy port at all and could be neither assaulted nor read as hostile.
 *
 * 19.2's Gibraltar crossing reads the same alliance-box answer and is fixed with it.
 *
 * A neutral power's port is neither, and 19.10 offers an assault only against an
 * enemy port.
 */
import type {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import type {ImperialElegyState, Power, WarState} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {placeUnit} from "./engine/effects";
import {landUnitsIn, warSideFriendlySpace, spaceHostileTo} from "./engine/rules";
import {crossesHostileGibraltar, planNavalMove} from "./engine/navalMovement";
import {amphibiousAssault, amphibiousAssaultCheck, navalInterceptCheck} from "./moves";

const makeCtx = (playerID: string): Ctx => ({
  playerID,
  random: {Die: () => 3},
  events: {setPhase: () => undefined, setActivePlayers: () => undefined, endGame: () => undefined, endTurn: () => undefined},
  turn: 1,
  phase: "action",
} as unknown as Ctx);

const seat = (power: Power): string => String(POWERS.indexOf(power));

/** A wartime board with no units of its own, so fixtures place exactly what they test. */
const fresh = (): ImperialElegyState => {
  const G = setupImperialElegy(makeCtx(seat("UK")));
  G.phase = "action";
  G.activePower = "UK";
  G.cpRemaining = 6;
  G.pending = null;
  G.battle = null;
  G.gw = null;
  for (const state of Object.values(G.spaces)) {
    state.units = [];
    state.ally = null;
    state.influence = null;
    state.occupiedBy = null;
  }
  G.units = {};
  return G;
};

const warState = (overrides: Partial<WarState> = {}): WarState => ({
  attacker: "UK", defender: "GE", attackerAllies: [], defenderAllies: [], attackerMinors: [], defenderMinors: [],
  warAim: "conquest", objectives: [], status: "maneuver", budgets: {UK: 6, GE: 6}, initiative: ["UK", "GE"],
  treaties: [], victor: null, truceTurns: 2, passed: [], startedTurn: 1,
  ...overrides,
} as unknown as WarState);

/** Brittany is an FR port on the North Atlantic; put one UK army afloat beside it. */
const assaultSetup = (): {G: ImperialElegyState; army: string} => {
  const G = fresh();
  G.spaces.brittany.control = "FR";
  G.spaces["north-atlantic"].control = null;
  const army = placeUnit(G, "UK", "army", "north-atlantic", 2).id;
  return {G, army};
};

describe("19.10 an allied minor's port is not an enemy port", () => {
  test("an allied minor's own port cannot be assaulted", () => {
    const G = fresh();
    G.war = warState({attackerMinors: ["Japan"]});
    G.spaces.japan.control = "Japan";
    G.spaces.japan.ally = "UK";
    G.spaces["pacific-ocean"].control = null;
    placeUnit(G, "Japan", "army", "japan", 2);
    const army = placeUnit(G, "UK", "army", "pacific-ocean", 2).id;

    expect(warSideFriendlySpace(G, "UK", "japan")).toBe(true);
    expect(amphibiousAssaultCheck(G, "UK", "pacific-ocean", "japan", [army])).toMatchObject({
      ok: false,
      reason: "target-friendly",
    });
    expect(amphibiousAssault(G, makeCtx(seat("UK")), "pacific-ocean", "japan", [army])).toBe(INVALID_MOVE);
    // The minor keeps its home key: no occupation was recorded on the ally.
    expect(G.spaces.japan.occupiedBy).toBeNull();
    expect(landUnitsIn(G, "japan").map((unit) => unit.owner)).toEqual(["Japan"]);
  });
});

describe("19.2/19.1 a war ally whose chit never moved (14.2.1)", () => {
  /**
   * Balance of Power: the UK enters a war without shifting, and the same is true of
   * every player that joined it.  `allied` reads the boxes, so it says false here;
   * the war's own sides say true.
   */
  const balanceOfPowerSetup = (): {G: ImperialElegyState; army: string} => {
    const G = fresh();
    G.war = warState({attacker: "FR", defender: "UK", defenderAllies: ["AU"]});
    // The FR player is the mover in this fixture, so it owns the active impulse.
    G.activePower = "FR";
    G.powers.FR.alliance = "teAligned";
    G.powers.UK.alliance = "neutral";
    G.powers.AU.alliance = "neutral";
    // Croatia is AU's Adriatic port; the UK army sails from the same box.
    G.spaces.croatia.control = "AU";
    G.spaces["western-mediterranean"].control = null;
    placeUnit(G, "AU", "squadron", "croatia", 2);
    const army = placeUnit(G, "UK", "army", "western-mediterranean", 2).id;
    return {G, army};
  };

  test("the war's sides make a neutral-chit ally friendly", () => {
    const {G} = balanceOfPowerSetup();
    expect(warSideFriendlySpace(G, "UK", "croatia")).toBe(true);
    expect(warSideFriendlySpace(G, "AU", "croatia")).toBe(true);
    expect(warSideFriendlySpace(G, "FR", "croatia")).toBe(false);
  });

  test("19.10: a war ally's port cannot be assaulted", () => {
    const {G, army} = balanceOfPowerSetup();
    G.activePower = "UK";
    expect(amphibiousAssaultCheck(G, "UK", "western-mediterranean", "croatia", [army])).toMatchObject({
      ok: false,
      reason: "target-friendly",
    });
    expect(amphibiousAssault(G, makeCtx(seat("UK")), "western-mediterranean", "croatia", [army])).toBe(INVALID_MOVE);
    expect(G.spaces.croatia.occupiedBy).toBeNull();
  });

  test("19.1: a war ally may intercept from its own port", () => {
    const {G} = balanceOfPowerSetup();
    // The UK keeps a squadron in the ally's port; it is the interceptor.
    placeUnit(G, "UK", "squadron", "croatia", 2);
    // Stage the move the interception answers: FR sails into the box.
    G.log.push({key: "navalMove", turn: G.turn, power: "FR", args: {to: "western-mediterranean"}} as never);
    // Before the fix `friendlySpace` said false here, so the UK could not intercept.
    expect(navalInterceptCheck(G, "UK", "croatia", "western-mediterranean")).toMatchObject({ok: true, mover: "FR"});
    // FR is at war with the UK, so AU's port is not FR's to intercept from.
    expect(navalInterceptCheck(G, "FR", "croatia", "western-mediterranean")).toMatchObject({ok: false, reason: "not-owner"});
  });
});

describe("4.9.4 a neutral power's port is not an enemy port", () => {
  test("19.10 refuses an assault on a neutral power's port", () => {
    const {G, army} = assaultSetup();
    G.war = warState({attacker: "UK", defender: "GE"});
    G.powers.FR.alliance = "neutral";
    expect(spaceHostileTo(G, "UK", "brittany")).toBe(false);
    expect(amphibiousAssaultCheck(G, "UK", "north-atlantic", "brittany", [army])).toMatchObject({
      ok: false,
      reason: "target-neutral",
    });
  });
});

describe("15.4.2 a lone non-player defender", () => {
  test("its capital port is an enemy port, so the assault is offered", () => {
    const G = fresh();
    // The UK declared war on Egypt; no player aids it.
    G.war = warState({defender: "Egypt", defenderMinors: ["Egypt"]});
    G.powers.UK.alliance = "teAligned";
    G.spaces.egypt.control = "Egypt";
    G.spaces["western-mediterranean"].control = null;
    placeUnit(G, "Egypt", "army", "egypt", 2);
    const army = placeUnit(G, "UK", "army", "western-mediterranean", 2).id;

    // Before the fix `hostileGarrisonFor` had no roster branch, so this was false.
    expect(spaceHostileTo(G, "UK", "egypt")).toBe(true);
    expect(warSideFriendlySpace(G, "UK", "egypt")).toBe(false);
    expect(planNavalMove(G, "UK", "western-mediterranean", "egypt").reason).toBe("enemyPort");
    expect(amphibiousAssaultCheck(G, "UK", "western-mediterranean", "egypt", [army]).ok).toBe(true);
  });

  test("the defender's own side still reads it as friendly", () => {
    const G = fresh();
    G.war = warState({attacker: "UK", defender: "Egypt", defenderMinors: ["Egypt"]});
    G.spaces.egypt.control = "Egypt";
    // A player that joined Egypt is on the same side as the lone minor.
    G.war.defenderAllies = ["AU"];
    expect(warSideFriendlySpace(G, "AU", "egypt")).toBe(true);
    expect(spaceHostileTo(G, "AU", "egypt")).toBe(false);
  });
});

describe("19.2 the Gibraltar crossing", () => {
  test("a war ally's Gibraltar lets its ally cross the straits", () => {
    const G = fresh();
    G.war = warState({attacker: "FR", defender: "UK", defenderAllies: ["AU"]});
    G.powers.FR.alliance = "teAligned";
    G.powers.UK.alliance = "neutral";
    G.powers.AU.alliance = "neutral";
    // Gibraltar is AU's here, and AU's chit never moved (14.2.1).
    G.spaces.gibraltar.control = "AU";
    expect(crossesHostileGibraltar(G, "UK", ["north-atlantic", "western-mediterranean"])).toBe(false);
    // The enemy still cannot cross it.
    expect(crossesHostileGibraltar(G, "FR", ["north-atlantic", "western-mediterranean"])).toBe(true);
  });
});

describe("warSideFriendlySpace keeps the peace answer", () => {
  test("at peace it is the alliance boxes plus influence", () => {
    const G = fresh();
    G.spaces.brittany.control = "FR";
    G.powers.UK.alliance = "teCommitted";
    G.powers.FR.alliance = "teCommitted";
    expect(warSideFriendlySpace(G, "UK", "brittany")).toBe(true);
    G.powers.FR.alliance = "taCommitted";
    expect(warSideFriendlySpace(G, "UK", "brittany")).toBe(false);
    G.spaces.saxony.control = null;
    G.spaces.saxony.influence = "UK";
    expect(warSideFriendlySpace(G, "UK", "saxony")).toBe(true);
  });
});
