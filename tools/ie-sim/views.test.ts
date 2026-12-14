/**
 * D02/D03 — the player's view, checked against the state it was built from, every
 * 10th step of all six census modes on one seed.
 *
 * - **D02 (no leak).** A view must not carry a card id from another seat's hand,
 *   goals, goal deck or GW card, or a deck/discard id; the log is `privacy.test.ts`'s.
 * - **D03 (view playability).** The card predicates and gates must answer the same
 *   as on the authoritative state.
 *
 * Public by rule: `homeCards`/`selectedHomeCard` (10.4, 11.2), `revealedGoals`
 * (33.1), `industryCard` (12.13), `cpChain` (12.14), `gw.impulse.cardId`
 * (27.1/27.2), the `crisisIncitingCard` stamp (23.1), scored `outbreakGoalScores`
 * (25.5 reveals and scores kept NGs at the outbreak) and any id the redacted
 * spectator log still names; `delayedCards` (10.1) is hidden like the deck.
 */
import type {ImperialElegyState, Power} from "../../src/imperialElegy/types";
import {POWERS} from "../../src/imperialElegy/types";
import {ensureStateDefaults} from "../../src/imperialElegy/engine/migrations";
import {redactForView} from "../../src/imperialElegy/engine/privacy";
import {cpPlayability, eventPlayability} from "../../src/imperialElegy/engine/playability";
import {phaseActionProblem, type ActionFamily} from "../../src/imperialElegy/engine/phaseActions";
import {gwCardProblem} from "../../src/imperialElegy/engine/gwImpulse";
import {responseCardEligibility} from "../../src/imperialElegy/moves";
import {runSeededGame, type SimOptions} from "./harness";

jest.setTimeout(1800000);

/** Sample every N dispatched actions; the census's own cadence is 25. */
const SAMPLE_EVERY = 10;

const SEATS: (string | null)[] = [...POWERS.map((_power, index) => String(index)), null];

const powerOfSeat = (seat: string | null): Power | null =>
  seat === null ? null : POWERS[Number(seat)] ?? null;

/** Shape-only summary of a gate answer, for a readable failure message. */
const gateRows = (G: ImperialElegyState, power: Power): string[] => {
  const rows: string[] = [];
  for (const cardId of G.powers[power].hand) {
    rows.push(`${cardId}: event ${String(eventPlayability(G, power, cardId).ok)}, cp ${String(cpPlayability(G, power, cardId).ok)}`);
    rows.push(`${cardId}: response ${String(responseCardEligibility(G, power, cardId).ok)}`);
  }
  rows.push(`gwCard: event ${String(gwCardProblem(G, power, "event"))}, cp ${String(gwCardProblem(G, power, "cp"))}`);
  const families: ActionFamily[] = [
    "recruit", "constructFleet", "placeInfluence", "placeDiplomacy", "minorAlliance", "buildFort", "placeMpit",
  ];
  for (const family of families) rows.push(`${family}: ${String(phaseActionProblem(G, family))}`);
  return rows;
};

/** The census's six modes; `chaos` keeps the fixed rng, so a failure is reproducible. */
const modes: {name: string; options: Omit<SimOptions, "seed">}[] = [
  {name: "campaign", options: {}},
  {name: "war", options: {war: true}},
  {name: "greatWar", options: {greatWar: true, aggressive: true}},
  {name: "navy", options: {navy: true}},
  {name: "amphibious", options: {amphibious: true}},
  {name: "chaos", options: {chaos: 0.5}},
];

interface Sampled {
  leaks: string[];
  gaps: string[];
  /** How many states each mode contributed, so a silent empty mode is visible. */
  sampled: Record<string, number>;
}

/**
 * One pass samples both properties from the same redactions (D02 compares the view
 * against the hidden ids, D03 feeds it to the gates); redacting six seats per step
 * is the expensive part.
 */
