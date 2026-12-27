import {Ctx, LogEntry, PlayerID} from "boardgame.io";
import {
    accumulator,
    ActiveEvents,
    BaseCardID,
    BeatGongChoice,
    CityID,
    CombatPhase,
    CombatType,
    Country,
    CountryCombatInfo,
    DevelopChoice,
    emptyCombatInfo,
    EventDuration,
    General,
    GeneralNames,
    GeneralStatus,
    IEra,
    INITIAL_RECRUIT_COST,
    INITIAL_RECRUIT_PERMISSION,
    isCityID,
    isMountainPassID,
    isNationID,
    isRegionID,
    JinnBaseCardID,
    JinnEarlyCardID,
    JinnGeneral,
    JinnLateCardID,
    JinnMidCardID,
    LatePlanID,
    LetterOfCredence,
    MarchDstStatus,
    MAX_DICES,
    MAX_ROUND,
    MAX_TROOP_UNITS,
    MidPlanID,
    MountainPasses,
    MountainPassID,
    NationID,
    Nations,
    NationState,
    PendingEvents,
    PendingReward,
    PlanID,
    PlayerPendingEffect,
    ProvinceID,
    ProvinceState,
    RegionID,
    SJEventCardID,
    SJPlayer,
    SongBaseCardID,
    SongEarlyCardID,
    SongGeneral,
    SongJinnGame,
    SongLateCardID,
    SongMidCardID,
    SpecialPlan,
    TerrainType,
    Troop,
    TroopPlace,
    UNIT_SHORTHAND,
    VictoryReason
} from "./constant/general";
import {getRegionById} from "./constant/regions";
import {activePlayer, shuffle} from "../game/util";
import {logger} from "../game/logger";
import {INVALID_MOVE, Stage} from "boardgame.io/core";
import {eventsOf, randomOf} from "../pluginApi";
import {getProvinceById} from "./constant/province";
import {getCityById} from "./constant/city";
import {changePlayerStage} from "../game/logFix";

export const isSongEvent = (e: ActiveEvents) => {
    switch (e) {
        case ActiveEvents.LiGang:
        case ActiveEvents.JianYanNanDu:
        case ActiveEvents.XiJunQuDuan:
        case ActiveEvents.JinTaiZongJiaBeng:
        case ActiveEvents.BaZiJun:
        case ActiveEvents.WuLuKeTui:
        case ActiveEvents.XiangHaiShangFaZhan:
        case ActiveEvents.FuHaiTaoSheng:
        case ActiveEvents.ShenBiGong:
        case ActiveEvents.ZhongBuBing:
        case ActiveEvents.YueShuaiZhiLai:
        case ActiveEvents.WuLin:
        case ActiveEvents.YanJingYiNan:
            return true;
        case ActiveEvents.JingKangZhiBian:
        case ActiveEvents.LiuJiaShenBing:
        case ActiveEvents.JinTaiZong:
        case ActiveEvents.ZhuiWangZhuBei:
        case ActiveEvents.JiNanZhiFuLiuYu:
        case ActiveEvents.JinBingLaiLe:
        case ActiveEvents.ZhangZhaoZhiZheng:
        case ActiveEvents.JianLiDaQi:
        case ActiveEvents.QinHuiDuXiang:
        case ActiveEvents.BuJianLaiShi:
        case ActiveEvents.QuDuanZhiSi:
        case ActiveEvents.XuZhouYeTie:
        case ActiveEvents.TianJuanZhengBian:
        case ActiveEvents.JieChuBingQuan:
            return false;
    }
}

export const jinnSorter = (a: Troop, b: Troop) => {
    const unitDelta = a.u.reduce(accumulator) - b.u.reduce(accumulator);
    if (unitDelta === 0) {
        return a.p > b.p ? 1 : -1;
    } else {
        return -unitDelta;
    }
}
export const songSorter = (a: Troop, b: Troop) => {
    const unitDelta = a.u.reduce(accumulator) - b.u.reduce(accumulator);
    if (unitDelta === 0) {
        return b.p > a.p ? 1 : -1;
    } else {
        return -unitDelta;
    }
}

function area(coords: [number, number][][]) {
    let s = 0.0;
    let ring = coords[0];
    for (let i = 0; i < (ring.length - 1); i++) {
        s += (ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1]);
    }
    return 0.5 * s;
}

export function getTerrainTypeByPlace(p: TroopPlace) {
    if (isRegionID(p)) {
        return getRegionById(p).terrain;
    } else {
        if (isMountainPassID(p)) {
            return TerrainType.RAMPART;
        } else {
            if (isCityID(p)) {
                return TerrainType.RAMPART;
            } else {
                // TODO other country endurance
                return TerrainType.FLATLAND;
            }
        }
    }
}

export function getTerrainTypeByTroop(troop: Troop) {
    return getTerrainTypeByPlace(troop.p)
}

export const centroid = (coordinates: [number, number][][]): [number, number] => {
    let c: [number, number] = [0, 0];
    let ring = coordinates[0];
    for (let i = 0; i < (ring.length - 1); i++) {
        c[0] += (ring[i][0] + ring[i + 1][0]) * (ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1]);
        c[1] += (ring[i][1] + ring[i + 1][1]) * (ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1]);
    }
    let a = area(coordinates);
    c[0] /= a * 6;
    c[1] /= a * 6;
    return c;
}

export const stageName = (c: string) => {
    const stageMap = {
        'react': "回合外行动",
        'takeDamage': "受创",
        'emperor': "拥立",
        'jianLiDaQi': "建立大齐",
        'combatCard': "选择战斗牌",
        'rescueGeneral': "发展牌救援将领",
        'showCC': "展示战斗牌",
        'freeHeYi': "免费和议",
        'retreat': "撤退",
        'trim': "消灭部队",
        'weiQi': "废黜伪齐：选择齐控制标志",
        'removeQi': "废黜伪齐：消灭齐军",
    }
    // @ts-ignore
    const result = stageMap[c];
    return result !== undefined ? result : " ";

}
export const phaseName = (c: string) => {
    const phaseMap = {
        'draw': '摸牌阶段',
        'chooseFirst': '行动顺序',
        'choosePlan': '选择作战计划',
        'showPlan': '作战计划',
        'action': '行动',
        'resolvePlan': '结算计划',
        'diplomacy': '结算外交',
        'develop': '发展阶段',
        'deploy': '补充阶段',
        'turnEnd': '回合结束',
    }
    // @ts-ignore
    const result = phaseMap[c];
    return result !== undefined ? result : " ";
}
export const StrProvince: Map<string, ProvinceID> = new Map(Object.values(ProvinceID).map(
    (memberValue) => [`${memberValue}`, memberValue] as const
));
export const getNationState = (G: SongJinnGame, n: NationID) => {
    if (G.song.nations.includes(n)) {
        return NationState.SONG;
    } else {
        if (G.jinn.nations.includes(n)) {
            return NationState.JINN;
        } else {
            return NationState.NEUTRAL;
        }
    }
}

export const ctr2pub = (G: SongJinnGame, country: Country) => country === Country.SONG ? G.song : G.jinn;
export const ctr2pid = (country: Country) => country === Country.SONG ? SJPlayer.P1 : SJPlayer.P2;
export const pid2ctr = (pid: PlayerID) => pid === SJPlayer.P1 ? Country.SONG : Country.JINN;

export const currentProvStatus = (G: SongJinnGame, prov: ProvinceID) => {
    const province = getProvinceById(prov);
    const allCities = [...province.capital, ...province.other];
    const songCity = allCities.filter(c => G.song.cities.includes(c)).length;
    const jinnCity = allCities.filter(c => G.jinn.cities.includes(c)).length;
    if (songCity === allCities.length) {
        return ProvinceState.SONG;
    }
    if (jinnCity === allCities.length) {
        return ProvinceState.JINN;
    }
    return ProvinceState.NEUTRAL
}
export const getPresentGeneral = (G: SongJinnGame, pid: PlayerID): General[] => {
    const generals: General[] = [];
    const pub = pid2pub(G, pid);
    pub.generals.forEach((p, idx) => {
        if (p === GeneralStatus.TROOP) {
            generals.push(idx as General);
        }
    })
    return generals;
}
export const getSkillGeneral = (G: SongJinnGame, pid: PlayerID): General[] => {
    const generals: General[] = [];
    const pub = pid2pub(G, pid);
    pub.generalSkill.forEach((p, idx) => {
        if (p && pub.generals[idx] === GeneralStatus.TROOP) {
            generals.push(idx as General);
        }
    })
    return generals;
}
export const getPlaceCountryGeneral = (G: SongJinnGame, ctr: Country, place: TroopPlace): General[] => {
    const log = [`getPlaceCountryGeneral|p${ctr}${placeToStr(place)}`]
    const generals: General[] = [];
    const pub = ctr2pub(G, ctr);
    pub.generalPlace.forEach((p, idx) => {
        if (p === place && pub.generals[idx] === GeneralStatus.TROOP) {
            log.push(`|${getGeneralNameByCountry(ctr, idx)}`);
            generals.push(idx as General);
        }
    })
    log.push(`|result${generals}`);
    if (generals.length > 0) {
        logger.warn(`${G.matchID}|${log.join('')}`);
    }
    return generals;
}

export const getPlaceGeneral = (G: SongJinnGame, pid: PlayerID, place: TroopPlace): General[] => {
    const log = [`getPlaceGeneral|p${pid}|${placeToStr(place)}`]
    const generals: General[] = [];
    const pub = pid2pub(G, pid);
    pub.generalPlace.forEach((p, idx) => {
        if (p === place && pub.generals[idx] === GeneralStatus.TROOP) {
            log.push(`|${getGeneralNameByCountry(pid2ctr(pid), idx)}`);
            generals.push(idx as General);
        }
    })
    logger.warn(`${G.matchID}|${log.join('')}`);
    return generals;
}

export const isZhouXing = (t: Troop) => {
    return t.u[3] > 0;
}

export const isAllTerrainHalf = (G: SongJinnGame, t: Troop): boolean => {
    if (t.g === Country.SONG) {
        return hasGeneral(G, t, SongGeneral.LiXianZhong) || t.u[5] > 0
            && t.u[0] === 0
            && t.u[1] === 0
            && t.u[2] === 0
            && t.u[3] === 0;
    } else {
        return false;
    }
}

export const onlyBoat = (t: Troop) => {
    if (t.g === Country.SONG) {
        return t.u[3] > 0
            && t.u[0] === 0
            && t.u[1] === 0
            && t.u[2] === 0
            && t.u[5] === 0;
    } else {
        return t.u[3] > 0
            && t.u[0] === 0
            && t.u[1] === 0
            && t.u[2] === 0
            && t.u[5] === 0
            && t.u[6] === 0;
    }
}

export const getRetreatDst = (G: SongJinnGame, t: Troop): TroopPlace[] => {
    return getAdj(G, t.p);
}

export const passAdjToPass = (G: SongJinnGame, r: RegionID, r2: RegionID) => {
    const log = [`passAdjToPass`];
    let res = null;
    MountainPasses.forEach(p => {
        const adj = getPassAdj(p);
        if (adj.includes(r) && adj.includes(r2)) {
            res = p;
        }
    });
    log.push(`|${res}|res`);
    logger.debug(`${G.matchID}|${log.join('')}`);
    return res;
}

export const getSupplyAdj = (G: SongJinnGame, src: TroopPlace, ctr: Country): TroopPlace[] => {
    const log = [`getSupplyAdj`];
    const adj = getAdj(G, src);
    log.push(`|${placeToStr(src)}`);
    const path: TroopPlace[] = [];
    adj.forEach(p => {
        if (isNationID(p)) {
            if (ctr2pub(G, ctr).nations.includes(p)) {
                log.push(`|${p}|ally`);
                path.push(p);
            }
        } else {
            // A supply route may use neutral and engagement regions, but an
            // enemy army blocks it.  A defeated mechanical-only force does not.
            const opponent = getOpponentPlaceTroopByCtr(G, ctr, p);
            const own = getTroopByCountryPlace(G, ctr, p);
            if (opponent !== null && own === null && troopEndurance(G, opponent) > 0) {
                log.push(`|${getSimpleTroopText(G, opponent)}|blocked`);
                return;
            }
            path.push(p);
        }
    })
    logger.debug(`${G.matchID}|${log.join('')}`);
    return path;
}


export const checkSupply = (G: SongJinnGame, src: TroopPlace, ctr: Country): boolean => {
    const log = [`checkSupply`];
    let res = false;
    if (isRegionID(src)) {
        const ot = getOpponentPlaceTroopByCtr(G, ctr, src);
        if (ot !== null && troopEndurance(G, ot) > 0) {
            log.push(`|${getSimpleTroopText(G, ot)}|ot|region`);
        } else {
            const cid = getRegionById(src).city;
            if (cid !== null) {
                // A besieged city supplies only the army inside the city, not
                // a field army standing in its adjacent region.
                if (checkCtrCity(G, ctr, cid) && !cityIsBesieged(G, cid)) {
                    log.push(`|${ctr}control${cid}`);
                    res = true;
                }
            }
        }
    }
    log.push(`|${res}|res`);
    logger.debug(`${G.matchID}|${log.join('')}`);
    return res;
}
export const getSupplyRegions = (G: SongJinnGame, src: TroopPlace, ctr: Country): boolean => {
    const log = [`getSupplyRegions`];
    log.push(`|${placeToStr(src)}|${ctr}`);
    if (isNationID(src) && !ctr2pub(G, ctr).nations.includes(src)) {
        log.push(`|not|ally|nation`);
        logger.debug(`${G.matchID}|${log.join('')}`);
        return false;
    }
    const checkedPlaces: TroopPlace[] = [];
    const path: TroopPlace[] = [src];
    while (path.length > 0) {
        const popped = path.pop();
        if (popped !== undefined) {
            checkedPlaces.push(popped);
            if (checkSupply(G, popped, ctr)) {
                logger.debug(`${G.matchID}|${log.join('')}`);
                return true;
            } else {
                const adj = getSupplyAdj(G, popped, ctr);
                adj.forEach(a => {
                    if (!checkedPlaces.includes(a)) {
                        path.push(a);
                        log.push(`|${a}|path`);
                    } else {
                        log.push(`|${a}|checked`);
                    }
                })
            }
        }
    }
    logger.debug(`${G.matchID}|${log.join('')}`);
    return false;
}

export const hasSupply = (G: SongJinnGame, t: Troop): boolean => {
    const log = [`hasSupply`];
    let result;
    if (t.c !== null) {
        log.push('|stationed');
        result = true;
    } else {
        log.push('|not stationed');
        result = getSupplyRegions(G, t.p, t.g);
    }
    log.push(`|${result}|result`);
    logger.debug(`${G.matchID}|${log.join('')}`);
    return result;
}

export interface IMarchPath {
    mid?: TroopPlace;
    dst: TroopPlace;
}

export const pathToText = (p: IMarchPath) => `${p.mid !== undefined ?
    `经过` + placeText(p.mid) + '到'
    : ""} ${placeText(p.dst)}`;

export const getMarchDst = (G: SongJinnGame, t: Troop, units: number[]): IMarchPath[] => {
    const log = [`getMarchDst`];
    if (units.reduce(accumulator) === 0) {
        log.push(`|noUnits`);
        logger.warn(`${G.matchID}|${log.join('')}`);
        return [];
    }
    if (!hasSupply(G, t)) {
        log.push(`|noSupply`);
        if (G.events.includes(ActiveEvents.LueDuo) && t.g === Country.JINN) {
            log.push(`|lueDuo`);
        } else {
            logger.warn(`${G.matchID}|${log.join('')}`);
            return [];
        }
    }
    if (troopEndurance(G, t) === 0) {
        log.push(`|0endurance|no|dst`);
        return [];
    }
    if (onlyBoat(t) && getTerrainTypeByPlace(t.p) !== TerrainType.SWAMP) {
        log.push(`|onlyBoard|cannot|start|from|none|swamp`);
        return [];
    }
    const newTroop = {...t, u: units};
    const adj = getMarchAdj(G, newTroop);
    log.push(`|${getSimpleTroopText(G, newTroop)}|newTroop`);
    let res: IMarchPath[] = adj.map((a) => {
        return {dst: a}
    });
    log.push(`|${JSON.stringify(res)}|res`);
    log.push(`|${JSON.stringify(adj)}|adj`);
    const noArmyAdj = adj.filter(p => {
        const opponentMidTroop = getOpponentPlaceTroopByCtr(G, t.g, p);
        if (opponentMidTroop !== null) {
            log.push(`|${getSimpleTroopText(G, opponentMidTroop)}|opponentMidTroop`);
            if (troopEndurance(G, opponentMidTroop) > 0) {
                log.push(`|hasOpponentArmy`);
                return false;
            }
        }
        return true;
    })
    log.push(`|${JSON.stringify(noArmyAdj)}|noArmyAdj`);
    if (isQiXing(newTroop)) {
        log.push(`|qiXing`);
        noArmyAdj.forEach(p => {
            if (isRegionID(p)) {
                if (canQiXing(p)) {
                    const qTroop = {...newTroop, p: p}
                    const qAdj = getMarchAdj(G, qTroop);
                    qAdj.forEach(q => {
                        if (isRegionID(q) && canQiXing(q) && q !== t.p) {
                            res.push({mid: p, dst: q});
                        }
                    })
                }
            }
        })
    }
    if (isZhouXing(newTroop) || isAllTerrainHalf(G, newTroop)) {
        log.push(`|zhouXing`);
        noArmyAdj.forEach(p => {
            if (onlyBoat(t)) {
                log.push(`|onlyBoat`);
                if (getTerrainTypeByPlace(p) !== TerrainType.SWAMP) {
                    log.push(`|cannot|use|none|swamp|mid`);
                    return;
                }
            }
            const zTroop = {...newTroop, p: p}
            const zAdj = getMarchAdj(G, zTroop);
            zAdj.forEach(z => {
                if (z !== t.p) {
                    if (onlyBoat(t)) {
                        log.push(`|onlyBoat`);
                        if (getTerrainTypeByPlace(z) !== TerrainType.SWAMP) {
                            log.push(`|none|swamp`);
                            return;
                        } else {
                            log.push(`|swamp`);
                            res.push({mid: p, dst: z});
                        }
                    } else {
                        res.push({mid: p, dst: z});
                    }
                }
            })
            // TODO complex rule for zhou xing
            // if (isMountainPassID(p)) {
            //     const d = getPassAdj(p).filter(r => {
            //         const terrain = getRegionById(r).terrain;
            //         return terrain === TerrainType.FLATLAND || terrain === TerrainType.HILLS
            //     }).filter(p=>!adj.includes(p));
            //     res = res.concat(d);
            // }else{
            //     if (isRegionID(p)) {
            //         const reg = getRegionById(p);
            //         const result: TroopPlace[] = [...reg.land, ...reg.water, ...reg.pass];
            //         Nations.forEach(n => {
            //             if (getNationAdj(n).includes(dst)) {
            //                 result.push(n);
            //             }
            //         })
            //         MountainPasses.forEach(n => {
            //             if (getPassAdj(n).includes(p)) {
            //                 result.push(n);
            //             }
            //         })
            //         const regAdj = result.filter(r => {
            //             const terrain = getRegionById(r).terrain;
            //             return terrain === TerrainType.FLATLAND || terrain === TerrainType.HILLS
            //         }).filter(p=>((!adj.includes(p)) && (!res.includes(p))));
            //         res = res.concat(regAdj)
            //     }else{
            //         if (isNationID(dst)) {
            //             return getNationAdj(dst);
            //         }
            //     }
        })
    }
    log.push(`|${JSON.stringify(res.map(r => pathToText(r)))}|res`);
    logger.debug(`${G.matchID}|${log.join('')}`);
    return res;
}

export const getMarchAdj = (G: SongJinnGame, t: Troop): TroopPlace[] => {
    const log = [`getMarchAdj`];
    const src = t.p;
    let res: TroopPlace[] = [];
    if (!isCityID(src)) {
        if (isMountainPassID(src)) {
            res = getPassAdj(src);
        } else {
            if (isRegionID(src)) {
                const reg = getRegionById(src);
                const result: TroopPlace[] = [...reg.land];
                Nations.forEach(n => {
                    if (getNationAdj(n).includes(src) && ctr2pub(G, t.g).nations.includes(n)) {
                        log.push(`|${n}|n`);
                        result.push(n);
                    }
                })
                reg.water.forEach(r => {
                    if (G.events.includes(ActiveEvents.HeMianFengDong) && t.g === Country.JINN) {
                        log.push(`|fengDong`);
                        result.push(r)
                    } else {
                        const wt = getTroopByCountryPlace(G, t.g, r);
                        const owt = getOpponentPlaceTroopByCtr(G, t.g, r);
                        if (wt !== null) {
                            log.push(`|${getSimpleTroopText(G, wt)}|wt`);
                            result.push(r);
                        } else {
                            if (owt !== null) {
                                log.push(`|${getSimpleTroopText(G, owt)}|owt`);
                                if (owt.u[3] <= 0 || t.u[3] > 0) {
                                    log.push(`|boatOK`);
                                    result.push(r);
                                }
                            } else {
                                log.push(`|noTroop`);
                                result.push(r);
                            }
                        }
                    }
                })
                reg.pass.forEach(pr => {
                    const pass = passAdjToPass(G, src, pr);
                    if (pass !== null) {
                        const ot = getOpponentPlaceTroopByCtr(G, t.g, pass);
                        log.push(`|${pass}|pass`);
                        result.push(pass);
                        if (ot !== null) {
                            log.push(`|${getSimpleTroopText(G, ot)}|passTroop`);
                            return;
                        } else {
                            result.push(pr);
                        }
                    }
                })
                res = result;
            } else {
                if (isNationID(src)) {
                    res = getNationAdj(src);
                }
            }
        }
    } else {
        log.push(`|weiKun|noDst`);
    }
    log.push(`|${JSON.stringify(res)}|res`);
    logger.debug(`${G.matchID}|${log.join('')}`);
    return res;
}

export const getAdj = (G: SongJinnGame, src: TroopPlace): TroopPlace[] => {
    const log = [`getAdj`];
    let res: TroopPlace[] = [];
    if (!isCityID(src)) {
        if (isMountainPassID(src)) {
            res = getPassAdj(src);
        } else {
            if (isRegionID(src)) {
                const reg = getRegionById(src);
                const result: TroopPlace[] = [...reg.land, ...reg.water, ...reg.pass];
                Nations.forEach(n => {
                    if (getNationAdj(n).includes(src)) {
                        result.push(n);
                    }
                })
                res = result;
            } else {
                if (isNationID(src)) {
                    res = getNationAdj(src);
                }
            }
        }
    } else {
        log.push(`|beiWeiKun`);
    }
    log.push(`|${JSON.stringify(res)}|result`);
    logger.warn(`${G.matchID}|${log.join('')}`);
    return res;
}

/**
 * 某个地点现在受哪一方控制（规则 2.1.5 / 2.1.8）。
 * 野外区域与关隘只有一方军团驻扎时受该方控制，双方都有军团（交战区域）则不受控制；
 * 没有军团时，区域内的城市按城市控制权判定，其余地点（关隘、国家）不受控制。
 */
export const getPlaceControlByCtr = (G: SongJinnGame, ctr: Country, place: TroopPlace): Country | null => {
    const ownTroop = getTroopByCountryPlace(G, ctr, place);
    const oppoTroop = getOpponentPlaceTroopByCtr(G, ctr, place);
    if (ownTroop !== null && oppoTroop !== null) {
        return null;
    }
    if (ownTroop !== null) {
        return ctr;
    }
    if (oppoTroop !== null) {
        return oppoCtr(ctr);
    }
    if (isNationID(place)) {
        if (ctr2pub(G, ctr).nations.includes(place)) {
            return ctr;
        }
        if (ctr2pub(G, oppoCtr(ctr)).nations.includes(place)) {
            return oppoCtr(ctr);
        }
        return null;
    }
    if (isRegionID(place)) {
        const city = getRegionById(place).city;
        if (city === null) {
            return null;
        }
        if (checkCtrCity(G, ctr, city)) {
            return ctr;
        }
        if (checkCtrCity(G, oppoCtr(ctr), city)) {
            return oppoCtr(ctr);
        }
        return null;
    }
    // 关隘：没有军团驻扎时不受控制
    return null;
}

/**
 * 合法撤退地（规则 8.4.6）：必须相邻、且没有对方军团驻扎；
 * 优先本方控制区域，只有完全没有本方控制区域时才允许撤入不受控制的区域。
 * 没有任何合法区域时该方不能撤退（confirmRespondChoices 不提供该选项）。
 *
 * 突围（10.3.3）与解围（10.3.4）从城市或城市相邻区域出发时另有特例：
 * - 突围的军团（BREAKOUT 的进攻方）可以「撤回原先被围困的城市区域」，不遭受追击；
 *   也可以撤退到相邻的、并非突围出发地的己方控制区域，此时遭受追击。
 * - 解围失败的解围军团（RESCUE 的进攻方）不遭受追击，但必须撤退到上一个经过的区域。
 */
export const getRetreatDsts = (G: SongJinnGame, pid: PlayerID, from: TroopPlace): TroopPlace[] => {
    const log = [`getRetreatDsts|p${pid}|${placeToStr(from)}`];
    const ctr = pid2ctr(pid);
    const ci = G.combat;
    const special = retreatSpecialDsts(G, pid, from);
    if (special !== null) {
        log.push(`|${JSON.stringify(special)}special`);
        logger.debug(`${G.matchID}|${log.join('')}`);
        return special;
    }
    const adj = getAdj(G, from).filter(p => getOpponentPlaceTroopByCtr(G, ctr, p) === null);
    const ownControlled = adj.filter(p => getPlaceControlByCtr(G, ctr, p) === ctr);
    log.push(`|${JSON.stringify(adj)}adj|${JSON.stringify(ownControlled)}own`);
    logger.debug(`${G.matchID}|${log.join('')}`);
    if (ownControlled.length > 0) {
        return ownControlled;
    }
    return adj.filter(p => getPlaceControlByCtr(G, ctr, p) === null);
}

/**
 * 10.3.3 / 10.3.4 的撤退特例。返回 null 表示这场战斗不属于特例，按通用的
 * 「优先本方控制、否则不受控制」规则计算。
 */
const retreatSpecialDsts = (
    G: SongJinnGame, pid: PlayerID, from: TroopPlace
): TroopPlace[] | null => {
    const ci = G.combat;
    if (!ci.ongoing || ctr2pid(ci.atk) !== pid) {
        // 解围失败的撤退特例只针对解围方（RESCUE 的进攻方）
        return null;
    }
    if (ci.type === CombatType.RESCUE) {
        // 规则 10.3.4：解围军团撤退时不遭受追击，但必须撤退到上一个经过的区域。
        return ci.approach === null ? null : [ci.approach];
    }
    if (ci.type === CombatType.BREAKOUT && isCityID(from)) {
        // 规则 10.3.3：突围军团可以撤回原先被围困的城市区域（不追击），
        // 或撤退到相邻的、并非突围出发地所在区域的己方控制区域（追击）。
        const ctr = pid2ctr(pid);
        const cityRegion = getCityById(from).region;
        const ownAdjacent = getAdj(G, cityRegion).filter(p =>
            p !== cityRegion
            && !isCityID(p)
            && getOpponentPlaceTroopByCtr(G, ctr, p) === null
            && getPlaceControlByCtr(G, ctr, p) === ctr);
        return [from, ...ownAdjacent];
    }
    return null;
}

export const getTroopByPlace = (G: SongJinnGame, p: TroopPlace) => {
    const result: Troop[] = []
    G.song.troops.forEach(t => {
        if (t.p === p) {
            result.push(t);
        }
    });
    G.jinn.troops.forEach(t => {
        if (t.p === p) {
            result.push(t);
        }
    });
    return result;
}

function getGeneralTroop(G: SongJinnGame, pid: string, g: General) {
    return getTroopByPlace(G, pid2pub(G, pid).generalPlace[g]);
}

export const generalWithOpponentTroop = (G: SongJinnGame, pid: PlayerID,): General[] => {
    const result: General[] = []
    const general = getPresentGeneral(G, pid);
    general.forEach(g => {
        const generalTroop = getGeneralTroop(G, pid, g);
        let hasOwn = false;
        let hasOppo = false;
        generalTroop.forEach(t => {
            if (t.g === pid2ctr(pid)) {
                hasOwn = true;
                // result.push(g);
            } else {
                hasOppo = true;
            }
        })
        if (hasOppo && !hasOwn) {
            result.push(g)
        }
    })
    return result;
}
export const generalInTroop = (G: SongJinnGame, pid: PlayerID, general: General): boolean => {
    const pub = pid2pub(G, pid);
    return pub.generals[general] === GeneralStatus.TROOP
}
export const generalRemoved = (G: SongJinnGame, pid: PlayerID, general: General): boolean => {
    const pub = pid2pub(G, pid);
    return pub.generals[general] === GeneralStatus.REMOVED
}

export const getReadyGenerals = (G: SongJinnGame, pid: PlayerID): General[] => {
    const readyGenerals = [];
    switch (pid as SJPlayer) {
        case SJPlayer.P1:
            for (let i = 0; i < 6; i++) {
                if (G.song.generals[i] === GeneralStatus.READY) {
                    readyGenerals.push(i);
                }
            }
            break;
        case SJPlayer.P2:
            for (let i = 0; i < 6; i++) {
                if (G.jinn.generals[i] === GeneralStatus.READY) {
                    readyGenerals.push(i);
                }
            }
            break;
    }
    return readyGenerals;
}

export const diplomaticVictory = (G: SongJinnGame) => {
    if (G.jinn.nations.length + G.removedNation.length === Nations.length) {
        return Country.JINN;
    } else {
        if (G.song.nations.length + G.removedNation.length === Nations.length) {
            return Country.SONG;
        } else {
            return null;
        }
    }
}
export const getStage = (ctx: Ctx) => {
    if (ctx.activePlayers === null) {
        return Stage.NULL;
    } else {
        return ctx.activePlayers[activePlayer(ctx)]
    }
}
export const getJinnTroopByRegion = (G: SongJinnGame, r: RegionID): Troop | null => {
    return getJinnTroopByPlace(G, r);
}

export const getSongTroopByPlace = (G: SongJinnGame, r: TroopPlace): Troop | null => {
    const log = [`getSongTroopByPlace|${r}`];
    let result = null;
    G.song.troops.forEach(t => {
        log.push(`|${getSimpleTroopText(G, t)}|t`);
        if (t.p === r) {
            log.push(`|ok${JSON.stringify(t)}`);
            result = t;
        }
    });
    logger.warn(`${G.matchID}|${log.join('')}`);
    return result;
}
export const getTroopByCountryCity = (G: SongJinnGame, ctr: Country, src: CityID) => {
    return ctr === Country.SONG ? getSongTroopByCity(G, src) : getJinnTroopByCity(G, src)
}
export const getTroopByCountryPlace = (G: SongJinnGame, ctr: Country, src: TroopPlace) => {
    return ctr === Country.SONG ? getSongTroopByPlace(G, src) : getJinnTroopByPlace(G, src)
}
export const getJinnTroopByPlace = (G: SongJinnGame, r: TroopPlace): Troop | null => {
    const log = [`getJinnTroopByPlace|${JSON.stringify(r)}`];
    let result = null;
    G.jinn.troops.forEach(t => {
        log.push(`|${getSimpleTroopText(G, t)}|t`);
        if (t.p === r) {
            log.push(`|ok${JSON.stringify(t)}`);
            result = t;
        }
    });
    log.push(`|${JSON.stringify(result)}result`);
    logger.warn(`${G.matchID}|${log.join('')}`);
    return result;
}

export const getTroopByCityCountry = (G: SongJinnGame, r: CityID, ctr: Country): Troop | null => {
    return ctr === Country.JINN ? getJinnTroopByCity(G, r) : getSongTroopByCity(G, r);
}
export const getJinnTroopByCity = (G: SongJinnGame, r: CityID): Troop | null => {
    const log = [`getJinnTroopByCity|${r}`];
    let result = null;
    G.jinn.troops.forEach(t => {
        log.push(`|${getSimpleTroopText(G, t)}|t`);
        if (t.c === r) {
            log.push(`|ok${JSON.stringify(t)}`);
            result = t;
        }
    });
    logger.warn(`${G.matchID}|${log.join('')}`);
    return result;
}
export const getSongTroopByCity = (G: SongJinnGame, r: CityID): Troop | null => {
    const log = [`getSongTroopByCity|${r}`];
    let result = null;
    G.song.troops.forEach(t => {
        log.push(`|${getSimpleTroopText(G, t)}|t`);
        if (t.c === r) {
            log.push(`|ok${JSON.stringify(t)}`);
            result = t;
        }
    });
    logger.warn(`${G.matchID}|${log.join('')}`);
    return result;
}


export const getDeployCities = (G: SongJinnGame, ctr: Country) => {
    return ctr === Country.SONG ? getSongDeployCities(G) : getJinnDeployCities(G);
}

/**
 * 城市是否被围困（规则 10.1）：与该城市相邻的野外区域被对方军团控制。
 * 本作的野外区域就是城市所在 region，因此该 region 上有对方军团即为被围困。
 * 按城市归属方来判断「对方」。
 */
export const cityIsBesieged = (G: SongJinnGame, city: CityID): boolean => {
    const region = getCityById(city).region;
    const owner = G.song.cities.includes(city) ? Country.SONG
        : (G.jinn.cities.includes(city) ? Country.JINN : null);
    if (owner === null) {
        return false;
    }
    return getOpponentPlaceTroopByCtr(G, owner, region) !== null;
}

/**
 * 城市的补给等级（规则 2.1.6、5.2.8、10.3.2）。
 * 皇帝和宗泽的加成只作用于他们实际所在的城市；宗泽在城市所属
 * 野外区域时，若该区域没有敌军，也视为同时位于该城市。
 */
export const getCitySupplyLevel = (G: SongJinnGame, city: CityID): number => {
    const cityInfo = getCityById(city);
    let level = cityInfo.capital ? 2 : 1;
    const region = cityInfo.region;
    if (G.song.emperor === city || G.jinn.emperor === city) {
        level++;
    }
    if (G.song.generals[SongGeneral.ZongZe] === GeneralStatus.TROOP) {
        const place = G.song.generalPlace[SongGeneral.ZongZe];
        const inCity = place === city || (
            place === region && getJinnTroopByPlace(G, region) === null
        );
        if (inCity) {
            level++;
        }
    }
    return level;
}

/** 城市所在野外区域是否为交战区域。 */
export const cityAdjacentToEngagement = (G: SongJinnGame, city: CityID): boolean => {
    const region = getCityById(city).region;
    return getSongTroopByPlace(G, region) !== null && getJinnTroopByPlace(G, region) !== null;
}

/** 补充阶段可补充的城市。已有本方军团的城市同样是合法目标。 */
export const getReinforcementCities = (G: SongJinnGame, ctr: Country): CityID[] => {
    const pid = ctr2pid(ctr);
    return pid2pub(G, pid).cities.filter(city => {
        if (cityIsBesieged(G, city) || cityAdjacentToEngagement(G, city)) {
            return false;
        }
        if (ctr === Country.JINN && !checkColonyCity(G, city)) {
            return false;
        }
        return checkControlCity(G, pid, city);
    });
}

const deploymentKey = (ctr: Country, city: CityID) => `${ctr}:${city}`;

/** 本补充阶段该城市已经放置的部队数量。 */
export const getDeployedInCity = (G: SongJinnGame, ctr: Country, city: CityID): number => {
    return G.pending.deployPlaced?.[deploymentKey(ctr, city)] || 0;
}

export const recordDeployment = (G: SongJinnGame, ctr: Country, city: CityID, count: number): void => {
    if (G.pending.deployPlaced === undefined) {
        G.pending.deployPlaced = {};
    }
    const key = deploymentKey(ctr, city);
    G.pending.deployPlaced[key] = getDeployedInCity(G, ctr, city) + count;
}

/**
 * 从地图上消灭部队。项目的数据模型没有单独的备用兵库数组，因而
 * 被消灭的部队直接从地图移除，不会进入预备兵区；受创击溃仍使用
 * 原有的 removeUnitByIdx 流程进入预备兵区。
 */
export const eliminateUnitsFromTroop = (G: SongJinnGame, troop: Troop, count: number): number => {
    const pub = ctr2pub(G, troop.g);
    let remaining = Math.max(0, Math.floor(count));
    let removed = 0;
    for (let i = 0; i < troop.u.length && remaining > 0; i++) {
        const amount = Math.min(troop.u[i], remaining);
        troop.u[i] -= amount;
        remaining -= amount;
        removed += amount;
    }
    if (troopEmpty(troop)) {
        getPlaceCountryGeneral(G, troop.g, troop.p).forEach(g => {
            removeGeneral(G, ctr2pid(troop.g), g);
        });
        const idx = pub.troops.indexOf(troop);
        if (idx >= 0) {
            pub.troops.splice(idx, 1);
        }
    }
    return removed;
}

const removeCorruptReady = (G: SongJinnGame, ctr: Country): number => {
    const pub = ctr2pub(G, ctr);
    let remaining = Math.max(0, pub.corruption);
    let removed = 0;
    // The public "ready" area is the reserve troop area used by the game
    // model; "standby" is the off-map supply pool.
    for (let i = 0; i < pub.ready.length && remaining > 0; i++) {
        const amount = Math.min(pub.ready[i], remaining);
        pub.ready[i] -= amount;
        remaining -= amount;
        removed += amount;
    }
    return removed;
}

