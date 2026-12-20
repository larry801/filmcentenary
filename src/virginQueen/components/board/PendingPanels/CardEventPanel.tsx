import React from "react";
import i18n from "../../../../constant/i18n";
import {powerName} from "../../../constant/general";
import {cardName} from "../../../constant/cards";
import {ownerOf} from "../../../ownership";
import {cardEventOptions} from "../../../cardEvents";
import {PendingPanelProps} from "./types";
import {VqButton, VqText, VqStack} from "../../../ui";

export interface PendingCardEventPanelProps extends PendingPanelProps {
    numPlayers: number;
}

/** Grand Vizier / cancel-event response window. */
export const PendingCardEventPanel = ({G, moves, playerID, numPlayers}: PendingCardEventPanelProps) => {
    i18n.use();
    const vqLocale = (i18n.getLocaleName() === "en" ? "en" : "zh_CN") as "en" | "zh_CN";
    if (G.pendingCardEvent === undefined) return null;
    const pending = G.pendingCardEvent;
    return <VqStack>
        <VqText variant="body">{pending.kind === "cancelEvent" ? i18n.chain.vq.board.response :
            pending.kind === "grandVizier" ? i18n.chain.vq.board.vizier : cardName(pending.cardId, vqLocale)} · {pending.kind === "grandVizier" ? i18n.chain.vq.board.waitingOttoman : powerName(pending.responding, vqLocale)}</VqText>
        {pending.kind === "cancelEvent" ? <VqText variant="body">
            {cardName(pending.cardId, vqLocale)} {i18n.chain.vq.board.notResolved}
        </VqText> : pending.kind === "treasureFleet" || pending.kind === "papalBull" || pending.kind === "dragutFalls" || pending.kind === "borderReivers" || pending.kind === "maryResponse" || pending.kind === "puritans" ? <VqText variant="body">
            {cardName(pending.cardId, vqLocale)}
        </VqText> : pending.step === "recruit" ? <VqText variant="body">
            {i18n.chain.vq.board.canAdd} {pending.remaining} {i18n.chain.vq.board.units}. {i18n.chain.vq.board.regularsHome}
        </VqText> : <VqText variant="body">
            {i18n.chain.vq.board.chooseRecruit}
        </VqText>}
        {pending.kind === "grandVizier" && pending.step === "effect" && numPlayers >= 5 &&
            !G.suezDone && <VqText variant="body">
                {i18n.chain.vq.board.canalRoll}: {G.suezAttempts}{G.powers.ottoman.scienceBonuses.includes("excavation") ? i18n.chain.vq.board.excavation : ""}{i18n.chain.vq.board.canalSuccess}
            </VqText>}
        {ownerOf(G, pending.responding) === playerID && cardEventOptions(G, numPlayers).map((entry) =>
            <VqButton key={entry.id} onClick={() => moves.chooseCardEvent({choice: entry.id})}>{entry.label}</VqButton>)}
    </VqStack>;
};
