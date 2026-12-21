import {Ctx} from "boardgame.io";
import {setupImperialElegy} from "../engine/setup";
import {placeUnit} from "../engine/effects";
import {planDeployReserves} from "../engine/limitedWar";
import type {ImperialElegyState} from "../types";
import {
  deployReserveHint,
  hasReducedReserveArmy,
  recruitReserveHint,
  reservePanelLabel,
  reserveStrength,
  reserveStrengthLabel,
} from "./reserveSummary";

const testCtx = {
  random: {Die: () => 1, Number: () => 1, Shuffle: (a: unknown[]) => a},
  events: {setActivePlayers: () => {}, setPhase: () => {}, endGame: () => {}, endTurn: () => {}},
  turn: 1,
  phase: "action",
} as unknown as Ctx;

const game = (): ImperialElegyState => setupImperialElegy(testCtx);

const freshBox = (G: ImperialElegyState, power: "GE" | "FR" = "GE"): void => {
  G.powers[power].reserves = [];
};

const addBox = (G: ImperialElegyState, power: "GE" | "FR", kind: "reserveArmy" | "army", steps: 1 | 2): string => {
  const unit = placeUnit(G, power, kind, null, steps);
  G.powers[power].reserves.push(unit.id);
  return unit.id;
};

test("reserveStrength splits box counters by full and reduced, ignoring stale ids", () => {
  const G = game();
  freshBox(G);
  addBox(G, "GE", "reserveArmy", 2);
  addBox(G, "GE", "reserveArmy", 1);
  addBox(G, "GE", "reserveArmy", 2);
  G.powers.GE.reserves.push("missing-counter");
  expect(reserveStrength(G, "GE")).toEqual({full: 2, reduced: 1, total: 3});
  expect(reserveStrengthLabel("zh_CN", reserveStrength(G, "GE"))).toBe("满编 2 · 减员 1");
  expect(reserveStrengthLabel("en", reserveStrength(G, "GE"))).toBe("2 full · 1 reduced");
});

test("hasReducedReserveArmy follows 12.2 and ignores a reduced boxed army", () => {
  const G = game();
  freshBox(G);
  addBox(G, "GE", "army", 1);
  expect(reserveStrength(G, "GE")).toEqual({full: 0, reduced: 1, total: 1});
  expect(hasReducedReserveArmy(G, "GE")).toBe(false);
  addBox(G, "GE", "reserveArmy", 1);
  expect(hasReducedReserveArmy(G, "GE")).toBe(true);
});

test("recruitReserveHint is absent on an empty box and names the refill or new counter", () => {
  const G = game();
  freshBox(G);
  expect(recruitReserveHint(G, "GE", "zh_CN")).toBeUndefined();

  addBox(G, "GE", "reserveArmy", 2);
  expect(recruitReserveHint(G, "GE", "zh_CN")).toBe("预备军：满编 1 · 减员 0 — 本次新建 1 支预备军（1 步）");
  expect(recruitReserveHint(G, "GE", "en")).toBe("Reserves: 1 full · 0 reduced — this recruit creates a new reserve army (1 step)");

  addBox(G, "GE", "reserveArmy", 1);
  expect(recruitReserveHint(G, "GE", "zh_CN")).toBe("预备军：满编 1 · 减员 1 — 本次补满 1 支减员预备军");
  expect(recruitReserveHint(G, "GE", "en")).toBe("Reserves: 1 full · 1 reduced — this recruit refills 1 reduced reserve army");
});

test("deployReserveHint summarizes only the slice the plan will place", () => {
  const G = game();
  freshBox(G);
  addBox(G, "GE", "reserveArmy", 2);
  addBox(G, "GE", "reserveArmy", 1);
  addBox(G, "GE", "reserveArmy", 2);
  G.spaces.berlin.units = [];

  expect(planDeployReserves(G, "GE", "berlin", 2).chosen).toHaveLength(2);
  expect(deployReserveHint(G, "GE", "berlin", 2, "zh_CN")).toBe("将部署 2 支（满编 1 · 减员 1）");
  expect(deployReserveHint(G, "GE", "berlin", 2, "en")).toBe("Deploying 2 (1 full · 1 reduced)");
  expect(deployReserveHint(G, "GE", "berlin", 1, "zh_CN")).toBe("将部署 1 支（满编 1 · 减员 0）");

  // Stacking room limits the batch just as the engine plan does.
  placeUnit(G, "FR", "army", "berlin", 2);
  placeUnit(G, "FR", "army", "berlin", 2);
  expect(planDeployReserves(G, "GE", "berlin", 3).chosen).toHaveLength(1);
  expect(deployReserveHint(G, "GE", "berlin", 3, "zh_CN")).toBe("将部署 1 支（满编 1 · 减员 0）");

  freshBox(G);
  expect(deployReserveHint(G, "GE", "berlin", 2, "zh_CN")).toBeUndefined();
});

test("reservePanelLabel stays compact and keeps the printed count", () => {
  const strength = {full: 1, reduced: 1, total: 2};
  expect(reservePanelLabel("zh_CN", 2, strength)).toBe("R 2（满 1 减 1）");
  expect(reservePanelLabel("en", 2, strength)).toBe("R 2 (1 full, 1 reduced)");
  expect(reservePanelLabel("zh_CN", 0, {full: 0, reduced: 0, total: 0})).toBe("R 0");
});
