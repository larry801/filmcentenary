import i18n from "../../../../constant/i18n";
import {controllerName, landCount, VQGame} from "../../../constant/general";
import {LEADER_BY_ID, leaderIsArmy} from "../../../constant/leaders";
import {SPACES} from "../../../mapData";
import {continueTargets, landNeighbors} from "../../../util";
import {ownerOf} from "../../../ownership";
import {blockingPendingReason} from "../helpers";

import {leaderLabel, placeLabel, unitLabel} from "../helpers";
import {useVQBoard} from "../BoardContext";
import {CONTROLLER_COLORS} from "../../../constant/general";
import {foreignWarEnemyName} from "../helpers";
import {ActionModePicker} from "./ActionModePicker";
import {ActionExtras} from "./ActionExtras";
import {SpanishRoadPanel} from "./SpanishRoadPanel";
import {VqButton, VqText, VqStack, VqChip} from "../../../ui";
import {FormControl, InputLabel, MenuItem, Select, Tooltip} from "../../../ui";

export const ActionPhasePanel = () => {
    const {G, moves, playerID, ctx, vqLocale, from, foreignWarUnits, setForeignWarUnits, foreignWarLeader, setForeignWarLeader, setConfirmAction, me, myTurn, switchToTab, switchToSeat, ps, cp, hand, passBlockCodes, passBlockReason, endImpulseBlocked, hotseatWaitHint, space} = useVQBoard();
    if (me === undefined) return null;
    const movementPending = !!(G.pendingWithdraw || G.pendingContinue);
    const movementBlockedReason = movementPending ? blockingPendingReason(G) : undefined;
    return <VqStack>
        <VqStack direction="row" sx={{alignItems: "center"}} className="vq-cp-row">
            <VqText variant="body" className="vq-cp-display">{i18n.chain.vq.board.remainingCp}: <b>{cp}</b></VqText>
            {ps !== undefined && (ps.jiltedCp ?? 0) > 0 && <VqChip
                label={`${i18n.chain.vq.diplomacy.jiltedCp}: ${ps.jiltedCp}`}></VqChip>}
            <VqChip label={`${i18n.chain.vq.board.hand} ${hand.length}`}></VqChip>
            {ps !== undefined && ps.cardPlayed && <VqChip >{i18n.chain.vq.board.playedThisTurn}</VqChip>}
        </VqStack>
        {hotseatWaitHint() !== undefined && <div className="vq-notice vq-waiting" role="status">
            <i className="vq-dot" style={{background: CONTROLLER_COLORS[G.activePower]}} aria-hidden="true"/> {hotseatWaitHint()}
            {switchToSeat(G.activePower) !== undefined && <VqButton variant="primary" small sx={{ml: 1}}
                onClick={switchToSeat(G.activePower)}>{switchToTab(G.activePower)}</VqButton>}
        </div>}
        {G.pendingNavalOrder !== undefined && G.pendingNavalOrder.attacker === me && <div className="vq-card vq-card--pad">
            <VqText variant="subtitle">{i18n.chain.vq.board.chooseNavalTarget}</VqText>
            <VqStack direction="row" spacing="sm" wrap sx={{flexWrap: "wrap", mt: 0.5}}>
                {G.pendingNavalOrder.enemies.map((enemy) => <VqButton small key={enemy} disabled={!myTurn}
                    onClick={() => moves.chooseNavalOrder({enemy})}>{controllerName(enemy, vqLocale)}</VqButton>)}
            </VqStack>
        </div>}
        {G.pendingWithdraw !== undefined && G.pendingWithdraw.defender === me && <div className="vq-card vq-card--pad">
            <VqText variant="subtitle">{i18n.chain.vq.board.defenderChoice}</VqText>
            <VqText variant="caption" muted>
                {placeLabel(G.pendingWithdraw.space)} {i18n.chain.vq.board.withdrawOrField}{i18n.chain.vq.punct.period}
            </VqText>
            <VqStack direction="row" spacing="sm" sx={{mt: 0.5}}>
                <VqButton small disabled={ctx.gameover !== undefined || ownerOf(G, G.pendingWithdraw.defender) !== playerID}
                    onClick={() => moves.chooseWithdraw({withdraw: true})}>{i18n.chain.vq.board.retreatInto}</VqButton>
                <VqButton variant="danger" small disabled={ctx.gameover !== undefined || ownerOf(G, G.pendingWithdraw.defender) !== playerID}
                    onClick={() => moves.chooseWithdraw({withdraw: false})}>{i18n.chain.vq.board.fieldBattle}</VqButton>
            </VqStack>
        </div>}
        {G.pendingReliefSplit !== undefined && G.pendingReliefSplit.power === me && <div className="vq-card vq-card--pad">
            <VqText variant="subtitle">{i18n.chain.vq.board.reliefFail}</VqText>
            <VqText variant="caption" muted>
                {placeLabel(G.pendingReliefSplit.space)}{i18n.chain.vq.punct.colon}{i18n.chain.vq.board.maxKeep} {G.pendingReliefSplit.keepLimit} {i18n.chain.vq.board.unitsStay}{i18n.chain.vq.punct.period}
            </VqText>
            <VqStack direction="row" spacing="sm" wrap sx={{mt: 0.5, flexWrap: "wrap"}}>
                {Array.from({length: G.pendingReliefSplit.keepLimit + 1}, (_, i) => i).map((k) =>
                    <VqButton small key={k} disabled={!myTurn}
                        onClick={() => moves.chooseReliefSplit({keep: k})}>{i18n.chain.vq.board.keep} {k} {i18n.chain.vq.board.pieces}</VqButton>)}
            </VqStack>
        </div>}
        {G.pendingContinue !== undefined && G.pendingContinue.power === me && <div className="vq-card vq-card--pad">
            <VqText variant="subtitle">{i18n.chain.vq.board.retreatFortress}</VqText>
            <VqText variant="caption" muted>
                {i18n.chain.vq.board.continueMarch}{i18n.chain.vq.punct.comma}{i18n.chain.vq.board.orReturn} {placeLabel(G.pendingContinue.origin)}{i18n.chain.vq.punct.period}
            </VqText>
            <VqStack direction="row" spacing="sm" wrap sx={{flexWrap: "wrap", mt: 0.5}}>
                {landNeighbors(G.pendingContinue.space)
                    .filter((neighbor) => continueTargets(G, G.pendingContinue!).includes(neighbor.id))
                    .map((neighbor) => {
                    // Rule 13.4: continuing costs 1 CP, or 2 CP across a pass.
                    // Pass crossings used to be filtered out entirely, which hid
                    // a legal (if expensive) continuation from the player.
                    const cost = neighbor.pass ? 2 : 1;
                    return <VqButton small key={neighbor.id} disabled={!myTurn || cp < cost}
                        onClick={() => moves.continueMove({to: neighbor.id})}>
                        {placeLabel(neighbor.id)}{neighbor.pass ? ` (${cost} CP)` : ""}
                    </VqButton>;
                })}
                <VqButton small disabled={!myTurn} onClick={() => moves.stopContinue()}>{i18n.chain.vq.board.returnOrigin}</VqButton>
            </VqStack>
        </div>}
        <SpanishRoadPanel/>
        {me === "spain" && G.armada !== undefined && <div className="vq-card vq-card--pad">
            <VqText variant="subtitle">{i18n.chain.vq.board.armada} · {i18n.chain.vq.board.strength} {G.armada.strength}</VqText>
            <VqText variant="caption" muted>
                {i18n.chain.vq.board.locatedAt} {placeLabel(G.armada.location)}{i18n.chain.vq.punct.semicolon}{i18n.chain.vq.board.armadaJoin}{i18n.chain.vq.punct.period}
            </VqText>
            <VqStack direction="row" spacing="sm" wrap sx={{mt: 0.5, flexWrap: "wrap"}}>
                <VqButton small
                    disabled={!myTurn || cp < 3 || G.armada.strength >= 8 || !["seville", "corunna", "lisbon"].includes(G.armada.location)}
                    onClick={() => moves.upgradeArmada()}>{i18n.chain.vq.board.upgradeArmada}</VqButton>
                {G.spaces[G.armada.location] !== undefined && <VqButton small
                    disabled={!myTurn} onClick={() => moves.loadArmada()}>{i18n.chain.vq.board.loadArmy}</VqButton>}
                {G.spaces[G.armada.location] !== undefined && G.armada.land !== undefined && <VqButton small
                    disabled={!myTurn} onClick={() => moves.unloadArmada()}>{i18n.chain.vq.board.unloadArmy}</VqButton>}
            </VqStack>
            {G.armada.land !== undefined && <VqText variant="caption" muted>
                {i18n.chain.vq.board.carrying}: {G.armada.land.regular} {i18n.chain.vq.board.regulars} / {G.armada.land.merc} {i18n.chain.vq.board.merc} / {G.armada.land.cav} {i18n.chain.vq.board.cav}{i18n.chain.vq.punct.openParen}{i18n.chain.vq.board.max} {G.armada.strength}{i18n.chain.vq.punct.closeParen}
            </VqText>}
            {(G.armada.leaders ?? []).length > 0 && <VqText variant="caption" muted>
                {i18n.chain.vq.board.armadaLeaders}: {(G.armada.leaders ?? []).map(leaderLabel).join(", ")}
            </VqText>}
            {G.spaces[G.armada.location] !== undefined && <VqStack direction="row" spacing="sm" wrap sx={{mt: 0.5, flexWrap: "wrap"}}>
                {G.spaces[G.armada.location].leaders
                    .filter((id) => LEADER_BY_ID[id]?.power === "spain" && leaderIsArmy(id))
                    .map((id) => <VqButton small key={id} disabled={!myTurn}
                        onClick={() => moves.loadArmada({leaders: [id]})}>{leaderLabel(id)}</VqButton>)}
                {(G.armada.leaders ?? []).map((id) => <VqButton small key={id} disabled={!myTurn}
                    onClick={() => moves.unloadArmada({leaders: [id]})}>{leaderLabel(id)} ↓</VqButton>)}
            </VqStack>}
            {G.seaZones[G.armada.location as keyof VQGame["seaZones"]] !== undefined &&
                SPACES.filter((space) => (space.ports ?? []).some((zone) => zone === G.armada!.location) && G.spaces[space.id].control === "spain").map((space) =>
                <VqStack direction="row" spacing="sm" wrap key={space.id}>
                    <VqButton small disabled={!myTurn || cp < 1}
                        onClick={() => moves.armadaTransport({port: space.id, direction: "load"})}>{i18n.chain.vq.board.loadFrom} {placeLabel(space.id)}</VqButton>
                    <VqButton small disabled={!myTurn || cp < 1 || G.armada?.land === undefined}
                        onClick={() => moves.armadaTransport({port: space.id, direction: "unload"})}>{i18n.chain.vq.board.unloadTo} {placeLabel(space.id)}</VqButton>
                    {G.spaces[space.id].leaders
                        .filter((id) => LEADER_BY_ID[id]?.power === "spain" && leaderIsArmy(id))
                        .map((id) => <VqButton small key={`${space.id}-${id}`} disabled={!myTurn || cp < 1}
                            onClick={() => moves.armadaTransport({port: space.id, direction: "load", leaders: [id]})}>
                            {leaderLabel(id)} → {placeLabel(space.id)}
                        </VqButton>)}
                    {(G.armada?.leaders ?? []).map((id) => <VqButton small key={`${space.id}-${id}-out`} disabled={!myTurn || cp < 1}
                        onClick={() => moves.armadaTransport({port: space.id, direction: "unload", leaders: [id]})}>
                        {leaderLabel(id)} → {placeLabel(space.id)}
                    </VqButton>)}
                </VqStack>)}
        </div>}
        <ActionModePicker/>
        <hr className="vq-divider"/>
        {/* Danger zone: pass is muted and pushed away from the primary end-impulse action. */}
        {myTurn && endImpulseBlocked && passBlockReason !== undefined &&
            <VqText variant="caption" error role="status">{passBlockReason}</VqText>}
        <div className="vq-turn-actions">
            <Tooltip title={!myTurn ? i18n.chain.vq.turn.notYourTurn : movementBlockedReason ?? passBlockReason ?? ""}>
                <span>
                    <VqButton variant="text" small className="vq-pass"
                            disabled={!myTurn || movementPending || passBlockCodes.length > 0}
                            onClick={() => setConfirmAction("pass")}>{i18n.chain.vq.turn.pass}</VqButton>
                </span>
            </Tooltip>
            <Tooltip title={!myTurn ? i18n.chain.vq.turn.notYourTurn : movementBlockedReason ?? (endImpulseBlocked ? passBlockReason ?? "" : "")}>
                <span>
                    <VqButton variant="primary" small className="vq-end-impulse"
                            disabled={!myTurn || movementPending || endImpulseBlocked}
                            onClick={() => setConfirmAction("endImpulse")}>{i18n.chain.vq.turn.endImpulse}</VqButton>
                </span>
            </Tooltip>
        </div>
        <VqStack direction="row" spacing="sm" wrap sx={{flexWrap: "wrap", mt: 1}}>
            {myTurn && G.powers[me].cards.includes("vq-089") &&
                G.royals.some((royal) => royal.id === "maryScots" && royal.alive) &&
                <VqButton small onClick={() => (moves as unknown as {maryInfluence: () => void}).maryInfluence()}>
                    {i18n.chain.vq.actionUi.maryInfluence}
                </VqButton>}
            {myTurn && G.powers[me].cards.includes("vq-011") && G.dragutFought === true &&
                <VqButton small onClick={() => (moves as unknown as {dragutFallsRoll: () => void}).dragutFallsRoll()}>
                    {i18n.chain.vq.actionUi.dragutFallsRoll}
                </VqButton>}
            {myTurn && G.powers[me].cards.includes("vq-102") && G.espionage?.walsingham !== undefined &&
                G.pendingEspionage === undefined && G.espionage.walsinghamImpulse === G.impulse &&
                <VqButton small onClick={() => (moves as unknown as {cancelWalsingham: () => void}).cancelWalsingham()}>
                    {i18n.chain.vq.actionUi.staffordCancel}
                </VqButton>}
        </VqStack>
        <hr className="vq-divider"/>
        {G.foreignWars[me]?.status === "setup" && <div className="vq-card vq-card--pad">
            <VqText variant="subtitle">{i18n.chain.vq.actionUi.foreignWarSetup} · {foreignWarEnemyName(G.foreignWars[me]?.enemy)}</VqText>
            <VqText variant="caption" muted>{i18n.chain.vq.actionUi.foreignWarSetupHint}</VqText>
            <VqStack direction="row" spacing="sm" wrap sx={{flexWrap: "wrap", my: 0.5}}>
                {foreignWarUnits.map((unit, index) => <VqChip key={`${unit.space}-${unit.kind}-${index}`}
                    label={`${placeLabel(unit.space)} ${unitLabel(unit.kind)}`} onDelete={() => setForeignWarUnits((old) => old.filter((_, i) => i !== index))}/>)}
                {foreignWarUnits.length > 0 && <VqButton small onClick={() => setForeignWarUnits([])}>{i18n.chain.vq.actionUi.clear}</VqButton>}
            </VqStack>
            {Object.entries(G.spaces).filter(([, state]) => state.siege === undefined && landCount(state.land[me]) > 0).map(([spaceId, state]) => <VqStack direction="row" spacing="sm" wrap key={spaceId} sx={{alignItems: "center", flexWrap: "wrap"}}>
                <VqText variant="caption" sx={{minWidth: 80}}>{placeLabel(spaceId)}</VqText>
                {(["regular", "merc", "cav"] as const).filter((kind) => (state.land[me]?.[kind] ?? 0) > 0).map((kind) => {
                    const picked = foreignWarUnits.filter((unit) => unit.space === spaceId && unit.kind === kind).length;
                    return <VqButton small key={kind} disabled={foreignWarUnits.length >= 8 || picked >= (state.land[me]?.[kind] ?? 0)}
                        onClick={() => setForeignWarUnits((old) => [...old, {space: spaceId, kind}])}>+ {unitLabel(kind)} ({(state.land[me]?.[kind] ?? 0) - picked})</VqButton>;
                })}
            </VqStack>)}
            <FormControl size="small" fullWidth sx={{mt: 0.5}}>
                <InputLabel id="vq-foreign-war-leader">{i18n.chain.vq.actionUi.leaderOptional}</InputLabel>
                <Select labelId="vq-foreign-war-leader" label={i18n.chain.vq.actionUi.leaderOptional} value={foreignWarLeader}
                        onChange={(e) => setForeignWarLeader(e.target.value)}>
                    <MenuItem value="">{i18n.chain.vq.actionUi.noLeader}</MenuItem>
                    {Object.values(G.leaders).filter((leader) => LEADER_BY_ID[leader.id]?.power === me && LEADER_BY_ID[leader.id]?.kind === "army" &&
                        Object.values(G.spaces).some((state) => state.leaders.includes(leader.id))).map((leader) =>
                        <MenuItem key={leader.id} value={leader.id}>{leaderLabel(leader.id)}</MenuItem>)}
                </Select>
            </FormControl>
            <VqButton variant="primary" small sx={{mt: 0.5}} disabled={(!myTurn && G.pendingForeignWar?.power !== me) || foreignWarUnits.length < 3 || foreignWarUnits.length > 8}
                    onClick={() => moves.commitForeignWarForce({units: foreignWarUnits, ...(foreignWarLeader ? {leaderId: foreignWarLeader} : {})})}>{i18n.chain.vq.actionUi.commitForce}</VqButton>
        </div>}
        {G.foreignWars[me]?.status === "active" && <div className="vq-card vq-card--pad">
            <VqText variant="subtitle">{i18n.chain.vq.actionUi.foreignWarActive} · {foreignWarEnemyName(G.foreignWars[me]?.enemy)}</VqText>
            <VqText variant="caption" muted>
                {i18n.chain.vq.actionUi.ourSide} {landCount(G.foreignWars[me]!.units)} {i18n.chain.vq.actionUi.men} · {i18n.chain.vq.actionUi.enemySide} {G.foreignWars[me]!.enemyUnits} {i18n.chain.vq.actionUi.men}
                {G.foreignWars[me]!.leaderId ? ` · ${i18n.chain.vq.actionUi.leader} ${leaderLabel(G.foreignWars[me]!.leaderId!)}` : ""}
            </VqText>
            <VqStack direction="row" spacing="sm" wrap sx={{flexWrap: "wrap", mt: 0.5}}>
                <VqButton variant="primary" small disabled={!myTurn || cp < 1 || landCount(G.foreignWars[me]!.units) === 0}
                        onClick={() => moves.fightForeignWar()}>{i18n.chain.vq.actionUi.fight}</VqButton>
                {(["regular", "merc", "cav"] as const).filter((kind) => kind !== "cav" || me === "ottoman").filter((kind) => kind !== "merc" || me !== "ottoman").map((kind) =>
                    <VqButton small key={kind} disabled={!myTurn || cp < (kind === "regular" ? 2 : 1) || landCount(G.foreignWars[me]!.units) >= 8}
                            onClick={() => moves.reinforceForeignWar({kind})}>{i18n.chain.vq.actionUi.reinforce} {unitLabel(kind)} ({kind === "regular" ? 2 : 1} CP)</VqButton>)}
            </VqStack>
        </div>}
        <hr className="vq-divider"/>
        <ActionExtras/>
    </VqStack>;
};
