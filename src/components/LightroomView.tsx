import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Download, Minus, Plus, Trash2 } from "lucide-react";
import { useSize } from "../hooks";
import { computeGeo, formatDims, qualityIndex } from "../lib/geometry";
import { exportSingle } from "../lib/exporter";
import { removePhoto, setActive, setCopies, toast, useStore } from "../store";
import { CropCanvas } from "./CropCanvas";
import { EmptyState } from "./PrintboxView";
import { Stage } from "./Stage";
import type { Photo, QualityLevel } from "../types";

const ITEM_W = 156;

function FilmItem({ p, active, levels }: { p: Photo; active: boolean; levels: QualityLevel[] }) {
  const geo = computeGeo(p);
  const phys = p.mode !== "free" && geo.dpi != null;
  const q = phys ? levels[qualityIndex(geo.dpi!, levels)] : null;
  const warn = p.icc && !p.icc.isSrgb;
  return (
    <div className={`card ${active ? "active" : ""}`} style={{ width: ITEM_W - 8, height: 142 }} onClick={() => setActive(p.id)}>
      <div className="relative bg-stage" style={{ height: 72 }}>
        <CropCanvas photo={p} interactive={false} frame={p.mode !== "fit"} pad={2} />
        {warn && (
          <button
            className="absolute right-1 top-1 rounded p-px"
            style={{ background: "rgba(0,0,0,.6)" }}
            title={`Spalvų profilis: ${p.icc!.name}`}
            onClick={(e) => {
              e.stopPropagation();
              toast(`Spalvų profilis: ${p.icc!.name}`, "info", 6000);
            }}
          >
            <AlertTriangle size={14} className="text-amber-400" />
          </button>
        )}
      </div>
      <div className="flex flex-1 flex-col justify-between px-1.5 pb-1 pt-1" onClick={(e) => e.stopPropagation()}>
        <div className="min-w-0 cursor-pointer" onClick={() => setActive(p.id)}>
          <div className="truncate text-[11.5px] font-bold leading-4" title={p.name}>
            {p.name}
          </div>
          <div className="flex items-center justify-between text-[10.5px] leading-4">
            <span className="t-muted truncate">{phys ? `${formatDims(geo.wCm!, geo.hCm!)} cm` : "Laisvas"}</span>
            {q && (
              <span className="rounded px-1 font-bold text-white" style={{ background: q.color }}>
                {Math.round(geo.dpi!)}
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-0.5">
          <button className="btn btn-sm btn-icon" style={{ width: 22, height: 22 }} disabled={p.copies <= 1} onClick={() => setCopies(p.id, p.copies - 1)} title="Mažinti kopijas">
            <Minus size={11} />
          </button>
          <b className="min-w-[24px] text-center text-xs tabular-nums">{p.copies}x</b>
          <button className="btn btn-sm btn-icon" style={{ width: 22, height: 22 }} onClick={() => setCopies(p.id, p.copies + 1)} title="Didinti kopijas">
            <Plus size={11} />
          </button>
          <span className="flex-1" />
          <button className="btn btn-sm btn-icon" style={{ width: 22, height: 22 }} onClick={() => exportSingle(p)} title="Atsisiųsti JPG">
            <Download size={11} />
          </button>
          <button className="btn btn-sm btn-icon btn-danger" style={{ width: 22, height: 22 }} onClick={() => removePhoto(p.id)} title="Ištrinti">
            <Trash2 size={11} />
          </button>
        </div>
      </div>
    </div>
  );
}

export function Filmstrip() {
  const photos = useStore((s) => s.photos);
  const activeId = useStore((s) => s.activeId);
  const levels = useStore((s) => s.settings.quality);
  const [ref, size] = useSize<HTMLDivElement>();
  const [scroll, setScroll] = useState(0);
  const el = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const e = el.current;
    if (!e || !activeId) return;
    const i = photos.findIndex((p) => p.id === activeId);
    const left = i * ITEM_W;
    if (left < e.scrollLeft) e.scrollLeft = left - 8;
    else if (left + ITEM_W > e.scrollLeft + e.clientWidth) e.scrollLeft = left + ITEM_W - e.clientWidth + 8;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);

  const first = Math.max(0, Math.floor(scroll / ITEM_W) - 2);
  const last = Math.min(photos.length - 1, Math.ceil((scroll + size.w) / ITEM_W) + 2);
  const items = [];
  for (let i = first; i <= last; i++)
    items.push(
      <div key={photos[i].id} style={{ position: "absolute", left: 8 + i * ITEM_W, top: 6 }}>
        <FilmItem p={photos[i]} active={photos[i].id === activeId} levels={levels} />
      </div>
    );
  return (
    <div
      ref={(e) => {
        (ref as any).current = e;
        el.current = e;
      }}
      className="bd-t bg-panel relative shrink-0 overflow-x-auto overflow-y-hidden"
      style={{ height: 156 }}
      onScroll={(e) => setScroll(e.currentTarget.scrollLeft)}
    >
      <div style={{ width: photos.length * ITEM_W + 16, height: 1, position: "relative" }}>{items}</div>
    </div>
  );
}

export function LightroomView() {
  const photo = useStore((s) => s.photos.find((p) => p.id === s.activeId) ?? null);
  const count = useStore((s) => s.photos.length);
  return (
    <div className="flex h-full min-w-0 flex-1 flex-col">
      {photo ? <Stage photo={photo} /> : <div className="min-h-0 flex-1">{count === 0 ? <EmptyState /> : null}</div>}
      {count > 0 && <Filmstrip />}
    </div>
  );
}
