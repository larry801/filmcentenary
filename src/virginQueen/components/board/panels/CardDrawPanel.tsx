import React from "react";
import {ActionGroup} from "../../theme";
import {eventTargetOptions, eventTargetValue} from "../../../eventTargets";
import {POLISH_ELECTION_POWERS, polishElectionBidOptions, polishElectionBidValue, polishElectionTargetValue, type PolishElectionBidChoices, type PolishElectionPower} from "../../../polishElection";
import i18n from "../../../../constant/i18n";
import {powerName, LandKind, LandStack, MoriscoUnrestChoice, NavalKind, NavalStack, VQGame, WinterNavalReturnChoice, WinterReturnChoice} from "../../../constant/general";
import {seaZoneName} from "../../../mapData";
import {participatingPowers} from "../../../ownership";
import {scenarioName, seaCaptainById} from "../../../scenario";
import {WORLD_SETTLEMENT_BY_ID} from "../../../data/world";
import {encodeWinterNavalAllocation, legalWinterCaptainReturnOptions, legalWinterLandReturnOptions, legalWinterLandReturnUnits, moriscoUnrestOptions, navalReturnAllocation} from "../../../util";

import {dataName, placeLabel, vqLocaleNow} from "../helpers";
import {useVQBoard} from "../BoardContext";
import {VqButton, VqText, VqStack} from "../../../ui";
import {MenuItem, Select} from "../../../ui";

/**
 * Composition choices for an overstacked fortress beyond the automatic one.
 * A garrison that may stay, or a stack with a single unit kind, has nothing to
 * choose here; the destination buttons already cover moving everything home.
 */
const winterReturnUnits = (
    G: Parameters<typeof legalWinterLandReturnUnits>[0],
    power: Parameters<typeof legalWinterLandReturnUnits>[1],
    entry: WinterReturnChoice,
    to: string,
): LandStack[] => {
    const kinds = (["regular", "merc", "cav"] as const).filter((kind) => entry.before[kind] > 0);
    if (entry.minMove <= 0 || kinds.length < 2) return [];
    const automatic = legalWinterLandReturnUnits(G, power, entry, entry.autoTo)
        .find((units) => units.regular === entry.autoMoved.regular && units.merc === entry.autoMoved.merc &&
            units.cav === entry.autoMoved.cav);
    return legalWinterLandReturnUnits(G, power, entry, to)
        .filter((units) => automatic === undefined || units.regular !== automatic.regular ||
            units.merc !== automatic.merc || units.cav !== automatic.cav);
};

/**
 * Choose which units leave an overstacked fortress.  Every kind gets a count
 * picker and the confirm button stays disabled until the combination is one
 * `legalWinterLandReturnUnits` accepts for that destination.
 */
const WinterCompositionPicker = ({entry, options, disabled, unitNames, onConfirm}: {
    entry: WinterReturnChoice;
    options: LandStack[];
    disabled: boolean;
    unitNames: Record<"regular" | "merc" | "cav", string>;
    onConfirm: (units: LandStack) => void;
}) => {
    const [units, setUnits] = React.useState<LandStack>(options[0]);
    const shown = options.find((option) => option.regular === units.regular &&
        option.merc === units.merc && option.cav === units.cav);
    const set = (kind: LandKind, value: number): void => setUnits({...units, [kind]: value});
    return <VqStack spacing="sm">
        <VqText variant="caption" muted>{i18n.chain.vq.cardDraw.chooseComposition}</VqText>
        <VqStack direction="row" wrap>
            {(["regular", "merc", "cav"] as const).map((kind) => <VqStack direction="row" key={kind}>
                <VqText variant="caption">{unitNames[kind]}</VqText>
                <Select size="small" inputProps={{"aria-label": unitNames[kind]}} value={units[kind]}
                    disabled={disabled}
                    onChange={(event) => set(kind, Number(event.target.value))}>
                    {Array.from({length: entry.before[kind] + 1}, (_, count) => <MenuItem key={count} value={count}>{count}</MenuItem>)}
                </Select>
            </VqStack>)}
        </VqStack>
        <VqButton small disabled={disabled || shown === undefined}
            onClick={() => shown !== undefined && onConfirm(shown)}>
            {i18n.chain.vq.cardDraw.confirm}
        </VqButton>
    </VqStack>;
};

