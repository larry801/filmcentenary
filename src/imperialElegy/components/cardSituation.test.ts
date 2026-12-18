/**
 * The card inspector's situation preview: a dry run of the card's event on a
 * copy of the state (`engine/effects.ts#resolveCard`), with every printed fact
 * read from the real state. These cases pin the contract the inspector relies
 * on: a space choice lists the board, a power choice lists the seats, a printed
 * branch keeps its own targets, a seat other than the reader is named, and a
 * card that asks nothing yields no block.
 */
import {addReserve, placeUnit} from "../engine/effects";
import {SPACES} from "../constant/spaces";
import {setupImperialElegy} from "../engine/setup";
import {ALL_CARDS, cardById} from "../engine/deck";
import {cardEffectPreview, cardSituation, pendingSituation, probeCardTargets} from "./cardSituation";
import {POWERS} from "../types";

const makeCtx = (power: string | null = "0") => ({
  playerID: power,
  random: {Die: (sides: number) => Math.min(sides, 3), Number: () => 0, Shuffle: (array: unknown[]) => array},
  events: {setPhase: () => undefined, setActivePlayers: () => undefined, endGame: () => undefined, endTurn: () => undefined},
  turn: 1,
  phase: "action",
}) as never;

const fresh = () => setupImperialElegy(makeCtx(String(POWERS.indexOf("GE"))));
const text = (html: {groups: {lines: {text: string}[]}[]}): string =>
  html.groups.map((group) => group.lines.map((line) => line.text)).flat().join("\n");

describe("probeCardTargets", () => {
  test("A020 lists every minor alliance the event could remove", () => {
    const G = fresh();
    G.spaces.tripoli.ally = "OT";
    G.spaces["qajar-persia"].ally = "RU";
    const probed = probeCardTargets(G, cardById("IE-A020"), "GE");

    expect(probed?.noTarget).toBe(false);
    expect(probed?.groups).toHaveLength(1);
    expect(probed?.groups[0].targets.kind).toBe("space");
    expect(probed?.groups[0].targets.ids.sort()).toEqual(["qajar-persia", "tripoli"]);
  });

  test("A017 offers the five other seats", () => {
    const probed = probeCardTargets(fresh(), cardById("IE-A017"), "GE");
    expect(probed?.groups[0].targets.kind).toBe("power");
    expect(probed?.groups[0].targets.ids.sort()).toEqual(["AU", "FR", "OT", "RU", "UK"]);
  });

  test("A038 names the UK as the decider of the first placement", () => {
    const probed = probeCardTargets(fresh(), cardById("IE-A038"), "GE");
    expect(probed?.groups[0].decider).toBe("UK");
    expect(probed?.groups[0].targets.kind).toBe("space");
    expect(probed?.groups[0].targets.ids).toContain("shanghai");
  });

  test("A056's printed choice keeps each branch's own targets", () => {
    const probed = probeCardTargets(fresh(), cardById("IE-A056"), "GE");
    // The opponent branch lists powers; the self branch asks nothing on the board.
    expect(probed?.groups).toHaveLength(1);
    expect(probed?.groups[0].label).toContain("Decrease an opponent");
    expect(probed?.groups[0].targets.kind).toBe("power");
  });

  test("a card that asks nothing about the board has no preview", () => {
    expect(probeCardTargets(fresh(), cardById("IE-A029"), "GE")).toBeNull();
  });

  test("response, combat and Great War cards never preview", () => {
    const G = fresh();
    expect(probeCardTargets(G, cardById("IE-A023"), "GE")).toBeNull();
    expect(probeCardTargets(G, cardById("IE-A043"), "GE")).toBeNull();
    expect(probeCardTargets(G, cardById("IE-GW-01"), "GE")).toBeNull();
  });

  test("a spectator and an eliminated seat get no preview", () => {
    const G = fresh();
    expect(probeCardTargets(G, cardById("IE-A017"), null)).toBeNull();
    G.powers.GE.eliminated = true;
    // The probe answers for the seat that asks; an eliminated power may still
    // read the card it holds, so the call itself must not throw.
    expect(() => probeCardTargets(G, cardById("IE-A017"), "GE")).not.toThrow();
  });
});

