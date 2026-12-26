/**
 * A105 Impulsive Ruler — the game's one mandatory response card (9.1.5): "It must
 * be played as a response card when its conditions are met. Once its event is
 * resolved, the player who played it does not get any CP to spend ... but instead
 * draws another card."  The card adds the response-play WTT increase and the
 * printed CP gate ("May be played for CP if you have 3 or fewer cards in your
 * hand ... If played for CP the event does not trigger.").
 *
 * `card.type` is `mandatoryResponse`, so the event path is closed. The card uses
 * `playResponseCard` when WTT rises and `playCard` only for its permitted CP mode.
 */
import type {Ctx} from "boardgame.io";
import {INVALID_MOVE} from "boardgame.io/core";
import type {ImperialElegyState, Power} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {cpPlayability} from "./engine/playability";
import {canPassNow, cpChain, industrialize, pass, playCard, playResponseCard, resolvePending} from "./moves";

const makeCtx = (dice: number[] = [], playerID: string | null = "5"): Ctx => {
  let index = 0;
  return {
    playerID,
    random: {Die: (sides: number) => dice[Math.min(index++, dice.length - 1)] ?? 3},
    events: {setPhase: () => undefined, setActivePlayers: () => undefined, endGame: () => undefined, endTurn: () => undefined},
    turn: 1,
    phase: "action",
  } as unknown as Ctx;
};

const seat = (power: Power): string => String(POWERS.indexOf(power));
const OTHER = "IE-A018";

/** OT's own unused impulse with only A105 in hand and no WTT increase. */
const fresh = (): ImperialElegyState => {
  const G = setupImperialElegy(makeCtx());
  G.phase = "action";
  G.activePower = "OT";
  G.pending = null;
  G.battle = null;
  G.cpRemaining = 0;
  G.wtt = 1;
  for (const power of POWERS) {
    G.powers[power].hand = [];
    G.powers[power].flags.actionCpSpentThisImpulse = false;
    delete G.powers[power].flags.savedCards;
  }
  G.powers.OT.hand = ["IE-A105"];
  return G;
};

test("A105 cannot be played as an event without its WTT trigger", () => {
  const G = fresh();
  expect(playCard(G, makeCtx([], seat("OT")), "IE-A105", "event")).toBe(INVALID_MOVE);
  expect(G.powers.OT.hand).toContain("IE-A105");
  expect(G.log.some((entry) => entry.key === "impulsiveRuler")).toBe(false);
});

test("a mandatory response grants no CP and draws a card instead", () => {
  const G = fresh();
  G.flags.wttIncreasedTurn = G.turn;
  const handBefore = G.powers.OT.hand.length;
  expect(playResponseCard(G, makeCtx([], seat("OT")), "IE-A105")).toBeUndefined();
  // 9.1.5: no CP to spend, and the printed compensation is one extra card.
  expect(G.cpRemaining).toBe(0);
  expect(G.powers.OT.hand.length).toBe(handBefore);
  expect(G.powers.OT.hand).not.toContain("IE-A105");
  expect(G.discard).toContain("IE-A105");
  expect(G.log.some((entry) => entry.key === "impulsiveRuler")).toBe(true);
});

test("the mandatory response increases the WTT as printed", () => {
  const G = fresh();
  G.wtt = 2;
  G.flags.wttIncreasedTurn = G.turn;
  expect(playResponseCard(G, makeCtx([], seat("OT")), "IE-A105")).toBeUndefined();
  expect(G.wtt).toBe(3);
});

test("A105 only blocks passing while its WTT response is available", () => {
  const quiet = fresh();
  expect(canPassNow(quiet, "OT")).toBe(true);
  expect(pass(quiet, makeCtx([], seat("OT")))).toBeUndefined();
  expect(quiet.passed).toContain("OT");

  const triggered = fresh();
  triggered.flags.wttIncreasedTurn = triggered.turn;
  expect(canPassNow(triggered, "OT")).toBe(false);
  expect(pass(triggered, makeCtx([], seat("OT")))).toBe(INVALID_MOVE);
});

