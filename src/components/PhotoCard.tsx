import { memo } from "react";
import { AlertTriangle, Download, Expand, Minus, Plus, RotateCw, ScanSearch, Scissors, Square, CheckSquare, Trash2, RectangleHorizontal, RectangleVertical } from "lucide-react";
import { CropCanvas } from "./CropCanvas";
import { computeGeo, formatCm, formatDims, qualityIndex } from "../lib/geometry";
import { exportSingle } from "../lib/exporter";
import { removePhoto, rotate90, setActive, setCopies, setState, toast, toggleOrient, toggleSelect, selectRange, updatePhoto } from "../store";
import type { Photo, QualityLevel } from "../types";

export const CARD_INFO_H = 126;

interface Props {
  photo: Photo;
  active: boolean;
  selected: boolean;
  w: number;
  h: number;
  levels: QualityLevel[];
}

export function openViewer(id: string, mode: "edit" | "100" = "edit") {
  setActive(id);
  setState({ viewer: { id, mode } });
}

function PhotoCardInner({ photo: p, active, selected, w, h, levels }: Props) {
  const geo = computeGeo(p);
  const phys = p.mode !== "free" && geo.wCm != null;
  const qi = phys && geo.dpi != null ? qualityIndex(geo.dpi, levels) : -1;
  const q = qi >= 0 ? levels[qi] : null;
  const thumbH = h - CARD_INFO_H;
  const warn = p.icc && !p.icc.isSrgb;
  const label = !phys ? "Laisvas" : p.mode === "real" ? `RS ${p.rsDpi}` : p.fmtName || "Nestand.";

  return (
    <div className={`card ${active ? "active" : ""} ${selected ? "sel" : ""}`} style={{ width: w, height: h }} onMouseDownCapture={() => setActive(p.id)}>
      <div className="relative bg-stage" style={{ height: thumbH }}>
        <CropCanvas photo={p} interactive onDouble={() => openViewer(p.id)} />
        <button
          className="absolute left-1.5 top-1.5 rounded p-0.5 text-white"
          style={{ background: "rgba(0,0,0,.55)" }}
          title="Pažymėti"
          onClick={(e) => {
            if (e.shiftKey) selectRange(p.id);
            else toggleSelect(p.id);
          }}
        >
          {selected ? <CheckSquare size={17} className="text-sky-300" /> : <Square size={17} />}
        </button>
        {warn && (
          <button
            className="absolute right-1.5 top-1.5 rounded p-0.5"
            style={{ background: "rgba(0,0,0,.6)" }}
            title={`Spalvų profilis: ${p.icc!.name}`}
            onClick={() => toast(`Spalvų profilis: ${p.icc!.name}`, "info", 6000)}
          >
            <AlertTriangle size={17} className="text-amber-400" />
          </button>
        )}
      </div>
      <div className="flex flex-1 flex-col justify-between gap-1 px-2 pb-2 pt-1.5">
        <div className="min-w-0">
          <div className="truncate text-[12.5px] font-bold leading-4" title={p.name}>
            {p.name}
          </div>
          <div className="mt-0.5 flex items-center justify-between gap-1 text-[11px] leading-4">
            <span className="t-muted truncate">
              {phys ? (
                <>
                  <b className="text-[var(--text)]">{label}</b> · {formatDims(geo.wCm!, geo.hCm!)} cm
                </>
              ) : (
                <>
                  <b className="text-[var(--text)]">{label}</b> · {geo.outW}×{geo.outH} px
                </>
              )}
            </span>
            {q && geo.dpi != null && (
              <span className="shrink-0 rounded px-1.5 font-bold text-white" style={{ background: q.color }} title={`${q.name} kokybė`}>
                {Math.round(geo.dpi)} DPI
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1 rounded-lg bg-panel2 p-1">
              <button className="btn btn-sm" title="Pasukti nuotrauką 90° pagal laikrodžio rodyklę" onClick={() => rotate90(p.id)}>
                <RotateCw size={14} /> 90°
              </button>
              <button className="btn btn-sm" title="Perjungti horizontalią / vertikalią orientaciją" disabled={!phys} onClick={() => toggleOrient(p.id)}>
                {geo.outW >= geo.outH ? <RectangleHorizontal size={15} /> : <RectangleVertical size={15} />} H / V
              </button>
            </div>
            {p.mode === "real" && (
              <button
                className={`btn btn-sm btn-icon ${p.cutline ? "btn-on" : ""}`}
                title={p.cutline ? "Pjovimo linija įjungta (1 px)" : "Pjovimo linija išjungta"}
                onClick={() => updatePhoto(p.id, { cutline: !p.cutline })}
              >
                <Scissors size={14} />
              </button>
            )}
          </div>
          <div className="flex items-center gap-1 rounded-lg bg-panel2 p-1">
            <button className="btn btn-sm btn-icon" title="Atidaryti didesnę nuotraukos peržiūrą" onClick={() => openViewer(p.id)}>
              <Expand size={14} />
            </button>
            <button className="btn btn-sm" title="Peržiūrėti 100 % masteliu (tikri eksporto pikseliai)" onClick={() => openViewer(p.id, "100")}>
              <ScanSearch size={13} /> 100 %
            </button>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <div className="flex items-center gap-1">
            <button className="btn btn-sm btn-icon" title="Mažinti kopijų skaičių" disabled={p.copies <= 1} onClick={() => setCopies(p.id, p.copies - 1)}>
              <Minus size={13} />
            </button>
            <span className="min-w-[30px] text-center text-[13px] font-extrabold tabular-nums" title="Kopijų skaičius">
              {p.copies}x
            </span>
            <button className="btn btn-sm btn-icon" title="Didinti kopijų skaičių" onClick={() => setCopies(p.id, p.copies + 1)}>
              <Plus size={13} />
            </button>
          </div>
          <span className="flex-1" />
          <button className="btn btn-sm btn-icon" title="Atsisiųsti JPG" onClick={() => exportSingle(p)}>
            <Download size={14} />
          </button>
          <button className="btn btn-sm btn-icon btn-danger" title="Ištrinti nuotrauką" onClick={() => removePhoto(p.id)}>
            <Trash2 size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}

export const PhotoCard = memo(PhotoCardInner, (a, b) => a.photo === b.photo && a.active === b.active && a.selected === b.selected && a.w === b.w && a.h === b.h && a.levels === b.levels);
void formatCm;
