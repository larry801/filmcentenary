import {Ctx} from "boardgame.io";
import {Country, RegionID, SongJinnGame} from "../constant/general";
import {setupSongJinn} from "../constant/general";
import {
  flowTitle,
  startDeploy,
  startDispatch,
  startGeneralDeploy,
  startHeYi,
  startLetter,
  startLoseCity,
  startLoseProvince,
  startMarch,
  startMove,
  startRecruit,
  startTieJun,
} from "./flow";

const newGame = (): SongJinnGame =>
  JSON.parse(JSON.stringify(setupSongJinn({events: {}} as unknown as Ctx, {})));

describe("flow constructors", () => {
  const G = newGame();
  const troop = G.song.troops[0];

  it("starts every multi-step operation on its first step", () => {
    const flows = [
      [startMarch(troop), "march", "units"],
      [startMove(troop), "move", "units"],
      [startDispatch("S01"), "dispatch", "general"],
      [startTieJun("J01"), "tieJun", "city"],
      [startHeYi("S01"), "heYi", "city"],
      [startLetter("S01"), "letter", "nation"],
      [startDeploy(Country.SONG), "deploy", "city"],
      [startRecruit(Country.SONG), "recruit", "units"],
      [startGeneralDeploy(Country.SONG), "generalDeploy", "city"],
      [startLoseCity(), "loseCity", "city"],
      [startLoseProvince(), "loseProvince", "province"],
    ] as const;

    for (const [flow, kind, step] of flows) {
      expect(flow.kind).toBe(kind);
      expect(flow.step).toBe(step);
      expect(flowTitle(flow)).not.toBe("操作");
    }
  });

  it("keeps the troop and a zeroed unit allocation for marches", () => {
    const flow = startMarch(troop);
    expect(flow.troop).toBe(troop);
    expect(flow.units).toEqual(troop.u.map(() => 0));
    expect(flow.generals).toEqual([]);
  });

  it("carries the card and country into the later steps", () => {
    expect(startTieJun("J01").card).toBe("J01");
    expect(startHeYi("S01").card).toBe("S01");
    expect(startLetter("S01").card).toBe("S01");
    expect(startDeploy(Country.JINN).country).toBe(Country.JINN);
    expect(startGeneralDeploy(Country.JINN).country).toBe(Country.JINN);
  });

  it("uses a region from the opening setup", () => {
    expect(startMarch({...troop, p: RegionID.R19}).troop?.p).toBe(RegionID.R19);
  });
});
