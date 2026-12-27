/**
 * The Alliance Track and the MPIT matrix: a rail page on a desktop (the archive's
 * "轨道" tab, beside Orders, War and the Log) and a sheet over the map on a phone,
 * whose dock cannot hold a seventh tab. One body, one host each, so the 1 CP gate,
 * the confirmation preference and the refusal toast have one owner either way.
 *
 * Presentation only: the track layout is `allianceTrackModel` (a pure read), and
 * the matrix is `MpitMatrix` — the 18 buttons 8.0 places a marker with. Before the
 * Great War the five printed boxes hold the powers' chits; the outbreak resolves the
 * track into `G.gw`'s rosters (25.1), so the block switches to those and the matrix
 * turns read-only.
 *
 * The Alliance Track leads both ways: it is the first column of the panel (top
 * left, and first in the DOM for a screen reader) and the larger block, because
 * the reader's question — "which box is everyone in?" — is the one the printed
 * board answers first.
 */
import React from "react";
import type {AllianceBox, ImperialElegyState, Power} from "../types";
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
  /**
   * Closes the overlay: a phone's sheet has no outside press to spare. Omitted on
   * the rail, whose archive column draws its own close and whose body has no
   * header to print.
   */
  onClose?: () => void;
}

const TRACKS = ["te", "ta", "neutral"] as const;

/** The printed box's two words: its step, then the alliance it joins. */
const BOX_WORDS: Record<AllianceBox, {step: {en: string; zh: string}; side: {en: string; zh: string}; tone: string}> = {
  taCommitted: {
    step: {en: "Committed", zh: "承诺"},
    side: {en: "Triple Alliance", zh: "同盟国"},
    tone: "ta",
  },
  taAligned: {
    step: {en: "Aligned", zh: "倾向"},
    side: {en: "Triple Alliance", zh: "同盟国"},
    tone: "ta",
  },
  neutral: {
    step: {en: "", zh: ""},
    side: {en: "Neutral", zh: "中立"},
    tone: "neutral",
  },
  teAligned: {
    step: {en: "Aligned", zh: "倾向"},
    side: {en: "Triple Entente", zh: "协约国"},
    tone: "te",
  },
  teCommitted: {
    step: {en: "Committed", zh: "承诺"},
    side: {en: "Triple Entente", zh: "协约国"},
    tone: "te",
  },
};

export const TracksPanel = ({G, locale, t, viewer, auFormed, mpit, onClose}: TracksPanelProps) => {
  const model = allianceTrackModel(G);
  const seatLabel = (power: Power) => seatPowerName(t, power, locale, auFormed);

  return (
    <div className="ie-tracks" data-testid="ie-tracks">
      {/* A sheet prints its own title and close chip; the rail page is a body under
          the archive's tab strip, so it draws neither. */}
      {onClose !== undefined && (
        <div className="ie-tracks-head">
          <span className="ie-map-menu-title">{bi(locale, "Tracks", "轨道")}</span>
          <button type="button" className="ie-view-chip" data-testid="ie-tracks-close"
            aria-label={bi(locale, "Close the tracks", "关闭轨道")} onClick={onClose}>
            {bi(locale, "Close", "关闭")}
          </button>
        </div>
      )}

      <div className="ie-tracks-grid">
        {/* The printed track leads: first in the DOM and the wider column. */}
        <section className="ie-tracks-section ie-tracks-alliance" data-testid="ie-tracks-alliance"
          aria-label={bi(locale, "Alliance track", "同盟轨")}>
          <span className="ie-tracks-title" data-testid="ie-tracks-alliance-title">
            {bi(locale, "Alliance track", "同盟轨")}
          </span>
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
              {model.groups.map((group) => {
                const words = BOX_WORDS[group.box];
                const step = bi(locale, words.step.en, words.step.zh);
                const sideName = bi(locale, words.side.en, words.side.zh);
                return (
                  <div
                    key={group.box}
                    className={`ie-tracks-box ${words.tone}${group.powers.length > 0 ? " held" : ""}`}
                    data-testid={`ie-tracks-box-${group.box}`}
                    title={`${allianceBoxLabel(locale, group.box)}: ${group.powers.length === 0
                      ? bi(locale, "empty", "空")
                      : group.powers.map(seatLabel).join(", ")}`}
                  >
                    {step !== "" && <span className="ie-tracks-box-step">{step}</span>}
                    <span className="ie-tracks-box-side">{sideName}</span>
                    <span className="ie-tracks-box-chits">
                      {group.powers.length === 0
                        ? <span className="ie-tracks-box-empty" aria-hidden="true">·</span>
                        : group.powers.map((power) => (
                          <i key={power} className={`ie-tracks-chit ie-power-pip-${power.toLowerCase()}`}
                            data-testid={`ie-tracks-chit-${power}`} title={seatLabel(power)}>
                            <span aria-hidden="true">{power}</span>
                            <span className="ie-sr-only">{seatLabel(power)}</span>
                          </i>
                        ))}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
          {/* 8.5: a unified Italy prints its own chit; its MPIT column is its own. */}
          {model.italy !== null && (
            <div className="ie-tracks-italy" data-testid="ie-tracks-italy">
              <i className="ie-tracks-chit ie-power-pip-it" aria-hidden="true"><span>IT</span></i>
              <b>{bi(locale, "Italy", "意大利")}</b>
              <span>{allianceBoxLabel(locale, model.italy.box)}</span>
              <span className="ie-tracks-italy-mpit">
                {TRACKS.map((track) => <span key={track}>{mpitTrackLabel(t, track)} {model.italy!.mpit[track]}</span>)}
              </span>
            </div>
          )}
        </section>

        <section className="ie-tracks-section ie-tracks-matrix" data-testid="ie-tracks-mpit"
          aria-label={bi(locale, "Major Power Influence Track", "大国影响力轨")}>
          <span className="ie-tracks-title">{t.mpit}</span>
          {mpit.canAct
            ? <IEBadge tone={viewer !== null ? viewer.toLowerCase() : "default"}>{bi(locale, "1 CP per marker", "每标记 1 CP")}</IEBadge>
            : null}
          <MpitMatrix {...mpit}/>
        </section>
      </div>
    </div>
  );
};
