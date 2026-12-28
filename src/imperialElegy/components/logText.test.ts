import fs from "fs";
import path from "path";
import {CARD_BY_ID} from "../engine/deck";
import {SPACES} from "../constant/spaces";
import {POWER_DEFS} from "../constant/powers";
import {ieStringsFor} from "./i18n";
import {LOG_TEXT_KEYS, LogLocale, LogTextEntry, logText} from "./logText";

const LOCALES: LogLocale[] = ["en", "zh_CN"];
const CARD_ID = Object.keys(CARD_BY_ID)[0];
const CARD = CARD_BY_ID[CARD_ID];

/**
 * One realistic entry per engine log key: a new key needs a sample here or the
 * key-coverage test fails.
 */
const SAMPLES: Record<string, LogTextEntry> = {
  settlementConfirmed: {key: "settlementConfirmed", power: "GE", args: {rule: "18", revision: 0}},
  settlementAdjusted: {key: "settlementAdjusted", power: "FR", args: {rule: "18", target: "paris", field: "control", from: "GE", to: "FR"}},
  campaignStarted: {key: "campaignStarted", args: {}},
  engineDefault: {key: "engineDefault", power: "GE", args: {rule: "25.5", kind: "outbreak-goal"}},
  tabletopAdjusted: {key: "tabletopAdjusted", power: "GE", args: {scope: "power", power: "GE", field: "stability", from: 3, to: 4}},
  scenarioStarted: {key: "scenarioStarted", args: {scenario: "s1870", name: "1870 Scenario", firstTurn: 3, lastTurn: 6}},
  goalDeckAdded: {key: "goalDeckAdded", power: "AU", args: {goal: "NG-31"}},
  goalRemoved: {key: "goalRemoved", power: "AU", args: {goal: "NG-30", kept: "NG-29", mode: "deckEdit"}},
  goalDrawn: {key: "goalDrawn", power: "GE", args: {count: 2, kept: "NG-01"}},
  homeCardSkipped: {key: "homeCardSkipped", power: "GE", args: {reason: "francoPrussian"}},
  homeCardRejected: {key: "homeCardRejected", power: "GE", args: {reasons: "The Franco-Prussian War branch skips this home card on turn 1"}},
  scenarioCardMissing: {key: "scenarioCardMissing", args: {card: "Suez Canal"}},
  francoPrussianConcession: {
    key: "francoPrussianConcession",
    power: "FR",
    args: {
      geKeys: 10,
      frKeys: 8,
      geSpaces: "alsace-lorraine,bavaria,saxony",
      geMinorArmies: 2,
      geEliteCorps: 2,
      geStepLoss: 1,
      frDisplaced: 1,
      frArmies: 2,
      frEliteCorps: 1,
      geMarker: 1,
      frMarker: -1,
      truce: 2,
      geBox: "taAligned",
      frBox: "teCommitted",
      skipGeImpulse: true,
      noHomeCard: "GE",
      frMinusOne: true,
    },
  },
  francoPrussianFought: {key: "francoPrussianFought", power: "FR", args: {}},
  francoPrussianTrackMarker: {key: "francoPrussianTrackMarker", power: "FR", args: {turn: 4, delta: -1, cardMarkers: -1}},
  offMapControlMarker: {key: "offMapControlMarker", power: "UK", args: {key: "fiji", name: "Fiji", nameZh: "斐济"}},
  gwBuildPointSpent: {key: "gwBuildPointSpent", power: "GE", args: {field: "stability", remaining: 6}},
  altGwUnitsPlaced: {key: "altGwUnitsPlaced", power: "GE", args: {count: 7}},
  buildPointsGranted: {key: "buildPointsGranted", power: "GE", args: {points: 7}},
  altGwUncontrolledKeys: {key: "altGwUncontrolledKeys", args: {count: 18}},
  gwSetupControl: {key: "gwSetupControl", power: "UK", args: {space: "nigeria", region: "africa"}},
  gwSetupControlShortfall: {key: "gwSetupControlShortfall", power: "FR", args: {region: "africa", missing: 2}},
  scenarioStartingWar: {key: "scenarioStartingWar", args: {attacker: "RU", defender: "Poland", minor: "Poland", ally: "AU"}},
  boostReserveArmy: {key: "boostReserveArmy", power: "FR", args: {}},
  outbreakStabilityGrant: {key: "outbreakStabilityGrant", power: "RU", args: {}},
  nationalWillEc: {key: "nationalWillEc", power: "UK", args: {space: "london"}},
  nationalWillEcLimited: {key: "nationalWillEcLimited", power: "GE", args: {}},
  nationalWillEcUnhosted: {key: "nationalWillEcUnhosted", power: "AU", args: {}},
  reserveArmyLimited: {key: "reserveArmyLimited", power: "FR", args: {}},
  pacificationRemoved: {key: "pacificationRemoved", args: {}},
  seatOrder: {key: "seatOrder", args: {order: "GE, UK, FR, AU, RU, OT"}},
  botSeatChanged: {key: "botSeatChanged", power: "FR", args: {bot: "yes"}},
  deckPrepared: {key: "deckPrepared", args: {decade: "1850s", entering: 5, deck: 42}},
  deckReshuffled: {key: "deckReshuffled", args: {deck: 30}},
  cardsDrawn: {key: "cardsDrawn", power: "GE", args: {count: 2}},
  cardRemoved: {key: "cardRemoved", power: "GE", args: {card: CARD_ID}},
  discard: {key: "discard", power: "GE", args: {card: CARD_ID}},
  endOfTurnDiscard: {key: "endOfTurnDiscard", power: "GE", args: {card: CARD_ID}},
  gwOutbreakDiscard: {key: "gwOutbreakDiscard", power: "GE", args: {card: CARD_ID}},
  polishRevolt: {key: "polishRevolt", power: "RU", args: {card: CARD_ID}},
  nationalism: {key: "nationalism", power: "AU", args: {card: CARD_ID}},
  nationalistUprising: {key: "nationalistUprising", power: "OT", args: {card: CARD_ID}},
  economicPanic: {key: "economicPanic", power: "FR", args: {card: CARD_ID}},
  worldsFair: {key: "worldsFair", power: "UK", args: {card: CARD_ID}},
  revolution1905: {key: "revolution1905", power: "RU", args: {card: CARD_ID}},
  eventDiscard: {key: "eventDiscard", power: "GE", args: {card: CARD_ID}},
  prepStabilityDiscard: {key: "prepStabilityDiscard", power: "GE", args: {card: CARD_ID}},
prepIndiaStabilityDiscard: {key: "prepIndiaStabilityDiscard", power: "GE", args: {card: CARD_ID}},
  impulsiveRulerDiscard: {key: "impulsiveRulerDiscard", power: "GE", args: {card: CARD_ID}},
  atAnyCostDiscard: {key: "atAnyCostDiscard", power: "GE", args: {card: CARD_ID}},
  cardPlayed: {key: "cardPlayed", power: "GE", args: {card: CARD_ID, mode: "cp"}},
  gwCardPlayed: {key: "gwCardPlayed", power: "GE", args: {card: "IE-GW-04", mode: "bonus"}},
  passed: {key: "passed", power: "GE", args: {}},
  warDeclared: {key: "warDeclared", power: "GE", args: {target: "FR", aim: "conquest", objectives: "paris,berlin"}},
  declareWarRefused: {key: "declareWarRefused", power: "GE", args: {reason: "victoria-bot-home-card-only"}},
  warDefenseSetupFinished: {key: "warDefenseSetupFinished", power: "AU", args: {attacker: "GE"}},
  warDefenseRefused: {key: "warDefenseRefused", power: "FR", args: {reason: "alliance-shift-open"}},
  combatCardPlayed: {key: "combatCardPlayed", power: "GE", args: {card: CARD_ID, space: "paris"}},
  battleRoll: {
    key: "battleRoll",
    power: "GE",
    args: {from: "berlin", to: "paris", attackerRoll: 5, defenderRoll: 3, differential: 2, attackerLosses: 1, defenderLosses: 2, winner: "attacker"},
  },
  battleEnded: {key: "battleEnded", power: "GE", args: {to: "paris", winner: "attacker", decisive: true}},
  decisiveFollowUpBattle: {key: "decisiveFollowUpBattle", power: "GE", args: {from: "berlin", to: "paris"}},
  decisiveFollowUpMove: {key: "decisiveFollowUpMove", power: "GE", args: {from: "berlin", to: "paris"}},
  decisiveFollowUpFailed: {key: "decisiveFollowUpFailed", power: "GE", args: {space: "paris"}},
  battleReroll: {
    key: "battleReroll",
    power: "GE",
    args: {side: "attacker", attackerRoll: 6, defenderRoll: 3, differential: 3, attackerLosses: 0, defenderLosses: 2},
  },
  supportDenied: {key: "supportDenied", power: "GE", args: {space: "bavaria", battle: "paris"}},
  acwRoll: {key: "acwRoll", args: {roll: 4, drm: 2, total: 6, independent: true}},
  csaAlly: {key: "csaAlly", power: "UK", args: {space: "the-south"}},
  acwTie: {key: "acwTie", args: {tied: "UK,FR", rounds: "UK:3/FR:3 | UK:5/FR:2", winner: "UK"}},
  quagmire: {key: "quagmire", power: "GE", args: {space: "south-africa", pacifier: "UK"}},
  dreadnoughtBonus: {key: "dreadnoughtBonus", power: "GE", args: {space: "berlin"}},
  uprisingIgnored: {key: "uprisingIgnored", power: "UK", args: {card: "IE-A023"}},
  uprisingInIreland: {key: "uprisingInIreland", power: "UK", args: {card: "IE-A023"}},
  gwMinorJoined: {key: "gwMinorJoined", power: "GE", args: {space: "belgium", roll: 5}},
  gwMinorDeclined: {key: "gwMinorDeclined", power: "GE", args: {space: "belgium", roll: 2}},
  economicPanicResolved: {key: "economicPanicResolved", power: "GE", args: {powers: "UK,FR"}},
  worldsFairResolved: {key: "worldsFairResolved", power: "GE", args: {discarded: 3}},
  cityOfLightRoll: {key: "cityOfLightRoll", power: "FR", args: {roll: 4, drm: 2, total: 2, gained: true, points: 3}},
  polishRevoltRebels: {key: "polishRevoltRebels", power: "RU", args: {spaces: "poland"}},
  qingInterventionExpired: {key: "qingInterventionExpired", power: "RU", args: {space: "shanghai"}},
  hydraulicRecoilApplied: {key: "hydraulicRecoilApplied", power: "FR", args: {to: "paris", optional: true}},
  eliteBonusCommitted: {key: "eliteBonusCommitted", power: "FR", args: {to: "paris", side: "attacker", drm: 1}},
  eliteBonusDestroyed: {key: "eliteBonusDestroyed", power: "FR", args: {to: "paris", side: "attacker", kind: "eliteColonialEf"}},
  gwStrictNeutrality: {key: "gwStrictNeutrality", power: "GE", args: {space: "belgium"}},
  noLegalTarget: {key: "noLegalTarget", power: "GE", args: {card: CARD_ID}},
  allianceResolution: {key: "allianceResolution", power: "GE", args: {te: 12, ta: 7, steps: 2}},
  harshTermsShift: {key: "harshTermsShift", power: "GE", args: {from: "neutral", to: "teAligned", opponent: "UK", roll: 3, steps: 1, blocked: false}},
  allianceShifted: {
    key: "allianceShifted",
    power: "FR",
    args: {from: "neutral", to: "teAligned", steps: 1, attacker: "GE", forced: false},
  },
  allianceShiftChoice: {
    key: "allianceShiftChoice",
    power: "FR",
    args: {attacker: "GE", from: "neutral"},
  },
  woiIndependence: {key: "woiIndependence", args: {space: "serbia", minor: "Serbia", power: "OT", stability: -1}},
  militarism: {key: "militarism", power: "FR", args: {choice: "fort", space: "champagne", level: 2}},
  manpowerExcess: {key: "manpowerExcess", power: "GE", args: {space: "berlin", kind: "army"}},
  gwBonusVps: {key: "gwBonusVps", args: {turn: 2, bonus: 2, powers: "GE,FR"}},
  russianAsiaReserveEliminated: {key: "russianAsiaReserveEliminated", power: "RU", args: {space: "moscow"}},
  russianAsiaRetained: {key: "russianAsiaRetained", power: "RU", args: {space: "central-asia"}},
  extremeMilitarismRefund: {key: "extremeMilitarismRefund", power: "GE", args: {count: 1}},
  nonPlayerBuild: {key: "nonPlayerBuild", args: {minor: "Serbia", space: "serbia", kind: "minorArmy", promoted: false}},
  nonPlayerCounterExhausted: {key: "nonPlayerCounterExhausted", args: {owner: "Serbia", kind: "minorArmy", pool: "army", space: "serbia"}},
  meiji: {key: "meiji", power: "GE", args: {}},
  looseGrip: {key: "looseGrip", power: "UK", args: {space: "egypt"}},
  looseGripRemoved: {key: "looseGripRemoved", power: "UK", args: {}},
  navalTransport: {key: "navalTransport", power: "UK", args: {from: "london", to: "brittany", unit: "u1", naval: "u2,u3", count: 3, path: "london,north-atlantic,brittany"}},
  gwTurnZero: {key: "gwTurnZero", power: "GE", args: {card: "IE-GW-10"}},
  gwExhaustionActivated: {key: "gwExhaustionActivated", power: "GE", args: {mode: "stability"}},
  minorAllianceRemoved: {key: "minorAllianceRemoved", power: "AU", args: {space: "saxony"}},
  unhandledSpecial: {key: "unhandledSpecial", power: "GE", args: {handler: "mystery", card: CARD_ID}},
  italyOttomanWar: {key: "italyOttomanWar", power: "FR", args: {}},
  qingArmyPlaced: {key: "qingArmyPlaced", power: "GE", args: {space: "shanghai"}},
  qingAidCardMarker: {key: "qingAidCardMarker", power: "UK", args: {minor: "Qing China", cardMarkers: 1}},
  italyKnockedOut: {key: "italyKnockedOut", power: "GE", args: {capital: "rome", by: "attacker"}},
  italyKnockoutCession: {key: "italyKnockoutCession", power: "GE", args: {space: "rome"}},
  italyImpulseStarted: {key: "italyImpulseStarted", power: "FR", args: {budget: 2}},
  italyImpulseEnded: {key: "italyImpulseEnded", power: "FR", args: {}},
  italyPetitionMarkerGained: {key: "italyPetitionMarkerGained", power: "GE", args: {cardMarkers: 2}},
  jointNavalMarkerPlaced: {key: "jointNavalMarkerPlaced", power: "UK", args: {space: "north-atlantic", count: 2}},
  jointNavalMove: {key: "jointNavalMove", power: "UK", args: {from: "north-atlantic", to: "western-mediterranean", count: 3, allies: "FR"}},
  jointNavalRejected: {key: "jointNavalRejected", power: "UK", args: {reason: "no-route"}},
  warPeaceProposed: {key: "warPeaceProposed", power: "GE", args: {kind: "negotiated", conceding: "defender"}},
  warPeaceAccepted: {key: "warPeaceAccepted", power: "AU", args: {kind: "white"}},
  warPeaceRefused: {key: "warPeaceRefused", power: "AU", args: {kind: "negotiated"}},
  warPrimaryChanged: {key: "warPrimaryChanged", power: "FR", args: {from: "FR", to: "AU"}},
  gwFortDegraded: {key: "gwFortDegraded", args: {space: "paris", level: 1}},
  gwFortCancelsRetreat: {key: "gwFortCancelsRetreat", power: "FR", args: {space: "paris"}},
  italyPetition: {key: "italyPetition", power: "GE", args: {minor: "Two Sicilies", removed: 1}},
  italyUnificationCardMarker: {key: "italyUnificationCardMarker", power: "GE", args: {marker: "+1"}},
  italyUnificationMpitCp: {key: "italyUnificationMpitCp", power: "GE", args: {cp: 2}},
  italyUnificationMpit: {key: "italyUnificationMpit", power: "GE", args: {track: "neutral", remaining: 1, total: 2}},
  italyNationalistWave: {key: "italyNationalistWave", power: "GE", args: {minor: "Two Sicilies", keys: "tuscany,rome"}},
  italyNavalBase: {key: "italyNavalBase", power: "GE", args: {space: "malta"}},
  italyLostDream: {key: "italyLostDream", power: "FR", args: {}},
  italyUnified: {key: "italyUnified", power: "FR", args: {}},
  italyLoneDisplacement: {key: "italyLoneDisplacement", args: {spaces: "piedmont,lombardy", count: 2}},
  italyReserveDeployed: {key: "italyReserveDeployed", args: {space: "lombardy", defend: true}},
  greatWarOutbreak: {key: "greatWarOutbreak", args: {incident: CARD_ID, te: "GE,AU", ta: "FR,UK,RU", neutrals: "OT"}},
  crisisRoll: {key: "crisisRoll", power: "GE", args: {roll: 3, inciting: CARD_ID}},
  internationalConference: {key: "internationalConference", power: "GE", args: {}},
  gwPlanning: {key: "gwPlanning", args: {turn: 2}},
  gwManeuver: {key: "gwManeuver", args: {turn: 2}},
  gwOrderChosen: {key: "gwOrderChosen", power: "GE", args: {side: "ta", order: "AU,GE,RU"}},
  gwImpulse: {key: "gwImpulse", power: "GE", args: {kind: "power", index: 1, slot: "GE", bonus: false}},
  gwCpTransfer: {key: "gwCpTransfer", power: "GE", args: {to: "AU", amount: 2}},
  rebelDisplacement: {key: "rebelDisplacement", args: {count: 2}},
  stabilityOrCard: {key: "stabilityOrCard", power: "FR", args: {choice: "discard"}},
  stabilityOrCardBackfire: {key: "stabilityOrCardBackfire", power: "GE", args: {roll: 1, target: "FR"}},
  stabilityOrCardGain: {key: "stabilityOrCardGain", power: "GE", args: {amount: 1}},
  multiculturalEmpire: {key: "multiculturalEmpire", power: "AU", args: {choice: "stability"}},
  gwDraftSecond: {key: "gwDraftSecond", power: "GE", args: {space: "pomerania", first: "berlin", unit: "u1"}},
  gwDraftSecondForfeited: {key: "gwDraftSecondForfeited", power: "GE", args: {space: "berlin", reason: "noSpace"}},
  gwCombatCardFaceup: {key: "gwCombatCardFaceup", power: "GE", args: {card: CARD_ID}},
  gwCombatCardFlipped: {key: "gwCombatCardFlipped", power: "GE", args: {card: CARD_ID}},
  gwCombatCardGifted: {key: "gwCombatCardGifted", power: "GE", args: {to: "AU", card: CARD_ID}},
  minorBuilt: {key: "minorBuilt", power: "GE", args: {minor: "Bavaria", kind: "army", space: "bavaria", steps: 2, cost: 2}},
  minorBuildRejected: {key: "minorBuildRejected", power: "GE", args: {minor: "Bavaria", kind: "army", space: "bavaria", reasons: "The unit must be built in a home space of Bavaria"}},
  deployedReserves: {key: "deployedReserves", power: "GE", args: {space: "berlin", count: 2, free: false, attached: 1}},
  gwManeuverAction: {
    key: "gwManeuverAction",
    power: "GE",
    args: {kind: "landBattle", from: "berlin", to: "paris", unitIds: ["u1"], cost: 1},
  },
  gwUsNorthAmericaBlocked: {
    key: "gwUsNorthAmericaBlocked",
    power: "FR",
    args: {unitIds: "u1", to: "berlin", required: "mexico,canada", unoccupied: "mexico"},
  },
  gwFreeMarch: {key: "gwFreeMarch", power: "FR", args: {from: "paris", to: "silesia", control: "GE"}},
  gwNonPlayerWarDeclared: {key: "gwNonPlayerWarDeclared", power: "FR", args: {target: "Belgium", side: "te", ally: "UK", spaces: "belgium"}},
  gwNonPlayerJoinAsked: {key: "gwNonPlayerJoinAsked", args: {neutral: "GE", target: "Belgium", side: "te"}},
  gwNonPlayerJoin: {key: "gwNonPlayerJoin", power: "GE", args: {target: "Belgium", side: "te"}},
  gwNonPlayerJoinBlocked: {key: "gwNonPlayerJoinBlocked", power: "GE", args: {target: "Belgium", side: "te"}},
  gwNonPlayerStayOut: {key: "gwNonPlayerStayOut", power: "GE", args: {target: "Belgium", side: "te"}},
  gwNonPlayerEliminated: {key: "gwNonPlayerEliminated", args: {target: "Belgium", reason: "30.2-minor", heir: "UK"}},
  gwNonPlayerAllyInherited: {key: "gwNonPlayerAllyInherited", power: "UK", args: {target: "Denmark", from: "GE", heir: "UK"}},
  gwNeutralEntry: {key: "gwNeutralEntry", power: "OT", args: {side: "te"}},
  gwNeutralEntryBlocked: {key: "gwNeutralEntryBlocked", power: "OT", args: {side: "te"}},
  gwNeutralStayOut: {key: "gwNeutralStayOut", power: "OT", args: {}},
  gwNeutralBonusCp: {key: "gwNeutralBonusCp", power: "OT", args: {target: "GE"}},
  gwNeutralRedeploy: {key: "gwNeutralRedeploy", power: "OT", args: {unit: "u1", from: "istanbul", to: "izmir"}},
  gwNeutralDeploy: {key: "gwNeutralDeploy", power: "OT", args: {space: "istanbul", units: "u1,u2"}},
  gwBonusImpulse: {key: "gwBonusImpulse", args: {side: "ta", te: 3, ta: 2}},
  gwBonusImpulseRemoved: {key: "gwBonusImpulseRemoved", args: {te: 2, ta: 2}},
  gwBonusImpulseSkipped: {key: "gwBonusImpulseSkipped", power: "FR", args: {side: "te", index: 5}},
  gwBlockade: {key: "gwBlockade", power: "GE", args: {maxIndustry: 5, industry: 5, reduced: true}},
  gwColonialLoss: {key: "gwColonialLoss", power: "GE", args: {region: "africa", unit: "u1", kind: "army", space: "south-africa", eliminated: false}},
  gwColonialTransfer: {key: "gwColonialTransfer", power: "GE", args: {region: "africa", space: "nigeria", from: ""}},
  gwColonialStability: {key: "gwColonialStability", power: "UK", args: {delta: -1, reason: "lost the africa colonial war"}},
  gwColonialBonusCp: {key: "gwColonialBonusCp", args: {side: "te", pool: 3, regions: "africa,asia", recipients: "UK,FR", lost: false}},
  gwAllyEntry: {key: "gwAllyEntry", args: {ally: "IT", side: "ta"}},
  gwKeyLost: {key: "gwKeyLost", power: "RU", args: {space: "st-petersburg", by: "GE", stability: -1}},
  gwKeyLossExempt: {key: "gwKeyLossExempt", power: "OT", args: {space: "tunisia", by: "IT"}},
  gwKeyRecaptured: {key: "gwKeyRecaptured", power: "RU", args: {space: "st-petersburg"}},
  gwMajorStability: {key: "gwMajorStability", args: {major: "US", delta: -1, stability: 2, cause: "northAtlantic", space: "north-atlantic"}},
  gwMajorSurrender: {key: "gwMajorSurrender", args: {major: "IT", side: "te", reason: "stability", removed: 4}},
  gwItalyCapitalTaken: {key: "gwItalyCapitalTaken", args: {space: "rome", by: "AU"}},
  gwMajorEntry: {key: "gwMajorEntry", power: "FR", args: {major: "US", side: "te", box: "teAligned", entered: false}},
  gwItalyOutbreak: {key: "gwItalyOutbreak", args: {outcome: "alignedWithdrew", box: "taAligned", side: null, roll: 2, incident: CARD_ID}},
  gwItalyPresence: {key: "gwItalyPresence", args: {spaces: "piedmont,tuscany", reserve: 2}},
  gwMajorEntryNone: {key: "gwMajorEntryNone", power: "FR", args: {drew: true}},
  imperialGermanyManpower: {key: "imperialGermanyManpower", power: "GE", args: {}},
  colonialWar: {key: "colonialWar", args: {region: "africa", teRoll: 7, taRoll: 5, winner: "te", teMod: 2, taMod: 1, teSources: "navalSupremacy", taSources: "ef:GE"}},
  greatWarEnded: {key: "greatWarEnded", args: {victor: "te", winners: "GE,AU"}},
  auUnstable: {key: "auUnstable", power: "AU", args: {roll: 2, rights: 1}},
  frThirdRepublic: {key: "frThirdRepublic", power: "FR", args: {}},
  powerEliminated: {key: "powerEliminated", power: "OT", args: {}},
  allyMarkerReassigned: {key: "allyMarkerReassigned", power: "GE", args: {space: "tuscany", from: "AU", to: "GE", side: "ta"}},
  minorUnitsDisbanded: {key: "minorUnitsDisbanded", power: "GE", args: {minor: "Tuscany", leaving: "GE", displaced: 1, eliminated: 0, units: "u1"}},
  warAllyKnockout: {key: "warAllyKnockout", power: "GE", args: {power: "RU", by: "attacker", capital: "st-petersburg"}},
  warKnockoutDisplacement: {key: "warKnockoutDisplacement", power: "GE", args: {power: "RU", to: "moscow", count: 3}},
  warKnockoutDisplacementBlocked: {key: "warKnockoutDisplacementBlocked", power: "GE", args: {power: "RU", homes: "st-petersburg,moscow"}},
  warBlockade: {key: "warBlockade", power: "GE", args: {penalty: -1, cardMarkers: 2}},
  wttMax: {key: "wttMax", args: {incitingCard: CARD_ID}},
  germanUnification: {key: "germanUnification", power: "GE", args: {}},
  superiorStaffWork: {key: "superiorStaffWork", power: "GE", args: {space: "berlin", count: 1, scope: "war"}},
  superiorStaffWorkDeclined: {key: "superiorStaffWorkDeclined", power: "GE", args: {scope: "gw"}},
  germanConfederation: {key: "germanConfederation", power: "GE", args: {minor: "Bavaria", space: "bavaria"}},
  germanConfederationDeclined: {key: "germanConfederationDeclined", power: "GE", args: {}},
  bloodAndIron: {key: "bloodAndIron", power: "GE", args: {goal: "NG-08"}},
  napoleonsLegacyRevealed: {key: "napoleonsLegacyRevealed", power: "FR", args: {discount: 2}},
  gameOver: {key: "gameOver", args: {winners: "GE,AU", reason: "autoVictory:GE"}},
  diplomacyStarted: {key: "diplomacyStarted", args: {}},
  homeCardChosen: {key: "homeCardChosen", power: "GE", args: {card: CARD_ID}},
  homeCardRevealed: {key: "homeCardRevealed", power: "FR", args: {card: CARD_ID}},
  metternichAlliance: {key: "metternichAlliance", power: "AU", args: {space: "saxony"}},
  actionPhaseStarted: {key: "actionPhaseStarted", args: {}},
  cardShownPublic: {key: "cardShownPublic", power: "GE", args: {card: CARD_ID}},
  cardShownPrivate: {key: "cardShownPrivate", power: "GE", args: {to: "FR"}},
  cardHidden: {key: "cardHidden", power: "GE", args: {}},
  negotiationFinished: {key: "negotiationFinished", power: "GE", args: {}},
  dealProposed: {key: "dealProposed", power: "GE", args: {id: "deal-1", to: "FR"}},
  dealAccepted: {key: "dealAccepted", power: "FR", args: {id: "deal-1", from: "GE"}},
  dealRefused: {key: "dealRefused", power: "FR", args: {id: "deal-1", from: "GE"}},
  dealCountered: {key: "dealCountered", power: "FR", args: {id: "deal-2", previous: "deal-1", from: "GE"}},
  dealWithdrawn: {key: "dealWithdrawn", power: "GE", args: {id: "deal-1", to: "FR"}},
  dealCardDrawn: {key: "dealCardDrawn", power: "GE", args: {card: CARD_ID, from: "GE", to: "FR"}},
  dealSettled: {key: "dealSettled", power: "GE", args: {id: "deal-1", to: "FR", given: 2, taken: 1, promisedGiven: 2, promisedTaken: 1}},
  dealShortfall: {key: "dealShortfall", power: "GE", args: {id: "deal-1", to: "FR"}},
  dealsExpired: {key: "dealsExpired", args: {count: 1}},
  recruited: {key: "recruited", power: "GE", args: {kind: "army", space: "berlin"}},
  refilled: {key: "refilled", power: "UK", args: {kind: "army", space: "london", unit: {owner: "UK", kind: "army", flags: {firstArmy: true}}}},
  fleetBuilt: {key: "fleetBuilt", power: "UK", args: {space: "london", kind: "squadron"}},
  fleetRefitted: {key: "fleetRefitted", power: "UK", args: {space: "london", kind: "squadron"}},
  navalMove: {key: "navalMove", power: "UK", args: {from: "north-atlantic", to: "western-mediterranean", count: 2}},
  navalReturnToPort: {key: "navalReturnToPort", power: "UK", args: {from: "north-atlantic", to: "london", count: 1, eliminated: false}},
  expeditionary: {key: "expeditionary", power: "FR", args: {space: "paris"}},
  influencePlaced: {key: "influencePlaced", power: "FR", args: {space: "paris"}},
  diplomacyPlaced: {key: "diplomacyPlaced", power: "FR", args: {space: "paris"}},
  controlMarkerPlaced: {key: "controlMarkerPlaced", power: "FR", args: {space: "manchuria", control: "FR"}},
  minorAlliance: {key: "minorAlliance", power: "FR", args: {space: "saxony"}},
  markerRemoved: {key: "markerRemoved", power: "FR", args: {space: "saxony", kind: "diplomacy"}},
  pacified: {key: "pacified", power: "FR", args: {space: "paris", roll: 4}},
  pacificationFailed: {key: "pacificationFailed", power: "FR", args: {space: "paris", roll: 2}},
  fortBuilt: {key: "fortBuilt", power: "FR", args: {space: "paris", level: 2}},
  fortUpgraded: {key: "fortUpgraded", power: "FR", args: {space: "paris", level: 2}},
  indianFortPlaced: {key: "indianFortPlaced", args: {space: "india", level: 1}},
  indianArmyDisplaced: {key: "indianArmyDisplaced", power: "UK", args: {unit: "u1", from: "london", to: "bengal", reason: "endOfTurn"}},
  indiaIndependence: {key: "indiaIndependence", power: "UK", args: {displaced: 3, eliminated: 1, armiesKept: 1, armiesEliminated: 2, fortRemoved: true}},
  indiaOccupationUnstable: {key: "indiaOccupationUnstable", power: undefined, args: {space: "bengal"}},
  indiaMarkerRejected: {key: "indiaMarkerRejected", power: "GE", args: {space: "india", marker: "control"}},
  rapidDeployment: {key: "rapidDeployment", power: "UK", args: {from: "north-atlantic", to: "western-mediterranean", count: 2, scope: "limited"}},
  joinYourCountrysArmy: {key: "joinYourCountrysArmy", power: "UK", args: {armies: 2}},
  joinYourCountrysArmyLimited: {key: "joinYourCountrysArmyLimited", power: "UK", args: {gained: 3, placeable: 1}},
  industrializeCard: {key: "industrializeCard", power: "GE", args: {card: CARD_ID}},
  industrializationResolved: {key: "industrializationResolved", power: "RU", args: {
    card: CARD_ID, cp: 1, roll: 3, drm: 1, target: 6, success: false, before: 2, after: 2,
  }},
  cpChained: {key: "cpChained", power: "GE", args: {card: CARD_ID}},
  cpChainUsed: {key: "cpChainUsed", power: "GE", args: {card: CARD_ID, cp: 4}},
  eliteCorpsGained: {key: "eliteCorpsGained", power: "GE", args: {space: "berlin", count: 2}},
  eliteColonialEfRebuilt: {key: "eliteColonialEfRebuilt", power: "GE", args: {space: "berlin"}},
  cardTaken: {key: "cardTaken", power: "FR", args: {card: CARD_ID, from: "discard"}},
  warBudgetCard: {key: "warBudgetCard", power: "FR", args: {card: CARD_ID, cp: 2, budget: 4}},
  // B2's bot war-budget procedure names no card: the bot's hand is its pile.
  warBudgetCardSetAside: {key: "warBudgetCardSetAside", power: "FR", args: {deck: 12}},
  minorJoinedWar: {key: "minorJoinedWar", power: "GE", args: {minor: "Saxony", side: "attacker"}},
  minorAllyAsked: {key: "minorAllyAsked", power: "GE", args: {minor: "Belgium", power: "FR", step: 0, diplomacy: false}},
  minorAidRoll: {key: "minorAidRoll", power: "GE", args: {minor: "Belgium", order: "UK,GE", rolls: "UK:5,GE:2"}},
  minorAidGranted: {key: "minorAidGranted", power: "GE", args: {minor: "Belgium", ally: "FR", space: "belgium"}},
  minorAidForbidden: {key: "minorAidForbidden", power: "GE", args: {minor: "Denmark"}},
  minorAbandoned: {key: "minorAbandoned", power: "FR", args: {minor: "Italy", stability: -1, from: "neutral", to: "teAligned", italyInfluence: 10}},
  italyMpitGained: {key: "italyMpitGained", args: {major: "IT", track: "neutral", amount: 10, total: 10, reason: "abandoned"}},
  italyAllianceResolution: {key: "italyAllianceResolution", args: {major: "IT", te: 3, ta: 12, neutral: 4, direction: "ta", steps: 1, blocked: false, from: "neutral", to: "taAligned"}},
  minorUnopposed: {key: "minorUnopposed", power: "GE", args: {target: "Belgium"}},
  warVictory: {key: "warVictory", power: "GE", args: {kind: "major", primary: "major", victor: "attacker", treaties: 2}},
  warWinStability: {key: "warWinStability", power: "FR", args: {card: CARD_ID}},
  warSurrender: {key: "warSurrender", power: "FR", args: {result: "accepted", attacker: "GE", defender: "FR"}},
  treatyApplied: {key: "treatyApplied", power: "GE", args: {option: "territorialCession", target: "FR", spaces: "paris", minor: ""}},
  warEnded: {key: "warEnded", power: "GE", args: {victor: "attacker", truceTurns: 1, reserves: 3}},
  warSettlementIssues: {
    key: "warSettlementIssues",
    args: {issues: "too-many-treaties:2>1,treaty-not-applied:colonialCession"},
  },
  allyJoinedWar: {key: "allyJoinedWar", power: "GE", args: {ally: "AU", card: CARD_ID, side: "attacker"}},
  responsePlayed: {key: "responsePlayed", power: "GE", args: {card: CARD_ID}},
  saveCard: {key: "saveCard", power: "GE", args: {card: CARD_ID, saved: true}},
  reservedResponse: {key: "reservedResponse", power: "GE", args: {card: CARD_ID}},
  cancelReservedResponse: {key: "cancelReservedResponse", power: "GE", args: {card: CARD_ID}},
  mpitPlaced: {key: "mpitPlaced", power: "GE", args: {target: "FR", track: "te"}},
  mpitInfluenceAllocated: {key: "mpitInfluenceAllocated", power: "GE", args: {target: "OT", track: "neutral", remaining: 2}},
  divideAndConquer: {key: "divideAndConquer", power: "GE", args: {mode: "pacify", space: "saxony"}},
  boerWars: {key: "boerWars", power: "UK", args: {space: "south-africa"}},
  modernizationOffered: {key: "modernizationOffered", power: "UK", args: {card: CARD_ID, cp: 2}},
  modernizationAccepted: {key: "modernizationAccepted", power: "OT", args: {card: CARD_ID, from: "UK"}},
  modernizationNoOffer: {key: "modernizationNoOffer", power: "OT", args: {cp: 3}},
  warManeuverStarted: {key: "warManeuverStarted", power: "GE", args: {}},
  warManeuverRefused: {key: "warManeuverRefused", power: "FR", args: {reason: "not-attacker"}},
  warPassRefused: {key: "warPassRefused", power: "FR", args: {reason: "not-active", active: "GE"}},
  warResolveRefused: {key: "warResolveRefused", power: "GE", args: {reason: "not-all-passed"}},
  wartimeMoveRejected: {key: "wartimeMoveRejected", power: "GE", args: {kind: "march", to: "saxony", reason: "enemy-units"}},
  wartimeMarch: {key: "wartimeMarch", power: "GE", args: {unit: "u1", from: "berlin", to: "pomerania", path: "berlin,pomerania"}},
  wartimeRail: {key: "wartimeRail", power: "GE", args: {unit: "u1", from: "berlin", to: "westphalia", path: "berlin,hanover,westphalia"}},
  impulsiveRuler: {key: "impulsiveRuler", power: "OT", args: {wtt: 5}},
  gwPoliticalPressureSatisfied: {key: "gwPoliticalPressureSatisfied", power: "FR", args: {space: "alsace-lorraine"}},
  recruitRejected: {key: "recruitRejected", power: "UK", args: {kind: "reserveArmy", space: "london", reasons: "UK may not build reserve armies"}},
  industrializeRejected: {key: "industrializeRejected", power: "OT", args: {card: CARD_ID, reasons: "Ottoman own card cannot be used for industrialization"}},
  eventNotPlayable: {key: "eventNotPlayable", power: "GE", args: {card: CARD_ID, reason: "egypt-minor"}},
  cardCpNotPlayable: {key: "cardCpNotPlayable", power: "GE", args: {card: CARD_ID, reason: "impulsive-ruler-hand"}},
  auActionRejected: {key: "auActionRejected", power: "AU", args: {action: "reforms", reasons: "Germans is not one of the eight AU nationalities"}},
  auRightsGranted: {key: "auRightsGranted", power: "AU", args: {nationality: "Czechs"}},
  auCitizenshipGranted: {key: "auCitizenshipGranted", power: "AU", args: {nationality: "Hungarians"}},
  auCitizenshipRoll: {key: "auCitizenshipRoll", power: "AU", args: {nationality: "Hungarians", roll: 4, needed: 3, success: true, stabilitySpent: false}},
  auIncorporated: {key: "auIncorporated", power: "AU", args: {space: "tuscany", minor: "Tuscany", nationality: "Italians"}},
  auUnstableDiscard: {key: "auUnstableDiscard", power: "AU", args: {card: CARD_ID}},
  dualMonarchyAdded: {key: "dualMonarchyAdded", power: "AU", args: {card: "IE-A047"}},
  thirdRepublicCp: {key: "thirdRepublicCp", power: "FR", args: {cp: 2}},
  zouaveRebuilt: {key: "zouaveRebuilt", power: "FR", args: {space: "algeria", free: true}},
  zouaveRebuildRejected: {key: "zouaveRebuildRejected", power: "FR", args: {reasons: "The Zouaves are already in play"}},
  tsrrRail: {key: "tsrrRail", power: "RU", args: {unitId: "u1", from: "moscow", to: "urals"}},
  godSaveBuilds: {key: "godSaveBuilds", power: "RU", args: {cp: 4}},
  habsburgCardMarker: {key: "habsburgCardMarker", power: "AU", args: {minors: "bavaria,saxony"}},
  godSaveTsrr: {key: "godSaveTsrr", power: "RU", args: {roll: 3, complete: true}},
  tsrrRailRejected: {key: "tsrrRailRejected", power: "RU", args: {unitId: "u1", to: "riga", reasons: "The Trans-Siberian Railroad is not complete"}},
  jihadMarkersGained: {key: "jihadMarkersGained", power: "OT", args: {markers: 3, total: 3}},
  jihadRejected: {key: "jihadRejected", power: "OT", args: {reasons: "No Jihad marker is available for this battle"}},
  jihadUsed: {key: "jihadUsed", power: "OT", args: {space: "istanbul", opponent: "RU", markers: 2}},
  jihadDiscarded: {key: "jihadDiscarded", power: "OT", args: {markers: 2}},
  secondRome: {key: "secondRome", power: "RU", args: {space: "istanbul"}},
  secondRomeVp: {key: "secondRomeVp", power: "RU", args: {vp: 2}},
  allyCalledToWar: {key: "allyCalledToWar", power: "GE", args: {ally: "AU", side: "attacker"}},
  balanceOfPower: {
    key: "balanceOfPower",
    power: "UK",
    args: {result: "accepted", defender: "OT", navalBase: "rhodes"},
  },
  allyRefusedWar: {key: "allyRefusedWar", power: "AU", args: {caller: "GE", side: "attacker", stability: -1, neutralInfluence: 10, exemptForTruce: false}},
  demobilizationFreeAction: {key: "demobilizationFreeAction", power: "GE", args: {action: "redeploy", units: "u1", from: "berlin", to: "paris"}},
  demobilizationFreeActionSkipped: {key: "demobilizationFreeActionSkipped", power: "FR", args: {reason: "no-legal-action"}},
  demobilizationFreeActionsFinished: {key: "demobilizationFreeActionsFinished", args: {reason: "completed"}},
  dardanellesPassageRequested: {key: "dardanellesPassageRequested", power: "RU", args: {from: "black-sea", to: "eastern-mediterranean", controller: "OT"}},
  dardanellesPassage: {key: "dardanellesPassage", power: "OT", args: {requesting: "RU", from: "black-sea", to: "eastern-mediterranean", granted: true}},
  easternAmbitionsRejected: {key: "easternAmbitionsRejected", power: "RU", args: {space: "manchuria", reasons: "already revealed"}},
  easternAmbitionsRevealed: {key: "easternAmbitionsRevealed", power: "RU", args: {space: "manchuria"}},
  landUnitsCaughtInBox: {key: "landUnitsCaughtInBox", power: "UK", args: {box: "north-atlantic", count: 1}},
  denmarkPassageRequested: {key: "denmarkPassageRequested", power: "UK", args: {from: "north-atlantic", to: "baltic-sea", controller: "GE"}},
  denmarkPassage: {key: "denmarkPassage", power: "GE", args: {requesting: "UK", granted: false}},
  brokenLocDisplaced: {key: "brokenLocDisplaced", power: "RU", args: {unit: "u1", from: "poland", to: "moscow", kind: "army"}},
  unitDisplaced: {key: "unitDisplaced", power: "GE", args: {unit: "u1", owner: "GE", from: "paris", to: "berlin", kind: "land", unitKind: "army", eliminated: false}},
  polishIndependence: {key: "polishIndependence", args: {spaces: 1, reserves: 2}},
  deployedPolishReserve: {key: "deployedPolishReserve", power: "GE", args: {space: "poland", unit: "u9"}},
  polishReserveReturned: {key: "polishReserveReturned", power: "GE", args: {count: 1}},
  polishRecruited: {key: "polishRecruited", power: "GE", args: {kind: "army", space: "poland", unit: "u21", steps: 2, cost: 2, upgrade: false}},
  polishRecruitRejected: {key: "polishRecruitRejected", power: "GE", args: {kind: "army", space: "poland", reasons: "Polish army counters already equal the 22.5 limit (2)"}},
  impulseUpkeepLoss: {key: "impulseUpkeepLoss", power: "GE", args: {space: "paris", cause: "brokenLoc", unit: "u1", kind: "army"}},
  aloneEliteEliminated: {key: "aloneEliteEliminated", power: "GE", args: {space: "paris", owner: "GE", unit: "u1", kind: "eliteCorps"}},
  efLossCoupling: {key: "efLossCoupling", power: "FR", args: {space: "paris", unit: "u1", owner: "FR", side: "defender"}},
  minorAllyCapRefused: {key: "minorAllyCapRefused", power: "GE", args: {space: "greece", cap: 5}},
  gwPassRefused: {key: "gwPassRefused", power: "GE", args: {reason: "bonusPending", acted: "true", order: "bonus"}},
  passRefused: {key: "passRefused", power: "GE", args: {reason: "wrong-phase", phase: "gwManeuver"}},
  amphibiousAssault: {key: "amphibiousAssault", power: "UK", args: {from: "western-mediterranean", to: "naples", units: "u1,u2"}},
  amphibiousLanding: {key: "amphibiousLanding", power: "UK", args: {from: "western-mediterranean", to: "naples", units: "u1,u2"}},
  portNavalDisplacement: {key: "portNavalDisplacement", power: "UK", args: {port: "brittany", owner: "FR", box: "north-atlantic", ships: "u3,u4", eliminated: false}},
  portNavalBattle: {key: "portNavalBattle", power: "FR", args: {port: "brittany", box: "north-atlantic", ships: "u3,u4"}},
  portNavalInterceptionWindow: {key: "portNavalInterceptionWindow", power: "FR", args: {port: "brittany", box: "north-atlantic", ships: "u3,u4"}},
  navalInterception: {key: "navalInterception", power: "FR", args: {roll: 4, drm: 1, total: 5, success: true, port: "toulon", box: "western-mediterranean", ships: "u3"}},
  navalAvoidance: {key: "navalAvoidance", power: "FR", args: {roll: 4, drm: 1, total: 5, success: true, space: "western-mediterranean", to: "provence", ports: "provence"}},
  navalPortBoxChoice: {key: "navalPortBoxChoice", power: "UK", args: {port: "gibraltar", box: "western-mediterranean"}},
  botGoalsDrawn: {key: "botGoalsDrawn", power: "GE", args: {count: 4, difficulty: "normal"}},
  goalKept: {key: "goalKept", power: "AU", args: {goal: "NG-32", returned: 2}},
  goalRemovalDeclined: {key: "goalRemovalDeclined", power: "AU", args: {}},
  outbreakGoalTopUp: {key: "outbreakGoalTopUp", power: "AU", args: {goal: "NG-27", drawn: 3, drawnGoals: "NG-27,NG-28,NG-29", returnedGoals: "NG-28,NG-29", goals: 2, round: 1, short: false}},
  outbreakGoalShortDeck: {key: "outbreakGoalShortDeck", power: "AU", args: {requested: 3, available: 1}},
  outbreakGoalDeckEmpty: {key: "outbreakGoalDeckEmpty", power: "AU", args: {}},
  outbreakGoalsScored: {key: "outbreakGoalsScored", power: "AU", args: {goals: "NG-27,NG-28", vps: "3,2", goalsVp: 5, stability: -1, total: 4}},
  gwAllianceRoll: {key: "gwAllianceRoll", args: {roll: 3, first: "GE", second: "FR"}},
  gwAllianceTarget: {key: "gwAllianceTarget", args: {target: "OT", side: "te"}},
  botFreeRedeploy: {key: "botFreeRedeploy", power: "RU", args: {difficulty: "Normal", armies: 4, count: 2}},
  navalStartBattle: {key: "navalStartBattle", power: "UK", args: {box: "north-atlantic", defender: "GE"}},
  navalContinuation: {key: "navalContinuation", power: "GE", args: {from: "baltic-sea", to: "pomerania", units: 2}},
  navalPortContinuation: {key: "navalPortContinuation", power: "GE", args: {from: "north-atlantic", to: "london", units: 2}},
  mineRetreat: {key: "mineRetreat", power: "GE", args: {from: "north-atlantic", space: "brittany", hits: 2, ignored: 2}},
  combatRetreat: {key: "combatRetreat", power: "GE", args: {space: "saxony", to: "berlin"}},
  trenchesPlaced: {key: "trenchesPlaced", args: {turn: 1, count: 24}},
  trenchBattle: {key: "trenchBattle", power: "GE", args: {space: "paris", status: "attackerAdvantage", turn: 2}},
  trenchBattleLifted: {key: "trenchBattleLifted", power: "FR", args: {space: "paris"}},
  empireOfTheSun: {key: "empireOfTheSun", power: "FR", args: {card: CARD_ID}},
  auctionCardsRevealed: {key: "auctionCardsRevealed", args: {auction: "urabi", cards: `${CARD_ID},${Object.keys(CARD_BY_ID)[1]}`}},
  bismarckRemoved: {key: "bismarckRemoved", power: "GE", args: {card: "IE-H-GE-1"}},
  reminderCardPlaced: {key: "reminderCardPlaced", power: "GE", args: {card: "IE-A082"}},
  nationalRailroadEvent: {key: "nationalRailroadEvent", power: "GE", args: {card: "IE-A021"}},
};

