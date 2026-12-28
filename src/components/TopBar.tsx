import { useEffect, useRef, useState } from "react";
import {
  Archive,
  CheckCheck,
  Copy,
  Crop,
  FolderOpen,
  ImagePlus,
  LayoutGrid,
  Minimize2,
  Moon,
  Move,
  Printer,
  Ruler,
  Scissors,
  Settings as SettingsIcon,
  Sun,
  Tag,
  Aperture,
  Images,
  Trash2,
} from "lucide-react";
import { computeGeo, effectiveCm, formatCm } from "../lib/geometry";
import { exportZip } from "../lib/exporter";
import { applyFromActive, setCustomActive, setEdgeCmActive, setEdgeDpiActive, setFormatActive, setModeActive, setSettings, setState, totalCopies, updatePhoto, useStore, clearAllPhotos } from "../store";
import { pickFiles, pickFolder } from "./pick";
import type { CropMode } from "../types";

const MODES: { id: CropMode; name: string; icon: React.ReactNode; tip: string }[] = [
  { id: "free", name: "LAISVAS", icon: <Move size={15} />, tip: "Laisvas kadras be fizinio formato" },
  { id: "crop", name: "KADRAVIMAS", icon: <Crop size={15} />, tip: "Apkirpimas pagal fizinį formatą (fiksuotos proporcijos)" },
  { id: "fit", name: "ĮTALPINTA", icon: <Minimize2 size={15} />, tip: "Visa nuotrauka telpa formate, trūkstama vieta – balta" },
  { id: "real", name: "REAL SIZE", icon: <Ruler size={15} />, tip: "Tikslus fizinis dydis su pasirinktu DPI" },
  { id: "edge", name: "PAGAL KRAŠTINĘ", icon: <Aperture size={15} />, tip: "Visa nuotrauka išlaikant proporciją; dydis pagal vieną kraštinę arba DPI" },
];

function DimInput({ value, onCommit, disabled }: { value: number | null; onCommit: (v: number) => void; disabled: boolean }) {
  return (
    <input
      key={String(value)}
      className="field text-center font-bold tabular-nums"
      style={{ width: 62 }}
      disabled={disabled}
      defaultValue={value == null ? "" : formatCm(value)}
      placeholder="—"
      inputMode="decimal"
      onBlur={(e) => {
        const v = parseFloat(e.target.value.replace(",", "."));
        if (v > 0 && v < 1000 && Math.abs(v - (value ?? 0)) > 1e-6) onCommit(Math.round(v * 100) / 100);
        else e.target.value = value == null ? "" : formatCm(value);
      }}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
    />
  );
}

