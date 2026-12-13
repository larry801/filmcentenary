import * as THREE from "three";
import {counterStyle, type PlacedCounter} from "../spaceCounters";
import {WORLD_SCALE} from "./camera";
import {loadPublishedImage} from "./publishedImage";

const CELL = 128;
const INSET = 4;

const paintFace = (context: CanvasRenderingContext2D, counter: PlacedCounter, image: HTMLImageElement | null) => {
  const {paper, ink, showMark, imageHeight, fontSize} = counterStyle(counter);
  context.fillStyle = "#2b241a";
  context.fillRect(0, 0, 100, 100);
  context.fillStyle = paper;
  context.fillRect(3, 3, 94, 94);
  if (image) context.drawImage(image, 2, 2, 96, imageHeight);
  context.textAlign = "center";
  context.fillStyle = ink;
  if (showMark || !image) {
    const mark = counter.mark ?? counter.owner ?? "N";
    context.font = "bold 52px Georgia, serif";
    context.strokeStyle = paper;
    context.lineWidth = 5;
    context.strokeText(mark, 50, 54, 88);
    context.fillText(mark, 50, 54, 88);
  }
  if (counter.caption || !image) {
    context.font = `bold ${fontSize}px Georgia, serif`;
    context.fillText(counter.caption ?? counter.kind.toUpperCase(), 50, 91, 85);
  }
};

export const spaceCounterLayer = (counters: PlacedCounter[], requestRender: () => void): THREE.Mesh => {
  const faces = new Map<string, PlacedCounter>();
  const keys = counters.map((counter) => {
    const key = `${counter.kind}|${counter.art}|${counter.mark ?? counter.owner}`;
    faces.set(key, counter);
    return key;
  });
  const slots = new Map([...faces.keys()].map((key, index) => [key, index]));
  const columns = Math.ceil(Math.sqrt(faces.size));
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = columns * CELL;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("2D canvas unavailable for map counters");
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const positions: number[] = [];
  const indices: number[] = [];
  const uvs: number[] = [];
  counters.forEach((counter, index) => {
    const slot = slots.get(keys[index])!;
    const left = (counter.x - counter.size / 2) / WORLD_SCALE;
    const top = (counter.y - counter.size / 2) / WORLD_SCALE;
    const right = left + counter.size / WORLD_SCALE;
    const bottom = top + counter.size / WORLD_SCALE;
    const texLeft = (slot % columns * CELL + INSET) / canvas.width;
    const texTop = 1 - (Math.floor(slot / columns) * CELL + INSET) / canvas.height;
    const span = (CELL - INSET * 2) / canvas.width;
    positions.push(left, 0.009, top, left, 0.009, bottom, right, 0.009, bottom, right, 0.009, top);
    uvs.push(texLeft, texTop, texLeft, texTop - span, texLeft + span, texTop - span, texLeft + span, texTop);
    const start = index * 4;
    indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({map: texture, transparent: true, depthWrite: false}));
  mesh.renderOrder = 1;
  const paint = (counter: PlacedCounter, slot: number, image: HTMLImageElement | null) => {
    context.save();
    context.translate(slot % columns * CELL + INSET, Math.floor(slot / columns) * CELL + INSET);
    const scale = (CELL - 2 * INSET) / 100;
    context.scale(scale, scale);
    paintFace(context, counter, image);
    context.restore();
  };
  [...faces.values()].forEach((counter, slot) => {
    paint(counter, slot, null);
    if (!counter.art) return;
    void loadPublishedImage(`/imperial-elegy/counters/${counter.art}`).then((image) => {
      if (!image || !mesh.parent) return;
      paint(counter, slot, image);
      texture.needsUpdate = true;
      requestRender();
    });
  });
  return mesh;
};
