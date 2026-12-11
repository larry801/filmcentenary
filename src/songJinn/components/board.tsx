import React from "react";
import {BoardProps} from "boardgame.io/react";
import ErrorBoundary from "../../components/error";
import {RegionID, SongJinnGame} from "../constant/general";
import {pid2pub, playerById, sjPlayerName} from "../util";
import {playConnectedSound, playSound, usePrevious} from "../../components/board";
import {ReactNode} from "react";
import {Suspense} from "react";
import ExportLogButton from "../../components/export-log-button";

import {DecisionDock} from "./shell/DecisionDock";
import {HandTray} from "./shell/HandTray";
import {InfoPanel} from "./shell/InfoPanel";
import {LogDrawer} from "./shell/LogDrawer";
import {MobileDock, MobilePanel} from "./shell/MobileDock";
import {OrdersPanel} from "./shell/OrdersPanel";
import {PlaceCard} from "./shell/PlaceCard";
import {SeatTab, StatusStrip} from "./shell/StatusStrip";
import {FlowState, startMarch, startMove} from "../ui/flow";
import {decisionFor} from "../ui/decision";
import {useCombatAuto} from "../ui/useCombatAuto";
import {SjButton, SjDialog, SjDrawer, SjSurface} from "../ui/primitives";
import "../../styles/sj-tokens.css";
import "../../styles/sj-shell.css";
import "../../styles/sj-panels.css";
import "../../styles/sj-map.css";

const GeoMapPanel = React.lazy(() =>
  import("./geo").then((module) => ({default: module.GeoMapPanel})));

type ShellBoardProps = BoardProps<SongJinnGame> & {
  hotseat?: boolean;
  visible?: boolean;
  seats?: SeatTab[];
  activeSeat?: string;
  onSeat?: (pid: string) => void;
};

const useIsMobile = (): boolean => {
  const query = "(max-width: 767px)";
  const [mobile, setMobile] = React.useState<boolean>(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(query).matches);
  React.useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const media = window.matchMedia(query);
    const onChange = () => setMobile(media.matches);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);
  return mobile;
};

