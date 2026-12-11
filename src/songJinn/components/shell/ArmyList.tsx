import {Country, SongJinnGame, Troop} from "../../constant/general";
import {
  getCountryById,
  getTroopPlaceText,
  getTroopText,
  troopCanSiege,
  troopIsWeiKun,
} from "../../util";
import {fieldMeleeText, fieldRangeText, troopFlags} from "../../ui/troopStats";
import {SjButton, SjChip, SjPanel} from "../../ui/primitives";

export const ArmyList = ({
  G,
  pid,
  isActive,
  onMarch,
  onMove,
  onDeploy,
  onSiege,
  onBreakout,
}: {
  G: SongJinnGame;
  pid: string;
  isActive: boolean;
  onMarch: (troop: Troop) => void;
  onMove: (troop: Troop) => void;
  onDeploy: () => void;
  onSiege: (troop: Troop) => void;
  onBreakout: (troop: Troop) => void;
}) => {
  const ctr = getCountryById(pid);
  const own = ctr === Country.SONG ? G.song.troops : G.jinn.troops;
  const other = ctr === Country.SONG ? G.jinn.troops : G.song.troops;
  const otherName = ctr === Country.SONG ? "金" : "宋";

  const row = (troop: Troop, ownSide: boolean, index: number) => {
    const flags = troopFlags(G, troop);
    return (
      <div className="sj-row" key={`${troop.g}-${troop.p}-${index}`}>
        <div className="sj-row-main">
          <div className="sj-row-title">
            <SjChip tone={ownSide ? (ctr === Country.SONG ? "song" : "jin") : "muted"}>
              {ownSide ? "我方" : otherName}
            </SjChip>
            <span>{getTroopPlaceText(troop)}{troop.c === null ? "" : `（${troop.c}）`}</span>
          </div>
          <div className="sj-row-meta">{getTroopText(G, troop)}</div>
          <div className="sj-row-meta">
            野战 {fieldRangeText(G, troop)} / {fieldMeleeText(G, troop)}
          </div>
          {flags.length > 0 && (
            <div className="sj-flags">
              {flags.map((flag) => <SjChip key={flag} tone={flag === "断补" ? "owed" : "neutral"}>{flag}</SjChip>)}
            </div>
          )}
        </div>
        {ownSide && isActive && (
          <div className="sj-row-actions">
            <SjButton compact onClick={() => onMarch(troop)}>进军</SjButton>
            <SjButton compact onClick={() => onMove(troop)}>移动</SjButton>
            {troopCanSiege(G, troop) && troop.c !== null && (
              <SjButton compact onClick={() => onSiege(troop)}>攻城</SjButton>
            )}
            {troopIsWeiKun(G, troop) && (
              <SjButton compact variant="danger" onClick={() => onBreakout(troop)}>突围</SjButton>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      <SjPanel
        title={`我方军团（${ctr === Country.SONG ? "宋" : "金"}）`}
        actions={<SjButton compact disabled={!isActive} onClick={onDeploy}>补充空城市</SjButton>}
      >
        <div className="sj-list">
          {own.length === 0 && <div className="sj-empty">暂无军团。</div>}
          {own.map((troop, index) => row(troop, true, index))}
        </div>
      </SjPanel>
      <SjPanel title={`对方军团（${otherName}）`}>
        <div className="sj-list">
          {other.length === 0 && <div className="sj-empty">暂无军团。</div>}
          {other.map((troop, index) => row(troop, false, index))}
        </div>
      </SjPanel>
    </>
  );
};
