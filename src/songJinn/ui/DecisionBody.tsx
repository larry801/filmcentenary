import React from "react";
import {DecisionTroop, DecisionView} from "./decision";
import {SjButton, cx} from "./primitives";

type UnitArray = number[];

const zeros = (max: UnitArray): UnitArray => max.map(() => 0);

const sum = (values: UnitArray): number => values.reduce((a, b) => a + b, 0);

export const UnitSteppers = ({
  labels,
  max,
  value,
  onChange,
  disabled,
}: {
  labels: string[];
  max: UnitArray;
  value: UnitArray;
  onChange: (next: UnitArray) => void;
  disabled?: boolean;
}) => (
  <div className="sj-unit-grid">
    {labels.map((label, index) => (
      <div className="sj-unit" key={`${label}-${index}`}>
        <span className="sj-unit-name">{label}</span>
        <span className="sj-stepper">
          <button
            type="button"
            aria-label={`${label}减一`}
            disabled={disabled || value[index] <= 0}
            onClick={() => {
              const next = [...value];
              next[index] = Math.max(0, next[index] - 1);
              onChange(next);
            }}
          >−</button>
          <output aria-label={`${label}数量`}>{value[index]}</output>
          <button
            type="button"
            aria-label={`${label}加一`}
            disabled={disabled || value[index] >= max[index]}
            onClick={() => {
              const next = [...value];
              next[index] = Math.min(max[index], next[index] + 1);
              onChange(next);
            }}
          >+</button>
        </span>
        <span className="sj-muted sj-num">/ {max[index]}</span>
      </div>
    ))}
  </div>
);

const TroopPicker = ({
  troops,
  selected,
  onSelect,
}: {
  troops: DecisionTroop[];
  selected: string | null;
  onSelect: (key: string) => void;
}) => (
  <div className="sj-choice-list">
    {troops.length === 0 && <div className="sj-empty">没有可选的军团。</div>}
    {troops.map((troop) => (
      <label className="sj-choice" data-disabled="false" key={troop.key}>
        <input
          type="radio"
          name="sj-troop"
          checked={selected === troop.key}
          onChange={() => onSelect(troop.key)}
        />
        <span>{troop.label}</span>
        <span className="sj-choice-hint sj-num">{troop.max.join(" / ")}</span>
      </label>
    ))}
  </div>
);

