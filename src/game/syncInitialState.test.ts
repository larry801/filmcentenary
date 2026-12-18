/**
 * A sync must not carry the raw setup state: boardgame.io sends `initialState`
 * to every client as-is, which hands a seat all six opening hands, every goal
 * deck, the shuffled deck order and the PRNG state (measured at ~38 KB on the
 * live Imperial Elegy server).  These checks drive the real `Master.onSync`
 * over a storage double, with and without the stripper.
 */
import {InitializeGame, ProcessGameConfig, createMatch} from "boardgame.io/internal";
import {Master} from "boardgame.io/master";
import {ImperialElegyGameDef} from "../imperialElegy/game";
import {createSyncInitialStateStripper} from "./syncInitialState";

const game = ProcessGameConfig(ImperialElegyGameDef as any);

interface SyncInfo {
  state?: any;
  log?: unknown[];
  initialState?: any;
  filteredMetadata?: any;
}

/** An async StorageAPI double carrying one match, like the server's. */
const makeDb = () => {
  const state = new Map<string, any>();
  const metadata = new Map<string, any>();
  const log = new Map<string, unknown[]>();
  const initial = new Map<string, any>();
  const db: any = {
    type: () => "async",
    connect: async () => undefined,
    createMatch: async (matchID: string, opts: any) => {
      state.set(matchID, opts.initialState);
      initial.set(matchID, opts.initialState);
      metadata.set(matchID, opts.metadata);
      log.set(matchID, []);
    },
    setState: async () => undefined,
    setMetadata: async () => undefined,
    fetch: async (matchID: string, opts: Record<string, boolean>) => ({
      state: opts.state ? state.get(matchID) : undefined,
      log: opts.log ? log.get(matchID) ?? [] : undefined,
      metadata: opts.metadata ? metadata.get(matchID) : undefined,
      initialState: opts.initialState ? initial.get(matchID) : undefined,
    }),
    wipe: async () => undefined,
    listMatches: async () => [...state.keys()],
  };
  return {db, state, initial};
};

const seed = async (db: any) => {
  const match = createMatch({game, numPlayers: 6, unlisted: false} as any);
  await db.createMatch("m1", {metadata: match.metadata, initialState: match.initialState});
  return match.initialState;
};

/** Run onSync through a Master and return the sync info the transport sent. */
const syncInfoOf = async (db: any): Promise<SyncInfo> => {
  const sent: any[] = [];
  const master = new Master(game, db, {
    send: (payload: any) => sent.push(payload),
    sendAll: () => undefined,
  }, {authenticateCredentials: () => true} as any);
  await master.onSync("m1", "1", "cred", 6);
  const payload = sent.find((entry) => entry.type === "sync");
  return payload.args[1] as SyncInfo;
};

test("without the stripper, a sync carries every seat's opening hands", async () => {
  // The regression this guards against: documented on the real wire, and proven
  // here through the same storage path the server uses.
  const {db} = makeDb();
  const initial = await seed(db);
  const info = await syncInfoOf(db);
  expect(info.initialState).toBeDefined();
  expect(info.initialState.G.powers.FR.hand).toEqual(initial.G.powers.FR.hand);
  expect(info.initialState.G.powers.GE.goalDeck).toHaveLength(initial.G.powers.GE.goalDeck.length);
});

test("the stripper removes the setup snapshot but keeps state, log and metadata", async () => {
  const {db} = makeDb();
  await seed(db);
  createSyncInitialStateStripper(db);

  const info = await syncInfoOf(db);
  expect(info.initialState).toBeUndefined();
  // The authoritative state still syncs (and the transport redacts it later).
  expect(info.state._stateID).toBeGreaterThanOrEqual(0);
  expect(info.state.G).toBeDefined();
  expect(info.log).toEqual([]);
  expect(info.filteredMetadata).toBeDefined();
});

test("the stored initial state stays where the backup reads it", async () => {
  const {db, initial} = makeDb();
  const seeded = await seed(db);
  createSyncInitialStateStripper(db);

  // The match-data wrapper caches it at createMatch, before any fetch reaches
  // the stripper; the completed-match JSONL record is built from that cache.
  expect(initial.get("m1")).toEqual(seeded);
});

test("other fetch opts pass through byte for byte", async () => {
  const {db} = makeDb();
  await seed(db);
  const before = await db.fetch("m1", {state: true, metadata: true, log: true});
  createSyncInitialStateStripper(db);
  const after = await db.fetch("m1", {state: true, metadata: true, log: true});
  expect(after).toEqual(before);
});