const isGeneralAtCity = (G: SongJinnGame, ctr: Country, general: General, city: CityID): boolean => {
    const pub = ctr2pub(G, ctr);
    if (pub.generals[general] !== GeneralStatus.TROOP) {
        return false;
    }
    const place = pub.generalPlace[general];
    const region = getCityById(city).region;
    return place === city || (place === region && getOpponentPlaceTroopByCtr(G, ctr, region) === null);
}

const resolveBesiegedCities = (G: SongJinnGame, ctr: Country): void => {
    const pub = ctr2pub(G, ctr);
    [...pub.troops].forEach(troop => {
        if (!isCityID(troop.p) || troop.c !== troop.p || !cityIsBesieged(G, troop.p)) {
            return;
        }
        const city = troop.p;
        const cityLevel = getCitySupplyLevel(G, city);
        const count = troop.u.reduce(accumulator);
        let destroyed = Math.ceil(Math.max(0, count - cityLevel) / 2);
        if (ctr === Country.JINN && isGeneralAtCity(G, ctr, JinnGeneral.YinShuKe, city)) {
            destroyed++;
        }
        eliminateUnitsFromTroop(G, troop, destroyed);
    });
}

const resolveOutOfSupply = (G: SongJinnGame, ctr: Country): void => {
    // 【掠夺】明确允许金军在缺乏补给时继续行动，因此也不在补充阶段
    // 因缺乏补给被消灭。
    if (ctr === Country.JINN && G.events.includes(ActiveEvents.LueDuo)) {
        return;
    }
    const pub = ctr2pub(G, ctr);
    [...pub.troops].forEach(troop => {
        if (!hasSupply(G, troop)) {
            eliminateUnitsFromTroop(G, troop, troop.u.reduce(accumulator));
        }
    });
}

/** 补充阶段自动结算的前四步（规则 5.2.8）。 */
export const resolveDeployPhase = (G: SongJinnGame): void => {
    G.pending.deployPlaced = {};
    G.op = 0;
    const order = G.order.length === 2 ? G.order : [SJPlayer.P1, SJPlayer.P2];
    order.forEach(pid => resolveOutOfSupply(G, pid2ctr(pid)));
    order.forEach(pid => resolveBesiegedCities(G, pid2ctr(pid)));
    order.forEach(pid => removeCorruptReady(G, pid2ctr(pid)));
}

/** 该将领现在能否被【派遣】：在场（不是预备兵区 / 未移除），且所在军团没有被围困 */
export const getDispatchableGenerals = (G: SongJinnGame, pid: PlayerID): General[] => {
    return getPresentGeneral(G, pid).filter(g => !generalIsBesieged(G, pid, g));
}

/**
 * 将领所在军团是否被围困（规则 7.5 / 10.1）。
 * 被围困：将领随军团退入城中（此时将领位置就是城市），
 * 或将领所在的野外区域被对方军团控制，且本方没有军团在那里（单独在场）。
 */
export const generalIsBesieged = (G: SongJinnGame, pid: PlayerID, general: General): boolean => {
    const pub = pid2pub(G, pid);
    const place = pub.generalPlace[general];
    // 军团在城内（被围困时 p 与 c 相同，或将领位置直接就是城市）
    if (isCityID(place) || pub.troops.some(t => t.p === place && t.c === (place as unknown as CityID))) {
        return true;
    }
    return getOpponentPlaceTroopById(G, pid, place) !== null
        && !pub.troops.some(t => t.p === place);
}

/** 【派遣】的合法目标：本方军团所在的区域或关隘边界（规则 7.5） */
export const getDispatchDsts = (G: SongJinnGame, pid: PlayerID): TroopPlace[] => {
    const pub = pid2pub(G, pid);
    const places: TroopPlace[] = [];
    pub.troops.forEach(t => {
        if (!places.includes(t.p)) {
            places.push(t.p);
        }
    });
    return places;
}

/**
 * 某个位置是否处于「被围困」（规则 10.1）：
 * 位置本身是城市（守军退入城中），或该位置的野外区域上有对方军团。
 */
export const placeIsBesieged = (G: SongJinnGame, pid: PlayerID, place: TroopPlace): boolean => {
    if (isCityID(place)) {
        return true;
    }
    return getOpponentPlaceTroopById(G, pid, place) !== null;
}

/**
 * 贴军（规则 7.7，金国专属行动）：可用的目标城市 —— 本方控制且没有被围困。
 * 与补充不同，贴军不受殖民能力限制，所以这里不筛 colonizeLevel。
 */
export const getTieJunCities = (G: SongJinnGame): CityID[] => {
    return G.jinn.cities.filter(cid => !cityIsBesieged(G, cid));
}

export const getSongDeployCities = (G: SongJinnGame) => {
    return getReinforcementCities(G, Country.SONG);
}

export const getJinnDeployCities = (G: SongJinnGame) => {
    return getReinforcementCities(G, Country.JINN);
}

export const getPolicy = (G: SongJinnGame) => {
    if (G.events.includes(ActiveEvents.LiGang)) {
        return G.policy > 1 ? 3 : G.policy + 2;
    } else {
        return G.policy;
    }
}


export function unitsToString(units: number[]) {
    if (units.length === 7) {
        return jinnUnitsStr(units);
    } else {
        return songUnitsStr(units);
    }
}

export function jinnUnitsStr(units: number[]) {
    let result = "";
    units.forEach((item, index) => {
        if (item > 0) {
            result = result.concat(item.toString(), UNIT_SHORTHAND[1][index]);
        }
    })
    return result;
}

export function songUnitsStr(units: number[]) {
    let result = "";
    units.forEach((item, index) => {
        if (item > 0) {
            result = result.concat(item.toString(), UNIT_SHORTHAND[0][index]);
        }
    })
    return result;
}

export const getNationAdj = (pid: NationID): TroopPlace[] => {
    switch (pid) {
        case NationID.XiLiao:
            return [NationID.XiXia];
        case NationID.XiXia:
            return [
                RegionID.R01, RegionID.R02DaTonFu,
                RegionID.R09, RegionID.R29,
                RegionID.R30, RegionID.R31,
                RegionID.R32, NationID.XiLiao
            ];
        case NationID.TuBo:
            return [
                RegionID.R29, RegionID.R33,
                RegionID.R51, RegionID.R53,
                RegionID.R54, NationID.XiXia,
                NationID.TuBo
            ]
        case NationID.DaLi:
            return [RegionID.R53, RegionID.R57,
                RegionID.R58, NationID.TuBo]
        case NationID.GaoLi:
            return [RegionID.R23, RegionID.R06];
    }

}
export const getPassAdj = (pid: MountainPassID) => {
    switch (pid) {
        case MountainPassID.WuGuan:
            return [RegionID.R36, RegionID.R40];
        case MountainPassID.DaSanGuan:
            return [RegionID.R33, RegionID.R52];
        case MountainPassID.TongGuan:
            return [RegionID.R36, RegionID.R37];
        case MountainPassID.JuYongGuan:
            return [RegionID.R02DaTonFu, RegionID.R07];
        case MountainPassID.JianMenGuan:
            return [RegionID.R51, RegionID.R54, RegionID.R55];

    }
}
export const oppoPlayerById = (G: SongJinnGame, pid: PlayerID) => {
    return G.player[oppoPid(pid) as SJPlayer];
}
export const playerById = (G: SongJinnGame, pid: PlayerID) => {
    return G.player[pid as SJPlayer];
}
export const oppoPub = (G: SongJinnGame, pid: PlayerID) => {
    if (pid as SJPlayer === SJPlayer.P1) {
        return G.jinn;
    } else {
        return G.song;
    }
}

export const setTroopCityByCtr = (G: SongJinnGame, ctr: Country, p: TroopPlace, cid: CityID | null) => {
    const log = [`setTroopCityByCtr`];
    log.push(`|${ctr}|ctr`);
    log.push(`|${placeToStr(p)}|src`);
    if (cid !== null) {
        log.push(`|${placeToStr(cid)}|dst`);
    } else {
        log.push(`|setToNull`);
    }
    const troops = ctr === Country.SONG ? G.song.troops : G.jinn.troops;
    const target = troops.filter(tr => tr.p === p);
    log.push(`|${JSON.stringify(target)}|target`);
    if (target.length > 0) {
        if (target.length > 1) {
            log.push(`|more than one error`);
        } else {
            target[0].c = cid;
        }
    } else {
        log.push(`|noTroop|error`);
    }
    log.push(`|${JSON.stringify(troops)}|troops`);
    logger.debug(`${G.matchID}|${log.join('')}`);
}


export const setTroopPlaceByCtr = (G: SongJinnGame, ctr: Country, p: TroopPlace, np: TroopPlace) => {
    const log = [`setTroopPlaceByCtr`];
    log.push(`|${ctr}|ctr`);
    log.push(`|${placeToStr(p)}|src`);
    log.push(`|${placeToStr(np)}|dst`);
    const troops = ctr === Country.SONG ? G.song.troops : G.jinn.troops;
    const target = troops.filter(tr => tr.p === p);
    log.push(`|${JSON.stringify(target)}|target`);
    if (target.length > 0) {
        if (target.length > 1) {
            log.push(`|more than one error`);
        } else {
            target[0].p = np;
        }
    } else {
        log.push(`|noTroop|error`);
    }
    log.push(`|${JSON.stringify(troops)}|troops`);
    logger.debug(`${G.matchID}|${log.join('')}`);
}

export const getOpponentPlaceTroopByCtr = (G: SongJinnGame, ctr: Country, p: TroopPlace) => {
    if (ctr === Country.SONG) {
        return getJinnTroopByPlace(G, p);
    } else {
        return getSongTroopByPlace(G, p);
    }
}
export const getOpponentCityTroopByCtr = (G: SongJinnGame, ctr: Country, c: CityID) => {
    if (ctr === Country.SONG) {
        return getJinnTroopByCity(G, c);
    } else {
        return getSongTroopByCity(G, c);
    }
}
export const getOpponentPlaceTroopById = (G: SongJinnGame, pid: PlayerID, p: TroopPlace) => {
    if (pid as SJPlayer === SJPlayer.P1) {
        return getJinnTroopByPlace(G, p);
    } else {
        return getSongTroopByPlace(G, p);
    }
}

export const getCombatStateById = (G: SongJinnGame, pid: PlayerID) => {
    if (pid as SJPlayer === SJPlayer.P1) {
        return G.combat.song;
    } else {
        return G.combat.jinn;
    }
}
export const pid2cci = (G: SongJinnGame, pid: PlayerID) => {
    if (pid as SJPlayer === SJPlayer.P1) {
        return G.combat.song;
    } else {
        return G.combat.jinn;
    }
}
export const pid2pub = (G: SongJinnGame, pid: PlayerID) => {
    if (pid as SJPlayer === SJPlayer.P1) {
        return G.song;
    } else {
        return G.jinn;
    }
}
export const getFullDesc = (card: Cards): string => {
    let effText = "效果：" + card.effectText;
    if (card.precondition !== null) {
        effText = ` 前置条件：${card.precondition} ${effText}`
    }
    if (card.ban !== null) {
        effText += `撤销：${card.ban}`
    }
    if (card.block !== null) {
        effText += `禁止：${card.block}`
    }
    if (card.unlock !== null) {
        effText += `解锁：${card.unlock}`
    }
    return effText;
}

export interface Cards {
    id: SJEventCardID,
    block: string | null
    name: string,
    country: Country,
    op: number,
    remove: boolean,
    era: IEra,
    duration: EventDuration,
    effectText: string,
    ban: string | null,
    precondition: string | null,
    combat: boolean,
    unlock: string | null,
    pre: (G: SongJinnGame, ctx: Ctx) => boolean,
    event: (G: SongJinnGame, ctx: Ctx) => void
}

export const sjCardById: (cid: BaseCardID) => Cards = (cid: BaseCardID) => {
    return idToCard[cid];
}


export function checkSongLoseEmperor(G: SongJinnGame, ctx: Ctx) {
    const log = [`checkSongLoseEmperor`];
    if (G.player['0'].hand.includes(SongBaseCardID.S30)) {
        log.push(`|${PendingEvents.FuHaiTaoSheng}`);
        G.pending.events.push(PendingEvents.FuHaiTaoSheng);
        changePlayerStage(G, ctx, 'confirmRespond', SJPlayer.P1);
    } else {
        log.push(`|doLose`);
        songLoseEmperor(G, ctx);
    }
    logger.debug(`${G.matchID}|${log.join('')}`);
}

export function songLoseEmperor(G: SongJinnGame, ctx: Ctx) {
    const log = [`songLoseEmperor`];
    log.push(`|${G.song.emperor}|G.song.emperor`);
    G.song.emperor = null;
    log.push(`|${G.song.emperor}|G.song.emperor`);
    policyDown(G, 1);
    if (G.song.corruption > 0) {
        G.pending.events.push(PendingEvents.LoseCorruption);
        changePlayerStage(G, ctx, 'confirmRespond', SJPlayer.P1);
        log.push(`|chooseLoseNormalOrCorruption`);
    }
    logger.debug(`${G.matchID}|${log.join('')}`);
}

