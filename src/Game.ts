import {Ctx, Game, PlayerID} from "boardgame.io";
import {IG, setup} from "./types/setup";
import {
    breakthrough,
    buyCard, changePlayerSetting,
    chooseDiscard,
    chooseEffect,
    chooseEvent,
    chooseHand,
    chooseRegion,
    chooseTarget,
    comment,
    competitionCard,
    concedeMove,
    drawCard,
    moveBlocker,
    peek,
    playCard,
    requestEndTurn,
    setupGameMode,
    showBoardStatus,
    updateSlot
} from "./game/moves";
import {InitPhase, NormalPhase} from "./game/config";
import {all_regions, GameMode, Region, valid_regions, VictoryType} from "./types/core";
import {StableProjectionCache} from "./reuseStable";
import {getExtraScoreForFinal} from "./game/util";
import {enumerateMoves} from "./game/ai";

export enum Player {
    P0 = '0',
    P1 = '1',
    P2 = '2',
    P3 = '3',
    P4 = '4',
    P5 = '5',
    SPECTATE = 'spectate',
}

export const nameOf = (p: Player) => {
    switch (p) {
        case Player.P0:
            return "P1"
        case Player.P1:
            return "P2"
        case Player.P2:
            return "P3"
        case Player.P3:
            return "P4"
        case Player.P4:
            return "P5"
        case Player.P5:
            return "P6"
    }
}

// Per-seat reference-stabilization cache for `playerView`. Keeps unchanged
// subtrees referentially identical across repeated syncs so memoized React
// components can bail out. Output is byte-for-byte identical to a fresh clone.
const filmViewCache = new StableProjectionCache();

export const FilmCentenaryGame: Game<IG> = {
    ai: {
        enumerate: enumerateMoves
    },
    setup: setup,
    name: "film",
    phases: {
        InitPhase: InitPhase,
        NormalPhase: NormalPhase,
    },
    minPlayers: 2,
    maxPlayers: 4,
    playerView: (G: IG, ctx: Ctx, playerID: PlayerID | null) => {
        // Only the handful of fields the client may see are copied; cloning the
        // whole state (decks included) with JSON cost as much as everything the
        // board actually renders, on every state sync for every player.
        const r: any = {
            ...G,
            twoPlayer: {
                ...G.twoPlayer,
                schoolDeckLength: G.secretInfo.twoPlayer.school.length,
                filmDeckLength: G.secretInfo.twoPlayer.film.length,
            },
            regions: {
                0: {...G.regions[0]},
                1: {...G.regions[1]},
                2: {...G.regions[2]},
                3: {...G.regions[3]},
                4: {...G.regions[4]},
                5: {...G.regions[5]},
                6: {...G.regions[6]},
                7: {...G.regions[7]},
            },
            pub: G.pub.map(p => ({...p, finalScoring: {...p.finalScoring}})),
        };
        r.eventDeckLength = G.secretInfo.events.length;
        // The board filter shows the school regions too, so their deck counts
        // have to reach the client as well, not just the four player regions.
        all_regions.forEach(region => {
            r.regions[region].legendDeckLength = G.secretInfo.regions[region].legendDeck.length;
            r.regions[region].normalDeckLength = G.secretInfo.regions[region].normalDeck.length;
        })
        // `getExtraScoreForFinal` needs the real private state (hands plus the
        // shuffled player decks) and writes only into the copied `pub` entries,
        // so the scoring pass has to run before private fields are projected.
        const newPlayerObj: any[] = [];
        for (let p = 0; p < r.player.length; p++) {
            const oldPlayerPrivateInfo = G.player[p];
            const isEmpty = G.secretInfo.playerDecks[p].length === 0 && G.pub[p].discard.length === 0;
            getExtraScoreForFinal(r, ctx, p.toString());
            r.pub[p].handSize = oldPlayerPrivateInfo.hand.length;
            const projected: any = {
                handSize: oldPlayerPrivateInfo.hand.length,
                competitionCards: oldPlayerPrivateInfo.competitionCards,
                deckEmpty: isEmpty,
                classicFilmAutoMove: oldPlayerPrivateInfo.classicFilmAutoMove,
            };
            // Hands and the cards being peeked are private to their owner.
            if (p.toString() === playerID) {
                projected.hand = oldPlayerPrivateInfo.hand;
                projected.cardsToPeek = oldPlayerPrivateInfo.cardsToPeek;
            }
            newPlayerObj.push(projected);
        }
        r.player = newPlayerObj;
        // The shuffled decks, the event deck and the regional draw piles must
        // never reach a client; the *Length counters above are the public view.
        delete r.secretInfo;
        // Reuse references from the previous projection for this seat when
        // nothing changed; JSON output is unchanged. Never mutates `G`.
        return filmViewCache.stabilize(playerID === null ? "__spectator__" : `seat:${playerID}`, r);
    },
    moves: {
        changePlayerSetting:changePlayerSetting,
        setupGameMode: setupGameMode,
        showBoardStatus: showBoardStatus,
        drawCard: drawCard,
        buyCard: buyCard,
        playCard: playCard,
        breakthrough: breakthrough,
        moveBlocker: moveBlocker,
        chooseTarget: chooseTarget,
        chooseHand: chooseHand,
        chooseDiscard: chooseDiscard,
        chooseEvent: chooseEvent,
        chooseEffect: chooseEffect,
        chooseRegion: chooseRegion,
        competitionCard: competitionCard,
        requestEndTurn: requestEndTurn,
        updateSlot: updateSlot,
        comment: comment,
        peek: peek,
        concede: concedeMove,
    }
}
