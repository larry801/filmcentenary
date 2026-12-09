# Asset provenance

All published images come from `Imperial Elegy 1.1.0-beta.4.vmod` (VASSAL 3.7.26, “By
Mike Lorino @Vuca Games (beta)”); the extraction script copies files byte-for-byte.

The nine reference charts also carry a **bilingual text transcription** under
`src/imperialElegy/components/referenceCharts/` (`ChartTextView.tsx`) — markup, not
art, so the published PNGs stay untouched. Where sheet, rulebook and the Mar. 2026 errata
disagree it prints the sheet plus the note (`IMPLEMENTATION_STATUS.md`).

| Kind | Count | Published under | Source |
| --- | --- | --- | --- |
| Maps | 2 | `maps/world.jpg`, `maps/greatWar.jpg` | `Map-World f.jpg`, `GW Main Map T3.jpg` |
| Player displays | 6 | `displays/GE.jpg`, `displays/UK.png`, `displays/FR.jpg`, `displays/AU.jpg`, `displays/RU.jpg`, `displays/OT.jpg` | the six `Playerboard *` images; UK uses the module-selected PNG |
| Reference charts | 9 | `charts/*` | the non-bot chart boards |
| Action cards | 98 | `cards/action-013.jpg` … `cards/action-112.jpg` (gaps at 021 and 082) | `Action Card N_result.jpg` |
| Home cards | 12 | `cards/home-GE-01.png` … `cards/home-OT-12.png` | `Home Card N P.png` |
| Great War cards | 10 | `cards/great-war-01.png` … `-10.png` | `Great War Card N.png` |
| National goals | 48 | `cards/goal-P-01.png` … | `Card P Objective N.png` |
| Card backs | 4 | `cards/back-*.png` | action, GW, goal and home backs |
| Counters | 312 | `counters/*` | every unique `PieceSlot` image |
| Unit faces | 57 | `units/*` | each power's printed counter front and reduced back, the UK 1st/Indian/CW and OT Arab army faces, and the reserve badge (see `TABLE_3D.md`) |

The manifest at `public/imperial-elegy/manifest.json` is the authoritative list: plain
JSON, no `$schema` (none exists). Per asset it records `kind` and game id, `original`
(archive path), `published` (path under `public/imperial-elegy/`), `checksum` (SHA-256 of
the published file), `bytes`/`width`/`height`, `source` and a `note`. Wilhelm II (#82) and
French National Goal #22 have no face image, and card 21 lost its own to a duplicate
slot: the UI renders all three as styled text cards and the manifest records them as game
data (`CORRECTIONS.md`).

### Derived table textures

The 3D table (`TABLE_3D.md`) cannot hand a 15.7 MB / 42-megapixel scan to a phone GPU.
`maps/world-table.jpg` is 4096 × 2903 (2.9 MB) and `world-table-small.jpg` 1024 × 726
(0.2 MB); `panels/{GE,UK,FR,AU,RU,OT}.jpg` are 1000 × 1282–1283 (~0.2 MB each) with
`-small` variants at 560 × 718 (~0.06 MB); `panels/influence-track.jpg` is 900 × 1333
(0.24 MB) and its `-small` 480 × 711 (0.07 MB).

`scripts/generate-ie-table-textures.py` records their SHA-256 in
`src/imperialElegy/data/generated/table-textures.json`, and `yarn ie:table:check`
verifies them in CI; they are absent from the module manifest, which already covers their
source scans (`maps/world.jpg`, `displays/*`, `charts/influence-track.png`). The standees
wear the module's own counters, so `units/` publishes those faces under role names: one
front per power and counter family, the "Reduced" back and `units/reserve-badge.jpg`.
`python3 scripts/extract-imperial-elegy.py --check` verifies every checksum; the generator
omits timestamps.

## Not published

- Promotional cards P1–P3 (`Action Card P1.jpg` …): deferred promotional content.
- Bot reference charts (`Chart Bot 1.png`, `Chart Bot 2.png`): their B1/B2 tables live in `engine/bot.ts`, not art.
- `Playerboard UK.jpg` (superseded by the module-selected PNG) and the deck-layout boards
  `Card Deck Map.jpg`/`Map Card Deck.jpg`: not game art.

## Copyright

The artwork and card text are the property of VUCA Simulations and the respective
artists; they are included to support a faithful implementation of the published game for
the project's existing private boardgame.io deployment.
