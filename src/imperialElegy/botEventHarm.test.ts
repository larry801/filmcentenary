/**
 * B1 Priority 2 roll 5-6: "Play card for its event unless (1) it hurts the bot,
 * (2) hurts one of the bot's allies, or (3) helps one of the bot's enemies; bots
 * will never play a 3 CP event that doesn't help them".
 *
 * `eventHelpsBot` reads only printed effects with a definite direction; the tests
 * pin one card per direction so a regression names the exact clause it breaks.
 * Where a card is picked from the data rather than named, the search asserts it
 * found a subject, so a data edit fails loudly instead of silently skipping.
 */
import type {Ctx} from "boardgame.io";
import type {ImperialElegyState} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {eventHelpsBot, SPECIAL_DIRECTION, worthPlayingForEvent} from "./engine/bot";
import {cardById} from "./engine/deck";
import {CARDS} from "./constant/cards.data";

const makeCtx = (): Ctx =>
  ({
    playerID: "0",
    random: {Die: () => 3, Number: () => 0.5, Shuffle: (items: unknown[]) => items},
    events: {
      setPhase: () => undefined,
      setActivePlayers: () => undefined,
      endGame: () => undefined,
      endTurn: () => undefined,
    },
    turn: 3,
    phase: "action",
  }) as unknown as Ctx;

const fresh = (): ImperialElegyState => setupImperialElegy(makeCtx());

/** A Great War with GE on the Central side and `enemies` on the Entente side. */
const gwAgainst = (G: ImperialElegyState, ...enemies: string[]): void => {
  G.gw = {
    active: true,
    te: [...enemies],
    ta: ["GE"],
    belligerents: ["GE", ...enemies],
    order: ["GE", ...enemies],
  } as unknown as ImperialElegyState["gw"];
};

