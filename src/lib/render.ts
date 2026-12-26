// Bendras atvaizdavimo kodas (pagrindinė gija ir Web Worker).
import type { Adjust, FilterType, Photo } from "../types";
import { computeGeo, RAD, type Geo } from "./geometry";

export type AnyCtx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;

export interface Src {
  img: CanvasImageSource;
  w: number; // pilnos raiškos originalo matmenys (koordinačių erdvė)
  h: number;
}

export function makeCanvas(w: number, h: number): AnyCanvas {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(w, h);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

/** Nupiešia šaltinį pasuktos 90° erdvės koordinatėmis (+ smulkus pasukimas). */
export function drawSourceInSpace(ctx: AnyCtx, src: Src, rot90: number, angle: number) {
  const W = rot90 % 2 ? src.h : src.w;
  const H = rot90 % 2 ? src.w : src.h;
  ctx.translate(W / 2, H / 2);
  ctx.rotate(angle * RAD);
  ctx.rotate((rot90 * Math.PI) / 2);
  ctx.translate(-src.w / 2, -src.h / 2);
  ctx.drawImage(src.img, 0, 0, src.w, src.h);
}

export interface PixelOps {
  filter: FilterType;
  adj: Adjust;
  convert?: { convert(d: Uint8ClampedArray): void } | null;
}

export function hasAdj(a: Adjust) {
  return a.brightness || a.contrast || a.highlights || a.shadows || a.saturation;
}

export function needsOps(o: PixelOps) {
  return o.filter !== "none" || !!hasAdj(o.adj) || !!o.convert;
}

const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

export function applyOps(d: Uint8ClampedArray, ops: PixelOps) {
  if (ops.convert) ops.convert.convert(d);
  const { brightness, contrast, highlights, shadows, saturation } = ops.adj;
  const useAdj = !!hasAdj(ops.adj);
  if (!useAdj && ops.filter === "none") return;
  const br = brightness / 100 * 0.4;
  const cf = contrast >= 0 ? 1 + (contrast / 100) * 1.2 : 1 + contrast / 100;
  const hi = (highlights / 100) * 0.35;
  const sh = (shadows / 100) * 0.35;
  const sat = 1 + saturation / 100;
  // atsargos lentelė šviesos svoriams
  const wH = new Float32Array(256);
  const wS = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    wH[i] = smooth(0.45, 1, i / 255);
    wS[i] = 1 - smooth(0, 0.55, i / 255);
  }
  const bw = ops.filter === "bw";
  const sepia = ops.filter === "sepia";
  for (let i = 0; i < d.length; i += 4) {
    let r = d[i] / 255,
      g = d[i + 1] / 255,
      b = d[i + 2] / 255;
    if (useAdj) {
      const l0 = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const li = (l0 * 255) | 0;
      const add = br + hi * wH[li] + sh * wS[li];
      r += add;
      g += add;
      b += add;
      if (contrast) {
        r = (r - 0.5) * cf + 0.5;
        g = (g - 0.5) * cf + 0.5;
        b = (b - 0.5) * cf + 0.5;
      }
      if (saturation) {
        const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        r = l + (r - l) * sat;
        g = l + (g - l) * sat;
        b = l + (b - l) * sat;
      }
    }
    if (bw) {
      const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      r = g = b = l;
    } else if (sepia) {
      const nr = 0.393 * r + 0.769 * g + 0.189 * b;
      const ng = 0.349 * r + 0.686 * g + 0.168 * b;
      const nb = 0.272 * r + 0.534 * g + 0.131 * b;
      r = nr;
      g = ng;
      b = nb;
    }
    d[i] = r * 255 + 0.5;
    d[i + 1] = g * 255 + 0.5;
    d[i + 2] = b * 255 + 0.5;
  }
}

/** Taiko pikselių operacijas juostomis, kad nereikėtų didelio ImageData. */
export function applyOpsToCanvas(ctx: AnyCtx, w: number, h: number, ops: PixelOps) {
  if (!needsOps(ops)) return;
  const strip = Math.max(16, Math.floor(2_000_000 / Math.max(1, w)));
  for (let y = 0; y < h; y += strip) {
    const sh = Math.min(strip, h - y);
    const img = ctx.getImageData(0, 0 + y, w, sh);
    applyOps(img.data, ops);
    ctx.putImageData(img, 0, y);
  }
}

export interface View {
  zoom: number; // ekrano pikseliai vienam eksporto pikseliui
  x0: number; // matomo regiono pradžia (ekrano px eksporto erdvėje * zoom)
  y0: number;
}

/**
 * Nupiešia galutinį rezultatą (eksporto pikselių erdvėje) į ctx.
 * Canvas dydis = vaizdo srities dydis; view nusako, kuri dalis rodoma.
 */
export function renderOutput(
  ctx: AnyCtx,
  cw: number,
  ch: number,
  src: Src,
  photo: Photo,
  geo: Geo,
  view: View,
  opts?: { skipCutline?: boolean }
) {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, cw, ch);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  const z = view.zoom;
  ctx.translate(-view.x0, -view.y0);
  ctx.scale(z, z);
  // eksporto px -> pasukta erdvė
  ctx.scale(1 / geo.s, 1 / geo.s);
  ctx.translate(-(geo.cx - (geo.outW * geo.s) / 2), -(geo.cy - (geo.outH * geo.s) / 2));
  drawSourceInSpace(ctx, src, photo.rot90, photo.angle);
  ctx.restore();
  if (photo.mode === "real" && photo.cutline && !opts?.skipCutline) {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#000";
    const t = Math.max(1, Math.round(z));
    const X0 = -view.x0,
      Y0 = -view.y0;
    const X1 = geo.outW * z - view.x0,
      Y1 = geo.outH * z - view.y0;
    ctx.fillRect(X0, Y0, X1 - X0, t);
    ctx.fillRect(X0, Y1 - t, X1 - X0, t);
    ctx.fillRect(X0, Y0, t, Y1 - Y0);
    ctx.fillRect(X1 - t, Y0, t, Y1 - Y0);
    ctx.restore();
  }
}

export function geoFor(photo: Photo) {
  return computeGeo(photo);
}
