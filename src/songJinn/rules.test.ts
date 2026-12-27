import {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import {
    ActiveEvents,
    CityID,
    CombatPhase,
    CombatType,
    Country,
    emptyCombatInfo,
    PendingEvents,
    ProvinceID,
    RegionID,
    SJPlayer,
    SongJinnGame,
    setupSongJinn,
} from "./constant/general";
import {
    canRecruitUnitType,
    countDice,
    getOpponentPlaceTroopByCtr,
    getRetreatDsts,
    getRangeStrength,
    flushPendingTrim,
    getQiCities,
    removeZeroTroop,
    settleQiRecruitPermission,
    troopEndurance,
} from "./util";
import {
    confirmRespond,
    doMoveTroopAll,
    recruitUnit,
    removeQiUnits,
    retreat,
    scheduleTrim,
    takeDamage,
    trimUnits,
    weiQi,
} from "./moves";

const fakeEvents = () => ({
    setActivePlayers: jest.fn(),
    endStage: jest.fn(),
    setPhase: jest.fn(),
    setStage: jest.fn(),
    endGame: jest.fn(),
    endTurn: jest.fn(),
    endPhase: jest.fn(),
});

type FakeEvents = ReturnType<typeof fakeEvents>;

const fakeCtx = (
    playerID: string,
    stage: string | null,
    currentPlayer: string = playerID,
    events: FakeEvents = fakeEvents(),
): Ctx => ({
    playerID,
    currentPlayer,
    activePlayers: stage === null ? null : {[playerID]: stage},
    phase: "action",
    turn: 1,
    numPlayers: 2,
    events,
} as unknown as Ctx);

/** 最近一次 setActivePlayers 给某个座位请求的 stage。 */
const requestedStage = (events: FakeEvents, pid: string): string | null => {
    for (let i = events.setActivePlayers.mock.calls.length - 1; i >= 0; i--) {
        const requested = events.setActivePlayers.mock.calls[i][0];
        const value = requested === undefined ? undefined : requested.value;
        if (value === undefined || value[pid] === undefined) {
            continue;
        }
        const entry = value[pid];
        return typeof entry === "string" ? entry : entry.stage;
    }
    return null;
};

const newGame = (): SongJinnGame =>
    JSON.parse(JSON.stringify(setupSongJinn({events: {}} as unknown as Ctx, {})));

/** 在 R19 摆一场野外战斗：宋军朱军 [0,2]、金军 [0,2]，用于远程/伤害计算。 */
const combatGame = (atk: Country): SongJinnGame => {
    const G = newGame();
    G.combat = {...emptyCombatInfo(), ongoing: true, atk, region: RegionID.R19, type: CombatType.FIELD};
    G.song.troops = [{p: RegionID.R19, c: null, u: [0, 2, 0, 0, 0, 0], g: Country.SONG}];
    G.combat.song.troop = G.song.troops[0];
    G.jinn.troops = [{p: RegionID.R19, c: null, u: [0, 2, 0, 0, 0, 0, 0], g: Country.JINN}];
    G.combat.jinn.troop = G.jinn.troops[0];
    return G;
};

describe("远程战斗力（规则 8.4.3 c/d）", () => {
    it("只有宋军作为进攻方时才按政策等级修正，且下限修正在政策之后", () => {
        const G = combatGame(Country.SONG);
        G.policy = 0;
        const base = getRangeStrength(G, G.song.troops[0]);
        expect(base).toBeGreaterThan(0);
        G.policy = 2;
        expect(getRangeStrength(G, G.song.troops[0])).toBe(base + 2);

        // 宋军防守时不计政策（8.4.3 c 只修正进攻方）
        const defG = combatGame(Country.JINN);
        defG.policy = 4;
        expect(getRangeStrength(defG, defG.song.troops[0])).toBe(base);
    });
});

describe("军事等级 7 的伤害修正（规则 8.4.3 i / 8.4.4 a,d）", () => {
    const hits = (G: SongJinnGame) => countDice(G, Country.JINN);

    it("远程与交锋阶段（含驻队矢两个子阶段）减 1，吴璘阶段不受影响", () => {
        const G = combatGame(Country.JINN);
        G.jinn.dices = [[6, 6, 1, 1, 1]];
        G.song.dices = [[1, 1, 1, 1, 1]];
        G.song.military = 7;

        G.combat.phase = CombatPhase.YuanCheng;
        expect(hits(G)).toBe(1);
        G.combat.phase = CombatPhase.ZhuDuiShiY;
        expect(hits(G)).toBe(1);
        G.combat.phase = CombatPhase.JiaoFeng;
        expect(hits(G)).toBe(1);
        G.combat.phase = CombatPhase.ZhuDuiShiJFSong;
        expect(hits(G)).toBe(1);
        G.combat.phase = CombatPhase.ZhuDuiShiJ2;
        expect(hits(G)).toBe(1);
        // 吴璘阶段的掷骰不根据战斗力得出，不适用军事等级 7 的修正
        G.combat.phase = CombatPhase.WuLin;
        expect(hits(G)).toBe(2);
    });

    it("对手军事等级不到 7 时不减伤", () => {
        const G = combatGame(Country.JINN);
        G.jinn.dices = [[6, 6, 1, 1, 1]];
        G.song.dices = [[1, 1, 1, 1, 1]];
        G.song.military = 6;
        G.combat.phase = CombatPhase.YuanCheng;
        expect(hits(G)).toBe(2);
    });
});

describe("受创结算（规则 8.4.3 j）", () => {
    const damageGame = (damageLeft: number): SongJinnGame => {
        const G = combatGame(Country.JINN);
        G.combat.phase = CombatPhase.YuanChengDamage;
        G.combat.song.damageLeft = damageLeft;
        G.combat.jinn.damageLeft = 0;
        G.song.troops = [{p: RegionID.R19, c: null, u: [2, 4, 0, 0, 0, 0], g: Country.SONG}];
        G.combat.song.troop = G.song.troops[0];
        return G;
    };
    const args = (ready: number[], standby: number[]) => ({
        c: Country.SONG, src: RegionID.R19, ready, standby,
    });

    it("被消灭的部队承担 2 点（≥一半）时可以击溃其余 1 点", () => {
        const G = damageGame(3);
        const ctx = fakeCtx(SJPlayer.P1, "takeDamage", SJPlayer.P2);
        takeDamage.move(G, ctx, args([0, 1, 0, 0, 0, 0], [1, 0, 0, 0, 0, 0]));
        expect(G.song.troops[0].u).toEqual([1, 3, 0, 0, 0, 0]);
    });

    it("只消灭 1 点耐久（不足一半）时非法", () => {
        const G = damageGame(3);
        const ctx = fakeCtx(SJPlayer.P1, "takeDamage", SJPlayer.P2);
        expect(takeDamage.move(G, ctx, args([1, 0, 0, 0, 0, 0], [0, 1, 0, 0, 0, 0])))
            .toBe(INVALID_MOVE);
        expect(G.song.troops[0].u).toEqual([2, 4, 0, 0, 0, 0]);
    });

    it("伤害超出军团总耐久时超出部分不计，只分配总耐久", () => {
        // 军团只剩 1 个 2 耐久的步兵，待结算 5 点伤害；实际只需分配 2 点
        const G = damageGame(5);
        G.song.troops = [{p: RegionID.R19, c: null, u: [1, 0, 0, 0, 0, 0], g: Country.SONG}];
        G.combat.song.troop = G.song.troops[0];
        const ctx = fakeCtx(SJPlayer.P1, "takeDamage", SJPlayer.P2);
        takeDamage.move(G, ctx, args([0, 0, 0, 0, 0, 0], [1, 0, 0, 0, 0, 0]));
        // 所有部队被消灭，军团离开地图；超出总耐久的待结算伤害归零
        expect(G.song.troops.some(t => t.p === RegionID.R19)).toBe(false);
        expect(G.combat.song.damageLeft).toBe(0);
    });
});

describe("撤退合法地（规则 8.4.6）", () => {
    it("优先本方控制区域，对方军团驻扎的相邻地不能用", () => {
        const G = newGame();
        G.song.troops = [{p: RegionID.R19, c: null, u: [1, 0, 0, 0, 0, 0], g: Country.SONG}];
        G.jinn.troops = [];
        G.song.troops.push({p: RegionID.R20, c: null, u: [1, 0, 0, 0, 0, 0], g: Country.SONG});
        expect(getRetreatDsts(G, SJPlayer.P1, RegionID.R19)).toContain(RegionID.R20);

        // 换成对方军团：该地不再是合法撤退地
        G.song.troops.pop();
        G.jinn.troops = [{p: RegionID.R20, c: null, u: [1, 0, 0, 0, 0, 0, 0], g: Country.JINN}];
        expect(getRetreatDsts(G, SJPlayer.P1, RegionID.R19)).not.toContain(RegionID.R20);
        expect(getOpponentPlaceTroopByCtr(G, Country.SONG, RegionID.R20)).not.toBeNull();
    });

    it("被围困的城市区域没有任何合法撤退地", () => {
        const G = newGame();
        expect(getRetreatDsts(G, SJPlayer.P1, CityID.KaiFeng)).toEqual([]);
    });
});

describe("编制上限裁剪（规则 7.1.2 / 7.4.4）", () => {
    it("合并后超过 10 个部队时由拥有方选择消灭多出的部队", () => {
        const G = newGame();
        G.jinn.troops = [];
        G.song.troops = [
            {p: RegionID.R19, c: null, u: [2, 0, 0, 0, 0, 0], g: Country.SONG},
            {p: RegionID.R20, c: null, u: [8, 2, 0, 0, 0, 0], g: Country.SONG},
        ];
        G.jinn.troops = [];
        const events = fakeEvents();
        const ctx = fakeCtx(SJPlayer.P1, null, SJPlayer.P1, events);
        doMoveTroopAll(G, ctx, RegionID.R19, RegionID.R20, Country.SONG);
        expect(G.pending.trim).toEqual({pid: SJPlayer.P1, place: RegionID.R20, units: 2});
        expect(requestedStage(events, SJPlayer.P1)).toBe("trim");

        const merged = G.song.troops.find(t => t.p === RegionID.R20);
        expect(merged).toBeDefined();
        expect(merged === undefined ? 0 : merged.u.reduce((a, b) => a + b, 0)).toBe(12);

        const trimCtx = fakeCtx(SJPlayer.P1, "trim", SJPlayer.P1, events);
        trimUnits.move(G, trimCtx, {place: RegionID.R20, units: [2, 0, 0, 0, 0, 0]});
        expect(G.pending.trim).toBeNull();
        expect(merged === undefined ? 0 : merged.u.reduce((a, b) => a + b, 0)).toBe(10);
        expect(events.endStage).toHaveBeenCalled();
    });

    it("合计不等于待消灭数时拒绝", () => {
        const G = newGame();
        G.jinn.troops = [];
        G.song.troops = [
            {p: RegionID.R19, c: null, u: [2, 0, 0, 0, 0, 0], g: Country.SONG},
            {p: RegionID.R20, c: null, u: [8, 2, 0, 0, 0, 0], g: Country.SONG},
        ];
        const events = fakeEvents();
        doMoveTroopAll(G, fakeCtx(SJPlayer.P1, null, SJPlayer.P1, events), RegionID.R19, RegionID.R20, Country.SONG);
        const trimCtx = fakeCtx(SJPlayer.P1, "trim", SJPlayer.P1, events);
        expect(trimUnits.move(G, trimCtx, {place: RegionID.R20, units: [1, 0, 0, 0, 0, 0]}))
            .toBe(INVALID_MOVE);
        expect(G.pending.trim).not.toBeNull();
    });
});

describe("撤退与追击（规则 8.4.6）", () => {
    /**
     * R19（卫州地区，无城市）的野战。宋国在 R20（开德府，无城市）有驻军，
     * 控制 KaiFeng 所在区域 R43（有城市开封），因此合法撤退地同时包含
     * 「没有城市的 R20」与「撤入城市的 R43」，可以分别验证追击判定。
     */
    const fieldRetreatGame = (rescue = false): SongJinnGame => {
        const G = newGame();
        G.song.troops = [
            {p: RegionID.R19, c: null, u: [2, 1, 0, 0, 0, 0], g: Country.SONG},
            {p: RegionID.R20, c: null, u: [1, 0, 0, 0, 0, 0], g: Country.SONG},
        ];
        G.jinn.troops = [{p: RegionID.R19, c: null, u: [2, 2, 0, 0, 0, 0, 0], g: Country.JINN}];
        G.combat = {...emptyCombatInfo(), ongoing: true, atk: Country.JINN, region: RegionID.R19, type: CombatType.FIELD};
        G.combat.song.troop = G.song.troops[0];
        G.combat.jinn.troop = G.jinn.troops[0];
        G.pending.retreat = {pid: SJPlayer.P1, from: RegionID.R19, rescue};
        return G;
    };

    it("鸣金阶段的选择只把撤退方切到 retreat stage，战斗保持 ongoing", () => {
        const G = newGame();
        G.song.troops = [{p: RegionID.R19, c: null, u: [2, 1, 0, 0, 0, 0], g: Country.SONG}];
        G.jinn.troops = [{p: RegionID.R19, c: null, u: [2, 2, 0, 0, 0, 0, 0], g: Country.JINN}];
        G.combat = {...emptyCombatInfo(), ongoing: true, atk: Country.JINN, region: RegionID.R19, type: CombatType.FIELD};
        G.combat.song.troop = G.song.troops[0];
        G.combat.jinn.troop = G.jinn.troops[0];
        G.combat.phase = CombatPhase.MingJin;
        const events = fakeEvents();
        const ctx = fakeCtx(SJPlayer.P1, "confirmRespond", SJPlayer.P2, events);
        confirmRespond.move(G, ctx, {choice: "撤退", text: "撤退"});
        expect(G.pending.retreat?.pid).toBe(SJPlayer.P1);
        expect(G.pending.retreat?.rescue).toBe(false);
        expect(G.combat.ongoing).toBe(true);
        expect(requestedStage(events, SJPlayer.P1)).toBe("retreat");
    });

    it("撤入没有城市的区域会被追击，写入 pending.trim(1) 并在裁剪后结束战斗", () => {
        const G = fieldRetreatGame();
        const events = fakeEvents();
        const ctx = fakeCtx(SJPlayer.P1, "retreat", SJPlayer.P2, events);
        // 非法撤退地（不相邻）不移动
        expect(retreat.move(G, ctx, {src: RegionID.R19, dst: RegionID.R19, country: Country.SONG}))
            .toBe(INVALID_MOVE);
        retreat.move(G, ctx, {src: RegionID.R19, dst: RegionID.R20, country: Country.SONG});
        expect(G.song.troops.some(t => t.p === RegionID.R20)).toBe(true);
        expect(G.pending.trim).toEqual({pid: SJPlayer.P1, place: RegionID.R20, units: 1});
        expect(requestedStage(events, SJPlayer.P1)).toBe("trim");

        const trimCtx = fakeCtx(SJPlayer.P1, "trim", SJPlayer.P2, events);
        trimUnits.move(G, trimCtx, {place: RegionID.R20, units: [1, 0, 0, 0, 0, 0]});
        expect(G.pending.trim).toBeNull();
        expect(G.pending.retreat).toBeNull();
        expect(G.combat.ongoing).toBe(false);
        expect(requestedStage(events, SJPlayer.P1)).toBe("react");
    });

    it("撤入城市区域（落点城市）不追击：战斗直接结束，不消灭部队", () => {
        const G = fieldRetreatGame();
        const events = fakeEvents();
        const ctx = fakeCtx(SJPlayer.P1, "retreat", SJPlayer.P2, events);
        // R43 是开封所在区域，R20 不是撤退地时从 R43 撤退即撤入城市
        retreat.move(G, ctx, {src: RegionID.R19, dst: RegionID.R43, country: Country.SONG});
        const moved = G.song.troops.find(t => t.p === RegionID.R43);
        expect(moved?.c).toBe(CityID.KaiFeng);
        expect(G.pending.trim).toBeNull();
        expect(G.pending.retreat).toBeNull();
        expect(G.combat.ongoing).toBe(false);
        expect(requestedStage(events, SJPlayer.P1)).toBe("react");
    });

    it("解围失败后撤退不追击，即使撤入没有城市的区域", () => {
        const G = fieldRetreatGame(true);
        const events = fakeEvents();
        const ctx = fakeCtx(SJPlayer.P1, "retreat", SJPlayer.P2, events);
        retreat.move(G, ctx, {src: RegionID.R19, dst: RegionID.R20, country: Country.SONG});
        expect(G.pending.trim).toBeNull();
        expect(G.pending.retreat).toBeNull();
        expect(G.combat.ongoing).toBe(false);
    });

    it("守军在城市区域（攻城）时不能撤退：选项里没有撤退，move 也被拒绝", () => {
        const G = newGame();
        G.combat = {...emptyCombatInfo(), ongoing: true, atk: Country.JINN, type: CombatType.SIEGE, city: CityID.KaiFeng};
        G.combat.phase = CombatPhase.MingJin;
        G.song.troops = [{p: CityID.KaiFeng, c: CityID.KaiFeng, u: [2, 0, 0, 0, 0, 0], g: Country.SONG}];
        G.combat.song.troop = G.song.troops[0];
        G.jinn.troops = [{p: CityID.KaiFeng, c: null, u: [2, 0, 0, 0, 0, 0, 0], g: Country.JINN}];
        G.combat.jinn.troop = G.jinn.troops[0];

        const events = fakeEvents();
        const ctx = fakeCtx(SJPlayer.P1, "confirmRespond", SJPlayer.P2, events);
        expect(confirmRespond.move(G, ctx, {choice: "撤退", text: "撤退"})).toBe(INVALID_MOVE);
        expect(G.pending.retreat).toBeNull();
        expect(getRetreatDsts(G, SJPlayer.P1, CityID.KaiFeng)).toEqual([]);
    });
});

describe("突围与解围的撤退特例（规则 10.3.3 / 10.3.4）", () => {
    /**
     * 开封（KaiFeng）在 R43。突围：宋国守军在城内（p === c === 开封），
     * 金国围城军在相邻野外区域 R43。宋国在 R37 有驻军并控制那边。
     */
    const breakoutGame = (): SongJinnGame => {
        const G = newGame();
        G.song.troops = [
            {p: CityID.KaiFeng, c: CityID.KaiFeng, u: [1, 0, 0, 0, 0, 0], g: Country.SONG},
            {p: RegionID.R37, c: null, u: [1, 0, 0, 0, 0, 0], g: Country.SONG},
        ];
        G.jinn.troops = [{p: RegionID.R43, c: null, u: [2, 0, 0, 0, 0, 0, 0], g: Country.JINN}];
        G.combat = {
            ...emptyCombatInfo(),
            ongoing: true,
            atk: Country.SONG,
            type: CombatType.BREAKOUT,
            region: RegionID.R43,
            city: CityID.KaiFeng,
        };
        G.combat.song.troop = G.song.troops[0];
        G.combat.jinn.troop = G.jinn.troops[0];
        G.pending.retreat = {pid: SJPlayer.P1, from: CityID.KaiFeng, rescue: false};
        return G;
    };

    it("突围军团可以撤回原先被围困的城市区域，也可以退到相邻的己方控制区域", () => {
        const G = breakoutGame();
        const dsts = getRetreatDsts(G, SJPlayer.P1, CityID.KaiFeng);
        // 10.3.3：回原城市（不追击）；或相邻、并非突围出发地的己方控制区域（追击）
        expect(dsts).toContain(CityID.KaiFeng);
        expect(dsts).toContain(RegionID.R37);
        expect(dsts).not.toContain(RegionID.R43);
    });

    it("撤回原城市不移动、不追击，直接结束战斗", () => {
        const G = breakoutGame();
        const before = G.song.troops.find(t => t.p === CityID.KaiFeng)?.u[0];
        const events = fakeEvents();
        const ctx = fakeCtx(SJPlayer.P1, "retreat", SJPlayer.P2, events);
        retreat.move(G, ctx, {src: CityID.KaiFeng, dst: CityID.KaiFeng, country: Country.SONG});
        expect(G.pending.trim).toBeNull();
        expect(G.pending.retreat).toBeNull();
        expect(G.combat.ongoing).toBe(false);
        // 仍是同一支军团，没有被并给自己
        expect(G.song.troops.filter(t => t.p === CityID.KaiFeng).length).toBe(1);
        expect(G.song.troops.find(t => t.p === CityID.KaiFeng)?.u[0]).toBe(before);
    });

    it("突围退到相邻的己方控制区域会遭受追击", () => {
        const G = breakoutGame();
        const events = fakeEvents();
        const ctx = fakeCtx(SJPlayer.P1, "retreat", SJPlayer.P2, events);
        retreat.move(G, ctx, {src: CityID.KaiFeng, dst: RegionID.R37, country: Country.SONG});
        expect(G.pending.trim).toEqual({pid: SJPlayer.P1, place: RegionID.R37, units: 1});
        expect(requestedStage(events, SJPlayer.P1)).toBe("trim");
    });

    it("解围军撤退不追击，且只能退回到上一个经过的区域", () => {
        const G = newGame();
        G.song.troops = [{p: RegionID.R43, c: null, u: [2, 0, 0, 0, 0, 0], g: Country.SONG}];
        G.jinn.troops = [{p: RegionID.R43, c: null, u: [2, 0, 0, 0, 0, 0, 0], g: Country.JINN}];
        G.combat = {
            ...emptyCombatInfo(),
            ongoing: true,
            atk: Country.SONG,
            type: CombatType.RESCUE,
            region: RegionID.R43,
            city: CityID.KaiFeng,
            approach: RegionID.R20,
        };
        G.combat.song.troop = G.song.troops[0];
        G.combat.jinn.troop = G.jinn.troops[0];
        G.pending.retreat = {pid: SJPlayer.P1, from: RegionID.R43, rescue: true};

        // 10.3.4：必须撤退到上一个经过的区域
        expect(getRetreatDsts(G, SJPlayer.P1, RegionID.R43)).toEqual([RegionID.R20]);

        const events = fakeEvents();
        const ctx = fakeCtx(SJPlayer.P1, "retreat", SJPlayer.P2, events);
        retreat.move(G, ctx, {src: RegionID.R43, dst: RegionID.R20, country: Country.SONG});
        expect(G.pending.trim).toBeNull();
        expect(G.combat.ongoing).toBe(false);
    });

    it("围城军被消灭后围困解除，城内守军与解围军并成一个新军团", () => {
        const G = newGame();
        G.song.troops = [
            {p: RegionID.R43, c: null, u: [1, 0, 0, 0, 0, 0], g: Country.SONG},
            {p: CityID.KaiFeng, c: CityID.KaiFeng, u: [2, 0, 0, 0, 0, 0], g: Country.SONG},
        ];
        G.jinn.troops = [{p: RegionID.R43, c: null, u: [1, 0, 0, 0, 0, 0, 0], g: Country.JINN}];
        G.combat = {
            ...emptyCombatInfo(),
            ongoing: true,
            atk: Country.SONG,
            type: CombatType.RESCUE,
            region: RegionID.R43,
            city: CityID.KaiFeng,
        };
        G.combat.song.troop = G.song.troops[0];
        G.combat.jinn.troop = G.jinn.troops[0];

        const ctx = fakeCtx(SJPlayer.P1, null, SJPlayer.P1);
        // 围城军全灭
        removeZeroTroop(G, ctx, G.jinn.troops[0]);

        const merged = G.song.troops.filter(t => t.p === RegionID.R43);
        expect(merged.length).toBe(1);
        // 解围军 1 步 + 城内守军 2 步
        expect(merged[0].u.reduce((a, b) => a + b, 0)).toBe(3);
        expect(G.song.troops.some(t => t.p === CityID.KaiFeng)).toBe(false);
        expect(G.combat.ongoing).toBe(false);
        // 城市仍属被围方（宋国），不会判给已被消灭的围城军
        expect(G.song.cities).toContain(CityID.KaiFeng);
    });
});

describe("编制上限与阶段冲突（规则 7.1.2 / 7.4.4）", () => {
    it("超编合并后若紧接着弹出确认提示，裁剪会让位并在提示结束后补切", () => {
        const G = newGame();
        G.song.troops = [
            {p: RegionID.R19, c: null, u: [2, 0, 0, 0, 0, 0], g: Country.SONG},
            {p: RegionID.R20, c: null, u: [8, 2, 0, 0, 0, 0], g: Country.SONG},
        ];
        G.jinn.troops = [];
        const events = fakeEvents();
        const ctx = fakeCtx(SJPlayer.P1, null, SJPlayer.P1, events);
        // 12 个部队合并到 R20：没有战斗，立刻请求裁剪
        doMoveTroopAll(G, ctx, RegionID.R19, RegionID.R20, Country.SONG);
        expect(G.pending.trim?.units).toBe(2);
        expect(requestedStage(events, SJPlayer.P1)).toBe("trim");
    });

    it("有战斗或待结算事件时先记下裁剪，流程结束后由 flushPendingTrim 补切 stage", () => {
        const G = newGame();
        G.song.troops = [{p: RegionID.R20, c: null, u: [6, 5, 0, 0, 0, 0], g: Country.SONG}];
        G.jinn.troops = [];
        const events = fakeEvents();
        const ctx = fakeCtx(SJPlayer.P1, null, SJPlayer.P1, events);
        G.pending.events.push(PendingEvents.MergeORSiege);
        const overflow = scheduleTrim(G, ctx, RegionID.R20, Country.SONG);
        expect(overflow).toBe(1);
        expect(G.pending.trim).toEqual({pid: SJPlayer.P1, place: RegionID.R20, units: 1});
        // 提示还在场，裁剪不能抢走 stage
        expect(requestedStage(events, SJPlayer.P1)).toBeNull();

        // 提示结算完毕：补切到 trim
        G.pending.events = [];
        expect(flushPendingTrim(G, ctx)).toBe(true);
        expect(requestedStage(events, SJPlayer.P1)).toBe("trim");
    });
});

describe("征募许可与内政上限（规则 7.4 / 7.7）", () => {
    it("签军走基础许可，齐军只有【建立大齐】之后才能征募", () => {
        const G = newGame();
        expect(canRecruitUnitType(G, Country.JINN, 5)).toBe(true);
        expect(canRecruitUnitType(G, Country.JINN, 6)).toBe(false);
        expect(canRecruitUnitType(G, Country.JINN, 4)).toBe(false);
        G.events.push(ActiveEvents.JianLiDaQi);
        expect(canRecruitUnitType(G, Country.JINN, 6)).toBe(true);
    });

    it("金国只征募签军/齐军时不受内政等级上限限制", () => {
        const G = newGame();
        G.events.push(ActiveEvents.JianLiDaQi);
        G.jinn.civil = 2;
        G.jinn.ready = [1, 0, 0, 0, 0, 0, 0];
        G.jinn.standby = [1, 0, 0, 0, 0, 2, 2];
        G.op = 4;
        const ctx = fakeCtx(SJPlayer.P2, null, SJPlayer.P2);
        // 预备区已有 1 个部队 + 2 个签军 > 内政 2：仍然允许
        recruitUnit.move(G, ctx, [0, 0, 0, 0, 0, 2, 0]);
        expect(G.op).toBe(2);
        expect(G.jinn.ready[5]).toBe(2);

        // 混入普通兵种时照旧受内政上限限制（并且没有对应事件可以绕过）
        const G2 = newGame();
        G2.jinn.civil = 2;
        G2.jinn.ready = [1, 0, 0, 0, 0, 0, 0];
        G2.jinn.standby = [1, 0, 0, 0, 0, 2, 0];
        G2.op = 4;
        const ctx2 = fakeCtx(SJPlayer.P2, null, SJPlayer.P2);
        expect(recruitUnit.move(G2, ctx2, [1, 0, 0, 0, 0, 1, 0])).toBe(INVALID_MOVE);
    });
});

describe("废黜伪齐（规则 S18）", () => {
    /**
     * 京畿路只有开封一座城市（R43）。宋国拿下开封后该路全归宋国，
     * 齐控制标志随之失去意义。
     */
    const weiQiGame = (): SongJinnGame => {
        const G = newGame();
        G.events.push(ActiveEvents.JianLiDaQi);
        G.qi = [ProvinceID.JINGJILU, ProvinceID.HEBEILIANGLU];
        G.jinn.troops = [
            {p: RegionID.R43, c: null, u: [1, 0, 0, 0, 0, 0, 2], g: Country.JINN},
            {p: RegionID.R19, c: null, u: [1, 0, 0, 0, 0, 0, 1], g: Country.JINN},
        ];
        G.pending.events.push(PendingEvents.WeiQi);
        G.pending.qiRemoval = {pid: SJPlayer.P1, remaining: 2};
        return G;
    };

    it("齐控制城市按「齐旗所在路里金国控制、且该路未处于战争状态」统计", () => {
        const G = weiQiGame();
        // 河北两路全部金国城市
        expect(getQiCities(G)).toContain(CityID.YuanCheng);
        expect(getQiCities(G).length).toBe(4);
        // 京畿路处于战争状态（宋国有开封）：不视为齐控制
        expect(getQiCities(G)).not.toContain(CityID.KaiFeng);
    });

    it("选路后移出旗标并结算该路控制权，随后进入消灭齐军", () => {
        const G = weiQiGame();
        const events = fakeEvents();
        const ctx = fakeCtx(SJPlayer.P1, null, SJPlayer.P1, events);
        confirmRespond.move(G, ctx, {choice: "yes", text: "确认"});
        expect(requestedStage(events, SJPlayer.P1)).toBe("weiQi");
        expect(G.pending.events).not.toContain(PendingEvents.WeiQi);

        const pickEvents = fakeEvents();
        const pickCtx = fakeCtx(SJPlayer.P1, "weiQi", SJPlayer.P1, pickEvents);
        expect(weiQi.move(G, pickCtx, ProvinceID.BEIJINGLU)).toBe(INVALID_MOVE);
        weiQi.move(G, pickCtx, ProvinceID.JINGJILU);
        expect(G.qi).not.toContain(ProvinceID.JINGJILU);
        expect(G.pending.qiRemoval?.remaining).toBe(2);
        expect(requestedStage(pickEvents, SJPlayer.P1)).toBe("removeQi");
    });

    it("累计消灭 2 个齐军，之后齐控制城市不多于 4 座就撤销齐军许可", () => {
        const G = weiQiGame();
        const pickCtx = fakeCtx(SJPlayer.P1, "weiQi", SJPlayer.P1);
        weiQi.move(G, pickCtx, ProvinceID.JINGJILU);
        expect(canRecruitUnitType(G, Country.JINN, 6)).toBe(true);

        const ctx = fakeCtx(SJPlayer.P1, "removeQi", SJPlayer.P1);
        // 不能只消灭非齐军，也不能超过剩余数
        const troop = G.jinn.troops.find(t => t.p === RegionID.R43);
        expect(removeQiUnits.move(G, ctx, {
            src: RegionID.R43,
            units: [1, 0, 0, 0, 0, 0, 1],
        })).toBe(INVALID_MOVE);
        expect(troop?.u[6]).toBe(2);
        removeQiUnits.move(G, ctx, {src: RegionID.R43, units: [0, 0, 0, 0, 0, 0, 1]});
        expect(troop?.u[6]).toBe(1);
        // 消灭 = 回备用兵库（初始 3 + 本次 1）
        expect(G.jinn.standby[6]).toBeGreaterThanOrEqual(1);

        removeQiUnits.move(G, ctx, {src: RegionID.R19, units: [0, 0, 0, 0, 0, 0, 1]});
        expect(G.pending.qiRemoval).toBeNull();

        // 只剩河北两路 4 座金国城市（≥5 座城市才保留），因此撤销许可
        expect(getQiCities(G).length).toBeLessThanOrEqual(4);
        expect(G.events).toContain(ActiveEvents.QiAbolished);
        expect(canRecruitUnitType(G, Country.JINN, 6)).toBe(false);
    });

    it("齐控制城市超过 4 座时仍然保留齐军许可", () => {
        const G = newGame();
        G.events.push(ActiveEvents.JianLiDaQi);
        G.qi = [
            ProvinceID.HEBEILIANGLU,
            ProvinceID.HEDONGLU,
            ProvinceID.XIJINGLU,
        ];
        settleQiRecruitPermission(G);
        expect(getQiCities(G).length).toBeGreaterThan(4);
        expect(G.events).not.toContain(ActiveEvents.QiAbolished);
        expect(canRecruitUnitType(G, Country.JINN, 6)).toBe(true);
    });
});

describe("军团耐久（工具自检）", () => {
    it("troopEndurance 按兵种耐久累计", () => {
        const G = newGame();
        const troop = {p: RegionID.R19, c: null, u: [1, 1, 0, 0, 0, 0], g: Country.SONG};
        expect(troopEndurance(G, troop)).toBe(3);
    });
});
