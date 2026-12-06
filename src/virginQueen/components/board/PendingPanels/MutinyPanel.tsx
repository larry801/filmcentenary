import React from "react";
import i18n from "../../../../constant/i18n";
import {powerName} from "../../../constant/general";
import {spaceName} from "../../../mapData";
import {ownerOf} from "../../../ownership";
import {mutinyDiscardOptions} from "../../../moves";
import {PendingPanelProps} from "./types";
import {VqButton, VqText, VqStack} from "../../../ui";

/** Army Mutiny (#17): the struck power discards a card to keep some regulars. */
export const PendingMutinyPanel = ({G, moves, playerID}: PendingPanelProps) => {
    i18n.use();
    const vqLocale = (i18n.getLocaleName() === "en" ? "en" : "zh_CN") as "en" | "zh_CN";
    if (G.pendingMutiny === undefined) return null;
    const pending = G.pendingMutiny;
    const t = i18n.chain.vq.mutiny;
    const canChoose = ownerOf(G, pending.owner) === playerID;
    return <VqStack>
        <VqText variant="body">{t.title} · {t.waiting} {powerName(pending.owner, vqLocale)}</VqText>
        <VqText variant="body">{spaceName(pending.space, vqLocale)}</VqText>
        {canChoose && <>
            <VqText variant="caption" muted>{t.choose}</VqText>
            <VqStack direction="row" spacing="sm" wrap>
                {mutinyDiscardOptions(G).map((option) => <VqButton key={option.card}
                    onClick={() => moves.chooseMutinyDiscard({card: option.card})}>{option.label}</VqButton>)}
            </VqStack>
        </>}
    </VqStack>;
};
