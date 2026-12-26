import type {Ctx} from "boardgame.io";
import type {Controller, EventEffect, LandStack, Power, VQGame} from "./constant/general";

export const winterSteps = ["cleanup", "ports", "quarters", "alliances", "replacements", "voyages", "influence",
    "league", "marriages", "aging", "patronage", "scoring", "annual"] as const;
export type WinterStep = typeof winterSteps[number];
export type SettlementStep =
    | {kind: WinterStep | "automatic" | "colonies" | "arrivals" | "navalOrder" | "warNavalBattle"}
    | {kind: "navalArrival" | "navalBattle"; power: Power; to: string; intercepted: boolean}
    | {kind: "piracyAttack" | "casualties"; power: Power}
    | {kind: "foreignReturn"; power: "ottoman" | "hre"}
    | {kind: "landArrival"; power: Power; from: string; to: string; intercepted: boolean; unitPower: Controller;
        stack: LandStack; leaders: string[]; avoided: boolean; transported?: boolean; continued?: boolean}
    | {kind: "event"; power: Power; effect: EventEffect}
    | {kind: "retrieve"; power: Power; card: string; index: number; target?: string}
    | {kind: "response"; action: NonNullable<VQGame["pendingAction"]>}
    | {kind: "espionageReturn"; outer: NonNullable<VQGame["pendingEspionage"]>}
    | {kind: "deferredDraw"; power: Power; draw?: number; log?: string};

export interface StepTrace {
    battle?: "field" | "assault" | "navalBattle";
    dice: number[];
    involved: Controller[];
    next: SettlementStep[];
}

export const traceOf = (ctx: Ctx) => (ctx as Ctx & {settlementTrace?: StepTrace}).settlementTrace;

export const deferStep = (ctx: Ctx, step: SettlementStep): boolean => {
    const trace = traceOf(ctx);
    if (!trace) return false;
    trace.next.push(step);
    return true;
};

export const involve = (ctx: Ctx, ...powers: Controller[]): void => {
    traceOf(ctx)?.involved.push(...powers);
};

export const recordBattle = (ctx: Ctx, battle: StepTrace["battle"], ...powers: Controller[]): void => {
    const trace = traceOf(ctx);
    if (trace) trace.battle = battle;
    involve(ctx, ...powers);
};
