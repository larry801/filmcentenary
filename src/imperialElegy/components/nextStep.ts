import {POWERS, type Power} from "../types";
import {canPassWarImpulse, holdsWarImpulse, warAllPassed} from "../engine/limitedWar";
import {negotiatingPowers} from "../engine/negotiation";
import {actionHints} from "./actionHints";
import {bi} from "./boardHelpers";
import type {CoreSlice, InteractionSlice, WarSlice} from "./boardSlices";
import {decidingText} from "./i18n";
import {auFormedForState, seatPowerName} from "./seatNames";
import {
  warNextStepHint,
  warOperationState,
  warRestrictionText,
  type WarOperationState,
} from "./warOperations";
import type {PhaseAction} from "./PhaseActions";

export type Destination = "hand" | "orders" | "deals" | "war" | "report" | "decision" | "goal" | {seat: Power};

export interface NextStep {
  status: "acting" | "waiting" | "decision" | "automatic" | "finished";
  actor: Power | null;
  text: string;
  details: string[];
  primary?: PhaseAction;
  shortcut?: {label: string; to: Destination};
  /**
   * The same war state the War page and seat strip read: stage, responsible
   * seat, budget, primary operation and restriction reasons. Absent before a war
   * or Great War starts.
   */
  warOperation?: WarOperationState;
}