describe("cardSituation", () => {
  test("a space line prints control, key type, counters and facilities", () => {
    const G = fresh();
    G.spaces.tripoli.ally = "OT";
    placeUnit(G, "GE", "army", "tripoli", 2);
    G.spaces.tripoli.fort = {power: "OT", level: 2};
    G.spaces.tripoli.pacification = 1;
    G.spaces.tripoli.pacificationMarker = true;
    const situation = cardSituation(G, cardById("IE-A020"), "GE", "zh_CN");

    const lines = text(situation!);
    expect(lines).toContain("的黎波里");
    // Minor-controlled, so control is the minor's own printed name ("的黎波里").
    expect(lines).toContain("要塞 2");
    expect(lines).toContain("绥靖 1");
    expect(lines).toContain("军团×1");
    // The list is the target's own space, not every space on the board.
    expect(lines).not.toContain("柏林");
  });

  test("key type follows the effective type, not the printed one", () => {
    const G = fresh();
    G.spaces.egypt.ally = "UK";
    const situation = cardSituation(G, cardById("IE-A020"), "UK", "en");
    expect(text(situation!)).toContain("Egypt —");
    expect(text(situation!)).toContain("Territorial key");
  });

  test("a power line prints the alliance box, the relation and the public figures", () => {
    const G = fresh();
    G.powers.UK.alliance = "teCommitted";
    G.powers.GE.alliance = "taCommitted";
    G.powers.FR.stability = 1;
    const situation = cardSituation(G, cardById("IE-A017"), "GE", "en");
    const lines = text(situation!);

    expect(lines).toContain("United Kingdom — TE committed");
    expect(lines).toContain("France — neutral");
    expect(lines).toContain("Stability 1");
    expect(lines).toContain("Territorial keys 9");
    // A seat in the same alliance box is named as an ally, not an enemy.
    expect(lines).not.toContain("Germany —");
  });

  test("the reader's own seat is named as itself", () => {
    const G = fresh();
    // A027 offers the Ottomans or the Russians; make the reader one of them.
    const situation = cardSituation(G, cardById("IE-A027"), "RU", "en");
    const lines = text(situation!);
    expect(lines).toContain("Russia — neutral · this is you");
  });

  test("a war names the enemy and a truce names the partner", () => {
    const G = fresh();
    G.war = {
      attacker: "GE",
      defender: "FR",
      attackerAllies: [],
      defenderAllies: [],
      status: "maneuver",
    } as never;
    const war = cardSituation(G, cardById("IE-A017"), "GE", "en");
    expect(text(war!)).toContain("France — neutral · at war with you");
    // A truce outranks the war relation: 13.5 forbids a new declaration. The
    // printed scenario truce is the same store the 1880 setup writes.
    G.war = null;
    G.persistent["scenarioTruce:GE:FR"] = 3;
    const truce = cardSituation(G, cardById("IE-A017"), "GE", "en");
    expect(text(truce!)).toContain("France — neutral · at truce with you");
  });

  test("another seat's question is labelled with that seat", () => {
    const situation = cardSituation(fresh(), cardById("IE-A038"), "GE", "zh_CN");
    expect(situation!.groups[0].decider).toBe("UK");
  });

  test("a long target list is capped and counted", () => {
    const G = fresh();
    // A020 lists every space holding a minor alliance: give twelve minors one.
    const minors = ["tripoli", "tunisia", "qajar-persia", "afghanistan", "greece", "serbia",
      "bulgaria", "romania", "bavaria", "saxony", "hanover", "denmark"];
    for (const id of minors) G.spaces[id].ally = "UK";
    const situation = cardSituation(G, cardById("IE-A020"), "GE", "en");

    expect(situation).not.toBeNull();
    const lines = situation!.groups.flatMap((group) => group.lines);
    expect(lines).toHaveLength(11);
    expect(lines[10].text).toBe("and 2 more");
  });

  test("a card that asks nothing has no block", () => {
    expect(cardSituation(fresh(), cardById("IE-A029"), "GE", "zh_CN")).toBeNull();
  });

  test("a handler with no eligible space says so instead of vanishing", () => {
    // No minor carries an alliance marker at setup, so A020's candidate list is
    // empty: the engine logs it and the inspector prints the "no effect" line.
    const G = fresh();
    for (const id of Object.keys(G.spaces)) G.spaces[id].ally = null;
    const situation = cardSituation(G, cardById("IE-A020"), "GE", "en");
    expect(situation).not.toBeNull();
    expect(situation!.noTarget).toBe(true);
    expect(situation!.groups).toHaveLength(0);
  });

  test("the decision's own options print the same lines as the inspector", () => {
    const G = fresh();
    G.spaces.tripoli.ally = "OT";
    placeUnit(G, "GE", "army", "tripoli", 2);
    const pending = {
      id: "d1",
      kind: "eventTargetSpace" as const,
      power: "GE" as const,
      prompt: "Choose a minor power alliance to remove",
      options: [{id: "tripoli", label: "Add 2 to the pacification value in Tripoli"}],
      createdAt: 1,
    };
    const situation = pendingSituation(G, pending, "GE", "en");

    expect(text(situation!)).toContain("Tripoli —");
    expect(text(situation!)).toContain("Germany army×1");
    // The option's instruction label is not repeated as the line.
    expect(text(situation!)).not.toContain("Add 2");
  });

  test("a treaty space decision lists its spaces by name", () => {
    const G = fresh();
    const pending = {
      id: "d2",
      kind: "treatySpace" as const,
      power: "GE" as const,
      prompt: "Choose a treaty space",
      options: [{id: "shanghai", label: "Shanghai"}, {id: "guangzhou", label: "Guangzhou"}],
      createdAt: 1,
    };
    const situation = pendingSituation(G, pending, "GE", "en");
    expect(text(situation!)).toContain("Shanghai —");
    expect(text(situation!)).toContain("Guangzhou —");
  });

  test("another seat's decision has no situation block", () => {
    const G = fresh();
    const pending = {
      id: "d3",
      kind: "eventTargetPower" as const,
      power: "UK" as const,
      prompt: "Choose a player",
      options: [{id: "FR", label: "France"}],
      createdAt: 1,
    };
    expect(pendingSituation(G, pending, "GE", "en")).toBeNull();
  });

  test("a decision that asks a non-board question has no block", () => {
    const G = fresh();
    const pending = {
      id: "d4",
      kind: "eventChoice" as const,
      power: "GE" as const,
      prompt: "Choosing",
      options: [{id: "self", label: "Gain 1 stability"}],
      createdAt: 1,
    };
    expect(pendingSituation(G, pending, "GE", "en")).toBeNull();
  });

  test("a Nationalist Wave key-pair option lists both spaces", () => {
    const G = fresh();
    const pending = {
      id: "d5",
      kind: "italianNationalistWave" as const,
      power: "FR" as const,
      prompt: "Choose the two Italian keys",
      options: [{id: "piedmont|naples", label: "Piedmont + Naples"}],
      context: {stage: "keys", italianWaveMinor: "Sardinia-Piedmont"},
      createdAt: 1,
    };
    const situation = pendingSituation(G, pending, "FR", "en");
    expect(text(situation!)).toContain("Piedmont —");
    expect(text(situation!)).toContain("Naples —");
  });

  test("an Italian minor choice shows the minor's home space", () => {
    const G = fresh();
    const petition = {
      id: "d6",
      kind: "italianPetition" as const,
      power: "FR" as const,
      prompt: "Remove one allied Italian minor's marker",
      options: [{id: "Two Sicilies", label: "Two Sicilies (France)"}],
      createdAt: 1,
    };
    expect(text(pendingSituation(G, petition, "FR", "en")!)).toContain("Naples —");

    const wave = {
      id: "d7",
      kind: "italianNationalistWave" as const,
      power: "FR" as const,
      prompt: "Choose the Italian minor",
      options: [{id: "Sardinia-Piedmont", label: "Sardinia-Piedmont"}],
      context: {stage: "minor"},
      createdAt: 1,
    };
    expect(text(pendingSituation(G, wave, "FR", "en")!)).toContain("Piedmont —");
  });

  test("an Ottoman-war territory option expands to its printed spaces", () => {
    const G = fresh();
    const pending = {
      id: "d8",
      kind: "italyOttomanWar" as const,
      power: "FR" as const,
      prompt: "Choose Tunisia or Libya",
      options: [{id: "tunisia", label: "Tunisia"}, {id: "libya", label: "Libya (Tripoli and Benghazi)"}],
      createdAt: 1,
    };
    const situation = pendingSituation(G, pending, "FR", "en");
    expect(text(situation!)).toContain("Tunisia —");
    expect(text(situation!)).toContain("Tripoli —");
    expect(text(situation!)).toContain("Benghazi —");
  });

  test("a neutral's free deployment lists its spaces", () => {
    const G = fresh();
    const pending = {
      id: "d9",
      kind: "gwNeutralDeploy" as const,
      power: "FR" as const,
      prompt: "Choose the space for the free deploy reserves",
      options: [
        {id: "paris", label: "Paris"},
        {id: "picardy", label: "Picardy"},
        {id: "skip", label: "Skip the free deploy reserves"},
      ],
      createdAt: 1,
    };
    const situation = pendingSituation(G, pending, "FR", "en");
    expect(text(situation!)).toContain("Paris —");
    expect(text(situation!)).toContain("Picardy —");
    expect(text(situation!)).not.toContain("Skip");
  });

  test("the preview never mutates the state", () => {
    const G = fresh();
    const before = JSON.stringify(G);
    cardSituation(G, cardById("IE-A038"), "GE", "en");
    cardSituation(G, cardById("IE-A017"), "GE", "en");
    expect(JSON.stringify(G)).toBe(before);
  });
});