const sourceFiles = (): string[] => {
  const root = path.resolve(__dirname, "..");
  const engine = path.join(root, "engine");
  const files = fs.readdirSync(engine)
    .filter((name) => name.endsWith(".ts") && !name.endsWith(".test.ts"))
    .map((name) => path.join(engine, name));
  return [...files, path.join(root, "moves.ts")];
};

/** Extract every key the engine can actually put into `G.log`. */
const engineLogKeys = (): string[] => {
  const keys = new Set<string>(["discard"]);
  for (const file of sourceFiles()) {
    const source = fs.readFileSync(file, "utf8");
    for (const match of source.matchAll(/\b(?:log|addLog)\(G,\s*[^,\n]+,\s*"([A-Za-z][A-Za-z0-9]*)"/g)) keys.add(match[1]);
    // `discardCard` passes its reason in the key slot.
    for (const match of source.matchAll(/discardCard\([^;\n]*?,\s*"([A-Za-z][A-Za-z0-9]*)"\s*\)/g)) keys.add(match[1]);
    // `discardRandomHandCardTriggering` carries the same discard reason.
    for (const match of source.matchAll(/discardRandomHandCardTriggering\([^,\n]*,\s*[^,\n]*,\s*"([A-Za-z][A-Za-z0-9]*)"/g)) keys.add(match[1]);
    for (const match of source.matchAll(/G\.log\.push\([^;\n]*?\bkey:\s*"([A-Za-z][A-Za-z0-9]*)"/g)) keys.add(match[1]);
  }
  return [...keys].sort();
};

const dictionaryShape = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(dictionaryShape);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value as Record<string, unknown>)
        .sort()
        .map((key) => [key, dictionaryShape((value as Record<string, unknown>)[key])]),
    );
  }
  return typeof value;
};

