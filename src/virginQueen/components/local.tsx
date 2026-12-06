import React from "react";
import i18n from "../../constant/i18n";
import {Client} from "boardgame.io/react";
import {Local} from "boardgame.io/multiplayer";
import {SCENARIO_OPTIONS, scenarioOptionLabel, seatLabels} from "../configuration";
import {VirginQueenGameDef} from "../game";
import {VirginQueenBoard} from "./board";
import {setupGame} from "../util";
import {ScenarioID} from "../constant/general";
import {VQSurface} from "./theme";
import {VqButton, VqText} from "../ui";
import {FormControl, InputLabel, MenuItem, Select} from "../ui";

/** Lets a seat's board activate another seat's panel from its waiting hint. */
const SeatSwitchContext = React.createContext<((seat: number) => void) | undefined>(undefined);

/** Local boards know that every seat is mounted, so pending choices can say
 * which tab the device user should open next. */
const HotseatBoard = (props: React.ComponentProps<typeof VirginQueenBoard>) => {
    const onSwitchSeat = React.useContext(SeatSwitchContext);
    return <VirginQueenBoard {...props} hotseat onSwitchSeat={onSwitchSeat}/>;
};

/**
 * Board clients are created once so switching seats or locales never remounts
 * a game.  Labels and seat names are resolved per render from these defs.
 */
const configurationDefs = SCENARIO_OPTIONS.flatMap((scenario) => scenario.players.map((numPlayers) => ({
    id: `${scenario.id}-${numPlayers}`,
    scenarioId: scenario.id,
    numPlayers,
    BoardClient: Client({
        numPlayers,
        game: {...VirginQueenGameDef, setup: (ctx) => setupGame(ctx, {scenario: scenario.id})},
        board: HotseatBoard,
        multiplayer: Local(),
        debug: false,
    }),
})));

const MATCH_ID = "local_virgin_queen";

const LocalVirginQueen = ({initialScenario = "campaign"}: {initialScenario?: ScenarioID}) => {
    i18n.use();
    const e = i18n.chain.vq.local;
    const [tab, setTab] = React.useState(0);
    const toolbarRef = React.useRef<HTMLDivElement>(null);
    // The toolbar wraps to two or three rows on narrow screens; measuring it is
    // more reliable than the fixed 112px/152px heights in the stylesheet.
    React.useEffect(() => {
        const node = toolbarRef.current;
        const root = node?.parentElement ?? null;
        if (node === null || root === null || typeof ResizeObserver === "undefined") return undefined;
        const apply = (): void => {
            const height = Math.ceil(node.getBoundingClientRect().height);
            if (height > 0) root.style.setProperty("--vq-shell-height", `${height}px`);
        };
        const observer = new ResizeObserver(apply);
        observer.observe(node);
        apply();
        return () => observer.disconnect();
    }, []);
    const vqLocale = (i18n.getLocaleName() === "en" ? "en" : "zh_CN") as "en" | "zh_CN";
    const configurations = React.useMemo(() => configurationDefs.map((entry) => ({
        ...entry,
        label: `${scenarioOptionLabel(entry.scenarioId, vqLocale)} · ${entry.numPlayers} ${e.players}`,
        seats: seatLabels(entry.scenarioId, entry.numPlayers, vqLocale),
    })), [vqLocale, e.players]);
    const initialConfigurationID = `${initialScenario}-${initialScenario === "tutorial" ? 2 : 6}`;
    const [configurationID, setConfigurationID] = React.useState(initialConfigurationID);
    React.useEffect(() => {
        setConfigurationID(initialConfigurationID);
        setTab(0);
    }, [initialConfigurationID]);
    const configuration = configurations.find((entry) => entry.id === configurationID)!;
    const BoardClient = configuration.BoardClient;
    const seatCount = configuration.seats.length;
    const tabRefs = React.useRef<(HTMLElement | null)[]>([]);
    React.useEffect(() => {
        const switchSeat = (event: KeyboardEvent) => {
            if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.repeat) return;
            if (event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.closest(
                "input, textarea, select, [contenteditable]:not([contenteditable='false']), [role='combobox'], [role='listbox'], [role='menu'], [role='dialog']",
            ))) return;
            let nextTab: number;
            if (/^[1-6]$/.test(event.key)) nextTab = Number(event.key) - 1;
            else if (event.key === "[") nextTab = (tab + seatCount - 1) % seatCount;
            else if (event.key === "]") nextTab = (tab + 1) % seatCount;
            else return;
            if (nextTab >= seatCount) return;
            event.preventDefault();
            setTab(nextTab);
            tabRefs.current[nextTab]?.focus();
        };
        window.addEventListener("keydown", switchSeat);
        return () => window.removeEventListener("keydown", switchSeat);
    }, [tab, seatCount]);
    return <VQSurface className="vq-local">
        <div className="vq-local-toolbar" ref={toolbarRef}>
            <FormControl className="vq-scenario-select">
                <InputLabel id="local-vq-scenario">{e.hotseatScenario}</InputLabel>
                <Select labelId="local-vq-scenario" label={e.hotseatScenario} value={configurationID}
                        onChange={(ev) => {setConfigurationID(ev.target.value); setTab(0);}}>
                    {configurations.map((entry) => <MenuItem key={entry.id} value={entry.id}>{entry.label}</MenuItem>)}
                </Select>
            </FormControl>
            <div className="vq-seat-tabs" role="tablist" aria-label={e.seatPanel}>
                {configuration.seats.map((label, index) => <button key={index} type="button" role="tab"
                    className="vq-tab" aria-selected={tab === index} tabIndex={tab === index ? 0 : -1}
                    aria-keyshortcuts={String(index + 1)} title={`${e.shortcut}: ${index + 1}`}
                    onClick={() => setTab(index)}
                    ref={(element) => {tabRefs.current[index] = element;}}>{`P${index + 1} ${label}`}</button>)}
            </div>
            <details className="vq-local-help"><summary>{e.hotseatHelp}</summary><div>
                <VqText variant="subtitle">{e.vqHotseat}</VqText>
                {configurationID === "tutorial-2" && <VqText variant="body" sx={{my: 1}}>
                    {e.tutorial2p}
                </VqText>}
                <VqText variant="body">{e.shortcuts} 1–{seatCount} {e.switchSeat}; [ {e.prev}, ] {e.next} ({e.cycle}). {e.noTrigger}</VqText>
                {configurationID !== "tutorial-2" && <VqButton sx={{mt: 1}}
                    onClick={() => {setConfigurationID("tutorial-2"); setTab(0);}}>{e.enterTutorial}</VqButton>}
            </div></details>
        </div>
        {configuration.seats.map((label, index) => <div key={`${configuration.id}-${index}`}
            style={{display: tab === index ? "block" : "none"}}>
            <SeatSwitchContext.Provider value={setTab}>
                <BoardClient matchID={`${MATCH_ID}-${configuration.id}`} playerID={String(index)} debug={false}/>
            </SeatSwitchContext.Provider>
        </div>)}
    </VQSurface>;
};

export default LocalVirginQueen;