export const idToCard = {
    [SongBaseCardID.S01]: {
        id: SongBaseCardID.S01,
        name: "建炎南渡",
        op: 4,
        country: Country.SONG,
        era: IEra.E,
        remove: true,
        precondition: "宋国未控制开封",
        ban: null,
        block: null,
        unlock: "【苗刘兵变】",
        duration: EventDuration.CONTINUOUS,
        combat: false,
        effectText: "在两浙路或江南两路免费拥立。宋国获得1国力禁止金国以事件方式在两浙路放置部队。",
        pre: (G: SongJinnGame, _ctx: Ctx) => !G.song.cities.includes(CityID.KaiFeng),
        event: (G: SongJinnGame, ctx: Ctx) => {
            G.events.push(ActiveEvents.JianYanNanDu);
            eventsOf(ctx).setStage('emperor');
        }
    },
    [SongBaseCardID.S02]: {
        id: SongBaseCardID.S02,
        name: "李纲",
        op: 3,
        country: Country.SONG,
        era: IEra.E,
        remove: true,
        precondition: "第7回合前",
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.CONTINUOUS,
        combat: false,
        effectText: "腐败值减1。本回合余下的时间内，政策倾向视为提升2级的状态（最高为主战3）。",
        pre: (G: SongJinnGame, _ctx: Ctx) => G.turn < 7,
        event: (G: SongJinnGame, _ctx: Ctx) => {
            if (G.song.corruption > 0) {
                G.song.corruption--;
            }
            G.events.push(ActiveEvents.LiGang)
        }
    },
    [SongBaseCardID.S03]: {
        id: SongBaseCardID.S03,
        name: "靖康学生运动",
        op: 3,
        country: Country.SONG,
        era: IEra.E,
        remove: true,
        precondition: "政策倾向为和议",
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "腐败值变为0 ,每因此减少1点腐败值就提升1级政策倾向。",
        pre: (G: SongJinnGame, _ctx: Ctx) => getPolicy(G) < 0,
        event: (G: SongJinnGame, _ctx: Ctx) => {
            policyUp(G, G.song.corruption);
            G.song.corruption = 0;
        }
    },
    [SongBaseCardID.S04]: {
        id: SongBaseCardID.S04,
        name: "西军曲端",
        op: 3,
        country: Country.SONG,
        era: IEra.E,
        remove: true,
        precondition: null,
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.CONTINUOUS,
        combat: false,
        effectText: "【三年之约】作为事件打出时行动点数减1。每当回合结束阶段时，宋国在陕西六路放置1个步兵。",
        pre: (_G: SongJinnGame, _ctx: Ctx) => true,
        event: (G: SongJinnGame, _ctx: Ctx) => {
            G.events.push(ActiveEvents.XiJunQuDuan);
        }
    },
    [SongBaseCardID.S05]: {
        id: SongBaseCardID.S05,
        name: "天下兵马大元帅",
        op: 3,
        country: Country.SONG,
        era: IEra.E,
        remove: true,
        precondition: null,
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "移动1个宋国军团到所在路内或相邻路内1座没有被围困的宋国城市。",
        pre: (_G: SongJinnGame, _ctx: Ctx) => true,
        event: (G: SongJinnGame, _ctx: Ctx) => G
    },
    [SongBaseCardID.S06]: {
        id: SongBaseCardID.S06,
        name: "霹雳炮",
        op: 2,
        country: Country.SONG,
        era: IEra.E,
        remove: false,
        precondition: null,
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "在1个宋国控制的城市，放置1个霹雳炮。",
        pre: (_G: SongJinnGame, _ctx: Ctx) => true,
        event: (G: SongJinnGame, _ctx: Ctx) => G
    },
    [SongBaseCardID.S07]: {
        id: SongBaseCardID.S07,
        name: "一盆凉水",
        op: 2,
        country: Country.SONG,
        era: IEra.E,
        remove: true,
        precondition: "夏季",
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "移除斡离不。",
        pre: (G: SongJinnGame, _ctx: Ctx) => G.round === 4 || G.round === 8,
        event: (G: SongJinnGame, _ctx: Ctx) => {
            removeGeneral(G, SJPlayer.P2, JinnGeneral.WoLiBu)
        }
    },
    [SongBaseCardID.S08]: {
        id: SongBaseCardID.S08,
        name: "张邦昌还政",
        op: 3,
        country: Country.SONG,
        era: IEra.E,
        remove: true,
        precondition: "【靖康之变】发生后",
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "金国在开封的军团移动到大同府或大定府，宋国在开封放置1个步兵。",
        pre: (G: SongJinnGame, _ctx: Ctx) => G.events.includes(ActiveEvents.JingKangZhiBian),
        event: (G: SongJinnGame, _ctx: Ctx) => {
            G.song.troops.push({
                u: [1, 0, 0, 0, 0, 0], c: CityID.KaiFeng,
                g: Country.SONG,
                p: RegionID.R43
            });
        }
    },
    [SongBaseCardID.S09]: {
        id: SongBaseCardID.S09,
        name: "耶律大石",
        op: 2,
        country: Country.SONG,
        era: IEra.E,
        remove: false,
        precondition: null,
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "西辽成为宋国的盟国。若西辽已经是宋国的盟国，消灭金国1个部队。",
        pre: (_G: SongJinnGame, _ctx: Ctx) => true,
        event: (G: SongJinnGame, _ctx: Ctx) => {
            if (!G.song.nations.includes(NationID.XiLiao)) {
                if (G.jinn.nations.includes(NationID.XiLiao)) {
                    G.jinn.nations.splice(G.jinn.nations.indexOf(NationID.XiLiao), 1);
                }
                G.song.nations.push(NationID.XiLiao);
            } else {

            }
        }
    },
    [SongBaseCardID.S10]: {
        id: SongBaseCardID.S10,
        name: "李彦仙",
        op: 2,
        country: Country.SONG,
        era: IEra.E,
        remove: true,
        precondition: null,
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "在1座被围困的城市放置1个步兵，或者消灭围城军团的1个部队。",
        pre: (G: SongJinnGame, _ctx: Ctx) => true,
        event: (G: SongJinnGame, _ctx: Ctx) => G
    },
    [SongBaseCardID.S11]: {
        id: SongBaseCardID.S11,
        name: "勤王诏令",
        op: 2,
        country: Country.SONG,
        era: IEra.E,
        remove: true,
        precondition: "宋国皇帝在场",
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "宋国按照补充规则，在宋国控制且殖民难度大于金国殖民能力的城市，放置预备兵。",
        pre: (G: SongJinnGame, _ctx: Ctx) => G.song.emperor !== null,
        event: (G: SongJinnGame, _ctx: Ctx) => G
    },
    [SongBaseCardID.S12]: {
        id: SongBaseCardID.S12,
        name: "战车",
        op: 2,
        country: Country.SONG,
        era: IEra.E,
        remove: false,
        precondition: "宗泽在场",
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: true,
        effectText: "战斗牌：在平原，宋国每个步兵战斗力加1。",
        pre: (G: SongJinnGame, _ctx: Ctx) => false,
        event: (G: SongJinnGame, _ctx: Ctx) => G
    },
    [SongBaseCardID.S13]: {
        id: SongBaseCardID.S13,
        name: "红巾军",
        op: 2,
        country: Country.SONG,
        era: IEra.E,
        remove: true,
        precondition: null,
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "金国每控制1个尚未殖民的城市，宋国就在隆德府放置1个步兵〔上限为宋国军事等级〕。",
        pre: (G: SongJinnGame, _ctx: Ctx) => true,
        event: (G: SongJinnGame, _ctx: Ctx) => G
    },
    [SongBaseCardID.S14]: {
        id: SongBaseCardID.S14,
        name: "大理矮脚马",
        op: 2,
        country: Country.SONG,
        era: IEra.E,
        remove: false,
        precondition: null,
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "若大理中立，则征募1个骑兵。若大理是宋国的盟国，则效果翻倍且不受内政等级限制。",
        pre: (G: SongJinnGame, _ctx: Ctx) => !G.jinn.nations.includes(NationID.DaLi),
        event: (G: SongJinnGame, _ctx: Ctx) => {
            if (G.song.nations.includes(NationID.DaLi)) {
                doRecruit(G, [0, 0, 2, 0, 0, 0], SJPlayer.P1);
            } else {
                const readySum = G.song.ready.reduce(accumulator);
                if (readySum < G.song.civil) {
                    doRecruit(G, [0, 0, 1, 0, 0, 0], SJPlayer.P1);
                }
            }
        }
    },
    [SongBaseCardID.S15]: {
        id: SongBaseCardID.S15,
        name: "八字军",
        op: 3,
        country: Country.SONG,
        era: IEra.E,
        remove: true,
        precondition: null,
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.CONTINUOUS,
        combat: false,
        effectText: "在河北两路的1个区域，放置2个步兵。【刘錡】伤害加1。",
        pre: (G: SongJinnGame, _ctx: Ctx) => true,
        event: (G: SongJinnGame, _ctx: Ctx) => G.events.push(ActiveEvents.BaZiJun)
    },
    [SongBaseCardID.S16]: {
        id: SongBaseCardID.S16,
        name: "赵榛",
        op: 2,
        country: Country.SONG,
        era: IEra.E,
        remove: true,
        precondition: "【靖康之变】发生后",
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "在1个未完成殖民的金国城市，放置2个步兵，这个城市所在的路结算控制权。",
        pre: (G: SongJinnGame, _ctx: Ctx) => G.events.includes(ActiveEvents.JingKangZhiBian),
        event: (G: SongJinnGame, _ctx: Ctx) => G
    },
    [SongBaseCardID.S17]: {
        id: SongBaseCardID.S17,
        name: "金太宗驾崩",
        op: 4,
        country: Country.SONG,
        era: IEra.M,
        remove: true,
        precondition: "第5回合开始之后",
        ban: "【金太宗】",
        block: "【金太宗】",
        unlock: "【完颜昌主和】【天眷新政】",
        duration: EventDuration.CONTINUOUS,
        combat: false,
        effectText: "移除粘罕，选择金国内政等级、军事等级或殖民能力降低1级。",
        pre: (G: SongJinnGame, _ctx: Ctx) => G.turn >= 5,
        event: (G: SongJinnGame, ctx: Ctx) => {
            removeGeneral(G, SJPlayer.P2, JinnGeneral.ZhanHan);
            G.events.push(ActiveEvents.JinTaiZongJiaBeng);
            if (G.events.includes(ActiveEvents.JinTaiZong)) {
                G.events.splice(G.events.indexOf(ActiveEvents.JinTaiZong), 1);
            }
            G.pending.events.push(PendingEvents.JiaBeng);
            eventsOf(ctx).setStage('confirmRespond');
        }
    },
    [SongBaseCardID.S18]: {
        id: SongBaseCardID.S18,
        name: "废黜伪齐",
        op: 4,
        country: Country.SONG,
        era: IEra.M,
        remove: true,
        precondition: "【建立大齐】发生后",
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "移除1个齐状态标志物，结算这个路的控制权，消灭2个齐军。若此时齐控制的城市不多于4个，则金国失去齐军征募许可。",
        pre: (G: SongJinnGame, _ctx: Ctx) => G.events.includes(ActiveEvents.JianLiDaQi),
        event: (G: SongJinnGame, ctx: Ctx) => {
            G.pending.events.push(PendingEvents.WeiQi);
            eventsOf(ctx).setStage('confirmRespond');
        }
    },
    [SongBaseCardID.S19]: {
        id: SongBaseCardID.S19,
        name: "岳飞登场",
        op: 3,
        country: Country.SONG,
        era: IEra.M,
        remove: true,
        precondition: "宋国军事等级不低于4",
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "移除宗泽，在准南两路或荆湖两路放置岳飞。",
        pre: (G: SongJinnGame, _ctx: Ctx) => G.song.military >= 4,
        event: (G: SongJinnGame, ctx: Ctx) => {
            const pid = ctr2pid(Country.SONG);
            removeGeneral(G, pid, SongGeneral.ZongZe);
            moveGeneralToReady(G, pid, SongGeneral.YueFei);
            // 先选一路，再选该路内的一个城市；两路的区域放进 pending.places 作为合法标记
            G.pending.places = [
                ...getProvinceById(ProvinceID.HUAINANLIANGLU).regions,
                ...getProvinceById(ProvinceID.JINHULIANGLU).regions,
            ];
            G.pending.province = null;
            changePlayerStage(G, ctx, 'chooseProvince', pid as SJPlayer);
        }
    },
    [SongBaseCardID.S20]: {
        id: SongBaseCardID.S20,
        name: "吴玠登场",
        op: 3,
        country: Country.SONG,
        era: IEra.M,
        remove: true,
        precondition: null,
        ban: "【西军曲端】",
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "在陕西六路或川峡四路内的1个城市放置吴玠。若这座城市没有部队，则放置2个弓兵到该城市",
        pre: (G: SongJinnGame, _ctx: Ctx) => true,
        event: (G: SongJinnGame, _ctx: Ctx) => {
            moveGeneralToReady(G, SJPlayer.P1, SongGeneral.WuJie);
            if (G.events.includes(ActiveEvents.XiJunQuDuan)) {
                G.events.splice(G.events.indexOf(ActiveEvents.XiJunQuDuan), 1);
            }
        }
    },
    [SongBaseCardID.S21]: {
        id: SongBaseCardID.S21,
        name: "韩世忠登场",
        op: 3,
        country: Country.SONG,
        era: IEra.M,
        remove: true,
        precondition: "宋国皇帝在场",
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "在宋国皇帝所在的区域放置韩世忠。若相邻区域有金国部队，则放置2个步兵到该城市。",
        pre: (G: SongJinnGame, _ctx: Ctx) => G.song.emperor !== null,
        event: (G: SongJinnGame, ctx: Ctx) => {
            moveGeneralToReady(G, SJPlayer.P1, SongGeneral.HanShiZhong);
            const emperor = G.song.emperor;
            if (emperor !== null) {
                const reg = getCityById(emperor).region;
                if (getJinnTroopByPlace(G, reg) !== null) {
                    doPlaceUnit(G, ctx, [2, 0, 0, 0, 0, 0], Country.SONG, emperor);
                    G.song.generalPlace[SongGeneral.HanShiZhong] = emperor;
                } else {
                    const adjPlace = getAdj(G, reg);
                    let placeInfantry = false;
                    adjPlace.forEach(p => {
                        const jt = getJinnTroopByPlace(G, p);
                        if (jt !== null) {
                            placeInfantry = true;
                        }
                    });
                    if (placeInfantry) {
                        doPlaceUnit(G, ctx, [2, 0, 0, 0, 0, 0], Country.SONG, reg);
                    }
                    G.song.generalPlace[SongGeneral.HanShiZhong] = reg;
                }
            }
        }
    },
    [SongBaseCardID.S22]: {
        id: SongBaseCardID.S22,
        name: "无路可退",
        op: 3,
        country: Country.SONG,
        era: IEra.M,
        remove: true,
        precondition: "宋国国力不大于7时",
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.CONTINUOUS,
        combat: false,
        effectText: "每当金国失去1点国力，宋国政策倾向提升1级。若事件发生时宋国国力不大于6 ,则立即在3个宋国控制的核心城市各放置1个步兵。",
        pre: (G: SongJinnGame, _ctx: Ctx) => true,
        event: (G: SongJinnGame, _ctx: Ctx) => G.events.push(ActiveEvents.WuLuKeTui)
    },
    [SongBaseCardID.S23]: {
        id: SongBaseCardID.S23,
        name: "完顔昌主和",
        op: 3,
        country: Country.SONG,
        era: IEra.M,
        remove: true,
        precondition: "【金太宗驾崩】发生后",
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "降低金国1级军事等级。若兀术在场，则放置到预备兵区。",
        pre: (G: SongJinnGame, _ctx: Ctx) => G.events.includes(ActiveEvents.JinTaiZongJiaBeng)
            && !G.events.includes(ActiveEvents.TianJuanZhengBian),
        event: (G: SongJinnGame, _ctx: Ctx) => {
            changeMilitary(G, SJPlayer.P2, -1);
            if (G.jinn.generals[JinnGeneral.WuZhu] === GeneralStatus.TROOP) {
                moveGeneralToReady(G, SJPlayer.P2, JinnGeneral.WuZhu)
            }
        }
    },
    [SongBaseCardID.S24]: {
        id: SongBaseCardID.S24,
        name: "向海上发展",
        op: 3,
        country: Country.SONG,
        era: IEra.M,
        remove: true,
        precondition: "宋国内政等级不低于5",
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.CONTINUOUS,
        combat: false,
        effectText: "福建路提供1国力。宋国可以从平江府向高丽进行外交。",
        pre: (G: SongJinnGame, _ctx: Ctx) => G.song.civil >= 5,
        event: (G: SongJinnGame, _ctx: Ctx) => G.events.push(ActiveEvents.XiangHaiShangFaZhan)
    },
    [SongBaseCardID.S25]: {
        id: SongBaseCardID.S25,
        name: "背嵬军",
        op: 3,
        country: Country.SONG,
        era: IEra.M,
        remove: false,
        precondition: null,
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "征募2个背嵬军。若岳飞在场，则可以在岳飞所在区域，直接放置这2个背嵬军。",
        pre: (G: SongJinnGame, _ctx: Ctx) => true,
        event: (G: SongJinnGame, _ctx: Ctx) => G
    },
    [SongBaseCardID.S26]: {
        id: SongBaseCardID.S26,
        name: "伪齐良马",
        op: 2,
        country: Country.SONG,
        era: IEra.M,
        remove: false,
        precondition: null,
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "齐每控制1个路，宋国就征募1个骑兵（不受内政等级限制〕。",
        pre: (G: SongJinnGame, _ctx: Ctx) => G.qi.length > 0,
        event: (G: SongJinnGame, _ctx: Ctx) => doRecruit(G, [0, 0, G.qi.length, 0, 0, 0], SJPlayer.P1)
    },
    [SongBaseCardID.S27]: {
        id: SongBaseCardID.S27,
        name: "任用赵鼎 张浚",
        op: 3,
        country: Country.SONG,
        era: IEra.M,
        remove: false,
        precondition: null,
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "腐败值减1。若腐败值已经为0 ,则提升1级政策倾向。发展阶段时，提供4点发展力。",
        pre: (G: SongJinnGame, _ctx: Ctx) => true,
        event: (G: SongJinnGame, _ctx: Ctx) => {
            if (G.song.corruption === 0) {
                policyUp(G, 1);
            } else {
                G.song.corruption--;
            }
        }
    },
    [SongBaseCardID.S28]: {
        id: SongBaseCardID.S28,
        name: "锁江困敌",
        op: 3,
        country: Country.SONG,
        era: IEra.M,
        remove: true,
        precondition: null,
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "征募2个战船。若韩世忠在场，则可以在韩世忠所在区域，直接放置这2个战船。",
        pre: (G: SongJinnGame, _ctx: Ctx) => true,
        event: (G: SongJinnGame, _ctx: Ctx) => doRecruit(G, [0, 0, 0, 2, 0, 0], SJPlayer.P1)
    },
    [SongBaseCardID.S29]: {
        id: SongBaseCardID.S29,
        name: "招降",
        op: 2,
        country: Country.SONG,
        era: IEra.M,
        remove: false,
        precondition: null,
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: true,
        effectText: "战斗牌：每消灭或击溃1个签军，就征募1个步兵，不受内政等级限制。",
        pre: (G: SongJinnGame, _ctx: Ctx) => false,
        event: (G: SongJinnGame, _ctx: Ctx) => G
    },
    [SongBaseCardID.S30]: {
        id: SongBaseCardID.S30,
        name: "浮海逃生",
        op: 2,
        country: Country.SONG,
        era: IEra.M,
        remove: true,
        precondition: null,
        ban: null,
        block: "【搜山检海】",
        unlock: null,
        duration: EventDuration.CONTINUOUS,
        combat: false,
        effectText: "当宋国失去皇帝时，可以移除这张牌，移动宋国皇帝到任意宋国控制的城市。",
        pre: (_G: SongJinnGame, _ctx: Ctx) => false,
        event: (G: SongJinnGame, _ctx: Ctx) => G
    },
    [SongBaseCardID.S31]: {
        id: SongBaseCardID.S31,
        name: "改进神臂弓",
        op: 2,
        country: Country.SONG,
        era: IEra.M,
        remove: true,
        precondition: "宋国军事等级不低于5",
        ban: null,
        block: "【普及重步兵】",
        unlock: null,
        duration: EventDuration.CONTINUOUS,
        combat: false,
        effectText: "宋国弓兵在全部地形战斗力变为2 ,征募消变为2。",
        pre: (G: SongJinnGame, _ctx: Ctx) => G.song.military >= 5 && !G.events.includes(ActiveEvents.ShenBiGong),
        event: (G: SongJinnGame, _ctx: Ctx) => G.events.push(ActiveEvents.ShenBiGong)
    },
    [SongBaseCardID.S32]: {
        id: SongBaseCardID.S32,
        name: "普及重步兵",
        op: 2,
        country: Country.SONG,
        era: IEra.M,
        remove: true,
        precondition: "宋国军事等级不低于5",
        ban: null,
        block: "【改进神臂弓】",
        unlock: null,
        duration: EventDuration.CONTINUOUS,
        combat: false,
        effectText: "宋国步兵耐久度加1。",
        pre: (G: SongJinnGame, _ctx: Ctx) => G.song.military >= 5 && !G.events.includes(ActiveEvents.ZhongBuBing),
        event: (G: SongJinnGame, _ctx: Ctx) => G.events.push(ActiveEvents.ZhongBuBing)
    },
    [SongBaseCardID.S33]: {
        id: SongBaseCardID.S33,
        name: "杨沂中",
        op: 2,
        country: Country.SONG,
        era: IEra.M,
        remove: true,
        precondition: null,
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "在宋国皇帝所在的区域放置1个步兵和1个弓兵。",
        pre: (G: SongJinnGame, _ctx: Ctx) => G.song.emperor !== null,
        event: (G: SongJinnGame, ctx: Ctx) => {
            if (G.song.emperor !== null) {
                const reg = getCityById(G.song.emperor).region;
                const tr = getTroopByCountryPlace(G, Country.SONG, reg);
                if (tr === null) {
                    doPlaceUnit(G, ctx, [1, 1, 0, 0, 0, 0], Country.SONG, G.song.emperor);
                } else {
                    doPlaceUnit(G, ctx, [1, 1, 0, 0, 0, 0], Country.SONG, reg);
                }
            }
        }
    },
    [SongBaseCardID.S34]: {
        id: SongBaseCardID.S34,
        name: "金夏边境冲突",
        op: 2,
        country: Country.SONG,
        era: IEra.M,
        remove: false,
        precondition: null,
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "若西夏是宋国的盟国，则消灭总共2耐久的部队若西夏中立，则消灭总共1耐久的部队。",
        pre: (_G: SongJinnGame, _ctx: Ctx) => true,
        event: (G: SongJinnGame, _ctx: Ctx) => G
    },
    [SongBaseCardID.S35]: {
        id: SongBaseCardID.S35,
        name: "水浒赛",
        op: 2,
        country: Country.SONG,
        era: IEra.M,
        remove: true,
        precondition: null,
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "在泰州地区放置1个战船，在准南两路消灭1个金国部队。",
        pre: (_G: SongJinnGame, _ctx: Ctx) => true,
        event: (G: SongJinnGame, ctx: Ctx) => {
            doPlaceUnit(G, ctx, [0, 0, 0, 1, 0, 0], Country.SONG, RegionID.R47);
        }
    },
    [SongBaseCardID.S36]: {
        id: SongBaseCardID.S36,
        name: "岳家军",
        op: 2,
        country: Country.SONG,
        era: IEra.M,
        remove: false,
        precondition: "岳飞在场",
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: true,
        effectText: "战斗牌：参战军团中视为增加1个岳飞。",
        pre: (_G: SongJinnGame, _ctx: Ctx) => false,
        event: (G: SongJinnGame, _ctx: Ctx) => G
    },
    [SongBaseCardID.S37]: {
        id: SongBaseCardID.S37,
        name: "驻队矢",
        op: 2,
        country: Country.SONG,
        era: IEra.M,
        remove: false,
        precondition: null,
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: true,
        effectText: "战斗牌：宋国远程部队在远程阶段和交锋阶段优先结算。",
        pre: (_G: SongJinnGame, _ctx: Ctx) => false,
        event: (G: SongJinnGame, _ctx: Ctx) => G
    },
    [SongBaseCardID.S38]: {
        id: SongBaseCardID.S38,
        name: "王庶",
        op: 2,
        country: Country.SONG,
        era: IEra.M,
        remove: true,
        precondition: "【曲端之死】发生后",
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "在陕西六路和川峡四路每个宋国控制的城市，各放置1个【步兵】〔上限为宋国军事等级〕。",
        pre: (G: SongJinnGame, _ctx: Ctx) => G.events.includes(ActiveEvents.QuDuanZhiSi),
        event: (G: SongJinnGame, _ctx: Ctx) => G
    },
    [SongBaseCardID.S39]: {
        id: SongBaseCardID.S39,
        name: "《守城录》",
        op: 2,
        country: Country.SONG,
        era: IEra.M,
        remove: false,
        precondition: "宋国军团在城墙时",
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: true,
        effectText: "战斗牌：金国战斗骰点数减1。",
        pre: (G: SongJinnGame, _ctx: Ctx) => false,
        event: (G: SongJinnGame, _ctx: Ctx) => G
    },
    [SongBaseCardID.S40]: {
        id: SongBaseCardID.S40,
        name: "刘光世",
        op: 2,
        country: Country.SONG,
        era: IEra.M,
        remove: true,
        precondition: null,
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "腐败值加1。使用这张牌的行动力执行征募和进军，若没有触发任何战斗，则用此牌执行发展。",
        pre: (_G: SongJinnGame, _ctx: Ctx) => true,
        event: (G: SongJinnGame, _ctx: Ctx) => {
            G.song.corruption++;
            G.op = 2;
            // TODO check combat??
            developInstead(G, SJPlayer.P1, SongBaseCardID.S40);
        }
    },
    [SongBaseCardID.S41]: {
        id: SongBaseCardID.S41,
        name: "岳帅之来此间震恐",
        op: 4,
        country: Country.SONG,
        era: IEra.L,
        remove: true,
        precondition: "岳飞在场且宋国军事等级不低于6",
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.CONTINUOUS,
        combat: false,
        effectText: "宋国作战计划替换为【还我河山】。本回合内宋国所有战斗骰点数加1。当岳飞被移除时，此事件被撤销。",
        pre: (G: SongJinnGame, _ctx: Ctx) => G.song.military >= 6 &&
            G.song.generals[SongGeneral.YueFei] === GeneralStatus.TROOP,
        event: (G: SongJinnGame, _ctx: Ctx) => {
            G.events.push(ActiveEvents.YueShuaiZhiLai);
            const planDeck = G.secret.planDeck;
            G.song.plan.forEach(p => planDeck.push(p));
            if (planDeck.includes(PlanID.J23)) {
                planDeck.splice(planDeck.indexOf(PlanID.J23), 1);
            }
            G.song.plan = [PlanID.J23];
        }
    },
    [SongBaseCardID.S42]: {
        id: SongBaseCardID.S42,
        name: "李显忠登场",
        op: 3,
        country: Country.SONG,
        era: IEra.L,
        remove: true,
        precondition: null,
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "西夏向金国方向调整1级。在1个宋国控制的区域放置李显忠和2个骑兵。",
        pre: (_G: SongJinnGame, _ctx: Ctx) => true,
        event: (G: SongJinnGame, _ctx: Ctx) => {
            nationMoveJinn(G, NationID.XiXia);
            moveGeneralToReady(G, SJPlayer.P1, SongGeneral.LiXianZhong);
        }
    },
    [SongBaseCardID.S43]: {
        id: SongBaseCardID.S43,
        name: "刘錡",
        op: 3,
        country: Country.SONG,
        era: IEra.L,
        remove: true,
        precondition: null,
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "掷骰1次，对1个围城军团造成等于掷骰点数的伤害。",
        pre: (G: SongJinnGame, _ctx: Ctx) => G.jinn.troops.filter(t => troopCanSiege(G, t)).length > 0,
        event: (G: SongJinnGame, ctx: Ctx) => rollDiceByPid(G, ctx, SJPlayer.P1, 1)
    },
    [SongBaseCardID.S44]: {
        id: SongBaseCardID.S44,
        name: "吴璘登场",
        op: 3,
        country: Country.SONG,
        era: IEra.L,
        remove: true,
        precondition: "吴玠不在场",
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "在陕西六路或川峡四路放置吴璘。",
        pre: (G: SongJinnGame, _ctx: Ctx) => G.song.generals[SongGeneral.WuJie] !== GeneralStatus.TROOP,
        event: (G: SongJinnGame, _ctx: Ctx) => {
            moveGeneralToReady(G, SJPlayer.P1, SongGeneral.WuLin);
        }
    },
    [SongBaseCardID.S45]: {
        id: SongBaseCardID.S45,
        name: "梁兴渡河",
        op: 3,
        country: Country.SONG,
        era: IEra.L,
        remove: true,
        precondition: "岳飞在场",
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "降低金国1级殖民能力，用此牌执行发展。发展阶段，此牌提供发展力等于金国占领但没有完成殖民的城市数量。",
        pre: (G: SongJinnGame, _ctx: Ctx) => G.song.generals[SongGeneral.YueFei] === GeneralStatus.TROOP,
        event: (G: SongJinnGame, _ctx: Ctx) => {
            colonyDown(G, 1);
            developInstead(G, SJPlayer.P1, SongBaseCardID.S45);
        }
    },
    [SongBaseCardID.S46]: {
        id: SongBaseCardID.S46,
        name: "定都临安",
        op: 2,
        country: Country.SONG,
        era: IEra.L,
        remove: true,
        precondition: "宋国皇帝在场",
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "移动宋国皇帝到钱塘，用此牌执行派遣。",
        pre: (G: SongJinnGame, _ctx: Ctx) => G.song.emperor !== null,
        event: (G: SongJinnGame, _ctx: Ctx) => G.song.emperor = CityID.QianTang
    },
    [SongBaseCardID.S47]: {
        id: SongBaseCardID.S47,
        name: "告老迁乡",
        op: 2,
        country: Country.SONG,
        era: IEra.L,
        remove: true,
        precondition: null,
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "移除银术可。",
        pre: (_G: SongJinnGame, _ctx: Ctx) => true,
        event: (G: SongJinnGame, _ctx: Ctx) => removeGeneral(G, SJPlayer.P2, JinnGeneral.YinShuKe)
    },
    [SongBaseCardID.S48]: {
        id: SongBaseCardID.S48,
        name: "北谒宋陵",
        op: 2,
        country: Country.SONG,
        era: IEra.L,
        remove: true,
        precondition: "宋国控制洛阳",
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "用此牌执行发展，宋国摸1张牌。",
        pre: (G: SongJinnGame, _ctx: Ctx) => G.song.cities.includes(CityID.LuoYang),
        event: (G: SongJinnGame, ctx: Ctx) => {
            developInstead(G, SJPlayer.P1, SongBaseCardID.S48);
            drawCardForSong(G, ctx);
        }
    },
    [SongBaseCardID.S49]: {
        id: SongBaseCardID.S49,
        name: "燕京以南 号令不行",
        op: 2,
        country: Country.SONG,
        era: IEra.L,
        remove: true,
        precondition: "宋国控制析津",
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "放在宋国完成的作战计划堆最上面。绍兴和议时，宋国额外获得1胜利分数。",
        pre: (G: SongJinnGame, _ctx: Ctx) => G.song.cities.includes(CityID.XiJin),
        event: (G: SongJinnGame, _ctx: Ctx) => G.events.push(ActiveEvents.YanJingYiNan)
    },
    [SongBaseCardID.S50]: {
        id: SongBaseCardID.S50,
        name: "李宝",
        op: 2,
        country: Country.SONG,
        era: IEra.L,
        remove: true,
        precondition: null,
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: true,
        effectText: "战斗牌： 在宋国参战军团，放置1个战船。",
        pre: (_G: SongJinnGame, _ctx: Ctx) => false,
        event: (G: SongJinnGame, _ctx: Ctx) => G
    },
    [JinnBaseCardID.J01]: {
        id: JinnBaseCardID.J01,
        name: "靖康之变",
        op: 4,
        country: Country.JINN,
        era: IEra.E,
        remove: true,
        precondition: "宋国未控制开封",
        ban: null,
        block: null,
        unlock: "【金兵来了】【张邦昌还政】【赵榛】",
        duration: EventDuration.CONTINUOUS,
        combat: false,
        effectText: "宋国失去1国力。金国获得1国力，并提升1级内政等级。",
        pre: (G: SongJinnGame, _ctx: Ctx) => !G.song.cities.includes(CityID.KaiFeng),
        event: (G: SongJinnGame, _ctx: Ctx) => {
            changeCivil(G, SJPlayer.P2, 1);
            G.events.push(ActiveEvents.JingKangZhiBian);
            policyDown(G, 1);
        }
    },
    [JinnBaseCardID.J02]: {
        id: JinnBaseCardID.J02,
        name: "折可求献三州",
        op: 3,
        country: Country.JINN,
        era: IEra.E,
        remove: true,
        precondition: "金国控制肤施",
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "在陕西六路消灭2个部队，并结算路控制权。",
        pre: (G: SongJinnGame, _ctx: Ctx) => G.jinn.cities.includes(CityID.Fushi),
        event: (G: SongJinnGame, _ctx: Ctx) => G
    },
    [JinnBaseCardID.J03]: {
        id: JinnBaseCardID.J03,
        name: "韩昉",
        op: 3,
        country: Country.JINN,
        era: IEra.E,
        remove: true,
        precondition: null,
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "提升金国1级内政等级或殖民能力。",
        pre: (_G: SongJinnGame, _ctx: Ctx) => true,
        event: (G: SongJinnGame, ctx: Ctx) => {
            G.pending.events.push(PendingEvents.HanFang);
            eventsOf(ctx).setStage('confirmRespond');
        }
    },
    [JinnBaseCardID.J04]: {
        id: JinnBaseCardID.J04,
        name: "杜充降金",
        op: 3,
        country: Country.JINN,
        era: IEra.E,
        remove: true,
        precondition: null,
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "消灭1个宋国部队，征募1个签军〔不能消灭皇帝或将领所在区域的部队〕。若【宗泽】不在场，则效果翻倍。",
        pre: (_G: SongJinnGame, _ctx: Ctx) => true,
        event: (G: SongJinnGame, _ctx: Ctx) => G
    },
    [JinnBaseCardID.J05]: {
        id: JinnBaseCardID.J05,
        name: "金太宗",
        op: 3,
        country: Country.JINN,
        era: IEra.E,
        remove: true,
        precondition: null,
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.CONTINUOUS,
        combat: false,
        effectText: "在补充阶段开始时可以使用1行动力征募。在发展阶段提供额外1发展力。",
        pre: (G: SongJinnGame, _ctx: Ctx) => !G.events.includes(ActiveEvents.JinTaiZongJiaBeng),
        event: (G: SongJinnGame, _ctx: Ctx) => G.events.push(ActiveEvents.JinTaiZong)
    },
    [JinnBaseCardID.J06]: {
        id: JinnBaseCardID.J06,
        name: "苗刘兵变",
        op: 2,
        country: Country.JINN,
        era: IEra.E,
        remove: true,
        precondition: "【建炎南渡】发生后",
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "宋国选择以下一项执行：弃掉1张手牌，并移动1个和宋国皇帝相邻的军团到宋国皇帝所在区域；或者宋国失去皇帝。",
        pre: (G: SongJinnGame, _ctx: Ctx) => G.events.includes(ActiveEvents.JianYanNanDu),
        event: (G: SongJinnGame, _ctx: Ctx) => G
    },
    [JinnBaseCardID.J07]: {
        id: JinnBaseCardID.J07,
        name: "渡河！渡河！渡河！",
        op: 2,
        country: Country.JINN,
        era: IEra.E,
        remove: true,
        precondition: "第2回合开始之后",
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "移除 宗泽",
        pre: (G: SongJinnGame, _ctx: Ctx) => G.turn >= 2,
        event: (G: SongJinnGame, _ctx: Ctx) => removeGeneral(G, SJPlayer.P1, SongGeneral.ZongZe)
    },
    [JinnBaseCardID.J08]: {
        id: JinnBaseCardID.J08,
        name: "追亡逐北",
        op: 3,
        country: Country.JINN,
        era: IEra.E,
        remove: true,
        precondition: null,
        ban: null,
        block: "【耶律大石】",
        unlock: null,
        duration: EventDuration.CONTINUOUS,
        combat: false,
        effectText: "移除西辽。",
        pre: (_G: SongJinnGame, _ctx: Ctx) => true,
        event: (G: SongJinnGame, _ctx: Ctx) => doRemoveNation(G, NationID.XiLiao)
    },
    [JinnBaseCardID.J09]: {
        id: JinnBaseCardID.J09,
        name: "济南知府刘豫",
        op: 2,
        country: Country.JINN,
        era: IEra.E,
        remove: true,
        precondition: null,
        ban: null,
        block: null,
        unlock: "【建立大齐】",
        duration: EventDuration.CONTINUOUS,
        combat: false,
        effectText: "在历城消灭灭全部宋国部队，放置2个签军。",
        pre: (_G: SongJinnGame, _ctx: Ctx) => true,
        event: (G: SongJinnGame, ctx: Ctx) => {
            const troop = getSongTroopByCity(G, CityID.LiCheng);
            if (troop !== null) {
                removeUnitByCountryPlace(G, ctx, troop.u, Country.SONG, troop.p);
            }
            doPlaceUnit(G, ctx, [0, 0, 0, 0, 0, 2, 0], Country.JINN, RegionID.R21);
            G.events.push(ActiveEvents.JiNanZhiFuLiuYu);
        }
    },
    [JinnBaseCardID.J10]: {
        id: JinnBaseCardID.J10,
        name: "猛安谋克",
        op: 2,
        country: Country.JINN,
        era: IEra.E,
        remove: false,
        precondition: null,
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "使用3行动力征募。若降低1级殖民能力，则可以使用6行动力征募，且无视内政等级限制。不能征募签军。",
        pre: (_G: SongJinnGame, _ctx: Ctx) => true,
        event: (G: SongJinnGame, ctx: Ctx) => {
            G.pending.events.push(PendingEvents.MengAnMouKe);
            eventsOf(ctx).setStage('confirmRespond');
        }
    },
    [JinnBaseCardID.J11]: {
        id: JinnBaseCardID.J11,
        name: "辽国旧部",
        op: 3,
        country: Country.JINN,
        era: IEra.E,
        remove: false,
        precondition: null,
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "金国每控制西京路、北京路、燕京路或东京路中的1个，就可以使用1行动力征募〔不受内政等级限制",
        pre: (G: SongJinnGame, _ctx: Ctx) => true,
        event: (G: SongJinnGame, _ctx: Ctx) => {
            G.events.push(ActiveEvents.LiaoGuoJiuBu);
            const prov = [
                ProvinceID.XIJINGLU,
                ProvinceID.BEIJINGLU,
                ProvinceID.YANJINGLU,
                ProvinceID.DONGJINGLU,
            ];
            prov.forEach(p => {
                if (G.jinn.provinces.includes(p)) {
                    G.op++
                }
            });
        }
    },
    [JinnBaseCardID.J12]: {
        id: JinnBaseCardID.J12,
        name: "六甲神兵",
        op: 2,
        country: Country.JINN,
        era: IEra.E,
        remove: true,
        precondition: null,
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "在1个被围困的城市发动进攻，在远程阶段城防的作用改为：攻城方增加等于城防的战斗力，守城方减少等于城防的战斗力。",
        pre: (_G: SongJinnGame, _ctx: Ctx) => true,
        event: (G: SongJinnGame, _ctx: Ctx) => G.events.push(ActiveEvents.LiuJiaShenBing)
    },
    [JinnBaseCardID.J13]: {
        id: JinnBaseCardID.J13,
        name: "金兵来了",
        op: 2,
        country: Country.JINN,
        era: IEra.E,
        remove: true,
        precondition: "【靖康之变】发生后且金国军团与宋国皇帝处在相邻区域",
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.CONTINUOUS,
        combat: false,
        effectText: "禁止拥立。",
        pre: (G: SongJinnGame, _ctx: Ctx) => G.events.includes(ActiveEvents.JingKangZhiBian),
        event: (G: SongJinnGame, _ctx: Ctx) => G.events.push(ActiveEvents.JinBingLaiLe)
    },
    [JinnBaseCardID.J14]: {
        id: JinnBaseCardID.J14,
        name: "西军内斗",
        op: 2,
        country: Country.JINN,
        era: IEra.E,
        remove: false,
        precondition: "吴玠或吴璘未参战，且战斗在陕西六路或川峡四路",
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: true,
        effectText: "战斗牌：宋国战斗骰点数减1。",
        pre: (_G: SongJinnGame, _ctx: Ctx) => false,
        event: (G: SongJinnGame, _ctx: Ctx) => G
    },
    [JinnBaseCardID.J15]: {
        id: JinnBaseCardID.J15,
        name: "河面封冻",
        op: 2,
        country: Country.JINN,
        era: IEra.E,
        remove: false,
        precondition: "冬季",
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "使用1行动力进军，不受河流边界限制。",
        pre: (G: SongJinnGame, _ctx: Ctx) => G.round === 2 || G.round == 6,
        event: (G: SongJinnGame, _ctx: Ctx) => {
            G.events.push(ActiveEvents.HeMianFengDong);
            G.op = 1;
        }
    },
    [JinnBaseCardID.J16]: {
        id: JinnBaseCardID.J16,
        name: "掠夺",
        op: 2,
        country: Country.JINN,
        era: IEra.E,
        remove: false,
        precondition: "夏季或秋季",
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "使用1行动力进军，不受补给限制。",
        pre: (G: SongJinnGame, _ctx: Ctx) => [1, 4, 5, 8].includes(G.round),
        event: (G: SongJinnGame, _ctx: Ctx) => {
            G.events.push(ActiveEvents.LueDuo)
            G.op = 1;
        }
    },
    [JinnBaseCardID.J17]: {
        id: JinnBaseCardID.J17,
        name: "张赵之争",
        op: 4,
        country: Country.JINN,
        era: IEra.M,
        remove: true,
        precondition: null,
        ban: null,
        block: "【任用赵鼎张浚】",
        unlock: "【秦桧独相】【淮西军变】",
        duration: EventDuration.CONTINUOUS,
        combat: false,
        effectText: "放置1个在场的宋国将领到预备兵区或者宋国内政等级降低1级。【莫须有】结算时，金国内政等级视为提升1级的状态。",
        pre: (G: SongJinnGame, _ctx: Ctx) => true,
        event: (G: SongJinnGame, ctx: Ctx) => {
            G.events.push(ActiveEvents.ZhangZhaoZhiZheng);
            G.pending.events.push(PendingEvents.ZhangZhaoZhiZheng);
            eventsOf(ctx).setStage('confirmRespond')
        }
    },
    [JinnBaseCardID.J18]: {
        id: JinnBaseCardID.J18,
        name: "建立大齐",
        op: 4,
        country: Country.JINN,
        era: IEra.M,
        remove: true,
        precondition: "【济南知府刘豫】发生后",
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.CONTINUOUS,
        combat: false,
        effectText: "在3个金国控制的路，放置齐控制标志，齐控制的城市视为完成了殖民。金国获得齐军征募许可，齐军在任何结算时都同时视为签军。若金国军事等级不小于5 ,签军获得远程属性。",
        pre: (G: SongJinnGame, _ctx: Ctx) => G.events.includes(ActiveEvents.JiNanZhiFuLiuYu),
        event: (G: SongJinnGame, ctx: Ctx) => eventsOf(ctx).setStage('jianLiDaQi')
    },
    [JinnBaseCardID.J19]: {
        id: JinnBaseCardID.J19,
        name: "兀朮登场",
        op: 3,
        country: Country.JINN,
        era: IEra.M,
        remove: true,
        precondition: null,
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "移除斡离不。在1个金国控制的区域放置兀术。",
        pre: (G: SongJinnGame, _ctx: Ctx) => true,
        event: (G: SongJinnGame, _ctx: Ctx) => {
            removeGeneral(G, SJPlayer.P2, JinnGeneral.WoLiBu);
            moveGeneralToReady(G, SJPlayer.P2, JinnGeneral.WuZhu);

        }
    },
    [JinnBaseCardID.J20]: {
        id: JinnBaseCardID.J20,
        name: "银术可登场",
        op: 3,
        country: Country.JINN,
        era: IEra.M,
        remove: true,
        precondition: null,
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "在1个金国控制的区域放置银术可。",
        pre: (G: SongJinnGame, _ctx: Ctx) => true,
        event: (G: SongJinnGame, _ctx: Ctx) => {
            moveGeneralToReady(G, SJPlayer.P2, JinnGeneral.YinShuKe);
        }
    },
    [JinnBaseCardID.J21]: {
        id: JinnBaseCardID.J21,
        name: "秦桧独相",
        op: 3,
        country: Country.JINN,
        era: IEra.M,
        remove: true,
        precondition: "【张赵之争】发生后",
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.CONTINUOUS,
        combat: false,
        effectText: "宋国每回合开始时腐败值加1。【莫须有】结算时，金国内政等级视为再提升1级的状态。",
        pre: (G: SongJinnGame, _ctx: Ctx) => G.events.includes(ActiveEvents.ZhangZhaoZhiZheng),
        event: (G: SongJinnGame, _ctx: Ctx) => G.events.push(ActiveEvents.QinHuiDuXiang)
    },
    [JinnBaseCardID.J22]: {
        id: JinnBaseCardID.J22,
        name: "重点进攻",
        op: 3,
        country: Country.JINN,
        era: IEra.M,
        remove: true,
        precondition: null,
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "移动1个金国军团到所在路内或相邻路内1座没有被围困的金国城市。",
        pre: (G: SongJinnGame, _ctx: Ctx) => true,
        event: (G: SongJinnGame, _ctx: Ctx) => G
    },
    [JinnBaseCardID.J23]: {
        id: JinnBaseCardID.J23,
        name: "三年之约",
        op: 3,
        country: Country.JINN,
        era: IEra.M,
        remove: true,
        precondition: "夏季或秋季",
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "在陕西六路，使用本卡牌的行动力对任意没有宋国将领的军团执行进军。移除娄室。",
        pre: (G: SongJinnGame, _ctx: Ctx) => [1, 4, 5, 8].includes(G.round),
        event: (G: SongJinnGame, _ctx: Ctx) => G
    },
    [JinnBaseCardID.J24]: {
        id: JinnBaseCardID.J24,
        name: "淮西军变",
        op: 3,
        country: Country.JINN,
        era: IEra.M,
        remove: true,
        precondition: "【张赵之争】发生后",
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "在准南两路，消灭2个部队。征募2个步兵和1个战船（不受内政等级限制〕。",
        pre: (G: SongJinnGame, _ctx: Ctx) => G.events.includes(ActiveEvents.ZhangZhaoZhiZheng),
        event: (G: SongJinnGame, _ctx: Ctx) => {
            doRecruit(G, [2, 0, 0, 1, 0, 0, 0], SJPlayer.P2);
        }
    },
    [JinnBaseCardID.J25]: {
        id: JinnBaseCardID.J25,
        name: "烽火扬州路",
        op: 2,
        country: Country.JINN,
        era: IEra.M,
        remove: true,
        precondition: "金国控制杨州地区",
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "与另1张牌一起打出，行动点数合并计算。",
        pre: (G: SongJinnGame, _ctx: Ctx) => G.jinn.cities.includes(CityID.JiangDu),
        event: (G: SongJinnGame, _ctx: Ctx) => G
    },
    [JinnBaseCardID.J26]: {
        id: JinnBaseCardID.J26,
        name: "搜山检海",
        op: 2,
        country: Country.JINN,
        era: IEra.M,
        remove: true,
        precondition: "宋国皇帝被围困",
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "宋国失去皇帝。",
        pre: (G: SongJinnGame, _ctx: Ctx) => true,
        event: (G: SongJinnGame, ctx: Ctx) => {
            checkSongLoseEmperor(G, ctx);
        }
    },
    [JinnBaseCardID.J27]: {
        id: JinnBaseCardID.J27,
        name: "孤注一掷",
        op: 3,
        country: Country.JINN,
        era: IEra.M,
        remove: true,
        precondition: "齐只控制1个路",
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "降低1级殖民能力，在所有齐控制的城市，各放置1个签军和1个拐子马。",
        pre: (G: SongJinnGame, _ctx: Ctx) => G.qi.length === 1,
        event: (G: SongJinnGame, _ctx: Ctx) => {
            colonyDown(G, 1);
            // G.qi.forEach(prov=>{
            //     doPlaceUnit(G, _ctx,[0,1,0,0,0,1,0], Country.JINN, )
            // })
        }
    },
    [JinnBaseCardID.J28]: {
        id: JinnBaseCardID.J28,
        name: "唃厮啰入侵",
        op: 2,
        country: Country.JINN,
        era: IEra.M,
        remove: false,
        precondition: null,
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "若吐蕃中立，在川峡四路，放置1个步兵；若吐蕃是金国的盟国，则效果翻倍。",
        pre: (G: SongJinnGame, _ctx: Ctx) => !G.song.nations.includes(NationID.TuBo),
        event: (G: SongJinnGame, _ctx: Ctx) => G
    },
    [JinnBaseCardID.J29]: {
        id: JinnBaseCardID.J29,
        name: "天眷新政",
        op: 2,
        country: Country.JINN,
        era: IEra.M,
        remove: true,
        precondition: "【金太宗驾崩】发生后",
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "弃掉数是最多等于内政等级的手牌，然后从金国牌库摸取相等数畺的牌。",
        pre: (G: SongJinnGame, _ctx: Ctx) => G.events.includes(ActiveEvents.JinTaiZongJiaBeng),
        event: (G: SongJinnGame, _ctx: Ctx) => G
    },
    [JinnBaseCardID.J30]: {
        id: JinnBaseCardID.J30,
        name: "不见来使",
        op: 3,
        country: Country.JINN,
        era: IEra.M,
        remove: true,
        precondition: null,
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.CONTINUOUS,
        combat: false,
        effectText: "禁止宋国对高丽执行外交。若高丽是金国的盟国，则在发展阶段额外提供1发展力。",
        pre: (G: SongJinnGame, _ctx: Ctx) => true,
        event: (G: SongJinnGame, _ctx: Ctx) => G.events.push(ActiveEvents.BuJianLaiShi)
    },
    [JinnBaseCardID.J31]: {
        id: JinnBaseCardID.J31,
        name: "曲端之死",
        op: 3,
        country: Country.JINN,
        era: IEra.M,
        remove: true,
        precondition: "金国控制河东路或陕西六路",
        ban: "【西军曲端】",
        block: "【西军曲端】",
        unlock: null,
        duration: EventDuration.CONTINUOUS,
        combat: false,
        effectText: "在陕西六路，消灭2个部队。",
        pre: (G: SongJinnGame, _ctx: Ctx) =>
            G.jinn.provinces.includes(ProvinceID.SHANXILIULU) ||
            G.jinn.provinces.includes(ProvinceID.HEDONGLU),
        event: (G: SongJinnGame, _ctx: Ctx) => {
            if (G.events.includes(ActiveEvents.XiJunQuDuan)) {
                G.events.splice(G.events.indexOf(ActiveEvents.XiJunQuDuan), 1)
            }
            G.events.push(ActiveEvents.QuDuanZhiSi);
        }
    },
    [JinnBaseCardID.J32]: {
        id: JinnBaseCardID.J32,
        name: "火攻",
        op: 2,
        country: Country.JINN,
        era: IEra.M,
        remove: false,
        precondition: "兀术在场",
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: true,
        effectText: "战斗牌：消灭1个参战的宋国战船。",
        pre: (_G: SongJinnGame, _ctx: Ctx) => false,
        event: (G: SongJinnGame, _ctx: Ctx) => G
    },
    [JinnBaseCardID.J33]: {
        id: JinnBaseCardID.J33,
        name: "江淮流宼",
        op: 2,
        country: Country.JINN,
        era: IEra.M,
        remove: false,
        precondition: null,
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "在1个宋国控制的路内，没有宋国军团的区域，放置1个签军和1个战船。",
        pre: (_G: SongJinnGame, _ctx: Ctx) => true,
        event: (G: SongJinnGame, _ctx: Ctx) => G
    },
    [JinnBaseCardID.J34]: {
        id: JinnBaseCardID.J34,
        name: "胡服乡兵",
        op: 2,
        country: Country.JINN,
        era: IEra.M,
        remove: false,
        precondition: "有签军参战",
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: true,
        effectText: "战斗牌：消灭1个参战的宋国步兵或弓兵。",
        pre: (_G: SongJinnGame, _ctx: Ctx) => false,
        event: (G: SongJinnGame, _ctx: Ctx) => G
    },
    [JinnBaseCardID.J35]: {
        id: JinnBaseCardID.J35,
        name: "李成",
        op: 2,
        country: Country.JINN,
        era: IEra.M,
        remove: true,
        precondition: null,
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "在1个有签军的军团内，放置2个步兵。",
        pre: (_G: SongJinnGame, _ctx: Ctx) => true,
        event: (G: SongJinnGame, _ctx: Ctx) => G
    },
    [JinnBaseCardID.J36]: {
        id: JinnBaseCardID.J36,
        name: "徐州冶铁",
        op: 2,
        country: Country.JINN,
        era: IEra.M,
        remove: true,
        precondition: "内政等级不低于5且控制京东两路",
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.CONTINUOUS,
        combat: false,
        effectText: "铁浮屠征募消耗变为1。",
        pre: (G: SongJinnGame, _ctx: Ctx) => G.jinn.civil >= 5 && G.jinn.provinces.includes(ProvinceID.JINGDONGLIANGLU),
        event: (G: SongJinnGame, _ctx: Ctx) => G.events.push(ActiveEvents.XuZhouYeTie)
    },
    [JinnBaseCardID.J37]: {
        id: JinnBaseCardID.J37,
        name: "孔彦舟",
        op: 2,
        country: Country.JINN,
        era: IEra.M,
        remove: true,
        precondition: null,
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "在1个有签军的军团内，放置1个战船。",
        pre: (_G: SongJinnGame, _ctx: Ctx) => true,
        event: (G: SongJinnGame, _ctx: Ctx) => G
    },
    [JinnBaseCardID.J38]: {
        id: JinnBaseCardID.J38,
        name: "杀马为粮",
        op: 2,
        country: Country.JINN,
        era: IEra.M,
        remove: false,
        precondition: null,
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "替换1个金国骑行部队为步兵，这个步兵所在的军团立即进军，不受补给限制。",
        pre: (_G: SongJinnGame, _ctx: Ctx) => true,
        event: (G: SongJinnGame, _ctx: Ctx) => G
    },
    [JinnBaseCardID.J39]: {
        id: JinnBaseCardID.J39,
        name: "徽宗病逝",
        op: 2,
        country: Country.JINN,
        era: IEra.M,
        remove: true,
        precondition: null,
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "若【靖康之变】已经发生，免费和议。若【靖康之变】没有发生，宋国随机弃掉1张手牌",
        pre: (_G: SongJinnGame, _ctx: Ctx) => true,
        event: (G: SongJinnGame, ctx: Ctx) => {
            if (G.events.includes(ActiveEvents.JingKangZhiBian)) {
                if (getPolicy(G) < 0) {
                    changePlayerStage(G, ctx, 'freeHeYi', SJPlayer.P1);
                }
            } else {
                randomDiscardForSong(G, ctx);
                G.pending.events.push(PendingEvents.BingShi);
                changePlayerStage(G, ctx, 'confirmRespond', SJPlayer.P1);
            }
        }
    },
    [JinnBaseCardID.J40]: {
        id: JinnBaseCardID.J40,
        name: "南人归南 北人归北",
        op: 2,
        country: Country.JINN,
        era: IEra.M,
        remove: false,
        precondition: null,
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "用此牌发展，提供发展力等于实时殖民能力的2倍",
        pre: (_G: SongJinnGame, _ctx: Ctx) => false,
        event: (G: SongJinnGame, _ctx: Ctx) => G
    },
    [JinnBaseCardID.J41]: {
        id: JinnBaseCardID.J41,
        name: "莫須有",
        op: 4,
        country: Country.JINN,
        era: IEra.L,
        remove: true,
        precondition: "金国内政等级不低于7",
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "降低2级政策倾向，消灭宋国总共4个部队。若此时政策倾向为和议，则移除岳飞。否则，放置岳飞到预备兵区。",
        pre: (G: SongJinnGame, _ctx: Ctx) => {
            let limit = 7;
            if (G.events.includes(ActiveEvents.QinHuiDuXiang)) {
                limit--;
            }
            if (G.events.includes(ActiveEvents.ZhangZhaoZhiZheng)) {
                limit--;
            }
            return G.jinn.civil >= limit
        },
        event: (G: SongJinnGame, _ctx: Ctx) => {
            policyDown(G, 2);
            if (getPolicy(G) < 0) {
                removeGeneral(G, SJPlayer.P1, SongGeneral.YueFei);
            } else {
                moveGeneralToReady(G, SJPlayer.P1, SongGeneral.YueFei);
            }
        }
    },
    [JinnBaseCardID.J42]: {
        id: JinnBaseCardID.J42,
        name: "奔睹登场",
        op: 3,
        country: Country.JINN,
        era: IEra.L,
        remove: true,
        precondition: null,
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "在1个金国控制的区域放置奔睹。",
        pre: (_G: SongJinnGame, _ctx: Ctx) => true,
        event: (G: SongJinnGame, _ctx: Ctx) => {
            moveGeneralToReady(G, SJPlayer.P2, JinnGeneral.BenZhu);
        }
    },
    [JinnBaseCardID.J43]: {
        id: JinnBaseCardID.J43,
        name: "天眷政变",
        op: 3,
        country: Country.JINN,
        era: IEra.L,
        remove: true,
        precondition: "金国军事等级不低于5",
        ban: null,
        block: "【完颜昌主和】",
        unlock: null,
        duration: EventDuration.CONTINUOUS,
        combat: false,
        effectText: "提升金国1级军事等级，本回合作战计划替换为【吴山立马】。",
        pre: (G: SongJinnGame, _ctx: Ctx) => G.jinn.military >= 5,
        event: (G: SongJinnGame, _ctx: Ctx) => {
            changeMilitary(G, SJPlayer.P2, 1);
            G.events.push(ActiveEvents.TianJuanZhengBian);
            G.jinn.plan.forEach(p => G.secret.planDeck.push(p));
            G.secret.planDeck.splice(G.secret.planDeck.indexOf(PlanID.J24), 1);
            G.jinn.plan = [PlanID.J24]
        }
    },
    [JinnBaseCardID.J44]: {
        id: JinnBaseCardID.J44,
        name: "十二道金牌",
        op: 3,
        country: Country.JINN,
        era: IEra.L,
        remove: true,
        precondition: "政策倾向为和议",
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "使用该卡牌的行动点数，对宋国军团执行进军，不能触发战斗，不能移动到缺乏补给的区域。",
        pre: (G: SongJinnGame, _ctx: Ctx) => getPolicy(G) < 0,
        event: (G: SongJinnGame, _ctx: Ctx) => G
    },
    [JinnBaseCardID.J45]: {
        id: JinnBaseCardID.J45,
        name: "败盟南下",
        op: 3,
        country: Country.JINN,
        era: IEra.L,
        remove: true,
        precondition: null,
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "降低1级政策倾向，使用这张牌的行动力执行征募和进军。",
        pre: (_G: SongJinnGame, _ctx: Ctx) => true,
        event: (G: SongJinnGame, _ctx: Ctx) => {
            policyDown(G, 1);
            G.op = 3;
        }
    },
    [JinnBaseCardID.J46]: {
        id: JinnBaseCardID.J46,
        name: "解除兵权",
        op: 2,
        country: Country.JINN,
        era: IEra.L,
        remove: true,
        precondition: "政策倾向为和议",
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.CONTINUOUS,
        combat: false,
        effectText: "若宋国皇帝在场，则将韩世忠移动到皇帝所在区域，韩世忠之后只能随宋国皇帝移动。否则，移除韩世忠。",
        pre: (G: SongJinnGame, _ctx: Ctx) => getPolicy(G) < 0,
        event: (G: SongJinnGame, _ctx: Ctx) => {
            const emperor = G.song.emperor;
            if (emperor !== null) {
                const reg = getCityById(emperor).region;
                if (getJinnTroopByPlace(G, reg) !== null) {
                    moveGeneralByPid(G, SJPlayer.P1, SongGeneral.HanShiZhong, emperor);
                } else {
                    moveGeneralByPid(G, SJPlayer.P1, SongGeneral.HanShiZhong, reg);
                }
            }
        }
    },
    [JinnBaseCardID.J47]: {
        id: JinnBaseCardID.J47,
        name: "臣构言",
        op: 2,
        country: Country.JINN,
        era: IEra.L,
        remove: true,
        precondition: null,
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "若政策倾向为和议，提升1级殖民能力。若政策倾向为主战或中立，降低1级政策倾向。",
        pre: (G: SongJinnGame, _ctx: Ctx) => getPolicy(G) < 0,
        event: (G: SongJinnGame, _ctx: Ctx) => {
            if (getPolicy(G) < 0) {
                colonyUp(G, 1);
            } else {
                policyDown(G, 1);
            }
        }
    },
    [JinnBaseCardID.J48]: {
        id: JinnBaseCardID.J48,
        name: "吴玠病逝",
        op: 2,
        country: Country.JINN,
        era: IEra.L,
        remove: true,
        precondition: null,
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "移除吴玠",
        pre: (_G: SongJinnGame, _ctx: Ctx) => true,
        event: (G: SongJinnGame, _ctx: Ctx) => removeGeneral(G, SJPlayer.P1, SongGeneral.WuJie)
    },
    [JinnBaseCardID.J49]: {
        id: JinnBaseCardID.J49,
        name: "钱眼将军张俊",
        op: 2,
        country: Country.JINN,
        era: IEra.L,
        remove: false,
        precondition: null,
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: false,
        effectText: "宋国腐败值加1。",
        pre: (_G: SongJinnGame, _ctx: Ctx) => true,
        event: (G: SongJinnGame, _ctx: Ctx) => G.song.corruption++
    },
    [JinnBaseCardID.J50]: {
        id: JinnBaseCardID.J50,
        name: "疑兵",
        op: 2,
        country: Country.JINN,
        era: IEra.L,
        remove: false,
        precondition: "奔睹在场，且金国守城",
        ban: null,
        block: null,
        unlock: null,
        duration: EventDuration.INSTANT,
        combat: true,
        effectText: "战斗牌：先于任何战斗卡结算，宋国军团立即撤退，全部战斗结算结束。",
        pre: (_G: SongJinnGame, _ctx: Ctx) => false,
        event: (G: SongJinnGame, _ctx: Ctx) => G
    },

};

