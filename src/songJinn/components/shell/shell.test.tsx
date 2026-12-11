import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {Ctx} from "boardgame.io";
import {
  CombatPhase,
  CombatType,
  Country,
  RegionID,
  SJPlayer,
  SongJinnGame,
} from "../../constant/general";
import {setupSongJinn} from "../../constant/general";
import {decisionFor} from "../../ui/decision";
import {ArmyList} from "./ArmyList";
import {CombatSheet} from "./CombatSheet";
import {DecisionDock} from "./DecisionDock";
import {HandTray} from "./HandTray";
import {InfoPanel} from "./InfoPanel";
import {LogDrawer} from "./LogDrawer";
import {PlaceCard} from "./PlaceCard";
import {StatusStrip} from "./StatusStrip";

const newGame = (): SongJinnGame =>
  JSON.parse(JSON.stringify(setupSongJinn({events: {}} as unknown as Ctx, {})));

const actionCtx = (partial: Partial<Ctx> = {}): Ctx => ({
  phase: "action",
  turn: 1,
  currentPlayer: SJPlayer.P1,
  activePlayers: null,
  numPlayers: 2,
  playOrder: [SJPlayer.P1, SJPlayer.P2],
  playOrderPos: 0,
  ...partial,
} as Ctx);

const moves = new Proxy({}, {get: () => jest.fn()}) as Record<string, jest.Mock>;
const noop = () => undefined;

const render = (element: React.ReactElement): string => renderToStaticMarkup(element);

describe("Song-Jinn shell", () => {
  it("renders one status row with seats, facts and actions", () => {
    const G = newGame();
    const html = render(
      <StatusStrip
        G={G}
        ctx={actionCtx()}
        pid={SJPlayer.P1}
        decision={null}
        handCount={9}
        onOrders={noop}
        onHand={noop}
        onInfo={noop}
        onLog={noop}
        seats={[{pid: "0", label: "宋"}, {pid: "1", label: "金"}]}
        activeSeat={"0"}
        onSeat={noop}
      />,
    );
    expect(html).toContain('data-testid="sj-status"');
    expect(html).toContain('role="tablist"');
    expect(html).toContain('aria-label="本地玩家面板"');
    expect(html).toContain("第1回合");
    expect(html).toContain("行动点");
    expect(html).toContain("指令");
    expect(html).toContain("手牌");
  });

  it("renders the rule-mandated decision with exactly one primary button", () => {
    const G = newGame();
    const ctx = actionCtx({phase: "chooseFirst"});
    const decision = decisionFor(G, ctx, SJPlayer.P1, moves);
    const html = render(<DecisionDock G={G} decision={decision} />);

    expect(html).toContain('data-testid="sj-decision"');
    expect(html).toContain("选择先手玩家");
    expect(html).toContain("确定先手");
    expect(html.match(/data-primary="true"/g) ?? []).toHaveLength(1);
  });

  it("shows the hand tray folded, then the rows when open", () => {
    const G = newGame();
    const closed = render(
      <HandTray G={G} ctx={actionCtx()} pid={SJPlayer.P1} moves={moves}
        isActive open={false} onOpenChange={noop} onFlow={noop} />,
    );
    expect(closed).toContain('data-testid="sj-hand"');
    expect(closed).toContain('data-open="false"');
    expect(closed).toContain("展开手牌");

    const open = render(
      <HandTray G={G} ctx={actionCtx()} pid={SJPlayer.P1} moves={moves}
        isActive open onOpenChange={noop} onFlow={noop} />,
    );
    expect(open).toContain('data-open="true"');
    expect(open).toContain("sj-card-row");
  });

  it("puts the selected region's troops and actions in the place card", () => {
    const G = newGame();
    const html = render(
      <PlaceCard G={G} pid={SJPlayer.P1} isActive selected={RegionID.R19}
        onMarch={noop} onMove={noop} />,
    );
    expect(html).toContain('data-testid="sj-place-card"');
    expect(html).toContain("地形");
    expect(html).toContain("进军");
    expect(html).toContain("移动");
  });

  it("keeps the opponent's troops read-only in the place card", () => {
    const G = newGame();
    const jinnRegion = G.jinn.troops[0].p;
    const html = render(
      <PlaceCard G={G} pid={SJPlayer.P1} isActive selected={jinnRegion}
        onMarch={noop} onMove={noop} />,
    );
    if (html.includes("金")) {
      expect(html).not.toContain("进军");
    }
  });

  it("lists both armies with the own-side actions", () => {
    const html = render(
      <ArmyList G={newGame()} pid={SJPlayer.P1} isActive onMarch={noop} onMove={noop}
        onDeploy={noop} onSiege={noop} onBreakout={noop} />,
    );
    expect(html).toContain("我方军团");
    expect(html).toContain("对方军团");
    expect(html).toContain("补充空城市");
    expect(html).toContain("进军");
  });

  it("prints the public information for both countries", () => {
    const html = render(<InfoPanel G={newGame()} ctx={actionCtx()} />);
    expect(html).toContain('data-testid="sj-info"');
    expect(html).toContain("全局");
    expect(html).toContain("宋");
    expect(html).toContain("金");
    expect(html).toContain("国力");
  });

  it("keeps log and chat in one drawer without debug controls", () => {
    const html = render(
      <LogDrawer G={newGame()} log={[]} chatMessages={[]}
        sendChatMessage={noop} getPlayerName={() => "宋"} />,
    );
    expect(html).toContain('data-testid="sj-log"');
    expect(html).toContain("记录");
    expect(html).toContain("聊天");
    expect(html).not.toContain("modifyGameState");
  });

  it("renders the combat sheet only while a combat is ongoing", () => {
    const idle = render(<CombatSheet G={newGame()} />);
    expect(idle).toBe("");

    const G = newGame();
    G.combat = {
      ...G.combat,
      ongoing: true,
      phase: CombatPhase.JiaoFeng,
      type: CombatType.FIELD,
      atk: Country.JINN,
      region: RegionID.R43,
    };
    const html = render(<CombatSheet G={G} />);
    expect(html).toContain('data-testid="sj-combat"');
    expect(html).toContain("近战");
    expect(html).toContain("远程");
  });
});
