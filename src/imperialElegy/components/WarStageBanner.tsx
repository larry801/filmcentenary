/**
 * The War page's stage header. It prints the same `warOperationState` the fixed
 * turn guide and the seat strip read: who must act, the current budget, the
 * stage's operation and any blocked control's reason with the next legal step.
 * Pure presentation — every rule lives in the engine and `warOperations.ts`.
 */
import React from "react";
import type {ImperialElegyState, Power} from "../types";
import {bi} from "./boardHelpers";
import {ieT} from "./i18n";
import {auFormedForState, seatPowerName} from "./seatNames";
import {EXHAUSTION_CARD} from "../engine/characteristics";
import {
  warNextStepHint,
  warRestrictionText,
  type WarOperationState,
} from "./warOperations";

export interface WarStageBannerProps {
  G: ImperialElegyState;
  warOperation: WarOperationState;
  locale: "en" | "zh_CN";
  t: ReturnType<typeof ieT>;
  warStatusLabel?: string;
}

type WinterState = "done" | "current" | "pending" | "waiting";

const winterSteps = (G: ImperialElegyState): {key: string; en: string; zh: string; state: WinterState}[] => {
  const gw = G.gw;
  const pending = G.pending !== null;
  const resolved = gw?.lastColonialWar !== null && gw?.lastColonialWar !== undefined;
  return [
    {key: "blockade", en: "Blockade", zh: "封锁", state: resolved || pending ? (resolved ? "done" : "pending") : "current"},
    {key: "colonial", en: "Colonial war", zh: "殖民战争", state: resolved ? "done" : pending ? "pending" : "waiting"},
    {key: "next", en: "Next GW turn", zh: "下一大战回合", state: resolved ? "current" : "waiting"},
  ];
};

