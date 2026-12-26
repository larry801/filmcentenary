import React from "react";
import i18n from "../../../../constant/i18n";
import {NavalKind, controllerName} from "../../../constant/general";
import {seatOwnerOf} from "../../../util";
import {armadaAbsorbChoices, navalLossChoices} from "../../../navalCombat";
import {placeLabel, vqLocaleNow} from "../helpers";
import {PendingPanelProps} from "./types";
import {VqButton, VqStack, VqText} from "../../../ui";

const KIND_LABEL: Record<NavalKind, {en: string; zh_CN: string}> = {
    galley: {en: "galley", zh_CN: "桨帆船"},
    galleon: {en: "galleon", zh_CN: "大帆船"},
    racebuilt: {en: "race-built galleon", zh_CN: "快帆船"},
    corsair: {en: "corsair", zh_CN: "海盗船"},
};

/**
 * Rule 16.2 step 8: the side that loses the ships picks them, and Spain may
 * first satisfy hits by downgrading the Armada (rule 23.2).
 */
export const PendingNavalCasualtiesPanel = ({G, moves, playerID}: PendingPanelProps) => {
    i18n.use();
    const pending = G.pendingNavalCasualties;
    if (pending === undefined) return null;
    const en = vqLocaleNow() === "en";
    const sidePower = pending.side === "attacker" ? pending.attacker : pending.enemy;
    const decider = pending.decider ?? sidePower;
    const mine = seatOwnerOf(G, decider) === playerID;
    const hits = pending.hits[pending.side];
    const losses = navalLossChoices(G);
    return <VqStack spacing="sm">
        <VqText variant="subtitle">
            {en ? `${controllerName(sidePower, "en")} chooses the naval casualties at ${placeLabel(pending.location)}`
                : `${controllerName(sidePower, "zh_CN")} 选择 ${placeLabel(pending.location)} 海战的损失`}
        </VqText>
        <VqText variant="caption" muted>
            {en ? `${hits} hit(s) remain against ${controllerName(sidePower, "en")}.`
                : `${controllerName(sidePower, "zh_CN")} 还剩 ${hits} 点命中需要承受。`}
        </VqText>
        {pending.step === "armada" ? <VqStack spacing="sm">
            <VqText variant="caption">
                {en ? `Spanish Armada strength ${G.armada?.strength ?? 0}: absorb an even number of hits, one level per two hits.`
                    : `西班牙无敌舰队强度 ${G.armada?.strength ?? 0}：可吸收偶数点命中，每 2 点降一级。`}
            </VqText>
            {mine && armadaAbsorbChoices(G).map((absorb) => <VqButton key={absorb} variant="primary" small
                onClick={() => moves.chooseArmadaAbsorb({absorb})}>
                {absorb === 0
                    ? (en ? "Take the hits on the ships" : "由舰船承受命中")
                    : (en ? `Armada absorbs ${absorb} hit(s)` : `无敌舰队吸收 ${absorb} 点命中`)}
            </VqButton>)}
            {!mine && <VqText variant="caption">
                {en ? `Waiting for ${controllerName(decider, "en")}.` : `等待${controllerName(decider, "zh_CN")}决定。`}
            </VqText>}
        </VqStack> : <VqStack spacing="sm">
            {mine && losses.map((choice) => <VqButton key={choice.kind} variant="primary" small
                onClick={() => moves.chooseNavalLoss({kind: choice.kind})}>
                {en ? `Lose 1 ${KIND_LABEL[choice.kind].en}` : `损失 1 艘${KIND_LABEL[choice.kind].zh_CN}`}
            </VqButton>)}
            {!mine && <VqText variant="caption">
                {en ? `Waiting for ${controllerName(decider, "en")}.` : `等待${controllerName(decider, "zh_CN")}决定。`}
            </VqText>}
        </VqStack>}
    </VqStack>;
};
