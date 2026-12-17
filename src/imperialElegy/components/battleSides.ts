/**
 * Whose side is that counter on? The battle panels need "is this neighbouring army
 * or fleet *mine*?", which `hostileOwner` ("may I attack it") does not answer and
 * printed alliance boxes get wrong for two peacetime neutrals. Every branch defers
 * to an engine helper:
 *
 *   - rebels: `hostileOwner` (liberation-war rebels are friendly, 21.2);
 *   - players: `gwSideOfPower`, the current war's two sides, then `allied`;
 *   - the US and Italy: the 26.3 ally impulse, `gwMajorSide`, `gwNonPlayerSide`,
 *     and — because a unified Italy fights a limited war for its player ally
 *     (14.0/15.4.1) — `limitedWarSide` when the Great War is not active;
 *   - minors: the 32.4 declaration ledger, the war's minor lists, then the
 *     controlling player's alliance.
 */
import type {ImperialElegyState, Power, PowerOrMinor, SpaceId} from "../types";
import {
  allied,
  commandsAlliedMinor,
  gwAllyImpulseFor,
  gwMajorSide,
  gwSideOfPower,
  hostileOwner,
  isMinorPowerOwner,
  isPower,
  limitedWarSide,
  minorController,
} from "../engine/rules";
import {gwNonPlayerSide} from "../engine/gwNonPlayer";

/** A player power's side in the current limited war, or null when it is not in it. */
const warSideOf = (
  G: ImperialElegyState,
  power: Power,
): "attacker" | "defender" | null => {
  const war = G.war;
  if (war === null) return null;
  if (war.attacker === power || war.attackerAllies.includes(power)) return "attacker";
  if (war.defender === power || war.defenderAllies.includes(power)) return "defender";
  return null;
};

/** Two player powers on the same side of the Great War (both must have a side). */
const sameGwSide = (G: ImperialElegyState, a: Power, b: Power): boolean => {
  const mine = gwSideOfPower(G, a);
  return mine !== null && mine === gwSideOfPower(G, b);
};

/** A US/Italian major fighting for the same side as `power` (26.3). */
const majorOnMySide = (G: ImperialElegyState, power: Power, major: "US" | "IT"): boolean => {
  const side = gwMajorSide(G, major) ?? gwNonPlayerSide(G, major);
  const mine = gwSideOfPower(G, power);
  return side !== null && mine !== null && side === mine;
};

/**
 * True when `owner`'s counter is on `power`'s side — its own, an ally's, a
 * controlled minor's or a friendly liberation rebel's (`space` for that last). A
 * peacetime neutral reads as foreign so the row can name it; attack legality is
 * `hostileOwner`'s question.
 */
export const onMySide = (
  G: ImperialElegyState,
  power: Power,
  owner: PowerOrMinor,
  space?: SpaceId,
): boolean => {
  if (owner === power) return true;
  if (typeof owner !== "string") return false;
  // 26.3: during a US/Italian impulse the controller commands that major.
  if (owner === "US" || owner === "IT") {
    // 14.0/15.4.1: a unified Italy fights a limited war on its player ally's side
    // (attacker or defender), so "mine" is the same side — the same question
    // `hostileOwner` answers below the Great War. Outside such a war (or once the
    // Great War supersedes it) the 26.3 impulse and the alliance ledger decide.
    if (owner === "IT" && G.war !== null && G.gw?.active !== true) {
      const italy = limitedWarSide(G.war, owner);
      const mine = limitedWarSide(G.war, power);
      return italy !== null && mine !== null && italy === mine;
    }
    return gwAllyImpulseFor(G, power) === owner || majorOnMySide(G, power, owner);
  }
  if (owner.startsWith("REBEL:")) return !hostileOwner(G, power, owner, space);
  if (isPower(owner)) {
    if (sameGwSide(G, power, owner)) return true;
    const mine = warSideOf(G, power);
    if (mine !== null && warSideOf(G, owner) === mine) return true;
    // `allied` maps `neutral` to null, so two neutral powers are never allies.
    return allied(G, power, owner);
  }
  if (isMinorPowerOwner(owner)) {
    // 32.4: a declared non-player fights for the alliance that declared it.
    const declared = gwNonPlayerSide(G, owner);
    if (declared !== null) return gwSideOfPower(G, power) === declared;
    const mine = warSideOf(G, power);
    if (mine === "attacker" && G.war !== null && G.war.attackerMinors.includes(owner)) return true;
    if (mine === "defender" && G.war !== null && G.war.defenderMinors.includes(owner)) return true;
    const controller = minorController(G, owner);
    return controller !== null && allied(G, power, controller);
  }
  // Not a power, a major or a minor (a rebel already returned above): the only
  // remaining relationship is "a minor this seat commands".
  return commandsAlliedMinor(G, power, owner);
};