const navalKinds: NavalKind[] = ["galley", "galleon", "racebuilt", "corsair"];

const navalStackTotal = (stack: Partial<NavalStack> | undefined): number =>
    navalKinds.reduce((sum, kind) => sum + (stack?.[kind] ?? 0), 0);

/**
 * Rule 20.4: split a returning squadron between any equidistant ports.  Every
 * kind starts from the current distribution; the confirm button stays
 * disabled until the per-kind totals match the original squadron.
 */
const WinterNavalSplitPicker = ({entry, disabled, shipNames, onConfirm}: {
    entry: WinterNavalReturnChoice;
    disabled: boolean;
    shipNames: Record<NavalKind, string>;
    onConfirm: (allocation: Record<string, Partial<Record<NavalKind, number>>>) => void;
}) => {
    const current = navalReturnAllocation(entry);
    const [allocation, setAllocation] = React.useState<Record<string, Partial<Record<NavalKind, number>>>>(() =>
        Object.fromEntries(Object.entries(current).map(([port, stack]) => [port, {
            galley: stack.galley, galleon: stack.galleon, racebuilt: stack.racebuilt, corsair: stack.corsair,
        }])));
    const kinds = navalKinds.filter((kind) => entry.units[kind] > 0);
    const valid = kinds.every((kind) =>
        entry.options.reduce((sum, port) => sum + (allocation[port]?.[kind] ?? 0), 0) === entry.units[kind]);
    const set = (port: string, kind: NavalKind, value: number): void =>
        setAllocation({...allocation, [port]: {...(allocation[port] ?? {}), [kind]: value}});
    return <VqStack spacing="sm">
        <VqText variant="caption" muted>{i18n.chain.vq.cardDraw.chooseComposition}</VqText>
        {entry.options.map((port) => <VqStack spacing="sm" key={port}>
            <VqText variant="caption">{placeLabel(port)}</VqText>
            <VqStack direction="row" wrap>
                {kinds.map((kind) => <VqStack direction="row" key={kind}>
                    <VqText variant="caption">{shipNames[kind]}</VqText>
                    <Select size="small" inputProps={{"aria-label": `${placeLabel(port)} ${shipNames[kind]}`}}
                        value={allocation[port]?.[kind] ?? 0} disabled={disabled}
                        onChange={(event) => set(port, kind, Number(event.target.value))}>
                        {Array.from({length: entry.units[kind] + 1}, (_, count) =>
                            <MenuItem key={count} value={count}>{count}</MenuItem>)}
                    </Select>
                </VqStack>)}
            </VqStack>
        </VqStack>)}
        <VqButton small disabled={disabled || !valid}
            onClick={() => {
                const normalized: Record<string, Partial<Record<NavalKind, number>>> = {};
                for (const port of entry.options) {
                    const counts = allocation[port];
                    if (counts === undefined) continue;
                    if (navalKinds.some((kind) => (counts[kind] ?? 0) > 0)) normalized[port] = counts;
                }
                onConfirm(normalized);
            }}>
            {i18n.chain.vq.cardDraw.confirm}
        </VqButton>
    </VqStack>;
};

/**
 * Rule 20.1: the Ottoman's owner places the winter Unrest markers within two
 * spaces of the Morisco unit.  The automatic pair is preselected, so the
 * confirm button accepts it unchanged and the map keeps that result if the
 * turn ends without a choice.
 */
