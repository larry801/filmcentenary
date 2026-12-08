/**
 * D02/D03 — the player's view, checked against the state it was built from.
 *
 * Two properties every client depends on, checked on real games:
 *
 *  - **D02 (no leak).** A seat's view and the spectator view must not contain a
 *    card id from any other seat's hand, goals or goal deck, a GW card held by
 *    another seat, a deck/discard id or a GW-discard id.  The log is excluded:
 *    the log has its own masking rules and its own tests (`privacy.test.ts`).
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
 * (12.14 faceup) and settled `negotiation.shown` entries the viewer is a side
 * of.  `delayedCards` is an empty container in every path today (10.1 deals
 * decade bands from setup); the leak check would include it if a path filled it.
 *
 * Lives under `tools/` because it needs real seeded games: the census's own
 * states are the only place GW cards, open decisions and war records all occur
 * together.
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

const modes: {name: string; options: Omit<SimOptions, "seed">}[] = [
  {name: "campaign", options: {}},
  {name: "greatWar", options: {greatWar: true, aggressive: true}},
];

describe("D02 — a view never carries another seat's private card id", () => {
  test("every sampled state, every seat, and the spectator", () => {
    const failures: string[] = [];
    for (const mode of modes) {
      runSeededGame({
        seed: "IE-SIM-1",
        ...mode.options,
        observe: (step, master) => {
          if (step % SAMPLE_EVERY !== 0) return;
          // Card ids the printed rules put in the open; see the module header.
          const publicIds = new Set<string>(master.homeCards ?? []);
          for (const power of POWERS) {
            for (const id of master.powers[power].homeCards ?? []) publicIds.add(id);
            if (master.powers[power].selectedHomeCard) publicIds.add(master.powers[power].selectedHomeCard!);
            if (master.powers[power].industryCard) publicIds.add(master.powers[power].industryCard!);
            for (const id of master.powers[power].cpChain ?? []) publicIds.add(id);
          }
          for (const id of master.revealedGoals ?? []) publicIds.add(id as string);
          // 27.1/27.2: the card funding the open GW impulse was played faceup
          // and the log announced it, so `gw.impulse.cardId` is public by
          // design (see `GwImpulseState.cardId`).  It can name a card that has
          // since gone to the GW discard, which is why the two are related.
          const impulseCard = master.gw?.impulse?.cardId;
          if (impulseCard) publicIds.add(impulseCard);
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
              for (const id of master.powers[power].outbreakGoalScores ?? []) {
                const reported = (id as unknown as {goal?: string}).goal;
                if (typeof reported === "string") hidden.add(reported);
              }
            }
            for (const id of master.deck ?? []) hidden.add(id);
            for (const id of master.gw?.discard ?? []) hidden.add(id);
            const view = redactForView(master, seat, {playerID: seat});
            // The log has its own masking rules and its own suite.
            const stateOnly = JSON.stringify({...view, log: []});
            for (const id of hidden) {
              if (publicIds.has(id)) continue;
              if (stateOnly.includes(`"${id}"`)) {
                failures.push(`${mode.name} step ${step} seat ${String(seat)}: view carries ${id}`);
                break;
              }
            }
            // The check must be sensitive: a seat always sees its own hand.
            if (viewer !== null) {
              for (const id of master.powers[viewer].hand ?? []) {
                if (master.homeCards?.includes(id)) continue;
                // A card removed from the game may legitimately be gone from
                // the view (it leaves the hand); only ids still in the hand are
                // asserted.
                const still = (master.powers[viewer].hand ?? []).includes(id);
                if (still && !JSON.stringify(view).includes(`"${id}"`)) {
                  failures.push(`${mode.name} step ${step} seat ${String(seat)}: own card ${id} is missing from the view`);
                }
              }
            }
          }
        },
      });
    }
    expect(failures.slice(0, 10).join("\n")).toBe("");
  });
});

describe("D03 — the view answers the gates exactly as the master does", () => {
  test("the owner's view, the card gates and every phase family", () => {
    const failures: string[] = [];
    for (const mode of modes) {
      runSeededGame({
        seed: "IE-SIM-1",
        ...mode.options,
        observe: (step, master) => {
          if (step % SAMPLE_EVERY !== 0) return;
          for (const power of POWERS) {
            const seat = String(POWERS.indexOf(power));
            const view = redactForView(master, seat, {playerID: seat}) as ImperialElegyState;
            ensureStateDefaults(view);
            const expected = gateRows(master, power);
            const actual = gateRows(view, power);
            const differing = expected
              .map((row, index) => (row === actual[index] ? null : `${row} ≠ ${actual[index]}`))
              .filter((row): row is string => row !== null);
            if (differing.length > 0) {
              failures.push(`${mode.name} step ${step} ${power} (${master.phase}): ${differing.slice(0, 3).join("; ")}`);
            }
          }
        },
      });
    }
    expect(failures.slice(0, 10).join("\n")).toBe("");
  });
});
