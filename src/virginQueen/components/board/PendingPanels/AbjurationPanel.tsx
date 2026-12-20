import React from "react";
import i18n from "../../../../constant/i18n";
import {Power} from "../../../constant/general";
import {ownerOf} from "../../../ownership";
import {abjurationOffers, abjurationSelection, acceptAbjurationOffer, declineAbjurationOffers} from "../../../abjuration";
import {PendingPanelProps} from "./types";
import {VqButton, VqText, VqStack} from "../../../ui";

export interface PendingAbjurationPanelProps extends PendingPanelProps {
    /** Offer currently highlighted in the panel. */
    selectedPower?: Power;
    onSelect: (power: Power | undefined) => void;
}

/** Act of Abjuration (#103) offer selection. */
export const PendingAbjurationPanel = ({G, moves, playerID, selectedPower, onSelect}: PendingAbjurationPanelProps) => {
    i18n.use();
    if (G.pendingAbjuration === undefined) return null;
    const offers = abjurationOffers(G);
    const selected = abjurationSelection(offers, selectedPower);
    const ownedOffer = ownerOf(G, "protestant") === playerID;
    return <VqStack>
        <VqText variant="body">{i18n.chain.vq.abjuration.title}</VqText>
        <VqText variant="body">
            {i18n.chain.vq.abjuration.desc}
        </VqText>
        {ownedOffer && offers.map((offer) => <VqButton key={offer.power}
                variant={selected?.power === offer.power ? "contained" : "outlined"}
                aria-pressed={selected?.power === offer.power}
                onClick={() => onSelect(offer.power)}>
            {offer.label}
        </VqButton>)}
        {ownedOffer && selected !== undefined && <>
            <VqText variant="caption" muted>
                {i18n.chain.vq.abjuration.selected}{i18n.chain.vq.punct.colon}{selected.powerName} → {selected.spaceName} · {selected.units > 0 ? `${selected.units} ${i18n.chain.vq.abjuration.regulars}` : i18n.chain.vq.abjuration.noRegulars}
                {selected.leaderName !== undefined ? ` + ${selected.leaderName}` : ""}{i18n.chain.vq.abjuration.settle}
            </VqText>
            <VqButton variant="primary" onClick={() => {
                acceptAbjurationOffer(moves, selected);
                onSelect(undefined);
            }}>{i18n.chain.vq.abjuration.accept} {selected.powerName} {i18n.chain.vq.abjuration.proposal}</VqButton>
        </>}
        {ownedOffer && <VqButton variant="outlined" onClick={() => {
            declineAbjurationOffers(moves);
            onSelect(undefined);
        }}>{i18n.chain.vq.abjuration.decline}</VqButton>}
        {!ownedOffer && <VqText variant="body">{i18n.chain.vq.abjuration.waiting}</VqText>}
    </VqStack>;
};
