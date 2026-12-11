import React from "react";
import {Client} from "boardgame.io/react";
import {Local} from "boardgame.io/multiplayer";
import {BoardProps} from "boardgame.io/react";
import {SJPlayer, SongJinnGame} from "../constant/general";
import {SongJinnGameDef} from "../game";
import {SongJinnBoard} from "./board";
import {SeatTab} from "./shell/StatusStrip";
import "../../styles/sj-tokens.css";
import "../../styles/sj-shell.css";

const SEATS: SeatTab[] = [
  {pid: String(SJPlayer.P1), label: "宋"},
  {pid: String(SJPlayer.P2), label: "金"},
];

interface SeatContextValue {
  activeSeat: string;
  setSeat: (pid: string) => void;
}

const SeatContext = React.createContext<SeatContextValue>({activeSeat: "0", setSeat: () => undefined});

const HotseatBoard = (props: BoardProps<SongJinnGame>) => {
  const {activeSeat, setSeat} = React.useContext(SeatContext);
  return (
    <SongJinnBoard
      {...props}
      hotseat
      visible={String(props.playerID) === activeSeat}
      seats={SEATS}
      activeSeat={activeSeat}
      onSeat={setSeat}
    />
  );
};

const SongJinnLocal = Client({
  numPlayers: 2,
  game: SongJinnGameDef,
  board: HotseatBoard,
  multiplayer: Local(),
  debug: false,
});

const SinglePlayer = () => {
  const [activeSeat, setActiveSeat] = React.useState<string>(String(SJPlayer.P1));

  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.target instanceof HTMLElement && event.target.closest("input, textarea, select, [contenteditable='true']")) return;
      if (event.key === "1") setActiveSeat(String(SJPlayer.P1));
      if (event.key === "2") setActiveSeat(String(SJPlayer.P2));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <SeatContext.Provider value={{activeSeat, setSeat: setActiveSeat}}>
      <div className="sj-local">
        <section hidden={activeSeat !== String(SJPlayer.P1)} aria-hidden={activeSeat !== String(SJPlayer.P1)}>
          <SongJinnLocal matchID="local" playerID={SJPlayer.P1} />
        </section>
        <section hidden={activeSeat !== String(SJPlayer.P2)} aria-hidden={activeSeat !== String(SJPlayer.P2)}>
          <SongJinnLocal matchID="local" playerID={SJPlayer.P2} />
        </section>
      </div>
    </SeatContext.Provider>
  );
};

export default SinglePlayer;
