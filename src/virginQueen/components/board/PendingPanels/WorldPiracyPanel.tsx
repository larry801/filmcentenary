import React from "react";
import i18n from "../../../../constant/i18n";
import {minorName, powerName, VQLocale} from "../../../constant/general";
import {seaCaptainById, seaCaptainName} from "../../../scenario";
import {worldPiracyChoices, worldPiracyResponderPower} from "../../../moves";
import {ownerOf} from "../../../ownership";
import {PendingPanelProps} from "./types";
import {VqButton, VqText, VqStack} from "../../../ui";

/** Interactive Rule 16.5 world-map piracy decisions. */
export const PendingWorldPiracyPanel = ({G, moves, playerID}: PendingPanelProps) => {
    i18n.use();
    const pending = G.pendingWorldPiracy;
    if (pending === undefined) return null;
    const en = i18n.getLocaleName() === "en";
    const locale: VQLocale = en ? "en" : "zh_CN";
    const responder = worldPiracyResponderPower(G);
    const choices = worldPiracyChoices(G);
    const captain = seaCaptainById(pending.captain);
    const captainName = captain === undefined ? pending.captain : seaCaptainName(captain, en ? "en" : "zh_CN");
    const targetName = pending.target === "spain" ? powerName("spain", locale) : minorName("portugal", locale);
    const heading = en
        ? `World piracy: ${captainName} against ${targetName} (${pending.hits} hit(s) remaining)`
        : `世界海盗：${captainName} 袭击${targetName}（剩余 ${pending.hits} 次命中）`;
    const instruction = pending.step === "fortress"
        ? (en ? "The Drake/Hawkins expedition rolled a 6: it may destroy one Spanish fortress in this sea zone."
            : "德雷克-霍金斯联合探险队掷出了 6：可以选择摧毁本海域的一座西班牙堡垒。")
        : pending.step === "withhold"
            ? (en ? "Spain chooses one Spanish treasure to withhold from this random draw."
                : "西班牙选择从本次随机抽取中扣留的一份宝藏。")
            : pending.step === "discard"
                ? (en ? "Choose which excess loot treasure to discard."
                    : "选择要丢弃的超额宝藏。")
                : (en ? "Choose the reward for the remaining piracy hit."
                    : "为剩余的命中次数选择奖励。");
    const mine = responder !== undefined && ownerOf(G, responder) === playerID;
    return <VqStack spacing="sm">
        <VqText variant="subtitle">{heading}</VqText>
        <VqText variant="caption" muted>{instruction}</VqText>
        {mine ? choices.map((choice) =>
            <VqButton key={choice.id} variant="primary" small
                onClick={() => moves.chooseWorldPiracy({choice: choice.id})}>{choice.label}</VqButton>)
            : <VqText variant="caption">
                {en ? `Waiting for ${responder === undefined ? "the decision maker" : powerName(responder, "en")}.`
                    : `等待${responder === undefined ? "决策者" : powerName(responder, "zh_CN")}决定。`}
            </VqText>}
    </VqStack>;
};
