/**
 * Rule 12.17.2's printed order — 13.7's card and 14.0's calls are optional, but
 * 14.2's alliance shift is mandatory, so the defender's setup cannot close while
 * the both-neutral 8.2 choice is still open.  The engine refuses it, and every
 * primacy hand-off settles the choice under the power that owed it.
 */
import type {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import {ImperialElegyState, Power, POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {createWarState} from "./engine/limitedWar";
import {BISMARCK_HOME_CARD} from "./engine/rules";
import {
  BALANCE_OF_POWER_CARD,
  chooseAllianceShift,
  chooseWarAim,
  chooseWarPrimary,
  declareWar,
  finishWarDefenseSetup,
  playBalanceOfPower,
  playCard,
  resolvePending,
  startWarManeuver,
} from "./moves";

const makeCtx = (playerID: string | null = "0", dice: number[] = []): Ctx => {
  let index = 0;
  return {
    playerID,
    random: {Die: (_sides: number) => dice[Math.min(index++, dice.length - 1)] ?? 3},
    events: {setPhase: () => undefined, setActivePlayers: () => undefined, endGame: () => undefined, endTurn: () => undefined},
    turn: 1,
    phase: "action",
  } as unknown as Ctx;
};

const seat = (power: Power): string => String(POWERS.indexOf(power));

const fresh = (): ImperialElegyState => setupImperialElegy(makeCtx());

const beginAction = (G: ImperialElegyState, active: Power = "GE", cp = 4): void => {
  G.phase = "action";
  G.activePower = active;
  G.cpRemaining = cp;
  G.pending = null;
  G.war = null;
};

/** GE declares a conquest war on FR with both chits neutral, so 8.2 asks FR. */
const declareBothNeutral = (G: ImperialElegyState): void => {
  beginAction(G);
  expect(declareWar(G, makeCtx(seat("GE")), "FR", "conquest", ["alsace-lorraine"], 2)).toBeUndefined();
  expect(G.war?.defenderShift).toMatchObject({to: null, choice: true});
};

/** The same declaration through the aim step, so the war sits at `alliance`. */
const allianceBothNeutral = (G: ImperialElegyState): void => {
  declareBothNeutral(G);
  expect(chooseWarAim(G, makeCtx(seat("GE")), "conquest")).toBeUndefined();
  expect(G.war?.status).toBe("alliance");
};

describe("12.17.2 — the mandatory 14.2 shift blocks the setup close", () => {
  test("finishWarDefenseSetup is refused while the both-neutral choice is open", () => {
    const G = fresh();
    allianceBothNeutral(G);
    const before = JSON.stringify(G.war);
    expect(finishWarDefenseSetup(G, makeCtx(seat("FR")))).toBe(INVALID_MOVE);
    expect(JSON.stringify(G.war)).toBe(before);
    expect(G.war?.defenderSetupDone).toBe(false);
    expect(G.log.some((entry) => entry.key === "warDefenseRefused" && entry.args?.reason === "alliance-shift-open")).toBe(true);
  });

  test("choosing the box lets the defender close its setup", () => {
    const G = fresh();
    allianceBothNeutral(G);
    expect(chooseAllianceShift(G, makeCtx(seat("FR")), "te")).toBeUndefined();
    expect(G.war?.defenderShift?.choice).toBe(false);
    expect(G.powers.FR.alliance).toBe("teAligned");
    expect(finishWarDefenseSetup(G, makeCtx(seat("FR")))).toBeUndefined();
    expect(G.war?.defenderSetupDone).toBe(true);
  });

  test("a determined direction never blocked the setup to begin with", () => {
    const G = fresh();
    G.powers.GE.alliance = "taCommitted";
    beginAction(G);
    expect(declareWar(G, makeCtx(seat("GE")), "FR", "conquest", ["alsace-lorraine"], 2)).toBeUndefined();
    expect(chooseWarAim(G, makeCtx(seat("GE")), "conquest")).toBeUndefined();
    expect(G.war?.defenderShift?.choice).toBe(false);
    expect(finishWarDefenseSetup(G, makeCtx(seat("FR")))).toBeUndefined();
  });

  test("only the primary defender closes it; an outsider is refused", () => {
    const G = fresh();
    allianceBothNeutral(G);
    expect(chooseAllianceShift(G, makeCtx(seat("FR")), "ta")).toBeUndefined();
    expect(finishWarDefenseSetup(G, makeCtx(seat("GE")))).toBe(INVALID_MOVE);
    expect(finishWarDefenseSetup(G, makeCtx(seat("UK")))).toBe(INVALID_MOVE);
  });

  test("the choice cannot be answered after the setup has closed", () => {
    const G = fresh();
    G.powers.GE.alliance = "taAligned";
    beginAction(G);
    expect(declareWar(G, makeCtx(seat("GE")), "FR", "conquest", ["alsace-lorraine"], 2)).toBeUndefined();
    expect(chooseWarAim(G, makeCtx(seat("GE")), "conquest")).toBeUndefined();
    expect(finishWarDefenseSetup(G, makeCtx(seat("FR")))).toBeUndefined();
    expect(chooseAllianceShift(G, makeCtx(seat("FR")), "te")).toBe(INVALID_MOVE);
  });
});

describe("primacy hand-offs settle the open 8.2 choice first", () => {
  test("chooseWarPrimary settles the old primary's choice before the records move", () => {
    const G = fresh();
    // Bismarck's two-target clause: FR and AU are both attacked and both neutral,
    // with AU named primary, so the primary owes the 8.2 box.
    beginAction(G, "GE");
    // 12.17 errata: a home-card declaration spends the card, not banked CP.
    G.cpRemaining = 0;
    G.turn = 5;
    G.powers.GE.hand = [BISMARCK_HOME_CARD];
    G.powers.GE.selectedHomeCard = BISMARCK_HOME_CARD;
    expect(playCard(G, makeCtx(seat("GE")), BISMARCK_HOME_CARD, "event")).toBeUndefined();
    expect(declareWar(G, makeCtx(seat("GE")), "FR", "unification", ["alsace-lorraine"], 3, {
      secondTarget: "AU",
      primary: "AU",
    })).toBeUndefined();
    expect(G.war?.defender).toBe("AU");
    expect(G.war?.defenderShift?.choice).toBe(true);

    expect(chooseWarPrimary(G, makeCtx(seat("AU")), "FR")).toBeUndefined();
    expect(G.war?.defender).toBe("FR");
    // The conceded power's choice was settled (Triple Entente default) instead of
    // travelling to `coDefenderShift`, where `chooseAllianceShift` could never answer it.
    expect(G.war?.defenderShift?.choice).toBe(false);
    expect(G.war?.coDefenderShift).toMatchObject({power: "AU", choice: false});
    expect(G.powers.AU.alliance).toBe("teAligned");
    expect(finishWarDefenseSetup(G, makeCtx(seat("FR")))).toBeUndefined();
  });
});

describe("Balance of Power settles the original defender's choice", () => {
  test("accepting the UK's aid defaults the open 8.2 choice first", () => {
    const G = fresh();
    declareBothNeutral(G);
    expect(chooseWarAim(G, makeCtx(seat("GE")), "conquest")).toBeUndefined();
    G.powers.UK.hand.push(BALANCE_OF_POWER_CARD);
    expect(playBalanceOfPower(G, makeCtx(seat("UK")))).toBeUndefined();
    expect(G.pending?.kind).toBe("balanceOfPower");
    expect(resolvePending(G, makeCtx(seat("FR")), "accept")).toBeUndefined();
    // 14.2.1: only the originally attacked power shifts, so its choice is settled
    // (the documented Triple Entente default) before primacy moves to the UK.
    expect(G.war?.defender).toBe("UK");
    expect(G.powers.FR.alliance).toBe("teAligned");
    expect(G.war?.defenderShift?.choice).toBe(false);
    // The new primary can now close its setup.
    expect(finishWarDefenseSetup(G, makeCtx(seat("UK")))).toBeUndefined();
    expect(G.war?.defenderSetupDone).toBe(true);
  });
});

describe("lone non-player defenders are outside the gate", () => {
  test("a minor defending alone has no 8.2 choice and no setup window", () => {
    const G = fresh();
    G.phase = "wartime";
    G.activePower = "GE";
    G.pending = null;
    G.battle = null;
    G.war = createWarState(G, "GE", "Denmark" as Power, "conquest", ["schleswig-holstein"], 2, {
      minor: {minor: "Denmark", ally: null},
    });
    G.war.status = "alliance";
    // 15.4.2: a minor has no alliance chit, so there is no choice to block; the
    // attacker advances straight from the alliance step.
    expect(G.war.defenderShift ?? null).toBeNull();
    expect(startWarManeuver(G, makeCtx(seat("GE")))).toBeUndefined();
    expect(G.war.status).toBe("maneuver");
  });
});