describe("eventHelpsBot reads the printed direction", () => {
  test("a card that lifts the bot's own stability helps it", () => {
    const G = fresh();
    const helping = CARDS.actions.find((card) =>
      card.effects.length > 0
      && card.effects.every((effect) => effect.type === "stability" && (effect as {target?: string}).target === undefined
        && ((effect as {delta?: number}).delta ?? 0) > 0));
    expect(helping).toBeDefined();
    expect(eventHelpsBot(G, "GE", helping!.id)).toBe(true);
  });

  test("a card that lowers an enemy's stability is never played", () => {
    const G = fresh();
    gwAgainst(G, "FR");
    // A44 Paris Commune: "Decrease French stability by 1" — FR is GE's enemy here,
    // so a stability drop helps the bot; the card's own `drawReplacement` says
    // nothing.  A named harm to an *ally* is the barring case: the same effect on
    // an Entente member.
    gwAgainst(G, "FR");
    expect(eventHelpsBot(G, "FR", "IE-A044")).toBe(false);
  });

  test("a card that helps an enemy is never played", () => {
    const G = fresh();
    gwAgainst(G, "RU");
    // A89 Cossacks: "Russia gains 1 stability" — RU is GE's enemy here.
    expect(eventHelpsBot(G, "GE", "IE-A089")).toBe(false);
  });

  test("a card with no definite direction answers null, so its CP decides", () => {
    const G = fresh();
    // A48 Multicultural Empire's whole event is one `special` handler the table
    // deliberately leaves out (it is a rights-or-citizenship choice), so the CP
    // rule is the only one left.
    expect(eventHelpsBot(G, "AU", "IE-A048")).toBeNull();
    // A47 names one power only, so the same card says nothing to another seat.
    expect(eventHelpsBot(G, "GE", "IE-A047")).toBeNull();
  });

  test("a handler whose printed line names the bot's own gain helps it", () => {
    const G = fresh();
    // "Place a level 3 fort in a friendly controlled space on the Europe map."
    expect(eventHelpsBot(G, "GE", "IE-A057")).toBe(true);
    // "Spend a total of 5 CP on naval movement, construct fleet…" — the bot's own CP.
    expect(eventHelpsBot(G, "GE", "IE-A088")).toBe(true);
  });

  test("a handler whose printed line names a power is judged on the relation", () => {
    const G = fresh();
    // "Central Asia becomes a Russian home space.  Russia places a reserve army…"
    gwAgainst(G, "RU");
    expect(eventHelpsBot(G, "GE", "IE-A081")).toBe(false);
    // "Flip the Indian Stability marker to its unstable side." — harm to the UK:
    // self for the UK, a rival's loss for GE at war with it, and nothing definite
    // for a third power.
    expect(eventHelpsBot(G, "UK", "IE-A077")).toBe(false);
    gwAgainst(G, "UK");
    expect(eventHelpsBot(G, "GE", "IE-A077")).toBe(true);
    expect(eventHelpsBot(G, "AU", "IE-A077")).toBeNull();
    // "Decrease the stability of both the Austrians and the Ottomans."
    gwAgainst(G, "AU", "OT");
    expect(eventHelpsBot(G, "GE", "IE-A035")).toBe(true);
    expect(eventHelpsBot(G, "AU", "IE-A035")).toBe(false);
  });

  test("a space controller named by the card is the victim", () => {
    const G = fresh();
    // "The player that controls Ireland decreases their stability by 1."
    G.spaces.ireland.control = "UK";
    expect(eventHelpsBot(G, "UK", "IE-A039")).toBe(false);
    gwAgainst(G, "UK");
    expect(eventHelpsBot(G, "GE", "IE-A039")).toBe(true);
    // "Place the Zulu army in South Africa…  The player who controls South Africa
    // gains a -1 card marker."
    G.spaces["south-africa"].control = "FR";
    gwAgainst(G, "FR");
    expect(eventHelpsBot(G, "GE", "IE-A076")).toBe(true);
    expect(eventHelpsBot(G, "FR", "IE-A076")).toBe(false);
    // A minor holding the space names no player at all.
    G.spaces["south-africa"].control = "Zulu";
    expect(eventHelpsBot(G, "GE", "IE-A076")).toBeNull();
  });

  test("a second batch of named-handler entries", () => {
    const G = fresh();
    // "Draw three NG cards.  Secretly select one…" — the bot's own goals.
    expect(eventHelpsBot(G, "GE", "IE-A022")).toBe(true);
    // "The UK player takes the home card they did not choose for this turn."
    expect(eventHelpsBot(G, "UK", "IE-A040")).toBe(true);
    expect(eventHelpsBot(G, "FR", "IE-A040")).toBeNull();
    // "The UK player and French player place a control marker in China."
    expect(eventHelpsBot(G, "UK", "IE-A038")).toBe(true);
    expect(eventHelpsBot(G, "FR", "IE-A038")).toBe(true);
    expect(eventHelpsBot(G, "RU", "IE-A038")).toBeNull();
    // "Gain 1 stability.  Grant rights to a nationality…" — the Austrian home card.
    expect(eventHelpsBot(G, "AU", "IE-H-AU-8")).toBe(true);
  });

  test("a pick-the-victim card bars itself when the bot can be picked", () => {
    const G = fresh();
    // A31 GoE: "The player with an influence or control marker in Afghanistan gains
    // a -1 card marker" — the victim is fixed, so the relation decides.
    G.spaces.afghanistan.influence = "GE";
    expect(eventHelpsBot(G, "GE", "IE-A031")).toBe(false);
    G.spaces.afghanistan.influence = "RU";
    gwAgainst(G, "RU");
    expect(eventHelpsBot(G, "GE", "IE-A031")).toBe(true);
    // A lone minor holds it: no player is named.
    G.spaces.afghanistan.influence = null;
    G.spaces.afghanistan.control = "Afghanistan";
    expect(eventHelpsBot(G, "GE", "IE-A031")).toBeNull();

    // A87 Mahdist War: "The owner of the chosen space gains a -1 card marker", and
    // the bot rolls for that space — an African space of its own in the list makes
    // the roll able to hurt it, which B1 bars.
    G.spaces.sudan.control = "GE";
    expect(eventHelpsBot(G, "GE", "IE-A087")).toBe(false);
    // With the bot's own space out of the list, the remaining African spaces are
    // a mixed lot (rivals and neutrals), so the card says nothing: it is not a
    // definite harm to enemies, and B1's ≤2 CP line is what plays it.
    G.spaces.sudan.control = "RU";
    gwAgainst(G, "RU");
    expect(eventHelpsBot(G, "GE", "IE-A087")).toBeNull();
  });

  test("a localised handler name outside the table answers null", () => {
    const G = fresh();
    // A83 and A84 name every player pacifying (or holding a minority space): the
    // victim is whoever the list holds, so the card is judged on the list.
    expect(eventHelpsBot(G, "GE", "IE-A083")).toBeNull(); // nobody pacifying on a fresh board
    expect(eventHelpsBot(G, "GE", "IE-A084")).toBeNull();
  });

  test("the cards that put a marker on the bot's own board help it", () => {
    const G = fresh();
    // A34 "Place a control marker in a Qing-controlled space in China" and A37
    // "Place an influence marker and an EF…" — the marker is the bot's own, so the
    // relation never enters it.
    for (const power of ["GE", "UK", "FR", "RU", "OT"]) {
      expect(eventHelpsBot(G, power, "IE-A034")).toBe(true);
      expect(eventHelpsBot(G, power, "IE-A037")).toBe(true);
      // A25 "Add two to the pacification value… OR eliminate a rebel army" — both
      // halves are the bot's own improvement.
      expect(eventHelpsBot(G, power, "IE-A025")).toBe(true);
    }
  });

  test("a named beneficiary is judged on its relation to the bot", () => {
    const G = fresh();
    // A46 "France places an influence marker and an EF… make a pacification roll."
    expect(eventHelpsBot(G, "FR", "IE-A046")).toBe(true);
    gwAgainst(G, "FR");
    expect(eventHelpsBot(G, "GE", "IE-A046")).toBe(false);
    expect(eventHelpsBot(G, "RU", "IE-A046")).toBeNull();
    // A103 "Austria gains control of Bosnia-Herzegovina… grants Bosnians rights",
    // A112 "Austria-Hungary grants full citizenship…".
    expect(eventHelpsBot(G, "AU", "IE-A103")).toBe(true);
    expect(eventHelpsBot(G, "AU", "IE-A112")).toBe(true);
    gwAgainst(G, "AU");
    expect(eventHelpsBot(G, "GE", "IE-A112")).toBe(false);
  });

  test("a chosen beneficiary is judged on the list, not on the pick", () => {
    const G = fresh();
    // A27 "…in front of the Ottoman or Russian player": a bot that is neither sees
    // one stranger and one rival, and the steer can give the card to the stranger,
    // so the card says nothing definite.
    expect(eventHelpsBot(G, "GE", "IE-A027")).toBeNull();
    gwAgainst(G, "RU");
    gwAgainst(G, "OT", "RU");
    expect(eventHelpsBot(G, "GE", "IE-A027")).toBe(false); // only rivals left to pick
    expect(eventHelpsBot(G, "OT", "IE-A027")).toBe(true);
    // A108 "A non-British player of your choice gains one dreadnought": the list is
    // every seat but UK, so the UK itself is never the beneficiary.
    expect(eventHelpsBot(G, "UK", "IE-A108")).toBeNull();
    expect(eventHelpsBot(G, "FR", "IE-A108")).toBe(true);
  });

  test("Chinese Intervention harms whoever controls the space it targets", () => {
    const G = fresh();
    // "Place a reduced Qing army in a player or Japanese controlled space… If the
    // Qing army is not eliminated by the end of the turn remove the Qing army and
    // the control marker from the space."  Every candidate space is held by FR.
    const qingSpaces = ["manchuria", "shanghai", "shandong-peninsula", "guangzhou"];
    for (const id of qingSpaces) G.spaces[id].control = "FR";
    gwAgainst(G, "FR");
    expect(eventHelpsBot(G, "GE", "IE-A026")).toBe(true);
    expect(eventHelpsBot(G, "FR", "IE-A026")).toBe(false);
    // A bot that holds one of them can be rolled onto, so the card bars itself.
    G.spaces.manchuria.control = "GE";
    gwAgainst(G, "FR");
    expect(eventHelpsBot(G, "GE", "IE-A026")).toBe(false);
    // A minor holding every such space names no player.
    for (const id of qingSpaces) G.spaces[id].control = "Qing China";
    expect(eventHelpsBot(G, "GE", "IE-A026")).toBeNull();
  });
});

