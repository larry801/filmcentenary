import React from "react";
import {SPACES} from "../constant/spaces";
import type {ImperialElegyState} from "../types";

type Point = {x: number; y: number};

export const useMoveTrail = (game: ImperialElegyState) => {
  const previous = React.useRef(game.units);
  const [path, setPath] = React.useState<{start: Point; end: Point} | null>(null);
  React.useEffect(() => {
    const before = previous.current;
    previous.current = game.units;
    if (before === game.units) return;
    const moved = Object.values(game.units).find(unit => unit.space && before[unit.id]?.space && before[unit.id].space !== unit.space);
    if (!moved) return;
    const start = SPACES[before[moved.id].space!];
    const end = SPACES[moved.space!];
    if (start && end) setPath({start, end});
  }, [game.units]);
  React.useEffect(() => {
    if (!path) return;
    const timeout = window.setTimeout(() => setPath(null), 1250);
    return () => window.clearTimeout(timeout);
  }, [path]);
  return path;
};

export const MoveTrail = ({start, end, scale = 1}: {start?: Point | null; end?: Point | null; scale?: number}) =>
  start && end ? <g className="ie-move-trail" pointerEvents="none" aria-hidden="true">
    <line x1={start.x} y1={start.y} x2={end.x} y2={end.y} strokeWidth={4 * scale}/>
    <circle cx={end.x} cy={end.y} r={16 * scale} strokeWidth={4 * scale} fill="none"/>
  </g> : null;