export const WarStageBanner = ({G, warOperation, locale, t, warStatusLabel}: WarStageBannerProps) => {
  const {kind, stage, responsible, budget, specialImpulse} = warOperation;
  const say = (en: string, zh: string) => bi(locale, en, zh);
  const name = (power: Power) => seatPowerName(t, power, locale, auFormedForState(G));
  // A fixed-aim card (Bismarck, Aux Armes, Russo-Turkish Wars, Jihad) plants the aim
  // with the card: the stage reads as defense preparation straight away (13.2).
  const stageLabel = kind === "limited"
    ? warStatusLabel ?? stage
    : stage === "gwPlanning" ? t.phases.gwPlanning
      : stage === "gwManeuver" ? t.phases.gwManeuver
        : stage === "gwWinter" ? t.phases.gwWinter : stage;
  const fixedAim = kind === "limited" && stage === "warAim" && warOperation.declarationCard !== null;
  let guide: string;
  if (kind === "limited") {
    if (stage === "warAim") guide = fixedAim
      ? say("This card fixes the war aim; alliances and defense preparation follow.", "该牌已固定战争目的；接下来处理结盟与防守准备。")
      : say("Choose the war aim and objectives, then settle alliances.", "选择战争目的与目标，然后处理结盟。");
    else if (stage === "alliance") guide = responsible !== null && G.war && responsible === G.war.defender && G.war.defenderSetupDone === false
      ? say("Defense preparation, in printed order: 13.7 budget cards, 14.0 called allies, then the mandatory 14.2 alliance shift; finish defense setup only after the shift is settled.", "防守准备按印刷顺序：13.7 预算牌、14.0 召集盟友，然后是必做的 14.2 同盟转换；转换确定后才能完成防守准备。")
      : say("Alliances are settled: the attacker advances to the maneuver step.", "结盟已完成：由进攻方推进到机动阶段。");
    else if (stage === "maneuver") guide = say("Maneuver: the current seat spends war CP on the map; pass when the printed rules allow.", "机动：当前行动方在地图上使用战争 CP；符合规则时可停牌。");
    else if (stage === "victory") guide = say("War ends: surrender, peace offers, victory classification, treaty choices and demobilization.", "战争结束：处理投降、议和、胜负判定、条约选择和复员。");
    else guide = say("The war is concluding.", "战争正在收尾。");
  } else if (kind === "greatwar") {
    if (stage === "gwPlanning") guide = say("Planning: adjust impulse order, transfer CP, reveal or give combat cards; then start the Great War maneuver.", "计划：调整行动顺序、转移预算、公开或赠送战斗牌；然后开始大战机动。");
    else if (stage === "gwManeuver") guide = say("Maneuver: march, rail, draft, deploy, refit, elite corps and land/naval battles.", "机动：行军、铁路、征召、部署、整补、精英军团及海陆战斗。");
    else if (stage === "gwWinter") guide = say("Winter resolves automatically; a player decision appears here when one is needed.", "冬季自动结算；需要玩家决策时会在此直接提示。");
    else guide = say("The Great War is resolving.", "大战正在结算。");
  } else {
    guide = "";
  }
  const restriction = warOperation.restrictions[0];
  const reason = restriction === undefined ? undefined : warRestrictionText(locale, restriction.restriction);
  const next = warNextStepHint(locale, warOperation);
  // Special impulses are printed budgets and mandatory events, not a second gate.
  let special: string | null = null;
  if (kind === "limited" && G.flags.italyImpulse === true) {
    special = say("Acting for Italy with Italy's own war budget.", "正在代意大利行动，使用意大利自己的战争预算。");
  } else if (kind === "greatwar") {
    if (G.gw?.neutralImpulses !== undefined) special = say("Neutral event impulse: play a Great War event or keep the card.", "中立事件行动轮：打出大战事件或保留卡牌。");
    else if (G.gw?.impulse?.bonusPending === true) special = say("Card bonus: choose a different action.", "卡牌奖励：选择另一种行动。");
    else if (G.gw !== null && G.gw !== undefined && G.gw.order[G.turnIndex] === "bonus") special = say("Bonus impulse: the active power chooses an allied power to act.", "奖励行动轮：由当前行动方选择一位盟友行动。");
    else if (G.activePower && G.powers[G.activePower]?.gwCard === EXHAUSTION_CARD) special = say("Exhaustion must be played before the impulse can end.", "必须打出「精疲力竭」才能结束行动轮。");
    else if (specialImpulse === "US") special = say("Acting for the United States with the US budget.", "正在代美国行动，使用美国预算。");
    else if (specialImpulse === "IT") special = say("Acting for Italy with the Italian budget.", "正在代意大利行动，使用意大利预算。");
  }
  const winter = kind === "greatwar" && stage === "gwWinter";
  return (
    <section className="ie-war-stage" data-testid="ie-war-stage" data-kind={kind} data-stage={stage}
      data-responsible={responsible ?? undefined} data-budget={budget ?? undefined}
      aria-label={say("War stage", "战争阶段")}>
      <div className="ie-war-stage-head">
        <strong>{stageLabel}</strong>
        {responsible !== null && (
          <span className="ie-war-stage-actor" data-testid="ie-war-responsible">
            {say("Responsible", "责任方")}: {name(responsible)}
          </span>
        )}
        {budget !== null && (
          <span className="ie-war-stage-budget" data-testid="ie-war-stage-budget">
            {say("War CP", "战争 CP")} {budget}
          </span>
        )}
        {specialImpulse !== null && (
          <span className="ie-war-stage-major" data-testid="ie-war-special-budget">
            {specialImpulse === "US" ? say("US", "美国") : say("IT", "意大利")}
          </span>
        )}
      </div>
      <p className="ie-war-stage-guide">{guide}</p>
      {special !== null && <p className="ie-war-stage-special" data-testid="ie-war-special">{special}</p>}
      {G.pending !== null && G.pending.power !== undefined && (
        <p className="ie-war-stage-pending" data-testid="ie-war-stage-pending">
          {say("Decision required from", "待决：")} {name(G.pending.power)}
        </p>
      )}
      {reason !== undefined && (
        <p className="ie-war-stage-restriction" data-testid="ie-war-restriction" role="status">
          {reason} {next}
        </p>
      )}
      {winter && (
        <ol className="ie-gw-winter-progress" data-testid="ie-gw-winter-progress">
          {winterSteps(G).map((entry) => (
            <li key={entry.key} data-step={entry.key} data-state={entry.state}>
              {say(entry.en, entry.zh)}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
};
