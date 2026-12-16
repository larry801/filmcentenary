import React from "react";
import i18n from "../../../../constant/i18n";
import {LandKind, LandStack, landCount} from "../../../constant/general";
import {ownerOf} from "../../../ownership";
import {placeLabel, vqLocaleNow} from "../helpers";
import {PendingPanelProps} from "./types";
import {VqButton, VqStack, VqText} from "../../../ui";

/** Rule 15.2: choose units inside a besieged fortification that do not fight. */
export const PendingReliefWithholdPanel = ({G, moves, playerID}: PendingPanelProps) => {
    i18n.use();
    const pending = G.pendingReliefWithhold;
    const [chosen, setChosen] = React.useState<LandStack | null>(null);
    React.useEffect(() => { setChosen(null); }, [pending?.space, pending?.from]);
    if (pending === undefined) return null;
    const en = vqLocaleNow() === "en";
    const inside = pending.inside;
    const withhold: LandStack = chosen ?? {regular: 0, merc: 0, cav: 0};
    const mine = ownerOf(G, pending.power) === playerID;
    const kindLabel = (kind: LandKind): string =>
        kind === "regular" ? (en ? "Regulars" : "正规军") : kind === "merc" ? (en ? "Mercenaries" : "雇佣兵")
            : (en ? "Cavalry" : "骑兵");
    const adjust = (kind: LandKind, delta: number): void => {
        setChosen({...withhold, [kind]: Math.max(0, Math.min(inside[kind], withhold[kind] + delta))});
    };
    return <VqStack spacing="sm">
        <VqText variant="subtitle">
            {en ? `Relief battle at ${placeLabel(pending.space)}: choose units inside to withhold`
                : `解围战 ${placeLabel(pending.space)}：选择要塞内不参战的单位`}
        </VqText>
        <VqText variant="caption" muted>
            {en ? "Units controlled by the relief power that started the impulse inside the fortification may be withheld from the field battle."
                : "与解围方同一主要势力、本行动轮开始时已在要塞内的单位可以选择不参加野战。"}
        </VqText>
        {(["regular", "merc", "cav"] as const).map((kind) => <VqStack direction="row" spacing="sm"
            key={kind} sx={{alignItems: "center"}}>
            <VqText variant="caption" sx={{minWidth: 80}}>{kindLabel(kind)}</VqText>
            <VqButton small disabled={!mine || withhold[kind] <= 0} onClick={() => adjust(kind, -1)}>−</VqButton>
            <VqText variant="caption">{withhold[kind]} / {inside[kind]}</VqText>
            <VqButton small disabled={!mine || withhold[kind] >= inside[kind]} onClick={() => adjust(kind, 1)}>+</VqButton>
        </VqStack>)}
        <VqText variant="caption">
            {en ? `Withheld: ${landCount(withhold)}; participating inside: ${landCount(inside) - landCount(withhold)}`
                : `不参战 ${landCount(withhold)}；参战要塞守军 ${landCount(inside) - landCount(withhold)}`}
        </VqText>
        {mine && <VqButton variant="primary" small
            onClick={() => moves.chooseReliefWithhold({withhold})}>
            {en ? "Fight the relief battle" : "进行解围战"}
        </VqButton>}
        {!mine && <VqText variant="caption">{en ? "Waiting for the relieving power." : "等待解围方决定。"}</VqText>}
    </VqStack>;
};