// export const idToOptionalCard = {
//     [OptionalSongCardID.X08]:{

//     }
// }

// const cardIdSort = (a: SJEventCardID, b: SJEventCardID) => {
//     return sjCardById(a).op - sjCardById(b).op;
// }


export const handDeckCards = (G: SongJinnGame, _ctx: Ctx, pid: PlayerID): SJEventCardID[] => {

    const isSong = pid as SJPlayer === SJPlayer.P1;
    let totalDeck: SJEventCardID[] = isSong ? SongEarlyCardID : JinnEarlyCardID;
    if (G.turn > 2) {
        const mid = isSong ? [...SongMidCardID] : [...JinnMidCardID];
        totalDeck = [...totalDeck, ...mid];
    }
    if (G.turn > 6) {
        const late = isSong ? [...SongLateCardID] : [...JinnLateCardID];
        totalDeck = [...totalDeck, ...late];
    }
    const discard = isSong ? G.song.discard : G.jinn.discard;
    const remove = isSong ? G.song.remove : G.jinn.remove;
    return totalDeck.filter(c => !(discard.includes(c) || remove.includes(c)));
}
export const cardToSearch = (G: SongJinnGame, ctx: Ctx, pid: PlayerID): SJEventCardID[] => {

    const isSong = pid as SJPlayer === SJPlayer.P1;
    let totalDeck: SJEventCardID[] = isSong ? SongEarlyCardID : JinnEarlyCardID;
    if (G.turn > 2) {
        const mid = isSong ? [...SongMidCardID] : [...JinnMidCardID];
        totalDeck = [...totalDeck, ...mid];
    }
    if (G.turn > 6) {
        const late = isSong ? [...SongLateCardID] : [...JinnLateCardID];
        totalDeck = [...totalDeck, ...late];
    }
    const discard = isSong ? G.song.discard : G.jinn.discard;
    const remove = isSong ? G.song.remove : G.jinn.remove;
    const hand = isSong ? G.player[SJPlayer.P1].hand : G.player[SJPlayer.P2].hand;
    return totalDeck.filter(c => !(hand.includes(c) || discard.includes(c) || remove.includes(c)))
}
export const getCountryById = (pid: PlayerID) => {
    switch (pid as SJPlayer) {
        case SJPlayer.P1:
            return Country.SONG;
        case SJPlayer.P2:
            return Country.JINN;
    }
}
export const troopToString = (G: SongJinnGame, pid: PlayerID, t: Troop) => {
    return t.g + placeToStr(t.p) + unitsToString(t.u) + getPlaceGeneral(G, pid, t.p);
}
export const getGeneralNameByPid = (pid: PlayerID, general: General) => {
    if (pid === SJPlayer.P1) {
        return GeneralNames[0][general];
    } else {
        return GeneralNames[1][general];
    }
}
export const getGeneralNameByCountry = (country: Country, general: General) => {
    return country === Country.SONG ? GeneralNames[0][general] : GeneralNames[1][general];
}

export const getPlaceCountryGeneralNames = (G: SongJinnGame, country: Country, place: TroopPlace) => {
    const pid = ctr2pid(country);
    const readyGenerals = getPlaceGeneral(G, pid, place);
    if (pid === SJPlayer.P1) {
        return readyGenerals.map(g => GeneralNames[0][g]);
    } else {
        return readyGenerals.map(g => GeneralNames[1][g]);
    }
}

export const getReadyGeneralNames = (G: SongJinnGame, pid: PlayerID) => {
    const readyGenerals = getReadyGenerals(G, pid);
    if (pid === SJPlayer.P1) {
        return readyGenerals.map(g => GeneralNames[0][g]);
    } else {
        return readyGenerals.map(g => GeneralNames[1][g]);
    }
}
export const placeText = (p: TroopPlace): string => {
    // @ts-ignore
    return typeof p === "number" && !isNaN(p) ? getRegionText(p) : (isCityID(p) ? getCityText(p) : p.toString())
}
export const placeToStr = (p: TroopPlace): string => {
    return typeof p === "number" && !isNaN(p) ? getRegionById(p).name : p.toString();
}
export const sjPlayerName = (l: PlayerID): string => {
    return l === SJPlayer.P1 ? "宋" : "金";
}

export const moveGeneralToReady = (G: SongJinnGame, pid: PlayerID, general: General) => {
    const pub = pid2pub(G, pid);
    pub.generals[general] = GeneralStatus.READY;
    pub.generalPlace[general] = RegionID.R01;
}
export const moveGeneralByPid = (G: SongJinnGame, pid: PlayerID, general: General, dst: TroopPlace) => {
    const pub = pid2pub(G, pid);
    pub.generalPlace[general] = dst;
    pub.generals[general] = GeneralStatus.TROOP;
}

export const moveGeneralByCountry = (G: SongJinnGame, ctr: Country, general: General, dst: TroopPlace) => {
    const log = [`moveGeneralByCountry`];
    const pub = ctr2pub(G, ctr);
    log.push(`|${dst}|dst`);
    log.push(`|${placeToStr(dst)}`);
    log.push(`|${general}|general`);
    pub.generalPlace[general] = dst;
    log.push(`|${JSON.stringify(pub.generalPlace)}|pub.generalPlace`);
    logger.debug(`${G.matchID}|${log.join('')}`);
}
export const removeGeneral = (G: SongJinnGame, pid: PlayerID, general: General) => {
    const country = getCountryById(pid);
    switch (country) {
        case Country.SONG:
            G.song.generals[general] = GeneralStatus.REMOVED;
            G.song.generalPlace[general] = RegionID.R01;
            if (general === SongGeneral.YueFei) {
                if (G.events.includes(ActiveEvents.YueShuaiZhiLai)) {
                    G.events.splice(G.events.indexOf(ActiveEvents.YueShuaiZhiLai), 1);
                }
            }
            break;
        case Country.JINN:
            G.jinn.generals[general] = GeneralStatus.REMOVED;
            G.jinn.generalPlace[general] = RegionID.R01;
            break;
    }
}

export const doLoseCity = (G: SongJinnGame, ctx: Ctx, pid: PlayerID, cityID: CityID, opponent: boolean) => {
    const log = [`doLoseCity|p${pid}lose${cityID}`];
    const ctr = getCountryById(pid);
    const pub = pid2pub(G, pid);
    const oppo = oppoPub(G, pid);
    if (pub.cities.includes(cityID)) {
        log.push(`|${pub.cities.length}|pub.cities.length`);
        pub.cities.splice(pub.cities.indexOf(cityID), 1);
        log.push(`|${pub.cities.length}|pub.cities.length`);
        if (ctr === Country.SONG && G.song.emperor === cityID) {
            log.push(`|song|emperor`);
            checkSongLoseEmperor(G, ctx);
        }
        if (ctr === Country.JINN && G.jinn.emperor === cityID) {
            log.push(`|jinn|emperor`);
            G.jinn.emperor = null;
            log.push(`|songWin${VictoryReason.ZhiDaoHuangLong}`);
            eventsOf(ctx).endGame({
                winner: SJPlayer.P1,
                reason: VictoryReason.ZhiDaoHuangLong
            });
            return;
        }
        const city = getCityById(cityID);
        if (opponent) {
            if (ctr === Country.SONG && G.jinn.generalPlace[JinnGeneral.YinShuKe] === city.region) {
                log.push(`|yinShuKe|1Bu`);
                doPlaceUnit(G, ctx, [1, 0, 0, 0, 0, 0, 0], Country.JINN, city.region);
            }
            log.push(`|${opponent}|opponent`);
            oppo.cities.push(cityID);
            const oppoProvStatus = pid === SJPlayer.P1 ? ProvinceState.JINN : ProvinceState.SONG;
            const toOpponent = currentProvStatus(G, city.province) === oppoProvStatus;
            if (city.capital) {
                log.push(`|capital|loseProvince`);
                doLoseProvince(G, ctx, pid, city.province, toOpponent);
            } else {
                if (toOpponent) {
                    log.push(`|notCapital|controlAllCities`);
                    doControlProvince(G, ctx, oppoPid(pid), city.province);
                }
            }
        }
    } else {
        log.push(`|noSuchCity`);
    }
    logger.debug(`${G.matchID}|${log.join('')}`);
}

export const nationMoveJinn = (G: SongJinnGame, c: NationID) => {
    const log = [`nationMoveJinn|${c}`];
    log.push(`|${JSON.stringify(G.song.nations)}G.song.nations`);
    log.push(`|${JSON.stringify(G.jinn.nations)}G.jinn.nations`);
    if (G.song.nations.includes(c)) {
        log.push(`|rm`);
        G.song.nations.splice(G.song.nations.indexOf(c), 1);
    } else {
        if (!G.jinn.nations.includes(c)) {
            log.push(`|add`);
            G.jinn.nations.push(c)
        }
    }

    log.push(`|${JSON.stringify(G.song.nations)}G.song.nations`);
    log.push(`|${JSON.stringify(G.jinn.nations)}G.jinn.nations`);
    logger.debug(`${G.matchID}|${log.join('')}`);
}
export const nationMoveSong = (G: SongJinnGame, c: NationID) => {
    const log = [`nationMoveSong|${c}`];
    log.push(`|${JSON.stringify(G.song.nations)}G.song.nations`);
    log.push(`|${JSON.stringify(G.jinn.nations)}G.jinn.nations`);
    if (G.jinn.nations.includes(c)) {
        log.push(`|rm`);
        G.jinn.nations.splice(G.jinn.nations.indexOf(c), 1);
    } else {
        log.push(`|add`);
        if (!G.song.nations.includes(c)) {
            G.song.nations.push(c)
        }
    }
    log.push(`|${JSON.stringify(G.song.nations)}G.song.nations`);
    log.push(`|${JSON.stringify(G.jinn.nations)}G.jinn.nations`);
    logger.debug(`${G.matchID}|${log.join('')}`);
}
export const changeDiplomacyByLOD = (G: SongJinnGame) => {
    const log = [`changeDiplomacyByLOD`]
    const song = playerById(G, SJPlayer.P1);
    const jinn = playerById(G, SJPlayer.P2);
    if (song.lod.length === 0) {
        if (jinn.lod.length === 0) {
            log.push(`|noLOD`)
        } else {
            log.push('|onlyJinn|moveForJinn');
            jinn.lod.forEach(l => nationMoveJinn(G, l.nation))
        }
    } else {
        if (jinn.lod.length === 0) {
            log.push('|onlySong|moveForSong');
            song.lod.forEach(l => nationMoveSong(G, l.nation))
        } else {
            Nations.forEach(n => {
                log.push(`|${n}`);
                let songPoint = 0;
                let jinnPoint = 0;
                song.lod.forEach(l => {
                    if (l.nation === n) {
                        log.push(`|s|${l.card}`);
                        const op = sjCardById(l.card).op;
                        log.push(`|${op}op`);
                        songPoint += op;
                    }
                })
                jinn.lod.forEach(l => {
                    if (l.nation === n) {
                        log.push(`|j|${l.card}`);
                        const op = sjCardById(l.card).op;
                        log.push(`|${op}op`);
                        jinnPoint += op;
                    }
                })
                log.push(`|${songPoint}songPoint`);
                log.push(`|${jinnPoint}jinnPoint`);
                if (songPoint > jinnPoint) {
                    nationMoveSong(G, n);
                } else {
                    if (jinnPoint > songPoint) {
                        nationMoveJinn(G, n);
                    }
                }
            })
        }
    }
    G.song.troops.forEach(t => {
        if (isNationID((t.p))) {
            log.push(`|song|${t.p}|hasTroop|${unitsToString(t.u)}`);
            nationMoveJinn(G, t.p);
        }
    });
    G.jinn.troops.forEach(t => {
        if (isNationID((t.p))) {
            log.push(`|jinn|${t.p}|hasTroop|${unitsToString(t.u)}`);
            nationMoveSong(G, t.p);
        }
    });
    logger.debug(`${G.matchID}|${log.join('')}`);
}


export const removeReadyUnitByCountry = (G: SongJinnGame, units: number[], country: Country) => {
    const log = [`removeReadyUnitByCountry|${unitsToString(units)}`];
    const pub = ctr2pub(G, country);
    let actualUnits = [...units];
    if (country === Country.SONG) {
        actualUnits = actualUnits.slice(0, 6);
    }
    log.push(`|${pub.ready}pub.ready`);
    log.push(`|${pub.standby}standby`);
    for (let i = 0; i < actualUnits.length; i++) {
        if (actualUnits[i] > pub.ready[i]) {
            actualUnits[i] = pub.ready[i];
            pub.standby[i] += pub.ready[i];
            pub.ready[i] = 0;
        } else {
            pub.ready[i] -= actualUnits[i];
            pub.standby[i] += actualUnits[i];
        }
    }
    log.push(`|${pub.ready}pub.ready`);
    log.push(`|${pub.standby}standby`);
    logger.debug(`${G.matchID}|${log.join('')}`);
}
export const removeUnitByCountryPlace = (G: SongJinnGame, ctx: Ctx, units: number[], country: Country, place: TroopPlace) => {
    const log = [`removeUnitByCountryPlace|${place}|${placeToStr(place)}|${unitsToString(units)}`];
    const pub = ctr2pub(G, country);
    const filtered = pub.troops.filter(t => t.p === place);
    const pid = ctr2pid(country);
    log.push(`|${pid}|pid`);
    log.push(`|filtered${JSON.stringify(filtered)}`);
    if (filtered.length > 0) {
        log.push(`|hasTroop`);
        const idx = pub.troops.indexOf(filtered[0]);
        log.push(`|${idx}idx`);
        if (filtered.length > 1) {
            log.push(`|moreThanOne`);
            removeUnitByIdx(G, ctx, units, pid, idx);
        } else {
            log.push(`|onlyOne`);
            removeUnitByIdx(G, ctx, units, pid, idx);
        }
    } else {
        log.push(`|noTroop`);
        logger.debug(`${G.matchID}|${log.join('')}`);
        return null;
    }
    logger.debug(`${G.matchID}|${log.join('')}`);
}

export const autoLoseCity = (G: SongJinnGame, ctx: Ctx, c?: CityID) => {
    const log = [`autoLostCity`];
    log.push(`|${c}|c`);
    const ci = G.combat;
    const pid = ci.type === CombatType.SIEGE || ci.type === CombatType.FIELD ? ciDefPid(G) : ciAtkPid(G);
    if (c !== undefined) {
        log.push(`|doLose`);
        doLoseCity(G, ctx, pid, c, true);
    } else {
        if (ci.city !== null) {
            log.push(`|${ci.city}|ci.city`);
            doLoseCity(G, ctx, pid, ci.city, true);
        } else {
            if (ci.region !== null) {
                log.push(`|${ci.region}|ci.region`);
                const region = getRegionById(ci.region);
                log.push(`|${region.city}|region.city`);
                if (region.city !== null) {
                    log.push(`|doLose`);
                    doLoseCity(G, ctx, pid, region.city, true);
                }
            }
        }
    }
    logger.debug(`${G.matchID}|${log.join('')}`);
}

export const marchDstStatus = (G: SongJinnGame, ctr: Country, dst: TroopPlace) => {
    const log = [`marchDstStatus`];
    let result: MarchDstStatus = MarchDstStatus.INVALID;
    const pub = ctr2pub(G, ctr);
    log.push(`|${ctr}|ctr`);
    const opt = getOpponentPlaceTroopByCtr(G, ctr, dst);
    if (opt !== null) {
        log.push(`|${getSimpleTroopText(G, opt)}|opt`);
    }
    const st = getTroopByCountryPlace(G, ctr, dst);
    if (st !== null) {
        log.push(`|${getSimpleTroopText(G, st)}|st`);
    }
    if (isRegionID(dst)) {
        const cid = getRegionById(dst).city;
        log.push(`|cid|${JSON.stringify(cid)}`);
        if (cid === null) {
            log.push('|no city');
            if (opt !== null) {
                if (st !== null) {
                    result = MarchDstStatus.HUI_ZHAN;
                } else {
                    if (troopEndurance(G, opt) === 0) {
                        result = MarchDstStatus.XIAO_MIE;
                    } else {
                        result = MarchDstStatus.YE_ZHAN;
                    }
                }
            } else {
                if (st !== null) {
                    result = MarchDstStatus.HE_BING;
                } else {
                    result = MarchDstStatus.YI_DONG;
                }
            }
        } else {
            if (opt !== null) {
                if (st !== null) {
                    result = MarchDstStatus.SIEGE_ATTACK;
                } else {
                    if (troopEndurance(G, opt) === 0) {
                        result = MarchDstStatus.XIAO_MIE;
                    } else {
                        result = MarchDstStatus.FIELD_OR_NOT;
                    }
                }
            } else {
                if (st !== null) {
                    result = MarchDstStatus.HE_BING;
                } else {
                    result = MarchDstStatus.YI_DONG;
                }
            }
        }
    } else {
        if (isMountainPassID(dst)) {
            if (opt !== null) {
                if (st !== null) {
                    log.push(`|only|one|troop|on|pass|error`);
                    result = MarchDstStatus.INVALID;
                } else {
                    result = MarchDstStatus.SIEGE;
                }
            } else {
                if (st !== null) {
                    result = MarchDstStatus.HE_BING;
                } else {
                    result = MarchDstStatus.YI_DONG;
                }
            }
        } else {
            if (isNationID(dst)) {
                if (pub.nations.includes(dst)) {
                    result = MarchDstStatus.JIE_DAO;
                } else {
                    result = MarchDstStatus.INVALID
                }
            }
        }

    }
    log.push(`|${JSON.stringify(result)}|result`);
    logger.warn(`${G.matchID}|${log.join('')}`);
    return result;
}

export const removeNoTroopGeneralByCtr = (G: SongJinnGame, ctx: Ctx, p: TroopPlace, ctr: Country) => {
    const log = [`removeNoTroopGeneralByCtr`];
    const pid = ctr2pid(ctr);
    const pub = ctr2pub(G, ctr);
    const gen = getPlaceGeneral(G, pid, p);
    log.push(`|${JSON.stringify(gen.map(g => getGeneralNameByCountry(ctr, g)))}|generals`);
    if (ctr === Country.JINN && gen.includes(JinnGeneral.WuZhu)) {
        log.push(`|wuZhuReady`);
        moveGeneralToReady(G, pid, JinnGeneral.WuZhu);
        if (gen.includes(JinnGeneral.WuZhu)) {
            log.push(`|${JSON.stringify(gen)}gen`);
            gen.splice(gen.indexOf(JinnGeneral.WuZhu), 1);
            log.push(`|${JSON.stringify(gen)}gen`);
        }
    }
    if (gen.length > 0) {
        if (pub.develop.length > 0) {
            G.pending.generals = [...gen];
            // changePlayerStage(G, ctx, 'rescueGeneral', pid);
        } else {
            gen.forEach(g => {
                if (ctr === Country.JINN && g === JinnGeneral.WuZhu) {
                    log.push(`|wuZhu|ready`);
                    moveGeneralToReady(G, pid, g);
                } else {
                    log.push(`|rm${getGeneralNameByCountry(ctr, g)}`);
                    removeGeneral(G, pid, g);
                }
            });

        }
    }
    logger.debug(`${G.matchID}|${log.join('')}`);
}

export const removeZeroTroop = (G: SongJinnGame, ctx: Ctx, t: Troop) => {
    const log = [`removeZeroTroop`];
    const ci = G.combat;
    log.push(`|${JSON.stringify(t)}t`);
    log.push(`|${getSimpleTroopText(G, t)}t`);
    log.push(`|${ci.type}|ci.type`);
    removeUnitByCountryPlace(G, ctx, t.u, t.g, t.p);
    removeNoTroopGeneralByCtr(G, ctx, t.p, t.g);
    const place = t.p;
    log.push(`|${place}|place`);
    const cid = isRegionID(place) ? getRegionById(place).city : null;
    log.push(`|${cid}|cid`);
    if (ci.ongoing) {
        log.push(`|ongoing`);
        switch (ci.type) {
            case CombatType.RESCUE:
                // 规则 10.3.4：解围战斗里进攻方是解围军，防守方是围城军。
                if (ci.atk === t.g) {
                    // 解围军被消灭：围城军还在区域里，城市继续被围困，守军留在城内
                    log.push(`|rescuer|gone|siege|continues`);
                } else {
                    // 围城军被消灭：围困解除，守军恢复为「既在城内也在野外区域」，
                    // 与解围军剩下的部队并队由 endCombat 统一结算。城市仍属被围方。
                    log.push(`|sieger|gone|siege|lifted`);
                }
                break;
            case CombatType.SIEGE:
                if (ci.atk === t.g) {
                    log.push(`|atk|gone`);
                    if (cid !== null) {
                        log.push(`|weiKunGone`);
                        setTroopPlaceByCtr(G, ciDefCtr(G), cid, place);
                    }
                } else {
                    log.push(`|def|gone|autoLoseCity`);
                    if (t.c !== null) {
                        log.push(`|${t.c}|t.c`);
                        setTroopCityByCtr(G, ciAtkCtr(G), t.p, t.c);
                        autoLoseCity(G, ctx, t.c);
                    } else {
                        if (cid !== null) {
                            log.push(`|${cid}|cid`);
                            setTroopCityByCtr(G, ciAtkCtr(G), t.p, cid);
                            autoLoseCity(G, ctx, cid);
                        }
                    }
                }
                break;
            case CombatType.FIELD:
                if (cid !== null) {
                    log.push(`|hasCity|lose${cid}   `);
                    setTroopCityByCtr(G, ciAtkCtr(G), t.p, cid);
                    autoLoseCity(G, ctx, cid);
                } else {
                    log.push(`|noCity`);
                }
                break;
            case CombatType.BREAKOUT:
                // 规则 10.3.3：进攻方是从城里突围的守军，防守方是围城军。
                if (ci.atk === t.g) {
                    // 突围军全部被消灭：城内已无守军，城市落入围城军手中
                    log.push(`|atk|gone|autoLoseCity`);
                    if (t.c !== null) {
                        autoLoseCity(G, ctx, t.c);
                    } else {
                        autoLoseCity(G, ctx, cid === null ? undefined : cid);
                    }
                } else {
                    // 围城军被消灭：围困解除，守军恢复为「既在城内也在野外区域」，
                    // 与突围军剩下的部队并队由 endCombat 统一结算
                    log.push(`|sieger|gone|siege|lifted`);
                }
                break;
        }
        log.push(`|endCombat`);
        endCombat(G, ctx);
    } else {
        log.push(`|not|ongoing`);
    }
    logger.debug(`${G.matchID}|${log.join('')}`);
}

export const removeUnitByIdx = (G: SongJinnGame, ctx: Ctx, units: number[], pid: PlayerID, idx: number) => {
    const log = [`removeUnitByIdx|${units}|${pid}|${idx}|${unitsToString(units)}`]
    const pub = pid2pub(G, pid);
    log.push(`|${pid}|pid`);
    const t = pub.troops[idx];
    log.push(`|troop|${JSON.stringify(t)}`);
    if (t === undefined) {
        return null;
    }
    let actualUnits = [...units];
    log.push(`|before|standby${pub.standby}|units${t.u}`);
    if (t.g === Country.SONG) {
        if (units.length > 6) {
            actualUnits = actualUnits.slice(0, 6);
            log.push(`|${actualUnits}actualUnits`);
        }
    }
    for (let i = 0; i < actualUnits.length; i++) {
        if (units[i] > t.u[i]) {
            log.push(`|insufficient`);
            pub.standby[i] += t.u[i];
            t.u[i] = 0;
        } else {
            pub.standby[i] += units[i]
            t.u[i] -= units[i]
        }
    }
    if (t.g === Country.SONG) {
        if (t.u.length > 6) {
            const r = t.u.pop();
            log.push(`|${JSON.stringify(r)}|popped`);
        }
        if (pub.ready.length > 6) {
            const r = pub.ready.pop();
            log.push(`|${JSON.stringify(r)}|popped`);
        }
        if (pub.standby.length > 6) {
            const r = pub.standby.pop();
            log.push(`|${JSON.stringify(r)}|popped`);
        }
    }
    log.push(`|after|standby${pub.standby}|units${t.u}`);
    if (troopEmpty(t)) {
        const c: CityID = t.p as CityID;
        if (troopIsWeiKun(G, t)) {
            log.push(`|autoLose${c}`);
            if (isCityID(c)) {
                autoLoseCity(G, ctx, c);
                const reg = getCityById(c).region
                setTroopCityByCtr(G, oppoCtr(t.g), reg, c);
            } else {
                log.push(`|invalid`);
            }
        }
        if (t.g === Country.JINN) {
            const city = getCityById(c);
            log.push(`|jinn`);
            if (city === undefined) {

            } else {
                if (city.colonizeLevel > G.colony) {
                    log.push(`|not|colonized`);
                    doLoseCity(G, ctx, SJPlayer.P2, c, G.song.provinces.includes(city.province));
                } else {
                    log.push(`|colonized`);
                }
            }
        }
        pub.troops.splice(pub.troops.indexOf(t), 1);
    }
    logger.debug(`${G.matchID}|${log.join('')}`);
}

export const canRecruit = (G: SongJinnGame, units: number[], pid: PlayerID): number => {
    const log = [`canRecruitCost${unitsToString(units)}${pid2ctr(pid)}`];
    let cost = 0;
    let unitCost = [1, 1, 0, 2, 0, 0]
    if (pid === SJPlayer.P1) {

    } else {
        unitCost = [1, 2, 2, 0, 0, 1, 1]
    }

    for (let i = 0; i < units.length; i++) {
        cost += units[i] * unitCost[i];
    }
    logger.debug(`${G.matchID}|${log.join('')}`);
    return cost;
}

export const getRecruitCost = (G: SongJinnGame, units: number[], pid: PlayerID): number => {
    const log = [`getRecruitCost${unitsToString(units)}${pid2ctr(pid)}`];
    let cost = 0;
    let unitCost = [1, 1, 0, 2, 0, 0]
    if (pid === SJPlayer.P1) {

    } else {
        unitCost = [1, 2, 2, 0, 0, 1, 1]
    }

    for (let i = 0; i < units.length; i++) {
        cost += units[i] * unitCost[i];
    }
    logger.debug(`${G.matchID}|${log.join('')}`);
    return cost;
}

export const checkRecruitCivil = (G: SongJinnGame, units: number[], pid: PlayerID) => {
    const log = [`checkRecruitCivil${unitsToString(units)}|p${pid}`];
    const pub = pid2pub(G, pid);
    const readySum = pub.ready.reduce(accumulator);
    log.push(`|${readySum}|readySum`);
    const recruitSum = units.reduce(accumulator);
    log.push(`|${recruitSum}|recruitSum`);
    const res = readySum + recruitSum <= pub.civil;
    log.push(`|${res}|res`);
    logger.debug(`${G.matchID}|${log.join('')}`);
    return res;
}

export const doRecruit = (G: SongJinnGame, units: number[], pid: PlayerID) => {
    const log = [`doRecruit${unitsToString(units)}|p${pid}`];
    const actualUnits = [...units];
    const pub = pid2pub(G, pid);

    log.push(`|${pub.ready}pub.ready`);
    log.push(`|${pub.standby}pub.standby`);
    for (let i = 0; i < units.length; i++) {
        if (pub.standby[i] >= units[i]) {
            actualUnits[i] = units[i]
            pub.standby[i] -= units[i];
        } else {
            actualUnits[i] = pub.standby[i];
            pub.standby[i] = 0;
        }
        pub.ready[i] += actualUnits[i];
    }
    log.push(`|${actualUnits}actualUnits`);
    log.push(`|${pub.ready}pub.ready`);
    log.push(`|${pub.standby}pub.standby`);
    const ctr = pid2ctr(pid);

    const unitsCost: number[] = getCtrRecruitCost(G, ctr);
    log.push(`|${unitsCost}unitsCost`);
    let cost = 0;
    for (let i = 0; i < units.length; i++) {
        cost += unitsCost[i] * actualUnits[i];
    }
    log.push(`|${G.op}G.op`);
    G.op -= cost;
    log.push(`|${G.op}G.op`);
    logger.debug(`${G.matchID}|${log.join('')}`);
}


/**
 * 某个兵种现在是否有征募许可（规则 7.4 / 7.7 注意）。
 * 没有许可的兵种既不能征募也不能贴军：签军（5）走基础许可
 * INITIAL_RECRUIT_PERMISSION[1][5]，齐军（6）只有在【建立大齐】之后才能征募。
 * 【废黜伪齐】结算后若齐控制的城市不多于 4 座，金国失去齐军许可（8.1.11），
 * 这份撤销状态记在 ActiveEvents.QiAbolished 上。
 */
export const canRecruitUnitType = (G: SongJinnGame, ctr: Country, idx: number): boolean => {
    if (ctr === Country.JINN && idx === 6) {
        return G.events.includes(ActiveEvents.JianLiDaQi)
            && !G.events.includes(ActiveEvents.QiAbolished);
    }
    const base = ctr === Country.SONG ? INITIAL_RECRUIT_PERMISSION[0] : INITIAL_RECRUIT_PERMISSION[1];
    return base[idx] === true;
}

/**
 * 齐控制的城市（2.1 控制提供国力的路）：齐控制标志所在的路里，金国控制的城市。
 * 该路处于战争状态（双方都没有拿下全部城市）时，标志物留在地图上但不再视为齐国
 * 控制，因此这类城市不计入。
 */
export const getQiCities = (G: SongJinnGame): CityID[] => {
    const cities: CityID[] = [];
    G.qi.forEach(prov => {
        if (currentProvStatus(G, prov) !== ProvinceState.JINN) {
            return;
        }
        const province = getProvinceById(prov);
        [...province.capital, ...province.other].forEach(cid => {
            if (G.jinn.cities.includes(cid)) {
                cities.push(cid);
            }
        });
    });
    return cities;
}

/** 【废黜伪齐】结算：齐控制城市不多于 4 座时，金国失去齐军征募许可。 */
export const settleQiRecruitPermission = (G: SongJinnGame): void => {
    const log = [`settleQiRecruitPermission`];
    const qiCities = getQiCities(G);
    log.push(`|${qiCities.length}qiCities`);
    if (qiCities.length <= 4 && !G.events.includes(ActiveEvents.QiAbolished)) {
        log.push(`|abolished`);
        G.events.push(ActiveEvents.QiAbolished);
    }
    logger.debug(`${G.matchID}|${log.join('')}`);
}

/**
 * 结算一个路的控制权（规则 2.1）：城市全归一方就由该方控制，否则进入战争状态、
 * 双方都失去该路。checkProvince / 废黜伪齐 共用。
 */
export const settleProvinceControl = (G: SongJinnGame, ctx: Ctx, prov: ProvinceID): void => {
    switch (currentProvStatus(G, prov)) {
        case ProvinceState.JINN:
            doControlProvince(G, ctx, SJPlayer.P2, prov);
            break;
        case ProvinceState.SONG:
            doControlProvince(G, ctx, SJPlayer.P1, prov);
            break;
        case ProvinceState.NEUTRAL:
            if (G.song.provinces.includes(prov)) {
                doLoseProvince(G, ctx, SJPlayer.P1, prov, false);
            }
            if (G.jinn.provinces.includes(prov)) {
                doLoseProvince(G, ctx, SJPlayer.P2, prov, false);
            }
            break;
    }
}

export const getCtrRecruitCost = (G: SongJinnGame, ctr: Country) => {
    let cost: number[];
    if (ctr === Country.SONG) {
        cost = [...INITIAL_RECRUIT_COST[0]];
        if (G.events.includes(ActiveEvents.ShenBiGong)) {
            cost[1] = 2;
        }
    } else {
        cost = [...INITIAL_RECRUIT_COST[1]];
        if (G.events.includes(ActiveEvents.XuZhouYeTie)) {
            cost[2] = 1;
        }
    }
    return cost;
}

export const mergeTroopTo = (G: SongJinnGame, src: number, dst: number, pid: PlayerID) => {
    const log = [`mergeTroop|${src}to${dst}`];
    const pub = pid2pub(G, pid);
    let a = pub.troops[src];
    log.push(`|${JSON.stringify(a)}`);
    let b = pub.troops[dst];
    log.push(`|${JSON.stringify(b)}`);
    if (a === undefined || b === undefined) {
        log.push(`cannot merge`);
    } else {
        for (let i = 0; i < b.u.length; i++) {
            b.u[i] += a.u[i];
        }
        pub.troops.splice(pub.troops.indexOf(a), 1);
        log.push(`|after|${JSON.stringify(b)}`);
    }
    logger.debug(`${G.matchID}|${log.join('')}`);
}

export const addTroop = (G: SongJinnGame, dst: RegionID, units: number[], country: Country) => {
    const actualUnits = [...units];
    switch (country) {
        case Country.SONG:
            const st = getSongTroopByPlace(G, dst);
            for (let i = 0; i < units.length; i++) {
                if (G.song.standby[i] > units[i]) {
                    actualUnits[i] = units[i]
                    G.song.standby[i] -= units[i];
                } else {
                    actualUnits[i] = G.song.standby[i];
                    G.song.standby[i] = 0;
                }
            }
            if (st === null) {
                G.song.troops.push({
                    p: dst,
                    c: getRegionById(dst).city,
                    g: Country.SONG,
                    u: actualUnits,
                })
            } else {
                for (let i = 0; i < units.length; i++) {
                    st.u[i] += actualUnits[i];
                }
            }
            break;
        case Country.JINN:
            const jt = getJinnTroopByRegion(G, dst);
            for (let i = 0; i < units.length; i++) {
                if (G.jinn.standby[i] > units[i]) {
                    actualUnits[i] = units[i]
                    G.jinn.standby[i] -= units[i];
                } else {
                    actualUnits[i] = G.jinn.standby[i];
                    G.jinn.standby[i] = 0;
                }
            }
            if (jt === null) {
                G.jinn.troops.push({
                    p: dst,
                    c: getRegionById(dst).city,
                    g: Country.JINN,
                    u: actualUnits,
                })
            } else {
                for (let i = 0; i < units.length; i++) {
                    jt.u[i] += actualUnits[i];
                }
            }
            break;
        default:
            return null;
    }
}


export const endDraw = (G: SongJinnGame, ctx: Ctx) => {
    const log = [`endDraw`];
    if (G.song.civil === G.jinn.civil) {
        G.order = [SJPlayer.P1, SJPlayer.P2];
        G.first = SJPlayer.P1;
        log.push(`|civil|same|order:${G.order.toString()}`);
        eventsOf(ctx).setPhase('choosePlan');
    } else {
        G.order = [getLeadingPlayer(G)]
        log.push(`${G.order.toString()}`);
        eventsOf(ctx).setPhase('chooseFirst');
    }
    logger.debug(`${G.matchID}|${log.join('')}`);
}

export const colonyUp = (G: SongJinnGame, a: number) => {
    if (G.colony + a > 4) {
        G.colony = 4;
    } else {
        G.colony += a;
    }
}
export const policyUp = (G: SongJinnGame, a: number) => {
    if (G.policy + a > 3) {
        G.policy = 3;
    } else {
        G.policy += a;
    }
}
export const colonyDown = (G: SongJinnGame, a: number) => {
    const log = [`colonyDown`];
    log.push(`|${G.colony}|G.colony`);
    if (G.colony - a < 0) {
        log.push(`|negative`);
        G.colony = 0;
    } else {
        log.push(`|normal`);
        G.colony -= a;
    }
    log.push(`|${G.colony}|G.colony`);
    logger.debug(`${G.matchID}|${log.join('')}`);
}
export const policyDown = (G: SongJinnGame, a: number) => {
    const log = [`policyDown${a}`]
    if (G.policy - a < -3) {
        G.policy = -3;
    } else {
        G.policy -= a;
    }
    log.push(`|${G.policy}|G.policy`);
    log.push(`|${getPolicy(G)}|getPolicy(G)`);
    logger.debug(`${G.matchID}|${log.join('')}`);
}
export const heYiChange = (G: SongJinnGame, ctx: Ctx, c: CityID) => {
    const log = [`heYiChange`];
    const songTroop: Troop | null = getSongTroopByCity(G, c);
    if (songTroop !== null) {
        for (let i = 0; i < songTroop.u.length; i++) {
            G.song.ready[i] += songTroop.u[i];
        }
        if (G.song.troops.includes(songTroop)) {
            log.push(`|removed`);
            G.song.troops.splice(G.song.troops.indexOf(songTroop), 1);
        } else {
            log.push(`|no|troop`);
        }
    }
    const city = getCityById(c);
    log.push(`|policy|from${G.policy}`);
    policyUp(G, city.colonizeLevel);
    log.push(`|to|${G.policy}`);
    let control = true;
    const availableQianJun = G.jinn.standby[5];
    if (availableQianJun === 0) {
        if (G.events.includes(ActiveEvents.JianLiDaQi)) {
            log.push(`|useQi`);
            if (G.jinn.standby[6] > 1) {
                log.push(`|only|one`);
                G.jinn.troops.push({
                    p: city.region,
                    c: c,
                    u: [0, 0, 0, 0, 0, 0, 2],
                    g: Country.JINN
                });
            } else {
                if (G.jinn.standby[6] > 0) {
                    log.push(`|2Qi`);
                    G.jinn.troops.push({
                        p: city.region,
                        c: c,
                        u: [0, 0, 0, 0, 0, 0, 1],
                        g: Country.JINN
                    });
                } else {
                    control = false;
                    log.push(`|noQi`);
                }
            }
        } else {
            log.push(`|noDaQiYet`);
            control = false;
        }
    } else {
        log.push(`|useQian`);
        if (availableQianJun === 1) {
            G.jinn.troops.push({
                p: city.region,
                c: c,
                u: [0, 0, 0, 0, 0, 1, 0],
                g: Country.JINN
            });
        } else {
            G.jinn.troops.push({
                p: city.region,
                c: c,
                u: [0, 0, 0, 0, 0, 2, 0],
                g: Country.JINN
            });
        }
    }
    if (control) {
        doLoseCity(G, ctx, SJPlayer.P1, c, control);
    }
    logger.debug(`${G.matchID}|${log.join('')}`);
}