const collect = (): Sampled => {
  const leaks: string[] = [];
  const gaps: string[] = [];
  const sampled: Record<string, number> = {};
  for (const mode of modes) {
    runSeededGame({
      seed: "IE-SIM-1",
      ...mode.options,
      observe: (step, master) => {
        if (step % SAMPLE_EVERY !== 0) return;
        sampled[mode.name] = (sampled[mode.name] ?? 0) + 1;
        // Card ids the printed rules put in the open; see the module header.
        const publicIds = new Set<string>(master.homeCards ?? []);
        for (const power of POWERS) {
          for (const id of master.powers[power].homeCards ?? []) publicIds.add(id);
          if (master.powers[power].selectedHomeCard) publicIds.add(master.powers[power].selectedHomeCard!);
          if (master.powers[power].industryCard) publicIds.add(master.powers[power].industryCard!);
          for (const id of master.powers[power].cpChain ?? []) publicIds.add(id);
        }
        for (const id of master.revealedGoals ?? []) publicIds.add(id as string);
        // 25.5: held NGs are revealed and scored publicly at the outbreak.
        for (const power of POWERS) {
          for (const line of master.powers[power].outbreakGoalScores ?? []) publicIds.add(line.goal);
        }
        // The final result carries the score breakdown, so the D02 set names those ids.
        if (master.result) {
          for (const power of POWERS) {
            const breakdown = master.result.breakdown?.[power];
            for (const line of breakdown?.goals ?? []) publicIds.add(line.goal);
            for (const line of breakdown?.bankedGoals ?? []) publicIds.add(line.goal);
          }
        }
        // 27.1/27.2: the card funding the open GW impulse was played faceup.
        const impulseCard = master.gw?.impulse?.cardId;
        if (impulseCard) publicIds.add(impulseCard);
        // 23.1: the inciting event is read out, and A67's exception must be
        // judgeable by every holder, so the stamp stays readable.
        const incitingCard = master.flags?.crisisIncitingCard;
        if (typeof incitingCard === "string" && incitingCard) publicIds.add(incitingCard);
        // Redact each seat once per sampled step; the checks share the views.
        const views = new Map<string | null, ReturnType<typeof redactForView>>();
        for (const seat of SEATS) {
          views.set(seat, redactForView(master, seat, {playerID: seat}));
        }
        // A card played faceup is public from then on, and the state keeps naming
        // it. The spectator's log is the authority: `privacy.ts` masks every card
        // arg not played in the open, so an id it names is public by rule.
        const spectatorLog = JSON.stringify(views.get(null)!.log ?? []);

        const hiddenByViewer = new Map<Power | null, Set<string>>();
        for (const seat of SEATS) {
          const viewer = powerOfSeat(seat);
          const hidden = new Set<string>();
          for (const power of POWERS) {
            if (power === viewer) continue;
            for (const id of master.powers[power].hand ?? []) hidden.add(id);
            for (const id of master.powers[power].goals ?? []) hidden.add(id);
            for (const id of master.powers[power].goalDeck ?? []) hidden.add(id);
            const gwCard = master.powers[power].gwCard;
            if (gwCard) hidden.add(gwCard);
          }
          for (const id of master.deck ?? []) hidden.add(id);
          for (const id of master.gw?.discard ?? []) hidden.add(id);
          // 10.1: a delayed band becomes draw material, so its ids are hidden.
          for (const cards of Object.values(master.delayedCards ?? {})) {
            for (const id of cards ?? []) hidden.add(id);
          }
          hiddenByViewer.set(viewer, hidden);
        }
        for (const seat of SEATS) {
          const viewer = powerOfSeat(seat);
          const view = views.get(seat)!;
          // D02 — the state part only; the log has its own masking rules.
          const stateOnly = JSON.stringify({...view, log: []});
          for (const id of hiddenByViewer.get(viewer) ?? []) {
            if (publicIds.has(id)) continue;
            if (spectatorLog.includes(`"${id}"`)) continue;
            if (stateOnly.includes(`"${id}"`)) {
              leaks.push(`${mode.name} step ${step} seat ${String(seat)}: view carries ${id}`);
              break;
            }
          }
          // The check must be sensitive: a seat always sees its own hand.
          if (viewer !== null) {
            const own = (master.powers[viewer].hand ?? []).filter((id) => !publicIds.has(id));
            if (own.length > 0 && !own.some((id) => stateOnly.includes(`"${id}"`))) {
              leaks.push(`${mode.name} step ${step} seat ${String(seat)}: own hand is missing from the view`);
            }
          }
          // D03 — the owner's view answers the gates as the master does (the gates
          // may read the log, so the whole view is used; only D02 strips it).
          if (viewer === null) continue;
          // Fill a save's optional fields; it writes to its argument (a fresh view).
          const enriched = ensureStateDefaults(view as ImperialElegyState);
          const expected = gateRows(master, viewer);
          const actual = gateRows(enriched, viewer);
          const differing = expected
            .map((row, index) => (row === actual[index] ? null : `${row} ≠ ${actual[index]}`))
            .filter((row): row is string => row !== null);
          if (differing.length > 0) {
            gaps.push(`${mode.name} step ${step} ${viewer} (${master.phase}): ${differing.slice(0, 3).join("; ")}`);
          }
        }
      },
    });
  }
  return {leaks, gaps, sampled};
};

describe("D02/D03 — a redacted view, on every census mode", () => {
  let result: Sampled;

  beforeAll(() => {
    result = collect();
  });

  test("every mode was sampled, so a silent mode cannot pass", () => {
    expect(Object.keys(result.sampled).sort()).toEqual(modes.map((mode) => mode.name).sort());
    for (const [name, count] of Object.entries(result.sampled)) {
      expect({name, sampled: count > 0}).toEqual({name, sampled: true});
    }
  });

  test("D02 — no view carries another seat's private card id", () => {
    expect(result.leaks.slice(0, 10).join("\n")).toBe("");
  });

  test("D03 — the view answers every gate exactly as the master does", () => {
    expect(result.gaps.slice(0, 10).join("\n")).toBe("");
  });
});
