/**
 * The war declaration form, inside the War panel: it asks aim, one or two
 * targets and the objective spaces, deriving every list from
 * `engine/declarationTargets.ts`, so no map click is needed and no offered
 * target can be one `declareWar` refuses.
 *
 * Rule 14.1 gets its own rows: the Bismarck and Aux Armes home cards may attack
 * **two different powers**, the second possibly non-player, so the objectives
 * are the legal pairs — 13.0's "up to two spaces" with 14.1's defenders.
 *
 * The choices are local state, clamped on every render (target, objective and
 * second target fall back), so a new impulse cannot leave a stale selection.
 */
import React from "react";
import type {ImperialElegyState, Power, SpaceId} from "../types";
import {spaceLabel} from "../constant/spaces";
import {
  BISMARCK_HOME_CARD,
  JIHAD_HOME_CARD,
  RUSSO_TURKISH_WARS_HOME_CARD,
  isPower,
  warDeclarationAllowsTwoPowers,
  warDeclarationEntitlement,
  warDeclarationMayForbidJoins,
  type WarDeclarationAim,
} from "../engine/rules";
import {
  declarationAimsFor,
  declarationDefenders,
  declarationObjectives,
  declarationSecondObjectives,
  declarationSecondTargets,
  declarationExcludedPowers,
  declarationUnavailableReasons,
  warTargetKey,
  type DeclarationExcludedPower,
  type DeclarationUnavailableReason,
  type WarDeclarationDefender,
} from "../engine/declarationTargets";
import {ITALIAN_UNIFICATION_STATES, hasMarkerWithMinor, minorWarInfo, warTargetFromKey, seekingAidSlots, type WarTarget} from "../engine/limitedWar";
import {ConfirmButton} from "./ConfirmButton";
import {IEPanel} from "./theme";
import {bi, minorPowerName} from "./boardHelpers";
import type {ieT} from "./i18n";

/** The war declaration the panel would send; `null` while none is complete. */
export interface WarDeclaration {
  target: WarTarget;
  aim: WarDeclarationAim;
  objectives: SpaceId[];
  cp: number;
  options: {
    secondTarget?: WarTarget;
    primary?: WarTarget;
    forbidPlayers?: boolean;
    italianBeneficiary?: string;
  } | undefined;
}

export interface WarDeclarationPanelProps {
  G: ImperialElegyState;
  viewer: Power;
  locale: "en" | "zh_CN";
  t: ReturnType<typeof ieT>;
  /** The card title, e.g. "Otto von Bismarck", for the entitlement hint. */
  homeCardTitle: (card: string) => string;
  /** Only the action phase declares war (12.0 / 13.0). */
  canActionCard: boolean;
  /** CP left in this impulse; the ordinary declaration spends 1–4. */
  cpRemaining: number;
  confirmActions: boolean;
  doAction: (fn: () => void, describe?: {label: string; reason?: string}) => void;
  moves: Record<string, (...args: any[]) => void>;
}

const aimLabel = (aim: WarDeclarationAim, t: ReturnType<typeof ieT>): string =>
  aim === "conquest" ? t.conquest : aim === "liberation" ? t.liberation : t.unification;

/** A non-player target's printed name, reached through its home space. */
const minorLabel = (minor: string, locale: "en" | "zh_CN"): string => minorPowerName(locale, minor);

const defenderLabel = (
  entry: WarDeclarationDefender, locale: "en" | "zh_CN", t: ReturnType<typeof ieT>,
): string => {
  const base = typeof entry.target === "string"
    ? t.seats[entry.target]
    : minorLabel(entry.target.minor, locale);
  // 13.4: a named minor is defended by its player ally, so name the player the
  // declaration is really aimed at (13.4.5's allied-minor rows rely on this).
  const ally = isPower(entry.defender) && entry.defender !== entry.target
    ? t.seats[entry.defender]
    : null;
  return ally === null ? base : `${base} (${ally})`;
};

