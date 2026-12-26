import {VQGame} from "./constant/general";
import {isActivatedMajor} from "./ownership";
import {tutorialActionError} from "./tutorial";
import {LEADER_BY_ID} from "./constant/leaders";

export const pendingActionBlock = (G: VQGame, move = ""): string | undefined => {
    if ((G.pendingNavalMoves || G.pendingNavalOrder) && !["chooseBattle", "playVirginQueenCombat", "playCard", "chooseInterception", "respondBeaconFires", "chooseInterceptionOrder", "autoInterceptionOrder", "chooseNavalOrder", "chooseNavalAvoid", "chooseNavalRetreat", "chooseNavalCombatCard", "chooseNavalAfterRollCard", "chooseNavalLoss", "chooseArmadaAbsorb"].includes(move)) {
        return "请先完成当前海军行动的拦截与战斗。";
    }
    if (G.pendingWithdraw && move !== "chooseWithdraw") return "请先决定是否退入要塞。";
    if (G.pendingFieldRetreat !== undefined && move !== "chooseFieldRetreat") {
        return "请先选择野战战败后的撤退。";
    }
    if (G.pendingLandIntercept !== undefined && move !== "chooseLandIntercept") {
        return "请先完成当前陆军拦截选择。";
    }
    if (G.pendingFieldCards !== undefined && move !== "chooseFieldBattleCard") {
        return "请先完成野战战斗牌声明。";
    }
    if (G.pendingAssaultCards !== undefined && move !== "chooseAssaultCard") {
        return "请先完成攻城战斗牌声明。";
    }
    if (G.pendingNavalCards !== undefined && move !== "chooseNavalCombatCard") {
        return "请先完成海战战斗牌声明。";
    }
    if (G.pendingNavalAfterRoll !== undefined && move !== "chooseNavalAfterRollCard") {
        return "请先完成海战掷骰后的战斗牌响应。";
    }
    // Rule 16.2 step 8: the side taking the losses selects its own ships, and
    // Spain may first spend hits on the Armada (23.2).
    if (G.pendingNavalCasualties !== undefined && move !== "chooseNavalLoss" && move !== "chooseArmadaAbsorb") {
        return "请先完成海战伤亡选择。";
    }
    if (G.pendingContinue && !["continueMove", "stopContinue"].includes(move)) return "请先完成撤退后的移动选择。";
    // Rule 15.2: after a lost relief battle the relief power must choose how
    // many units stay inside.  The choice is mandatory, so it cannot be left
    // for a later phase by passing or ending the impulse.
    if (G.pendingReliefSplit !== undefined && move !== "chooseReliefSplit") {
        return "请先决定解围战败后留在城内的单位数。";
    }
    if (G.pendingReliefWithhold !== undefined && move !== "chooseReliefWithhold") {
        return "请先决定解围战中要塞内不参战的单位。";
    }
    if (G.pendingEspionage && move !== "chooseEspionage") return "请先完成当前谍报结算。";
    if (G.pendingNavigation !== undefined &&
        !["respondNavigation", "chooseNavigationResponse", "declineNavigationResponse", "playCard"].includes(move)) {
        return "请先完成航行检定后的坏血病响应。";
    }
    if (G.pendingCardEvent && move !== "chooseCardEvent") return "请先完成当前事件响应。";
    if (G.pendingGouvernante !== undefined &&
        !["chooseGouvernanteSpaces", "chooseProtestantConversion", "resolveGouvernanteConversion"].includes(move)) {
        return "请先由新教选择要转化的法兰西地区。";
    }
    if (G.pendingNostradamus !== undefined && move !== "chooseNostradamusKeep") {
        return "请先选择诺查丹玛斯预言保留的卡牌。";
    }
    if (G.pendingBlackQueen !== undefined &&
        !["chooseBlackQueen", "chooseBlackQueenCard", "resolveBlackQueenInspection"].includes(move)) {
        return "请先完成黑太后的手牌选择。";
    }
    if (G.pendingTreasureFleet !== undefined &&
        !["respondTreasureFleetReroll", "chooseTreasureFleetReroll", "resolveTreasureFleetReroll",
            "declineTreasureFleetReroll", "keepTreasureFleetReroll"].includes(move)) {
        return "请先决定是否重掷宝藏船队出现海域的骰子。";
    }
    if (G.pendingRebelMove && move !== "chooseRebelMove") return "请先完成叛军移动。";
    if (G.pendingIrishLoss !== undefined && move !== "chooseIrishLoss") {
        return "请先完成爱尔兰叛乱中英格兰的损失分配。";
    }
    // Rules 24.2 step 2 / 9.4 step 4: the powers answering these diplomacy
    // windows block play until each has chosen.
    if (G.pendingMinorWarDeclarations !== undefined && move !== "respondMinorWarDeclaration") {
        return "请先完成小国激活时的宣战选择（24.2 步骤 2）。";
    }
    if (G.pendingMinorIntervention !== undefined && move !== "chooseMinorIntervention") {
        return "请先选择介入小国还是选择孤立（9.4 步骤 4）。";
    }
    // Rule 23.7: the affected power (not necessarily the event player) must
    // commit its foreign-war force before the impulse can continue.  The event
    // player may end that impulse to fall back to the automatic selection.
    if (G.pendingForeignWar !== undefined && move !== "commitForeignWarForce" &&
        !((move === "endImpulse" || move === "pass") && G.pendingForeignWar.power !== G.activePower)) {
        return "请先完成境外战争的部队选择。";
    }
    if (G.pendingAbjuration && move !== "chooseAbjuration" && move !== "declineAbjuration") {
        return "请先完成誓绝法案的提议选择。";
    }
    if (G.pendingTribute && move !== "chooseTribute") return "请先完成奥斯曼贡金的纳贡选择。";
    if (G.pendingIntercession && move !== "chooseIntercessionUnrest") {
        return "请先由刚与神罗交战的势力选择骚乱地点（#34）。";
    }
    if (G.pendingPuritans && move !== "choosePuritans") return "请先由英格兰选择清教徒的执行方式（#65）。";
    if (G.pendingMutiny && move !== "chooseMutinyDiscard") return "请先完成兵变弃牌。";
    if (G.pendingPolishElection && move !== "choosePolishBid") return "请先完成波兰选举竞标。";
    if (G.pendingCityRebels && move !== "chooseCityRebelsLoss") return "请先完成城邦起义的损失选择。";
    if (G.pendingScienceTreasure !== undefined && move !== "chooseScienceTreasureBonus") {
        return "请先选择科学奖励宝藏带来的科学奖励。";
    }
    if (G.pendingConversion !== undefined && move !== "chooseConversionNullify" && move !== "chooseConversionAllocation") {
        return "请先决定是否用 6 换 5 取消 1 个动荡。";
    }
    if (G.pendingBeacon && move !== "respondBeaconFires") return "请先完成烽火响应。";
    if (G.pendingInterceptionOrder && move !== "chooseInterceptionOrder" && move !== "autoInterceptionOrder") {
        return "请先选择海军拦截顺序。";
    }
    // A pending battle only exposes the battle choices to the responding
    // power; `playCard` stays allowed at the rule layer so that the Virgin
    // Queen (#36) "play the retrieved card immediately" option can register a
    // printed Combat card for the battle that opened the card window.  The
    // boardgame.io turn/stage guard still keeps ordinary clients from playing
    // cards mid-battle (only the responding player is active, in
    // `battleChoice`).
    const battleMoves = ["chooseBattle", "chooseTutorialEvent", "chooseMajorActivation", "choosePiracy", "chooseWorldPiracy", "respondAction", "chooseInterception", "chooseNavalAvoid", "chooseNavalRetreat", "chooseLandAvoid", "chooseLandIntercept", "chooseFieldBattleCard", "chooseAssaultCard", "chooseNavalCombatCard", "chooseNavalAfterRollCard", "chooseFieldRetreat", "chooseNavalLoss", "chooseArmadaAbsorb"];
    if ((G.pendingBattle !== undefined && move !== "playCard" && !battleMoves.includes(move)) ||
        ((G.pendingTutorialEvent || G.pendingActivation || G.pendingPiracy || G.pendingWorldPiracy || G.pendingAction || G.pendingIntercept || G.pendingNavalAvoid || G.pendingNavalRetreat || G.pendingLandAvoid || G.pendingLandIntercept || G.pendingFieldCards || G.pendingAssaultCards || G.pendingNavalCards || G.pendingNavalAfterRoll) && !battleMoves.includes(move))) return "请先完成当前响应。";
    return undefined;
};

