/**
 * Painting a player display (and the influence chart) onto a canvas.
 *
 * The display is the published printed board, so the canvas is first filled
 * with the decoded scan.  The live markers are then drawn at their printed box
 * centres — the arithmetic lives in `panelLayout.ts`, not here — and a few
 * fixed boxes carry a small count (war budget, CP chain, reserve armies).
 *
 * Coordinates are always the scan's own pixels (2470 x 3169 for a display,
 * 1854 x 2746 for the chart); `width` is the actual canvas width, so one
 * painter serves the desktop and phone texture tiers.
 */
import {PANEL_IMAGE, PANEL_MARKER_SIZE} from "./panelLayout";

export interface PaintMarker {
  image: CanvasImageSource | null;
  /** Centre, in scan pixels. */
  x: number;
  y: number;
  /** Edge length, in scan pixels.  Defaults to the printed counter size. */
  size?: number;
}

export interface PaintLabel {
  x: number;
  y: number;
  text: string;
  size?: number;
}

export interface PanelColours {
  paper: string;
  ink: string;
}

const drawMarker = (
  context: CanvasRenderingContext2D,
  scale: number,
  marker: PaintMarker,
): void => {
  if (marker.image === null) return;
  const size = (marker.size ?? PANEL_MARKER_SIZE) * scale;
  const image = marker.image as CanvasImageSource & {width?: number; height?: number};
  const naturalWidth = image.width ?? size;
  const naturalHeight = image.height ?? size;
  const aspect = naturalWidth > 0 && naturalHeight > 0 ? naturalWidth / naturalHeight : 1;
  const width = aspect >= 1 ? size : size * aspect;
  const height = aspect >= 1 ? size / aspect : size;
  context.drawImage(marker.image, marker.x * scale - width / 2, marker.y * scale - height / 2, width, height);
};

/**
 * Paint one display.  `image` is the decoded scan, or null while it loads (the
 * paper-and-name stand-in keeps the panel from being an empty rectangle).
 */
export const paintPanel = (
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  colours: PanelColours,
  powerName: string,
  image: CanvasImageSource | null,
  markers: readonly PaintMarker[],
  labels: readonly PaintLabel[] = [],
): void => {
  context.clearRect(0, 0, width, height);
  context.fillStyle = colours.paper;
  context.fillRect(0, 0, width, height);
  const scale = width / PANEL_IMAGE.width;
  if (image !== null) {
    context.drawImage(image, 0, 0, width, height);
  } else {
    context.fillStyle = colours.ink;
    context.font = `600 ${Math.round(width * 0.055)}px Georgia, serif`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(powerName, width / 2, height * 0.3);
  }
  for (const marker of markers) drawMarker(context, scale, marker);
  for (const label of labels) {
    const size = (label.size ?? 34) * scale;
    context.font = `700 ${Math.round(size)}px Georgia, serif`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    const x = label.x * scale;
    const y = label.y * scale;
    const padding = size * 0.28;
    context.fillStyle = colours.paper;
    const textWidth = context.measureText(label.text).width;
    context.fillRect(x - textWidth / 2 - padding, y - size * 0.7,
      textWidth + padding * 2, size * 1.4);
    context.fillStyle = colours.ink;
    context.fillText(label.text, x, y);
  }
};

/** Paint the influence chart: the scan plus each power's three markers. */
export const paintChart = (
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  colours: PanelColours,
  imageWidth: number,
  image: CanvasImageSource | null,
  markers: readonly PaintMarker[],
): void => {
  context.clearRect(0, 0, width, height);
  context.fillStyle = colours.paper;
  context.fillRect(0, 0, width, height);
  const scale = width / imageWidth;
  if (image !== null) context.drawImage(image, 0, 0, width, height);
  for (const marker of markers) drawMarker(context, scale, marker);
};
