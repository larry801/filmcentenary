import {POWERS, type BattleState, type Power} from "../types";
import {canPassWarImpulse, holdsWarImpulse, warAllPassed} from "../engine/limitedWar";
import {EXHAUSTION_CARD} from "../engine/characteristics";
import {cpChainLastCard} from "../engine/economy";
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
  /**
   * What the wait is actually about when the seat in front is not the one to act:
   * a pending decision owned by another seat, the war stage's responsible todo, or
   * its Great War impulse. Naming the concrete todo keeps a bot turn or a hotseat
   * hand-off from reading as "waiting for someone".
   */
  const waitingTodo = (power: Power): string | null => {
    if (pending !== null && pending.power === power) {
      return core.pendingKind ?? say("decide the pending item", "处理待决事项");
    }
    if (war !== null && war.status === "victory") return say("settle the war and choose the treaty", "结算战争并选择条约");
    if (war !== null && war.status === "maneuver" && warAllPassed(war)) {
      return say("resolve the war after every belligerent passed", "交战方全部停牌后结算战争");
    }
    if (op.kind === "limited" && op.stage === "warAim") return say("set the war aim and objectives", "设定战争目的与目标");
    if (op.kind === "limited" && op.stage === "alliance") {
      // 12.17.2: 14.2's alliance shift is mandatory; the setup cannot close first.
      if (war?.defenderShift?.choice === true) {
        return say("choose the defender's alliance box (8.2)", "为防守方选择同盟框（8.2）");
      }
      return op.defenderSetupOpen
        ? say("finish defense setup", "完成防守准备")
        : say("start maneuver", "开始机动");
    }
    if (op.kind === "limited" && op.stage === "maneuver") return say("take the war impulse", "执行战争行动轮");
    if (phase === "gwPlanning") return say("finish the Great War planning", "完成大战计划");
    if (phase === "gwManeuver") return say("take the Great War impulse", "执行大战行动轮");
    if (phase === "prep") return say("finish preparation", "完成准备");
    if (phase === "diplomacy") return say("finish diplomacy", "完成外交");
    if (phase === "end") return say("finish this turn's settlement", "完成本回合结算");
    return null;
  };
  const waitForTurn = (power: Power) => {
    // A spectator, bot seat or inactive hotseat seat is told who acts and what the
    // stage is about, but never the owner's operation: "start maneuver" on the
    // public "Spectating" line read like the reader had a control to press.
    const readText = () => {
      if (op.kind === "limited") {
        if (op.stage === "warAim") return say(`Waiting for ${name(power)} to set the war aim`, `等待${name(power)}设定战争目的`);
        if (op.stage === "alliance") {
          if (war?.defenderShift?.choice === true) {
            return say(`Waiting for ${name(power)} to choose its alliance box`, `等待${name(power)}选择同盟框`);
          }
          return op.defenderSetupOpen
            ? say(`Waiting for ${name(power)} to finish defense setup`, `等待${name(power)}完成防守准备`)
            : say(`Waiting for ${name(power)} to move on to the next step`, `等待${name(power)}推进下一步`);
        }
        if (op.stage === "maneuver") {
          return op.allPassed
            ? say("Waiting for the war to be resolved", "等待结算战争")
            : say(`Waiting for ${name(power)}'s war impulse`, `等待${name(power)}执行战争行动轮`);
        }
        if (op.stage === "victory") return say("Waiting for the war to be resolved", "等待结算战争");
      }
      if (op.kind === "greatwar") {
        if (op.stage === "gwPlanning") return say(`Waiting for ${name(power)}'s Great War planning`, `等待${name(power)}完成大战计划`);
        if (op.stage === "gwManeuver") return say(`Waiting for ${name(power)}'s Great War impulse`, `等待${name(power)}执行大战行动轮`);
      }
      const todo = waitingTodo(power);
      return todo === null
        ? say(`Waiting for ${name(power)} to act`, `等待${name(power)}行动`)
        : say(`Waiting for ${name(power)} to ${todo}`, `等待${name(power)}${todo}`);
    };
    if (readOnly) return waiting(power, readText());
    const todo = waitingTodo(power);
    const bot = botSeats.has(power);
    const text = todo === null
      ? say(`Waiting for ${name(power)} to act`, `等待${name(power)}行动`)
      : say(`Waiting for ${name(power)} to ${todo}`, `等待${name(power)}${todo}`);
    const step = waiting(power, text);
    if (bot && op.kind !== "none") step.details = [...step.details, say("A bot seat is acting; the board advances on its own.", "机器人席位正在行动，棋盘会自动推进。")];
    return step;
  };
  const enabled = (key: string) => phaseActions.find(action => action.key === key && !action.disabled);
  const hints = () => actionHints(G, viewer, locale, t).map(hint => hint.text);
  const act = (text: string, primary?: PhaseAction, shortcut?: NextStep["shortcut"], details = hints()): NextStep =>
    ({...info("acting", text, viewer, details), primary, shortcut});
  const warShortcut: NextStep["shortcut"] = {label: say("View war", "查看战局"), to: "war"};
  /**
   * 26.3 / 27.2: the Great War's special impulses are printed budgets and mandatory
   * events, not a second gate. The same sentence the War page's stage header prints,
   * so the guide and the stage never disagree about whose budget is in play.
   */
  const gwSpecialLine = (): string | null => {
    if (G.gw?.neutralImpulses !== undefined) return say("Neutral event impulse: play a Great War event or keep the card.", "中立事件行动轮：打出大战事件或保留卡牌。");
    if (G.gw?.impulse?.bonusPending === true) return say("Card bonus: choose a different action.", "卡牌奖励：选择另一种行动。");
    if (G.gw !== null && G.gw !== undefined && G.gw.order[G.turnIndex] === "bonus") return say("Bonus impulse: the active power chooses an allied power to act.", "奖励行动轮：由当前行动方选择一位盟友行动。");
    if (G.activePower && G.powers[G.activePower]?.gwCard === EXHAUSTION_CARD) return say("Exhaustion must be played before the impulse can end.", "必须打出「精疲力竭」才能结束行动轮。");
    if (op.specialImpulse === "US") return say("Acting for the United States with the US budget.", "正在代美国行动，使用美国预算。");
    if (op.specialImpulse === "IT") return say("Acting for Italy with the Italian budget.", "正在代意大利行动，使用意大利预算。");
    return null;
  };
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
    const kind = battle.kind === "naval" ? say("Naval battle", "海战") : say("Land battle", "陆战");
    // 32.0: a battle runs support → combat cards → roll → losses → retreat/advance.
    // Name the step the players are asked to resolve so the guide explains it.
    const stepLabel: Record<BattleState["stage"], [string, string]> = {
      support: ["support", "支援"],
      cards: ["combat cards", "战斗牌"],
      roll: ["battle roll", "战斗掷骰"],
      lossesAttack: ["attacker losses", "进攻方损失"],
      lossesDefense: ["defender losses", "防守方损失"],
      retreat: ["retreat", "撤退"],
      advance: ["advance", "推进"],
      done: ["drafting the report", "核对战报"],
    };
    const [en, zh] = stepLabel[battle.stage] ?? ["battle", "战斗"];
    const step = info("automatic",
      `${sides} · ${kind} · ${say(`Battle in progress: ${en}`, `战斗结算中：${zh}`)}`);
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
    ? war.status === "alliance" && op.defenderSetupOpen
      ? war.defender
      : war.attacker
    : active;
  const hold = viewer !== null && holdsWarImpulse(G, viewer);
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
    if (viewer !== null && cpChainLastCard(G, viewer) !== null) {
      return hand(say(
        "Last card in hand — play it with the CP chain so the chained CP is not discarded",
        "手牌只剩最后一张——请用 CP 链打出它，避免 CP 链作废",
      ));
    }
    return hand(say("Play a card for CP or its event", "出牌获取 CP 或触发事件"));
  }
  if (phase === "wartime" && war && isBelligerent) {
    if (warSetup) {
      const defenderSetupOpen = war.status === "alliance" && op.defenderSetupOpen;
      if (viewer !== actor) {
        const todo = war.status === "alliance" && war.defenderShift?.choice === true
          ? say("choose its alliance box (8.2)", "选择同盟框（8.2）")
          : defenderSetupOpen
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
      // 13.2: a fixed-aim card (Bismarck, Aux Armes, Russo-Turkish Wars, Jihad) fixes
      // the aim and objectives when it is played, so the attacker goes straight to
      // the alliance step's maneuver start instead of picking an aim.
      if (war.status === "warAim" && op.declarationCard !== null) {
        return act(say("This card fixes the war aim. Start maneuver", "该牌已固定战争目的，请开始机动"),
          enabled("startWarManeuver"), warShortcut, [...warRestrictionLine(), ...hints()]);
      }
      if (defenderSetupOpen) {
        // 12.17.2: the mandatory 14.2 shift comes before the setup closes, so this is
        // an acting step whose answer is on the War page, not the (disabled) finish
        // button.
        if (war.defenderShift?.choice === true) {
          return act(say("Choose the defender's alliance box (8.2)", "为防守方选择同盟框（8.2）"),
            undefined, warShortcut, [...warRestrictionLine(), ...hints()]);
        }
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
    if (war.status === "maneuver" && hold && canPassWarImpulse(G, viewer)) {
      if (G.powers[viewer].flags.warCpSpentThisImpulse) {
        return act(t.endImpulse, enabled("passWar"), warShortcut, [...warRestrictionLine(), ...hints()]);
      }
      // 15.0: the holder of a live impulse that still has war CP left may spend it on
      // the map; the pass stays available so a seat with nothing to spend can end.
      if (core.cpBudget() > 0) {
        return act(say(`${core.cpBudget()} war CP left`, `剩余 ${core.cpBudget()} 战争 CP`),
          enabled("passWar"), warShortcut,
          [say("Spend war CP or pass in War.", "可使用战争预算，或在战局页战争停牌。"), ...hints()]);
      }
      return act(t.passWar, enabled("passWar"), warShortcut, [...warRestrictionLine(), ...hints()]);
    }
    if (war.status === "maneuver" && hold) {
      // The impulse holder still owes a war action: 15.2's budget ladder.
      return act(say("Spend 1 war CP", "请使用 1 点战争 CP"), undefined,
        {label: say("Open orders", "打开指令"), to: "orders"},
        [...warRestrictionLine(), ...hints()]);
    }
    if (war.status === "maneuver") {
      // Not this seat's impulse (or it already passed): name the next holder and the
      // impulse order so waiting is explicit and the next seat can be handed over.
      return waiting(active, say(`Waiting for ${name(active)}'s war impulse`,
        `等待${name(active)}执行战争行动轮`), [...warRestrictionLine(), ...hints()]);
    }
  }
  if (phase === "gwPlanning" && enabled("endGwPlanning")) {
    return act(say("Review war budgets, then start the Great War maneuver", "确认战争预算后开始大战机动"),
      enabled("endGwPlanning"), warShortcut, [...warRestrictionLine(), ...hints()]);
  }
  if (phase === "gwManeuver" && core.isActive) {
    if (G.gw?.neutralImpulses) return hand(say("Play a GW event or keep the card", "打出大战事件或保留卡牌"));
    // A special impulse names the rewarded action, the neutral impulse or the major
    // power whose budget is being spent (26.3); the guide repeats it before the
    // ordinary impulse problem so the player knows whose CP is in play.
    const special = gwSpecialLine();
    switch (core.gwImpulseProblem) {
      case "mustAct":
        return act(say(`${core.cpBudget()} war CP left. Spend 1 CP`, `剩余 ${core.cpBudget()} 战争 CP，请使用 1 CP`),
          undefined, {label: say("Open orders", "打开指令"), to: "orders"},
          [...(special ? [special] : []), ...warRestrictionLine(), ...hints()]);
      case "bonusPending":
        return act(say("Card bonus. Choose a different action", "卡牌奖励：选择另一种行动"),
          undefined, {label: say("Open orders", "打开指令"), to: "orders"},
          [...(special ? [special] : []), ...warRestrictionLine(), ...hints()]);
      case "exhaustion": return hand(say("You must play Exhaustion", "必须打出「精疲力竭」"));
      case null:
        // 27.7: once the whole maneuver is finished the table closes the GW turn; a
        // visible but disabled end-turn names its own reason instead of a dead button.
        if (op.primary === "gwEndTurn") {
          return act(say("Maneuver complete. End the GW turn", "机动已完成，请结束大战回合"),
            enabled("gwEndTurn"), warShortcut, [...(special ? [special] : []), ...warRestrictionLine(), ...hints()]);
        }
        return act(core.gwImpulseActed ? say("Action complete", "本次行动已完成") : say("You may pass this impulse", "本行动轮可以停牌"),
          enabled("gwPass"), warShortcut, [...(special ? [special] : []), ...warRestrictionLine(), ...hints()]);
      default: return act(t.phases.gwManeuver);
    }
  }
  if (op.kind === "greatwar" && op.stage === "gwManeuver") {
    const special = gwSpecialLine();
    const details = [...(special ? [special] : []), ...warRestrictionLine()];
    return waiting(active, say(`Waiting for ${name(active)} to take its Great War impulse`,
      `等待${name(active)}执行大战行动轮`), details);
  }
  return waitForTurn(actor);
};
