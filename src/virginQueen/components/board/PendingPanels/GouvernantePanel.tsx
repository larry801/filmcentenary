import React from "react";
import {ownerOf} from "../../../ownership";
import {placeLabel, vqLocaleNow} from "../helpers";
import {PendingPanelProps} from "./types";
import {VqButton, VqText, VqStack} from "../../../ui";

/** #33 Gouvernante de France: the Protestant chooses the spaces to convert. */
export const PendingGouvernantePanel = ({G, moves, playerID}: PendingPanelProps) => {
    const pending = G.pendingGouvernante;
    const [selected, setSelected] = React.useState<string[]>([]);
    if (pending === undefined) return null;
    const locale = vqLocaleNow();
    const canChoose = ownerOf(G, pending.chooser) === playerID;
    const needed = Math.min(pending.result, pending.eligible.length);
    const toggle = (id: string) => setSelected((current) =>
        current.includes(id) ? current.filter((entry) => entry !== id)
            : current.length < needed ? [...current, id] : current);
    return <VqStack>
        <VqText variant="body">{locale === "en" ? "Gouvernante de France (#33)" : "法兰西的女管家 (#33)"}</VqText>
        <VqText variant="body">
            {locale === "en"
                ? `Result ${pending.result}: the Protestant chooses ${needed} French space(s) to convert.`
                : `结果 ${pending.result}：新教选择 ${needed} 个法兰西地区进行转化。`}
        </VqText>
        {canChoose ? <>
            <VqStack direction="row" spacing="sm" wrap>
                {pending.eligible.map((id) => <VqButton key={id} small
                    variant={selected.includes(id) ? "contained" : "outlined"}
                    aria-pressed={selected.includes(id)}
                    onClick={() => toggle(id)}>
                    {placeLabel(id)}
                </VqButton>)}
            </VqStack>
            <VqButton variant="primary" disabled={selected.length !== needed}
                onClick={() => moves.chooseGouvernanteSpaces({spaces: selected})}>
                {locale === "en" ? "Confirm" : "确认"}
            </VqButton>
        </> : <VqText variant="caption">
            {locale === "en" ? "Waiting for the Protestant player." : "等待新教玩家选择。"}
        </VqText>}
    </VqStack>;
};