export function TopBar() {
  const photos = useStore((s) => s.photos);
  const active = useStore((s) => s.photos.find((p) => p.id === s.activeId) ?? null);
  const selected = useStore((s) => s.selected);
  const settings = useStore((s) => s.settings);
  const importing = useStore((s) => s.importing);
  const formats = settings.formats;
  const [renameOpen, setRenameOpen] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [deleteAnimating, setDeleteAnimating] = useState(false);
  const titleRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = titleRef.current;
    if (!element) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (reducedMotion.matches) return;

    element.style.backgroundImage =
      "linear-gradient(100deg, var(--text) 0%, var(--text) 35%, #326be0 44%, #8bbaff 48%, #ffffff 50%, #8bbaff 52%, #326be0 56%, var(--text) 65%, var(--text) 100%)";
    element.style.backgroundSize = "260% 100%";
    element.style.backgroundPosition = "100% 0";
    element.style.backgroundClip = "text";
    element.style.webkitBackgroundClip = "text";
    element.style.color = "transparent";

    let stopped = false;
    let animation: Animation | null = null;

    const travel = (from: string, to: string) => {
      if (stopped) return;
      const duration = 400 + Math.random() * 2600;
      animation = element.animate(
        [{ backgroundPosition: from }, { backgroundPosition: to }],
        { duration, easing: "ease-in-out", fill: "forwards" },
      );
      animation.onfinish = () => travel(to, from);
    };

    travel("100% 0%", "0% 0%");

    return () => {
      stopped = true;
      animation?.cancel();
      element.removeAttribute("style");
    };
  }, []);
  const total = totalCopies(photos);
  const cm = active ? effectiveCm(active) : null;
  const geo = active ? computeGeo(active) : null;
  const selList = photos.filter((p) => selected.has(p.id));
  const mode = active?.mode;
  const R = settings.rename;

  const setRename = (patch: Partial<typeof R>) => setSettings({ rename: { ...R, ...patch } });

  const runMemoryWipe = async () => {
    if (deleteAnimating) return;
    setDeleteConfirm(false);
    setDeleteAnimating(true);
    // Duomenis ištriname blyksnio metu, kad po jo jau matytųsi tuščias Kadruoklis.
    await new Promise((resolve) => window.setTimeout(resolve, 1900));
    await clearAllPhotos();
    await new Promise((resolve) => window.setTimeout(resolve, 1250));
    setDeleteAnimating(false);
  };

  return (
    <header className="bd-b bg-panel flex flex-col gap-3 px-3 pb-2.5 pt-3.5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="flex items-center gap-2 pr-1">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl text-white" style={{ background: "linear-gradient(135deg,#4f8cff,#7c3aed)" }}>
            <Crop size={20} />
          </div>
          <div className="leading-4">
            <div ref={titleRef} className="text-[16px] font-black tracking-tight">Kadruoklis v4.1</div>
            
          </div>
        </div>

        <div className="zone">
          <span className="zone-label">Įkelti</span>
          <button
            className="btn"
            style={{ background: "var(--accent)", borderColor: "var(--accent)", color: "#ffffff" }}
            onClick={pickFiles}
            title="Pasirinkti nuotraukų failus"
          >
            <ImagePlus size={17} /> Nuotraukas
          </button>
          <button
            className="btn"
            style={{ background: "var(--accent)", borderColor: "var(--accent)", color: "#ffffff" }}
            onClick={pickFolder}
            title="Įkelti visą aplanką (su poaplankiais)"
          >
            <FolderOpen size={17} /> Aplanką
          </button>
        </div>

        <div className="zone">
          <button
            className="btn"
            style={{
              borderColor: "#99545c",
              color: "#ffffff",
              background: "#99545c",
            }}
            disabled={!photos.length || !!importing || deleteAnimating}
            onClick={async () => {
              if (!deleteConfirm) {
                setDeleteConfirm(true);
                return;
              }
              await runMemoryWipe();
            }}
            title={deleteConfirm ? "Paspauskite dar kartą, kad ištrintumėte viską" : "Pašalinti visus įkėlimus ir jų duomenis"}
          >
            <Trash2 size={16} /> {deleteConfirm ? "Patvirtinti" : "Ištrinti viską"}
          </button>
        </div>

        <div className="flex-1" />

        <div className="zone">
          <span className="zone-label">Aplinka</span>
          <div className="seg mode">
            <button className={settings.view === "printbox" ? "on" : ""} onClick={() => setSettings({ view: "printbox" })} title="Printbox – miniatiūrų tinklelis">
              <LayoutGrid size={15} /> Printbox
            </button>
            <button className={settings.view === "lightroom" ? "on" : ""} onClick={() => setSettings({ view: "lightroom" })} title="Lightroom – didelė nuotrauka ir juosta">
              <Aperture size={15} /> Lightroom
            </button>
          </div>
        </div>

        <div className="zone">
          <span className="zone-label">Ikelta</span>
          <div className="counter" title="Skirtingų įkeltų failų skaičius">
            <b>{photos.length}</b>
            <span>Failai</span>
          </div>
          <div className="counter" title="Iš viso gaminamų nuotraukų, įskaitant kopijas" style={{ borderColor: "var(--accent)" }}>
            <b className="text-[var(--accent)]">{total}</b>
            <span>Gaminama</span>
          </div>
        </div>

        <div className="relative">
          <button className={`btn ${R.enabled ? "btn-on" : ""}`} onClick={() => setRenameOpen((v) => !v)} title="Automatinis failų pervadinimas eksportuojant">
            <Tag size={15} /> {R.enabled ? "Pervad. įj." : "Pervad."}
          </button>
          {renameOpen && (
            <div className="bd bg-panel absolute right-0 top-10 z-30 w-64 space-y-2 rounded-xl p-3 shadow-2xl">
              <label className="flex items-center gap-2 font-bold">
                <input type="checkbox" checked={R.enabled} onChange={(e) => setRename({ enabled: e.target.checked })} /> Automatinis pervadinimas
              </label>
              <div className={R.enabled ? "space-y-2" : "pointer-events-none space-y-2 opacity-40"}>
                <label className="block text-xs">
                  Priešdėlis
                  <input className="field mt-0.5 w-full" value={R.prefix} onChange={(e) => setRename({ prefix: e.target.value })} />
                </label>
                <div className="flex gap-2">
                  <label className="block flex-1 text-xs">
                    Pradinis nr.
                    <input className="field mt-0.5 w-full" type="number" min={0} value={R.start} onChange={(e) => setRename({ start: Math.max(0, +e.target.value || 0) })} />
                  </label>
                  <label className="block flex-1 text-xs">
                    Skaitmenų
                    <input className="field mt-0.5 w-full" type="number" min={1} max={8} value={R.digits} onChange={(e) => setRename({ digits: Math.max(1, Math.min(8, +e.target.value || 1)) })} />
                  </label>
                </div>
                <div className="t-muted text-xs">
                  Pavyzdys: <b>1x {R.prefix}{String(R.start).padStart(R.digits, "0")}.jpg</b>
                </div>
              </div>
              <div className="t-muted text-[11px]">Originalūs failai diske nekeičiami.</div>
              <button className="btn btn-sm w-full" onClick={() => setRenameOpen(false)}>
                Uždaryti
              </button>
            </div>
          )}
        </div>

        <div className="zone">
          <span className="zone-label">Eksportas</span>
          <button className="btn btn-zip" disabled={!photos.length} onClick={() => exportZip(photos, "Visos nuotraukos (ZIP)")} title="Eksportuoti visas nuotraukas ZIP archyve">
            <Archive size={17} /> ZIP – visos ({photos.length})
          </button>
          <button className="btn" style={{ height: 36 }} disabled={!selList.length} onClick={() => exportZip(selList, "Pažymėtos nuotraukos")} title="Eksportuoti tik pažymėtas nuotraukas">
            <CheckCheck size={16} /> Pažymėtos ({selList.length})
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button className="btn btn-icon" style={{ height: 36, width: 36 }} title="Nustatymai" onClick={() => setState({ settingsOpen: true })}>
            <SettingsIcon size={17} />
          </button>
          <button className="btn btn-icon" style={{ height: 36, width: 36 }} title="Šviesi / tamsi tema" onClick={() => setSettings({ theme: settings.theme === "dark" ? "light" : "dark" })}>
            {settings.theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="zone">
          <span className="zone-label">Kadravimo tipas</span>
          <div className="seg mode">
            {MODES.map((m) => (
              <button key={m.id} className={mode === m.id ? "on" : ""} disabled={!active} title={m.tip} onClick={() => setModeActive(m.id)}>
                {m.icon} {m.name}
              </button>
            ))}
          </div>
        </div>

        <div className="zone">
          <span className="zone-label">Fizinis formatas</span>
          {mode === "edge" && active ? (
            <>
              <span className="t-muted text-xs font-semibold">Ilgoji kraštinė</span>
              <DimInput value={cm ? Math.max(cm[0], cm[1]) : null} disabled={!cm} onCommit={setEdgeCmActive} />
              <span className="t-muted text-xs font-bold">cm</span>
              <span className="t-muted px-1">·</span>
              <span className="t-muted text-xs font-semibold">DPI</span>
              <input
                key={`edge-dpi-${Math.round(geo?.dpi ?? 0)}`}
                className="field text-center font-bold tabular-nums"
                style={{ width: 58 }}
                defaultValue={geo?.dpi ? String(Math.round(geo.dpi)) : ""}
                inputMode="numeric"
                title="Įvedus DPI, apskaičiuojamas fizinis nuotraukos dydis"
                onBlur={(e) => {
                  const value = Number(e.target.value.replace(",", "."));
                  if (value > 0 && value <= 2400) setEdgeDpiActive(value);
                  else e.target.value = geo?.dpi ? String(Math.round(geo.dpi)) : "";
                }}
                onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
              />
            </>
          ) : (
            <>
              <Printer size={16} className="t-muted" />
              <select
                className="field"
                style={{ width: 118, fontWeight: 700 }}
                disabled={!active}
                value={!active || active.mode === "free" ? "" : (active.formatId ?? (active.fmtW ? "__custom" : ""))}
                onChange={(e) => e.target.value && e.target.value !== "__custom" && setFormatActive(e.target.value)}
                title="Fizinis spausdinimo formatas"
              >
                <option value="">{active?.mode === "free" || !active ? "— nėra —" : "Pasirinkite…"}</option>
                {active && active.mode !== "free" && !active.formatId && active.fmtW && <option value="__custom">Nestandartinis</option>}
                {formats.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
              </select>
              <div className="flex items-center gap-1" title="Kadro matmenys cm – galima įvesti rankiniu būdu">
                <DimInput value={cm ? cm[0] : null} disabled={!active || !cm} onCommit={(w) => setCustomActive(w, cm![1])} />
                <span className="t-muted font-bold">×</span>
                <DimInput value={cm ? cm[1] : null} disabled={!active || !cm} onCommit={(h) => setCustomActive(cm![0], h)} />
                <span className="t-muted text-xs font-bold">cm</span>
              </div>
            </>
          )}
          {active && cm && !active.formatId && mode !== "edge" && <span className="rounded bg-amber-500 px-1.5 py-0.5 text-[10px] font-black text-white">NESTANDARTINIS</span>}
        </div>

        <div className="zone">
          <span className="zone-label">Pritaikyti kitoms</span>
          <button className="btn" disabled={!active || selList.filter((p) => p.id !== active.id).length === 0} onClick={() => applyFromActive("selected")} title="Kadravimo tipą, formatą, pasukimą ir orientaciją pritaikyti pažymėtoms nuotraukoms (kadro centras išlieka individualus)">
            <Copy size={15} /> Taikyti pažymėtoms
          </button>
          <button className="btn btn-primary" disabled={!active || photos.length < 2} onClick={() => applyFromActive("all")} title="Pritaikyti visoms įkeltoms nuotraukoms">
            <Images size={15} /> Taikyti visoms
          </button>
        </div>

        {mode === "real" && active && geo && (
          <div className="zone">
            <span className="zone-label">Real Size</span>
            <div className="seg">
              {([300, 320] as const).map((d) => (
                <button key={d} className={active.rsDpi === d ? "on" : ""} onClick={() => updatePhoto(active.id, { rsDpi: d })}>
                  {d} DPI
                </button>
              ))}
            </div>
            <button className={`btn ${active.cutline ? "btn-on" : ""}`} onClick={() => updatePhoto(active.id, { cutline: !active.cutline })} title="1 px pjovimo linija (individuali kiekvienai nuotraukai)">
              <Scissors size={15} /> Linija
            </button>

          </div>
        )}

        <div className="flex-1" />

      </div>
      {deleteAnimating && (
        <div className="neuralyzer-overlay" role="status" aria-live="polite" aria-label="Ištrinami visi įkelti failai">
          <div className="neuralyzer-vignette" />
          <div className="neuralyzer-caption">ATMINTIES IŠVALYMAS</div>
          <video
            className="neuralyzer-video"
            autoPlay
            muted
            playsInline
            preload="auto"
            aria-label="Men in Black Neuralyzer atminties ištrynimo efektas"
          >
            <source src="/neuralyzer-transparent.webm" type="video/webm" />
          </video>
          <div className="neuralyzer-beam" />
          <div className="neuralyzer-whiteout" />
        </div>
      )}
      <style>{`
        .neuralyzer-overlay{position:fixed;inset:0;z-index:9999;overflow:hidden;background:rgba(3,8,18,.91);display:block;pointer-events:all;animation:neural-bg-in .35s ease-out both}
        .neuralyzer-vignette{position:absolute;inset:0;background:radial-gradient(ellipse at 50% 48%,rgba(28,66,120,.2),rgba(0,0,0,.7) 75%)}
        .neuralyzer-caption{position:absolute;top:8%;left:0;right:0;text-align:center;color:#b9d8ff;font:600 11px/1.2 Inter,system-ui,sans-serif;letter-spacing:.34em;text-shadow:0 0 16px #399cff;opacity:0;animation:neural-caption 2.4s ease both}
        .neuralyzer-video{position:absolute;left:50%;top:50%;width:min(92vw,1120px);height:min(78vh,700px);object-fit:contain;transform:translate(-50%,-50%);filter:drop-shadow(0 0 28px rgba(72,157,255,.48));animation:neural-video-in 1.72s cubic-bezier(.18,.75,.22,1) both;background:transparent}
        .neuralyzer-beam{position:absolute;left:50%;top:42%;width:min(90vw,900px);height:min(90vw,900px);border-radius:50%;transform:translate(-50%,-50%) scale(.02);background:radial-gradient(circle,rgba(255,255,255,.98) 0%,rgba(192,225,255,.72) 12%,rgba(54,143,255,.3) 30%,rgba(23,91,190,.08) 52%,transparent 70%);opacity:0;filter:blur(4px);animation:neural-beam 1.25s 1.45s ease-out both}
        .neuralyzer-whiteout{position:absolute;inset:0;background:#fff;opacity:0;pointer-events:none;animation:neural-flash 1.5s 1.75s ease-out both}
        @keyframes neural-bg-in{from{opacity:0}to{opacity:1}}
        @keyframes neural-caption{0%,12%{opacity:0}28%,72%{opacity:.9}100%{opacity:0}}
        @keyframes neural-video-in{0%{opacity:0;transform:translate(-50%,-50%) scale(.96)}18%{opacity:1;transform:translate(-50%,-50%) scale(1)}72%{opacity:1;transform:translate(-50%,-50%) scale(1)}100%{opacity:0;transform:translate(-50%,-50%) scale(1.02)}}
        @keyframes neural-beam{0%{opacity:0;transform:translate(-50%,-50%) scale(.02)}24%{opacity:1}65%{opacity:.8;transform:translate(-50%,-50%) scale(1.15)}100%{opacity:0;transform:translate(-50%,-50%) scale(1.65)}}
        @keyframes neural-flash{0%{opacity:0}12%{opacity:1}35%{opacity:.98}100%{opacity:0}}
        @media(prefers-reduced-motion:reduce){.neuralyzer-overlay,.neuralyzer-video,.neuralyzer-caption,.neuralyzer-beam,.neuralyzer-whiteout{animation-duration:.01ms!important;animation-delay:0ms!important}}
      `}</style>
    </header>
  );
}
