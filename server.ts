import path from 'path';
import fs from 'fs';
import {randomBytes} from 'crypto';
import type {ServerOptions as SocketServerOptions} from 'socket.io';
import * as Koa from "koa"
import serve from 'koa-static';
import {FilmCentenaryGame} from "./src/Game";
import {Server, FlatFile, SocketIO} from "boardgame.io/server";
import RedisStorage from "./ioredis-stroage";
import {PostgresStore} from "bgio-postgres"
import {SongJinnGameDef} from "./src/songJinn/game";
import {VirginQueenGameDef} from "./src/virginQueen/game";
import {ImperialElegyGameDef} from "./src/imperialElegy/game";
import {createMatchDataStorageWrapper, createInMemoryStorage} from "./src/game/matchStorage";
import {attachBotDriverToStorage, createIEBotDriver} from "./src/game/ieBotDriver";
import {createSyncInitialStateStripper} from "./src/game/syncInitialState";
import {redactFullLog} from "./src/imperialElegy/engine/privacy";

const DB_DIR = process.env.DB_DIR || process.env.FILE_DB_DIR;
if (DB_DIR) {
    fs.mkdirSync(DB_DIR, {recursive: true});
}

// The match-data wrapper intercepts createMatch / setState so a finished match
// is written to a local JSONL backup with its initialState and full log.
const games = [FilmCentenaryGame, SongJinnGameDef, VirginQueenGameDef, ImperialElegyGameDef];
const storage = process.env.REDIS_URL
    ? createMatchDataStorageWrapper(new RedisStorage(process.env.REDIS_URL))
    : process.env.POSTGRES_URL
        ? createMatchDataStorageWrapper(new PostgresStore(
            process.env.POSTGRES_URL,
            {
                logging: false,
                timezone: '+08:00'
            }
        ))
        : DB_DIR
            ? createMatchDataStorageWrapper(new FlatFile({
                dir: DB_DIR,
                logging: false,
            }))
            // No external db: keep the matches in memory, still wrapped so the
            // interception hooks fire for local development.
            : createMatchDataStorageWrapper(createInMemoryStorage());

// A sync would otherwise send every seat the raw `setup` state — all six
// opening hands, the deck order and the PRNG state, ~38 KB per connect (see
// `src/game/syncInitialState.ts`). The server never reads it back: no client
// here runs the Debug UI, and the finished-match backup caches it at createMatch.
const db = createSyncInitialStateStripper(storage);

/**
 * Every move broadcasts the whole filtered state, so the socket payload is the
 * bandwidth, not the move.  engine.io only compresses when the server opts in —
 * the browser client already asks for permessage-deflate — and Caddy's
 * `encode zstd gzip` never touches WebSocket frames, so this is the one place
 * that shrinks an Imperial Elegy mid-game update from ~104 KB to ~5 KB.
 * `maxHttpBufferSize` leaves room for a long-log sync on the polling transport,
 * which caps payloads at 1 MB by default.  bgio types `socketOpts` as socket.io's
 * full `ServerOptions`, whose required members (path, adapter, …) socket.io
 * itself fills in, so the partial object is cast.
 */
const socketOpts = {
    perMessageDeflate: {threshold: 1024},
    maxHttpBufferSize: 2e6,
} as unknown as SocketServerOptions;
const transport = new SocketIO({socketOpts});

const server = Server({
    games,
    db,
    transport,
    origins: [
        // Allow any domain connect.
        '*'
    ]
});

/**
 * Imperial Elegy's online Rule 34 bot.
 *
 * The engine always seats all six powers, so the lobby lets a table choose 2–6
 * humans and the server plays the rest.  boardgame.io's Master only accepts
 * moves from active players and its Socket.IO transport has no bot hook, so the
 * driver dispatches those seats itself, authenticated with the credentials the
 * storage wrapper seats on them at match creation.  It hooks `setState`, which
 * is the one place every state change (human or bot) passes through, and
 * broadcasts on the same per-match pub-sub channel the transport uses.
 */
const ieGames = new Map(games.map((game) => [game.name, game]));
// boardgame.io generates credentials with nanoid(21); a bot seat only needs an
// unguessable URL-safe string that `authenticateCredentials` compares exactly,
// so 24 random bytes (base64url) is the same guarantee with no new dependency.
const botCredential = (): string => randomBytes(18).toString("base64url");

/**
 * `SocketIO` keeps the per-match broadcast channel and the per-match write
 * queue on fields it does not export types for.  Reading them (rather than
 * replacing the transport) makes the bot's writes serialise with human moves
 * and broadcast exactly the way a human move does.
 */
const ieTransport = server.transport as unknown as {
    pubSub?: {publish(channel: string, payload: unknown): void};
    getMatchQueue?: (matchID: string) => {add(fn: () => Promise<unknown>): Promise<unknown>} | undefined;
};

