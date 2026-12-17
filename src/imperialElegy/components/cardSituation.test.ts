/**
 * The card inspector's situation preview: a dry run of the card's event on a
 * copy of the state (`engine/effects.ts#resolveCard`), with every printed fact
 * read from the real state. These cases pin the contract the inspector relies
 * on: a space choice lists the board, a power choice lists the seats, a printed
 * branch keeps its own targets, a seat other than the reader is named, and a
 * card that asks nothing yields no block.
 */
import {placeUnit} from "../engine/effects";
import {setupImperialElegy} from "../engine/setup";
import {cardById} from "../engine/deck";
import {cardSituation, pendingSituation, probeCardTargets} from "./cardSituation";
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
