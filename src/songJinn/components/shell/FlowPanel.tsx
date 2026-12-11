import React from "react";
import {Ctx, PlayerID} from "boardgame.io";
import {
  CityID,
  Country,
  NationID,
  Nations,
  ProvinceID,
  SongJinnGame,
  TroopPlace,
  UNIT_SHORTHAND,
} from "../../constant/general";
import {getProvinceById} from "../../constant/province";
import {
  canSendLetter,
  cityIsBesieged,
  ctr2pub,
  getCityText,
  getCountryById,
  getDispatchDsts,
  getDispatchableGenerals,
  getGeneralNameByCountry,
  getMarchDst,
  getPlaceCountryGeneral,
  getReadyGenerals,
  getReinforcementCities,
  heYiCities,
  marchDstStatus,
  pathToText,
  pid2pub,
  placeToStr,
  provPlaces,
} from "../../util";
import {FlowState, flowTitle} from "../../ui/flow";
import {UnitSteppers} from "../../ui/DecisionBody";
import {Icon, SjButton, SjPanel, cx} from "../../ui/primitives";

interface Option {
  value: string;
  label: string;
  disabled?: boolean;
}

const choose = (value: string, label: string, disabled = false): Option => ({value, label, disabled});

const RadioStep = ({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Option[];
  value: string | null;
  onChange: (value: string) => void;
}) => (
  <div className="sj-choice-list" role="radiogroup" aria-label={label}>
    {options.length === 0 && <div className="sj-empty">没有可选项。</div>}
    {options.map((option) => (
      <label className="sj-choice" data-disabled={option.disabled ? "true" : "false"} key={option.value}>
        <input
          type="radio"
          name="sj-flow-choice"
          checked={value === option.value}
          disabled={option.disabled}
          onChange={() => onChange(option.value)}
        />
        <span>{option.label}</span>
      </label>
    ))}
  </div>
);

const CheckStep = ({
  label,
  options,
  values,
  onChange,
}: {
  label: string;
  options: Option[];
  values: string[];
  onChange: (values: string[]) => void;
}) => (
  <div className="sj-choice-list" role="group" aria-label={label}>
    {options.length === 0 && <div className="sj-empty">没有可选的将领。</div>}
    {options.map((option) => (
      <label className="sj-choice" key={option.value}>
        <input
          type="checkbox"
          checked={values.includes(option.value)}
          onChange={() => onChange(values.includes(option.value)
            ? values.filter((v) => v !== option.value)
            : [...values, option.value])}
        />
        <span>{option.label}</span>
      </label>
    ))}
  </div>
);

const STEPS: Record<string, string[]> = {
  march: ["部队", "将领", "目标"],
  move: ["部队", "将领", "路", "区域"],
  dispatch: ["将领", "目标"],
  tieJun: ["城市", "部队"],
  heYi: ["城市"],
  letter: ["国家"],
  deploy: ["城市", "部队"],
  recruit: ["部队"],
  generalDeploy: ["城市", "将领"],
  loseCity: ["城市", "归属"],
  loseProvince: ["路", "归属"],
};

const STEP_LABELS: Record<string, string> = {
  "march:units": "部队",
  "march:generals": "将领",
  "march:target": "目标",
  "move:units": "部队",
  "move:generals": "将领",
  "move:province": "路",
  "move:region": "区域",
  "dispatch:general": "将领",
  "dispatch:target": "目标",
  "tieJun:city": "城市",
  "tieJun:units": "部队",
  "heYi:city": "城市",
  "letter:nation": "国家",
  "deploy:city": "城市",
  "deploy:units": "部队",
  "recruit:units": "部队",
  "generalDeploy:city": "城市",
  "generalDeploy:general": "将领",
  "loseCity:city": "城市",
  "loseCity:opponent": "归属",
  "loseProvince:province": "路",
  "loseProvince:opponent": "归属",
};

const stepIndex = (flow: FlowState): number => {
  const steps = STEPS[flow.kind] ?? [];
  const index = steps.indexOf(STEP_LABELS[`${flow.kind}:${flow.step}`] ?? "");
  return Math.max(0, index);
};

