import React from "react";
import {spaceLabel} from "../constant/spaces";
import type {PacificationReport} from "../types";
import {bi} from "./boardHelpers";
import type {IELocale, IEStrings} from "./i18n";
import {Modal} from "./Modal";
import {engineReasonText} from "./reasonText";
import {seatPowerName} from "./seatNames";

interface PacificationResultModalProps {
  report: PacificationReport;
  locale: IELocale;
  t: IEStrings;
  auFormed: boolean;
  onClose: () => void;
}

export const PacificationResultModal = ({report, locale, t, auFormed, onClose}: PacificationResultModalProps) => {
  const {power, space, cost, dice, markerBefore, navalBonus, total, target, success, markerAfter} = report;
  const automatic = report.automatic === true;
  const bonus = total - dice[0] - dice[1];
  const targetName = target === 12 ? bi(locale, "Graveyard of Empires", "帝国坟场")
    : target === 11 ? bi(locale, "Boers", "布尔人") : bi(locale, "Target", "目标值");
  return (
    <Modal
      open dismissible locale={locale}
      title={`${bi(locale, "Pacification result", "绥靖结果")} · ${spaceLabel(space, locale)}`}
      onClose={onClose}
      testId="ie-pacification-modal"
      closeTestId="ie-pacification-close"
      className="ie-pacification-modal"
      footer={(
        <button type="button" className="ie-btn primary" data-testid="ie-pacification-dismiss" onClick={onClose}>
          {bi(locale, "Got it", "知道了")}
        </button>
      )}
    >
      <section className="ie-pacification-result">
        <header>
          <strong>{seatPowerName(t, power, locale, auFormed)} · {cost} CP</strong>
          <strong className={success ? "is-hit" : "is-miss"}>
            {success ? bi(locale, "Pacification succeeded", "绥靖成功") : bi(locale, "Pacification failed", "绥靖失败")}
          </strong>
        </header>
        <div>
          {automatic
            ? bi(locale, "Automatic success (bot seat) — no dice rolled", "自动成功（机器人席位）——无需掷骰")
            : <>{bi(locale, "Dice", "掷骰")} {dice.join(" + ")}</>}
          {" · "}{targetName} {target}+
        </div>
        <div>{bi(locale, "Marker", "绥靖标记")} +{markerBefore} · {bi(locale, "Adjacent navy", "邻接海军")} +{navalBonus}</div>
        {report.unitReasons.map(reason => <div key={reason}>{engineReasonText(locale, reason)}</div>)}
        {!automatic && (
          <strong className="ie-pacification-total">
            <span>{bi(locale, "Dice + modifiers", "骰点合计 + 修正")}</span>
            <span>{dice[0] + dice[1]} + {bonus} = {total} {success ? "≥" : "<"} {target}</span>
          </strong>
        )}
        <div>
          {bi(locale, "Pacification marker", "绥靖标记")} {markerBefore} → {markerAfter ?? bi(locale, "removed", "移除")}
          {success && (report.gainedControl ? bi(locale, " · Gained control", " · 获得控制权")
            : bi(locale, " · Retained control", " · 保持控制权"))}
        </div>
        {report.keyChanges.map(({track, before, after}) => <div key={track}>{t[track]} {before} → {after}</div>)}
      </section>
    </Modal>
  );
};
