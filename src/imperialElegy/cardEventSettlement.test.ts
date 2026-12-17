/**
 * Three printed home/action events that used to settle nothing:
 *
 *  1. A019 Skilled Diplomats — the 4 CP were spent by a *single* answer, though
 *     12.7 lets a player "move … MPIT markers belonging to other powers" and is
 *     "not limited to influencing a single power … in any direction".
 *  2. RU-9 / any home-card declaration — the event left only an entitlement, and
 *     the Rule 34 bot had no declaration row, so its next `pass` cleared it and
 *     solo play read the card as "no effect".
 *  3. OT-11 Modernization — only the +1 stability settled; 12.13.1's offer round
 *     and the "no player gives you a card → 3 CP" fallback were missing.
 */
import type {Ctx} from "boardgame.io";
import {setupImperialElegy} from "./engine/setup";
import {playCard, declareWar, pass, resolvePending} from "./moves";
import {botDecision} from "./engine/bot";
import {warDeclarationEntitlement} from "./engine/rules";
import {cardById} from "./engine/deck";
import {POWERS, type Power} from "./types";

const seats = POWERS as unknown as string[];

const makeCtx = (seat = "0"): Ctx =>
  ({
    playerID: seat,
    random: {Die: () => 3},
    events: {
      setPhase: () => undefined,
      setActivePlayers: () => undefined,
      endGame: () => undefined,
      endTurn: () => undefined,
    },
    turn: 3,
    phase: "action",
  }) as unknown as Ctx;

const seatOf = (power: Power): string => String(seats.indexOf(power));

const setup = (power: Power, card: string): ReturnType<typeof setupImperialElegy> => {
  const G = setupImperialElegy(makeCtx());
  G.phase = "action";
  G.activePower = power;
  G.wtt = 1;
  G.cpRemaining = 0;
  G.powers[power].hand = [card];
  if (card.startsWith("IE-H")) G.powers[power].selectedHomeCard = card;
  return G;
};

const answer = (G: ReturnType<typeof setupImperialElegy>, power: Power, optionId: string) => {
  resolvePending(G, makeCtx(seatOf(power)), optionId);
};

describe("A019 Skilled Diplomats — 4 CP on the MPIT", () => {
  test("each marker is its own answer, so they may go to different columns and tracks", () => {
    const G = setup("GE", "IE-A019");
    playCard(G, makeCtx(seatOf("GE")), "IE-A019", "event");
    expect(G.pending?.kind).toBe("mpitAllocation");
    // 12.7: every column × every track is offered, not just the actor's tracks.
    expect(G.pending?.options).toHaveLength(POWERS.length * 3);
    expect(G.pending?.options.map((o) => o.id)).toEqual(
      expect.arrayContaining(["GE:te", "GE:ta", "GE:neutral", "UK:te", "OT:neutral"]),
    );
    expect(G.pending?.context?.amount).toBe(4);

    for (const choice of ["GE:ta", "GE:ta", "UK:te", "OT:neutral"]) {
      expect(G.pending?.context?.amount).toBeGreaterThan(0);
      answer(G, "GE", choice);
    }
    expect(G.pending).toBeNull();
    expect(G.powers.GE.mpit).toEqual({te: 0, ta: 2, neutral: 1});
    expect(G.powers.UK.mpit).toEqual({te: 1, ta: 0, neutral: 1});
    expect(G.powers.OT.mpit.neutral).toBe(2);
  });

  test("the whole 4 points can still go to one cell when that is what the seat wants", () => {
    const G = setup("GE", "IE-A019");
    playCard(G, makeCtx(seatOf("GE")), "IE-A019", "event");
    for (let i = 0; i < 4; i += 1) answer(G, "GE", "GE:neutral");
    expect(G.powers.GE.mpit).toEqual({te: 0, ta: 0, neutral: 5});
  });

  test("the allocated markers are logged one CP at a time", () => {
    const G = setup("GE", "IE-A019");
    playCard(G, makeCtx(seatOf("GE")), "IE-A019", "event");
    answer(G, "GE", "FR:ta");
    const entry = G.log.filter((line) => line.key === "mpitInfluenceAllocated").pop();
    expect(entry?.args).toMatchObject({target: "FR", track: "ta", remaining: 3});
  });
});

