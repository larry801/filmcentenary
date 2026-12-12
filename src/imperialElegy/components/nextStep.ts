import {POWERS, type Power} from "../types";
import {canPassWarImpulse, holdsWarImpulse, warAllPassed} from "../engine/limitedWar";
import {negotiatingPowers} from "../engine/negotiation";
import {bi} from "./boardHelpers";
import type {CoreSlice, InteractionSlice, WarSlice} from "./boardSlices";
import {decidingText} from "./i18n";
import {auFormedForState, seatPowerName} from "./seatNames";

export type Destination = "hand" | "orders" | "deals" | "war" | "report" | "decision" | "home" | "goal"
  | {phase: string} | {seat: Power};

export interface NextStep {
  text: string;
  shortcut?: {label: string; to: Destination};
}

export const nextStep = (core: CoreSlice, interaction: InteractionSlice, {isBelligerent}: WarSlice): NextStep => {
  const {G, phase, active, viewer, locale, t, botSeats, pending, battle, war, phaseActions} = core;
  const say = (en: string, zh: string) => bi(locale, en, zh);
  const name = (power: Power) => seatPowerName(t, power, locale, auFormedForState(G)) +
    (botSeats.has(power) ? say(" (bot)", "（机器人）") : "");
  const readOnly = viewer === null ? say("Spectating", "旁观中")
    : core.eliminated ? say("Eliminated", "已淘汰")
    : core.isBotViewer ? say("Bot seat", "机器人席位") : null;
  const info = (text: string): NextStep => ({text});
  const link = (text: string, label: string, to: Destination): NextStep => ({text, shortcut: {label, to}});
  const waiting = (power: Power, text: string): NextStep => {
    if (readOnly) return info(`${readOnly} · ${text}`);
    return core.hotseat && core.isCurrentSeat && core.seatUi.onSwitchSeat && viewer !== power &&
      !botSeats.has(power) && !G.powers[power].eliminated
      ? link(text, say("Switch seat", "切换到该席位"), {seat: power}) : info(text);
  };
  const waitForTurn = (power = active) => waiting(power, say(`Waiting for ${name(power)} to act.`, `等待${name(power)}行动。`));
  const enabled = (key: string) => phaseActions.find((action) => action.key === key && !action.disabled);
  const locate = (key: string, text: string): NextStep => enabled(key)
    ? link(text, say("Find button", "定位按钮"), {phase: key}) : info(text);

  if (G.result || phase === "gameOver") return info(t.gameOver);
  if (!core.connected) return info(say("Disconnected. Waiting to reconnect.", "连接已断开，等待重新连接。"));
  if (pending) {
    if (readOnly || !core.canDecide) return waiting(pending.power, decidingText(name(pending.power), locale));
    return link(`${name(pending.power)} · ${core.pendingKind || t.yourDecision}`, say("Open decision", "打开决策"), "decision");
  }
  if (battle) {
    const sides = `${name(battle.attacker)} → ${battle.defenderNonPlayer ?? name(battle.defender)}`;
    const text = `${sides} · ${say("Battle in progress", "战斗结算中")}`;
    return readOnly ? info(text) : link(text, say("View battle", "查看战斗"), "report");
  }
  const negotiating = phase === "diplomacy" ? negotiatingPowers(G) : [];
  if (negotiating.length) {
    const count = negotiating.length;
    const remaining = say(`${count} ${count === 1 ? "seat is" : "seats are"} still negotiating.`, `还有 ${count} 个席位未结束谈判。`);
    if (!readOnly && enabled("finishNegotiation")) {
      return link(`${remaining} ${say("Make deals or finish negotiating.", "可提出交易或结束谈判。")}`, say("Open deals", "打开谈判"), "deals");
    }
    if (count === 1) return waiting(negotiating[0], `${remaining} ${name(negotiating[0])}`);
    return info(readOnly ? `${readOnly} · ${remaining}` : remaining);
  }
  if (phase === "end" && (readOnly || core.me?.flags.endDone)) {
    const remaining = POWERS.filter((power) => !G.powers[power].eliminated && !G.powers[power].flags.endDone);
    if (remaining.length === 1) return waitForTurn(remaining[0]);
    return info(say(`Waiting for ${remaining.length} seats to finish the turn.`, `等待 ${remaining.length} 个席位结束回合。`));
  }
  if (phase === "gwWinter") return info(say("Winter resolves automatically.", "冬季自动结算。"));
  const warSetup = war && (war.status === "warAim" || war.status === "alliance");
  const actor = war && warSetup ? war.attacker : active;
  if (readOnly || viewer === null) return waitForTurn(actor);
  const own = (text: string) => `${name(viewer)} · ${text}`;
  const orders = (text: string) => link(own(text), say("Open orders", "打开指令"), "orders");
  const hand = (text: string) => link(own(text), say("Open hand", "打开手牌"), "hand");
  const openWar = (text: string) => link(own(text), say("Open war", "打开战局"), "war");
  if (core.homeChoice) return link(own(t.chooseHome), say("View cards", "查看牌张"), "home");
  if (core.goalChoice) return link(own(t.chooseGoalTitle), say("View goals", "查看目标"), "goal");
  if (interaction.chooser) return info(own(say("Choose an action for this space.", "为该空间选择行动。")));
  if (interaction.modePill && core.canAct) {
    return info(own(`${interaction.modePill.label} · ${say("Select a highlighted space.", "请选择地图上的高亮空间。")}`));
  }
  if (phase === "prep" && enabled("finishPrep")) {
    return core.choiceKinds.optional
      ? orders(say("Discard for stability or press Ready.", "可弃牌换稳定，也可直接点「准备完毕」。"))
      : locate("finishPrep", own(say("Press Ready to finish preparation.", "点「准备完毕」结束准备。")));
  }
  if (phase === "diplomacy") {
    if (enabled("endDiplomacy")) return locate("endDiplomacy", own(t.endDiplomacy));
    return waiting(active, say(`Talks ended. Waiting for ${name(active)} to finish diplomacy.`, `谈判已结束，等待${name(active)}完成外交。`));
  }
  if (phase === "end" && enabled("endPhaseTurn")) return locate("endPhaseTurn", own(t.continue));
  if (phase === "action" && core.canAct) {
    const budget = core.cpBudget();
    const grant = core.freeGrantTotal;
    if (grant > 0) return orders(say(`${budget} CP + ${grant} event CP. Choose an eligible action.`, `普通 CP ${budget} 点，事件赠予 CP ${grant} 点。请选择可用行动。`));
    if (budget > 0) return orders(say(`${budget} CP left. Pick a space and an action.`, `剩余 ${budget} 点 CP。请选择空间与行动。`));
    if (core.actedThisImpulse) return locate("pass", own(say("No CP left. End impulse.", "CP 已用尽，请结束行动轮。")));
    if (enabled("pass")) return locate("pass", own(say("You may pass or play a card.", "可停牌或出牌。")));
    return hand(say("Play a card for CP or its event. You cannot pass yet.", "请出牌获取 CP 或触发事件。当前不能停牌。"));
  }
  if (phase === "wartime" && war && isBelligerent) {
    if (warSetup) return openWar(viewer === war.attacker ? say("Review war aims and alliances, then start maneuver.", "确认战争目标与联盟，再开始机动。")
      : say(`Review war options while ${name(actor)} prepares.`, `${name(actor)}正在准备，可查看参战选项。`));
    if (war.status === "maneuver" && warAllPassed(war)) return openWar(t.resolveWar);
    if (canPassWarImpulse(G, viewer) && !war.passed.includes(viewer)) {
      return openWar(war.status === "maneuver" && core.cpBudget() > 0
        ? say(`Spend war CP or pass (${core.cpBudget()} CP left).`, `可使用战争预算或战争停牌（剩余 ${core.cpBudget()} CP）。`)
        : t.passWar);
    }
    if (holdsWarImpulse(G, viewer)) return openWar(t.phases.wartime);
  }
  if (phase === "gwPlanning" && enabled("endGwPlanning")) return openWar(say("Review war budgets, then start maneuver.", "查看战争预算，再开始大战机动。"));
  if (phase === "gwManeuver" && core.isActive) {
    if (G.gw?.neutralImpulses) return hand(say("Play your GW event or keep the card and end impulse.", "可打出大战事件，或保留卡牌并结束行动轮。"));
    switch (core.gwImpulseProblem) {
      case "mustAct": return orders(say("Spend 1 war CP on an action before passing.", "必须先花 1 点战争预算执行行动。"));
      case "bonusPending": return orders(say("Card bonus. Take a different action, excluding land battles.", "卡牌奖励：执行一次不同的非陆战行动。"));
      case "exhaustion": return hand(say("You must play Exhaustion.", "必须打出「精疲力竭」。"));
      case null: return locate("gwPass", own(core.gwImpulseActed ? t.endImpulse : say("You may pass this impulse.", "本行动轮可以停牌。")));
      default: return info(core.phaseActions.find((action) => action.key === "gwPass")?.title ?? t.phases.gwManeuver);
    }
  }
  return waitForTurn(actor);
};
