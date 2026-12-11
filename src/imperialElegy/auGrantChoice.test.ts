/**
 * A48/A95/A112: the printed "a nationality" is Austria's choice, not the first
 * eligible entry. A95/A112 grant citizenship outright; A48 rolls its own 4+.
 */
import type {Ctx} from "boardgame.io";
import type {ImperialElegyState, Power} from "./types";
import {POWERS} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {playCard, resolvePending} from "./moves";

const makeCtx = (dice: number[] = [4], playerID: string | null = "0"): Ctx => {
  let index = 0;
  return {
    playerID,
    random: {Die: (_sides: number) => dice[Math.min(index++, dice.length - 1)] ?? 4},
    events: {
      setPhase: () => undefined,
      setActivePlayers: () => undefined,
      endGame: () => undefined,
      endTurn: () => undefined,
    },
    turn: 1,
    phase: "action",
  } as unknown as Ctx;
};

const seat = (power: Power): string => String(POWERS.indexOf(power));
const fresh = (): ImperialElegyState => setupImperialElegy(makeCtx());

const playAuCard = (G: ImperialElegyState, card: string, ctx: Ctx): void => {
  G.phase = "action";
  G.activePower = "AU";
  G.cpRemaining = 0;
  G.pending = null;
  G.battle = null;
  G.powers.AU.hand = [card];
  expect(playCard(G, ctx, card, "event")).toBeUndefined();
};

const answer = (G: ImperialElegyState, ctx: Ctx, option: string): void => {
  expect(resolvePending(G, ctx, option)).toBeUndefined();
};

const optionIds = (G: ImperialElegyState): string[] =>
  (G.pending?.options ?? []).map((entry) => entry.id);

describe("A95/A112 nationality choices", () => {
  test("A95 asks for the mode and then which rights-holder becomes a citizen", () => {
    const G = fresh();
    const ctx = makeCtx([], seat("AU"));
    G.powers.AU.rights = ["Czechs", "Hungarians"];

    playAuCard(G, "IE-A095", ctx);
    expect(optionIds(G)).toEqual(["citizenship", "rights"]);

    answer(G, ctx, "citizenship");
    expect(optionIds(G)).toEqual(["Czechs", "Hungarians"]);

    answer(G, ctx, "Hungarians");
    expect(G.pending).toBeNull();
    expect(G.powers.AU.citizenship).toEqual(["Hungarians"]);
    expect(G.powers.AU.rights).toEqual(["Czechs", "Hungarians"]);
  });

  test("A95 with only the citizenship half legal goes straight to the nationality", () => {
    const G = fresh();
    const ctx = makeCtx([], seat("AU"));
    G.powers.AU.rights = ["Italians", "Czechs", "Hungarians", "Serbians", "Poles", "Romanians", "Slovaks", "Croats"];

    playAuCard(G, "IE-A095", ctx);
    expect(optionIds(G)).toContain("Czechs");
    expect(optionIds(G)).not.toContain("citizenship");

    answer(G, ctx, "Czechs");
    expect(G.powers.AU.citizenship).toEqual(["Czechs"]);
  });

  test("A112 asks which nationality receives rights", () => {
    const G = fresh();
    const ctx = makeCtx([], seat("AU"));
    G.persistent.franzJosephDead = true;
    // One rights-holder makes both halves legal, so the first decision is the mode.
    G.powers.AU.rights = ["Poles"];

    playAuCard(G, "IE-A112", ctx);
    expect(optionIds(G)).toEqual(["citizenship", "rights"]);

    answer(G, ctx, "rights");
    expect(optionIds(G)).toContain("Croats");
    expect(optionIds(G)).not.toContain("citizenship");

    answer(G, ctx, "Croats");
    expect(G.powers.AU.rights).toEqual(["Poles", "Croats"]);
    expect(G.powers.AU.citizenship).toEqual([]);
  });

  test("the grant decision belongs to Austria even when another power plays A95", () => {
    const G = fresh();
    const ctx = makeCtx([], seat("GE"));
    G.phase = "action";
    G.activePower = "GE";
    G.cpRemaining = 0;
    G.pending = null;
    G.battle = null;
    G.powers.GE.hand = ["IE-A095"];

    expect(playCard(G, ctx, "IE-A095", "event")).toBeUndefined();

    expect(G.pending?.power).toBe("AU");
    expect(optionIds(G)).toContain("Czechs");
  });
});

describe("A48 Multicultural Empire nationality choices", () => {
  test("the rights half asks which nationality", () => {
    const G = fresh();
    const ctx = makeCtx([], seat("AU"));
    G.persistent.dualMonarchyPlayed = true;
    // One rights-holder makes both halves legal, so the first decision is the mode.
    G.powers.AU.rights = ["Czechs"];

    playAuCard(G, "IE-A048", ctx);
    expect(optionIds(G)).toEqual(["rights", "citizenship"]);

    answer(G, ctx, "rights");
    expect(optionIds(G)).toContain("Slovaks");
    answer(G, ctx, "Slovaks");
    expect(G.powers.AU.rights).toEqual(["Czechs", "Slovaks"]);
  });

  test("the citizenship attempt offers only rights-holders and succeeds on 4+", () => {
    const G = fresh();
    const ctx = makeCtx([4], seat("AU"));
    G.persistent.dualMonarchyPlayed = true;
    G.powers.AU.rights = ["Czechs", "Hungarians"];

    playAuCard(G, "IE-A048", ctx);
    answer(G, ctx, "citizenship");
    expect(optionIds(G)).toEqual(["Czechs", "Hungarians"]);

    answer(G, ctx, "Hungarians");
    expect(G.powers.AU.citizenship).toEqual(["Hungarians"]);
    expect(G.log.some((entry) => entry.key === "auCitizenshipRoll" && entry.args?.needed === 4)).toBe(true);
  });

  test("a 3 fails the A48 citizenship attempt", () => {
    const G = fresh();
    const ctx = makeCtx([3], seat("AU"));
    G.persistent.dualMonarchyPlayed = true;
    G.powers.AU.rights = ["Czechs", "Hungarians"];

    playAuCard(G, "IE-A048", ctx);
    answer(G, ctx, "citizenship");
    answer(G, ctx, "Hungarians");

    expect(G.powers.AU.citizenship).toEqual([]);
    expect(G.powers.AU.rights).toEqual(["Czechs", "Hungarians"]);
  });

  test("without any rights there is no citizenship half to offer", () => {
    const G = fresh();
    const ctx = makeCtx([], seat("AU"));
    G.persistent.dualMonarchyPlayed = true;

    playAuCard(G, "IE-A048", ctx);
    expect(optionIds(G)).not.toContain("citizenship");
    expect(optionIds(G)).toContain("Czechs");
  });
});
