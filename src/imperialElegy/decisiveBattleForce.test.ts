/**
 * Rule 30.0 footnote: "Decisive battles only cause a stability loss if the
 * defeated force contained at least 2 armies (including supporting armies) or
 * 2 naval units." An elite corps / Zouave / EF is not an army.
 */
import type {Ctx} from "boardgame.io";
import type {GreatWarState, ImperialElegyState, Power} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {beginLandBattle, finishBattle} from "./engine/combat";
import {placeUnit, removeUnit} from "./engine/effects";
import {landUnitsIn} from "./engine/rules";

const makeCtx = (dice: number[] = [], playerID: string | null = "0"): Ctx => {
  let index = 0;
  return {
    playerID,
    random: {Die: (sides: number) => Math.min(sides, dice[Math.min(index++, dice.length - 1)] ?? 3)},
    events: {setPhase: () => undefined, setActivePlayers: () => undefined, endGame: () => undefined, endTurn: () => undefined},
    turn: 1,
    phase: "action",
  } as unknown as Ctx;
};

const seat = (power: Power): string => String(POWERS.indexOf(power));
const ctxFor = (power: Power, dice: number[] = []): Ctx => makeCtx(dice, seat(power));

const baseGw = (): ImperialElegyState => {
  const G = setupImperialElegy(makeCtx());
  const gw: GreatWarState = {
    active: true,
    turn: 2,
    order: ["GE", "FR"],
    belligerents: ["GE", "FR"],
    neutrals: ["UK", "AU", "RU", "OT"],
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
  };
  G.gw = gw;
  G.powers.GE.alliance = "taCommitted";
  G.powers.FR.alliance = "teCommitted";
  G.phase = "gwManeuver";
  G.activePower = "GE";
  G.turnIndex = 0;
  return G;
};

const clearSpaces = (G: ImperialElegyState, spaces: string[]): void => {
  for (const space of spaces) {
    for (const unit of [...landUnitsIn(G, space)]) removeUnit(G, unit.id);
  }
};

const decisive = (G: ImperialElegyState, attacker: Power, from: string, to: string, defender: Power): void => {
  const ctx = makeCtx([3]);
  const battle = beginLandBattle(G, ctx, attacker, from, to);
  if (!battle) throw new Error("battle did not start");
  G.pending = null;
  battle.winner = "attacker";
  battle.decisive = true;
  battle.attackerLosses = 0;
  battle.defenderLosses = 0;
  finishBattle(G, ctx);
  G.pending = null;
};

test("one army plus one EC is not two armies: no decisive-battle stability loss", () => {
  const G = baseGw();
  clearSpaces(G, ["berlin", "saxony"]);
  placeUnit(G, "GE", "army", "berlin", 2);
  placeUnit(G, "FR", "army", "saxony", 2);
  placeUnit(G, "FR", "eliteCorps", "saxony", 1);
  const before = G.powers.FR.stability;
  decisive(G, "GE", "berlin", "saxony", "FR");
  expect(G.powers.FR.stability).toBe(before);
});

test("two armies still cost the loser one stability in a decisive battle", () => {
  const G = baseGw();
  clearSpaces(G, ["berlin", "saxony"]);
  placeUnit(G, "GE", "army", "berlin", 2);
  placeUnit(G, "FR", "army", "saxony", 2);
  placeUnit(G, "FR", "army", "saxony", 2);
  const before = G.powers.FR.stability;
  decisive(G, "GE", "berlin", "saxony", "FR");
  expect(G.powers.FR.stability).toBe(before - 1);
});
