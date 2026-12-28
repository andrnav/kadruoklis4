import type { Photo, PhysFormat, QualityLevel } from "../types";

export const RAD = Math.PI / 180;

export interface Geo {
  W: number; // pasukto 90° vaizdo plotis (originalo pikseliais)
  H: number;
  cx: number; // kadro centras (px, pasuktoje erdvėje)
  cy: number;
  a: number; // pusė kadro pločio
  b: number; // pusė kadro aukščio
  outW: number;
  outH: number;
  s: number; // originalo pikseliai vienam eksporto pikseliui
  wCm: number | null;
  hCm: number | null;
  dpi: number | null; // efektyvus DPI (mažesnė ašis)
  dpiX: number | null;
  dpiY: number | null;
  exportDpi: number | null; // DPI metaduomenys
  tmax: number;
  imgW: number; // vaizdo užimamas plotas (fit režime) px
  imgH: number;
}

export function rotDims(p: Pick<Photo, "origW" | "origH" | "rot90">): [number, number] {
  return p.rot90 % 2 === 1 ? [p.origH, p.origW] : [p.origW, p.origH];
}

/** Efektyvūs kadro matmenys cm pagal orientaciją. */
export function effectiveCm(p: Photo): [number, number] | null {
  if (p.mode === "free" || p.fmtW == null || p.fmtH == null) return null;
  const [W, H] = rotDims(p);
  const landscape = p.orient === "auto" ? W >= H : p.orient === "h";
  const lo = Math.min(p.fmtW, p.fmtH);
  const hi = Math.max(p.fmtW, p.fmtH);
  return landscape ? [hi, lo] : [lo, hi];
}

const cmToPx = (cm: number, dpi: number) => Math.max(1, Math.round((cm / 2.54) * dpi));

export function computeGeo(p: Photo): Geo {
  const [W, H] = rotDims(p);
  const th = p.angle * RAD;
  const c = Math.abs(Math.cos(th));
  const sn = Math.abs(Math.sin(th));
  const cm = effectiveCm(p);
  let a: number, b: number;
  let cx = p.cx * W;
  let cy = p.cy * H;
  let tmax = 0;
  let outW: number, outH: number, s = 1;
  let imgW = W, imgH = H;
  const Wb = W * c + H * sn;
  const Hb = W * sn + H * c;

  if (p.mode === "free" || !cm) {
    const a0 = (p.freeW * W) / 2;
    const b0 = (p.freeH * H) / 2;
    const f = Math.min(1, W / 2 / (a0 * c + b0 * sn), H / 2 / (a0 * sn + b0 * c));
    a = a0 * f;
    b = b0 * f;
    outW = Math.max(1, Math.round(2 * a));
    outH = Math.max(1, Math.round(2 * b));
  } else {
    const A = cm[0] / cm[1];
    if (p.mode === "edge") {
      // Visas originalus vaizdas paliekamas kadre; keičiasi tik fizinis dydis.
      a = Wb / 2;
      b = Hb / 2;
      cx = W / 2;
      cy = H / 2;
      outW = Math.max(1, Math.round(Wb));
      outH = Math.max(1, Math.round(Hb));
      s = 1;
      imgW = Wb;
      imgH = Hb;
    } else if (p.mode === "fit") {
      let bw: number, bh: number;
      if (Wb / Hb > A) {
        bw = Wb;
        bh = Wb / A;
      } else {
        bh = Hb;
        bw = Hb * A;
      }
      a = bw / 2;
      b = bh / 2;
      cx = W / 2;
      cy = H / 2;
      imgW = Wb;
      imgH = Hb;
      outW = Math.max(1, Math.round(bw));
      outH = Math.max(1, Math.round(outW / A));
      s = (2 * a) / outW;
      b = (outH * s) / 2;
    } else {
      tmax = Math.min(W / 2 / (A * c + sn), H / 2 / (A * sn + c));
      const t = tmax / Math.max(1, p.zoom);
      a = t * A;
      b = t;
      if (p.mode === "real") {
        outW = cmToPx(cm[0], p.rsDpi);
        outH = cmToPx(cm[1], p.rsDpi);
      } else {
        outW = Math.max(1, Math.round(2 * a));
        outH = Math.max(1, Math.round(outW / A));
      }
      s = (2 * a) / outW;
      b = (outH * s) / 2;
    }
  }

  if (p.mode !== "fit") {
    // kadro centro apribojimas, kad kadras neišeitų už pasukto vaizdo ribų
    const dx = cx - W / 2;
    const dy = cy - H / 2;
    const cosT = Math.cos(th);
    const sinT = Math.sin(th);
    let lx = dx * cosT + dy * sinT;
    let ly = -dx * sinT + dy * cosT;
    const ex = a * c + b * sn;
    const ey = a * sn + b * c;
    const mx = Math.max(0, W / 2 - ex);
    const my = Math.max(0, H / 2 - ey);
    lx = Math.max(-mx, Math.min(mx, lx));
    ly = Math.max(-my, Math.min(my, ly));
    cx = W / 2 + lx * cosT - ly * sinT;
    cy = H / 2 + lx * sinT + ly * cosT;
  }

  let wCm: number | null = null,
    hCm: number | null = null,
    dpi: number | null = null,
    dpiX: number | null = null,
    dpiY: number | null = null,
    exportDpi: number | null = null;
  if (cm && p.mode !== "free") {
    wCm = cm[0];
    hCm = cm[1];
    dpiX = (2 * a) / (wCm / 2.54);
    dpiY = (2 * b) / (hCm / 2.54);
    dpi = Math.min(dpiX, dpiY);
    exportDpi = p.mode === "real" ? p.rsDpi : Math.round(dpi);
  }
  return { W, H, cx, cy, a, b, outW, outH, s, wCm, hCm, dpi, dpiX, dpiY, exportDpi, tmax, imgW, imgH };
}

