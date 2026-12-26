/**
 * The turn guide's expanded instructions. Each hint names
 * the control path in the order the player walks it (map space, Orders page,
 * button) and carries the live number that makes the step checkable.
 *
 * Pure and state-in only, so the hints can be tested against hand-built states
 * exactly like the engine's own allowance helpers.
 */
import {ImperialElegyState, Power} from "../types";
import {cpBudgetFor, freeGrantCp} from "../engine/rules";
import {cpChainLastCard} from "../engine/economy";
import {RESERVABLE_RESPONSE_CARDS} from "../engine/responseWindows";
import {reservedResponseList} from "../engine/reservedResponse";
import {hasActedThisImpulse} from "../moves";
import {CARD_BY_ID} from "../engine/deck";
import {currentGwImpulse, gwFinishImpulseProblem} from "../engine/gwImpulse";
import {negotiatingPowers, negotiationConcluded, negotiationDoneFor} from "../engine/negotiation";
import {opportunityHint} from "./flashpointHints";
import {cardDisplayName} from "./cardDisplay";
import {bi} from "./boardHelpers";
import {auFormedForState, seatPowerName} from "./seatNames";
import type {ieT} from "./i18n";

export type IELocale = "en" | "zh_CN";
export type Strings = ReturnType<typeof ieT>;

export const eventCp = (G: ImperialElegyState, power: Power): number =>
  freeGrantCp(G, power, "freeColonialCp") + freeGrantCp(G, power, "freeOperationCp") +
  freeGrantCp(G, power, "freeIndianCp") + freeGrantCp(G, power, "freeBuildCp");

/** One line of the "what now" block. `key` is stable for tests and CSS. */
export interface ActionHint {
  key: string;
  text: string;
}

/**
 * 27.1–27.6, 12.0 and the diplomacy/end steps: the concrete next click.
 *
 * Returns the owed step first and its follow-on second, never repeating the
 * dock summary's rule. The campaign action phase may add one opportunity line
 * (a flashpoint one short of domination, or one point of projection from a tie)
 * after them, since an opportunity never displaces an owed step.
 */
