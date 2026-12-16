import React from "react";
import i18n from "../../../../constant/i18n";
import {LEADER_BY_ID, leaderName} from "../../../constant/leaders";
import {LandKind, LandStack, landCount, powerName} from "../../../constant/general";
import {ownerOf} from "../../../ownership";
import {placeLabel, vqLocaleNow} from "../helpers";
import {PendingPanelProps} from "./types";
import {VqButton, VqStack, VqText} from "../../../ui";

/** Rule 13.3: choose destination, units and army leaders for one avoid attempt. */
export const PendingLandAvoidPanel = ({G, moves, playerID}: PendingPanelProps) => {
    i18n.use();
    const pending = G.pendingLandAvoid;
    const [destination, setDestination] = React.useState<string | undefined>();
    const [chosenUnits, setChosenUnits] = React.useState<LandStack | null>(null);
    const [chosenLeaders, setChosenLeaders] = React.useState<string[] | null>(null);
    const owner = pending?.owner;
    React.useEffect(() => {
        setDestination(undefined); setChosenUnits(null); setChosenLeaders(null);
    }, [owner, pending?.space]);
    if (pending === undefined || pending.owner === undefined || pending.major === undefined) return null;
    const en = vqLocaleNow() === "en";
    const stack = G.spaces[pending.space].land[pending.owner] ?? {regular: 0, merc: 0, cav: 0};
    const units: LandStack = chosenUnits ?? {...stack};
    const availableLeaders = G.spaces[pending.space].leaders
        .filter((id) => LEADER_BY_ID[id]?.power === pending.owner && LEADER_BY_ID[id].kind === "army");
    const leaders = chosenLeaders ?? availableLeaders;
    const mine = ownerOf(G, pending.major) === playerID;
    const kindLabel = (kind: LandKind): string =>
        kind === "regular" ? (en ? "Regulars" : "正规军") : kind === "merc" ? (en ? "Mercenaries" : "雇佣兵")
            : (en ? "Cavalry" : "骑兵");
    const adjust = (kind: LandKind, delta: number): void => {
        setChosenUnits({...units, [kind]: Math.max(0, Math.min(stack[kind], units[kind] + delta))});
    };
    const toggleLeader = (id: string): void => {
        setChosenLeaders(leaders.includes(id) ? leaders.filter((x) => x !== id) : [...leaders, id]);
    };
    const ready = destination !== undefined && (landCount(units) > 0 || leaders.length > 0);
    return <VqStack spacing="sm">
        <VqText variant="subtitle">
            {en ? `${powerName(pending.major, "en")} may avoid battle at ${placeLabel(pending.space)}`
                : `${powerName(pending.major, "zh_CN")} 是否在 ${placeLabel(pending.space)} 尝试避战`}
        </VqText>
        <VqText variant="caption" muted>
            {en ? "Choose a legal adjacent destination, any land units (any number; not limited to one formation) and army leaders to try to leave."
                : "先选择合法相邻目的地，再选择任意数量参试陆军单位（可超过一个编队）和将领；也可不尝试。"}
        </VqText>
        {mine ? <>
            <VqText variant="caption">{en ? "Destination" : "目的地"}</VqText>
            <VqStack direction="row" spacing="sm" wrap sx={{flexWrap: "wrap"}}>
                {(pending.destinations ?? []).map((id) =>
                    <VqButton key={id} small variant={destination === id ? "primary" : undefined}
                        onClick={() => setDestination(id)}>{placeLabel(id)}</VqButton>)}
            </VqStack>
            {(["regular", "merc", "cav"] as const).map((kind) => <VqStack direction="row" spacing="sm"
                key={kind} sx={{alignItems: "center"}}>
                <VqText variant="caption" sx={{minWidth: 80}}>{kindLabel(kind)}</VqText>
                <VqButton small disabled={units[kind] <= 0} onClick={() => adjust(kind, -1)}>−</VqButton>
                <VqText variant="caption">{units[kind]} / {stack[kind]}</VqText>
                <VqButton small disabled={units[kind] >= stack[kind]} onClick={() => adjust(kind, 1)}>+</VqButton>
            </VqStack>)}
            {availableLeaders.length > 0 && <VqStack direction="row" spacing="sm" wrap sx={{flexWrap: "wrap"}}>
                {availableLeaders.map((id) => <VqButton key={id} small
                    variant={leaders.includes(id) ? "primary" : undefined}
                    onClick={() => toggleLeader(id)}>{leaderName(id)}</VqButton>)}
            </VqStack>}
            <VqStack direction="row" spacing="sm" wrap sx={{flexWrap: "wrap"}}>
                <VqButton variant="primary" small disabled={!ready}
                    onClick={() => destination !== undefined &&
                        moves.chooseLandAvoid({attempt: true, destination, units, leaders})}>
                    {en ? "Attempt avoid battle" : "尝试避战"}
                </VqButton>
                <VqButton small onClick={() => moves.chooseLandAvoid({attempt: false})}>
                    {en ? "Do not attempt" : "不尝试避战"}
                </VqButton>
            </VqStack>
        </> : <VqText variant="caption">
            {en ? `Waiting for ${powerName(pending.major, "en")}.` : `等待${powerName(pending.major, "zh_CN")}决定。`}
        </VqText>}
    </VqStack>;
};
