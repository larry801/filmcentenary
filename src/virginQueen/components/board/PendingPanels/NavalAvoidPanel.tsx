import React from "react";
import i18n from "../../../../constant/i18n";
import {powerName} from "../../../constant/general";
import {ownerOf} from "../../../ownership";
import {placeLabel, vqLocaleNow} from "../helpers";
import {PendingPanelProps} from "./types";
import {VqButton, VqStack, VqText} from "../../../ui";

/** Rule 16.1 step 5: the enemy fleet chooses whether/how to avoid battle. */
export const PendingNavalAvoidPanel = ({G, moves, playerID}: PendingPanelProps) => {
    i18n.use();
    const pending = G.pendingNavalAvoid;
    if (pending === undefined || pending.defender === undefined) return null;
    const en = vqLocaleNow() === "en";
    const defender = pending.defender;
    const mine = ownerOf(G, defender) === playerID;
    return <VqStack spacing="sm">
        <VqText variant="subtitle">
            {en ? `${powerName(defender, "en")} may avoid battle in ${placeLabel(pending.location)}`
                : `${powerName(defender, "zh_CN")} 是否在 ${placeLabel(pending.location)} 尝试避战`}
        </VqText>
        <VqText variant="caption" muted>
            {en ? "Choose a legal adjacent destination before rolling; a modified roll of 9+ succeeds and moves the whole fleet there."
                : "掷骰前先指定合法相邻目的地；修正后总数 9+ 成功，整支舰队移到该地。"}
        </VqText>
        {mine ? <>
            {(pending.candidates ?? []).map((id) =>
                <VqButton key={id} variant="primary" small
                    onClick={() => moves.chooseNavalAvoid({attempt: true, destination: id})}>
                    {en ? `Attempt avoid to ${placeLabel(id)}` : `尝试避战：前往 ${placeLabel(id)}`}
                </VqButton>)}
            <VqButton small onClick={() => moves.chooseNavalAvoid({attempt: false})}>
                {en ? "Do not attempt avoid battle" : "不尝试避战"}
            </VqButton>
        </> : <VqText variant="caption">
            {en ? `Waiting for ${powerName(defender, "en")}.` : `等待${powerName(defender, "zh_CN")}决定。`}
        </VqText>}
    </VqStack>;
};
