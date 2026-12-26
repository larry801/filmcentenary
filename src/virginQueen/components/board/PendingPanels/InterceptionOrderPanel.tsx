import React from "react";
import i18n from "../../../../constant/i18n";
import {controllerName, VQGame} from "../../../constant/general";
import {spaceName} from "../../../mapData";
import {interceptionOrderOptions} from "../../../navalCombat";
import {seatOwnerOf} from "../../../util";
import {VqButton, VqText, VqStack} from "../../../ui";

export interface PendingPanelProps {
    G: VQGame;
    moves: any;
    playerID: string | null;
}

/** Defending power chooses the order of its naval interceptions. */
export const PendingInterceptionOrderPanel = ({G, moves, playerID}: PendingPanelProps) => {
    i18n.use();
    const vqLocale = (i18n.getLocaleName() === "en" ? "en" : "zh_CN") as "en" | "zh_CN";
    if (G.pendingInterceptionOrder === undefined) return null;
    return <VqStack>
        <VqText variant="body">{i18n.chain.vq.interceptionOrder.title} · {i18n.chain.vq.intercept.waiting} {controllerName(G.pendingInterceptionOrder.defender, vqLocale)} {i18n.chain.vq.interceptionOrder.choose} {spaceName(G.pendingInterceptionOrder.to, vqLocale)} {i18n.chain.vq.interceptionOrder.move}{i18n.chain.vq.punct.period}</VqText>
        {seatOwnerOf(G, G.pendingInterceptionOrder.defender) === playerID && <>
            {interceptionOrderOptions(G).map((entry: {id: string; label: string}) =>
                <VqButton key={entry.id} onClick={() => moves.chooseInterceptionOrder({from: entry.id})}>{entry.label}</VqButton>)}
            <VqButton variant="text" onClick={() => moves.autoInterceptionOrder({})}>{i18n.chain.vq.interceptionOrder.auto}</VqButton>
        </>}
    </VqStack>;
};
