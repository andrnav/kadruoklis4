import { useEffect, useState } from "react";
import { Download, Minus, Plus, RectangleHorizontal, RectangleVertical, RotateCcw, RotateCw, ScanSearch, Trash2, AlertTriangle, Gauge, Sliders, Wand2, Sun } from "lucide-react";
import { useSrc } from "../hooks";
import { alternativeFormats, computeGeo, formatDims, qualityIndex } from "../lib/geometry";
import { exportSingle } from "../lib/exporter";
import { makeCanvas, renderOutput } from "../lib/render";
import { removePhoto, rotate90, setCopies, toggleOrient, updatePhoto, useStore } from "../store";
import { openViewer } from "./PhotoCard";
import { DEFAULT_ADJ, type Adjust, type FilterType, type Photo } from "../types";

const fmt1 = (n: number) => (Math.round(n * 10) / 10).toFixed(1).replace(".", ",");

function Section({ icon, title, children, right }: { icon: React.ReactNode; title: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="bd-b px-3.5 py-3">
      <div className="mb-2 flex items-center gap-1.5">
        <span className="text-[var(--accent)]">{icon}</span>
        <span className="sect-title flex-1">{title}</span>
        {right}
      </div>
      {children}
    </div>
  );
}

interface Stats {
  sharp: number;
  blown: number;
  crushed: number;
  contrast: number;
}