interface ITakeDamageArgs {
    c: Country,
    src: TroopPlace,
    standby: number[],
    ready: number[]
}

export const getSeasonText = (r: number) => {
    if (r === 1 || r === 5) return '秋季';
    if (r === 2 || r === 6) return '冬季';
    if (r === 3 || r === 7) return '春季';
    if (r === 4 || r === 8) return '夏季';
}

const takeDamageText = (arg: ITakeDamageArgs) => {
    let text = `${placeToStr(arg.src)}${arg.c}`;
    const standby = arg.standby.filter(u => u > 0).length > 0;
    if (standby) {
        text += `死${unitsToString(arg.standby)}`;
    }
    const ready = arg.ready.filter(u => u > 0).length > 0;
    if (ready) {
        text += `溃${unitsToString(arg.ready)}`;
    }
    if ((!standby) && (!ready)) {
        text += '未受创';
    }
    return text;
}

export const rollDiceByPid = (G: SongJinnGame, ctx: Ctx, pid: PlayerID, count: number) => {
    const log = [`rollDiceByPid|${pid}|${count}`];
    const country = getCountryById(pid);
    const dices = randomOf(ctx)?.D6(count);
    log.push(`|${dices}`);
    if (dices === undefined) {
        logger.debug(`${G.matchID}|${log.join('')}`);
        return;
    }
    if (country === Country.SONG) {
        G.song.dices.push(dices);
        G.combat.jinn.damageLeft = countDice(G, Country.SONG);
    } else {
        G.jinn.dices.push(dices);
        G.combat.song.damageLeft = countDice(G, Country.JINN);
    }
    logger.debug(`${G.matchID}|${log.join('')}`);
}


export const getRegionText = (r: RegionID) => {
    const region = getRegionById(r);
    const province = getProvinceById(region.province);
    const city = region.city;
    return `${region.name}${city === null ? "" :
        (province.capital.includes(city) ? "|*" + city : "|" + city)}|${region.terrain}`;
}

export const getCityText = (cid: CityID) => {
    const city = getCityById(cid);
    const region = getRegionById(city.region);
    return `${city.capital ? "*" : ""}${city.name}${city.colonizeLevel} |${region.name} |${city.province}`;
}

export const getUnitNamesByCtr = (ctr: Country) => {
    return ctr === Country.SONG ? UNIT_SHORTHAND[0] : UNIT_SHORTHAND[1];
}


export const getMoveText = (l: LogEntry): string => {
    const payload = l.action.payload;
    const pid = payload.playerID;
    switch (l.action.type) {
        case "MAKE_MOVE":
            try {
                const name = payload.type;
                const args = payload.args !== undefined ? payload.args : "";
                if (args === null || args.length === 0) {
                    return `p${pid}.moves.${name}()`
                } else {
                    return `p${pid}.moves.${name}(${args.map((a: any) => JSON.stringify(a)).join(',')})`
                }
            } catch (e: any) {
                return `${JSON.stringify(l)}|${e.toString()}|${JSON.stringify(e.stackTrace)}`;
            }
        case "GAME_EVENT":
            return ''
        case "UNDO":
            return `p${pid}.undo()`
        case "REDO":
            return `p${pid}.redo()`;
    }
}

export const canSendLetter = (G: SongJinnGame, ctr: Country, n: NationID) => {
    let res = false;
    const log = [`canSendLetter|${ctr}|${n}`];
    if (G.removedNation.includes(n)) {
        log.push(`|removed`);
    } else {
        const adjReg = getNationAdj(n);
        if (n === NationID.XiLiao) {
            adjReg.push(RegionID.R02DaTonFu)
        }
        adjReg.forEach(r => {
            const t = getTroopByCountryPlace(G, ctr, r);
            if (t !== null) {
                log.push(`|${getSimpleTroopText(G, t)}|t`);
                res = true;
            }
            if (isRegionID(r)) {
                const city = getRegionById(r).city;
                if (city !== null) {
                    if (checkCtrCity(G, ctr, city)) {
                        log.push(`|${JSON.stringify(city)}|city`);
                        res = true;
                    }
                }
            }
        });
        if (ctr === Country.SONG && n === NationID.GaoLi) {
            if (
                G.events.includes(ActiveEvents.BuJianLaiShi)
            ) {
                log.push(`|BuJianLaiShi`);
                res = false;
            } else {
                if (
                    G.events.includes(ActiveEvents.XiangHaiShangFaZhan)
                ) {
                    // 宋国控制吴县（平江府）或平江府（R73）上有宋国军团
                    if (
                        checkCtrCity(G, Country.SONG, CityID.WuXian)
                        || getTroopByCountryPlace(G, ctr, RegionID.R73) !== null
                    ) {
                        log.push(`|PingJiangFu`);
                        res = true;
                    }
                }
            }
        }
    }
    logger.debug(`${G.matchID}|${log.join('')}`);
    return res;
}

export interface Plan {
    id: PlanID;
    name: string;
    vp: number;
    desc: string;
    level: number;
    provinces: ProvinceID[],
    effect: (G: SongJinnGame, ctx: Ctx, pid: PlayerID) => void,
}

export const getPlanById: (pid: PlanID) => Plan = (pid: PlanID) => {
    return idToPlan[pid];
}

const idToPlan = {
    [PlanID.J01]: {
        "id": PlanID.J01,
        "name": "早期京畿路",
        "desc": "核心/目标：开封   其他城市：无   首次完成/奖励选取奖励：下一个摸牌阶段，通过检索获得1张手牌，然后弃掉1张手牌",
        "level": 2,
        "provinces": [ProvinceID.JINGJILU],
        "vp": 1,
        effect: (G: SongJinnGame, _ctx: Ctx, pid: PlayerID) => {
            const pub = pid2pub(G, pid);
            pub.effect.push(PlayerPendingEffect.SearchCard);
            console.log(JSON.stringify(pub.effect));
        }
    },
    [PlanID.J02]: {
        "id": PlanID.J02,
        "name": "早期陕西六路",
        "desc": "核心/目标：长安   其他城市：天兴 肤施   首次完成/奖励选取奖励：提高【军事等级】1级",
        "level": 2,
        "provinces": [ProvinceID.SHANXILIULU],
        "vp": 1,
        effect: (G: SongJinnGame, _ctx: Ctx, pid: PlayerID) => {
            changeMilitary(G, pid, 1);
        }
    },
    [PlanID.J03]: {
        "id": PlanID.J03,
        "name": "早期京西两路",
        "desc": "核心/目标：襄阳   其他城市：洛阳宛丘   首次完成/奖励选取奖励：提高【政策】/【殖民】1级",
        "level": 2,
        "provinces": [ProvinceID.JINGXILIANGLU],
        "vp": 1,
        effect: (G: SongJinnGame, ctx: Ctx, pid: PlayerID) => {
            if (pid === SJPlayer.P1) {
                policyUp(G, 1);
            } else {
                colonyUp(G, 1);
            }
        }
    },
    [PlanID.J04]: {
        "id": PlanID.J04,
        "name": "早期京东两路",
        "desc": "核心/目标：宋城   其他城市：历城须城   首次完成/奖励选取奖励：调整1个其他国家【外交】状态1级",
        "level": 2,
        "provinces": [ProvinceID.JINGDONGLIANGLU],
        "vp": 1,
        effect: (G: SongJinnGame, ctx: Ctx, pid: PlayerID) => {
            // 调整1个其他国家【外交】状态1级，只允许调整1次
            grantReward(G, ctx, pid, PendingReward.AdjustNation);
        }
    },
    [PlanID.J05]: {
        "id": PlanID.J05,
        "name": "早期淮南两路",
        "desc": "核心/目标：江都   其他城市：下蔡   首次完成/奖励选取奖励：提高【内政等级】1级",
        "level": 2,
        "provinces": [ProvinceID.HUAINANLIANGLU],
        "vp": 1,
        effect: (G: SongJinnGame, ctx: Ctx, pid: PlayerID) => {
            changeCivil(G, pid, 1);
        }
    },
    [PlanID.J06]: {
        "id": PlanID.J06,
        "name": "早期河东路",
        "desc": "核心/目标：阳曲   其他城市：临汾上党   首次完成/奖励选取奖励：消灭总共2耐久度的部队",
        "level": 2,
        "provinces": [ProvinceID.HEDONGLU],
        "vp": 1,
        effect: (G: SongJinnGame, ctx: Ctx, pid: PlayerID) => {
            // 消灭总共2耐久度的部队（耐久按单位基础耐久表计算）
            grantReward(G, ctx, pid, PendingReward.RemoveUnit);
        }
    },
    [PlanID.J07]: {
        "id": PlanID.J07,
        "name": "中期京畿路",
        "desc": "核心/目标：开封   其他城市：无   首次完成/奖励选取奖励：下一个摸牌阶段，通过检索获得1张手牌，然后弃掉1张手牌",
        "level": 3,
        "provinces": [ProvinceID.JINGJILU],
        "vp": 2,
        effect: (G: SongJinnGame, ctx: Ctx, pid: PlayerID) => {
            const pub = pid2pub(G, pid);
            pub.effect.push(PlayerPendingEffect.SearchCard);
            console.log(JSON.stringify(pub.effect));
        }
    },
    [PlanID.J08]: {
        "id": PlanID.J08,
        "name": "中期陕西六路",
        "desc": "核心/目标：长安   其他城市：   首次完成/奖励选取奖励：提高【军事等级】1级",
        "level": 3,
        "provinces": [ProvinceID.SHANXILIULU],
        "vp": 2,
        effect: (G: SongJinnGame, ctx: Ctx, pid: PlayerID) => {
            changeMilitary(G, pid, 1);
        }
    },
    [PlanID.J09]: {
        "id": PlanID.J09,
        "name": "中期淮南两路",
        "desc": "核心/目标：江都   其他城市：下蔡   首次完成/奖励选取奖励：提高【内政等级】1级",
        "level": 3,
        "provinces": [ProvinceID.HUAINANLIANGLU],
        "vp": 2,
        effect: (G: SongJinnGame, ctx: Ctx, pid: PlayerID) => {
            changeCivil(G, pid, 1);
        }
    },
    [PlanID.J10]: {
        "id": PlanID.J10,
        "name": "中期京西两路",
        "desc": "核心/目标：襄阳   其他城市：洛阳宛丘   首次完成/奖励选取奖励：提高【政策】，【殖民】1级",
        "level": 3,
        "provinces": [ProvinceID.JINGXILIANGLU],
        "vp": 2,
        effect: (G: SongJinnGame, ctx: Ctx, pid: PlayerID) => {
            if (pid === SJPlayer.P1) {
                policyUp(G, 1);
            } else {
                colonyUp(G, 1);
            }
        }
    },
    [PlanID.J11]: {
        "id": PlanID.J11,
        "name": "中期荆湖两路",
        "desc": "核心/目标：江陵   其他城市：长沙安陆   首次完成/奖励选取奖励：提供4点【发展力】",
        "level": 2,
        "provinces": [ProvinceID.JINHULIANGLU],
        "vp": 1,
        effect: (G: SongJinnGame, _ctx: Ctx, pid: PlayerID) => {
            const pub = pid2pub(G, pid);
            pub.effect.push(PlayerPendingEffect.FourDevelopPoint);
        }
    },
    [PlanID.J12]: {
        "id": PlanID.J12,
        "name": "中期川峡四路",
        "desc": "核心/目标：成都   其他城市：南郑 郪县   首次完成/奖励选取奖励：摸1张牌",
        "level": 2,
        "provinces": [ProvinceID.CHUANSHANSILU],
        "vp": 1,
        effect: (G: SongJinnGame, ctx: Ctx, pid: PlayerID) => {
            if (pid === SJPlayer.P1) {
                drawCardForSong(G, ctx);
            } else {
                drawCardForJinn(G, ctx);
            }
        }
    },
    [PlanID.J13]: {
        "id": PlanID.J13,
        "name": "中期京东两路",
        "desc": "核心/目标：宋城   其他城市：历城须城   首次完成/奖励选取奖励：调整1个其他国家【外交】状态1级",
        "level": 3,
        "provinces": [ProvinceID.JINGDONGLIANGLU],
        "vp": 2,
        effect: (G: SongJinnGame, ctx: Ctx, pid: PlayerID) => {
            // 调整1个其他国家【外交】状态1级，只允许调整1次
            grantReward(G, ctx, pid, PendingReward.AdjustNation);
        }
    },
    [PlanID.J14]: {
        "id": PlanID.J14,
        "name": "中期江西两路",
        "desc": "核心/目标：江宁   其他城市：南昌   首次完成/奖励选取奖励：提高【政策】/【殖民】1级",
        "level": 2,
        "provinces": [ProvinceID.JINGXILIANGLU],
        "vp": 1,
        effect: (G: SongJinnGame, _ctx: Ctx, pid: PlayerID) => {
            if (pid === SJPlayer.P1) {
                policyUp(G, 1);
            } else {
                colonyUp(G, 1);
            }
        }
    },
    [PlanID.J15]: {
        "id": PlanID.J15,
        "name": "中期河北两路",
        "desc": "核心/目标：元城   其他城市：真定 安喜 河间   首次完成/奖励选取奖励：在【元城】放置1个【拐子马】/【背嵬军】",
        "level": 2,
        "provinces": [ProvinceID.HEBEILIANGLU],
        "vp": 1,
        effect: (G: SongJinnGame, ctx: Ctx, pid: PlayerID) => {
            if (pid === SJPlayer.P1) {
                doPlaceUnit(G, ctx, [0, 0, 0, 0, 0, 1], Country.SONG, CityID.YuanCheng);
            } else {
                doPlaceUnit(G, ctx, [0, 1, 0, 0, 0, 0, 0], Country.JINN, CityID.YuanCheng);
            }
        }
    },
    [PlanID.J16]: {
        "id": PlanID.J16,
        "name": "中期川陕战区",
        "desc": "核心/目标：长安   其他城市：天兴 肤施 南郑 郪县   首次完成/奖励选取奖励：将1个在场的【将领】移出游戏",
        "level": 4,
        "provinces": [ProvinceID.SHANXILIULU, ProvinceID.CHUANSHANSILU],
        "vp": 4,
        effect: (G: SongJinnGame, ctx: Ctx, pid: PlayerID) => {
            // 将1个在场的【将领】移出游戏
            grantReward(G, ctx, pid, PendingReward.RemoveGeneral);
        }
    },
    [PlanID.J17]: {
        "id": PlanID.J17,
        "name": "中期荆襄战区",
        "desc": "核心/目标：襄阳开封   其他城市：洛阳宛丘   首次完成/奖励选取奖励：将1个已完成的【作战计划】移出游戏",
        "level": 4,
        "provinces": [ProvinceID.JINGJILU, ProvinceID.JINGXILIANGLU],
        "vp": 4,
        effect: (G: SongJinnGame, ctx: Ctx, pid: PlayerID) => {
            // 将1个已完成的【作战计划】移出游戏
            grantReward(G, ctx, pid, PendingReward.RemovePlan);
        }
    },
    [PlanID.J18]: {
        "id": PlanID.J18,
        "name": "中期两淮战区",
        "desc": "核心/目标：江都宋城   其他城市：历城须城下蔡   首次完成/奖励选取奖励：将1个其他国家移出游戏",
        "level": 4,
        "provinces": [ProvinceID.HUAINANLIANGLU, ProvinceID.JINGDONGLIANGLU],
        "vp": 4,
        effect: (G: SongJinnGame, ctx: Ctx, pid: PlayerID) => {
            // 将1个其他国家移出游戏
            grantReward(G, ctx, pid, PendingReward.RemoveNation);
        }
    },
    [PlanID.J19]: {
        "id": PlanID.J19,
        "name": "后期京畿路",
        "desc": "核心/目标：开封   其他城市：无   首次完成/奖励选取奖励：无",
        "level": 4,
        "provinces": [ProvinceID.JINGJILU],
        "vp": 3,
        effect: (G: SongJinnGame, _ctx: Ctx, _pid: PlayerID) => G
    },
    [PlanID.J20]: {
        "id": PlanID.J20,
        "name": "后期陕西六路",
        "desc": "核心/目标：长安   其他城市：   首次完成/奖励选取奖励：无",
        "level": 4,
        "provinces": [ProvinceID.SHANXILIULU],
        "vp": 3,
        effect: (G: SongJinnGame, _ctx: Ctx, _pid: PlayerID) => G
    },
    [PlanID.J21]: {
        "id": PlanID.J21,
        "name": "后期淮南两路",
        "desc": "核心/目标：江都   其他城市：下蔡   首次完成/奖励选取奖励：下回合可以选取2张【作战计划】",
        "level": 3,
        "provinces": [ProvinceID.HUAINANLIANGLU],
        "vp": 2,
        effect: (G: SongJinnGame, ctx: Ctx, pid: PlayerID) => {
            const pub = pid === SJPlayer.P1 ? G.song : G.jinn;
            pub.effect.push(PlayerPendingEffect.TwoPlan);
        }
    },
    [PlanID.J22]: {
        "id": PlanID.J22,
        "name": "后期京西两路",
        "desc": "核心/目标：襄阳   其他城市：洛阳宛丘   首次完成/奖励选取奖励：无",
        "level": 4,
        "provinces": [ProvinceID.JINGXILIANGLU],
        "vp": 3,
        effect: (G: SongJinnGame, _ctx: Ctx, _pid: PlayerID) => G
    },
    [PlanID.J23]: {
        "id": PlanID.J23,
        "name": "还我河山",
        "desc": "核心/目标：长安 宋城 元城 开封    其他城市：肤施天兴须城历城河间安喜真定   首次完成/奖励选取奖励：自动获胜；若未完成，当【绍兴和议】时，每座计划内的城市1分",
        "level": 5,
        "provinces": [ProvinceID.SHANXILIULU, ProvinceID.JINGJILU, ProvinceID.JINGDONGLIANGLU, ProvinceID.HEBEILIANGLU],
        "vp": 0,
        effect: (_G: SongJinnGame, ctx: Ctx, pid: PlayerID) => {
            eventsOf(ctx).endGame({
                winner: pid,
                reason: VictoryReason.HuanWoHeShan
            });
        }
    },
    [PlanID.J24]: {
        "id": PlanID.J24,
        "name": "吴山立马",
        "desc": "核心/目标：江宁襄阳江都开封   其他城市：下蔡南昌洛阳宛丘   首次完成/奖励选取奖励：自动获胜；若未完成，当【绍兴和议】时，每座计划内的城市1分",
        "level": 5,
        "provinces": [ProvinceID.JINGJILU, ProvinceID.JINGXILIANGLU, ProvinceID.JIANGNANLIANGLU, ProvinceID.HUAINANLIANGLU],
        "vp": 0,
        effect: (_G: SongJinnGame, ctx: Ctx, pid: PlayerID) => {
            eventsOf(ctx).endGame({
                winner: pid,
                reason: VictoryReason.WuShanLiMa
            });
        }
    },

}
export const getLogText = (G: SongJinnGame, l: LogEntry): string => {
    const payload = l.action.payload;
    const pid = payload.playerID;
    const s = sjPlayerName(pid);
    switch (l.action.type) {
        case "MAKE_MOVE":
            let log = s;
            try {
                const name = payload.type;
                const args = payload.args !== undefined ? payload.args : "";
                const pub = pid2pub(G, pid);
                if (args === null || args.length === 0) {
                    switch (name) {
                        case 'modifyGameState':
                            log += `修改了面板`;
                            break;
                        case 'drawExtraCard':
                            log += `额外摸一张牌`;
                            break;
                        case 'search':
                            log += `检索了一张牌`;
                            break;
                        case 'choosePlan':
                            log += '选择了一张作战计划';
                            break;
                        case 'emptyRound':
                            log += `空过`;
                            break;
                        case 'endRound':
                            log += `结束行动`;
                            break;
                        case 'opponentMove':
                            log += `让对方操作`;
                            break;
                        default:
                            log += `${name}|${JSON.stringify(args)}`;
                    }
                } else {
                    const arg = args[0];
                    switch (name) {
                        case 'modifyGameState':
                            log += `修改了面板`;
                            break;
                        case 'returnToHand':
                            log += `拿回发展牌${sjCardById(arg).name}`;
                            break;
                        case 'deployGeneral':
                            log += `派遣${getGeneralNameByCountry(pid2ctr(pid), arg.general)}到${placeToStr(arg.dst)}`;
                            break;
                        case 'freeHeYi':
                            log += `免费和议 割让${arg}`;
                            break;
                        case 'moveGeneral':
                            log += `移动${getGeneralNameByCountry(pid2ctr(pid), arg.general)}到${placeToStr(arg.dst)}`;
                            break;

                        case 'rescueGeneral':
                            log += `弃发展牌${sjCardById(arg.card).name}救援${getGeneralNameByPid(pid, arg.general)}`;
                            break;

                        case 'removeReadyUnit':
                            if (arg.country === Country.SONG) {
                                log += `消灭${arg.country}预备区${unitsToString(arg.units.slice(0, 6))}`;
                            } else {
                                log += `消灭${arg.country}预备区${unitsToString(arg.units)}`;
                            }
                            break;

                        case 'removeUnit':
                            if (arg.country === Country.SONG) {
                                log += `消灭${arg.country}${placeToStr(arg.src)}${unitsToString(arg.units.slice(0, 6))}`;
                            } else {
                                log += `消灭${arg.country}${placeToStr(arg.src)}${unitsToString(arg.units)}`;
                            }
                            break;
                        case 'placeUnit':
                            log += `在${placeToStr(arg.place)}放置${unitsToString(arg.units)}`;
                            break;
                        case 'deploy':
                            log += `在${placeToStr(arg.city)}补充${unitsToString(arg.units)}`;
                            break;
                        case 'showLetters':
                            log += `盟国${arg.nations.map((n: NationID) => n)}`
                            if (arg.letters.length > 0) {
                                log += `国书${arg.letters.map(
                                    (l: LetterOfCredence) => `${l.nation}${sjCardById(l.card).op}${sjCardById(l.card).name}`
                                )}`;
                            } else {
                                log += '无国书';
                            }
                            break;
                        case 'placeUnits':
                            log += `在${placeToStr(arg.dst)}放置${unitsToString(arg.units)}`;
                            break;
                        case 'opponentMove':
                            log = `让对方操作`;
                            break;
                        case 'takeDamage':
                            log += takeDamageText(arg);
                            break;
                        case 'march':
                            log += `${placeToStr(arg.src)}${arg.generals.map(
                                (gen: General) => getGeneralNameByCountry(arg.country, gen))
                            }${unitsToString(arg.units)}${arg.mid !== undefined ? "经过"
                                + placeToStr(arg.mid) : ""}进军${placeToStr(arg.dst)}`;
                            break;
                        case 'placeTroop':
                            log += `在${placeToStr(arg.dst)}放置${unitsToString(arg.units)}`;
                            break;
                        case 'retreat':
                            log += `${placeToStr(typeof arg.src === 'object' && arg.src !== null ? arg.src.p : arg.src)}`
                                + `${arg.country === undefined ? '' : arg.country}撤退到${placeToStr(arg.dst)}`;
                            break;
                        case 'moveTroop':
                            log += `${placeToStr(arg.src.p)}${arg.generals.map(
                                (gen: General) => getGeneralNameByCountry(arg.country, gen)
                            )}${arg.country}${unitsToString(arg.units)}移动到${placeToStr(arg.dst)}`;
                            break;
                        case 'rollDices':
                            log += `扔了${arg === undefined ? 5 : arg.count > MAX_DICES ? MAX_DICES : arg.count}个骰子`;
                            log += `${pub.dices[arg.idx]}`;
                            break;
                        case 'chooseFirst':
                            log +=
                                `选择${sjPlayerName(arg.choice)}先行动`;
                            break;
                        case 'showCC':
                            log += arg.length === 0 ? "不使用战斗牌" :
                                `使用战斗牌${arg.map((p: SJEventCardID) => sjCardById(p).name)}`;
                            break;
                        case 'combatCard':
                            log += "选择战斗牌";
                            break;
                        case 'confirmRespond':
                            log += arg.text;
                            break;
                        case 'generalSkill':
                            log +=
                                `横置${arg.general}${getGeneralNameByCountry(arg.country, arg.general)}`
                            break;

                        case 'removeCompletedPlan':
                            if (arg !== '') {
                                log += `把${getPlanById(arg).name}移除游戏`;
                            } else {
                                log += '';
                            }

                            break;
                        case 'takePlan':
                            if (arg.length === 0) {
                                log += `修改已完成计划为空`;
                            } else {
                                log += `修改已完成计划为${arg.map((p: PlanID) => getPlanById(p).name)}`;
                            }
                            break;
                        case 'chooseTop':
                            log +=
                                `把${getPlanById(arg).name}放在最上面`
                            ;
                            break;
                        case 'jianLiDaQi':
                            log += `建立大齐 齐控制${arg.join(',')}`;
                            break;
                        case 'showPlan':
                            if (arg.length > 0) {
                                log += `展示${arg.map((p: PlanID) => getPlanById(p).name)}`;
                            } else {
                                log += `没有作战计划可选`;
                            }
                            break;
                        case 'loseProvince':
                            log += `丢失了${arg.province}${arg.opponent ? "对手占领" : ""}`;
                            break;
                        case 'checkProvince':
                            log += `在${arg.prov}结算路权 ${arg.text}`;
                            break;
                        case 'removeNation':
                            log += `移除了${arg}`;
                            break;
                        case 'adjustNation':
                            log += `调整了${arg}的外交状态 ${G.song.nations} 盟宋${G.jinn.nations}盟金`;

                            break;
                        case 'controlProvince':
                            log += `控制了${arg}`;
                            break;
                        case 'controlCity':
                            log += `控制${arg}`
                            break;
                        case 'loseCity':
                            log += `丢失${arg.cityID}${arg.opponent ? "对手占领" : ""}`;
                            break;
                        case 'removeOwnGeneral':
                            log += `移除${getGeneralNameByPid(pid, arg)}`;
                            break;
                        case 'removeGeneral':
                            log += `移除${getGeneralNameByPid(pid, arg)}`;
                            break;
                        case 'siege':
                            log += `让${arg.ctr}在${placeToStr(arg.src)}攻城`;
                            break;
                        case 'breakout':
                            if (isCityID(arg.src)) {
                                log += `让${arg.ctr}在${placeToStr(arg.src)}突围`;
                            } else {
                                log += `让${arg.ctr}在${placeToStr(arg.src)}进攻对峙军团`;
                            }
                            break;
                        case 'discard':
                            log += `弃牌${sjCardById(arg).name}`;
                            break;
                        case 'search':
                            log += `检索了一张牌`;
                            break;
                        case 'op':
                            log +=
                                `打出${sjCardById(arg).name}|${sjCardById(arg).op}`
                            ;
                            break;
                        case 'cardEvent':
                            log += `事件${sjCardById(arg).name}`;
                            break;
                        case 'developCard':
                            log += `发展${sjCardById(arg).name}`;
                            break;
                        case 'down':
                            log += `降低${arg}`;
                            break;
                        case 'develop':
                            if (typeof arg === 'string') {
                                log += `${arg !== DevelopChoice.EMPEROR
                                && arg !== DevelopChoice.POLICY_UP
                                && arg !== DevelopChoice.POLICY_DOWN
                                    ? "提升" : ""}${arg}`;
                            } else {
                                const {choice, target} = arg;
                                log += `${choice !== DevelopChoice.EMPEROR
                                && choice !== DevelopChoice.POLICY_UP
                                && choice !== DevelopChoice.POLICY_DOWN
                                    ? "提升" : ""}${choice}到${target}`;
                            }
                            break;
                        case 'recruitUnit':
                            if (pid === SJPlayer.P1) {
                                log += `征募${unitsToString(arg.slice(0, 6))}`;
                            } else {
                                log += `征募${unitsToString(arg)}`;
                            }
                            break;
                        case 'recruitPuppet':
                            log +=
                                `在${getCityById(arg).name}征募签军`
                            ;
                            break;
                        case 'emperor':
                            log +=
                                `在${getCityById(arg).name}拥立`
                            ;
                            break;
                        case 'letter':
                            log +=
                                `向${arg.nation}递交了国书`
                            ;
                            break;
                        case 'heYi':
                            log +=
                                `用${sjCardById(arg.card).name}和议 割让${arg.city}`
                            ;
                            break;
                        case 'tieJun':
                            log +=
                                `用${sjCardById(arg).name}贴军`
                            ;
                            break;
                        case 'paiQIan':
                            log +=
                                `用${sjCardById(arg).name}派遣`
                            ;
                            break;
                        case 'choosePlan':
                            log += '选择了一张作战计划';
                            break;
                        case 'endRound':
                            const n = parseInt(arg);
                            if (!isNaN(n)) {
                                log += `结束第${arg}行动轮`;
                            } else {
                                log += `结束${phaseName(arg)}`
                            }
                            break;
                        default:
                            log +=
                                `|${JSON.stringify(name)}|${JSON.stringify(arg)}`

                    }
                }
            } catch (e: any) {
                log += `|${JSON.stringify(l)}|${e.toString()}|${JSON.stringify(e.stackTrace)}`

            }
            return log;
        case "GAME_EVENT":
            if (payload.type === 'endPhase') {
                return `${phaseName(l.phase)}结束`;
            } else {
                return "";
            }
        case "UNDO":
            return s + "撤销";
        case "REDO":
            return s + "恢复";
        default:
            return "";
    }
}

export const developInstead = (G: SongJinnGame, pid: PlayerID, cid: SJEventCardID) => {
    const pub = pid2pub(G, pid)
    pub.develop.push(cid);
    if (pub.discard.includes(cid)) {
        pub.discard.splice(pub.discard.indexOf(cid), 1);
    }
}
export const drawPlanForPlayer = (G: SongJinnGame, pid: PlayerID) => {
    const p = playerById(G, pid);
    const military = pid2pub(G, pid).military;
    for (let i = 0; i < military; i++) {
        const newPlan = G.secret.planDeck.pop();
        if (newPlan !== undefined) {
            p.plans.push(newPlan);
        } else {

        }
    }
}
export const randomDiscardForSong = (G: SongJinnGame, ctx: Ctx) => {
    const log = [`randomDiscardForSong`];
    const songHand = G.player[SJPlayer.P1].hand;
    let card = null;
    log.push(`|${songHand}songHand`);
    if (songHand.length > 0) {
        const randomCard = shuffle(ctx, songHand).pop();
        card = randomCard;
        log.push(`|${randomCard}randomCard`);
        log.push(`|${G.song.discard}discard`);
        if (songHand.includes(randomCard)) {
            songHand.splice(songHand.indexOf(randomCard), 1);
            G.song.discard.push(randomCard);
            log.push(`|${songHand}songHand`);
            log.push(`|${G.song.discard}discard`);
        } else {
            log.push(`|error|not|in|hand`);
        }
    } else {
        log.push(`|noHand`);
    }
    log.push(`|${card}|card`);
    logger.debug(`${G.matchID}|${log.join('')}`);
    return card;
}
export const drawCardForSong = (G: SongJinnGame, ctx: Ctx) => {
    const log = [`drawCardForSong`];
    const deck = G.secret.songDeck;
    log.push(`|deck${deck}`);
    const player = G.player[SJPlayer.P1];
    const card = deck.pop();
    log.push(`|popped${card}`);
    if (card === undefined) {
        G.secret.songDeck = shuffle(ctx, G.song.discard);
        G.song.discard = [];
    } else {
        player.hand.push(card);
    }
    if (deck.length === 0) {
        log.push(`|deck|empty|reshuffle|`);
        G.secret.songDeck = shuffle(ctx, G.song.discard);
        G.song.discard = [];
        log.push(`|newDeck${deck}`);
    }
    logger.debug(`${G.matchID}|${log.join('')}`);
}
export const drawCardForJinn = (G: SongJinnGame, ctx: Ctx) => {
    const player = G.player[SJPlayer.P2];
    const log = [`drawCardForSong`];
    const deck = G.secret.jinnDeck;

    log.push(`|deck${deck}`);
    const card = G.secret.jinnDeck.pop();
    log.push(`|popped${card}`);
    if (card === undefined) {
        G.secret.jinnDeck = shuffle(ctx, G.jinn.discard);
        G.jinn.discard = [];
        log.push(`|shuffle${deck}`);
    } else {
        player.hand.push(card);
    }
    if (G.secret.jinnDeck.length === 0) {
        G.secret.jinnDeck = shuffle(ctx, G.jinn.discard);
        log.push(`|shuffle${deck}`);
        G.jinn.discard = [];
    }
    logger.debug(`${G.matchID}|${log.join('')}`);
}
export const getLeadingPlayer = (G: SongJinnGame): SJPlayer => {
    return G.jinn.civil > G.song.civil ? SJPlayer.P2 : SJPlayer.P1;
}


export const totalDevelop = (G: SongJinnGame, ctx: Ctx, playerId: PlayerID) => {
    const log = [`totalDevelop|p${playerId}`]
    const pub = pid2pub(G, playerId);
    const d = pub.develop.map(c => sjCardById(c).op);
    log.push(`|${d}`);
    let sum = 0
    if (d.length > 0) {
        sum += d.reduce(accumulator);
        log.push(`|cardSum|${sum}`);
        if (pub.develop.includes(JinnBaseCardID.J40)) {
            sum += G.colony * 2 - 2;
            log.push(`|南南北北|${sum}`);
        }
        if (pub.develop.includes(SongBaseCardID.S45)) {
            const uncolonized = G.jinn.cities.filter(c => getCityById(c).colonizeLevel > G.colony).length;
            sum += uncolonized - 3;
            log.push(`|梁兴渡河${uncolonized}|${sum}`);
        }
        if (
            pub.develop.includes(SongBaseCardID.S27)
            && !G.events.includes(ActiveEvents.ZhangZhaoZhiZheng)
        ) {
            sum += 4 - 3;
            log.push(`|任用赵鼎 张浚|${sum}`);

        }
        if (pub.effect.includes(PlayerPendingEffect.FourDevelopPoint)) {
            sum += 4;
            log.push(`JinHu4Point${sum}`);
        }
    }

    if (playerId === SJPlayer.P2 && G.events.includes(ActiveEvents.JinTaiZong)) {
        log.push(`|JinTaiZong`);
        sum += 1;
        log.push(`|${sum}sum`);
    }
    if (playerId === SJPlayer.P2
        && G.events.includes(ActiveEvents.BuJianLaiShi)
        && pub.nations.includes(NationID.GaoLi)
    ) {
        log.push(`|BuJianLaiShi`);
        sum++;
        log.push(`|${sum}sum`);
    }
    const nationCount = pub.nations.length;
    sum += nationCount;
    log.push(`|nations${nationCount}`);
    log.push(`|${sum}sum`);
    log.push(`|corruption`);
    sum -= pub.corruption;
    log.push(`|${sum}sum`);
    logger.debug(`${G.matchID}|${log.join('')}`);
    return sum;
}
export const remainDevelop = (G: SongJinnGame, ctx: Ctx, playerId: PlayerID) => {
    return totalDevelop(G, ctx, playerId) - pid2pub(G, playerId).usedDevelop;
}

export function oppoPid(pid: PlayerID) {
    return pid === SJPlayer.P1 ? SJPlayer.P2 : SJPlayer.P1;
}

export function oppoCtr(c: Country) {
    return c === Country.SONG ? Country.JINN : Country.SONG;
}

// troop

export const roundTwo = (G: SongJinnGame, ctx: Ctx) => {
    const ci = G.combat;
    ci.roundTwo = true;
    ci.phase = CombatPhase.YunChou;
    changePlayerStage(G, ctx, 'combatCard', G.order[0]);
}

export const mingJin = (G: SongJinnGame, ctx: Ctx) => {
    const log = ['mingJin'];
    G.combat.phase = CombatPhase.MingJin;
    if (canForceRoundTwo(G)) {
        log.push(`|canForceRoundTwo|p${ciDefPid(G)}|confirmRespond`);
        changePlayerStage(G, ctx, 'confirmRespond', ciDefPid(G));
    } else {
        log.push(`|p${ciAtkPid(G)}confirmRespond`);
        changePlayerStage(G, ctx, 'confirmRespond', ciAtkPid(G));
    }
    logger.debug(`${G.matchID}|${log.join('')}`);

}

