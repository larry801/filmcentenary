/**
 * 12.15 Redeployment is an unlimited-distance move, not a teleport: the path runs
 * by land through spaces the player controls (or uncontrolled spaces with
 * influence) and must end in one.  Pins the shared path helper and live `redeploy`.
 */
import type {Ctx} from "boardgame.io";
import type {ImperialElegyState, Power} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {placeUnit, removeUnit} from "./engine/effects";
import {landUnitsIn, redeployLandPath, redeploySpaceHeld} from "./engine/rules";
import {planNavalMove} from "./engine/navalMovement";
import {neighboursOf} from "./constant/spaces";
import {legalUnitTargets} from "./components/legalTargets";
import {redeploy} from "./moves";

const makeCtx = (playerID: string | null = "0"): Ctx =>
  ({
    playerID,
    random: {Die: () => 3, Number: () => 1, Shuffle: (a: unknown[]) => a},
    events: {
      setActivePlayers: () => undefined,
      setPhase: () => undefined,
      endGame: () => undefined,
      endTurn: () => undefined,
    },
    turn: 1,
    phase: "action",
  }) as unknown as Ctx;

const seat = (power: Power): string => String(POWERS.indexOf(power));

const fresh = (): ImperialElegyState => {
  const G = setupImperialElegy(makeCtx());
  G.phase = "action";
  G.activePower = "GE";
  G.cpRemaining = 6;
  G.pending = null;
  G.battle = null;
  G.war = null;
  return G;
};

describe("12.15 redeployment land path", () => {
  test("an adjacent controlled space is reachable", () => {
    const G = fresh();
    G.spaces.berlin.control = "GE";
    G.spaces.pomerania.control = "GE";
    expect(neighboursOf("berlin")).toContain("pomerania");
    expect(redeployLandPath(G, "GE", "berlin", "pomerania")).toBe(true);
  });

  test("a destination that is not controlled or influenced is refused", () => {
    const G = fresh();
    G.spaces.berlin.control = "GE";
    G.spaces.pomerania.control = null;
    G.spaces.pomerania.influence = null;
    expect(redeployLandPath(G, "GE", "berlin", "pomerania")).toBe(false);
  });

  test("an uncontrolled space with the player's influence is a legal destination", () => {
    const G = fresh();
    G.spaces.berlin.control = "GE";
    G.spaces.pomerania.control = null;
    G.spaces.pomerania.influence = "GE";
    expect(redeployLandPath(G, "GE", "berlin", "pomerania")).toBe(true);
  });

  test("errata 4.9.1: an own home space with a pacification marker or rebels counts as controlled", () => {
    const G = fresh();
    G.spaces.berlin.control = null;
    G.spaces.berlin.influence = null;
    G.spaces.pomerania.control = null;
    G.spaces.pomerania.influence = "GE";
    expect(redeploySpaceHeld(G, "GE", "berlin")).toBe(false);

    G.spaces.berlin.pacification = 1;
    expect(redeploySpaceHeld(G, "GE", "berlin")).toBe(true);
    expect(redeployLandPath(G, "GE", "berlin", "pomerania")).toBe(true);
    expect(redeploySpaceHeld(G, "FR", "berlin")).toBe(false);

    G.spaces.berlin.pacification = 0;
    placeUnit(G, "REBEL:Sepoy", "rebelArmy", "berlin", 2);
    expect(redeploySpaceHeld(G, "GE", "berlin")).toBe(true);
    expect(redeploySpaceHeld(G, "FR", "berlin")).toBe(false);
  });

  test("a multi-hop route is blocked when every intermediate space is enemy-controlled", () => {
    const G = fresh();
    // Berlin and Silesia are not adjacent, so the route needs an intermediate.
    expect(neighboursOf("berlin")).not.toContain("silesia");
    for (const id of Object.keys(G.spaces)) {
      if (id === "berlin" || id === "silesia") continue;
      G.spaces[id].control = "FR";
      G.spaces[id].influence = null;
    }
    G.spaces.berlin.control = "GE";
    G.spaces.silesia.control = "GE";
    expect(redeployLandPath(G, "GE", "berlin", "silesia")).toBe(false);
    // Saxony is the bridge: holding it restores the route.
    G.spaces.saxony.control = "GE";
    expect(redeployLandPath(G, "GE", "berlin", "silesia")).toBe(true);
  });

  test("the live peacetime redeploy refuses an unheld destination", () => {
    const G = fresh();
    G.spaces.berlin.control = "GE";
    G.spaces.pomerania.control = null;
    G.spaces.pomerania.influence = null;
    const army = placeUnit(G, "GE", "army", "berlin", 2);
    const ctx = makeCtx(seat("GE"));
    expect(redeploy(G, ctx, army.id, "pomerania")).toBe("INVALID_MOVE");
    expect(G.units[army.id].space).toBe("berlin");
    G.spaces.pomerania.control = "GE";
    expect(redeploy(G, ctx, army.id, "pomerania")).toBeUndefined();
    expect(G.units[army.id].space).toBe("pomerania");
    expect(landUnitsIn(G, "pomerania").some((unit) => unit.id === army.id)).toBe(true);
  });

  test("an allied space is never a peacetime destination, even for special redeployment", () => {
    const G = fresh();
    G.powers.GE.alliance = "teAligned";
    G.powers.AU.alliance = "teAligned";
    G.spaces.brittany.control = "AU";
    G.spaces.brittany.influence = null;
    for (const unit of [...landUnitsIn(G, "brittany")]) removeUnit(G, unit.id);
    placeUnit(G, "GE", "army", "brittany", 1);
    const ec = placeUnit(G, "GE", "eliteCorps", "north-atlantic", 1);
    const ctx = makeCtx(seat("GE"));
    expect(redeploy(G, ctx, ec.id, "brittany")).toBe("INVALID_MOVE");
    expect(G.units[ec.id].space).toBe("north-atlantic");
    const targets = legalUnitTargets({G, power: "GE", unit: G.units[ec.id], phase: "action"});
    expect(targets.has("brittany")).toBe(false);
  });

  test("special redeployment moves an unlimited distance through naval boxes", () => {
    const G = fresh();
    G.phase = "action";
    G.activePower = "GE";
    G.cpRemaining = 6;
    G.pending = null;
    G.war = null;
    for (const unit of [...landUnitsIn(G, "india")]) removeUnit(G, unit.id);
    G.spaces.india.control = "GE";
    G.spaces.india.influence = null;
    placeUnit(G, "GE", "army", "india", 2);
    const ec = placeUnit(G, "GE", "eliteCorps", "north-atlantic", 1);
    // The ordinary 12.3 one-NMP move cannot reach across two non-European hops.
    expect(planNavalMove(G, "GE", "north-atlantic", "india").ok).toBe(false);
    expect(redeploy(G, makeCtx(seat("GE")), ec.id, "india")).toBeUndefined();
    expect(G.units[ec.id].space).toBe("india");
  });
});