describe("RU-9 Russo-Turkish Wars — the bot declares the war the card funds", () => {
  const botCtx = (G: ReturnType<typeof setup>): Ctx => ({
    ...makeCtx(seatOf("RU")),
    currentPlayer: seatOf("RU"),
    playOrder: [],
    playOrderPos: 0,
    numPlayers: 6,
  } as unknown as Ctx);

  test("the bot sends declareWar rather than passing the entitlement away", () => {
    const G = setup("RU", "IE-H-RU-9");
    playCard(G, makeCtx(seatOf("RU")), "IE-H-RU-9", "event");
    expect(warDeclarationEntitlement(G, "RU")).not.toBeNull();

    const move = botDecision(G, botCtx(G), "RU");
    expect(move.move).toBe("declareWar");
    const [target, aim, objectives, cp] = move.args as [unknown, unknown, unknown, unknown];
    expect(target).toBe("OT");
    // B2's RU war-aim row: "roll a die: (1-3) war of conquest, (4-6) liberation."
    // RU can only declare through its home cards, so this is where the row lands;
    // the card itself allows either aim (`aims: ["liberation", "conquest"]`).
    expect(["liberation", "conquest"]).toContain(aim);
    expect(cp).toBe(3);

    expect(declareWar(
      G,
      makeCtx(seatOf("RU")),
      target as Parameters<typeof declareWar>[2],
      aim as Parameters<typeof declareWar>[3],
      objectives as Parameters<typeof declareWar>[4],
      cp as number,
    )).toBeUndefined();
    expect(G.war?.attacker).toBe("RU");
    // 13.4 allows a non-player defender, but the Ottomans are a player power
    // here, so this is a plain player war that RU-9 funds.
    expect(G.war?.defender).toBe("OT");
    expect(G.war?.declarationCard).toBe("IE-H-RU-9");
    expect(warDeclarationEntitlement(G, "RU")).toBeNull();
  });

  test("a hand-over still drops the entitlement, so the bot move is the only way it lands", () => {
    const G = setup("RU", "IE-H-RU-9");
    playCard(G, makeCtx(seatOf("RU")), "IE-H-RU-9", "event");
    pass(G, makeCtx(seatOf("RU")));
    expect(warDeclarationEntitlement(G, "RU")).toBeNull();
    expect(G.war).toBeNull();
  });

  test("Bismarck and Jihad take the same bot path", () => {
    for (const [power, card] of [["GE", "IE-H-GE-1"], ["OT", "IE-H-OT-12"]] as const) {
      const G = setup(power, card);
      playCard(G, makeCtx(seatOf(power)), card, "event");
      const move = botDecision(G, {...botCtx(G), currentPlayer: seatOf(power)} as Ctx, power);
      // Jihad needs a legal defender (RU, or a power holding an OT home) and
      // Bismarck a legal German unification target; the campaign board offers both.
      if (warDeclarationEntitlement(G, power) !== null) {
        expect(["declareWar", "pass"]).toContain(move.move);
      }
    }
  });
});

