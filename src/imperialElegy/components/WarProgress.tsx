/**
 * The War page's standing progress strip: where the war is in its printed rungs,
 * who is attacking whom, the war aim and its objectives, every belligerent's war
 * budget, and — once the maneuver runs — the initiative order and who has passed.
 *
 * It is public information, printed for every reader (a spectator or a bot seat
 * sees it too), and it is deliberately foldless: these are the facts a player
 * must read without opening `ie-war-report`. It only reads state the engine
 * already keeps (`WarState` plus the model's `warBudgetRows`); it decides
 * nothing, so the report below and the stage banner can never disagree with it.
 */
import React from "react";
import {spaceLabel} from "../constant/spaces";
import {isLoneMinorWar, loneMinorDefender} from "../engine/limitedWar";
import type {ImperialElegyState, Power} from "../types";
import {bi, powerOrMinorLabel} from "./boardHelpers";
import {ieT} from "./i18n";

/** The printed rungs a `WarState.status` can occupy (`done` is archived). */
const STAGES = ["warAim", "alliance", "maneuver", "victory"] as const;

type StageState = "done" | "current" | "waiting";

const stageState = (status: string, index: number): StageState => {
  const current = STAGES.indexOf(status as (typeof STAGES)[number]);
  if (current < 0) return "waiting";
  if (index < current) return "done";
  return index === current ? "current" : "waiting";
};

export interface WarProgressProps {
  war: NonNullable<ImperialElegyState["war"]>;
  locale: "en" | "zh_CN";
  t: ReturnType<typeof ieT>;
  warAimLabel: (aim: string | null) => string;
  /** Every belligerent in declaration order, already filtered to player powers. */
  warBudgetRows: Power[];
  /** The live action power, marked as holding the budget in this impulse. */
  active: Power;
  /** Unified Italy acts on its own wallet (`G.flags.italyImpulse`). */
  italian: boolean;
}

export const WarProgress = (props: WarProgressProps) => {
  const {war, locale, t, warAimLabel, warBudgetRows, active, italian} = props;
  const say = (en: string, zh: string) => bi(locale, en, zh);
  const defenderName = isLoneMinorWar(war)
    ? powerOrMinorLabel(t, locale, loneMinorDefender(war))
    : powerOrMinorLabel(t, locale, war.defender);
  const stageLabels: Record<(typeof STAGES)[number], string> = {
    warAim: t.warAim,
    alliance: t.warAlliance,
    maneuver: t.warManeuver,
    victory: t.warVictory,
  };
  const passed = [
    ...war.passed.map((power) => t.seats[power]),
    ...(war.italyPassed === true ? [say("Italy", "意大利")] : []),
  ];
  return (
    <section
      className="ie-war-progress"
      data-testid="ie-war-progress"
      data-stage={war.status}
      aria-label={say("War progress", "战争进展")}
    >
      <ol className="ie-war-progress-stages" data-testid="ie-war-progress-stages">
        {STAGES.map((stage, index) => (
          <li
            key={stage}
            data-testid={`ie-war-progress-stage-${stage}`}
            data-state={stageState(war.status, index)}
            aria-current={stageState(war.status, index) === "current" ? "step" : undefined}
          >
            {stageLabels[stage]}
          </li>
        ))}
      </ol>
      <div className="ie-war-progress-sides" data-testid="ie-war-progress-sides">
        <span className="ie-war-progress-side">{t.seats[war.attacker]}</span>
        {war.attackerAllies.length > 0 && (
          <span className="ie-war-progress-ally">+{war.attackerAllies.map((p) => t.seats[p]).join("/")}</span>
        )}
        <span className="ie-war-progress-arrow" aria-hidden="true">→</span>
        <span className="ie-war-progress-side" data-testid="ie-war-progress-defender">{defenderName}</span>
        {war.defenderAllies.length > 0 && (
          <span className="ie-war-progress-ally">+{war.defenderAllies.map((p) => t.seats[p]).join("/")}</span>
        )}
      </div>
      <div className="ie-war-progress-facts">
        <span className="ie-war-progress-fact" data-testid="ie-war-progress-aim">
          <b>{t.warAim}</b> {warAimLabel(war.warAim)}
        </span>
        <span className="ie-war-progress-fact" data-testid="ie-war-progress-objectives">
          <b>{t.objectives}</b>{" "}
          {war.objectives.length === 0 ? "—" : war.objectives.map((id) => spaceLabel(id, locale)).join(", ")}
        </span>
      </div>
      <div className="ie-war-budgets ie-war-progress-budgets" data-testid="ie-war-progress-budgets">
        {warBudgetRows.map((power) => (
          <span
            key={power}
            className={!italian && power === active ? "active" : undefined}
            data-testid={`ie-war-progress-budget-${power}`}
          >
            {t.seats[power]} {war.budgets[power] ?? 0}
          </span>
        ))}
        {war.italyBudget !== undefined && !war.italyKnockedOut && (
          <span className={italian ? "active" : undefined} data-testid="ie-war-progress-budget-IT">
            {say("Italy", "意大利")} {war.italyBudget}
          </span>
        )}
      </div>
      {war.status === "maneuver" && (
        <div className="ie-war-progress-order">
          {war.initiative.length > 0 && (
            <span className="ie-war-progress-fact" data-testid="ie-war-progress-initiative">
              <b>{say("Initiative", "先手")}</b>{" "}
              {war.initiative.map((power, index) => (
                <React.Fragment key={power}>
                  {index > 0 ? " → " : ""}
                  <span data-current={power === active ? "true" : undefined}>{t.seats[power]}</span>
                </React.Fragment>
              ))}
            </span>
          )}
          <span className="ie-war-progress-fact" data-testid="ie-war-progress-passed">
            <b>{say("Passed", "已停牌")}</b> {passed.length === 0 ? "—" : passed.join(", ")}
          </span>
        </div>
      )}
    </section>
  );
};
