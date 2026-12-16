import React from "react";
import i18n from "../../../../constant/i18n";
import {LandKind, LandStack, landCount} from "../../../constant/general";
import {ownerOf} from "../../../ownership";
import {placeLabel, vqLocaleNow} from "../helpers";
import {PendingPanelProps} from "./types";
import {VqButton, VqStack, VqText} from "../../../ui";

/** Rule 15.2: after a lost relief battle, choose the units that stay inside. */
export const PendingReliefSplitPanel = ({G, moves, playerID}: PendingPanelProps) => {
    i18n.use();
    const pending = G.pendingReliefSplit;
    const [chosen, setChosen] = React.useState<LandStack | null>(null);
    React.useEffect(() => { setChosen(null); }, [pending?.space, pending?.from]);
    if (pending === undefined) return null;
    const en = vqLocaleNow() === "en";
    const stack = G.spaces[pending.space].land[pending.power] ?? {regular: 0, merc: 0, cav: 0};
    const keep: LandStack = chosen ?? {regular: 0, merc: 0, cav: 0};
    const keepTotal = landCount(keep);
    const mine = ownerOf(G, pending.power) === playerID;
    const kindLabel = (kind: LandKind): string =>
        kind === "regular" ? (en ? "Regulars" : "正规军") : kind === "merc" ? (en ? "Mercenaries" : "雇佣兵")
            : (en ? "Cavalry" : "骑兵");
    const adjust = (kind: LandKind, delta: number): void => {
        const next = {...keep, [kind]: Math.max(0, Math.min(stack[kind], keep[kind] + delta))};
        if (landCount(next) <= pending.keepLimit) setChosen(next);
    };
    return <VqStack spacing="sm">
        <VqText variant="subtitle">
            {en ? `Relief battle lost at ${placeLabel(pending.space)}: choose the units that stay inside`
                : `解围战败 ${placeLabel(pending.space)}：选择留在要塞内的单位`}
        </VqText>
        <VqText variant="caption" muted>
            {en ? `At most ${pending.keepLimit} unit(s) may stay inside; the rest retreat to ${placeLabel(pending.from)}.`
                : `至多 ${pending.keepLimit} 支单位留在城内，其余撤回 ${placeLabel(pending.from)}。`}
        </VqText>
        {(["regular", "merc", "cav"] as const).map((kind) => <VqStack direction="row" spacing="sm"
            key={kind} sx={{alignItems: "center"}}>
            <VqText variant="caption" sx={{minWidth: 80}}>{kindLabel(kind)}</VqText>
            <VqButton small disabled={!mine || keep[kind] <= 0} onClick={() => adjust(kind, -1)}>−</VqButton>
            <VqText variant="caption">{keep[kind]} / {stack[kind]}</VqText>
            <VqButton small disabled={!mine || keep[kind] >= stack[kind] || keepTotal >= pending.keepLimit}
                onClick={() => adjust(kind, 1)}>+</VqButton>
        </VqStack>)}
        <VqText variant="caption">
            {en ? `Stay inside: ${keepTotal}; retreat outside: ${pending.pUnits - keepTotal}`
                : `留在城内 ${keepTotal}；撤出 ${pending.pUnits - keepTotal}`}
        </VqText>
        {mine && <VqButton variant="primary" small
            onClick={() => moves.chooseReliefSplit({keep: keepTotal, keepUnits: keep})}>
            {en ? "Confirm relief losses" : "确认解围战损"}
        </VqButton>}
        {!mine && <VqText variant="caption">{en ? "Waiting for the relieving power." : "等待解围方决定。"}</VqText>}
    </VqStack>;
};
