import {Client} from 'boardgame.io/client';
import {Local} from 'boardgame.io/multiplayer'
import {SongJinnGameDef} from './game';
import {Ctx} from "boardgame.io";
import {CombatPhase, Country, SongJinnGame} from "./constant/general";
import {getRetreatDsts, troopEndurance} from "./util";

const activePidOf = (client: any): string | null => {
    const activePlayers = client.getState().ctx.activePlayers;
    if (activePlayers === null || activePlayers === undefined) {
        return null;
    }
    const players = Object.keys(activePlayers);
    return players.length > 0 ? players[0] : null;
};

/**
 * 受创（8.4.3 j）：必须正好分配 damageLeft 点耐久，且被消灭（standby）的部队
 * 要承受至少一半。测试里按当前伤害自动算一组合法分配，不写死骰子结果。
 */
const takeDamageByActual = (client: any) => {
    const pid = activePidOf(client)!;
    const ctr = pid === '0' ? Country.SONG : Country.JINN;
    const G = client.getState().G;
    const cci = ctr === Country.SONG ? G.combat.song : G.combat.jinn;
    const dmg = cci.damageLeft;
    // 战斗里的军团只是快照，实际兵力要读场上的军团（受创会改变它的组成，
    // 城战里守军还会被移进城市区域）
    const pub = ctr === Country.SONG ? G.song : G.jinn;
    const places = [cci.troop.p, G.combat.city, G.combat.region];
    const troop = pub.troops.find((t: any) => places.includes(t.p)) ?? cci.troop;
    const length = ctr === Country.SONG ? 6 : 7;
    const zeroRow = (): number[] => Array.from({length}, () => 0);
    const unitEn = Array.from({length}, (_, i) =>
        troopEndurance(G, {g: ctr, c: null, p: troop.p, u: Array.from({length}, (_, j) => (j === i ? 1 : 0))}));
    const fill = (target: number, caps: number[]): number[] | null => {
        const counts = zeroRow();
        let rem = target;
        const order = unitEn.map((e, i) => ({e, i})).sort((a, b) => b.e - a.e);
        for (const {e, i} of order) {
            if (e <= 0) {
                continue;
            }
            const n = Math.min(caps[i], Math.floor(rem / e));
            counts[i] = n;
            rem -= n * e;
        }
        return rem === 0 ? counts : null;
    };
    // 伤害超出军团总耐久时超出部分不计：实际要分配的伤害以总耐久封顶
    const target = Math.min(dmg, troop.u.reduce((acc: number, count: number, i: number) => acc + count * unitEn[i], 0));
    let ready: number[] | null = null;
    let standby: number[] | null = null;
    for (let s = Math.ceil(target / 2); s <= target && standby === null; s++) {
        const sb = fill(s, [...troop.u]);
        if (sb === null) {
            continue;
        }
        const rd = fill(target - s, troop.u.map((a: number, i: number) => a - sb[i]));
        if (rd === null) {
            continue;
        }
        standby = sb;
        ready = rd;
    }
    if (ready === null || standby === null) {
        throw new Error(`cannot allocate ${target} damage`);
    }
    client.moves.takeDamage({c: ctr, src: troop.p, city: troop.c, ready, standby});
};

/** 把当前 takeDamage stage 全部结算掉（远程 / 交锋各两次受创）。 */
const drainDamage = (p0: any, p1: any) => {
    for (let i = 0; i < 6; i++) {
        const pid = activePidOf(p0);
        const activePlayers = p0.getState().ctx.activePlayers;
        if (activePlayers === null || pid === null || activePlayers[pid] !== 'takeDamage') {
            return;
        }
        takeDamageByActual(pid === '0' ? p0 : p1);
    }
};

const gameWithSeed = (seed: string) => ({
    ...SongJinnGameDef,
    seed
});

function cs(p0: any) {
    console.log(JSON.stringify(p0.getState().G.combat));
    console.log(JSON.stringify(p0.getState().G.player));
    console.log(JSON.stringify(p0.getState().ctx));
}

