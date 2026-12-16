import React from "react";
import i18n from "../../../../constant/i18n";
import {cardName} from "../../../constant/cards";
import {powerName} from "../../../constant/general";
import {ownerOf} from "../../../ownership";
import {assaultCardChoices} from "../../../util";
import {placeLabel, vqLocaleNow} from "../helpers";
import {PendingPanelProps} from "./types";
import {VqButton, VqStack, VqText} from "../../../ui";

/** Rule 15.1 steps 5-6: declarations before assault dice. */
export const PendingAssaultCardsPanel = ({G, moves, playerID}: PendingPanelProps) => {
    i18n.use();
    const pending = G.pendingAssaultCards;
    if (pending === undefined || pending.responder === undefined) return null;
    const en = vqLocaleNow() === "en";
    const responder = pending.responder;
    const choices = assaultCardChoices(G, responder, pending.attacker, pending.defenders, pending.space);
    const mine = ownerOf(G, responder) === playerID;
    return <VqStack spacing="sm">
        <VqText variant="subtitle">
            {en ? `${powerName(responder, "en")} declares Combat cards for the assault on ${placeLabel(pending.space)}`
                : `${powerName(responder, "zh_CN")} 在 ${placeLabel(pending.space)} 攻城前声明战斗牌`}
        </VqText>
        {mine ? <>
            {choices.length === 0 && <VqText variant="caption">{en ? "No legal Combat cards in hand." : "手中没有可用的战斗牌。"}</VqText>}
            {choices.map((id) => <VqButton key={id} variant="primary" small
                onClick={() => moves.chooseAssaultCard({choice: id})}>
                {en ? `Play ${cardName(id, "en")}` : `打出 ${cardName(id, "zh_CN")}`}
            </VqButton>)}
            <VqButton small onClick={() => moves.chooseAssaultCard({choice: "done"})}>
                {en ? "Done declaring" : "完成声明"}
            </VqButton>
        </> : <VqText variant="caption">
            {en ? `Waiting for ${powerName(responder, "en")}.` : `等待${powerName(responder, "zh_CN")}声明。`}
        </VqText>}
    </VqStack>;
};
