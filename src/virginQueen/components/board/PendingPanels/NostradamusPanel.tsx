import React from "react";
import {cardName} from "../../../constant/cards";
import {ownerOf} from "../../../ownership";
import {vqLocaleNow} from "../helpers";
import {PendingPanelProps} from "./types";
import {VqButton, VqStack, VqText} from "../../../ui";

/** #63 Nostradamus' Prophecies: the executing player keeps one drawn card. */
export const PendingNostradamusPanel = ({G, moves, playerID}: PendingPanelProps) => {
    const pending = G.pendingNostradamus;
    if (pending === undefined) return null;
    const locale = vqLocaleNow();
    const canChoose = ownerOf(G, pending.power) === playerID;
    return <VqStack>
        <VqText variant="body">{locale === "en" ? "Nostradamus' Prophecies (#63)" : "诺查丹玛斯预言 (#63)"}</VqText>
        <VqText variant="body">
            {locale === "en"
                ? "Choose one of the drawn cards to keep; the rest are shuffled back into the deck."
                : "选择一张抽到的牌保留，其余洗回牌堆。"}
        </VqText>
        {canChoose ? <VqStack direction="row" spacing="sm" wrap>
            {pending.drawn.map((id) => <VqButton key={id} small
                onClick={() => moves.chooseNostradamusKeep({cardId: id})}>
                {cardName(id, locale)}
            </VqButton>)}
        </VqStack> : <VqText variant="caption">
            {locale === "en" ? "Waiting for the executing player." : "等待执行事件的玩家选择。"}
        </VqText>}
    </VqStack>;
};
