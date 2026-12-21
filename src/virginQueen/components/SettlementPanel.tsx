import React from "react";
import {controllerName, isPower, MINOR_POWERS, MinorPower, NavalKind, VQLocale} from "../constant/general";
import {localizeLogLine} from "../logText";
import type {SettlementKind, SettlementReview, SettlementValue} from "../settlement";
import {encodeWinterNavalAllocation, parseWinterNavalAllocation} from "../util";
import {VqButton} from "../ui";
import {placeLabel, type VirginQueenBoardProps} from "./board/helpers";

const titles: Record<SettlementKind, [string, string]> = {
    field: ["Field battle", "野战"], assault: ["Assault", "强攻"], navalBattle: ["Naval battle", "海战"], foreign: ["Foreign war", "境外战争"],
    military: ["Military action", "军事行动"], event: ["Card effect", "卡牌效果"], diplomacy: ["Diplomacy", "外交"],
    religion: ["Religion", "宗教"], espionage: ["Espionage", "谍报"], piracy: ["Piracy", "海盗袭击"], voyage: ["Voyage", "航行"],
    colonies: ["Colonies", "殖民地"], cleanup: ["Winter upkeep", "冬季清理"], ports: ["Return to port", "返港与海军损失"],
    quarters: ["Winter quarters", "返营与损耗"], alliances: ["Alliance expiry", "联盟清理"], replacements: ["Replacements", "补充兵力"],
    voyages: ["Returning expeditions", "远航归来"], influence: ["Influence reset", "影响力重置"], league: ["Catholic League", "天主教联盟"],
    marriages: ["Royal marriages", "王室婚姻"], aging: ["Royal aging", "王室老化"], patronage: ["Patronage", "艺术与科学赞助"],
    scoring: ["Annual scoring", "年度计分"], annual: ["Victory determination", "年度与剧本胜利判定"], automatic: ["Automatic victory", "自动胜利判定"],
};
const labels: Record<string, string> = {
    armada: "无敌舰队", location: "位置", strength: "战力", offMap: "图外宗教转换", majorInfluence: "大国影响力", informants: "活跃线人",
    morisco: "摩尔人动荡", winterLeader: "冬季将领去向", captured: "被俘",
    cargo: "远航珍宝数", handCount: "手牌数", marriageCardModifier: "婚姻抽牌修正", jiltedCp: "弃婚补偿 CP",
    control: "控制权", religion: "宗教", unrest: "动荡", fortress: "要塞", siege: "围城", land: "陆军", naval: "海军", leader: "将领", capturedBy: "俘获方",
    regular: "正规军", merc: "雇佣军", cav: "骑兵", galley: "桨帆船", galleon: "大帆船", racebuilt: "快帆船", corsair: "海盗船",
    bonusVp: "奖励分", cardModifier: "抽牌修正", ruler: "统治者", ally: "控制国", treasures: "珍宝数", relation: "外交关系", influence: "影响力",
    enemyUnits: "敌军", foreign: "境外军队", minor: "小国盟友", war: "战争", peace: "和平", alliance: "结盟", rebellion: "叛乱胜利标记",
    worldControls: "海外控制", worldColonies: "殖民地", worldFortresses: "海外要塞", expedition: "远征队", damaged: "受损", eligibility: "婚配值",
    royal: "王室成员", aged: "退出婚配", available: "可婚配", return: "返营（目的地、正规军、雇佣军、骑兵）", loss: "损失", port: "返港", fleetLoss: "舰队损失",
    true: "是", false: "否", auto: "自动", catholic: "天主教", protestant: "新教", marker: "标记", marriages: "婚姻", virginQueenVpAwarded: "童贞女王得分",
    mercenariesForHire: "待雇佣军", circumnavigations: "环球航行", catholicLeagueFormed: "天主教联盟成立", philippinesSpanish: "西班牙控制菲律宾",
    suezAttempts: "苏伊士尝试", suezDone: "运河完工", "No victory": "尚未满足胜利条件", standard: "标准胜利", domination: "支配胜利", timeLimit: "剧本结束",
    military: "军事胜利", catholicReligious: "天主教胜利", protestantReligious: "新教胜利", catholicRebellion: "天主教叛乱胜利",
};

type Props = Pick<VirginQueenBoardProps, "playerID" | "moves" | "onSwitchSeat"> & {review: SettlementReview; locale: VQLocale};

