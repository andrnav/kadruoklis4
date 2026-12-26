import { useEffect, useRef, useState } from "react";
import { CheckSquare, FolderOpen, ImagePlus, Square, Trash2, UploadCloud } from "lucide-react";
import { useSize } from "../hooks";
import { clearSelection, removeSelected, selectAll, setActive, useStore } from "../store";
import { CARD_INFO_H, PhotoCard } from "./PhotoCard";
import { pickFiles, pickFolder } from "./pick";

const GAP = 12;
const PAD = 12;

export function PrintboxView() {
  const photos = useStore((s) => s.photos);
  const activeId = useStore((s) => s.activeId);
  const selected = useStore((s) => s.selected);
  const levels = useStore((s) => s.settings.quality);
  const [ref, size] = useSize<HTMLDivElement>();
  const [scroll, setScroll] = useState(0);
  const [minW, setMinW] = useState(250);
  const scroller = useRef<HTMLDivElement>(null);

  const inner = Math.max(0, size.w - PAD * 2 - 8);
  const cols = Math.max(1, Math.floor((inner + GAP) / (minW + GAP)));
  const cardW = Math.floor((inner - GAP * (cols - 1)) / cols);
  const cardH = Math.round(cardW * 0.72) + CARD_INFO_H;
  const rowH = cardH + GAP;
  const rows = Math.ceil(photos.length / cols);
  const first = Math.max(0, Math.floor(scroll / rowH) - 1);
  const last = Math.min(rows - 1, Math.floor((scroll + size.h) / rowH) + 1);

  // aktyvios nuotraukos matomumas (klaviatūros navigacija)
  useEffect(() => {
    const el = scroller.current;
    if (!el || !activeId) return;
    const i = photos.findIndex((p) => p.id === activeId);
    if (i < 0) return;
    const top = PAD + Math.floor(i / cols) * rowH;
    if (top < el.scrollTop) el.scrollTop = top - PAD;
    else if (top + cardH > el.scrollTop + el.clientHeight) el.scrollTop = top + cardH - el.clientHeight + PAD;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);

  const items = [];
  for (let r = first; r <= last; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      if (i >= photos.length) break;
      const p = photos[i];
      items.push(
        <div key={p.id} style={{ position: "absolute", left: PAD + c * (cardW + GAP), top: PAD + r * rowH }}>
          <PhotoCard photo={p} active={p.id === activeId} selected={selected.has(p.id)} w={cardW} h={cardH} levels={levels} />
        </div>
      );
    }
  }

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col">
      <div className="bd-b bg-panel flex items-center gap-2 px-3 py-1.5">
        <button className="btn btn-sm" onClick={selectAll} disabled={!photos.length} title="Pažymėti visas nuotraukas">
          <CheckSquare size={14} /> Visos
        </button>
        <button className="btn btn-sm" onClick={clearSelection} disabled={!selected.size} title="Nuimti žymėjimą">
          <Square size={14} /> Nieko
        </button>
        <span className="t-muted text-xs">
          Pažymėta: <b className="text-[var(--text)]">{selected.size}</b>
        </span>
        <button className="btn btn-sm btn-danger" disabled={!selected.size} onClick={() => confirm(`Ištrinti ${selected.size} pažymėtas nuotraukas?`) && removeSelected()} title="Ištrinti pažymėtas">
          <Trash2 size={14} /> Ištrinti pažymėtas
        </button>
        <span className="flex-1" />
        <span className="t-muted text-xs">Kortelių dydis</span>
        <input type="range" className="rng" style={{ width: 110 }} min={190} max={420} value={minW} onChange={(e) => setMinW(+e.target.value)} />
      </div>
      <div
        ref={(el) => {
          (ref as any).current = el;
          scroller.current = el;
        }}
        className="relative min-h-0 flex-1 overflow-y-auto"
        onScroll={(e) => setScroll(e.currentTarget.scrollTop)}
        onMouseDown={(e) => e.target === e.currentTarget && setActive(null)}
      >
        {photos.length === 0 ? (
          <EmptyState />
        ) : (
          <div style={{ height: rows * rowH + PAD * 2, position: "relative" }}>{items}</div>
        )}
      </div>
    </div>
  );
}

export function EmptyState() {
  return (
    <div className="flex h-full items-center justify-center p-8">
      <div className="bd flex max-w-lg flex-col items-center gap-4 rounded-2xl border-dashed bg-panel p-10 text-center" style={{ borderStyle: "dashed" }}>
        <UploadCloud size={54} className="text-[var(--accent)]" />
        <div className="text-xl font-extrabold">Nutempkite nuotraukas čia</div>
        <div className="t-muted">JPG, PNG, TIFF, HEIC ir PDF failai arba visi aplankai. Apdorojimas vyksta tik jūsų kompiuteryje.</div>
        <div className="flex gap-3">
          <button className="btn btn-green" onClick={pickFiles}>
            <ImagePlus size={17} /> Pridėti nuotraukas
          </button>
          <button className="btn btn-amber" onClick={pickFolder}>
            <FolderOpen size={17} /> Įkelti aplanką
          </button>
        </div>
      </div>
    </div>
  );
}
