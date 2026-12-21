import React from "react";
import {Client} from "boardgame.io/react";
import {Local} from "boardgame.io/multiplayer";
import {ImperialElegyGameDef} from "../game";
import {ImperialElegyBoard} from "./board";
import {IESurface} from "./theme";
import {ieT} from "./i18n";
import i18n from "../../constant/i18n";
import {ImperialElegyState, POWERS, Power} from "../types";
import {BotSeatsContext} from "./botContext";
import {deriveSeatStatuses} from "./SeatStrip";
import {SeatUiContext} from "./seatUiContext";
import {BotDifficulty, BotProfile, IE_NO_GW_LABEL, IE_SCENARIOS} from "../configuration";
import {ScenarioId} from "../constant/scenarios";
import {setupImperialElegy} from "../engine/setup";
import {withUndo} from "../engine/undo";
import {Modal} from "./Modal";
import {
  botDifficultyLabel,
  botProfileLabel,
  readLocalSetup,
  saveBotSeats,
  saveMatchSetup,
  scenarioAllowsNoGw,
  scenarioSummary,
} from "./localSetup";
import {auFormedForScenario, seatPowerName} from "./seatNames";

const HotseatBoard = (props: React.ComponentProps<typeof ImperialElegyBoard>) =>
  <ImperialElegyBoard {...props} hotseat/>;

/**
 * The hotseat game definition for one scenario.  `Local()` creates the match on
 * demand with `setupData: undefined`, so the scenario must ride in a game definition
 * whose `setup` already carries it, keeping `setupImperialElegy` the single setup
 * path for both entrances.
 */
const hotseatGame = (
  scenario: ScenarioId,
  noGw: boolean,
  botDifficulty: BotDifficulty,
  bots: Power[],
  botProfile: BotProfile,
) => withUndo({
  ...ImperialElegyGameDef,
  setup: (ctx: Parameters<typeof setupImperialElegy>[0]) =>
    setupImperialElegy(ctx, {scenario, ...(noGw ? {noGw: true} : {}), botDifficulty, botProfile, bots}),
});

/**
 * The unconfigured client, used only as the `typeof` for the cache below.  Every seat
 * must keep the same component identity across re-renders: a new client would remount
 * the board and restart a bot's 500 ms auto-submit timer, so `boardClientFor` caches
 * one component per configuration.
 */
const BoardClient = Client({
  numPlayers: 6,
  game: ImperialElegyGameDef,
  board: HotseatBoard,
  multiplayer: Local(),
  debug: false,
});

/** Cache one client per (scenario, No-GW) pair so React keeps the same component. */
const clients = new Map<string, typeof BoardClient>();
const boardClientFor = (
  scenario: ScenarioId,
  noGw: boolean,
  botDifficulty: BotDifficulty,
  bots: Power[],
  botProfile: BotProfile,
): typeof BoardClient => {
  const key = `${scenario}:${noGw ? "noGw" : "normal"}:${botDifficulty}:${botProfile}:${bots.join(",")}`;
  const cached = clients.get(key);
  if (cached !== undefined) return cached;
  const created = Client({
    numPlayers: 6,
    game: hotseatGame(scenario, noGw, botDifficulty, bots, botProfile),
    board: HotseatBoard,
    multiplayer: Local(),
    debug: false,
  });
  clients.set(key, created);
  return created;
};

const MATCH_ID = "local_imperial_elegy";

const stateKey = (G: ImperialElegyState | null): string => {
  if (G === null) return "";
  // `logCount` (the full length), not `log.length` (the view's tail): a hotseat board
  // sits inside the local `playerView`, so the tail stops growing once the log
  // passes it and only `logCount` keeps changing on every new entry.
  return [G.turn, G.phase, G.activePower, G.logCount ?? G.log.length, G.pending?.id ?? "-", G.pending?.power ?? "-"]
    .join("|");
};

