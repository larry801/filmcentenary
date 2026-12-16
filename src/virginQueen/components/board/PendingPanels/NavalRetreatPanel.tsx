import React from "react";
import i18n from "../../../../constant/i18n";
import {powerName} from "../../../constant/general";
import {ownerOf} from "../../../ownership";
import {placeLabel, vqLocaleNow} from "../helpers";
import {PendingPanelProps} from "./types";
import {VqButton, VqStack, VqText} from "../../../ui";

/** Rule 16.2 step 9: choose the legal destination for the retreating fleet. */
export const PendingNavalRetreatPanel = ({G, moves, playerID}: PendingPanelProps) => {
    i18n.use();
    const pending = G.pendingNavalRetreat;
    if (pending === undefined) return null;
    const en = vqLocaleNow() === "en";
    const mine = ownerOf(G, pending.decider) === playerID;
    return <VqStack spacing="sm">
        <VqText variant="subtitle">
            {en ? `${powerName(pending.decider, "en")} must choose the naval retreat from ${placeLabel(pending.location)}`
                : `${powerName(pending.decider, "zh_CN")} 选择从 ${placeLabel(pending.location)} 撤退的目的地`}
        </VqText>
        <VqText variant="caption" muted>
            {en ? "The fleet retreats to the chosen legal adjacent port or sea zone."
                : "舰队撤退到所选的合法相邻港口或海域。"}
        </VqText>
        {mine ? pending.candidates.map((id) => <VqButton key={id} variant="primary" small
            onClick={() => moves.chooseNavalRetreat({destination: id})}>
            {en ? `Retreat to ${placeLabel(id)}` : `撤退到 ${placeLabel(id)}`}
        </VqButton>) : <VqText variant="caption">
            {en ? `Waiting for ${powerName(pending.decider, "en")}.` : `等待${powerName(pending.decider, "zh_CN")}决定。`}
        </VqText>}
    </VqStack>;
};