const MoriscoUnrestPicker = ({G, choice, disabled, onConfirm}: {
    G: VQGame;
    choice: MoriscoUnrestChoice;
    disabled: boolean;
    onConfirm: (spaces: string[]) => void;
}) => {
    const [picked, setPicked] = React.useState<string[]>(choice.auto);
    // The legal spaces are read fresh: winter replacements run after rule 20.1
    // marks the automatic pair, so a capital that just received its regular is
    // no longer unoccupied.
    const options = [...new Set([...moriscoUnrestOptions(G, choice.origin), ...choice.auto])];
    const toggle = (id: string): void => setPicked((current) => {
        if (current.includes(id)) return current.filter((entry) => entry !== id);
        // A full selection replaces its oldest space, so one tap never leaves
        // the player without a confirmable pair.
        return current.length >= choice.count ? [...current.slice(1), id] : [...current, id];
    });
    return <VqStack spacing="sm">
        <VqText variant="caption" muted>{i18n.chain.vq.cardDraw.moriscoUnrestDesc}</VqText>
        <VqStack direction="row" spacing="sm" wrap>
            {options.map((id) => <VqButton small key={id} disabled={disabled}
                variant={picked.includes(id) ? "contained" : "outlined"}
                onClick={() => toggle(id)}>{placeLabel(id)}</VqButton>)}
        </VqStack>
        <VqButton small disabled={disabled || picked.length !== choice.count}
            onClick={() => onConfirm(picked)}>
            {i18n.chain.vq.cardDraw.confirmUnrest}
        </VqButton>
    </VqStack>;
};