export const actionHints = (
  G: ImperialElegyState,
  viewer: Power | null,
  locale: IELocale,
  t: Strings,
): ActionHint[] => {
  if (viewer === null || G.result !== null) return [];
  const out: ActionHint[] = [];
  const push = (key: string, en: string, zh: string): void => { out.push({key, text: bi(locale, en, zh)}); };

  if (G.pending !== null) {
    if (G.pending.power !== viewer) return [];
    push("decision",
      "Answer the decision in the dialog over the board — the printed options are the only choices.",
      "在上方对话框中选择一项——只有印刷给出的选项可选。");
    return out;
  }
  if (G.battle !== null) {
    push("battle",
      "Resolve the battle: choose the firepower DRMs and losses in the battle panel, then press its confirm button.",
      "结算战斗：在战斗面板中选择火力 DRM 与损失，再点确认按钮。");
    return out;
  }

  const active = G.activePower === viewer;
  const budget = cpBudgetFor(G, viewer);

  if (G.phase === "gwManeuver" && G.gw) {
    if (!active) return [];
    if (G.gw.neutralImpulses) {
      push("gwNeutral",
        "Neutral impulse: play your Great War card's event from the hand tray, or keep it.",
        "中立行动轮：在手牌区把大战卡作为事件打出，或保留卡牌。");
      return out;
    }
    const problem = gwFinishImpulseProblem(G, viewer);
    const acted = currentGwImpulse(G, viewer).acted === true;
    if (problem === "exhaustion") {
      push("gwExhaustion",
        "Open the hand tray's Great War card and press its event button to play Exhaustion.",
        "打开手牌区的大战卡，点其“打出事件”按钮打出「精疲力竭」。");
      push("gwExhaustionBudget", `War budget ${budget}.`, `战争预算 ${budget}。`);
      return out;
    }
    if (problem === "bonusPending") {
      // 27.2: name the card that funds the bonus — "a card" alone reads as if
      // the play did not register.
      const played = currentGwImpulse(G, viewer).cardId;
      const card = played === undefined ? undefined : CARD_BY_ID[played];
      const title = card === undefined ? null : cardDisplayName(card, locale);
      push("gwBonus",
        title === null
          ? "Card bonus: pick a space on the map, then take one non-land-battle action in Orders."
          : `Card bonus (${title}): pick a space on the map, then take one non-land-battle action in Orders.`,
        title === null
          ? "卡牌奖励：在地图上点选一个空间，再在指令面板执行一次非陆战行动。"
          : `卡牌奖励（${title}）：在地图上点选一个空间，再在指令面板执行一次非陆战行动。`);
      return out;
    }
    if (problem === "mustAct") {
      push("gwAct",
        "Pick a space with your armies on the map, then take one action on the Orders page: march, rail, draft, refit or deploy.",
        "在地图上点选己方军团所在空间，再在指令面板「行动」页执行一次：行军、铁路、征召、整补或部署。");
      push("gwActBudget",
        `War budget ${budget}; an impulse may pass only at 2 or less.`,
        `战争预算 ${budget}；预算 ≤2 才能停牌。`);
      return out;
    }
    if (acted) {
      push("gwDone",
        "This impulse's action is complete — press “End impulse”. A GW card may still fund one bonus action.",
        "本行动轮的行动已完成——点「结束行动轮」。大战卡仍可再资助一次奖励行动。");
      return out;
    }
    push("gwPass",
      `Press “Pass” to skip this impulse (war budget ${budget}).`,
      `点「大战停牌」跳过本行动轮（战争预算 ${budget}）。`);
    return out;
  }

  if (G.phase === "gwPlanning") {
    push("gwPlanning",
      "Planning: your Great War card is dealt to the hand tray. Transfer 1 CP to an ally or reveal a combat card if you wish, then press “Start maneuver”.",
      "计划阶段：大战卡已发到手牌区。可向盟友转交 1 点预算或公开阵前战斗牌，然后点「开始机动」。");
    return out;
  }

  if (G.phase === "gwWinter") {
    push("gwWinter",
      "Winter resolves on its own: blockade, colonial war, then the next GW turn.",
      "冬季自动结算：封锁、殖民战争，然后进入下一个大战回合。");
    return out;
  }

  if (G.phase === "action" && active) {
    const grant = eventCp(G, viewer);
    if (grant > 0) {
      push("actionEventCp",
        `Choose an eligible action in Orders to use ${grant} event CP. Regular CP left: ${budget}.`,
        `在指令面板选择符合条件的行动，使用 ${grant} 点事件赠予 CP。普通 CP 剩余 ${budget} 点。`);
    } else if (budget <= 0 && hasActedThisImpulse(G, viewer)) {
      push("actionEnd", "No CP left. Press “End impulse” to hand over.", "CP 已用尽，点「结束行动轮」交给下一位。");
      return out;
    } else if (budget <= 0) {
      if (cpChainLastCard(G, viewer) !== null) {
        push("cpChainLastCard",
          "Last card in hand: use the CP chain in the hand tray to play it for CP, or the chained CP is discarded at the end of the action phase.",
          "手牌只剩最后一张：在手牌区用「使用 CP 链」打出它，否则 CP 链上的牌会在行动阶段结束时弃掉。");
      } else {
        push("actionPlayCard",
          "Play a card from the hand tray for its CP (or event) to open this impulse.",
          "从手牌区打出一张牌换取 CP（或打出事件）开始本次行动。");
      }
    } else {
      push("actionSpendCp",
        `Spend the ${budget} CP left: pick a space on the map, then an action in Orders.`,
        `使用剩余 ${budget} 点 CP：在地图上点选空间，再在指令面板选择行动。`);
    }
    const opportunity = opportunityHint(G, viewer, locale);
    if (opportunity !== null) out.push(opportunity);
    return out;
  }

  // 9.1.3: at the end of the turn, tell the seat privately if it still holds a
  // response card it could reserve for the printed window (only its own hand is
  // read, so nothing leaks to the table).
  if (G.phase === "end" && G.powers[viewer]?.flags.endDone !== true) {
    const reserves = reservedResponseList(G.powers[viewer]?.flags);
    const handResponse = G.powers[viewer].hand.some((id) => RESERVABLE_RESPONSE_CARDS(id) && !reserves.includes(id));
    if (handResponse) {
      push("reserveResponseHint",
        "Before you finish: a response card in hand can be reserved next turn to play itself at its printed window.",
        "结束前：手中的响应牌可预约在下次自己的行动轮于卡面窗口自动打出。");
    }
  }

  if (G.phase === "diplomacy") {
    // 9.1 / 11.2: two separate steps, each owing a different click — a single
    // "negotiate, then finish" line kept pointing at a button already gone
    // while the home card was the step actually owed.
    if (!negotiationDoneFor(G, viewer)) {
      push("diplomacy",
        "Negotiate on the Deals page, then press “Finish negotiating”; the table closes once every seat has, and the home-card pick is the step that follows.",
        "在「谈判」页与各方交涉，然后点「结束谈判」；所有席位结束后谈判桌关闭，接着便是选本国牌。");
      return out;
    }
    if (!negotiationConcluded(G)) {
      const owed = negotiatingPowers(G).length;
      push("diplomacyWaiting",
        `Negotiation is still open for ${owed} seat(s) — the home-card choice opens once every seat has finished.`,
        `还有 ${owed} 个席位未结束谈判——全部结束后才开放本土牌选择。`);
      return out;
    }
    if (!active) {
      const actor = seatPowerName(t, G.activePower, locale, auFormedForState(G));
      push("diplomacyTurn", `Negotiations are over. Waiting for ${actor}.`, `谈判已结束，等待${actor}完成外交。`);
      return out;
    }
    const me = G.powers[viewer];
    const homeCardOwed = me.homeCards.length > 0 && me.selectedHomeCard === null && me.flags?.homeChosen !== true;
    if (homeCardOwed) {
      push("diplomacyHomeCard",
        "Negotiation is closed and the table is gone. Pick this turn’s home card now — the dialog stays until one is chosen.",
        "谈判已结束、谈判桌已关闭。现在选择本回合的本国牌——对话框会保留到选出一张为止。");
      return out;
    }
    push("diplomacyDone",
      `Your home card is chosen. Press “${t.endDiplomacy}” to continue.`,
      `你的本土牌已选好，点「${t.endDiplomacy}」继续。`);
    return out;
  }

  return out;
};
