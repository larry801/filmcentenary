import React from "react";
import i18n from "../../../../constant/i18n";
import {powerName, VQGame} from "../../../constant/general";
import {spaceName} from "../../../mapData";
import {ownerOf} from "../../../ownership";
import {VqButton, VqText, VqStack} from "../../../ui";

export interface PendingPanelProps {
    G: VQGame;
    moves: any;
    playerID: string | null;
}

/** Beacon Fires (#14) response window. */
export const PendingBeaconPanel = ({G, moves, playerID}: PendingPanelProps) => {
    i18n.use();
    const vqLocale = (i18n.getLocaleName() === "en" ? "en" : "zh_CN") as "en" | "zh_CN";
    if (G.pendingBeacon === undefined) return null;
    return <VqStack>
        <VqText variant="body">{i18n.chain.vq.beacon.title} · {powerName(G.pendingBeacon.defender, vqLocale)} {i18n.chain.vq.beacon.intercepting} {spaceName(G.pendingBeacon.from, vqLocale)}{i18n.chain.vq.punct.comma}{i18n.chain.vq.beacon.canPlay}</VqText>
        {ownerOf(G, G.pendingBeacon.defender) === playerID && <>
            <VqText variant="body">{i18n.chain.vq.beacon.autoSuccess}</VqText>
            <VqStack direction="row" spacing="sm">
                <VqButton variant="primary" disabled={!G.powers[G.pendingBeacon.defender].cards.includes("vq-014")}
                    onClick={() => moves.respondBeaconFires({choice: "play"})}>{i18n.chain.vq.beacon.play}</VqButton>
                <VqButton onClick={() => moves.respondBeaconFires({choice: "decline"})}>{i18n.chain.vq.beacon.decline}</VqButton>
            </VqStack>
        </>}
    </VqStack>;
};