const LocalImperialElegy = () => {
  i18n.use();
  const t = ieT();
  const locale = i18n.getLocaleName() === "en" ? "en" : "zh_CN";
  // One read of the saved setup: a `?fresh=<stamp>` link and the seat setup both land
  // here, and the initial state must describe one coherent configuration.
  const [initial] = React.useState(() => readLocalSetup(window.location.search));
  const [tab, setTab] = React.useState(initial.tabIndex);
  const seatCount = POWERS.length;
  // The bot seats of the *running* match; the setup screen edits a pending copy, so
  // backing out cannot hand a live seat to a bot without `G.bots`.
  const [botSeats, setBotSeats] = React.useState<Set<Power>>(initial.botSeats);
  const [openingBots, setOpeningBots] = React.useState(() => [...initial.botSeats]);
  const [setupBotSeats, setSetupBotSeats] = React.useState<Set<Power>>(initial.botSeats);
  // Plain `/localIE` is live immediately; only `?solo=1` opens the seat-setup screen.
  const [showSetup, setShowSetup] = React.useState(initial.showSetup);
  // Whether a match has been dealt: the setup screen is reachable mid-match via "New
  // game", and leaving it must return to the running game.
  const [matchStarted, setMatchStarted] = React.useState(!initial.showSetup);
  // "New game" is confirmed first, so a stray click cannot hide the running board.
  const [confirmNewGame, setConfirmNewGame] = React.useState(false);
  // The scenario and Scenario 4's "No GW" modifier are setup data, so changing either
  // deals a new match (the nonce below).
  const [scenario, setScenario] = React.useState<ScenarioId>(initial.scenario);
  const [noGw, setNoGw] = React.useState<boolean>(initial.noGw);
  // 34.1: the difficulty saved by the solo page (hotseat defaults to normal); it
  // travels in the game definition like the scenario.
  const [botDifficulty] = React.useState<BotDifficulty>(initial.botDifficulty);
  // The bot policy travels in the game definition too, like the scenario.
  const [botProfile] = React.useState<BotProfile>(initial.botProfile);
  const [setupScenario, setSetupScenario] = React.useState<ScenarioId>(initial.scenario);
  const [setupNoGw, setSetupNoGw] = React.useState<boolean>(initial.noGw);
  // Bumping the match id discards the running match; an explicit `?fresh=<stamp>`
  // link carries its own stamp and deals on mount.
  const [matchNonce, setMatchNonce] = React.useState(initial.fresh);
  // Language switches must re-render: the i18n object is mutable state React cannot observe.
  const [, setLocaleTick] = React.useState(0);
  React.useEffect(() => i18n.listen(() => setLocaleTick((n) => n + 1)), []);

  // The seat strip lives above the six boards, so one board reports the shared public
  // view here.  Only seat-relevant fields drive it; the snapshot never feeds back.
  const [snapshot, setSnapshot] = React.useState<ImperialElegyState | null>(null);
  const snapshotKey = React.useRef("");
  const onGameState = React.useCallback((G: ImperialElegyState) => {
    const key = stateKey(G);
    if (key === snapshotKey.current) return;
    snapshotKey.current = key;
    setSnapshot(G);
  }, []);

  const currentSeat = POWERS[tab];
  const switchSeat = React.useCallback((power: Power) => {
    const index = POWERS.indexOf(power);
    if (index < 0) return;
    setTab(index);
    window.setTimeout(() => {
      // The seat strip lives in the ☰ menu now. A chosen seat closes the menu,
      // which would drop focus to the body; the menu button takes it back. A
      // 1–6 / [ ] switch from the board leaves focus where the reader had it.
      const strip = document.querySelector<HTMLElement>('[data-testid="ie-seat-strip"]');
      if (strip !== null && strip.getClientRects().length > 0) {
        document.querySelector<HTMLElement>(`[data-testid="ie-seat-status-${power}"]`)?.focus();
        return;
      }
      const menu = document.querySelector<HTMLElement>('[data-testid="ie-menu-toggle"]');
      // Only reclaim it if the reader was inside the menu a moment ago; a key
      // switch from elsewhere must not pull focus to the strip button.
      if (menu !== null && document.activeElement === document.body) menu.focus();
    }, 0);
  }, []);

  React.useEffect(() => {
    const switchByKey = (event: KeyboardEvent) => {
      // The setup screen is not a seat: number keys belong to the form, and switching
      // seats behind it would surprise the reader who comes back.
      if (showSetup) return;
      if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.repeat) return;
      if (event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.closest(
        "input, textarea, select, [contenteditable]:not([contenteditable='false']), [role='combobox'], [role='listbox'], [role='menu'], [role='dialog']",
      ))) return;
      let next: number;
      if (/^[1-6]$/.test(event.key)) next = Number(event.key) - 1;
      else if (event.key === "[") next = (tab + seatCount - 1) % seatCount;
      else if (event.key === "]") next = (tab + 1) % seatCount;
      else return;
      event.preventDefault();
      switchSeat(POWERS[next]);
    };
    window.addEventListener("keydown", switchByKey);
    return () => window.removeEventListener("keydown", switchByKey);
  }, [tab, seatCount, switchSeat, showSetup]);

  const toggleBot = (power: Power) => {
    // Pending choice of the setup screen only: written to storage by Start match,
    // never by a checkbox, so Cancel/Back leaves it untouched.
    setSetupBotSeats((prev) => {
      const next = new Set(prev);
      if (next.has(power)) next.delete(power); else next.add(power);
      return next;
    });
  };

  // Rule 34 handover while the match runs.  The board sends `setSeatBot`, which every
  // client and the server driver read; this mirrors the same value into the saved seat
  // setup so a reload remembers it.
  const setSeatBot = React.useCallback((power: Power, bot: boolean) => {
    setBotSeats((prev) => {
      if (prev.has(power) === bot) return prev;
      const next = new Set(prev);
      if (bot) next.add(power); else next.delete(power);
      saveBotSeats(next);
      return next;
    });
  }, []);

  // `Local()` never forwards setupData, so the scenario travels in the game definition
  // the client was built with (see `hotseatGame`).
  const SeatBoard = React.useMemo(() => boardClientFor(scenario, noGw, botDifficulty, openingBots, botProfile), [scenario, noGw, botDifficulty, openingBots, botProfile]);

  // A one-line summary of the chosen scenario for the setup screen.
  const scenarioText = React.useMemo(
    () => scenarioSummary(setupScenario, setupNoGw, locale, t),
    [setupScenario, setupNoGw, locale, t],
  );

  const botContext = React.useMemo(() => ({seats: botSeats, setSeatBot}), [botSeats, setSeatBot]);

  const eliminated = React.useMemo(
    () => new Set<Power>(snapshot === null ? [] : POWERS.filter((power) => snapshot.powers[power]?.eliminated === true)),
    [snapshot],
  );
  // One match id for every seat of this shell (the same `Local()` master), letting a
  // test or the reader tell a re-dealt match from the running one without localStorage.
  const matchID = matchNonce === 0 ? MATCH_ID : `${MATCH_ID}_${matchNonce}`;
  const seats = React.useMemo(
    () => deriveSeatStatuses({
      pendingPower: snapshot?.settlementReviews?.[0]?.required.find(power => !snapshot.settlementReviews![0].confirmed.includes(power)) ?? snapshot?.pending?.power ?? null,
      activePower: snapshot?.activePower ?? "GE",
      botSeats,
      eliminated,
      viewer: currentSeat,
      locale,
    }),
    [snapshot, botSeats, eliminated, currentSeat, locale],
  );

  // Memoized so `SeatUiContext` stays referentially stable; it closes over live `t`,
  // `botDifficulty`, `locale` and the stable `setConfirmNewGame`.
  const shellMenu = React.useMemo(
    () => (
      <>
        <span className="ie-chip" data-testid="ie-local-difficulty">
          {t.botDifficultyLabel} {botDifficultyLabel(botDifficulty, locale)}
          {` · ${t.botProfileLabel} ${botProfileLabel(botProfile, locale)}`}
        </span>
        <details className="ie-local-help">
          <summary>{t.localHelpLabel}</summary>
          <div className="ie-muted">{t.localHelp}</div>
        </details>
        <button
          type="button"
          className="ie-btn secondary ie-btn-xs"
          data-testid="ie-seat-setup"
          title={t.seatChangeWarning}
          onClick={() => setConfirmNewGame(true)}
        >
          {t.newGame}
        </button>
      </>
    ),
    [t, botDifficulty, locale],
  );

  const seatUi = React.useMemo(
    () => ({
      currentSeat,
      onSwitchSeat: switchSeat,
      onGameState,
      seats,
      shellMenu,
    }),
    // `shellMenu` is rebuilt every render on purpose: it closes over live state.
    [currentSeat, switchSeat, onGameState, seats, shellMenu],
  );

  if (showSetup) {
    return (
      <IESurface className="ie-local ie-local-setup">
        <header className="ie-local-head">
          <h1 className="ie-local-title">{t.localTitle}</h1>
          {matchStarted && (
            <button
              type="button"
              className="ie-btn secondary"
              data-testid="ie-back-to-match"
              onClick={() => {
                // Leaving without Start match keeps the running match: nothing below was saved yet.
                setSetupBotSeats(botSeats);
                setSetupScenario(scenario);
                setSetupNoGw(noGw);
                setShowSetup(false);
              }}
            >
              {t.newGameBack}
            </button>
          )}
        </header>
        <div className="ie-local-setup-body">
          <h2 className="ie-local-subtitle">{t.botSeatsTitle}</h2>
          <p className="ie-muted">{t.seatSetupIntro}</p>
          <div className="ie-local-bot-seats" data-testid="ie-local-bot-seats">
            {POWERS.map((p, index) => (
              <label key={p} className="ie-local-bot-seat" data-bot={setupBotSeats.has(p) ? "true" : "false"}>
                <input
                  type="checkbox"
                  data-testid={`ie-local-bot-${p}`}
                  checked={setupBotSeats.has(p)}
                  disabled={!setupBotSeats.has(p) && setupBotSeats.size === POWERS.length - 1}
                  onChange={() => toggleBot(p)}
                />
                <span>P{index + 1} {seatPowerName(t, p, locale, auFormedForScenario(setupScenario))}</span>
                <em className="ie-local-bot-seat-role">
                  {setupBotSeats.has(p) ? t.seatSetupBot : t.seatSetupHuman}
                </em>
              </label>
            ))}
          </div>
          <p className="ie-muted" data-testid="ie-local-bot-difficulty">
            {t.botDifficultyLabel}: {botDifficultyLabel(initial.botDifficulty, locale)}
            {` · ${t.botProfileLabel}: ${botProfileLabel(initial.botProfile, locale)}`}
          </p>
          <p className="ie-muted" data-testid="ie-local-seat-summary">
            {setupBotSeats.size === 0 ? t.seatSetupAnyHuman : `${t.seatSetupHuman} ${POWERS.length - setupBotSeats.size} · ${t.seatSetupBot} ${setupBotSeats.size}`}
          </p>
          <h2 className="ie-local-subtitle">{t.scenarioTitle}</h2>
          <p className="ie-muted">{t.scenarioIntro}</p>
          <label className="ie-local-scenario">
            <span>{t.scenarioLabel}</span>
            <select
              data-testid="ie-local-scenario"
              value={setupScenario}
              onChange={(event) => {
                const next = event.target.value as ScenarioId;
                setSetupScenario(next);
                // Scenario 4's modifier is not printed for the tutorials; a stale tick
                // would travel into a scenario with no Great War to decide.
                if (!scenarioAllowsNoGw(next)) setSetupNoGw(false);
              }}
            >
              {IE_SCENARIOS.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {locale === "en" ? entry.name : entry.nameZh}
                </option>
              ))}
            </select>
          </label>
          <label className="ie-local-no-gw">
            <input
              type="checkbox"
              data-testid="ie-local-no-gw"
              checked={setupNoGw}
              disabled={!scenarioAllowsNoGw(setupScenario)}
              onChange={(event) => setSetupNoGw(event.target.checked)}
            />
            <span>{locale === "en" ? IE_NO_GW_LABEL.en : IE_NO_GW_LABEL.zh_CN}</span>
          </label>
          <p className="ie-muted" data-testid="ie-local-scenario-summary">{scenarioText}</p>
          <button
            type="button"
            className="ie-btn primary ie-local-start"
            data-testid="ie-start-match"
            onClick={() => {
              // A fresh seat or scenario configuration is a fresh match: bump the nonce
              // so the local master cannot resume the abandoned one.
              setScenario(setupScenario);
              setNoGw(setupNoGw);
              setBotSeats(setupBotSeats);
              setOpeningBots([...setupBotSeats]);
              saveBotSeats(setupBotSeats);
              saveMatchSetup(setupScenario, setupNoGw);
              setMatchNonce((n) => n + 1);
              setMatchStarted(true);
              setShowSetup(false);
            }}
          >
            {t.startMatch}
          </button>
        </div>
      </IESurface>
    );
  }

  return (
    <IESurface className="ie-local">
      <h1 className="ie-sr-only">{t.localTitle}</h1>
      <Modal
        open={confirmNewGame}
        dismissible
        locale={locale}
        title={t.newGameTitle}
        onClose={() => setConfirmNewGame(false)}
        testId="ie-new-game-dialog"
        backdropTestId="ie-new-game-backdrop"
        closeTestId="ie-new-game-close"
      >
        <p className="ie-muted" data-testid="ie-new-game-body">{t.newGameBody}</p>
        <div className="ie-dialog-actions">
          <button
            type="button"
            className="ie-btn secondary"
            data-testid="ie-new-game-cancel"
            onClick={() => setConfirmNewGame(false)}
          >
            {t.newGameCancel}
          </button>
          <button
            type="button"
            className="ie-btn primary"
            data-testid="ie-new-game-confirm"
            onClick={() => {
              // Only the setup screen opens here; the running match is discarded when
              // Start match deals the new one, and the screen offers a way back, so this
              // stays reversible.  Its choices start from the running match.
              setConfirmNewGame(false);
              setSetupBotSeats(botSeats);
              setSetupScenario(scenario);
              setSetupNoGw(noGw);
              setShowSetup(true);
            }}
          >
            {t.newGameConfirm}
          </button>
        </div>
      </Modal>
      <BotSeatsContext.Provider value={botContext}>
        <SeatUiContext.Provider value={seatUi}>
          <div className="ie-local-boards">
            {POWERS.map((p, index) => (
              <section
                key={p}
                className="ie-seat"
                data-active={tab === index ? "true" : "false"}
                data-match-id={matchID}
                data-testid={`ie-seat-${p}`}
              >
                <SeatBoard
                  // A seat-setup or scenario change deals a new match, so the old one is
                  // never resumed with a different configuration.
                  matchID={matchID}
                  playerID={String(index)}
                  debug={false}
                />
              </section>
            ))}
          </div>
        </SeatUiContext.Provider>
      </BotSeatsContext.Provider>
    </IESurface>
  );
};

export default LocalImperialElegy;