export const moveError = (G: VQGame, move: string, args?: unknown): string | undefined => {
    if (G.settlementReviews?.length) return "请先完成结算核对。";
    const block = pendingActionBlock(G, move);
    if (block !== undefined) return block;
    if (G.navalLeaderArrivals?.some((entry) => entry.power === G.activePower) &&
        !["chooseNavalLeaderPort", "chooseHomeCard", "chooseHreReligiousPreference", "endPhaseTurn"].includes(move)) {
        return "请先选择返回海军将领的本土港口。";
    }
    if (G.orangeArrivalPending && G.activePower === "protestant" &&
        !["chooseOrangePlacement", "chooseHomeCard", "chooseHreReligiousPreference", "endPhaseTurn"].includes(move)) {
        return "请先决定威廉·奥兰治的位置。";
    }
    // Winter loss confirmations and the rule 20.1 Morisco unrest placement
    // block other moves; return revisions are optional (the automatic move is
    // already a legal result) and are simply offered during the Card Draw
    // stage.  Ending the turn accepts every automatic result.
    const winterChoiceMoves = ["chooseWinterLoss", "chooseWinterNavalLoss", "chooseWinterReturn",
        "chooseWinterNavalReturn", "chooseWinterCaptainReturn", "chooseMoriscoUnrest", "chooseDonJohnReturn", "endPhaseTurn"];
    if ((G.winterLossChoices?.some((entry) => entry.power === G.activePower) ||
        G.winterNavalLossChoices?.some((entry) => entry.power === G.activePower)) &&
        !winterChoiceMoves.includes(move)) {
        return "请先确认冬季损失的单位类型。";
    }
    if (G.pendingMoriscoUnrest !== undefined && G.pendingMoriscoUnrest.power === G.activePower &&
        !winterChoiceMoves.includes(move)) {
        return "请先决定摩尔人起义的冬季骚动地点。";
    }
    // Rule 20.4: Don John's switch is optional, so it never blocks ending the
    // Card Draw turn; the record simply lives in the winter choice stage.
    const tutorialError = tutorialActionError(G, move, args);
    if (tutorialError) return tutorialError;
    const stormImpulse = G.stormImpulse ?? G.tutorialEffects?.stormImpulse;
    const haremImpulse = G.haremImpulse ?? G.tutorialEffects?.haremImpulse;
    const stormMoved = G.stormMoved ?? G.tutorialEffects?.movedAfterStorm;
    if (stormImpulse === G.impulse && ["moveNaval", "assault", "piracy", "navalTransport"].includes(move)) return "暴风雨期间不能进行此行动。";
    if (stormImpulse === G.impulse && move === "moveLand" && stormMoved?.includes((args as {from: string}).from)) return "暴风雨期间同一编队只能移动一次。";
    if (haremImpulse === G.impulse && !["buildNaval", "moveNaval", "piracy", "pass", "endImpulse"].includes(move)) return "Sultan's Harem 的 CP 仅可用于建造海盗船、海军移动或海盗行动。";
    if (haremImpulse === G.impulse && move === "buildNaval" && (args as {kind?: string})?.kind !== "corsair") return "Sultan's Harem 仅可建造海盗船。";
    // #59 John Hawkins: the 5 CP England gains are for building naval units
    // (including expeditions), naval movement, and piracy actions only.
    // Playing a card or treasure does not spend that CP, so those stay open.
    if (G.hawkinsBonus === true && !["buildNaval", "buildExpedition", "moveNaval", "navalTransport", "piracy", "worldPiracy", "playCard", "playTreasure", "pass", "endImpulse"].includes(move)) {
        return "John Hawkins 的 CP 仅可用于建造海军、海军移动、海盗行动或探险。";
    }
    if (isActivatedMajor(G, G.activePower) && ["patronize", "buildExpedition", "gainIntelligence", "plantInformant", "assassinate", "englishCatholicRebellion"].includes(move)) {
        return "激活强国不能执行赞助、探险或谍报行动。";
    }
    if (move === "assassinate") {
        const target = (args as {target?: string})?.target;
        const leader = target && LEADER_BY_ID[target];
        if (leader && isActivatedMajor(G, leader.power)) return "激活强国的将领不能成为刺杀目标。";
    }
    return undefined;
};
