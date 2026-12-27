import {Ctx, PlayerID} from "boardgame.io";
import {
  CityID,
  Country,
  JinnUnit,
  NationID,
  PlanID,
  ProvinceID,
  SJPlayer,
  SongJinnGame,
  TroopPlace,
  UNIT_SHORTHAND,
} from "../constant/general";
import {getProvinceById} from "../constant/province";
import {
  canChoosePlan,
  cardToSearch,
  confirmRespondChoices,
  confirmRespondLogText,
  getCityText,
  getCountryById,
  getGeneralNameByCountry,
  getPlanById,
  getPresentGeneral,
  getRetreatDsts,
  heYiCities,
  optionToPlace,
  placeToOption,
  placeToStr,
  pid2pub,
  playerById,
  sjCardById,
} from "../util";

export type Moves = Record<string, (...args: any[]) => void>;

export interface DecisionChoice {
  value: string;
  label: string;
  disabled?: boolean;
  hint?: string;
}

export interface DecisionTroop {
  key: string;
  label: string;
  max: number[];
  src: TroopPlace;
  city: CityID | null;
  country: Country;
}

export type DecisionKind =
  | "choice"
  | "multi"
  | "info"
  | "units"
  | "removeUnit"
  | "damage"
  | "rescue"
  | "yuefei";

export interface DecisionView {
  id: string;
  ownerPid: string;
  ownerLabel: string;
  title: string;
  instruction: string;
  kind: DecisionKind;
  /** Rule-mandated decisions are never dismissible. */
  blocking: boolean;
  primaryLabel: string;
  choices?: DecisionChoice[];
  min?: number;
  max?: number;
  unitLabels?: string[];
  unitMax?: number[];
  /** removeUnit 决策的精确合计：选中的部队总数必须正好等于这个数（编制上限裁剪）。 */
  unitTotal?: number;
  troops?: DecisionTroop[];
  submit: (value: any) => void;
}

const stageOf = (ctx: Ctx, pid: PlayerID): string | null => {
  if (ctx.activePlayers === null || ctx.activePlayers === undefined) return null;
  const stage = ctx.activePlayers[pid];
  return stage === undefined ? null : stage;
};

const isOwner = (ctx: Ctx, pid: PlayerID): boolean =>
  ctx.currentPlayer === pid ||
  (ctx.activePlayers !== null && ctx.activePlayers !== undefined && ctx.activePlayers[pid] !== undefined);

const ownerName = (pid: PlayerID): string => {
  if (pid === SJPlayer.P1) return "宋";
  if (pid === SJPlayer.P2) return "金";
  return "观战";
};

const unitLabels = (ctr: Country): string[] =>
  ctr === Country.JINN ? UNIT_SHORTHAND[1] : UNIT_SHORTHAND[0];

const choice = (value: string, label: string, disabled = false, hint?: string): DecisionChoice => ({
  value,
  label,
  disabled,
  hint,
});

/**
 * The single place that answers "what must this seat decide now?".
 *
 * Precedence: a combat stage, then a boardgame stage, then a pending two-step
 * choice, then a phase decision. It reads `ctx.activePlayers[playerID]`
 * directly: `actualStage()` resolves the *other* player when two seats are
 * active at once.
 */
