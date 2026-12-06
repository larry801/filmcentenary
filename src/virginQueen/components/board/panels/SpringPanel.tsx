import {eventTargetOptions, eventTargetValue} from "../../../eventTargets";
import {POLISH_ELECTION_POWERS, polishElectionBidOptions, polishElectionBidValue, polishElectionTargetValue, type PolishElectionBidChoices, type PolishElectionPower} from "../../../polishElection";
import i18n from "../../../../constant/i18n";
import {HRE_RELIGIOUS_PREFERENCE_NAMES, hreReligiousPreferenceName, HreReligiousPreference, navalCount, spaceHomes} from "../../../constant/general";
import {cardById, cardName} from "../../../constant/cards";
import {SEA_CAPTAIN_LEADER_BY_CAPTAIN} from "../../../constant/leaders";
import {seaCaptainById, seaCaptainName} from "../../../scenario";
import {SPACES} from "../../../mapData";
import {capitalSpacesFor, homeCardChoiceRequired, hreReligiousPreferenceRequired, keepsBothHomeCards} from "../../../util";

import {leaderLabel, placeLabel, vqLocaleNow} from "../helpers";
import {useVQBoard} from "../BoardContext";
import {VqButton, VqText, VqStack} from "../../../ui";
import {FormControl, InputLabel, MenuItem, Select} from "../../../ui";

