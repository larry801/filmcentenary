import React from "react";
import {ChatMessage, LogEntry} from "boardgame.io";
import copy from "copy-to-clipboard";
import {SongJinnGame} from "../../constant/general";
import {getLogText, getMoveText} from "../../util";
import {SjButton, SjPanel} from "../../ui/primitives";

const processLog = (log: LogEntry[]): LogEntry[] => {
  const entries: LogEntry[] = [];
  log.forEach((entry) => {
    if (entry.action.type === "UNDO") entries.pop();
    else entries.push(entry);
  });
  return entries;
};

export const LogDrawer = ({
  G,
  log,
  chatMessages,
  sendChatMessage,
  getPlayerName,
}: {
  G: SongJinnGame;
  log: LogEntry[];
  chatMessages: ChatMessage[];
  sendChatMessage: (message: string) => void;
  getPlayerName: (pid: string) => string;
}) => {
  const [tab, setTab] = React.useState<"log" | "chat">("log");
  const [message, setMessage] = React.useState("");

  const processed = processLog(log);
  const recent = [...processed].filter((l) => l.action.type !== "GAME_EVENT").reverse().slice(0, 200);

  const copyText = (text: string) => copy(text, {message: "已复制"});

  const send = () => {
    if (message.trim() === "") return;
    sendChatMessage(message);
    setMessage("");
  };

  return (
    <div data-testid="sj-log">
      <div className="sj-tabs" role="tablist" aria-label="记录">
        <button role="tab" aria-selected={tab === "log"} onClick={() => setTab("log")}>记录</button>
        <button role="tab" aria-selected={tab === "chat"} onClick={() => setTab("chat")}>聊天</button>
      </div>

      {tab === "log" && (
        <SjPanel
          actions={
            <>
              <SjButton compact onClick={() => copyText(recent.map((l) => getLogText(G, l)).join("\r\n"))}>
                复制记录
              </SjButton>
              <SjButton compact onClick={() => copyText(log.map((l) => getMoveText(l)).join("\r\n"))}>
                复制着法
              </SjButton>
            </>
          }
        >
          {recent.length === 0 ? <div className="sj-empty">暂无记录。</div> : (
            <ul className="sj-log">
              {recent.map((entry, index) => (
                <li key={`${entry._stateID}-${index}`}>{getLogText(G, entry)}</li>
              ))}
            </ul>
          )}
        </SjPanel>
      )}

      {tab === "chat" && (
        <SjPanel>
          <div className="sj-chat-log">
            {chatMessages.length === 0 && <div className="sj-empty">暂无消息。</div>}
            {[...chatMessages].reverse().map((m, index) => (
              <div className="sj-chat-line" key={index}>
                <b>{getPlayerName(m.sender)}：</b>{String(m.payload)}
              </div>
            ))}
          </div>
          <div className="sj-actions">
            <input
              className="sj-field"
              value={message}
              aria-label="聊天消息"
              onChange={(event) => setMessage(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  send();
                }
              }}
            />
            <SjButton onClick={send}>发送</SjButton>
          </div>
        </SjPanel>
      )}
    </div>
  );
};