const ieBots = createIEBotDriver({
    db,
    game: ieGames.get(ImperialElegyGameDef.name),
    auth: server.auth,
    pubSub: ieTransport.pubSub ?? {publish: () => undefined},
    queueFor: (matchID) => ieTransport.getMatchQueue?.(matchID) ?? null,
});
attachBotDriverToStorage(db, ieBots, () => botCredential());

// The single-file panel build replaces __PANEL_PORT__ with the port Nodaroo
// allocated, so the uploaded file listens there without any environment
// variable; plain tsc and the Docker images leave it undefined.
declare const __PANEL_PORT__: string | undefined;
const PANEL_PORT = typeof __PANEL_PORT__ === "string" ? __PANEL_PORT__ : undefined;
const PORT = process.env.PORT || process.env.SERVER_PORT || PANEL_PORT || "3002";
const {app} = server;

/**
 * Full, unredacted match log. boardgame.io strips the args of `redact: true`
 * moves before sending logs to other seats, so hidden choices never reach
 * opponents during play. Once the match is over nothing is secret any more,
 * so this route serves the stored log as-is, and only for finished matches.
 */
server.router.get('/games/:name/:id/log', async (ctx) => {
    const {name, id} = ctx.params;
    const {state, metadata, log} = await server.db.fetch(id, {state: true, metadata: true, log: true});
    if (!metadata || metadata.gameName !== name || !state) {
        ctx.throw(404, 'Match ' + id + ' not found');
    }
    if (state.ctx.gameover === undefined) {
        ctx.throw(403, 'Match ' + id + ' has not ended');
    }
    ctx.body = {
        gameName: name,
        matchID: id,
        gameover: state.ctx.gameover,
        log: log ?? [],
    };
});

/**
 * The whole redacted Imperial Elegy log for one viewer.
 *
 * `playerView` only sends the newest entries (`LOG_TAIL` in
 * `src/imperialElegy/engine/privacy.ts`), so the Log tab asks here for the
 * earlier history when a seat wants it.  The seat comes from headers, never the
 * URL: server.ts logs every request path, and a credential in a URL would land
 * in those logs.  A spectator (no credentials) gets the spectator view.
 */
server.router.get('/games/imperialElegy/:id/log-entries', async (ctx) => {
    const {id} = ctx.params;
    const {state, metadata} = await server.db.fetch(id, {state: true, metadata: true});
    if (!metadata || metadata.gameName !== "imperialElegy" || !state) {
        ctx.throw(404, 'Match ' + id + ' not found');
    }
    const credentials = ctx.get('x-bgio-credentials') || undefined;
    let seat: string | null = null;
    const claimedSeat = ctx.get('x-bgio-player-id');
    if (claimedSeat !== '') {
        // A seat claim without valid credentials is refused rather than read as
        // a spectator: silently downgrading would mask the mistake, and the
        // seat's own history is what the reader asked to see.
        const authentic = await server.auth.authenticateCredentials({playerID: claimedSeat, credentials, metadata: metadata});
        if (!authentic) {
            ctx.throw(403, 'Invalid credentials');
        }
        seat = claimedSeat;
    }
    ctx.body = {
        matchID: id,
        logCount: state.G?.log?.length ?? 0,
        log: redactFullLog(state.G, seat),
    };
});

const resolveStatsPath = (): string => {
    const configured = process.env.FILM_MATCH_STATS_PATH;
    if (configured && configured.trim().length > 0) {
        return configured;
    }
    const cwd = process.cwd();
    const cwdDataPath = path.resolve(cwd, 'data', 'film-match-stats.jsonl');
    const parentDataPath = path.resolve(cwd, '..', 'data', 'film-match-stats.jsonl');
    if (fs.existsSync(cwdDataPath)) {
        return cwdDataPath;
    }
    if (fs.existsSync(parentDataPath)) {
        return parentDataPath;
    }
    const cwdBaseName = path.basename(path.resolve(cwd));
    if (cwdBaseName.toLowerCase() === 'src') {
        return parentDataPath;
    }
    return cwdDataPath;
}

app.use(async (ctx: Koa.Context, next: Koa.Next) => {
    if (ctx.method === 'GET' && ctx.path === '/api/match-stats') {
        const statsPath = resolveStatsPath();
        if (!fs.existsSync(statsPath)) {
            ctx.status = 200;
            ctx.type = 'text/plain; charset=utf-8';
            ctx.body = '';
            return;
        }
        ctx.status = 200;
        ctx.type = 'text/plain; charset=utf-8';
        ctx.body = fs.readFileSync(statsPath, {encoding: 'utf8'});
        return;
    }
    await next();
});

