import React from "react";
import {Ctx, PlayerID} from "boardgame.io";
import {
  CityID,
  Country,
  DevelopChoice,
  PlanID,
  ProvinceID,
  SongJinnGame,
  Troop,
  UNIT_SHORTHAND,
} from "../../constant/general";
import {
  currentProvStatus,
  getCityText,
  getCountryById,
  getGeneralNameByCountry,
  getPlanById,
  getSkillGeneral,
  phaseName,
  pid2pub,
  playerById,
} from "../../util";
import {DecisionTroop, DecisionView} from "../../ui/decision";
import {DecisionBody} from "../../ui/DecisionBody";
import {FlowState} from "../../ui/flow";
import {ArmyList} from "./ArmyList";
import {FlowPanel} from "./FlowPanel";
import {SjButton, SjDialog, SjPanel} from "../../ui/primitives";

type Tab = "actions" | "army" | "more";

export const OrdersPanel = ({
  G,
  ctx,
  pid,
  moves,
  isActive,
  flow,
  onFlow,
  onCloseFlow,
  onMarch,
  onMove,
  onSiege,
  onBreakout,
}: {
  G: SongJinnGame;
  ctx: Ctx;
  pid: PlayerID;
  moves: Record<string, (...args: any[]) => void>;
  isActive: boolean;
  flow: FlowState | null;
  onFlow: (flow: FlowState) => void;
  onCloseFlow: () => void;
  onMarch: (troop: Troop) => void;
  onMove: (troop: Troop) => void;
  onSiege: (troop: Troop) => void;
  onBreakout: (troop: Troop) => void;
}) => {
  const [tab, setTab] = React.useState<Tab>("actions");
  const [prompt, setPrompt] = React.useState<DecisionView | null>(null);
  const [dice, setDice] = React.useState(5);

  const pub = pid2pub(G, pid);
  const ctr = getCountryById(pid);
  const player = playerById(G, pid);
  const labels = ctr === Country.JINN ? UNIT_SHORTHAND[1] : UNIT_SHORTHAND[0];
  const ownTroops: DecisionTroop[] = pub.troops.map((troop, index) => ({
    key: `${troop.p}-${troop.c ?? ""}-${index}`,
    label: `${troop.c ?? ""}${troop.p}`,
    max: [...troop.u],
    src: troop.p,
    city: troop.c,
    country: ctr,
  }));

  const openPrompt = (view: Omit<DecisionView, "ownerPid" | "ownerLabel" | "blocking">) => {
    setPrompt({...view, ownerPid: pid, ownerLabel: "", blocking: false});
  };

  const closePrompt = () => setPrompt(null);

  const develop = (choice: string) => {
    let target = 0;
    switch (choice as DevelopChoice) {
      case DevelopChoice.MILITARY: target = pub.military + 1; break;
      case DevelopChoice.CIVIL: target = pub.civil + 1; break;
      case DevelopChoice.COLONY: target = G.colony + 1; break;
      case DevelopChoice.POLICY_UP: target = G.policy + 1; break;
      case DevelopChoice.POLICY_DOWN: target = G.policy - 1; break;
      case DevelopChoice.EMPEROR: target = 0; break;
    }
    moves.develop({choice, target});
  };

  const developChoices = [
    {value: DevelopChoice.COLONY, label: DevelopChoice.COLONY, disabled: false, hidden: ctr !== Country.JINN},
    {value: DevelopChoice.MILITARY, label: DevelopChoice.MILITARY, disabled: false, hidden: false},
    {value: DevelopChoice.POLICY_DOWN, label: DevelopChoice.POLICY_DOWN, disabled: G.policy <= -3, hidden: ctr !== Country.SONG},
    {value: DevelopChoice.POLICY_UP, label: DevelopChoice.POLICY_UP, disabled: G.policy >= 3, hidden: ctr !== Country.SONG},
    {value: DevelopChoice.CIVIL, label: DevelopChoice.CIVIL, disabled: false, hidden: false},
    {
      value: DevelopChoice.EMPEROR,
      label: DevelopChoice.EMPEROR,
      disabled: G.song.emperor !== null,
      hidden: ctr !== Country.SONG,
    },
  ].filter((c) => !c.hidden);

  const endLabel = `结束${phaseName(ctx.phase)}`;
  const canEnd = isActive && !["showPlan", "chooseFirst", "choosePlan", "diplomacy"].includes(ctx.phase);

  const actionButtons = (
    <>
      <div className="sj-section-title">阶段</div>
      <div className="sj-actions">
        {canEnd && (
          <SjButton
            variant="primary"
            onClick={() => moves.endRound(ctx.phase === "action" ? G.round : ctx.phase)}
          >{endLabel}</SjButton>
        )}
        {ctx.phase === "action" && (
          <SjButton
            disabled={!isActive || player.hand.length + G.round > 9}
            onClick={() => moves.emptyRound()}
          >空过</SjButton>
        )}
        <SjButton disabled={!isActive} onClick={() => moves.opponentMove()}>对方操作</SjButton>
      </div>

      <div className="sj-section-title">行动</div>
      <div className="sj-actions">
        <SjButton
          disabled={!isActive || !["action", "deploy", "resolvePlan", "develop"].includes(ctx.phase)}
          onClick={() => onFlow({kind: "recruit", step: "units", country: ctr})}
        >征募</SjButton>
        <SjButton disabled={!isActive} onClick={() => openPrompt({
          id: "prompt:develop",
          title: "发展（提升等级）",
          instruction: "选择要提升的项目。",
          kind: "choice",
          primaryLabel: "发展",
          choices: developChoices,
          submit: (value: string) => develop(value),
        })}>发展</SjButton>
        <SjButton disabled={!isActive} onClick={() => moves.drawExtraCard()}>额外摸一张牌</SjButton>
        {pub.develop.length > 0 && (
          <SjButton disabled={!isActive} onClick={() => openPrompt({
            id: "prompt:return",
            title: "发展牌回手",
            instruction: "选择一张发展牌返回手牌。",
            kind: "choice",
            primaryLabel: "回手",
            choices: pub.develop.map((c) => ({value: c, label: c})),
            submit: (value: string) => moves.returnToHand(value),
          })}>发展牌回手</SjButton>
        )}
        {getSkillGeneral(G, pid).length > 0 && (
          <SjButton disabled={!isActive} onClick={() => openPrompt({
            id: "prompt:skill",
            title: "横置将领",
            instruction: "选择一名将领横置以使用技能。",
            kind: "choice",
            primaryLabel: "横置",
            choices: getSkillGeneral(G, pid).map((g) => ({value: g.toString(), label: getGeneralNameByCountry(ctr, g)})),
            submit: (value: string) => moves.generalSkill({country: ctr, general: parseInt(value)}),
          })}>横置将领</SjButton>
        )}
        {ctr === Country.JINN && (
          <SjButton disabled={!isActive} onClick={() => openPrompt({
            id: "prompt:puppet",
            title: "征募伪军",
            instruction: "选择征募伪军的城市。",
            kind: "choice",
            primaryLabel: "征募",
            choices: G.jinn.cities.map((c) => ({value: c, label: getCityText(c)})),
            submit: (value: string) => moves.recruitPuppet(value),
          })}>征募伪军</SjButton>
        )}
        {ctx.phase === "resolvePlan" && pub.completedPlan.length > 0 && (
          <SjButton disabled={!isActive} onClick={() => openPrompt({
            id: "prompt:top",
            title: "选择放在顶端的计划",
            instruction: "选择一张已完成计划放到顶端。",
            kind: "choice",
            primaryLabel: "确定",
            choices: pub.completedPlan.map((p) => ({value: p, label: getPlanById(p).name})),
            submit: (value: string) => moves.chooseTop(value),
          })}>顶端计划</SjButton>
        )}
        {ctx.phase === "deploy" && (
          <SjButton disabled={!isActive} onClick={() => onFlow({kind: "generalDeploy", step: "city", country: ctr})}>
            派遣将领
          </SjButton>
        )}
      </div>

      <div className="sj-section-title">掷骰</div>
      <div className="sj-actions" aria-label="掷骰">
        <SjButton compact onClick={() => setDice((n) => Math.max(1, n - 5))}>−5</SjButton>
        <SjButton compact onClick={() => setDice((n) => Math.max(1, n - 1))}>−1</SjButton>
        <SjButton
          variant="secondary"
          disabled={!isActive}
          onClick={() => moves.rollDices({count: dice, idx: pub.dices.length})}
        >掷 {dice} 个骰子</SjButton>
        <SjButton compact onClick={() => setDice((n) => Math.min(30, n + 1))}>+1</SjButton>
        <SjButton compact onClick={() => setDice((n) => Math.min(30, n + 5))}>+5</SjButton>
      </div>
    </>
  );

  const moreButtons = (
    <>
      <div className="sj-section-title">计划与部队</div>
      <div className="sj-actions">
        <SjButton disabled={!isActive} onClick={() => openPrompt({
          id: "prompt:takePlan",
          title: "修改完成的计划",
          instruction: "勾选要标记为完成的作战计划。",
          kind: "multi",
          min: 0,
          primaryLabel: "确定",
          choices: Object.values(PlanID).map((p) => ({value: p, label: getPlanById(p).name})),
          submit: (values: string[]) => moves.takePlan(values),
        })}>修改完成的计划</SjButton>
        <SjButton disabled={!isActive} onClick={() => openPrompt({
          id: "prompt:removeReady",
          title: `消灭${ctr === Country.SONG ? "宋" : "金"}预备区部队`,
          instruction: "选择要消灭的预备部队。",
          kind: "units",
          unitLabels: labels,
          unitMax: pub.ready,
          primaryLabel: "消灭",
          submit: (units: number[]) => moves.removeReadyUnit({units, country: ctr}),
        })}>消灭预备区部队</SjButton>
        <SjButton disabled={!isActive} onClick={() => openPrompt({
          id: "prompt:removeTroop",
          title: "消灭在场部队（裁定）",
          instruction: "选择军团并分配要消灭的部队。",
          kind: "removeUnit",
          unitLabels: labels,
          troops: ownTroops,
          primaryLabel: "消灭",
          submit: ({troop, units}: {troop: DecisionTroop; units: number[]}) =>
            moves.removeUnit({src: troop.src, units, country: ctr}),
        })}>消灭在场部队</SjButton>
        <SjButton disabled={!isActive} onClick={() => openPrompt({
          id: "prompt:down",
          title: "降低等级",
          instruction: "选择要降低的项目。",
          kind: "choice",
          primaryLabel: "降低",
          choices: [
            {value: DevelopChoice.COLONY, label: DevelopChoice.COLONY, disabled: G.colony === 0},
            {value: DevelopChoice.MILITARY, label: DevelopChoice.MILITARY, disabled: pub.military === 1},
            {value: DevelopChoice.POLICY_UP, label: DevelopChoice.POLICY_UP, disabled: G.policy >= 3},
            {value: DevelopChoice.POLICY_DOWN, label: DevelopChoice.POLICY_DOWN, disabled: G.policy <= -3},
            {value: DevelopChoice.CIVIL, label: DevelopChoice.CIVIL, disabled: pub.civil === 1},
          ],
          submit: (value: string) => moves.down(value),
        })}>降低等级</SjButton>
      </div>

      <div className="sj-section-title">城市与路权</div>
      <div className="sj-actions">
        <SjButton disabled={!isActive} onClick={() => openPrompt({
          id: "prompt:checkProv",
          title: "结算路权",
          instruction: "选择要结算的路。",
          kind: "choice",
          primaryLabel: "结算",
          choices: Object.values(ProvinceID).map((p) => ({value: p, label: p})),
          submit: (value: string) => moves.checkProvince({prov: value, text: currentProvStatus(G, value as ProvinceID)}),
        })}>结算路权</SjButton>
        <SjButton disabled={!isActive} onClick={() => openPrompt({
          id: "prompt:controlCity",
          title: "控制城市",
          instruction: "选择要控制的城市。",
          kind: "choice",
          primaryLabel: "控制",
          choices: Object.values(CityID).filter((c) => !pub.cities.includes(c)).map((c) => ({value: c, label: getCityText(c)})),
          submit: (value: string) => moves.controlCity(value),
        })}>控制城市</SjButton>
        <SjButton disabled={!isActive} onClick={() => openPrompt({
          id: "prompt:controlProv",
          title: "控制路权",
          instruction: "选择要控制的路。",
          kind: "choice",
          primaryLabel: "控制",
          choices: Object.values(ProvinceID).filter((p) => !pub.provinces.includes(p)).map((p) => ({value: p, label: p})),
          submit: (value: string) => moves.controlProvince(value),
        })}>控制路权</SjButton>
        <SjButton disabled={!isActive} onClick={() => onFlow({kind: "loseCity", step: "city"})}>丢失城市</SjButton>
        <SjButton disabled={!isActive} onClick={() => onFlow({kind: "loseProvince", step: "province"})}>丢失路权</SjButton>
      </div>
    </>
  );

  return (
    <>
      {flow === null ? (
        <div data-testid="sj-orders">
          <div className="sj-tabs" role="tablist" aria-label="指令">
            <button role="tab" aria-selected={tab === "actions"} onClick={() => setTab("actions")}>行动</button>
            <button role="tab" aria-selected={tab === "army"} onClick={() => setTab("army")}>军团</button>
            <button role="tab" aria-selected={tab === "more"} onClick={() => setTab("more")}>更多</button>
          </div>
          {tab === "actions" && <SjPanel>{actionButtons}</SjPanel>}
          {tab === "more" && <SjPanel>{moreButtons}</SjPanel>}
          {tab === "army" && (
            <ArmyList
              G={G}
              pid={pid}
              isActive={isActive}
              onMarch={onMarch}
              onMove={onMove}
              onDeploy={() => onFlow({kind: "deploy", step: "city", country: ctr})}
              onSiege={onSiege}
              onBreakout={onBreakout}
            />
          )}
        </div>
      ) : (
        <FlowPanel
          G={G}
          ctx={ctx}
          pid={pid}
          moves={moves}
          flow={flow}
          onChange={onFlow}
          onClose={onCloseFlow}
        />
      )}

      <SjDialog
        open={prompt !== null}
        title={prompt?.title ?? ""}
        onClose={closePrompt}
        testId="sj-prompt"
      >
        {prompt !== null && (
          <DecisionBody
            key={prompt.id}
            decision={prompt}
            onSubmit={(value) => {
              prompt.submit(value);
              closePrompt();
            }}
          />
        )}
      </SjDialog>
    </>
  );
};
