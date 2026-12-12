# Imperial Elegy — seeded self-play harness

Drives the **real** engine (no mocks): the seeded boardgame.io random plugin,
phase/turn flow, move validation, `playerView` redaction and every move in
`game.ts`, with every seat played by the Rule 34 bot in `engine/bot.ts`. Anything
reported here is an engine or rule-implementation problem, not a UI issue.

The harness sits under `tools/`, which `yarn test` excludes, so it never slows
the normal suite. Run it explicitly:

```sh
npx jest --testPathPatterns "tools/ie-sim" \
  --testPathIgnorePatterns "/node_modules/" --runInBand

IE_SEEDS=IE-SIM-1,IE-SIM-2 npx jest --testPathPatterns "tools/ie-sim" \
  --testPathIgnorePatterns "/node_modules/" --runInBand
```

## Modes

| option | what it exercises |
| --- | --- |
| default | the 1850 campaign from setup through turn 7's end phase |
| `war` | legal limited wars, so the `wartime` phase (initiative, budgets, maneuver, battles, victory, truces) runs |
| `greatWar` | the war through the real `outbreakGreatWar` from inside a move, so the seeded random plugin is live |
| `aggressive` | in the GW, contact/battle/retreat and occupation instead of passing |
| `navy` | fleet builds, sailing, 19.0 contact battles and the 19.1 interception decision |
| `amphibious` | two armies plus an escort beside an enemy port, playing the 19.10 landing |
| `chaos` | pending decisions answered randomly instead of taking the first option |
| `IE_BATCH=N` | batch statistics over N seeds × all modes |

## Suites

- `sweep.test.ts` — campaign + Great War per seed, the default gate.
- `scenarios.test.ts` — every printed scenario (`IE_playbook.pdf` pp. 3-10)
  from its own setup; the only suite that runs the seven non-campaign setups.
- `fullGame.test.ts` — one fixed-seed match from campaign turn 1 through a real
  Great War outbreak and GW turns 0–5, all six seats human-controlled (no
  `G.bots`), asserting printed milestones and no refused move (~35 s).
- `soloProgress.test.ts` — the solo page's progress contract: five seeded full
  games driven one seat at a time from its own redacted view, plus the six
  `Local()` clients the page actually wires. A campaign seed pays the engine's
  per-move draft and freeze over the whole state, so the file takes minutes (own
  CI job); the fixture-only dead-seat checks stay in
  `src/…/soloProgress.test.ts`.
- `determinism.test.ts` — D-group protocol gate: one seed through the real
  reducer hashes identically at every sampled step, with a negative control
  (~2 min, own CI job).
- `views.test.ts` — D group on real games: no seat's or spectator's view carries
  another seat's private card id, and every gate agrees with the master state,
  sampled over all six modes.
- `invariants.test.ts` — A/B/C/E census over seeds × modes; A/B/E gate as
  `error`, C reports `warn` until a census promotes it. Compared against
  [`../../docs/imperial-elegy/invariants.baseline.json`](../../docs/imperial-elegy/invariants.baseline.json);
  catalog in [`../../docs/imperial-elegy/INVARIANTS.md`](../../docs/imperial-elegy/INVARIANTS.md).
- `war.test.ts` / `navy.test.ts` / `amph.test.ts` — limited war, fleets and
  19.1–19.9 naval battles, 19.10 amphibious assaults.
- `stress.test.ts` — longer mixed run, random pending choices on half the seeds.
- `cardCombo.test.ts` / `cardTriple.test.ts` / `cardComboSituations.test.ts` —
  every ordered event pair (~6642), ordered triples (seeded sample,
  `IE_TRIPLES`, default 20000), and the pairs in each board situation
  (action, wartime maneuver, wartime alliance, GW), invariant-checked after each
  card. The situations suite reaches the four `warOnly` response cards.
- `deckBands.test.ts` — action cards' decade bands against the module's saved
  deck placement (42 entries, 1870s–1900s, matched by printed title).
- `moduleCrossCheck.test.ts` — campaign setup against the publisher's VASSAL
  save (591 pieces); genuine representation differences are a table that a
  second test keeps honest.
- `saveMigration.test.ts` — deletes one documented optional field at a time
  (then all plus container records) and keeps playing; a progress guard asserts
  every scenario advanced.
- `exceptionHunt.test.ts` — wide seed sweep asserting only "no engine
  exception", reporting the first stack frame inside `src/…` (`IE_HUNT`, default 3).
- `cardStates.test.ts` — every action card against ten extreme boards (empty
  hands, no reserves, stability extremes, an eliminated power, …).
- `cardSweep.ts` — shared scaffolding: `sides`-aware die, single-copy card
  injection, settle loop, reporting.
- `batch.test.ts` — N seeds × all six modes aggregated: completion rate, result
  reasons, distinct fatal signatures with reproducing seeds, untouched moves.
  It prints the report and fails only on a crash, stall or unfinished game.

```sh
# tools/ is outside jest's default paths.
IE_BATCH=20 npx jest --testPathPatterns "tools/ie-sim/batch" \
  --testPathIgnorePatterns "/node_modules/" --runInBand
```

Larger batches are sharded and merged:

```sh
mkdir -p /tmp/ie-batch
for i in 0 1 2 3; do
  IE_BATCH=50 IE_BATCH_SHARD=$i/4 IE_BATCH_DUMP=/tmp/ie-batch/shard-$i.json \
    npx jest --testPathPatterns "tools/ie-sim/batch" \
    --testPathIgnorePatterns "/node_modules/" --runInBand \
    > /tmp/ie-batch/log-$i.txt 2>&1 &
done
wait
node tools/ie-sim/batch-report.js /tmp/ie-batch/shard-*.json
```

`batch-report.js` merges the dumps into one report, adds a step-count
distribution and each fatal signature's share, and exits non-zero on a crash,
stall or unfinished game.

## What it checks

- **Refused moves** — reported with the flow's own reason (`performGwManeuver`'s
  error, or `INVALID_MOVE`).
- **Deadlocks** — the same rejected decision three times on an unchanged state
  is reported and escaped, mirroring the hotseat board's fallback.
- **Structural invariants** after every action
  (`harness.ts#checkInvariants`): one physical copy per card, units in exactly
  one space, no negative stability/manpower/industry, non-empty pending options,
  plus the A group in `src/…/testing/invariants/` (counter pools, key
  recomputation, stacking, forts, CP chain, alliance caps, JSON round-trip).
  Cheap checks run after every action; the full set at phase boundaries and
  every 25th step.
- **Completion** — the game must reach a result, not the step cap.

## Findings

The runs have found fifteen engine bugs so far (plus one harness gap), listed in
[`../../docs/imperial-elegy/IMPLEMENTATION_STATUS.md`](../../docs/imperial-elegy/IMPLEMENTATION_STATUS.md)
and pinned by `src/imperialElegy/selfPlayRegression.test.ts`.