export function qualityIndex(dpi: number, levels: QualityLevel[]): number {
  for (let i = 0; i < levels.length; i++) if (dpi >= levels[i].minDpi) return i;
  return levels.length - 1;
}

export function formatCm(n: number): string {
  const r = Math.round(n * 10) / 10;
  return String(r).replace(".", ",");
}

export function formatDims(w: number, h: number): string {
  return `${formatCm(w)} × ${formatCm(h)}`;
}

export interface AltFormats {
  recommended: PhysFormat | null;
  groups: { level: QualityLevel; formats: PhysFormat[] }[];
}

/** Kokie fiziniai formatai tiktų pagal turimą kadro pikselių kiekį. */
export function alternativeFormats(p: Photo, geo: Geo, formats: PhysFormat[], levels: QualityLevel[]): AltFormats {
  // Vertiname visą fizinį išvesties kadrą. „Įtalpinta“ režime įskaičiuojami
  // ir balti kraštai, nes jie užima dalį galutinio spausdinamo formato.
  const pxW = 2 * geo.a;
  const pxH = 2 * geo.b;
  const long = Math.max(pxW, pxH);
  const short = Math.min(pxW, pxH);
  const groups: AltFormats["groups"] = [];
  const evals = formats.map((f) => {
    const hi = Math.max(f.w, f.h);
    const lo = Math.min(f.w, f.h);
    const dpi = Math.min(long / (hi / 2.54), short / (lo / 2.54));
    return { f, dpi, area: hi * lo, qi: qualityIndex(dpi, levels) };
  });
  // Rekomenduojamas maksimumas turi atitikti žalią „Tinkama gaminti“ zoną.
  const ok = evals.filter((e) => e.qi === 0).sort((x, y) => y.area - x.area);
  for (let i = 0; i < Math.min(4, levels.length); i++) {
    const fs = evals.filter((e) => e.qi === i && e.f.name !== p.fmtName).sort((x, y) => x.area - y.area);
    if (fs.length) groups.push({ level: levels[i], formats: fs.map((e) => e.f) });
  }
  return { recommended: ok[0]?.f ?? null, groups };
}

export function folderNameFor(p: Photo): string {
  if (p.mode === "free" || p.fmtW == null || p.fmtH == null) return "Laisvas";
  const lo = Math.min(p.fmtW, p.fmtH);
  const hi = Math.max(p.fmtW, p.fmtH);
  if (p.mode === "real") return `RS ${p.rsDpi} DPI ${formatCm(lo)} x ${formatCm(hi)}`;
  if (p.formatId && p.fmtName) return p.fmtName;
  return `${formatCm(lo)} x ${formatCm(hi)}`;
}
