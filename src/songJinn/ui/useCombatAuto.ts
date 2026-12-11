import React from "react";
import {Ctx, PlayerID} from "boardgame.io";
import {BaseCardID, SongJinnGame} from "../constant/general";
import {sjCardById} from "../util";

/**
 * The two combat steps with no choice are revealed for the player: showing the
 * played combat cards, and passing when the hand holds no combat card. Every
 * choice-bearing step stays in the decision dock. A ref keyed by stage and
 * turn prevents a second submit while the server round trip is pending.
 */
export const useCombatAuto = (
  G: SongJinnGame,
  ctx: Ctx,
  playerID: PlayerID | null,
  moves: Record<string, (...args: any[]) => void>,
): void => {
  const fired = React.useRef(new Set<string>());

  React.useEffect(() => {
    if (playerID === null || !G.combat.ongoing) return;
    const stage = ctx.activePlayers?.[playerID];
    if (stage !== "showCC" && stage !== "combatCard") return;
    const player = G.player[playerID as "0" | "1"];
    if (player === undefined) return;
    const key = `${stage}:${ctx.turn}:${ctx.phase}:${playerID}`;
    if (fired.current.has(key)) return;

    if (stage === "showCC") {
      fired.current.add(key);
      moves.showCC(player.combatCard);
      return;
    }
    const hasCombatCard = player.hand.some((card: BaseCardID) => sjCardById(card).combat);
    if (!hasCombatCard) {
      fired.current.add(key);
      moves.combatCard([]);
    }
  }, [G.combat.ongoing, G.player, ctx.activePlayers, ctx.turn, ctx.phase, playerID, moves]);
};
