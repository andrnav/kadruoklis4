import { useEffect, useRef, useState } from "react";
import { Hand, Loader2, Minus, Plus, ScanSearch, Crop, X } from "lucide-react";
import { useOriginal, useSize, useSrc } from "../hooks";
import { computeGeo } from "../lib/geometry";
import { applyOpsToCanvas, renderOutput, type Src } from "../lib/render";
import { CropCanvas } from "./CropCanvas";
import { updatePhoto, useStore } from "../store";
import type { Photo } from "../types";

type Zoom = "fit" | "print" | number;

function ResultCanvas({ photo, zoom, setZoom, previewSrc, onNeedOriginal, onProgressInfo, calibrationMeasuredCm }: { photo: Photo; zoom: Zoom; setZoom: (z: Zoom) => void; previewSrc: Src | null; onNeedOriginal: (need: boolean) => void; onProgressInfo: (s: string) => void; calibrationMeasuredCm: number | null }) {
  const [wrap, size] = useSize<HTMLDivElement>();
  const cv = useRef<HTMLCanvasElement>(null);
  const dpr = window.devicePixelRatio || 1;
  const geo = computeGeo(photo);
  const cw = Math.max(1, Math.round(size.w * dpr));
  const ch = Math.max(1, Math.round(size.h * dpr));
  const fitZ = Math.min(cw / geo.outW, ch / geo.outH) * 0.97;
  // Kalibruotas fizinis mastelis: 30 cm kontrolinė atkarpa rodoma 30 * 96 / 2.54 CSS px.
  // Įvestas realiai išmatuotas ilgis leidžia apskaičiuoti šio ekrano CSS px/cm.
  const cssPxPerCm = calibrationMeasuredCm && calibrationMeasuredCm > 0
    ? (30 * 96 / 2.54) / calibrationMeasuredCm
    : 96 / 2.54;
  const printDpi = geo.dpi && geo.dpi > 0 ? geo.dpi : null;
  const printZ = printDpi ? (cssPxPerCm * 2.54 * dpr) / printDpi : fitZ;
  // 50 %, 100 % ir 200 % yra vienos spaudos mastelio pakopos.
  const z = zoom === "fit" ? fitZ : zoom === "print" ? printZ : printZ * zoom;
  const [center, setCenter] = useState<{ x: number; y: number } | null>(null);
  const ctr = center ?? { x: geo.outW / 2, y: geo.outH / 2 };

  const prevScale = previewSrc ? (previewSrc.img as ImageBitmap).width / photo.origW : 0;
  const needOrig = !previewSrc || z / geo.s > prevScale * 1.02;
  const orig = useOriginal(photo, needOrig && zoom !== "fit");
  useEffect(() => {
    onNeedOriginal(zoom !== "fit" && needOrig && orig.status !== "ready" && orig.status !== "error");
  }, [zoom, needOrig, orig.status, onNeedOriginal]);
  const src = orig.status === "ready" ? orig.src : previewSrc;
  const photoRef = useRef(photo);
  photoRef.current = photo;

  // Spaudos peržiūroje rodomas visas galutinis kadras fiziniu masteliu.
  // Jei jis netelpa ekrane, naudotojas gali slankioti vaizdą.
  const viewportW = cw;
  const viewportH = ch;
  const viewportLeft = 0;
  const viewportTop = 0;

  const clamp = (c: { x: number; y: number }, zz: number) => {
    const vw = viewportW / zz;
    const vh = viewportH / zz;
    return {
      x: geo.outW <= vw ? geo.outW / 2 : Math.max(vw / 2, Math.min(geo.outW - vw / 2, c.x)),
      y: geo.outH <= vh ? geo.outH / 2 : Math.max(vh / 2, Math.min(geo.outH - vh / 2, c.y)),
    };
  };
  const cc = clamp(ctr, z);

  useEffect(() => {
    const c = cv.current;
    if (!c || !src || size.w < 4) return;
    if (c.width !== cw) c.width = cw;
    if (c.height !== ch) c.height = ch;
    const ctx = c.getContext("2d", { willReadFrequently: true })!;
    const x0 = cc.x * z - viewportW / 2 - viewportLeft;
    const y0 = cc.y * z - viewportH / 2 - viewportTop;
    try {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, cw, ch);

      // Pirmiausia sugeneruojame tikslų galutinį eksporto kadrą (0,0 → outW,outH),
      // naudodami tą pačią renderOutput geometriją kaip eksportas. Tik po to
      // atvaizduojame jį ekrane pagal fizinį mastelį. Taip 100 % negali parodyti
      // pikselių už pasirinkto kadravimo ribų ar perskaičiuoti kitą kadro centrą.
      const outputPixels = geo.outW * geo.outH;
      if (outputPixels <= 40_000_000) {
        const outputCanvas = document.createElement("canvas");
        outputCanvas.width = geo.outW;
        outputCanvas.height = geo.outH;
        const outputCtx = outputCanvas.getContext("2d", { willReadFrequently: true });
        if (!outputCtx) throw new Error("Nepavyko sukurti galutinio kadro peržiūros");
        renderOutput(outputCtx, geo.outW, geo.outH, src, photo, geo, { zoom: 1, x0: 0, y0: 0 });
        applyOpsToCanvas(outputCtx, geo.outW, geo.outH, { filter: photo.filter, adj: photo.adj });
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(outputCanvas, 0, 0, geo.outW, geo.outH, -x0, -y0, geo.outW * z, geo.outH * z);
        outputCanvas.width = 0;
        outputCanvas.height = 0;
      } else {
        // Labai dideliems kadrams išvengiame papildomo didelio tarpinio buferio.
        ctx.save();
        ctx.beginPath();
        ctx.rect(viewportLeft, viewportTop, viewportW, viewportH);
        ctx.clip();
        renderOutput(ctx, cw, ch, src, photo, geo, { zoom: z, x0, y0 });
        ctx.restore();
        applyOpsToCanvas(ctx, cw, ch, { filter: photo.filter, adj: photo.adj });
      }
    } catch {
      /* bitmap atlaisvintas */
    }
    onProgressInfo(`${zoom === "print" ? "Spaudos mastelis 100 %" : zoom === "fit" ? "Rezultatas" : `${Math.round(zoom * 100)} %`} · ${geo.outW}×${geo.outH} px · ${geo.dpi ? `${Math.round(geo.dpi)} DPI` : "DPI nenurodytas"}${orig.status === "ready" ? " · originalas" : ""}${zoom === "print" && !calibrationMeasuredCm ? " · ekranas nekalibruotas" : ""}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photo, src, z, cc.x, cc.y, cw, ch, zoom, viewportW, viewportH, viewportLeft, viewportTop, calibrationMeasuredCm]);

  const drag = useRef<{ x: number; y: number; cx: number; cy: number } | null>(null);
  const onDown = (e: React.PointerEvent) => {
    drag.current = { x: e.clientX, y: e.clientY, cx: cc.x, cy: cc.y };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    cv.current!.style.cursor = "grabbing";
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    setCenter(clamp({ x: d.cx - ((e.clientX - d.x) * dpr) / z, y: d.cy - ((e.clientY - d.y) * dpr) / z }, z));
  };
  const onUp = () => {
    drag.current = null;
    if (cv.current) cv.current.style.cursor = "grab";
  };
  useEffect(() => {
    const c = cv.current;
    if (!c) return;
    const h = (e: WheelEvent) => {
      e.preventDefault();
      const f = e.deltaY < 0 ? 1.18 : 1 / 1.18;
      const nz = Math.max(0.05, Math.min(8, z * f));
      const r = c.getBoundingClientRect();
      const mx = (e.clientX - r.left) * dpr;
      const my = (e.clientY - r.top) * dpr;
      // taškas po žymekliu lieka vietoje
      const anchorX = mx - viewportLeft - viewportW / 2;
      const anchorY = my - viewportTop - viewportH / 2;
      const ox = cc.x + anchorX / z;
      const oy = cc.y + anchorY / z;
      const nextFactor = zoom === "fit" ? nz / printZ : zoom === "print" ? nz / printZ : nz / printZ;
      setZoom(Math.max(0.05, Math.min(8, nextFactor)));
      setCenter(clamp({ x: ox - anchorX / nz, y: oy - anchorY / nz }, nz));
    };
    c.addEventListener("wheel", h, { passive: false });
    return () => c.removeEventListener("wheel", h);
  });

  return (
    <div ref={wrap} className="absolute inset-0 overflow-hidden">
      <canvas ref={cv} style={{ width: "100%", height: "100%", cursor: "grab", touchAction: "none" }} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} />
    </div>
  );
}

export function Stage({ photo, initial = "edit" }: { photo: Photo; initial?: "edit" | "100" }) {
  const [view, setView] = useState<"edit" | "result">(initial === "100" ? "result" : "edit");
  const calibrationMeasuredCm = useStore((s) => s.settings.calibrationMeasuredCm);
  const [zoom, setZoom] = useState<Zoom>(initial === "100" ? "print" : "fit");
  const [loading, setLoading] = useState(false);
  const [info, setInfo] = useState("");
  const [thumb] = useSrc(photo, "thumb");
  const [preview] = useSrc(photo, "preview");

  // atstatome rodinį perjungus nuotrauką
  const id = photo.id;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    setZoom((z) => (view === "result" ? z : "fit"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const setZ = (z: Zoom) => {
    setZoom(z);
    setView("result");
  };
  const stepZoom = (f: number) => {
    const cur = zoom === "fit" ? 1 : zoom === "print" ? 1 : zoom;
    setZ(Math.max(0.05, Math.min(8, cur * f)));
  };
  const zoomBtn = (label: string, z: Zoom) => (
    <button className={view === "result" && zoom === z ? "on" : ""} onClick={() => setZ(z)} title={z === "print" ? "Visas galutinis spaudos failas tikru fiziniu masteliu (pagal DPI ir ekrano kalibravimą)" : z === 1 ? "Spaudos mastelis 100 %" : undefined}>
      {label}
    </button>
  );

  return (
    <div className="relative min-h-0 min-w-0 flex-1 bg-stage" key={undefined}>
      <div className="absolute inset-0">
        {view === "edit" ? (
          <CropCanvas photo={photo} src={preview ?? thumb} frame interactive wheelZoom pad={24} />
        ) : (
          <ResultCanvas key={photo.id} photo={photo} zoom={zoom} setZoom={setZoom} previewSrc={preview ?? thumb} onNeedOriginal={setLoading} onProgressInfo={setInfo} calibrationMeasuredCm={calibrationMeasuredCm} />
        )}
      </div>
      {view === "result" && loading && (
        <div className="absolute inset-0 flex items-center justify-center" style={{ background: "rgba(0,0,0,.35)" }}>
          <div className="bd bg-panel flex flex-col items-center gap-2 rounded-xl px-6 py-4 shadow-xl">
            <Loader2 className="spin text-[var(--accent)]" size={28} />
            <div className="font-bold">Nuotraukos įkėlimas…</div>
            <div className="t-muted text-xs">Dekoduojamas originalas pilna raiška</div>
            <button
              className="btn btn-sm"
              onClick={() => {
                setLoading(false);
                setView("edit");
              }}
            >
              <X size={13} /> Atšaukti
            </button>
          </div>
        </div>
      )}
      <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-2">
        <div className="seg shadow-lg" style={{ background: "var(--panel)" }}>
          <button className={view === "edit" ? "on" : ""} onClick={() => setView("edit")} title="Kadro redagavimas (pele tempkite kadrą, ratukas – priartinimas)">
            <Crop size={14} /> Kadravimas
          </button>
          {zoomBtn("Rezultatas", "fit")}
          {zoomBtn("50 %", 0.5)}
          {zoomBtn("100 %", "print")}
          {zoomBtn("200 %", 2)}
        </div>
        <div className="seg shadow-lg" style={{ background: "var(--panel)" }}>
          <button onClick={() => (view === "edit" ? updatePhoto(photo.id, (p) => ({ zoom: Math.max(1, p.zoom / 1.15), freeW: Math.min(1, p.freeW * 1.15), freeH: Math.min(1, p.freeH * 1.15) })) : stepZoom(1 / 1.25))} title="Nutolinti">
            <Minus size={14} />
          </button>
          <button onClick={() => (view === "edit" ? updatePhoto(photo.id, (p) => ({ zoom: Math.min(40, p.zoom * 1.15), freeW: p.freeW / 1.15, freeH: p.freeH / 1.15 })) : stepZoom(1.25))} title="Priartinti">
            <Plus size={14} />
          </button>
        </div>
      </div>
      <div className="absolute left-3 top-3 flex items-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-semibold text-white" style={{ background: "rgba(0,0,0,.55)" }}>
        {view === "result" ? (
          <>
            <Hand size={12} /> {info || "Rezultatas"}
          </>
        ) : (
          <>
            <ScanSearch size={12} /> Kadravimas · ratukas keičia kadro dydį
          </>
        )}
      </div>
    </div>
  );
}
