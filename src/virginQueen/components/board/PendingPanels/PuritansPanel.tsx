import React from "react";
import i18n from "../../../../constant/i18n";
import {powerName} from "../../../constant/general";
import {cardById} from "../../../constant/cards";
import {ownerOf} from "../../../ownership";
import {puritansOptions} from "../../../moves";
import {PendingPanelProps} from "./types";
import {VqButton, VqText, VqStack, VqChip} from "../../../ui";

/**
 * Puritans (#65): the printed text gives England the choice of effect and,
 * after a random draw, whether to discard the revealed card or hand it to the
 * Protestant.  The panel therefore opens on England's seat.
 */
export const PendingPuritansPanel = ({G, moves, playerID}: PendingPanelProps) => {
    i18n.use();
    const vqLocale = (i18n.getLocaleName() === "en" ? "en" : "zh_CN") as "en" | "zh_CN";
    if (G.pendingPuritans === undefined) return null;
    const pending = G.pendingPuritans;
    const t = i18n.chain.vq.puritans;
    const canChoose = ownerOf(G, pending.responding) === playerID;
    return <VqStack>
        <VqText variant="body">{t.title} · {t.waiting} {powerName(pending.responding, vqLocale)}</VqText>
        {pending.card !== undefined && <VqStack direction="row" spacing="sm" wrap sx={{alignItems: "center"}}>
            <VqText variant="caption" muted>{t.reveal}</VqText>
            <VqChip>{cardById(pending.card).name}</VqChip>
        </VqStack>}
        {canChoose && <>
            <VqText variant="body">{t.choose}</VqText>
            <VqStack direction="row" spacing="sm" wrap>
                {puritansOptions(G).map((option) => <VqButton key={option.id}
                    onClick={() => moves.choosePuritans({choice: option.id})}>{option.label}</VqButton>)}
            </VqStack>
        </>}
    </VqStack>;
};