describe("Imperial Elegy engine log localization", () => {
  it("inventories every key used by the engine", () => {
    expect([...LOG_TEXT_KEYS].sort()).toEqual(engineLogKeys());
    expect(Object.keys(SAMPLES).sort()).toEqual([...LOG_TEXT_KEYS].sort());
  });

  it.each(LOG_TEXT_KEYS.flatMap((key) => LOCALES.map((locale) => [key, locale] as const)))(
    "%s renders in %s without raw JSON",
    (key, locale) => {
      const rendered = logText(SAMPLES[key], locale);
      expect(rendered.length).toBeGreaterThan(0);
      expect(rendered).not.toBe(key);
      expect(rendered).not.toMatch(/[{}]/);
      expect(rendered).not.toContain("[object Object]");
      expect(rendered).not.toContain("undefined");
      expect(rendered).not.toContain("null");
    },
  );

  it("has a distinct English and Chinese sentence for every key", () => {
    for (const key of LOG_TEXT_KEYS) {
      expect(logText(SAMPLES[key], "en")).not.toBe(logText(SAMPLES[key], "zh_CN"));
    }
  });

  it("leaves no English word in the Chinese record", () => {
    // Every abbreviation the printed game uses on purpose, plus card / goal /
    // rule ids.  Anything else Latin-script in a Chinese line is a leak.
    const allowed = /\b(?:CP|VP|DRM|MPIT|TE|TA|GW|EC|EF|TSRR|US|CSA|NG-\d+|IE-[A-Z]+-\d+|A\d{3})\b/g;
    // An unimplemented special names its handler id on purpose: the id is what
    // a developer needs to find it, and it has no display name.
    const handlerKeys = new Set(["unhandledSpecial"]);
    const leaks: string[] = [];
    for (const key of LOG_TEXT_KEYS) {
      if (handlerKeys.has(key)) continue;
      const zh = logText(SAMPLES[key], "zh_CN").replace(allowed, " ");
      const match = zh.match(/[A-Za-z]{3,}/);
      if (match !== null) leaks.push(`${key}: ${match[0]}`);
    }
    expect(leaks).toEqual([]);
  });

  it("renders an industrialization refusal code as the player-facing sentence", () => {
    const entry: LogTextEntry = {
      key: "industrializeRejected",
      power: "OT",
      args: {card: CARD_ID, reasons: "impulsive-ruler-response"},
    };
    expect(logText(entry, "en")).toContain(ieStringsFor("en").playBlock["impulsive-ruler-response"]);
    expect(logText(entry, "zh_CN")).toContain("世界紧张已增加，“冲动统治者”必须作为响应牌打出。");
    expect(logText(entry, "zh_CN")).not.toContain("impulsive-ruler-response");
  });

  it("says where a spaceless reserve army went instead of an unknown space", () => {
    const entry: LogTextEntry = {key: "recruited", power: "FR", args: {kind: "reserveArmy", space: null}};
    expect(logText(entry, "en")).toContain("holding box");
    expect(logText(entry, "en")).not.toContain("unknown space");
    expect(logText(entry, "zh_CN")).toContain("场外预备军框");
    expect(logText(entry, "zh_CN")).not.toContain("未知地区");
  });

  it("writes a placed control marker with its target space, in Chinese too", () => {
    const own: LogTextEntry = {key: "controlMarkerPlaced", power: "FR", args: {space: "manchuria", control: "FR"}};
    expect(logText(own, "en")).toBe("France placed a control marker in Manchuria.");
    expect(logText(own, "zh_CN")).toBe("法国在满洲放置了 1 个控制标记。");

    // A non-player marker names its owner; the actor stays the event's player,
    // and 清帝国 must not degrade to the home space's 上海.
    const qing: LogTextEntry = {key: "controlMarkerPlaced", power: "GE", args: {space: "shanghai", control: "Qing China"}};
    expect(logText(qing, "en")).toBe("Germany placed the Qing China control marker in Shanghai.");
    expect(logText(qing, "zh_CN")).toBe("德国在上海放置了清帝国控制标记。");

    // A Japan conquest placed through the card has the same shape.
    const japan: LogTextEntry = {key: "controlMarkerPlaced", power: "GE", args: {space: "korea", control: "Japan"}};
    expect(logText(japan, "zh_CN")).toBe("德国在朝鲜放置了日本控制标记。");
  });

  it("distinguishes an Indian recruit from a British or CW one", () => {
    const entry: LogTextEntry = {key: "recruited", power: "UK", args: {kind: "army", space: "bengal", indian: true}};
    expect(logText(entry, "en")).toContain("Indian army");
    expect(logText(entry, "zh_CN")).toContain("英印军");
    const cw: LogTextEntry = {key: "recruited", power: "UK", args: {kind: "army", space: "canada", cw: true}};
    expect(logText(cw, "en")).toContain("CW army");
    expect(logText(cw, "zh_CN")).toContain("自治领军");
    const arab: LogTextEntry = {key: "recruited", power: "OT", args: {kind: "army", space: "syria", ottoman: "arab"}};
    expect(logText(arab, "en")).toContain("Arab army");
    expect(logText(arab, "zh_CN")).toContain("阿拉伯军团");
  });

  it("names the counter a recruit placed", () => {
    const indian: LogTextEntry = {
      key: "recruited", power: "UK",
      args: {kind: "army", space: "bengal", indian: true, unit: {owner: "UK", kind: "army", flags: {indian: true}}},
    };
    expect(logText(indian, "zh_CN")).toBe("英国在孟加拉征募了英印军（殖民地人力）。");
    expect(logText(indian, "en")).toBe("United Kingdom recruited an Indian army in Bengal (colonial manpower).");

    const arabReserve: LogTextEntry = {
      key: "recruited", power: "OT", args: {kind: "reserveArmy", space: null, unit: {owner: "OT", kind: "reserveArmy", flags: {arab: true}}},
    };
    expect(logText(arabReserve, "zh_CN")).toBe("奥斯曼帝国征募了阿拉伯预备军，放入场外预备军框。");
    expect(logText(arabReserve, "en")).toContain("recruited an Arab reserve army into its holding box");
  });

  it("separates a refill from a recruit and names the counter it flipped", () => {
    const recruit: LogTextEntry = {key: "recruited", power: "GE", args: {kind: "army", space: "berlin"}};
    const refill: LogTextEntry = {
      key: "refilled", power: "GE", args: {kind: "army", space: "berlin", unit: {owner: "GE", kind: "army", flags: {}}},
    };
    expect(logText(refill, "zh_CN")).not.toBe(logText(recruit, "zh_CN"));
    expect(logText(refill, "zh_CN")).toContain("补充");
    expect(logText(refill, "zh_CN")).toContain("在柏林将军团");
    expect(logText(refill, "en")).toContain("refilled its army at Berlin");

    const first: LogTextEntry = {
      key: "refilled", power: "UK", args: {kind: "army", space: "london", unit: {owner: "UK", kind: "army", flags: {firstArmy: true}}},
    };
    expect(logText(first, "zh_CN")).toContain("第一军团");
    expect(logText(first, "en")).toContain("1st Army");

    const indian: LogTextEntry = {
      key: "refilled", power: "UK", args: {kind: "army", space: "bengal", unit: {owner: "UK", kind: "army", flags: {indian: true}}},
    };
    expect(logText(indian, "zh_CN")).toContain("英印军");

    const arabReserve: LogTextEntry = {
      key: "refilled", power: "OT", args: {kind: "reserveArmy", space: null, unit: {owner: "OT", kind: "reserveArmy", flags: {arab: true}}},
    };
    expect(logText(arabReserve, "zh_CN")).toContain("场外预备军框中的阿拉伯预备军");
    expect(logText(arabReserve, "en")).toContain("Arab reserve army in its holding box");
  });

  it("names the counter a Great War refit flipped", () => {
    const entry: LogTextEntry = {
      key: "gwManeuverAction", power: "UK",
      args: {kind: "refit", cost: 1, unitIds: ["u1"], unit: {owner: "UK", kind: "army", flags: {firstArmy: true}}},
    };
    expect(logText(entry, "zh_CN")).toContain("将第一军团整补至满编");
    expect(logText(entry, "en")).toContain("refitted its 1st Army");
    const legacy: LogTextEntry = {key: "gwManeuverAction", power: "UK", args: {kind: "refit", cost: 1, unitIds: ["u1"]}};
    expect(logText(legacy, "zh_CN")).toContain("整补一个陆军单位");
  });

  it("renders card, space and power arguments through the shared data", () => {
    const played = {key: "cardPlayed", power: "GE" as const, args: {card: CARD_ID, mode: "event"}};
    expect(logText(played, "en")).toContain(CARD.title);
    expect(logText(played, "zh_CN")).toContain(CARD.titleZh);

    const influence = {key: "influencePlaced", power: "FR" as const, args: {space: "paris"}};
    expect(logText(influence, "en")).toContain(SPACES.paris.name);
    expect(logText(influence, "zh_CN")).toContain(SPACES.paris.nameZh);

    const war = {key: "warDeclared", power: "GE" as const, args: {target: "FR", aim: "conquest", objectives: "paris"}};
    expect(logText(war, "en")).toContain(POWER_DEFS.FR.name);
    expect(logText(war, "zh_CN")).toContain(POWER_DEFS.FR.nameZh);
    expect(logText(war, "zh_CN")).toContain("征服");
  });

  it("spells out the 29.2 colonial-war modifiers instead of only their total", () => {
    const entry: LogTextEntry = {
      key: "colonialWar",
      args: {region: "africa", teRoll: 6, taRoll: 5, teTotal: 8, taTotal: 6, teMod: 2, taMod: 1, winner: "te", teSources: "navalSupremacy", taSources: "ef:GE,ef:GE"},
    };
    const en = logText(entry, "en");
    expect(en).toContain("modifiers TE +2, TA +1");
    expect(en).toContain("TE: naval supremacy");
    expect(en).toContain("TA: EF (Germany) ×2");
    const zh = logText(entry, "zh_CN");
    expect(zh).toContain("海军霸权");
    expect(zh).toContain("远征军（德国） ×2");
  });

  it("prints a scenario's outbreak with no inciting card and names its neutral Italy", () => {
    // A GW scenario's setup *is* the printed Outbreak Step, so the stored incident
    // is empty; a unified non-player Italy sits in the neutral box.
    const entry: LogTextEntry = {
      key: "greatWarOutbreak",
      args: {incident: "", te: "FR,UK,RU", ta: "GE,AU", neutrals: "OT", italy: "neutral"},
    };
    expect(logText(entry, "en")).toBe("The Great War breaks out. TE: France, United Kingdom, Russia; TA: Germany, Austria-Hungary; neutrals: Ottoman Empire, Italy.");
    expect(logText(entry, "zh_CN")).toBe("大战爆发。TE：法国、英国、俄国；TA：德国、奥匈帝国；中立：奥斯曼帝国、意大利。");
    expect(logText(entry, "zh_CN")).not.toContain("引发");
    // A neutral Italy alone still reads in the list, and a non-unified Italy adds nothing.
    const alone: LogTextEntry = {key: "greatWarOutbreak", args: {incident: "", te: "GE,FR,OT", ta: "UK,AU,RU", neutrals: "", italy: "neutral"}};
    expect(logText(alone, "zh_CN")).toContain("中立：意大利。");
    const none: LogTextEntry = {key: "greatWarOutbreak", args: {incident: "", te: "GE,FR,OT", ta: "UK,AU,RU", neutrals: "", italy: ""}};
    expect(logText(none, "zh_CN")).toContain("中立：无。");
  });

  it("names a single-turn scenario with one turn number", () => {
    // The Historical Great War is printed as turn 7 only; "turns 7-7" read as
    // if the scenario spanned two turns.
    const single: LogTextEntry = {key: "scenarioStarted", args: {scenario: "gwTutorial", name: "Historical Great War", firstTurn: 7, lastTurn: 7}};
    expect(logText(single, "en")).toBe("Historical Great War: turn 7.");
    expect(logText(single, "zh_CN")).toBe("历史大战剧本：第 7 回合。");
    // The Chinese line names the scenario from its own data, not the stored
    // English print, so no English reaches the record.
    const span: LogTextEntry = {key: "scenarioStarted", args: {scenario: "s1870", name: "1870 Scenario", firstTurn: 3, lastTurn: 6}};
    expect(logText(span, "zh_CN")).toBe("1870 剧本：第 3-6 回合。");
    const fallback: LogTextEntry = {key: "scenarioStarted", args: {scenario: "unknown", name: "Custom", firstTurn: 1, lastTurn: 2}};
    expect(logText(fallback, "zh_CN")).toBe("Custom：第 1-2 回合。");
  });

  it("spells out the Franco-Prussian concession and the deck-edit removal", () => {
    const zh = logText(SAMPLES.francoPrussianConcession, "zh_CN");
    expect(zh).toContain("阿尔萨斯-洛林、巴伐利亚、萨克森");
    expect(zh).toContain("关键区 10");
    expect(zh).toContain("关键区 8");
    expect(zh).toContain("停战 2 回合");
    expect(zh).toContain("同盟国倾向框");
    expect(zh).toContain("跳过德国的首个行动轮");
    // An old save with only the key totals still renders the short sentence.
    const legacy = logText({key: "francoPrussianConcession", power: "FR", args: {geKeys: 10, frKeys: 8}}, "zh_CN");
    expect(legacy).toBe("法国放弃普法战争：按印刷调整后德国 10 个、法国 8 个领土关键区。");

    const deckEdit = logText(SAMPLES.goalRemoved, "zh_CN");
    expect(deckEdit).toBe("奥匈帝国将 NG-30 从国家目标牌堆移除，保留 NG-29。");
    const returned = logText({key: "goalRemoved", power: "AU", args: {goal: "NG-30", kept: "NG-29"}}, "zh_CN");
    expect(returned).toBe("奥匈帝国将 NG-30 放回国家目标牌堆，保留 NG-29。");
  });

  it("names the displaced counter and never prints the raw domain", () => {
    const zh = logText(SAMPLES.unitDisplaced, "zh_CN");
    expect(zh).toBe("德国将军团从巴黎转移至柏林（5.7）。");
    const domainOnly = logText({key: "unitDisplaced", power: "FR", args: {owner: "FR", from: "alsace-lorraine", to: "champagne", kind: "land", eliminated: false}}, "zh_CN");
    expect(domainOnly).toBe("法国将陆军单位从阿尔萨斯-洛林转移至香槟（5.7）。");
    expect(domainOnly).not.toContain("land");
  });

  it("renders a lone non-player defender's victory without a player actor", () => {
    // Rule 15.4.2: the attacker's surrender is a defensive result for the
    // non-player defender, which has no player log actor and no treaty options.
    const entry: LogTextEntry = {key: "warVictory", args: {kind: "defensive", victor: "defender", treaties: 0}};
    expect(logText(entry, "en")).toContain("non-player defender");
    expect(logText(entry, "en")).toContain("defensive");
    expect(logText(entry, "zh_CN")).toContain("非玩家防守方");
  });

  it("names the card that funds a joining ally's or defender's war budget", () => {
    // 13.7 / 14.0: both cards are played to the table for a public budget.
    const joining = logText(SAMPLES.allyJoinedWar, "zh_CN");
    expect(joining).toContain("参战");
    expect(joining).toContain(`+${CARD.cp} CP`);
    expect(joining).not.toContain("隐藏卡牌");
    const volunteer: LogTextEntry = {
      key: "allyJoinedWar", power: "UK",
      args: {ally: "UK", card: CARD_ID, side: "defender", neutralVolunteer: true},
    };
    expect(logText(volunteer, "en")).toContain("volunteered");
    expect(logText(volunteer, "zh_CN")).toContain("志愿");
    // A save or an older fixture without the card keeps the short sentence.
    expect(logText({key: "allyJoinedWar", power: "GE", args: {ally: "AU"}}, "en"))
      .toContain("called");
    // The budget line itself already names its card; no "hidden card" either way.
    expect(logText(SAMPLES.warBudgetCard, "zh_CN")).toContain("战争预算");
  });

  it("never exposes a hidden card and keeps save state readable", () => {
    const hidden = {key: "cardRemoved", power: "FR" as const, args: {card: "hidden"}};
    expect(logText(hidden, "en")).toContain("hidden card");
    expect(logText(hidden, "zh_CN")).toContain("隐藏卡牌");
    expect(logText(hidden, "zh_CN")).not.toContain("hidden");

    const saved = {key: "saveCard", power: "GE" as const, args: {card: CARD_ID, saved: true}};
    const unsaved = {key: "saveCard", power: "GE" as const, args: {card: CARD_ID, saved: false}};
    expect(logText(saved, "zh_CN")).toContain("保留");
    expect(logText(unsaved, "zh_CN")).toContain("取消保留");
  });

  it("renders limited-war settlement issues and truce terms", () => {
    const settlement = {
      key: "warSettlementIssues",
      args: {issues: "too-many-treaties:2>1,treaty-not-applied:colonialCession"},
    };
    expect(logText(settlement, "en")).toContain("only 1 allowed");
    expect(logText(settlement, "en")).toContain("colonial cession was not applied");
    expect(logText(settlement, "zh_CN")).toContain("只允许 1 个");
    expect(logText(settlement, "zh_CN")).toContain("殖民地割让未生效");

    const ended = {
      key: "warEnded",
      power: "GE" as const,
      args: {victor: "attacker", truceTurns: 1, reserves: 3},
    };
    expect(logText(ended, "en")).toContain("1-turn truce");
    expect(logText(ended, "en")).toContain("3 reserve units returned");
    expect(logText(ended, "zh_CN")).toContain("停战 1 回合");
    expect(logText(ended, "zh_CN")).toContain("归还 3 个预备军单位");

    const realignment = {
      key: "treatyApplied",
      power: "GE" as const,
      args: {option: "realignment", target: "FR", spaces: "", minor: "German minors"},
    };
    expect(logText(realignment, "zh_CN")).toContain("德意志诸小国");
  });

  it("shows GW #2's Italy chit moving from one box to another", () => {
    // A TA-aligned Italy joining on a TE play is shifted and pinned; the log must
    // name both boxes so the marker never looks like it stayed put.
    const entry: LogTextEntry = {
      key: "gwMajorEntry",
      power: "FR",
      args: {major: "IT", side: "te", roll: 5, from: "taAligned", to: "teAligned", box: "teAligned", entered: true},
    };
    expect(logText(entry, "en")).toContain("shifts toward the TE alliance");
    expect(logText(entry, "en")).toContain("TA aligned");
    expect(logText(entry, "en")).toContain("TE aligned");
    expect(logText(entry, "zh_CN")).toContain("同盟国倾向框");
    expect(logText(entry, "zh_CN")).toContain("协约国倾向框");
    // An old log entry carrying only `box` still renders one box, not "null".
    const legacy: LogTextEntry = {
      key: "gwMajorEntry",
      power: "FR",
      args: {major: "IT", side: "te", roll: 5, box: "teAligned", entered: true},
    };
    expect(logText(legacy, "en")).not.toContain("null");
    expect(logText(legacy, "zh_CN")).toContain("协约国倾向框");
  });

  it("falls back to a readable label, never raw JSON", () => {
    const rendered = logText({key: "someBrandNewEvent", args: {card: CARD_ID, space: "paris"}}, "en");
    expect(rendered).toBe("Untranslated log entry: Some brand new event");
    expect(rendered).not.toMatch(/[{}]/);
    expect(logText({key: "someBrandNewEvent"}, "zh_CN")).toContain("未翻译的日志");
  });

  it("keeps the en and zh_CN UI dictionaries structurally identical", () => {
    const en = ieStringsFor("en");
    const zh = ieStringsFor("zh_CN");
    expect(dictionaryShape(zh)).toEqual(dictionaryShape(en));
    expect(Object.keys(en.pendingKind).sort()).toEqual(Object.keys(zh.pendingKind).sort());
    expect(Object.values(en.pendingKind).every((value) => value.length > 0)).toBe(true);
    expect(Object.values(zh.pendingKind).every((value) => value.length > 0)).toBe(true);
  });
});

