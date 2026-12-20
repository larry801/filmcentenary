import React from "react";
import i18n from "../../../../constant/i18n";
import {powerName} from "../../../constant/general";
import {ownerOf} from "../../../ownership";
import {tributeOptions} from "../../../moves";
import {PendingPanelProps} from "./types";
import {VqButton, VqText, VqStack} from "../../../ui";

/** Ottoman Tribute (#2) response window: the target pays or refuses. */
export const PendingTributePanel = ({G, moves, playerID}: PendingPanelProps) => {
    i18n.use();
    const vqLocale = (i18n.getLocaleName() === "en" ? "en" : "zh_CN") as "en" | "zh_CN";
    if (G.pendingTribute === undefined) return null;
    const pending = G.pendingTribute;
    const t = i18n.chain.vq.tribute;
    const canChoose = ownerOf(G, pending.responding) === playerID;
    return <VqStack>
        <VqText variant="body">{t.title} · {t.waiting} {powerName(pending.responding, vqLocale)}</VqText>
        {canChoose && <>
            <VqText variant="body">{pending.step === "offer" ? t.choose : t.chooseAccept}</VqText>
            <VqStack direction="row" spacing="sm" wrap>
                {tributeOptions(G).map((option) => <VqButton key={option.id}
                    onClick={() => moves.chooseTribute({choice: option.id})}>{option.label}</VqButton>)}
            </VqStack>
        </>}
    </VqStack>;
};