export const SettlementPanel = ({review, locale, playerID, moves, onSwitchSeat}: Props) => {
    const [expanded, setExpanded] = React.useState(true);
    const [draft, setDraft] = React.useState<SettlementReview["proposal"]>({});
    const [reason, setReason] = React.useState("");
    const {id, revision, kind, confirmed, seats, proposal} = review;
    const english = locale === "en";
    const text = (en: string, zh: string) => english ? en : zh;
    const translate = (value: SettlementValue): string => {
        const key = String(value);
        if (isPower(key)) return controllerName(key, locale);
        if (MINOR_POWERS.includes(key as MinorPower)) return controllerName(key as MinorPower, locale);
        return english ? key.replace(/([a-z])([A-Z])/g, "$1 $2") : labels[key] ?? localizeLogLine(key, locale);
    };
    const navalKinds: NavalKind[] = ["galley", "galleon", "racebuilt", "corsair"];
    const shipLabel = (kind: string): string => english ? kind.replace(/([a-z])([A-Z])/g, "$1 $2") : labels[kind] ?? kind;
    const formatAllocation = (value: SettlementValue, split?: {ports: string[]; units: Record<NavalKind, number>}): string | undefined => {
        if (split === undefined || typeof value !== "string" || !value.includes("=")) return undefined;
        const allocation = parseWinterNavalAllocation(value);
        if (allocation === undefined) return undefined;
        return split.ports.filter((port) => allocation[port] !== undefined).map((port) => {
            const counts = navalKinds.filter((kind) => (allocation[port]?.[kind] ?? 0) > 0)
                .map((kind) => `${shipLabel(kind)} ×${allocation[port]?.[kind]}`).join(" ");
            return `${placeLabel(port)} (${counts})`;
        }).join(" · ") || value;
    };
    const splitValid = (value: SettlementValue, split: NonNullable<NonNullable<SettlementReview["fields"][number]["navalSplit"]>>): boolean => {
        const allocation = parseWinterNavalAllocation(String(value));
        if (allocation === undefined || Object.keys(allocation).some((port) => !split.ports.includes(port))) return false;
        return navalKinds.every((kind) =>
            split.ports.reduce((sum, port) => sum + (allocation[port]?.[kind] ?? 0), 0) === split.units[kind]);
    };
    const report = (line: string) => !english && line.includes(" · ")
        ? line.split(" · ").map(translate).join(" · ").replace(" keys", " 关键城") : localizeLogLine(line, locale);
    const involved = playerID !== null && seats.includes(playerID);
    const waiting = seats.filter(seat => !confirmed.includes(seat));
    const dirty = Object.entries(draft).some(([key, value]) => value !== (proposal[key] ?? review.fields.find(field => field.id === key)?.original));
    const invalid = review.fields.some(field => {
        const value = draft[field.id];
        if (value === undefined) return false;
        if (field.navalSplit !== undefined) {
            if (value === (proposal[field.id] ?? field.original)) return false;
            return !splitValid(value, field.navalSplit);
        }
        return field.min !== undefined && (typeof value !== "number" || !Number.isInteger(value) || value < field.min || value > field.max!);
    });
    const title = titles[kind][english ? 0 : 1];
    const status = `${title} · ${confirmed.length}/${seats.length}`;
    if (!expanded) return <div className="vq-response" role="status">
        <span>{text("Review pending", "待核对")} · {status}</span>
        <VqButton small onClick={() => setExpanded(true)}>{text("Open report", "打开报告")}</VqButton>
    </div>;
    return <section className="vq-review" data-testid="vq-review" role="dialog" aria-label={text("Settlement review", "结算核对")}>
        <header>
            <div><small>{id} · v{revision} · §{review.rule}</small><h2>{status}</h2></div>
            <VqButton small onClick={() => setExpanded(false)}>{text("View map", "收起看地图")}</VqButton>
        </header>
        <div className="vq-review-body">
            <strong>{review.powers.map(power => controllerName(power, locale)).join(" · ")}</strong>
            <p>{text("Waiting for", "待确认")} {waiting.map(seat => `P${Number(seat) + 1}`).join(" · ")}</p>
            {!!review.dice.length && <p>{text("Original dice", "原始骰点")}　{review.dice.join(" · ")}</p>}
            <h3>{text("Original ruling & changes", "原判定与棋面变化")}</h3>
            {review.original.map((line, index) => <p key={index}>{report(line)}</p>)}
            {review.fields.map(field => {
                const value = draft[field.id] ?? proposal[field.id] ?? field.original;
                const display = (item: SettlementValue) => {
                    const split = formatAllocation(item, field.navalSplit);
                    if (split !== undefined) return split;
                    return field.id.startsWith("religion.") && item === "protestant" ? text("Protestant", "新教") : translate(item);
                };
                const edit = (next: SettlementValue) => setDraft({...draft, [field.id]: next});
                const allocation = field.navalSplit === undefined ? undefined :
                    parseWinterNavalAllocation(String(value)) ?? {};
                return <label key={field.id} className="vq-review-field">
                    <span>{field.id.split(".").map(translate).join(" · ")}<br/>
                        {display(field.before)} → {display(field.original)}
                        {proposal[field.id] !== undefined && <strong> · {text("Proposed", "修正为")} {display(proposal[field.id])}</strong>}</span>
                    {involved && field.navalSplit !== undefined && allocation !== undefined && <span>
                        {field.navalSplit.ports.map((port) => <span key={port} className="vq-review-split-port">
                            <span>{placeLabel(port)}</span>
                            {navalKinds.filter((kind) => field.navalSplit!.units[kind] > 0).map((kind) =>
                                <span key={kind}>{shipLabel(kind)}
                                    <input type="number" step={1} min={0} max={field.navalSplit!.units[kind]}
                                        value={String(allocation[port]?.[kind] ?? 0)}
                                        onChange={(event) => {
                                            const count = event.target.value === "" ? 0 : Number(event.target.value);
                                            const next = {
                                                ...allocation,
                                                [port]: {...(allocation[port] ?? {}), [kind]: count},
                                            };
                                            edit(encodeWinterNavalAllocation(next));
                                        }}/>
                                </span>)}
                        </span>)}
                    </span>}
                    {involved && field.choices && field.choices.length > 1 && <select value={field.choices.indexOf(value)}
                        onChange={event => edit(field.choices![Number(event.target.value)])}>
                        {field.choices.map((choice, index) => <option key={index} value={index}>{display(choice)}</option>)}
                    </select>}
                    {involved && field.min !== undefined && <input type="number" step={1} min={field.min} max={field.max} value={String(value)}
                        onChange={event => edit(event.target.value === "" ? "" : Number(event.target.value))}/>}
                </label>;
            })}
            {review.reasons.map((entry, index) => <p key={index}>{entry}</p>)}
            {review.preview && <><h3>{text("Recalculated", "重算结果")}</h3>{review.preview.map(line => <p key={line}>{report(line)}</p>)}</>}
            {involved && dirty && <label>{text("Public reason (optional)", "公开理由（可选）")}
                <input value={reason} maxLength={240} onChange={event => setReason(event.target.value)}/></label>}
            {invalid && <p role="alert">{text("Enter whole numbers within the allowed range.", "请输入允许范围内的整数。")}</p>}
            <p>{involved ? text("Changes and resets clear all confirmations.", "修正或恢复后，所有当事席位均需重新确认。") : text("Read only", "仅供查看")}</p>
        </div>
        <footer>
            {involved && dirty && <VqButton disabled={invalid} onClick={() => moves.adjustSettlement(id, revision, draft, reason)}>{text("Propose changes", "提出修正")}</VqButton>}
            {involved && dirty && <VqButton onClick={() => {setDraft({}); setReason("");}}>{text("Discard edits", "放弃编辑")}</VqButton>}
            {involved && !!Object.keys(proposal).length && <VqButton onClick={() => moves.resetSettlementAdjustment(id, revision)}>{text("Restore ruling", "恢复原判定")}</VqButton>}
            {involved && waiting.includes(playerID) && <VqButton variant="primary" data-testid="vq-confirm-settlement" disabled={dirty}
                onClick={() => moves.confirmSettlement(id, revision)}>{text("Confirm settlement", "确认结算")}</VqButton>}
            {onSwitchSeat && waiting[0] !== playerID && <VqButton data-testid="vq-review-switch" onClick={() => onSwitchSeat(Number(waiting[0]))}>
                {text("Switch to", "切换到")} P{Number(waiting[0]) + 1}</VqButton>}
        </footer>
    </section>;
};