/** Per-gate explanations for player powers that are not offered (shared by both hints). */
const declarationBlockerParts = (
  reasons: readonly DeclarationUnavailableReason[],
  aim: WarDeclarationAim,
  locale: "en" | "zh_CN",
  t: ReturnType<typeof ieT>,
): string[] => {
  const names = (code: "allied" | "truce" | "card-target" | "no-objective"): string =>
    reasons
      .flatMap((reason) => (reason.code === code && "power" in reason ? [reason.power] : []))
      .map((power) => t.seats[power])
      .join(" / ");
  const parts: string[] = [];
  const allied = names("allied");
  if (allied !== "") {
    parts.push(bi(locale,
      `In the same alliance box as ${allied} (8.1.2): allies cannot declare war on each other.`,
      `与${allied}处于同一同盟框（8.1.2），同盟成员之间不能宣战。`));
  }
  const truce = names("truce");
  if (truce !== "") {
    parts.push(bi(locale,
      `Active truce with ${truce} (13.5): truce partners cannot declare war.`,
      `与${truce}有生效中的停战标记（13.5），停战伙伴之间不能宣战。`));
  }
  const cardTarget = names("card-target");
  if (cardTarget !== "") {
    parts.push(bi(locale,
      `The declaration card does not allow targeting ${cardTarget}.`,
      `当前宣战牌不允许以${cardTarget}为目标。`));
  }
  const noObjective = names("no-objective");
  if (noObjective !== "") {
    parts.push(bi(locale,
      `${noObjective} has no space that can be a ${aimLabel(aim, t)} objective.`,
      `${noObjective}没有可作为“${aimLabel(aim, t)}”目标的合法空间。`));
  }
  return parts;
};

/** Bilingual explanation for a list of `declarationUnavailableReasons`. */
const declarationUnavailableText = (
  reasons: readonly DeclarationUnavailableReason[],
  aim: WarDeclarationAim,
  locale: "en" | "zh_CN",
  t: ReturnType<typeof ieT>,
): string => {
  const state = reasons.find((reason) =>
    reason.code === "war" || reason.code === "world-tension" || reason.code === "phase" || reason.code === "eliminated");
  if (state?.code === "war") {
    return bi(locale,
      "A war is already underway. Finish it before declaring another (13.0).",
      "已有一场战争正在进行，结束前不能再次宣战（13.0）。");
  }
  if (state?.code === "world-tension") {
    return bi(locale,
      `World Tension is ${state.wtt}. A new war cannot be declared at 3+ (12.17.1).`,
      `世界紧张为 ${state.wtt}；达到 3 后不能再发动新的战争（12.17.1）。`);
  }
  if (state?.code === "phase") {
    return bi(locale,
      "A war can only be declared during your own Action impulse.",
      "只能在自己的行动轮宣战。");
  }
  if (state?.code === "eliminated") {
    return bi(locale, "An eliminated power cannot declare war.", "已被消灭的列强不能宣战。");
  }

  const parts = declarationBlockerParts(reasons, aim, locale, t);
  if (parts.length === 0) {
    return bi(locale,
      "No other power or non-player power is a legal target for this aim.",
      "当前战争目标下没有合法的其他列强或非玩家势力目标。");
  }
  return bi(locale,
    `No legal ${aimLabel(aim, t)} declaration: `,
    `当前没有合法的“${aimLabel(aim, t)}”宣战：`) + parts.join(" ");
};

/** Bilingual explanation for player powers excluded from the target list altogether. */
const declarationExcludedText = (
  reasons: readonly DeclarationExcludedPower[],
  locale: "en" | "zh_CN",
  t: ReturnType<typeof ieT>,
): string => {
  const parts = declarationBlockerParts(reasons, "conquest", locale, t);
  return parts.length === 0 ? "" : bi(locale, "Not offered as a target: ", "未列入目标：") + parts.join(" ");
};

