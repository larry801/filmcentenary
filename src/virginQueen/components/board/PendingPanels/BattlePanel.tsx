import React from "react";
import i18n from "../../../../constant/i18n";
import {powerName} from "../../../constant/general";
import {mapName} from "../../../mapData";
import {ownerOf} from "../../../ownership";
import {battleOptions} from "../../../combat";
import {PendingPanelProps} from "./types";
import {VqButton, VqText, VqStack} from "../../../ui";

export interface PendingBattlePanelProps extends PendingPanelProps {
    /** Virgin Queen combat-card retrieval options for this player. */
    retrieve: {cardId: string; target?: unknown; label: string}[];
}

/** Battle choice window (field or naval). */
export const PendingBattlePanel = ({G, moves, playerID, retrieve}: PendingBattlePanelProps) => {
    i18n.use();
    const vqLocale = (i18n.getLocaleName() === "en" ? "en" : "zh_CN") as "en" | "zh_CN";
    if (G.pendingBattle === undefined) return null;
    const battle = G.pendingBattle;
    const text = i18n.chain.vq.battle;
    return <VqStack>
        <VqText variant="body">{text.title}{i18n.chain.vq.punct.colon}{mapName(battle.location, vqLocale)} · {text.waiting} {powerName(battle.responding, vqLocale)} {text.choose}{i18n.chain.vq.punct.period}</VqText>
        <VqText variant="subtitle">{text.steps[battle.step]}</VqText>
        {battle.rolls && <VqStack spacing="sm" className="vq-battle-results">
            {(["attacker", "defender"] as const).map((side) => <VqText variant="body" key={side}>
                {text[side]} · {powerName(battle[side], vqLocale)}: [{battle.rolls![side].join(", ")}] · {battle.hitCounts?.[side] ?? 0} {text.hits}
                {battle.losses && ` · ${text.losses}: ${battle.losses[side]}`}
            </VqText>)}
        </VqStack>}
        {ownerOf(G, G.pendingBattle.responding) === playerID && battleOptions(G).map((option) =>
            <VqButton key={option.id} onClick={() => moves.chooseBattle({choice: option.id})}>{option.label}</VqButton>)}
        {retrieve.length > 0 && <VqStack spacing="sm">
            <VqText variant="body">{i18n.chain.vq.battle.retrieve}</VqText>
            <VqStack direction="row" spacing="sm" wrap>
                {retrieve.map((option) =>
                    <VqButton small key={option.cardId}
                            onClick={() => moves.playVirginQueenCombat({target: option.target})}>{option.label}</VqButton>)}
            </VqStack>
        </VqStack>}
    </VqStack>;
};
