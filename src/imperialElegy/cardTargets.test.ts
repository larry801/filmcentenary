import {setupImperialElegy} from "./engine/setup";
import {playCard, resolvePending} from "./moves";
import {SPACES} from "./constant/spaces";
import type {Power} from "./types";
import {POWERS} from "./types";

const makeCtx = (playerID: string | null = "0") => ({
  playerID,
  random: {Die: (n: number) => 3},
  events: {setPhase: () => {}, setActivePlayers: () => {}, endGame: () => {}, endTurn: () => {}},
  turn: 1,
  phase: "action",
}) as any;

const fresh = () => setupImperialElegy(makeCtx());

/** Put a card in `power`'s hand and play it as an event; returns the matching ctx. */
const playEvent = (G: ReturnType<typeof fresh>, cardId: string, power: Power = "GE") => {
  G.phase = "action";
  G.activePower = power;
  if (!G.powers[power].hand.includes(cardId)) G.powers[power].hand.push(cardId);
  const ctx = makeCtx(String(POWERS.indexOf(power)));
  expect(playCard(G, ctx, cardId, "event")).toBeUndefined();
  return ctx;
};

const optionIds = (G: ReturnType<typeof fresh>): string[] =>
  (G.pending?.options ?? []).map((o) => o.id);

const unitByOwner = (G: ReturnType<typeof fresh>, space: string, owner: string) =>
  G.spaces[space].units.map((id) => G.units[id]).find((u) => u.owner === owner);

test("an event with no eligible space records that it had no effect", () => {
  // 9.0's printed "it is possible that there are no eligible spaces, in which
  // case this event has no effect": A020 with no minor alliance on the board.
  const G = fresh();
  for (const id of Object.keys(SPACES)) G.spaces[id].ally = null;
  playEvent(G, "IE-A020", "GE");

  expect(G.pending).toBeNull();
  expect(G.log.some((entry) => entry.key === "noLegalTarget" && entry.power === "GE")).toBe(true);
});

test("Colonial Conflict records its printed no-effect case", () => {
  // No player-controlled colonial space yet: 13/14 print "no eligible spaces".
  const G = fresh();
  playEvent(G, "IE-A013", "GE");

  expect(G.pending).toBeNull();
  expect(G.log.some((entry) => entry.key === "noLegalTarget" && entry.power === "GE")).toBe(true);
});

test("Diplomatic Incident offers every minor alliance and removes the chosen one", () => {
  const G = fresh();
  G.spaces["qajar-persia"].ally = "RU";
  G.spaces.tripoli.ally = "OT";
  const ctx = playEvent(G, "IE-A020");

  expect(G.pending?.kind).toBe("eventTargetSpace");
  expect(optionIds(G)).toEqual(["tripoli", "qajar-persia"]);

  resolvePending(G, ctx, "qajar-persia");
  expect(G.pending).toBeNull();
  // 12.9 marker semantics: the alliance marker flips to its diplomacy side, so
  // the former ally's diplomacy marker remains.
  expect(G.spaces["qajar-persia"].ally).toBeNull();
  expect(G.spaces["qajar-persia"].diplomacy).toBe("RU");
  expect(G.spaces.tripoli.ally).toBe("OT");
  expect(G.spaces.tripoli.diplomacy).toBeNull();
});

test("Chinese Intervention lets the player choose the Qing China space for the Qing army", () => {
  const G = fresh();
  G.spaces.shanghai.control = "GE";
  G.spaces.guangzhou.control = "Japan";
  const ctx = playEvent(G, "IE-A026");

  expect(G.pending?.kind).toBe("eventTargetSpace");
  expect(optionIds(G)).toEqual(["shanghai", "guangzhou"]);

  resolvePending(G, ctx, "guangzhou");
  expect(G.spaces.guangzhou.rebellion?.minor).toBe("Qing");
  expect(unitByOwner(G, "guangzhou", "REBEL:Qing")?.steps).toBe(1);
  expect(G.flags["qingIntervention_guangzhou"]).toBe(G.turn);
  expect(G.spaces.shanghai.rebellion).toBeNull();
});

