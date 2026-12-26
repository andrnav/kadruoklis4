import { useEffect, useRef } from "react";
import { useSize, useSrc } from "../hooks";
import { computeGeo, RAD, type Geo } from "../lib/geometry";
import { applyOpsToCanvas, drawSourceInSpace, renderOutput, type Src } from "../lib/render";
import { updatePhoto } from "../store";
import type { Photo } from "../types";

let tmp: HTMLCanvasElement | null = null;
function tmpCanvas(w: number, h: number) {
  if (!tmp) tmp = document.createElement("canvas");
  if (tmp.width !== w || tmp.height !== h) {
    tmp.width = w;
    tmp.height = h;
  }
  return tmp;
}

interface Layout {
  k: number;
  tx: number; // pasuktos erdvės -> ekranas: x*k + tx
  ty: number;
}

function layoutFor(geo: Geo, angle: number, cw: number, ch: number, pad: number): Layout {
  const c = Math.abs(Math.cos(angle * RAD));
  const s = Math.abs(Math.sin(angle * RAD));
  const Wb = geo.W * c + geo.H * s;
  const Hb = geo.W * s + geo.H * c;
  const k = Math.max(0.0001, Math.min((cw - pad * 2) / Wb, (ch - pad * 2) / Hb));
  return { k, tx: cw / 2 - (geo.W / 2) * k, ty: ch / 2 - (geo.H / 2) * k };
}

export function drawEdit(
  canvas: HTMLCanvasElement,
  cssW: number,
  cssH: number,
  dpr: number,
  src: Src,
  photo: Photo,
  opts: { frame: boolean; handles: boolean; pad: number }
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const W = Math.max(1, Math.round(cssW * dpr));
  const H = Math.max(1, Math.round(cssH * dpr));
  if (canvas.width !== W) canvas.width = W;
  if (canvas.height !== H) canvas.height = H;
  const geo = computeGeo(photo);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const ops = { filter: photo.filter, adj: photo.adj };

  if (photo.mode === "fit") {
    const z = Math.min((W - opts.pad * 2 * dpr) / geo.outW, (H - opts.pad * 2 * dpr) / geo.outH);
    const x0 = -(W - geo.outW * z) / 2;
    const y0 = -(H - geo.outH * z) / 2;
    const t = tmpCanvas(W, H);
    const tc = t.getContext("2d", { willReadFrequently: true })!;
    tc.setTransform(1, 0, 0, 1, 0, 0);
    tc.clearRect(0, 0, W, H);
    // baltas fonas tik išvesties srityje
    tc.save();
    tc.beginPath();
    tc.rect(-x0, -y0, geo.outW * z, geo.outH * z);
    tc.clip();
    renderOutput(tc, W, H, src, photo, geo, { zoom: z, x0, y0 });
    tc.restore();
    applyOpsToCanvas(tc, W, H, ops);
    ctx.drawImage(t, 0, 0);
    ctx.strokeStyle = "rgba(128,128,128,.8)";
    ctx.lineWidth = 1;
    ctx.strokeRect(-x0 + 0.5, -y0 + 0.5, geo.outW * z - 1, geo.outH * z - 1);
    return;
  }

  const L = layoutFor(geo, photo.angle, cssW, cssH, opts.pad);
  const k = L.k * dpr;
  const t = tmpCanvas(W, H);
  const tc = t.getContext("2d", { willReadFrequently: true })!;
  tc.setTransform(1, 0, 0, 1, 0, 0);
  tc.clearRect(0, 0, W, H);
  tc.imageSmoothingQuality = "high";
  tc.translate(L.tx * dpr, L.ty * dpr);
  tc.scale(k / dpr * dpr, k / dpr * dpr);
  tc.setTransform(k, 0, 0, k, L.tx * dpr, L.ty * dpr);
  drawSourceInSpace(tc, src, photo.rot90, photo.angle);
  tc.setTransform(1, 0, 0, 1, 0, 0);
  applyOpsToCanvas(tc, W, H, ops);
  ctx.drawImage(t, 0, 0);

  if (!opts.frame) return;
  const fx = (L.tx + (geo.cx - geo.a) * L.k) * dpr;
  const fy = (L.ty + (geo.cy - geo.b) * L.k) * dpr;
  const fw = 2 * geo.a * k;
  const fh = 2 * geo.b * k;
  ctx.fillStyle = "rgba(0,0,0,.55)";
  ctx.beginPath();
  ctx.rect(0, 0, W, H);
  ctx.rect(fx, fy, fw, fh);
  ctx.fill("evenodd");
  ctx.lineWidth = Math.max(1, dpr * 1.5);
  ctx.strokeStyle = "#fff";
  ctx.strokeRect(fx, fy, fw, fh);
  if (opts.handles) {
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(255,255,255,.35)";
    ctx.beginPath();
    for (let i = 1; i < 3; i++) {
      ctx.moveTo(fx + (fw * i) / 3, fy);
      ctx.lineTo(fx + (fw * i) / 3, fy + fh);
      ctx.moveTo(fx, fy + (fh * i) / 3);
      ctx.lineTo(fx + fw, fy + (fh * i) / 3);
    }
    ctx.stroke();
    ctx.fillStyle = "#fff";
    ctx.strokeStyle = "#1d4ed8";
    const hs = 5 * dpr;
    for (const [hx, hy] of handlePoints(photo, fx, fy, fw, fh)) {
      ctx.fillRect(hx - hs, hy - hs, hs * 2, hs * 2);
      ctx.strokeRect(hx - hs, hy - hs, hs * 2, hs * 2);
    }
  }
}

