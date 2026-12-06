import React from "react";
import i18n from "../../../../constant/i18n";
import {POWERS, powerName} from "../../../constant/general";
import {ownerOf} from "../../../ownership";
import {PendingPanelProps} from "./types";
import {VqButton, VqText, VqStack} from "../../../ui";

/** Major-power activation (war on the Papacy, join a defence, ...). */
export const PendingActivationPanel = ({G, moves, playerID}: PendingPanelProps) => {
    i18n.use();
    const vqLocale = (i18n.getLocaleName() === "en" ? "en" : "zh_CN") as "en" | "zh_CN";
    if (G.pendingActivation === undefined) return null;
    const pending = G.pendingActivation;
    const canRespond = ownerOf(G, pending.ally) === playerID;
    return <VqStack>
        <VqText variant="body">{i18n.chain.vq.activation.waiting} {powerName(pending.ally, vqLocale)} {i18n.chain.vq.activation.activate} {powerName(pending.power, vqLocale)}{i18n.chain.vq.punct.period}</VqText>
        {canRespond && <>
            <VqButton onClick={() => moves.chooseMajorActivation({})}>{i18n.chain.vq.activation.activateNoWar}</VqButton>
            {pending.aggressor && <VqButton onClick={() => moves.chooseMajorActivation({joinDefense: true})}>{i18n.chain.vq.activation.joinDefense}</VqButton>}
            {POWERS.filter((power) => power !== pending.power && ownerOf(G, power) !== playerID && ownerOf(G, power) !== undefined)
                .map((power) => <VqButton key={power} onClick={() => moves.chooseMajorActivation({war: power})}>{i18n.chain.vq.activation.activateWar} {powerName(power, vqLocale)}</VqButton>)}
        </>}
    </VqStack>;
};
