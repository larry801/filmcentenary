import React from "react";
import {cardName} from "../../../constant/cards";
import {ownerOf} from "../../../ownership";
import {powerName} from "../../../constant/general";
import {vqLocaleNow} from "../helpers";
import {PendingPanelProps} from "./types";
import {VqButton, VqText, VqStack} from "../../../ui";

/** #80 The Black Queen option 3: inspect the target hand, then choose take/draw. */
export const PendingBlackQueenPanel = ({G, moves, playerID}: PendingPanelProps) => {
    const pending = G.pendingBlackQueen;
    if (pending === undefined) return null;
    const locale = vqLocaleNow();
    const canChoose = ownerOf(G, pending.power) === playerID;
    const inspection = G.espionage?.inspections.find((entry) =>
        entry.viewer === pending.power && entry.target === pending.target);
    return <VqStack>
        <VqText variant="body">{locale === "en" ? "The Black Queen (#80)" : "黑太后 (#80)"}</VqText>
        <VqText variant="body">
            {locale === "en"
                ? `${powerName(pending.target, locale)}'s hand: ${inspection?.cards.map((id) => cardName(id, locale)).join(", ") || "—"}`
                : `${powerName(pending.target, locale)}的手牌：${inspection?.cards.map((id) => cardName(id, locale)).join("、") || "—"}`}
        </VqText>
        {canChoose ? <VqStack direction="row" spacing="sm" wrap>
            <VqButton variant="primary" small onClick={() => moves.chooseBlackQueen({choice: "take"})}>
                {locale === "en" ? "Take a random card" : "随机取一张牌"}
            </VqButton>
            <VqButton small onClick={() => moves.chooseBlackQueen({choice: "draw"})}>
                {locale === "en" ? "Draw 2 instead" : "改为抽 2 张"}
            </VqButton>
        </VqStack> : <VqText variant="caption">
            {locale === "en" ? "Waiting for France to choose." : "等待法国选择。"}
        </VqText>}
    </VqStack>;
};