export const decisionFor = (
  G: SongJinnGame,
  ctx: Ctx,
  playerID: PlayerID | null,
  moves: Moves,
): DecisionView | null => {
  if (playerID === null) return null;
  const pid = playerID;
  const player = playerById(G, pid);
  if (player === undefined || player === null) return null;
  const pub = pid2pub(G, pid);
  const ctr = getCountryById(pid);
  const stage = stageOf(ctx, pid);
  const owner = ownerName(pid);
  const base = {ownerPid: pid, ownerLabel: owner, blocking: true};

  /* ------------------------------------------------------------ combat */

  if (G.combat.ongoing) {
    if (stage === "takeDamage") {
      const troops: DecisionTroop[] = pub.troops
        .filter((t) => (G.combat.region !== null && t.p === G.combat.region) ||
          (G.combat.city !== null && t.c === G.combat.city))
        .map((t, index) => ({
          key: `${t.p}-${t.c ?? ""}-${index}`,
          label: `${t.c ?? ""}${t.p}`,
          max: [...t.u],
          src: t.p,
          city: t.c,
          country: ctr,
        }));
      return {
        ...base,
        id: "combat:takeDamage",
        title: "受创结算",
        instruction: "先选择被消灭的部队（至少要承受一半伤害），再把其余伤害分配给被击溃的部队。",
        kind: "damage",
        primaryLabel: "提交受创",
        unitLabels: unitLabels(ctr),
        troops,
        submit: ({troop, ready, standby}: {troop: DecisionTroop; ready: number[]; standby: number[]}) =>
          moves.takeDamage({ready, standby, src: troop.src, c: troop.country, city: troop.city}),
      };
    }
    if (stage === "combatCard") {
      const combatCards = player.hand.filter((c) => sjCardById(c).combat);
      return {
        ...base,
        id: "combat:combatCard",
        title: "选择战斗牌",
        instruction: combatCards.length === 0
          ? "手牌中没有战斗牌，将直接进入展示。"
          : "可以打出任意张战斗牌，也可以不打出。",
        kind: "multi",
        min: 0,
        max: combatCards.length,
        choices: combatCards.map((c) => choice(c, sjCardById(c).name)),
        primaryLabel: combatCards.length === 0 ? "跳过" : "打出所选",
        submit: (values: string[]) => moves.combatCard(values),
      };
    }
    if (stage === "showCC") {
      return {
        ...base,
        id: "combat:showCC",
        title: "展示战斗牌",
        instruction: "双方战斗牌即将公开。",
        kind: "info",
        primaryLabel: "展示",
        submit: () => moves.showCC(player.combatCard),
      };
    }
    if (stage === "confirmRespond") {
      return {
        ...base,
        id: "combat:confirmRespond",
        title: "战斗响应",
        instruction: "请确认是否响应本次战斗结算。",
        kind: "choice",
        choices: confirmRespondChoices(G, ctx, pid),
        primaryLabel: "确认",
        submit: (value: string) =>
          moves.confirmRespond({choice: value, text: confirmRespondLogText(G, value, ctr)}),
      };
    }
  }

  if (stage !== null) {
    switch (stage) {
      case "emperor":
        if (ctr === Country.SONG) {
          return {
            ...base,
            id: "stage:emperor",
            title: "拥立皇帝",
            instruction: "选择一座己方城市拥立皇帝。",
            kind: "choice",
            choices: pub.cities.map((c) => choice(c, getCityText(c))),
            primaryLabel: "拥立",
            submit: (value: string) => moves.emperor(value),
          };
        }
        break;
      case "confirmRespond":
        return {
          ...base,
          id: "stage:confirmRespond",
          title: "请求确认",
          instruction: "请确认本次结算。",
          kind: "choice",
          choices: confirmRespondChoices(G, ctx, pid),
          primaryLabel: "确认",
          submit: (value: string) =>
            moves.confirmRespond({choice: value, text: confirmRespondLogText(G, value, ctr)}),
        };
      case "retreat": {
        const pending = G.pending.retreat;
        if (pending === null) break;
        const dsts = getRetreatDsts(G, pid, pending.from);
        return {
          ...base,
          id: "stage:retreat",
          title: "撤退",
          instruction: `把${placeToStr(pending.from)}的军团撤退到一个相邻的本方控制区域；`
            + "没有本方控制区域时只能撤入不受控制的区域。",
          kind: "choice",
          choices: dsts.map((p) => choice(placeToOption(p), placeToStr(p))),
          primaryLabel: "撤退",
          submit: (value: string) => moves.retreat({
            src: pending.from,
            dst: optionToPlace(value) ?? value,
            country: ctr,
          }),
        };
      }
      case "trim": {
        const pending = G.pending.trim;
        if (pending === null) break;
        const troops: DecisionTroop[] = pub.troops
          .filter((t) => t.p === pending.place)
          .map((t, index) => ({
            key: `${t.p}-${t.c ?? ""}-${index}`,
            label: `${t.c ?? ""}${t.p}`,
            max: [...t.u],
            src: t.p,
            city: t.c,
            country: ctr,
          }));
        return {
          ...base,
          id: "stage:trim",
          title: "选择被消灭的部队",
          instruction: `请选择正好 ${pending.units} 个立即被消灭的部队`
            + (G.combat.ongoing ? "（撤退被追击的损失）。" : "（军团超过编制上限的部分）。"),
          kind: "removeUnit",
          primaryLabel: "消灭",
          unitTotal: pending.units,
          unitLabels: unitLabels(ctr),
          troops,
          submit: ({units}: {units: number[]}) =>
            moves.trimUnits({place: pending.place, units}),
        };
      }
      case "weiQi": {
        const pending = G.pending.qiRemoval;
        if (pending === null) break;
        return {
          ...base,
          id: "stage:weiQi",
          title: "废黜伪齐",
          instruction: "选择一路齐控制标志移出游戏，随后结算该路的控制权。",
          kind: "choice",
          choices: G.qi.map((prov) => choice(prov, prov)),
          primaryLabel: "移出",
          submit: (value: string) => moves.weiQi(value),
        };
      }
      case "removeQi": {
        const pending = G.pending.qiRemoval;
        if (pending === null) break;
        const troops: DecisionTroop[] = G.jinn.troops
          .filter((t) => t.u[JinnUnit.Qi] > 0)
          .map((t, index) => ({
            key: `${t.p}-${t.c ?? ""}-${index}`,
            label: `${t.c ?? ""}${t.p}`,
            max: [...t.u],
            src: t.p,
            city: t.c,
            country: Country.JINN,
          }));
        return {
          ...base,
          id: "stage:removeQi",
          title: "消灭齐军",
          instruction: `还要消灭 ${pending.remaining} 个齐军（消灭 = 回到备用兵库），每次可选择 1 个或更多。`,
          kind: "removeUnit",
          primaryLabel: "消灭",
          unitLabels: unitLabels(Country.JINN),
          troops,
          submit: ({troop, units}: {troop: DecisionTroop; units: number[]}) =>
            moves.removeQiUnits({src: troop.src, units}),
        };
      }
      case "jianLiDaQi":
        return {
          ...base,
          id: "stage:jianLiDaQi",
          title: "建立大齐",
          instruction: "选择恰好三路由齐控制。",
          kind: "multi",
          min: 3,
          max: 3,
          choices: G.jinn.provinces.map((p) => choice(p, p)),
          primaryLabel: "建立大齐",
          submit: (values: string[]) => moves.jianLiDaQi(values),
        };
      case "search":
        return {
          ...base,
          id: "stage:search",
          title: "检索卡牌",
          instruction: "选择一张牌加入手牌。",
          kind: "choice",
          choices: cardToSearch(G, ctx, pid).map((c) => choice(c, sjCardById(c).name)),
          primaryLabel: "检索",
          submit: (value: string) => moves.search(value),
        };
      case "discard":
        return {
          ...base,
          id: "stage:discard",
          title: "弃牌",
          instruction: "选择一张手牌弃置。",
          kind: "choice",
          choices: player.hand.map((c) => choice(c, sjCardById(c).name)),
          primaryLabel: "弃置",
          submit: (value: string) => moves.discard(value),
        };
      case "removeNation":
        return {
          ...base,
          id: "stage:removeNation",
          title: "移出国家",
          instruction: "选择要移出游戏的国家。",
          kind: "choice",
          choices: Object.values(NationID).map((n) => choice(n, n)),
          primaryLabel: "移出",
          submit: (value: string) => moves.removeNation(value),
        };
      case "adjustNation":
        return {
          ...base,
          id: "stage:adjustNation",
          title: "调整外交",
          instruction: "选择要调整一级外交的国家。",
          kind: "choice",
          choices: Object.values(NationID).map((n) => choice(n, n)),
          primaryLabel: "调整",
          submit: (value: string) => moves.adjustNation(value),
        };
      case "removeCompletedPlan":
        return {
          ...base,
          id: "stage:removeCompletedPlan",
          title: "移出完成计划",
          instruction: "选择一张自己已完成的作战计划移出游戏。",
          kind: "choice",
          choices: pub.completedPlan.map((p) => {
            const plan = getPlanById(p);
            return choice(plan.id, plan.name, plan.level > pub.military);
          }),
          primaryLabel: "移出",
          submit: (value: string) => moves.removeCompletedPlan(value),
        };
      case "removeGeneral": {
        const generals = getPresentGeneral(G, pid);
        return {
          ...base,
          id: "stage:removeGeneral",
          title: "移出将领",
          instruction: "选择一名在场将领移出游戏。",
          kind: "choice",
          choices: generals.map((g) => choice(g.toString(), getGeneralNameByCountry(ctr, g))),
          primaryLabel: "移出",
          submit: (value: string) => moves.removeOwnGeneral(parseInt(value)),
        };
      }
      case "removeUnit": {
        const troops: DecisionTroop[] = pub.troops.map((t, index) => ({
          key: `${t.p}-${t.c ?? ""}-${index}`,
          label: `${t.c ?? ""}${t.p}`,
          max: [...t.u],
          src: t.p,
          city: t.c,
          country: ctr,
        }));
        return {
          ...base,
          id: "stage:removeUnit",
          title: "消灭部队",
          instruction: "选择一处军团，并分配要消灭的部队（合计不超过 2 点耐久）。",
          kind: "removeUnit",
          primaryLabel: "消灭",
          unitLabels: unitLabels(ctr),
          troops,
          submit: ({troop, units}: {troop: DecisionTroop; units: number[]}) =>
            moves.removeUnit({src: troop.src, units, country: troop.country}),
        };
      }
      case "freeHeYi":
        return {
          ...base,
          id: "stage:freeHeYi",
          title: "免费和议",
          instruction: "选择要割让给金国的城市。",
          kind: "choice",
          choices: heYiCities(G).map((c) => choice(c, getCityText(c))),
          primaryLabel: "割让",
          submit: (value: string) => moves.freeHeYi(value),
        };
      case "chooseProvince": {
        const provinces = [ProvinceID.HUAINANLIANGLU, ProvinceID.JINHULIANGLU];
        return {
          ...base,
          id: "stage:chooseProvince",
          title: "岳飞登场：选择路",
          instruction: "选择岳飞登场的路（淮南两路 / 荆湖两路）。",
          kind: "choice",
          choices: provinces.map((p) => choice(p, getProvinceById(p).name)),
          primaryLabel: "下一步",
          submit: (value: string) => moves.chooseProvince({province: value}),
        };
      }
      case "chooseCity": {
        const province = G.pending.province;
        const cities = province === null ? [] :
          [...getProvinceById(province).capital, ...getProvinceById(province).other];
        return {
          ...base,
          id: "stage:chooseCity",
          title: "岳飞登场：选择城市",
          instruction: province === null ? "选择岳飞登场的城市。" : `在${getProvinceById(province).name}选择一座城市。`,
          kind: "choice",
          choices: cities.map((c) => choice(c, getCityText(c))),
          primaryLabel: "登场",
          submit: (value: string) => moves.chooseGeneralCity({city: value}),
        };
      }
      default:
        break;
    }
  }

  if (!isOwner(ctx, pid)) return null;

  /* ------------------------------------------------------- pending rescue */

  if (G.pending.generals.length > 0 && pub.develop.length > 0) {
    return {
      ...base,
      id: "pending:rescue",
      title: "发展牌救援将领",
      instruction: "先选择一张发展牌，再选择要救援的将领。",
      kind: "rescue",
      choices: pub.develop.map((c) => choice(c, sjCardById(c).name)),
      troops: G.pending.generals.map((g) => ({
        key: g.toString(),
        label: getGeneralNameByCountry(ctr, g),
        max: [],
        src: "" as TroopPlace,
        city: null,
        country: ctr,
      })),
      primaryLabel: "救援",
      submit: ({card, general}: {card: string; general: string}) =>
        moves.rescueGeneral({general: parseInt(general), card}),
    };
  }

  /* --------------------------------------------------------------- phases */

  if (ctx.phase === "chooseFirst") {
    return {
      ...base,
      id: "phase:chooseFirst",
      title: "选择先手玩家",
      instruction: "决定本回合的行动顺序。",
      kind: "choice",
      choices: [choice(SJPlayer.P1, "宋"), choice(SJPlayer.P2, "金")],
      primaryLabel: "确定先手",
      submit: (value: string) => moves.chooseFirst({choice: value, matchID: G.matchID}),
    };
  }
  if (ctx.phase === "choosePlan") {
    return {
      ...base,
      id: "phase:choosePlan",
      title: "选择作战计划",
      instruction: "从本回合抽到的计划中选择一张完成。",
      kind: "choice",
      choices: player.plans.map((p) => {
        const plan = getPlanById(p);
        return choice(plan.id, `${plan.name}${plan.desc}`, !canChoosePlan(G, ctx, pid, p as PlanID));
      }),
      primaryLabel: "选择",
      submit: (value: string) => moves.choosePlan(value),
    };
  }
  if (ctx.phase === "showPlan") {
    return {
      ...base,
      id: "phase:showPlan",
      title: "展示作战计划",
      instruction: "双方即将公开本回合的计划。",
      kind: "info",
      primaryLabel: "展示",
      submit: () => moves.showPlan(player.chosenPlans),
    };
  }
  if (ctx.phase === "diplomacy") {
    return {
      ...base,
      id: "phase:diplomacy",
      title: "结算外交",
      instruction: "展示本回合收到的国书。",
      kind: "info",
      primaryLabel: "展示国书",
      submit: () => moves.showLetters({nations: pub.nations, letters: player.lod}),
    };
  }

  return null;
};

/** A cheap label for the status row's decision chip. */
export const decisionLabel = (decision: DecisionView | null): string =>
  decision === null ? "" : decision.title;
