import React from "react";
import {Ctx, PlayerID} from "boardgame.io";
import {BaseCardID, Country, SongJinnGame} from "../../constant/general";
import {
  getCardLabel,
  getCountryById,
  getDispatchableGenerals,
  getFullDesc,
  playerById,
  sjCardById,
} from "../../util";
import {FlowState, startDispatch, startHeYi, startLetter, startTieJun} from "../../ui/flow";
import {SjButton, SjChip} from "../../ui/primitives";

export const HandTray = ({
  G,
  ctx,
  pid,
  moves,
  isActive,
  open,
  onOpenChange,
  onFlow,
}: {
  G: SongJinnGame;
  ctx: Ctx;
  pid: PlayerID;
  moves: Record<string, (...args: any[]) => void>;
  isActive: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onFlow: (flow: FlowState) => void;
}) => {
  const player = playerById(G, pid);
  const [selected, setSelected] = React.useState<string | null>(null);

  if (player === undefined || player === null) return null;
  const hand = player.hand;
  const ctr = getCountryById(pid);
  const inPhase = ctx.phase === "action";
  const canAct = isActive && inPhase;
  const cardDef = (id: string) => sjCardById(id as BaseCardID);
  const selectedCard = selected === null ? null : cardDef(selected);

  const select = (card: string) => {
    setSelected(card);
    onOpenChange(true);
  };

  return (
    <section className="sj-hand" data-open={open ? "true" : "false"} data-testid="sj-hand">
      <div className="sj-hand-peek">
        <button
          type="button"
          className="sj-icon-btn"
          aria-label={open ? "收起手牌" : "展开手牌"}
          aria-expanded={open}
          onClick={() => onOpenChange(!open)}
        >
          <span style={{display: "inline-flex", transform: open ? "rotate(180deg)" : "none"}}>
            <svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6">
              <path d="M5 12l5-5 5 5" />
            </svg>
          </span>
        </button>
        <span className="sj-hand-peek-label">手牌 {hand.length}</span>
        {hand.map((card) => (
          <button
            type="button"
            key={card}
            className="sj-hand-mini"
            data-selected={selected === card ? "true" : "false"}
            onClick={() => select(card)}
          >
            {cardDef(card).name}
            <span className="sj-op">{cardDef(card).op}</span>
          </button>
        ))}
        {hand.length === 0 && <span className="sj-muted">没有手牌。</span>}
      </div>

      {open && (
        <div className="sj-hand-body">
          {hand.length === 0 && <div className="sj-empty">没有手牌。</div>}
          {hand.map((card) => (
            <button
              type="button"
              key={`row-${card}`}
              className="sj-card-row"
              data-selected={selected === card ? "true" : "false"}
              onClick={() => setSelected(card)}
            >
              <span className="sj-card-name">{getCardLabel(card)}</span>
              <span className="sj-card-op">{cardDef(card).op}</span>
            </button>
          ))}

          {selectedCard !== null && (
            <div style={{marginTop: 8}}>
              <div className="sj-section-title">卡牌</div>
              <div className="sj-panel" style={{padding: 8}}>
                <div className="sj-row-title" style={{marginBottom: 4}}>
                  {selectedCard.name}
                  <SjChip tone="muted">OP {selectedCard.op}</SjChip>
                  {selectedCard.combat && <SjChip tone="owed">战斗牌</SjChip>}
                </div>
                <div className="sj-sub">{getFullDesc(selectedCard)}</div>
                <div className="sj-actions" style={{marginTop: 8}}>
                  <SjButton compact disabled={!canAct} onClick={() => selected !== null && moves.op(selected)}>
                    征募和进军
                  </SjButton>
                  <SjButton
                    compact
                    disabled={!canAct || !selectedCard.pre(G, ctx)}
                    onClick={() => selected !== null && moves.cardEvent(selected)}
                  >事件</SjButton>
                  <SjButton
                    compact
                    disabled={!canAct || getDispatchableGenerals(G, pid).length === 0}
                    onClick={() => {
                      if (selected === null) return;
                      moves.paiQIan(selected);
                      onFlow(startDispatch(selected));
                      onOpenChange(false);
                    }}
                  >派遣</SjButton>
                  <SjButton
                    compact
                    disabled={!canAct}
                    onClick={() => {
                      if (selected === null) return;
                      onFlow(startLetter(selected));
                      onOpenChange(false);
                    }}
                  >外交</SjButton>
                  <SjButton
                    compact
                    disabled={!canAct}
                    onClick={() => selected !== null && moves.developCard(selected)}
                  >发展</SjButton>
                  {ctr === Country.SONG ? (
                    <SjButton
                      compact
                      disabled={!canAct}
                      onClick={() => {
                        if (selected === null) return;
                        onFlow(startHeYi(selected));
                        onOpenChange(false);
                      }}
                    >和议</SjButton>
                  ) : (
                    <SjButton
                      compact
                      disabled={!canAct}
                      onClick={() => {
                        if (selected === null) return;
                        onFlow(startTieJun(selected));
                        onOpenChange(false);
                      }}
                    >贴军</SjButton>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
