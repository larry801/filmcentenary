import React from "react";
import i18n from "../../../../constant/i18n";
import {powerName} from "../../../constant/general";
import {spaceName} from "../../../mapData";
import {ownerOf} from "../../../ownership";
import {intercessionChoiceOptions} from "../../../moves";
import {PendingPanelProps} from "./types";
import {VqButton, VqText, VqStack} from "../../../ui";

/**
 * Holy Roman Intercession (#34): the power just at war with the HRE rolls five
 * dice and places one Unrest per 1 in any HRE home space.  The HRE does not
 * choose; the enemy does, so this panel opens on the enemy's seat.
 */
export const PendingIntercessionPanel = ({G, moves, playerID}: PendingPanelProps) => {
    i18n.use();
    const vqLocale = (i18n.getLocaleName() === "en" ? "en" : "zh_CN") as "en" | "zh_CN";
    if (G.pendingIntercession === undefined) return null;
    const pending = G.pendingIntercession;
    const t = i18n.chain.vq.intercession;
    const canChoose = ownerOf(G, pending.responding) === playerID;
    return <VqStack>
        <VqText variant="body">{t.title} · {t.waiting} {powerName(pending.responding, vqLocale)}</VqText>
        <VqText variant="caption" muted>{G.lastRolls}</VqText>
        {canChoose && <>
            <VqText variant="body">{t.choose.replace("{count}", String(pending.remaining))}{i18n.chain.vq.punct.period}</VqText>
            <VqStack direction="row" spacing="sm" wrap>
                {intercessionChoiceOptions(G).map((option) => <VqButton key={option.id}
                    onClick={() => moves.chooseIntercessionUnrest({space: option.id})}>{spaceName(option.id, vqLocale)}</VqButton>)}
                <VqButton variant="text" small onClick={() => moves.chooseIntercessionUnrest({space: "auto"})}>
                    {t.auto}
                </VqButton>
            </VqStack>
        </>}
    </VqStack>;
};
