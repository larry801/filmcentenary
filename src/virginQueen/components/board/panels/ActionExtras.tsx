import {ActionGroup} from "../../theme";
import i18n from "../../../../constant/i18n";
import {powerName, minorName, MINOR_POWERS, POWERS, Power, VQGame} from "../../../constant/general";
import {LEADER_BY_ID} from "../../../constant/leaders";
import {patronDef, scenarioSetup, scienceBonusById, seaCaptainById, seaCaptainName} from "../../../scenario";
import {seaZoneName} from "../../../mapData";
import {WORLD_SEA_ZONES, WORLD_SETTLEMENTS} from "../../../data/world";
import {PATRONAGE_VP_AWARD_BY_ID} from "../../../data/patronage";
import {MINOR_DIPLOMACY} from "../../../data/minorDiplomacy";
import {PatronageVpAward} from "../../../data/types";
import {allied, worldCaptainCanReturnHome} from "../../../util";
import {isActivatedMajor, playerCount} from "../../../ownership";
import {assassinationTargets} from "../../../espionage";
import {worldPiracyTargetOptions} from "../../../moves";

import {dataName, leaderLabel, patronLabel, patronageAwardSummary, placeLabel, vqLocaleNow} from "../helpers";
import {useVQBoard} from "../BoardContext";
import {VqButton, VqText, VqStack, VqChip} from "../../../ui";
import {FormControl, InputLabel, MenuItem, Select} from "../../../ui";

