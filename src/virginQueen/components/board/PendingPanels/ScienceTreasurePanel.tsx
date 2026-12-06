import React from "react";
import i18n from "../../../../constant/i18n";
import {powerName} from "../../../constant/general";
import {ownerOf} from "../../../ownership";
import {scienceBonusName} from "../../../scenario";
import {eligibleScienceBonuses} from "../../../util";
import {vqLocaleNow} from "../helpers";
import {PendingPanelProps} from "./types";
import {VqButton, VqText, VqStack} from "../../../ui";

/** Rule 11: a Science Bonus treasure immediately claims an unclaimed bonus. */
export const PendingScienceTreasurePanel = ({G, moves, playerID}: PendingPanelProps) => {
    i18n.use();
    const locale = vqLocaleNow();
    const pending = G.pendingScienceTreasure;
    if (pending === undefined) return null;
    const t = i18n.chain.vq.turn.scienceTreasure;
    const canChoose = ownerOf(G, pending.power) === playerID;
    const bonuses = eligibleScienceBonuses(G, pending.power);
    return <VqStack>
        <VqText variant="body">{t.title} · {powerName(pending.power, locale)}</VqText>
        {canChoose ? <>
            <VqText variant="body">{t.hint}</VqText>
            <VqStack direction="row" spacing="sm" wrap>
                {bonuses.map((bonus) => <VqButton key={bonus.id}
                    onClick={() => moves.chooseScienceTreasureBonus({bonus: bonus.id})}>
                    {scienceBonusName(bonus, locale)}
                </VqButton>)}
            </VqStack>
        </> : <VqText variant="body">{t.waiting}</VqText>}
    </VqStack>;
};
