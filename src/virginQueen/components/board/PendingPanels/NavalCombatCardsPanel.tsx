import React from "react";
import i18n from "../../../../constant/i18n";
import {cardName} from "../../../constant/cards";
import {controllerName} from "../../../constant/general";
import {navalAfterRollCardChoices, navalCombatCardChoices} from "../../../navalCombat";
import {seatOwnerOf} from "../../../util";
import {placeLabel, vqLocaleNow} from "../helpers";
import {PendingPanelProps} from "./types";
import {VqButton, VqStack, VqText} from "../../../ui";

/** Rule 16.2 steps 3-4 and step 6: declare naval Combat cards. */
export const PendingNavalCombatCardsPanel = ({G, moves, playerID}: PendingPanelProps) => {
    i18n.use();
    const beforeRoll = G.pendingNavalCards;
    const afterRoll = G.pendingNavalAfterRoll;
    const pending = beforeRoll ?? afterRoll;
    if (pending === undefined || pending.responder === undefined) return null;
    const en = vqLocaleNow() === "en";
    const after = beforeRoll === undefined;
    const responder = pending.responder;
    const choices = after
        ? navalAfterRollCardChoices(G, responder, pending.location)
        : navalCombatCardChoices(G, responder);
    const mine = seatOwnerOf(G, responder) === playerID;
    return <VqStack spacing="sm">
        <VqText variant="subtitle">
            {after
                ? (en ? `${controllerName(responder, "en")}: after the naval dice at ${placeLabel(pending.location)}`
                    : `${controllerName(responder, "zh_CN")}：${placeLabel(pending.location)} 海战掷骰后响应`)
                : (en ? `${controllerName(responder, "en")} declares Combat cards before naval dice at ${placeLabel(pending.location)}`
                    : `${controllerName(responder, "zh_CN")} 在 ${placeLabel(pending.location)} 海战掷骰前声明战斗牌`)}
        </VqText>
        {mine ? <>
            {choices.length === 0 && <VqText variant="caption">{en ? "No legal Combat cards in hand." : "手中没有可用的战斗牌。"}</VqText>}
            {choices.map((id) => <VqButton key={id} variant="primary" small
                onClick={() => after ? moves.chooseNavalAfterRollCard({choice: id}) : moves.chooseNavalCombatCard({choice: id})}>
                {en ? `Play ${cardName(id, "en")}` : `打出 ${cardName(id, "zh_CN")}`}
            </VqButton>)}
            <VqButton small onClick={() => after ? moves.chooseNavalAfterRollCard({choice: "done"}) : moves.chooseNavalCombatCard({choice: "done"})}>
                {en ? "Done declaring" : "完成声明"}
            </VqButton>
        </> : <VqText variant="caption">
            {en ? `Waiting for ${controllerName(responder, "en")}.` : `等待${controllerName(responder, "zh_CN")}声明。`}
        </VqText>}
    </VqStack>;
};
