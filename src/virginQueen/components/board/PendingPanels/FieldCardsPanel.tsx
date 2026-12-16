import React from "react";
import i18n from "../../../../constant/i18n";
import {cardName} from "../../../constant/cards";
import {powerName} from "../../../constant/general";
import {ownerOf} from "../../../ownership";
import {fieldCardChoices} from "../../../util";
import {placeLabel, vqLocaleNow} from "../helpers";
import {PendingPanelProps} from "./types";
import {VqButton, VqStack, VqText} from "../../../ui";

/** Rule 14 step 1: sides declare Combat cards before a formal field battle. */
export const PendingFieldCardsPanel = ({G, moves, playerID}: PendingPanelProps) => {
    i18n.use();
    const pending = G.pendingFieldCards;
    if (pending === undefined || pending.responder === undefined) return null;
    const en = vqLocaleNow() === "en";
    const responder = pending.responder;
    const choices = fieldCardChoices(G, responder);
    const mine = ownerOf(G, responder) === playerID;
    return <VqStack spacing="sm">
        <VqText variant="subtitle">
            {en ? `${powerName(responder, "en")} declares Combat cards for the field battle at ${placeLabel(pending.space)}`
                : `${powerName(responder, "zh_CN")} 在 ${placeLabel(pending.space)} 野战前声明战斗牌`}
        </VqText>
        {mine ? <>
            {choices.length === 0 && <VqText variant="caption">{en ? "No legal Combat cards in hand." : "手中没有可用的战斗牌。"}</VqText>}
            {choices.map((id) => <VqButton key={id} variant="primary" small
                onClick={() => moves.chooseFieldBattleCard({choice: id})}>
                {en ? `Play ${cardName(id, "en")}` : `打出 ${cardName(id, "zh_CN")}`}
            </VqButton>)}
            <VqButton small onClick={() => moves.chooseFieldBattleCard({choice: "done"})}>
                {en ? "Done declaring" : "完成声明"}
            </VqButton>
        </> : <VqText variant="caption">
            {en ? `Waiting for ${powerName(responder, "en")}.` : `等待${powerName(responder, "zh_CN")}声明。`}
        </VqText>}
    </VqStack>;
};
