import React from "react";
import i18n from "../../../../constant/i18n";
import {minorName, powerName} from "../../../constant/general";
import {ownerOf} from "../../../ownership";
import {PendingPanelProps} from "./types";
import {VqButton, VqText, VqStack} from "../../../ui";

/**
 * Rule 9.4 step 4 / 24.2 step 2: the two decisions a minor-power status check
 * can leave open — the winner's Intervention-or-Isolation choice, and a
 * power already at war with the minor choosing whether to declare war on the
 * activator now that the minor has been activated.
 */
export const PendingMinorDiplomacyPanel = ({G, moves, playerID}: PendingPanelProps) => {
    i18n.use();
    const vqLocale = (i18n.getLocaleName() === "en" ? "en" : "zh_CN") as "en" | "zh_CN";
    const t = i18n.chain.vq.minorDiplomacy;
    const intervention = G.pendingMinorIntervention;
    if (intervention !== undefined) {
        const power = intervention.remaining[0];
        const canChoose = power !== undefined && ownerOf(G, power) === playerID;
        return <VqStack>
            <VqText variant="body">{t.interventionTitle} · {minorName(intervention.minor, vqLocale)}</VqText>
            <VqText variant="body">
                {t.interventionWaiting} {power === undefined ? "" : powerName(power, vqLocale)}
            </VqText>
            {canChoose && <>
                <VqText variant="body">{t.interventionChoose}</VqText>
                <VqButton onClick={() => moves.chooseMinorIntervention({choice: "intervene"})}>{t.intervene}</VqButton>
                <VqButton onClick={() => moves.chooseMinorIntervention({choice: "isolate"})}>{t.isolate}</VqButton>
            </>}
        </VqStack>;
    }
    const war = G.pendingMinorWarDeclarations;
    if (war === undefined) return null;
    const power = war.remaining[0];
    const canChoose = power !== undefined && ownerOf(G, power) === playerID;
    return <VqStack>
        <VqText variant="body">
            {t.warTitle} · {minorName(war.minor, vqLocale)} · {powerName(war.activator, vqLocale)}
        </VqText>
        <VqText variant="body">{t.warWaiting} {power === undefined ? "" : powerName(power, vqLocale)}</VqText>
        {canChoose && <>
            <VqText variant="caption">{t.warHint}</VqText>
            <VqButton onClick={() => moves.respondMinorWarDeclaration({declare: true})}>{t.declare}</VqButton>
            <VqButton onClick={() => moves.respondMinorWarDeclaration({declare: false})}>{t.decline}</VqButton>
        </>}
    </VqStack>;
};
