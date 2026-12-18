import {SeatUiContext} from "./seatUiContext";
/**
 * The dedicated solo match page: one visible board (the player's power), five
 * headless bot clients (`SoloBotSeat`), no seat strip or seat switching. "New
 * game" confirms, then returns to the solo setup page. The match id is unique
 * per page session, so a visit always deals a fresh match, never resumes one.
 */
import React from "react";
import {Navigate, useNavigate} from "react-router-dom";
import {Client} from "boardgame.io/react";
import {Local} from "boardgame.io/multiplayer";
import {IESurface} from "./theme";
import {ieT} from "./i18n";
import i18n from "../../constant/i18n";
import {ImperialElegyGameDef} from "../game";
import {ImperialElegyBoard} from "./board";
import {POWERS, Power} from "../types";
import {ScenarioId} from "../constant/scenarios";
import {BotDifficulty, BotProfile} from "../configuration";
import {setupImperialElegy} from "../engine/setup";
import {withUndo} from "../engine/undo";
import {Modal} from "./Modal";
import {SoloBotSeat, SoloStuckContext} from "./soloBots";
import {
  botDifficultyLabel,
  botProfileLabel,
  loadBotDifficulty,
  loadBotProfile,
  loadNoGw,
  loadScenario,
  loadSoloPower,
  scenarioSummary,
  soloBotSeats,
  soloSetupData,
} from "./localSetup";
import {auFormedForScenario, seatPowerName} from "./seatNames";

/** The player's board: no hotseat seat switching, no Rule 34 hand-over. */
const SoloPlayerBoard = (props: React.ComponentProps<typeof ImperialElegyBoard>) =>
  <ImperialElegyBoard {...props} allowSeatHandover={false}/>;

/**
 * One game definition per (scenario, No-GW) pair, cached by its setup:
 * boardgame.io's `Local()` master is keyed by the definition object, and the
 * player and five bot clients must share one master or each gets its own match.
 */
const soloGames = new Map<string, typeof ImperialElegyGameDef>();
const soloGameFor = (
  power: Power,
  scenario: ScenarioId,
  noGw: boolean,
  botDifficulty: BotDifficulty,
  bots: readonly Power[],
  botProfile: BotProfile,
): typeof ImperialElegyGameDef => {
  const key = `${power}:${scenario}:${noGw ? "noGw" : "normal"}:${botDifficulty}:${botProfile}`;
  const cached = soloGames.get(key);
  if (cached !== undefined) return cached;
  const game = withUndo({
    ...ImperialElegyGameDef,
    setup: (ctx: Parameters<typeof setupImperialElegy>[0]) =>
      // Rule 34: the engine must know which seats are bots, or 34.1's NG counts
      // and 34.4.5's free bot redeployment never apply; 34.1 shares the one
      // difficulty level across every bot seat.
      setupImperialElegy(ctx, soloSetupData(power, scenario, noGw, botDifficulty, botProfile)),
  });
  soloGames.set(key, game);
  return game;
};

interface SoloClients {
  Player: ReturnType<typeof Client>;
  Bot: ReturnType<typeof Client>;
}

/** The player client and the headless bot client, both on the same master. */
const soloClients = new Map<string, SoloClients>();
const soloClientFor = (
  power: Power,
  scenario: ScenarioId,
  noGw: boolean,
  botDifficulty: BotDifficulty,
  bots: readonly Power[],
  botProfile: BotProfile,
): SoloClients => {
  const key = `${power}:${scenario}:${noGw ? "noGw" : "normal"}:${botDifficulty}:${botProfile}`;
  const cached = soloClients.get(key);
  if (cached !== undefined) return cached;
  const game = soloGameFor(power, scenario, noGw, botDifficulty, bots, botProfile);
  const created: SoloClients = {
    Player: Client({
      numPlayers: POWERS.length,
      game,
      board: SoloPlayerBoard,
      multiplayer: Local(),
      debug: false,
    }),
    Bot: Client({
      numPlayers: POWERS.length,
      game,
      board: SoloBotSeat as React.ComponentType<any>,
      multiplayer: Local(),
      debug: false,
    }),
  };
  soloClients.set(key, created);
  return created;
};

