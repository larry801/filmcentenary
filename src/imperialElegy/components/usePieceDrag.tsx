import React from "react";
import {createPortal} from "react-dom";
import type {ImperialElegyState, SpaceId} from "../types";
import type {DirectMoveControl} from "./map";
import {UnitToken} from "./UnitToken";

export const usePieceDrag = (game: ImperialElegyState, control: DirectMoveControl | null, locale: "en" | "zh_CN") => {
  const [preview, show] = React.useState<{ids: string[]; text: string; left: number; top: number} | null>(null);
  const stop = React.useRef<(() => void) | null>(null);
  React.useLayoutEffect(() => () => stop.current?.(), [game, control?.power]);

  const press = (event: React.PointerEvent, from: SpaceId, ids: string[], surface: Element,
    pick: (clientX: number, clientY: number) => SpaceId | null) => {
    if (!control?.lift || event.button !== 0 || event.pointerType !== "mouse" || !ids.length) return false;
    const {pointerId, clientX, clientY} = event;
    event.preventDefault();
    event.stopPropagation();
    surface.setPointerCapture(pointerId);
    const listeners = new AbortController();
    const options = {signal: listeners.signal, capture: true};
    let held: ReturnType<typeof control.lift> = null;
    const target = (pointer: PointerEvent) => {
      const hit = document.elementFromPoint(pointer.clientX, pointer.clientY);
      return hit && surface.contains(hit) && !hit.closest("button, [role=dialog], .ie-map-legend")
        ? pick(pointer.clientX, pointer.clientY) : null;
    };
    const finish = (pointer?: PointerEvent) => {
      listeners.abort();
      stop.current = null;
      show(null);
      if (held) held.drop(pointer ? target(pointer) : null);
      else if (pointer && Math.hypot(pointer.clientX - clientX, pointer.clientY - clientY) <= 6) control.onPick(from, ids);
    };
    const cancel = () => finish();
    stop.current = cancel;
    window.addEventListener("pointermove", pointer => {
      if (pointer.pointerId !== pointerId) return;
      pointer.stopPropagation();
      if (!held && Math.hypot(pointer.clientX - clientX, pointer.clientY - clientY) <= 6) return;
      held ??= control.lift?.(from, ids) ?? null;
      if (!held) return cancel();
      show({ids, text: held.describe(target(pointer)), left: pointer.clientX, top: pointer.clientY});
    }, options);
    window.addEventListener("pointerup", pointer => {
      if (pointer.pointerId !== pointerId) return;
      pointer.stopPropagation();
      finish(pointer);
    }, options);
    window.addEventListener("keydown", key => {
      if (key.key === "Escape") {
        key.preventDefault();
        key.stopPropagation();
        cancel();
      }
    }, options);
    window.addEventListener("blur", cancel, options);
    window.addEventListener("pointercancel", cancel, options);
    window.addEventListener("pointerdown", cancel, options);
    surface.addEventListener("lostpointercapture", cancel, options);
    return true;
  };
  const unit = preview && game.units[preview.ids[0]];
  const ghost = preview && unit && control?.power ? createPortal(
    <div className="ie-piece-ghost" data-testid="ie-piece-ghost" style={{left: preview.left, top: preview.top}}>
      <UnitToken power={unit.owner as import("../types").Power} kind={unit.kind} reduced={unit.steps < 2} locale={locale} size={44}/>
      <strong>×{preview.ids.length}</strong><span>{preview.text}</span>
    </div>, document.body) : null;
  return {press, ghost};
};