export const nextStep = (core: CoreSlice, interaction: InteractionSlice, {isBelligerent}: WarSlice): NextStep => {
  const {G, phase, active, viewer, locale, t, botSeats, pending, battle, war, phaseActions} = core;
  const say = (en: string, zh: string) => bi(locale, en, zh);
  const name = (power: Power) => seatPowerName(t, power, locale, auFormedForState(G)) +
    (botSeats.has(power) ? say(" (bot)", "（机器人）") : "");
  const readOnly = viewer === null ? say("Spectating", "旁观中")
    : core.eliminated ? say("Eliminated", "已淘汰")
    : core.isBotViewer ? say("Bot seat", "机器人席位")
    : !core.isCurrentSeat ? say("Inactive seat", "非当前席位") : null;
  const op = warOperationState(G, viewer);
  const info = (status: NextStep["status"], text: string, actor: Power | null = null, details: string[] = []): NextStep =>
    ({status, actor, text, details, warOperation: op});
  const waiting = (power: Power | null, text: string, details: string[] = []): NextStep => {
    const step = info("waiting", readOnly ? `${readOnly} · ${text}` : text, power, details);
    if (!readOnly && power && core.hotseat && core.seatUi.onSwitchSeat && viewer !== power &&
      !botSeats.has(power) && !G.powers[power].eliminated) {
      step.shortcut = {label: say("Switch seat", "切换席位"), to: {seat: power}};
    }
    return step;
  };
  const waitForTurn = (power: Power) => waiting(power, say(`Waiting for ${name(power)} to act`, `等待${name(power)}行动`));
  const enabled = (key: string) => phaseActions.find(action => action.key === key && !action.disabled);
  const hints = () => actionHints(G, viewer, locale, t).map(hint => hint.text);
  const act = (text: string, primary?: PhaseAction, shortcut?: NextStep["shortcut"], details = hints()): NextStep =>
    ({...info("acting", text, viewer, details), primary, shortcut});
  const warShortcut: NextStep["shortcut"] = {label: say("View war", "查看战局"), to: "war"};
  const warRestrictionLine = (): string[] => {
    const line = warRestrictionText(locale, op.restrictions[0]?.restriction ?? null);
    const hint = warNextStepHint(locale, op);
    return [line, hint].filter((entry): entry is string => entry !== undefined);
  };
  const orders = (text: string) => act(text, undefined, {label: say("Open orders", "打开指令"), to: "orders"});
  const hand = (text: string) => act(text, undefined, {label: say("Open hand", "打开手牌"), to: "hand"});
  const openWar = (text: string, details?: string[]) =>
    act(text, undefined, {label: say("View war", "查看战局"), to: "war"}, details);

  if (G.result || phase === "gameOver") return info("finished", t.gameOver);
  if (!core.connected) return info("waiting", say("Disconnected. Waiting to reconnect.", "连接已断开，等待重新连接。"));
  const review = G.settlementReviews?.[0];
  if (review) {
    const owed = review.required.filter(power => !review.confirmed.includes(power));
    if (viewer && !readOnly && owed.includes(viewer)) return info("decision", say("Review the result", "请核对结算结果"), viewer);
    return waiting(owed.length === 1 ? owed[0] : null, say("Waiting for review", "等待核对结算结果"), owed.map(name));
  }
  if (pending) {
    if (readOnly || !core.canDecide) return waiting(pending.power, decidingText(name(pending.power), locale));
    return {
      ...info("decision", say("Decision required", "有待处理的决策"), pending.power, [core.pendingKind || t.yourDecision, ...hints()]),
      shortcut: {label: say("Resolve decision", "处理决策"), to: "decision"},
    };
  }
  if (battle) {
    const sides = `${name(battle.attacker)} → ${battle.defenderNonPlayer ?? name(battle.defender)}`;
    const step = info("automatic", `${sides} · ${say("Battle in progress", "战斗结算中")}`);
    return readOnly ? step : {...step, shortcut: {label: say("View battle", "查看战斗"), to: "report"}};
  }
  const negotiating = phase === "diplomacy" ? negotiatingPowers(G) : [];
  if (negotiating.length) {
    const count = negotiating.length;
    const remaining = say(`${count} ${count === 1 ? "power is" : "powers are"} still negotiating`, `还有 ${count} 个国家正在谈判`);
    const actor = count === 1 ? negotiating[0] : null;
    const names = negotiating.map(name).join(say(", ", "、"));
    if (readOnly || !enabled("finishNegotiation")) {
      return waiting(actor, actor ? say(`${names} is still negotiating`, `${names}正在谈判`) : remaining, [names]);
    }
    return {...act(remaining, undefined, {label: say("Open deals", "打开谈判"), to: "deals"}, [names, ...hints()]), actor};
  }
  if (phase === "end" && (readOnly || core.me?.flags.endDone)) {
    const remaining = POWERS.filter(power => !G.powers[power].eliminated && !G.powers[power].flags.endDone);
    if (!remaining.length) return info("automatic", say("Resolving the turn", "回合结算中"));
    if (remaining.length === 1) return waitForTurn(remaining[0]);
    return waiting(null, say(`Waiting for ${remaining.length} powers to finish the turn`, `等待 ${remaining.length} 个国家结束回合`), remaining.map(name));
  }
  if (phase === "gwWinter") return info("automatic", say("Winter resolves automatically", "冬季自动结算"), null, hints());
  const warSetup = war && (war.status === "warAim" || war.status === "alliance");
  const actor = war && warSetup
    ? war.status === "alliance" && war.defenderSetupDone === false && POWERS.includes(war.defender as Power)
      ? war.defender
      : war.attacker
    : active;
  if (readOnly || viewer === null) return waitForTurn(actor);
  if (core.homeChoice) return act(say("Choose this turn’s home card", "请选择本回合本国牌"), enabled("chooseHomeCard"));
  if (core.goalChoice) return act(t.chooseGoalTitle, undefined, {label: say("View goals", "查看目标"), to: "goal"},
    [say("Continue keeps the first Goal.", "直接继续将保留第一张目标。")]);
  if (interaction.chooser) return info("acting", say("Choose an action for this space", "为该空间选择行动"), viewer);
  if (interaction.modePill && core.canAct) {
    return info("acting", `${interaction.modePill.label} · ${say("Select a highlighted space", "请选择地图上的高亮空间")}`, viewer);
  }
  if (phase === "prep" && enabled("finishPrep")) {
    return core.choiceKinds.optional
      ? act(say("Discard for stability (optional)", "可弃牌换取稳定度"), enabled("finishPrep"),
        {label: say("Open orders", "打开指令"), to: "orders"}, [say("Discard a random card in Orders for +1 stability, or choose Ready to skip.", "在指令页随机弃一张牌可获得 1 点稳定度，或点「准备完毕」跳过。")])
      : act(say("Finish preparation", "完成准备"), enabled("finishPrep"));
  }
  if (phase === "diplomacy") {
    if (enabled("endDiplomacy")) return act(say("Home card chosen", "本国牌已选好"), enabled("endDiplomacy"));
    return waiting(active, say(`Waiting for ${name(active)} to finish diplomacy`, `等待${name(active)}完成外交`));
  }
  if (phase === "end" && enabled("endPhaseTurn")) return act(say("Finish this turn’s settlement", "完成本回合结算"), enabled("endPhaseTurn"));
  if (phase === "action" && core.canAct) {
    const budget = core.cpBudget();
    const grant = core.freeGrantTotal;
    if (grant > 0) return orders(say(`${budget} CP + ${grant} event CP. Choose an action`, `${budget} CP + ${grant} 事件 CP，请选择行动`));
    if (budget > 0) return orders(say(`${budget} CP left. Choose an action`, `剩余 ${budget} CP，请选择行动`));
    if (core.actedThisImpulse) return act(say("Action complete", "本次行动已完成"), enabled("pass"));
    if (enabled("pass") && !core.me?.hand.length) return act(say("No cards left. Pass to continue", "手牌已用完，请停牌"), enabled("pass"), undefined, []);
    return hand(say("Play a card for CP or its event", "出牌获取 CP 或触发事件"));
  }
  if (phase === "wartime" && war && isBelligerent) {
    if (warSetup) {
      const defenderSetupOpen = war.status === "alliance" && POWERS.includes(war.defender as Power)
        && war.defenderSetupDone === false;
      if (viewer !== actor) {
        const todo = defenderSetupOpen
          ? say("finish defense setup", "完成防守准备")
          : war.status === "warAim"
            ? say("set the war aim and objectives", "设定战争目标与目的")
            : say("start maneuver", "开始机动");
        const details = [
          ...warRestrictionLine(),
          ...hints(),
        ];
        return waiting(actor, say(`Waiting for ${name(actor)} to ${todo}`, `等待${name(actor)}${todo}`), details);
      }
      if (defenderSetupOpen) {
        return act(say("Finish defense setup", "完成防守准备"), enabled("finishWarDefense"), warShortcut,
          [...warRestrictionLine(), ...hints()]);
      }
      if (war.status === "alliance") {
        return act(say("All defense choices are settled. Start maneuver", "防守方准备已完成，请开始机动"),
          enabled("startWarManeuver"), warShortcut, [...warRestrictionLine(), ...hints()]);
      }
      return openWar(say("Review war aims and alliances", "确认战争目标与联盟"));
    }
    if (war.status === "victory") {
      return act(t.resolveWar, enabled("resolveWar"), warShortcut, [...warRestrictionLine(), ...hints()]);
    }
    if (war.status === "maneuver" && warAllPassed(war)) {
      return act(t.resolveWar, enabled("resolveWar"), warShortcut, [...warRestrictionLine(), ...hints()]);
    }
    if (canPassWarImpulse(G, viewer)) {
      if (G.powers[viewer].flags.warCpSpentThisImpulse) {
        return act(t.endImpulse, enabled("passWar"), warShortcut, [...warRestrictionLine(), ...hints()]);
      }
      return war.status === "maneuver" && core.cpBudget() > 0
        ? act(say(`${core.cpBudget()} war CP left`, `剩余 ${core.cpBudget()} 战争 CP`),
          enabled("passWar"), warShortcut,
          [say("Spend war CP or pass in War.", "可使用战争预算，或在战局页战争停牌。"), ...hints()])
        : act(t.passWar, enabled("passWar"), warShortcut, [...warRestrictionLine(), ...hints()]);
    }
    if (holdsWarImpulse(G, viewer)) {
      return act(say("Spend 1 war CP", "请使用 1 点战争 CP"), undefined,
        {label: say("Open orders", "打开指令"), to: "orders"},
        [...warRestrictionLine(), ...hints()]);
    }
  }
  if (phase === "gwPlanning" && enabled("endGwPlanning")) {
    return act(say("Review war budgets, then start the Great War maneuver", "确认战争预算后开始大战机动"),
      enabled("endGwPlanning"), warShortcut, [...warRestrictionLine(), ...hints()]);
  }
  if (phase === "gwManeuver" && core.isActive) {
    if (G.gw?.neutralImpulses) return hand(say("Play a GW event or keep the card", "打出大战事件或保留卡牌"));
    switch (core.gwImpulseProblem) {
      case "mustAct":
        return act(say(`${core.cpBudget()} war CP left. Spend 1 CP`, `剩余 ${core.cpBudget()} 战争 CP，请使用 1 CP`),
          undefined, {label: say("Open orders", "打开指令"), to: "orders"},
          [...warRestrictionLine(), ...hints()]);
      case "bonusPending":
        return act(say("Card bonus. Choose a different action", "卡牌奖励：选择另一种行动"),
          undefined, {label: say("Open orders", "打开指令"), to: "orders"},
          [...warRestrictionLine(), ...hints()]);
      case "exhaustion": return hand(say("You must play Exhaustion", "必须打出「精疲力竭」"));
      case null: return act(core.gwImpulseActed ? say("Action complete", "本次行动已完成") : say("You may pass this impulse", "本行动轮可以停牌"), enabled("gwPass"));
      default: return act(t.phases.gwManeuver);
    }
  }
  if (op.kind === "greatwar" && op.stage === "gwManeuver" && viewer !== null && viewer !== active) {
    return waiting(active, say(`Waiting for ${name(active)} to take its Great War impulse`,
      `等待${name(active)}执行大战行动轮`), warRestrictionLine());
  }
  return waitForTurn(actor);
};