export const WarDeclarationPanel = (props: WarDeclarationPanelProps) => {
  const {
    G, viewer, locale, t, homeCardTitle, canActionCard, cpRemaining,
    confirmActions, doAction, moves,
  } = props;
  const entitlement = warDeclarationEntitlement(G, viewer);

  const [chosenDefender, setChosenDefender] = React.useState<string>("");
  const [chosenAim, setChosenAim] = React.useState<WarDeclarationAim | null>(null);
  const [chosenObjective, setChosenObjective] = React.useState<SpaceId | "">("");
  const [chosenCp, setChosenCp] = React.useState(2);
  const [chosenSecondObjective, setChosenSecondObjective] = React.useState<SpaceId | "">("");
  const [chosenSecondTarget, setChosenSecondTarget] = React.useState<string>("");
  const [chosenPrimary, setChosenPrimary] = React.useState<string>("");
  const [forbidPlayers, setForbidPlayers] = React.useState(false);
  // Rule 13.2.1: the Italian state receiving any land won, offered only when the
  // viewer holds a marker with one of the two states; GE/AU may choose "no
  // Italian beneficiary" to keep their printed German/citizenship unification.
  const [chosenItalianBeneficiary, setChosenItalianBeneficiary] = React.useState<string>("");
  const italianMarkerChoices = React.useMemo(
    () => ITALIAN_UNIFICATION_STATES.filter((minor) => hasMarkerWithMinor(G, viewer, minor)),
    [G, viewer],
  );
  const italianBeneficiary = React.useMemo(() => {
    if (chosenItalianBeneficiary !== "" && ITALIAN_UNIFICATION_STATES.includes(chosenItalianBeneficiary)) {
      return chosenItalianBeneficiary;
    }
    if (viewer === "GE" || viewer === "AU") return "";
    return italianMarkerChoices[0] ?? "";
  }, [chosenItalianBeneficiary, italianMarkerChoices, viewer]);

  // A stable identity matters: the aim-selection memo below keys on this list,
  // and `declarationAimsFor` builds a fresh array.
  const aims = React.useMemo(
    () => declarationAimsFor(entitlement),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [entitlement?.card ?? null, entitlement?.aim ?? null],
  );
  const declarationBlocked = G.war !== null || G.wtt >= 3 || G.powers[viewer].eliminated;
  // The enumeration checks every space each defender controls against the aim,
  // too much work to repeat while the seat cannot declare; declaring is an
  // Action-phase act (13.0), so only that phase enumerates.
  const enumerate = canActionCard && !declarationBlocked;
  // Only defenders with an objective the aim accepts are offered; otherwise a
  // target the aim cannot reach (no key, or a truce) is a dead dropdown row.
  const allDefenders = React.useMemo(
    () => (enumerate ? declarationDefenders(G, viewer, entitlement) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [G, viewer, entitlement?.card ?? null, entitlement?.aim ?? null, enumerate],
  );
  const defendersForAim = React.useCallback(
    (a: WarDeclarationAim): WarDeclarationDefender[] =>
      allDefenders.filter((candidate) =>
        declarationObjectives(G, viewer, entitlement, candidate, a, null, italianBeneficiary || undefined).length > 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [allDefenders, G, viewer, entitlement?.card ?? null, entitlement?.aim ?? null, italianBeneficiary],
  );
  // One scan in the ordinary case. A printed aim with no legal objective here
  // (Jihad's liberation before any Balkan rebellion) must not own the initial
  // selection, so the first aim that has a target wins.
  const {aim, defenders} = React.useMemo(() => {
    if (chosenAim !== null && aims.includes(chosenAim)) {
      return {aim: chosenAim, defenders: defendersForAim(chosenAim)};
    }
    for (const candidate of aims) {
      const list = defendersForAim(candidate);
      if (list.length > 0) return {aim: candidate, defenders: list};
    }
    return {aim: aims[0], defenders: []};
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chosenAim, aims, defendersForAim]);

  // The generic "no legal target" hint hides which gate fired; ask the engine
  // for the exact blockers (alliance box, truce, card limit, no objective...).
  const noneReason = defenders.length === 0
    ? declarationUnavailableText(
      declarationUnavailableReasons(G, viewer, entitlement, aim, {
        canActionCard,
        italianBeneficiary: italianBeneficiary || undefined,
      }),
      aim, locale, t)
    : undefined;
  // Even with other legal targets, say which player powers the list leaves out
  // (same alliance box, truce, card target list); non-player targets stay quiet.
  const excludedReason = defenders.length === 0
    ? undefined
    : declarationExcludedText(declarationExcludedPowers(G, viewer, entitlement), locale, t);

  const entry: WarDeclarationDefender | undefined =
    defenders.find((candidate) => warTargetKey(candidate.target) === chosenDefender) ?? defenders[0];

  // Rule 14.1: the second target and the primary defender are offered only when
  // the live home card prints the two-target clause for the chosen aim; the
  // second may be a non-player power, and only ones with their own legal
  // objective survive, so the pair can always be completed.
  const twoTargetEligible = entitlement !== null && entry !== undefined
    && warDeclarationAllowsTwoPowers(entitlement.card, aim);
  const secondTargetOptions = React.useMemo(
    () => (twoTargetEligible && entry !== undefined
      ? declarationSecondTargets(G, viewer, entitlement, entry, aim)
      : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [twoTargetEligible, G, viewer, entitlement?.card ?? null, entitlement?.aim ?? null, entry, aim],
  );
  const secondEntry: WarDeclarationDefender | undefined =
    secondTargetOptions.find((candidate) => warTargetKey(candidate.target) === chosenSecondTarget);
  // The spaces the declaration may name: a target pair uses both lists, so a
  // pair such as FR + Denmark can take one objective from either.
  const objectives = React.useMemo(
    () => (entry === undefined
      ? []
      : declarationObjectives(G, viewer, entitlement, entry, aim, secondEntry, italianBeneficiary || undefined)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [G, viewer, entitlement?.card ?? null, entitlement?.aim ?? null, entry, aim, secondEntry, italianBeneficiary],
  );
  const objective: SpaceId | "" =
    chosenObjective !== "" && objectives.includes(chosenObjective) ? chosenObjective : objectives[0] ?? "";
  // Rule 13.0: "the attacker chooses up to two spaces".  The second one is
  // optional, so the ordinary single-target declaration offers the same list.
  const secondObjectives = React.useMemo(
    () => (entry === undefined || objective === ""
      ? []
      : declarationSecondObjectives(
        G, viewer, entitlement, entry, aim, objective as SpaceId, secondEntry ?? null,
        italianBeneficiary || undefined,
      )),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [G, viewer, entitlement?.card ?? null, entitlement?.aim ?? null, entry, aim, objective, secondEntry, italianBeneficiary],
  );
  const secondObjective: SpaceId | "" =
    chosenSecondObjective !== "" && secondObjectives.includes(chosenSecondObjective)
      ? chosenSecondObjective
      : "";
  // 14.1: "the defending players determine, between the two of them, who the
  // primary defender is". Only a player power can be primary (14.1 uses it for
  // the capital that ends the war); a minor pair has none to choose.
  const primaryChoices: Power[] = [entry?.target, secondEntry?.target]
    .filter((candidate): candidate is Power => typeof candidate === "string");
  const primary: Power | "" = primaryChoices.includes(chosenPrimary as Power)
    ? chosenPrimary as Power
    : primaryChoices[0] ?? "";

  const forbidPlayersAllowed = entitlement !== null && warDeclarationMayForbidJoins(entitlement.card);
  // The card funds the declaration with its printed CP; an ordinary one picks
  // 1–4 out of the impulse (13.0). Errata 12.17: an ordinary declaration spends
  // the whole card played this impulse, so the panel locks CP to that card.
  const impulseCp = G.impulseCardCp ?? null;
  const cp = entitlement !== null ? entitlement.cp : impulseCp ?? chosenCp;
  const enoughCp = impulseCp !== null ? cpRemaining === impulseCp : cpRemaining >= cp;
  const canDeclare = canActionCard && objective !== "" && (entitlement !== null || enoughCp);

  const declaration: WarDeclaration | null = entry === undefined || objective === ""
    ? null
    : {
      target: entry.target,
      aim,
      objectives: secondObjective === "" ? [objective] : [objective, secondObjective],
      cp,
      options: {
        ...(secondEntry === undefined
          ? {}
          // 14.1's primary is a *player* power; a pair of two non-player
          // powers has none to determine, so the clause is omitted.
          : {
            secondTarget: secondEntry.target,
            ...(primaryChoices.length > 0 ? {primary: primary as Power} : {}),
          }),
        ...(forbidPlayersAllowed && forbidPlayers ? {forbidPlayers: true} : {}),
        ...(italianBeneficiary !== "" ? {italianBeneficiary} : {}),
      },
    };
  const options = declaration === null ? undefined : declaration.options;
  const hasOptions = options !== undefined && Object.keys(options).length > 0;

  // Rule 13.4.2: a declaration on a non-player power without a player ally
  // makes it seek aid (diplomacy-marker holder, then the 13.4.3 table's
  // 1st/2nd/3rd Choice). `seekingAidSlots` is the enumeration `beginSeekingAid`
  // runs, so the hint cannot name a player the move would never ask (Bismarck's
  // join ban suppresses it entirely).
  const aidHint = React.useMemo(() => {
    // Only the first target runs the 13.4 chain; a second non-player target is
    // recorded as a co-defender minor. Errata 13.4.5 is the exception: an
    // unaligned first target beside a minor with a player ally immediately
    // allies that player and runs no 13.4.2 aid search — past the five-ally cap
    // and even when joins are forbidden.
    const minor = entry === undefined || typeof entry.target === "string" ? null : entry.target.minor;
    if (minor === null) return null;
    const firstInfo = minorWarInfo(G, viewer, minor);
    const secondInfo = secondEntry !== undefined && typeof secondEntry.target !== "string"
      ? minorWarInfo(G, viewer, secondEntry.target.minor)
      : null;
    const pairAlly = secondInfo !== null && secondInfo.ok && secondInfo.ally !== null
      && firstInfo.ok && firstInfo.ally === null
      ? secondInfo.ally
      : null;
    if (pairAlly !== null) return {minor, forbidden: false, slots: [], pairAlly, alliedSeconds: []};
    const forbidden = forbidPlayersAllowed && forbidPlayers;
    const slots = forbidden ? [] : seekingAidSlots(G, viewer, minor);
    // The aid search only runs while no allied minor is named beside this
    // target; picking one turns the declaration into 13.4.5.
    const alliedSeconds = firstInfo.ok && firstInfo.ally === null
      ? secondTargetOptions.filter((candidate) =>
        typeof candidate.target !== "string" && isPower(candidate.defender))
      : [];
    return {minor, forbidden, slots, pairAlly: null, alliedSeconds};
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [G, viewer, entry, secondEntry, forbidPlayersAllowed, forbidPlayers, secondTargetOptions]);

  const reason = canDeclare
    ? undefined
    : G.war !== null
      ? bi(locale, "A war is already underway. Finish it before declaring another (13.0).", "已有一场战争正在进行，结束前不能再次宣战（13.0）。")
      : G.wtt >= 3
      ? bi(locale, `World Tension is ${G.wtt}. A new war cannot be declared at 3+ (12.17.1).`, `世界紧张为 ${G.wtt}；达到 3 后不能再发动新的战争（12.17.1）。`)
      : !canActionCard
      ? bi(locale, "A war can only be declared during your own Action impulse.", "只能在自己的行动轮宣战。")
      : objective === ""
        ? (noneReason ?? bi(locale, "No legal objective for this defender and aim.", "该防守方与战争目标下没有合法目标空间。"))
        : impulseCp !== null && cpRemaining !== impulseCp
          ? bi(locale, `Errata 12.17: the whole ${impulseCp} CP card must pay for the war; ${cpRemaining} CP remain.`, `勘误 12.17：必须用整张 ${impulseCp} CP 的牌支付战争；当前剩余 ${cpRemaining} CP。`)
          : bi(locale, `Needs ${cp} CP in this impulse.`, `本行动轮需要 ${cp} CP。`);

  const title = entitlement !== null
    ? bi(locale, `Declare war — ${homeCardTitle(entitlement.card)}`, `宣战 — ${homeCardTitle(entitlement.card)}`)
    : t.declareWar;
  // The prose (aid chain, entitlement, two-target clause, excluded powers) is the
  // explanation, not a control: it folds under the summary. A non-player target's
  // 13.4.2 aid chain decides who joins the war (and a join ban changes that), and a
  // list of excluded powers explains the dropdown itself, so both open the fold.
  const detailsOpen = aidHint !== null || (excludedReason !== undefined && excludedReason !== "");

  return (
    <IEPanel title={title}>
      <div className="ie-war-declare" data-testid="ie-war-declare">
        <div className="ie-inline">
          <span className="ie-inline" role="group" aria-label={t.warAim}>
            {entitlement?.aim !== null && entitlement?.aim !== undefined ? (
              <span className="ie-chip" data-testid="ie-war-declare-aim-locked">{aimLabel(entitlement.aim, t)}</span>
            ) : (
              aims.map((option) => (
                <button
                  key={option}
                  type="button"
                  className={`ie-chip${option === aim ? " selected" : ""}`}
                  data-testid={`ie-war-declare-aim-${option}`}
                  aria-pressed={option === aim}
                  onClick={() => {
                    setChosenAim(option);
                    setChosenObjective("");
                    setChosenSecondObjective("");
                    setChosenSecondTarget("");
                    setChosenPrimary("");
                  }}
                >
                  {aimLabel(option, t)}
                </button>
              ))
            )}
          </span>
          {aim === "unification" && italianMarkerChoices.length > 0 && (
            <label className="ie-inline">
              <span className="ie-muted">{bi(locale, "Italian beneficiary", "意大利受赠邦国")}</span>
              <select
                className="ie-select"
                data-testid="ie-war-italian-beneficiary"
                value={italianBeneficiary}
                onChange={(event) => {
                  setChosenItalianBeneficiary(event.target.value);
                  setChosenObjective("");
                  setChosenSecondObjective("");
                }}
                title={bi(locale,
                  "Rule 13.2.1: the state that receives any conquered land.",
                  "规则 13.2.1：接收所征服领土的意大利邦国。")}
              >
                {(viewer === "GE" || viewer === "AU") && (
                  <option value="">{bi(locale, "No Italian beneficiary (German/citizenship war)", "不指定意大利邦国（德意志/公民权战争）")}</option>
                )}
                {ITALIAN_UNIFICATION_STATES.map((minor) => (
                  <option key={minor} value={minor}>
                    {minor === "Sardinia-Piedmont"
                      ? bi(locale, "Sardinia-Piedmont", "撒丁-皮埃蒙特")
                      : bi(locale, "Kingdom of the Two Sicilies", "两西西里王国")}
                  </option>
                ))}
              </select>
            </label>
          )}
          {entitlement !== null || impulseCp !== null ? (
            <span className="ie-chip" data-testid="ie-war-declare-cp-locked">{cp} CP</span>
          ) : (
            <label className="ie-inline">
              <span className="ie-muted">{t.cp}</span>
              <select
                className="ie-select"
                data-testid="ie-war-declare-cp"
                value={chosenCp}
                onChange={(event) => setChosenCp(Number(event.target.value))}
                title={t.cp}
              >
                {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n} CP</option>)}
              </select>
            </label>
          )}
        </div>
        {defenders.length === 0 ? (
          <div className="ie-hint" data-testid="ie-war-declare-none">{noneReason}</div>
        ) : (
          <>
            <div className="ie-inline">
              <label className="ie-inline">
                <span className="ie-muted">{t.target}</span>
                <select
                  className="ie-select"
                  data-testid="ie-war-declare-defender"
                  value={entry === undefined ? "" : warTargetKey(entry.target)}
                  onChange={(event) => {
                    setChosenDefender(event.target.value);
                    setChosenObjective("");
                    setChosenSecondObjective("");
                    setChosenSecondTarget("");
                    setChosenPrimary("");
                  }}
                  title={t.target}
                >
                  {defenders.map((candidate) => (
                    <option key={warTargetKey(candidate.target)} value={warTargetKey(candidate.target)}>
                      {defenderLabel(candidate, locale, t)}
                    </option>
                  ))}
                </select>
              </label>
              {/* Rule 14.1: the GE and FR home cards may attack two different
                  powers with one declaration; a non-player power is offered too. */}
              {twoTargetEligible && secondTargetOptions.length > 0 && (
                <label className="ie-inline">
                  <span className="ie-muted">{bi(locale, "Second target", "第二目标")}</span>
                  <select
                    className="ie-select"
                    data-testid="ie-war-second-power"
                    value={secondEntry === undefined ? "" : warTargetKey(secondEntry.target)}
                    onChange={(event) => {
                      setChosenSecondTarget(event.target.value);
                      setChosenObjective("");
                      setChosenSecondObjective("");
                      setChosenPrimary("");
                    }}
                    title={bi(locale, "Second target (14.1)", "第二目标（14.1）")}
                  >
                    <option value="">{bi(locale, "One target", "单一目标")}</option>
                    {secondTargetOptions.map((candidate) => (
                      <option key={warTargetKey(candidate.target)} value={warTargetKey(candidate.target)}>
                        {defenderLabel(candidate, locale, t)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            <div className="ie-inline">
              <label className="ie-inline">
                <span className="ie-muted">{bi(locale, "Objective", "目标空间")}</span>
                <select
                  className="ie-select"
                  data-testid="ie-war-declare-objective"
                  value={objective}
                  onChange={(event) => {
                    setChosenObjective(event.target.value as SpaceId);
                    setChosenSecondObjective("");
                  }}
                  title={t.objectives}
                >
                  {objectives.length === 0 && <option value="">—</option>}
                  {objectives.map((id) => <option key={id} value={id}>{spaceLabel(id, locale)}</option>)}
                </select>
              </label>
              {secondObjectives.length > 0 && (
                <label className="ie-inline">
                  <span className="ie-muted">{bi(locale, "Second objective", "第二目标空间")}</span>
                  <select
                    className="ie-select"
                    data-testid="ie-war-declare-second-objective"
                    value={secondObjective}
                    onChange={(event) => setChosenSecondObjective(event.target.value as SpaceId | "")}
                    title={t.objectives}
                  >
                    <option value="">{bi(locale, "One objective", "单一目标")}</option>
                    {secondObjectives.map((id) => <option key={id} value={id}>{spaceLabel(id, locale)}</option>)}
                  </select>
                </label>
              )}
              {primaryChoices.length > 1 && (
                <select
                  className="ie-select"
                  data-testid="ie-war-primary-defender"
                  value={primary}
                  onChange={(event) => setChosenPrimary(event.target.value as Power)}
                  title={bi(locale, "Primary defender (14.1)", "主要防守方（14.1）")}
                >
                  {primaryChoices.map((p) => (
                    <option key={p} value={p}>{bi(locale, `Primary: ${t.seats[p]}`, `主要防守方：${t.seats[p]}`)}</option>
                  ))}
                </select>
              )}
              {forbidPlayersAllowed && (
                <label className="ie-inline ie-war-forbid" data-testid="ie-war-forbid-join">
                  <input
                    type="checkbox"
                    checked={forbidPlayers}
                    onChange={(event) => setForbidPlayers(event.target.checked)}
                  />
                  {bi(locale, "Forbid player allies", "禁止玩家盟友参战")}
                </label>
              )}
              {declaration !== null && entry !== undefined && (
                <div className="ie-hint ie-war-declare-summary" data-testid="ie-war-declare-summary" role="status">
                  <strong>{bi(locale, "Declaration summary", "宣战摘要")}:</strong>{" "}
                  {bi(locale, `${t.seats[viewer]} declares`, `${t.seats[viewer]} 宣战`)}{" "}
                  {aimLabel(declaration.aim, t)} → {defenderLabel(entry, locale, t)}
                  {secondEntry !== undefined && ` + ${defenderLabel(secondEntry, locale, t)}`}
                  {" · "}{bi(locale, "Objectives", "目标空间")}:{" "}
                  {declaration.objectives.map((id) => spaceLabel(id, locale)).join(", ")}
                  {" · "}{declaration.cp} CP
                  {declaration.options?.forbidPlayers === true && ` · ${bi(locale, "no player allies may join", "禁止玩家盟友参战")}`}
                  {italianBeneficiary !== "" && ` · ${bi(locale, `Italian beneficiary: ${italianBeneficiary}`, `意大利受赠邦国：${italianBeneficiary}`)}`}
                  {primaryChoices.length > 1 && ` · ${bi(locale, `Primary defender: ${t.seats[primary]}`, `主要防守方：${t.seats[primary]}`)}`}
                </div>
              )}
              {/* Declaring war cannot be undone, so it arms first like every
                  other irreversible control; the label carries the CP price. */}
              <ConfirmButton
                className="ie-btn"
                data-testid="ie-declare-war"
                disabled={!canDeclare || declaration === null}
                confirm={confirmActions}
                confirmLabel={bi(locale,
                  `Confirm: declare war (${cp} CP)`,
                  `确认：宣战（${cp} CP）`)}
                onConfirm={() => {
                  if (declaration === null) return;
                  doAction(
                    () => moves.declareWar(
                      declaration.target,
                      declaration.aim,
                      declaration.objectives,
                      declaration.cp,
                      hasOptions ? options : undefined,
                    ),
                    {
                      label: bi(locale, `Declare war (${cp} CP)`, `宣战（${cp} CP）`),
                      reason,
                    },
                  );
                }}
              >
                {t.declareWar}
              </ConfirmButton>
            </div>

            {/* The prose explains the choice; it is not a control, so it sits in
                one fold under the summary. A non-player target's 13.4.2 aid chain
                (or the list of powers the aim leaves out) decides who fights, so
                those open the fold by themselves. */}
            {((excludedReason !== undefined && excludedReason !== "")
              || entitlement !== null || twoTargetEligible || aidHint !== null
              || secondObjectives.length > 0) && (
              <details className="ie-war-fold" data-testid="ie-war-declare-notes" open={detailsOpen}>
                <summary className="ie-war-fold-summary">
                  {bi(locale, "Why this declaration", "宣战说明与限制")}
                  {aidHint !== null && <span className="ie-war-fold-hint"> · {bi(locale, "aid search (13.4.2)", "求援（13.4.2）")}</span>}
                </summary>
            {excludedReason !== undefined && excludedReason !== "" && (
              <div className="ie-hint" data-testid="ie-war-unavailable-targets">{excludedReason}</div>
            )}
            {entitlement !== null && (
              <div className="ie-hint" data-testid="ie-war-entitlement">
                {bi(locale,
                  `${entitlement.card === BISMARCK_HOME_CARD ? "Bismarck" : "The card"} funds this declaration with its printed CP; pick the target and objective here.`,
                  `本牌以印制的 CP 支付宣战费用；在此选择目标与目标空间。`)}
              </div>
            )}
            {twoTargetEligible && (
              <div className="ie-hint" data-testid="ie-war-two-powers">
                {bi(locale,
                  "This card may name a second target; the defenders agree on the primary, and the attacker decides if they cannot.",
                  "本牌可同时指定第二个目标；防守方协商主要防守方，协商不成则由进攻方决定。")}
              </div>
            )}
            {aidHint !== null && (
              <div className="ie-hint" data-testid="ie-war-nonplayer-aid">
                {aidHint.pairAlly !== null
                  ? bi(locale,
                    `Errata 13.4.5: ${minorLabel(aidHint.minor, locale)} immediately allies ${t.seats[aidHint.pairAlly]} (the ally of the other named minor), even when that player already holds five minor power allies; it runs no aid search, even if you forbid joins.`,
                    `勘误 13.4.5：${minorLabel(aidHint.minor, locale)}立即与${t.seats[aidHint.pairAlly]}（另一目标小国的盟友）结盟，即使该玩家已有五个小国盟友也照样发生；不进行求援，即使你禁止其他玩家参战。`)
                  : aidHint.forbidden
                  ? bi(locale,
                    "You forbid other players from joining: the non-player power defends alone (13.4.2 / 15.4.2).",
                    "你已禁止其他玩家参战：该非玩家势力将独自防守（13.4.2 / 15.4.2）。")
                  : (
                    <>
                      {bi(locale,
                        "This target is a non-player power with no player ally. It will seek aid (13.4.2):",
                        "该目标是没有玩家盟友的非玩家势力，会寻求援助（13.4.2）：")}
                      {aidHint.slots.length > 0 && (
                        <span data-testid="ie-war-nonplayer-aid-candidates">
                          {" "}
                          {aidHint.slots
                            .map((slot) => {
                              const who = slot.candidates.map((p) => t.seats[p]).join(" / ");
                              const step = slot.diplomacy
                                ? bi(locale, "diplomacy marker", "外交标记")
                                : bi(locale, `choice ${slot.step - 1}`, `第 ${slot.step - 1} 选择`);
                              return `${minorLabel(aidHint.minor, locale)}: ${step} — ${who}${slot.rollOff ? " (*)" : ""}`;
                            })
                            .join("; ")}
                        </span>
                      )}
                      {aidHint.slots.length > 0 && (
                        <span>
                          {" "}
                          {bi(locale,
                            `The first player who accepts immediately gains the alliance with ${minorLabel(aidHint.minor, "en")} and fights you as the defending primary (13.4.2 / 13.4).`,
                            `第一个接受援助的玩家会立即获得${minorLabel(aidHint.minor, "zh_CN")}的结盟，并作为防守主方与你作战（13.4.2 / 13.4）。`)}
                        </span>
                      )}
                      {aidHint.slots.length === 0 && (
                        <span>
                          {" "}
                          {bi(locale,
                            "no player may aid it, so it defends alone (15.4.2).",
                            "没有玩家可以援助它，因此它独自防守（15.4.2）。")}
                        </span>
                      )}
                      {aidHint.slots.some((slot) => slot.rollOff) && (
                        <span>
                          {" "}
                          {bi(locale,
                            "(*) both players roll off, higher roll asks first.",
                            "(*) 两名玩家掷骰比大小，点数高者先被询问。")}
                        </span>
                      )}
                      {secondEntry !== undefined && typeof secondEntry.target !== "string" && (
                        <span>
                          {" "}
                          {bi(locale,
                            `The second target, ${minorLabel(secondEntry.target.minor, locale)}, joins the defending side with the war; only the first target runs the aid search.`,
                            `第二目标${minorLabel(secondEntry.target.minor, locale)}随战争加入防守方；求援只针对第一目标。`)}
                        </span>
                      )}
                      {secondEntry === undefined && aidHint.alliedSeconds.length > 0 && (
                        <span data-testid="ie-war-nonplayer-pair-preview">
                          {" "}
                          {bi(locale,
                            `Name a minor with a player ally as the second target (${aidHint.alliedSeconds.map((candidate) => defenderLabel(candidate, locale, t)).join(" / ")}) and this one instead allies that player immediately, past the five-ally cap, with no aid search (errata 13.4.5).`,
                            `若第二目标选择有玩家盟友的小国（${aidHint.alliedSeconds.map((candidate) => defenderLabel(candidate, locale, t)).join(" / ")}），本小国将立即与该玩家结盟（即使对方已有五个小国盟友），不进行求援（勘误 13.4.5）。`)}
                        </span>
                      )}
                    </>
                  )}
              </div>
            )}
            {secondObjectives.length > 0 && (
              <div className="ie-hint" data-testid="ie-war-two-objectives">
                {bi(locale,
                  "A war may target up to two spaces; a conquest may include only one key (13.0 / 13.3).",
                  "战争可指定至多两个空间；征服战争至多包含一个关键区（13.0 / 13.3）。")}
              </div>
            )}
            {entitlement?.card === RUSSO_TURKISH_WARS_HOME_CARD && (
              <div className="ie-hint" data-testid="ie-war-target-rule">
                {bi(locale,
                  "Russo-Turkish Wars may only declare war on the Ottomans.",
                  "《俄土战争》只能对奥斯曼宣战。")}
              </div>
            )}
            {entitlement?.card === JIHAD_HOME_CARD && (
              <div className="ie-hint" data-testid="ie-war-target-rule">
                {bi(locale,
                  "Jihad may only declare war on Russia or a power controlling an Ottoman home space.",
                  "《圣战》只能对俄国或控制奥斯曼本土空间的国家宣战。")}
              </div>
            )}
              </details>
            )}
            {reason !== undefined && (
              <div className="ie-hint" data-testid="ie-war-declare-reason">{reason}</div>
            )}
          </>
        )}
      </div>
    </IEPanel>
  );
};