function useStats(photo: Photo | null): Stats | null {
  const [preview] = useSrc(photo, "preview");
  const [st, setSt] = useState<Stats | null>(null);
  useEffect(() => {
    if (!photo || !preview) {
      setSt(null);
      return;
    }
    const t = setTimeout(() => {
      try {
        const geo = computeGeo(photo);
        const pw = (preview.img as ImageBitmap).width / photo.origW; // peržiūros px vienam originalo px
        // 1) tonų analizė viso kadro sumažintame vaizde
        const z1 = Math.min(1, 480 / Math.max(geo.outW, geo.outH));
        const w1 = Math.max(1, Math.round(geo.outW * z1)),
          h1 = Math.max(1, Math.round(geo.outH * z1));
        const c1 = makeCanvas(w1, h1);
        const x1 = (c1 as any).getContext("2d", { willReadFrequently: true });
        renderOutput(x1, w1, h1, preview, { ...photo, mode: photo.mode === "real" ? "real" : photo.mode, cutline: false }, geo, { zoom: z1, x0: 0, y0: 0 }, { skipCutline: true });
        const d = x1.getImageData(0, 0, w1, h1).data;
        let blown = 0,
          crushed = 0,
          sum = 0,
          sum2 = 0;
        const n = w1 * h1;
        for (let i = 0; i < d.length; i += 4) {
          const l = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
          if (l >= 250) blown++;
          if (l <= 8) crushed++;
          sum += l;
          sum2 += l * l;
        }
        const mean = sum / n;
        const contrast = Math.sqrt(Math.max(0, sum2 / n - mean * mean));
        // 2) ryškumas – Laplaso dispersija peržiūros raiška centriniame fragmente
        const zp = pw * geo.s > 0 ? pw / (1 / geo.s) / 1 : 1; // eksporto px -> peržiūros px
        const zs = Math.min(zp, 1.5);
        const sw = Math.min(360, Math.round(geo.outW * zs)),
          sh = Math.min(360, Math.round(geo.outH * zs));
        const c2 = makeCanvas(Math.max(8, sw), Math.max(8, sh));
        const x2 = (c2 as any).getContext("2d", { willReadFrequently: true });
        const x0 = (geo.outW * zs - sw) / 2,
          y0 = (geo.outH * zs - sh) / 2;
        renderOutput(x2, c2.width, c2.height, preview, photo, geo, { zoom: zs, x0, y0 }, { skipCutline: true });
        const e = x2.getImageData(0, 0, c2.width, c2.height).data;
        const W2 = c2.width,
          H2 = c2.height;
        const lum = new Float32Array(W2 * H2);
        for (let i = 0; i < lum.length; i++) lum[i] = 0.2126 * e[i * 4] + 0.7152 * e[i * 4 + 1] + 0.0722 * e[i * 4 + 2];
        let ls = 0,
          ls2 = 0,
          cnt = 0;
        for (let y = 1; y < H2 - 1; y++)
          for (let x = 1; x < W2 - 1; x++) {
            const i = y * W2 + x;
            const v = 4 * lum[i] - lum[i - 1] - lum[i + 1] - lum[i - W2] - lum[i + W2];
            ls += v;
            ls2 += v * v;
            cnt++;
          }
        const sharp = cnt ? ls2 / cnt - (ls / cnt) ** 2 : 0;
        setSt({ sharp, blown: (blown / n) * 100, crushed: (crushed / n) * 100, contrast });
      } catch {
        setSt(null);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [photo, preview]);
  return st;
}

function Slider({ label, value, min, max, step = 1, onChange, onReset, fmt }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; onReset?: () => void; fmt?: (v: number) => string }) {
  return (
    <div className="mb-2">
      <div className="mb-1 flex items-center justify-between text-xs">
        <span className="font-semibold" onDoubleClick={onReset} title="Dvigubas paspaudimas – atstatyti">
          {label}
        </span>
        <span className={`tabular-nums ${value ? "text-[var(--accent)] font-bold" : "t-muted"}`}>{fmt ? fmt(value) : value}</span>
      </div>
      <input type="range" className="rng" min={min} max={max} step={step} value={value} onChange={(e) => onChange(+e.target.value)} onDoubleClick={onReset} />
    </div>
  );
}

const sliderToAngle = (v: number) => Math.round(15 * Math.sign(v) * Math.pow(Math.abs(v) / 1000, 2) * 10) / 10;
const angleToSlider = (a: number) => Math.round(Math.sign(a) * Math.sqrt(Math.abs(a) / 15) * 1000);

export function RightPanel() {
  const photo = useStore((s) => s.photos.find((p) => p.id === s.activeId) ?? null);
  const formats = useStore((s) => s.settings.formats);
  const levels = useStore((s) => s.settings.quality);
  const stats = useStats(photo);

  if (!photo)
    return (
      <aside className="bd-l bg-panel t-muted flex w-[330px] shrink-0 items-center justify-center p-6 text-center">
        Pasirinkite nuotrauką redagavimui
      </aside>
    );

  const p = photo;
  const geo = computeGeo(p);
  const phys = p.mode !== "free" && geo.wCm != null && geo.dpi != null;
  const qi = phys ? qualityIndex(geo.dpi!, levels) : -1;
  const q = qi >= 0 ? levels[qi] : null;
  const goodThreshold = levels[0]?.minDpi ?? 180;
  const borderlineThreshold = levels[1]?.minDpi ?? 120;
  const scaleMax = Math.max(300, Math.ceil((goodThreshold + 120) / 50) * 50);
  const markerPct = phys ? Math.max(0, Math.min(100, (geo.dpi! / scaleMax) * 100)) : 0;
  const redEndPct = Math.max(0, Math.min(100, (borderlineThreshold / scaleMax) * 100));
  const greenStartPct = Math.max(redEndPct, Math.min(100, (goodThreshold / scaleMax) * 100));
  const qualityHint = phys
    ? qi === 0
      ? "Kokybė tinkama gaminti."
      : qi === 1
        ? `Iki tinkamos gaminti trūksta ${Math.ceil(goodThreshold - geo.dpi!)} DPI.`
        : `Iki ribinės kokybės trūksta ${Math.ceil(borderlineThreshold - geo.dpi!)} DPI.`
    : "";
  const alt = phys ? alternativeFormats(p, geo, formats, levels) : null;
  const setAdj = (patch: Partial<Adjust>) => updatePhoto(p.id, { adj: { ...p.adj, ...patch } });
  const adjDirty = Object.values(p.adj).some((v) => v !== 0);
  const angle = p.angle;
  const setAngle = (a: number) => updatePhoto(p.id, { angle: Math.max(-15, Math.min(15, Math.round(a * 10) / 10)) });

  const compress = p.kind === "jpg" && p.jpgBpp != null ? (p.jpgBpp < 1 ? ["Stipriai suspaustas", "#dc2626"] : p.jpgBpp < 2.2 ? ["Vidutiniškai suspaustas", "#ca8a04"] : ["Silpnas suspaudimas", "#16a34a"]) : null;
  const level = (v: number, lo: number, hi: number, inv = false) => (inv ? (v > hi ? "#dc2626" : v > lo ? "#ca8a04" : "#16a34a") : v < lo ? "#dc2626" : v < hi ? "#ca8a04" : "#16a34a");

  return (
    <aside className="bd-l bg-panel flex w-[330px] shrink-0 flex-col overflow-y-auto">
      <div className="bd-b px-3.5 py-3">
        <div className="truncate text-[14px] font-extrabold" title={p.name}>
          {p.name}
        </div>
        <div className="t-muted text-xs">
          Originalas {p.origW}×{p.origH} px · {(p.bytes / 1048576).toFixed(1)} MB · {p.kind.toUpperCase()}
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <button className="btn btn-sm btn-icon" title="Pasukti 90°" onClick={() => rotate90(p.id)}>
            <RotateCw size={14} />
          </button>
          <button className="btn btn-sm btn-icon" title="Kadro orientacija" disabled={!phys} onClick={() => toggleOrient(p.id)}>
            {geo.outW >= geo.outH ? <RectangleHorizontal size={15} /> : <RectangleVertical size={15} />}
          </button>
          <div className="flex items-center gap-1">
            <button className="btn btn-sm btn-icon" disabled={p.copies <= 1} onClick={() => setCopies(p.id, p.copies - 1)} title="Mažinti kopijas">
              <Minus size={13} />
            </button>
            <b className="min-w-[28px] text-center tabular-nums">{p.copies}x</b>
            <button className="btn btn-sm btn-icon" onClick={() => setCopies(p.id, p.copies + 1)} title="Didinti kopijas">
              <Plus size={13} />
            </button>
          </div>
          <span className="flex-1" />
          <button className="btn btn-sm btn-icon" title="100 % peržiūra" onClick={() => openViewer(p.id, "100")}>
            <ScanSearch size={14} />
          </button>
          <button className="btn btn-sm btn-icon" title="Atsisiųsti JPG" onClick={() => exportSingle(p)}>
            <Download size={14} />
          </button>
          <button className="btn btn-sm btn-icon btn-danger" title="Ištrinti" onClick={() => removePhoto(p.id)}>
            <Trash2 size={14} />
          </button>
        </div>
        {p.icc && !p.icc.isSrgb && (
          <div className="mt-2 flex items-start gap-1.5 rounded-md px-2 py-1.5 text-xs" style={{ background: "color-mix(in srgb, #f59e0b 16%, transparent)" }}>
            <AlertTriangle size={14} className="mt-px shrink-0 text-amber-500" />
            <span>
              Spalvų profilis: <b>{p.icc.name}</b>
              {!p.icc.convertible && <span className="t-muted"> (nekonvertuojamas)</span>}
            </span>
          </div>
        )}
      </div>

      <Section icon={<RotateCcw size={15} />} title="Kadro pasukimas (Straighten)" right={<button className="btn btn-sm" disabled={!angle} onClick={() => setAngle(0)}>0°</button>}>
        <div className="flex items-center gap-2">
          <button className="btn btn-sm btn-icon" title="−0,1°" onClick={() => setAngle(angle - 0.1)}>
            <Minus size={13} />
          </button>
          <input type="range" className="rng" min={-1000} max={1000} step={1} value={angleToSlider(angle)} onChange={(e) => setAngle(sliderToAngle(+e.target.value))} onDoubleClick={() => setAngle(0)} />
          <button className="btn btn-sm btn-icon" title="+0,1°" onClick={() => setAngle(angle + 0.1)}>
            <Plus size={13} />
          </button>
        </div>
        <div className="mt-1 flex justify-between text-[11px]">
          <span className="t-muted">← prieš laikrodį</span>
          <b className={angle ? "text-[var(--accent)]" : "t-muted"}>{angle > 0 ? "+" : ""}{fmt1(angle)}°</b>
          <span className="t-muted">pagal →</span>
        </div>
      </Section>

      <Section icon={<Gauge size={15} />} title="Kokybės analizė">
        {phys && q ? (
          <div className="space-y-2">
            <div className="flex items-center gap-3">
              <div className="rounded-lg px-3 py-1.5 text-center text-white" style={{ background: q.color }}>
                <div className="text-2xl font-black leading-6 tabular-nums">{Math.round(geo.dpi!)}</div>
                <div className="text-[9px] font-bold tracking-wider">DPI</div>
              </div>
              <div className="min-w-0 flex-1 text-xs leading-5">
                <div className="text-sm font-extrabold" style={{ color: q.color }}>
                  {q.name}
                </div>
                <div>
                  Fizinis dydis: <b>{formatDims(geo.wCm!, geo.hCm!)} cm</b>
                </div>
                <div>
                  Raiška: <b>{geo.outW}×{geo.outH} px</b>
                </div>
              </div>
            </div>
            <div className="rounded-lg bg-panel2 px-2.5 py-2.5">
              <div className="relative pt-5">
                <div
                  className="absolute top-0 z-10 -translate-x-1/2 whitespace-nowrap text-[10px] font-extrabold tabular-nums"
                  style={{ left: `${markerPct}%`, color: q.color }}
                >
                  {Math.round(geo.dpi!)} DPI
                </div>
                <div className="relative">
                  <div className="flex h-2.5 overflow-hidden rounded-full">
                    <div style={{ width: `${redEndPct}%`, background: levels[2]?.color ?? "#dc2626" }} />
                    <div style={{ width: `${greenStartPct - redEndPct}%`, background: levels[1]?.color ?? "#d99a00" }} />
                    <div className="flex-1" style={{ background: levels[0]?.color ?? "#16a34a" }} />
                  </div>
                  <div
                    className="absolute top-[-3px] h-4 w-1 rounded-full border border-white shadow"
                    style={{ left: `${markerPct}%`, background: "#fff", transform: "translateX(-50%)" }}
                  />
                </div>
                <div className="mt-1.5 flex justify-between gap-1 text-[9px] font-semibold leading-3">
                  <span style={{ color: levels[2]?.color ?? "#dc2626" }}>Nerekomenduojama</span>
                  <span className="text-center" style={{ color: levels[1]?.color ?? "#d99a00" }}>Ribinė</span>
                  <span className="text-right" style={{ color: levels[0]?.color ?? "#16a34a" }}>Tinkama gaminti</span>
                </div>
              </div>
              <div className="mt-2 text-[11px] font-semibold" style={{ color: q.color }}>{qualityHint}</div>
            </div>
            {p.mode === "real" && (
              <div className="rounded-md bg-panel2 px-2 py-1 text-xs">
                Eksporto DPI: <b>{p.rsDpi}</b> · šaltinio efektyvus: <b>{Math.round(geo.dpi!)}</b>
              </div>
            )}
            {alt && alt.groups.length > 0 && (
              <div className="space-y-1">
                {alt.groups.map((g) => {
                  const ordered = [...g.formats].sort((a, b) => a.w * a.h - b.w * b.h);
                  const first = ordered[0];
                  const last = ordered[ordered.length - 1];
                  let range = "";
                  if (g.level.id === "q0") {
                    range = last ? `iki ${last.name}` : "";
                  } else if (g.level.id === "q1") {
                    range = first && last
                      ? (first.name === last.name ? first.name : `${first.name}–${last.name}`)
                      : "";
                  } else {
                    range = first ? `nuo ${first.name}` : "";
                  }
                  if (!range) return null;
                  return (
                    <div key={g.level.id} className="flex items-center gap-2 text-[11px]">
                      <span className="shrink-0 rounded px-1.5 py-px font-bold text-white" style={{ background: g.level.color }}>
                        {g.level.name}
                      </span>
                      <span className="t-muted">{range}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="t-muted text-xs">Laisvo kadravimo režime fizinis dydis ir kokybė nevertinami. Kadras: {geo.outW}×{geo.outH} px.</div>
        )}
        <div className="mt-3 grid grid-cols-2 gap-1.5 text-[11.5px]">
          <Stat label="Ryškumas" value={stats ? (stats.sharp < 20 ? "Neryškus" : stats.sharp < 120 ? "Vidutinis" : "Ryškus") : "…"} color={stats ? level(stats.sharp, 20, 120) : undefined} />
          <Stat label="Kontrastas" value={stats ? (stats.contrast < 35 ? "Žemas" : stats.contrast < 85 ? "Normalus" : "Aukštas") : "…"} color={stats ? (stats.contrast < 35 ? "#dc2626" : stats.contrast > 85 ? "#ca8a04" : "#16a34a") : undefined} />
          <Stat label="Peršviesta" value={stats ? `${fmt1(stats.blown)} %` : "…"} color={stats ? level(stats.blown, 1, 4, true) : undefined} />
          <Stat label="Per tamsu" value={stats ? `${fmt1(stats.crushed)} %` : "…"} color={stats ? level(stats.crushed, 3, 10, true) : undefined} />
          <div className="col-span-2">
            <Stat label="JPG suspaudimas" value={compress ? `${compress[0]} (${fmt1(p.jpgBpp!)} bpp)` : "Netaikoma"} color={compress?.[1]} />
          </div>
        </div>
      </Section>

      <Section icon={<Wand2 size={15} />} title="Filtras">
        <div className="seg w-full">
          {(
            [
              ["none", "Originali"],
              ["bw", "BW"],
              ["sepia", "Sepia"],
            ] as [FilterType, string][]
          ).map(([f, n]) => (
            <button key={f} className={`flex-1 justify-center ${p.filter === f ? "on" : ""}`} onClick={() => updatePhoto(p.id, { filter: f })}>
              {n}
            </button>
          ))}
        </div>
      </Section>

      <Section icon={<Sliders size={15} />} title="Korekcijos" right={<button className="btn btn-sm" disabled={!adjDirty} onClick={() => updatePhoto(p.id, { adj: { ...DEFAULT_ADJ } })}><RotateCcw size={12} /> Atstatyti</button>}>
        {(
          [
            ["brightness", "Brightness"],
            ["contrast", "Contrast"],
            ["highlights", "Highlights"],
            ["shadows", "Shadows"],
            ["saturation", "Saturation"],
          ] as [keyof Adjust, string][]
        ).map(([k, n]) => (
          <Slider key={k} label={n} value={p.adj[k]} min={-100} max={100} onChange={(v) => setAdj({ [k]: v })} onReset={() => setAdj({ [k]: 0 })} fmt={(v) => (v > 0 ? `+${v}` : String(v))} />
        ))}
      </Section>
      <div className="t-muted flex items-center gap-1.5 px-3.5 py-2 text-[11px]">
        <Sun size={12} /> Korekcijos taikomos tik peržiūrai ir eksportuojamam JPG – originalas nekeičiamas.
      </div>
    </aside>
  );
}

function Stat({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div className="bg-panel2 flex items-center justify-between gap-1 rounded-md px-2 py-1">
      <span className="t-muted">{label}</span>
      <b className="flex items-center gap-1">
        {color && <i className="inline-block h-2 w-2 rounded-full" style={{ background: color }} />}
        {value}
      </b>
    </div>
  );
}
