import type {Controller, Power, ReligionArea} from "./constant/general";

export interface EspionageState {
    jesuits: string[];
    jesuitsOnCard: number;
    douai: boolean;
    mary: "scotland" | "captured" | "dead";
    maryBonusTurn?: number;
    walsingham?: "offensive" | "defensive";
    /** Impulse in which the marker was played, for #102 response timing. */
    walsinghamImpulse?: number;
    cipherKeys: Partial<Record<Power, Power>>;
    nextDraw: Partial<Record<Power, number>>;
    /** Snapshots, filtered by playerView. Never copy these into the public log. */
    inspections: {viewer: Power; target: Power; cards: string[]}[];
    catholicRebellionVictory?: boolean;
}

export interface PendingEspionage {
    kind: "intelligence" | "assassination" | "rebellion" | "jesuitEvent" | "walsingham" | "northernRising" | "massacre" | "doubleAgent" | "johnHawkins";
    power: Power;
    targetPower: Power;
    responding: Power;
    step: "responses" | "offense" | "neutralize" | "extraNeutralize" | "defense" | "mary" |
        "conversions" | "unrest" | "rebelTarget" | "rebelLosses" | "rebelSpaces" |
        "jesuitPlace" | "jesuitMove" | "jesuitDestination" | "priestHoles" | "displace" |
        "northernConvert" | "northernUnrest" | "massacreConvert" | "massacreAssassinate" | "walsinghamResponse" |
        "staffordResponse" | "walsinghamBonus";
    target?: string;
    cp: number;
    remaining: number;
    used: string[];
    responseQueue?: Power[];
    attackBonus?: number;
    attack?: number[];
    defense?: number[];
    conversionDice?: number[];
    converted?: string[];
    conversionBase?: string[];
    conversionSide?: "catholic" | "protestant";
    /** Areas this conversion batch may affect (18.5 condition a). */
    conversionAreas?: ReligionArea[];
    unrest?: boolean;
    rebellionAfterConversions?: boolean;
    /**
     * True while a #81 played during this action may still be answered by
     * #102.  A marker set in an earlier action cannot be cancelled.
     */
    walsinghamFresh?: boolean;
    event?: string;
    movingJesuit?: string;
    neutralizeReturn?: "offense" | "walsingham" | "extraNeutralize" | "topcliffe";
    neutralizedOperatives?: string[];
    /**
     * #81 nested response: an English response is resolving while this outer
     * espionage action waits to finish its neutralization effect.
     */
    walsinghamReturn?: PendingEspionage;
    /** The outer neutralization choice held while England decides on #81. */
    walsinghamChoice?: string;
    walsinghamStep?: "neutralize" | "extraNeutralize" | "defense" | "event" | "responses";
    /**
     * True when #81 option 2 was played as an Event (not as a nested
     * response).  After the removal the English player chooses whether to
     * conduct the bonus Gain Intelligence and which power to target.
     */
    walsinghamEvent?: boolean;
    /** #102 holders still deciding whether to cancel a nested #81. */
    staffordQueue?: Power[];
    /**
     * A card event's remaining printed effect (for example #80 The Black
     * Queen's "then draw a card") waits until its embedded Espionage action
     * finishes, including a nested #81 response.
     */
    deferredEvent?: {power: Power; draw?: number; log?: string};
    protectedJesuit?: string;
    priestQueue?: Power[];
    displacements?: {owner: Power; controller: Controller; from: string; kind: "land" | "naval"}[];
    rebellionRegularsPending?: string;
}