export const SpringPanel = () => {
    const {G, moves, vqLocale, from, seaCaptainChoice, setSeaCaptainChoice, seaCaptainPort, setSeaCaptainPort, me, myTurn, switchToTab, switchToSeat, ps, hand, hotseatWaitHint, stackPicker, space} = useVQBoard();
    if (me === undefined) return null;
    const springHomeCards = hand.filter((id) => cardById(id).kind === "home");
    const choiceRequired = homeCardChoiceRequired(G, me);
    const preferenceRequired = hreReligiousPreferenceRequired(G, me);
    const mayKeepBoth = keepsBothHomeCards(G, me);
    const navalPortChoices = (G.navalLeaderArrivals ?? []).filter((entry) => entry.power === me);
    const orangeChoice = G.orangeArrivalPending === true && me === "protestant";
    return <VqStack>
        {hotseatWaitHint() !== undefined && <VqText variant="body" muted>{hotseatWaitHint()}</VqText>}
        {navalPortChoices.length > 0 && <VqStack spacing="sm" sx={{p: 1, border: 1, borderColor: "warning.main", borderRadius: 1}}>
            <VqText variant="subtitle">{i18n.chain.vq.spring.navalReturn}</VqText>
            <VqText variant="caption" muted>
                {i18n.chain.vq.spring.navalReturnDesc}
            </VqText>
            {navalPortChoices.map((entry) => <VqStack spacing="sm" key={entry.leader}>
                <VqText variant="body">{leaderLabel(entry.leader)}</VqText>
                <VqStack direction="row" spacing="sm" wrap>
                    {entry.ports.map((port) => <VqButton small key={port} disabled={!myTurn}
                        onClick={() => moves.chooseNavalLeaderPort({leader: entry.leader, port})}>
                        {placeLabel(port)}
                    </VqButton>)}
                </VqStack>
            </VqStack>)}
        </VqStack>}
        {orangeChoice && <VqStack spacing="sm" sx={{p: 1, border: 1, borderColor: "warning.main", borderRadius: 1}}>
            <VqText variant="subtitle">{i18n.chain.vq.spring.orangeArrives}</VqText>
            <VqText variant="caption" muted>{i18n.chain.vq.spring.orangeArrivesDesc}</VqText>
            <VqStack direction="row" spacing="sm">
                <VqButton small disabled={!myTurn}
                    onClick={() => moves.chooseOrangePlacement({place: true})}>
                    {i18n.chain.vq.spring.orangePlace}
                </VqButton>
                <VqButton small disabled={!myTurn}
                    onClick={() => moves.chooseOrangePlacement({place: false})}>
                    {i18n.chain.vq.spring.orangeHold}
                </VqButton>
            </VqStack>
        </VqStack>}
        {preferenceRequired && <VqStack spacing="sm">
            <VqText variant="subtitle">{i18n.chain.vq.spring.secretPref}</VqText>
            <VqText variant="caption" muted>{i18n.chain.vq.spring.secretPrefDesc}</VqText>
            <VqStack direction="row" spacing="sm">
                {(Object.keys(HRE_RELIGIOUS_PREFERENCE_NAMES) as HreReligiousPreference[]).map((preference) =>
                    <VqButton small key={preference} disabled={!myTurn}
                            onClick={() => moves.chooseHreReligiousPreference({preference})}>
                        {hreReligiousPreferenceName(preference, vqLocale)}
                    </VqButton>)}
            </VqStack>
        </VqStack>}
        <VqText variant="body">
            {choiceRequired ? i18n.chain.vq.springUi.deployHintChoice : i18n.chain.vq.springUi.deployHint}
        </VqText>
        {G.springDone.includes(me) && <VqText variant="caption" ok role="status">
            {i18n.chain.vq.spring.deployed}
        </VqText>}
        {mayKeepBoth && <VqText variant="caption" ok>
            {i18n.chain.vq.spring.suleiman}
        </VqText>}
        {choiceRequired && <VqStack spacing="sm">
            <VqText variant="subtitle">{i18n.chain.vq.spring.chooseHomeCard}</VqText>
            <VqText variant="caption" muted>
                {i18n.chain.vq.spring.chooseHomeCardDesc}
            </VqText>
            <VqStack direction="row" spacing="sm" wrap>
                {springHomeCards.map((id) => <VqButton small key={id}
                                                   disabled={!myTurn}
                                                   onClick={() => moves.chooseHomeCard({cardId: id})}>
                    {i18n.chain.vq.spring.keep} {cardName(id, vqLocale)}
                </VqButton>)}
            </VqStack>
        </VqStack>}
        {ps !== undefined && (ps.homeCardSetAside?.length ?? 0) > 0 && <VqText variant="caption" muted>
            {i18n.chain.vq.spring.faceDown}: {(ps.homeCardSetAside ?? []).map((id) => cardName(id, vqLocale)).join(", ")}
        </VqText>}
        {me === "england" && <VqStack spacing="sm">
            <VqText variant="subtitle">{i18n.chain.vq.spring.seaCaptain}</VqText>
            <VqText variant="caption" muted>
                {i18n.chain.vq.spring.seaCaptainDesc}
            </VqText>
            <FormControl size="small" fullWidth>
                <InputLabel id="vq-sea-captain">{i18n.chain.vq.springUi.seaCaptain}</InputLabel>
                <Select labelId="vq-sea-captain" label={i18n.chain.vq.springUi.seaCaptain} value={seaCaptainChoice}
                        onChange={(e) => setSeaCaptainChoice(e.target.value)}>
                    {G.powers.england.seaCaptains.filter((id) => SEA_CAPTAIN_LEADER_BY_CAPTAIN[id] &&
                        (seaCaptainById(id)?.turn ?? 99) <= G.year &&
                        G.leaders[SEA_CAPTAIN_LEADER_BY_CAPTAIN[id]] === undefined)
                        .map((id) => <MenuItem key={id} value={id}>{seaCaptainName(seaCaptainById(id), vqLocaleNow()) || id}</MenuItem>)}
                </Select>
            </FormControl>
            <FormControl size="small" fullWidth>
                <InputLabel id="vq-sea-captain-port">{i18n.chain.vq.spring.port}</InputLabel>
                <Select labelId="vq-sea-captain-port" label={i18n.chain.vq.spring.port} value={seaCaptainPort}
                        onChange={(e) => setSeaCaptainPort(e.target.value)}>
                    {SPACES.filter((space) => space.control === "england" && spaceHomes(space).includes("england") &&
                        (space.ports?.length ?? 0) > 0 && navalCount(G.spaces[space.id].naval.england) > 0)
                        .map((space) => <MenuItem key={space.id} value={space.id}>{placeLabel(space.id)}</MenuItem>)}
                </Select>
            </FormControl>
            <VqButton small disabled={!myTurn || seaCaptainChoice === "" || seaCaptainPort === ""}
                onClick={() => moves.placeSeaCaptainLeader({captain: seaCaptainChoice, port: seaCaptainPort})}>
                {i18n.chain.vq.spring.placeCaptain}
            </VqButton>
        </VqStack>}
        {me === "spain" && <VqStack spacing="sm">
            <VqText variant="subtitle">{i18n.chain.vq.spring.treasureFleet}</VqText>
            <VqText variant="caption" muted>{i18n.chain.vq.spring.treasureFleetDesc}</VqText>
            <VqStack direction="row" spacing="sm">
                {[0, 1, 2].map((count) => <VqButton small key={count}
                    disabled={!myTurn || (G.treasureFleetEscorts ?? 0) === count}
                    onClick={() => moves.setTreasureFleetEscorts({count})}>{i18n.chain.vq.spring.escort} {count}</VqButton>)}
            </VqStack>
        </VqStack>}
        <VqText variant="caption" muted>
            {i18n.chain.vq.spring.capital}: {(me !== undefined ? capitalSpacesFor(G, me) : []).map((id) => placeLabel(id)).join(" / ")} {from !== null ? `· ${i18n.chain.vq.spring.origin} ${placeLabel(from)}` : ""}
        </VqText>
        {from !== null && <VqStack spacing="sm">
            <VqText variant="caption">{i18n.chain.vq.board.moveHint}</VqText>
            {stackPicker(true)}
        </VqStack>}
        {!myTurn && switchToSeat(G.activePower) !== undefined
            ? <VqButton variant="primary" small onClick={switchToSeat(G.activePower)}>
                {switchToTab(G.activePower)}
            </VqButton>
            : <VqButton small disabled={!myTurn || choiceRequired || preferenceRequired || navalPortChoices.length > 0 || orangeChoice} onClick={() => moves.endPhaseTurn()}>
                {i18n.chain.vq.spring.endSpring}
            </VqButton>}
    </VqStack>;
};