test("Decline of the Qing lets the player choose which Qing-controlled space to take", () => {
  const G = fresh();
  // A34 is printed "Germany only after unification".
  G.powers.GE.unified = true;
  const ctx = playEvent(G, "IE-A034");

  expect(G.pending?.kind).toBe("eventTargetSpace");
  expect(optionIds(G)).toEqual(["manchuria", "shanghai", "shandong-peninsula", "guangzhou"]);

  resolvePending(G, ctx, "guangzhou");
  expect(G.spaces.guangzhou.control).toBe("GE");
  expect(G.spaces.manchuria.control).toBe("Qing China");
  // The chosen marker is public, not only the card play.
  expect(G.log.some((entry) => entry.key === "controlMarkerPlaced" && entry.power === "GE" &&
    entry.args?.space === "guangzhou" && entry.args?.control === "GE")).toBe(true);
});

test("The Great Game offers only the great-game spaces that follow normal placement restrictions", () => {
  const G = fresh();
  // A37 is printed "Playable by UK, Ottomans, France or Russia"; errata adds normal placement.
  const ctx = playEvent(G, "IE-A037", "UK");

  expect(G.pending?.kind).toBe("eventTargetSpace");
  // Qajar Persia is controlled and Central Asia has no UK LoC at setup; Kuwait is the
  // printed uncontrolled key, while Afghanistan and Balochistan trace through India.
  expect(optionIds(G)).toEqual(["kuwait", "balochistan", "afghanistan"]);

  resolvePending(G, ctx, "afghanistan");
  expect(G.spaces.afghanistan.influence).toBe("UK");
  expect(unitByOwner(G, "afghanistan", "UK")?.kind).toBe("expeditionary");
  // The default die is 3: 3 + 3 + 0 = 6, so the printed roll fails and the marker rises.
  expect(G.spaces.afghanistan.pacification).toBe(1);
  expect(G.spaces["qajar-persia"].influence).toBeNull();
});

test("French Intervention lets the player choose the uncontrolled destination", () => {
  const G = fresh();
  const ctx = playEvent(G, "IE-A046");

  expect(G.pending?.kind).toBe("eventTargetSpace");
  const ids = optionIds(G);
  expect(ids[0]).toBe("indochina");
  expect(ids).toContain("mexico");

  resolvePending(G, ctx, "mexico");
  expect(G.spaces.mexico.influence).toBe("FR");
  expect(unitByOwner(G, "mexico", "FR")?.kind).toBe("expeditionary");
  expect(G.spaces.mexico.pacification).toBe(1);
  expect(G.spaces.mexico.control).toBe("Mexico");
});

test("Loose Grip offers one of its two printed event options", () => {
  const G = fresh();
  // A79 is printed "Germany only after unification".
  G.powers.GE.unified = true;
  for (const id of ["tripoli", "benghazi", "tunisia"]) G.spaces[id].control = "OT";
  const ctx = playEvent(G, "IE-A079");

  // 9.0: only one event option may be chosen.
  expect(G.pending?.kind).toBe("eventChoice");
  expect(optionIds(G)).toEqual(["opt0", "opt1"]);
  resolvePending(G, ctx, "opt0");

  expect(G.pending).toBeNull();
  // Libya's two spaces change hands; Tunisia stays Ottoman.
  expect(G.spaces.tripoli.control).toBe("GE");
  expect(G.spaces.benghazi.control).toBe("GE");
  expect(G.spaces.tunisia.control).toBe("OT");
  expect(G.discard).toContain("IE-A079");
});

