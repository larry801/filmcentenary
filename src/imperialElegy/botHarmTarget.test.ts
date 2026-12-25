/**
 * 34.3's "roll a die" line answers decisions the PAC does not list, but when a
 * card prints a victim the player picks, the roll can land on the bot itself or
 * an ally (`harmTargetMove`).  These tests pin the steer: an enemy first, then a
 * space no player holds, and only then the roll.
 */
import type {Ctx} from "boardgame.io";
import type {ImperialElegyState} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {botPendingMove} from "./engine/bot";
import {cardById} from "./engine/deck";
import {decision, openDecision, option} from "./engine/pending";

const makeCtx = (dice: number[] = [1]): Ctx => {
  let index = 0;
  return ({
    playerID: "0",
    random: {
      Die: (sides: number) => {
        const value = dice[Math.min(index, dice.length - 1)];
        index += 1;
        return Math.min(value, sides);
      },
      Number: () => 0.5,
      Shuffle: (items: unknown[]) => items,
    },
    events: {
      setPhase: () => undefined,
      setActivePlayers: () => undefined,
      endGame: () => undefined,
      endTurn: () => undefined,
    },
    turn: 3,
    phase: "action",
  }) as unknown as Ctx;
};

const fresh = (): ImperialElegyState => setupImperialElegy(makeCtx());

const gwAgainst = (G: ImperialElegyState, ...enemies: string[]): void => {
  G.gw = {
    active: true,
    te: [...enemies],
    ta: ["GE"],
    belligerents: ["GE", ...enemies],
    order: ["GE", ...enemies],
  } as unknown as ImperialElegyState["gw"];
};

/**
 * A87's own handler name, read from the card data rather than retyped: the bot
 * matches the table on `context.special`, so a hand-copied name would test the
 * wrong string.
 */
const mahdistHandler = (): string => {
  const effect = cardById("IE-A087").effects.find((entry) => entry.type === "special");
  return String((effect as {handler: string}).handler);
};

/** Open A87's space pick over `spaces`, in the engine's own decision shape. */
const openMahdistPick = (G: ImperialElegyState, spaces: string[]): void => {
  G.pending = null;
  openDecision(G, makeCtx(), decision(
    "eventTargetSpace",
    "GE",
    "Choose an African space with a player marker",
    spaces.map((id) => option(id, id)),
    {resume: [], special: mahdistHandler(), owner: "GE"},
  ));
};

/** Puts a player marker in `space`, clearing the other one first. */
const hold = (G: ImperialElegyState, space: string, control: string | null, influence: string | null): void => {
  G.spaces[space].control = control;
  G.spaces[space].influence = influence;
};

describe("harmTargetMove steers a printed victim at a rival", () => {
  test("an enemy is chosen over the roll's own answer", () => {
    const G = fresh();
    gwAgainst(G, "RU");
    hold(G, "sudan", "GE", null);
    hold(G, "somalia", "RU", null);
    openMahdistPick(G, ["sudan", "somalia"]);
    // The pinned die would pick option 1 (the bot's own space); the steer picks
    // the enemy instead.
    expect(botPendingMove(G, "GE", makeCtx([1]))).toEqual({move: "resolvePending", args: ["somalia"]});
  });

  test("with no enemy in the list, a space naming no player comes before the bot's own", () => {
    const G = fresh();
    hold(G, "sudan", "GE", null);
    hold(G, "somalia", null, null);
    openMahdistPick(G, ["sudan", "somalia"]);
    expect(botPendingMove(G, "GE", makeCtx([1]))).toEqual({move: "resolvePending", args: ["somalia"]});
  });

  test("a decision whose options all name one side still rolls", () => {
    const G = fresh();
    gwAgainst(G, "RU");
    hold(G, "sudan", "RU", null);
    hold(G, "somalia", "RU", null);
    openMahdistPick(G, ["sudan", "somalia"]);
    expect(botPendingMove(G, "GE", makeCtx([2]))).toEqual({move: "resolvePending", args: ["somalia"]});
  });

  test("a decision that is not a printed-victim card keeps 34.3's roll", () => {
    const G = fresh();
    G.pending = null;
    openDecision(G, makeCtx(), decision(
      "eventTargetSpace",
      "GE",
      "Choose a space",
      [option("westphalia", "a"), option("alsace-lorraine", "b")],
    ));
    expect(botPendingMove(G, "GE", makeCtx([2]))).toEqual({
      move: "resolvePending",
      args: ["alsace-lorraine"],
    });
  });
});