export const CardDrawPanel = () => {
    const {G, ctx, moves, vqLocale, me, myTurn, switchToTab, switchToSeat, space} = useVQBoard();
    if (me === undefined) return null;
    const powers = participatingPowers(G);
    const nextPhase = G.scenario === "tutorial" ? i18n.chain.vq.cardDraw.springPhase : i18n.chain.vq.cardDraw.diplomacyPhase;
    const winterLosses = (G.winterLossChoices ?? []).filter((entry) => entry.power === me);
    const winterNavalLosses = (G.winterNavalLossChoices ?? []).filter((entry) => entry.power === me);
    const winterReturns = (G.winterReturnChoices ?? []).filter((entry) => entry.power === me);
    const winterNavalReturns = (G.winterNavalReturnChoices ?? []).filter((entry) => entry.power === me);
    const winterCaptainReturns = (G.winterCaptainChoices ?? []).filter((entry) => entry.power === me);
    const captainDestinationLabel = (option: string): string => option === "entry"
        ? i18n.chain.vq.cardDraw.winterCaptainEntry
        : dataName(WORLD_SETTLEMENT_BY_ID[option.slice("colony:".length)]);
    const moriscoUnrest = G.pendingMoriscoUnrest?.power === me ? G.pendingMoriscoUnrest : undefined;
    const unitNames: Record<"regular" | "merc" | "cav", string> = {regular: i18n.chain.vq.cardDraw.regular, merc: i18n.chain.vq.cardDraw.merc, cav: i18n.chain.vq.cardDraw.cav};
    const shipNames: Record<NavalKind, string> = {galley: i18n.chain.vq.cardDraw.galley, galleon: i18n.chain.vq.cardDraw.galleon, racebuilt: i18n.chain.vq.cardDraw.racebuilt, corsair: i18n.chain.vq.cardDraw.corsair};
    return <VqStack>
        <VqText variant="subtitle">{i18n.chain.vq.cardDraw.cardDrawPhase} · {i18n.chain.vq.cardDraw.turn} {G.year}</VqText>
        {G.scenario !== "tutorial" && (G.treasurePoolCount !== undefined || G.treasurePool !== undefined) && <VqText variant="caption" muted>
            {i18n.chain.vq.cardDraw.treasurePool}{i18n.chain.vq.punct.colon}
            {i18n.chain.vq.cardDraw.treasurePoolValue
                .replace("{pool}", String(G.treasurePoolCount ?? G.treasurePool?.length ?? 0))
                .replace("{discard}", String(G.treasureDiscard?.length ?? 0))}
        </VqText>}
        {(G.colonyRolls?.length ?? 0) > 0 && <VqStack spacing="sm" sx={{p: 1, border: 1, borderColor: "divider", borderRadius: 1}}>
            <VqText variant="subtitle">{i18n.chain.vq.cardDraw.colonies}</VqText>
            {(G.colonyRolls ?? []).map((entry) => <VqText variant="caption" key={entry.settlement}>
                {placeLabel(entry.settlement)} · {powerName(entry.power, vqLocale)} · {entry.total} · {i18n.chain.vq.cardDraw[entry.result === "eliminated" ? "colonyEliminated" : entry.result === "none" ? "colonyNone" : entry.result === "treasure" ? "colonyTreasure" : "colonyTreasureVp"]}
            </VqText>)}
        </VqStack>}
        {moriscoUnrest !== undefined && <VqStack spacing="sm" sx={{p: 1, border: 1, borderColor: "warning.main", borderRadius: 1}}>
            <VqText variant="subtitle">{i18n.chain.vq.cardDraw.moriscoUnrest}</VqText>
            <MoriscoUnrestPicker G={G} choice={moriscoUnrest} disabled={!myTurn}
                onConfirm={(spaces) => moves.chooseMoriscoUnrest({spaces})}/>
        </VqStack>}
        {winterReturns.length > 0 && <VqStack spacing="sm" sx={{p: 1, border: 1, borderColor: "info.main", borderRadius: 1}}>
            <VqText variant="subtitle">{i18n.chain.vq.cardDraw.winterReturns}</VqText>
            <VqText variant="caption" muted>{i18n.chain.vq.cardDraw.winterReturnsDesc}</VqText>
            {winterReturns.map((entry) => {
                const destinations = legalWinterLandReturnOptions(G, me, entry);
                const alternatives = destinations.filter((option) => option !== entry.autoTo);
                const compositions = winterReturnUnits(G, me, entry, entry.autoTo);
                return <VqStack spacing="sm" key={entry.id}>
                    <VqText variant="body">
                        {placeLabel(entry.from)} → {placeLabel(entry.autoTo)} · {i18n.chain.vq.cardDraw.needMove} {entry.minMove} {i18n.chain.vq.cardDraw.units}
                    </VqText>
                    <VqStack direction="row" spacing="sm" wrap>
                        {alternatives.map((option) => <VqButton small key={option}
                            disabled={!myTurn}
                            onClick={() => moves.chooseWinterReturn({id: entry.id, to: option})}>
                            {i18n.chain.vq.cardDraw.moveTo} {placeLabel(option)}
                        </VqButton>)}
                    </VqStack>
                    {compositions.length > 0 && <WinterCompositionPicker entry={entry} options={compositions} disabled={!myTurn}
                        unitNames={unitNames}
                        onConfirm={(units) => moves.chooseWinterReturn({id: entry.id, to: entry.autoTo, units})}/>}
                </VqStack>;
            })}
        </VqStack>}
        {winterNavalReturns.length > 0 && <VqStack spacing="sm" sx={{p: 1, border: 1, borderColor: "info.main", borderRadius: 1}}>
            <VqText variant="subtitle">{i18n.chain.vq.cardDraw.winterNavalReturns}</VqText>
            <VqText variant="caption" muted>{i18n.chain.vq.cardDraw.winterNavalReturnsDesc}</VqText>
            {winterNavalReturns.map((entry) => {
                const allocation = navalReturnAllocation(entry);
                const occupied = entry.options.filter((port) => navalStackTotal(allocation[port]) > 0);
                const totalShips = navalKinds.reduce((sum, kind) => sum + entry.units[kind], 0);
                const summary = occupied.map((port) => {
                    const stack = allocation[port];
                    const ships = navalKinds.filter((kind) => (stack?.[kind] ?? 0) > 0)
                        .map((kind) => `${shipNames[kind]} ×${stack?.[kind] ?? 0}`).join(" ");
                    return `${placeLabel(port)} (${ships})`;
                }).join(" · ");
                return <VqStack spacing="sm" key={entry.id}>
                    <VqText variant="body">
                        {seaZoneName(entry.zone, vqLocaleNow())} → {summary}
                    </VqText>
                    <VqStack direction="row" spacing="sm" wrap>
                        {entry.options.filter((port) => port !== entry.auto).map((port) =>
                            <VqButton small key={port} disabled={!myTurn}
                                onClick={() => moves.chooseWinterNavalReturn({id: entry.id, port})}>
                                {i18n.chain.vq.cardDraw.moveTo} {placeLabel(port)}
                            </VqButton>)}
                    </VqStack>
                    {totalShips > 1 && <WinterNavalSplitPicker
                        key={`${entry.id}:${encodeWinterNavalAllocation(allocation)}`}
                        entry={entry} disabled={!myTurn} shipNames={shipNames}
                        onConfirm={(split) => moves.chooseWinterNavalReturn({id: entry.id, allocation: split})}/>}
                </VqStack>;
            })}
        </VqStack>}
        {winterCaptainReturns.length > 0 && <VqStack spacing="sm" sx={{p: 1, border: 1, borderColor: "info.main", borderRadius: 1}}>
            <VqText variant="subtitle">{i18n.chain.vq.cardDraw.winterCaptainReturns}</VqText>
            <VqText variant="caption" muted>{i18n.chain.vq.cardDraw.winterCaptainReturnsDesc}</VqText>
            {winterCaptainReturns.map((entry) => {
                const alternatives = legalWinterCaptainReturnOptions(G, entry).filter((option) => option !== entry.auto);
                if (alternatives.length === 0) return null;
                const captainName = seaCaptainById(entry.captain)?.nameEn ?? entry.captain;
                return <VqStack spacing="sm" key={entry.id}>
                    <VqText variant="body">{captainName} · {captainDestinationLabel(entry.auto)}</VqText>
                    <VqStack direction="row" spacing="sm" wrap>
                        {alternatives.map((option) => <VqButton small key={option} disabled={!myTurn}
                            onClick={() => moves.chooseWinterCaptainReturn({id: entry.id, destination: option})}>
                            {option === "entry"
                                ? i18n.chain.vq.cardDraw.winterCaptainReturnEntry
                                : `${i18n.chain.vq.cardDraw.winterCaptainWinterIn} ${captainDestinationLabel(option)}`}
                        </VqButton>)}
                    </VqStack>
                </VqStack>;
            })}
        </VqStack>}
        {G.pendingDonJohnReturn !== undefined && me === "spain" && <VqStack spacing="sm" sx={{p: 1, border: 1, borderColor: "info.main", borderRadius: 1}}>
            <VqText variant="subtitle">{i18n.chain.vq.cardDraw.donJohnReturn}</VqText>
            <VqText variant="caption" muted>{i18n.chain.vq.cardDraw.donJohnReturnDesc}</VqText>
            <VqStack direction="row" spacing="sm" wrap>
                {G.pendingDonJohnReturn.capitals.map((capital) =>
                    <VqButton small key={capital} disabled={!myTurn}
                        onClick={() => moves.chooseDonJohnReturn({capital})}>
                        {i18n.chain.vq.cardDraw.donJohnArmy} · {placeLabel(capital)}
                    </VqButton>)}
            </VqStack>
        </VqStack>}
        {winterLosses.length > 0 && <VqStack spacing="sm" sx={{p: 1, border: 1, borderColor: "warning.main", borderRadius: 1}}>
            <VqText variant="subtitle">{i18n.chain.vq.cardDraw.winterLosses}</VqText>
            <VqText variant="caption" muted>
                {i18n.chain.vq.cardDraw.winterLossesDesc}
            </VqText>
            {winterLosses.map((entry, index) => {
                const stack = G.spaces[entry.space]?.land[me];
                const choices = entry.confirmOnly ? [] : (["regular", "merc", "cav"] as const)
                    .filter((kind) => (stack?.[kind] ?? 0) >= entry.amount);
                return <VqStack spacing="sm" key={`${entry.space}-${index}`}>
                    <VqText variant="body">
                        {placeLabel(entry.space)} · {i18n.chain.vq.cardDraw.needLose} {entry.amount} {i18n.chain.vq.cardDraw.units}
                    </VqText>
                    {entry.confirmOnly && <VqText variant="caption" muted>
                        {i18n.chain.vq.cardDraw.morisco}
                    </VqText>}
                    <VqStack direction="row" spacing="sm" wrap>
                        {choices.map((kind) => <VqButton small key={kind}
                            disabled={!myTurn}
                            onClick={() => moves.chooseWinterLoss({space: entry.space, kind})}>
                            {i18n.chain.vq.cardDraw.changeTo} {unitNames[kind]}
                        </VqButton>)}
                        <VqButton small disabled={!myTurn}
                            onClick={() => moves.chooseWinterLoss({space: entry.space, kind: "auto"})}>
                            {entry.confirmOnly ? i18n.chain.vq.cardDraw.confirmRemove : i18n.chain.vq.cardDraw.keepAuto}
                        </VqButton>
                    </VqStack>
                </VqStack>;
            })}
        </VqStack>}
        {winterNavalLosses.length > 0 && <VqStack spacing="sm" sx={{p: 1, border: 1, borderColor: "warning.main", borderRadius: 1}}>
            <VqText variant="subtitle">{i18n.chain.vq.cardDraw.winterNavalLosses}</VqText>
            <VqText variant="caption" muted>
                {i18n.chain.vq.cardDraw.winterNavalDesc}
            </VqText>
            {winterNavalLosses.map((entry, index) => (
                <VqStack spacing="sm" key={`${entry.zone}-${index}`}>
                    <VqText variant="body">
                        {seaZoneName(entry.zone, vqLocaleNow())} · {i18n.chain.vq.cardDraw.lost} {entry.amount} {i18n.chain.vq.cardDraw.ships}
                    </VqText>
                    <VqStack direction="row" spacing="sm" wrap>
                        {(Object.keys(shipNames) as (NavalKind)[])
                            .filter((kind) => entry.removed[kind] > 0)
                            .map((kind) => <VqButton small key={kind}
                                disabled={!myTurn}
                                onClick={() => moves.chooseWinterNavalLoss({zone: entry.zone, kind})}>
                                {i18n.chain.vq.cardDraw.confirm} {shipNames[kind]} ×{entry.removed[kind]}
                            </VqButton>)}
                        <VqButton small disabled={!myTurn}
                            onClick={() => moves.chooseWinterNavalLoss({zone: entry.zone, kind: "auto"})}>
                            {i18n.chain.vq.cardDraw.keepAuto}
                        </VqButton>
                    </VqStack>
                </VqStack>
            ))}
        </VqStack>}
        <VqText variant="body" color={myTurn ? "primary" : "text.secondary"}>
            {`${myTurn ? i18n.chain.vq.cardDraw.pleaseConfirm : i18n.chain.vq.cardDraw.waiting} P${Number(ctx.currentPlayer) + 1} · ${powerName(G.activePower, vqLocale)} ${i18n.chain.vq.cardDraw.completeDraw}${i18n.chain.vq.punct.openParen}${powers.indexOf(G.activePower) + 1}/${powers.length}${i18n.chain.vq.punct.closeParen}${i18n.chain.vq.punct.period}${!myTurn && switchToSeat(G.activePower) === undefined && switchToTab(G.activePower) !== undefined ? ` ${switchToTab(G.activePower)}` : ""}`}
        </VqText>
        {!myTurn && switchToSeat(G.activePower) !== undefined
            ? <VqButton variant="primary" small onClick={switchToSeat(G.activePower)}>
                {switchToTab(G.activePower)}
            </VqButton>
            : <VqButton small disabled={!myTurn} onClick={() => moves.endPhaseTurn()}>
                {`${i18n.chain.vq.cardDraw.confirm}${vqLocale === "en" ? " " : ""}${powerName(G.activePower, vqLocale)}${vqLocale === "en" ? " " : ""}${i18n.chain.vq.cardDraw.drawDone}`}
            </VqButton>}
        <ActionGroup title={i18n.chain.vq.cardDraw.rules}>
        <VqText variant="body">{i18n.chain.vq.cardDraw.rule1}</VqText>
        <VqText variant="body">{`${i18n.chain.vq.cardDraw.rule2a}${vqLocale === "en" ? " " : ""}${nextPhase}${i18n.chain.vq.cardDraw.rule2b}`}</VqText>
        {G.powers.ottoman.ruler === "suleiman" &&
            <VqText variant="caption" muted>{i18n.chain.vq.cardDraw.suleiman}</VqText>}
        <VqText variant="caption" muted>{scenarioName(G.scenario, vqLocale)}</VqText>
        </ActionGroup>
    </VqStack>;
};
