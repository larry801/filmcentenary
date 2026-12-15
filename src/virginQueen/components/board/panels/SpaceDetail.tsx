import {eventTargetOptions, eventTargetValue} from "../../../eventTargets";
import {POLISH_ELECTION_POWERS, polishElectionBidOptions, polishElectionBidValue, polishElectionTargetValue, type PolishElectionBidChoices, type PolishElectionPower} from "../../../polishElection";
import i18n from "../../../../constant/i18n";
import {areaName, controllerName, powerName, powerShortName, isPower} from "../../../constant/general";
import {seaZoneName} from "../../../mapData";
import {Controller} from "../../../constant/general";

import {cell, leaderLabel, placeLabel, vqLocaleNow} from "../helpers";
import {useVQBoard} from "../BoardContext";
import {VqText, VqChip} from "../../../ui";

export const SpaceDetail = () => {
    const {G, vqLocale, selected, space, spaceDef, selectedSea, mapHighlights} = useVQBoard();
    const legalTarget = selected !== undefined && mapHighlights?.has(selected) === true;
    return <>
    {space !== undefined && spaceDef !== undefined && <section className="vq-space-detail" aria-label={i18n.chain.vq.board.spaceDetailLabel}>
        <VqText variant="subtitle">{placeLabel(spaceDef.id)}</VqText>
        <VqText variant="caption" muted>
            {spaceDef.kind === "key" ? i18n.chain.vq.board.keyCity : spaceDef.kind === "fortress" ? i18n.chain.vq.board.fortress : i18n.chain.vq.board.openCity}
            {spaceDef.ports !== undefined && spaceDef.ports.length > 0 ? ` · ${i18n.chain.vq.board.port}: ${spaceDef.ports.map((id) => seaZoneName(id, vqLocale)).join(", ")}` : ""}
            {spaceDef.area !== undefined ? ` · ${areaName(spaceDef.area, vqLocale)}` : ""}
        </VqText>
        {legalTarget && <VqChip tone="ok" className="vq-space-target">{i18n.chain.vq.board.legalTargetHint}</VqChip>}
        <div className="vq-space-facts">
            <div className="vq-space-fact">
                <span>{i18n.chain.vq.board.control}</span>
                <b>{controllerName(space.control, vqLocale)}</b>
            </div>
            <div className="vq-space-fact">
                <span>{i18n.chain.vq.board.religion}</span>
                <b>{space.religion === "protestant" ? i18n.chain.vq.board.protestant : i18n.chain.vq.board.catholic}</b>
            </div>
            {space.unrest && <div className="vq-space-fact vq-space-fact--alert">
                <span>{i18n.chain.vq.board.status}</span>
                <b>{i18n.chain.vq.board.unrest}</b>
            </div>}
            {space.siege !== undefined && <div className="vq-space-fact vq-space-fact--alert">
                <span>{i18n.chain.vq.board.status}</span>
                <b>{i18n.chain.vq.board.besiegedBy} {powerShortName(space.siege.by, vqLocale)}</b>
            </div>}
        </div>
        {Object.keys(space.land).map((c) => {
            const st = space.land[c as keyof typeof space.land];
            if (st === undefined) {
                return null;
            }
            return <div className="vq-unit-row" key={c}>
                <b>{i18n.chain.vq.board.army} · {controllerName(c as any, vqLocale)}</b>
                <span>{i18n.chain.vq.board.regular} {cell(st.regular)} / {i18n.chain.vq.board.merc} {cell(st.merc)} / {i18n.chain.vq.board.cav} {cell(st.cav)}</span>
            </div>;
        })}
        {Object.keys(space.naval).map((c) => {
            const st = space.naval[c as keyof typeof space.naval];
            if (st === undefined) {
                return null;
            }
            return <div className="vq-unit-row" key={c}>
                <b>{i18n.chain.vq.board.navy} · {controllerName(c as any, vqLocale)}</b>
                <span>{i18n.chain.vq.board.galley} {cell(st.galley)} / {i18n.chain.vq.board.galleon} {cell(st.galleon)} / {i18n.chain.vq.board.racebuilt} {cell(st.racebuilt)} / {i18n.chain.vq.board.corsair} {cell(st.corsair)}</span>
            </div>;
        })}
        {G.espionage?.jesuits.includes(selected!) && <VqChip >{i18n.chain.vq.board.jesuits}</VqChip>}
        {space.leaders.length > 0 && <div className="vq-unit-row">
            <b>{i18n.chain.vq.board.leaders}</b>
            <span>{space.leaders.map((id) => leaderLabel(id)).join(", ")}</span>
        </div>}
    </section>}
    {selectedSea && selected && <section className="vq-space-detail" aria-label={i18n.chain.vq.board.seaDetailLabel}>
        <VqText variant="subtitle">{seaZoneName(selected, vqLocaleNow())}</VqText>
        <VqText variant="caption">{i18n.chain.vq.board.seaFleets}</VqText>
        {legalTarget && <VqChip tone="ok" className="vq-space-target">{i18n.chain.vq.board.legalTargetHint}</VqChip>}
        {Object.entries(selectedSea.naval).map(([controller, stack]) => <div className="vq-unit-row" key={controller}>
            <b>{controllerName(controller as Controller, vqLocale)}</b>
            <span>{i18n.chain.vq.board.galley} {stack?.galley ?? 0} / {i18n.chain.vq.board.galleon} {stack?.galleon ?? 0} / {i18n.chain.vq.board.racebuilt} {stack?.racebuilt ?? 0} / {i18n.chain.vq.board.corsair} {stack?.corsair ?? 0}</span>
        </div>)}
        {Object.keys(selectedSea.naval).length === 0 && <VqText variant="body">{i18n.chain.vq.board.noFleet}</VqText>}
    </section>}
    </>;
};