export const jiaoFeng = (G: SongJinnGame, ctx: Ctx) => {
    const log = [`jiaoFeng`];
    const ci = G.combat;
    ci.phase = CombatPhase.JiaoFeng;
    log.push(`|${ci.type}`);
    let atkD = 0;
    let defD = 0;
    const at = ciAtkTroop(G);
    const dt = ciDefTroop(G);
    const atkPid = ctr2pid(ci.atk);
    const defPid = ctr2pid(ciDefCtr(G));
    log.push(`|a${getSimpleTroopText(G, at)}`);
    log.push(`|d${getSimpleTroopText(G, dt)}`);
    log.push(`|${ci.type}`);
    switch (ci.type) {
        case CombatType.SIEGE:
            if(ci.pass !== null){
                log.push(`|pass${ci.pass}`);
            }else{
                log.push(`|${dt.c}|dt.c`);
                if (dt.c === null) {
                    log.push(`|no|def|city|error|endCombat`);
                    endCombat(G, ctx);
                    logger.error(`${G.matchID}|${log.join('')}`);
                    return;
                }
            }
            atkD = getSiegeMeleeStr(G, at);
            defD = getDefendCiyMelee(G, dt);
            break;
        case CombatType.RESCUE:
            atkD = getMeleeStr(G, at);
            defD = getMeleeStr(G, dt);
            break;
        case CombatType.FIELD:
            atkD = getMeleeStr(G, at);
            defD = getMeleeStr(G, dt);
            break;
        case CombatType.BREAKOUT:
            atkD = getMeleeStr(G, at);
            defD = getMeleeStr(G, dt);
            break;
    }

    log.push(`|${atkD}atkD`);
    log.push(`|${defD}defD`);
    rollDiceByPid(G, ctx, atkPid, atkD);
    rollDiceByPid(G, ctx, defPid, defD);
    if (ci.jinn.damageLeft === 0 && ci.song.damageLeft === 0) {
        continueCombat(G, ctx);
    } else {
        changePlayerStage(G, ctx, 'takeDamage', G.order[0]);
    }
    logger.debug(`${G.matchID}|${log.join('')}`);
}

export const wuLin = (G: SongJinnGame, ctx: Ctx) => {
    const log = [`wuLin`];
    const ci = G.combat;
    ci.phase = CombatPhase.WuLin;
    const dices = getWuLinDice(G, ci.song.troop);
    log.push(`|${dices}dices`);
    rollDiceByPid(G, ctx, SJPlayer.P1, dices);
    log.push(`|${ci.jinn.damageLeft}jinn.damageLeft`);
    if (ci.jinn.damageLeft === 0) {
        continueCombat(G, ctx);
    } else {
        changePlayerStage(G, ctx, 'takeDamage', SJPlayer.P2);
    }
    logger.debug(`${G.matchID}|${log.join('')}`);
}

export const countDice = (G: SongJinnGame, ctr: Country): number => {
    const log = [`countDice|${ctr}`];
    const ci = G.combat;
    const terrain = getTerrainTypeByTroop(ciAtkTroop(G));
    const jfPhases = [
        CombatPhase.JiaoFeng,
        CombatPhase.ZhuDuiShiJ2,
        CombatPhase.ZhuDuiShiJFSong
    ]
    const pub = pid2pub(G, ctr2pid(ctr));
    const oppo = pid2pub(G, ctr2pid(oppoCtr(ctr)));
    let d6 = pub.dices.length > 0 ? pub.dices[pub.dices.length - 1] : [];
    let opD6 = oppo.dices.length > 0 ? oppo.dices[oppo.dices.length - 1] : [];
    log.push(`|${JSON.stringify(d6)}`);
    const songGenerals = ciSongGenerals(G);
    log.push(`|${JSON.stringify(songGenerals)}|songGenerals`);
    log.push(`|${ciSongGeneralNames(G)}|`);
    const jinnGenerals = ciJinnGenerals(G);
    log.push(`|${JSON.stringify(jinnGenerals)}|jinnGenerals`);
    log.push(`|${ciJinnGeneralNames(G)}`);
    if (ctr === Country.SONG) {
        if (ci.song.combatCard.includes(SongBaseCardID.S41)) {
            log.push(`|yueShuai++`);
            d6 = d6.map(d => d + 1);
            log.push(`|${d6}`);
        }
        if (ci.jinn.combatCard.includes(JinnBaseCardID.J14)) {
            log.push(`|xiJun--`);
            d6 = d6.map(d => d - 1);
            log.push(`|${d6}`);
        }
    } else {
        if (terrain === TerrainType.MOUNTAINS && jinnGenerals.includes(JinnGeneral.LouShi)) {
            log.push(`|louShi|mountain|++`);
            d6 = d6.map(d => d + 1);
            log.push(`|${d6}`);
        }
        if (terrain === TerrainType.FLATLAND && jinnGenerals.includes(JinnGeneral.ZhanHan)) {
            log.push(`|zhanHan|plain|++`);
            d6 = d6.map(d => d + 1);
            log.push(`|${d6}`);
        }
        if (
            jinnGenerals.includes(JinnGeneral.YinShuKe)
            && (ci.type === CombatType.BREAKOUT || ci.type === CombatType.RESCUE)
        ) {
            log.push('yinShuKeJieWei/TuWei++');
            d6 = d6.map(d => d + 1);
            log.push(`|${d6}`);
        }
        if (
            songGenerals.includes(SongGeneral.ZongZe)
            && ci.type === CombatType.SIEGE
            && ci.atk === Country.JINN
        ) {
            log.push('zongZe--');
            d6 = d6.map(d => d - 1);
            log.push(`|${d6}`);
        }
        if (
            ci.song.combatCard.includes(SongBaseCardID.S39)
            && ci.type === CombatType.SIEGE
            && ci.atk === Country.JINN

        ) {
            log.push(`|shouChengLu--`);
            d6 = d6.map(d => d - 1);
            log.push(`|${d6}`);
        }
    }
    let dmg = d6.filter(d => d >= 5).length;
    log.push(`|${dmg}dmg`);

    if (ctr === Country.SONG) {
        if (terrain === TerrainType.SWAMP && songGenerals.includes(SongGeneral.HanShiZhong)) {
            log.push(`|shuiZeHanShiZhong`);
            dmg++;
            log.push(`|${dmg}dmg`);
        }
        if (jfPhases.includes(ci.phase) && songGenerals.includes(SongGeneral.YueFei)) {
            log.push(`|yueFei++`);
            dmg++;
            log.push(`|${dmg}dmg`);
        }
        if (jinnGenerals.includes(JinnGeneral.BenZhu)
            && ci.type === CombatType.SIEGE
            && ci.atk === Country.SONG
        ) {
            log.push('benZhuShouCheng');
            const d1Count = opD6.filter(d => d === 1).length;
            log.push(`|${d1Count}d1Count`);
            dmg -= d1Count;
            log.push(`|${dmg}dmg`);
        }
    } else {

    }
    // 规则 8.4.4 a/d 与 8.4.3 i / 8.4.5 i：军事等级 7 对伤害修正 1 点，
    // 远程与交锋两个阶段都适用，包括【驻队矢】把宋军拆成两段结算时的
    // 「驻队矢远程」「驻队矢交锋」两个子阶段。吴璘阶段的掷骰不根据战斗力
    // 得出，因此不受军事等级影响（CombatPhase.WuLin 不在列表内）。
    if (oppo.military >= 7 && dmg > 0 && (
        ci.phase === CombatPhase.YuanCheng
        || ci.phase === CombatPhase.ZhuDuiShiY
        || ci.phase === CombatPhase.JiaoFeng
        || ci.phase === CombatPhase.ZhuDuiShiJFSong
        || ci.phase === CombatPhase.ZhuDuiShiJ2
    )) {
        dmg--;
        log.push(`|mil7--`);
    }
    log.push(`|${dmg}dmg`);
    logger.debug(`${G.matchID}|${log.join('')}`);
    return dmg;
}

export const yuanCheng = (G: SongJinnGame, ctx: Ctx) => {
    const log = [`yuanCheng`];
    const ci = G.combat;
    ci.phase = CombatPhase.YuanCheng;
    log.push(`|${ci.type}`);
    let atkD = 0;
    let defD = 0;
    const at = ciAtkTroop(G);
    const dt = ciDefTroop(G);
    const atkPid = ctr2pid(ci.atk);
    const defPid = ctr2pid(ciDefCtr(G));
    log.push(`|a${getSimpleTroopText(G, at)}`);
    log.push(`|d${getSimpleTroopText(G, dt)}`);
    log.push(`|${ci.type}`);
    switch (ci.type) {
        case CombatType.SIEGE:
            if (ci.pass !== null) {
                log.push(`|pass${ci.pass}`);
            } else {
                log.push(`|${dt.c}`);
                if (dt.c === null) {
                    log.push(`|no|def|city|error|endCombat`);
                    endCombat(G, ctx);
                    logger.error(`${G.matchID}|${log.join('')}`);
                    return;
                }
            }
            defD = getDefendCityRangeStr(G, dt);
            atkD = getSiegeRangeStr(G, at);
            break;
        case CombatType.RESCUE:
            atkD = getRangeStrength(G, at);
            defD = getRangeStrength(G, dt);
            break;
        case CombatType.FIELD:
            atkD = getRangeStrength(G, at);
            defD = getRangeStrength(G, dt);
            break;
        case CombatType.BREAKOUT:
            atkD = getRangeStrength(G, at);
            defD = getRangeStrength(G, dt);
            break;
    }

    log.push(`|${atkD}atkD`);
    log.push(`|${defD}defD`);
    rollDiceByPid(G, ctx, atkPid, atkD);
    rollDiceByPid(G, ctx, defPid, defD);
    if (ci.song.damageLeft === 0 && ci.jinn.damageLeft === 0) {
        log.push(`|both|zero|continueCombat`);
        continueCombat(G, ctx);
    } else {
        const firstPid = G.order[0];
        if (
            (firstPid === SJPlayer.P2 && ci.jinn.damageLeft === 0)
            ||
            (firstPid === SJPlayer.P1 && ci.song.damageLeft === 0)
        ) {
            changePlayerStage(G, ctx, 'takeDamage', G.order[1]);
        } else {
            changePlayerStage(G, ctx, 'takeDamage', firstPid);
        }
    }
    logger.debug(`${G.matchID}|${log.join('')}`);
}

export const rangeFirst = (G: SongJinnGame): boolean => {
    return G.combat.song.combatCard.includes(SongBaseCardID.S37) ||
        (ciSongGenerals(G).includes(SongGeneral.WuJie) &&
            ciSongTroop(G).u.reduce(accumulator) < ciJinnTroop(G).u.reduce(accumulator));
}

export const canRoundTwo = (G: SongJinnGame): boolean => {
    const log = [`canRoundTwo`];
    const ci = G.combat;
    log.push(`|${ci.type}`);
    const atkPid = ctr2pid(ci.atk);
    const defPid = ctr2pid(ciDefCtr(G));
    const atkPub = pid2pub(G, atkPid);
    const defPub = pid2pub(G, defPid);
    if (ci.roundTwo) {
        return false;
    }
    if (atkPub.military > defPub.military) {
        log.push(`|${atkPub.military}>${defPub.military}`);
        logger.debug(`${G.matchID}|${log.join('')}`);
        return true;
    } else {
        log.push(`|${atkPub.military}<=${defPub.military}`);

        if (ci.atk === Country.SONG && ci.song.combatCard.includes(SongBaseCardID.S36)) {
            log.push(`|yueJiaJun`);
            logger.debug(`${G.matchID}|${log.join('')}`);
            return true;
        }
        if (ci.atk === Country.SONG && ciAtkGenerals(G).includes(SongGeneral.YueFei)) {
            log.push(`|yuefei`);
            logger.debug(`${G.matchID}|${log.join('')}`);
            return true;
        }
        if (ci.atk === Country.JINN && ciAtkGenerals(G).includes(JinnGeneral.WuZhu)) {
            log.push(`|wuzhu`);
            logger.debug(`${G.matchID}|${log.join('')}`);
            return true;
        }
        logger.debug(`${G.matchID}|${log.join('')}`);
        return false;
    }
}

export const ciAtkPid = (G: SongJinnGame): PlayerID => ctr2pid(G.combat.atk);
export const ciDefPid = (G: SongJinnGame): PlayerID => ctr2pid(ciDefCtr(G));
export const ciAtkCtr = (G: SongJinnGame): Country => {
    const ci = G.combat;
    return ci.atk === Country.JINN ? Country.JINN : Country.SONG;
}
export const ciDefCtr = (G: SongJinnGame): Country => {
    const ci = G.combat;
    return ci.atk === Country.SONG ? Country.JINN : Country.SONG;
}

export const ciCtrInfo = (G: SongJinnGame, ctr: Country): CountryCombatInfo => {
    const ci = G.combat;
    return ctr === Country.SONG ? ci.song : ci.jinn;
}
export const ciAtkInfo = (G: SongJinnGame): CountryCombatInfo => {
    const ci = G.combat;
    return ci.atk === Country.SONG ? ci.song : ci.jinn;
}
export const ciDefInfo = (G: SongJinnGame): CountryCombatInfo => {
    const ci = G.combat;
    return ci.atk === Country.SONG ? ci.jinn : ci.song;
}

export const ciJinnGeneralNames = (G: SongJinnGame): string[] => {
    const mapper = (j: General) => getGeneralNameByCountry(Country.JINN, j);
    return G.combat.atk === Country.JINN ? ciAtkGenerals(G).map(mapper) : ciDefGenerals(G).map(mapper);
}
export const ciSongGeneralNames = (G: SongJinnGame): string[] => {
    const mapper = (j: General) => getGeneralNameByCountry(Country.SONG, j);
    return G.combat.atk === Country.SONG ? ciAtkGenerals(G).map(mapper) : ciDefGenerals(G).map(mapper);
}

export const ciSongGenerals = (G: SongJinnGame): General[] => {
    return G.combat.atk === Country.SONG ? ciAtkGenerals(G) : ciDefGenerals(G);
}

export const ciJinnGenerals = (G: SongJinnGame): General[] => {
    return G.combat.atk === Country.JINN ? ciAtkGenerals(G) : ciDefGenerals(G);
}
export const ciAtkGenerals = (G: SongJinnGame): General[] => {
    return getPlaceGeneral(G, ciAtkPid(G), ciAtkTroop(G).p);
}
export const ciDefGenerals = (G: SongJinnGame): General[] => {
    return getPlaceGeneral(G, ciDefPid(G), ciDefTroop(G).p);
}
export const ciPlace = (G: SongJinnGame): TroopPlace => {
    const ci = G.combat;
    if (ci.region === null) {
        if (ci.city === null) {
            return RegionID.R02DaTonFu
        } else {
            return ci.city;
        }
    } else {
        return ci.region;
    }
}
export const ciDefTroop = (G: SongJinnGame): Troop => {
    const ci = G.combat;
    const p = ciPlace(G);
    let jt = getJinnTroopByPlace(G, p);
    let st = getSongTroopByPlace(G, p);
    if (ci.type === CombatType.SIEGE && ci.city !== null) {
        // @ts-ignore
        jt = getJinnTroopByPlace(G, ci.city);
        // @ts-ignore
        st = getSongTroopByPlace(G, ci.city);
    }
    return ci.atk === Country.SONG ? (jt === null ? ci.jinn.troop : jt) : (st === null ? ci.song.troop : st);
}

export const ciJinnTroop = (G: SongJinnGame): Troop => {
    return G.combat.atk === Country.JINN ? ciAtkTroop(G) : ciDefTroop(G);
}

export const ciSongTroop = (G: SongJinnGame): Troop => {
    return G.combat.atk === Country.SONG ? ciAtkTroop(G) : ciDefTroop(G);
}

export const ciAtkTroop = (G: SongJinnGame): Troop => {
    const p = ciPlace(G);
    const ci = G.combat;
    let jt = getJinnTroopByPlace(G, p);
    let st = getSongTroopByPlace(G, p);
    if (ci.type === CombatType.BREAKOUT && ci.city !== null) {
        // @ts-ignore
        jt = getJinnTroopByPlace(G, ci.city);
        // @ts-ignore
        st = getSongTroopByPlace(G, ci.city);
    }
    return ci.atk === Country.JINN ? (jt === null ? ci.jinn.troop : jt) : (st === null ? ci.song.troop : st);
}

export const optionToPlace = (p: string): TroopPlace | null => {
    const parsed = parseInt(p);
    if (isNaN(parsed)) {
        if (isMountainPassID(p as TroopPlace)) {
            // @ts-ignore
            return p as MountainPassID;
        } else {
            if (isCityID(p as TroopPlace)) {
                // @ts-ignore
                return p as CityID;
            } else {
                if (isNationID(p as TroopPlace)) {
                    // @ts-ignore
                    return p as NationID
                } else {
                    // @ts-ignore
                    return null;
                }
            }
        }
    } else {
        if (isRegionID(parsed)) {
            // @ts-ignore
            return parsed as RegionID;
        } else {
            return null;
        }
    }
}

export const placeToOption = (p: TroopPlace): string => {
    return p.toString();
}

export const confirmRespondLogText = (G: SongJinnGame, arg: string, ctr: Country) => {
    const ci = G.combat;
    if (ci.ongoing) {
        if (ci.phase === CombatPhase.JieYe) {
            return arg === 'yes' ? "选择接野" : "选择不接野";
        }
        if (ci.phase === CombatPhase.WeiKun) {
            return arg;
        }
        if (ci.phase === CombatPhase.MingJin) {
            const defCCI = ciDefInfo(G);
            if (ctr === ci.atk) {
                return arg;
            } else {
                if (canForceRoundTwo(G) && defCCI.choice !== BeatGongChoice.NO_FORCE_ROUND_TWO) {
                    return arg === "yes" ? "选择强制第二轮" : "选择不强制第二轮";
                } else {
                    return arg;
                }
            }
        }
    } else {
        const lastEvent = G.pending.events[G.pending.events.length - 1];
        if (lastEvent !== undefined) {
            switch (lastEvent) {
                case PendingEvents.XiJunQuDuan:
                    const place = optionToPlace(arg);
                    if (place === null) {
                        return `不放置西军曲端步兵`
                    } else {
                        return `在${placeToStr(place)}放置西军曲端步兵`
                    }
                case PendingEvents.ZhangZhaoZhiZheng:
                    if (arg === '选择降低宋内政') {
                        return arg;
                    } else {
                        // @ts-ignore
                        return `选择把${getGeneralNameByCountry(G, SJPlayer.P1, parseInt(arg))}移动到预备兵区`
                    }
                case PendingEvents.LoseCorruption:
                    if (arg === 'corruption') {
                        return "选择失去腐败国力"
                    } else {
                        return "选择失去正常国力";
                    }
                case PendingEvents.HuFuXiangBing:
                    if (arg === 'archer') {
                        return '选择消灭弓';
                    } else {
                        return '选择消灭步';
                    }
                case PendingEvents.MengAnMouKe:
                    if (arg === 'yes') {
                        return '选择降低殖民等级';
                    } else {
                        return '不降低殖民等级';
                    }
                default:
                    return arg;
            }
        }
    }
    return arg === 'yes' ? "选择是" : "选择否";
}

export const confirmRespondChoices = (G: SongJinnGame, ctx: Ctx, pid: PlayerID) => {
    const retreatChoice = {
        label: BeatGongChoice.RETREAT.toString(),
        value: BeatGongChoice.RETREAT.toString(),
        disabled: false,
        hidden: false
    };
    const beatGongChoices = [

    ];
    const stalemateChoice = {
        label: BeatGongChoice.STALEMATE.toString(),
        value: BeatGongChoice.STALEMATE.toString(),
        disabled: false,
        hidden: false
    };
    const yesNoOption = [
        {label: "是", value: "yes", disabled: false, hidden: false},
        {label: "否", value: "no", disabled: false, hidden: false}
    ];
    const ci = G.combat;
    const siegeOrWei = [
        {label: "围困", value: "围困", disabled: false, hidden: false},
        {label: "攻城", value: "攻城", disabled: false, hidden: false}
    ];
    const huFuOption = [{
        label: "弓", value: "archer", disabled: false, hidden: false
    }, {
        label: "步", value: "infantry", disabled: false, hidden: false
    }];
    if (ci.ongoing) {
        if (ci.phase === CombatPhase.JieYe) {
            return yesNoOption
        }
        if (ci.phase === CombatPhase.WeiKun) {
            return siegeOrWei
        }
        if (ci.phase === CombatPhase.YunChou) {
            const lastEvent = G.pending.events[G.pending.events.length - 1];
            if (lastEvent !== undefined) {
                switch (lastEvent) {
                    case PendingEvents.HuFuXiangBing:
                        return huFuOption;
                    default:
                        return yesNoOption
                }
            }
        }
        if (ci.phase === CombatPhase.MingJin) {
            const ctr = pid2ctr(pid);
            const troop = ctr === ci.atk ? ciAtkTroop(G) : ciDefTroop(G);
            // 规则 8.4.6：没有任何符合条件的区域可以撤退时，这一方不能选撤退。
            const legalRetreat = getRetreatDsts(G, pid, troop.p).length > 0;
            if (ctr === ci.atk) {
                if (canRoundTwo(G)) {
                    beatGongChoices.push({
                        label: BeatGongChoice.CONTINUE,
                        value: BeatGongChoice.CONTINUE,
                        disabled: false,
                        hidden: false
                    },)
                }
                if (canStalemate(G)) {
                    beatGongChoices.push(stalemateChoice)
                }
                if (legalRetreat) {
                    beatGongChoices.push(retreatChoice);
                }
                return beatGongChoices;
            } else {
                if (canForceRoundTwo(G)) {
                    return yesNoOption;
                } else {
                    if (legalRetreat) {
                        beatGongChoices.push(retreatChoice);
                    }
                    beatGongChoices.push(stalemateChoice);
                    return beatGongChoices;
                }
            }
        }
    } else {
        const lastEvent = G.pending.events[G.pending.events.length - 1];
        if (lastEvent !== undefined) {
            switch (lastEvent) {
                case PendingEvents.XiJunQuDuan:
                    return provPlaces(G, ProvinceID.SHANXILIULU).map(p => {
                        return {
                            label: placeToStr(p), value: placeToOption(p), disabled: false, hidden: false
                        }
                    });
                case PendingEvents.MengAnMouKe:
                    return yesNoOption;
                case PendingEvents.FuHaiTaoSheng:
                    break;
                case PendingEvents.WeiQi:
                    // 提示玩家确认后进入选路（真正的选择在 weiQi stage 里）
                    return yesNoOption;

                case PendingEvents.HanFang:
                    return [
                        {label: "殖民", value: "殖民", disabled: false, hidden: false},
                        {label: "内政", value: "内政", disabled: false, hidden: false}
                    ];
                case PendingEvents.ZhangZhaoZhiZheng:
                    const choices = [
                        {label: "降低宋内政", value: "选择降低宋内政", disabled: false, hidden: false},
                    ]
                    getPresentGeneral(G, SJPlayer.P1).forEach(g => {
                        choices.push({
                            label: getGeneralNameByCountry(Country.SONG, g), value: g.toString(),
                            disabled: false, hidden: false
                        })
                    });
                    return choices;
                case PendingEvents.JiaBeng:
                    return [
                        {label: "降低金殖民", value: "选择降低金殖民", disabled: false, hidden: false},
                        {label: "降低金内政", value: "选择降低金内政", disabled: false, hidden: false},
                        {label: "降低金军事", value: "选择降低金军事", disabled: false, hidden: false}
                    ];
                case PendingEvents.LoseCorruption:
                    return [
                        {label: "腐败国力", value: "corruption", disabled: false, hidden: false},
                        {label: "普通国力", value: "normal", disabled: false, hidden: false},
                    ]
                case PendingEvents.BingShi:
                    const cards = G.song.discard;
                    if (cards.length > 0) {
                        const name = sjCardById(cards[cards.length - 1]).name
                        return [
                            {label: name, value: name, disabled: false, hidden: false}
                        ]
                    } else {
                        return yesNoOption;
                    }
                case PendingEvents.MergeORSiege:
                    return siegeOrWei;
                case PendingEvents.HuFuXiangBing:
                    return huFuOption;
                default:
                    return yesNoOption;
            }
        }
    }
    return yesNoOption;
}

export const confirmRespondText = (G: SongJinnGame, ctx: Ctx, pid: PlayerID) => {
    const ctr = pid2ctr(pid);
    const ci = G.combat;

    if (ci.ongoing) {
        switch (ci.phase) {
            case CombatPhase.JieYe:
                return "是否接野？"
            case CombatPhase.WeiKun:
                return "对手不接野战 围困还是攻城"
            case CombatPhase.YunChou:
                const lastEvent = G.pending.events[G.pending.events.length - 1];
                if (lastEvent !== undefined) {
                    switch (lastEvent) {
                        case PendingEvents.HuFuXiangBing:
                            return "请选择消灭步或者弓";
                    }
                }
                break;
            case CombatPhase.YuanCheng:
                break;
            case CombatPhase.ZhuDuiShiY:
                break;
            case CombatPhase.ZhuDuiShiJFSong:
                break;
            case CombatPhase.YuanChengDamage:
                break;
            case CombatPhase.WuLin:
                break;
            case CombatPhase.JiaoFeng:
                break;
            case CombatPhase.JiaoFengDamage:
                break;
            case CombatPhase.MingJin:
                if (ctr === ci.atk) {
                    return "是否选择继续作战";
                } else {
                    if (
                        canForceRoundTwo(G)
                    ) {
                        return "选择是否强制第二轮";
                    } else {
                        return "是否选择坚守";
                    }
                }
        }
    } else {
        const lastEvent = G.pending.events[G.pending.events.length - 1];
        if (lastEvent !== undefined) {
            switch (lastEvent) {
                case PendingEvents.XiJunQuDuan:
                    return "选择放置西军曲端步兵的地点"
                case PendingEvents.MengAnMouKe:
                    return "是否降低殖民等级？"
                case PendingEvents.HanFang:
                    return "请选择提升内政或者殖民";
                case PendingEvents.HuFuXiangBing:
                    return "请选择消灭步或者弓";
                case PendingEvents.JiaBeng:
                    return "请选择降低金内政，军事或者殖民";
                case PendingEvents.ZhangZhaoZhiZheng:
                    return "请选择降低宋内政，或者移动一个宋将到预备区";
                case PendingEvents.WeiQi:
                    return "确认后由宋国选择要移除的齐控制标志";
                case PendingEvents.FuHaiTaoSheng:
                    return "请选择是否移除浮海逃生移动皇帝";
                case PendingEvents.BingShi:
                    return "展示弃牌";
                case PendingEvents.MergeORSiege:
                    return "继续围困还是会战攻城";
                case PendingEvents.LoseCorruption:
                    return '请选择丢失的国力';
                default:
                    return "是否确认";
            }
        }
    }
    return "是否确认";
}

/**
 * 编制上限裁剪（7.1.2 / 7.4.4）在进军/移动里只写进 pending.trim，若当时还有战斗
 * 或确认提示在跑，就要等流程恢复后再切 trim stage。这里负责补切：一旦还有战斗
 * 或待结算事件就不动，返回 false 让调用方保留 endStage。
 */
export const flushPendingTrim = (G: SongJinnGame, ctx: Ctx): boolean => {
    const trim = G.pending.trim;
    if (trim === null) {
        return false;
    }
    if (G.combat.ongoing || G.pending.events.length > 0) {
        return false;
    }
    changePlayerStage(G, ctx, 'trim', trim.pid);
    logger.debug(`${G.matchID}|flushPendingTrim|trim|p${trim.pid}`);
    return true;
}

/**
 * 规则 10.3.4：围困解除后，原先被围困的军团自动和解围军团的剩余部队组成一个
 * 新的军团。实现上把城内守军转回城市所在的野外区域，再和该区域里的本方部队
 * 合并成一个军团（同地只会留下一个军团）。
 */
const mergeBesiegedIntoField = (G: SongJinnGame, ctr: Country, region: RegionID) => {
    const log = [`mergeBesiegedIntoField|${ctr}|${placeToStr(region)}`];
    const pub = ctr2pub(G, ctr);
    const city = getRegionById(region).city;
    if (city === null) {
        log.push(`|noCity`);
        logger.debug(`${G.matchID}|${log.join('')}`);
        return;
    }
    const inCity = pub.troops.filter(t => t.p === city);
    const inField = pub.troops.filter(t => t.p === region);
    log.push(`|${inCity.length}city|${inField.length}field`);
    if (inCity.length === 0 || inField.length === 0) {
        // 只有一方在场：守军转回野外区域即可，不需要合并
        inCity.forEach(t => {
            t.p = region;
            t.c = city;
        });
        logger.debug(`${G.matchID}|${log.join('')}`);
        return;
    }
    const field = inField[0];
    inCity.forEach(t => {
        for (let i = 0; i < field.u.length; i++) {
            field.u[i] = (field.u[i] ?? 0) + (t.u[i] ?? 0);
        }
        pub.troops.splice(pub.troops.indexOf(t), 1);
    });
    field.c = city;
    log.push(`|merged|${JSON.stringify(field)}`);
    logger.debug(`${G.matchID}|${log.join('')}`);
}

export function endCombat(G: SongJinnGame, ctx: Ctx) {
    const log = [`endCombat`];
    const c = G.combat;
    // 这场战斗到底有没有打起来（清空 combat 之前先记住，围困解除的结算要用）
    const ongoing = c.ongoing;
    c.ongoing = false;
    log.push(`|${c.song.combatCard}c.song.combatCard`);
    log.push(`|${G.song.discard}G.song.discard`);

    c.song.combatCard.forEach(cid => {
        if (c.song.combatCard.includes(cid)) {
            c.song.combatCard.splice(c.song.combatCard.indexOf(cid), 1);
        }
        G.song.discard.push(cid);
    });


    log.push(`|${c.jinn.combatCard}c.song.combatCard`);
    log.push(`|${G.jinn.discard}G.song.discard`);
    c.jinn.combatCard.forEach(cid => {
        if (c.jinn.combatCard.includes(cid)) {
            c.jinn.combatCard.splice(c.jinn.combatCard.indexOf(cid), 1);
        }
        G.jinn.discard.push(cid);
    })
    log.push(`|${c.jinn.combatCard}combatCard`);
    log.push(`|${G.jinn.discard}G.jinn.discard`);
    // 规则 10.3.4 / 10.3.3：解围或突围把围城军消灭（或使它撤退）后，围困解除，
    // 原先被围困的军团恢复为「既在城内也在野外区域」，与解围军剩余部队并队。
    if (
        ongoing
        && (c.type === CombatType.RESCUE || c.type === CombatType.BREAKOUT)
        && c.region !== null
    ) {
        // 围城军仍留在区域里（例如它撤退了）就意味着围困未解除。解围战斗里围城方
        // 是防守方，突围战斗里围城方是防守方（突围军才是进攻方），两者都取 def。
        if (!ctr2pub(G, ciDefCtr(G)).troops.some(t => t.p === c.region)) {
            log.push(`|siege|lifted`);
            mergeBesiegedIntoField(G, ciAtkCtr(G), c.region);
        }
    }
    G.combat = emptyCombatInfo();
    log.push(`|${JSON.stringify(c)}`);
    if (G.pending.events.length === 0) {
        if (flushPendingTrim(G, ctx)) {
            log.push(`|pending|trim`);
        } else {
            log.push(`|no|pneding|endStage`);
            eventsOf(ctx).endStage();
        }
    } else {
        log.push(`|${JSON.stringify(G.pending.events)}|G.pending.events`);
    }
    // console.trace(`${G.matchID}|${log.join('')}`);
    logger.debug(`${G.matchID}|${log.join('')}`);
}

export const canQiXing = (r: RegionID) => {
    const reg = getRegionById(r);
    return reg.terrain === TerrainType.HILLS || reg.terrain === TerrainType.FLATLAND
}

export const isQiXing = (t: Troop) => {
    if (t.g === Country.SONG) {
        return (t.u[2] > 0 || t.u[5] > 0)
            && t.u[0] === 0
            && t.u[1] === 0
            && t.u[3] === 0;
    } else {
        return t.u[1] > 0 || t.u[2] > 0
            && t.u[0] === 0
            && t.u[3] === 0
            && t.u[5] === 0
            && t.u[6] === 0;
    }
}

export const canStalemate = (G: SongJinnGame): boolean => {
    const ci = G.combat;
    if (ci.pass !== null) {
        return false;
    } else {
        if (ci.type === CombatType.RESCUE) {
            return false;
        } else {
            return true;
        }
    }
}

export const heYiCities = (G: SongJinnGame) => {
    const log = [`heYiCities`];
    let minColonizeLevel = 10;
    G.song.cities.forEach(c => {
        const colonizeLevel = getCityById(c).colonizeLevel;
        if (colonizeLevel < minColonizeLevel) {
            minColonizeLevel = colonizeLevel;
            log.push(`|${minColonizeLevel}minColonizeLevel`);
        }
    })
    log.push(`|${minColonizeLevel}minColonizeLevel`);
    const cityIDS = G.song.cities.filter(c => getCityById(c).colonizeLevel === minColonizeLevel);
    log.push(`|${cityIDS}`);
    logger.debug(`${G.matchID}|${log.join('')}`);
    return cityIDS;
}

export function startCombat(
    G: SongJinnGame, ctx: Ctx,
    attacker: Country, p: TroopPlace
) {
    const log = [`startCombat|${attacker}atk|${placeToStr(p)}`];
    const c = G.combat;
    if (c.ongoing) {
        log.push(`|cannot start while on going`);
        logger.debug(`${G.matchID}|${log.join('')}`);
        return;
    }
    G.combat.ongoing = true;
    c.atk = attacker;
    const atkId = ctr2pid(attacker);
    const defId = ctr2pid(oppoCtr(attacker));
    let atkTroop = getTroopByCountryPlace(G, c.atk, p);
    let defTroop = getTroopByCountryPlace(G, ciDefCtr(G), p);
    if (isCityID(p)) {
        log.push(`|isCity`);
        // @ts-ignore
        let atkCityTroop = getTroopByCountryCity(G, c.atk, p);
        // @ts-ignore
        let defCityTroop = getTroopByCountryCity(G, ciDefCtr(G), p);
        log.push(`|place|city`);
        if (atkCityTroop !== null) {
            log.push(`|${getSimpleTroopText(G, atkCityTroop)}|atkCityTroop`);
            if (atkCityTroop.p === atkCityTroop.c) {
                log.push(`|breakout`);
                c.type = CombatType.BREAKOUT;
                atkTroop = atkCityTroop;
                // @ts-ignore
                defTroop = getTroopByCountryPlace(G, ciDefCtr(G), getCityById(p).region);
            }
        }
        if (defCityTroop !== null) {
            log.push(`|${getSimpleTroopText(G, defCityTroop)}|defCityTroop`);
            if (defCityTroop.p === defCityTroop.c) {
                defTroop = defCityTroop;
                // @ts-ignore
                atkTroop = getTroopByCountryPlace(G, c.atk, getCityById(p).region);
                log.push(`|siege`);
                c.type = CombatType.SIEGE;
            }
        }
        if (atkTroop === null && defTroop === null) {
            log.push(`|error|one troop missing`);
            endCombat(G, ctx);
            logger.debug(`${G.matchID}|${log.join('')}`);
            return;
        }
    } else {
        if (isMountainPassID(p)) {
            log.push(`|pass`);
            c.pass = p;
        }
    }
    if (atkTroop !== null) {
        log.push(`|${getSimpleTroopText(G, atkTroop)}atkTroop`);
    }
    if (defTroop !== null) {
        log.push(`|${getSimpleTroopText(G, defTroop)}defTroop`);
    }
    const st = c.atk === Country.SONG ? atkTroop : defTroop;
    if (st !== null) {
        c.song.troop = st;
        if (isRegionID(st.p)) {
            c.region = st.p;
        }
        c.city = st.c;
    } else {
        log.push(`|error|no song troop`);
        endCombat(G, ctx);
        logger.debug(`${G.matchID}|${log.join('')}`);
        return;
    }
    const jt = c.atk === Country.JINN ? atkTroop : defTroop;
    if (jt !== null) {
        c.jinn.troop = jt;
    } else {
        log.push(`|error|no jinn troop`);
        endCombat(G, ctx);
        logger.debug(`${G.matchID}|${log.join('')}`);
        return;
    }
    log.push(`|${atkId}atkId`);
    log.push(`|${defId}defId`);
    if (isNationID(p)) {
        log.push(`|cannot|combat|in|nation|endCombat`);
        endCombat(G, ctx);
        logger.debug(`${G.matchID}|${log.join('')}`);
        return;
    } else {
        if (isRegionID(p)) {
            log.push(`|isRegion`);
            const reg = getRegionById(p);
            if (reg.city === null) {
                log.push(`|noCityField`);
                c.type = CombatType.FIELD;
                changePlayerStage(G, ctx, 'combatCard', G.order[0]);
            } else {
                const atkCityTroop = getTroopByCityCountry(G, reg.city, ciAtkCtr(G));
                if (atkCityTroop !== null) {
                    log.push(`|${JSON.stringify(atkCityTroop)}|atkCityTroop`);
                    log.push(`|${getSimpleTroopText(G, atkCityTroop)}|atkCityTroop`);
                    c.type = CombatType.RESCUE;
                    changePlayerStage(G, ctx, 'combatCard', G.order[0]);
                } else {
                    log.push(`|city|ask|field`);
                    changePlayerStage(G, ctx, 'confirmRespond', defId);
                }
            }
        } else {
            if (isMountainPassID(p)) {
                log.push(`|mountainPass|cc`);
                c.type = CombatType.SIEGE;
                changePlayerStage(G, ctx, 'combatCard', G.order[0]);
            } else {
                if (isCityID(p)) {
                    log.push(`|cc`);
                    changePlayerStage(G, ctx, 'combatCard', G.order[0]);
                }
            }
        }
    }
    logger.debug(`${G.matchID}|${log.join('')}`);
}

