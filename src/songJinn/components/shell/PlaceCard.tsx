import React from "react";
import {Country, RegionID, SongJinnGame, Troop} from "../../constant/general";
import {getRegionById} from "../../constant/regions";
import {
  getCityText,
  getCountryById,
  getJinnTroopByPlace,
  getSongTroopByPlace,
  getTroopText,
} from "../../util";
import {troopFlags} from "../../ui/troopStats";
import {SjButton, SjChip} from "../../ui/primitives";

const TroopLine = ({
  G,
  troop,
  canAct,
  onMarch,
  onMove,
}: {
  G: SongJinnGame;
  troop: Troop;
  canAct: boolean;
  onMarch: (troop: Troop) => void;
  onMove: (troop: Troop) => void;
}) => (
  <div className="sj-row" style={{borderBottom: 0}}>
    <div className="sj-row-main">
      <div className="sj-row-title">
        <SjChip tone={troop.g === Country.SONG ? "song" : "jin"}>{troop.g === Country.SONG ? "宋" : "金"}</SjChip>
        <span className="sj-sub">{getTroopText(G, troop)}</span>
      </div>
      <div className="sj-flags">
        {troopFlags(G, troop).map((flag) => (
          <SjChip key={flag} tone={flag === "断补" ? "owed" : "neutral"}>{flag}</SjChip>
        ))}
      </div>
    </div>
    {canAct && (
      <div className="sj-row-actions">
        <SjButton compact onClick={() => onMarch(troop)}>进军</SjButton>
        <SjButton compact onClick={() => onMove(troop)}>移动</SjButton>
      </div>
    )}
  </div>
);

export const PlaceCard = ({
  G,
  pid,
  isActive,
  selected,
  onMarch,
  onMove,
}: {
  G: SongJinnGame;
  pid: string | null;
  isActive: boolean;
  selected: RegionID | null;
  onMarch: (troop: Troop) => void;
  onMove: (troop: Troop) => void;
}) => {
  if (selected === null) return null;
  const region = getRegionById(selected);
  if (region === undefined || region === null) return null;
  const song = getSongTroopByPlace(G, selected);
  const jinn = getJinnTroopByPlace(G, selected);
  const ctr = pid === null ? null : getCountryById(pid);
  const cityOwner = region.city === null ? "" :
    G.song.cities.includes(region.city) ? "宋" : G.jinn.cities.includes(region.city) ? "金" : "无主";

  return (
    <aside className="sj-place-card" data-testid="sj-place-card" aria-label="地区">
      <div className="sj-panel-head">
        <h2 className="sj-panel-title">{region.city ?? region.name}</h2>
        <SjChip tone="muted">{region.id}</SjChip>
      </div>
      <div className="sj-panel-body">
        <dl className="sj-kv">
          <dt>地形</dt><dd>{region.terrain}</dd>
          <dt>所属路</dt><dd>{region.province}</dd>
          <dt>城市</dt><dd>{region.city === null ? "—" : `${getCityText(region.city)}（${cityOwner}）`}</dd>
        </dl>
        <div className="sj-section-title">部队</div>
        {song === null && jinn === null && <div className="sj-empty">此地区没有军团。</div>}
        {song !== null && (
          <TroopLine G={G} troop={song} canAct={isActive && ctr === Country.SONG}
            onMarch={onMarch} onMove={onMove} />
        )}
        {jinn !== null && (
          <TroopLine G={G} troop={jinn} canAct={isActive && ctr === Country.JINN}
            onMarch={onMarch} onMove={onMove} />
        )}
      </div>
    </aside>
  );
};