test("Nationalist Uprising lets the player choose the minority-nationality space", () => {
  // The campaign data prints nationalities on many spaces, so isolate the two
  // under test while the event builds its list; the printed data is restored after.
  const saved = new Map<string, string[] | undefined>();
  for (const space of Object.values(SPACES)) {
    saved.set(space.id, space.nationalities);
    if (space.id !== "serbia" && space.id !== "poland") delete space.nationalities;
  }
  const serbia = SPACES.serbia as unknown as {nationalities?: string[]};
  const poland = SPACES.poland as unknown as {nationalities?: string[]};
  serbia.nationalities = ["Serbians"];
  // Poland is Russian-controlled with both a core and a minority flag: the
  // uprising must take the minority (Poles), not the first printed nationality.
  poland.nationalities = ["Russians", "Poles"];
  try {
    const G = fresh();
    G.spaces.poland.control = "RU";
    const ctx = playEvent(G, "IE-A084");

    expect(G.pending?.kind).toBe("eventTargetSpace");
    expect(optionIds(G)).toEqual(["serbia", "poland"]);

    resolvePending(G, ctx, "poland");
    expect(G.spaces.poland.rebellion?.minor).toBe("Poland");
    expect(unitByOwner(G, "poland", "REBEL:Poland")?.steps).toBe(2);
    expect(unitByOwner(G, "poland", "REBEL:Russians")).toBeUndefined();
    expect(G.spaces.serbia.rebellion).toBeNull();
  } finally {
    for (const [id, nationalities] of saved) {
      if (nationalities === undefined) delete SPACES[id].nationalities;
      else SPACES[id].nationalities = nationalities;
    }
  }
});

test("Nationalist Uprising forces the stability loss when the controller cannot discard", () => {
  const saved = new Map<string, string[] | undefined>();
  for (const space of Object.values(SPACES)) {
    saved.set(space.id, space.nationalities);
    if (space.id !== "poland") delete space.nationalities;
  }
  const poland = SPACES.poland as unknown as {nationalities?: string[]};
  poland.nationalities = ["Poles"];
  try {
    const G = fresh();
    const ctx = playEvent(G, "IE-A084");
    G.spaces.poland.control = "GE";
    G.spaces.poland.influence = "GE";
    G.powers.GE.hand = [];
    const before = G.powers.GE.stability;

    resolvePending(G, ctx, "poland");

    expect(G.pending).toBeNull();
    expect(G.powers.GE.stability).toBe(before - 1);
    expect(G.log.some((entry: any) => entry.key === "stabilityOrCard" && entry.args?.choice === "stability")).toBe(true);
  } finally {
    for (const [id, nationalities] of saved) {
      if (nationalities === undefined) delete SPACES[id].nationalities;
      else SPACES[id].nationalities = nationalities;
    }
  }
});

test("Suez Canal changes state but never the map's module data", () => {
  // Egypt's printed ports are static map data; the canal is `persistent.suezCanal`.
  // The handler once wrote `SPACES.egypt.ports` too, which the inspector's dry run
  // then mutated for the whole server process just by opening the card.
  const G = fresh();
  const before = {ports: [...(SPACES.egypt.ports ?? [])], keys: Object.keys(SPACES.egypt).sort()};
  G.activePower = "GE";
  playEvent(G, "IE-A055", "GE");

  expect(G.persistent.suezCanal).toBe(true);
  expect(SPACES.egypt.ports).toEqual(before.ports);
  expect(Object.keys(SPACES.egypt).sort()).toEqual(before.keys);
});

test("Mahdist War lets the player choose the African space for the Mahdi army", () => {
  const G = fresh();
  const markersBefore = G.powers.FR.cardMarkers;
  const ctx = playEvent(G, "IE-A087");

  expect(G.pending?.kind).toBe("eventTargetSpace");
  expect(optionIds(G)).toEqual([
    "south-africa",
    "benghazi",
    "tripoli",
    "tunisia",
    "algeria",
    "west-africa",
  ]);

  resolvePending(G, ctx, "algeria");
  expect(unitByOwner(G, "algeria", "REBEL:Mahdi")?.steps).toBe(1);
  // A fresh pacification marker is the printed 0-value default (12.11), not +1.
  expect(G.spaces.algeria.pacification).toBe(0);
  expect(G.spaces.algeria.pacificationMarker).toBe(true);
  expect(G.powers.FR.cardMarkers).toBe(markersBefore - 1);
});