test("the printed CP gate refuses a CP play with four cards in hand", () => {
  const G = fresh();
  G.powers.OT.hand = ["IE-A105", OTHER, OTHER, OTHER];
  expect(cpPlayability(G, "OT", "IE-A105")).toMatchObject({ok: false, reason: "impulsive-ruler-hand"});
  G.powers.OT.hand = ["IE-A105", OTHER, OTHER];
  expect(cpPlayability(G, "OT", "IE-A105")).toMatchObject({ok: true});
});

test("a CP play of the mandatory response does not resolve its event", () => {
  const G = fresh();
  G.powers.OT.hand = ["IE-A105", OTHER, OTHER];
  const wtt = G.wtt;
  expect(playCard(G, makeCtx([], seat("OT")), "IE-A105", "cp")).toBeUndefined();
  // 12.0 + the card text: "If played for CP the event does not trigger."
  expect(G.wtt).toBe(wtt);
  expect(G.cpRemaining).toBe(2);
  expect(G.log.some((entry) => entry.key === "impulsiveRuler")).toBe(false);
});

test("while the WTT trigger stands, the industrialization slot resolves no A105 event either", () => {
  const G = fresh();
  G.powers.OT.hand = ["IE-A105", OTHER];
  const wtt = G.wtt;
  // The slot would resolve the event (12.13) and raise the WTT again, which the
  // card's "MUST be played as a response card" forbids — same as the CP mode.
  G.flags.wttIncreasedTurn = G.turn;
  expect(industrialize(G, makeCtx([], seat("OT")), "IE-A105")).toBe(INVALID_MOVE);
  expect(G.powers.OT.industryCard).toBeNull();
  expect(G.powers.OT.hand).toContain("IE-A105");
  expect(G.wtt).toBe(wtt);
});

test("A105 may industrialize when no WTT rise is live (the slot is not a CP play)", () => {
  const G = fresh();
  G.powers.OT.hand = ["IE-A105", OTHER];
  // Europeanization forbids an OT card in the slot, so use Germany's own impulse.
  G.activePower = "GE";
  G.powers.GE.hand = ["IE-A105", OTHER];
  expect(industrialize(G, makeCtx([], seat("GE")), "IE-A105")).toBeUndefined();
  expect(G.powers.GE.industryCard).toBe("IE-A105");
});

test("A105 joins the CP chain only when its printed CP clause permits the event", () => {
  const G = fresh();
  G.activePower = "GE";
  G.powers.GE.hand = ["IE-A105", OTHER, OTHER, OTHER];
  // Four cards in hand: the printed "3 or fewer" clause refuses the event the
  // chain would resolve, so the chain refuses the card.
  const wtt = G.wtt;
  expect(cpChain(G, makeCtx([], seat("GE")), "IE-A105")).toBe(INVALID_MOVE);
  expect(G.powers.GE.hand).toContain("IE-A105");
  expect(G.wtt).toBe(wtt);
});

test("A105 reaching WTT 5 forces the GW even if an A067 +2 crisis DRM is still pending", () => {
  const G = fresh();
  G.activePower = "OT";
  G.wtt = 4;
  // A067's response event leaves a +2 DRM on the next crisis roll.
  G.flags.crisisDrm = 2;
  G.flags.wttIncreasedTurn = G.turn;
  expect(playResponseCard(G, makeCtx([5], seat("OT")), "IE-A105")).toBeUndefined();
  // WTT reached 5 through A105: the Crisis Table decision opens.
  expect(G.pending?.kind).toBe("crisis");
  expect(resolvePending(G, makeCtx([5], seat("OT")), "roll")).toBeUndefined();
  // The single drawn neutral (AU, from the rapid crisis result) chooses its side; the GW outbreak follows.
  if (G.pending?.kind === "crisisAlliance") {
    expect(resolvePending(G, makeCtx([], seat(G.pending.power)), G.pending.options[0].id)).toBeUndefined();
  }
  // Playbook #105: the GW occurs no matter the crisis roll; 5 with the
  // stale +2 DRM would otherwise be an International Conference (GW inactive,
  // WTT reset to 4). It stays active and the WTT is 5 (outbreak).
  expect(G.gw?.active).toBe(true);
  expect(G.wtt).toBe(5);
});
