/**
 * Rule 34's die, outside a boardgame.io reducer: the stored `ctx` has no plugin
 * APIs there, and consuming the real seeded PRNG would desync it from the moves.
 * This state-keyed stand-in gives each roll a different result from the same
 * state yet stays stable across a retry, so the driver's repeated-refusal guard
 * still works.
 */
import type {Ctx} from "boardgame.io";
import {randomOf} from "../../pluginApi";
import {Power} from "../types";
import type {ImperialElegyState} from "../types";

export const botRandom = (G: ImperialElegyState, power: Power): Ctx["random"] => {
  // `logCount` is the full log length on a redacted view (whose `log` is only
  // its newest tail and stops growing once it passes LOG_TAIL), so the seed
  // keeps varying with every new entry on the hotseat client too.
  const seedText = `${G.seed}|${G.turn}|${G.phase}|${G.activePower}|${power}|${G.decisionSeq}|${G.logCount ?? G.log.length}`;
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seedText.length; i += 1) {
    h ^= seedText.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  const next = (): number => {
    h ^= h << 13;
    h >>>= 0;
    h ^= h >>> 17;
    h ^= h << 5;
    h >>>= 0;
    return h / 4294967296;
  };
  const Die = (spotvalue = 6, diceCount?: number): number | number[] => {
    const roll = (): number => Math.floor(next() * spotvalue) + 1;
    return diceCount === undefined ? roll() : Array.from({length: diceCount}, roll);
  };
  const Shuffle = <T,>(deck: T[]): T[] => {
    const clone = [...deck];
    for (let i = clone.length - 1; i > 0; i -= 1) {
      const j = Math.floor(next() * (i + 1));
      [clone[i], clone[j]] = [clone[j], clone[i]];
    }
    return clone;
  };
  return {Die, Number: next, Shuffle} as unknown as Ctx["random"];
};

/**
 * A context carrying a usable random plugin: inside a real move the seeded PRNG
 * is already there and must be used; outside one, fall back to the state-keyed
 * stand-in so a hotseat bot still rolls the PAC dice.
 */
export const ctxWithBotRandom = (
  G: ImperialElegyState,
  ctx: Ctx,
  power: Power,
): Ctx => (randomOf(ctx) === undefined ? ({...ctx, random: botRandom(G, power)} as Ctx) : ctx);
