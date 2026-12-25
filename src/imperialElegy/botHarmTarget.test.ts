/**
 * 34.3's "roll a die" line answers decisions the PAC does not list, but when a
 * card prints a victim the player picks, the roll can land on the bot itself or
 * an ally (`harmTargetMove`).  These tests pin the steer: an enemy first, then a
 * space no player holds, and only then the roll.
 */
import type {Ctx} from "boardgame.io";
import type {ImperialElegyState} from "./types";
import {setupImperialElegy} from "./engine/setup";
import {botPendingMove, gainTargetMove} from "./engine/bot";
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

describe("gainTargetMove steers a chosen beneficiary at the bot's side", () => {
  /** The handler name of a card, read from the data rather than retyped. */
  const handlerOf = (cardId: string): string =>
    String((cardById(cardId as never).effects.find((e) => e.type === "special") as {handler: string}).handler);

  /** Open a choose-the-beneficiary pick over `powers`. */
  const openGainPick = (G: ImperialElegyState, cardId: string, powers: string[]): void => {
    G.pending = null;
    openDecision(G, makeCtx(), decision(
      "eventTargetPower",
      "GE",
      "Choose a player",
      powers.map((id) => option(id, id)),
      {resume: [], special: handlerOf(cardId), owner: "GE"},
    ));
  };

  test("A108 gives the dreadnought to an ally before a stranger and never to a rival", () => {
    const G = fresh();
    gwAgainst(G, "RU");
    G.powers.GE.alliance = "taAligned";
    G.powers.AU.alliance = "taAligned";
    G.powers.RU.alliance = "teAligned";
    openGainPick(G, "IE-A108", ["RU", "OT", "AU"]);
    expect(gainTargetMove(G, "GE", G.pending!)).toEqual({move: "resolvePending", args: ["AU"]});
    // With no ally in the list, a stranger comes before the rival.
    G.powers.AU.alliance = "neutral";
    openGainPick(G, "IE-A108", ["RU", "OT", "AU"]);
    expect(gainTargetMove(G, "GE", G.pending!)).toEqual({move: "resolvePending", args: ["OT"]});
    // The bot itself is the best recipient when the card allows it.
    G.powers.GE.alliance = "taAligned";
    G.powers.RU.alliance = "teAligned";
    openGainPick(G, "IE-A108", ["RU", "GE", "OT"]);
    expect(gainTargetMove(G, "GE", G.pending!)).toEqual({move: "resolvePending", args: ["GE"]});
  });

  test("A27 gives the industrialization card to the seat the bot prefers", () => {
    const G = fresh();
    gwAgainst(G, "RU");
    openGainPick(G, "IE-A027", ["RU", "OT"]);
    expect(gainTargetMove(G, "GE", G.pending!)).toEqual({move: "resolvePending", args: ["OT"]});
    // For OT itself the card is the bot's own gain.
    G.pending = null;
    openGainPick(G, "IE-A027", ["RU", "OT"]);
    G.pending!.power = "GE";
    G.powers.OT.alliance = "te";
    G.powers.RU.alliance = "ta";
    gwAgainst(G, "OT", "RU");
    G.powers.GE.alliance = "taAligned";
    G.powers.OT.alliance = "teAligned";
    G.powers.RU.alliance = "taAligned";
    expect(gainTargetMove(G, "GE", G.pending!)).toEqual({move: "resolvePending", args: ["RU"]});
  });

  test("a card with no pickGainers keeps 34.3's roll", () => {
    const G = fresh();
    G.pending = null;
    openDecision(G, makeCtx(), decision(
      "eventTargetPower",
      "GE",
      "Choose a player",
      [option("RU", "a"), option("FR", "b")],
    ));
    expect(gainTargetMove(G, "GE", G.pending!)).toBeNull();
  });
});