export const ActionExtras = () => {
    const {G, moves, vqLocale, selected, piracyZone, setPiracyZone, piracyTarget, setPiracyTarget, patronageCp, setPatronageCp, setEspionageTarget, assassinationTarget, setAssassinationTarget, assassinationCp, setAssassinationCp, catholicRebellionCp, setCatholicRebellionCp, informantSource, setInformantSource, expeditionCaptain, setExpeditionCaptain, expeditionHasColony, setExpeditionHasColony, expeditionZone, setExpeditionZone, me, espionageTarget, myTurn, ps, cp, influenceCp, canAct, space, spaceDef, religionActions} = useVQBoard();
    if (me === undefined) return null;
    const patronageSetup = scenarioSetup(G.scenario, playerCount(G)).patronage;
    const vpAwards = patronageSetup.vpAwards.map((id) => PATRONAGE_VP_AWARD_BY_ID[id])
        .filter((award): award is PatronageVpAward => award !== undefined);
    const artistMarkersLeft = vpAwards.filter((award) => award.kind === "artist").length;
    const scientistMarkersLeft = vpAwards.filter((award) => award.kind === "scientist").length;
    const expeditionCaptainDef = seaCaptainById(expeditionCaptain);
    const expeditionBaseCost = expeditionCaptainDef?.expeditionCost ?? 1;
    const hasFreeColonist = expeditionCaptainDef?.freeColonist === true || ps?.scienceBonuses.includes("plantation");
    const expeditionCost = expeditionBaseCost + (expeditionHasColony && !hasFreeColonist ? 1 : 0);
    // Badge counts mirror each group's enable conditions below, so a collapsed
    // group still shows whether it has something to do right now.
    const available = (label: string, count: number) => ({available: count, availableLabel: i18n.chain.vq.actionUi.availableCount.replace("{count}", String(count)), title: label});
    const religionCount = myTurn && cp >= 2 ? religionActions(me).length : 0;
    // Rule 23.3: restricted jilt compensation also buys Diplomatic Influence.
    const influenceCount = !myTurn || influenceCp < 1 ? 0
        : MINOR_POWERS.filter((minor) => (G.scenario !== "tutorial" || ["papacy", "venice"].includes(minor)) &&
            (MINOR_DIPLOMACY[minor].eligible.includes(me) || (G.scenario === "tutorial" && minor === "papacy" && me === "ottoman")) &&
            !G.minorInfluenceBlocked[me].includes(minor) && !G.minorDiplomacyResolved.includes(minor) && (ps?.influence[minor] ?? 0) < 9).length +
          (["ottoman", "hre"] as Power[]).filter((target) => G.majorInfluence?.[target]?.[me] !== undefined && !G.majorDiplomacyResolved?.includes(target)).length;
    const spyTargets = POWERS.filter((p) => p !== me && !isActivatedMajor(G, p));
    const espionageCount = !canAct || G.year < 3 ? 0 : [
        cp >= 2 && spyTargets.length > 0,
        cp >= 2 && G.informants.filter((i) => i.owner === me).length < 2 && spyTargets.some((t) => !G.informants.some((i) => i.owner === me && i.target === t)),
        cp >= 2 && !G.assassinationUsed.includes(me) && assassinationTargets(G, me).length > 0,
    ].filter(Boolean).length;
    const myCaptainsAtSea = Object.values(G.worldCaptains).filter((ex) => ex.power === me && ex.movedImpulse !== G.impulse).length;
    // 5.2/17.4: de Sores and le Clerc stay in the shared pool until a French or
    // Protestant Build Expedition is the first to sponsor them.
    const sharedCaptains = (me === "france" || me === "protestant")
        ? G.seaCaptainsAvailable.filter((id) => (seaCaptainById(id)?.turn ?? 99) <= G.year &&
            G.worldCaptains[id] === undefined && G.seaCaptainReturn?.[id] === undefined)
        : [];
    const captainsReady = (ps?.seaCaptains ?? []).filter((id) => (seaCaptainById(id)?.turn ?? 99) <= G.year &&
        G.worldCaptains[id] === undefined && G.seaCaptainReturn?.[id] === undefined).length + sharedCaptains.length;
    const worldCount = myTurn && cp >= 1 ? myCaptainsAtSea + captainsReady : 0;
    const patronCount = !myTurn || cp < 2 ? 0 : G.patronsAvailable.map((id) => patronDef(id))
        .filter((p) => p !== undefined && p.region === me && !POWERS.some((x) => G.powers[x].patrons.includes(p.id)) &&
            !G.patronizedThisTurn.includes(`${me}:${p.kind}`)).length;
    const piracyCount = myTurn && cp >= 2
        ? Object.keys(G.seaZones).filter((z) => G.seaZones[z as keyof VQGame["seaZones"]].naval[me] !== undefined).length : 0;
    return <>
        {G.scenario !== "tutorial" && <ActionGroup {...available(i18n.chain.vq.actionUi.religionActions, religionCount)}>
        <VqStack direction="row" spacing="sm" wrap>
            {religionActions(me).map((a) => <VqButton small key={a.label}
                                                     disabled={!myTurn || cp < 2}
                                                     onClick={() => a.run()}>{a.label}</VqButton>)}
        </VqStack>
        <hr className="vq-divider"/>
        </ActionGroup>}
        <ActionGroup {...available(i18n.chain.vq.empire.minorInfluenceDiplomacy, influenceCount)}>
        <VqText variant="caption" muted>
            {i18n.chain.vq.empire.minorInfluenceNote}
        </VqText>
        <VqStack spacing="sm">
            {MINOR_POWERS.filter((minor) => G.scenario !== "tutorial" || ["papacy", "venice"].includes(minor)).map((minor) => {
                const influence = ps?.influence[minor] ?? 0;
                const ally = POWERS.find((candidate) => G.powers[candidate].alliedMinors.includes(minor));
                const resolved = G.minorDiplomacyResolved.includes(minor);
                const eligible = (MINOR_DIPLOMACY[minor].eligible.includes(me) || (G.scenario === "tutorial" && minor === "papacy" && me === "ottoman")) &&
                    !G.minorInfluenceBlocked[me].includes(minor);
                return <VqStack direction="row" spacing="sm" wrap key={minor} sx={{alignItems: "center", flexWrap: "wrap"}}>
                    <VqText variant="caption" sx={{minWidth: 78}}>
                        {minorName(minor, vqLocale)} {ally ? `· ${powerName(ally, vqLocale)}${i18n.chain.vq.empire.minorAlly}` : `· ${i18n.chain.vq.intel.unactivated}`}
                    </VqText>
                    <VqChip label={`${i18n.chain.vq.empire.influence} ${influence}`} ></VqChip>
                    <VqButton small
                            disabled={!myTurn || influenceCp < 1 || !eligible || resolved || influence >= 9}
                            onClick={() => moves.influence({target: minor})}>+1 {i18n.chain.vq.empire.influence}</VqButton>
                    {resolved && <VqChip >{i18n.chain.vq.empire.resolvedThisTurn}</VqChip>}
                </VqStack>;
            })}
            {G.majorInfluence && (["ottoman", "hre"] as Power[]).filter((target) => G.majorInfluence![target]?.[me] !== undefined)
                .map((target) => <VqStack direction="row" spacing="sm" key={target}>
                    <VqText variant="caption">{powerName(target, vqLocale)} · {i18n.chain.vq.empire.influence} {G.majorInfluence![target]![me]}</VqText>
                    <VqButton small disabled={!myTurn || influenceCp < 1 || G.majorDiplomacyResolved?.includes(target)}
                        onClick={() => moves.influence({target})}>+1 {i18n.chain.vq.empire.influence}</VqButton>
                </VqStack>)}
        </VqStack>
        <hr className="vq-divider"/>
        </ActionGroup>
        {G.scenario !== "tutorial" && !isActivatedMajor(G, me) && <><ActionGroup {...available(i18n.chain.vq.empire.espionageTable, espionageCount)}>
        <VqText variant="caption" muted>
            {i18n.chain.vq.empire.espionageNote}
        </VqText>
        <FormControl size="small" fullWidth>
            <InputLabel id="vq-espionage-target">{i18n.chain.vq.board.targetPower}</InputLabel>
            <Select labelId="vq-espionage-target" label={i18n.chain.vq.board.targetPower} value={espionageTarget}
                    onChange={(e) => setEspionageTarget(e.target.value as Power)}>
                {POWERS.filter((p) => p !== me && !isActivatedMajor(G, p)).map((p) => <MenuItem key={p} value={p}>{powerName(p, vqLocale)}</MenuItem>)}
            </Select>
        </FormControl>
        <Select size="small" value={informantSource} onChange={(e) => setInformantSource(e.target.value)} displayEmpty>
            <MenuItem value="">{i18n.chain.vq.empire.spyFromPool}</MenuItem>
            {G.informants.filter((i) => i.owner === me && !i.neutralized).map((i) =>
                <MenuItem key={i.target} value={i.target}>{i18n.chain.vq.empire.moveSpyAt}{powerName(i.target, vqLocale)}{i18n.chain.vq.empire.moveSpySuffix}</MenuItem>)}
        </Select>
        <VqStack direction="row" spacing="sm" wrap>
            <VqButton small disabled={!canAct || cp < 2 || G.year < 3 || espionageTarget === me ||
                G.informants.some((i) => i.owner === me && i.target === espionageTarget) ||
                (informantSource === "" && G.informants.filter((i) => i.owner === me).length >= 2)}
                    onClick={() => moves.plantInformant({target: espionageTarget, ...(informantSource ? {fromTarget: informantSource} : {})})}>{i18n.chain.vq.empire.deploySpy}</VqButton>
            <VqButton small disabled={!canAct || cp < 2 || G.year < 3 || espionageTarget === me}
                    onClick={() => moves.gainIntelligence({target: espionageTarget})}>{i18n.chain.vq.empire.gainIntelligence}</VqButton>
        </VqStack>
        <FormControl size="small" fullWidth>
            <InputLabel id="vq-assassination-target">{i18n.chain.vq.empire.assassinationTarget}</InputLabel>
            <Select labelId="vq-assassination-target" label={i18n.chain.vq.empire.assassinationTarget} value={assassinationTarget}
                    onChange={(e) => setAssassinationTarget(e.target.value)}>
                <MenuItem value="elizabeth" disabled={!assassinationTargets(G, me).includes("elizabeth")}>{i18n.chain.vq.empire.targetElizabeth}</MenuItem>
                {assassinationTargets(G, me).includes("rudolf") && <MenuItem value="rudolf">{i18n.chain.vq.empire.targetRudolf}</MenuItem>}
                {assassinationTargets(G, me).filter((id) => id !== "elizabeth" && id !== "rudolf").map((id) =>
                    <MenuItem key={id} value={id}>{leaderLabel(id)} ({powerName(LEADER_BY_ID[id].power, vqLocale)})</MenuItem>)}
            </Select>
        </FormControl>
        <VqStack direction="row" spacing="sm" sx={{alignItems: "center"}}>
            <Select size="small" value={assassinationCp} onChange={(e) => setAssassinationCp(Number(e.target.value))}>
                {[2, 3, 4].map((n) => <MenuItem key={n} value={n}>{n} CP</MenuItem>)}
            </Select>
            <VqButton small disabled={!canAct || cp < assassinationCp || G.year < 3 || G.assassinationUsed.includes(me) ||
                !assassinationTargets(G, me).includes(assassinationTarget)}
                    onClick={() => moves.assassinate({target: assassinationTarget, cp: assassinationCp})}>{i18n.chain.vq.empire.attemptAssassination}</VqButton>
        </VqStack>
        {me === "spain" && <>
            <VqText variant="caption">{i18n.chain.vq.empire.jesuitsOnCard} {G.espionage?.jesuitsOnCard ?? 0} / {i18n.chain.vq.empire.england} {G.espionage?.jesuits.length ?? 0} / {i18n.chain.vq.empire.jesuitsCapNote}</VqText>
            <VqButton small disabled={!canAct || cp < 2 || G.year < 3 || (G.espionage?.jesuitsOnCard ?? 0) < 1 ||
                spaceDef?.area !== "england" || G.espionage?.jesuits.includes(selected!)}
                onClick={() => moves.plantInformant({space: selected})}>{i18n.chain.vq.empire.deployJesuitTo} {spaceDef?.area === "england" ? placeLabel(spaceDef.id) : i18n.chain.vq.empire.selectedRegion} (2 CP)</VqButton>
            <VqStack direction="row" spacing="sm">
                <Select size="small" value={catholicRebellionCp} onChange={(e) => setCatholicRebellionCp(Number(e.target.value))}>
                    {[3, 4, 5].map((n) => <MenuItem key={n} value={n}>{n} CP</MenuItem>)}
                </Select>
                <VqButton small disabled={!canAct || cp < catholicRebellionCp || G.year < 3 ||
                    G.assassinationUsed.includes("spain") || allied(G, "spain", "england")}
                    onClick={() => moves.englishCatholicRebellion({cp: catholicRebellionCp})}>{i18n.chain.vq.empire.englishCatholicRebellion}</VqButton>
            </VqStack>
        </>}
        {G.informants.map((i) => <VqText variant="caption" key={`${i.owner}:${i.target}`}>
            {powerName(i.owner, vqLocale)} → {powerName(i.target, vqLocale)}{i18n.chain.vq.empire.informantSep}{i.neutralized ? i18n.chain.vq.empire.informantNeutralized : i.plantedImpulse < G.impulse ? i18n.chain.vq.empire.informantActive : i18n.chain.vq.empire.informantPending}
        </VqText>)}
        <hr className="vq-divider"/>
        </ActionGroup>
        <ActionGroup {...available(i18n.chain.vq.worldUi.title, worldCount)}>
        <VqText variant="caption" muted>{i18n.chain.vq.worldUi.intro}</VqText>
        <VqStack spacing="sm">
            {WORLD_SEA_ZONES.map((zone) => {
                const here = Object.entries(G.worldCaptains).filter(([, ex]) => ex.location === zone.id);
                return <div className="vq-card vq-card--pad" key={zone.id}>
                    <VqText variant="caption" sx={{fontWeight: 700}}>{dataName(zone)}{i18n.getLocaleName() === "en" ? "" : ` (${zone.nameEn})`}</VqText>
                    {here.map(([id, ex]) => <VqText variant="caption" key={id} sx={{display: "block"}}>
                        {seaCaptainName(seaCaptainById(id), vqLocale) || id} · {powerName(ex.power, vqLocale)}{ex.damaged ? " · " + i18n.chain.vq.worldUi.damaged : ""}{ex.colony ? " · " + i18n.chain.vq.worldUi.carryingColony : ""}
                    </VqText>)}
                    {WORLD_SETTLEMENTS.filter((s) => s.seaZone === zone.id).map((s) => <VqText variant="caption" key={s.id} sx={{display: "block"}}>
                        {dataName(s)}: {G.worldControls[s.id] === undefined ? i18n.chain.vq.worldUi.vacant : `${powerName(G.worldControls[s.id]!, vqLocale)} ${i18n.chain.vq.worldUi.controls}`}
                        {G.worldFortresses?.[s.id] !== undefined ? ` · ${powerName(G.worldFortresses[s.id]!, vqLocale)} ${i18n.chain.vq.worldUi.fortress}` : ""}
                    </VqText>)}
                    {(G.worldPatrols?.[zone.id] ?? 0) > 0 && <VqText variant="caption" sx={{display: "block"}}>{i18n.chain.vq.worldUi.spanishPatrols}: {G.worldPatrols?.[zone.id]}</VqText>}
                    {me === "spain" && WORLD_SETTLEMENTS.some((s) => s.seaZone === zone.id &&
                        (G.worldControls[s.id] === "spain" || G.worldColonies[s.id] === "spain")) &&
                        <VqButton small disabled={!myTurn || cp < 2}
                            onClick={() => moves.buildPatrol({zone: zone.id})}>{i18n.chain.vq.worldUi.buildPatrol}</VqButton>}
                    {me === "spain" && WORLD_SETTLEMENTS.filter((s) => s.seaZone === zone.id &&
                        (G.worldControls[s.id] === "spain" || G.worldColonies[s.id] === "spain") &&
                        G.worldFortresses?.[s.id] === undefined).map((s) =>
                        <VqButton small key={`fort-${s.id}`}
                            disabled={!myTurn || cp < 2 || (G.worldFortressesBuilt ?? 0) >= (ps?.scienceBonuses.includes("coastalFortification") ? 2 : 1)}
                            onClick={() => moves.buildWorldFortress({settlement: s.id})}>{dataName(s)} · {i18n.chain.vq.worldUi.buildFortress}</VqButton>)}
                    {here.filter(([, ex]) => ex.power === me).map(([id]) => <VqStack direction="row" spacing="sm" wrap key={id} sx={{mt: 0.5, flexWrap: "wrap"}}>
                        {zone.adjacent.map((next) => <VqButton variant="text" small key={next} disabled={!myTurn || (cp < 1 && !Object.values(G.worldCaptains).some((ex) => ex.power === me && ex.movedImpulse === G.impulse)) || G.worldCaptains[id].movedImpulse === G.impulse}
                            onClick={() => moves.moveExpedition({captain: id, zone: next})}>{i18n.chain.vq.worldUi.sailTo} {dataName(WORLD_SEA_ZONES.find((z) => z.id === next))}</VqButton>)}
                        {WORLD_SETTLEMENTS.filter((s) => s.seaZone === zone.id && s.id !== "philippines" && G.worldControls[s.id] === undefined && G.worldCaptains[id].colony).map((s) =>
                            <VqButton variant="text" small key={s.id} disabled={!myTurn || cp < 1}
                                onClick={() => moves.settleColony({captain: id, settlement: s.id})}>{dataName(s)} · {i18n.chain.vq.worldUi.foundColony}</VqButton>)}
                        {me !== "spain" && worldPiracyTargetOptions(G, id).map((option) =>
                            <VqButton key={option.value} small disabled={!myTurn || cp < 2}
                                onClick={() => moves.worldPiracy({captain: id, target: option.value})}>
                                {i18n.chain.vq.worldUi.worldPiracy} · {option.label}
                            </VqButton>)}
                        {worldCaptainCanReturnHome(G, id) && <VqButton variant="text" small disabled={!myTurn}
                            onClick={() => moves.returnExpeditionHome({captain: id})}>{i18n.chain.vq.worldUi.returnHome}</VqButton>}
                    </VqStack>)}
                </div>;
            })}
        </VqStack>
        <FormControl size="small" fullWidth>
            <InputLabel id="vq-expedition-captain">{i18n.chain.vq.worldUi.expeditionCaptain}</InputLabel>
            <Select labelId="vq-expedition-captain" label={i18n.chain.vq.worldUi.expeditionCaptain} value={expeditionCaptain}
                    onChange={(e) => setExpeditionCaptain(e.target.value)}>
                {[...(ps?.seaCaptains ?? []), ...sharedCaptains]
                    .filter((id) => (seaCaptainById(id)?.turn ?? 99) <= G.year && G.worldCaptains[id] === undefined &&
                        G.seaCaptainReturn?.[id] === undefined).map((id) =>
                    <MenuItem key={id} value={id}>{seaCaptainName(seaCaptainById(id), vqLocale) || id}{sharedCaptains.includes(id) ? ` · ${i18n.chain.vq.worldUi.sharedCaptain}` : ""}</MenuItem>)}
            </Select>
        </FormControl>
        {me !== "ottoman" && <FormControl size="small" fullWidth>
            <InputLabel id="vq-expedition-zone">{i18n.chain.vq.worldUi.expeditionZone}</InputLabel>
            <Select labelId="vq-expedition-zone" label={i18n.chain.vq.worldUi.expeditionZone} value={expeditionZone}
                    onChange={(e) => setExpeditionZone(e.target.value)}>
                {WORLD_SEA_ZONES.filter((zone) => ["northAtlantic", "guineaCoast"].includes(zone.id)).map((zone) =>
                    <MenuItem key={zone.id} value={zone.id}>{dataName(zone)}</MenuItem>)}
            </Select>
        </FormControl>}
        <VqStack direction="row" spacing="sm" wrap sx={{alignItems: "center", flexWrap: "wrap"}}>
            <VqButton small disabled={!myTurn || cp < expeditionCost || expeditionCaptain === "" ||
                (expeditionHasColony && (me === "hre" || (me === "ottoman" && !G.suezDone)))}
                    onClick={() => moves.buildExpedition({captain: expeditionCaptain, colony: expeditionHasColony,
                        zone: me === "ottoman" ? undefined : expeditionZone})}>
                {i18n.chain.vq.worldUi.buildExpedition} ({expeditionCost} CP)
            </VqButton>
            <VqButton small variant={expeditionHasColony ? "contained" : "outlined"}
                    disabled={me === "hre" || (me === "ottoman" && !G.suezDone)}
                    onClick={() => setExpeditionHasColony(!expeditionHasColony)}>{i18n.chain.vq.worldUi.carryColony}</VqButton>
        </VqStack>
        <hr className="vq-divider"/>
        </ActionGroup>
        <ActionGroup {...available(i18n.chain.vq.worldUi.patronageTitle, patronCount)}>
        <VqText variant="caption" muted>
            {i18n.chain.vq.worldUi.markersLeft}: {i18n.chain.vq.worldUi.artist} {artistMarkersLeft}{i18n.chain.vq.worldUi.markerCount}, {i18n.chain.vq.worldUi.scientist} {scientistMarkersLeft}{i18n.chain.vq.worldUi.markerCount} ({i18n.chain.vq.worldUi.markersTotal} {vpAwards.length}{i18n.chain.vq.worldUi.markerCount})
        </VqText>
        <VqText variant="caption" muted>
            {i18n.chain.vq.worldUi.artistAwards}: {patronageAwardSummary(vpAwards, "artist")}
        </VqText>
        <VqText variant="caption" muted>
            {i18n.chain.vq.worldUi.scientistAwards}: {patronageAwardSummary(vpAwards, "scientist")}
        </VqText>
        {patronageSetup.unavailableVpAwards?.map((id) => {
            const award = PATRONAGE_VP_AWARD_BY_ID[id];
            return award === undefined ? null : <VqText variant="caption" key={id} muted>
                {i18n.chain.vq.worldUi.removedInScenario}: {award.nameEn} ({award.vp} VP{award.artistType ? ` · ${award.artistType}` : ""})
            </VqText>;
        })}
        <FormControl size="small" fullWidth>
            <InputLabel id="vq-patron-cp">{i18n.chain.vq.worldUi.investCp}</InputLabel>
            <Select labelId="vq-patron-cp" label={i18n.chain.vq.worldUi.investCp} value={patronageCp}
                    onChange={(e) => setPatronageCp(Number(e.target.value))}>
                {[2, 3, 4].map((n) => <MenuItem key={n} value={n}>{n} CP</MenuItem>)}
            </Select>
        </FormControl>
        {/* Rule 22.2: on a modified 10-12 / 13-14 the player picks whether to
            take the science bonus or the larger VP marker. */}
        <VqStack direction="row" spacing="sm" wrap sx={{flexWrap: "wrap", alignItems: "center"}}>
            <VqText variant="caption" muted>{i18n.chain.vq.cardDraw.patronagePreference}</VqText>
            <VqButton small disabled={!myTurn}
                variant={(G.patronagePreference?.[me] ?? "bonus") === "bonus" ? "contained" : "outlined"}
                onClick={() => moves.setPatronagePreference({preference: "bonus"})}>
                {i18n.chain.vq.cardDraw.patronagePreferBonus}
            </VqButton>
            <VqButton small disabled={!myTurn}
                variant={G.patronagePreference?.[me] === "vp" ? "contained" : "outlined"}
                onClick={() => moves.setPatronagePreference({preference: "vp"})}>
                {i18n.chain.vq.cardDraw.patronagePreferVp}
            </VqButton>
        </VqStack>
        <VqStack direction="row" spacing="sm" wrap>
            {/* Rules 22.1/22.2 draw the patron at random, so the player picks
                only the CP and the kind (artist or scientist). */}
            {(["artist", "scientist"] as const).map((kind) => {
                const candidates = G.patronsAvailable
                    .map((id) => patronDef(id))
                    .filter((p): p is NonNullable<typeof p> => p !== undefined && p.region === me && p.kind === kind &&
                        p.rating !== null && !POWERS.some((x) => G.powers[x].patrons.includes(p.id)));
                return <VqButton small key={kind}
                        disabled={!myTurn || cp < patronageCp || candidates.length === 0 ||
                            G.patronizedThisTurn.includes(`${me}:${kind}`)}
                        onClick={() => moves.patronize({cp: patronageCp, patron: candidates[0]?.id})}>
                    {kind === "artist" ? i18n.chain.vq.worldUi.artist : i18n.chain.vq.worldUi.scientist}
                    {" "}({i18n.chain.vq.worldUi.randomDraw}, {candidates.length})
                </VqButton>;
            })}
        </VqStack>
        </ActionGroup></>}
        {ps !== undefined && (ps.seaCaptains.length > 0 || sharedCaptains.length > 0) && <>
            <hr className="vq-divider"/>
            <VqText variant="subtitle">{i18n.chain.vq.worldUi.seaCaptains}</VqText>
            {ps.seaCaptains.map((id) => {
                const captain = seaCaptainById(id);
                return <VqText variant="caption" key={id}>{seaCaptainName(captain, vqLocale) || id}{i18n.chain.vq.punct.colon}{captain === undefined ? "" : (vqLocale === "en" ? captain.bonus : (captain.bonusZh ?? captain.bonus))}</VqText>;
            })}
            {sharedCaptains.length > 0 && <VqText variant="caption" muted>
                {i18n.chain.vq.worldUi.sharedCaptainsAvailable}{sharedCaptains.map((id) => seaCaptainName(seaCaptainById(id), vqLocale) || id).join(vqLocale === "en" ? ", " : "、")}
            </VqText>}
        </>}
        {ps !== undefined && ps.scienceBonuses.length > 0 && <>
            <VqText variant="subtitle">{i18n.chain.vq.worldUi.scienceBonusesEarned}</VqText>
            {ps.scienceBonuses.map((id) => {
                const bonus = scienceBonusById(id);
                return <VqText variant="caption" key={id}>{dataName(bonus) || id}{i18n.chain.vq.punct.colon}{bonus?.description}</VqText>;
            })}
        </>}
        <hr className="vq-divider"/>
        <ActionGroup {...available(i18n.chain.vq.worldUi.piracyTitle, piracyCount)}>
        <VqStack spacing="sm">
            <FormControl size="small" fullWidth>
                <InputLabel id="vq-pirate-zone">{i18n.chain.vq.worldUi.seaZone}</InputLabel>
                <Select labelId="vq-pirate-zone" label={i18n.chain.vq.worldUi.seaZone} value={piracyZone}
                        onChange={(e) => setPiracyZone(e.target.value)}>
                    {Object.keys(G.seaZones).filter((z) => G.seaZones[z as keyof VQGame["seaZones"]].naval[me] !== undefined)
                        .map((z) => <MenuItem key={z} value={z}>{seaZoneName(z, vqLocaleNow())}</MenuItem>)}
                </Select>
            </FormControl>
            <FormControl size="small" fullWidth>
                <InputLabel id="vq-pirate-target">{i18n.chain.vq.worldUi.target}</InputLabel>
                <Select labelId="vq-pirate-target" label={i18n.chain.vq.worldUi.target} value={piracyTarget}
                        onChange={(e) => setPiracyTarget(e.target.value)}>
                    {POWERS.filter((p) => p !== me).map((p) => <MenuItem key={p} value={p}>{powerName(p, vqLocale)}</MenuItem>)}
                </Select>
            </FormControl>
            <VqButton small disabled={!myTurn || cp < 2 || piracyZone === "" || piracyTarget === ""}
                    onClick={() => moves.piracy({zone: piracyZone, target: piracyTarget})}>{i18n.chain.vq.worldUi.launchPiracy}</VqButton>
        </VqStack>
        </ActionGroup>
    </>;
};