// 根据 matchID 从本地 JSONL 备份中查找对局完整数据
app.use(async (ctx: Koa.Context, next: Koa.Next) => {
    if (ctx.method === 'GET' && ctx.path.startsWith('/api/match-data/')) {
        const matchID = ctx.path.replace('/api/match-data/', '');
        if (!matchID || matchID.includes('/')) { ctx.status = 400; ctx.body = 'invalid matchID'; return; }
        const dataDir = path.resolve(process.cwd(), 'data', 'film-match');
        if (!fs.existsSync(dataDir)) { ctx.status = 404; ctx.body = 'no match data directory'; return; }
        const files = fs.readdirSync(dataDir).filter(f => /^matches-\d+\.jsonl$/.test(f)).sort().reverse();
        let found: string | null = null;
        for (const file of files) {
            const content = fs.readFileSync(path.resolve(dataDir, file), {encoding: 'utf8'});
            const lines = content.split('\n');
            for (let i = lines.length - 1; i >= 0; i--) {
                const line = lines[i].trim();
                if (!line) continue;
                try { const record = JSON.parse(line); if (record.matchID === matchID) { found = line; break; } } catch {}
            }
            if (found) break;
        }
        ctx.status = found ? 200 : 404;
        ctx.type = 'application/json; charset=utf-8';
        ctx.body = found || `match ${matchID} not found`;
        return;
    }
    await next();
});

// 根据玩家名查找其参与的所有对局
app.use(async (ctx: Koa.Context, next: Koa.Next) => {
    if (ctx.method === 'GET' && ctx.path.startsWith('/api/player-matches/')) {
        const playerName = decodeURIComponent(ctx.path.replace('/api/player-matches/', ''));
        if (!playerName || playerName.includes('/')) { ctx.status = 400; ctx.body = 'invalid player name'; return; }
        const ignoredNames = new Set(["0","1","2","3","P1","P2","P3","P4","","玩家0","玩家1","玩家2","玩家3"]);
        if (ignoredNames.has(playerName)) { ctx.status = 200; ctx.type = 'application/json'; ctx.body = '[]'; return; }
        const dataDir = path.resolve(process.cwd(), 'data', 'film-match');
        if (!fs.existsSync(dataDir)) { ctx.status = 200; ctx.type = 'application/json'; ctx.body = '[]'; return; }
        const results: any[] = [];
        const files = fs.readdirSync(dataDir).filter(f => /^matches-\d+\.jsonl$/.test(f)).sort().reverse();
        for (const file of files) {
            const content = fs.readFileSync(path.resolve(dataDir, file), {encoding: 'utf8'});
            const lines = content.split('\n');
            for (let i = lines.length - 1; i >= 0; i--) {
                const line = lines[i].trim();
                if (!line) continue;
                try {
                    const record = JSON.parse(line);
                    const meta = record.metadata;
                    if (!meta || !Array.isArray(meta)) continue;
                    if (!meta.some((m: any) => m.name && m.name.toLowerCase().includes(playerName.toLowerCase()))) continue;
                    const G = record.state?.G;
                    const ctx = record.state?.ctx;
                    const gameover = ctx?.gameover;
                    const pn: Record<string,string> = G?.playerNames || {};
                    const rawTurn = ctx?.turn ?? 0;
                    results.push({
                        matchID: record.matchID, exportedAt: record.exportedAt,
                        winner: pn[gameover?.winner] || gameover?.winner,
                        rounds: rawTurn > 0 ? Math.max(0, (rawTurn - 1) / 4) : 0,
                        G, ctx,
                    });
                } catch {}
            }
        }
        ctx.status = 200; ctx.type = 'application/json'; ctx.body = JSON.stringify(results);
        return;
    }
    await next();
});

const FRONTEND_PATH = path.join(__dirname);
app.use(
    serve(FRONTEND_PATH, {
        setHeaders: (res, filePath) => {
            res.setHeader('Access-Control-Allow-Origin', '*');
            // The published Imperial Elegy scans are large and change only when the
            // generator reruns, so let repeat visits and table remounts reuse them.
            if (filePath.replace(/\\/g, '/').includes('/imperial-elegy/')) {
                res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
            }
        },
    })
);

server.run(
    {
        port: parseInt(PORT),
    },
    () => {
        // rewrite rule for catching unresolved routes and redirecting to index.html
        // for client-side routing
        server.app.use(async (ctx: Koa.Context, next: Koa.Next) => {
            console.log(`${ctx.method}|${ctx.host}${ctx.url}|${ctx.ip}|${JSON.stringify(ctx.ips)}`)
            await serve("build")(
                Object.assign(ctx, {path: 'index.html'}),
                next
            );
        });
    }
).then(
    r => console.log(
        `boardgames server started|${JSON.stringify(r)}`
    )
)
