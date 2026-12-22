/**
 * The map's tracks overlay: the printed Alliance Track on one side and the MPIT
 * matrix on the other, so a reader checks "who stands where" and places 8.0's
 * marker without leaving the map or switching an archive page.
 *
 * Presentation only: the track layout is `allianceTrackModel` (a pure read), and
 * the matrix is `MpitMatrix` — the same 18 buttons, 1 CP gate and confirmation
 * preference the archive page used to print. Before the Great War the five printed
 * boxes hold the powers' chits; the outbreak resolves the track into `G.gw`'s
 * rosters (25.1), so the block switches to those and the matrix turns read-only.
 */
import React from "react";
import type {ImperialElegyState, Power} from "../types";
import {IEBadge} from "./theme";
import {bi, allianceBoxLabel} from "./boardHelpers";
import {seatPowerName} from "./seatNames";
import {ieT} from "./i18n";
import {MpitMatrix, mpitTrackLabel, type MpitMatrixProps} from "./MpitMatrix";
import {allianceTrackModel} from "./allianceTrack";

export interface TracksPanelProps {
  G: ImperialElegyState;
  locale: "en" | "zh_CN";
  t: ReturnType<typeof ieT>;
  viewer: Power | null;
  auFormed: boolean;
  /** The MPIT matrix's own props (phase gate, CP, moves, confirmation). */
  mpit: MpitMatrixProps;
  /** Closes the overlay: a phone's sheet has no outside press to spare. */
  onClose: () => void;
}

const TRACKS = ["te", "ta", "neutral"] as const;

export const TracksPanel = ({G, locale, t, viewer, auFormed, mpit, onClose}: TracksPanelProps) => {
  const model = allianceTrackModel(G);
  const seatLabel = (power: Power) => seatPowerName(t, power, locale, auFormed);

  return (
    <div className="ie-tracks" data-testid="ie-tracks">
      <div className="ie-tracks-head">
        <span className="ie-map-menu-title">{bi(locale, "Tracks", "轨道")}</span>
        <button type="button" className="ie-view-chip" data-testid="ie-tracks-close"
          aria-label={bi(locale, "Close the tracks", "关闭轨道")} onClick={onClose}>
          {bi(locale, "Close", "关闭")}
        </button>
      </div>
      <section className="ie-tracks-section" data-testid="ie-tracks-alliance"
        aria-label={bi(locale, "Alliance track", "同盟轨")}>
        <span className="ie-map-menu-title">{bi(locale, "Alliance track", "同盟轨")}</span>
        {model.greatWar ? (
          <div className="ie-tracks-rosters" data-testid="ie-tracks-rosters">
            {([
              ["te", bi(locale, "Triple Entente", "协约国"), model.rosters?.te ?? []],
              ["ta", bi(locale, "Triple Alliance", "同盟国"), model.rosters?.ta ?? []],
              ["neutral", bi(locale, "Out of the war", "未参战"), model.rosters?.neutrals ?? []],
            ] as const).map(([side, label, powers]) => (
              <div key={side} className="ie-tracks-roster" data-testid={`ie-tracks-roster-${side}`}>
                <b>{label}</b>
                <span>{powers.length === 0 ? "—" : powers.map(seatLabel).join(", ")}</span>
              </div>
            ))}
          </div>
        ) : (
          <div className="ie-tracks-boxes">
            {model.groups.map((group) => (
              <div
                key={group.box}
                className={`ie-tracks-box${group.box === "neutral" ? " neutral" : ""}${group.powers.length > 0 ? " held" : ""}`}
                data-testid={`ie-tracks-box-${group.box}`}
                title={`${allianceBoxLabel(locale, group.box)}: ${group.powers.length === 0
                  ? bi(locale, "empty", "空")
                  : group.powers.map(seatLabel).join(", ")}`}
              >
                <span className="ie-tracks-box-name">{allianceBoxLabel(locale, group.box)}</span>
                <span className="ie-tracks-box-chits">
                  {group.powers.length === 0
                    ? <span className="ie-tracks-box-empty" aria-hidden="true">·</span>
                    : group.powers.map((power) => (
                      <i key={power} className={`ie-power-pip ie-power-pip-${power.toLowerCase()}`}
                        data-testid={`ie-tracks-chit-${power}`} title={seatLabel(power)}/>
                    ))}
                </span>
              </div>
            ))}
          </div>
        )}
        {/* 8.5: a unified Italy prints its own chit; its MPIT column is its own. */}
        {model.italy !== null && (
          <div className="ie-tracks-italy" data-testid="ie-tracks-italy">
            <i className="ie-power-pip ie-power-pip-it" aria-hidden="true"/>
            <b>{bi(locale, "Italy", "意大利")}</b>
            <span>{allianceBoxLabel(locale, model.italy.box)}</span>
            <span className="ie-tracks-italy-mpit">
              {TRACKS.map((track) => <span key={track}>{mpitTrackLabel(t, track)} {model.italy!.mpit[track]}</span>)}
            </span>
          </div>
        )}
      </section>

      <section className="ie-tracks-section" data-testid="ie-tracks-mpit"
        aria-label={bi(locale, "Major Power Influence Track", "大国影响力轨")}>
        <span className="ie-map-menu-title">{t.mpit}</span>
        {mpit.canAct
          ? <IEBadge tone={viewer !== null ? viewer.toLowerCase() : "default"}>{bi(locale, "1 CP per marker", "每标记 1 CP")}</IEBadge>
          : null}
        <MpitMatrix {...mpit}/>
      </section>
    </div>
  );
};