export function damageTaken(G: SongJinnGame, ctx: Ctx) {
    const log = [`damageTaken`];
    const ci = G.combat;
    const atkEn = troopEndurance(G, ciAtkTroop(G));
    const defEn = troopEndurance(G, ciDefTroop(G));
    log.push(`|${JSON.stringify(atkEn)}|atkEn`);
    log.push(`|${JSON.stringify(defEn)}|defEn`);
    log.push(`|${ci.phase}|ci.phase`);
    if (ci.ongoing) {
        if (atkEn === 0 && defEn === 0) {
            log.push(`|原地对峙`);
            endCombat(G, ctx);
            logger.debug(`${G.matchID}|${log.join('')}`);
            return
        } else {
            if (atkEn === 0) {
                log.push(`|rmAtk`);
                removeZeroTroop(G, ctx, ciAtkTroop(G));
                logger.debug(`${G.matchID}|${log.join('')}`);
                return;
            } else {
                if (defEn === 0) {
                    log.push(`|rmDef`);
                    removeZeroTroop(G, ctx, ciDefTroop(G));
                    logger.debug(`${G.matchID}|${log.join('')}`);
                    return;
                } else {
                    log.push(`|continueCombat`);
                    continueCombat(G, ctx);
                    logger.debug(`${G.matchID}|${log.join('')}`);
                    return;
                }
            }
        }
    } else {
        log.push(`|not|in|combat|error`);
    }
    logger.debug(`${G.matchID}|${log.join('')}`);
}

export function zhuDuiShiJiaoFeng2(G: SongJinnGame, ctx: Ctx) {
    const log = [`zhuDuiShiJiaoFeng2`];
    const ci = G.combat;
    log.push(`|${ci.phase}|ci.phase`);
    ci.phase = CombatPhase.ZhuDuiShiJ2;
    log.push(`|${ci.phase}|ci.phase`);
    const jinnStr = getMeleeStr(G, ciJinnTroop(G));
    const songStr = getMeleeOnlyStr(G, ciSongTroop(G));
    log.push(`|${jinnStr}|jinnStr`);
    log.push(`|${songStr}|songStr`);
    rollDiceByPid(G, ctx, SJPlayer.P1, songStr);
    rollDiceByPid(G, ctx, SJPlayer.P2, jinnStr);
    changePlayerStage(G, ctx, 'takeDamage', G.order[0]);
    logger.debug(`${G.matchID}|${log.join('')}`);
}

export function zhuDuiShiJiaoFengSong(G: SongJinnGame, ctx: Ctx) {
    const log = [`zhuDuiShiJiaoFeng`];
    const ci = G.combat;
    log.push(`|${ci.phase}|ci.phase`);
    ci.phase = CombatPhase.ZhuDuiShiJFSong;
    log.push(`|${ci.phase}|ci.phase`);
    const strength = getRangeStrength(G, ciSongTroop(G));
    log.push(`|${strength}|strength`);
    rollDiceByPid(G, ctx, SJPlayer.P1, strength);
    log.push(`|${ci.jinn.damageLeft}|ci.jinn.damageLeft`);
    if (ci.jinn.damageLeft === 0) {
        log.push(`|zhuDuiShiJiaoFeng2`);
        zhuDuiShiJiaoFeng2(G, ctx);
    } else {
        log.push(`|takeDamage`);
        changePlayerStage(G, ctx, 'takeDamage', SJPlayer.P2);
    }
    logger.debug(`${G.matchID}|${log.join('')}`);
}

export function zhuDuiShiYuanCheng(G: SongJinnGame, ctx: Ctx) {
    const log = [`zhuDuiShiYuanCheng`];
    const ci = G.combat;
    log.push(`|${ci.phase}|ci.phase`);
    ci.phase = CombatPhase.ZhuDuiShiY;
    log.push(`|${ci.phase}|ci.phase`);
    let strength;
    if (ci.type === CombatType.SIEGE) {
        if (ci.atk === Country.JINN) {
            strength = getDefendCityRangeStr(G, ciSongTroop(G));
        } else {
            strength = getSiegeRangeStr(G, ciSongTroop(G));
        }
    } else {
        strength = getRangeStrength(G, ciSongTroop(G))
    }
    rollDiceByPid(G, ctx, SJPlayer.P1, strength);
    log.push(`|${ci.jinn.damageLeft}|ci.jinn.damageLeft`);
    if (ci.jinn.damageLeft === 0) {
        log.push(`|zhuDuiShiYuanChengJinn`);
        zhuDuiShiYuanChengJinn(G, ctx);
    } else {
        log.push(`|takeDamage`);
        changePlayerStage(G, ctx, 'takeDamage', SJPlayer.P2);
    }
    logger.debug(`${G.matchID}|${log.join('')}`);
}

export function zhuDuiShiYuanChengJinn(G: SongJinnGame, ctx: Ctx) {
    const log = [`zhuDuiShiYuanChengJinn`];
    const ci = G.combat;
    log.push(`|${ci.phase}|ci.phase`);
    let strength;
    if (ci.type === CombatType.SIEGE) {
        if (ci.atk === Country.JINN) {
            strength = getSiegeRangeStr(G, ciJinnTroop(G));
        } else {
            strength = getDefendCityRangeStr(G, ciJinnTroop(G));
        }
    } else {
        strength = getRangeStrength(G, ciJinnTroop(G))
    }
    log.push(`|${strength}|strength`);
    rollDiceByPid(G, ctx, SJPlayer.P2, strength);
    log.push(`|${ci.song.damageLeft}|ci.song.damageLeft`);
    changePlayerStage(G, ctx, 'takeDamage', SJPlayer.P1)
    logger.debug(`${G.matchID}|${log.join('')}`);
}

export function continueCombat(G: SongJinnGame, ctx: Ctx) {
    const log = [`continueCombat`];
    const ci = G.combat;
    log.push(`|${ci.phase}|ci.phase`);
    if (ci.ongoing) {
        switch (ci.phase) {
            case CombatPhase.JieYe:
            case CombatPhase.WeiKun:
            case CombatPhase.YunChou:
                if (rangeFirst(G)) {
                    log.push(`|zhuDuiShiYuanCheng`);
                    zhuDuiShiYuanCheng(G, ctx);
                } else {
                    log.push(`|yuanCheng`);
                    yuanCheng(G, ctx);
                }
                break;
            case CombatPhase.ZhuDuiShiY:
            case CombatPhase.YuanCheng:
                if (hasGeneral(G, G.combat.song.troop, SongGeneral.WuLin)) {
                    log.push(`|wuLin`);
                    wuLin(G, ctx);
                } else {
                    if (rangeFirst(G)) {
                        log.push(`|zhuDuiShiJiaoFengSong`);
                        zhuDuiShiJiaoFengSong(G, ctx);
                    } else {
                        log.push(`|jiaoFeng`);
                        jiaoFeng(G, ctx);
                    }
                }
                break;
            case CombatPhase.WuLin:
                if (rangeFirst(G)) {
                    log.push(`|zhuDuiShiJiaoFengSong`);
                    zhuDuiShiJiaoFengSong(G, ctx);
                } else {
                    log.push(`|交锋`);

                    jiaoFeng(G, ctx);
                }
                break;
            case CombatPhase.ZhuDuiShiJFSong:
                log.push(`|驻队矢交锋2`);
                zhuDuiShiJiaoFeng2(G, ctx);
                break;
            case CombatPhase.ZhuDuiShiJ2:
            case CombatPhase.JiaoFeng:
                log.push(`|mingJin`);
                mingJin(G, ctx);
                break;
            case CombatPhase.MingJin:
                log.push(`|endCombat`);
                endCombat(G, ctx);
                break;
        }
    } else {
        log.push(`|error|not|ongoing`);
    }
    // console.trace(`${G.matchID}|${log.join('')}`);
    logger.debug(`${G.matchID}|${log.join('')}`);
}

export function weiKunTroop(G: SongJinnGame, t: Troop) {
    const log = [`weiKunTroop${JSON.stringify(t)}`];
    const pub = pid2pub(G, ctr2pid(t.g));
    const troops = pub.troops.filter(tr => tr.p === t.p);
    if (troops.length > 0) {
        if (troops.length > 1) {
            log.push(`|more than one error`);
        } else {
            const city = troops[0].c;
            if (city !== null) {
                troops[0].p = city;
                log.push(`|${JSON.stringify(troops)}troops`);
            } else {
                if (G.combat.city !== null) {
                    troops[0].p = G.combat.city
                    log.push(`|${JSON.stringify(troops)}troops`);
                } else {
                    log.push(`|no city|no combat city | cannot wei kun|error`);
                }
            }
        }
    } else {
        log.push(`|cannot find troop`);
    }
    logger.debug(`${G.matchID}|${log.join('')}`);
}

export const provPlaces = (G: SongJinnGame, prov: ProvinceID): TroopPlace[] => {
    const log = [`provPlaces`];
    const province = getProvinceById(prov);
    const result: TroopPlace[] = [...province.capital, ...province.other, ...province.regions];
    switch (prov) {
        case ProvinceID.SHANXILIULU:
            result.push(MountainPassID.TongGuan);
            result.push(MountainPassID.WuGuan);
            result.push(MountainPassID.DaSanGuan);
            break;
        case ProvinceID.CHUANSHANSILU:
            result.push(MountainPassID.DaSanGuan);
            result.push(MountainPassID.JianMenGuan);
            break;
        case ProvinceID.JINGXILIANGLU:
            result.push(MountainPassID.TongGuan);
            result.push(MountainPassID.WuGuan);
            break;
        case ProvinceID.XIJINGLU:
        case ProvinceID.BEIJINGLU:
            result.push(MountainPassID.JuYongGuan);
            break;
    }
    log.push(`|${JSON.stringify(result)}|result`);
    logger.warn(`${G.matchID}|${log.join('')}`);
    return result;
}

export function troopCanSiege(G: SongJinnGame, t: Troop) {
    let b: boolean;
    oppoPub(G, ctr2pid(t.g));
    const log = [`troopCanSiege|${JSON.stringify(t)}`];
    if (isRegionID(t.p)) {
        const fieldOpTroop = getOpponentPlaceTroopByCtr(G, t.g, t.p);
        if (fieldOpTroop !== null) {
            log.push(`|stalemate|false`);
            b = false;
        } else {
            // @ts-ignore
            const city = getRegionById(t.p).city;
            if (city === null) {
                log.push(`|noCity`);
                b = false;
            } else {
                const cityOpTroop = getTroopByCountryCity(G, oppoCtr(t.g), city);
                if (cityOpTroop !== null) {
                    log.push(`|hasOpTroop`);
                    b = true;
                } else {
                    log.push(`|noOpTroop`);
                    b = false;
                }
            }
        }
    } else {
        log.push(`|notRegion`);
        b = false;
    }
    logger.warn(`${G.matchID}|${log.join('')}`);
    return b;
}

export function troopIsWeiKun(G: SongJinnGame, t: Troop) {
    const b = t.p === t.c;
    logger.warn(`${G.matchID}|troopIsWeiKun${JSON.stringify(t)}|${b}`);
    return b;
}

export function troopIsArmy(G: SongJinnGame, _ctx: Ctx, troop: Troop) {
    return troopEndurance(G, troop) !== 0;
}

export function getWuLinDice(G: SongJinnGame, t: Troop): number {
    return Math.max(t.u[0], t.u[1]);
}

export function getGeneralCCRange(G: SongJinnGame, t: Troop): number {
    const log = [`getGeneralCCRange`];
    const ci = G.combat;
    let mod = 0;
    const generals = getPlaceCountryGeneral(G, t.g, t.p);
    const unitCount = t.u.reduce(accumulator);
    log.push(`|${unitCount}unitount`);
    if (t.g === Country.JINN) {
        if (generals.includes(JinnGeneral.WuZhu) && ci.atk === Country.JINN) {
            log.push(`|wuZhuAtk`);
            mod += 2;
            log.push(`|${mod}mod`);
        }
    } else {
        if (generals.includes(SongGeneral.LiXianZhong)) {
            log.push(`|LiXianZhong`);
            mod += t.u[2];
            log.push(`|${mod}mod`);
        }
        if (generals.includes(SongGeneral.WuLin) && ci.atk === Country.SONG) {
            log.push(`|wuLinAtk`);
            mod += unitCount;
            log.push(`|${mod}mod`);
        }
        if (generals.includes(SongGeneral.WuJie) && ci.atk === Country.JINN) {
            log.push(`|wuJieDef`);
            mod += unitCount;
            log.push(`|${mod}mod`);
        }
    }
    logger.warn(`${G.matchID}|${log.join('')}`);
    return mod;
}

export function getRangeStrength(G: SongJinnGame, t: Troop): number {
    const log = [`getRangeStrength`];
    const unitStrength = troopRange(G, t);
    log.push(`|${unitStrength}unitStrength`);
    const genCCModifier = getGeneralCCRange(G, t);
    log.push(`|${genCCModifier}generalStr`);
    let total = unitStrength + genCCModifier;
    // 规则 8.4.3 c：宋军作为进攻方时按当前政策等级修正总战斗力
    if (t.g === G.combat.atk && t.g === Country.SONG) {
        const policy = getPolicy(G);
        log.push(`|policy${policy}`);
        total += policy;
        log.push(`|total${total}`);
    }
    // 规则 8.4.3 d：下限修正放在政策之后——只要有远程部队就至少 1 点战斗力
    if (unitStrength > 0) {
        if (total <= 0) {
            total = 1;
            log.push(`|to1`);
        }
    } else {
        if (total <= 0) {
            total = 0;
            log.push(`|to0`);
        }
    }
    logger.warn(`${G.matchID}|${log.join('')}`);
    return total;
}

export function getCityDefByTroop(G: SongJinnGame, t: Troop): number {
    const log = [`getCityDefByTroop`];
    let def = 0;
    if (isCityID(t.p)) {
        // @ts-ignore
        def = getCityDefence(G, t.p);
    } else {
        if (isRegionID(t.p)) {
            // @ts-ignore
            const cid = getRegionById(t.p).city;
            log.push(`|${cid}|cid`);
            if (cid !== null) {
                def = getCityDefence(G, cid);
            } else {
                log.push(`|noCity0`);
            }
        } else {
            if (isMountainPassID(t.p)) {
                def = 2
                log.push(`|pass2`);
            } else {
                log.push(`|notRegion|notMountainPass0`);
            }
        }
    }
    logger.warn(`${G.matchID}|${log.join('')}`);
    return def;
}

export function getSiegeMeleeStr(G: SongJinnGame, t: Troop): number {
    const log = [`getSiegeMeleeStr`];
    const ci = G.combat
    const fromUnit = troopSiegeMelee(G, t);
    log.push(`|${fromUnit}|fromUnit`);
    const genCCModifier = getGeneralCCMelee(G, t);
    log.push(`|${genCCModifier}genCCMod`);
    let total = fromUnit + genCCModifier;
    log.push(`|${total}|total`);
    if (t.g === ci.atk && t.g === Country.SONG) {
        total += getPolicy(G);
        log.push(`|${total}|after|policy`);
    }
    if (fromUnit > 0) {
        if (total <= 0) {
            total = 1;
            log.push(`|to1`);
        }
    } else {
        if (total < 0) {
            total = 0;
            log.push(`|to0`);
        }
    }
    log.push(`|${total}|final`);
    logger.warn(`${G.matchID}|${log.join('')}`);
    return total;
}


export function unitsMeleeOnlyStr(G: SongJinnGame, troop: Troop): number[] {
    const log = [`unitsMeleeOnlyStr`];
    const terrainType = getTerrainTypeByTroop(troop);
    const isSwampRampart = checkSwampRampart(troop.p);
    log.push(`|terrain${terrainType}`);
    log.push(`|${isSwampRampart}isSwampRampart`);
    let unitMeleeOnly = [0];
    if (troop.g === Country.SONG) {
        switch (terrainType) {
            case TerrainType.FLATLAND:
                unitMeleeOnly = [1, 0, 3, 0, 0, 0];
                break;
            case TerrainType.HILLS:
                unitMeleeOnly = [1, 0, 2, 0, 0, 0];
                break;
            case TerrainType.MOUNTAINS:
                unitMeleeOnly = [1, 0, 1, 0, 0, 0];
                break;
            case TerrainType.SWAMP:
                unitMeleeOnly = [1, 0, 1, 2, 0, 0];
                break;
            case TerrainType.RAMPART:
                unitMeleeOnly = [1, 0, 1, 0, 0, 0];
                break;
        }
        if (G.events.includes(ActiveEvents.ShenBiGong)) {
            unitMeleeOnly[1] = 2;
        }
    } else {
        log.push(`|not|reachable`);
        switch (terrainType) {
            case TerrainType.FLATLAND:
                unitMeleeOnly = [1, 0, 3, 0, 0, 1, 1];
                break;
            case TerrainType.HILLS:
                unitMeleeOnly = [1, 0, 2, 0, 0, 1, 1];
                break;
            case TerrainType.MOUNTAINS:
                unitMeleeOnly = [1, 0, 1, 0, 0, 1, 1];
                break;
            case TerrainType.SWAMP:
                unitMeleeOnly = [1, 0, 1, 2, 0, 1, 1];
                break;
            case TerrainType.RAMPART:
                unitMeleeOnly = [1, 0, 2, 0, 0, 0, 0];
                break;
        }
    }
    logger.warn(`${G.matchID}|${log.join('')}`);
    return unitMeleeOnly;
}

export function troopMeleeOnlyStr(G: SongJinnGame, t: Troop): number {
    const log = [`troopMeleeOnlyStr`];
    let meleeOnly = 0;
    const units = unitsMeleeOnlyStr(G, t);
    log.push(`|${JSON.stringify(units)}|units`);
    units.forEach((s, idx) => meleeOnly += s * t.u[idx]);
    log.push(`|${meleeOnly}|meleeOnly`);
    logger.debug(`${G.matchID}|${log.join('')}`);
    return meleeOnly;
}

export function getMeleeOnlyStr(G: SongJinnGame, t: Troop): number {
    const log = [`getMeleeOnlyStr`];
    const fromUnit = troopMeleeOnlyStr(G, t);
    const genCCModifier = getGeneralCCMelee(G, t);
    const ci = G.combat;
    log.push(`|${genCCModifier}generalStr`);
    let total = fromUnit + genCCModifier;

    if (t.g === ci.atk && t.g === Country.SONG) {
        total += getPolicy(G);
        log.push(`|afterPolicy${total}`);
    }
    if (fromUnit > 0) {
        if (total <= 0) {
            total = 1;
            log.push(`|correctTo1`);
        }
    } else {
        if (total <= 0) {
            total = 0;
            log.push(`|correctTo0`);
        }
    }
    log.push(`|${total}|final`);
    logger.warn(`${G.matchID}|${log.join('')}`);
    return total;

}

export function getMeleeStr(G: SongJinnGame, t: Troop): number {
    const log = [`getMeleeStr`];
    const fromUnit = troopMelee(G, t);
    log.push(`|${fromUnit}|fromUnit`);
    const genCCModifier = getGeneralCCMelee(G, t);
    const ci = G.combat;
    log.push(`|${genCCModifier}generalStr`);
    let total = fromUnit + genCCModifier;

    if (t.g === ci.atk && t.g === Country.SONG) {
        const policy = getPolicy(G);
        log.push(`|policy${policy}`);
        total += policy;
        log.push(`|total${total}`);
    }

    if (fromUnit > 0) {
        log.push(`|unit>0`);
        if (total <= 0) {
            log.push(`|to1`);
            total = 1;
        }
    } else {
        log.push(`|unit=0`);
        if (total <= 0) {
            log.push(`|to0`);
            total = 0;
        }
    }
    log.push(`|${total}|total`);
    logger.warn(`${G.matchID}|${log.join('')}`);
    return total;
}

export function getGeneralCCMeleeOnly(G: SongJinnGame, t: Troop): number {
    const log = [`getGeneralCCMelee`];
    const ci = G.combat;
    let mod = 0;
    const cc = ciCtrInfo(G, t.g).combatCard;
    const terrainType = getTerrainTypeByTroop(t);
    if (cc.includes(SongBaseCardID.S12) && terrainType === TerrainType.FLATLAND) {
        log.push(`|ZhanChe`);
        mod += t.u[0];
        log.push(`|${mod}mod`);
    }
    const generals = getPlaceCountryGeneral(G, t.g, t.p);
    const unitCount = t.u.reduce(accumulator);
    log.push(`|${unitCount}unitount`);
    if (t.g === Country.JINN) {
        if (generals.includes(JinnGeneral.WuZhu) && ci.atk === Country.JINN) {
            log.push(`|wuZhuAtk`);
            mod += 2;
            log.push(`|${mod}mod`);
        }
    } else {
        if (generals.includes(SongGeneral.LiXianZhong)) {
            log.push(`|LiXianZhong`);
            mod += t.u[2];
            log.push(`|${mod}mod`);
        }
        if (generals.includes(SongGeneral.WuLin) && ci.atk === Country.SONG) {
            log.push(`|wuLinAtk`);
            mod += unitCount;
            log.push(`|${mod}mod`);
        }
        if (generals.includes(SongGeneral.WuJie) && ci.atk === Country.JINN) {
            log.push(`|wuJieDef`);
            mod += unitCount;
            log.push(`|${mod}mod`);
        }
    }
    logger.warn(`${G.matchID}|${log.join('')}`);
    return mod;
}

export function getGeneralCCMelee(G: SongJinnGame, t: Troop): number {
    const log = [`getGeneralCCMelee`];
    const ci = G.combat;
    let mod = 0;
    const cc = ciCtrInfo(G, t.g).combatCard;
    const terrainType = getTerrainTypeByTroop(t);
    if (cc.includes(SongBaseCardID.S12) && terrainType === TerrainType.FLATLAND) {
        log.push(`|ZhanChe`);
        mod += t.u[0];
        log.push(`|${mod}mod`);
    }
    const generals = getPlaceCountryGeneral(G, t.g, t.p);
    const unitCount = t.u.reduce(accumulator);
    log.push(`|${unitCount}unitCount`);
    if (t.g === Country.JINN) {

        if (generals.includes(JinnGeneral.WoLiBu)) {
            log.push(`|woLiBu`);
            mod += t.u[1] + t.u[2];
            log.push(`|${mod}mod`);
        }
        if (generals.includes(JinnGeneral.WuZhu) && ci.atk === Country.JINN) {
            log.push(`|wuZhuAtk`);
            mod += 2;
            log.push(`|${mod}mod`);
        }
    } else {
        if (generals.includes(SongGeneral.LiXianZhong)) {
            log.push(`|LiXianZhong`);
            mod += t.u[2];
            log.push(`|${mod}mod`);
        }
        if (generals.includes(SongGeneral.WuLin) && ci.atk === Country.SONG) {
            log.push(`|wuLinAtk`);
            mod += unitCount;
            log.push(`|${mod}mod`);
        }
        if (generals.includes(SongGeneral.WuJie) && ci.atk === Country.JINN) {
            log.push(`|wuJieDef`);
            mod += unitCount;
            log.push(`|${mod}mod`);
        }
    }
    logger.warn(`${G.matchID}|${log.join('')}`);
    return mod;
}

export function unitSiegeMeleeStr(G: SongJinnGame, troop: Troop) {
    const log = [`unitSiegeMeleeStr`];
    const terrainType = getTerrainTypeByTroop(troop);
    const isSwampRampart = checkSwampRampart(troop.p);
    let unitMelee: number[] = [];

    if (troop.g === Country.SONG) {
        switch (terrainType) {
            case TerrainType.FLATLAND:
                unitMelee = [1, 1, 1, 0, 0, 1];
                break;
            case TerrainType.HILLS:
                unitMelee = [1, 1, 1, 0, 0, 1];
                break;
            case TerrainType.MOUNTAINS:
                unitMelee = [1, 1, 1, 0, 0, 1];
                break;
            case TerrainType.SWAMP:
                unitMelee = [1, 1, 1, 1, 0, 1];
                break;
            case TerrainType.RAMPART:
                unitMelee = [1, 1, 1, 0, 0, 1];
                if (isSwampRampart) {
                    unitMelee[4] = 1;
                }
                break;
        }
    } else {
        switch (terrainType) {
            case TerrainType.FLATLAND:
                unitMelee = [1, 1, 1, 0, 1, 1, 1];
                break;
            case TerrainType.HILLS:
                unitMelee = [1, 1, 1, 0, 1, 1, 1];
                break;
            case TerrainType.MOUNTAINS:
                unitMelee = [1, 1, 1, 0, 1, 1, 1];
                break;
            case TerrainType.SWAMP:
                unitMelee = [1, 1, 1, 1, 1, 1, 1];
                break;
            case TerrainType.RAMPART:
                unitMelee = [1, 1, 1, 0, 1, 1, 1];
                break;
        }
    }
    log.push(`|${JSON.stringify(unitMelee)}|unitMelee`);
    logger.warn(`${G.matchID}|${log.join('')}`);
    return unitMelee;
}

export function unitMeleeStr(G: SongJinnGame, troop: Troop) {
    const log = [`unitMeleeStr`];
    const terrainType = getTerrainTypeByTroop(troop);
    const isSwampRampart = checkSwampRampart(troop.p);
    let unitMelee = [0];
    if (troop.g === Country.SONG) {
        switch (terrainType) {
            case TerrainType.FLATLAND:
                unitMelee = [1, 1, 3, 0, 0, 2];
                break;
            case TerrainType.HILLS:
                unitMelee = [1, 1, 2, 0, 0, 2];
                break;
            case TerrainType.MOUNTAINS:
                unitMelee = [1, 1, 1, 0, 0, 2];
                break;
            case TerrainType.SWAMP:
                unitMelee = [1, 2, 1, 2, 0, 2];
                break;
            case TerrainType.RAMPART:
                unitMelee = [1, 2, 1, 0, 3, 2];
                if (isSwampRampart) {
                    unitMelee[4] = 2;
                }
                break;
        }
        if (G.events.includes(ActiveEvents.ShenBiGong)) {
            unitMelee[1] = 2;
        }
    } else {
        switch (terrainType) {
            case TerrainType.FLATLAND:
                unitMelee = [1, 2, 3, 0, 0, 1, 1];
                break;
            case TerrainType.HILLS:
                unitMelee = [1, 2, 2, 0, 0, 1, 1];
                break;
            case TerrainType.MOUNTAINS:
                unitMelee = [1, 1, 1, 0, 0, 1, 1];
                break;
            case TerrainType.SWAMP:
                unitMelee = [1, 2, 1, 2, 0, 1, 1];
                break;
            case TerrainType.RAMPART:
                unitMelee = [1, 2, 2, 0, 0, 1, 1];
                break;
        }
    }
    logger.warn(`${G.matchID}|${log.join('')}`);
    return unitMelee;
}

export function unitRangeStr(G: SongJinnGame, troop: Troop) {
    const log = [`unitRangeStr`];
    const terrainType = getTerrainTypeByTroop(troop);
    const isSwampRampart = checkSwampRampart(troop.p);
    log.push(`|terrain${terrainType}`);
    log.push(`|${isSwampRampart}isSwampRampart`);
    let unitRanges: number[] = [];
    if (troop.g === Country.SONG) {
        switch (terrainType) {
            case TerrainType.FLATLAND:
                unitRanges = [0, 1, 0, 0, 0, 2];
                break;
            case TerrainType.HILLS:
                unitRanges = [0, 1, 0, 0, 0, 2];
                break;
            case TerrainType.MOUNTAINS:
                unitRanges = [0, 1, 0, 0, 0, 2];
                break;
            case TerrainType.SWAMP:
                unitRanges = [0, 2, 0, 2, 0, 2];
                break;
            case TerrainType.RAMPART:
                unitRanges = [0, 2, 0, 0, 3, 2];
                if (isSwampRampart) {
                    unitRanges[3] = 2;
                }
                break;
        }
        if (G.events.includes(ActiveEvents.ShenBiGong)) {
            log.push(`|shenBiGong`);
            unitRanges[1] = 2;
        }
    } else {
        switch (terrainType) {
            case TerrainType.FLATLAND:
                unitRanges = [0, 2, 0, 0, 0, 0, 0];
                break;
            case TerrainType.HILLS:
                unitRanges = [0, 2, 0, 0, 0, 0, 0];
                break;
            case TerrainType.MOUNTAINS:
                unitRanges = [0, 1, 0, 0, 0, 0, 0];
                break;
            case TerrainType.SWAMP:
                unitRanges = [0, 2, 0, 2, 0, 0, 0];
                break;
            case TerrainType.RAMPART:
                unitRanges = [0, 2, 0, 0, 0, 0, 0];
                if (isSwampRampart) {
                    unitRanges[3] = 2;
                }
                break;
        }
        if (G.events.includes(ActiveEvents.JianLiDaQi) && G.jinn.military >= 5) {
            log.push(`|qianQiQiRange`);
            unitRanges[5] = 1;
            unitRanges[6] = 1;
        }
    }
    log.push(`|${JSON.stringify(unitRanges)}unitRanges`);
    logger.warn(`${G.matchID}|${log.join('')}`);
    return unitRanges;
}

export function checkSwampRampart(place: TroopPlace,): boolean {
    // @ts-ignore
    return isCityID(place) && getRegionById(getCityById(place).region
    ).terrain === TerrainType.SWAMP;
}

export function troopRange(G: SongJinnGame, troop: Troop): number {
    const log = [`troopRange${JSON.stringify(troop)}`];
    let range = 0;

    let unitRanges: number[] = [];
    unitRanges = unitRangeStr(G, troop);
    log.push(`|${unitRanges}unitRanges`);
    troop.u.forEach((i, idx) => {
        range += i * unitRanges[idx]
    });
    log.push(`|range${range}`);
    logger.warn(`${G.matchID}|${log.join('')}`);
    return range;
}

export function getCityDefence(G: SongJinnGame, cid: CityID): number {
    const city = getCityById(cid);
    const log = [`getCityDefence${city.name}`];
    let def = city.capital ? 2 : 1;
    log.push(`|${def}def`);
    if (ctr2pub(G, oppoCtr(G.combat.atk)).emperor === cid) {
        log.push(`|emperor`);
        def++;
        log.push(`|${def}def`);
    }
    logger.warn(`${G.matchID}|${log.join('')}`);
    return def;
}

export function getSiegeRangeUnitStrength(G: SongJinnGame, troop: Troop, terrainType: TerrainType) {
    const log = [`getSiegeRangeUnitStrength`];
    let unitRanges: number[] = [];

    if (troop.g === Country.SONG) {
        log.push(`|song`);
        switch (terrainType) {
            case TerrainType.FLATLAND:
                unitRanges = [0, 1, 0, 0, 0, 1];
                break;
            case TerrainType.HILLS:
                unitRanges = [0, 1, 0, 0, 0, 1];
                break;
            case TerrainType.MOUNTAINS:
                unitRanges = [0, 1, 0, 0, 0, 1];
                break;
            case TerrainType.SWAMP:
                unitRanges = [0, 1, 0, 1, 0, 1];
                break;
            case TerrainType.RAMPART:
                unitRanges = [0, 1, 0, 0, 0, 1];
                break;
        }
    } else {
        log.push(`|jinn`);
        switch (terrainType) {
            case TerrainType.FLATLAND:
                unitRanges = [0, 1, 0, 0, 1, 0, 0];
                break;
            case TerrainType.HILLS:
                unitRanges = [0, 1, 0, 0, 1, 0, 0];
                break;
            case TerrainType.MOUNTAINS:
                unitRanges = [0, 1, 0, 0, 1, 0, 0];
                break;
            case TerrainType.SWAMP:
                unitRanges = [0, 1, 0, 1, 1, 0, 0];
                break;
            case TerrainType.RAMPART:
                unitRanges = [0, 1, 0, 0, 1, 0, 0];
                break;
        }
        if (G.events.includes(ActiveEvents.JianLiDaQi) && G.jinn.military >= 5) {
            log.push(`|qianQiRange`);
            unitRanges[5] = 1;
            unitRanges[6] = 1;
        }
    }
    log.push(`|${JSON.stringify(unitRanges)}unitRanges`);
    logger.warn(`${G.matchID}|${log.join('')}`);
    return unitRanges;
}

export function getSiegeRangeStr(G: SongJinnGame, t: Troop) {
    const log = [`getRangeSiegeStr`];
    const fromUnit = troopSiegeRange(G, t);
    log.push(`|${fromUnit}fromUnit`);
    const genCCMod = getGeneralCCRange(G, t);
    log.push(`|${genCCMod}genCCMod`);
    let policyMod = 0;
    if (t.g === Country.SONG) {
        policyMod = getPolicy(G)
    }
    log.push(`|${policyMod}policyMod`);
    let strength = fromUnit + genCCMod + policyMod;
    const def = getCityDefByTroop(G, t)
    if (!G.events.includes(ActiveEvents.LiuJiaShenBing)) {
        log.push(`|normal`);
        strength -= def;
        log.push(`|${strength}|strength`);
    } else {
        log.push(`|liuJia`);
        strength += def;
        log.push(`|${strength}|strength`);
    }
    const final = fromUnit > 0 ?
        strength <= 1 ? 1 : strength :
        strength <= 0 ? 0 : strength;
    log.push(`|${final}final`);
    logger.warn(`${G.matchID}|${log.join('')}`);
    return final
}

export function troopSiegeRange(G: SongJinnGame, troop: Troop): number {
    const log = [`troopSiegeRange`];
    log.push(`|${JSON.stringify(troop)}troop`);
    let range = 0;
    const terrainType = getTerrainTypeByTroop(troop);
    const unitRanges = getSiegeRangeUnitStrength(G, troop, terrainType);
    log.push(`|${JSON.stringify(unitRanges)}unitRanges`);
    troop.u.forEach((i, idx) => {
        range += i * unitRanges[idx]
    });
    log.push(`|${range}range`);
    logger.warn(`${G.matchID}|${log.join('')}`);
    return range;
}

export function getDefendCityRangeStr(G: SongJinnGame, troop: Troop): number {
    const log = [`getDefendCityRangeStr`];
    const unitStrength = troopRange(G, troop);
    log.push(`|${unitStrength}unitStrength`);
    const genCCModifier = getGeneralCCRange(G, troop);
    log.push(`|${genCCModifier}genCC`);
    log.push(`|${unitStrength}|unit`);
    let mod = 0;
    const def = getCityDefByTroop(G, troop);
    log.push(`|${def}|def`);
    if (troop.c !== null) {
        if (!G.events.includes(ActiveEvents.LiuJiaShenBing)) {
            mod += def;
        } else {
            mod -= def;
        }
    }
    log.push(`|${mod}|mod`);
    const res = unitStrength + genCCModifier + mod;
    log.push(`|${res}|res`);
    const final = unitStrength > 0
        ? (res <= 0 ? 1 : res)
        : (res < 0 ? 0 : res)
    log.push(`|${final}|final`);
    logger.warn(`${G.matchID}|${log.join('')}`);
    return final;
}

export function getDefendCiyMelee(G: SongJinnGame, troop: Troop): number {
    const log = [`getDefendCityMelee`];
    const fromUnit = troopMelee(G, troop);
    log.push(`|${JSON.stringify(troop)}|troop`);
    log.push(`|${fromUnit}|fromUnit`);
    const genCCModifier = getGeneralCCMelee(G, troop);
    log.push(`|${genCCModifier}|genCCModifier`);
    const res = fromUnit + genCCModifier;
    log.push(`|${res}|res`);
    const final = fromUnit > 0
        ? (res <= 0 ? 1 : res)
        : (res < 0 ? 0 : res)
    log.push(`|${final}|final`);
    logger.warn(`${G.matchID}|${log.join('')}`);
    return final
}

export function hasGeneral(G: SongJinnGame, t: Troop, gen: General) {
    const pub = ctr2pub(G, t.g);
    return pub.generals[gen] === GeneralStatus.TROOP ? t.p === pub.generalPlace[gen] : false;
}


export function troopSiegeMelee(G: SongJinnGame, troop: Troop): number {
    const unitMelee = unitSiegeMeleeStr(G, troop);
    let melee = 0;
    for (let i = 0; i < troop.u.length; i++) {
        melee += troop.u[i] * unitMelee[i]
    }
    return melee;
}

export function troopMelee(G: SongJinnGame, troop: Troop): number {
    const log = [`troopMelee`];
    const unitMelee = unitMeleeStr(G, troop);
    log.push(`|${JSON.stringify(unitMelee)}|unitMelee`);
    let melee = 0;
    for (let i = 0; i < troop.u.length; i++) {
        melee += troop.u[i] * unitMelee[i]
    }
    log.push(`|${melee}|melee`);
    logger.warn(`${G.matchID}|${log.join('')}`);
    return melee;
}


export function getTroopPlaceText(t: Troop): string {
    let text = `${placeToStr(t.p)}`;
    if (t.c !== null) {
        text += t.c;
    }
    return text;
}

export function hasOpponentTroop(G: SongJinnGame, t: Troop) {
    if (t.g === Country.SONG) {
        return getJinnTroopByPlace(G, t.p) !== null;
    } else {
        return getSongTroopByPlace(G, t.p) !== null;
    }
}

export function getSimpleTroopText(G: SongJinnGame, t: Troop) {
    let text = ``;
    const general = getPlaceCountryGeneral(G, t.g, t.p);
    if (general.length > 0) {
        text += getPlaceCountryGeneralNames(G, t.g, t.p);
    }
    // text += '\n';
    text += `|${unitsToString(t.u)}`;
    // text += `${troopEndurance(G, t)}`
    return text;
}

