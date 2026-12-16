import React from "react";
import i18n from "../../../../constant/i18n";
import {LandKind, LandStack, landCount} from "../../../constant/general";
import {ownerOf} from "../../../ownership";
import {placeLabel, vqLocaleNow} from "../helpers";
import {PendingPanelProps} from "./types";
import {VqButton, VqStack, VqText} from "../../../ui";
import {FormControl, InputLabel, MenuItem, Select} from "../../../ui";

/**
 * Rule 14.1: after a lost field battle the defender picks how many/which
 * units withdraw into the fortifications and where the rest retreats.
 */
export const PendingFieldRetreatPanel = ({G, moves, playerID}: PendingPanelProps) => {
    i18n.use();
    const pending = G.pendingFieldRetreat;
    const [chosen, setChosen] = React.useState<LandStack | null>(null);
    const [dest, setDest] = React.useState("");
    React.useEffect(() => {
        setChosen(null);
        setDest("");
    }, [pending?.space, pending?.from]);
    if (pending === undefined) return null;
    const en = vqLocaleNow() === "en";
    const totals: LandStack = {regular: 0, merc: 0, cav: 0};
    for (const owner of pending.defenders) {
        const stack = G.spaces[pending.space].land[owner];
        if (stack === undefined) continue;
        totals.regular += stack.regular;
        totals.merc += stack.merc;
        totals.cav += stack.cav;
    }
    const total = landCount(totals);
    const defaultKeep: LandStack = {regular: 0, merc: 0, cav: 0};
    if (pending.canWithdraw) {
        let surplus = Math.max(0, total - 4);
        defaultKeep.regular = totals.regular;
        defaultKeep.merc = totals.merc;
        defaultKeep.cav = totals.cav;
        for (const kind of ["cav", "merc", "regular"] as const) {
            const take = Math.min(surplus, defaultKeep[kind]);
            defaultKeep[kind] -= take;
            surplus -= take;
        }
    }
    const keep = chosen ?? defaultKeep;
    const keepTotal = landCount(keep);
    const outside = total - keepTotal;
    const destination = pending.destinations.includes(dest) ? dest : "";
    const ready = outside === 0 || pending.destinations.length === 0 || destination !== "";
    const mine = ownerOf(G, pending.defenderMajor) === playerID;
    const kindLabel = (kind: LandKind): string =>
        kind === "regular" ? (en ? "Regulars" : "正规军") : kind === "merc" ? (en ? "Mercenaries" : "雇佣兵")
            : (en ? "Cavalry" : "骑兵");
    const adjust = (kind: LandKind, delta: number): void => {
        const next = {...keep, [kind]: Math.max(0, Math.min(totals[kind], keep[kind] + delta))};
        if (landCount(next) <= 4) setChosen(next);
    };
    return <VqStack spacing="sm">
        <VqText variant="subtitle">
            {en ? `Field battle lost: choose the withdrawal and retreat at ${placeLabel(pending.space)}`
                : `野战战败：选择 ${placeLabel(pending.space)} 的退入要塞与撤退`}
        </VqText>
        <VqText variant="caption" muted>
            {en ? "Up to 4 units may withdraw into the fortifications. The rest must retreat to a legal adjacent space (or are eliminated if none exists)."
                : "至多 4 支单位可退入要塞；其余单位须撤到合法相邻地区（无合法地区则被消灭）。"}
        </VqText>
        {pending.canWithdraw && <VqStack spacing="sm">
            {(["regular", "merc", "cav"] as const).map((kind) => <VqStack direction="row" spacing="sm"
                key={kind} sx={{alignItems: "center"}}>
                <VqText variant="caption" sx={{minWidth: 80}}>{kindLabel(kind)}</VqText>
                <VqButton small disabled={!mine || keep[kind] <= 0} onClick={() => adjust(kind, -1)}>−</VqButton>
                <VqText variant="caption">{keep[kind]} / {totals[kind]}</VqText>
                <VqButton small disabled={!mine || keep[kind] >= totals[kind] || keepTotal >= 4}
                    onClick={() => adjust(kind, 1)}>+</VqButton>
            </VqStack>)}
            <VqText variant="caption">
                {en ? `Withdraw inside: ${keepTotal}; retreat outside: ${outside}`
                    : `退入要塞 ${keepTotal}；留在外面 ${outside}`}
            </VqText>
        </VqStack>}
        {outside > 0 && pending.destinations.length > 0 && <FormControl size="small" fullWidth>
            <InputLabel id="vq-field-retreat-destination">{en ? "Retreat destination" : "撤退目的地"}</InputLabel>
            <Select labelId="vq-field-retreat-destination" label={en ? "Retreat destination" : "撤退目的地"}
                value={destination} onChange={(event) => setDest(event.target.value as string)}>
                {pending.destinations.map((id) => <MenuItem key={id} value={id}>{placeLabel(id)}</MenuItem>)}
            </Select>
        </FormControl>}
        {outside > 0 && pending.destinations.length === 0 && <VqText variant="caption" error>
            {en ? "No legal retreat exists: the outside units will be eliminated."
                : "没有合法的撤退地区：留在外面的单位将被消灭。"}
        </VqText>}
        {mine && <VqButton variant="primary" small disabled={!ready}
            onClick={() => moves.chooseFieldRetreat({...(pending.canWithdraw ? {keep} : {}),
                ...(destination !== "" ? {destination} : {})})}>
            {en ? "Confirm retreat" : "确认撤退"}
        </VqButton>}
        {!mine && <VqText variant="caption">{en ? "Waiting for the defending power." : "等待防守方决定。"}</VqText>}
    </VqStack>;
};