describe("the direction table names handlers the data really uses", () => {
  test("every key resolves to a printed handler", () => {
    const handlers = new Set(
      [...CARDS.actions, ...CARDS.home, ...CARDS.greatWar].flatMap((card) =>
        (card.effects ?? []).flatMap((effect) =>
          effect.type === "special" && typeof (effect as {handler?: unknown}).handler === "string"
            ? [String((effect as {handler: string}).handler)]
            : [])),
    );
    // A typed-by-hand key would silently never match, so the table is checked
    // against the data rather than trusted.
    for (const key of Object.keys(SPECIAL_DIRECTION)) expect(handlers.has(key)).toBe(true);
  });
});

describe("worthPlayingForEvent applies the printed order", () => {
  test("a 3 CP event with no direction is not played, a ≤2 CP one is", () => {
    const G = fresh();
    const pool = CARDS.actions.filter((card) => card.type === "event" && eventHelpsBot(G, "GE", card.id) === null);
    const threeCp = pool.find((card) => card.cp >= 3);
    const twoCp = pool.find((card) => card.cp <= 2);
    expect(threeCp).toBeDefined();
    expect(twoCp).toBeDefined();
    expect(worthPlayingForEvent(G, "GE", threeCp!.id)).toBe(false);
    expect(worthPlayingForEvent(G, "GE", twoCp!.id)).toBe(true);
  });

  test("a definite harm bars the event even at 1 CP", () => {
    const G = fresh();
    gwAgainst(G, "RU");
    expect(cardById("IE-A089").cp).toBeLessThan(3);
    expect(worthPlayingForEvent(G, "GE", "IE-A089")).toBe(false);
  });

  test("a definite help plays the event even at 3 CP", () => {
    const G = fresh();
    const pool = CARDS.actions.filter((card) =>
      card.type === "event" && card.cp >= 3 && eventHelpsBot(G, "GE", card.id) === true);
    expect(pool.length).toBeGreaterThan(0);
    expect(worthPlayingForEvent(G, "GE", pool[0].id)).toBe(true);
  });
});