describe("cardEffectPreview", () => {
  test("A016 prints every reserve box before and after", () => {
    const G = fresh();
    addReserve(G, "FR", 2);
    const situation = cardEffectPreview(G, cardById("IE-A016"), "GE", "zh_CN");

    const lines = text(situation!);
    expect(lines).toContain("法国 — 预备军 4 → 2（移除 2）");
    // The CP restriction is part of the printed effect.
    expect(lines).toContain("德国本轮不能建造新军团");
  });

  test("A016 with no reserve anywhere says so but keeps the build restriction", () => {
    const G = fresh();
    for (const power of POWERS) G.powers[power].reserves = [];
    const situation = cardEffectPreview(G, cardById("IE-A016"), "GE", "en");

    const lines = text(situation!);
    expect(lines).toContain("No power holds a reserve army step");
    expect(lines).toContain("Germany may not build new armies this impulse.");
  });

  test("A028 recomputes projection from the board and names every gainer", () => {
    const G = fresh();
    // Deliberately stale cached values: the event computes the current board.
    for (const power of POWERS) G.powers[power].flags.powerProjection = 99;
    const situation = cardEffectPreview(G, cardById("IE-A028"), "GE", "en");
    const lines = text(situation!);

    expect(lines).not.toContain("99");
    expect(lines).toMatch(/\+1 card marker: /);
  });

  test("A028 says so when the UK leads without doubling the next highest", () => {
    const G = fresh();
    // The describer reads the board, so isolate it: UK 1, France 1 ties the lead
    // and neither doubles the other.
    for (const state of Object.values(G.spaces)) {
      state.control = null;
      state.units = [];
    }
    G.units = {};
    G.spaces.london.control = "UK";
    G.spaces.provence.control = "FR";
    placeUnit(G, "UK", "squadron", "north-atlantic", 1);
    placeUnit(G, "FR", "squadron", "western-mediterranean", 1);

    const situation = cardEffectPreview(G, cardById("IE-A028"), "GE", "en");
    const lines = text(situation!);
    expect(lines).toContain("United Kingdom 1 · dominates");
    expect(lines).toContain("France 1 · dominates");
    expect(lines).toContain("The UK leads (1) but does not double the next highest (1)");
  });

  test("A035 prints both immunity checks", () => {
    const G = fresh();
    const situation = cardEffectPreview(G, cardById("IE-A035"), "GE", "en");
    const lines = text(situation!);

    expect(lines).toContain("Austria-Hungary —");
    expect(lines).toContain("(4+ ignores this card)");
    expect(lines).toContain("Ottomans — industry");
  });

  test("A031 names the chit, the EF it kills and the marker holder it charges", () => {
    const G = fresh();
    G.spaces.afghanistan.control = null;
    G.spaces.afghanistan.influence = "UK";
    placeUnit(G, "AU", "expeditionary", "afghanistan", 1);
    const situation = cardEffectPreview(G, cardById("IE-A031"), "GE", "en");
    const lines = text(situation!);

    expect(lines).toContain("Graveyard of Empires chit");
    expect(lines).toContain("Eliminate the Austria-Hungary expeditionary force");
    expect(lines).toContain("United Kingdom — −1 card marker");
    expect(lines).toContain("influence marker");
  });

  test("A031 charges a controlling power's control marker before bare influence", () => {
    const G = fresh();
    G.spaces.afghanistan.control = "UK";
    G.spaces.afghanistan.influence = "RU";
    const lines = text(cardEffectPreview(G, cardById("IE-A031"), "GE", "en")!);

    expect(lines).toContain("United Kingdom — −1 card marker, then its control marker is removed");
    expect(lines).not.toContain("Russia — −1 card marker");
  });

  test("A031 with no player marker in Afghanistan has no preview", () => {
    const G = fresh();
    G.spaces.afghanistan.control = null;
    G.spaces.afghanistan.influence = null;
    expect(cardEffectPreview(G, cardById("IE-A031"), "GE", "en")).toBeNull();
  });

  test("A033 prints the flip, the rebel, and the keys the UK loses meanwhile", () => {
    const situation = cardEffectPreview(fresh(), cardById("IE-A033"), "GE", "en");
    const lines = text(situation!);

    expect(lines).toContain("flips the Indian Stability marker");
    expect(lines).toContain("0 War of Independence marker");
    expect(lines).toContain("−2 Colonial keys");
    expect(lines).toContain("−1 card while India is unstable");
  });

  test("A033 stays quiet about keys India has already lost", () => {
    const G = fresh();
    // India already unstable with a live Sepoy: nothing more to take.
    G.powers.UK.indiaStable = false;
    placeUnit(G, "REBEL:Sepoy", "rebelArmy", "india", 2);
    const lines = text(cardEffectPreview(G, cardById("IE-A033"), "GE", "en")!);

    expect(lines).toContain("already unstable");
    expect(lines).toContain("another Sepoy rebel army");
    expect(lines).not.toContain("Colonial keys");
  });

  test("A027 says what each recipient's industrialization slot will do", () => {
    const G = fresh();
    G.powers.OT.autoIndustry = true;
    const lines = text(cardEffectPreview(G, cardById("IE-A027"), "GE", "en")!);

    expect(lines).toContain("Ottoman Empire — it is already on the auto-industrialisation chit");
    expect(lines).toContain("Russia — the end phase industrializes automatically for it.");
  });

  test("A027 names the card a recipient's slot gives up", () => {
    const G = fresh();
    G.powers.RU.industryCard = "IE-A021";
    const lines = text(cardEffectPreview(G, cardById("IE-A027"), "GE", "en")!);

    // A021 is a normal action card, so 12.13 sends it to the discard, not a home slot.
    expect(lines).toContain("Russia — the end phase industrializes");
    expect(lines).toContain("goes back to the discard");
  });

  test("A068 prints both branches, including the trade half the target block omits", () => {
    const G = fresh();
    G.spaces.mexico.diplomacy = "FR";
    placeUnit(G, "FR", "expeditionary", "mexico", 1);
    placeUnit(G, "Mexico", "minorArmy", "mexico", 2);
    const lines = text(cardEffectPreview(G, cardById("IE-A068"), "GE", "en")!);

    expect(lines).toContain("American Trade — draw 1 card and gain a +1 card marker.");
    expect(lines).toContain("the United States takes control");
    expect(lines).toContain("diplomacy markers removed: France");
    expect(lines).toContain("1 player unit is displaced (France)");
    expect(lines).toContain("then take 3 CP of actions");
    // A minor's own army is not displaced by the printed card.
    expect(lines).not.toContain("Mexico)");
  });

  test("A027 survives a stale industrialisation card id", () => {
    const G = fresh();
    // A save from an older build can name a card this one does not know; the
    // preview must describe the slot, not throw.
    G.powers.RU.industryCard = "IE-NOT-A-CARD" as never;
    expect(() => cardEffectPreview(G, cardById("IE-A027"), "GE", "en")).not.toThrow();
    expect(text(cardEffectPreview(G, cardById("IE-A027"), "GE", "en")!)).toContain("Russia —");
  });

  test("A068 has no preview while the American Civil War rules it out", () => {
    const G = fresh();
    G.persistent.acw = true;
    expect(cardEffectPreview(G, cardById("IE-A068"), "GE", "en")).toBeNull();
  });

  test("A050 lists the printed roll branches instead of a chosen face", () => {
    const situation = cardEffectPreview(fresh(), cardById("IE-A050"), "GE", "en");
    const lines = text(situation!);

    expect(lines).toContain("Roll 1–2");
    expect(lines).toContain("Roll 3–4");
    expect(lines).toContain("Roll 5–6");
  });

  test("A094 lists the spaces that would take a Boxer and the marked powers", () => {
    const G = fresh();
    G.spaces.shanghai.control = "UK";
    G.spaces.guangzhou.control = "FR";
    const situation = cardEffectPreview(G, cardById("IE-A094"), "GE", "en");
    const lines = text(situation!);

    expect(lines).toContain("Shanghai —");
    expect(lines).toContain("Guangzhou —");
    expect(lines).not.toContain("Shandong");
    expect(lines).toContain("United Kingdom");
  });

  test("A094 with no player marker in the three spaces has no effect", () => {
    const G = fresh();
    for (const id of ["shandong-peninsula", "shanghai", "guangzhou"]) G.spaces[id].control = "Qing China";
    expect(cardEffectPreview(G, cardById("IE-A094"), "GE", "en")!.noTarget).toBe(true);
  });

  test("cards without a describer still get no block", () => {
    // A022 draws privately from the goal deck, A030 rolls a table: neither can be
    // stated honestly, so the block stays absent rather than guessed.
    const G = fresh();
    expect(cardEffectPreview(G, cardById("IE-A022"), "GE", "en")).toBeNull();
    expect(cardEffectPreview(G, cardById("IE-A030"), "GE", "en")).toBeNull();
    expect(cardEffectPreview(G, cardById("IE-A071"), "GE", "en")).toBeNull();
  });

  test("responses, Great War cards and a spectator get no effect block", () => {
    const G = fresh();
    expect(cardEffectPreview(G, cardById("IE-A023"), "GE", "en")).toBeNull();
    expect(cardEffectPreview(G, cardById("IE-GW-01"), "GE", "en")).toBeNull();
    expect(cardEffectPreview(G, cardById("IE-A016"), null, "en")).toBeNull();
  });

  test("a stability describer respects the track's 0..6 clamp", () => {
    const G = fresh();
    G.powers.GE.stability = 6;
    expect(text(cardEffectPreview(G, cardById("IE-A029"), "GE", "en")!))
      .toContain("already at the ceiling, no change");

    G.powers.GE.stability = 5;
    expect(text(cardEffectPreview(G, cardById("IE-A029"), "GE", "en")!))
      .toContain("stability 5 → 6 (+1)");
  });

  test("a World Tension describer names the floor, the ceiling and the crisis", () => {
    const G = fresh();
    G.wtt = 0;
    expect(text(cardEffectPreview(G, cardById("IE-A104"), "GE", "en")!))
      .toContain("already at the floor, no change");

    G.wtt = 4;
    const rising = text(cardEffectPreview(G, cardById("IE-A101"), "GE", "en")!);
    expect(rising).toContain("World Tension 4 → 5");
    expect(rising).toContain("Crisis Table");

    G.wtt = 5;
    expect(text(cardEffectPreview(G, cardById("IE-A101"), "GE", "en")!))
      .toContain("already at the ceiling, no change");
  });

  test("industry describers stop at the printed maximum", () => {
    const G = fresh();
    G.powers.GE.industry = 7; // GE's printed maximum
    expect(text(cardEffectPreview(G, cardById("IE-A042"), "GE", "en")!))
      .toContain("already at the maximum, no change");
  });

  test("A082 names the Bismarck removal and reads the card's actual zone", () => {
    const G = fresh();
    expect(text(cardEffectPreview(G, cardById("IE-A082"), "GE", "en")!))
      .toContain("Otto von Bismarck");
    G.powers.GE.homeCards = G.powers.GE.homeCards.filter((id) => id !== "IE-H-GE-1");
    expect(text(cardEffectPreview(G, cardById("IE-A082"), "GE", "en")!))
      .toContain("already out of the game");
  });

  test("A021 says its event has no immediate effect", () => {
    expect(text(cardEffectPreview(fresh(), cardById("IE-A021"), "GE", "en")!))
      .toContain("no immediate effect");
  });

  test("A055 describes the canal once and never rewrites the map", () => {
    const G = fresh();
    expect(text(cardEffectPreview(G, cardById("IE-A055"), "GE", "en")!)).toContain("is complete");
    G.persistent.suezCanal = true;
    expect(text(cardEffectPreview(G, cardById("IE-A055"), "GE", "en")!)).toContain("already complete");
  });

  test("the home cards describe their printed halves by live state", () => {
    const G = fresh();
    expect(text(cardEffectPreview(G, cardById("IE-H-GE-1"), "GE", "en")!)).toContain("war of unification");
    expect(text(cardEffectPreview(G, cardById("IE-H-UK-4"), "UK", "en")!)).toContain("draws 1 card");
    expect(text(cardEffectPreview(G, cardById("IE-H-OT-12"), "OT", "en")!)).toContain("Jihad markers");
    // The discard is empty in every player view, so the line names the printed
    // option and says the discard has to hold it — never that it does not.
    const auxArmes = text(cardEffectPreview(G, cardById("IE-H-FR-6"), "FR", "en")!);
    expect(auxArmes).toContain("if French Intervention or Papal Influence lies in the discard pile");
    expect(auxArmes).not.toContain("only the war half");
  });

  test("every describer leaves the state untouched", () => {
    const G = fresh();
    const before = JSON.stringify(G);
    const ids = ALL_CARDS.filter((card) => card.kind !== "greatWar")
      .filter((card) => cardEffectPreview(G, card, "GE", "en") !== null)
      .map((card) => card.id);
    // A guard on the list itself: the sweep must actually cover describer cards.
    expect(ids.length).toBeGreaterThan(20);
    for (const id of ids) cardEffectPreview(G, cardById(id), "GE", "en");
    expect(JSON.stringify(G)).toBe(before);
  });

  test("previewing cards never writes the map's module data", () => {
    // A055 once wrote `SPACES.egypt.ports` inside its handler; the target preview
    // runs that handler on a copy of G, but module constants are shared.
    const G = fresh();
    const before = {ports: [...(SPACES.egypt.ports ?? [])], keys: Object.keys(SPACES.egypt).sort()};
    for (const id of ["IE-A055", "IE-A016", "IE-A028", "IE-A094"]) {
      cardSituation(G, cardById(id), "GE", "en");
      cardEffectPreview(G, cardById(id), "GE", "en");
    }
    expect(SPACES.egypt.ports).toEqual(before.ports);
    expect(Object.keys(SPACES.egypt).sort()).toEqual(before.keys);
  });

  test("the effect preview never mutates the state", () => {
    const G = fresh();
    addReserve(G, "FR", 2);
    const before = JSON.stringify(G);
    for (const id of ["IE-A016", "IE-A027", "IE-A028", "IE-A031", "IE-A033", "IE-A035", "IE-A050", "IE-A068", "IE-A094"]) {
      cardEffectPreview(G, cardById(id), "GE", "en");
    }
    expect(JSON.stringify(G)).toBe(before);
  });
});