function handlePoints(photo: Photo, fx: number, fy: number, fw: number, fh: number): [number, number, number, number][] {
  const pts: [number, number, number, number][] = [
    [fx, fy, -1, -1],
    [fx + fw, fy, 1, -1],
    [fx, fy + fh, -1, 1],
    [fx + fw, fy + fh, 1, 1],
  ];
  if (photo.mode === "free") pts.push([fx + fw / 2, fy, 0, -1], [fx + fw / 2, fy + fh, 0, 1], [fx, fy + fh / 2, -1, 0], [fx + fw, fy + fh / 2, 1, 0]);
  return pts;
}

interface Props {
  photo: Photo;
  src?: Src | null; // jei nenurodyta – naudojama miniatiūra
  quality?: "thumb" | "preview";
  interactive?: boolean;
  frame?: boolean;
  pad?: number;
  wheelZoom?: boolean;
  className?: string;
  onDouble?: () => void;
}

export function CropCanvas({ photo, src: srcProp, quality = "thumb", interactive = true, frame = true, pad = 4, wheelZoom = false, className, onDouble }: Props) {
  const [wrap, size] = useSize<HTMLDivElement>();
  const cv = useRef<HTMLCanvasElement>(null);
  const [own, refresh] = useSrc(srcProp === undefined ? photo : null, quality);
  const src = srcProp === undefined ? own : srcProp;
  const photoRef = useRef(photo);
  photoRef.current = photo;
  const drag = useRef<null | { type: "move" | "resize"; sx: number; sy: number; geo: Geo; L: Layout; mx: number; my: number }>(null);
  const dpr = Math.min(2, window.devicePixelRatio || 1);

  useEffect(() => {
    const c = cv.current;
    if (!c || !src || size.w < 4 || size.h < 4) return;
    try {
      drawEdit(c, size.w, size.h, dpr, src, photo, { frame: frame && photo.mode !== "fit", handles: interactive && frame, pad });
    } catch {
      refresh(); // bitmap galėjo būti atlaisvintas – įkeliame iš naujo
    }
  }, [photo, src, size.w, size.h, dpr, frame, interactive, pad, refresh]);

  const toSpace = (e: { clientX: number; clientY: number }, L: Layout) => {
    const r = cv.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left - L.tx) / L.k, y: (e.clientY - r.top - L.ty) / L.k, px: e.clientX - r.left, py: e.clientY - r.top };
  };

  const hit = (e: { clientX: number; clientY: number }) => {
    const p = photoRef.current;
    if (p.mode === "fit") return null;
    const geo = computeGeo(p);
    const L = layoutFor(geo, p.angle, size.w, size.h, pad);
    const m = toSpace(e, L);
    const fx = L.tx + (geo.cx - geo.a) * L.k;
    const fy = L.ty + (geo.cy - geo.b) * L.k;
    const fw = 2 * geo.a * L.k;
    const fh = 2 * geo.b * L.k;
    for (const [hx, hy, sx, sy] of handlePoints(p, fx, fy, fw, fh)) {
      if (Math.abs(m.px - hx) < 11 && Math.abs(m.py - hy) < 11) return { type: "resize" as const, sx, sy, geo, L, mx: m.x, my: m.y };
    }
    if (m.px >= fx && m.px <= fx + fw && m.py >= fy && m.py <= fy + fh) return { type: "move" as const, sx: 0, sy: 0, geo, L, mx: m.x, my: m.y };
    return null;
  };

  const onDown = (e: React.PointerEvent) => {
    if (!interactive || e.button !== 0) return;
    const h = hit(e);
    if (!h) return;
    drag.current = h;
    cv.current!.setPointerCapture(e.pointerId);
    e.stopPropagation();
  };

  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    const c = cv.current!;
    if (!d) {
      if (interactive) {
        const h = hit(e);
        c.style.cursor = !h ? "default" : h.type === "move" ? "move" : h.sx && h.sy ? (h.sx * h.sy > 0 ? "nwse-resize" : "nesw-resize") : h.sx ? "ew-resize" : "ns-resize";
      }
      return;
    }
    const p = photoRef.current;
    const m = toSpace(e, d.L);
    const { geo } = d;
    const W = geo.W,
      H = geo.H;
    if (d.type === "move") {
      updatePhoto(p.id, { cx: (geo.cx + (m.x - d.mx)) / W, cy: (geo.cy + (m.y - d.my)) / H });
      return;
    }
    if (p.mode === "free") {
      let a = geo.a,
        b = geo.b,
        cx = geo.cx,
        cy = geo.cy;
      if (d.sx) {
        const ox = geo.cx - d.sx * geo.a;
        a = Math.max(10, Math.abs(m.x - ox) / 2);
        cx = ox + (Math.sign(m.x - ox) || d.sx) * a;
      }
      if (d.sy) {
        const oy = geo.cy - d.sy * geo.b;
        b = Math.max(10, Math.abs(m.y - oy) / 2);
        cy = oy + (Math.sign(m.y - oy) || d.sy) * b;
      }
      updatePhoto(p.id, { freeW: Math.min(1, (2 * a) / W), freeH: Math.min(1, (2 * b) / H), cx: cx / W, cy: cy / H });
    } else {
      const A = geo.a / geo.b;
      const ox = geo.cx - d.sx * geo.a;
      const oy = geo.cy - d.sy * geo.b;
      const w = Math.max(20, Math.abs(m.x - ox), Math.abs(m.y - oy) * A);
      const h = w / A;
      const t = h / 2;
      updatePhoto(p.id, { zoom: Math.max(1, Math.min(40, geo.tmax / t)), cx: (ox + (d.sx * w) / 2) / W, cy: (oy + (d.sy * h) / 2) / H });
    }
  };

  const onUp = (e: React.PointerEvent) => {
    if (drag.current) {
      drag.current = null;
      try {
        cv.current!.releasePointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
    }
  };

  useEffect(() => {
    const c = cv.current;
    if (!c || !wheelZoom) return;
    const h = (e: WheelEvent) => {
      e.preventDefault();
      const p = photoRef.current;
      if (p.mode === "fit") return;
      const f = Math.exp(-e.deltaY * 0.0015);
      if (p.mode === "free") updatePhoto(p.id, { freeW: Math.min(1, p.freeW / f), freeH: Math.min(1, p.freeH / f) });
      else updatePhoto(p.id, { zoom: Math.max(1, Math.min(40, p.zoom * f)) });
    };
    c.addEventListener("wheel", h, { passive: false });
    return () => c.removeEventListener("wheel", h);
  }, [wheelZoom]);

  return (
    <div ref={wrap} className={className} style={{ position: "relative", width: "100%", height: "100%" }}>
      <canvas
        ref={cv}
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", touchAction: "none" }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        onDoubleClick={onDouble}
      />
    </div>
  );
}
