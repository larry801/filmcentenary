import React from "react";
import i18n from "../../../../constant/i18n";
import {isPower, powerName} from "../../../constant/general";
import {spaceName} from "../../../mapData";
import {ownerOf} from "../../../ownership";
import {cityRebelsDecider, cityRebelsLossOptions} from "../../../moves";
import {PendingPanelProps} from "./types";
import {VqButton, VqText, VqStack} from "../../../ui";

/**
 * City rebels (#18) loss allocation.  An allied minor's garrison is decided by
 * the major that owns the minor, so the seat test has to follow the same
 * helper the move guard uses; testing `isPower(controller)` alone left the
 * panel with no buttons while every seat was blocked from passing.
 */
export const PendingCityRebelsPanel = ({G, moves, playerID}: PendingPanelProps) => {
    i18n.use();
    const vqLocale = (i18n.getLocaleName() === "en" ? "en" : "zh_CN") as "en" | "zh_CN";
    if (G.pendingCityRebels === undefined) return null;
    const pending = G.pendingCityRebels;
    const decider = cityRebelsDecider(G, pending.controller);
    const canChoose = decider !== undefined && ownerOf(G, decider) === playerID;
    return <VqStack>
        <VqText variant="body">{i18n.chain.vq.cityRebels.title} · {i18n.chain.vq.cityRebels.waiting} {isPower(pending.controller) ? powerName(pending.controller, vqLocale) : pending.controller} {i18n.chain.vq.cityRebels.allocate}{i18n.chain.vq.punct.period}</VqText>
        {canChoose && <>
            <VqText variant="body">
                {spaceName(pending.space, vqLocale)}{i18n.chain.vq.punct.colon}{i18n.chain.vq.cityRebels.remaining} {pending.remaining} {i18n.chain.vq.cityRebels.units}{i18n.chain.vq.punct.period}
            </VqText>
            <VqStack direction="row" spacing="sm" wrap>
                {cityRebelsLossOptions(G).map((entry) => <VqButton small key={entry.kind}
                    onClick={() => moves.chooseCityRebelsLoss({kind: entry.kind})}>
                    {entry.label}
                </VqButton>)}
                <VqButton variant="text" small onClick={() => moves.chooseCityRebelsLoss({kind: "auto"})}>
                    {i18n.chain.vq.cityRebels.auto}
                </VqButton>
            </VqStack>
        </>}
    </VqStack>;
};