describe('diplomacy', () => {
    let p0: any;
    let p1: any;
    beforeEach(() => {
        const spec = {
            numPlayers: 2,
            game: gameWithSeed("l2fp6gsf"),
            multiplayer: Local(),
        };

        p0 = Client<SongJinnGame, Ctx>({...spec, playerID: '0'} as any) as any;
        p1 = Client<SongJinnGame, Ctx>({...spec, playerID: '1'} as any) as any;

        p0.start();
        p1.start();

        p0.moves.chooseFirst({choice: '0', matchID: 'test'});
        // const plan = p0.G.player['0'].plans[0];
        p0.moves.choosePlan("J03");
        p1.moves.choosePlan("J02")
        p0.moves.showPlan(["J03"]);
        p1.moves.showPlan(["J02"]);

        p0.moves.endRound();
        p1.moves.endRound();

        p0.moves.endRound();
        p1.moves.endRound();

        p0.moves.endRound();
        p1.moves.endRound();

        p0.moves.endRound();
        p1.moves.endRound();

        p0.moves.endRound();
        p1.moves.endRound();

        p0.moves.endRound();
        p1.moves.endRound();

        p0.moves.endRound();
        p1.moves.endRound();
    });
    afterEach(() => {
        p0.stop();
        p1.stop();
    });
    it('point', () => {
        p0.moves.letter({nation: "吐蕃", card: "S07"});
        p0.moves.endRound();
        p1.moves.letter({nation: "西辽", card: "J01"})
        p1.moves.endRound();

        p0.moves.takePlan(["J01"]);

        p0.moves.chooseTop("J01");
        p0.moves.endRound();
        p1.moves.takePlan(["J02"]);

        p1.moves.chooseTop("J02");
        p1.moves.endRound();
        console.log(JSON.stringify(p0.getState().G.song.nations));
        console.log(JSON.stringify(p0.getState().G.jinn.nations));
        console.log(JSON.stringify(p0.getState().ctx));
        expect(p0.getState().G.song.nations.includes("吐蕃"));
        expect(!p0.getState().G.song.nations.includes("西辽"));
    });
    it('no_letter', () => {
        p0.moves.endRound();
        p1.moves.endRound();
        p0.moves.takePlan(["J01"]);
        p0.moves.chooseTop("J01");
        p0.moves.endRound();
        p1.moves.takePlan(["J02"]);
        p1.moves.chooseTop("J02");
        p1.moves.endRound();
        console.log(JSON.stringify(p0.getState().G.song.nations));
        console.log(JSON.stringify(p0.getState().G.jinn.nations));
        console.log(JSON.stringify(p0.getState().ctx));
        expect(!p0.getState().G.song.nations.includes("吐蕃"));
        expect(!p0.getState().G.jinn.nations.includes("吐蕃"));
        expect(p0.getState().G.song.nations.includes("大理"));
        expect(p0.getState().G.song.nations.includes("西辽"));
        expect(p0.getState().G.song.nations.includes("西夏"));
        expect(p0.getState().G.song.nations.includes("高丽"));
    })

    it('march-tong-guan', () => {
        p0.moves.op("S11");
        p0.moves.march({"src": 35, "dst": "潼关", "units": [0, 1, 0, 0, 0, 0], "generals": [0], "country": "宋"});
        p0.moves.endRound();
        p1.moves.emptyRound();
        p1.moves.march({"src": 36, "dst": "潼关", "units": [2, 2, 1, 0, 0, 0, 0], "generals": [], "country": "金"});
        cs(p0);
        p0.moves.combatCard([]);
        p1.moves.combatCard([]);
        cs(p0);



        p0.moves.takeDamage({
            c: "宋",
            src: "潼关",
            ready: [0, 0, 0, 0, 0, 0],
            standby: [0, 0, 0, 0, 0, 0],
        });
        cs(p0);
        p1.moves.takeDamage({
            c: "金",
            src: "潼关",
            ready: [0, 0, 0, 0, 0, 0],
            standby: [0, 0, 0, 0, 0, 0],
        });
        cs(p0);
        p1.moves.takeDamage({
            c: "金",
            src: "潼关",
            ready: [0, 0, 0, 0, 0, 0],
            standby: [0, 0, 0, 0, 0, 0],
        });
        cs(p0);

    });
    it('march-hui-zhan', () => {
        p0.moves.op("S11");
        p0.moves.march({"src": 18, "dst": 42, "units": [2, 1, 0, 0, 0, 0], "generals": [0], "country": "宋"});
        p0.moves.march({"src": 42, "dst": 27, "units": [2, 1, 0, 0, 0, 0], "generals": [], "country": "宋"});
        p0.moves.endRound();
        p1.moves.op("J03");
        p1.moves.march({"src": 19, "dst": 42, "units": [1, 2, 1, 0, 1, 0, 0], "generals": [0], "country": "金"});
        p0.moves.confirmRespond({"choice": "no", "text": "选择不接野"});

        p1.moves.confirmRespond({"choice": "围困", "text": "围困"});
        p1.moves.march({"src": 36, "dst": 42, "units": [3, 4, 2, 0, 1, 0, 0], "generals": [0, 1], "country": "金"});
        cs(p0);
        p1.moves.confirmRespond({"choice": "攻城", "text": "攻城"});

        p0.moves.combatCard([]);
        p1.moves.combatCard([]);
        cs(p0);
        // song 0 dmg
        p1.moves.takeDamage({
            c: "金",
            src: 42,
            ready: [0, 0, 0, 0, 0, 0],
            standby: [0, 0, 0, 0, 0, 0],
        });
        cs(p0);

        p0.moves.takeDamage({
            c: "宋",
            src: "开封",
            ready: [0, 0, 0, 0, 0, 0],
            standby: [1, 0, 0, 0, 0, 0],
        });
        p1.moves.takeDamage({
            c: "金",
            src: 42,
            ready: [0, 0, 0, 0, 0, 0],
            standby: [0, 0, 0, 0, 0, 0],
        });
        cs(p0);
        expect(p0.getState().ctx.activePlayers['1'] === "confirmRespond");
    });
    it('hu-fu-archer', () => {
        console.log(p0.getState().G.player);
        p0.moves.op("S11");


        p0.moves.march({"src": 18, "dst": 42, "units": [2, 1, 0, 0, 0, 0], "generals": [0], "country": "宋"});
        cs(p0);
        cs(p1);
        // p0.moves.march({ "src": 42, "dst": 27, "units": [2, 1, 0, 0, 0, 0], "generals": [], "country": "宋" });
        p0.moves.endRound();
        p1.moves.op("J03");
        p1.moves.modifyGameState({
            "player": {
                "1": {
                    "hand": ["J32", "J34"]
                }
            }
        });
        cs(p1);
        p1.moves.march({"src": 19, "dst": 36, "units": [1, 2, 1, 0, 1, 0, 0], "generals": [0], "country": "金"});
        p1.moves.march({"src": 36, "dst": 42, "units": [3, 4, 2, 0, 1, 0, 0], "generals": [0, 1], "country": "金"});

        p0.moves.confirmRespond({"choice": "no", "text": "选择不接野"});
        p1.moves.confirmRespond({"choice": "攻城", "text": "攻城"});
        p0.moves.combatCard([]);
        p1.moves.combatCard(["J32", "J34"]);

        p0.moves.showCC([]);
        p1.moves.showCC(["J32", "J34"]);
        expect(p0.getState().ctx.activePlayers['1'] === "confirmRespond");

        p1.moves.confirmRespond({"choice": "archer", "text": "gong"});
        cs(p1);
        expect(p0.getState().ctx.activePlayers['0'] === "takeDamage");

    });
    it('hu-fu-infantry', () => {

    });

    it('march-zero', () => {
        p0.moves.op("S11");
        p0.moves.march({"src": 18, "dst": 42, "units": [2, 1, 0, 0, 0, 0], "generals": [0], "country": "宋"});
        p0.moves.march({"src": 42, "dst": 27, "units": [2, 1, 0, 0, 0, 0], "generals": [], "country": "宋"});
        p0.moves.endRound();
        p1.moves.op("J03");
        p1.moves.march({"src": 19, "dst": 36, "units": [1, 2, 1, 0, 1, 0, 0], "generals": [0], "country": "金"});
        p1.moves.march({"src": 36, "dst": 42, "units": [3, 4, 2, 0, 1, 0, 0], "generals": [0, 1], "country": "金"});

        p0.moves.confirmRespond({"choice": "no", "text": "选择不接野"});
        p1.moves.confirmRespond({"choice": "攻城", "text": "攻城"});
        p0.moves.combatCard([]);
        p1.moves.combatCard([]);

        cs(p0);
        // p1.moves.takeDamage({
        //     c: "金",
        //     src: 42,
        //     ready: [1, 0, 0, 0, 0, 0],
        //     standby: [0, 0, 0, 0, 0, 0],
        // });
        // cs(p0);
        p0.moves.takeDamage({
            c: "宋",
            src: 42,
            ready: [1, 1, 0, 0, 0, 0],
            standby: [1, 2, 0, 0, 0, 0],
        });
        cs(p0);
        // p1.moves.takeDamage({
        //     c: "金",
        //     src: 42,
        //     ready: [0, 0, 0, 0, 0, 0],
        //     standby: [0, 0, 0, 0, 0, 0],
        // });
        // cs(p0);
        expect(p0.getState().G.song.emperor === null);

    })
    it('march-twice-march', () => {
        p0.moves.op("S11");
        p0.moves.march({"src": 18, "dst": 42, "units": [2, 1, 0, 0, 0, 0], "generals": [0], "country": "宋"})
        p0.moves.march({"src": 42, "dst": 36, "units": [4, 3, 0, 0, 0, 0], "generals": [0], "country": "宋"})
        cs(p1);
        expect(p0.getState().ctx.activePlayers['1'] === 'confirmRespond');

    })
    it('jinn-remove-song', () => {
        p0.moves.endRound();
        p1.moves.removeUnit({"src": 42, "units": [0, 1, 0, 0, 0, 0, 0], "country": "宋"});
        p0.getState().G.song.troops.forEach((t: any, idx: number) => {
            expect(t.u.length <= 6);
            console.log(idx)
            console.log(JSON.stringify(t));
        });
        console.log(p0.getState().G.song.ready)
        console.log(p0.getState().G.song.standby)
        cs(p1);
        // expect(p0.getState().ctx.activePlayers['1'] === 'confirmRespond');


    })
    it('march-weiKunGon', () => {
        p0.moves.op("S11");
        p0.moves.march({"src": 18, "dst": 42, "units": [2, 2, 0, 0, 0, 0], "generals": [0], "country": "宋"});
        p0.moves.march({"src": 42, "dst": 27, "units": [2, 1, 0, 0, 0, 0], "generals": [], "country": "宋"});
        p0.moves.endRound();
        p1.moves.op("J03");
        p1.moves.march({"src": 19, "dst": 36, "units": [1, 2, 1, 0, 1, 0, 0], "generals": [0], "country": "金"});
        p1.moves.march({"src": 36, "dst": 42, "units": [3, 4, 2, 0, 1, 0, 0], "generals": [0, 1], "country": "金"});
        p0.moves.confirmRespond({"choice": "no", "text": "选择不接野"});

        p1.moves.confirmRespond({"choice": "围困", "text": "围困"});
        cs(p0);
        p1.moves.march({"src": 42, "dst": 1, "units": [3, 4, 2, 0, 1, 0, 0], "generals": [0, 1], "country": "金"});
        console.log(JSON.stringify(p0.getState().G.song.troops))
        expect(p0.getState().G.song.troops['0'].p === 42);

    });
    it('march-jiao-feng-dmg', () => {
        p0.moves.op("S11");
        p0.moves.march({"src": 18, "dst": 42, "units": [2, 2, 0, 0, 0, 0], "generals": [0], "country": "宋"});
        p0.moves.march({"src": 42, "dst": 27, "units": [2, 1, 0, 0, 0, 0], "generals": [], "country": "宋"});
        // 这场战斗要打远程、交锋两轮受创：补足守军，否则守军被全灭后战斗会提前结束，
        // 走不到鸣金阶段（下面的受创按实际骰子伤害自动分配）。
        const garrisonTroops = JSON.parse(JSON.stringify(p0.getState().G.song.troops));
        garrisonTroops.find((t: any) => t.p === 42).u = [4, 6, 0, 0, 0, 0];
        p0.moves.modifyGameState({song: {troops: garrisonTroops}});
        p0.moves.endRound();
        p1.moves.op("J03");
        p1.moves.march({"src": 19, "dst": 36, "units": [1, 2, 1, 0, 1, 0, 0], "generals": [0], "country": "金"});
        p1.moves.march({"src": 36, "dst": 42, "units": [3, 4, 2, 0, 1, 0, 0], "generals": [0, 1], "country": "金"});
        // 接野：战斗在野外区域（R43）展开，守军不会被移进城市，之后才可能合法撤退
        p0.moves.confirmRespond({"choice": "yes", "text": "选择接野"});

        p0.moves.combatCard([]);
        p1.moves.combatCard([]);

        cs(p0);

        // 远程阶段与交锋阶段的受创：按实际伤害自动分配（被消灭的部队承担至少一半）
        drainDamage(p0, p1);
        cs(p0);
        expect(p0.getState().G.combat.phase).toBe(CombatPhase.MingJin);

        p1.moves.confirmRespond({"choice": "相持", "text": "相持"});
        p0.moves.confirmRespond({"choice": "撤退", "text": "撤退"});
        cs(p0);
        // 规则 8.4.6：撤退方先进入 retreat stage 选择撤退地，战斗保持 ongoing
        expect(p0.getState().ctx.activePlayers['0']).toBe("retreat");
        const retreat = p0.getState().G.pending.retreat;
        expect(retreat).not.toBeNull();
        expect(retreat.pid).toBe('0');
        expect(retreat.chasing).toBe(false);
        const dsts = getRetreatDsts(p0.getState().G, '0', retreat.from);
        expect(dsts.length).toBeGreaterThan(0);
        p0.moves.retreat({src: retreat.from, dst: dsts[0], country: Country.SONG});
        cs(p0);
        // 撤退地选完才结束战斗，并把回合外行动交给不是当前回合的一方
        expect(p0.getState().G.pending.retreat).toBeNull();
        expect(p0.getState().G.combat.ongoing).toBe(false);
        expect(p0.getState().ctx.activePlayers['0']).toBe("react");

    });
    it('yin-shu-ke-mid', () => {
        p0.moves.op("S11");

        p0.moves.modifyGameState({
            "player": {
                "1": {
                    "hand": ["J20"]
                }
            }
        });

        p0.moves.endRound();
        p1.moves.cardEvent("J20");
        p1.moves.deployGeneral({general:4,dst:17});
        p1.moves.op("J03");
        p1.moves.march({"src": 17, "dst": 24, "mid":20,"units": [1, 0, 0, 0, 0, 0, 0], "generals": [4], "country": "金"});
        cs(p1);
        console.log(p1.getState().G.jinn.troops);

    })
    it('yin-shu-ke-mid-no-city', () => {
        p0.moves.op("S11");
        p0.moves.modifyGameState({
            "player": {
                "1": {
                    "hand": ["J20"]
                }
            }
        });
        p0.moves.endRound();
        p1.moves.cardEvent("J20");
        p1.moves.op("J03");

        p1.moves.placeUnit({place:26,units:[0,1,0,0,0,0,0],"country": "金"});
        p1.moves.deployGeneral({general:4,dst:26});
        p1.moves.march({"src": 26, "dst": 40, "mid":44,"units": [0, 1, 0, 0, 0, 0, 0], "generals": [4], "country": "金"});
        cs(p1);
        console.log(JSON.stringify(p1.getState().G.jinn.troops));

    })
    it('zhu-dui-shi', () => {
        p0.moves.op("S11");
        p0.moves.march({"src": 18, "dst": 42, "units": [2, 1, 0, 0, 0, 0], "generals": [0], "country": "宋"})
        // p0.moves.march({"src": 42, "dst": 36, "units": [4, 3, 0, 0, 0, 0], "generals": [0], "country": "宋"})

        p0.moves.endRound();

        p1.moves.op("J03");
        p1.moves.march({"src": 19, "dst": 36, "units": [1, 2, 1, 0, 1, 0, 0], "generals": [0], "country": "金"});
        p1.moves.modifyGameState({"combat": {"song": {"combatCard": ["S37"]}}})
        p1.moves.march({"src": 36, "dst": 42, "units": [3, 4, 2, 0, 1, 0, 0], "generals": [0, 1], "country": "金"});

        p0.moves.confirmRespond({"choice": "no", "text": "选择不接野"});
        p1.moves.confirmRespond({"choice": "攻城", "text": "攻城"});
        p0.moves.combatCard([]);
        p1.moves.combatCard([]);

        cs(p0);
        expect(p0.getState().G.combat.phase === "驻队矢远程");

        p1.moves.takeDamage({
            c: "金",
            src: 42,
            ready: [0, 0, 0, 0, 0, 0],
            standby: [0, 0, 0, 0, 0, 0],
        });


        p0.moves.takeDamage({
            c: "宋",
            src: "开封",
            ready: [0, 0, 0, 0, 0, 0],
            standby: [0, 0, 0, 0, 0, 0],
        });

        expect(p0.getState().G.combat.phase === "驻队矢交锋");
        expect(p0.getState().ctx.activePlayers['1'] === 'takeDamage');

        p1.moves.takeDamage({
            c: "金",
            src: 42,
            ready: [0, 0, 0, 0, 0, 0],
            standby: [0, 0, 0, 0, 0, 0],
        });

        cs(p0);

        expect(p0.getState().G.combat.phase === "驻队矢交锋2");

        expect(p0.getState().ctx.activePlayers['0'] === 'takeDamage');

        p0.moves.takeDamage({
            c: "宋",
            src: "开封",
            ready: [0, 0, 0, 0, 0, 0],
            standby: [1, 0, 0, 0, 0, 0],
        });
        cs(p0);
        expect(p0.getState().ctx.activePlayers['1'] === 'takeDamage');

        p1.moves.takeDamage({
            c: "金",
            src: 42,
            ready: [0, 0, 0, 0, 0, 0],
            standby: [0, 0, 0, 0, 0, 0],
        });
        cs(p0);
        expect(p0.getState().ctx.activePlayers['1'] === 'confirmRespond');

    })
    it('no-search',()=>{
        p0.moves.endRound();
        p1.moves.endRound();
        cs(p0);
        p0.moves.endRound();
        p1.moves.endRound();
        cs(p0);

        p0.moves.endRound();
        p1.moves.endRound();
        cs(p0);

        p0.moves.endRound();
        p1.moves.endRound();
        cs(p0);
        p0.moves.endRound();
        p1.moves.endRound();
        cs(p0);
        p0.moves.endRound();
        p1.moves.endRound();
        cs(p0);
        expect(p0.getState().ctx.phase === 'chooseFirst')


    })
    it('place-city-combat',()=>{
        p0.moves.cardEvent("S13");
        p0.moves.placeUnit({"place":11,"units":[4,0,0,0,0,0],"country":"宋"});

        cs(p0);
    })
    it('place-combat',()=>{
        p0.moves.op("S11");
        p0.moves.march({"src": 18, "dst": 42, "units": [2, 2, 0, 0, 0, 0], "generals": [0], "country": "宋"});
        p0.moves.march({"src": 42, "dst": 27, "units": [2, 1, 0, 0, 0, 0], "generals": [], "country": "宋"});
        p0.moves.endRound();
        p1.moves.op("J03");
        p1.moves.march({"src": 19, "dst": 36, "units": [1, 2, 1, 0, 1, 0, 0], "generals": [0], "country": "金"});
        p1.moves.march({"src": 36, "dst": 42, "units": [3, 4, 2, 0, 1, 0, 0], "generals": [0, 1], "country": "金"});

        p0.moves.confirmRespond({"choice": "no", "text": "选择不接野"});
        p1.moves.confirmRespond({"choice": "围困", "text": "围困"});
        p1.moves.opponentMove();

        p0.moves.march({"src": 27, "dst": 42, "units": [1, 1, 0, 0, 0, 0], "generals": [], "country": "宋"});
        cs(p1);

        p0.moves.combatCard([]);
        p1.moves.combatCard([]);

        cs(p0);

        p0.moves.takeDamage({
            c: "宋",
            src: 42,
            ready: [0, 0, 0, 0, 0, 0],
            standby: [0, 0, 0, 0, 0, 0],
        });
        p1.moves.takeDamage({
            c: "金",
            src: 42,
            ready: [0, 0, 0, 0, 0, 0],
            standby: [0, 0, 0, 0, 0, 0],
        });

        p0.moves.takeDamage({
            c: "宋",
            src: 42,
            ready: [0, 0, 0, 0, 0, 0],
            standby: [0, 0, 0, 0, 0, 0],
        });
        cs(p0);
        p0.moves.confirmRespond({"choice":"相持","text":"相持"});
        p1.moves.confirmRespond({"choice":"相持","text":"相持"});
        cs(p0);
        console.log(p0.getState().G.song.troops)
        // p0.moves.confirmRespond({"choice": "no", "text": ""});
        // p1.moves.confirmRespond({"choice": "", "text": ""});
    })

    it('rescue',()=>{

    })
    it('rescue',()=>{

    })
});

describe('battle', () => {
    describe('hu-fu', ()=>{

    })
})
