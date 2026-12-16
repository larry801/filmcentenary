import React from "react";
import {landCount} from "../../../constant/general";
import {LEADER_BY_ID, leaderIsArmy} from "../../../constant/leaders";
import {spanishRoadDestinations} from "../../../spanishRoad";
import {formationCapacity} from "../../../util";
import {useVQBoard} from "../BoardContext";
import {leaderLabel, placeLabel, unitLabel} from "../helpers";
import {VqButton, VqStack, VqText} from "../../../ui";
import {FormControl, InputLabel, MenuItem, Select} from "../../../ui";

type Units = {regular: number; merc: number; cav: number};

/** Start the choice with as many units as the selected leaders can command. */
const defaultUnits = (source: Units, capacity: number): Units => {
    const result: Units = {regular: 0, merc: 0, cav: 0};
    let left = capacity;
    for (const kind of ["regular", "merc", "cav"] as const) {
        result[kind] = Math.min(left, source[kind]);
        left -= result[kind];
    }
    return result;
};

/**
 * #3 Spanish Road: after the event adds its Milan regular and prepares the
 * special deployment, Spain chooses the destination, the army leaders and the
 * units of the formation.  The panel is only shown in the impulse that played
 * the event (the state expires with the action turn).
 */
export const SpanishRoadPanel = () => {
    const {G, moves, vqLocale, myTurn} = useVQBoard();
    const [selectedUnits, setSelectedUnits] = React.useState<Units | null>(null);
    const [selectedLeaders, setSelectedLeaders] = React.useState<string[] | null>(null);
    const [selectedDestination, setSelectedDestination] = React.useState<string | null>(null);
    if (G.spanishRoadAvailable !== true || G.spanishRoadImpulse !== G.impulse) return null;
    const source = G.spaces.milan.land.spain;
    if (source === undefined) return null;
    const availableLeaders = G.spaces.milan.leaders
        .filter((id) => LEADER_BY_ID[id]?.power === "spain" && leaderIsArmy(id))
        .sort((a, b) => (LEADER_BY_ID[b].command ?? 0) - (LEADER_BY_ID[a].command ?? 0) ||
            (LEADER_BY_ID[b].battle ?? 0) - (LEADER_BY_ID[a].battle ?? 0));
    const leaders = (selectedLeaders ?? availableLeaders.slice(0, 2))
        .filter((id) => availableLeaders.includes(id));
    const capacity = formationCapacity(leaders);
    const totals: Units = {regular: source.regular, merc: source.merc, cav: source.cav};
    const raw = selectedUnits ?? defaultUnits(totals, capacity);
    const units: Units = {
        regular: Math.max(0, Math.min(totals.regular, Math.floor(raw.regular))),
        merc: Math.max(0, Math.min(totals.merc, Math.floor(raw.merc))),
        cav: Math.max(0, Math.min(totals.cav, Math.floor(raw.cav))),
    };
    const total = landCount(units);
    const destinations = spanishRoadDestinations(G);
    const destination = selectedDestination !== null && destinations.includes(selectedDestination)
        ? selectedDestination : destinations[0] ?? "";
    const en = vqLocale === "en";
    const adjust = (kind: keyof Units, delta: number): void => {
        setSelectedUnits({...units, [kind]: Math.max(0, Math.min(totals[kind], units[kind] + delta))});
    };
    const toggleLeader = (id: string): void => {
        setSelectedLeaders(leaders.includes(id) ? leaders.filter((leader) => leader !== id) : [...leaders, id]);
    };
    return <div className="vq-card vq-card--pad">
        <VqText variant="subtitle">
            {en ? "Spanish Road: deployment from Milan" : "西班牙之路：从米兰发兵"}
        </VqText>
        <VqText variant="caption" muted>
            {en ? `Choose the destination, army leaders and units (at most ${capacity}).`
                : `选择目的地、陆军将领与部队（至多 ${capacity} 支）。`}
        </VqText>
        {availableLeaders.length > 0 && <VqStack direction="row" spacing="sm" wrap sx={{mt: 0.5, flexWrap: "wrap"}}>
            {availableLeaders.map((id) => <VqButton key={id} small
                variant={leaders.includes(id) ? "primary" : "text"}
                disabled={!myTurn} onClick={() => toggleLeader(id)}>{leaderLabel(id)}</VqButton>)}
        </VqStack>}
        {(["regular", "merc", "cav"] as const).map((kind) =>
            <VqStack key={kind} direction="row" spacing="sm" sx={{alignItems: "center"}}>
                <VqText variant="caption" sx={{minWidth: 72}}>{unitLabel(kind)}</VqText>
                <VqButton small disabled={!myTurn || units[kind] <= 0}
                    onClick={() => adjust(kind, -1)}>−</VqButton>
                <VqText variant="caption">{units[kind]} / {totals[kind]}</VqText>
                <VqButton small disabled={!myTurn || units[kind] >= totals[kind] || total >= capacity}
                    onClick={() => adjust(kind, 1)}>+</VqButton>
            </VqStack>)}
        <FormControl size="small" fullWidth sx={{mt: 0.5}}>
            <InputLabel id="vq-spanish-road-destination">
                {en ? "Destination" : "目的地"}
            </InputLabel>
            <Select labelId="vq-spanish-road-destination"
                label={en ? "Destination" : "目的地"}
                value={destination} disabled={destinations.length === 0}
                onChange={(event) => setSelectedDestination(event.target.value as string)}>
                {destinations.map((id) => <MenuItem key={id} value={id}>{placeLabel(id)}</MenuItem>)}
            </Select>
        </FormControl>
        <VqButton variant="primary" small sx={{mt: 0.5}}
            disabled={!myTurn || total < 1 || total > capacity || destination === ""}
            onClick={() => {
                moves.spanishRoadMove({to: destination, units, leaders});
                setSelectedUnits(null);
                setSelectedLeaders(null);
                setSelectedDestination(null);
            }}>{en ? "March from Milan" : "从米兰发兵"}</VqButton>
    </div>;
};