export function getTroopText(G: SongJinnGame, t: Troop) {
    let text = ``;
    const general = getPlaceCountryGeneral(G, t.g, t.p);
    if (general.length > 0) {
        text += getPlaceCountryGeneralNames(G, t.g, t.p);
    }
    text += '\n';
    text += `|${unitsToString(t.u)}`;
    text += `${troopEndurance(G, t)}|`;
    text += '\n';
    text += `|${getRangeStrength(G, t)}`;
    text += `/${getSiegeRangeStr(G, t)}`;
    text += `/${getDefendCityRangeStr(G, t)}`;
    text += `|${getMeleeStr(G, t)}`;
    text += `/${getSiegeMeleeStr(G, t)}`;
    text += `/${getDefendCiyMelee(G, t)}`;
    return text;
}


/**
 * 单位基础耐久表（不含地形修正）。
 * 奖励【消灭总共N耐久度的部队】按这张表累计；战斗/受创结算用 troopEndurance（含地形修正）。
 */
export function baseUnitEndurance(G: SongJinnGame, ctr: Country): number[] {
    if (ctr === Country.SONG) {
        const endurance = [2, 1, 1, 0, 0, 2];
        if (G.events.includes(ActiveEvents.ZhongBuBing)) {
            endurance[0] = 3;
        }
        return endurance;
    } else {
        return [2, 1, 2, 0, 0, 1, 1];
    }
}

export function troopEndurance(G: SongJinnGame, troop: Troop): number {
    const log = [`troopEndurance${JSON.stringify(troop)}`];
    let endurance = 0;
    const terrainType = getTerrainTypeByTroop(troop);
    log.push(`|${terrainType}terrainType`);
    const unitEndurance: number[] = [...baseUnitEndurance(G, troop.g)];
    if (terrainType === TerrainType.SWAMP) {
        unitEndurance[3] = 2;
    }
    log.push(`|${unitEndurance}unitEndurance`);
    troop.u.forEach((i, idx) => {
        endurance += i * unitEndurance[idx]
    })
    log.push(`|${endurance}endurance`);
    logger.warn(`${G.matchID}|${log.join('')}`);
    return endurance;
}


export const getSongScore = (G: SongJinnGame): number => {
    const log = [`getSongScore`];
    let score = getSongPower(G);
    log.push(`|power${score}`);
    G.song.completedPlan.forEach((pid) => {
        score += getPlanById(pid).vp;
        log.push(`|${pid}|${score}`);
    })
    score += G.song.military;
    log.push(`|${score}score`);
    score += G.song.civil;
    log.push(`|${score}score`);
    score += G.song.specialPlan;
    log.push(`|${score}score`);
    score += G.song.nations.length;
    log.push(`|${score}score`);

    if (G.events.includes(ActiveEvents.YanJingYiNan)) {
        score++;
        log.push(`|${score}score`);
    }
    logger.warn(`${G.matchID}|${log.join('')}`);
    return score
}
export const getSongPower = (G: SongJinnGame): number => {
    const log = [`getSongPower`];

    const countedProvince = [...G.song.provinces];
    log.push(`|all|provinces|${countedProvince.length}`);
    if (countedProvince.includes(ProvinceID.JINGJILU)) {
        countedProvince.splice(countedProvince.indexOf(ProvinceID.JINGJILU), 1);
        log.push(`|jingji|${countedProvince.length}`);
    }
    if (countedProvince.includes(ProvinceID.YANJINGLU)) {
        countedProvince.splice(countedProvince.indexOf(ProvinceID.YANJINGLU), 1);
        log.push(`|yanjing|${countedProvince.length}`);
    }
    if (!G.events.includes(ActiveEvents.XiangHaiShangFaZhan) &&
        countedProvince.includes(ProvinceID.FUJIANLU)
    ) {
        countedProvince.splice(countedProvince.indexOf(ProvinceID.FUJIANLU), 1);
        log.push(`|fujian|${countedProvince.length}`);
    }

    let power = countedProvince.length;
    log.push(`|fromProv${power}`);

    if (G.song.emperor !== null) {
        log.push(`|emperor${power}`);
        power++;
        log.push(`|p${power}`);

    }
    if (G.events.includes(ActiveEvents.JianYanNanDu)) {
        log.push(`|jianyannandu${power}`);
        power++;
        log.push(`|p${power}`);
    }

    if (G.events.includes(ActiveEvents.JingKangZhiBian)) {
        log.push(`|jingkangzhibian${power}`);
        power--;
        log.push(`|p${power}`);
    }

    if (G.song.civil >= 6) {
        log.push(`|civil6${power}`);
        power++;
        log.push(`|p${power}`);
    }
    logger.warn(`${G.matchID}|${log.join('')}`);
    return power;
}
export const getJinnScore = (G: SongJinnGame): number => {
    const log = [`getJinnScore`];
    let score = getJinnPower(G);
    log.push(`|power${score}`);

    G.jinn.completedPlan.forEach((pid) => {
        score += getPlanById(pid).vp;

    })
    score += G.jinn.military;
    log.push(`|${score}score`);
    score += G.jinn.civil;
    log.push(`|${score}score`);
    score += G.jinn.specialPlan;
    log.push(`|${score}score`);
    score += G.jinn.nations.length;
    log.push(`|${score}score`);
    logger.warn(`${G.matchID}|${log.join('')}`);
    return score;
}

export const checkCtrRegion = (G: SongJinnGame, ctr: Country, c: RegionID) => {
    const log = [`checkCtrRegion`];
    const jt = getJinnTroopByPlace(G, c);
    const st = getSongTroopByPlace(G, c);
    log.push(`|${JSON.stringify(jt)}|jt`);
    log.push(`|${JSON.stringify(st)}|st`);
    const result = ctr === Country.SONG ? (st !== null && jt === null)
        : (jt !== null && st === null);
    log.push(`|${result}|result`);
    logger.warn(`${G.matchID}|${log.join('')}`);
    return result;
}

export const checkCtrCity = (G: SongJinnGame, ctr: Country, c: CityID) => {
    return checkControlCity(G, ctr2pid(ctr), c)
}


export const checkColonyCity = (G: SongJinnGame, c: CityID) => {
    const log = [`checkColonyCity`];
    const lsPlace = G.jinn.generalPlace[JinnGeneral.LouShi];
    log.push(`|${lsPlace}|lsPlace`);
    let result = false;
    const city = getCityById(c);
    if (c === lsPlace || city.region === lsPlace) {
        log.push(`|hasLouShi`);
        result = true;
    } else {
        if (city.colonizeLevel <= G.colony) {
            log.push(`|${city.colonizeLevel}|city.colonizeLevel`);
            log.push(`|${G.colony}|G.colony`);
            log.push(`|levelReached`);
            result = true;
        }
    }
    logger.warn(`${G.matchID}|${log.join('')}`);
    return result;
}
export const checkControlCity = (G: SongJinnGame, pid: PlayerID, c: CityID) => {
    const log = [`checkControlCity|p${pid}|${c}`];
    const cityTroop = getTroopByCountryCity(G, pid2ctr(pid), c);
    let result = false;
    if (cityTroop !== null) {
        result = true;
    } else {
        const city = getCityById(c);
        const prov = city.province;
        const pub = pid2pub(G, pid);
        if (pub.provinces.includes(prov)) {
            if (pid === SJPlayer.P1) {
                result = true;
            } else {
                result = G.colony >= city.colonizeLevel;
            }
        }
    }
    log.push(`|${result}result`);
    logger.warn(`${G.matchID}|${log.join('')}`);
    return result;
}

export const getJinnPower = (G: SongJinnGame): number => {
    const log = [`getJinnPower`];

    const countedProvince = [...G.jinn.provinces];
    log.push(`|all|${countedProvince.length}`);
    if (countedProvince.includes(ProvinceID.JINGJILU)) {
        countedProvince.splice(countedProvince.indexOf(ProvinceID.JINGJILU), 1);
    }
    log.push(`|jingji|${countedProvince.length}`);
    if (countedProvince.includes(ProvinceID.YANJINGLU)) {
        countedProvince.splice(countedProvince.indexOf(ProvinceID.YANJINGLU), 1);
    }
    log.push(`|yanjing|${countedProvince.length}`);

    if (!G.events.includes(ActiveEvents.XiangHaiShangFaZhan) &&
        countedProvince.includes(ProvinceID.FUJIANLU)
    ) {
        countedProvince.splice(countedProvince.indexOf(ProvinceID.FUJIANLU), 1);
        log.push(`|fujian|${countedProvince.length}`);
    }
    let power = countedProvince.length;
    log.push(`|provinces${power}`);
    if (G.jinn.emperor !== null) {
        power++;
        log.push(`|emperor${power}`);
    }
    if (G.events.includes(ActiveEvents.JingKangZhiBian)) {
        power++;
        log.push(`|jingkangzhibian${power}`);
    }
    if (G.jinn.civil >= 6) {
        power++;
        log.push(`|civil6|${power}`);
    }
    logger.warn(`${G.matchID}|${log.join('')}`);
    return power;
}
export const drawPhaseForSong = (G: SongJinnGame, ctx: Ctx) => {
    const log = [`drawPhaseForSong`]
    const player = G.player[SJPlayer.P1];
    const hand = player.hand;
    const power = G.song.civil >= 7 ? 9 : getSongPower(G);
    log.push(`|${power}power`);
    const deck = G.secret.songDeck;
    const discard = G.song.discard;
    let drawCount = power > 9 ? 9 : power;
    log.push(`|drawCount${drawCount}`);
    if (drawCount + hand.length > 9) {
        log.push(`|hand over 9`);
        drawCount = 9 - hand.length;
        log.push(`|drawCount${drawCount}`);
    }
    if (deck.length + hand.length + discard.length < drawCount) {
        log.push(`|insufficient`);
        player.hand = hand.concat(deck, discard);
        G.secret.songDeck = [];
        G.song.discard = [];
    } else {
        for (let i = 0; i < drawCount; i++) {
            drawCardForSong(G, ctx);
        }
    }
    logger.debug(`${G.matchID}|${log.join('')}`);
}
export const drawPhaseForJinn = (G: SongJinnGame, ctx: Ctx) => {
    const log = [`drawPhaseForJinn`]
    const player = G.player[SJPlayer.P2];
    const hand = player.hand;
    const power = G.jinn.civil >= 7 ? 9 : getJinnPower(G);
    log.push(`|power${power}`);
    const deck = G.secret.jinnDeck;
    const discard = G.jinn.discard;
    let drawCount = G.jinn.civil >= 7 ? 9 : power > 9 ? 9 : power;
    log.push(`|drawCount${drawCount}`);
    if (drawCount + hand.length > 9) {
        log.push(`|hand over 9`);
        drawCount = 9 - hand.length;
        log.push(`|drawCount${drawCount}`);
    }
    if (deck.length + hand.length + discard.length < drawCount) {
        log.push(`|insufficient`);
        player.hand = hand.concat(deck, discard);
        G.secret.jinnDeck = [];
        G.jinn.discard = [];
    } else {
        for (let i = 0; i < drawCount; i++) {
            drawCardForJinn(G, ctx);
        }
    }
    logger.debug(`${G.matchID}|${log.join('')}`);
}
export const drawPhaseForPlayer = (G: SongJinnGame, ctx: Ctx, pid: PlayerID) => {
    switch (pid as SJPlayer) {
        case SJPlayer.P1:
            drawPhaseForSong(G, ctx);
            break;
        case SJPlayer.P2:
            drawPhaseForJinn(G, ctx);
            break;
    }
}
export const addLateTermCard = (G: SongJinnGame, ctx: Ctx) => {
    if (isOptional(G)) {
        // OptSongLateCardID.forEach(c => G.secret.songDeck.push(c));
        // OptJinnLateCardID.forEach(c => G.secret.jinnDeck.push(c));
    } else {
        SongLateCardID.forEach(c => G.secret.songDeck.push(c));
        JinnLateCardID.forEach(c => G.secret.jinnDeck.push(c));
    }
    G.secret.songDeck = shuffle(ctx, G.secret.songDeck);
    G.secret.jinnDeck = shuffle(ctx, G.secret.jinnDeck);
    LatePlanID.forEach(p => G.secret.planDeck.push(p));
    G.secret.planDeck = shuffle(ctx, G.secret.planDeck);
}
export const addMidTermCard = (G: SongJinnGame, ctx: Ctx) => {
    if (isOptional(G)) {
        // OptSongMidCardID.forEach(c => G.secret.songDeck.push(c));
        // JinnMidCardID.forEach(c => G.secret.jinnDeck.push(c));
    } else {
        SongMidCardID.forEach(c => G.secret.songDeck.push(c));
        JinnMidCardID.forEach(c => G.secret.jinnDeck.push(c));
    }
    G.secret.songDeck = shuffle(ctx, G.secret.songDeck);
    G.secret.jinnDeck = shuffle(ctx, G.secret.jinnDeck);

    MidPlanID.forEach(p => G.secret.planDeck.push(p));
    G.secret.planDeck = shuffle(ctx, G.secret.planDeck);
}

export const troopEmpty = (troop: Troop) => {
    return troop.u.filter(c => c > 0).length === 0
}

export const canChoosePlan = (G: SongJinnGame, _ctx: Ctx, pid: PlayerID, plan: PlanID) => {
    if ([PlanID.J23, PlanID.J24].includes(plan)) {
        const ctr = getCountryById(pid);
        if (ctr === Country.JINN && plan === PlanID.J23) {
            return false
        }
        if (ctr === Country.SONG && plan === PlanID.J24) {
            return false
        }
    }
    return pid2pub(G, pid).military >= getPlanById(plan).level;
}

export const checkSeizePlan = (G: SongJinnGame, _ctx: Ctx, plan: PlanID, pid: PlayerID) => {
    const log = [`checkSeizePlan`];
    const pub = pid2pub(G, pid);
    const oppoPub = pid2pub(G, oppoPid(pid));
    const planObj = getPlanById(plan);
    if (SpecialPlan.includes(plan)) {
        log.push(`|special|cannot|seize`);
        logger.debug(`${G.matchID}|${log.join('')}`);
        return;
    }
    log.push(`|${plan}|${planObj.name}|planObj.name`);
    log.push(`|${pid2ctr(pid)}`);
    log.push(`|${JSON.stringify(pub.completedPlan)}|pub`);
    log.push(`|${JSON.stringify(oppoPub.completedPlan)}|oppo`);
    const provCount = planObj.provinces.filter(prov => oppoPub.provinces.includes(prov)).length;
    log.push(`|${provCount}|provCount`);
    const total = planObj.provinces.length;
    log.push(`|${total}|total`);
    if (provCount === total) {
        log.push(`|seized`);
        if (pub.completedPlan.includes(plan)) {
            pub.completedPlan.splice(pub.completedPlan.indexOf(plan), 1);
        }
        oppoPub.completedPlan.push(plan);
        log.push(`|${JSON.stringify(pub.completedPlan)}|pub`);
        log.push(`|${JSON.stringify(oppoPub.completedPlan)}|oppo`);
    } else {
        log.push(`|not|seized`);
        log.push(`|${JSON.stringify(pub.completedPlan)}|pub`);
        log.push(`|${JSON.stringify(oppoPub.completedPlan)}|oppo`);
    }
    logger.debug(`${G.matchID}|${log.join('')}`);
}

export const checkPlan = (G: SongJinnGame, ctx: Ctx, plan: PlanID) => {
    const log = [`checkPlan`];
    const planObj = getPlanById(plan);
    log.push(`|${planObj.name}`);
    const song = planObj.provinces.filter(prov => G.song.provinces.includes(prov)).length;
    log.push(`|${song}|song`);
    const jinn = planObj.provinces.filter(prov => G.jinn.provinces.includes(prov)).length;
    log.push(`|${jinn}|jinn`);
    const total = planObj.provinces.length;
    log.push(`|${total}|total`);
    if (song === total) {
        log.push(`|${JSON.stringify(G.song.completedPlan)}|song.completedPlan`);
        G.song.completedPlan.push(plan);
        log.push(`|${JSON.stringify(G.song.completedPlan)}|song.completedPlan`);
        planObj.effect(G, ctx, SJPlayer.P1);
    } else {
        if (jinn === total) {
            log.push(`|${JSON.stringify(G.jinn.completedPlan)}|jinn.completedPlan`);
            G.jinn.completedPlan.push(plan);
            log.push(`|${JSON.stringify(G.jinn.completedPlan)}|jinn.completedPlan`);
            planObj.effect(G, ctx, SJPlayer.P2);
        } else {
            log.push(`|${JSON.stringify(G.secret.planDeck)}|planDeck`);
            G.secret.planDeck.push(plan);
            log.push(`|${JSON.stringify(G.secret.planDeck)}|planDeck`);
        }
    }
    if (SpecialPlan.includes(plan)) {
        const cities: CityID[] = [];
        planObj.provinces.forEach(prov => {
            const province = getProvinceById(prov);
            province.capital.forEach(c => cities.push(c));
            province.other.forEach(c => cities.push(c));
        })
        const owner = plan === PlanID.J23 ? G.song : G.jinn;
        const cityCount = cities.filter(c => owner.cities.includes(c)).length;
        log.push(`|${cityCount}|cityCount`);
        if (plan === PlanID.J23) {
            G.song.specialPlan = cityCount;
            log.push(`|${G.song.specialPlan}|G.song.specialPlan`);
        } else {
            G.jinn.specialPlan = cityCount;
            log.push(`|${G.jinn.specialPlan}|G.jinn.specialPlan`);
        }
    }
    logger.debug(`${G.matchID}|${log.join('')}`);
    return;
}


export const endTurnCheck = (G: SongJinnGame, ctx: Ctx) => {
    const log = [`t${G.turn}endTurnCheck`];
    if (G.turn === 2) {
        addMidTermCard(G, ctx);
    }
    if (G.turn === 6) {
        addLateTermCard(G, ctx);
    }
    if (G.events.includes(ActiveEvents.YueShuaiZhiLai)) {
        log.push(`|RemoveYueShuaiZhiLai|${G.events.toString()}`);
        G.events.splice(G.events.indexOf(ActiveEvents.YueShuaiZhiLai), 1);
        log.push(`|after|${G.events.toString()}`);
    }
    if (G.events.includes((ActiveEvents.LiGang))) {
        log.push(`|RemoveLiGang|${G.events.toString()}`);
        G.events.splice(G.events.indexOf(ActiveEvents.LiGang), 1);
        log.push(`|after|${G.events.toString()}`);
    }
    if (G.turn >= MAX_ROUND) {
        log.push(`|shaoXingHeYi`);
        const songScore = getSongScore(G);
        const jinnScore = getJinnScore(G);
        log.push(`|${songScore}songScore`);
        log.push(`|${jinnScore}jinnScore`);
        const winner = jinnScore > songScore
            ? SJPlayer.P2
            : songScore > jinnScore
                ? SJPlayer.P1
                : G.policy > 0
                    ? SJPlayer.P1
                    : SJPlayer.P2;
        log.push(`|${winner}winner`);
        eventsOf(ctx).endGame({
            winner: winner,
            reason: VictoryReason.ShaoXingHeYi
        })
    } else {
        log.push(`moveTurnMarker`);
        G.turn++;
        log.push(`turn|${G.turn}`);
    }
    G.round = 1;
    logger.debug(`${G.matchID}|${log.join('')}`);
}
export const endRoundCheck = (G: SongJinnGame, ctx: Ctx) => {
    const log = [`t${G.turn}r${G.round}|endRoundCheck`];
    G.op = 0;
    if (G.order[1] === ctx.playerID) {
        log.push(`|second`);
        if (
            // G.round >= 2
            G.round >= MAX_ROUND
        ) {
            log.push(`|action|end|resolvePlan`);
            eventsOf(ctx).setPhase('resolvePlan')
        } else {
            G.round++;
            log.push(`|r${G.round}start`);
        }
    } else {
        log.push(`|firstPlayer`);
    }
    if (G.events.includes(ActiveEvents.LiuJiaShenBing)) {
        log.push(`|rm|${ActiveEvents.LiuJiaShenBing}`);
        G.events.splice(G.events.indexOf(ActiveEvents.LiuJiaShenBing), 1);
    }
    if (G.events.includes(ActiveEvents.HeMianFengDong)) {
        log.push(`|rm|${ActiveEvents.HeMianFengDong}`)
        G.events.splice(G.events.indexOf(ActiveEvents.HeMianFengDong), 1);
    }
    if (G.events.includes(ActiveEvents.LueDuo)) {
        log.push(`|rm|${ActiveEvents.LueDuo}`)
        G.events.splice(G.events.indexOf(ActiveEvents.LueDuo), 1);
    }
    if (G.events.includes(ActiveEvents.LiaoGuoJiuBu)) {
        log.push(`|rm|${ActiveEvents.LiaoGuoJiuBu}`)
        G.events.splice(G.events.indexOf(ActiveEvents.LiaoGuoJiuBu), 1);
    }
    if (G.events.includes(ActiveEvents.MengAnMouKe)) {
        log.push(`|rm|${ActiveEvents.MengAnMouKe}`)
        G.events.splice(G.events.indexOf(ActiveEvents.MengAnMouKe), 1);
    }
    endCombat(G, ctx);
    logger.debug(`${G.matchID}|${log.join('')}`);
}
export const returnDevCardCheck = (G: SongJinnGame, ctx: Ctx, pid: PlayerID, cid: SJEventCardID) => {
    const pub = pid2pub(G, pid);
    const card = sjCardById(cid);
    return totalDevelop(G, ctx, pid) - pub.usedDevelop > card.op;
}

export const heYiCheck = (G: SongJinnGame) => {
    return getPolicy(G) < 0;
}

export const doGeneralSkill = (G: SongJinnGame, pid: PlayerID, g: General) => {
    const log = [`doGeneralSkill|${pid}|${g}|${getGeneralNameByPid(pid, g)}`]
    const pub = pid2pub(G, pid);
    log.push(`|before${pub.generalSkill}`);
    pub.generalSkill[g] = false;
    if (pid === SJPlayer.P2 && g === JinnGeneral.LouShi) {
        G.op = 2;
    }
    log.push(`|after${pub.generalSkill}`);
    logger.debug(`${G.matchID}|${log.join('')}`);
}

/**
 * 把「需要玩家自己选目标」的计划完成奖励交给 pid。
 * 与 changePlayerStage 一样，后一次调用会覆盖前一次的 stage；
 * 若上一个奖励还没结算，这里打 warning 并覆盖（保留原有覆盖语义）。
 */
export const grantReward = (G: SongJinnGame, ctx: Ctx, pid: PlayerID, reward: PendingReward) => {
    const log = [`grantReward|${pid}|${reward}`];
    if (G.pending.reward !== null) {
        log.push(`|overwrite|${G.pending.reward}`);
        logger.warn(`${G.matchID}|${log.join('')}`);
    }
    G.pending.reward = reward;
    switch (reward) {
        case PendingReward.RemoveUnit:
            changePlayerStage(G, ctx, 'removeUnit', pid);
            break;
        case PendingReward.RemoveGeneral:
            changePlayerStage(G, ctx, 'removeGeneral', pid);
            break;
        case PendingReward.RemovePlan:
            changePlayerStage(G, ctx, 'removeCompletedPlan', pid);
            break;
        case PendingReward.RemoveNation:
            changePlayerStage(G, ctx, 'removeNation', pid);
            break;
        case PendingReward.AdjustNation:
            changePlayerStage(G, ctx, 'adjustNation', pid);
            break;
    }
    logger.debug(`${G.matchID}|${log.join('')}`);
}

/**
 * 奖励结算完毕：清标志并结束 stage（回到当前回合玩家的正常流程）。
 */
export const finishReward = (G: SongJinnGame, ctx: Ctx, reward: PendingReward) => {
    const log = [`finishReward|${reward}`];
    log.push(`|${G.pending.reward}|G.pending.reward`);
    G.pending.reward = null;
    eventsOf(ctx).endStage();
    logger.debug(`${G.matchID}|${log.join('')}`);
}

export const changeCivil = (G: SongJinnGame, pid: PlayerID, a: number) => {
    const pub = pid2pub(G, pid);
    if (pub.civil + a < 1) {
        pub.civil = 1;
    } else {
        if (pub.civil + a > 7) {
            pub.civil = 7;
        } else {
            pub.civil += a;
        }
    }
    if (pub.civil > pub.maxCivil) {
        if (pub.maxCivil < 4 && pub.civil >= 4) {
            if (pid === SJPlayer.P1) {
                policyUp(G, 1);
            } else {
                colonyUp(G, 1);
            }
            pub.maxCivil = 4;
        }
        if (pub.maxCivil < 5 && pub.civil >= 5) {
            pub.maxCivil = 5;
        }
        if (pub.maxCivil < 6 && pub.civil >= 6) {

            pub.maxCivil = 6;
        }
        if (pub.maxCivil < 7 && pub.civil >= 7) {
            pub.maxCivil = 7;
        }
    }
}
export const doRemoveNation = (G: SongJinnGame, nation: NationID) => {
    G.removedNation.push(nation);
    if (G.song.nations.includes(nation)) {
        G.song.nations.splice(G.song.nations.indexOf(nation), 1);
    }
    if (G.jinn.nations.includes(nation)) {
        G.jinn.nations.splice(G.jinn.nations.indexOf(nation), 1);
    }
}
export const doControlProvince = (G: SongJinnGame, ctx: Ctx, pid: PlayerID, prov: ProvinceID) => {
    const log = [`doControlProvince`];
    log.push(`|${pid2ctr(pid)}|${prov}`);
    const pub = pid2pub(G, pid);
    const oppo = oppoPub(G, pid);
    if (pub.provinces.includes(prov)) {
        log.push(`|hasProv`);
        logger.debug(`${G.matchID}|${log.join('')}`);
        return;
    }
    if (oppo.provinces.includes(prov)) {
        log.push(`|b|${pub.provinces}`);
        doLoseProvince(G, ctx, oppoPid(pid), prov, true);
        log.push(`|b|${pub.provinces}`);
    } else {
        pub.provinces.push(prov);
    }
    if (G.qi.includes(prov) && pid === SJPlayer.P1) {
        log.push(`|Qi|remove|b|${G.qi}`);
        G.qi.splice(G.qi.indexOf(prov), 1);
        log.push(`|b|${G.qi}`);
    }
    logger.debug(`${G.matchID}|${log.join('')}`);
}

export const doControlCity = (G: SongJinnGame, ctx: Ctx, pid: PlayerID, cid: CityID) => {
    const log = [`doControlCity`];
    log.push(`|${pid2ctr(pid)}|${cid}`);
    const pub = pid2pub(G, pid);
    const oppo = oppoPub(G, pid);
    if (pub.cities.includes(cid)) {
        log.push(`|hasCity`);
        logger.debug(`${G.matchID}|${log.join('')}`);
        return;
    }
    if (oppo.cities.includes(cid)) {
        log.push(`|takeFromOpponent`);
        oppo.cities.splice(oppo.cities.indexOf(cid), 1);
    }
    log.push(`|b|${pub.cities}`);
    pub.cities.push(cid);
    log.push(`|a|${pub.cities}`);

    const prov = getCityById(cid).province;
    const province = getProvinceById(prov);
    const all = [...province.capital, ...province.other];
    if (
        all.filter(c => pub.cities.includes(c)).length === all.length
    ) {
        log.push(`|control${prov}`);
        doControlProvince(G, ctx, pid, prov);
    }
    logger.debug(`${G.matchID}|${log.join('')}`);
}
export const doLoseProvince = (G: SongJinnGame, ctx: Ctx, pid: PlayerID, prov: ProvinceID, opponent: boolean) => {
    const log = [`doLoseProvince`];
    const pub = pid2pub(G, pid);
    const oppo = oppoPub(G, pid)
    log.push(`${prov}|prov`)
    if (pub.provinces.includes(prov)) {
        pub.provinces.splice(pub.provinces.indexOf(prov), 1);
        if (prov === ProvinceID.YANJINGLU || prov === ProvinceID.JINGJILU || prov === ProvinceID.FUJIANLU) {
            if (G.events.includes(ActiveEvents.XiangHaiShangFaZhan) && prov === ProvinceID.FUJIANLU) {
                log.push(`|HaiFa`);
                if (pid === SJPlayer.P1) {
                    policyDown(G, 1);
                } else {
                    if (G.events.includes(ActiveEvents.WuLuKeTui)) {
                        log.push(`|WuLuKeTui`);
                        policyUp(G, 1);
                    }
                }
                if (pub.corruption > 0) {
                    G.pending.events.push(PendingEvents.LoseCorruption);
                    changePlayerStage(G, ctx, 'confirmRespond', pid);
                    log.push(`|chooseLoseNormalOrCorruption`);
                }
            }
        } else {
            log.push(`|CountingProvince`);
            if (pid === SJPlayer.P1) {
                policyDown(G, 1);
            } else {
                if (G.events.includes(ActiveEvents.WuLuKeTui)) {
                    log.push(`|WuLuKeTui`);
                    policyUp(G, 1);
                }
            }
            if (pub.corruption > 0) {
                G.pending.events.push(PendingEvents.LoseCorruption);
                changePlayerStage(G, ctx, 'confirmRespond', pid);
                log.push(`|chooseLoseNormalOrCorruption`);
            }
        }
    }

    if (opponent) {
        log.push(`|${oppo.provinces.length}|oppo.provinces.length`);
        oppo.provinces.push(prov);
        log.push(`|${oppo.provinces.length}|oppo.provinces.length`);
    }
    logger.debug(`${G.matchID}|${log.join('')}`);
}
export const changeMilitary = (G: SongJinnGame, pid: PlayerID, a: number) => {
    const pub = pid2pub(G, pid);
    if (pub.military + a < 1) {
        pub.military = 1;
    } else {
        if (pub.military + a > 7) {
            pub.military = 7;
        } else {
            pub.military += a;
        }
    }
    if (pub.military > pub.maxMilitary) {
        if (pub.maxMilitary < 4 && pub.military >= 4) {
            G.op += 2;
            pub.maxMilitary = 4;
        }
        if (pub.maxMilitary < 5 && pub.military >= 5) {
            if (pid === SJPlayer.P1) {

                doRecruit(G, [0, 0, 0, 0, 0, 1], SJPlayer.P1);
            } else {
                doRecruit(G, [0, 0, 0, 1, 0, 0, 0], SJPlayer.P2);
            }
            pub.maxMilitary = 5;
        }
        if (pub.maxMilitary < 6 && pub.military >= 6) {
            if (pid === SJPlayer.P1) {
                doRecruit(G, [0, 0, 0, 0, 1, 0], SJPlayer.P1);
            } else {
                doRecruit(G, [0, 0, 0, 0, 1, 0, 0], SJPlayer.P2);
            }
            pub.maxMilitary = 6;
        }
        if (pub.maxMilitary < 7 && pub.military >= 7) {
            pub.maxMilitary = 7;
        }
    }
}


export const checkMoveDst = (
    G: SongJinnGame, ctx: Ctx, src: TroopPlace, dst: TroopPlace, t: Troop, mid?: TroopPlace
) => {
    const log = [`checkMoveDst`];
    const oppoFieldTroop = getOpponentPlaceTroopByCtr(G, t.g, dst);
    log.push(`|${getSimpleTroopText(G, t)}|t`);
    log.push(`|${JSON.stringify(t)}|t`);
    log.push(`|${dst}|dst`);
    log.push(`|${JSON.stringify(oppoFieldTroop)}|oppoTroop`);
    if (oppoFieldTroop !== null) {
        // @ts-ignore
        log.push(`|${getSimpleTroopText(G, oppoFieldTroop)}`);
        const oppoE = troopEndurance(G, oppoFieldTroop);
        log.push(`|${oppoE}|endurance`);
        if (oppoE > 0) {
            if (isNationID(dst)) {
                log.push(`|cannot|goto|nation|with|opponent|troop`);
                logger.debug(`${G.matchID}|${log.join('')}`);
                return INVALID_MOVE;
            } else {
                if (troopIsArmy(G, ctx, oppoFieldTroop)) {
                    G.pending.places.push(mid === undefined ? src : mid);
                    log.push(`|${JSON.stringify(G.pending.places)}|G.pending.places`);
                    log.push(`|startCombat`);
                    startCombat(G, ctx, t.g, dst);
                    // 规则 10.3.4：解围军撤退时必须回到上一个经过的区域，开战时记下来。
                    if (G.combat.ongoing) {
                        G.combat.approach = mid === undefined ? src : mid;
                        log.push(`|${placeToStr(G.combat.approach)}|approach`);
                    }
                    logger.debug(`${G.matchID}|${log.join('')}`);
                    return;
                } else {
                    log.push(`|rm|zero`);
                    removeZeroTroop(G, ctx, oppoFieldTroop)
                    logger.debug(`${G.matchID}|${log.join('')}`);
                    return;
                }
            }
        } else {
            removeZeroTroop(G, ctx, oppoFieldTroop);
        }
    } else {
        const oCtr = oppoCtr(t.g);
        const oppoPid = ctr2pid(oCtr);
        log.push(`|${oppoPid}|oppoPid`);
        removeNoTroopGeneralByCtr(G, ctx, t.p, oppoCtr(t.g));
        if (isRegionID(dst)) {
            const cid = getRegionById(dst).city;
            log.push(`|${cid}|cid`);
            if (cid !== null) {
                const oppoCityTroop = getOpponentPlaceTroopByCtr(G, t.g, cid);
                const troopPid = ctr2pid(t.g);
                if (oppoCityTroop !== null) {
                    log.push(`|${getSimpleTroopText(G, oppoCityTroop)}|oppoCityTroop`);
                    log.push(`|mergeOrSiege`);
                    G.pending.places.push(cid);
                    G.pending.events.push(PendingEvents.MergeORSiege);
                    changePlayerStage(G, ctx, 'confirmRespond', troopPid);
                    logger.debug(`${G.matchID}|${log.join('')}`);
                    return;
                } else {
                    if (G.jinn.generalPlace[JinnGeneral.YinShuKe] === dst) {
                        doPlaceUnit(G, ctx, [1, 0, 0, 0, 0, 0, 0], Country.JINN, dst);
                    }
                    doControlCity(G, ctx, troopPid, cid);
                }
            }
        }
    }
    logger.debug(`${G.matchID}|${log.join('')}`);
}

export const doPlaceUnit = (G: SongJinnGame, ctx: Ctx, units: number[], country: Country, place: TroopPlace) => {
    const log = [`doPlaceUnit|${unitsToString(units)}${country}${placeToStr(place)}`];
    const target = ctr2pid(country);
    const pub = pid2pub(G, target);
    pub.standby.forEach((u, idx) => {
        if (u < units[idx]) {
            log.push(
                `${u}<${units[idx]}|INVALID_MOVE`
            );
            logger.debug(
                `${G.matchID}|${log.join('')}`
            );
            return INVALID_MOVE;
        }
    });
    const ot = getOpponentPlaceTroopByCtr(G, country, place);
    const t = getTroopByCountryPlace(G, country, place);
    if (t === null) {
        log.push(`noTroop`);
        let city = null;
        if (isRegionID(place)) {
            city = getRegionById(place).city;
            log.push(`|${city}`);
        }
        if (ot !== null) {
            city = null;
        }
        pub.troops.push({
            u: units,
            g: country,
            c: city,
            p: place,
        })
        for (let i = 0; i < units.length; i++) {
            pub.standby[i] -= units[i];
        }
    } else {
        log.push(`|${getSimpleTroopText(G, t)}|t`);
        for (let i = 0; i < units.length; i++) {
            t.u[i] += units[i];
            pub.standby[i] -= units[i];
        }
        log.push(`|after|${unitsToString(t.u)}${JSON.stringify(t)}`);

    }
    if (ot !== null) {
        log.push(`|${getSimpleTroopText(G, ot)}|ot`);
        if (troopIsArmy(G, ctx, ot)) {
            log.push(`|startCombat`);
            startCombat(G, ctx, country, place);
            logger.debug(`${G.matchID}|${log.join('')}`);
            return;
        } else {
            log.push(`|rm|zero`);
            removeZeroTroop(G, ctx, ot);
            logger.debug(`${G.matchID}|${log.join('')}`);
            return;
        }
    } else {
        if (isRegionID(place)) {
            const cid = getRegionById(place).city;
            log.push(`|${cid}|cid`);
            if (cid !== null) {
                const oct = getOpponentCityTroopByCtr(G, country, cid);
                if (oct !== null) {
                    log.push(`|${JSON.stringify(oct)}|oct`);
                    log.push(`|${getSimpleTroopText(G, oct)}|oct`);
                    log.push(`|mergeOrSiege`);
                    G.pending.places.push(cid);
                    G.pending.events.push(PendingEvents.MergeORSiege);
                    changePlayerStage(G, ctx, 'confirmRespond', ctr2pid(country));
                    logger.debug(`${G.matchID}|${log.join('')}`);
                    return;
                } else {
                    doControlCity(G, ctx, ctr2pid(country), cid);
                }
            }
        }
    }

    // console.trace(`${G.matchID}|${log.join('')}`);
    logger.debug(`${G.matchID}|${log.join('')}`);
}

export function getCardLabel(c: SJEventCardID) {
    const cardById = sjCardById(c);
    return cardById.name + '|' + cardById.op + (cardById.remove ? '*' : '');
}

export function canForceRoundTwo(G: SongJinnGame) {
    const ci = G.combat;

    const res = !ci.roundTwo &&
        ci.atk === Country.JINN &&
        ciDefGenerals(G).includes(SongGeneral.YueFei);
    logger.debug(`${G.matchID}|canForceRoundTwo|${res}`);

    return res;
}

export function isFast(G: SongJinnGame) {
    return G.mode !== undefined && G.mode[0];
}

export function isOptional(G: SongJinnGame) {
    return G.mode !== undefined && G.mode[1];
}

export function isCRT(G: SongJinnGame) {
    return G.mode !== undefined && G.mode[2];
}
