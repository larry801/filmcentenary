/**
 * D02/D03 — the player's view, checked against the state it was built from.
 *
 * Two properties every client depends on, checked on real games:
 *
 *  - **D02 (no leak).** A seat's view and the spectator view must not contain a
 *    card id from any other seat's hand, goals or goal deck, a GW card held by
 *    another seat, a deck/discard/delayed-band id or a GW-discard id.  The log
 *    is excluded: the log has its own masking rules and its own tests
 *    (`privacy.test.ts`).
 *  - **D03 (view playability).** The gates the board asks — the two card
 *    predicates, the response window, the GW card gate and the phase action
 *    gate — must return the same answer on the owner's own view as on the
 *    authoritative state, after `ensureStateDefaults` fills a save's optional
 *    fields.  If they disagree the board disables or offers an action the
 *    server will refuse.
 *
 * Public by rule, so deliberately *not* treated as leaks: `homeCards` (10.4's
 * permanent two-card pool; the choice is announced by `homeCardChosen`, see
 * 11.2), `selectedHomeCard`, `revealedGoals` (33.1 faceup), `industryCard`
 * (12.13 "played faceup, placed next to the player display"), `cpChain`
 * (12.14 faceup), `gw.impulse.cardId` (27.1/27.2 faceup play) and the
 * `crisisIncitingCard` stamp (23.1: the inciting event is read out, and A67's
 * "cannot be played in response to Impulsive Ruler" must be judgeable by every
 * holder).  An id the spectator's redacted log still names is not a leak
 * either: `privacy.ts` masks every card argument not played in the open, so a
 * state that repeats such an id is repeating something already public.
 * `delayedCards` holds future draw material (10.1: each card names the decade
 * it enters), so its ids are treated like the deck's; every path leaves the
 * container empty today, and the check covers the first one that fills it.
 *
 * Lives under `tools/` because it needs real seeded games: the census's own
 * states are the only place GW cards, open decisions and war records all occur
 * together.  Both checks sample every 10th step of all six census modes
 * (campaign, `war`, `greatWar`, `navy`, `amphibious`, `chaos`) on one fixed
 * seed; the suite fails if any mode contributes no state.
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

/**
 * The census's own six modes, so the two checks see war records, fleets,
 * amphibious landings and randomized decisions — not only the campaign and the
 * Great War.  `chaos` keeps the harness's own default rng (a fixed sequence),
 * so a failure is reproducible.
 */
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
 * One pass over every mode samples both properties from the same redactions:
 * D02 compares the view against the hidden ids, D03 feeds the same view to the
 * gates.  Two separate passes would double the most expensive part (a full
 * redaction of six seats per sampled step).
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
        // The final result carries the full score breakdown once, including
        // each power's goals and banked outbreak goals (privacy.ts's own
        // comment on `outbreakGoalScores`).  A sampled navy game can now end
        // before the step cap, so the D02 set has to name those ids too.
        if (master.result) {
          for (const power of POWERS) {
            const breakdown = master.result.breakdown?.[power];
            for (const line of breakdown?.goals ?? []) publicIds.add(line.goal);
            for (const line of breakdown?.bankedGoals ?? []) publicIds.add(line.goal);
          }
        }
        // 27.1/27.2: the card funding the open GW impulse was played faceup
        // and the log announced it, so `gw.impulse.cardId` is public by design
        // (see `GwImpulseState.cardId`).  It can name a card that has since
        // gone to the GW discard, which is why the two are related.
        const impulseCard = master.gw?.impulse?.cardId;
        if (impulseCard) publicIds.add(impulseCard);
        // 23.1/23.3: the inciting event's text is read out before the crisis
        // roll, and A67's exception ("cannot be played in response to
        // Impulsive Ruler") has to be judgeable by every holder, so the shared
        // stamp stays readable on all views — the same reason `privacy.ts`
        // treats the `incitingCard` log arg as public.  The card itself can
        // have gone back to the deck by the time the stamp is read.
        const incitingCard = master.flags?.crisisIncitingCard;
        if (typeof incitingCard === "string" && incitingCard) publicIds.add(incitingCard);
        // Each seat's view is redacted once per sampled step and shared by both
        // checks; redaction is the expensive half of this suite.
        const views = new Map<string | null, ReturnType<typeof redactForView>>();
        for (const seat of SEATS) {
          views.set(seat, redactForView(master, seat, {playerID: seat}));
        }
        // Every card the game has played faceup is public from then on, and the
        // state keeps naming it — a battle report's DRM breakdown cites the
        // combat card it was fought with, even after that card has gone back to
        // the deck.  The spectator's log is the authority on which ids those
        // are: `privacy.ts` masks every card arg that was not played in the
        // open, so an id the spectator's log still names is public by rule.
        // (The log's own masking is `privacy.test.ts`'s job; this test does not
        // re-prove it, only refuses to flag ids the log already publishes.)
        const spectatorLog = JSON.stringify(views.get(null)!.log ?? []);
        // The ids no view may carry, per seat.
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
            // 25.5's banked goal lines name NGs that were private while held.
            for (const line of master.powers[power].outbreakGoalScores ?? []) hidden.add(line.goal);
          }
          for (const id of master.deck ?? []) hidden.add(id);
          for (const id of master.gw?.discard ?? []) hidden.add(id);
          // 10.1: a delayed band becomes draw material on its printed decade,
          // so its ids are hidden like the deck's — every path leaves the
          // container empty today, and this keeps the first path that fills it
          // from leaking silently.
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
          // The check must be sensitive: a seat always sees its own hand.  Only
          // ids that are not public by rule can prove the view kept them.
          if (viewer !== null) {
            const own = (master.powers[viewer].hand ?? []).filter((id) => !publicIds.has(id));
            if (own.length > 0 && !own.some((id) => stateOnly.includes(`"${id}"`))) {
              leaks.push(`${mode.name} step ${step} seat ${String(seat)}: own hand is missing from the view`);
            }
          }
          // D03 — the owner's own view answers the gates as the master does.
          // The gates may read the log (naval interception, Rapid Mobilization),
          // so the whole view is used here; only D02 strips it.
          if (viewer === null) continue;
          // A save's optional fields filled in.  It writes to its argument, but
          // the view is rebuilt per seat and the master is never passed here.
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
