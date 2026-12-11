import React from "react";
import {Ctx, PlayerID} from "boardgame.io";
import {SongJinnGame} from "../../constant/general";
import {getJinnPower, getSeasonText, getSongPower, phaseName, pid2ctr} from "../../util";
import {DecisionView} from "../../ui/decision";
import {Icon, SjButton} from "../../ui/primitives";

export interface SeatTab {
  pid: string;
  label: string;
}

export const StatusStrip = ({
  G,
  ctx,
  pid,
  decision,
  handCount,
  onOrders,
  onHand,
  onInfo,
  onLog,
  seats,
  activeSeat,
  onSeat,
}: {
  G: SongJinnGame;
  ctx: Ctx;
  pid: PlayerID | null;
  decision: DecisionView | null;
  handCount: number;
  onOrders: () => void;
  onHand: () => void;
  onInfo: () => void;
  onLog: () => void;
  seats?: SeatTab[];
  activeSeat?: string;
  onSeat?: (pid: string) => void;
}) => {
  const qi = G.qi.length;
  const phase = phaseName(ctx.phase);
  const current = pid2ctr(ctx.currentPlayer);
  const currentSeat = seats?.find((seat) => seat.pid === String(ctx.currentPlayer));
  return (
    <header className="sj-status" data-testid="sj-status">
      {seats !== undefined && seats.length > 1 && (
        <div className="sj-seat-tabs" role="tablist" aria-label="本地玩家面板">
          {seats.map((seat) => (
            <button
              key={seat.pid}
              role="tab"
              aria-selected={activeSeat === seat.pid}
              data-testid={`sj-seat-tab-${seat.pid}`}
              onClick={() => onSeat?.(seat.pid)}
            >
              {seat.label}
            </button>
          ))}
        </div>
      )}
      <div className="sj-status-facts">
        <span className="sj-status-turn">第{G.turn}回合</span>
        <span className="sj-status-item">第{G.round}轮 {getSeasonText(G.round)}</span>
        <span className="sj-status-phase" data-owed={decision !== null ? "true" : "false"}>
          {decision !== null ? decision.title : phase}
        </span>
        <span className="sj-status-item">当前 <strong>{current}</strong></span>
        {currentSeat !== undefined && pid !== null && String(ctx.currentPlayer) !== String(pid) && (
          <span className="sj-status-item sj-status-hint">
            轮到{currentSeat.label}，切换到{currentSeat.label}标签页
          </span>
        )}
        {ctx.phase === "action" && <span className="sj-status-item">行动点 <strong>{G.op}</strong></span>}
        <span className="sj-status-item">宋 <strong>{getSongPower(G)}</strong></span>
        <span className="sj-status-item">金 <strong>{getJinnPower(G)}</strong></span>
        {qi > 0 && <span className="sj-status-item">齐 <strong>{qi}</strong></span>}
      </div>
      <span className="sj-status-spacer" />
      <div className="sj-status-actions">
        <SjButton compact onClick={onOrders} disabled={pid === null}>指令</SjButton>
        <SjButton compact onClick={onHand} disabled={pid === null}>
          <Icon name="hand" size={14} /> 手牌 <span className="sj-num">{handCount}</span>
        </SjButton>
        <SjButton compact onClick={onInfo}><Icon name="info" size={14} /> 信息</SjButton>
        <SjButton compact onClick={onLog}><Icon name="log" size={14} /> 记录</SjButton>
      </div>
    </header>
  );
};