export const DecisionBody = ({
  decision,
  onSubmit,
}: {
  decision: DecisionView;
  onSubmit: (value: any) => void;
}) => {
  const [selected, setSelected] = React.useState<string | null>(null);
  const [selectedMany, setSelectedMany] = React.useState<string[]>([]);
  const [units, setUnits] = React.useState<UnitArray>([]);
  const [troopKey, setTroopKey] = React.useState<string | null>(null);
  const [ready, setReady] = React.useState<UnitArray>([]);
  const [standby, setStandby] = React.useState<UnitArray>([]);
  const [second, setSecond] = React.useState<string | null>(null);
  const [sent, setSent] = React.useState(false);

  React.useEffect(() => {
    setSent(false);
    const firstEnabled = decision.choices?.find((c) => !c.disabled);
    setSelected(firstEnabled === undefined ? null : firstEnabled.value);
    setSelectedMany([]);
    setUnits(decision.unitMax === undefined ? [] : zeros(decision.unitMax));
    setTroopKey(decision.troops !== undefined && decision.troops.length > 0 ? decision.troops[0].key : null);
    const firstTroop = decision.troops !== undefined && decision.troops.length > 0 ? decision.troops[0] : null;
    setReady(firstTroop === null ? [] : zeros(firstTroop.max));
    setStandby(firstTroop === null ? [] : zeros(firstTroop.max));
    setSecond(decision.kind === "rescue" || decision.troops === undefined || decision.troops.length === 0
      ? null
      : decision.troops[0].key);
  }, [decision.id]);

  const troop = decision.troops?.find((t) => t.key === troopKey) ?? null;

  const choiceValid = selected !== null && !(decision.choices ?? []).find((c) => c.value === selected)?.disabled;
  const multiValid =
    selectedMany.length >= (decision.min ?? 0) &&
    (decision.max === undefined || selectedMany.length <= decision.max);
  const unitsValid = units.length > 0 && sum(units) > 0;
  const removeUnitValid =
    troop !== null &&
    units.length > 0 &&
    sum(units) > 0 &&
    (decision.unitTotal === undefined || sum(units) === decision.unitTotal);
  const damageValid =
    troop !== null &&
    ready.length === troop.max.length &&
    standby.length === troop.max.length &&
    sum(ready) + sum(standby) > 0 &&
    ready.every((count, index) => count + standby[index] <= troop.max[index]);
  const rescueValid = selected !== null && second !== null;

  const primaryDisabled =
    decision.kind === "choice" ? !choiceValid :
    decision.kind === "multi" ? !multiValid :
    decision.kind === "units" ? !unitsValid :
    decision.kind === "removeUnit" ? !removeUnitValid :
    decision.kind === "damage" ? !damageValid :
    decision.kind === "rescue" ? !rescueValid :
    false;

  const submit = () => {
    if (sent) return;
    setSent(true);
    switch (decision.kind) {
      case "choice":
        if (selected !== null) onSubmit(selected);
        break;
      case "multi":
        onSubmit(selectedMany);
        break;
      case "units":
        onSubmit(units);
        break;
      case "removeUnit":
        if (troop !== null) onSubmit({troop, units});
        break;
      case "damage":
        if (troop !== null) onSubmit({troop, ready, standby});
        break;
      case "rescue":
        if (selected !== null && second !== null) onSubmit({card: selected, general: second});
        break;
      case "info":
      default:
        onSubmit(undefined);
        break;
    }
  };

  return (
    <>
      {decision.instruction !== "" && <p className="sj-decision-instruction">{decision.instruction}</p>}

      {decision.kind === "choice" && (
        <div className="sj-choice-list" role="radiogroup" aria-label={decision.title}>
          {(decision.choices ?? []).map((c) => (
            <label className="sj-choice" data-disabled={c.disabled ? "true" : "false"} key={c.value}>
              <input
                type="radio"
                name={`sj-choice-${decision.id}`}
                checked={selected === c.value}
                disabled={c.disabled}
                onChange={() => setSelected(c.value)}
              />
              <span>{c.label}</span>
              {c.hint !== undefined && <span className="sj-choice-hint">{c.hint}</span>}
            </label>
          ))}
        </div>
      )}

      {decision.kind === "multi" && (
        <div className="sj-choice-list" role="group" aria-label={decision.title}>
          {(decision.choices ?? []).map((c) => (
            <label className="sj-choice" data-disabled={c.disabled ? "true" : "false"} key={c.value}>
              <input
                type="checkbox"
                checked={selectedMany.includes(c.value)}
                disabled={c.disabled}
                onChange={() => {
                  setSelectedMany((prev) => prev.includes(c.value)
                    ? prev.filter((v) => v !== c.value)
                    : [...prev, c.value]);
                }}
              />
              <span>{c.label}</span>
              {c.hint !== undefined && <span className="sj-choice-hint">{c.hint}</span>}
            </label>
          ))}
        </div>
      )}

      {decision.kind === "units" && decision.unitMax !== undefined && (
        <UnitSteppers
          labels={decision.unitLabels ?? []}
          max={decision.unitMax}
          value={units}
          onChange={setUnits}
        />
      )}

      {(decision.kind === "removeUnit" || decision.kind === "damage") && (
        <>
          <div className="sj-section-title">选择军团</div>
          <TroopPicker
            troops={decision.troops ?? []}
            selected={troopKey}
            onSelect={(key) => {
              setTroopKey(key);
              const next = decision.troops?.find((t) => t.key === key) ?? null;
              setUnits(next === null ? [] : zeros(next.max));
              setReady(next === null ? [] : zeros(next.max));
              setStandby(next === null ? [] : zeros(next.max));
            }}
          />
          {troop !== null && decision.kind === "removeUnit" && (
            <>
              <div className="sj-section-title">选择要消灭的部队</div>
              <UnitSteppers labels={decision.unitLabels ?? []} max={troop.max} value={units} onChange={setUnits} />
              {decision.unitTotal !== undefined && (
                <p className={cx("sj-sub", removeUnitValid ? "sj-muted" : "sj-chip-owed")}>
                  须正好消灭 {decision.unitTotal} 个部队，已选 {sum(units)} 个
                </p>
              )}
            </>
          )}
          {troop !== null && decision.kind === "damage" && (
            <>
              <div className="sj-section-title">消灭</div>
              <UnitSteppers
                labels={decision.unitLabels ?? []}
                max={troop.max.map((m, index) => m - ready[index])}
                value={standby}
                onChange={setStandby}
              />
              <div className="sj-section-title">击溃（进入预备区）</div>
              <UnitSteppers
                labels={decision.unitLabels ?? []}
                max={troop.max.map((m, index) => m - standby[index])}
                value={ready}
                onChange={setReady}
              />
              <p className={cx("sj-sub", damageValid ? "sj-muted" : "sj-chip-owed")}>
                剩余未分配：{troop.max.map((m, index) => m - ready[index] - standby[index]).join(" / ")}
              </p>
            </>
          )}
        </>
      )}

      {decision.kind === "rescue" && (
        <>
          <div className="sj-section-title">第一步：选择发展牌</div>
          <div className="sj-choice-list" role="radiogroup" aria-label="选择发展牌">
            {(decision.choices ?? []).map((c) => (
              <label className="sj-choice" key={c.value}>
                <input
                  type="radio"
                  name={`sj-rescue-card-${decision.id}`}
                  checked={selected === c.value}
                  onChange={() => setSelected(c.value)}
                />
                <span>{c.label}</span>
              </label>
            ))}
          </div>
          <div className="sj-section-title">第二步：选择将领</div>
          <div className="sj-choice-list" role="radiogroup" aria-label="选择将领">
            {(decision.troops ?? []).map((t) => (
              <label className="sj-choice" key={t.key}>
                <input
                  type="radio"
                  name={`sj-rescue-general-${decision.id}`}
                  checked={second === t.key}
                  onChange={() => setSecond(t.key)}
                />
                <span>{t.label}</span>
              </label>
            ))}
          </div>
        </>
      )}

      <div className="sj-decision-actions">
        <SjButton variant="primary" disabled={primaryDisabled || sent} onClick={submit}>
          {decision.primaryLabel}
        </SjButton>
      </div>
    </>
  );
};
