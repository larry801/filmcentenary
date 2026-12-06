import React from "react";
import i18n from "../../../../constant/i18n";
import {powerName} from "../../../constant/general";
import {ownerOf} from "../../../ownership";
import {vqLocaleNow} from "../helpers";
import {PendingPanelProps} from "./types";
import {VqButton, VqText, VqStack} from "../../../ui";

/**
 * Rule 18.5 step 4: after the conversion dice are rolled the power may cancel
 * one Unrest marker by reducing a "6" to a "5".  The downgrade is chosen here
 * because it turns that die into a minor conversion.
 */
export const PendingConversionPanel = ({G, moves, playerID, ctx}: PendingPanelProps) => {
    i18n.use();
    const locale = vqLocaleNow();
    const pending = G.pendingConversion;
    if (pending === undefined) return null;
    const t = i18n.chain.vq.turn.conversion;
    const isOwner = ownerOf(G, pending.power) === playerID;
    // Event/response conversions can belong to a power other than the active
    // seat.  That seat may resolve the choice on its behalf so play never stalls.
    const isActiveSeat = playerID !== null && ctx !== undefined &&
        (playerID === ctx.currentPlayer || ctx.activePlayers?.[playerID] !== undefined);
    const canChoose = isOwner || isActiveSeat;
    const sixes = pending.dice.map((die, index) => ({die, index})).filter((entry) => entry.die === 6);
    return <VqStack>
        <VqText variant="body">{t.title} · {powerName(pending.power, locale)}</VqText>
        <VqText variant="body">{t.rolls}: [{pending.dice.join(", ")}]</VqText>
        {canChoose ? <>
            <VqText variant="body">{t.hint}</VqText>
            {!isOwner && <VqText variant="caption" muted>{t.proxy}</VqText>}
            <VqStack direction="row" spacing="sm" wrap>
                <VqButton onClick={() => moves.chooseConversionNullify({downgrade: "none"})}>
                    {t.keep}
                </VqButton>
                {sixes.map((entry) => <VqButton variant="primary" key={entry.index}
                    onClick={() => moves.chooseConversionNullify({downgrade: entry.index})}>
                    {t.downgrade} #{entry.index + 1}
                </VqButton>)}
            </VqStack>
        </> : <VqText variant="body">{t.waiting}</VqText>}
    </VqStack>;
};
