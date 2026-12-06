import React from "react";
import i18n from "../../../../constant/i18n";
import {powerName, Power} from "../../../constant/general";
import {cardName} from "../../../constant/cards";
import {spaceName} from "../../../mapData";
import {ownerOf} from "../../../ownership";
import {tutorialEventOptions} from "../../../tutorialEvents";
import {PendingPanelProps} from "./types";
import {VqButton, VqText, VqStack} from "../../../ui";

/** Scripted tutorial event response. */
export const PendingTutorialEventPanel = ({G, moves, playerID}: PendingPanelProps) => {
    i18n.use();
    const vqLocale = (i18n.getLocaleName() === "en" ? "en" : "zh_CN") as "en" | "zh_CN";
    if (G.pendingTutorialEvent === undefined) return null;
    const pending = G.pendingTutorialEvent;
    return <VqStack>
        <VqText variant="body">{cardName(pending.cardId, vqLocale)} · {i18n.chain.vq.tutorialEvent.waiting} {powerName(pending.responding, vqLocale)} {i18n.chain.vq.tutorialEvent.choose}{i18n.chain.vq.punct.period}</VqText>
        {pending.step === "roadFormation" && <VqText variant="body">
            {i18n.chain.vq.tutorialEvent.roadFormation}
        </VqText>}
        {pending.step === "tribute" && <VqText variant="body">
            {i18n.chain.vq.tribute.desc}
        </VqText>}
        {(pending.step === "tribute" || pending.step === "acceptTribute") && pending.space !== undefined && <VqText variant="caption" muted>
            {i18n.chain.vq.tribute.waiting} {powerName(pending.space as Power, vqLocale)}
        </VqText>}
        {pending.step === "rebelLosses" && <VqText variant="body">
            {spaceName(pending.space!, vqLocale)}{i18n.chain.vq.punct.colon}{i18n.chain.vq.tutorialEvent.remaining} {pending.remaining} {i18n.chain.vq.tutorialEvent.losses}{i18n.chain.vq.punct.period}
        </VqText>}
        {ownerOf(G, pending.responding) === playerID && tutorialEventOptions(G).map((entry) =>
            <VqButton key={entry.id} onClick={() => moves.chooseTutorialEvent({choice: entry.id})}>{entry.label}</VqButton>)}
    </VqStack>;
};
