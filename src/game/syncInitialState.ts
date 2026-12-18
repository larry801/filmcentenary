/**
 * boardgame.io's sync serves the stored `initialState` to every client as-is:
 * the raw `setup` output, never run through `playerView`.  Measured on the
 * live server, an Imperial Elegy sync to a seat carried all six powers' opening
 * hands (e.g. `["IE-A036","IE-A054","IE-A055"]`), every goal deck, the whole
 * shuffled deck order and the `random` plugin's PRNG state — ~38 KB, on every
 * connect and reconnect, and the single largest part of a sync.
 *
 * Nothing in this app reads it back: the React client keeps it only for the
 * boardgame.io Debug rewind (`getInitialState`), and every client here is
 * created with `debug={false}` (join/multiplayer.tsx, local.tsx, soloMatch.tsx,
 * songJinn/local.tsx and the single-player shells).  The authoritative `state`,
 * its redacted log and the match metadata still sync exactly as before; only
 * the setup snapshot stops leaving the server.
 *
 * The database row still holds it: `createMatch` caches it before any fetch, so
 * the completed-match JSONL backup keeps the full initial state, and an admin
 * can read the stored copy directly.
 */

type FetchOpts = Record<string, boolean>;

type FetchResult = Record<string, unknown>;

/** The part of boardgame.io's StorageAPI this wrapper touches. */
export interface SyncStorageLike {
    fetch(matchID: string, opts: FetchOpts): Promise<FetchResult> | FetchResult;
}

/**
 * Wrap a StorageAPI so no `fetch({initialState: true})` returns the setup
 * snapshot.  Every other fetch passes through unchanged.
 */
export const createSyncInitialStateStripper = <T extends SyncStorageLike>(delegate: T): T => {
    const fetch = delegate.fetch.bind(delegate);
    const strip = (result: FetchResult, opts: FetchOpts): FetchResult => {
        if (opts?.initialState !== true) return result;
        const {initialState: _initialState, ...rest} = result;
        return {...rest, initialState: undefined};
    };
    (delegate as SyncStorageLike).fetch = function fetchWithoutInitialState(
        matchID: string,
        opts: FetchOpts,
    ): any {
        const result = fetch(matchID, opts);
        // Keep a synchronous storage synchronous: `Master` calls its fetch
        // without `await` when the storage reports `Type.SYNC`.
        return result !== null && typeof (result as unknown as Promise<unknown>).then === "function"
            ? (result as Promise<FetchResult>).then((value) => strip(value, opts))
            : strip(result as unknown as FetchResult, opts);
    };
    return delegate;
};

export default createSyncInitialStateStripper;
