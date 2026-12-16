import React from "react";
import i18n from "../../../../constant/i18n";
import {LEADER_BY_ID, leaderName} from "../../../constant/leaders";
import {LandKind, LandStack, landCount, powerName} from "../../../constant/general";
import {ownerOf} from "../../../ownership";
import {formationCapacity} from "../../../util";
import {placeLabel, vqLocaleNow} from "../helpers";
import {PendingPanelProps} from "./types";
import {VqButton, VqStack, VqText} from "../../../ui";

/** Rule 13.2: an adjacent enemy owner declares an intercepting formation. */
export const PendingLandInterceptPanel = ({G, moves, playerID}: PendingPanelProps) => {
    i18n.use();
    const pending = G.pendingLandIntercept;
    const current = pending?.current;
    const [pickedLeaders, setPickedLeaders] = React.useState<string[] | null>(null);
    const [unitCounts, setUnitCounts] = React.useState<LandStack | null>(null);
    React.useEffect(() => { setPickedLeaders(null); setUnitCounts(null); }, [current?.space, current?.power]);
    if (pending === undefined || current === undefined) return null;
    const en = vqLocaleNow() === "en";
    const stack = G.spaces[current.space].land[current.power] ?? {regular: 0, merc: 0, cav: 0};
    const availableLeaders = G.spaces[current.space].leaders
        .filter((id) => LEADER_BY_ID[id]?.power === current.power && LEADER_BY_ID[id].kind === "army");
    const leaders = pickedLeaders ?? availableLeaders.slice(0, 2);
    const capacity = formationCapacity(leaders);
    let units: LandStack;
    if (unitCounts === null) {
        units = {regular: 0, merc: 0, cav: 0};
        let remaining = capacity;
        for (const kind of ["regular", "merc", "cav"] as const) {
            units[kind] = Math.min(stack[kind], remaining);
            remaining -= units[kind];
        }
    } else {
        units = unitCounts;
    }
    const total = landCount(units);
    const mine = ownerOf(G, current.power) === playerID;
    const kindLabel = (kind: LandKind): string =>
        kind === "regular" ? (en ? "Regulars" : "正规军") : kind === "merc" ? (en ? "Mercenaries" : "雇佣兵")
            : (en ? "Cavalry" : "骑兵");
    const toggleLeader = (id: string): void => {
        setPickedLeaders(leaders.includes(id) ? leaders.filter((x) => x !== id) : [...leaders, id]);
        setUnitCounts(null);
    };
    const adjust = (kind: LandKind, delta: number): void => {
        const next = {...units, [kind]: Math.max(0, units[kind] + delta)};
        if (landCount(next) <= capacity && next[kind] <= stack[kind]) setUnitCounts(next);
    };
    return <VqStack spacing="sm">
        <VqText variant="subtitle">
            {en ? `${powerName(current.power, "en")} may intercept the move from ${placeLabel(pending.from)} into ${placeLabel(pending.to)}`
                : `${powerName(current.power, "zh_CN")} 是否从 ${placeLabel(current.space)} 拦截前往 ${placeLabel(pending.to)} 的行军`}
        </VqText>
        <VqText variant="caption" muted>
            {en ? "Choose up to two army leaders and a formation within their command capacity, or decline / stop trying."
                : "选择至多两名陆军将领以及不超过其指挥上限的编队；也可放弃此地或该势力全部后续拦截。"}
        </VqText>
        {mine ? <>
            {availableLeaders.length > 0 && <VqStack direction="row" spacing="sm" wrap sx={{flexWrap: "wrap"}}>
                <VqText variant="caption">{en ? "Leaders" : "将领"}</VqText>
                {availableLeaders.map((id) => <VqButton key={id} small
                    variant={leaders.includes(id) ? "primary" : undefined}
                    onClick={() => toggleLeader(id)}>{leaderName(id)}</VqButton>)}
            </VqStack>}
            {(["regular", "merc", "cav"] as const).map((kind) => <VqStack direction="row" spacing="sm"
                key={kind} sx={{alignItems: "center"}}>
                <VqText variant="caption" sx={{minWidth: 80}}>{kindLabel(kind)}</VqText>
                <VqButton small disabled={units[kind] <= 0} onClick={() => adjust(kind, -1)}>−</VqButton>
                <VqText variant="caption">{units[kind]} / {stack[kind]}</VqText>
                <VqButton small disabled={units[kind] >= stack[kind] || total >= capacity}
                    onClick={() => adjust(kind, 1)}>+</VqButton>
            </VqStack>)}
            <VqText variant="caption">{en ? `Units: ${total} / command capacity ${capacity}` : `单位 ${total} / 指挥上限 ${capacity}`}</VqText>
            <VqButton variant="primary" small disabled={total < 1 || total > capacity}
                onClick={() => moves.chooseLandIntercept({attempt: true, from: current.space, units, leaders})}>
                {en ? "Attempt interception" : "尝试拦截"}
            </VqButton>
            <VqButton small onClick={() => moves.chooseLandIntercept({attempt: false, from: current.space})}>
                {en ? "Do not intercept from here" : "不从此地拦截"}
            </VqButton>
            <VqButton small onClick={() => moves.chooseLandIntercept({done: true})}>
                {en ? "This power stops trying" : "该势力停止后续拦截"}
            </VqButton>
        </> : <VqText variant="caption">
            {en ? `Waiting for ${powerName(current.power, "en")}.` : `等待${powerName(current.power, "zh_CN")}决定。`}
        </VqText>}
    </VqStack>;
};