const LocalImperialElegySoloMatch = () => {
  i18n.use();
  const t = ieT();
  const locale = i18n.getLocaleName() === "en" ? "en" : "zh_CN";
  const navigate = useNavigate();
  // Language switches must re-render: the i18n object is mutable state that
  // React cannot observe.
  const [, setLocaleTick] = React.useState(0);
  React.useEffect(() => i18n.listen(() => setLocaleTick((n) => n + 1)), []);

  // Read once: the setup page wrote these together, and a match must not change
  // its power or scenario halfway through.
  const [power] = React.useState<Power | null>(loadSoloPower);
  const [scenario] = React.useState<ScenarioId>(loadScenario);
  const [noGw] = React.useState<boolean>(loadNoGw);
  const [botDifficulty] = React.useState<BotDifficulty>(loadBotDifficulty);
  const [botProfile] = React.useState<BotProfile>(loadBotProfile);
  const [session] = React.useState<number>(() => Date.now());
  const [confirmNewGame, setConfirmNewGame] = React.useState(false);
  // Set when a bot's escape move was refused too: the match cannot advance on
  // its own. Shown as a visible hint, cleared when the page deals a new match.
  const [stuck, setStuck] = React.useState<{power: Power; reason: string; move: string} | null>(null);
  const onBotStuck = React.useCallback((detail: {power: Power; reason: string; move: string}) => {
    setStuck((current) => current ?? detail);
  }, []);

  if (power === null) {
    // A direct visit (or a cleared storage) has no solo setup to play.
    return <Navigate replace to="/localIE/solo"/>;
  }

  const bots = soloBotSeats(power);
  const index = POWERS.indexOf(power);
  const matchID = `ie_solo_${power}_${session}`;
  const {Player, Bot} = soloClientFor(power, scenario, noGw, botDifficulty, [...bots], botProfile);
  const summary = scenarioSummary(scenario, noGw, locale, t);

  // "New game" returns to the solo setup page (power and scenario chosen again);
  // it writes a new setup and session id, so the abandoned match cannot resume.
  const startNewGame = () => {
    setConfirmNewGame(false);
    navigate("/localIE/solo");
  };

  const shellMenu = (
      <div className="ie-solo-match-menu">
        <h1 className="ie-local-title">{t.soloTitle}</h1>
        <span className="ie-muted ie-solo-match-power" data-testid="ie-solo-match-power">
          {`${t.soloYouPlay} ${seatPowerName(t, power, locale, auFormedForScenario(scenario))}`}
        </span>
        <span className="ie-muted ie-solo-match-scenario" data-testid="ie-solo-match-scenario">
          {summary}
        </span>
        <span className="ie-muted ie-solo-match-difficulty" data-testid="ie-solo-match-difficulty">
          {t.botDifficultyLabel}: {botDifficultyLabel(botDifficulty, locale)}
          {` · ${t.botProfileLabel}: ${botProfileLabel(botProfile, locale)}`}
        </span>
        <button
          type="button"
          className="ie-btn secondary ie-btn-xs"
          data-testid="ie-solo-new-game"
          onClick={() => setConfirmNewGame(true)}
        >
          {t.newGame}
        </button>
      </div>
  );

  return (
    <IESurface className="ie-local ie-solo-match">
      <div className="ie-local-boards ie-solo-boards">
        <section className="ie-seat" data-active="true" data-match-id={matchID} data-testid={`ie-seat-${power}`}>
          <SeatUiContext.Provider value={{currentSeat: power, shellMenu}}>
            <Player key={matchID} matchID={matchID} playerID={String(index)} debug={false}/>
          </SeatUiContext.Provider>
        </section>
      </div>
      {stuck !== null && (
        <p className="ie-solo-stuck" role="alert" data-testid="ie-solo-stuck">
          {`${t.soloStuck} ${seatPowerName(t, stuck.power, locale, auFormedForScenario(scenario))}. ${t.soloStuckHint}`}
        </p>
      )}
      {/* One headless client per bot seat: the board renders nothing, the
          client gives the bot its own credentials and moves. */}
      <SoloStuckContext.Provider value={onBotStuck}>
        <div className="ie-solo-bot-drivers" hidden aria-hidden="true">
          {[...bots].map((bot) => (
            <Bot
              key={`${matchID}-${bot}`}
              matchID={matchID}
              playerID={String(POWERS.indexOf(bot))}
              debug={false}
            />
          ))}
        </div>
      </SoloStuckContext.Provider>
      <Modal
        open={confirmNewGame}
        dismissible
        locale={locale}
        title={t.soloNewGameTitle}
        onClose={() => setConfirmNewGame(false)}
        testId="ie-solo-new-game-dialog"
        backdropTestId="ie-solo-new-game-backdrop"
        closeTestId="ie-solo-new-game-close"
      >
        <p className="ie-muted" data-testid="ie-solo-new-game-body">{t.soloNewGameBody}</p>
        <div className="ie-dialog-actions">
          <button
            type="button"
            className="ie-btn secondary"
            data-testid="ie-solo-new-game-cancel"
            onClick={() => setConfirmNewGame(false)}
          >
            {t.newGameCancel}
          </button>
          <button
            type="button"
            className="ie-btn primary"
            data-testid="ie-solo-new-game-confirm"
            onClick={startNewGame}
          >
            {t.soloNewGameConfirm}
          </button>
        </div>
      </Modal>
    </IESurface>
  );
};

export default LocalImperialElegySoloMatch;
