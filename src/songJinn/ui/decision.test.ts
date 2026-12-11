import {Ctx, PlayerID} from "boardgame.io";
import {
  CombatPhase,
  CombatType,
  Country,
  RegionID,
  SJPlayer,
  SongGeneral,
  SongJinnGame,
} from "../constant/general";
import {setupSongJinn} from "../constant/general";
import {decisionFor} from "./decision";

function fakeCtx() {
  const events = {
    setActivePlayers: jest.fn(),
    endStage: jest.fn(),
    setPhase: jest.fn(),
    endGame: jest.fn(),
  };
  return {events} as unknown as Ctx;
}

const newGame = (): SongJinnGame =>
  JSON.parse(JSON.stringify(setupSongJinn(fakeCtx(), {})));

const ctx = (partial: Record<string, unknown>): Ctx => partial as Ctx;

const moves = new Proxy({}, {get: () => jest.fn()}) as Record<string, jest.Mock>;

describe("decisionFor", () => {
  it("reads the requesting seat's own stage when two seats are active", () => {
    const G = newGame();
    const both = ctx({
      activePlayers: {[SJPlayer.P1]: "emperor", [SJPlayer.P2]: "confirmRespond"},
      currentPlayer: SJPlayer.P1,
      phase: "action",
    });

    const song = decisionFor(G, both, SJPlayer.P1 as PlayerID, moves);
    const jinn = decisionFor(G, both, SJPlayer.P2 as PlayerID, moves);

    expect(song?.id).toBe("stage:emperor");
    expect(jinn?.id).toBe("stage:confirmRespond");
  });

  it("does not hand a stage to a seat that is not in it", () => {
    const G = newGame();
    const onlySong = ctx({
      activePlayers: {[SJPlayer.P1]: "takeDamage"},
      currentPlayer: SJPlayer.P1,
      phase: "action",
    });
    expect(decisionFor(G, onlySong, SJPlayer.P2 as PlayerID, moves)).toBeNull();
  });

  it("gates global pending rescue to the active seat", () => {
    const G = newGame();
    G.pending.generals = [SongGeneral.ZongZe];
    G.song.develop = [G.player[SJPlayer.P1].hand[0]];

    const songTurn = ctx({currentPlayer: SJPlayer.P1, phase: "action", activePlayers: null});
    expect(decisionFor(G, songTurn, SJPlayer.P1 as PlayerID, moves)?.id).toBe("pending:rescue");
    expect(decisionFor(G, songTurn, SJPlayer.P2 as PlayerID, moves)).toBeNull();
  });

  it("offers phase decisions only to the current player", () => {
    const G = newGame();
    const chooseFirst = ctx({currentPlayer: SJPlayer.P1, phase: "chooseFirst", activePlayers: null});

    const decision = decisionFor(G, chooseFirst, SJPlayer.P1 as PlayerID, moves);
    expect(decision?.id).toBe("phase:chooseFirst");
    expect(decision?.choices?.map((c) => c.label)).toEqual(["宋", "金"]);
    expect(decisionFor(G, chooseFirst, SJPlayer.P2 as PlayerID, moves)).toBeNull();
  });

  it("maps a combat damage stage to a troop allocation", () => {
    const G = newGame();
    G.combat = {
      ...G.combat,
      ongoing: true,
      phase: CombatPhase.YuanChengDamage,
      type: CombatType.FIELD,
      atk: Country.JINN,
      region: RegionID.R19,
    };
    const damage = ctx({
      activePlayers: {[SJPlayer.P1]: "takeDamage"},
      currentPlayer: SJPlayer.P1,
      phase: "action",
    });

    const decision = decisionFor(G, damage, SJPlayer.P1 as PlayerID, moves);
    expect(decision?.id).toBe("combat:takeDamage");
    expect(decision?.kind).toBe("damage");
    expect(decision?.troops?.length).toBeGreaterThan(0);
    expect(decision?.troops?.every((t) => t.country === Country.SONG)).toBe(true);
  });

  it("returns nothing to a spectator", () => {
    const G = newGame();
    expect(decisionFor(G, ctx({currentPlayer: SJPlayer.P1, phase: "action"}), null, moves)).toBeNull();
  });
});