export const FlowPanel = ({
  G,
  ctx,
  pid,
  moves,
  flow,
  onChange,
  onClose,
}: {
  G: SongJinnGame;
  ctx: Ctx;
  pid: PlayerID;
  moves: Record<string, (...args: any[]) => void>;
  flow: FlowState;
  onChange: (flow: FlowState) => void;
  onClose: () => void;
}) => {
  const ctr = getCountryById(pid);
  const pub = pid2pub(G, pid);
  const [selection, setSelection] = React.useState<string | null>(null);
  const [many, setMany] = React.useState<string[]>([]);
  const [units, setUnits] = React.useState<number[]>([]);

  React.useEffect(() => {
    setSelection(null);
    setMany([]);
    if (flow.step === "units" && flow.troop !== undefined) {
      setUnits(flow.troop.u.map(() => 0));
    }
    if (flow.step === "units" && flow.country !== undefined) {
      const force = ctr2pub(G, flow.country);
      setUnits(force.standby.map(() => 0));
    }
    if (flow.step === "units" && flow.kind === "deploy") {
      setUnits(pub.ready.map(() => 0));
    }
    if (flow.step === "units" && flow.kind === "tieJun") {
      setUnits(G.jinn.standby.map(() => 0));
    }
  }, [flow.kind, flow.step]);

  const labelsFor = (country: Country): string[] =>
    country === Country.JINN ? UNIT_SHORTHAND[1] : UNIT_SHORTHAND[0];

  const next = (step: string, patch: Partial<FlowState> = {}) => {
    onChange({...flow, step, ...patch});
  };

  const finish = () => onClose();

  const steps = STEPS[flow.kind] ?? [];
  const current = stepIndex(flow);

  const primary = (label: string, run: () => void, disabled = false) => (
    <div className="sj-decision-actions">
      <SjButton variant="ghost" onClick={onClose}>取消</SjButton>
      <SjButton variant="primary" disabled={disabled} onClick={run}>{label}</SjButton>
    </div>
  );

  const body = () => {
    switch (flow.kind) {
      case "march": {
        const troop = flow.troop!;
        const generals = getPlaceCountryGeneral(G, troop.g, troop.p);
        if (flow.step === "units") {
          const total = units.reduce((a, b) => a + b, 0);
          return (
            <>
              <div className="sj-section-title">选择进军部队</div>
              <UnitSteppers labels={labelsFor(troop.g)} max={troop.u} value={units} onChange={setUnits} />
              {primary("下一步", () => {
                if (generals.length === 0) next("target", {units, generals: []});
                else next("generals", {units});
              }, total === 0)}
            </>
          );
        }
        if (flow.step === "generals") {
          return (
            <>
              <div className="sj-section-title">选择进军将领</div>
              <CheckStep
                label="进军将领"
                options={generals.map((g) => choose(g.toString(), getGeneralNameByCountry(troop.g, g)))}
                values={many}
                onChange={setMany}
              />
              {primary("下一步", () => next("target", {generals: many}))}
            </>
          );
        }
        const paths = getMarchDst(G, troop, flow.units ?? units);
        const options = paths.map((path) =>
          choose(JSON.stringify(path), `${pathToText(path)} · ${marchDstStatus(G, ctr, path.dst)}`));
        return (
          <>
            <div className="sj-section-title">选择进军目标</div>
            <RadioStep label="进军目标" options={options} value={selection} onChange={setSelection} />
            {primary("进军", () => {
              if (selection === null) return;
              const path = JSON.parse(selection);
              moves.march({
                src: troop.p,
                dst: path.dst,
                mid: path.mid,
                units: flow.units ?? units,
                generals: (flow.generals ?? many).map((g) => parseInt(g)),
                country: troop.g,
              });
              finish();
            }, selection === null)}
          </>
        );
      }

      case "move": {
        const troop = flow.troop!;
        const generals = getPlaceCountryGeneral(G, troop.g, troop.p);
        if (flow.step === "units") {
          const total = units.reduce((a, b) => a + b, 0);
          return (
            <>
              <div className="sj-section-title">选择移动部队</div>
              <UnitSteppers labels={labelsFor(troop.g)} max={troop.u} value={units} onChange={setUnits} />
              {primary("下一步", () => {
                if (generals.length === 0) next("province", {units, generals: []});
                else next("generals", {units});
              }, total === 0)}
            </>
          );
        }
        if (flow.step === "generals") {
          return (
            <>
              <div className="sj-section-title">选择随行将领</div>
              <CheckStep
                label="随行将领"
                options={generals.map((g) => choose(g.toString(), getGeneralNameByCountry(troop.g, g)))}
                values={many}
                onChange={setMany}
              />
              {primary("下一步", () => next("province", {generals: many}))}
            </>
          );
        }
        if (flow.step === "province") {
          const options = Object.values(ProvinceID).map((p) => choose(p, getProvinceById(p).name));
          return (
            <>
              <div className="sj-section-title">选择目标路</div>
              <RadioStep label="目标路" options={options} value={selection} onChange={setSelection} />
              {primary("下一步", () => {
                if (selection === null) return;
                const regions = provPlaces(G, selection as ProvinceID);
                next("region", {province: selection, place: JSON.stringify(regions)});
              }, selection === null)}
            </>
          );
        }
        const regions: TroopPlace[] = flow.place === undefined ? [] : JSON.parse(flow.place);
        const options = regions.map((r) => choose(JSON.stringify(r), placeToStr(r)));
        return (
          <>
            <div className="sj-section-title">选择目标区域</div>
            <RadioStep label="目标区域" options={options} value={selection} onChange={setSelection} />
            {primary("移动", () => {
              if (selection === null) return;
              const dst = JSON.parse(selection);
              moves.moveTroop({
                src: troop,
                dst,
                country: troop.g,
                units: flow.units ?? units,
                generals: (flow.generals ?? many).map((g) => parseInt(g)),
              });
              finish();
            }, selection === null)}
          </>
        );
      }

      case "dispatch": {
        if (flow.step === "general") {
          const generals = getDispatchableGenerals(G, pid);
          const options = generals.map((g) => choose(g.toString(), getGeneralNameByCountry(ctr, g)));
          return (
            <>
              <div className="sj-section-title">选择要派遣的将领</div>
              <RadioStep label="派遣将领" options={options} value={selection} onChange={setSelection} />
              {primary("下一步", () => {
                if (selection !== null) next("target", {first: selection});
              }, selection === null)}
            </>
          );
        }
        const options = getDispatchDsts(G, pid).map((p) => choose(JSON.stringify(p), placeToStr(p)));
        return (
          <>
            <div className="sj-section-title">选择派遣目标（本方军团所在的区域或关隘）</div>
            <RadioStep label="派遣目标" options={options} value={selection} onChange={setSelection} />
            {primary("派遣", () => {
              if (selection === null || flow.first === undefined) return;
              moves.moveGeneral({dst: JSON.parse(selection), general: parseInt(flow.first), country: ctr});
              finish();
            }, selection === null)}
          </>
        );
      }

      case "tieJun": {
        if (flow.step === "city") {
          const cities = G.jinn.cities.filter((city) => !cityIsBesieged(G, city));
          const options = cities.map((city) => choose(city, getCityText(city)));
          return (
            <>
              <div className="sj-section-title">选择贴军城市（不能是被围困的城市）</div>
              <RadioStep label="贴军城市" options={options} value={selection} onChange={setSelection} />
              {primary("下一步", () => {
                if (selection !== null) next("units", {city: selection});
              }, selection === null)}
            </>
          );
        }
        return (
          <>
            <div className="sj-section-title">选择要贴军的预备部队</div>
            <UnitSteppers labels={UNIT_SHORTHAND[1]} max={G.jinn.standby} value={units} onChange={setUnits} />
            {primary("贴军", () => {
              moves.tieJun({card: flow.card, city: flow.city, units});
              finish();
            }, units.reduce((a, b) => a + b, 0) === 0)}
          </>
        );
      }

      case "heYi": {
        const options = heYiCities(G).map((city) => choose(city, getCityText(city)));
        return (
          <>
            <div className="sj-section-title">选择要割让的城市</div>
            <RadioStep label="割让城市" options={options} value={selection} onChange={setSelection} />
            {primary("割让", () => {
              if (selection === null) return;
              moves.heYi({card: flow.card, city: selection});
              finish();
            }, selection === null)}
          </>
        );
      }

      case "letter": {
        const options = Nations
          .filter((nation) => !G.removedNation.includes(nation as NationID))
          .map((nation) => choose(nation, nation, !canSendLetter(G, ctr, nation as NationID)));
        return (
          <>
            <div className="sj-section-title">选择递交国书的国家</div>
            <RadioStep label="国家" options={options} value={selection} onChange={setSelection} />
            {primary("递交", () => {
              if (selection === null) return;
              moves.letter({nation: selection, card: flow.card});
              finish();
            }, selection === null)}
          </>
        );
      }

      case "deploy": {
        const country = flow.country ?? ctr;
        const force = ctr2pub(G, country);
        if (flow.step === "city") {
          const options = getReinforcementCities(G, country).map((city) => choose(city, getCityText(city)));
          return (
            <>
              <div className="sj-section-title">选择补充城市</div>
              <RadioStep label="补充城市" options={options} value={selection} onChange={setSelection} />
              {primary("下一步", () => {
                if (selection !== null) next("units", {city: selection});
              }, selection === null)}
            </>
          );
        }
        return (
          <>
            <div className="sj-section-title">选择补充部队</div>
            <UnitSteppers labels={labelsFor(country)} max={force.ready} value={units} onChange={setUnits} />
            {primary("补充", () => {
              moves.deploy({city: flow.city, units, country});
              finish();
            }, units.reduce((a, b) => a + b, 0) === 0)}
          </>
        );
      }

      case "recruit": {
        const country = flow.country ?? ctr;
        const force = ctr2pub(G, country);
        return (
          <>
            <div className="sj-section-title">选择征募部队</div>
            <UnitSteppers labels={labelsFor(country)} max={force.standby} value={units} onChange={setUnits} />
            {primary("征募", () => {
              moves.recruitUnit(units);
              finish();
            }, units.reduce((a, b) => a + b, 0) === 0)}
          </>
        );
      }

      case "generalDeploy": {
        const country = flow.country ?? ctr;
        if (flow.step === "city") {
          const options = getReinforcementCities(G, country).map((city) => choose(city, getCityText(city)));
          return (
            <>
              <div className="sj-section-title">选择派遣城市</div>
              <RadioStep label="派遣城市" options={options} value={selection} onChange={setSelection} />
              {primary("下一步", () => {
                if (selection !== null) next("general", {city: selection});
              }, selection === null)}
            </>
          );
        }
        const options = getReadyGenerals(G, pid).map((g) =>
          choose(g.toString(), getGeneralNameByCountry(country, g)));
        return (
          <>
            <div className="sj-section-title">选择派遣将领</div>
            <RadioStep label="派遣将领" options={options} value={selection} onChange={setSelection} />
            {primary("派遣", () => {
              if (selection === null) return;
              moves.deployGeneral({country, general: parseInt(selection), dst: flow.city});
              finish();
            }, selection === null)}
          </>
        );
      }

      case "loseCity": {
        if (flow.step === "city") {
          const options = pub.cities.map((city) => choose(city, getCityText(city)));
          return (
            <>
              <div className="sj-section-title">选择丢失的城市</div>
              <RadioStep label="丢失城市" options={options} value={selection} onChange={setSelection} />
              {primary("下一步", () => {
                if (selection !== null) next("opponent", {city: selection});
              }, selection === null)}
            </>
          );
        }
        const options = [choose("no", "否"), choose("yes", "是")];
        return (
          <>
            <div className="sj-section-title">是否由对手控制</div>
            <RadioStep label="归属" options={options} value={selection} onChange={setSelection} />
            {primary("确认", () => {
              if (selection === null) return;
              moves.loseCity({cityID: flow.city as CityID, opponent: selection === "yes"});
              finish();
            }, selection === null)}
          </>
        );
      }

      case "loseProvince": {
        if (flow.step === "province") {
          const options = pub.provinces.map((p) => choose(p, getProvinceById(p).name));
          return (
            <>
              <div className="sj-section-title">选择丢失的路</div>
              <RadioStep label="丢失的路" options={options} value={selection} onChange={setSelection} />
              {primary("下一步", () => {
                if (selection !== null) next("opponent", {province: selection});
              }, selection === null)}
            </>
          );
        }
        const options = [choose("no", "否"), choose("yes", "是")];
        return (
          <>
            <div className="sj-section-title">是否由对手控制</div>
            <RadioStep label="归属" options={options} value={selection} onChange={setSelection} />
            {primary("确认", () => {
              if (selection === null) return;
              moves.loseProvince({province: flow.province, opponent: selection === "yes"});
              finish();
            }, selection === null)}
          </>
        );
      }

      default:
        return <div className="sj-empty">此操作暂不可用。</div>;
    }
  };

  return (
    <SjPanel title={flowTitle(flow)} testId="sj-flow">
      <div className="sj-breadcrumb" aria-label="操作步骤">
        {steps.map((step, index) => (
          <React.Fragment key={step}>
            {index > 0 && <Icon name="forward" size={12} />}
            {index === current ? <strong>{step}</strong> : <span>{step}</span>}
          </React.Fragment>
        ))}
      </div>
      <div className={cx("sj-flow-body")} style={{marginTop: 8}}>{body()}</div>
    </SjPanel>
  );
};