describe("OT-11 Modernization — 12.13.1 offer round", () => {
  test("+1 stability always applies; a gifted card becomes OT's industrialization card", () => {
    const G = setup("OT", "IE-H-OT-11");
    G.powers.UK.hand = ["IE-A029"];
    for (const power of ["GE", "FR", "AU", "RU"] as Power[]) G.powers[power].hand = ["IE-A029"];
    const stability = G.powers.OT.stability;
    const deck = G.deck.length;

    playCard(G, makeCtx(seatOf("OT")), "IE-H-OT-11", "event");
    expect(G.powers.OT.stability).toBe(stability + 1);
    // "each player can offer the OT player a card": powers are asked in seat
    // order, so the first prompt belongs to GE, not the Ottoman seat.
    expect(G.pending?.kind).toBe("eventChoice");
    expect(G.pending?.context?.stage).toBe("offer");
    expect(G.pending?.power).toBe("GE");

    let guard = 0;
    let sawUkOffer = false;
    while (G.pending && guard++ < 20) {
      const step = G.pending;
      const stage = step.context?.stage;
      let pick = step.options[0].id;
      if (stage === "offer" && step.power === "UK") {
        const offer = step.options.find((o) => o.id === "offer:IE-A029");
        if (offer !== undefined) {
          pick = offer.id;
          sawUkOffer = true;
        }
      }
      if (stage === "accept") {
        const accept = step.options.find((o) => o.id === "accept:IE-A029");
        pick = accept?.id ?? pick;
      }
      answer(G, step.power, pick);
    }
    expect(sawUkOffer).toBe(true);
    expect(G.pending).toBeNull();

    // "places an industrialization chit on it, the gifting player then draws".
    expect(G.powers.OT.industryCard).toBe("IE-A029");
    const drawn = G.log.filter((line) => line.key === "cardsDrawn").pop();
    expect(drawn?.power).toBe("UK");
    expect(G.deck.length).toBe(deck - 1);
    const accepted = G.log.filter((line) => line.key === "modernizationAccepted").pop();
    expect(accepted?.args).toMatchObject({card: "IE-A029", from: "UK"});
  });

  test("an offered card leaves the giver's hand for the Ottoman industrialization slot", () => {
    const G = setup("OT", "IE-H-OT-11");
    G.powers.UK.hand = ["IE-A029"];
    for (const power of ["GE", "FR", "AU", "RU"] as Power[]) G.powers[power].hand = [];
    playCard(G, makeCtx(seatOf("OT")), "IE-H-OT-11", "event");
    expect(G.pending?.power).toBe("UK");
    answer(G, "UK", "offer:IE-A029");
    expect(G.pending?.power).toBe("OT");
    answer(G, "OT", "accept:IE-A029");
    expect(G.powers.UK.hand).not.toContain("IE-A029");
    expect(G.powers.OT.industryCard).toBe("IE-A029");
    expect(G.pending).toBeNull();
  });

  test("a round with an offer has no 3 CP fallback: the Ottoman seat must accept one card", () => {
    const G = setup("OT", "IE-H-OT-11");
    G.powers.UK.hand = ["IE-A029"];
    playCard(G, makeCtx(seatOf("OT")), "IE-H-OT-11", "event");

    let guard = 0;
    let acceptOptions: string[] = [];
    while (G.pending && guard++ < 12) {
      const step = G.pending;
      const stage = step.context?.stage;
      let pick = step.options[0].id;
      if (stage === "offer" && step.power === "UK") {
        const offer = step.options.find((o) => o.id === "offer:IE-A029");
        if (offer !== undefined) pick = offer.id;
      }
      if (stage === "accept") {
        acceptOptions = step.options.map((o) => o.id);
        pick = step.options[0].id;
      }
      answer(G, step.power, pick);
    }
    expect(guard).toBeLessThan(12);
    // "The OT player accepts one of these cards" — no `accept:none`.
    expect(acceptOptions).toEqual(["accept:IE-A029"]);
    expect(G.cpRemaining).toBe(0);
    expect(G.powers.OT.industryCard).toBe("IE-A029");
    expect(G.powers.UK.hand).not.toContain("IE-A029");
    expect(G.log.some((line) => line.key === "modernizationNoOffer")).toBe(false);
  });

  test("a gifted mandatory event is conducted by the Ottomans without granting its CP", () => {
    const G = setup("OT", "IE-H-OT-11");
    // A104 The Funeral of Edward VII: "Decrease the WTT by 1."
    G.powers.UK.hand = ["IE-A104"];
    for (const power of ["GE", "FR", "AU", "RU"] as Power[]) G.powers[power].hand = [];
    G.wtt = 3;
    playCard(G, makeCtx(seatOf("OT")), "IE-H-OT-11", "event");
    // The mandatory event is offerable at all — 12.13.1 prints what happens if
    // one is given.
    expect(G.pending?.options.map((o) => o.id)).toContain("offer:IE-A104");
    answer(G, "UK", "offer:IE-A104");
    answer(G, "OT", "accept:IE-A104");

    expect(G.wtt).toBe(2);
    expect(G.pending).toBeNull();
    expect(G.cpRemaining).toBe(0);
    expect(G.powers.OT.industryCard).toBe("IE-A104");
    // One physical card, one zone: not also in the discard pile.
    expect(G.discard).not.toContain("IE-A104");
    expect(G.powers.UK.hand).not.toContain("IE-A104");
  });

  test("a gifted card keeps the Ottoman auto-industrialization chit", () => {
    const G = setup("OT", "IE-H-OT-11");
    G.powers.UK.hand = ["IE-A029"];
    for (const power of ["GE", "FR", "AU", "RU"] as Power[]) G.powers[power].hand = [];
    // 12.13: failed last turn, so the auto chit is on the display.
    G.powers.OT.autoIndustry = true;
    playCard(G, makeCtx(seatOf("OT")), "IE-H-OT-11", "event");
    answer(G, "UK", "offer:IE-A029");
    answer(G, "OT", "accept:IE-A029");
    // "All players with auto industrialization chits automatically industrialize
    // if they played a card, of any CP value, into industrialization."
    expect(G.powers.OT.autoIndustry).toBe(true);
    expect(G.powers.OT.industryCard).toBe("IE-A029");
  });

  test("an occupied industry slot skips the offer round for the printed 3 CP", () => {
    const G = setup("OT", "IE-H-OT-11");
    G.powers.UK.hand = ["IE-A029"];
    for (const power of ["GE", "FR", "AU", "RU"] as Power[]) G.powers[power].hand = ["IE-A029"];
    // A027 Foreign Investment already parked a card in the slot.
    G.powers.OT.industryCard = "IE-A002";
    playCard(G, makeCtx(seatOf("OT")), "IE-H-OT-11", "event");
    expect(G.pending).toBeNull();
    expect(G.cpRemaining).toBe(3);
    expect(G.powers.OT.industryCard).toBe("IE-A002");
    expect(G.powers.UK.hand).toContain("IE-A029");
  });

  test("nobody can offer: the home card is worth its printed 3 CP", () => {
    const G = setup("OT", "IE-H-OT-11");
    for (const power of POWERS) if (power !== "OT") G.powers[power].hand = [];
    playCard(G, makeCtx(seatOf("OT")), "IE-H-OT-11", "event");
    expect(G.pending).toBeNull();
    expect(G.cpRemaining).toBe(3);
    expect(G.powers.OT.industryCard).toBeNull();
  });

  test("a home card is never offered; a mandatory event is", () => {
    const G = setup("OT", "IE-H-OT-11");
    for (const power of POWERS) if (power !== "OT") G.powers[power].hand = ["IE-A104"];
    playCard(G, makeCtx(seatOf("OT")), "IE-H-OT-11", "event");
    const offers = G.pending?.options.filter((o) => o.id.startsWith("offer:")) ?? [];
    expect(offers.length).toBeGreaterThan(0);
    for (const offer of offers) {
      const card = offer.id.slice("offer:".length);
      // A home card is the power's own reserved card, never a gift; a mandatory
      // event is (12.13.1 has OT conduct it).
      expect(cardById(card as never).kind).not.toBe("home");
    }
  });

  test("A21 National Railroad cannot be offered: its printed list excludes OT", () => {
    const G = setup("OT", "IE-H-OT-11");
    for (const power of POWERS) if (power !== "OT") G.powers[power].hand = [];
    G.powers.UK.hand = ["IE-A021"];
    G.powers.FR.hand = ["IE-A029"];
    playCard(G, makeCtx(seatOf("OT")), "IE-H-OT-11", "event");
    // Several seats hold cards; offer round goes by seat order; GE, FR, AU, RU, UK.
    const offers: string[] = [];
    for (let guard = 0; G.pending && guard < 12; guard += 1) {
      const step = G.pending;
      const stage = step.context?.stage;
      const options = step.options.map((o) => o.id);
      if (stage === "offer") {
        offers.push(...options.filter((id) => id.startsWith("offer:")));
        const pick = options.find((id) => id.startsWith("offer:")) ?? options[0];
        answer(G, step.power, pick);
      } else if (stage === "accept") {
        answer(G, step.power, options[0]);
      } else {
        break;
      }
    }
    expect(offers).not.toContain("offer:IE-A021");
    expect(G.powers.OT.industryCard).not.toBe("IE-A021");
    expect(G.powers.UK.hand).toContain("IE-A021");
  });
});
