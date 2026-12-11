import React from "react";
import {Ctx, PlayerID} from "boardgame.io";
import {BaseCardID, SJPlayer, SJPubInfo, SongJinnGame} from "../../constant/general";
import {
  getCityText,
  getJinnPower,
  getJinnScore,
  getPlanById,
  getPolicy,
  getReadyGeneralNames,
  getSeasonText,
  getSongPower,
  getSongScore,
  handDeckCards,
  isSongEvent,
  phaseName,
  pid2ctr,
  sjCardById,
  totalDevelop,
  unitsToString,
} from "../../util";
import {SjChip, SjPanel} from "../../ui/primitives";

const CardsDisclosure = ({title, cards}: {title: string; cards: string[]}) => (
  <details className="sj-details">
    <summary>{title}（{cards.length}）</summary>
    <div className="sj-sub" style={{marginTop: 4}}>
      {cards.length === 0 ? "无" : cards.map((c) => sjCardById(c as BaseCardID).name).join("、")}
    </div>
  </details>
);

const CountryDetails = ({
  G,
  ctx,
  pub,
  pid,
  side,
}: {
  G: SongJinnGame;
  ctx: Ctx;
  pub: SJPubInfo;
  pid: PlayerID;
  side: "宋" | "金";
}) => {
  const ready = pid === SJPlayer.P1 ? pub.ready.slice(0, 6) : pub.ready;
  const standby = pid === SJPlayer.P1 ? pub.standby.slice(0, 6) : pub.standby;
  const searchCards = handDeckCards(G, ctx, pid);
  const develop = pid === SJPlayer.P1 ? totalDevelop(G, ctx, SJPlayer.P1) : totalDevelop(G, ctx, SJPlayer.P2);
  const power = pid === SJPlayer.P1 ? getSongPower(G) : getJinnPower(G);

  return (
    <SjPanel title={`${side}`} actions={<SjChip tone={pid === SJPlayer.P1 ? "song" : "jin"}>国力 {power}</SjChip>}>
      <dl className="sj-kv">
        <dt>军事</dt><dd>{pub.military}（{pub.maxMilitary}）</dd>
        <dt>内政</dt><dd>{pub.civil}（{pub.maxCivil}）</dd>
        <dt>腐败</dt><dd>{pub.corruption}</dd>
        <dt>盟国</dt><dd>{pub.nations.join("、")}</dd>
        <dt>国书</dt><dd>{pub.lodNations?.join("、") ?? ""}</dd>
        <dt>手牌数</dt><dd>{pub.handCount}</dd>
        <dt>皇帝</dt><dd>{pub.emperor ?? "—"}</dd>
        <dt>预备区</dt><dd>{unitsToString(ready)} {getReadyGeneralNames(G, pid).join("")}</dd>
        <dt>备用兵区</dt><dd>{unitsToString(standby)}</dd>
        <dt>本回合计划</dt><dd>{pub.plan.map((p) => getPlanById(p).name).join("、")}</dd>
        <dt>完成计划</dt><dd>{[...pub.completedPlan].reverse().map((p) => getPlanById(p).name).join("、")}</dd>
        <dt>计划奖励</dt><dd>{pub.effect.length === 0 ? "—" : pub.effect.join("、")}</dd>
        <dt>控制路</dt><dd>{pub.provinces.join("、")}</dd>
        <dt>发展点数</dt><dd>{ctx.phase === "develop" ? `使用 ${pub.usedDevelop} / ${develop}` : `预计 ${develop}`}</dd>
        <dt>发展牌</dt><dd>{pub.develop.map((c) => sjCardById(c as BaseCardID).name).join("、")}</dd>
      </dl>
      <div style={{marginTop: 8, display: "flex", flexDirection: "column", gap: 4}}>
        <details className="sj-details">
          <summary>占领城市（{pub.cities.length}）</summary>
          <div className="sj-sub" style={{marginTop: 4}}>
            {pub.cities.length === 0 ? "无" : pub.cities.map((c) => getCityText(c)).join("、")}
          </div>
        </details>
        <CardsDisclosure title="弃牌" cards={pub.discard} />
        <CardsDisclosure title="移除牌" cards={pub.remove} />
        <CardsDisclosure title="手牌 + 牌堆" cards={searchCards} />
      </div>
      {G.turn > 6 && (
        <div className="sj-sub" style={{marginTop: 8}}>
          绍兴和议：{pid === SJPlayer.P1 ? getSongScore(G) : getJinnScore(G)}
        </div>
      )}
    </SjPanel>
  );
};

export const InfoPanel = ({G, ctx}: {G: SongJinnGame; ctx: Ctx}) => (
  <div data-testid="sj-info">
    <SjPanel title="全局">
      <dl className="sj-kv">
        <dt>回合</dt><dd>第 {G.turn} 回合 · 第 {G.round} 轮 · {getSeasonText(G.round)}</dd>
        <dt>阶段</dt><dd>{phaseName(ctx.phase)}</dd>
        <dt>当前</dt><dd>{pid2ctr(ctx.currentPlayer)}</dd>
        <dt>行动点</dt><dd>{G.op}</dd>
        <dt>政策</dt><dd>{getPolicy(G)}</dd>
        <dt>殖民</dt><dd>{G.colony}</dd>
        <dt>齐控制路</dt><dd>{G.qi.length === 0 ? "—" : G.qi.join("、")}</dd>
        <dt>已发生事件</dt>
        <dd>
          {G.events.length === 0 ? "—" : G.events.map((e) => `${isSongEvent(e) ? "宋" : "金"}·${e}`).join("、")}
        </dd>
        <dt>移除国家</dt><dd>{G.removedNation.length === 0 ? "—" : G.removedNation.join("、")}</dd>
      </dl>
    </SjPanel>
    <div style={{marginTop: 12}}>
      <CountryDetails G={G} ctx={ctx} pub={G.song} pid={SJPlayer.P1} side="宋" />
      <CountryDetails G={G} ctx={ctx} pub={G.jinn} pid={SJPlayer.P2} side="金" />
    </div>
  </div>
);
