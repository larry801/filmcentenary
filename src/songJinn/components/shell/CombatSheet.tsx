import React from "react";
import {BaseCardID, CombatPhase, Country, SongJinnGame, Troop} from "../../constant/general";
import {getMeleeStr, getRangeStrength, getTroopText, placeToStr, sjCardById} from "../../util";
import {SjChip} from "../../ui/primitives";

const Force = ({
  G,
  side,
  troops,
  dices,
  damageLeft,
  cards,
}: {
  G: SongJinnGame;
  side: Country;
  troops: Troop[];
  dices: number[][];
  damageLeft: number;
  cards: string[];
}) => {
  const melee = troops.reduce((total, troop) => total + getMeleeStr(G, troop), 0);
  const range = troops.reduce((total, troop) => total + getRangeStrength(G, troop), 0);
  const hp = troops.reduce((total, troop) => total + troop.u.reduce((a, b) => a + b, 0), 0);
  const state = hp === 0 ? "critical" : damageLeft <= hp / 3 ? "critical" : damageLeft < hp ? "damaged" : "healthy";
  const lastDice = dices.length === 0 ? [] : dices[dices.length - 1];

  return (
    <section className="sj-force" data-side={side === Country.SONG ? "song" : "jin"}>
      <div className="sj-force-title">
        <SjChip tone={side === Country.SONG ? "song" : "jin"}>{side === Country.SONG ? "宋" : "金"}</SjChip>
        <span className="sj-sub">近战 {melee} · 远程 {range}</span>
      </div>
      <div className="sj-sub" style={{marginTop: 4}}>
        {troops.length === 0 ? "无部队" : troops.map((troop) => getTroopText(G, troop)).join(" / ")}
      </div>
      {cards.length > 0 && (
        <div className="sj-flags" style={{marginTop: 6}}>
          {cards.map((card) => <SjChip key={card} tone="muted">{sjCardById(card as BaseCardID).name}</SjChip>)}
        </div>
      )}
      <div className="sj-dice" aria-label="骰子">
        {lastDice.map((die, index) => <span className="sj-die" key={index}>{die}</span>)}
      </div>
      <div className="sj-hp" data-state={state}>
        <span style={{width: `${hp === 0 ? 0 : Math.max(0, Math.min(100, (damageLeft / hp) * 100))}%`}} />
      </div>
      <div className="sj-sub sj-num">{damageLeft} / {hp}</div>
    </section>
  );
};

export const CombatSheet = ({G}: {G: SongJinnGame}) => {
  const combat = G.combat;
  if (!combat.ongoing) return null;
  const place = combat.region !== null ? combat.region : combat.city;
  const songTroops = G.song.troops.filter((t) =>
    (combat.region !== null && t.p === combat.region) || (combat.city !== null && t.c === combat.city));
  const jinnTroops = G.jinn.troops.filter((t) =>
    (combat.region !== null && t.p === combat.region) || (combat.city !== null && t.c === combat.city));

  return (
    <section className="sj-combat" data-testid="sj-combat" aria-label="战斗">
      <header className="sj-row" style={{borderBottom: "1px solid var(--sj-rule)", paddingTop: 0}}>
        <div className="sj-row-main">
          <div className="sj-row-title">
            <SjChip tone="owed">{combat.type}</SjChip>
            <span>{combat.phase}</span>
          </div>
          <div className="sj-row-meta">地点：{place === null ? "—" : placeToStr(place)}</div>
        </div>
      </header>
      <div className="sj-combat-forces" style={{marginTop: 8}}>
        <Force G={G} side={Country.SONG} troops={songTroops} dices={G.song.dices}
          damageLeft={combat.song.damageLeft} cards={combat.song.combatCard} />
        <Force G={G} side={Country.JINN} troops={jinnTroops} dices={G.jinn.dices}
          damageLeft={combat.jinn.damageLeft} cards={combat.jinn.combatCard} />
      </div>
      {combat.phase !== CombatPhase.JieYe && (
        <p className="sj-sub sj-muted" style={{marginBottom: 0}}>
          当前战斗阶段由规则推进；需要你选择时，下方会出现唯一的主按钮。
        </p>
      )}
    </section>
  );
};
