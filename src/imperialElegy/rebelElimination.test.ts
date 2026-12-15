/**
 * 21.0 — "If a rebel army under a WoI marker is ever eliminated, the WoI marker
 * is also removed, and the player regains control of the space." `removeUnit`
 * must clean `rebellion.rebels`, or `recomputeTracks` skips the space forever
 * and the key (and India's card) never comes back.
 */
import type {Ctx} from "boardgame.io";
import type {ImperialElegyState} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {placeUnit, removeUnit} from "./engine/effects";
import {recomputeTracks} from "./engine/rules";

const makeCtx = (): Ctx => ({
  playerID: "0",
  random: {Die: () => 3},
  events: {setPhase: () => undefined, setActivePlayers: () => undefined, endGame: () => undefined, endTurn: () => undefined},
  turn: 1,
  phase: "action",
} as unknown as Ctx);

const fresh = (): ImperialElegyState => setupImperialElegy(makeCtx());

describe("21.0 rebel elimination", () => {
  test("removing the last rebel removes the WoI marker and restores the key", () => {
    const G = fresh();
    G.spaces.india.control = "UK";
    G.spaces.india.rebellion = {minor: "Sepoy", step: 0, rebels: []};
    recomputeTracks(G);
    const base = G.powers.UK.colonialKeys;

    const rebel = placeUnit(G, "REBEL:Sepoy", "rebelArmy", "india", 2);
    G.spaces.india.rebellion!.rebels.push(rebel.id);
    recomputeTracks(G);
    expect(G.powers.UK.colonialKeys).toBeLessThan(base);

    removeUnit(G, rebel.id);
    expect(G.spaces.india.rebellion).toBeNull();
    expect(G.spaces.india.control).toBe("UK");
    recomputeTracks(G);
    expect(G.powers.UK.colonialKeys).toBe(base);
  });

  test("the WoI stays while another rebel army remains", () => {
    const G = fresh();
    G.spaces.india.control = "UK";
    G.spaces.india.rebellion = {minor: "Sepoy", step: 0, rebels: []};
    const first = placeUnit(G, "REBEL:Sepoy", "rebelArmy", "india", 2);
    const second = placeUnit(G, "REBEL:Sepoy", "rebelArmy", "india", 2);
    G.spaces.india.rebellion!.rebels.push(first.id, second.id);

    removeUnit(G, first.id);
    expect(G.spaces.india.rebellion).not.toBeNull();
    expect(G.spaces.india.rebellion?.rebels).toEqual([second.id]);

    removeUnit(G, second.id);
    expect(G.spaces.india.rebellion).toBeNull();
  });

  test("21.1: placing or eliminating a rebel army updates keys and manpower immediately", () => {
    const G = fresh();
    G.spaces.india.control = "UK";
    recomputeTracks(G);
    const baseKeys = G.powers.UK.colonialKeys;
    const baseManpower = G.powers.UK.secondaryManpower;
    expect(baseKeys).toBeGreaterThanOrEqual(2);

    const rebel = placeUnit(G, "REBEL:Sepoy", "rebelArmy", "india", 2);
    // No manual recomputeTracks: the rebel's presence alone suppresses the key.
    expect(G.powers.UK.colonialKeys).toBe(baseKeys - 2);
    expect(G.powers.UK.secondaryManpower).toBeLessThanOrEqual(baseManpower);

    removeUnit(G, rebel.id);
    expect(G.powers.UK.colonialKeys).toBe(baseKeys);
    expect(G.powers.UK.secondaryManpower).toBe(baseManpower);
  });
});
