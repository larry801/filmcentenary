import React from "react";
import i18n from "../../../../constant/i18n";
import {powerName, Power} from "../../../constant/general";
import {PendingPanelProps} from "./types";
import {VqButton, VqText, VqStack} from "../../../ui";
import {FormControl, InputLabel, MenuItem, Select} from "../../../ui";

export interface ActionResponseChoice {
    responder: Power;
    label: string;
    options: {id: string; label: string}[];
}

export interface PendingActionResponsePanelProps extends PendingPanelProps {
    responders: Power[];
    /** Chooser rows for every power the local player controls. */
    choices: ActionResponseChoice[];
    responder?: Power;
    onSelectResponder: (power: Power) => void;
}

/** #2/#7-style reaction window opened after an impulse. */
export const PendingActionResponsePanel = ({
    G, moves, responders, choices, responder, onSelectResponder,
}: PendingActionResponsePanelProps) => {
    i18n.use();
    const vqLocale = (i18n.getLocaleName() === "en" ? "en" : "zh_CN") as "en" | "zh_CN";
    if (G.pendingAction === undefined) return null;
    const choice = choices.find((entry) => entry.responder === responder);
    return <VqStack>
        <VqText variant="body">{G.pendingAction.move === "impulse" ? i18n.chain.vq.actionResponse.impulse : i18n.chain.vq.actionResponse.response} · {i18n.chain.vq.actionResponse.waiting} {responders.map((power) => powerName(power, vqLocale)).join(i18n.chain.vq.punct.list)}{i18n.chain.vq.punct.period}</VqText>
        {choices.length > 1 && <>
            <VqText variant="body">{i18n.chain.vq.actionResponse.multi}</VqText>
            <FormControl size="small" fullWidth>
                <InputLabel id="vq-action-responder">{i18n.chain.vq.actionResponse.responder}</InputLabel>
                <Select labelId="vq-action-responder" label={i18n.chain.vq.actionResponse.responder} value={responder}
                        onChange={(event) => onSelectResponder(event.target.value as Power)}>
                    {choices.map((entry) =>
                        <MenuItem key={entry.responder} value={entry.responder}>{entry.label}</MenuItem>)}
                </Select>
            </FormControl>
        </>}
        {choice?.options.map((entry) =>
            <VqButton key={entry.id} onClick={() => moves.respondAction({choice: entry.id, responder: choice.responder})}>{entry.label}</VqButton>)}
    </VqStack>;
};