export const SongJinnBoard = ({
  G,
  log,
  ctx,
  moves,
  sendChatMessage,
  chatMessages,
  playerID,
  isActive,
  isConnected,
  isMultiplayer,
  matchID,
  hotseat = false,
  visible = true,
  seats,
  activeSeat,
  onSeat,
}: ShellBoardProps) => {
  const mobile = useIsMobile();
  const [ordersOpen, setOrdersOpen] = React.useState(false);
  const [infoOpen, setInfoOpen] = React.useState(false);
  const [logOpen, setLogOpen] = React.useState(false);
  const [handOpen, setHandOpen] = React.useState(false);
  const [mobilePanel, setMobilePanel] = React.useState<MobilePanel>(null);
  const [flow, setFlow] = React.useState<FlowState | null>(null);
  const [selectedRegion, setSelectedRegion] = React.useState<RegionID | null>(null);
  const [disconnectOpen, setDisconnectOpen] = React.useState(false);

  const prevIsActive = usePrevious(isActive);
  const prevIsConnected = usePrevious(isConnected);

  React.useEffect(() => {
    if (!visible) return undefined;
    document.title = (isActive ? "(*)" : "") + "宋金战争";
    return () => { document.title = "宋金战争"; };
  }, [isActive, visible]);

  React.useEffect(() => {
    if (!visible || !isMultiplayer) return;
    if (!isConnected && prevIsConnected) playConnectedSound();
  }, [prevIsConnected, isConnected, isMultiplayer, visible]);

  React.useEffect(() => {
    if (!visible) return;
    if (isActive && prevIsActive === false) playSound();
  }, [prevIsActive, isActive, visible]);

  const decision = decisionFor(G, ctx, playerID, moves);
  useCombatAuto(G, ctx, visible ? playerID : null, moves);

  if (!visible) {
    return <div hidden aria-hidden="true" />;
  }

  const openOrders = () => {
    if (mobile) {
      setMobilePanel("orders");
      return;
    }
    setOrdersOpen((value) => !value);
    setInfoOpen(false);
    setLogOpen(false);
  };

  const openInfo = () => {
    if (mobile) {
      setMobilePanel("info");
      return;
    }
    setInfoOpen((value) => !value);
    setOrdersOpen(false);
    setLogOpen(false);
  };

  const openLog = () => {
    if (mobile) {
      setMobilePanel("log");
      return;
    }
    setLogOpen((value) => !value);
    setOrdersOpen(false);
    setInfoOpen(false);
  };

  const startFlow = (next: FlowState) => {
    setFlow(next);
    setHandOpen(false);
    if (mobile) setMobilePanel("orders");
    else {
      setOrdersOpen(true);
      setInfoOpen(false);
      setLogOpen(false);
    }
  };

  const closeFlow = () => setFlow(null);

  const armyCallbacks = {
    onMarch: (troop: Parameters<typeof startMarch>[0]) => startFlow(startMarch(troop)),
    onMove: (troop: Parameters<typeof startMove>[0]) => startFlow(startMove(troop)),
    onSiege: (troop: Parameters<typeof startMarch>[0]) => {
      if (troop.c === null) return;
      moves.siege({src: troop.c, ctr: troop.g});
    },
    onBreakout: (troop: Parameters<typeof startMarch>[0]) =>
      moves.breakout({src: troop.p, ctr: troop.g}),
  };

  const player = playerID === null ? null : playerById(G, playerID);
  const handCount = player === undefined || player === null ? 0 : player.hand.length;

  const ordersPanel = playerID === null ? null : (
    <OrdersPanel
      G={G}
      ctx={ctx}
      pid={playerID}
      moves={moves}
      isActive={isActive}
      flow={flow}
      onFlow={(next) => setFlow(next)}
      onCloseFlow={closeFlow}
      onMarch={armyCallbacks.onMarch}
      onMove={armyCallbacks.onMove}
      onSiege={armyCallbacks.onSiege}
      onBreakout={armyCallbacks.onBreakout}
    />
  );

  const contentForMobile = (): ReactNode => {
    if (mobilePanel === "orders") {
      return (
        <>
          {selectedRegion !== null && (
            <div className="sj-mobile-place">
              <PlaceCard
                G={G}
                pid={playerID}
                isActive={isActive}
                selected={selectedRegion}
                onMarch={armyCallbacks.onMarch}
                onMove={armyCallbacks.onMove}
              />
            </div>
          )}
          {ordersPanel}
        </>
      );
    }
    if (mobilePanel === "info") return <InfoPanel G={G} ctx={ctx} />;
    if (mobilePanel === "log") {
      return (
        <LogDrawer
          G={G}
          log={log}
          chatMessages={chatMessages}
          sendChatMessage={sendChatMessage}
          getPlayerName={sjPlayerName}
        />
      );
    }
    return null;
  };

  return (
    <ErrorBoundary>
      <SjSurface className="sj-board-wrap">
        <div className="sj-board">
          <StatusStrip
            G={G}
            ctx={ctx}
            pid={playerID}
            decision={decision}
            handCount={handCount}
            onOrders={openOrders}
            onHand={() => setHandOpen((value) => !value)}
            onInfo={openInfo}
            onLog={openLog}
            seats={hotseat ? seats : undefined}
            activeSeat={hotseat ? activeSeat : undefined}
            onSeat={hotseat ? onSeat : undefined}
          />

          <div
            className="sj-stage"
            data-inset-start={ordersOpen && !mobile ? "true" : "false"}
            data-inset-end={(infoOpen || logOpen) && !mobile ? "true" : "false"}
            data-hand={handOpen ? "open" : "peek"}
          >
            <div className="sj-stage-inner">
              <div className="sj-map-stage">
                <Suspense fallback={<div className="sj-empty">载入地图…</div>}>
                  <GeoMapPanel
                    G={G}
                    selected={selectedRegion}
                    onSelectRegion={(region) => setSelectedRegion(region)}
                  />
                </Suspense>
              </div>

              <PlaceCard
                G={G}
                pid={playerID}
                isActive={isActive}
                selected={selectedRegion}
                onMarch={armyCallbacks.onMarch}
                onMove={armyCallbacks.onMove}
              />

              <DecisionDock G={G} decision={decision} />

              {playerID !== null && (
                <HandTray
                  G={G}
                  ctx={ctx}
                  pid={playerID}
                  moves={moves}
                  isActive={isActive}
                  open={handOpen}
                  onOpenChange={setHandOpen}
                  onFlow={startFlow}
                />
              )}
            </div>

            {!mobile && (
              <>
                <SjDrawer
                  side="start"
                  open={ordersOpen}
                  title="指令"
                  onClose={() => setOrdersOpen(false)}
                  testId="sj-orders-drawer"
                >
                  {ordersPanel}
                </SjDrawer>
                <SjDrawer
                  side="end"
                  open={infoOpen}
                  title="信息"
                  onClose={() => setInfoOpen(false)}
                  testId="sj-info-drawer"
                >
                  <InfoPanel G={G} ctx={ctx} />
                </SjDrawer>
                <SjDrawer
                  side="end"
                  open={logOpen}
                  title="记录"
                  onClose={() => setLogOpen(false)}
                  testId="sj-log-drawer"
                >
                  <LogDrawer
                    G={G}
                    log={log}
                    chatMessages={chatMessages}
                    sendChatMessage={sendChatMessage}
                    getPlayerName={sjPlayerName}
                  />
                </SjDrawer>
              </>
            )}

            {mobile && (
              <MobileDock panel={mobilePanel} onChange={setMobilePanel}>
                {contentForMobile()}
              </MobileDock>
            )}
          </div>

          {!isConnected && isMultiplayer && (
            <button type="button" className="sj-toast" onClick={() => setDisconnectOpen(true)}>
              连接已断开，点击查看
            </button>
          )}

          <SjDialog
            open={disconnectOpen}
            title="连接已断开"
            onClose={() => setDisconnectOpen(false)}
            blocking
          >
            与服务器的连接已断开。请检查网络后刷新页面；对局状态保存在服务器上。
          </SjDialog>

          {ctx.gameover !== undefined && (
            <SjDialog
              open
              title={`${sjPlayerName(ctx.gameover.winner)}胜利`}
              blocking
              testId="sj-gameover"
              actions={
                <ExportLogButton gameName="songJinn" matchID={matchID} log={log} />
              }
            >
              {ctx.gameover.reason}
            </SjDialog>
          )}
        </div>
      </SjSurface>
    </ErrorBoundary>
  );
};

export default SongJinnBoard;