describe("engine refusal reasons in the log", () => {
  it("translates a recruit refusal's reason list, not just the sentence around it", () => {
    const entry: LogTextEntry = {
      key: "recruitRejected",
      power: "GE",
      args: {kind: "army", space: "berlin", reasons: "Stacking limit reached | Not a home space"},
    };
    expect(logText(entry, "zh_CN")).toContain("已达堆叠上限 | 不是本国核心领土");
    expect(logText(entry, "zh_CN")).not.toContain("Stacking limit");
    expect(logText(entry, "en")).toContain("Stacking limit reached | Not a home space");
  });

  it("translates a Polish build refusal", () => {
    const entry: LogTextEntry = {
      key: "polishRecruitRejected",
      power: "RU",
      args: {kind: "army", space: null, reasons: "Poland is not independent"},
    };
    expect(logText(entry, "zh_CN")).toContain("波兰尚未独立");
  });

  it("translates the colonial-war stability cause", () => {
    const entry: LogTextEntry = {key: "gwColonialStability", power: "UK", args: {delta: -1, reason: "lost the africa colonial war"}};
    expect(logText(entry, "zh_CN")).toContain("输掉了非洲殖民战争");
    expect(logText(entry, "en")).toContain("lost the africa colonial war");
  });

  it("names the AU special action in Chinese", () => {
    const entry: LogTextEntry = {
      key: "auActionRejected",
      power: "AU",
      args: {action: "expandCitizenship", nationality: "Italians", reasons: "Italians already has full citizenship"},
    };
    expect(logText(entry, "zh_CN")).toContain("扩大公民权");
    expect(logText(entry, "zh_CN")).toContain("已获得完整公民权");
    expect(logText(entry, "en")).toContain("citizenship");
  });
});
